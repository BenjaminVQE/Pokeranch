import type { FastifyInstance } from 'fastify';
import { towerSchema } from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { fightRaid, getRaidState } from './service';

export async function raidRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.get('/api/raid/state', async (req) => getRaidState(req.userId));
  app.post('/api/raid/fight', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) =>
    fightRaid(req.userId, towerSchema.parse(req.body).idempotencyKey),
  );
}
