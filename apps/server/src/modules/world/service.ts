import { randomInt } from 'node:crypto';
import { and, asc, eq, gt, inArray, ne, or, sql } from 'drizzle-orm';
import {
  CITY,
  WORLD,
  WORLD_NODE_TYPES,
  computePower,
  worldPower,
  applyXp,
  gainsXp,
  armyLoad,
  armySlots,
  barracksLevel,
  militia,
  rampartBoost,
  topBuildingLevel,
  rampartLevel,
  lootFrom,
  storedLoot,
  watchtowerLevel,
  worldTeam,
  buildingCost,
  buildingSeconds,
  canPlace,
  capacityOf,
  cityUpgrade,
  collectedFrom,
  countAllowed,
  generateWorld,
  REALMS,
  realmCampCount,
  realmMoveCost,
  realmNodeCount,
  getSpecies,
  isProducer,
  maxBuildingLevel,
  mulberry32,
  outputPerHour,
  pendingOutput,
  pensionSlots,
  pickCityPlot,
  RAID,
  portalsOf,
  portalFee,
  portalJumps,
  groundAt,
  PORTAL_CITY_CLEARANCE,
  PORTAL_SITE_CLEARANCE,
  type CityPlot,
  BLOCK_MESSAGE,
  blockedOnRoad,
  findRoute,
  positionAlong,
  positionAt,
  routeSeconds,
  reachOf,
  terrainAt,
  protectedAmounts,
  settleBuilding,
  storageLevels,
  workersFor,
  type BallType,
  type CityBuilding,
  type CityBuildingType,
  type Point,
  type TargetKind,
  type WorldNodeType,
  academyLevel,
  researchCost,
  researchLevels,
  RESEARCH,
  RESEARCH_TECHS,
  type ResearchTech,
  ARENA,
  DOJO,
  arenaBoost,
  bestLevel,
  marketLimit,
  marketRates,
  type TypeSlug,
  SANCTUARY,
} from '@pokeranch/shared';
import { env } from '../../env';
import { db, type Tx } from '../../db/client';
import {
  armies,
  armyPokemon,
  buildingPokemon,
  buildings,
  cities,
  guildMembers,
  guilds,
  pokemonInstances,
  bossDamage,
  bossEvents,
  rallies,
  rallyMembers,
  pveProgress,
  users,
  wallets,
  worldCamps,
  worldNodes,
  worldReports,
  sanctuaries,
} from '../../db/schema';
import { addBalls, addBaies, addPokedollars, lockWallet } from '../../lib/economy';
import { holderOf, protectedAt, sanctuaryViews } from './sanctuaries';
import { parisDay } from '../mining/service';
import { progressQuest, questsView } from './quests';
import { researchBonus, researchOfUser, travelSeconds, workSeconds } from './research';
import { GameError } from '../../lib/errors';
import { withIdempotency } from '../../lib/idempotency';
import { evolveByLevel } from '../../lib/evolve';
import { activeBoss, bossCap } from './bossEvents';
import { activeCrystals } from '../raid/crystals';
import { readCampFatigue } from '../../lib/campFatigue';
import { redis } from '../../lib/redis';
import { getAwakeningTuning } from '../../lib/settings';
import { isAdminCached } from '../admin/access';
import { guildBonus } from '../guild/bonus';
import { cosmeticsOf } from '../achievements/service';

type Reader = Tx | typeof db;
export type ArmyRow = typeof armies.$inferSelect;
export type CityRow = typeof cities.$inferSelect;
export interface ArmyMon {
  instanceId: string;
  speciesId: number;
  level: number;
  xp: number;
  stars: number;
  /** Awakening rank (0 to 5) */
  awakening: number;
  shiny: boolean;
  position: number;
}

const ADVISORY_WORLD = 7_770_001;
const ADVISORY_CITY = 7_770_002;
const HOUR = 3_600_000;

/**
 * Admins play with a city that nobody else can see or reach: it would flood the map (and their gifts would skew
 * everything), like they are not in the rankings. They still see and play their own.
 */
const hiddenFrom = async (viewer: string, owner: string) => owner !== viewer && (await isAdminCached(owner));

// ---- World and city creation -------------------------------------------------------------------------------------

/** Fills a kingdom's map with its resource sites and wild camps the first time it is needed (the same map every time) */
export async function ensureWorld(tx: Tx, realm = 0) {
  const count = async () =>
    (
      await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(worldNodes)
        .where(eq(worldNodes.realm, realm))
    )[0]!.n;
  if ((await count()) > 0) {
    if (!trimmedWorld.has(realm)) {
      trimmedWorld.add(realm);
      await trimWorld(tx, realm);
      await clearPortals(tx, realm);
      await spreadCities(tx, realm);
    }
    return;
  }
  await tx.execute(sql`select pg_advisory_xact_lock(${ADVISORY_WORLD + realm})`);
  if ((await count()) > 0) return;
  const w = generateWorld(realm);
  await tx.insert(worldNodes).values(
    w.nodes.map((n) => ({
      realm,
      slot: n.slot,
      type: n.type,
      level: n.level,
      x: n.x,
      y: n.y,
      amount: n.amount,
    })),
  );
  await tx
    .insert(worldCamps)
    .values(w.camps.map((c) => ({ realm, slot: c.slot, level: c.level, x: c.x, y: c.y })));
}

const trimmedWorld = new Set<number>();
/**
 * Cities closer to each other than `WORLD.spacing` (placed before the distance was raised) are spread out: the oldest
 * city stays, a newer one that is too close is moved to the nearest free ground. A city with an army away is left for
 * the next start, so no march is broken.
 */
async function spreadCities(tx: Tx, realm: number) {
  const rows = await tx
    .select({ id: cities.userId, x: cities.x, y: cities.y })
    .from(cities)
    .where(eq(cities.realm, realm))
    .orderBy(asc(cities.createdAt));
  const sites = [
    ...(await tx
      .select({ x: worldNodes.x, y: worldNodes.y })
      .from(worldNodes)
      .where(eq(worldNodes.realm, realm))),
    ...(await tx
      .select({ x: worldCamps.x, y: worldCamps.y })
      .from(worldCamps)
      .where(eq(worldCamps.realm, realm))),
  ];
  const ends = portalsOf(realm).flatMap((p) => [p.a, p.b]);
  const kept: { x: number; y: number }[] = [];
  for (const c of rows) {
    if (kept.every((k) => Math.hypot(k.x - c.x, k.y - c.y) >= WORLD.spacing)) {
      kept.push(c);
      continue;
    }
    const away = await tx
      .select({ id: armies.id })
      .from(armies)
      .where(and(eq(armies.userId, c.id), ne(armies.status, 'home')))
      .limit(1);
    const ok = (x: number, y: number) =>
      x >= WORLD.cityTiles &&
      y >= WORLD.cityTiles &&
      x < WORLD.size - WORLD.cityTiles &&
      y < WORLD.size - WORLD.cityTiles &&
      groundAt({ x, y }, realm) &&
      ends.every((e) => Math.hypot(e.x - x, e.y - y) >= PORTAL_CITY_CLEARANCE) &&
      kept.every((k) => Math.hypot(k.x - x, k.y - y) >= WORLD.spacing) &&
      rows.every((o) => o === c || Math.hypot(o.x - x, o.y - y) >= 3) &&
      sites.every((o) => Math.hypot(o.x - x, o.y - y) >= WORLD.cityClearance);
    let spot: { x: number; y: number } | null = null;
    if (!away.length) {
      search: for (let r = 1; r < 70; r++)
        for (let dx = -r; dx <= r; dx++)
          for (let dy = -r; dy <= r; dy++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            if (ok(c.x + dx, c.y + dy)) {
              spot = { x: c.x + dx, y: c.y + dy };
              break search;
            }
          }
    }
    if (spot) {
      await tx.update(cities).set({ x: spot.x, y: spot.y }).where(eq(cities.userId, c.id));
      kept.push(spot);
    } else kept.push(c);
  }
}
/**
 * Portals must stand on their own: a city, site or camp created before the portals (or on an older map) that sits on or
 * next to one is moved to the nearest free ground (once per server start).
 */
async function clearPortals(tx: Tx, realm: number) {
  const ends = portalsOf(realm).flatMap((p) => [p.a, p.b]);
  const near = (x: number, y: number, r: number) => ends.some((e) => Math.hypot(e.x - x, e.y - y) < r);
  const cs = await tx
    .select({ id: cities.userId, x: cities.x, y: cities.y })
    .from(cities)
    .where(eq(cities.realm, realm));
  const ns = await tx
    .select({ id: worldNodes.id, x: worldNodes.x, y: worldNodes.y })
    .from(worldNodes)
    .where(eq(worldNodes.realm, realm));
  const ps = await tx
    .select({ id: worldCamps.id, x: worldCamps.x, y: worldCamps.y })
    .from(worldCamps)
    .where(eq(worldCamps.realm, realm));
  const sites = [...ns, ...ps];
  const clear = (x: number, y: number, city: boolean) =>
    x >= 2 &&
    y >= 2 &&
    x < WORLD.size - 2 &&
    y < WORLD.size - 2 &&
    groundAt({ x, y }, realm) &&
    !near(x, y, city ? PORTAL_CITY_CLEARANCE : PORTAL_SITE_CLEARANCE) &&
    (city
      ? cs.every((c) => Math.hypot(c.x - x, c.y - y) >= 12) &&
        sites.every((o) => Math.hypot(o.x - x, o.y - y) >= WORLD.cityClearance)
      : cs.every((c) => Math.hypot(c.x - x, c.y - y) >= WORLD.cityClearance) &&
        sites.every((o) => Math.hypot(o.x - x, o.y - y) >= 2.5));
  const nearest = (x: number, y: number, city: boolean) => {
    for (let r = 1; r < 40; r++)
      for (let dx = -r; dx <= r; dx++)
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (clear(x + dx, y + dy, city)) return { x: x + dx, y: y + dy };
        }
    return null;
  };
  for (const c of cs) {
    if (!near(c.x, c.y, PORTAL_CITY_CLEARANCE - 2)) continue;
    const { x, y } = c;
    c.x = c.y = -999; // out of the way while looking for its new place
    const spot = nearest(x, y, true);
    c.x = spot?.x ?? x;
    c.y = spot?.y ?? y;
    if (spot) await tx.update(cities).set({ x: spot.x, y: spot.y }).where(eq(cities.userId, c.id));
  }
  for (const [rows, table] of [
    [ns, worldNodes],
    [ps, worldCamps],
  ] as const)
    for (const o of rows) {
      if (!near(o.x, o.y, PORTAL_SITE_CLEARANCE)) continue;
      const { x, y } = o;
      o.x = o.y = -999;
      const spot = nearest(x, y, false);
      o.x = spot?.x ?? x;
      o.y = spot?.y ?? y;
      if (spot) await tx.update(table).set({ x: spot.x, y: spot.y }).where(eq(table.id, o.id));
    }
}

/**
 * When the number of sites or camps is lowered in the balance, a map that was already created loses its surplus (the
 * last ones of each kind) once per server start. A site or camp an army is on its way to or working at is kept until a
 * later start, so nobody loses a march.
 */
async function trimWorld(tx: Tx, realm: number) {
  const busyNodes = new Set(
    (
      await tx
        .select({ id: armies.targetId })
        .from(armies)
        .where(and(eq(armies.targetKind, 'node'), inArray(armies.status, ['marching', 'gathering'])))
    ).map((r) => r.id),
  );
  const busyCamps = new Set(
    (
      await tx
        .select({ id: armies.targetId })
        .from(armies)
        .where(and(eq(armies.targetKind, 'camp'), inArray(armies.status, ['marching'])))
    ).map((r) => r.id),
  );
  for (const type of WORLD_NODE_TYPES) {
    const rows = await tx
      .select({ id: worldNodes.id, by: worldNodes.gatheredBy })
      .from(worldNodes)
      .where(and(eq(worldNodes.realm, realm), eq(worldNodes.type, type)))
      .orderBy(asc(worldNodes.slot));
    const surplus = rows.slice(realmNodeCount(type, realm)).filter((r) => !r.by && !busyNodes.has(r.id));
    if (surplus.length)
      await tx.delete(worldNodes).where(
        inArray(
          worldNodes.id,
          surplus.map((r) => r.id),
        ),
      );
  }
  const camps = await tx
    .select({ id: worldCamps.id })
    .from(worldCamps)
    .where(eq(worldCamps.realm, realm))
    .orderBy(asc(worldCamps.slot));
  const extra = camps.slice(realmCampCount(realm)).filter((r) => !busyCamps.has(r.id));
  if (extra.length)
    await tx.delete(worldCamps).where(
      inArray(
        worldCamps.id,
        extra.map((r) => r.id),
      ),
    );
}

const plotsCache = new Map<number, ReturnType<typeof generateWorld>['plots']>();
export const plots = (realm = 0) => {
  let p = plotsCache.get(realm);
  if (!p) plotsCache.set(realm, (p = generateWorld(realm).plots));
  return p;
};

