import { and, count, eq, inArray } from 'drizzle-orm';
import {
  ACHIEVEMENTS,
  GYMS,
  RARITIES,
  SOCIAL,
  SPECIES,
  DEX_TOTAL,
  REGIONAL_FORMS,
  regionalsOfGen,
  computePower,
  getSpecies,
  type Rarity,
} from '@pokeranch/shared';
import { db } from '../../db/client';
import {
  battles,
  gachaLogs,
  gachaPity,
  pokedexEntries,
  pokemonInstances,
  pveProgress,
  userAchievements,
  users,
  wallets,
} from '../../db/schema';
import { cosmeticsOf } from '../achievements/service';
import { weekPoints } from '../arena/service';
import { GameError } from '../../lib/errors';
import { getRanks } from '../leaderboard/service';

const GEN_REGION = ['', 'Kanto', 'Johto', 'Hoenn', 'Sinnoh', 'Unys', 'Kalos', 'Alola', 'Galar', 'Paldea'];

const view = (m: {
  id: string;
  speciesId: number;
  stars: number;
  isShiny: boolean;
  level: number;
  awakening: number;
}) => ({
  id: m.id,
  speciesId: m.speciesId,
  stars: m.stars,
  isShiny: m.isShiny,
  level: m.level,
  awakening: m.awakening,
  power: computePower(m.speciesId, m.stars, m.level, m.awakening),
});

