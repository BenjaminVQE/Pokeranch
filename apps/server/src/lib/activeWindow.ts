import { redis } from './redis';

/**
 * One window of the game at a time per account. Every window of the game has an id (sent with each request); the one
 * that is active is kept in Redis for a short time, renewed by everything it does. Another window is refused (the
 * player is told, and can take over). A window that closes releases its claim; if it cannot, the claim expires.
 */
const key = (userId: string) => `win:${userId}`;
const TTL_SECONDS = 45;

/** True when this window is the active one (it becomes it when nobody is) */
export async function claimWindow(userId: string, clientId: string): Promise<boolean> {
  if (await redis.set(key(userId), clientId, 'EX', TTL_SECONDS, 'NX')) return true;
  const current = await redis.get(key(userId));
  if (current === clientId) {
    await redis.expire(key(userId), TTL_SECONDS);
    return true;
  }
  if (current === null) return claimWindow(userId, clientId); // it expired between the two calls
  return false;
}

/** This window becomes the active one, whoever was */
export async function takeOverWindow(userId: string, clientId: string) {
  await redis.set(key(userId), clientId, 'EX', TTL_SECONDS);
}

/** A window that closes gives up its place (only if it still is the active one) */
export async function releaseWindow(userId: string, clientId: string) {
  if ((await redis.get(key(userId))) === clientId) await redis.del(key(userId));
}
