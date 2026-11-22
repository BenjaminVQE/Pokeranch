import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { miningHitSchema, miningStartSchema } from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { modeGate } from '../../lib/modes';
import { finishDig, getMining, hit, startDig } from './service';

export async function miningRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.addHook('preHandler', modeGate('mine'));
  app.get('/api/mining', async (req) => getMining(req.userId));
  app.post('/api/mining/start', async (req) => {
    miningStartSchema.parse(req.body ?? {});
    return startDig(req.userId);
  });
  app.post(
    '/api/mining/:id/hit',
    { config: { rateLimit: { max: 240, timeWindow: '1 minute' } } },
    async (req) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
      const b = miningHitSchema.parse(req.body);
      return hit(req.userId, id, b.tool, b.x, b.y);
    },
  );
  app.post('/api/mining/:id/finish', async (req) =>
    finishDig(req.userId, z.object({ id: z.string().uuid() }).parse(req.params).id),
  );
}
