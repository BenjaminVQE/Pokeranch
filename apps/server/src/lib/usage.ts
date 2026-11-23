import { sql } from 'drizzle-orm';
import { db } from '../db/client';
import { redis } from './redis';
import { isAdminCached } from '../modules/admin/access';
import { usageDaily } from '../db/schema';

/**
 * Usage statistics (what players open and do). Counted in memory and written in batches every half minute, so that
 * the game does not write to the database at every click.
 */
const buffer = new Map<string, number>();
let timer: NodeJS.Timeout | null = null;

export const usageDay = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

export function trackUsage(userId: string, feature: string) {
  const key = `${usageDay()}\t${feature.slice(0, 60)}\t${userId}`;
  buffer.set(key, (buffer.get(key) ?? 0) + 1);
  if (!timer) {
    timer = setInterval(() => void flushUsage().catch(() => undefined), 30_000);
    timer.unref();
  }
}

/** Writes what has been counted so far (the statistics read it first, so they are always up to date) */
export async function flushUsage() {
  if (!buffer.size) return;
  const rows = [...buffer.entries()];
  buffer.clear();
  try {
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500).map(([k, hits]) => {
        const [day, feature, userId] = k.split('\t') as [string, string, string];
        return { day, feature, userId, hits };
      });
      await db
        .insert(usageDaily)
        .values(chunk)
        .onConflictDoUpdate({
          target: [usageDaily.day, usageDaily.feature, usageDaily.userId],
          set: { hits: sql`${usageDaily.hits} + excluded.hits` },
        });
    }
  } catch (e) {
    // (a player deleted in between, or the database is away: the count of this batch is lost, nothing more)
    void e;
  }
}

/** Old rows go: three months are kept */
export async function pruneUsage(keepDays = 92) {
  const cutoff = usageDay(new Date(Date.now() - keepDays * 86_400_000));
  await db.delete(usageDaily).where(sql`${usageDaily.day} < ${cutoff}`);
}

/**
 * A fight: the Pokémon that took part (`mon:<species>`) and the talent of the partner that boosted the team
 * (`talent:<slug>`) are counted, for the statistics of what players use. Admins are left out.
 */
export async function trackFight(userId: string, speciesIds: number[], talentSlug?: string | null) {
  try {
    if (await isAdminCached(userId)) return;
    for (const id of new Set(speciesIds)) trackUsage(userId, `mon:${id}`);
    if (talentSlug) trackUsage(userId, `talent:${talentSlug}`);
  } catch {
    /* statistics never get in the way of a fight */
  }
}

/**
 * Pace of a player's actions (to spot scripts): for every action that changes the game, the time since the previous one.
 * Kept per day in Redis: how many actions, the hours of the day they happened in, and the statistics of the gaps
 * (sum, sum of squares, shortest, how many under 0.4 s).
 */
export const paceKey = (day: string, userId: string) => `pace:${day}:${userId}`;
export async function trackPace(userId: string, now = Date.now()) {
  const k = paceKey(usageDay(new Date(now)), userId);
  const last = Number((await redis.hget(k, 'last')) ?? 0);
  const dt = last ? now - last : 0;
  const hour = Number(
    new Date(now).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Paris' }),
  );
  const pipe = redis
    .pipeline()
    .hincrby(k, 'n', 1)
    .hset(k, `h${hour % 24}`, 1)
    .hset(k, 'last', String(now));
  // Gaps longer than ten minutes are pauses, not rhythm
  if (dt > 0 && dt < 600_000) {
    pipe
      .hincrby(k, 'm', 1)
      .hincrbyfloat(k, 'sdt', dt)
      .hincrbyfloat(k, 'sdt2', dt * dt);
    if (dt < 400) pipe.hincrby(k, 'fast', 1);
    const min = Number((await redis.hget(k, 'min')) ?? Infinity);
    if (dt < min) pipe.hset(k, 'min', String(dt));
  }
  pipe.expire(k, 40 * 24 * 3600);
  await pipe.exec();
}

/** Switching the Pokémon of the team (to level up the next one): how many times, and how fast one follows another */
export const swapKey = (day: string, userId: string) => `swap:${day}:${userId}`;
export async function trackSwap(userId: string, now = Date.now()) {
  const k = swapKey(usageDay(new Date(now)), userId);
  const last = Number((await redis.hget(k, 'last')) ?? 0);
  const dt = last ? now - last : 0;
  const pipe = redis.pipeline().hincrby(k, 'n', 1).hset(k, 'last', String(now));
  if (dt > 0 && dt < 600_000) {
    pipe.hincrby(k, 'm', 1).hincrbyfloat(k, 'sdt', dt);
    if (dt < 3000) pipe.hincrby(k, 'fast', 1);
    const min = Number((await redis.hget(k, 'min')) ?? Infinity);
    if (dt < min) pipe.hset(k, 'min', String(dt));
  }
  pipe.expire(k, 40 * 24 * 3600);
  await pipe.exec();
}

/** The browsers (user agents) each player uses, with when each was last seen: a script rarely looks like a browser */
export const agentKey = (userId: string) => `ua:${userId}`;
const agentSeen = new Map<string, number>();
export async function trackAgent(userId: string, ua: string | undefined, now = Date.now()) {
  const agent = (ua ?? '(aucun)').slice(0, 300);
  const memo = `${userId}|${agent}`;
  // Written at most every ten minutes per player and browser
  if (now - (agentSeen.get(memo) ?? 0) < 600_000) return;
  if (agentSeen.size > 20_000) agentSeen.clear();
  agentSeen.set(memo, now);
  const k = agentKey(userId);
  await redis.hset(k, agent, String(now));
  await redis.expire(k, 40 * 24 * 3600);
}
