import { WORLD, campFatigueFactor } from '@pokeranch/shared';
import { redis } from './redis';

/**
 * Camp fatigue of a player: it grows with every fight against a wild camp and goes away with time (kept in Redis as a
 * value and the moment it was written; the recovery is computed when it is read).
 */
const key = (userId: string) => `camp:fatigue:${userId}`;

export async function readCampFatigue(userId: string, now = new Date()) {
  const raw = await redis.hgetall(key(userId));
  const stored = Number(raw.v ?? 0);
  const since = Math.max(0, now.getTime() - Number(raw.t ?? now.getTime()));
  const value = Math.max(0, stored - (since / 3_600_000) * WORLD.camps.fatigue.recoverPerHour);
  return { value, factor: campFatigueFactor(value) };
}

/** A fight against a camp: what the camp pays is decided by the fatigue BEFORE it, then the fatigue grows */
export async function takeCampFatigue(userId: string, now = new Date()) {
  const before = await readCampFatigue(userId, now);
  const next = before.value + WORLD.camps.fatigue.perFight;
  await redis.hset(key(userId), { v: String(next), t: String(now.getTime()) });
  await redis.expire(key(userId), 24 * 3600);
  return before;
}
