import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { LEADERBOARDS, type LeaderboardId } from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { getLeaderboard } from './service';

const boardSchema = z.enum(Object.keys(LEADERBOARDS) as [LeaderboardId, ...LeaderboardId[]]);

export async function leaderboardRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.get('/api/leaderboards/:board', async (req) => {
    const { board } = z.object({ board: boardSchema }).parse(req.params);
    return getLeaderboard(board, req.userId);
  });
}
