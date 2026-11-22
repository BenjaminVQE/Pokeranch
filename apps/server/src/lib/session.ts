import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../env';
import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { users } from '../db/schema';
import { redis } from './redis';
import { GameError } from './errors';
import { claimWindow } from './activeWindow';

const TTL = 60 * 60 * 24 * 30;
export const SESSION_COOKIE = 'sid';

export async function createSession(reply: FastifyReply, userId: string) {
  const [u] = await db.select({ bannedAt: users.bannedAt }).from(users).where(eq(users.id, userId));
  if (u?.bannedAt) throw new GameError(403, 'Ce compte est suspendu.');
  const token = randomBytes(32).toString('base64url');
  // One session per account: the places where the player was signed in are signed out (their window is told, and goes
  // back to the sign-in page)
  if (env.SINGLE_SESSION) {
    const before = await redis.smembers(`usess:${userId}`);
    const alive = (await Promise.all(before.map((t) => redis.exists(`sess:${t}`)))).some(Boolean);
    await destroyUserSessions(userId);
    if (alive) await kickWindows(userId);
  }
  await redis.set(`sess:${token}`, userId, 'EX', TTL);
  // Index of a player's sessions, to be able to sign them all out (password change)
  await redis.sadd(`usess:${userId}`, token);
  await redis.expire(`usess:${userId}`, TTL);
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    signed: true,
    maxAge: TTL,
  });
}

function readToken(req: FastifyRequest): string | null {
  const raw = req.cookies[SESSION_COOKIE];
  if (!raw) return null;
  const un = req.unsignCookie(raw);
  return un.valid ? un.value : null;
}

export async function getSessionUserId(req: FastifyRequest): Promise<string | null> {
  const token = readToken(req);
  return token ? redis.get(`sess:${token}`) : null;
}

export async function destroySession(req: FastifyRequest, reply: FastifyReply) {
  const token = readToken(req);
  if (token) await redis.del(`sess:${token}`);
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

declare module 'fastify' {
  interface FastifyRequest {
    userId: string;
  }
}

/** preHandler: rejects unauthenticated requests and sets req.userId */
export async function requireAuth(req: FastifyRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) throw new GameError(401, 'Non connecté.');
  req.userId = userId;
  // One window at a time: the id of the window that asks comes with the request (a request without one, such as a script
  // or the tests, is not concerned)
  const clientId = req.headers['x-client-id'];
  if (env.SINGLE_WINDOW && typeof clientId === 'string' && clientId && clientId.length <= 64) {
    if (!(await claimWindow(userId, clientId)))
      throw new GameError(409, 'Le jeu est ouvert dans une autre fenêtre.', { code: 'other_window' });
  }
}

/** Signs a player out everywhere, optionally keeping the session of the request that asks for it */
export async function destroyUserSessions(userId: string, keep?: string | null) {
  const tokens = await redis.smembers(`usess:${userId}`);
  const drop = tokens.filter((t) => t !== keep);
  if (drop.length) {
    await redis.del(...drop.map((t) => `sess:${t}`));
    await redis.srem(`usess:${userId}`, ...drop);
  }
}

/** The token of the current request's session (to keep it when the other ones are revoked) */
export const currentSessionToken = (req: FastifyRequest) => readToken(req);

/** Tells the windows of a player that their session is over (a sign-in elsewhere took its place), and cuts their sockets */
async function kickWindows(userId: string) {
  const { getIo } = await import('../modules/chat/service');
  const io = getIo();
  io?.to(`user:${userId}`).emit('session:replaced');
  io?.in(`user:${userId}`).disconnectSockets(true);
}
