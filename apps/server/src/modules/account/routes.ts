import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { destroySession, requireAuth } from '../../lib/session';
import { deleteAccount } from './service';

/** The player must type this word to delete their account */
export const DELETE_WORD = 'SUPPRIMER';

export async function accountRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.post('/api/account/delete', async (req, reply) => {
    z.object({
      confirm: z.literal(DELETE_WORD, { errorMap: () => ({ message: `Recopie le mot ${DELETE_WORD}.` }) }),
    }).parse(req.body);
    await deleteAccount(req.userId);
    await destroySession(req, reply);
    return { ok: true };
  });
}