export async function getProfile(userId: string) {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u) throw new GameError(404, 'Dresseur introuvable.');
  const mons = (await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, userId))).map(
    (m) => ({
      ...m,
      ...view(m),
    }),
  );
  const byId = new Map(mons.map((m) => [m.id, m]));
  const strongest = [...mons].sort((a, b) => b.power - a.power);
  const chosen = u.showcase
    .map((id) => byId.get(id))
    .filter((m) => !!m)
    .slice(0, SOCIAL.showcaseSize);
  const showcaseAuto = chosen.length === 0;
  const showcase = (showcaseAuto ? strongest.slice(0, SOCIAL.showcaseSize) : chosen).map(view);

  const dex = await db
    .select({
      speciesId: pokedexEntries.speciesId,
      caught: pokedexEntries.caught,
      caughtShiny: pokedexEntries.caughtShiny,
    })
    .from(pokedexEntries)
    .where(eq(pokedexEntries.userId, userId));
  const caught = new Set(dex.filter((e) => e.caught).map((e) => e.speciesId));
  const dexByRegion = GEN_REGION.slice(1).map((region, i) => {
    // (a region's Pokédex also holds its regional forms)
    const ids = [...SPECIES.filter((s) => s.generation === i + 1), ...regionalsOfGen(i + 1)];
    return { region, caught: ids.filter((s) => caught.has(s.id)).length, total: ids.length };
  });
  const rarities = Object.fromEntries(
    RARITIES.map((r) => [
      r,
      { caught: 0, total: [...SPECIES, ...REGIONAL_FORMS].filter((s) => s.rarity === r).length },
    ]),
  ) as Record<Rarity, { caught: number; total: number }>;
  for (const id of caught) rarities[getSpecies(id).rarity].caught++;

  const [pity] = await db.select().from(gachaPity).where(eq(gachaPity.userId, userId));
  const [pve] = await db.select().from(pveProgress).where(eq(pveProgress.userId, userId));
  // Fights by mode and result (winner 0 = the player): one query, then dispatched below
  const fightRows = await db
    .select({ mode: battles.mode, winner: battles.winner, n: count() })
    .from(battles)
    .where(eq(battles.userId, userId))
    .groupBy(battles.mode, battles.winner);
  const byMode: Record<string, { won: number; lost: number }> = {};
  for (const r of fightRows) {
    // World fights against players: attacking a city ('raid') or an army in the field ('field')
    const group = r.mode === 'raid' || r.mode === 'field' ? 'pvp' : r.mode;
    const e = (byMode[group] ??= { won: 0, lost: 0 });
    if (r.winner === 0) e.won += r.n;
    else if (r.winner === 1) e.lost += r.n;
  }
  const won = { n: Object.values(byMode).reduce((t, e) => t + e.won, 0) };
  const lost = { n: Object.values(byMode).reduce((t, e) => t + e.lost, 0) };
  const [wallet] = await db
    .select({ earned: wallets.pokedollarsEarned })
    .from(wallets)
    .where(eq(wallets.userId, userId));
  // Balls opened, by kind of Ball (every opening is logged)
  const ballRows = await db
    .select({ ball: gachaLogs.ballType, n: count() })
    .from(gachaLogs)
    .where(eq(gachaLogs.userId, userId))
    .groupBy(gachaLogs.ballType);
  const ballsOpened: Record<string, number> = Object.fromEntries(ballRows.map((r) => [r.ball, r.n]));
  const badges = pve?.gymBadges ?? 0;
  const hardBadges = pve?.hardBadges ?? 0;
  const extremeBadges = pve?.extremeBadges ?? 0;
  const partner = u.partnerInstanceId ? byId.get(u.partnerInstanceId) : undefined;

  return {
    user: {
      id: u.id,
      pseudo: u.pseudo,
      avatar: u.avatar,
      createdAt: u.createdAt,
      starterSpeciesId: u.starterSpeciesId,
      partner: partner ? view(partner) : null,
      ...cosmeticsOf(u),
    },
    achievements: {
      unlocked: (await db.select().from(userAchievements).where(eq(userAchievements.userId, userId))).map(
        (r) => r.achievementId,
      ),
      total: ACHIEVEMENTS.length,
    },
    showcase,
    showcaseAuto,
    stats: {
      pokemon: mons.length,
      shinies: mons.filter((m) => m.isShiny).length,
      legendaries: mons.filter((m) => ['legendary', 'mythical'].includes(getSpecies(m.speciesId).rarity))
        .length,
      pokedex: caught.size,
      pokedexTotal: DEX_TOTAL,
      shinyDex: dex.filter((e) => e.caughtShiny).length,
      totalOpened: pity?.totalOpened ?? 0,
      /** Balls opened by kind of Ball */
      ballsOpened,
      power: mons.reduce((s, m) => s + m.power, 0),
      maxStars: mons.reduce((s, m) => Math.max(s, m.stars), 0),
      maxLevel: mons.reduce((s, m) => Math.max(s, m.level), 0),
      strongest: strongest[0] ? view(strongest[0]) : null,
      shinyCharm: caught.size >= DEX_TOTAL,
    },
    dexByRegion,
    rarities,
    pve: {
      badges,
      hardBadges,
      extremeBadges,
      gyms: GYMS.map((g) => ({
        index: g.index,
        region: g.region,
        leader: g.leader,
        badge: g.badge,
        badgeSprite: g.badgeSprite,
        isLeague: g.isLeague,
        type: g.type,
        beaten: badges > g.index,
      })),
      towerMaxFloor: pve?.towerMaxFloor ?? 0,
      wildWins: pve?.wildWins ?? 0,
      battlesWon: won?.n ?? 0,
      battlesLost: lost?.n ?? 0,
      /** Fights by mode: grass, gym, tower, camp (World camps), boss (World boss), pvp (World fights against players) */
      byMode,
      /** Pokédollars won since the beginning (an estimate for the time before the counter existed) */
      pokedollarsEarned: wallet?.earned ?? 0,
    },
    ranks: await getRanks(userId),
    arenaPoints: await weekPoints(userId),
  };
}

async function assertOwned(userId: string, ids: string[]) {
  if (!ids.length) return;
  const owned = await db
    .select({ id: pokemonInstances.id })
    .from(pokemonInstances)
    .where(and(eq(pokemonInstances.userId, userId), inArray(pokemonInstances.id, ids)));
  if (owned.length !== new Set(ids).size) throw new GameError(404, 'Pokémon introuvable.');
}

export async function setShowcase(userId: string, instanceIds: string[]) {
  if (instanceIds.length > SOCIAL.showcaseSize) throw new GameError(400, 'Vitrine pleine.');
  await assertOwned(userId, instanceIds);
  await db
    .update(users)
    .set({ showcase: [...new Set(instanceIds)] })
    .where(eq(users.id, userId));
  return { ok: true };
}

export async function updateProfile(userId: string, data: { partnerInstanceId?: string | null }) {
  if (data.partnerInstanceId) await assertOwned(userId, [data.partnerInstanceId]);
  const set: Partial<typeof users.$inferInsert> = {};
  if (data.partnerInstanceId !== undefined) set.partnerInstanceId = data.partnerInstanceId;
  if (Object.keys(set).length) await db.update(users).set(set).where(eq(users.id, userId));
  return { ok: true };
}
