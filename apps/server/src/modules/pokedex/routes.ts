import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { idempotencyKeySchema } from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { claimMilestone, getPokedex, markPokedexSeen } from './service';

export async function pokedexRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.get('/api/pokedex', async (req) => getPokedex(req.userId));
  app.post('/api/pokedex/seen', async (req) => {
    await markPokedexSeen(req.userId);
    return { ok: true };
  });
  app.post('/api/pokedex/milestone', async (req) => {
    const { pct, idempotencyKey } = z
      .object({ pct: z.number().int(), idempotencyKey: idempotencyKeySchema })
      .parse(req.body);
    return claimMilestone(req.userId, pct, idempotencyKey);
  });
}
