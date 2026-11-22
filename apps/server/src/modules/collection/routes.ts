import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  evolveSchema,
  favoriteSchema,
  fuseSchema,
  idempotencyKeySchema,
  lockSchema,
  releaseSchema,
} from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import {
  evolve,
  fuse,
  fuseAuto,
  getCollection,
  markCollectionSeen,
  release,
  setFavorite,
  setLocked,
} from './service';

export async function collectionRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.get('/api/collection', async (req) => getCollection(req.userId));
  app.post('/api/collection/seen', async (req) => {
    await markCollectionSeen(req.userId);
    return { ok: true };
  });
  app.post('/api/collection/lock', async (req) => {
    const { instanceId, locked } = lockSchema.parse(req.body);
    return setLocked(req.userId, instanceId, locked);
  });
  app.post('/api/collection/favorite', async (req) => {
    const { instanceId, favorite } = favoriteSchema.parse(req.body);
    return setFavorite(req.userId, instanceId, favorite);
  });
  app.post('/api/collection/fuse-auto', async (req) => {
    const { idempotencyKey } = z.object({ idempotencyKey: idempotencyKeySchema }).parse(req.body);
    return fuseAuto(req.userId, idempotencyKey);
  });
  app.post('/api/collection/fuse', async (req) => {
    const { instanceIds, idempotencyKey } = fuseSchema.parse(req.body);
    return fuse(req.userId, instanceIds, idempotencyKey);
  });
  app.post('/api/collection/evolve', async (req) => {
    const { instanceId, to, idempotencyKey } = evolveSchema.parse(req.body);
    return evolve(req.userId, instanceId, to, idempotencyKey);
  });
  app.post('/api/collection/release', async (req) => {
    const { instanceIds, idempotencyKey } = releaseSchema.parse(req.body);
    return release(req.userId, instanceIds, idempotencyKey);
  });
}
