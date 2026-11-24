import type { FastifyInstance } from 'fastify';
import { Server } from 'socket.io';
import { RATE_LIMITS, chatOlderSchema, chatSendSchema } from '@pokeranch/shared';
import { env } from '../../env';
import { redis } from '../../lib/redis';
import { SESSION_COOKIE } from '../../lib/session';
import { getGuildHistory, getHistory, getOlder, guildOf, postMessage, setIo } from './service';
import { notifyAchievements } from '../achievements/notify';

function parseCookies(header = ''): Record<string, string> {
  return Object.fromEntries(
    header.split(';').map((c) => {
      const i = c.indexOf('=');
      return [c.slice(0, i).trim(), decodeURIComponent(c.slice(i + 1).trim())];
    }),
  );
}

export function attachSocket(app: FastifyInstance) {
  const io = new Server(app.server, { cors: { origin: env.PUBLIC_URL, credentials: true } });
  setIo(io);

  // Authenticate with the same signed session cookie as the HTTP API
  io.use(async (socket, next) => {
    const raw = parseCookies(socket.handshake.headers.cookie)[SESSION_COOKIE];
    const un = raw ? app.unsignCookie(raw) : null;
    const userId = un?.valid && un.value ? await redis.get(`sess:${un.value}`) : null;
    if (!userId) return next(new Error('unauthorized'));
    socket.data.userId = userId;
    next();
  });

  io.on('connection', async (socket) => {
    const userId = socket.data.userId as string;
    await socket.join('global');
    await socket.join(`user:${userId}`);
    socket.emit('chat:history', await getHistory());
    await redis.sadd('online', userId);
    io.to('global').emit('online', await redis.scard('online'));

    socket.on('chat:send', async (body: unknown, ack?: (r: { ok: boolean; error?: string }) => void) => {
      const parsed = chatSendSchema.safeParse(body);
      if (!parsed.success) return ack?.({ ok: false, error: 'Message invalide.' });
      const k = `rl:chat:${userId}:${Math.floor(Date.now() / 60_000)}`;
      const n = await redis.incr(k);
      await redis.expire(k, 70);
      if (n > RATE_LIMITS.chatPerMinute) return ack?.({ ok: false, error: 'Tu parles trop vite !' });
      if (parsed.data.channel === 'guild') {
        const guildId = await guildOf(userId);
        if (!guildId) return ack?.({ ok: false, error: 'Tu n’as pas de guilde.' });
        await postMessage(userId, parsed.data.content, 'message', null, guildId);
        return ack?.({ ok: true });
      }
      await postMessage(userId, parsed.data.content);
      void notifyAchievements(userId);
      ack?.({ ok: true });
    });

    // The guild channel: the history of the player's guild (empty when they have none, e.g. they just left it)
    socket.on(
      'chat:guild',
      async (_: unknown, ack?: (r: { guildId: string | null; messages: unknown[] }) => void) => {
        const guildId = await guildOf(userId);
        ack?.({ guildId, messages: guildId ? await getGuildHistory(guildId) : [] });
      },
    );

    // Scrolling back: older messages of the general channel or of the player's own guild
    socket.on(
      'chat:older',
      async (
        body: unknown,
        ack?: (r: { ok: boolean; messages?: unknown[]; hasMore?: boolean; error?: string }) => void,
      ) => {
        const parsed = chatOlderSchema.safeParse(body);
        if (!parsed.success) return ack?.({ ok: false, error: 'Requête invalide.' });
        const k = `rl:chat-older:${userId}:${Math.floor(Date.now() / 60_000)}`;
        if ((await redis.incr(k)) > 60) return ack?.({ ok: false, error: 'Doucement !' });
        await redis.expire(k, 70);
        const guildId = parsed.data.channel === 'guild' ? await guildOf(userId) : null;
        if (parsed.data.channel === 'guild' && !guildId) return ack?.({ ok: false, error: 'Pas de guilde.' });
        ack?.({ ok: true, ...(await getOlder(guildId, parsed.data.beforeId)) });
      },
    );

    socket.on('disconnect', async () => {
      const sockets = await io.in(`user:${userId}`).fetchSockets();
      if (!sockets.length) await redis.srem('online', userId);
      io.to('global').emit('online', await redis.scard('online'));
    });
  });
  return io;
}