/** The player's city, created on the first visit on a free plot, with its first buildings and a few hours of protection */
export async function ensureCity(
  tx: Tx,
  userId: string,
  now: Date,
  guided = env.WORLD_GUIDED_START,
  chosen?: { realm: number; x: number; y: number },
): Promise<CityRow> {
  const [c] = await tx.select().from(cities).where(eq(cities.userId, userId));
  if (c) return c;
  await tx.execute(sql`select pg_advisory_xact_lock(${ADVISORY_CITY})`);
  const [again] = await tx.select().from(cities).where(eq(cities.userId, userId));
  if (again) return again;
  // The first kingdom that still has a free plot (the first one while it has room)
  let realm = 0;
  let spot: { x: number; y: number } | null = chosen ? { x: chosen.x, y: chosen.y } : null;
  if (chosen) realm = chosen.realm;
  // Guided start: the player places their city themselves (see `foundCity`), it is never put anywhere for them
  else if (env.WORLD_GUIDED_START) throw new GameError(409, 'Place d’abord ta ville sur la carte.');
  else
    for (const r of REALMS) {
      spot = await freePlot(tx, r.id);
      if (spot) {
        realm = r.id;
        break;
      }
    }
  if (!spot) throw new GameError(503, 'Tous les royaumes sont pleins pour le moment.');
  const [row] = await tx
    .insert(cities)
    .values({
      userId,
      realm,
      x: spot.x,
      y: spot.y,
      tutorialDone: !guided,
      shieldUntil: new Date(now.getTime() + WORLD.city.shieldHoursNew * HOUR),
    })
    .returning();
  // A guided city starts empty: the tutorial has the player build the first buildings themselves
  if (!guided)
    await tx
      .insert(buildings)
      .values(
        CITY.start.map((b) => ({ userId, type: b.type, level: b.level, cx: b.cx, cy: b.cy, accruedAt: now })),
      );
  return row!;
}

/** A plot of the kingdom where a city can stand now: far from every city and not on a stored site or camp. `null` = full. */
async function freePlot(tx: Tx, realm: number): Promise<CityPlot | null> {
  const { usable, others } = await usablePlots(tx, realm);
  try {
    return pickCityPlot(usable, others, mulberry32(randomInt(1, 2 ** 31 - 1)));
  } catch {
    return null;
  }
}

/** Every plot of the kingdom where a city can stand now, and the cities already there (admins' cities take no room) */
async function usablePlots(tx: Tx, realm: number) {
  await ensureWorld(tx, realm);
  const rows = await tx
    .select({ id: cities.userId, x: cities.x, y: cities.y })
    .from(cities)
    .where(eq(cities.realm, realm));
  // An admin's city takes no room (it is invisible), but a new city can not stand on the very same tile
  const others: { x: number; y: number }[] = [];
  const hiddenTiles = new Set<string>();
  for (const c of rows) {
    if (await isAdminCached(c.id)) hiddenTiles.add(`${c.x},${c.y}`);
    else others.push({ x: c.x, y: c.y });
  }
  const nodes = await tx
    .select({ x: worldNodes.x, y: worldNodes.y })
    .from(worldNodes)
    .where(eq(worldNodes.realm, realm));
  const camps = await tx
    .select({ x: worldCamps.x, y: worldCamps.y })
    .from(worldCamps)
    .where(eq(worldCamps.realm, realm));
  const blockers = [...nodes, ...camps];
  // A city must not land on the World boss or on a Raid crystal that is there now
  const now = new Date();
  const boss = await activeBoss(now, realm);
  const crystals = await activeCrystals(realm, now);
  const far = (p: { x: number; y: number }, o: { x: number; y: number }, min: number) =>
    Math.hypot(o.x - p.x, o.y - p.y) >= min;
  const usable = plots(realm).filter(
    (p) =>
      !hiddenTiles.has(`${p.x},${p.y}`) &&
      blockers.every((b) => far(p, b, WORLD.cityClearance)) &&
      (!boss || far(p, boss, WORLD.bosses.minCityDistance)) &&
      crystals.every((c) => far(p, c, RAID.crystals.minCityDistance)),
  );
  return { usable, others };
}

/** What the player needs to place their city: the kingdoms, and for one of them the free plots and the cities around */
export async function placementOptions(userId: string, realm: number) {
  return db.transaction(async (tx) => {
    const [mine] = await tx.select({ id: cities.userId }).from(cities).where(eq(cities.userId, userId));
    if (mine) return { hasCity: true as const };
    const r = REALMS.some((x) => x.id === realm) ? realm : 0;
    const { usable, others } = await usablePlots(tx, r);
    const free = usable.filter((p) => others.every((c) => Math.hypot(c.x - p.x, c.y - p.y) >= WORLD.spacing));
    const dwellers = await tx.select({ realm: cities.realm, id: cities.userId }).from(cities);
    const pops = new Map<number, number>();
    for (const d of dwellers)
      if (!(await isAdminCached(d.id))) pops.set(d.realm, (pops.get(d.realm) ?? 0) + 1);
    return {
      hasCity: false as const,
      realm: r,
      size: WORLD.size,
      spacing: WORLD.spacing,
      plots: free.map((p) => ({ x: p.x, y: p.y })),
      cities: others,
      realms: REALMS.map((x) => ({
        id: x.id,
        name: x.name,
        tagline: x.tagline,
        color: x.color,
        players: pops.get(x.id) ?? 0,
      })),
    };
  });
}

/** Founds the player's city on the plot they picked (it has to be one that is free: far enough from every city) */
export async function foundCity(userId: string, at: { realm: number; x: number; y: number }, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    const now = new Date();
    await tx.execute(sql`select pg_advisory_xact_lock(${ADVISORY_CITY})`);
    const [mine] = await tx.select({ id: cities.userId }).from(cities).where(eq(cities.userId, userId));
    if (mine) throw new GameError(400, 'Tu as déjà une ville.');
    if (!REALMS.some((r) => r.id === at.realm)) throw new GameError(400, 'Royaume inconnu.');
    const { usable, others } = await usablePlots(tx, at.realm);
    const ok = usable.some(
      (p) =>
        p.x === at.x &&
        p.y === at.y &&
        others.every((c) => Math.hypot(c.x - p.x, c.y - p.y) >= WORLD.spacing),
    );
    if (!ok)
      throw new GameError(400, 'Cet emplacement n’est pas libre : trop près d’une autre ville ou d’un site.');
    await ensureCity(tx, userId, now, env.WORLD_GUIDED_START, at);
    return worldStateIn(tx, userId, now);
  });
}

/** Applies a finished city upgrade */
export async function settleCity(tx: Tx, city: CityRow, now: Date): Promise<CityRow> {
  if (!city.upgradeEndsAt || city.upgradeTarget === null || city.upgradeEndsAt.getTime() > now.getTime())
    return city;
  const [row] = await tx
    .update(cities)
    .set({ level: city.upgradeTarget, upgradeTarget: null, upgradeEndsAt: null })
    .where(eq(cities.userId, city.userId))
    .returning();
  return row!;
}

/** World + city ready for a player: map seeded, city created and settled */
export async function prepare(tx: Tx, userId: string, now: Date) {
  await ensureWorld(tx);
  return settleCity(tx, await ensureCity(tx, userId, now), now);
}

// ---- Armies ------------------------------------------------------------------------------------------------------

