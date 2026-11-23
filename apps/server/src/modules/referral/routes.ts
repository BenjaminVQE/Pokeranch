import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../../lib/session';
import { claimReferral, getReferral } from './service';

export async function referralRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.get('/api/referral', async (req) => getReferral(req.userId));
  app.post('/api/referral/claim', async (req) =>
    claimReferral(req.userId, z.object({ pseudo: z.string().trim().min(2).max(24) }).parse(req.body).pseudo),
  );
}
