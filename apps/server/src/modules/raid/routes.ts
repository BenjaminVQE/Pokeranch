import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../../lib/session';
import { modeGate } from '../../lib/modes';
import {
  ackResult,
  createLobby,
  getRaidDock,
  getRaidState,
  joinLobby,
  kickMember,
  launchLobby,
  leaveLobby,
  pickMon,
  setReady,
} from './service';

const mon = z.object({
  instanceId: z.string().uuid(),
  crystalId: z.string().uuid().optional(),
  nightmare: z.boolean().optional(),
});
const join = mon.extend({ lobbyId: z.string().uuid() });
const limit = { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } };

export async function raidRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.addHook('preHandler', modeGate('raid'));
  app.get('/api/raid/dock', async (req) => getRaidDock(req.userId));
  app.get('/api/raid/state', async (req) => getRaidState(req.userId));
  app.post('/api/raid/lobby/create', limit, async (req) => {
    const b = mon.parse(req.body);
    return createLobby(req.userId, b.instanceId, b.crystalId, b.nightmare);
  });
  app.post('/api/raid/lobby/join', limit, async (req) => {
    const b = join.parse(req.body);
    return joinLobby(req.userId, b.lobbyId, b.instanceId);
  });
  app.post('/api/raid/lobby/leave', limit, async (req) => leaveLobby(req.userId));
  app.post('/api/raid/lobby/pick', limit, async (req) => pickMon(req.userId, mon.parse(req.body).instanceId));
  app.post('/api/raid/lobby/ready', limit, async (req) =>
    setReady(req.userId, z.object({ ready: z.boolean() }).parse(req.body).ready),
  );
  app.post('/api/raid/lobby/kick', limit, async (req) =>
    kickMember(req.userId, z.object({ userId: z.string().uuid() }).parse(req.body).userId),
  );
  app.post('/api/raid/lobby/launch', limit, async (req) => launchLobby(req.userId));
  app.post('/api/raid/result/ack', async (req) => ackResult(req.userId));
}
