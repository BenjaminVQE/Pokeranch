import { env } from '../../env';
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import { isAdminCached } from '../admin/access';
import {
  LEADERBOARDS,
  WEEKLY,
  WORLD,
  armySlots,
  computePower,
  worldPower,
  type LeaderboardId,
} from '@pokeranch/shared';
import { db } from '../../db/client';
import { buildings, cities, pokedexEntries, pokemonInstances, pveProgress, users } from '../../db/schema';
import { redis } from '../../lib/redis';
import { cosmeticsOf } from '../achievements/service';

const key = (board: LeaderboardId, suffix = '') => `lb:${board}${suffix}`;

/** Monday (Europe/Paris) of the current week, as YYYY-MM-DD */
let weekMemo: { at: number; key: string } | null = null;
export function weekKey(date = new Date()): string {
  // Asked on every action (points, rankings): the date maths is slow, the answer only changes once a week
  if (weekMemo && Math.abs(date.getTime() - weekMemo.at) < 10_000) return weekMemo.key;
  const key = computeWeekKey(date);
  weekMemo = { at: date.getTime(), key };
  return key;
}
function computeWeekKey(date: Date): string {
  const paris = new Date(date.toLocaleString('en-US', { timeZone: 'Europe/Paris' }));
  const day = (paris.getDay() + 6) % 7; // 0 = Monday
  paris.setDate(paris.getDate() - day);
  return `${paris.getFullYear()}-${String(paris.getMonth() + 1).padStart(2, '0')}-${String(paris.getDate()).padStart(2, '0')}`;
}
export const weeklyKey = (week = weekKey()) => key('weekly', `:${week}`);

/**
 * A tie on a board goes to whoever got there first: the stored score is the real one plus a fraction (below 1) that is
 * bigger the earlier `reachedAt` was. The score shown is always rounded down (`shown`).
 */
const withTieBreak = (score: number, reachedAt: Date | null | undefined) =>
  score > 0 && reachedAt ? score + (1 - reachedAt.getTime() / 1e13) : score;
const shown = (stored: number) => Math.floor(stored);

async function computeScores(userId: string) {
  const [dex] = await db
    .select({
      n: count(),
      // When the last species of the count was caught: the moment that number was reached
      at: sql<string | null>`max(${pokedexEntries.firstCaughtAt})`,
    })
    .from(pokedexEntries)
    .where(and(eq(pokedexEntries.userId, userId), eq(pokedexEntries.caught, true)));
  const [shiny] = await db
    .select({ n: count() })
    .from(pokedexEntries)
    .where(and(eq(pokedexEntries.userId, userId), eq(pokedexEntries.caughtShiny, true)));
  const mons = await db
    .select({
      s: pokemonInstances.speciesId,
      st: pokemonInstances.stars,
      l: pokemonInstances.level,
      a: pokemonInstances.awakening,
    })
    .from(pokemonInstances)
    .where(eq(pokemonInstances.userId, userId));
  const [pve] = await db
    .select({ tower: pveProgress.towerMaxFloor })
    .from(pveProgress)
    .where(eq(pveProgress.userId, userId));
  // World power: the best Pokémon the armies can hold, by what they are rather than their level
  const [bar] = await db
    .select({ level: sql<number>`coalesce(max(${buildings.level}), 0)::int` })
    .from(buildings)
    .where(and(eq(buildings.userId, userId), eq(buildings.type, 'barracks')));
  const held = armySlots(bar?.level ?? 0) * WORLD.armySize;
  const worldPow = mons
    .map((m) => worldPower(m.s, m.st, m.l, m.a))
    .sort((a, b) => b - a)
    .slice(0, held)
    .reduce((t, v) => t + v, 0);
  const [city] = await db.select({ k: cities.killPoints }).from(cities).where(eq(cities.userId, userId));
  return {
    // Only players who are in the World (they have a city) are ranked there
    worldPower: city ? worldPow : 0,
    kills: city?.k ?? 0,
    tower: pve?.tower ?? 0,
    pokedex: withTieBreak(dex?.n ?? 0, dex?.at ? new Date(dex.at) : null),
    shiny: shiny?.n ?? 0,
    power: mons.reduce((sum, m) => sum + computePower(m.s, m.st, m.l, m.a), 0),
  };
}

/** Recomputes a player's permanent scores and returns the boards where they just took the 1st place. */
const BOARDS = ['pokedex', 'shiny', 'power', 'tower', 'worldPower', 'kills'] as const;

export async function refreshUserScores(userId: string) {
  const improved: { board: LeaderboardId; rank: number }[] = [];
  // Admins play with cheats (gifts, badges): they are not in any ranking, it would skew it
  if (await isAdminCached(userId)) {
    for (const board of BOARDS) await redis.zrem(key(board), userId);
    return improved;
  }
  const scores = await computeScores(userId);
  for (const board of BOARDS) {
    const before = await redis.zrevrank(key(board), userId);
    await redis.zadd(key(board), scores[board], userId);
    const after = await redis.zrevrank(key(board), userId);
    // Only taking the 1st place is announced, at most once per hour per board (avoids chat spam)
    if (after === 0 && before !== 0 && scores[board] > 0) {
      const fresh = await redis.set(`lb:announced:${board}:${userId}`, '1', 'EX', 3600, 'NX');
      if (fresh) improved.push({ board, rank: 1 });
    }
  }
  return improved;
}

