import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  CINEMATIC_IDS,
  changePasswordSchema,
  devLoginSchema,
  forgotPasswordSchema,
  loginSchema,
  RATE_LIMITS,
  pseudoSchema,
  registerSchema,
  resetPasswordSchema,
} from '@pokeranch/shared';
import { eq, sql } from 'drizzle-orm';
import { env } from '../../env';
import { db } from '../../db/client';
import { users } from '../../db/schema';
import { releaseWindow, takeOverWindow } from '../../lib/activeWindow';
import {
  createSession,
  currentSessionToken,
  destroySession,
  getSessionUserId,
  requireAuth,
} from '../../lib/session';
import { GameError } from '../../lib/errors';
import { notifyAchievements } from '../achievements/notify';
import { discordLinked, linkDiscord, provisionalPseudo, setPseudo, upsertUser } from './service';
import { isAdmin } from '../admin/access';
import {
  changePassword,
  hasPassword,
  loginWithEmail,
  registerWithEmail,
  requestPasswordReset,
  resetPassword,
} from './email';

const DISCORD = 'https://discord.com/api/v10';
const redirectUri = () => `${env.PUBLIC_URL}/api/auth/discord/callback`;
const GOOGLE_REDIRECT = () => `${env.PUBLIC_URL}/api/auth/google/callback`;
const authRateLimit = { config: { rateLimit: { max: RATE_LIMITS.authPerMinute, timeWindow: '1 minute' } } };

