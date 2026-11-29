import type { FastifyInstance } from 'fastify';
import { arenaAttackSchema, arenaTeamSchema } from '@pokeranch/shared';
import { assertModeOpen } from '../../lib/modes';
import { GameError } from '../../lib/errors';
import { requireAuth } from '../../lib/session';
import { worldAccess } from '../world/service';
import { attack, getArenaState, setArenaTeam } from './service';

export async function arenaRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  // Like the World: it opens once every normal Arena is beaten (`/api/world/access` tells the client how far along)
  app.addHook('preHandler', async (req) => {
    const a = await worldAccess(req.userId);
    if (!a.unlocked)
      throw new GameError(403, `L’Arène PvP s’ouvre après ${a.required} badges (toutes les arènes).`);
  });
  app.get('/api/arena', async (req) => getArenaState(req.userId));
  app.post('/api/arena/team', async (req) => {
    await assertModeOpen(req.userId, 'arena');
    return setArenaTeam(req.userId, arenaTeamSchema.parse(req.body));
  });
  app.post(
    '/api/arena/attack',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req) => {
      await assertModeOpen(req.userId, 'arena');
      const { opponentId, idempotencyKey } = arenaAttackSchema.parse(req.body);
      return attack(req.userId, opponentId, idempotencyKey);
    },
  );
}