export async function loadArmies(tx: Reader, userId: string) {
  const rows = await tx.select().from(armies).where(eq(armies.userId, userId)).orderBy(asc(armies.slot));
  const mons = rows.length
    ? await tx
        .select({
          armyId: armyPokemon.armyId,
          instanceId: pokemonInstances.id,
          speciesId: pokemonInstances.speciesId,
          level: pokemonInstances.level,
          xp: pokemonInstances.xp,
          stars: pokemonInstances.stars,
          awakening: pokemonInstances.awakening,
          shiny: pokemonInstances.isShiny,
          position: armyPokemon.position,
        })
        .from(armyPokemon)
        .innerJoin(pokemonInstances, eq(pokemonInstances.id, armyPokemon.instanceId))
        .where(
          inArray(
            armyPokemon.armyId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(armyPokemon.position))
    : [];
  return rows.map((a) => ({
    ...a,
    mons: mons.filter((m) => m.armyId === a.id) as (ArmyMon & { armyId: string })[],
  }));
}
export type LoadedArmy = Awaited<ReturnType<typeof loadArmies>>[number];

const cityPoint = (c: { x: number; y: number }): Point => ({ x: c.x, y: c.y });

/** Where an army is at `now` */
export function armyPosition(a: ArmyRow, home: Point, now: Date): Point {
  if ((a.status === 'marching' || a.status === 'returning') && a.route && a.route.length > 2)
    return positionAlong(a.route, a.departAt ?? now, a.arriveAt ?? now, now);
  if (a.status === 'marching' || a.status === 'returning')
    return positionAt(
      { x: a.fromX, y: a.fromY },
      { x: a.toX, y: a.toY },
      a.departAt ?? now,
      a.arriveAt ?? now,
      now,
    );
  if (a.status === 'gathering' || a.status === 'garrison' || a.status === 'standing')
    return { x: a.toX, y: a.toY };
  // Waiting for a rally where it was camping
  if (a.status === 'rallying' && a.nextEvent === FROM_POINT) return { x: a.toX, y: a.toY };
  return home;
}

function armyView(a: LoadedArmy, city: CityRow, now: Date, barracks: number) {
  const home = cityPoint(city);
  const at = armyPosition(a, home, now);
  return {
    id: a.id,
    slot: a.slot,
    status: a.status as 'home' | 'marching' | 'gathering' | 'returning' | 'garrison' | 'standing',
    from: a.status === 'home' ? home : { x: a.fromX, y: a.fromY },
    to: a.status === 'home' ? home : { x: a.toX, y: a.toY },
    route:
      (a.status === 'marching' || a.status === 'returning') && a.route && a.route.length > 2 ? a.route : null,
    at,
    departAt: a.departAt?.toISOString() ?? null,
    arriveAt: a.arriveAt?.toISOString() ?? null,
    targetKind: a.targetKind as TargetKind | null,
    targetId: a.targetId,
    nextEvent: a.nextEvent,
    nextEventAt: a.nextEventAt?.toISOString() ?? null,
    carried: a.carriedType ? { type: a.carriedType as WorldNodeType, amount: a.carriedAmount } : null,
    gatherStartedAt: a.gatherStartedAt?.toISOString() ?? null,
    gatherEndsAt: a.gatherEndsAt?.toISOString() ?? null,
    load: Math.round(armyLoad(a.mons, barracks) * (1 + researchBonus(city, now).load)),
    pokemon: a.mons.map((m) => ({
      instanceId: m.instanceId,
      speciesId: m.speciesId,
      level: m.level,
      stars: m.stars,
      awakening: m.awakening,
      shiny: m.shiny,
    })),
  };
}

function cityView(c: CityRow, now: Date, barracks: number) {
  const research = researchBonus(c, now);
  const upgradeOf = (level: number) => {
    const u = cityUpgrade(level);
    return { ...u, seconds: workSeconds(u.seconds, research) };
  };
  const next =
    c.level < WORLD.city.maxLevel && !c.upgradeEndsAt
      ? { level: c.level + 1, ...upgradeOf(c.level + 1) }
      : null;
  return {
    x: c.x,
    y: c.y,
    realm: c.realm,
    /** The player is still being guided through their first steps */
    tutorial: !c.tutorialDone,
    level: c.level,
    maxLevel: WORLD.city.maxLevel,
    armySlots: armySlots(barracks),
    shieldUntil:
      c.shieldUntil && c.shieldUntil.getTime() > now.getTime() ? c.shieldUntil.toISOString() : null,
    trophies: c.trophies,
    upgrade:
      c.upgradeEndsAt && c.upgradeTarget !== null
        ? {
            target: c.upgradeTarget,
            endsAt: c.upgradeEndsAt.toISOString(),
            secondsLeft: Math.max(0, Math.ceil((c.upgradeEndsAt.getTime() - now.getTime()) / 1000)),
            totalSeconds: upgradeOf(c.upgradeTarget).seconds,
          }
        : null,
    next,
  };
}

// ---- Buildings of the city ---------------------------------------------------------------------------------------

type BuildingRow = typeof buildings.$inferSelect;
const toBuilding = (r: BuildingRow): CityBuilding => ({
  id: r.id,
  type: r.type as CityBuildingType,
  level: r.level,
  cx: r.cx,
  cy: r.cy,
  upgradeTarget: r.upgradeTarget,
  upgradeEndsAt: r.upgradeEndsAt,
  stored: r.stored,
  accruedAt: r.accruedAt,
});

export interface Resident {
  buildingId: string;
  instanceId: string;
  speciesId: number;
  level: number;
  xp: number;
  stars: number;
  awakening: number;
  shiny: boolean;
}

/** The buildings of a city with every finished construction applied (and saved when `persist`) */
async function loadBuildings(tx: Reader, userId: string, now: Date, persist: boolean) {
  const q = tx.select().from(buildings).where(eq(buildings.userId, userId));
  const rows = persist ? await (q as typeof q & { for: (m: 'update') => typeof q }).for('update') : await q;
  const residents: Resident[] = rows.length
    ? await tx
        .select({
          buildingId: buildingPokemon.buildingId,
          instanceId: pokemonInstances.id,
          speciesId: pokemonInstances.speciesId,
          level: pokemonInstances.level,
          xp: pokemonInstances.xp,
          stars: pokemonInstances.stars,
          awakening: pokemonInstances.awakening,
          shiny: pokemonInstances.isShiny,
        })
        .from(buildingPokemon)
        .innerJoin(pokemonInstances, eq(pokemonInstances.id, buildingPokemon.instanceId))
        .where(
          inArray(
            buildingPokemon.buildingId,
            rows.map((r) => r.id),
          ),
        )
    : [];
  const unitsOf = (id: string) => Math.max(1, residents.filter((r) => r.buildingId === id).length);
  const state = rows.map((r) => settleBuilding(toBuilding(r), now, unitsOf(r.id)));
  if (persist)
    for (const b of state) {
      const old = rows.find((r) => r.id === b.id)!;
      if (b.level !== old.level)
        await tx
          .update(buildings)
          .set({
            level: b.level,
            upgradeTarget: null,
            upgradeEndsAt: null,
            stored: b.stored,
            accruedAt: b.accruedAt,
          })
          .where(eq(buildings.id, b.id));
    }
  return { state, residents };
}

/** Takes the lootable share of what is waiting in a city's producers: they keep the rest. Returns what was taken. */
export async function takeStoredLoot(tx: Tx, state: CityBuilding[], at: Date) {
  const loot = storedLoot(state, at);
  for (const t of loot.takes)
    await tx.update(buildings).set({ stored: t.left, accruedAt: at }).where(eq(buildings.id, t.id));
  return loot;
}

/** Buildings of a player as they are at `at`, without saving anything (for fights and loot) */
export async function effectiveBuildings(tx: Reader, userId: string, at: Date) {
  return (await loadBuildings(tx, userId, at, false)).state;
}

const busyBuilders = (state: CityBuilding[], now: Date) =>
  state.filter((b) => b.upgradeEndsAt && b.upgradeEndsAt.getTime() > now.getTime()).length;

function buildingViews(
  state: CityBuilding[],
  residents: Resident[],
  now: Date,
  cityLevel: number,
  bonus: number,
  research: ReturnType<typeof researchBonus>,
) {
  return state.map((b) => {
    // The Pension gives XP, which the "Industrie" research does not touch
    const gm = (1 + bonus) * (b.type === 'pension' ? 1 : 1 + research.industry);
    const seconds = (level: number) => workSeconds(buildingSeconds(b.type, level, WORLD.timeSpeed), research);
    const mine = residents.filter((r) => r.buildingId === b.id);
    const units = Math.max(1, mine.length);
    const producer = isProducer(b.type);
    const idlePension = b.type === 'pension' && !mine.length;
    const max = maxBuildingLevel(b.type, cityLevel);
    const target = b.level + 1;
    return {
      id: b.id,
      type: b.type,
      label: CITY.buildings[b.type].label,
      level: b.level,
      cx: b.cx,
      cy: b.cy,
      size: CITY.buildings[b.type].size,
      maxLevel: max,
      upgrade:
        b.upgradeEndsAt && b.upgradeTarget !== null
          ? {
              target: b.upgradeTarget,
              endsAt: b.upgradeEndsAt.toISOString(),
              secondsLeft: Math.max(0, Math.ceil((b.upgradeEndsAt.getTime() - now.getTime()) / 1000)),
              totalSeconds: seconds(b.upgradeTarget),
            }
          : null,
      next:
        b.level > 0 && !b.upgradeEndsAt && target <= max
          ? {
              level: target,
              cost: buildingCost(b.type, target),
              seconds: seconds(target),
            }
          : null,
      // The guild hall bonus multiplies what is handed over
      pending: producer && !idlePension ? pendingOutput(b, now, units) * gm : 0,
      capacity: producer ? capacityOf(b, units) * gm : 0,
      perHour: producer && !idlePension ? outputPerHour(b.type, b.level) * units * gm : 0,
      slots: residentSlots(b),
      pokemon: mine.map((r) => ({
        instanceId: r.instanceId,
        speciesId: r.speciesId,
        level: r.level,
        stars: r.stars,
        awakening: r.awakening,
        shiny: r.shiny,
      })),
    };
  });
}

/** Everything the client needs about the player's own city: buildings, armies, limits */
async function stateOf(tx: Tx, userId: string, now: Date, persist: boolean) {
  const city = await prepare(tx, userId, now);
  const { state, residents } = await loadBuildings(tx, userId, now, persist);
  const bonus = await guildBonus(tx, userId);
  const barracks = barracksLevel(state);
  const mine = await loadArmies(tx, userId);
  const research = researchBonus(city, now);
  const types = Object.keys(CITY.buildings) as CityBuildingType[];
  return {
    serverNow: now.toISOString(),
    campFatigue: await readCampFatigue(userId, now),
    size: WORLD.size,
    armyCapacity: WORLD.armySize,
    cityTiles: WORLD.cityTiles,
    cityCells: WORLD.cityCells,
    hall: CITY.hall,
    city: cityView(city, now, barracks),
    guildBonus: bonus,
    protected: protectedNow(city.level, state, research.vault),
    academy: academyView(city, state, now),
    market: marketView(city, state, now),
    dojo: dojoView(city, state, now),
    quests: await questsView(tx, userId, city.level, now),
    workers: { busy: busyBuilders(state, now), total: workersFor(city.level) },
    limits: types.map((type) => ({
      type,
      label: CITY.buildings[type].label,
      size: CITY.buildings[type].size,
      count: state.filter((b) => b.type === type).length,
      max: countAllowed(type, city.level),
      cost: buildingCost(type, 1),
      seconds: workSeconds(buildingSeconds(type, 1, WORLD.timeSpeed), research),
    })),
    buildings: buildingViews(state, residents, now, city.level, bonus, research),
    armies: mine.map((a) => armyView(a, city, now, barracks)),
    watchtower: watchtowerLevel(state),
    rampart: rampartLevel(state),
    incoming: await incomingAttacks(tx, userId, watchtowerLevel(state)),
  };
}

/**
 * Attacks on their way to this city, as far as the Tour de guet lets the player know: without one nothing is
 * announced; level 1 tells that an attack is coming and when, level 3 by whom, level 5 with which Pokémon.
 */
async function incomingAttacks(tx: Tx, userId: string, tower: number) {
  if (tower < 1) return [];
  const rows = await tx
    .select({
      id: armies.id,
      userId: armies.userId,
      pseudo: users.pseudo,
      arriveAt: armies.arriveAt,
      departAt: armies.departAt,
    })
    .from(armies)
    .innerJoin(users, eq(users.id, armies.userId))
    .where(and(eq(armies.targetKind, 'city'), eq(armies.targetId, userId), eq(armies.status, 'marching')))
    .orderBy(asc(armies.arriveAt));
  const teams =
    tower >= CITY.watchtower.teamFromLevel && rows.length
      ? await tx
          .select({
            armyId: armyPokemon.armyId,
            speciesId: pokemonInstances.speciesId,
            level: pokemonInstances.level,
            stars: pokemonInstances.stars,
          })
          .from(armyPokemon)
          .innerJoin(pokemonInstances, eq(pokemonInstances.id, armyPokemon.instanceId))
          .where(
            inArray(
              armyPokemon.armyId,
              rows.map((r) => r.id),
            ),
          )
      : [];
  return rows.map((r) => ({
    id: r.id,
    arriveAt: r.arriveAt?.toISOString() ?? null,
    departAt: r.departAt?.toISOString() ?? null,
    from: tower >= CITY.watchtower.whoFromLevel ? r.pseudo : null,
    team:
      tower >= CITY.watchtower.teamFromLevel
        ? teams
            .filter((m) => m.armyId === r.id)
            .map(({ speciesId, level, stars }) => ({ speciesId, level, stars }))
        : null,
  }));
}

const protectedNow = (cityLevel: number, state: CityBuilding[], vault: number) =>
  protectedAmounts(cityLevel, storageLevels(state), vault);

// ---- Marché and Dojo ---------------------------------------------------------------------------------------------

/** Places for Pokémon in a building: the Pension and the Arène de ville take some, the others none */
const residentSlots = (b: CityBuilding) =>
  b.type === 'pension' ? pensionSlots(b.level) : b.type === 'arena' && b.level > 0 ? ARENA.slots : 0;

const tradedToday = (city: CityRow, now: Date) => (city.marketDay === parisDay(now) ? city.marketUsed : 0);

function marketView(city: CityRow, state: CityBuilding[], now: Date) {
  const level = bestLevel(state, 'market');
  return { level, ...marketRates(level), limit: marketLimit(level), used: tradedToday(city, now) };
}

function dojoView(city: CityRow, state: CityBuilding[], now: Date) {
  const level = bestLevel(state, 'dojo');
  const free = city.dojoChangedAt ? city.dojoChangedAt.getTime() + DOJO.changeHours * HOUR : 0;
  return {
    level,
    type: city.dojoType as TypeSlug | null,
    changeAt: free > now.getTime() ? new Date(free).toISOString() : null,
  };
}

export async function tradeBaies(userId: string, direction: 'buy' | 'sell', baies: number, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    const city = await prepare(tx, userId, now);
    const { state } = await loadBuildings(tx, userId, now, true);
    const level = bestLevel(state, 'market');
    if (!level) throw new GameError(400, 'Construis d’abord un Marché.');
    const used = tradedToday(city, now);
    const left = marketLimit(level) - used;
    if (baies > left)
      throw new GameError(400, `Ton Marché n’échange plus que ${Math.max(0, left)} Baies aujourd’hui.`);
    const rates = marketRates(level);
    if (direction === 'buy') {
      await addPokedollars(tx, userId, -baies * rates.buy);
      await addBaies(tx, userId, baies);
    } else {
      await addBaies(tx, userId, -baies);
      await addPokedollars(tx, userId, baies * rates.sell);
    }
    await tx
      .update(cities)
      .set({ marketDay: parisDay(now), marketUsed: used + baies })
      .where(eq(cities.userId, userId));
    return worldStateIn(tx, userId, now);
  });
}

export async function setDojoType(userId: string, type: TypeSlug, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    const city = await prepare(tx, userId, now);
    const { state } = await loadBuildings(tx, userId, now, true);
    if (!bestLevel(state, 'dojo')) throw new GameError(400, 'Construis d’abord un Dojo.');
    if (city.dojoType === type) return worldStateIn(tx, userId, now);
    if (city.dojoChangedAt && city.dojoChangedAt.getTime() + DOJO.changeHours * HOUR > now.getTime())
      throw new GameError(400, `Le Dojo ne change de type qu’une fois toutes les ${DOJO.changeHours} h.`);
    await tx.update(cities).set({ dojoType: type, dojoChangedAt: now }).where(eq(cities.userId, userId));
    return worldStateIn(tx, userId, now);
  });
}

// ---- Académie ----------------------------------------------------------------------------------------------------

/** What the Académie shows: the level of every research, the one in progress and the price of the next ones */
function academyView(city: CityRow, state: CityBuilding[], now: Date) {
  const level = academyLevel(state);
  const levels = researchLevels(city, now);
  const ends = city.researchEndsAt;
  const running = city.researchTech && ends && ends.getTime() > now.getTime();
  const tech = city.researchTech as ResearchTech;
  return {
    level,
    active: running
      ? {
          tech,
          level: levels[tech] + 1,
          endsAt: ends.toISOString(),
          secondsLeft: Math.ceil((ends.getTime() - now.getTime()) / 1000),
          totalSeconds: researchCost(levels[tech] + 1, WORLD.timeSpeed).seconds,
        }
      : null,
    techs: RESEARCH_TECHS.map((id) => ({
      id,
      level: levels[id],
      next: levels[id] < RESEARCH.maxLevel ? researchCost(levels[id] + 1, WORLD.timeSpeed) : null,
    })),
  };
}

/** Starts a research: one at a time, no builder needed, never above the level of the Académie */
export async function startResearch(userId: string, tech: ResearchTech, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    const city = await prepare(tx, userId, now);
    const { state } = await loadBuildings(tx, userId, now, true);
    const level = academyLevel(state);
    if (!level) throw new GameError(400, 'Construis d’abord une Académie.');
    if (city.researchEndsAt && city.researchEndsAt.getTime() > now.getTime())
      throw new GameError(400, 'Une recherche est déjà en cours.');
    // A finished research is written down before the next one takes its place
    const levels = researchLevels(city, now);
    const target = levels[tech] + 1;
    if (target > RESEARCH.maxLevel) throw new GameError(400, 'Cette recherche est au niveau maximum.');
    if (target > level) throw new GameError(400, 'Améliore d’abord ton Académie.');
    const cost = researchCost(target, WORLD.timeSpeed);
    await addPokedollars(tx, userId, -cost.pokedollars);
    await addBaies(tx, userId, -cost.baies);
    await tx
      .update(cities)
      .set({
        research: levels,
        researchTech: tech,
        researchEndsAt: new Date(now.getTime() + cost.seconds * 1000),
      })
      .where(eq(cities.userId, userId));
    return worldStateIn(tx, userId, now);
  });
}

export async function getWorldState(userId: string) {
  const now = new Date();
  return db.transaction(async (tx) => {
    const s = await stateOf(tx, userId, now, true);
    const [unread] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(worldReports)
      .where(and(eq(worldReports.userId, userId), sql`${worldReports.readAt} is null`));
    return { ...s, unreadReports: unread?.n ?? 0 };
  });
}

