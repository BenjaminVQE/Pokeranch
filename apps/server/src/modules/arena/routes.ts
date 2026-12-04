import type { FastifyInstance } from 'fastify';
import {
  arenaAttackSchema,
  arenaBuySchema,
  arenaRerollSchema,
  arenaTeamSchema,
  arenaTurnSchema,
} from '@pokeranch/shared';
import { assertModeOpen } from '../../lib/modes';
import { GameError } from '../../lib/errors';
import { requireAuth } from '../../lib/session';
import { worldAccess } from '../world/service';
import { buyOffer } from './shop';
import { attack, forfeit, getArenaState, playTurn, reroll, setArenaTeam } from './service';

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
    '/api/arena/reroll',
    { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } },
    async (req) => {
      await assertModeOpen(req.userId, 'arena');
      const { speciesId, keep, pay, idempotencyKey } = arenaRerollSchema.parse(req.body);
      return reroll(req.userId, speciesId, keep, idempotencyKey, pay);
    },
  );
  app.post(
    '/api/arena/attack',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req) => {
      await assertModeOpen(req.userId, 'arena');
      const { opponentId, idempotencyKey } = arenaAttackSchema.parse(req.body);
      return attack(req.userId, opponentId, idempotencyKey);
    },
  );
  app.post(
    '/api/arena/turn',
    { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (req) => {
      await assertModeOpen(req.userId, 'arena');
      const { turn, actions } = arenaTurnSchema.parse(req.body);
      return playTurn(req.userId, turn, actions);
    },
  );
  app.post(
    '/api/arena/shop/buy',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req) => {
      await assertModeOpen(req.userId, 'arena');
      const { offer, idempotencyKey } = arenaBuySchema.parse(req.body);
      return buyOffer(req.userId, offer, idempotencyKey);
    },
  );
  app.post('/api/arena/forfeit', async (req) => forfeit(req.userId));
}
