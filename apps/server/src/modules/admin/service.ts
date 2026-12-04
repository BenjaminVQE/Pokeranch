import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, notInArray, or, sql } from 'drizzle-orm';
import {
  BALL_TYPES,
  GYMS,
  defaultAttacks,
  FORMS,
  REALMS,
  REGIONAL_FORMS,
  SPECIES,
  TOWER_ADMIN_MAX_FLOOR,
  FORM_ITEM_BY_SLUG,
  baseSpeciesId,
  getSpecies,
  AWAKENING,
  type BallType,
  type Rarity,
  type TypeSlug,
} from '@pokeranch/shared';
import { db } from '../../db/client';
import {
  adminLog,
  authCredentials,
  ballsInventory,
  battles,
  bossEvents,
  guildMembers,
  pokemonInstances,
  pveProgress,
  usageDaily,
  arenaMovesets,
  arenaTeams,
  users,
  wallets,
  arenaWallets,
} from '../../db/schema';
import { addBaies, addBalls, addFormItem, addPokedollars, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { gameEvents } from '../../lib/events';
import { onlineUserIds } from '../chat/service';
import { destroyUserSessions } from '../../lib/session';
import { deleteAccount } from '../account/service';
import { activeBoss, nextBossAt, spawnBoss, tickBossEvents } from '../world/bossEvents';
import { registerCaught } from '../pokedex/service';
import { isAdmin, isAdminCached, logAdmin } from './access';
import { currentSeason } from '../arena/season';
import { agentKey, flushUsage, usageDay } from '../../lib/usage';
import { getAwakeningTuning } from '../../lib/settings';
import { redis } from '../../lib/redis';

const loginKind = (id: string) =>
  id.startsWith('dev:')
    ? 'dev'
    : id.startsWith('google:')
      ? 'Google'
      : id.startsWith('local:')
        ? 'E-mail'
        : 'Discord';

async function target(id: string) {
  const [u] = await db.select({ id: users.id, pseudo: users.pseudo }).from(users).where(eq(users.id, id));
  if (!u) throw new GameError(404, 'Joueur introuvable.');
  return u;
}

/** Search by pseudo or id; without a search, the newest players */
export async function listPlayers(q: string, status: 'all' | 'on' | 'off' = 'all') {
  const term = q.trim();
  const online = onlineUserIds();
  const onlineList = [...online];
  const rows = await db
    .select({
      id: users.id,
      pseudo: users.pseudo,
      login: users.discordId,
      bannedAt: users.bannedAt,
      createdAt: users.createdAt,
      pokedollars: wallets.pokedollars,
      baies: wallets.baies,
      pokemon: sql<number>`(select count(*)::int from pokemon_instances p where p.user_id = ${users.id})`,
    })
    .from(users)
    .leftJoin(wallets, eq(wallets.userId, users.id))
    .where(
      and(
        term
          ? or(
              ilike(users.pseudo, `%${term.replace(/[%_\\]/g, '\\$&')}%`),
              /^[0-9a-f-]{8,36}$/i.test(term)
                ? sql`${users.id}::text like ${term.toLowerCase() + '%'}`
                : undefined,
            )
          : undefined,
        // Connected / not connected only
        status === 'on'
          ? onlineList.length
            ? inArray(users.id, onlineList)
            : sql`false`
          : status === 'off' && onlineList.length
            ? notInArray(users.id, onlineList)
            : undefined,
      ),
    )
    .orderBy(desc(users.createdAt))
    .limit(60);
  const [{ total }] = (await db.select({ total: count() }).from(users)) as [{ total: number }];
  return {
    total,
    onlineCount: online.size,
    players: rows.map((r) => ({
      ...r,
      kind: loginKind(r.login),
      login: undefined,
      banned: !!r.bannedAt,
      online: online.has(r.id),
    })),
  };
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export interface MonFilter {
  /** Name (accents and case ignored) or Pokédex number; forms and regional forms are searched too */
  q?: string;
  minLevel?: number;
  shiny?: boolean;
  /** Exact number of stars */
  stars?: number;
  type?: TypeSlug;
  rarity?: Rarity;
  /** Only the awakened Pokémon (rank 1 and above) */
  awakened?: boolean;
  sort?: 'recent' | 'level' | 'stars' | 'dex' | 'awakening';
  /** How many to return (the list grows with « see more ») */
  limit?: number;
}

/** Every species a player can own: the 1025, the alternate forms and the regional forms */
const ALL_SPECIES = [...SPECIES, ...FORMS, ...REGIONAL_FORMS];

export async function playerDetail(id: string, f: MonFilter = {}) {
  const [u] = await db.select().from(users).where(eq(users.id, id));
  if (!u) throw new GameError(404, 'Joueur introuvable.');
  const [w] = await db.select().from(wallets).where(eq(wallets.userId, id));
  const balls = await db.select().from(ballsInventory).where(eq(ballsInventory.userId, id));
  const term = plain((f.q ?? '').trim());
  // The species that match the search, the type and the rarity (null: no species filter at all)
  const species =
    term || f.type || f.rarity
      ? ALL_SPECIES.filter(
          (s) =>
            (!term || String(s.id) === term || plain(s.name).includes(term)) &&
            (!f.type || s.types.includes(f.type)) &&
            (!f.rarity || s.rarity === f.rarity),
        ).map((s) => s.id)
      : null;
  const [{ total: monsAll } = { total: 0 }] = await db
    .select({ total: count() })
    .from(pokemonInstances)
    .where(eq(pokemonInstances.userId, id));
  const monWhere = and(
    eq(pokemonInstances.userId, id),
    species ? inArray(pokemonInstances.speciesId, species.length ? species : [-1]) : undefined,
    f.minLevel && f.minLevel > 1 ? sql`${pokemonInstances.level} >= ${f.minLevel}` : undefined,
    f.shiny ? eq(pokemonInstances.isShiny, true) : undefined,
    f.stars ? eq(pokemonInstances.stars, f.stars) : undefined,
    f.awakened ? gte(pokemonInstances.awakening, 1) : undefined,
  );
  const [{ total: monsMatching } = { total: 0 }] = await db
    .select({ total: count() })
    .from(pokemonInstances)
    .where(monWhere);
  const order = {
    recent: [desc(pokemonInstances.obtainedAt)],
    level: [desc(pokemonInstances.level), desc(pokemonInstances.stars)],
    stars: [desc(pokemonInstances.stars), desc(pokemonInstances.level)],
    dex: [asc(pokemonInstances.speciesId), desc(pokemonInstances.stars)],
    awakening: [desc(pokemonInstances.awakening), desc(pokemonInstances.stars), desc(pokemonInstances.level)],
  }[f.sort ?? 'recent'];
  const limit = Math.max(20, Math.min(1000, f.limit ?? 60));
  const mons = await db
    .select({
      id: pokemonInstances.id,
      speciesId: pokemonInstances.speciesId,
      level: pokemonInstances.level,
      stars: pokemonInstances.stars,
      awakening: pokemonInstances.awakening,
      xp: pokemonInstances.xp,
      shiny: pokemonInstances.isShiny,
      locked: pokemonInstances.locked,
    })
    .from(pokemonInstances)
    .where(monWhere)
    .orderBy(...order)
    .limit(limit);
  const [m] = await db.select().from(guildMembers).where(eq(guildMembers.userId, id));
  const [pg] = await db
    .select({
      gymBadges: pveProgress.gymBadges,
      hardBadges: pveProgress.hardBadges,
      extremeBadges: pveProgress.extremeBadges,
      towerMaxFloor: pveProgress.towerMaxFloor,
    })
    .from(pveProgress)
    .where(eq(pveProgress.userId, id));
  const [c] = await db
    .select({ email: authCredentials.email })
    .from(authCredentials)
    .where(eq(authCredentials.userId, id));
  return {
    id: u.id,
    pseudo: u.pseudo,
    kind: loginKind(u.discordId),
    email: c?.email ?? null,
    createdAt: u.createdAt,
    banned: !!u.bannedAt,
    isAdmin: await isAdmin(id),
    pokedollars: w?.pokedollars ?? 0,
    baies: w?.baies ?? 0,
    balls: Object.fromEntries(BALL_TYPES.map((b) => [b, balls.find((x) => x.ballType === b)?.quantity ?? 0])),
    guildRole: m?.role ?? null,
    gymBadges: pg?.gymBadges ?? 0,
    hardBadges: pg?.hardBadges ?? 0,
    extremeBadges: pg?.extremeBadges ?? 0,
    towerFloor: pg?.towerMaxFloor ?? 0,
    /** Arena PvP tokens (the market's and the rerolls' currency) */
    arenaTokens:
      (await db.select({ t: arenaWallets.tokens }).from(arenaWallets).where(eq(arenaWallets.userId, id)))[0]
        ?.t ?? 0,
    maxBadges: GYMS.length,
    pokemon: mons,
    pokemonTotal: monsAll,
    pokemonMatching: monsMatching,
  };
}

/** Gives money / Berries / Balls (negative amounts take them back, never below zero) */
export async function grant(
  adminId: string,
  id: string,
  g: { pokedollars: number; baies: number; balls: Record<string, number>; tokens?: number; note: string },
) {
  const t = await target(id);
  await db.transaction(async (tx) => {
    await lockWallet(tx, id);
    if (g.pokedollars) await addPokedollars(tx, id, g.pokedollars);
    if (g.baies) await addBaies(tx, id, g.baies);
    for (const b of BALL_TYPES) if (g.balls[b]) await addBalls(tx, id, b as BallType, g.balls[b]!);
    // Arena tokens: never below zero
    if (g.tokens) {
      await tx.insert(arenaWallets).values({ userId: id, tokens: 0 }).onConflictDoNothing();
      const [w] = await tx
        .update(arenaWallets)
        .set({ tokens: sql`${arenaWallets.tokens} + ${g.tokens}` })
        .where(and(eq(arenaWallets.userId, id), sql`${arenaWallets.tokens} + ${g.tokens} >= 0`))
        .returning({ tokens: arenaWallets.tokens });
      if (!w) throw new GameError(400, 'Pas assez de jetons d’arène à reprendre.');
    }
  });
  await logAdmin(adminId, 'grant', t, g);
}

/** Gives Pokémon straight into the collection (and the Pokédex) */
export async function givePokemon(
  adminId: string,
  id: string,
  p: {
    speciesId: number;
    level: number;
    stars: number;
    shiny: boolean;
    count: number;
    awakening?: number;
    note: string;
  },
) {
  const t = await target(id);
  let name: string;
  try {
    name = getSpecies(p.speciesId).name;
  } catch {
    throw new GameError(400, 'Pokémon inconnu.');
  }
  await db.transaction(async (tx) => {
    await tx.insert(pokemonInstances).values(
      Array.from({ length: p.count }, () => ({
        userId: id,
        speciesId: p.speciesId,
        level: p.level,
        stars: p.stars,
        isShiny: p.shiny,
        awakening: p.awakening ?? 0,
        xp: 0,
      })),
    );
    // (a Mega or other alternate form counts as its base species in the Pokédex; a regional form has its own entry)
    await registerCaught(tx, id, baseSpeciesId(p.speciesId), p.shiny);
  });
  gameEvents.emit('progress', { userId: id, weeklyPoints: 0, newSpecies: [baseSpeciesId(p.speciesId)] });
  await logAdmin(adminId, 'give_pokemon', t, { ...p, name });
}

export async function removePokemon(adminId: string, id: string, instanceId: string, note: string) {
  const t = await target(id);
  const [row] = await db
    .delete(pokemonInstances)
    .where(and(eq(pokemonInstances.id, instanceId), eq(pokemonInstances.userId, id)))
    .returning({
      speciesId: pokemonInstances.speciesId,
      level: pokemonInstances.level,
      stars: pokemonInstances.stars,
    });
  if (!row) throw new GameError(404, 'Pokémon introuvable.');
  await logAdmin(adminId, 'remove_pokemon', t, { ...row, note });
}

/** Sets the awakening rank of several Pokémon (and fills or empties their gauge): to try the awakening, or to put right a mistake */
export async function setAwakening(
  adminId: string,
  id: string,
  instanceIds: string[],
  rank: number,
  gauge: 'keep' | 'full' | 'empty',
) {
  const t = await target(id);
  const tuning = await getAwakeningTuning();
  // « full » = the gauge of the rank to reach next (nothing to fill at the last rank)
  const xp =
    gauge === 'full' ? (rank < AWAKENING.maxRank ? (tuning.xp[rank] ?? 0) : 0) : gauge === 'empty' ? 0 : null;
  const rows = await db
    .update(pokemonInstances)
    .set(xp === null ? { awakening: rank } : { awakening: rank, xp })
    .where(and(inArray(pokemonInstances.id, instanceIds), eq(pokemonInstances.userId, id)))
    .returning({ id: pokemonInstances.id });
  if (!rows.length) throw new GameError(404, 'Pokémon introuvable.');
  await logAdmin(adminId, 'set_awakening', t, { count: rows.length, rank, gauge });
  return { updated: rows.length };
}

/** Takes several Pokémon away from a player at once (one log line) */
export async function removePokemonMany(adminId: string, id: string, instanceIds: string[], note: string) {
  const t = await target(id);
  const rows = await db
    .delete(pokemonInstances)
    .where(and(inArray(pokemonInstances.id, instanceIds), eq(pokemonInstances.userId, id)))
    .returning({ speciesId: pokemonInstances.speciesId });
  if (!rows.length) throw new GameError(404, 'Pokémon introuvable.');
  await logAdmin(adminId, 'remove_pokemon', t, { count: rows.length, note });
  return { removed: rows.length };
}

/** Suspends / reinstates a player: a suspended player is signed out everywhere and cannot sign back in */
export async function setBanned(adminId: string, id: string, banned: boolean, note: string) {
  if (id === adminId) throw new GameError(400, 'Tu ne peux pas te suspendre toi-même.');
  if (banned && (await isAdmin(id))) throw new GameError(400, 'On ne suspend pas un autre admin.');
  const t = await target(id);
  await db
    .update(users)
    .set({ bannedAt: banned ? new Date() : null })
    .where(eq(users.id, id));
  if (banned) await destroyUserSessions(id);
  await logAdmin(adminId, banned ? 'ban' : 'unban', t, { note });
}

/** Deletes the player for good. A guild leader with members hands the guild to its longest-standing member first. */
export async function removePlayer(adminId: string, id: string, note: string) {
  if (id === adminId) throw new GameError(400, 'Tu ne peux pas supprimer ton propre compte ici.');
  if (await isAdmin(id)) throw new GameError(400, 'On ne supprime pas un autre admin.');
  const t = await target(id);
  const [m] = await db.select().from(guildMembers).where(eq(guildMembers.userId, id));
  if (m?.role === 'leader') {
    const [heir] = await db
      .select({ userId: guildMembers.userId })
      .from(guildMembers)
      .where(and(eq(guildMembers.guildId, m.guildId), sql`${guildMembers.userId} <> ${id}`))
      .orderBy(asc(guildMembers.joinedAt))
      .limit(1);
    if (heir)
      await db.update(guildMembers).set({ role: 'leader' }).where(eq(guildMembers.userId, heir.userId));
  }
  await destroyUserSessions(id);
  await deleteAccount(id);
  await logAdmin(adminId, 'delete_player', t, { note });
}

export async function recentLog() {
  return db
    .select({
      id: adminLog.id,
      action: adminLog.action,
      targetPseudo: adminLog.targetPseudo,
      details: adminLog.details,
      createdAt: adminLog.createdAt,
      admin: users.pseudo,
    })
    .from(adminLog)
    .leftJoin(users, eq(users.id, adminLog.adminId))
    .orderBy(desc(adminLog.id))
    .limit(60);
}

/** Sets the number of gyms beaten (the World mode opens with all of them) */
export async function setBadges(
  adminId: string,
  id: string,
  badges: number,
  note: string,
  hard = false,
  extreme = false,
) {
  const t = await target(id);
  const n = Math.max(0, Math.min(GYMS.length, Math.floor(badges)));
  // The Hard Arenas (opened once every Arena is cleared) have their own count
  const col = extreme ? { extremeBadges: n } : hard ? { hardBadges: n } : { gymBadges: n };
  await db
    .insert(pveProgress)
    .values({ userId: id, ...col })
    .onConflictDoUpdate({ target: pveProgress.userId, set: col });
  gameEvents.emit('progress', { userId: id, weeklyPoints: 0, newSpecies: [] });
  await logAdmin(adminId, 'set_badges', t, {
    badges: n,
    note,
    ...(hard ? { hard: true } : {}),
    ...(extreme ? { extreme: true } : {}),
  });
}

/** Sets the last Tower floor a player has beaten (the next fight is the following floor) */
export async function setTowerFloor(adminId: string, id: string, floor: number, note: string) {
  const t = await target(id);
  const n = Math.max(0, Math.min(TOWER_ADMIN_MAX_FLOOR, Math.floor(floor)));
  await db
    .insert(pveProgress)
    .values({ userId: id, towerMaxFloor: n })
    .onConflictDoUpdate({ target: pveProgress.userId, set: { towerMaxFloor: n } });
  // (the Tower ranking follows)
  gameEvents.emit('progress', { userId: id, weeklyPoints: 0, newSpecies: [] });
  await logAdmin(adminId, 'set_tower', t, { floor: n, note });
  return { floor: n };
}

/** The boss of every kingdom, and when the next one is due */
export async function adminBosses() {
  const out = [];
  for (const r of REALMS) {
    const b = await activeBoss(new Date(), r.id);
    out.push({
      realm: r.id,
      name: r.name,
      boss: b ? { x: b.x, y: b.y, hp: b.hp, maxHp: b.maxHp, endsAt: b.endsAt.toISOString() } : null,
      nextAt: b ? null : ((await nextBossAt(new Date(), r.id))?.toISOString() ?? null),
    });
  }
  return out;
}

/** Makes a World boss appear right now in a kingdom (only one at a time per kingdom) */
export async function adminSpawnBoss(adminId: string, realm: number) {
  if (!REALMS.some((r) => r.id === realm)) throw new GameError(400, 'Royaume inconnu.');
  if (await activeBoss(new Date(), realm))
    throw new GameError(409, 'Un boss est déjà sur la carte de ce royaume.');
  const b = await spawnBoss(new Date(), Math.random, realm);
  if (!b) throw new GameError(500, 'Aucune place libre sur la carte pour le boss.');
  await logAdmin(adminId, 'spawn_boss', null, { realm, x: b.x, y: b.y, maxHp: b.maxHp });
  return { id: b.id, x: b.x, y: b.y };
}

/** Sends a kingdom's boss away now: those who hit it get the consolation reward */
export async function adminEndBoss(adminId: string, realm: number) {
  const b = await activeBoss(new Date(), realm);
  if (!b) throw new GameError(404, 'Aucun boss sur la carte de ce royaume.');
  await db.update(bossEvents).set({ endsAt: new Date() }).where(eq(bossEvents.id, b.id));
  await tickBossEvents(new Date(), true);
  await logAdmin(adminId, 'end_boss', null, { realm, id: b.id });
}

// ---- Usage statistics ---------------------------------------------------------------------------------------------
/** What players open and do over the last `days` days (admins are not counted) */
export async function usageStats(days: number) {
  await flushUsage();
  const today = usageDay();
  const since = usageDay(new Date(Date.now() - (days - 1) * 86_400_000));
  const dayList = Array.from({ length: days }, (_, i) =>
    usageDay(new Date(Date.now() - (days - 1 - i) * 86_400_000)),
  );
  const perDay = await db
    .select({
      feature: usageDaily.feature,
      day: usageDaily.day,
      users: sql<number>`count(*)::int`,
      hits: sql<number>`sum(${usageDaily.hits})::int`,
    })
    .from(usageDaily)
    .where(gte(usageDaily.day, since))
    .groupBy(usageDaily.feature, usageDaily.day);
  const totals = await db
    .select({
      feature: usageDaily.feature,
      users: sql<number>`count(distinct ${usageDaily.userId})::int`,
      hits: sql<number>`sum(${usageDaily.hits})::int`,
    })
    .from(usageDaily)
    .where(gte(usageDaily.day, since))
    .groupBy(usageDaily.feature);
  const active = await db
    .select({ day: usageDaily.day, users: sql<number>`count(distinct ${usageDaily.userId})::int` })
    .from(usageDaily)
    .where(gte(usageDaily.day, since))
    .groupBy(usageDaily.day);
  const [period] = await db
    .select({ users: sql<number>`count(distinct ${usageDaily.userId})::int` })
    .from(usageDaily)
    .where(gte(usageDaily.day, since));
  const [{ total: registered } = { total: 0 }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(users);
  // The Pokémon players chose as their Partner (the one shown on their profile): who they are right now
  const partners = await db
    .select({
      speciesId: pokemonInstances.speciesId,
      players: sql<number>`count(*)::int`,
      shiny: sql<number>`count(*) filter (where ${pokemonInstances.isShiny})::int`,
    })
    .from(users)
    .innerJoin(pokemonInstances, eq(pokemonInstances.id, users.partnerInstanceId))
    .groupBy(pokemonInstances.speciesId)
    .orderBy(desc(sql`count(*)`))
    .limit(30);
  const [{ withPartner } = { withPartner: 0 }] = await db
    .select({ withPartner: sql<number>`count(*)::int` })
    .from(users)
    .where(isNotNull(users.partnerInstanceId));
  const activeByDay = new Map(active.map((a) => [a.day, a.users]));
  return {
    partners,
    withPartner,
    days,
    today,
    registered,
    activePeriod: period?.users ?? 0,
    activeByDay: dayList.map((d) => ({ day: d, users: activeByDay.get(d) ?? 0 })),
    features: totals
      .map((t) => ({
        feature: t.feature,
        users: t.users,
        hits: t.hits,
        byDay: dayList.map((d) => perDay.find((p) => p.feature === t.feature && p.day === d)?.users ?? 0),
      }))
      .sort((a, b) => b.users - a.users || b.hits - a.hits),
  };
}

/** A player's bag, as the player sees it */
export async function playerBag(id: string) {
  await target(id);
  const { getBag } = await import('../player/service');
  return getBag(id);
}

/** The form items a player's Pokémon wear now (a Pokémon in a Mega-Evolution or special form): which Pokémon, which item */
export async function wornFormItems(id: string) {
  await target(id);
  const forms = FORMS.filter((s) => s.formItem && s.formOf !== undefined);
  const rows = forms.length
    ? await db
        .select({
          id: pokemonInstances.id,
          speciesId: pokemonInstances.speciesId,
          level: pokemonInstances.level,
          stars: pokemonInstances.stars,
          shiny: pokemonInstances.isShiny,
          nickname: pokemonInstances.nickname,
        })
        .from(pokemonInstances)
        .where(
          and(
            eq(pokemonInstances.userId, id),
            inArray(
              pokemonInstances.speciesId,
              forms.map((s) => s.id),
            ),
          ),
        )
        .orderBy(desc(pokemonInstances.stars), desc(pokemonInstances.level))
    : [];
  return {
    worn: rows.map((r) => {
      const sp = getSpecies(r.speciesId);
      return { ...r, item: sp.formItem!, baseId: sp.formOf! };
    }),
  };
}

/** Gives (or takes back, negative) form items: Plates, Orbs, Mega Stones… */
export async function grantFormItem(
  adminId: string,
  id: string,
  g: { item: string; quantity: number; note: string },
) {
  const t = await target(id);
  if (!FORM_ITEM_BY_SLUG[g.item]) throw new GameError(400, 'Objet inconnu.');
  await db.transaction(async (tx) => {
    await lockWallet(tx, id);
    await addFormItem(tx, id, g.item, g.quantity);
  });
  await logAdmin(adminId, 'grant_form_item', t, g);
}

// ---- Script detection ---------------------------------------------------------------------------------------------
const NOT_A_BROWSER =
  /curl|wget|python|requests|aiohttp|httpx|node|axios|undici|got\b|go-http|okhttp|java|ruby|php|postman|insomnia|headless|puppeteer|playwright|selenium|phantom|bot\b|spider|crawler/i;

export interface Suspect {
  userId: string;
  pseudo: string;
  /** Days with some activity, in the period */
  days: number;
  actions: number;
  grass: number;
  /** Different hours of the day with activity (best day) */
  hours: number;
  /** Average gap between two actions (ms) and how regular it is (0 = metronome) */
  meanMs: number;
  cv: number;
  minMs: number;
  fast: number;
  /** Pages of the game opened (the real client sends them; a script that calls the API directly does not) */
  views: number;
  /** Changes of the team Pokémon, how many follow the previous one in under 3 s, and the average gap (ms) */
  /** User agents seen (most recent first) */
  agents: { ua: string; at: string }[];
  swaps: number;
  swapsFast: number;
  swapMeanMs: number;
  flags: string[];
  score: number;
}

/**
 * Who might be playing with a script: the pace of their actions (regularity, speed, hours without rest), how much they
 * farm the tall grass, and whether they ever open a page of the game. The built-in Auto mode is regular too, so a
 * regular rhythm alone is only a hint.
 */
export async function suspects(days: number, limit = 60): Promise<Suspect[]> {
  await flushUsage();
  const dayList = Array.from({ length: days }, (_, i) => usageDay(new Date(Date.now() - i * 86_400_000)));
  const per = new Map<
    string,
    {
      days: number;
      n: number;
      m: number;
      sdt: number;
      sdt2: number;
      fast: number;
      min: number;
      hours: number;
    }
  >();
  for (const day of dayList) {
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(cursor, 'MATCH', `pace:${day}:*`, 'COUNT', 500);
      cursor = next;
      for (const k of keys) {
        const userId = k.split(':')[2]!;
        const h = await redis.hgetall(k);
        const cur = per.get(userId) ?? {
          days: 0,
          n: 0,
          m: 0,
          sdt: 0,
          sdt2: 0,
          fast: 0,
          min: Infinity,
          hours: 0,
        };
        cur.days++;
        cur.n += Number(h.n ?? 0);
        cur.m += Number(h.m ?? 0);
        cur.sdt += Number(h.sdt ?? 0);
        cur.sdt2 += Number(h.sdt2 ?? 0);
        cur.fast += Number(h.fast ?? 0);
        cur.min = Math.min(cur.min, Number(h.min ?? Infinity));
        cur.hours = Math.max(cur.hours, Object.keys(h).filter((f) => /^h\d+$/.test(f)).length);
        per.set(userId, cur);
      }
    } while (cursor !== '0');
  }
  // Team changes (swaps) of the same days
  const swaps = new Map<string, { n: number; m: number; sdt: number; fast: number }>();
  for (const day of dayList) {
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(cursor, 'MATCH', `swap:${day}:*`, 'COUNT', 500);
      cursor = next;
      for (const k of keys) {
        const userId = k.split(':')[2]!;
        const h = await redis.hgetall(k);
        const cur = swaps.get(userId) ?? { n: 0, m: 0, sdt: 0, fast: 0 };
        cur.n += Number(h.n ?? 0);
        cur.m += Number(h.m ?? 0);
        cur.sdt += Number(h.sdt ?? 0);
        cur.fast += Number(h.fast ?? 0);
        swaps.set(userId, cur);
        // A player who only swaps still shows up
        if (!per.has(userId))
          per.set(userId, { days: 1, n: 0, m: 0, sdt: 0, sdt2: 0, fast: 0, min: Infinity, hours: 0 });
      }
    } while (cursor !== '0');
  }
  if (!per.size) return [];
  const ids = [...per.keys()];
  const since = dayList[dayList.length - 1]!;
  const hits = await db
    .select({
      userId: usageDaily.userId,
      feature: usageDaily.feature,
      hits: sql<number>`sum(${usageDaily.hits})::int`,
    })
    .from(usageDaily)
    .where(and(inArray(usageDaily.userId, ids), gte(usageDaily.day, since)))
    .groupBy(usageDaily.userId, usageDaily.feature);
  const names = await db
    .select({ id: users.id, pseudo: users.pseudo })
    .from(users)
    .where(inArray(users.id, ids));
  const nameOf = new Map(names.map((n) => [n.id, n.pseudo]));
  const hit = (u: string, f: string) => hits.find((h) => h.userId === u && h.feature === f)?.hits ?? 0;
  const out: Suspect[] = [];
  const agentsOf = async (userId: string) =>
    Object.entries(await redis.hgetall(agentKey(userId)))
      .map(([ua, at]) => ({ ua, at: new Date(Number(at)).toISOString() }))
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 5);
  for (const [userId, p] of per) {
    const agents = await agentsOf(userId);
    const mean = p.m ? p.sdt / p.m : 0;
    const variance = p.m ? Math.max(0, p.sdt2 / p.m - mean * mean) : 0;
    const cv = mean ? Math.sqrt(variance) / mean : 0;
    const grass = hit(userId, 'act:pve/grass');
    const views = ids.length
      ? hits
          .filter((h) => h.userId === userId && h.feature.startsWith('view:'))
          .reduce((s, h) => s + h.hits, 0)
      : 0;
    const flags: string[] = [];
    let score = 0;
    const flag = (f: string, s: number) => (flags.push(f), (score += s));
    if (p.n >= 150 && views === 0) flag('Aucune page ouverte (appels directs à l’API ?)', 4);
    if (p.fast >= 20) flag('Actions plus rapides que 0,4 s', 3);
    if (p.m >= 150 && cv < 0.12) flag('Rythme trop régulier (ou mode Auto)', 2);
    if (p.hours >= 18) flag(`Actif ${p.hours} h différentes dans une journée`, 3);
    if (grass >= 1500) flag(`${grass} combats de Hautes herbes`, 2);
    if (p.n >= 150 && p.m && p.m / p.n > 0.9 && p.hours >= 12) flag('Enchaîne sans pause longue', 1);
    if (agents.some((a) => NOT_A_BROWSER.test(a.ua) || !/^Mozilla\//.test(a.ua)))
      flag('User-agent qui n’est pas un navigateur (outil / script)', 4);
    if (agents.length >= 4) flag(`${agents.length} navigateurs différents`, 1);
    const sw = swaps.get(userId) ?? { n: 0, m: 0, sdt: 0, fast: 0 };
    if (sw.n >= 30 && sw.fast / Math.max(1, sw.m) >= 0.5)
      flag(`Change de Pokémon très vite (${sw.fast} fois en moins de 3 s)`, 3);
    else if (sw.n >= 200) flag(`${sw.n} changements de Pokémon`, 1);
    out.push({
      userId,
      pseudo: nameOf.get(userId) ?? '?',
      days: p.days,
      actions: p.n,
      grass,
      hours: p.hours,
      meanMs: Math.round(mean),
      cv: Math.round(cv * 100) / 100,
      minMs: Number.isFinite(p.min) ? Math.round(p.min) : 0,
      fast: p.fast,
      views,
      agents,
      swaps: sw.n,
      swapsFast: sw.fast,
      swapMeanMs: sw.m ? Math.round(sw.sdt / sw.m) : 0,
      flags,
      score,
    });
  }
  return out.sort((a, b) => b.score - a.score || b.actions - a.actions).slice(0, limit);
}

export interface GymClearsFilter {
  mode?: 'normal' | 'hard' | 'extreme';
  gym?: number;
  firstOnly?: boolean;
  limit?: number;
  /** Only the fights of this player */
  userId?: string;
}

/**
 * How the players beat the Arenas: the fights won (newest first) with each player's team (species, stars, level, awakening) and the
 * partner whose talent was on, and a summary of what is used the most among the latest ones.
 */
export async function gymClears(f: GymClearsFilter) {
  const conds = [eq(battles.mode, 'gym'), eq(battles.winner, 0)];
  if (f.userId) conds.push(eq(battles.userId, f.userId));
  // `ref` is the Arena index, prefixed by h (Hard) or x (Extreme)
  const refs = (m: string, n: number) => (m === 'hard' ? `h${n}` : m === 'extreme' ? `x${n}` : String(n));
  if (f.gym !== undefined) {
    const modes = f.mode ? [f.mode] : ['normal', 'hard', 'extreme'];
    conds.push(
      inArray(
        battles.ref,
        modes.map((m) => refs(m, f.gym!)),
      ),
    );
  } else if (f.mode === 'normal') conds.push(sql`${battles.ref} ~ '^[0-9]+$'`);
  else if (f.mode === 'hard') conds.push(sql`${battles.ref} ~ '^h[0-9]+$'`);
  else if (f.mode === 'extreme') conds.push(sql`${battles.ref} ~ '^x[0-9]+$'`);
  if (f.firstOnly) conds.push(sql`${battles.rewards}->>'firstClear' = 'true'`);
  const where = and(...conds);
  const limit = Math.max(1, Math.min(300, f.limit ?? 60));

  const [totalRow] = await db.select({ n: count() }).from(battles).where(where);
  const total = totalRow?.n ?? 0;
  type Mon = { speciesId: number; stars: number; level: number; awakening?: number; shiny?: boolean };
  type Partner = { speciesId: number; stars?: number; talent: string } | null;
  const SAMPLE = 600;
  const fetched = await db
    .select({
      id: battles.id,
      at: battles.createdAt,
      ref: battles.ref,
      team: battles.playerTeam,
      rewards: battles.rewards,
      userId: battles.userId,
      pseudo: users.pseudo,
    })
    .from(battles)
    .innerJoin(users, eq(users.id, battles.userId))
    .where(where)
    .orderBy(desc(battles.id))
    .limit(Math.max(limit, SAMPLE));

  const parse = (ref: string) => {
    const mode = ref.startsWith('h') ? 'hard' : ref.startsWith('x') ? 'extreme' : 'normal';
    return { mode, gymIndex: Number(ref.replace(/^[hx]/, '')) };
  };
  const rows = fetched.slice(0, limit).map((r) => {
    const { mode, gymIndex } = parse(r.ref);
    const gym = GYMS[gymIndex];
    const rewards = r.rewards as { partner?: Partner; firstClear?: boolean };
    return {
      id: r.id,
      at: r.at,
      userId: r.userId,
      pseudo: r.pseudo,
      mode,
      gymIndex,
      leader: gym?.leader ?? '?',
      region: gym?.region ?? '?',
      team: (r.team as Mon[]).map((m) => ({
        speciesId: m.speciesId,
        stars: m.stars,
        level: m.level,
        awakening: m.awakening ?? 0,
        shiny: !!m.shiny,
      })),
      partner: rewards.partner ?? null,
      firstClear: !!rewards.firstClear,
    };
  });

  // What is used the most among the latest wins (a Pokémon counts once per fight)
  const sample = fetched.slice(0, SAMPLE);
  const species = new Map<number, number>();
  const partners = new Map<string, { speciesId: number; talent: string; n: number }>();
  let stars = 0;
  let awakening = 0;
  let mons = 0;
  for (const r of sample) {
    const team = r.team as Mon[];
    for (const id of new Set(team.map((m) => m.speciesId))) species.set(id, (species.get(id) ?? 0) + 1);
    for (const m of team) {
      stars += m.stars;
      awakening += m.awakening ?? 0;
      mons++;
    }
    const p = (r.rewards as { partner?: Partner }).partner;
    if (p) {
      const k = `${p.speciesId}:${p.talent}`;
      const cur = partners.get(k) ?? { speciesId: p.speciesId, talent: p.talent, n: 0 };
      cur.n++;
      partners.set(k, cur);
    }
  }
  const top = <T>(list: T[], key: (t: T) => number, n: number) =>
    list.sort((a, b) => key(b) - key(a)).slice(0, n);
  return {
    total,
    rows,
    summary: {
      sample: sample.length,
      avgStars: mons ? Math.round((stars / mons) * 100) / 100 : 0,
      avgAwakening: mons ? Math.round((awakening / mons) * 100) / 100 : 0,
      withoutPartner: sample.filter((r) => !(r.rewards as { partner?: Partner }).partner).length,
      species: top(
        [...species.entries()].map(([speciesId, n]) => ({ speciesId, n })),
        (x) => x.n,
        12,
      ),
      partners: top([...partners.values()], (x) => x.n, 8),
    },
  };
}

/** The players who won Arena fights, to pick one and look at how they play: wins, last win and how far they got in each difficulty */
export async function gymClearPlayers(f: { q?: string; limit?: number }) {
  const limit = Math.max(1, Math.min(200, f.limit ?? 50));
  const q = f.q?.trim();
  const rows = await db
    .select({
      userId: battles.userId,
      pseudo: users.pseudo,
      wins: count(),
      firstClears: sql<number>`count(*) filter (where ${battles.rewards}->>'firstClear' = 'true')`.mapWith(
        Number,
      ),
      lastAt: sql<Date>`max(${battles.createdAt})`.mapWith((v) => new Date(v)),
      normal: pveProgress.gymBadges,
      hard: pveProgress.hardBadges,
      extreme: pveProgress.extremeBadges,
    })
    .from(battles)
    .innerJoin(users, eq(users.id, battles.userId))
    .leftJoin(pveProgress, eq(pveProgress.userId, battles.userId))
    .where(and(eq(battles.mode, 'gym'), eq(battles.winner, 0), q ? ilike(users.pseudo, `%${q}%`) : undefined))
    .groupBy(
      battles.userId,
      users.pseudo,
      pveProgress.gymBadges,
      pveProgress.hardBadges,
      pveProgress.extremeBadges,
    )
    .orderBy(desc(sql`max(${battles.createdAt})`))
    .limit(limit);
  return {
    players: rows.map((r) => ({
      userId: r.userId,
      pseudo: r.pseudo,
      wins: r.wins,
      firstClears: r.firstClears,
      lastAt: r.lastAt,
      progress: { normal: r.normal ?? 0, hard: r.hard ?? 0, extreme: r.extreme ?? 0 },
    })),
  };
}

// ---- What players use in the PvP Arena ----------------------------------------------------------------------------
export interface ArenaUsageFilter {
  /** attack: the teams of the fights played; defense: the defense teams in place now */
  side: 'attack' | 'defense';
  /** Attack only: the running season or every fight */
  period?: 'season' | 'all';
  /** Only this player */
  userId?: string;
}

interface UsedTeam {
  userId: string;
  mons: { speciesId: number; attacks: string[] }[];
  partner: number | null;
  won: boolean;
}

/** The Pokémon, partners and attacks players bring to the PvP Arena (admins left out) */
export async function arenaUsage(f: ArenaUsageFilter) {
  const teams: UsedTeam[] = [];
  const names = new Map<string, string>();
  const recent: (UsedTeam & { id: number; at: Date; pseudo: string; opponent: string })[] = [];
  if (f.side === 'attack') {
    const since =
      f.period === 'all'
        ? undefined
        : // The key of the running season is the date it began
          new Date((await currentSeason()).season);
    const rows = await db
      .select({
        id: battles.id,
        at: battles.createdAt,
        userId: battles.userId,
        pseudo: users.pseudo,
        ref: battles.ref,
        team: battles.playerTeam,
        winner: battles.winner,
        rewards: battles.rewards,
      })
      .from(battles)
      .innerJoin(users, eq(users.id, battles.userId))
      .where(and(eq(battles.mode, 'arena'), since ? gte(battles.createdAt, since) : undefined))
      .orderBy(desc(battles.id))
      .limit(3000);
    const opponents = rows.length
      ? await db
          .select({ id: users.id, pseudo: users.pseudo })
          .from(users)
          .where(inArray(users.id, [...new Set(rows.map((r) => r.ref))]))
      : [];
    const opponentName = new Map(opponents.map((o) => [o.id, o.pseudo]));
    for (const r of rows) {
      if (await isAdminCached(r.userId)) continue;
      names.set(r.userId, r.pseudo);
      const used: UsedTeam = {
        userId: r.userId,
        mons: (r.team as { speciesId: number; attacks?: string[] }[]).map((m) => ({
          speciesId: m.speciesId,
          attacks: m.attacks ?? [],
        })),
        partner: (r.rewards as { partners?: (number | null)[] }).partners?.[0] ?? null,
        won: r.winner === 0,
      };
      teams.push(used);
      if ((!f.userId || f.userId === r.userId) && recent.length < 40)
        recent.push({
          ...used,
          id: r.id,
          at: r.at,
          pseudo: r.pseudo,
          opponent: opponentName.get(r.ref) ?? '?',
        });
    }
  } else {
    const rows = await db
      .select({
        userId: arenaTeams.userId,
        pseudo: users.pseudo,
        team: arenaTeams.team,
        partnerInstanceId: arenaTeams.partnerInstanceId,
      })
      .from(arenaTeams)
      .innerJoin(users, eq(users.id, arenaTeams.userId))
      .where(eq(arenaTeams.kind, 'defense'));
    const ids = rows.flatMap((r) => [
      ...r.team.map((m) => m.instanceId),
      ...(r.partnerInstanceId ? [r.partnerInstanceId] : []),
    ]);
    const found = ids.length
      ? await db
          .select({
            id: pokemonInstances.id,
            userId: pokemonInstances.userId,
            speciesId: pokemonInstances.speciesId,
          })
          .from(pokemonInstances)
          .where(inArray(pokemonInstances.id, ids))
      : [];
    const mons = new Map(found.map((m) => [m.id, m]));
    const sets = await db.select().from(arenaMovesets);
    const attacksOf = new Map(sets.map((x) => [`${x.userId}:${x.speciesId}`, x.attacks]));
    for (const r of rows) {
      if (await isAdminCached(r.userId)) continue;
      // A Pokémon given away or fused since the team was saved is no longer in it
      const own = (id: string | null) => {
        const m = id ? mons.get(id) : undefined;
        return m && m.userId === r.userId ? m : null;
      };
      const team = r.team.flatMap((slot) => {
        const m = own(slot.instanceId);
        return m
          ? [
              {
                speciesId: m.speciesId,
                attacks: attacksOf.get(`${r.userId}:${m.speciesId}`) ?? defaultAttacks(m.speciesId),
              },
            ]
          : [];
      });
      if (!team.length) continue;
      names.set(r.userId, r.pseudo);
      teams.push({
        userId: r.userId,
        mons: team,
        partner: own(r.partnerInstanceId)?.speciesId ?? null,
        won: false,
      });
    }
  }

  const sample = f.userId ? teams.filter((t) => t.userId === f.userId) : teams;
  type Count = { n: number; wins: number; players: Set<string> };
  const species = new Map<number, Count>();
  const partners = new Map<number, Count>();
  const attacks = new Map<string, Count>();
  const add = <K>(map: Map<K, Count>, key: K, t: UsedTeam) => {
    const c = map.get(key) ?? { n: 0, wins: 0, players: new Set<string>() };
    c.n++;
    if (t.won) c.wins++;
    c.players.add(t.userId);
    map.set(key, c);
  };
  for (const t of sample) {
    // A Pokémon or an attack counts once per team
    for (const id of new Set(t.mons.map((m) => m.speciesId))) add(species, id, t);
    for (const a of new Set(t.mons.flatMap((m) => m.attacks))) add(attacks, a, t);
    if (t.partner !== null) add(partners, t.partner, t);
  }
  const top = <K>(map: Map<K, Count>, n: number) =>
    [...map.entries()]
      .map(([key, c]) => ({ key, n: c.n, wins: c.wins, players: c.players.size }))
      .sort((a, b) => b.n - a.n || b.wins - a.wins)
      .slice(0, n);
  const players = [...names.entries()]
    .map(([userId, pseudo]) => {
      const mine = teams.filter((t) => t.userId === userId);
      return { userId, pseudo, teams: mine.length, wins: mine.filter((t) => t.won).length };
    })
    .sort((a, b) => b.teams - a.teams || a.pseudo.localeCompare(b.pseudo));
  return {
    sample: sample.length,
    wins: sample.filter((t) => t.won).length,
    withoutPartner: sample.filter((t) => t.partner === null).length,
    species: top(species, 25),
    partners: top(partners, 12),
    attacks: top(attacks, 20),
    players,
    recent: recent.map((r) => ({
      id: r.id,
      at: r.at,
      pseudo: r.pseudo,
      opponent: r.opponent,
      won: r.won,
      team: r.mons,
      partner: r.partner,
    })),
  };
}
