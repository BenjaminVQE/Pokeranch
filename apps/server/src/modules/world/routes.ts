import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  worldArmySchema,
  worldAreaSchema,
  worldBuildSchema,
  worldBuildingMoveSchema,
  worldBuildingSchema,
  worldCollectSchema,
  worldMarchSchema,
  worldPensionSchema,
  worldRealmSchema,
  worldRecallSchema,
  worldResearchSchema,
  worldDojoSchema,
  worldMarketSchema,
  worldRallyJoinSchema,
  worldRallySchema,
  worldScoutSchema,
  worldFoundSchema,
  worldUpgradeSchema,
} from '@pokeranch/shared';
import { GameError } from '../../lib/errors';
import { requireAuth } from '../../lib/session';
import { modeGate } from '../../lib/modes';
import { callGuildForBoss, bossView } from './bossEvents';
import { redis } from '../../lib/redis';
import { getBattleForReplay } from './replay';
import {
  buildBuilding,
  changeRealm,
  finishTutorial,
  foundCity,
  placementOptions,
  realmsOverview,
  collectBuildings,
  getArea,
  getReports,
  getWorldState,
  worldProfile,
  scoutCity,
  createRally,
  joinRally,
  cancelRally,
  listRallies,
  markReportsRead,
  march,
  moveBuilding,
  recall,
  setArmy,
  setPension,
  startResearch,
  setDojoType,
  tradeBaies,
  upgradeBuilding,
  upgradeCity,
  worldAccess,
} from './service';

export async function worldRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.addHook('preHandler', modeGate('world'));
  // The world opens after the first region's gyms; `access` tells the client how far along the player is
  app.get('/api/world/access', async (req) => worldAccess(req.userId));
  app.addHook('preHandler', async (req) => {
    if (req.url.startsWith('/api/world/access')) return;
    const a = await worldAccess(req.userId);
    if (!a.unlocked)
      throw new GameError(403, `Le Monde s’ouvre après ${a.required} badges (toutes les arènes).`);
  });
  app.get('/api/world/placement', async (req) =>
    placementOptions(req.userId, Number((req.query as { realm?: string }).realm ?? 0) || 0),
  );
  app.post('/api/world/city', async (req) => {
    const b = worldFoundSchema.parse(req.body);
    return foundCity(req.userId, b, b.idempotencyKey);
  });
  app.get('/api/world', async (req) => getWorldState(req.userId));
  app.get('/api/world/area', async (req) => getArea(req.userId, worldAreaSchema.parse(req.query)));
  app.post('/api/world/army', async (req) => {
    const b = worldArmySchema.parse(req.body);
    return setArmy(req.userId, b.slot, b.instanceIds, b.idempotencyKey);
  });
  app.post('/api/world/march', async (req) => {
    const b = worldMarchSchema.parse(req.body);
    return march(
      req.userId,
      b.armyId,
      b.kind === 'point' ? { kind: 'point', x: b.x, y: b.y } : { kind: b.kind, id: b.id },
      b.idempotencyKey,
    );
  });
  app.post('/api/world/recall', async (req) => {
    const b = worldRecallSchema.parse(req.body);
    return recall(req.userId, b.armyId, b.idempotencyKey);
  });
  app.post('/api/world/tutorial', async (req) => finishTutorial(req.userId));
  app.get('/api/world/realms', async (req) => realmsOverview(req.userId));
  app.post('/api/world/realm', async (req) => {
    const b = worldRealmSchema.parse(req.body);
    return changeRealm(req.userId, b.realm, b.idempotencyKey);
  });
  app.post('/api/world/upgrade', async (req) =>
    upgradeCity(req.userId, worldUpgradeSchema.parse(req.body).idempotencyKey),
  );
  app.post('/api/world/market', async (req) => {
    const b = worldMarketSchema.parse(req.body);
    return tradeBaies(req.userId, b.direction, b.baies, b.idempotencyKey);
  });
  app.post('/api/world/dojo', async (req) => {
    const b = worldDojoSchema.parse(req.body);
    return setDojoType(req.userId, b.type, b.idempotencyKey);
  });
  app.post('/api/world/research', async (req) => {
    const b = worldResearchSchema.parse(req.body);
    return startResearch(req.userId, b.tech, b.idempotencyKey);
  });
  app.post('/api/world/build', async (req) => {
    const b = worldBuildSchema.parse(req.body);
    return buildBuilding(req.userId, b.type, b.cx, b.cy, b.idempotencyKey);
  });
  app.post('/api/world/building/upgrade', async (req) => {
    const b = worldBuildingSchema.parse(req.body);
    return upgradeBuilding(req.userId, b.buildingId, b.idempotencyKey);
  });
  app.post('/api/world/building/move', async (req) => {
    const b = worldBuildingMoveSchema.parse(req.body);
    return moveBuilding(req.userId, b.buildingId, b.cx, b.cy, b.idempotencyKey);
  });
  app.post('/api/world/building/collect', async (req) => {
    const b = worldCollectSchema.parse(req.body);
    return collectBuildings(req.userId, b.buildingId, b.idempotencyKey);
  });
  app.post('/api/world/pension', async (req) => {
    const b = worldPensionSchema.parse(req.body);
    return setPension(req.userId, b.buildingId, b.instanceIds, b.idempotencyKey);
  });
  app.get('/api/world/profile/:userId', async (req) =>
    worldProfile(req.userId, z.object({ userId: z.string().uuid() }).parse(req.params).userId),
  );
  app.post('/api/world/scout', async (req) => {
    const b = worldScoutSchema.parse(req.body);
    return scoutCity(req.userId, b.id, b.idempotencyKey);
  });
  /** The boss that is on the map now (the client shows a pop-up for it to players who have the World mode) */
  app.get('/api/world/event', async (req) => bossView(req.userId));
  /** Calls the guild for help against the boss (a notice to every guildmate); once a minute per player */
  app.post('/api/world/boss/call', async (req) => {
    if (!(await redis.set(`bosscall:${req.userId}`, '1', 'EX', 60, 'NX')))
      throw new GameError(429, 'Tu as déjà appelé ta guilde à l’instant.');
    return callGuildForBoss(req.userId);
  });
  app.get('/api/world/rallies', async (req) => listRallies(req.userId));
  app.post('/api/world/rally', async (req) => {
    const b = worldRallySchema.parse(req.body);
    return createRally(req.userId, b.targetKind, b.id, b.armyId, b.idempotencyKey);
  });
  app.post('/api/world/rally/:id/join', async (req) => {
    const b = worldRallyJoinSchema.parse(req.body);
    return joinRally(
      req.userId,
      z.object({ id: z.string().uuid() }).parse(req.params).id,
      b.armyId,
      b.idempotencyKey,
    );
  });
  app.post('/api/world/rally/:id/cancel', async (req) =>
    cancelRally(
      req.userId,
      z.object({ id: z.string().uuid() }).parse(req.params).id,
      z.object({ idempotencyKey: z.string().min(8).max(64) }).parse(req.body).idempotencyKey,
    ),
  );
  app.get('/api/world/reports', async (req) => getReports(req.userId));
  app.post('/api/world/reports/read', async (req) => {
    await markReportsRead(req.userId);
    return { ok: true };
  });
  app.get('/api/world/battle/:id', async (req) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
    return getBattleForReplay(req.userId, id);
  });
}
