import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { adminGivePokemonSchema, adminGrantSchema, adminNoteSchema } from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { requireAdmin, logAdmin } from './access';
import {
  getDisabledModes,
  getTowerTuning,
  resetTowerTuning,
  setDisabledModes,
  setTowerTuning,
} from '../../lib/settings';
import { GAME_MODES, TOWER_TUNING_DEFAULT } from '@pokeranch/shared';
import {
  adminBosses,
  adminEndBoss,
  grantFormItem,
  playerBag,
  adminSpawnBoss,
  givePokemon,
  grant,
  listPlayers,
  playerDetail,
  recentLog,
  removePlayer,
  removePokemon,
  removePokemonMany,
  setBadges,
  setBanned,
  usageStats,
} from './service';

const id = z.object({ id: z.string().uuid() });
const withMon = z.object({ id: z.string().uuid(), instanceId: z.string().uuid() });

/** Moderation tools. Every route answers "not found" to anyone who is not listed in ADMIN_IDS. */
export async function adminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);
  app.addHook('preHandler', async (req) => requireAdmin(req.userId));

  // Live settings: switching a mode off when it has a bug
  app.get('/api/admin/settings/modes', async () => ({ disabled: await getDisabledModes() }));
  app.post('/api/admin/settings/modes', async (req) => {
    const ids = GAME_MODES.map((m) => m.id) as [string, ...string[]];
    const b = z.object({ disabled: z.array(z.enum(ids)).max(ids.length) }).parse(req.body);
    const disabled = [...new Set(b.disabled)] as Parameters<typeof setDisabledModes>[0];
    const before = await getDisabledModes();
    await setDisabledModes(disabled, req.userId);
    await logAdmin(req.userId, 'mode_settings', null, {
      disabled,
      switchedOff: disabled.filter((m) => !before.includes(m)),
      switchedOn: before.filter((m) => !disabled.includes(m)),
    });
    return { disabled };
  });
  // Live settings: the Tower's money beyond the first floors
  app.get('/api/admin/settings/tower', async () => ({
    tuning: await getTowerTuning(),
    defaults: TOWER_TUNING_DEFAULT,
  }));
  app.post('/api/admin/settings/tower', async (req) => {
    const b = z
      .object({
        from: z.number().int().min(1).max(1000),
        multiplier: z.number().min(0).max(100),
        growth: z.number().min(0).max(2),
      })
      .parse(req.body);
    await setTowerTuning(b, req.userId);
    await logAdmin(req.userId, 'tower_settings', null, b);
    return { tuning: b, defaults: TOWER_TUNING_DEFAULT };
  });
  app.post('/api/admin/settings/tower/reset', async (req) => {
    await resetTowerTuning(req.userId);
    await logAdmin(req.userId, 'tower_settings', null, { reset: true });
    return { tuning: TOWER_TUNING_DEFAULT, defaults: TOWER_TUNING_DEFAULT };
  });
  // What players use (pages opened, actions done), over the last days
  app.get('/api/admin/stats', async (req) =>
    usageStats(z.object({ days: z.coerce.number().int().min(1).max(90).default(7) }).parse(req.query).days),
  );
  app.get('/api/admin/me', async () => ({ ok: true }));
  app.get('/api/admin/players', async (req) =>
    listPlayers(z.object({ q: z.string().max(60).default('') }).parse(req.query).q),
  );
  app.get('/api/admin/players/:id', async (req) => {
    const f = z
      .object({
        q: z.string().max(40).default(''),
        minLevel: z.coerce.number().int().min(1).max(100).default(1),
        shiny: z.enum(['0', '1']).default('0'),
        sort: z.enum(['recent', 'level', 'stars', 'dex']).default('recent'),
      })
      .parse(req.query);
    return playerDetail(id.parse(req.params).id, { ...f, shiny: f.shiny === '1' });
  });
  app.post('/api/admin/players/:id/grant', async (req) => {
    await grant(req.userId, id.parse(req.params).id, adminGrantSchema.parse(req.body));
    return { ok: true };
  });
  app.get('/api/admin/players/:id/bag', async (req) => playerBag(id.parse(req.params).id));
  app.post('/api/admin/players/:id/form-item', async (req) => {
    const b = z
      .object({
        item: z.string().min(1).max(40),
        quantity: z.number().int().min(-999).max(999),
        note: z.string().trim().max(200).default(''),
      })
      .parse(req.body);
    await grantFormItem(req.userId, id.parse(req.params).id, b);
    return { ok: true };
  });
  app.post('/api/admin/players/:id/badges', async (req) => {
    const b = z
      .object({
        badges: z.number().int().min(0).max(200),
        hard: z.boolean().optional(),
        note: z.string().trim().max(200).default(''),
      })
      .parse(req.body);
    await setBadges(req.userId, id.parse(req.params).id, b.badges, b.note, b.hard);
    return { ok: true };
  });
  app.post('/api/admin/players/:id/pokemon', async (req) => {
    await givePokemon(req.userId, id.parse(req.params).id, adminGivePokemonSchema.parse(req.body));
    return { ok: true };
  });
  app.post('/api/admin/players/:id/pokemon/remove', async (req) => {
    const { instanceIds } = z
      .object({ instanceIds: z.array(z.string().uuid()).min(1).max(500) })
      .parse(req.body);
    return removePokemonMany(req.userId, id.parse(req.params).id, instanceIds, '');
  });
  app.delete('/api/admin/players/:id/pokemon/:instanceId', async (req) => {
    const p = withMon.parse(req.params);
    await removePokemon(req.userId, p.id, p.instanceId, adminNoteSchema.parse(req.body ?? {}).note);
    return { ok: true };
  });
  app.post('/api/admin/players/:id/ban', async (req) => {
    const b = z.object({ banned: z.boolean(), note: z.string().trim().max(200).default('') }).parse(req.body);
    await setBanned(req.userId, id.parse(req.params).id, b.banned, b.note);
    return { ok: true };
  });
  app.delete('/api/admin/players/:id', async (req) => {
    await removePlayer(req.userId, id.parse(req.params).id, adminNoteSchema.parse(req.body ?? {}).note);
    return { ok: true };
  });
  const realmBody = z.object({ realm: z.number().int().min(0).max(20).default(0) });
  app.get('/api/admin/world/bosses', async () => ({ realms: await adminBosses() }));
  app.post('/api/admin/world/boss/spawn', async (req) =>
    adminSpawnBoss(req.userId, realmBody.parse(req.body ?? {}).realm),
  );
  app.post('/api/admin/world/boss/end', async (req) => {
    await adminEndBoss(req.userId, realmBody.parse(req.body ?? {}).realm);
    return { ok: true };
  });
  app.get('/api/admin/log', async () => ({ log: await recentLog() }));
}
