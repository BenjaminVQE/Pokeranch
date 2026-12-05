import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  DAILY_LIMITS,
  PRESENCE_LIMITS,
  PRESENCE_TUNING_DEFAULT,
  DAILY_TUNING_DEFAULT,
  RARITIES,
  TOWER_ADMIN_MAX_FLOOR,
  TYPE_SLUGS,
  adminGivePokemonSchema,
  adminGrantSchema,
  adminNoteSchema,
  adminSetAwakeningSchema,
  arenaRewardsSchema,
  arenaShopSchema,
} from '@pokeranch/shared';
import { requireAuth } from '../../lib/session';
import { GameError } from '../../lib/errors';
import { requireAdmin, logAdmin } from './access';
import { currentSeason, setSeasonEnd } from '../arena/season';
import { arenaAttacksOf, giveArenaAttacks } from '../arena/service';
import { randomUUID } from 'node:crypto';
import { adminLinkReferral } from '../referral/service';
import {
  getAwakeningTuning,
  setAwakeningTuning,
  resetAwakeningTuning,
  getBallPriceOverrides,
  setBallPriceOverrides,
  getAnnouncements,
  setAnnouncements,
  getDisabledModes,
  getRaidTuning,
  resetRaidTuning,
  setRaidTuning,
  getTowerTuning,
  getNightmareTuning,
  setNightmareTuning,
  resetNightmareTuning,
  resetDailyTuning,
  resetTowerTuning,
  getDailyTuning,
  setDailyTuning,
  getPresenceTuning,
  resetPresenceTuning,
  setPresenceTuning,
  setDisabledModes,
  setTowerTuning,
  getArenaRewards,
  getArenaShop,
  getArenaAttacksPerDay,
  setArenaAttacksPerDay,
  setArenaShop,
  setArenaRewards,
} from '../../lib/settings';
import {
  AWAKENING,
  AWAKENING_LIMITS,
  AWAKENING_TUNING_DEFAULT,
  BALL_PRICE_LIMITS,
  FUSION,
  BALLS,
  SOLD_BALLS,
  ballPricesOf,
  ANNOUNCEMENT_LIMITS,
  announcementInputSchema,
  announcementPatchSchema,
  type Announcement,
  GAME_MODES,
  RAID,
  RAID_TUNING_DEFAULT,
  TOWER_TUNING_DEFAULT,
  getSpecies,
  raidTierScale,
  raidTuningSchema,
  nightmareTuningSchema,
  NIGHTMARE_TUNING_DEFAULT,
  NIGHTMARE,
  nightmareTierScale,
} from '@pokeranch/shared';
import {
  adminBosses,
  adminEndBoss,
  grantFormItem,
  playerBag,
  wornFormItems,
  adminSpawnBoss,
  givePokemon,
  grant,
  listPlayers,
  playerDetail,
  recentLog,
  removePlayer,
  removePokemon,
  removePokemonMany,
  setAwakening,
  setTowerFloor,
  setBadges,
  setBanned,
  arenaUsage,
  gymClears,
  gymClearPlayers,
  suspects,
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
  // Live settings: the price of the Balls in the shop
  const ballPriceBody = z.object(
    Object.fromEntries(
      SOLD_BALLS.map((b) => [b, z.number().int().min(BALL_PRICE_LIMITS.min).max(BALL_PRICE_LIMITS.max)]),
    ),
  );
  const ballPriceState = async () => ({
    prices: ballPricesOf(await getBallPriceOverrides()),
    defaults: Object.fromEntries(SOLD_BALLS.map((b) => [b, BALLS[b].price])),
    labels: Object.fromEntries(SOLD_BALLS.map((b) => [b, BALLS[b].label])),
  });
  app.get('/api/admin/settings/ball-prices', ballPriceState);
  app.post('/api/admin/settings/ball-prices', async (req) => {
    const b = ballPriceBody.parse(req.body) as Record<string, number>;
    const before = ballPricesOf(await getBallPriceOverrides());
    // Only what differs from the game's default is kept
    const overrides = Object.fromEntries(
      SOLD_BALLS.filter((k) => b[k] !== BALLS[k].price).map((k) => [k, b[k]]),
    );
    await setBallPriceOverrides(overrides, req.userId);
    await logAdmin(req.userId, 'ball_price_settings', null, { before, after: b });
    return ballPriceState();
  });
  app.post('/api/admin/settings/ball-prices/reset', async (req) => {
    await setBallPriceOverrides({}, req.userId);
    await logAdmin(req.userId, 'ball_price_settings', null, { reset: true });
    return ballPriceState();
  });
  // Live settings: what each awakening rank costs (gauge in XP, Baies)
  const awakeningBody = z.object({
    xp: z.array(z.number().int().min(1).max(AWAKENING_LIMITS.maxXp)).length(AWAKENING.maxRank),
    baies: z.array(z.number().int().min(0).max(AWAKENING_LIMITS.maxBaies)).length(AWAKENING.maxRank),
    bonusPerRank: z.number().min(0).max(AWAKENING_LIMITS.maxBonusPerRank),
    minStars: z.number().int().min(1).max(FUSION.maxStars),
  });
  app.get('/api/admin/settings/awakening', async () => ({
    tuning: await getAwakeningTuning(),
    defaults: AWAKENING_TUNING_DEFAULT,
  }));
  app.post('/api/admin/settings/awakening', async (req) => {
    const b = awakeningBody.parse(req.body);
    await setAwakeningTuning(b, req.userId);
    await logAdmin(req.userId, 'awakening_settings', null, b);
    return { tuning: await getAwakeningTuning(), defaults: AWAKENING_TUNING_DEFAULT };
  });
  app.post('/api/admin/settings/awakening/reset', async (req) => {
    await resetAwakeningTuning();
    await logAdmin(req.userId, 'awakening_settings', null, { reset: true });
    return { tuning: await getAwakeningTuning(), defaults: AWAKENING_TUNING_DEFAULT };
  });
  // Pop-up announcements shown to every player
  app.get('/api/admin/announcements', async () => ({ items: await getAnnouncements() }));
  app.post('/api/admin/announcements', async (req) => {
    const b = announcementInputSchema.parse(req.body);
    const items = await getAnnouncements();
    if (items.length >= ANNOUNCEMENT_LIMITS.max)
      throw new GameError(400, 'Trop d’annonces : supprime les anciennes.');
    const a: Announcement = { ...b, id: randomUUID(), createdAt: new Date().toISOString(), rev: 1 };
    await setAnnouncements([a, ...items], req.userId);
    await logAdmin(req.userId, 'announcement', null, { op: 'create', title: a.title });
    return { item: a };
  });
  app.patch('/api/admin/announcements/:id', async (req) => {
    const { id: aid } = id.parse(req.params);
    const { republish, ...patch } = announcementPatchSchema.parse(req.body);
    const items = await getAnnouncements();
    const cur = items.find((a) => a.id === aid);
    if (!cur) throw new GameError(404, 'Annonce introuvable.');
    const next: Announcement = { ...cur, ...patch, rev: cur.rev + (republish ? 1 : 0) };
    await setAnnouncements(
      items.map((a) => (a.id === aid ? next : a)),
      req.userId,
    );
    await logAdmin(req.userId, 'announcement', null, {
      op: 'update',
      title: next.title,
      patch: Object.keys(patch),
      republish,
    });
    return { item: next };
  });
  app.delete('/api/admin/announcements/:id', async (req) => {
    const { id: aid } = id.parse(req.params);
    const items = await getAnnouncements();
    const cur = items.find((a) => a.id === aid);
    if (!cur) throw new GameError(404, 'Annonce introuvable.');
    await setAnnouncements(
      items.filter((a) => a.id !== aid),
      req.userId,
    );
    await logAdmin(req.userId, 'announcement', null, { op: 'delete', title: cur.title });
    return { ok: true };
  });
  // Live settings: the Raid's tiers and rewards
  app.get('/api/admin/settings/raid', async () => ({
    tuning: await getRaidTuning(),
    defaults: RAID_TUNING_DEFAULT,
    // The automatic factor of each boss of the rotation (what is used when none is set by hand)
    autoScales: RAID.beasts.map((id) => ({
      speciesId: id,
      name: getSpecies(id).name,
      scale: raidTierScale(id),
    })),
  }));
  app.post('/api/admin/settings/raid', async (req) => {
    const b = raidTuningSchema.parse(req.body);
    await setRaidTuning(b, req.userId);
    await logAdmin(req.userId, 'raid_settings', null, {
      tiers: b.tiers.length,
      attemptsPerDay: b.attemptsPerDay,
    });
    return { tuning: b, defaults: RAID_TUNING_DEFAULT };
  });
  app.post('/api/admin/settings/raid/reset', async (req) => {
    await resetRaidTuning();
    await logAdmin(req.userId, 'raid_settings', null, { reset: true });
    return { tuning: RAID_TUNING_DEFAULT, defaults: RAID_TUNING_DEFAULT };
  });
  // Live settings: the Nightmare Raid
  app.get('/api/admin/settings/nightmare', async () => {
    const tuning = await getNightmareTuning();
    return {
      tuning,
      defaults: NIGHTMARE_TUNING_DEFAULT,
      // The factor of the tier thresholds of each boss of the rotation (with the boost set now)
      scales: NIGHTMARE.beasts.map((id) => ({
        speciesId: id,
        name: getSpecies(id).name,
        scale: nightmareTierScale(id, tuning.boost),
      })),
    };
  });
  app.post('/api/admin/settings/nightmare', async (req) => {
    const b = nightmareTuningSchema.parse(req.body);
    await setNightmareTuning(b, req.userId);
    await logAdmin(req.userId, 'nightmare_settings', null, {
      boost: b.boost,
      attemptsPerDay: b.attemptsPerDay,
      recommendedAwakening: b.recommendedAwakening,
      tiers: b.tiers.length,
    });
    return { tuning: b, defaults: NIGHTMARE_TUNING_DEFAULT };
  });
  app.post('/api/admin/settings/nightmare/reset', async (req) => {
    await resetNightmareTuning();
    await logAdmin(req.userId, 'nightmare_settings', null, { reset: true });
    return { tuning: NIGHTMARE_TUNING_DEFAULT, defaults: NIGHTMARE_TUNING_DEFAULT };
  });
  // Live settings: the daily gift
  app.get('/api/admin/settings/daily', async () => ({
    tuning: await getDailyTuning(),
    defaults: DAILY_TUNING_DEFAULT,
  }));
  app.post('/api/admin/settings/daily', async (req) => {
    const ball = z.number().int().min(0).max(DAILY_LIMITS.maxBalls);
    const b = z
      .object({
        cooldownHours: z.number().min(DAILY_LIMITS.minCooldownHours).max(DAILY_LIMITS.maxCooldownHours),
        pokedollars: z.number().int().min(0).max(DAILY_LIMITS.maxPokedollars),
        balls: z.object({ poke: ball, great: ball, ultra: ball, master: ball }),
      })
      .parse(req.body);
    await setDailyTuning(b, req.userId);
    await logAdmin(req.userId, 'daily_settings', null, b);
    return { tuning: b, defaults: DAILY_TUNING_DEFAULT };
  });
  app.post('/api/admin/settings/daily/reset', async (req) => {
    await resetDailyTuning();
    await logAdmin(req.userId, 'daily_settings', null, { reset: true });
    return { tuning: DAILY_TUNING_DEFAULT, defaults: DAILY_TUNING_DEFAULT };
  });
  // Live settings: the auto mode's presence check
  app.get('/api/admin/settings/presence', async () => ({
    tuning: await getPresenceTuning(),
    defaults: PRESENCE_TUNING_DEFAULT,
  }));
  app.post('/api/admin/settings/presence', async (req) => {
    const minutes = (l: { min: number; max: number }) => z.number().int().min(l.min).max(l.max);
    const b = z
      .object({
        everyMinutes: minutes(PRESENCE_LIMITS.everyMinutes),
        answerMinutes: minutes(PRESENCE_LIMITS.answerMinutes),
        maxMinutes: minutes(PRESENCE_LIMITS.maxMinutes),
      })
      .parse(req.body);
    await setPresenceTuning(b, req.userId);
    await logAdmin(req.userId, 'presence_settings', null, b);
    return { tuning: b, defaults: PRESENCE_TUNING_DEFAULT };
  });
  app.post('/api/admin/settings/presence/reset', async (req) => {
    await resetPresenceTuning();
    await logAdmin(req.userId, 'presence_settings', null, { reset: true });
    return { tuning: PRESENCE_TUNING_DEFAULT, defaults: PRESENCE_TUNING_DEFAULT };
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
        steepFrom: z.number().int().min(101).max(10000).default(TOWER_TUNING_DEFAULT.steepFrom),
        steepGrowth: z.number().min(0).max(0.2).default(TOWER_TUNING_DEFAULT.steepGrowth),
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
  // What the Arena's titles pay each season
  app.get('/api/admin/settings/arena-rewards', async () => getArenaRewards());
  app.post('/api/admin/settings/arena-rewards', async (req) => {
    const rewards = arenaRewardsSchema.parse(req.body);
    await setArenaRewards(rewards, req.userId);
    await logAdmin(req.userId, 'arena_rewards', null, rewards);
    return rewards;
  });
  // What the Arena merchant sells
  app.get('/api/admin/settings/arena-shop', async () => getArenaShop());
  app.post('/api/admin/settings/arena-shop', async (req) => {
    const shop = arenaShopSchema.parse(req.body);
    await setArenaShop(shop, req.userId);
    await logAdmin(req.userId, 'arena_shop', null, shop);
    return shop;
  });
  // The PvP Arena: when the ranking starts again, and attacks given back
  app.get('/api/admin/settings/arena', async () => currentSeason());
  app.post('/api/admin/settings/arena', async (req) => {
    const b = z
      .object({ endsAt: z.string().datetime(), days: z.number().int().min(1).max(60) })
      .parse(req.body);
    const endsAt = new Date(b.endsAt);
    if (endsAt.getTime() <= Date.now()) throw new GameError(400, 'La remise à zéro doit être dans le futur.');
    const next = await setSeasonEnd(endsAt, b.days, req.userId);
    await logAdmin(req.userId, 'arena_settings', null, b);
    return next;
  });
  // How many PvP attacks a player has each day
  app.get('/api/admin/settings/arena-attacks', async () => ({ perDay: await getArenaAttacksPerDay() }));
  app.post('/api/admin/settings/arena-attacks', async (req) => {
    const { perDay } = z.object({ perDay: z.number().int().min(1).max(50) }).parse(req.body);
    await setArenaAttacksPerDay(perDay, req.userId);
    await logAdmin(req.userId, 'arena_attacks_per_day', null, { perDay });
    return { perDay };
  });
  app.post('/api/admin/arena/attacks', async (req) => {
    const r = await giveArenaAttacks(null, null);
    await logAdmin(req.userId, 'arena_attacks', null, { everybody: true, players: r.players });
    return r;
  });
  app.get('/api/admin/players/:id/arena-attacks', async (req) => arenaAttacksOf(id.parse(req.params).id));
  app.post('/api/admin/players/:id/arena-attacks', async (req) => {
    const target = id.parse(req.params).id;
    const { amount } = z.object({ amount: z.number().int().min(1).max(20).nullable() }).parse(req.body);
    const r = await giveArenaAttacks(target, amount);
    await logAdmin(req.userId, 'arena_attacks', { id: target, pseudo: '' }, { amount });
    return r;
  });
  // How the players beat the Arenas: who won fights, then the teams and partners of the fights of one player
  app.get('/api/admin/gym-clears/players', async (req) => {
    const q = z
      .object({ q: z.string().max(40).optional(), limit: z.coerce.number().int().min(1).max(200).optional() })
      .parse(req.query);
    return gymClearPlayers(q);
  });
  app.get('/api/admin/gym-clears', async (req) => {
    const q = z
      .object({
        mode: z.enum(['normal', 'hard', 'extreme']).optional(),
        gym: z.coerce.number().int().min(0).max(199).optional(),
        firstOnly: z.enum(['true', 'false']).optional(),
        limit: z.coerce.number().int().min(1).max(300).optional(),
        userId: z.string().uuid().optional(),
      })
      .parse(req.query);
    return gymClears({
      mode: q.mode,
      gym: q.gym,
      firstOnly: q.firstOnly === 'true',
      limit: q.limit,
      userId: q.userId,
    });
  });
  // What players use in the PvP Arena: Pokémon, partners and attacks
  app.get('/api/admin/arena/usage', async (req) =>
    arenaUsage(
      z
        .object({
          side: z.enum(['attack', 'defense']).default('attack'),
          period: z.enum(['season', 'all']).default('season'),
          userId: z.string().uuid().optional(),
        })
        .parse(req.query),
    ),
  );
  app.get('/api/admin/stats', async (req) =>
    usageStats(z.object({ days: z.coerce.number().int().min(1).max(90).default(7) }).parse(req.query).days),
  );
  // Who might be using a script (pace of actions, farming, no page opened)
  app.get('/api/admin/stats/suspects', async (req) => ({
    suspects: await suspects(
      z.object({ days: z.coerce.number().int().min(1).max(14).default(1) }).parse(req.query).days,
    ),
  }));
  // Every value set in the admin panel at once (what each settings page shows), to hand to Claude for balancing
  const EXPORTED_SETTINGS = [
    'modes',
    'ball-prices',
    'daily',
    'awakening',
    'presence',
    'raid',
    'nightmare',
    'tower',
    'arena',
    'arena-attacks',
    'arena-rewards',
    'arena-shop',
  ];
  app.get('/api/admin/settings/export', async (req) => {
    const settings: Record<string, unknown> = {};
    for (const key of EXPORTED_SETTINGS) {
      // The same answer as the page of that setting, with the admin's own session
      const r = await app.inject({
        method: 'GET',
        url: `/api/admin/settings/${key}`,
        headers: { cookie: req.headers.cookie ?? '', authorization: req.headers.authorization ?? '' },
      });
      settings[key] = r.statusCode === 200 ? r.json() : { error: r.statusCode };
    }
    return { exportedAt: new Date().toISOString(), settings };
  });
  app.get('/api/admin/me', async () => ({ ok: true }));
  app.get('/api/admin/players', async (req) => {
    const f = z
      .object({ q: z.string().max(60).default(''), status: z.enum(['all', 'on', 'off']).default('all') })
      .parse(req.query);
    return listPlayers(f.q, f.status);
  });
  app.get('/api/admin/players/:id', async (req) => {
    const f = z
      .object({
        q: z.string().max(40).default(''),
        minLevel: z.coerce.number().int().min(1).max(100).default(1),
        shiny: z.enum(['0', '1']).default('0'),
        awakened: z.enum(['0', '1']).default('0'),
        stars: z.coerce.number().int().min(0).max(6).default(0),
        type: z
          .enum(TYPE_SLUGS)
          .optional()
          .or(z.literal('').transform(() => undefined)),
        rarity: z
          .enum(RARITIES)
          .optional()
          .or(z.literal('').transform(() => undefined)),
        sort: z.enum(['recent', 'level', 'stars', 'dex', 'awakening']).default('recent'),
        limit: z.coerce.number().int().min(20).max(1000).default(60),
      })
      .parse(req.query);
    return playerDetail(id.parse(req.params).id, {
      ...f,
      shiny: f.shiny === '1',
      awakened: f.awakened === '1',
      stars: f.stars || undefined,
    });
  });
  app.post('/api/admin/players/:id/grant', async (req) => {
    await grant(req.userId, id.parse(req.params).id, adminGrantSchema.parse(req.body));
    return { ok: true };
  });
  app.get('/api/admin/players/:id/referral', async (req) => {
    const { getReferral } = await import('../referral/service');
    return getReferral(id.parse(req.params).id);
  });
  app.post('/api/admin/players/:id/referral', async (req) => {
    const b = z
      .object({ pseudo: z.string().trim().min(2).max(24), validate: z.boolean(), welcome: z.boolean() })
      .parse(req.body);
    const sponsor = id.parse(req.params).id;
    const { kid } = await adminLinkReferral(sponsor, b.pseudo, b);
    await logAdmin(req.userId, 'link_referral', { id: sponsor, pseudo: '' }, { filleul: kid.pseudo, ...b });
    return { ok: true, filleul: kid.pseudo };
  });
  // Gives Raid attempts back to one player for today (a number, or all of them)
  app.post('/api/admin/players/:id/raid-attempts', async (req) => {
    const b = z
      .object({
        amount: z.number().int().min(1).max(20).nullable(),
        note: z.string().trim().max(200).default(''),
        /** The Nightmare Raid's attempts instead of the daily Raid's */
        nightmare: z.boolean().default(false),
      })
      .parse(req.body);
    const target = id.parse(req.params).id;
    const { giveRaidAttempts, giveNightmareAttempts } = await import('../raid/service');
    const r = b.nightmare
      ? await giveNightmareAttempts(target, b.amount)
      : await giveRaidAttempts(target, b.amount);
    await logAdmin(
      req.userId,
      b.nightmare ? 'nightmare_attempts' : 'raid_attempts',
      { id: target, pseudo: '' },
      { amount: b.amount, note: b.note },
    );
    return r;
  });
  app.get('/api/admin/players/:id/raid-attempts', async (req) => {
    const { raidAttemptsOf, nightmareAttemptsOf } = await import('../raid/service');
    const target = id.parse(req.params).id;
    return { ...(await raidAttemptsOf(target)), nightmare: await nightmareAttemptsOf(target) };
  });
  // Gives Mine digs back to one player for today (a number, or all of them)
  app.post('/api/admin/players/:id/mine-digs', async (req) => {
    const b = z
      .object({
        amount: z.number().int().min(1).max(20).nullable(),
        note: z.string().trim().max(200).default(''),
      })
      .parse(req.body);
    const target = id.parse(req.params).id;
    const { giveMiningDigs } = await import('../mining/service');
    const r = await giveMiningDigs(target, b.amount);
    await logAdmin(req.userId, 'mine_digs', { id: target, pseudo: '' }, { amount: b.amount, note: b.note });
    return r;
  });
  app.get('/api/admin/players/:id/mine-digs', async (req) => {
    const { miningDigsOf } = await import('../mining/service');
    return miningDigsOf(id.parse(req.params).id);
  });
  // Ends at once every construction running in a player's city
  app.post('/api/admin/players/:id/finish-works', async (req) => {
    const target = id.parse(req.params).id;
    const { finishWorks } = await import('../world/service');
    const { emitNotices } = await import('../world/resolver');
    const r = await finishWorks(target);
    if (r.finished) emitNotices([{ userId: target, kind: 'army', title: 'Tes travaux sont terminés.' }]);
    await logAdmin(req.userId, 'finish_works', { id: target, pseudo: '' }, r);
    return r;
  });
  app.get('/api/admin/players/:id/bag', async (req) => playerBag(id.parse(req.params).id));
  app.get('/api/admin/players/:id/worn-items', async (req) => wornFormItems(id.parse(req.params).id));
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
        extreme: z.boolean().optional(),
        note: z.string().trim().max(200).default(''),
      })
      .parse(req.body);
    await setBadges(req.userId, id.parse(req.params).id, b.badges, b.note, b.hard, b.extreme);
    return { ok: true };
  });
  app.post('/api/admin/players/:id/tower', async (req) => {
    const b = z
      .object({
        floor: z.number().int().min(0).max(TOWER_ADMIN_MAX_FLOOR),
        note: z.string().trim().max(200).default(''),
      })
      .parse(req.body);
    return setTowerFloor(req.userId, id.parse(req.params).id, b.floor, b.note);
  });
  app.post('/api/admin/players/:id/pokemon', async (req) => {
    await givePokemon(req.userId, id.parse(req.params).id, adminGivePokemonSchema.parse(req.body));
    return { ok: true };
  });
  app.post('/api/admin/players/:id/pokemon/awakening', async (req) => {
    const b = adminSetAwakeningSchema.parse(req.body);
    return setAwakening(req.userId, id.parse(req.params).id, b.instanceIds, b.rank, b.gauge);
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
