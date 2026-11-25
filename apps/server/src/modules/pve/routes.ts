import type { FastifyInstance } from 'fastify';
import { grassSchema, gymSchema, pveTeamSchema, towerSchema } from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { trackSwap } from '../../lib/usage';
import { assertModeOpen } from '../../lib/modes';
import { fightGrass, fightGym, fightTower, getPveState, recentBattles, setTeam } from './service';

const battleLimit = { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } };

export async function pveRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.get('/api/pve/state', async (req) => getPveState(req.userId));
  app.get('/api/pve/battles', async (req) => recentBattles(req.userId));
  app.post('/api/pve/team', async (req) => {
    const r = await setTeam(req.userId, pveTeamSchema.parse(req.body).instanceIds);
    void trackSwap(req.userId).catch(() => undefined);
    return r;
  });
  app.post('/api/pve/grass', battleLimit, async (req) => {
    await assertModeOpen(req.userId, 'grass');
    const { zoneId, idempotencyKey } = grassSchema.parse(req.body);
    return fightGrass(req.userId, zoneId, idempotencyKey);
  });
  app.post('/api/pve/gym', battleLimit, async (req) => {
    const { gymIndex, hard, extreme, idempotencyKey } = gymSchema.parse(req.body);
    // each difficulty of the Arenas can be switched off on its own
    await assertModeOpen(req.userId, extreme ? 'gyms-extreme' : hard ? 'gyms-hard' : 'gyms');
    return fightGym(req.userId, gymIndex, idempotencyKey, extreme ? 'extreme' : hard ? 'hard' : 'normal');
  });
  app.post('/api/pve/tower', battleLimit, async (req) => {
    await assertModeOpen(req.userId, 'tower');
    return fightTower(req.userId, towerSchema.parse(req.body).idempotencyKey);
  });
}