const worldStateIn = async (tx: Tx, userId: string, now: Date) => ({
  ...(await stateOf(tx, userId, now, false)),
  unreadReports: 0,
});

/** Creates or edits the army of a slot (it must be at home): 1 to 3 Pokémon of the player, none in another army */
export async function setArmy(userId: string, slot: number, instanceIds: string[], key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    const city = await prepare(tx, userId, now);
    const { state } = await loadBuildings(tx, userId, now, true);
    if (slot < 1 || slot > armySlots(barracksLevel(state)))
      throw new GameError(400, 'Cet emplacement d’armée n’est pas débloqué : améliore ta Caserne.');
    const ids = [...new Set(instanceIds)];
    if (ids.length > WORLD.armySize)
      throw new GameError(400, `Une armée compte ${WORLD.armySize} Pokémon au maximum.`);
    const [existing] = await tx
      .select()
      .from(armies)
      .where(and(eq(armies.userId, userId), eq(armies.slot, slot)))
      .for('update');
    if (existing && existing.status !== 'home')
      throw new GameError(400, 'Cette armée est en mission : rappelle-la d’abord.');
    if (ids.length) {
      const owned = await tx
        .select({ id: pokemonInstances.id, speciesId: pokemonInstances.speciesId })
        .from(pokemonInstances)
        .where(and(eq(pokemonInstances.userId, userId), inArray(pokemonInstances.id, ids)));
      if (owned.length !== ids.length) throw new GameError(404, 'Pokémon introuvable.');
      const busy = await tx
        .select({ instanceId: armyPokemon.instanceId, armyId: armyPokemon.armyId })
        .from(armyPokemon)
        .where(inArray(armyPokemon.instanceId, ids));
      const bad = busy.find((b) => b.armyId !== existing?.id);
      if (bad) {
        const sp = owned.find((o) => o.id === bad.instanceId)!;
        throw new GameError(400, `${getSpecies(sp.speciesId).name} fait déjà partie d’une autre armée.`);
      }
      const boarding = await tx
        .select({ instanceId: buildingPokemon.instanceId })
        .from(buildingPokemon)
        .where(inArray(buildingPokemon.instanceId, ids));
      if (boarding.length) {
        const sp = owned.find((o) => o.id === boarding[0]!.instanceId)!;
        throw new GameError(400, `${getSpecies(sp.speciesId).name} est déjà à la Pension ou à l’Arène.`);
      }
    }
    if (!ids.length) {
      if (existing) await tx.delete(armies).where(eq(armies.id, existing.id));
    } else {
      const army =
        existing ??
        (
          await tx
            .insert(armies)
            .values({ userId, slot, fromX: city.x, fromY: city.y, toX: city.x, toY: city.y })
            .returning()
        )[0]!;
      await tx.delete(armyPokemon).where(eq(armyPokemon.armyId, army.id));
      await tx
        .insert(armyPokemon)
        .values(ids.map((instanceId, position) => ({ instanceId, armyId: army.id, position })));
    }
    return worldStateIn(tx, userId, now);
  });
}

// ---- Building, upgrading, collecting -----------------------------------------------------------------------------

export async function buildBuilding(
  userId: string,
  type: CityBuildingType,
  cx: number,
  cy: number,
  key: string,
) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    const city = await prepare(tx, userId, now);
    const { state } = await loadBuildings(tx, userId, now, true);
    if (!CITY.buildings[type]) throw new GameError(400, 'Bâtiment inconnu.');
    if (state.filter((b) => b.type === type).length >= countAllowed(type, city.level))
      throw new GameError(
        400,
        countAllowed(type, city.level) === 0
          ? 'Améliore ta ville pour débloquer ce bâtiment.'
          : 'Tu as déjà construit le maximum de ce bâtiment.',
      );
    if (!canPlace(state, type, cx, cy, WORLD.cityCells))
      throw new GameError(400, 'Cet emplacement n’est pas libre.');
    if (busyBuilders(state, now) >= workersFor(city.level))
      throw new GameError(400, 'Tous tes ouvriers sont occupés.');
    // In the tutorial, the first Mine, Berry field and Barracks are free and ready at once: nobody is stuck or waiting
    const guidedFirst =
      !city.tutorialDone && CITY.start.some((b) => b.type === type) && !state.some((b) => b.type === type);
    if (guidedFirst) {
      await tx.insert(buildings).values({ userId, type, level: 1, cx, cy, accruedAt: now });
      return worldStateIn(tx, userId, now);
    }
    const cost = buildingCost(type, 1);
    await addPokedollars(tx, userId, -cost.pokedollars);
    if (cost.baies) await addBaies(tx, userId, -cost.baies);
    await tx.insert(buildings).values({
      userId,
      type,
      level: 0,
      cx,
      cy,
      upgradeTarget: 1,
      upgradeEndsAt: new Date(
        now.getTime() +
          workSeconds(buildingSeconds(type, 1, WORLD.timeSpeed), researchBonus(city, now)) * 1000,
      ),
      accruedAt: now,
    });
    return worldStateIn(tx, userId, now);
  });
}

export async function upgradeBuilding(userId: string, buildingId: string, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    const city = await prepare(tx, userId, now);
    const { state } = await loadBuildings(tx, userId, now, true);
    const b = state.find((x) => x.id === buildingId);
    if (!b) throw new GameError(404, 'Bâtiment introuvable.');
    if (b.upgradeEndsAt) throw new GameError(400, 'Des travaux sont déjà en cours.');
    if (b.level >= maxBuildingLevel(b.type, city.level))
      throw new GameError(
        400,
        b.level >= topBuildingLevel(b.type)
          ? 'Ce bâtiment est au niveau maximum.'
          : 'Améliore d’abord ta ville.',
      );
    if (busyBuilders(state, now) >= workersFor(city.level))
      throw new GameError(400, 'Tous tes ouvriers sont occupés.');
    const target = b.level + 1;
    const cost = buildingCost(b.type, target);
    await addPokedollars(tx, userId, -cost.pokedollars);
    if (cost.baies) await addBaies(tx, userId, -cost.baies);
    await tx
      .update(buildings)
      .set({
        upgradeTarget: target,
        upgradeEndsAt: new Date(
          now.getTime() +
            workSeconds(buildingSeconds(b.type, target, WORLD.timeSpeed), researchBonus(city, now)) * 1000,
        ),
      })
      .where(eq(buildings.id, b.id));
    return worldStateIn(tx, userId, now);
  });
}

export async function moveBuilding(userId: string, buildingId: string, cx: number, cy: number, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    await prepare(tx, userId, now);
    const { state } = await loadBuildings(tx, userId, now, true);
    const b = state.find((x) => x.id === buildingId);
    if (!b) throw new GameError(404, 'Bâtiment introuvable.');
    if (!canPlace(state, b.type, cx, cy, WORLD.cityCells, b.id))
      throw new GameError(400, 'Cet emplacement n’est pas libre.');
    await tx.update(buildings).set({ cx, cy }).where(eq(buildings.id, b.id));
    return worldStateIn(tx, userId, now);
  });
}

interface Gain {
  buildingId: string;
  type: CityBuildingType;
  pokedollars?: number;
  baies?: number;
  balls?: Partial<Record<BallType, number>>;
  xp?: { instanceId: string; speciesId: number; gained: number; levelBefore: number; levelAfter: number }[];
}

/** Collects one producer: pays the wallet (or the Pension residents), resets the stock */
async function collectOne(
  tx: Tx,
  userId: string,
  b: CityBuilding,
  residents: Resident[],
  now: Date,
  bonus: number,
): Promise<Gain | null> {
  const mine = residents.filter((r) => r.buildingId === b.id);
  if (b.type === 'pension' && !mine.length) return null;
  const units = Math.max(1, mine.length);
  const pending = pendingOutput(b, now, units);
  const industry = b.type === 'pension' ? 0 : (await researchOfUser(tx, userId, now)).industry;
  const gm = (1 + bonus) * (1 + industry);
  const amount = pending * gm;
  let consumed = Math.floor(amount);
  const out: Gain = { buildingId: b.id, type: b.type };
  const got = collectedFrom(b, amount);
  if ('pokedollars' in got && got.pokedollars) {
    await addPokedollars(tx, userId, got.pokedollars);
    out.pokedollars = got.pokedollars;
  }
  if ('baies' in got && got.baies) {
    await addBaies(tx, userId, got.baies);
    out.baies = got.baies;
  }
  if ('balls' in got && got.balls) {
    out.balls = {};
    for (const [ball, n] of Object.entries(got.balls) as [BallType, number][])
      if (n > 0) {
        await addBalls(tx, userId, ball, n);
        out.balls[ball] = n;
      }
  }
  if ('xp' in got && got.xp) {
    const each = Math.floor(got.xp / units);
    consumed = each * units;
    out.xp = [];
    const awakeTuning = await getAwakeningTuning();
    if (each > 0)
      for (const r of mine) {
        // A Pokémon at the maximum level gains nothing more, unless a 6-star one fills its awakening gauge
        const got = gainsXp(r.level, r.stars, r.awakening) ? each : 0;
        const after = applyXp(r.level, r.xp, got, { stars: r.stars, rank: r.awakening, tuning: awakeTuning });
        if (got > 0)
          await tx
            .update(pokemonInstances)
            .set({ level: after.level, xp: after.xp })
            .where(eq(pokemonInstances.id, r.instanceId));
        const evolvedTo =
          after.level > r.level ? await evolveByLevel(tx, r.instanceId, r.speciesId, after.level) : null;
        out.xp.push({
          instanceId: r.instanceId,
          speciesId: r.speciesId,
          gained: got,
          levelBefore: r.level,
          levelAfter: after.level,
          ...(evolvedTo ? { evolvedTo } : {}),
        });
      }
  }
  if (consumed <= 0) return null;
  await tx
    .update(buildings)
    .set({ stored: Math.max(0, pending - consumed / gm), accruedAt: now })
    .where(eq(buildings.id, b.id));
  return out;
}

export async function collectBuildings(userId: string, buildingId: string | undefined, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    await prepare(tx, userId, now);
    const { state, residents } = await loadBuildings(tx, userId, now, true);
    const bonus = await guildBonus(tx, userId);
    const targets = state.filter((b) => isProducer(b.type) && (!buildingId || b.id === buildingId));
    if (buildingId && !targets.length) throw new GameError(404, 'Ce bâtiment ne produit rien.');
    const gains: Gain[] = [];
    for (const b of targets) {
      const g = await collectOne(tx, userId, b, residents, now, bonus);
      if (g) gains.push(g);
    }
    if (!gains.length) throw new GameError(400, 'Rien à collecter pour l’instant.');
    await progressQuest(tx, userId, 'collect', gains.length, now);
    const total = {
      pokedollars: gains.reduce((s, g) => s + (g.pokedollars ?? 0), 0),
      baies: gains.reduce((s, g) => s + (g.baies ?? 0), 0),
      balls: { poke: 0, great: 0, ultra: 0, master: 0 } as Record<BallType, number>,
      xp: gains.flatMap((g) => g.xp ?? []),
    };
    for (const g of gains)
      for (const [ball, n] of Object.entries(g.balls ?? {}) as [BallType, number][]) total.balls[ball] += n;
    return { collected: total, world: await worldStateIn(tx, userId, now) };
  });
}

/** Sets the Pokémon living in a Pension (up to its places) */
export async function setPension(userId: string, buildingId: string, instanceIds: string[], key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    await prepare(tx, userId, now);
    const { state, residents } = await loadBuildings(tx, userId, now, true);
    const b = state.find((x) => x.id === buildingId);
    if (!b) throw new GameError(404, 'Bâtiment introuvable.');
    if (b.type !== 'pension' && b.type !== 'arena')
      throw new GameError(400, 'Ce bâtiment n’accueille pas de Pokémon.');
    const label = CITY.buildings[b.type].label;
    const slots = residentSlots(b);
    if (slots === 0) throw new GameError(400, `${label} : encore en construction.`);
    const ids = [...new Set(instanceIds)];
    if (ids.length > slots)
      throw new GameError(400, `${label} : ${slots} place${slots > 1 ? 's' : ''} au maximum.`);
    if (ids.length) {
      const owned = await tx
        .select({ id: pokemonInstances.id, speciesId: pokemonInstances.speciesId })
        .from(pokemonInstances)
        .where(and(eq(pokemonInstances.userId, userId), inArray(pokemonInstances.id, ids)));
      if (owned.length !== ids.length) throw new GameError(404, 'Pokémon introuvable.');
      const inArmy = await tx
        .select({ instanceId: armyPokemon.instanceId })
        .from(armyPokemon)
        .where(inArray(armyPokemon.instanceId, ids));
      const elsewhere = await tx
        .select({ instanceId: buildingPokemon.instanceId, buildingId: buildingPokemon.buildingId })
        .from(buildingPokemon)
        .where(inArray(buildingPokemon.instanceId, ids));
      const bad = inArmy[0] ?? elsewhere.find((e) => e.buildingId !== b.id);
      if (bad) {
        const sp = owned.find((o) => o.id === bad.instanceId)!;
        throw new GameError(400, `${getSpecies(sp.speciesId).name} est déjà occupé ailleurs.`);
      }
    }
    // The current residents are paid their XP before the group changes (the rate depends on how many there are)
    await collectOne(tx, userId, b, residents, now, await guildBonus(tx, userId));
    await tx.delete(buildingPokemon).where(eq(buildingPokemon.buildingId, b.id));
    if (ids.length)
      await tx.insert(buildingPokemon).values(ids.map((instanceId) => ({ instanceId, buildingId: b.id })));
    await tx.update(buildings).set({ stored: 0, accruedAt: now }).where(eq(buildings.id, b.id));
    return worldStateIn(tx, userId, now);
  });
}

