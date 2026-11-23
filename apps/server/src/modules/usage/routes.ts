import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../../lib/session';
import { trackUsage } from '../../lib/usage';
import { isAdminCached } from '../admin/access';

/** The pages of the game that are counted (anything else is ignored) */
export const TRACKED_TABS = [
  'balls',
  'collection',
  'grass',
  'gyms',
  'tower',
  'raid',
  'world',
  'guild',
  'pokedex',
  'shinydex',
  'talents',
  'mine',
  'ranking',
  'profile',
  'settings',
  'bag',
] as const;

export async function usageRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  /** The player opens a page: counted for the statistics (admins are left out, their tests would skew them) */
  app.post('/api/usage/view', { config: { rateLimit: { max: 90, timeWindow: '1 minute' } } }, async (req) => {
    const { tab } = z.object({ tab: z.enum(TRACKED_TABS) }).parse(req.body);
    if (!(await isAdminCached(req.userId))) trackUsage(req.userId, `view:${tab}`);
    return { ok: true };
  });
}
