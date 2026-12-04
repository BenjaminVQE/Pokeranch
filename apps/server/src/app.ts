import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import { env } from './env';
import { GameError } from './lib/errors';
import { redis } from './lib/redis';
import { authRoutes } from './modules/auth/routes';
import { adminRoutes } from './modules/admin/routes';
import { codeRoutes } from './modules/codes/routes';
import { collectionRoutes } from './modules/collection/routes';
import { gachaRoutes } from './modules/gacha/routes';
import { leaderboardRoutes } from './modules/leaderboard/routes';
import { accountRoutes } from './modules/account/routes';
import { worldRoutes } from './modules/world/routes';
import { guildRoutes } from './modules/guild/routes';
import { profileRoutes } from './modules/profile/routes';
import { pveRoutes } from './modules/pve/routes';
import { arenaRoutes } from './modules/arena/routes';
import { raidRoutes } from './modules/raid/routes';
import { achievementRoutes } from './modules/achievements/routes';
import { playerRoutes } from './modules/player/routes';
import { pokedexRoutes } from './modules/pokedex/routes';
import { miningRoutes } from './modules/mining/routes';
import { usageRoutes } from './modules/usage/routes';
import { isAdminCached } from './modules/admin/access';
import { referralRoutes } from './modules/referral/routes';
import { trackAgent, trackPace, trackUsage } from './lib/usage';
import { getAnnouncements, getDisabledModes, getPresenceTuning } from './lib/settings';
import { announcementLive } from '@pokeranch/shared';
import { requireAuth } from './lib/session';

export async function buildApp() {
  const app = Fastify({
    logger: env.NODE_ENV === 'test' ? false : { level: env.NODE_ENV === 'production' ? 'info' : 'warn' },
    trustProxy: true,
  });

  await app.register(cookie, { secret: env.SESSION_SECRET });
  // Usage statistics: every successful action that changes the game counts under its route (« act:pve/grass »)
  app.addHook('onResponse', async (req, reply) => {
    if (reply.statusCode >= 400 || req.method === 'GET' || req.method === 'HEAD') return;
    const userId = (req as { userId?: string }).userId;
    if (!userId) return;
    const parts = req.url
      .split('?')[0]!
      .split('/')
      .filter(Boolean)
      .slice(1) // "api"
      .filter((p) => !/^[0-9a-f-]{8,}$/i.test(p) && !/^\d+$/.test(p))
      .slice(0, 2);
    if (!parts.length || ['usage', 'auth', 'admin'].includes(parts[0]!)) return;
    if (await isAdminCached(userId)) return;
    trackUsage(userId, `act:${parts.join('/')}`);
    void trackPace(userId).catch(() => undefined);
    void trackAgent(userId, req.headers['user-agent']).catch(() => undefined);
  });
  // The modes switched off by an admin (the client shows « en maintenance » for them)
  // The pop-up announcements players should see (for logged-in players)
  app.get('/api/announcements', { preHandler: requireAuth }, async () => ({
    items: (await getAnnouncements()).filter((a) => announcementLive(a)),
  }));
  app.get('/api/presence', { preHandler: requireAuth }, async () => ({ tuning: await getPresenceTuning() }));
  app.get('/api/modes', async () => ({ disabled: await getDisabledModes() }));
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: '1 minute',
    redis,
    keyGenerator: (req) => req.cookies.sid ?? req.ip,
    errorResponseBuilder: () => ({
      statusCode: 429,
      error: 'Doucement ! Trop de requêtes, réessaie dans un instant.',
    }),
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError)
      return reply.status(400).send({
        // A rule of the form (a `refine`) says what is wrong in words: shown as is
        error: err.issues.find((i) => i.code === 'custom')?.message ?? 'Requête invalide.',
        issues: err.issues,
      });
    if (err instanceof GameError) return reply.status(err.status).send({ error: err.message, ...err.extra });
    if ((err as { statusCode?: number }).statusCode === 429) return reply.status(429).send(err);
    app.log.error(err);
    return reply.status(500).send({ error: 'Erreur serveur.' });
  });

  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Robots-Tag', 'noindex, nofollow');
  });

  app.get('/api/health', async () => ({ ok: true }));
  await app.register(authRoutes);
  await app.register(codeRoutes);
  await app.register(referralRoutes);
  await app.register(adminRoutes);
  await app.register(playerRoutes);
  await app.register(gachaRoutes);
  await app.register(collectionRoutes);
  await app.register(pokedexRoutes);
  await app.register(leaderboardRoutes);
  await app.register(profileRoutes);
  await app.register(pveRoutes);
  await app.register(arenaRoutes);
  await app.register(usageRoutes);
  await app.register(raidRoutes);
  await app.register(guildRoutes);
  await app.register(accountRoutes);
  await app.register(worldRoutes);
  await app.register(miningRoutes);
  await app.register(achievementRoutes);
  return app;
}
