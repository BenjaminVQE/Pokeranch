import { and, count, eq, max, sql } from 'drizzle-orm';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_BY_ID,
  DEX_TOTAL,
  BALL_TYPES,
  LEGEND_GROUPS,
  SPECIES,
  getSpecies,
  reachedAchievements,
  regionalsOfGen,
  rewardOf,
  type AchievementReward,
  statValue,
  unlockedCosmetics,
  type AchievementStats,
  AWAKENING,
} from '@pokeranch/shared';
import { db } from '../../db/client';
import {
  arenaScores,
  authLinks,
  battles,
  chatMessages,
  gachaPity,
  pokedexEntries,
  pokemonInstances,
  pveProgress,
  userAchievements,
  users,
  arenaWallets,
} from '../../db/schema';
import { addBalls, addPokedollars, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { getArenaRewards } from '../../lib/settings';

export async function computeAchievementStats(userId: string): Promise<AchievementStats> {
  const dex = await db
    .select({
      speciesId: pokedexEntries.speciesId,
      caught: pokedexEntries.caught,
      shiny: pokedexEntries.caughtShiny,
    })
    .from(pokedexEntries)
    .where(eq(pokedexEntries.userId, userId));
  const caught = new Set(dex.filter((e) => e.caught).map((e) => e.speciesId));
  let regionsDone = 0;
  for (let g = 1; g <= 9; g++) {
    // (a region's Pokédex also holds its regional forms)
    const ids = [...SPECIES.filter((s) => s.generation === g), ...regionalsOfGen(g)];
    if (ids.length && ids.every((s) => caught.has(s.id))) regionsDone++;
  }
  const rarityCount = (r: string) => [...caught].filter((id) => getSpecies(id).rarity === r).length;
  const [mons] = await db
    .select({ stars: max(pokemonInstances.stars), level: max(pokemonInstances.level) })
    .from(pokemonInstances)
    .where(eq(pokemonInstances.userId, userId));
  // The awakening: the highest rank, how many Pokémon are awakened and how many are at the last rank
  const [awake] = await db
    .select({
      top: max(pokemonInstances.awakening),
      some: count(sql`case when ${pokemonInstances.awakening} > 0 then 1 end`),
      last: count(sql`case when ${pokemonInstances.awakening} >= ${AWAKENING.maxRank} then 1 end`),
    })
    .from(pokemonInstances)
    .where(eq(pokemonInstances.userId, userId));
  const [pity] = await db.select().from(gachaPity).where(eq(gachaPity.userId, userId));
  const [pve] = await db.select().from(pveProgress).where(eq(pveProgress.userId, userId));
  const [won] = await db
    .select({ n: count() })
    .from(battles)
    .where(and(eq(battles.userId, userId), eq(battles.winner, 0)));
  // The Arena titles reward the season that ended last, and are held during the next one
  const lastSeason = sql`${arenaScores.week} = (select max(week) from arena_scores where closed)`;
  const [arena] = await db
    .select({ points: arenaScores.points, first: arenaScores.podium })
    .from(arenaScores)
    .where(and(eq(arenaScores.userId, userId), lastSeason));
  const [chat] = await db
    .select({ n: count() })
    .from(chatMessages)
    .where(and(eq(chatMessages.userId, userId), eq(chatMessages.type, 'message')));
  const [account] = await db.select({ discordId: users.discordId }).from(users).where(eq(users.id, userId));
  const [discordLink] = await db
    .select({ id: authLinks.userId })
    .from(authLinks)
    .where(and(eq(authLinks.userId, userId), eq(authLinks.provider, 'discord')));
  return {
    pokedex: caught.size,
    regionsDone,
    shinyDex: dex.filter((e) => e.shiny).length,
    shinyCharm: caught.size >= DEX_TOTAL,
    totalOpened: pity?.totalOpened ?? 0,
    legendaryCaught: rarityCount('legendary'),
    mythicalCaught: rarityCount('mythical'),
    maxStars: mons?.stars ?? 0,
    maxLevel: mons?.level ?? 0,
    battlesWon: won?.n ?? 0,
    badges: pve?.gymBadges ?? 0,
    hardBadges: pve?.hardBadges ?? 0,
    extremeBadges: pve?.extremeBadges ?? 0,
    awakening: awake?.top ?? 0,
    awakened: awake?.some ?? 0,
    awakenedMax: awake?.last ?? 0,
    tower: pve?.towerMaxFloor ?? 0,
    arenaBest: arena?.points ?? 0,
    arenaChampion: arena?.first ? 1 : 0,
    chatMessages: chat?.n ?? 0,
    // Discord ids are long numbers; development logins are `dev:name` and tests `test:…`
    discordLinked: /^\d{15,25}$/.test(account?.discordId ?? '') || Boolean(discordLink),
    groups: Object.fromEntries(
      LEGEND_GROUPS.map((g) => [g.id, g.species.filter((id) => caught.has(id)).length]),
    ),
  };
}

/** The reward of an achievement as it stands now (the Arena's ones are set by the admins) */
export async function liveRewards() {
  const arena: Partial<Record<string, AchievementReward>> = await getArenaRewards();
  return (a: { id: string }): AchievementReward => arena[a.id] ?? rewardOf(a);
}

/**
 * Unlocks every achievement reached and pays its reward. Idempotent: the primary key guarantees a
 * single inserter gets each row back, so a reward can never be paid twice (even with concurrent calls).
 */
export async function syncAchievements(userId: string) {
  const stats = await computeAchievementStats(userId);
  const reached = reachedAchievements(stats);
  if (!reached.length) return { stats, unlocked: [] as string[] };
  const rewardFor = await liveRewards();
  const unlocked = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(userAchievements)
      .values(reached.map((achievementId) => ({ userId, achievementId })))
      .onConflictDoNothing()
      .returning({ id: userAchievements.achievementId });
    if (!inserted.length) return [] as string[];
    await lockWallet(tx, userId);
    for (const { id } of inserted) {
      const a = ACHIEVEMENT_BY_ID[id];
      if (!a) continue;
      const reward = rewardFor(a);
      if (reward.pokedollars > 0) await addPokedollars(tx, userId, reward.pokedollars);
      for (const b of BALL_TYPES) if (reward.balls[b]) await addBalls(tx, userId, b, reward.balls[b]!);
      if (reward.tokens && reward.tokens > 0)
        await tx
          .insert(arenaWallets)
          .values({ userId, tokens: reward.tokens })
          .onConflictDoUpdate({
            target: arenaWallets.userId,
            set: { tokens: sql`${arenaWallets.tokens} + ${reward.tokens}` },
          });
    }
    return inserted.map((r) => r.id);
  });
  return { stats, unlocked };
}