export async function authRoutes(app: FastifyInstance) {
  app.get('/api/auth/config', async () => ({
    discord: Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET),
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    email: true,
    devLogin: env.DEV_LOGIN,
  }));

  app.get('/api/auth/discord', authRateLimit, async (req, reply) => {
    if (!env.DISCORD_CLIENT_ID) throw new GameError(503, 'Discord OAuth non configuré.');
    // `?link=1`: a signed-in player links their Discord account to the account they already have
    if ((req.query as { link?: string }).link) {
      const userId = await getSessionUserId(req);
      if (!userId) throw new GameError(401, 'Connecte-toi d’abord.');
      reply.setCookie('oauth_link', userId, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        signed: true,
        maxAge: 600,
      });
    } else reply.clearCookie('oauth_link', { path: '/' });
    const state = randomBytes(16).toString('base64url');
    reply.setCookie('oauth_state', state, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      signed: true,
      maxAge: 600,
    });
    const params = new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      redirect_uri: redirectUri(),
      response_type: 'code',
      scope: 'identify',
      state,
      prompt: 'none',
    });
    return reply.redirect(`https://discord.com/oauth2/authorize?${params}`);
  });

  app.get('/api/auth/discord/callback', authRateLimit, async (req, reply) => {
    const { code, state } = req.query as { code?: string; state?: string };
    const saved = req.cookies.oauth_state ? req.unsignCookie(req.cookies.oauth_state) : null;
    reply.clearCookie('oauth_state', { path: '/' });
    if (!code || !state || !saved?.valid || saved.value !== state)
      return reply.redirect('/?error=oauth_state');

    const tokenRes = await fetch(`${DISCORD}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID,
        client_secret: env.DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri(),
      }),
    });
    if (!tokenRes.ok) return reply.redirect('/?error=oauth_token');
    const { access_token } = (await tokenRes.json()) as { access_token: string };
    const auth = { headers: { Authorization: `Bearer ${access_token}` } };

    const me = (await (await fetch(`${DISCORD}/users/@me`, auth)).json()) as { id: string };
    // Linking to the account the player is signed in to (the cookie was set when they pressed « Associer »)
    const linkCookie = req.cookies.oauth_link ? req.unsignCookie(req.cookies.oauth_link) : null;
    reply.clearCookie('oauth_link', { path: '/' });
    if (linkCookie?.valid && linkCookie.value) {
      const sessionUser = await getSessionUserId(req);
      if (sessionUser !== linkCookie.value) return reply.redirect('/?link=error#/settings');
      try {
        await linkDiscord(sessionUser, me.id);
      } catch (e) {
        if (e instanceof GameError) return reply.redirect('/?link=taken#/settings');
        throw e;
      }
      await notifyAchievements(sessionUser);
      return reply.redirect('/?link=ok#/settings');
    }
    // Neither the Discord name nor the picture is used: the player picks a pseudo of their own
    const user = await upsertUser(me.id, provisionalPseudo());
    // The « La discord ! » achievement (title + gift) is granted right at the first Discord login
    await notifyAchievements(user.id);
    try {
      await createSession(reply, user.id);
    } catch (e) {
      if (e instanceof GameError && e.status === 403) return reply.redirect('/?error=banned');
      throw e;
    }
    return reply.redirect('/');
  });

  // ---- Google ------------------------------------------------------------------------------------------------
  // Only the "openid profile" scopes are requested: no e-mail address is ever received or stored. The account is
  // keyed by Google's stable `sub` id (`google:<sub>`), like Discord accounts are keyed by their Discord id.
  app.get('/api/auth/google', authRateLimit, async (_req, reply) => {
    if (!env.GOOGLE_CLIENT_ID) throw new GameError(503, 'Google OAuth non configuré.');
    const state = randomBytes(16).toString('base64url');
    reply.setCookie('oauth_state', state, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      signed: true,
      maxAge: 600,
    });
    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: GOOGLE_REDIRECT(),
      response_type: 'code',
      scope: 'openid profile',
      state,
      prompt: 'select_account',
    });
    return reply.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  });

  app.get('/api/auth/google/callback', authRateLimit, async (req, reply) => {
    const { code, state, error } = req.query as { code?: string; state?: string; error?: string };
    const saved = req.cookies.oauth_state ? req.unsignCookie(req.cookies.oauth_state) : null;
    reply.clearCookie('oauth_state', { path: '/' });
    if (error === 'access_denied') return reply.redirect('/?error=oauth_denied');
    if (!code || !state || !saved?.valid || saved.value !== state)
      return reply.redirect('/?error=oauth_state');

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
        redirect_uri: GOOGLE_REDIRECT(),
      }),
    });
    if (!tokenRes.ok) return reply.redirect('/?error=oauth_token');
    const { access_token } = (await tokenRes.json()) as { access_token: string };
    const meRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    if (!meRes.ok) return reply.redirect('/?error=oauth_token');
    const me = (await meRes.json()) as { sub?: string };
    if (!me.sub) return reply.redirect('/?error=oauth_token');
    // Neither the Google name nor the picture is kept: the player picks a pseudo of their own
    const user = await upsertUser(`google:${me.sub}`, provisionalPseudo());
    await notifyAchievements(user.id);
    try {
      await createSession(reply, user.id);
    } catch (e) {
      if (e instanceof GameError && e.status === 403) return reply.redirect('/?error=banned');
      throw e;
    }
    return reply.redirect('/');
  });

  // ---- E-mail + password -------------------------------------------------------------------------------------
  app.post('/api/auth/register', authRateLimit, async (req, reply) => {
    const b = registerSchema.parse(req.body);
    const user = await registerWithEmail(b.email, b.password, b.pseudo);
    await notifyAchievements(user.id);
    await createSession(reply, user.id);
    return { ok: true };
  });

  app.post('/api/auth/login', authRateLimit, async (req, reply) => {
    const b = loginSchema.parse(req.body);
    const userId = await loginWithEmail(b.email, b.password);
    await createSession(reply, userId);
    return { ok: true };
  });

  /** Always answers the same thing, whether or not the address has an account */
  app.post('/api/auth/forgot', authRateLimit, async (req) => {
    const b = forgotPasswordSchema.parse(req.body);
    await requestPasswordReset(b.email).catch((e) => req.log.error(e));
    return { ok: true };
  });

  app.post('/api/auth/reset', authRateLimit, async (req, reply) => {
    const b = resetPasswordSchema.parse(req.body);
    const userId = await resetPassword(b.token, b.password);
    // Choosing a new password through the link also signs the player in
    await createSession(reply, userId);
    return { ok: true };
  });

  app.post('/api/auth/password', authRateLimit, async (req) => {
    const userId = await getSessionUserId(req);
    if (!userId) throw new GameError(401, 'Connecte-toi d’abord.');
    const b = changePasswordSchema.parse(req.body);
    await changePassword(userId, b.current, b.password, currentSessionToken(req));
    return { ok: true };
  });

  app.get('/api/auth/links', async (req) => {
    const userId = await getSessionUserId(req);
    if (!userId) throw new GameError(401, 'Connecte-toi d’abord.');
    return { discord: await discordLinked(userId) };
  });

  app.post('/api/auth/pseudo', authRateLimit, async (req) => {
    const userId = await getSessionUserId(req);
    if (!userId) throw new GameError(401, 'Connecte-toi d’abord.');
    return setPseudo(userId, pseudoSchema.parse(req.body).pseudo);
  });

  /** Local development only: log in without Discord */
  app.post('/api/auth/dev-login', authRateLimit, async (req, reply) => {
    if (!env.DEV_LOGIN) throw new GameError(404, 'Not found');
    const { name } = devLoginSchema.parse(req.body);
    const user = await upsertUser(`dev:${name.toLowerCase()}`, name, null);
    await createSession(reply, user.id);
    return { ok: true };
  });

  // ---- One window at a time -----------------------------------------------------------------------------------
  /** A window of the game says it is still there (and finds out whether it still is the active one: 409 if not) */
  app.get('/api/session/ping', { preHandler: requireAuth }, async () => ({ ok: true }));
  /** « Use this window »: it becomes the active one, the others are told */
  app.post('/api/session/takeover', async (req) => {
    const userId = await getSessionUserId(req);
    const clientId = req.headers['x-client-id'];
    if (!userId || typeof clientId !== 'string' || !clientId)
      throw new GameError(401, 'Connecte-toi d’abord.');
    await takeOverWindow(userId, clientId);
    const { getIo } = await import('../chat/service');
    getIo()?.to(`user:${userId}`).emit('session:taken', { by: clientId });
    return { ok: true };
  });
  /** A window that closes (sent as a beacon) gives up its place */
  app.post('/api/session/release', async (req) => {
    const userId = await getSessionUserId(req);
    const clientId = (req.body as { clientId?: string } | null)?.clientId;
    if (userId && typeof clientId === 'string') await releaseWindow(userId, clientId);
    return { ok: true };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    await destroySession(req, reply);
    return { ok: true };
  });

  // A Professor Chen cinematic was shown (or skipped): it is not shown again to this player
  app.post('/api/auth/cinematic', { preHandler: requireAuth }, async (req) => {
    const { id } = z.object({ id: z.enum(CINEMATIC_IDS) }).parse(req.body);
    const [row] = await db
      .update(users)
      .set({ seenCinematics: sql`array_append(array_remove(${users.seenCinematics}, ${id}), ${id})` })
      .where(eq(users.id, req.userId))
      .returning({ seenCinematics: users.seenCinematics });
    return { seenCinematics: row?.seenCinematics ?? [] };
  });
  app.get('/api/auth/me', async (req) => {
    const userId = await getSessionUserId(req);
    if (!userId) return { user: null };
    const [user] = await db
      .select({
        id: users.id,
        pseudo: users.pseudo,
        avatar: users.avatar,
        starterSpeciesId: users.starterSpeciesId,
        seenCinematics: users.seenCinematics,
      })
      .from(users)
      .where(eq(users.id, userId));
    return {
      user: user
        ? { ...user, hasPassword: await hasPassword(user.id), isAdmin: await isAdmin(user.id) }
        : null,
    };
  });
}
