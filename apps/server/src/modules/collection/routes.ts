import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  awakenSchema,
  evolveSchema,
  favoriteSchema,
  formAttachSchema,
  formDetachSchema,
  fuseSchema,
  idempotencyKeySchema,
  lockSchema,
  releaseSchema,
} from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { getAwakeningTuning } from '../../lib/settings';
import {
  attachForm,
  awaken,
  detachForm,
  evolve,
  fuse,
  fuseAuto,
  getCollection,
  getFormItems,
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
  // What each awakening rank costs (the admins can change it)
  app.get('/api/collection/awakening', async () => ({ tuning: await getAwakeningTuning() }));
  app.post('/api/collection/awaken', async (req) => {
    const { instanceId, idempotencyKey } = awakenSchema.parse(req.body);
    return awaken(req.userId, instanceId, idempotencyKey);
  });
  app.get('/api/collection/form-items', async (req) => ({ items: await getFormItems(req.userId) }));
  app.post('/api/collection/form/attach', async (req) => {
    const { instanceId, item, form } = formAttachSchema.parse(req.body);
    return attachForm(req.userId, instanceId, item, form);
  });
  app.post('/api/collection/form/detach', async (req) => {
    const { instanceId } = formDetachSchema.parse(req.body);
    return detachForm(req.userId, instanceId);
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
