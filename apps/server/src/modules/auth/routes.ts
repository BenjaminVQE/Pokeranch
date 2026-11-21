import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  changePasswordSchema,
  devLoginSchema,
  forgotPasswordSchema,
  loginSchema,
  RATE_LIMITS,
  registerSchema,
  resetPasswordSchema,
} from '@pokeranch/shared';
import { eq } from 'drizzle-orm';
import { env } from '../../env';
import { db } from '../../db/client';
import { users } from '../../db/schema';
import { createSession, currentSessionToken, destroySession, getSessionUserId } from '../../lib/session';
import { GameError } from '../../lib/errors';
import { notifyAchievements } from '../achievements/notify';
import { upsertUser } from './service';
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

  app.get('/api/auth/discord', authRateLimit, async (_req, reply) => {
    if (!env.DISCORD_CLIENT_ID) throw new GameError(503, 'Discord OAuth non configuré.');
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
      scope: 'identify guilds',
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

    const guilds = (await (await fetch(`${DISCORD}/users/@me/guilds`, auth)).json()) as { id: string }[];
    if (!Array.isArray(guilds) || !guilds.some((g) => g.id === env.DISCORD_GUILD_ID))
      return reply.redirect('/?error=not_in_guild');

    const me = (await (await fetch(`${DISCORD}/users/@me`, auth)).json()) as {
      id: string;
      username: string;
      global_name?: string;
      avatar?: string;
    };
    const avatar = me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=128` : null;
    const user = await upsertUser(me.id, me.global_name ?? me.username, avatar);
    // The « Sur le serveur » achievement (title + gift) is granted right at the first Discord login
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
    const me = (await meRes.json()) as { sub?: string; given_name?: string; name?: string; picture?: string };
    if (!me.sub) return reply.redirect('/?error=oauth_token');
    // The first name only: a nickname rather than a full real name
    const pseudo = (me.given_name || me.name || 'Dresseur').slice(0, 24);
    const user = await upsertUser(`google:${me.sub}`, pseudo, me.picture ?? null);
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

  /** Local development only: log in without Discord */
  app.post('/api/auth/dev-login', authRateLimit, async (req, reply) => {
    if (!env.DEV_LOGIN) throw new GameError(404, 'Not found');
    const { name } = devLoginSchema.parse(req.body);
    const user = await upsertUser(`dev:${name.toLowerCase()}`, name, null);
    await createSession(reply, user.id);
    return { ok: true };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    await destroySession(req, reply);
    return { ok: true };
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