// ---- Sending armies ----------------------------------------------------------------------------------------------

/** What an army can cross, from the types of its Pokémon */
export async function armyReach(tx: Reader, armyId: string) {
  const rows = await tx
    .select({ speciesId: pokemonInstances.speciesId })
    .from(armyPokemon)
    .innerJoin(pokemonInstances, eq(pokemonInstances.id, armyPokemon.instanceId))
    .where(eq(armyPokemon.armyId, armyId));
  // ...on the land of the kingdom its owner lives in
  const [c] = await tx
    .select({ realm: cities.realm })
    .from(armies)
    .innerJoin(cities, eq(cities.userId, armies.userId))
    .where(eq(armies.id, armyId));
  return reachOf(
    rows.map((r) => r.speciesId),
    c?.realm ?? 0,
  );
}

/** Whether the player has cleared enough gyms to enter the world */
export async function worldAccess(userId: string) {
  const [p] = await db
    .select({ badges: pveProgress.gymBadges })
    .from(pveProgress)
    .where(eq(pveProgress.userId, userId));
  const badges = p?.badges ?? 0;
  return { unlocked: badges >= WORLD.unlock.badges, badges, required: WORLD.unlock.badges };
}

export type MarchTarget =
  | { kind: 'node' | 'camp' | 'city' | 'ally' | 'army' | 'boss' | 'sanctuary'; id: string }
  /** A free destination: the army camps there */
  | { kind: 'point'; x: number; y: number };

const refreshed = (n: typeof worldNodes.$inferSelect, now: Date) =>
  n.respawnAt && n.respawnAt.getTime() <= now.getTime()
    ? { ...n, amount: WORLD.nodes.amount[n.type as WorldNodeType][n.level - 1]!, respawnAt: null }
    : n;

/**
 * An enemy army that can be fought right now: it belongs to someone else (not a guildmate), is out in the open
 * (marching, returning, gathering or camping) and its owner has no shield. Returns where it is.
 */
export async function attackableArmy(tx: Reader, attackerId: string, armyId: string, now: Date) {
  const [foe] = await tx.select().from(armies).where(eq(armies.id, armyId));
  if (!foe) throw new GameError(404, 'Armée introuvable.');
  if (foe.userId === attackerId) throw new GameError(400, 'C’est ta propre armée.');
  if (foe.status === 'home' || foe.status === 'garrison')
    throw new GameError(400, 'Cette armée est à l’abri dans une ville.');
  if (await sameGuild(tx, attackerId, foe.userId))
    throw new GameError(400, 'Tu ne peux pas attaquer un membre de ta guilde.');
  const [city] = await tx.select().from(cities).where(eq(cities.userId, foe.userId));
  if (!city || (await hiddenFrom(attackerId, foe.userId))) throw new GameError(404, 'Armée introuvable.');
  const [mine] = await tx.select({ realm: cities.realm }).from(cities).where(eq(cities.userId, attackerId));
  if (mine && mine.realm !== city.realm) throw new GameError(404, 'Armée introuvable.');
  if (city.shieldUntil && city.shieldUntil.getTime() > now.getTime())
    throw new GameError(400, 'Cette armée est protégée par un bouclier.');
  return { army: foe, city, at: armyPosition(foe, cityPoint(city), now) };
}

/** Same guild? */
export async function sameGuild(tx: Reader, a: string, b: string) {
  const rows = await tx
    .select()
    .from(guildMembers)
    .where(inArray(guildMembers.userId, [a, b]));
  return rows.length === 2 && rows[0]!.guildId === rows[1]!.guildId;
}

export async function march(userId: string, armyId: string, target: MarchTarget, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    const city = await prepare(tx, userId, now);
    const [army] = await tx
      .select()
      .from(armies)
      .where(and(eq(armies.id, armyId), eq(armies.userId, userId)))
      .for('update');
    if (!army) throw new GameError(404, 'Armée introuvable.');
    // An order can be given from home, from a camp on the map, from a reinforcement post, or to redirect an army
    // that is on its way out; an army that is gathering or coming back must finish (or be recalled) first
    if (army.status === 'gathering') throw new GameError(400, 'Cette armée récolte : rappelle-la d’abord.');
    if (army.status === 'returning') throw new GameError(400, 'Cette armée rentre : attends son retour.');
    const [{ n }] = (await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(armyPokemon)
      .where(eq(armyPokemon.armyId, army.id))) as [{ n: number }];
    if (!n) throw new GameError(400, 'Cette armée est vide.');

    let to: Point;
    if (target.kind === 'point') {
      if (target.x < 0 || target.y < 0 || target.x >= WORLD.size || target.y >= WORLD.size)
        throw new GameError(400, 'Ce point est en dehors de la carte.');
      to = { x: target.x, y: target.y };
    } else if (target.kind === 'army') {
      const foe = await attackableArmy(tx, userId, target.id, now);
      to = foe.at;
    } else if (target.kind === 'node') {
      const [raw] = await tx.select().from(worldNodes).where(eq(worldNodes.id, target.id));
      if (!raw || raw.realm !== city.realm) throw new GameError(404, 'Site introuvable.');
      const node = refreshed(raw, now);
      if (node.amount <= 0) throw new GameError(400, 'Ce site est épuisé pour le moment.');
      if (node.gatheredBy) throw new GameError(400, 'Une autre armée récolte déjà ce site.');
      to = { x: node.x, y: node.y };
    } else if (target.kind === 'boss') {
      const [ev] = await tx
        .select()
        .from(bossEvents)
        .where(
          and(eq(bossEvents.id, target.id), eq(bossEvents.status, 'active'), gt(bossEvents.endsAt, now)),
        );
      if (!ev || ev.realm !== city.realm) throw new GameError(404, 'Ce boss n’est plus là.');
      const [mineDmg] = await tx
        .select({ damage: bossDamage.damage })
        .from(bossDamage)
        .where(and(eq(bossDamage.eventId, ev.id), eq(bossDamage.userId, userId)));
      if ((mineDmg?.damage ?? 0) >= bossCap(ev.maxHp))
        throw new GameError(
          400,
          `Tu as déjà infligé le maximum au boss (${Math.round(WORLD.bosses.maxShare * 100)} % de sa vie) : appelle d’autres joueurs !`,
        );
      to = { x: ev.x, y: ev.y };
    } else if (target.kind === 'sanctuary') {
      const [shrine] = await tx.select().from(sanctuaries).where(eq(sanctuaries.id, target.id));
      if (!shrine || shrine.realm !== city.realm) throw new GameError(404, 'Sanctuaire introuvable.');
      const [member] = await tx
        .select({ g: guildMembers.guildId })
        .from(guildMembers)
        .where(eq(guildMembers.userId, userId));
      if (!member) throw new GameError(400, 'Il faut une guilde pour prendre un sanctuaire.');
      if (holderOf(shrine, now) === member.g) throw new GameError(400, 'Ta guilde tient déjà ce sanctuaire.');
      if (protectedAt(shrine, now))
        throw new GameError(400, 'Ce sanctuaire vient d’être pris : il est encore protégé.');
      to = { x: shrine.x, y: shrine.y };
    } else if (target.kind === 'camp') {
      const [camp] = await tx.select().from(worldCamps).where(eq(worldCamps.id, target.id));
      if (!camp || camp.realm !== city.realm) throw new GameError(404, 'Camp introuvable.');
      if (camp.defeatedUntil && camp.defeatedUntil.getTime() > now.getTime())
        throw new GameError(400, 'Ce camp vient d’être vaincu : il reviendra bientôt.');
      to = { x: camp.x, y: camp.y };
    } else {
      if (target.id === userId) throw new GameError(400, 'C’est ta propre ville.');
      const [other] = await tx.select().from(cities).where(eq(cities.userId, target.id));
      if (!other || other.realm !== city.realm || (await hiddenFrom(userId, target.id)))
        throw new GameError(404, 'Ville introuvable : elle est peut-être dans un autre royaume.');
      const allies = await sameGuild(tx, userId, target.id);
      if (target.kind === 'city') {
        if (allies) throw new GameError(400, 'Tu ne peux pas attaquer un membre de ta guilde.');
        if (other.shieldUntil && other.shieldUntil.getTime() > now.getTime())
          throw new GameError(400, 'Cette ville est protégée par un bouclier.');
      } else {
        if (!allies) throw new GameError(400, 'Tu ne peux renforcer que les membres de ta guilde.');
        const [{ g }] = (await tx
          .select({ g: sql<number>`count(*)::int` })
          .from(armies)
          .where(
            and(
              eq(armies.targetId, target.id),
              inArray(armies.status, ['garrison', 'marching']),
              eq(armies.targetKind, 'ally'),
              ne(armies.id, army.id),
            ),
          )) as [{ g: number }];
        if (g >= WORLD.garrisonMax)
          throw new GameError(400, 'Cette ville ne peut pas accueillir plus de renforts.');
      }
      to = { x: other.x, y: other.y };
    }
    // The army leaves from where it is right now (home, its camp, or the middle of its road)
    const from = armyPosition(army, cityPoint(city), now);
    if (Math.hypot(from.x - to.x, from.y - to.y) < 0.05) throw new GameError(400, 'L’armée est déjà là.');
    // Water needs a Water-type Pokémon, mountains a Flying-type one
    const reach = await armyReach(tx, army.id);
    if (target.kind === 'point' && terrainAt(to.x, to.y, city.realm) === 'water' && !reach.swim)
      throw new GameError(400, 'Une armée ne peut pas camper dans l’eau sans Pokémon de type Eau.');
    // Water and mountains are gone around, not refused: only a goal that cannot be reached at all is
    // A site, a camp or a city in the mountains can only be reached with a Flying Pokémon in the army
    if (terrainAt(Math.floor(to.x + 0.5), Math.floor(to.y + 0.5), city.realm) === 'rock' && !reach.fly)
      throw new GameError(
        400,
        'Cette cible est dans les montagnes : il faut un Pokémon de type Vol dans l’armée pour y aller.',
      );
    let road = findRoute(from, to, reach, target.kind !== 'point');
    // A portal has a price (paid now, the way back through it is included): who cannot pay walks
    if (road && portalJumps(road) > 0) {
      const fee = portalFee(road);
      const w = await lockWallet(tx, userId);
      if (w.pokedollars >= fee.pokedollars && w.baies >= fee.baies) {
        await addPokedollars(tx, userId, -fee.pokedollars);
        await addBaies(tx, userId, -fee.baies);
      } else road = findRoute(from, to, { ...reach, portals: false }, target.kind !== 'point');
    }
    if (!road) {
      const why = blockedOnRoad(from, to, reach, false) ?? 'water';
      throw new GameError(400, BLOCK_MESSAGE[why] + ' Aucun chemin ne mène jusque-là.');
    }
    const arriveAt = new Date(
      now.getTime() + travelSeconds(routeSeconds(road), researchBonus(city, now)) * 1000,
    );
    await tx
      .update(armies)
      .set({
        status: 'marching',
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        departAt: now,
        arriveAt,
        targetKind: target.kind,
        targetId: target.kind === 'point' ? null : target.id,
        chaseLegs: 0,
        route: road.length > 2 ? road : null,
        nextEvent: 'arrive',
        nextEventAt: arriveAt,
        carriedType: null,
        carriedAmount: 0,
        gatherStartedAt: null,
        gatherEndsAt: null,
      })
      .where(eq(armies.id, army.id));
    return worldStateIn(tx, userId, now);
  });
}

/** Sends an army back to its city from wherever it is. A gathering army brings back what it has collected so far. */
export async function recall(userId: string, armyId: string, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    await prepare(tx, userId, now);
    const [army] = await tx
      .select()
      .from(armies)
      .where(and(eq(armies.id, armyId), eq(armies.userId, userId)))
      .for('update');
    if (!army) throw new GameError(404, 'Armée introuvable.');
    if (army.status === 'home') throw new GameError(400, 'Cette armée est déjà à la maison.');
    if (army.status === 'returning') throw new GameError(400, 'Cette armée rentre déjà.');
    await sendHome(tx, army, now, true);
    return worldStateIn(tx, userId, now);
  });
}

/**
 * Turns an army back toward its city from its current position. `early` = the player recalled it: a gathering
 * army keeps the share it has collected and gives the rest back to the site.
 */
