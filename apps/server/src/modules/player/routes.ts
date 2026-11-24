import type { FastifyInstance } from 'fastify';
import { chooseStarterSchema, claimSchema, shopBuySchema } from '@pokeranch/shared';
import { getBallPrices } from '../../lib/settings';
import { requireAuth } from '../../lib/session';
import { buyBalls, claimDaily, getBag, getPlayerState } from './service';
import { chooseStarter } from './starter';

export async function playerRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.get('/api/player/state', async (req) => getPlayerState(req.userId));
  app.get('/api/bag', async (req) => getBag(req.userId));
  app.post('/api/player/daily', async (req) =>
    claimDaily(req.userId, claimSchema.parse(req.body).idempotencyKey),
  );
  app.post('/api/player/starter', async (req) =>
    chooseStarter(req.userId, chooseStarterSchema.parse(req.body).speciesId),
  );
  // What the Balls cost now (an admin can change it live)
  app.get('/api/shop/prices', async () => ({ prices: await getBallPrices() }));
  app.post('/api/shop/buy', async (req) => {
    const { ball, quantity, idempotencyKey } = shopBuySchema.parse(req.body);
    return buyBalls(req.userId, ball, quantity, idempotencyKey);
  });
}
