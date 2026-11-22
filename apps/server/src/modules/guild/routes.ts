import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  guildAmountsSchema,
  guildCreateSchema,
  guildGiftSchema,
  guildHelpSchema,
  guildIdSchema,
  guildInviteAnswerSchema,
  guildRespondSchema,
  guildRoleSchema,
  guildUserSchema,
} from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { modeGate } from '../../lib/modes';
import {
  answerInvite,
  cancelRequest,
  createGuild,
  donate,
  getGuildState,
  gift,
  help,
  invite,
  kick,
  leave,
  requestJoin,
  respondRequest,
  searchGuilds,
  searchPlayers,
  setRole,
  updateDescription,
} from './service';

const q = z.object({ q: z.string().max(40).default('') });

export async function guildRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.addHook('preHandler', modeGate('guild'));
  app.get('/api/guild', async (req) => getGuildState(req.userId));
  app.get('/api/guild/search', async (req) => searchGuilds(q.parse(req.query).q));
  app.get('/api/guild/players', async (req) => searchPlayers(req.userId, q.parse(req.query).q));
  app.post('/api/guild/create', async (req) => {
    const b = guildCreateSchema.parse(req.body);
    return createGuild(
      req.userId,
      { name: b.name, tag: b.tag, description: b.description },
      b.idempotencyKey,
    );
  });
  app.post('/api/guild/request', async (req) =>
    requestJoin(req.userId, guildIdSchema.parse(req.body).guildId),
  );
  app.post('/api/guild/request/cancel', async (req) => {
    await cancelRequest(req.userId, guildIdSchema.parse(req.body).guildId);
    return { ok: true };
  });
  app.post('/api/guild/invite', async (req) => invite(req.userId, guildUserSchema.parse(req.body).userId));
  app.post('/api/guild/respond', async (req) => {
    const b = guildRespondSchema.parse(req.body);
    return respondRequest(req.userId, b.userId, b.accept);
  });
  app.post('/api/guild/answer', async (req) => {
    const b = guildInviteAnswerSchema.parse(req.body);
    return answerInvite(req.userId, b.guildId, b.accept);
  });
  app.post('/api/guild/leave', async (req) => leave(req.userId));
  app.post('/api/guild/kick', async (req) => {
    await kick(req.userId, guildUserSchema.parse(req.body).userId);
    return { ok: true };
  });
  app.post('/api/guild/role', async (req) => {
    const b = guildRoleSchema.parse(req.body);
    await setRole(req.userId, b.userId, b.role);
    return { ok: true };
  });
  app.post('/api/guild/description', async (req) => {
    await updateDescription(
      req.userId,
      z.object({ description: z.string().max(140) }).parse(req.body).description,
    );
    return { ok: true };
  });
  app.post('/api/guild/donate', async (req) => {
    const b = guildAmountsSchema.parse(req.body);
    return donate(req.userId, b.pokedollars, b.baies, b.idempotencyKey);
  });
  app.post('/api/guild/gift', async (req) => {
    const b = guildGiftSchema.parse(req.body);
    return gift(req.userId, b.toUserId, b.pokedollars, b.baies, b.idempotencyKey);
  });
  app.post('/api/guild/help', async (req) => {
    const b = guildHelpSchema.parse(req.body);
    return help(req.userId, b.workId, b.idempotencyKey);
  });
}
