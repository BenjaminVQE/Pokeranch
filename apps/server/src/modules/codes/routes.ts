import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createGiftCodeSchema, redeemCodeSchema } from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { requireAdmin } from '../admin/access';
import { codeUsers, createCode, deleteCode, listCodes, redeemCode, setCodeActive } from './service';

const idParam = z.object({ id: z.string().uuid() });

export async function codeRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);

  // Players
  app.post('/api/codes/redeem', async (req) => {
    const b = redeemCodeSchema.parse(req.body);
    return redeemCode(req.userId, b.code, b.idempotencyKey);
  });

  // Admin routes answer "not found" to anyone else, so the page does not even show that it exists
  const admin = requireAdmin;
  app.get('/api/admin/codes', async (req) => {
    await admin(req.userId);
    return { codes: await listCodes() };
  });
  app.post('/api/admin/codes', async (req) => {
    await admin(req.userId);
    return { code: await createCode(req.userId, createGiftCodeSchema.parse(req.body)) };
  });
  app.post('/api/admin/codes/:id/active', async (req) => {
    await admin(req.userId);
    const { id } = idParam.parse(req.params);
    await setCodeActive(id, z.object({ active: z.boolean() }).parse(req.body).active);
    return { ok: true };
  });
  app.get('/api/admin/codes/:id/users', async (req) => {
    await admin(req.userId);
    return { users: await codeUsers(idParam.parse(req.params).id) };
  });
  app.delete('/api/admin/codes/:id', async (req) => {
    await admin(req.userId);
    await deleteCode(idParam.parse(req.params).id);
    return { ok: true };
  });
}
