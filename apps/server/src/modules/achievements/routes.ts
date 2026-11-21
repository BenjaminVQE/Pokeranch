import type { FastifyInstance } from 'fastify';
import { equipSchema } from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { equip, getAchievements } from './service';

export async function achievementRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.get('/api/achievements', async (req) => getAchievements(req.userId));
  app.post('/api/achievements/equip', async (req) => equip(req.userId, equipSchema.parse(req.body)));
}