export async function sendHome(tx: Tx, army: ArmyRow, at: Date, early: boolean) {
  const [city] = await tx.select().from(cities).where(eq(cities.userId, army.userId));
  if (!city) return;
  const home = cityPoint(city);
  const here = armyPosition(army, home, at);
  let carriedAmount = army.carriedAmount;
  if (army.status === 'gathering' && early && army.gatherStartedAt && army.gatherEndsAt && army.targetId) {
    const total = army.gatherEndsAt.getTime() - army.gatherStartedAt.getTime();
    const share =
      total > 0 ? Math.min(1, Math.max(0, (at.getTime() - army.gatherStartedAt.getTime()) / total)) : 1;
    carriedAmount = Math.floor(army.carriedAmount * share);
    await tx
      .update(worldNodes)
      .set({ amount: sql`${worldNodes.amount} + ${army.carriedAmount - carriedAmount}`, gatheredBy: null })
      .where(eq(worldNodes.id, army.targetId));
  }
  // Back through the portals only when the way out went through them (it was paid)
  const road = findRoute(here, home, {
    ...(await armyReach(tx, army.id)),
    portals: portalJumps(army.route) > 0,
  }) ?? [here, home];
  const arriveAt = new Date(at.getTime() + travelSeconds(routeSeconds(road), researchBonus(city, at)) * 1000);
  await tx
    .update(armies)
    .set({
      route: road.length > 2 ? road : null,
      status: 'returning',
      fromX: here.x,
      fromY: here.y,
      toX: home.x,
      toY: home.y,
      departAt: at,
      arriveAt,
      nextEvent: 'home',
      nextEventAt: arriveAt,
      carriedAmount,
      carriedType: carriedAmount > 0 ? army.carriedType : null,
      gatherStartedAt: null,
      gatherEndsAt: null,
    })
    .where(eq(armies.id, army.id));
}

// ---- City upgrade ------------------------------------------------------------------------------------------------

export async function upgradeCity(userId: string, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    const city = await prepare(tx, userId, now);
    if (city.upgradeEndsAt) throw new GameError(400, 'Des travaux sont déjà en cours.');
    if (city.level >= WORLD.city.maxLevel) throw new GameError(400, 'Ta ville est au niveau maximum.');
    const target = city.level + 1;
    const cost = cityUpgrade(target);
    await addPokedollars(tx, userId, -cost.pokedollars);
    if (cost.baies) await addBaies(tx, userId, -cost.baies);
    await tx
      .update(cities)
      .set({
        upgradeTarget: target,
        upgradeEndsAt: new Date(now.getTime() + workSeconds(cost.seconds, researchBonus(city, now)) * 1000),
      })
      .where(eq(cities.userId, userId));
    return worldStateIn(tx, userId, now);
  });
}

// ---- Map area ----------------------------------------------------------------------------------------------------

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Places the sanctuaries of a kingdom the first time its map is looked at. They stand between the city plots, so that
 * they take no room from anybody, and away from every city, site, camp and portal. One that stands too close to a city
 * plot (the distance was made longer since) is moved, with its holder and its guards.
 */
