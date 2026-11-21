import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SOCIAL, profileUpdateSchema } from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { getProfile, setShowcase, updateProfile } from './service';

export async function profileRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.get('/api/profile/:id', async (req) => {
    const { id } = z.object({ id: z.union([z.string().uuid(), z.literal('me')]) }).parse(req.params);
    return getProfile(id === 'me' ? req.userId : id);
  });
  app.post('/api/profile/showcase', async (req) => {
    const { instanceIds } = z
      .object({ instanceIds: z.array(z.string().uuid()).max(SOCIAL.showcaseSize) })
      .parse(req.body);
    return setShowcase(req.userId, instanceIds);
  });
  app.post('/api/profile/me', async (req) => updateProfile(req.userId, profileUpdateSchema.parse(req.body)));
}
