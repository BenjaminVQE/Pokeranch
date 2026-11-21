import type { FastifyInstance } from 'fastify';
import { gachaOpenSchema, RATE_LIMITS } from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { openBalls } from './service';

export async function gachaRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.post(
    '/api/gacha/open',
    { config: { rateLimit: { max: RATE_LIMITS.gachaPerMinute, timeWindow: '1 minute' } } },
    async (req) => {
      const { ball, count, idempotencyKey } = gachaOpenSchema.parse(req.body);
      return openBalls(req.userId, ball, count, idempotencyKey);
    },
  );
}