export async function ensureSanctuaries(realm: number) {
  const far = (a: Point, list: Point[], min: number) =>
    list.every((b) => Math.hypot(a.x - b.x, a.y - b.y) >= min);
  const read = (tx: Reader) => tx.select().from(sanctuaries).where(eq(sanctuaries.realm, realm));
  const wellPlaced = (s: Point) => far(s, plots(realm), SANCTUARY.clearance);
  const now = await read(db);
  if (now.length >= SANCTUARY.names.length && now.every(wellPlaced)) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${ADVISORY_CITY + 10 + realm})`);
    await ensureWorld(tx, realm);
    const rows = await read(tx);
    const kept = rows.filter(wellPlaced);
    const have = new Set(kept.map((r) => r.slot));
    const points = { x: worldNodes.x, y: worldNodes.y };
    const taken = [
      ...(await tx.select(points).from(worldNodes).where(eq(worldNodes.realm, realm))),
      ...(await tx
        .select({ x: worldCamps.x, y: worldCamps.y })
        .from(worldCamps)
        .where(eq(worldCamps.realm, realm))),
    ];
    const towns = [
      ...plots(realm),
      ...(await tx.select({ x: cities.x, y: cities.y }).from(cities).where(eq(cities.realm, realm))),
    ];
    const doors = portalsOf(realm).flatMap((p) => [p.a, p.b]);
    const free: Point[] = [];
    const edge = Math.round(WORLD.size * 0.12);
    for (let x = edge; x < WORLD.size - edge; x++)
      for (let y = edge; y < WORLD.size - edge; y++) {
        const p = { x, y };
        if (terrainAt(x, y, realm) === 'water' || terrainAt(x, y, realm) === 'rock') continue;
        if (far(p, towns, SANCTUARY.clearance) && far(p, taken, 3) && far(p, doors, PORTAL_SITE_CLEARANCE))
          free.push(p);
      }
    const placed: Point[] = [...kept];
    for (let slot = 0; slot < SANCTUARY.names.length && free.length; slot++) {
      if (have.has(slot)) continue;
      // The first one at random, the next ones as far as possible from the others
      const gap = (p: Point) => Math.min(...placed.map((o) => Math.hypot(o.x - p.x, o.y - p.y)));
      const rng = mulberry32(WORLD.seed + realm * 97 + slot);
      const at = placed.length
        ? free.reduce((best, p) => (gap(p) > gap(best) ? p : best))
        : free[Math.floor(rng() * free.length)]!;
      placed.push(at);
      await tx
        .insert(sanctuaries)
        .values({ realm, slot, x: at.x, y: at.y })
        .onConflictDoUpdate({ target: [sanctuaries.realm, sanctuaries.slot], set: { x: at.x, y: at.y } });
    }
  });
}

/** What a player sees in a part of the map: cities, sites, camps and every army on the move (with its timestamps) */
export async function getArea(userId: string, box: Box) {
  const now = new Date();
  const b = {
    x0: Math.max(0, Math.floor(box.x0)),
    y0: Math.max(0, Math.floor(box.y0)),
    x1: Math.min(WORLD.size - 1, Math.ceil(box.x1)),
    y1: Math.min(WORLD.size - 1, Math.ceil(box.y1)),
  };
  // The whole map can be asked for (strategic zoom-out)
  if (b.x1 - b.x0 > WORLD.size + 10 || b.y1 - b.y0 > WORLD.size + 10)
    throw new GameError(400, 'Zone trop grande.');
  // The map the player is on: the one of the kingdom their city stands in
  const [myCity] = await db.select({ realm: cities.realm }).from(cities).where(eq(cities.userId, userId));
  const realm = myCity?.realm ?? 0;
  await ensureSanctuaries(realm);
  const boss = await activeBoss(now, realm);
  const crystals = (await activeCrystals(realm, now)).filter(
    (c) => c.x >= b.x0 && c.x <= b.x1 && c.y >= b.y0 && c.y <= b.y1,
  );
  const [allCityRows, nodeRows, campRows, allArmyRows] = await Promise.all([
    db
      .select({
        userId: cities.userId,
        pseudo: users.pseudo,
        level: cities.level,
        x: cities.x,
        y: cities.y,
        shieldUntil: cities.shieldUntil,
        trophies: cities.trophies,
        tag: guilds.tag,
        guildId: guilds.id,
      })
      .from(cities)
      .innerJoin(users, eq(users.id, cities.userId))
      .leftJoin(guildMembers, eq(guildMembers.userId, cities.userId))
      .leftJoin(guilds, eq(guilds.id, guildMembers.guildId))
      .where(
        and(
          eq(cities.realm, realm),
          sql`${cities.x} between ${b.x0} and ${b.x1}`,
          sql`${cities.y} between ${b.y0} and ${b.y1}`,
        ),
      ),
    db
      .select()
      .from(worldNodes)
      .where(
        and(
          eq(worldNodes.realm, realm),
          sql`${worldNodes.x} between ${b.x0} and ${b.x1}`,
          sql`${worldNodes.y} between ${b.y0} and ${b.y1}`,
        ),
      ),
    db
      .select()
      .from(worldCamps)
      .where(
        and(
          eq(worldCamps.realm, realm),
          sql`${worldCamps.x} between ${b.x0} and ${b.x1}`,
          sql`${worldCamps.y} between ${b.y0} and ${b.y1}`,
        ),
      ),
    db
      .select({
        id: armies.id,
        userId: armies.userId,
        pseudo: users.pseudo,
        status: armies.status,
        route: armies.route,
        fromX: armies.fromX,
        fromY: armies.fromY,
        toX: armies.toX,
        toY: armies.toY,
        departAt: armies.departAt,
        arriveAt: armies.arriveAt,
        targetKind: armies.targetKind,
        cx: cities.x,
        cy: cities.y,
        shieldUntil: cities.shieldUntil,
        guildId: sql<
          string | null
        >`(select gm.guild_id from guild_members gm where gm.user_id = ${armies.userId})`,
        team: sql<
          number[] | null
        >`(select array_agg(pi.species_id order by ap.position) from army_pokemon ap join pokemon_instances pi on pi.id = ap.instance_id where ap.army_id = ${armies.id})`,
      })
      .from(armies)
      .innerJoin(users, eq(users.id, armies.userId))
      .innerJoin(cities, eq(cities.userId, armies.userId))
      .where(
        and(
          ne(armies.status, 'home'),
          eq(cities.realm, realm),
          // A detour can bulge out of the from/to box: armies on one are always sent (they are few)
          sql`(${armies.route} is not null or (least(${armies.fromX}, ${armies.toX}) <= ${b.x1} and greatest(${armies.fromX}, ${armies.toX}) >= ${b.x0} and least(${armies.fromY}, ${armies.toY}) <= ${b.y1} and greatest(${armies.fromY}, ${armies.toY}) >= ${b.y0}))`,
        ),
      )
      .limit(400),
  ]);
  // Admins' cities and armies are not on the map for the others
  const hidden = new Set<string>();
  for (const id of new Set([...allCityRows.map((c) => c.userId), ...allArmyRows.map((a) => a.userId)]))
    if (await hiddenFrom(userId, id)) hidden.add(id);
  const cityRows = allCityRows.filter((c) => !hidden.has(c.userId));
  const armyRows = allArmyRows.filter((a) => !hidden.has(a.userId));
  // The walls are seen by everybody (their look gives their level away); a finished work counts at once
  const walls = new Map(
    cityRows.length
      ? (
          await db
            .select()
            .from(buildings)
            .where(
              and(
                eq(buildings.type, 'rampart'),
                inArray(
                  buildings.userId,
                  cityRows.map((c) => c.userId),
                ),
              ),
            )
        ).map((b) => [
          b.userId,
          b.upgradeEndsAt && b.upgradeTarget !== null && b.upgradeEndsAt <= now ? b.upgradeTarget : b.level,
        ])
      : [],
  );
  const [mine] = await db
    .select({ g: guildMembers.guildId })
    .from(guildMembers)
    .where(eq(guildMembers.userId, userId));
  return {
    serverNow: now.toISOString(),
    cities: cityRows.map((c) => ({
      userId: c.userId,
      pseudo: c.pseudo,
      level: c.level,
      wall: walls.get(c.userId) ?? 0,
      x: c.x,
      y: c.y,
      tag: c.tag,
      trophies: c.trophies,
      mine: c.userId === userId,
      ally: !!mine && c.guildId === mine.g && c.userId !== userId,
      shielded: !!c.shieldUntil && c.shieldUntil.getTime() > now.getTime(),
    })),
    nodes: nodeRows
      .map((n) => refreshed(n, now))
      .filter((n) => n.amount > 0)
      .map((n) => ({
        id: n.id,
        type: n.type as WorldNodeType,
        level: n.level,
        x: n.x,
        y: n.y,
        amount: n.amount,
        busy: !!n.gatheredBy,
      })),
    camps: campRows
      .filter((c) => !c.defeatedUntil || c.defeatedUntil.getTime() <= now.getTime())
      .map((c) => ({
        id: c.id,
        level: c.level,
        x: c.x,
        y: c.y,
        slot: c.slot,
        respawns: c.respawns,
        boss: false,
        endsAt: null as string | null,
        hp: 0,
        maxHp: 0,
      }))
      .concat(
        boss && boss.x >= b.x0 && boss.x <= b.x1 && boss.y >= b.y0 && boss.y <= b.y1
          ? [
              {
                id: boss.id,
                level: 10,
                x: boss.x,
                y: boss.y,
                slot: boss.seed,
                respawns: 0,
                boss: true,
                endsAt: boss.endsAt.toISOString(),
                hp: boss.hp,
                maxHp: boss.maxHp,
              },
            ]
          : [],
      ),
    sanctuaries: await sanctuaryViews(realm, mine?.g ?? null, now),
    crystals: crystals.map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      speciesId: c.speciesId,
      endsAt: c.endsAt.toISOString(),
    })),
    armies: armyRows
      .filter((a) => a.status !== 'garrison')
      .map((a) => ({
        id: a.id,
        owner: {
          userId: a.userId,
          pseudo: a.pseudo,
          mine: a.userId === userId,
          ally: !!mine && a.guildId === mine.g && a.userId !== userId,
          shielded: !!a.shieldUntil && a.shieldUntil.getTime() > now.getTime(),
        },
        status: a.status,
        from: { x: a.fromX, y: a.fromY },
        to: { x: a.toX, y: a.toY },
        route:
          (a.status === 'marching' || a.status === 'returning') && a.route && a.route.length > 2
            ? a.route
            : null,
        departAt: a.departAt?.toISOString() ?? null,
        arriveAt: a.arriveAt?.toISOString() ?? null,
        targetKind: a.targetKind,
        team: a.team ?? [],
      })),
  };
}

// ---- Reports -----------------------------------------------------------------------------------------------------

export async function getReports(userId: string) {
  const rows = await db
    .select()
    .from(worldReports)
    .where(eq(worldReports.userId, userId))
    .orderBy(sql`${worldReports.createdAt} desc`)
    .limit(40);
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    battleId: r.battleId,
    data: r.data as Record<string, unknown>,
    unread: !r.readAt,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function markReportsRead(userId: string) {
  await db
    .update(worldReports)
    .set({ readAt: new Date() })
    .where(and(eq(worldReports.userId, userId), sql`${worldReports.readAt} is null`));
}

/** Armies that someone sent to this player's city to help (they go home when the guild link breaks) */
export async function garrisonedAt(tx: Reader, ownerId: string) {
  return tx
    .select()
    .from(armies)
    .where(
      and(
        eq(armies.targetId, ownerId),
        eq(armies.targetKind, 'ally'),
        or(eq(armies.status, 'garrison'), eq(armies.status, 'marching')),
      ),
    );
}

/** Reinforcements go home when the guild link breaks: the armies this player sent and the ones sent to them */
export async function recallAllies(tx: Tx, userId: string) {
  const now = new Date();
  const rows = await tx
    .select()
    .from(armies)
    .where(
      and(
        eq(armies.targetKind, 'ally'),
        inArray(armies.status, ['garrison', 'marching']),
        or(eq(armies.userId, userId), eq(armies.targetId, userId)),
      ),
    )
    .for('update');
  for (const a of rows) await sendHome(tx, a, now, false);
}

/**
 * The World profile of a player, shown when hovering their city: their city, their guild and their World power
 * (what the Pokémon are, not their level: the sum of the `worldPower` of their best Pokémon, as many as their armies
 * can hold). The exact armies stay private: only the three strongest Pokémon are shown.
 */
export async function worldProfile(viewerId: string, targetId: string) {
  const [row] = await db
    .select({
      userId: users.id,
      pseudo: users.pseudo,
      avatar: users.avatar,
      titleAchievement: users.titleAchievement,
      cityLevel: cities.level,
      trophies: cities.trophies,
      killPoints: cities.killPoints,
      shieldUntil: cities.shieldUntil,
      guildId: guildMembers.guildId,
      guildName: guilds.name,
      guildTag: guilds.tag,
    })
    .from(users)
    .innerJoin(cities, eq(cities.userId, users.id))
    .leftJoin(guildMembers, eq(guildMembers.userId, users.id))
    .leftJoin(guilds, eq(guilds.id, guildMembers.guildId))
    .where(eq(users.id, targetId));
  if (!row || (await hiddenFrom(viewerId, targetId))) throw new GameError(404, 'Ce joueur n’a pas de ville.');
  const now = new Date();
  const { state } = await loadBuildings(db, targetId, now, false);
  const slots = armySlots(barracksLevel(state));
  const mons = await db
    .select({
      speciesId: pokemonInstances.speciesId,
      stars: pokemonInstances.stars,
      level: pokemonInstances.level,
      awakening: pokemonInstances.awakening,
      shiny: pokemonInstances.isShiny,
    })
    .from(pokemonInstances)
    .where(eq(pokemonInstances.userId, targetId));
  const ranked = mons
    .map((m) => ({ ...m, power: worldPower(m.speciesId, m.stars, m.level, m.awakening) }))
    .sort((a, b) => b.power - a.power)
    .slice(0, slots * WORLD.armySize);
  const [mine] = await db
    .select({ g: guildMembers.guildId })
    .from(guildMembers)
    .where(eq(guildMembers.userId, viewerId));
  return {
    userId: row.userId,
    pseudo: row.pseudo,
    avatar: row.avatar,
    ...cosmeticsOf({ titleAchievement: row.titleAchievement }),
    mine: viewerId === targetId,
    ally: !!mine && mine.g === row.guildId && viewerId !== targetId,
    guild: row.guildId ? { name: row.guildName!, tag: row.guildTag! } : null,
    cityLevel: row.cityLevel,
    trophies: row.trophies,
    killPoints: row.killPoints,
    shielded: !!row.shieldUntil && row.shieldUntil.getTime() > now.getTime(),
    armySlots: slots,
    power: ranked.reduce((t, m) => t + m.power, 0),
    best: ranked.slice(0, 3).map((m) => ({
      speciesId: m.speciesId,
      stars: m.stars,
      level: m.level,
      awakening: m.awakening,
      shiny: m.shiny,
    })),
  };
}

/**
 * Who defends a city when it is attacked (or scouted): the three best Pokémon among the armies at home and the
 * reinforcements, the militia when there are none, all strengthened by the Remparts. The boost is part of each
 * Pokémon, so a stored fight replays the same.
 */
export async function cityDefenders(tx: Tx, defenderId: string, dCity: CityRow, t: Date) {
  const defending = await tx
    .select({ id: armies.id })
    .from(armies)
    .where(
      or(
        and(eq(armies.userId, defenderId), eq(armies.status, 'home')),
        and(eq(armies.targetKind, 'ally'), eq(armies.targetId, defenderId), eq(armies.status, 'garrison')),
      ),
    );
  const guards = defending.length
    ? await tx
        .select({
          instanceId: pokemonInstances.id,
          speciesId: pokemonInstances.speciesId,
          level: pokemonInstances.level,
          stars: pokemonInstances.stars,
          awakening: pokemonInstances.awakening,
          shiny: pokemonInstances.isShiny,
        })
        .from(armyPokemon)
        .innerJoin(pokemonInstances, eq(pokemonInstances.id, armyPokemon.instanceId))
        .where(
          inArray(
            armyPokemon.armyId,
            defending.map((d) => d.id),
          ),
        )
    : [];
  const buildings = await effectiveBuildings(tx, defenderId, t);
  // The Pokémon of the Arène de ville defend first, with its boost; the best of the others fill what is left
  const arena = buildings.find((b) => b.type === 'arena' && b.level > 0);
  const champions = arena
    ? await tx
        .select({
          instanceId: pokemonInstances.id,
          speciesId: pokemonInstances.speciesId,
          level: pokemonInstances.level,
          stars: pokemonInstances.stars,
          awakening: pokemonInstances.awakening,
          shiny: pokemonInstances.isShiny,
        })
        .from(buildingPokemon)
        .innerJoin(pokemonInstances, eq(pokemonInstances.id, buildingPokemon.instanceId))
        .where(eq(buildingPokemon.buildingId, arena.id))
    : [];
  const byPower = (x: (typeof guards)[number], y: (typeof guards)[number]) =>
    worldPower(y.speciesId, y.stars, y.level, y.awakening) -
    worldPower(x.speciesId, x.stars, x.level, x.awakening);
  const best = [
    ...champions.sort(byPower).map((m) => ({ ...m, boost: arenaBoost(arena!.level) })),
    ...guards.sort(byPower).map((m) => ({ ...m, boost: 1 })),
  ].slice(0, WORLD.armySize);
  const wall = rampartBoost(rampartLevel(buildings));
  const base = best.length
    ? best.map((g) => ({
        speciesId: g.speciesId,
        level: g.level,
        stars: g.stars,
        awakening: g.awakening,
        shiny: g.shiny,
        instanceId: g.instanceId,
        ...(g.boost > 1 ? { boost: g.boost } : {}),
      }))
    : militia(dCity.level, dCity.x * 1000 + dCity.y);
  const team = worldTeam(base).map((m) => (wall > 1 ? { ...m, boost: (m.boost ?? 1) * wall } : m));
  return { team, buildings, militia: !best.length, wall };
}

/** An observer sees a city's defenders, its walls and what could be looted, for a small price (no travel) */
export async function scoutCity(userId: string, targetId: string, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    const myCity = await prepare(tx, userId, now);
    if (targetId === userId) throw new GameError(400, 'C’est ta propre ville.');
    const [other] = await tx.select().from(cities).where(eq(cities.userId, targetId));
    if (!other || other.realm !== myCity.realm || (await hiddenFrom(userId, targetId)))
      throw new GameError(404, 'Ville introuvable.');
    if (await sameGuild(tx, userId, targetId))
      throw new GameError(400, 'Inutile d’éclairer un membre de ta guilde.');
    const cool = `scout:${userId}:${targetId}`;
    if (!(await redis.set(cool, '1', 'EX', WORLD.scout.cooldownSeconds, 'NX')))
      throw new GameError(429, 'Ton éclaireur vient de passer par là : laisse-lui un peu de temps.');
    await addPokedollars(tx, userId, -WORLD.scout.cost);
    const [target] = await tx.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, targetId));
    const [me] = await tx.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, userId));
    const def = await cityDefenders(tx, targetId, other, now);
    const [wallet] = await tx.select().from(wallets).where(eq(wallets.userId, targetId));
    const walletLoot = lootFrom(
      wallet ?? { pokedollars: 0, baies: 0 },
      other.level,
      storageLevels(def.buildings),
      researchBonus(other, now).vault,
    );
    const stored = storedLoot(def.buildings, now);
    const loot = {
      pokedollars: walletLoot.pokedollars + stored.pokedollars,
      baies: walletLoot.baies + stored.baies,
      balls: stored.balls,
      stored: { pokedollars: stored.pokedollars, baies: stored.baies },
    };
    const data = {
      targetId,
      pseudo: target?.pseudo ?? '?',
      cityLevel: other.level,
      shielded: !!other.shieldUntil && other.shieldUntil.getTime() > now.getTime(),
      militia: def.militia,
      rampart: rampartLevel(def.buildings),
      watchtower: watchtowerLevel(def.buildings),
      // (the team is already prepared for the World: its stat level and its share of awakening are in each Pokémon)
      power: def.team.reduce(
        (t, m) => t + computePower(m.speciesId, m.stars, m.statLevel ?? m.level, m.awakening ?? 0),
        0,
      ),
      defenders: def.team.map((m) => ({
        speciesId: m.speciesId,
        level: m.level,
        stars: m.stars,
        boost: m.boost ?? 1,
      })),
      loot,
    };
    await tx.insert(worldReports).values({ userId, kind: 'scout', data });
    // A watchful city notices the scout
    if (watchtowerLevel(def.buildings) >= CITY.watchtower.scoutAlertFromLevel)
      await tx
        .insert(worldReports)
        .values({ userId: targetId, kind: 'scoutAlert', data: { by: me?.pseudo ?? '?' } });
    return {
      report: data,
      pokedollars: (await tx.select().from(wallets).where(eq(wallets.userId, userId)))[0]!.pokedollars,
    };
  });
}

// ---- Guild rallies ----------------------------------------------------------------------------------------------------

const ACTIVE = ['gathering', 'marching'];

async function myGuildRole(tx: Reader, userId: string) {
  const [m] = await tx
    .select({ guildId: guildMembers.guildId, role: guildMembers.role })
    .from(guildMembers)
    .where(eq(guildMembers.userId, userId));
  return m ?? null;
}

/** An army with Pokémon, the player's own, at home or camping freely on the map (it does not have to come home first) */
async function homeArmyOf(tx: Tx, userId: string, armyId: string) {
  const [army] = await tx
    .select()
    .from(armies)
    .where(and(eq(armies.id, armyId), eq(armies.userId, userId)))
    .for('update');
  if (!army) throw new GameError(404, 'Armée introuvable.');
  if (army.status !== 'home' && army.status !== 'standing')
    throw new GameError(400, 'Cette armée doit être à la maison ou en position libre.');
  const [mine] = (await loadArmies(tx, userId)).filter((x) => x.id === army.id);
  if (!mine?.mons.length) throw new GameError(400, 'Cette armée est vide.');
  return army;
}

/** Marks an army that was camping on the map: it leaves for the rally from there, and goes back there if it is cancelled */
export const FROM_POINT = 'from-point';

const commit = (tx: Tx, army: ArmyRow, rallyId: string) =>
  tx
    .update(armies)
    .set({
      status: 'rallying',
      targetKind: 'rally',
      targetId: rallyId,
      nextEvent: army.status === 'standing' ? FROM_POINT : null,
      nextEventAt: null,
      ...(army.status === 'standing' ? { fromX: army.toX, fromY: army.toY } : {}),
    })
    .where(eq(armies.id, army.id));

/** The leader or an officer calls a rally on an enemy city or a boss camp, committing one of their armies */
export async function createRally(
  userId: string,
  targetKind: 'city' | 'boss',
  targetId: string,
  armyId: string,
  key: string,
) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    const myCity = await prepare(tx, userId, now);
    const g = await myGuildRole(tx, userId);
    if (!g) throw new GameError(400, 'Il faut être dans une guilde pour lancer un ralliement.');
    if (g.role === 'member')
      throw new GameError(403, 'Seuls le chef et les officiers lancent un ralliement.');
    const [open] = await tx
      .select({ id: rallies.id })
      .from(rallies)
      .where(and(eq(rallies.hostUserId, userId), inArray(rallies.status, ACTIVE)));
    if (open) throw new GameError(400, 'Tu as déjà un ralliement en cours.');
    if (targetKind === 'city') {
      if (targetId === userId) throw new GameError(400, 'C’est ta propre ville.');
      const [other] = await tx.select().from(cities).where(eq(cities.userId, targetId));
      if (!other || other.realm !== myCity.realm || (await hiddenFrom(userId, targetId)))
        throw new GameError(404, 'Ville introuvable.');
      if (await sameGuild(tx, userId, targetId))
        throw new GameError(400, 'Tu ne peux pas attaquer un membre de ta guilde.');
      if (other.shieldUntil && other.shieldUntil.getTime() > now.getTime())
        throw new GameError(400, 'Cette ville est protégée par un bouclier.');
    } else {
      const [ev] = await tx
        .select()
        .from(bossEvents)
        .where(and(eq(bossEvents.id, targetId), eq(bossEvents.status, 'active'), gt(bossEvents.endsAt, now)));
      if (!ev || ev.realm !== myCity.realm) throw new GameError(404, 'Ce boss n’est plus là.');
    }
    const army = await homeArmyOf(tx, userId, armyId);
    const [rally] = await tx
      .insert(rallies)
      .values({
        guildId: g.guildId,
        hostUserId: userId,
        targetKind,
        targetId,
        startAt: new Date(now.getTime() + WORLD.rally.gatherMinutes * 60_000),
      })
      .returning();
    await tx.insert(rallyMembers).values({ rallyId: rally!.id, userId, armyId: army.id });
    await commit(tx, army, rally!.id);
    return worldStateIn(tx, userId, now);
  });
}

/** A guild member commits an army at home to a rally that is still gathering */
export async function joinRally(userId: string, rallyId: string, armyId: string, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    const myCity = await prepare(tx, userId, now);
    const [rally] = await tx.select().from(rallies).where(eq(rallies.id, rallyId)).for('update');
    if (!rally || rally.status !== 'gathering') throw new GameError(400, 'Ce ralliement n’est plus ouvert.');
    const [host] = await tx
      .select({ realm: cities.realm })
      .from(cities)
      .where(eq(cities.userId, rally.hostUserId));
    if (host && host.realm !== myCity.realm)
      throw new GameError(400, 'Ce ralliement a lieu dans un autre royaume.');
    const g = await myGuildRole(tx, userId);
    if (!g || g.guildId !== rally.guildId)
      throw new GameError(403, 'Ce ralliement n’est pas celui de ta guilde.');
    const members = await tx.select().from(rallyMembers).where(eq(rallyMembers.rallyId, rallyId));
    if (members.some((m) => m.userId === userId))
      throw new GameError(400, 'Tu participes déjà à ce ralliement.');
    if (members.length >= WORLD.rally.maxArmies) throw new GameError(400, 'Ce ralliement est complet.');
    const army = await homeArmyOf(tx, userId, armyId);
    await tx.insert(rallyMembers).values({ rallyId, userId, armyId: army.id });
    await commit(tx, army, rallyId);
    return worldStateIn(tx, userId, now);
  });
}

/** Lets the armies of a rally that is still gathering go home (the host, or the guild leader, cancels) */
export async function cancelRally(userId: string, rallyId: string, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    await prepare(tx, userId, now);
    const [rally] = await tx.select().from(rallies).where(eq(rallies.id, rallyId)).for('update');
    if (!rally || rally.status !== 'gathering') throw new GameError(400, 'Ce ralliement n’est plus ouvert.');
    const g = await myGuildRole(tx, userId);
    if (rally.hostUserId !== userId && !(g && g.guildId === rally.guildId && g.role === 'leader'))
      throw new GameError(403, 'Seul celui qui a lancé le ralliement (ou le chef) peut l’annuler.');
    await releaseRally(tx, rallyId, 'cancelled');
    return worldStateIn(tx, userId, now);
  });
}

/** Sends the armies committed to a rally back to their cities' gates (still at home) and closes it */
export async function releaseRally(tx: Tx, rallyId: string, status: 'cancelled' | 'done') {
  const members = await tx.select().from(rallyMembers).where(eq(rallyMembers.rallyId, rallyId));
  if (members.length) {
    const waiting = and(
      inArray(
        armies.id,
        members.map((m) => m.armyId),
      ),
      eq(armies.status, 'rallying'),
    );
    // Those that were camping on the map go back to their place, the others stay at the gate
    await tx
      .update(armies)
      .set({ status: 'standing', targetKind: null, targetId: null, nextEvent: null, nextEventAt: null })
      .where(and(waiting, eq(armies.nextEvent, FROM_POINT)));
    await tx
      .update(armies)
      .set({ status: 'home', targetKind: null, targetId: null, nextEvent: null, nextEventAt: null })
      .where(waiting);
  }
  await tx.update(rallies).set({ status }).where(eq(rallies.id, rallyId));
}

/** The rallies of the player's guild that are open or on the road, for the panel */
export async function listRallies(userId: string) {
  const g = await myGuildRole(db, userId);
  if (!g) return { rallies: [] };
  const rows = await db
    .select({
      id: rallies.id,
      hostId: rallies.hostUserId,
      host: users.pseudo,
      targetKind: rallies.targetKind,
      targetId: rallies.targetId,
      status: rallies.status,
      startAt: rallies.startAt,
      arriveAt: rallies.arriveAt,
    })
    .from(rallies)
    .innerJoin(users, eq(users.id, rallies.hostUserId))
    .where(and(eq(rallies.guildId, g.guildId), inArray(rallies.status, ACTIVE)))
    .orderBy(asc(rallies.startAt));
  const out = [];
  for (const r of rows) {
    const members = await db
      .select({ userId: rallyMembers.userId, pseudo: users.pseudo })
      .from(rallyMembers)
      .innerJoin(users, eq(users.id, rallyMembers.userId))
      .where(eq(rallyMembers.rallyId, r.id));
    let target = '';
    if (r.targetKind === 'city')
      target = `la ville de ${(await db.select({ p: users.pseudo }).from(users).where(eq(users.id, r.targetId)))[0]?.p ?? '?'}`;
    else target = 'le boss de l’événement';
    out.push({
      id: r.id,
      host: r.host,
      mine: r.hostId === userId,
      target,
      status: r.status,
      startAt: r.startAt.toISOString(),
      arriveAt: r.arriveAt?.toISOString() ?? null,
      members: members.map((m) => m.pseudo),
      joined: members.some((m) => m.userId === userId),
      full: members.length >= WORLD.rally.maxArmies,
    });
  }
  return { rallies: out };
}

// ---- Kingdoms ----------------------------------------------------------------------------------------------------

/** What the player sees when choosing a kingdom: who lives where, what moving costs and when it is possible */
export async function realmsOverview(userId: string) {
  const now = new Date();
  const city = await db.transaction((tx) => prepare(tx, userId, now));
  const dwellers = await db.select({ realm: cities.realm, id: cities.userId }).from(cities);
  const pops: { realm: number; n: number }[] = [];
  for (const d of dwellers) {
    if (await isAdminCached(d.id)) continue;
    const row = pops.find((p) => p.realm === d.realm);
    if (row) row.n++;
    else pops.push({ realm: d.realm, n: 1 });
  }
  const cooldownEnds = city.movedAt
    ? new Date(city.movedAt.getTime() + WORLD.realms.cooldownHours * HOUR)
    : null;
  // An admin moves their city when they like (to see or test a kingdom): free, no delay
  const admin = await isAdminCached(userId);
  const free =
    admin || (!city.movedAt && now.getTime() - city.createdAt.getTime() < WORLD.realms.freeHours * HOUR);
  return {
    current: city.realm,
    admin,
    cost: free ? { pokedollars: 0, baies: 0 } : realmMoveCost(city.level),
    free,
    freeUntil:
      free && !admin
        ? new Date(city.createdAt.getTime() + WORLD.realms.freeHours * HOUR).toISOString()
        : null,
    cooldownUntil:
      !admin && cooldownEnds && cooldownEnds.getTime() > now.getTime() ? cooldownEnds.toISOString() : null,
    realms: REALMS.map((r) => ({
      id: r.id,
      name: r.name,
      tagline: r.tagline,
      traits: r.traits,
      color: r.color,
      players: pops.find((p) => p.realm === r.id)?.n ?? 0,
    })),
  };
}

/**
 * Moves the player's whole city to another kingdom (a new plot there, level and buildings kept). It costs a lot, needs
 * every army at home and no attack on its way, and has a cooldown; the first move right after the city's creation is free.
 */
export async function changeRealm(userId: string, realm: number, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const now = new Date();
    const city = await prepare(tx, userId, now);
    if (!REALMS.some((r) => r.id === realm)) throw new GameError(400, 'Royaume inconnu.');
    if (realm === city.realm) throw new GameError(400, 'Ta ville est déjà dans ce royaume.');
    // An admin moves freely: no cost, no cooldown, no arrival shield (their city is hidden from the players anyway)
    const admin = await isAdminCached(userId);
    const free =
      admin || (!city.movedAt && now.getTime() - city.createdAt.getTime() < WORLD.realms.freeHours * HOUR);
    if (city.movedAt && !free) {
      const ends = city.movedAt.getTime() + WORLD.realms.cooldownHours * HOUR;
      if (ends > now.getTime())
        throw new GameError(
          400,
          `Tu as déménagé il y a peu : encore ${Math.ceil((ends - now.getTime()) / HOUR)} h avant de pouvoir repartir.`,
        );
    }
    const [away] = await tx
      .select({ id: armies.id })
      .from(armies)
      .where(and(eq(armies.userId, userId), ne(armies.status, 'home')))
      .limit(1);
    if (away)
      throw new GameError(
        400,
        'Toutes tes armées doivent être à la maison (rappelle-les, ou attends leur retour).',
      );
    const [attack] = await tx
      .select({ id: armies.id })
      .from(armies)
      .where(
        and(eq(armies.targetId, userId), inArray(armies.targetKind, ['city']), eq(armies.status, 'marching')),
      )
      .limit(1);
    if (attack)
      throw new GameError(400, 'Une attaque est en route vers ta ville : tu ne peux pas partir maintenant.');
    // Reinforcements stationed here go back to their own city
    await recallAllies(tx, userId);
    if (!free) {
      const cost = realmMoveCost(city.level);
      await addPokedollars(tx, userId, -cost.pokedollars);
      await addBaies(tx, userId, -cost.baies);
    }
    await tx.execute(sql`select pg_advisory_xact_lock(${ADVISORY_CITY})`);
    const spot = await freePlot(tx, realm);
    if (!spot) throw new GameError(400, 'Ce royaume est plein pour le moment.');
    await tx
      .update(cities)
      .set({
        realm,
        x: spot.x,
        y: spot.y,
        // An admin's move leaves no cooldown behind, and keeps their trophies
        ...(admin
          ? {}
          : {
              movedAt: now,
              trophies: 0,
              shieldUntil: new Date(now.getTime() + WORLD.realms.arrivalShieldHours * HOUR),
            }),
      })
      .where(eq(cities.userId, userId));
    return worldStateIn(tx, userId, now);
  });
}

/**
 * The player finished (or skipped) the first-steps tutorial of the World. Someone who skips it still gets the buildings
 * the tutorial would have had them build (the first Mine, Berry field and Barracks): they are put in the city, ready.
 */
export async function finishTutorial(userId: string) {
  await db.transaction(async (tx) => {
    const now = new Date();
    const city = await prepare(tx, userId, now);
    if (!city.tutorialDone) {
      const placed: { id: string; type: CityBuildingType; cx: number; cy: number }[] = (
        await tx.select().from(buildings).where(eq(buildings.userId, userId))
      ).map((x) => ({ id: x.id, type: x.type as CityBuildingType, cx: x.cx, cy: x.cy }));
      for (const b of CITY.start) {
        if (placed.some((x) => x.type === b.type)) continue;
        let at: { cx: number; cy: number } | null = canPlace(placed, b.type, b.cx, b.cy, WORLD.cityCells)
          ? { cx: b.cx, cy: b.cy }
          : null;
        // The usual spot is taken: the first free one
        for (let cy = 0; !at && cy < WORLD.cityCells; cy++)
          for (let cx = 0; !at && cx < WORLD.cityCells; cx++)
            if (canPlace(placed, b.type, cx, cy, WORLD.cityCells)) at = { cx, cy };
        if (!at) continue;
        const [row] = await tx
          .insert(buildings)
          .values({ userId, type: b.type, level: b.level, cx: at.cx, cy: at.cy, accruedAt: now })
          .returning();
        placed.push({ id: row!.id, type: b.type, cx: at.cx, cy: at.cy });
      }
    }
    await tx.update(cities).set({ tutorialDone: true }).where(eq(cities.userId, userId));
  });
  return { ok: true };
}

/** Admin: the works running in a player's city (town hall and buildings) end now; the next read applies them */
export async function finishWorks(userId: string) {
  return db.transaction(async (tx) => {
    const now = new Date();
    const done = await tx
      .update(buildings)
      .set({ upgradeEndsAt: now })
      .where(and(eq(buildings.userId, userId), sql`${buildings.upgradeTarget} is not null`))
      .returning({ id: buildings.id });
    const town = await tx
      .update(cities)
      .set({ upgradeEndsAt: now })
      .where(and(eq(cities.userId, userId), sql`${cities.upgradeTarget} is not null`))
      .returning({ id: cities.userId });
    return { finished: done.length + town.length };
  });
}

/** At start-up: every kingdom that already has a map is brought in line (sites and cities moved off the portals) */
export async function settleWorlds() {
  const { db } = await import('../../db/client');
  for (const r of REALMS) await db.transaction((tx) => ensureWorld(tx, r.id).then(() => undefined));
}
