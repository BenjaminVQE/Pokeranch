import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  BALL_TYPES,
  BATTLE,
  gainsXp,
  GYMS,
  EXTREME_GYM,
  GYMS_BY_MODE,
  GYMS_EXTREME,
  GYMS_HARD,
  HARD_GYM,
  type GymMode,
  PVE_REWARDS,
  grassPokedollars,
  WEEKLY,
  ZONE_BY_ID,
  ZONES,
  applyXp,
  computePower,
  rollWild,
  simulateBattle,
  talentBattle,
  talentOf,
  towerFloor,
  type BallType,
  type BattleMon,
} from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import { battles, pokedexEntries, pokemonInstances, pveProgress, users, wallets } from '../../db/schema';
import { addBalls, addPokedollars, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { evolveByLevel } from '../../lib/evolve';
import { gameEvents } from '../../lib/events';
import { withIdempotency } from '../../lib/idempotency';
import { cryptoRandom } from '../../lib/rng';
import { getAwakeningTuning, getTowerTuning } from '../../lib/settings';
import { trackFight } from '../../lib/usage';
import { capWeeklyPoints } from '../leaderboard/service';
import { redis } from '../../lib/redis';
import { getBalls } from '../player/service';
import { nextDigReset, parisDay } from '../mining/service';

type Mode = 'grass' | 'gym' | 'tower';

async function getProgress(tx: Tx | typeof db, userId: string, lock = false) {
  await tx.insert(pveProgress).values({ userId }).onConflictDoNothing();
  const q = tx.select().from(pveProgress).where(eq(pveProgress.userId, userId));
  const [p] = lock ? await q.for('update') : await q;
  return p!;
}

/** The player's team: chosen instances that still exist, otherwise the 3 strongest Pokémon. */
async function loadTeam(tx: Tx | typeof db, userId: string, lock = false) {
  const [u] = await tx.select({ team: users.pveTeam }).from(users).where(eq(users.id, userId));
  const all = await tx.select().from(pokemonInstances).where(eq(pokemonInstances.userId, userId));
  let team = (u?.team ?? []).map((id) => all.find((m) => m.id === id)).filter((m) => !!m);
  if (!team.length)
    team = [...all]
      .sort(
        (a, b) =>
          computePower(b.speciesId, b.stars, b.level, b.awakening) -
          computePower(a.speciesId, a.stars, a.level, a.awakening),
      )
      .slice(0, BATTLE.teamSize);
  if (lock && team.length)
    await tx
      .select({ id: pokemonInstances.id })
      .from(pokemonInstances)
      .where(
        inArray(
          pokemonInstances.id,
          team.map((m) => m.id),
        ),
      )
      .for('update');
  return team;
}

/** The player's partner (if still owned) and its talent. */
async function loadPartner(tx: Tx | typeof db, userId: string) {
  const [u] = await tx.select({ id: users.partnerInstanceId }).from(users).where(eq(users.id, userId));
  if (!u?.id) return null;
  const [m] = await tx
    .select()
    .from(pokemonInstances)
    .where(and(eq(pokemonInstances.id, u.id), eq(pokemonInstances.userId, userId)));
  if (!m) return null;
  return {
    instanceId: m.id,
    speciesId: m.speciesId,
    shiny: m.isShiny,
    stars: m.stars,
    talent: talentOf(m.speciesId, m.stars),
  };
}

async function registerSeen(tx: Tx, userId: string, speciesIds: number[]) {
  if (!speciesIds.length) return;
  await tx
    .insert(pokedexEntries)
    .values(
      [...new Set(speciesIds)].map((speciesId) => ({
        userId,
        speciesId,
        seen: true,
        caught: false,
        isNew: false,
      })),
    )
    .onConflictDoNothing();
}

/** Rematches of already cleared Arenas: a few a day, so that the tall grass stays the way to make money */
const rematchKey = (userId: string) => `gym:rematch:${userId}:${parisDay(new Date())}`;
async function rematchesLeft(userId: string) {
  const used = Number((await redis.get(rematchKey(userId))) ?? 0);
  return {
    left: Math.max(0, PVE_REWARDS.gymRematchesPerDay - used),
    max: PVE_REWARDS.gymRematchesPerDay,
    resetsAt: nextDigReset().toISOString(),
  };
}

export async function getPveState(userId: string) {
  const [w] = await db.select().from(wallets).where(eq(wallets.userId, userId));
  if (!w) throw new GameError(404, 'Joueur introuvable.');
  const p = await getProgress(db, userId);
  const towerTuning = await getTowerTuning();
  const team = await loadTeam(db, userId);
  return {
    badges: p.gymBadges,
    towerMaxFloor: p.towerMaxFloor,
    wildWins: p.wildWins,
    team: team.map((m) => m.id),
    zones: ZONES.map((z) => ({ ...z, unlocked: p.gymBadges >= z.requiredBadges })),
    gyms: GYMS.map((g) => ({ ...g, beaten: p.gymBadges > g.index, unlocked: p.gymBadges >= g.index })),
    // Hard mode: the same Arenas, much harder, once all of them are cleared
    hard: {
      unlocked: p.gymBadges >= GYMS.length,
      badges: p.hardBadges,
      gyms:
        p.gymBadges >= GYMS.length
          ? GYMS_HARD.map((g) => ({
              ...g,
              beaten: p.hardBadges > g.index,
              unlocked: p.hardBadges >= g.index,
            }))
          : [],
    },
    // Extreme mode: a third time, once every Hard Arena is cleared
    extreme: {
      unlocked: p.hardBadges >= GYMS.length,
      badges: p.extremeBadges,
      gyms:
        p.hardBadges >= GYMS.length
          ? GYMS_EXTREME.map((g) => ({
              ...g,
              beaten: p.extremeBadges > g.index,
              unlocked: p.extremeBadges >= g.index,
            }))
          : [],
    },
    nextFloor: towerFloor(p.towerMaxFloor + 1, towerTuning),
    towerTuning,
    rematch: await rematchesLeft(userId),
    partner: await loadPartner(db, userId),
  };
}

export async function setTeam(userId: string, instanceIds: string[]) {
  const ids = [...new Set(instanceIds)].slice(0, BATTLE.teamSize);
  const owned = await db
    .select({ id: pokemonInstances.id })
    .from(pokemonInstances)
    .where(and(eq(pokemonInstances.userId, userId), inArray(pokemonInstances.id, ids)));
  if (owned.length !== ids.length) throw new GameError(404, 'Pokémon introuvable.');
  await db.update(users).set({ pveTeam: ids }).where(eq(users.id, userId));
  return { team: ids };
}

interface BattleOpts {
  mode: Mode;
  ref: string;
  enemy: BattleMon[];
  trainer: boolean;
  /** Rewards granted on victory, computed by the caller (inside the transaction) */
  onWin: (
    tx: Tx,
  ) => Promise<{ pokedollars?: number; balls?: Partial<Record<BallType, number>>; [k: string]: unknown }>;
}

/** Shared flow: lock, simulate, XP, rewards, store the battle. */
export async function fight(
  userId: string,
  idempotencyKey: string,
  getOpts: (tx: Tx) => Promise<BattleOpts>,
) {
  return withIdempotency(userId, idempotencyKey, async (tx) => {
    await lockWallet(tx, userId);
    const opts = await getOpts(tx);
    const team = await loadTeam(tx, userId, true);
    if (!team.length) throw new GameError(400, 'Il te faut au moins un Pokémon !');

    const player: BattleMon[] = team.map((m) => ({
      speciesId: m.speciesId,
      level: m.level,
      stars: m.stars,
      awakening: m.awakening,
      shiny: m.isShiny,
      instanceId: m.id,
    }));
    // The partner's talent boosts the whole team (it does not need to fight)
    const partner = await loadPartner(tx, userId);
    const talent = talentBattle(partner?.speciesId ?? null, partner?.stars ?? 1);
    const bonus = partner?.talent.rewards ?? { xp: 0, money: 0, ballChance: 0 };
    const seed = Math.floor(cryptoRandom() * 2 ** 31);
    const result = simulateBattle(player, opts.enemy, seed, talent.mods, talent.weather);
    const xpBonus = 1 + bonus.xp;
    const moneyBonus = 1 + bonus.money;
    const won = result.winner === 0;

    // XP for every team member, based on the enemies defeated
    const defeatedLevels = result.kos[0]!.reduce((s, i) => s + opts.enemy[i]!.level, 0);
    const gained = Math.round(
      defeatedLevels *
        BATTLE.xpPerEnemyLevel *
        (opts.trainer ? BATTLE.trainerXpBonus : 1) *
        (won ? 1 : BATTLE.defeatXpFactor) *
        xpBonus,
    );
    const xp = [];
    const awakeTuning = await getAwakeningTuning();
    for (const m of team) {
      // A Pokémon at the maximum level gains nothing more, unless it is a 6-star one that can still awaken (its gauge fills)
      const mine = gainsXp(m.level, m.stars, m.awakening) ? gained : 0;
      const next = applyXp(m.level, m.xp, mine, { stars: m.stars, rank: m.awakening, tuning: awakeTuning });
      if (mine > 0)
        await tx
          .update(pokemonInstances)
          .set({ level: next.level, xp: next.xp })
          .where(eq(pokemonInstances.id, m.id));
      // Evolution by level: it happens as soon as the level calls for it
      const evolvedTo = next.level > m.level ? await evolveByLevel(tx, m.id, m.speciesId, next.level) : null;
      xp.push({
        instanceId: m.id,
        speciesId: m.speciesId,
        gained: mine,
        levelBefore: m.level,
        levelAfter: next.level,
        xp: next.xp,
        // (its awakening rank: at the maximum level the XP fills the awakening gauge, the recap shows it)
        awakening: m.awakening,
        ...(evolvedTo ? { evolvedTo } : {}),
      });
    }

    // Partner + talent are stored with the battle so it can be replayed exactly
    const rewards: Record<string, unknown> = {
      won,
      xp,
      pokedollars: 0,
      balls: {},
      partner: partner
        ? {
            speciesId: partner.speciesId,
            stars: partner.stars,
            talent: partner.talent.slug,
            weather: talent.weather,
          }
        : null,
    };
    if (won) {
      const r = await opts.onWin(tx);
      if (r.pokedollars) r.pokedollars = Math.round(r.pokedollars * moneyBonus);
      Object.assign(rewards, r);
      // Ramassage: the partner may find a Poké Ball
      if (bonus.ballChance && cryptoRandom() < bonus.ballChance) {
        r.balls = { ...r.balls, poke: (r.balls?.poke ?? 0) + 1 };
        rewards.foundBall = true;
      }
      Object.assign(rewards, { balls: r.balls ?? {} });
      if (r.pokedollars) await addPokedollars(tx, userId, r.pokedollars);
      for (const b of BALL_TYPES) if (r.balls?.[b]) await addBalls(tx, userId, b, r.balls[b]!);
    }
    await registerSeen(
      tx,
      userId,
      opts.enemy.map((m) => m.speciesId),
    );

    const [row] = await tx
      .insert(battles)
      .values({
        userId,
        mode: opts.mode,
        ref: opts.ref,
        seed,
        playerTeam: player,
        enemyTeam: opts.enemy,
        winner: result.winner,
        rewards,
      })
      .returning({ id: battles.id });
    const [wallet] = await tx
      .select({ pokedollars: wallets.pokedollars })
      .from(wallets)
      .where(eq(wallets.userId, userId));

    return {
      battleId: row!.id,
      mode: opts.mode,
      ref: opts.ref,
      player,
      enemy: opts.enemy,
      result,
      rewards,
      pokedollars: wallet!.pokedollars,
      balls: await getBalls(tx, userId),
      partner,
      replayed: false,
    };
  });
}

function afterBattle(userId: string, r: Awaited<ReturnType<typeof fight>>) {
  if (r.replayed) return;
  void trackFight(
    userId,
    r.player.map((m) => m.speciesId),
    r.partner?.talent.slug,
  );
  const won = r.result.winner === 0;
  const points = won ? ((WEEKLY.pointsPerWin as Record<string, number>)[r.mode] ?? 0) : 0;
  // The tall grass is farmed: its points stop counting at a weekly ceiling
  void (r.mode === 'grass' ? capWeeklyPoints(userId, 'grass', points) : Promise.resolve(points)).then(
    (weeklyPoints) => gameEvents.emit('progress', { userId, weeklyPoints, newSpecies: [] }),
  );
}

export async function fightGrass(userId: string, zoneId: string, key: string) {
  const zone = ZONE_BY_ID[zoneId];
  if (!zone) throw new GameError(400, 'Zone inconnue.');
  const r = await fight(userId, key, async (tx) => {
    const p = await getProgress(tx, userId, true);
    if (p.gymBadges < zone.requiredBadges)
      throw new GameError(400, `Il te faut ${zone.requiredBadges} badge(s) pour cette zone.`);
    const wild = rollWild(zone, cryptoRandom);
    return {
      mode: 'grass',
      ref: zone.id,
      enemy: [{ speciesId: wild.speciesId, level: wild.level, stars: 1, shiny: wild.shiny }],
      trainer: false,
      onWin: async (t) => {
        await t
          .update(pveProgress)
          .set({ wildWins: sql`${pveProgress.wildWins} + 1` })
          .where(eq(pveProgress.userId, userId));
        return { pokedollars: grassPokedollars(wild.level) };
      },
    };
  });
  afterBattle(userId, r);
  return r;
}

export async function fightGym(userId: string, gymIndex: number, key: string, mode: GymMode = 'normal') {
  const hard = mode === 'hard';
  const extreme = mode === 'extreme';
  const gym = GYMS_BY_MODE[mode][gymIndex];
  if (!gym) throw new GameError(400, 'Arène inconnue.');
  let firstClear = false;
  let counted = false;
  const r = await fight(userId, key, async (tx) => {
    const p = await getProgress(tx, userId, true);
    // Hard mode opens once every Arena is cleared; it has its own progress
    if (hard && p.gymBadges < GYMS.length)
      throw new GameError(400, 'Le mode Hard s’ouvre quand toutes les Arènes sont terminées.');
    if (extreme && p.hardBadges < GYMS.length)
      throw new GameError(400, 'Le mode Extrême s’ouvre quand toutes les Arènes Hard sont terminées.');
    const done = extreme ? p.extremeBadges : hard ? p.hardBadges : p.gymBadges;
    // An Arena already cleared is a rematch: limited per day (checked under the player's lock, so two clicks cannot slip by)
    if (gymIndex < done) {
      const k = rematchKey(userId);
      if (Number((await redis.get(k)) ?? 0) >= PVE_REWARDS.gymRematchesPerDay)
        throw new GameError(
          429,
          `Plus de revanche aujourd’hui (${PVE_REWARDS.gymRematchesPerDay} par jour) : va dans les Hautes herbes, elles reviennent demain !`,
        );
      await redis.incr(k);
      await redis.expire(k, 60 * 60 * 48);
      counted = true;
    }
    if (gymIndex > done) {
      const prev = GYMS[done];
      throw new GameError(
        400,
        extreme
          ? 'Bats d’abord les Arènes Extrême précédentes.'
          : hard
            ? 'Bats d’abord les Arènes Hard précédentes.'
            : prev && prev.regionIndex < gym.regionIndex
              ? `Termine d’abord la région ${prev.region} pour débloquer ${gym.region}.`
              : gym.isLeague
                ? 'Bats d’abord les membres précédents de la Ligue.'
                : 'Bats d’abord les Champions précédents.',
      );
    }
    firstClear = gymIndex === done;
    return {
      mode: 'gym',
      ref: extreme ? `x${gymIndex}` : hard ? `h${gymIndex}` : String(gymIndex),
      enemy: gym.team,
      trainer: true,
      onWin: async (t) => {
        if (firstClear) {
          await t
            .update(pveProgress)
            .set(
              extreme
                ? { extremeBadges: gymIndex + 1 }
                : hard
                  ? { hardBadges: gymIndex + 1 }
                  : { gymBadges: gymIndex + 1 },
            )
            .where(eq(pveProgress.userId, userId));
          return {
            ...gym.reward,
            badge: gym.badge,
            badgeSprite: gym.badgeSprite,
            firstClear: true,
            hard,
            extreme,
          };
        }
        const lv = gym.team.reduce((s, m) => s + m.level, 0);
        const factor = extreme ? EXTREME_GYM.repeatFactor : hard ? HARD_GYM.repeatFactor : 1;
        return {
          pokedollars: lv * PVE_REWARDS.gymRepeatPokedollarsPerLevel * factor,
          firstClear: false,
          hard,
          extreme,
        };
      },
    };
  }).catch(async (e) => {
    // The fight did not happen (error after the check): the rematch is given back
    if (counted) await redis.decr(rematchKey(userId));
    throw e;
  });
  afterBattle(userId, r);
  // A region's Champion is beaten for the first time: announce it
  if (!r.replayed && r.result.winner === 0 && firstClear && gym.isChampion && mode === 'normal')
    gameEvents.emit('announce', { kind: 'gym', userId, gymIndex });
  return r;
}

export async function fightTower(userId: string, key: string) {
  let floor = 0;
  const tuning = await getTowerTuning();
  const r = await fight(userId, key, async (tx) => {
    const p = await getProgress(tx, userId, true);
    floor = p.towerMaxFloor + 1;
    return {
      mode: 'tower',
      ref: String(floor),
      enemy: towerFloor(floor, tuning).team,
      trainer: true,
      onWin: async (t) => {
        await t.update(pveProgress).set({ towerMaxFloor: floor }).where(eq(pveProgress.userId, userId));
        return {
          pokedollars: PVE_REWARDS.towerPokedollars(floor, tuning),
          balls: PVE_REWARDS.towerBalls(floor),
          floor,
        };
      },
    };
  });
  afterBattle(userId, r);
  if (!r.replayed && r.result.winner === 0 && floor % 50 === 0)
    gameEvents.emit('announce', { kind: 'tower', userId, floor });
  return r;
}

export async function recentBattles(userId: string) {
  return db
    .select({
      id: battles.id,
      mode: battles.mode,
      ref: battles.ref,
      winner: battles.winner,
      createdAt: battles.createdAt,
    })
    .from(battles)
    .where(eq(battles.userId, userId))
    .orderBy(desc(battles.id))
    .limit(20);
}
