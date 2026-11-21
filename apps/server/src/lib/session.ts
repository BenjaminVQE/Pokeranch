import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../env';
import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { users } from '../db/schema';
import { redis } from './redis';
import { GameError } from './errors';

const TTL = 60 * 60 * 24 * 30;
export const SESSION_COOKIE = 'sid';

export async function createSession(reply: FastifyReply, userId: string) {
  const [u] = await db.select({ bannedAt: users.bannedAt }).from(users).where(eq(users.id, userId));
  if (u?.bannedAt) throw new GameError(403, 'Ce compte est suspendu.');
  const token = randomBytes(32).toString('base64url');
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