export async function getAchievements(userId: string) {
  const { stats } = await syncAchievements(userId);
  const rows = await db.select().from(userAchievements).where(eq(userAchievements.userId, userId));
  const [u] = await db.select({ title: users.titleAchievement }).from(users).where(eq(users.id, userId));
  const at = new Map(rows.map((r) => [r.achievementId, r.unlockedAt]));
  const rewardFor = await liveRewards();
  return {
    achievements: ACHIEVEMENTS.map((x) => ({
      ...x,
      current: Math.min(statValue(stats, x.stat), x.target),
      reward: rewardFor(x),
      unlockedAt: at.get(x.id)?.toISOString() ?? null,
    })),
    equipped: { title: u?.title ?? null },
    ...unlockedCosmetics(rows.map((r) => r.achievementId)),
  };
}

/** Equip a title (its ornament comes with it). Only unlocked titles are accepted. */
export async function equip(userId: string, data: { title: string | null }) {
  if (data.title !== null) {
    if (!ACHIEVEMENT_BY_ID[data.title]?.title) throw new GameError(400, 'Titre non débloqué.');
    const [row] = await db
      .select({ id: userAchievements.achievementId })
      .from(userAchievements)
      .where(and(eq(userAchievements.userId, userId), eq(userAchievements.achievementId, data.title)));
    if (!row) throw new GameError(400, 'Titre non débloqué.');
  }
  await db.update(users).set({ titleAchievement: data.title }).where(eq(users.id, userId));
  return { ok: true };
}

/** Public cosmetics of a player: equipped title with its ornament */
export function cosmeticsOf(u: { titleAchievement: string | null }) {
  const a = u.titleAchievement ? ACHIEVEMENT_BY_ID[u.titleAchievement] : undefined;
  return {
    title: a?.title
      ? { text: a.title, tier: a.tier, ornament: a.ornament ?? null, elite: !!a.elite, ball: a.ball ?? null }
      : null,
  };
}