export async function addWeeklyPoints(userId: string, points: number) {
  if (points <= 0 || (await isAdminCached(userId))) return;
  const k = weeklyKey();
  await redis.zincrby(k, points, userId);
  await redis.expire(k, 60 * 60 * 24 * 21);
}

/**
 * What can still be counted this week for a farmable source (`pulls`, `grass`): the points given are cut at the weekly
 * ceiling. Returns the points that count (to be added by the caller).
 */
export async function capWeeklyPoints(userId: string, bucket: 'pulls' | 'grass', points: number) {
  if (points <= 0) return 0;
  const cap = WEEKLY.caps[bucket];
  const k = `lb:cap:${bucket}:${weekKey()}`;
  const used = Number((await redis.zscore(k, userId)) ?? 0);
  const given = Math.max(0, Math.min(points, cap - used));
  if (!given) return 0;
  await redis.zincrby(k, given, userId);
  await redis.expire(k, 60 * 60 * 24 * 21);
  return given;
}

/**
 * Points from the World. `farm` points (gathering, camps) are capped per week so that idle armies cannot take over the
 * board; the rest (fights against players) is not. Returns the points actually given.
 */
export async function grantWorldPoints(userId: string, amount: number, farm: boolean) {
  if (amount <= 0) return 0;
  let given = amount;
  if (farm) {
    const k = `lb:worldfarm:${weekKey()}`;
    const used = Number((await redis.zscore(k, userId)) ?? 0);
    given = Math.max(0, Math.min(amount, WEEKLY.world.farmCap - used));
    if (!given) return 0;
    await redis.zincrby(k, given, userId);
    await redis.expire(k, 60 * 60 * 24 * 21);
  }
  await addWeeklyPoints(userId, given);
  return given;
}

/** Rebuilds every permanent leaderboard from PostgreSQL (source of truth). */
export async function rebuildLeaderboards() {
  const all = await db.select({ id: users.id }).from(users);
  for (const board of BOARDS) await redis.del(key(board));
  for (const u of all) await refreshUserScores(u.id);
  return all.length;
}

export async function getLeaderboard(board: LeaderboardId, me: string, limit = 50) {
  const k = board === 'weekly' ? weeklyKey() : key(board);
  // Players with a score of 0 are not ranked
  // (a few more are read: admins, kept out of the rankings, may still be in the stored board)
  const raw = await redis.zrevrangebyscore(k, '+inf', '(0', 'WITHSCORES', 'LIMIT', 0, limit + 20);
  const entries: { userId: string; score: number }[] = [];
  for (let i = 0; i < raw.length; i += 2) {
    const userId = raw[i]!;
    if (!(await isAdminCached(userId))) entries.push({ userId, score: Number(raw[i + 1]) });
  }
  entries.length = Math.min(entries.length, limit);
  const ids = entries.map((e) => e.userId);
  const profiles = ids.length
    ? await db
        .select({
          id: users.id,
          pseudo: users.pseudo,
          avatar: users.avatar,
          titleAchievement: users.titleAchievement,
        })
        .from(users)
        .where(inArray(users.id, ids))
    : [];
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const meIsAdmin = await isAdminCached(me);
  const myScore = meIsAdmin ? 0 : Number((await redis.zscore(k, me)) ?? 0);
  const myRank = myScore > 0 ? await rankAmongPlayers(k, me) : null;
  return {
    board,
    meta: LEADERBOARDS[board],
    week: board === 'weekly' ? weekKey() : undefined,
    entries: entries
      .filter((e) => byId.has(e.userId))
      .map((e, i) => {
        const u = byId.get(e.userId)!;
        return {
          rank: i + 1,
          score: shown(e.score),
          user: { id: u.id, pseudo: u.pseudo, avatar: u.avatar, ...cosmeticsOf(u) },
        };
      }),
    me: myRank === null ? null : { rank: myRank + 1, score: shown(myScore) },
  };
}

/** 0-based rank of a player on a board, not counting the admins that may still be stored in it */
async function rankAmongPlayers(k: string, userId: string) {
  const rank = await redis.zrevrank(k, userId);
  if (rank === null) return null;
  if (!env.ADMIN_IDS.trim()) return rank;
  let ahead = 0;
  for (const id of await redis.zrevrange(k, 0, rank - 1)) if (await isAdminCached(id)) ahead++;
  return rank - ahead;
}

export async function getRanks(userId: string) {
  const out: Partial<Record<LeaderboardId, { rank: number; score: number } | null>> = {};
  const admin = await isAdminCached(userId);
  for (const board of [...BOARDS, 'weekly'] as const) {
    const k = board === 'weekly' ? weeklyKey() : key(board);
    if (admin) {
      out[board] = null;
      continue;
    }
    const [r, s] = await Promise.all([rankAmongPlayers(k, userId), redis.zscore(k, userId)]);
    out[board] = r === null || !Number(s) ? null : { rank: r + 1, score: shown(Number(s)) };
  }
  return out;
}
