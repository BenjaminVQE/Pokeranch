import { CITY, REALMS, WORLD, realmDef, type WorldNodeType } from '../config/balance';
import { SPECIES, findSpecies } from '../data';
import type { BattleMon } from '../battle/engine';
import { computeStats, worldStatLevel } from './stats';
import { mulberry32 } from '../rng';

export type { WorldNodeType } from '../config/balance';
export const WORLD_NODE_TYPES: WorldNodeType[] = ['mine', 'berry', 'lab'];

export interface Point {
  x: number;
  y: number;
}

/** Where an army is, from its status */
export type ArmyStatus =
  'home' | 'marching' | 'gathering' | 'returning' | 'garrison' | 'standing' | 'rallying';

/** What an army was sent to */
/** `point`: a free destination chosen on the map; the army camps there until it gets a new order */
export type TargetKind = 'node' | 'camp' | 'city' | 'ally' | 'point' | 'army' | 'rally' | 'boss';

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Seconds needed to march from a to b */
export const marchSeconds = (a: Point, b: Point) =>
  Math.max(1, Math.round(dist(a, b) / (WORLD.speed * WORLD.timeSpeed)));

/** Position of a marching army: straight line, from the departure to the arrival time */
export function positionAt(from: Point, to: Point, departAt: Date, arriveAt: Date, now: Date): Point {
  const total = arriveAt.getTime() - departAt.getTime();
  const t = total <= 0 ? 1 : Math.min(1, Math.max(0, (now.getTime() - departAt.getTime()) / total));
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
}

// ---- Army --------------------------------------------------------------------------------------------------------

/** How much an army can carry (load units): more with strong Pokémon and with the Barracks level */
export function armyLoad(mons: { level: number; stars: number }[], barracksLevel: number) {
  const L = WORLD.load;
  const base = mons.reduce(
    (s, m) => s + (L.base + L.perLevel * m.level) * (1 + L.starBonus * (m.stars - 1)),
    0,
  );
  return Math.floor(base * (1 + L.barracksBonusPerLevel * Math.max(0, barracksLevel)));
}

/** Armies a player can have, from the level of their Barracks (0 = none) */
export const armySlots = (barracksLevel: number) =>
  WORLD.armiesByBarracks[Math.min(Math.max(0, barracksLevel), WORLD.armiesByBarracks.length - 1)]!;

// ---- Resource sites ----------------------------------------------------------------------------------------------

export const nodeValueMult = (level: number) => 1 + WORLD.nodes.valuePerLevel * (level - 1);

/** Resource units that `load` load units bring back from a site of this type and level */
export const yieldFromLoad = (type: WorldNodeType, level: number, load: number) =>
  Math.floor((load / WORLD.nodes.unitLoad[type]) * nodeValueMult(level));

/** Load units that bring `amount` resource units (the reverse of yieldFromLoad) */
export const loadForAmount = (type: WorldNodeType, level: number, amount: number) =>
  Math.ceil((amount * WORLD.nodes.unitLoad[type]) / nodeValueMult(level));

export const gatherSeconds = (load: number) =>
  Math.max(1, Math.round(((load / WORLD.nodes.gatherPerMinute) * 60) / WORLD.timeSpeed));

/** What a haul of a site is worth in the player's resources (Balls: Super Balls from level 3) */
export function haulOf(type: WorldNodeType, level: number, amount: number) {
  if (type === 'mine') return { pokedollars: amount };
  if (type === 'berry') return { baies: amount };
  const great = level >= WORLD.nodes.greatFromLevel ? Math.floor(amount * WORLD.nodes.greatShare) : 0;
  return { balls: { poke: amount - great, great } };
}

// ---- City --------------------------------------------------------------------------------------------------------

/** Cost and duration (seconds) of reaching `level` (2 and above) */
export function cityUpgrade(level: number) {
  const c = WORLD.city;
  const late = c.late[level - 6];
  if (late)
    return {
      pokedollars: late.pokedollars,
      baies: late.baies,
      seconds: Math.max(1, Math.round(late.seconds / WORLD.timeSpeed)),
    };
  const k = level - 2;
  return {
    pokedollars: Math.round(c.cost.pokedollars * c.cost.growth ** k),
    baies: Math.round(c.cost.baies * c.cost.growth ** k),
    seconds: Math.max(1, Math.round((c.seconds.base * c.seconds.growth ** k) / WORLD.timeSpeed)),
  };
}

/** What cannot be looted from a city: its level protects some, every Storehouse level more */
export const protectedAmounts = (cityLevel: number, storageLevels = 0, vault = 0) => ({
  pokedollars: Math.round(
    (WORLD.city.protectedPokedollars * cityLevel + CITY.storageProtects.pokedollars * storageLevels) *
      (1 + vault),
  ),
  baies: Math.round(
    (WORLD.city.protectedBaies * cityLevel + CITY.storageProtects.baies * storageLevels) * (1 + vault),
  ),
});

/** What an attacker takes from a wallet */
export function lootFrom(
  wallet: { pokedollars: number; baies: number },
  cityLevel: number,
  storageLevels = 0,
  vault = 0,
) {
  const prot = protectedAmounts(cityLevel, storageLevels, vault);
  return {
    pokedollars: Math.floor(Math.max(0, wallet.pokedollars - prot.pokedollars) * WORLD.loot.share),
    baies: Math.floor(Math.max(0, wallet.baies - prot.baies) * WORLD.loot.share),
  };
}

// ---- Terrain -----------------------------------------------------------------------------------------------------
// The same terrain for everyone, used to paint the map and to keep cities, sites and camps out of the water.

const hash2 = (x: number, y: number) => {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
};
/** Smooth value noise: broad lakes, forests and rocks */
function noise2(x: number, y: number, scale: number) {
  const gx = x / scale;
  const gy = y / scale;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const s = (t: number) => t * t * (3 - 2 * t);
  const a = hash2(x0, y0);
  const b = hash2(x0 + 1, y0);
  const c = hash2(x0, y0 + 1);
  const d = hash2(x0 + 1, y0 + 1);
  return a + (b - a) * s(fx) + (c - a) * s(fy) + (a - b - c + d) * s(fx) * s(fy);
}

export type Terrain = 'water' | 'sand' | 'grass' | 'forest' | 'rock';
/** The smooth value the terrain is cut from (0 = deepest water … 1 = highest peak); every realm has its own land */
export const terrainValue = (x: number, y: number, realm = 0) => {
  const t = realmDef(realm).terrain;
  return noise2(x + t.ox, y + t.oy, t.scaleA) * 0.7 + noise2(x + t.ox, y + t.oy, t.scaleB) * 0.3;
};
const TERRAINS: Terrain[] = ['water', 'sand', 'grass', 'forest', 'rock'];
const computeTerrain = (x: number, y: number, realm: number): Terrain => {
  const t = realmDef(realm).terrain;
  const v = terrainValue(x, y, realm);
  return v < t.water
    ? 'water'
    : v < t.sand
      ? 'sand'
      : v < t.grass
        ? 'grass'
        : v < t.forest
          ? 'forest'
          : 'rock';
};
/**
 * The terrain of a whole kingdom, computed once (every tile is noise: route finding asks for tens of thousands of tiles,
 * which froze the server for a second when a long march was ordered)
 */
const terrainGrids = new Map<number, { size: number; cells: Uint8Array }>();
const terrainGrid = (realm: number) => {
  let g = terrainGrids.get(realm);
  if (!g || g.size !== WORLD.size) {
    const cells = new Uint8Array(WORLD.size * WORLD.size);
    for (let y = 0; y < WORLD.size; y++)
      for (let x = 0; x < WORLD.size; x++)
        cells[y * WORLD.size + x] = TERRAINS.indexOf(computeTerrain(x, y, realm));
    terrainGrids.set(realm, (g = { size: WORLD.size, cells }));
  }
  return g;
};
export function terrainAt(x: number, y: number, realm = 0): Terrain {
  if (Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < WORLD.size && y < WORLD.size)
    return TERRAINS[terrainGrid(realm).cells[y * WORLD.size + x]!]!;
  return computeTerrain(x, y, realm);
}
/** What an army can cross: water needs a Water-type Pokémon, mountains a Flying-type one */
export interface Reach {
  swim: boolean;
  fly: boolean;
  /** The kingdom whose land the army walks on (the first one when absent) */
  realm?: number;
  /** Set to false to walk only on foot, never through a portal (tests of the detours around obstacles) */
  portals?: boolean;
}
export function reachOf(speciesIds: number[], realm = 0): Reach {
  const types = speciesIds.flatMap((id) => findSpecies(id)?.types ?? []);
  return { swim: types.includes('water'), fly: types.includes('flying'), ...(realm ? { realm } : {}) };
}
/**
 * The first impassable terrain on the straight road between two points ('water' or 'rock'), or null.
 * The first tile (leaving) is free; so is the last one when the goal is a site, a camp or a city.
 */
export function blockedOnRoad(
  from: Point,
  to: Point,
  reach: Reach,
  exemptEnd = true,
): 'water' | 'rock' | null {
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  const n = Math.max(1, Math.ceil(len * 2));
  for (let i = 0; i <= n; i++) {
    const d = (i / n) * len;
    if (d < 1 || (exemptEnd && len - d < 1)) continue;
    const t = d / (len || 1);
    // Points are tile coordinates; an army is drawn (and walks) through the middle of its tile
    const x = Math.floor(from.x + 0.5 + (to.x - from.x) * t);
    const y = Math.floor(from.y + 0.5 + (to.y - from.y) * t);
    const ter = terrainAt(x, y, reach.realm ?? 0);
    if (ter === 'water' && !reach.swim) return 'water';
    if (ter === 'rock' && !reach.fly) return 'rock';
  }
  return null;
}
export const BLOCK_MESSAGE = {
  water: 'Ton armée ne peut pas traverser l’eau sans Pokémon de type Eau.',
  rock: 'Ton armée ne peut pas franchir les montagnes sans Pokémon de type Vol.',
} as const;

// ---- Routes (detours around water and mountains) ----------------------------------------------------------------

const passable = (x: number, y: number, reach: Reach) => {
  if (x < 0 || y < 0 || x >= WORLD.size || y >= WORLD.size) return false;
  const ter = terrainAt(x, y, reach.realm ?? 0);
  return !((ter === 'water' && !reach.swim) || (ter === 'rock' && !reach.fly));
};

// ---- Portals ------------------------------------------------------------------------------------------------------
/** Walking distance, in tiles, that going through a portal counts for (the trip between the two ends is almost instant) */
export const PORTAL_TILES = 4;

/** Nothing is built near a portal: cities keep this far from it (centre to centre), sites and camps this far */
export const PORTAL_CITY_CLEARANCE = 10;
export const PORTAL_SITE_CLEARANCE = 5;

/** Land a city, a site or a camp can stand on in a kingdom */
export function groundAt(p: Point, realm = 0): boolean {
  const t = terrainAt(p.x, p.y, realm);
  return t !== 'water' && !(realmDef(realm).avoidRock && t === 'rock');
}

export interface Portal {
  a: Point;
  b: Point;
}
const portalCache = new Map<number, Portal[]>();
/**
 * The portals of a kingdom: two pairs of tiles far apart (north-west ↔ south-east and north-east ↔ south-west), on land
 * and away from the cities. An army whose road is shorter through a pair takes it on its own.
 */
export function portalsOf(realm = 0): Portal[] {
  let list = portalCache.get(realm);
  if (list) return list;
  const rng = mulberry32(WORLD.seed + realm * 7919 + 4242);
  const lo = Math.round(WORLD.size * 0.12),
    mid = Math.round(WORLD.size * 0.38),
    hi = Math.round(WORLD.size * 0.62),
    top = Math.round(WORLD.size * 0.88);
  const spot = (x0: number, x1: number, y0: number, y1: number): Point => {
    for (let i = 0; i < 4000; i++) {
      const p = { x: x0 + Math.floor(rng() * (x1 - x0)), y: y0 + Math.floor(rng() * (y1 - y0)) };
      const t = terrainAt(p.x, p.y, realm);
      if (t === 'water' || t === 'rock') continue;
      return p;
    }
    return { x: Math.floor((x0 + x1) / 2), y: Math.floor((y0 + y1) / 2) };
  };
  list = [
    { a: spot(lo, mid, lo, mid), b: spot(hi, top, hi, top) },
    { a: spot(hi, top, lo, mid), b: spot(lo, mid, hi, top) },
  ];
  portalCache.set(realm, list);
  return list;
}

/** Whether a segment of a road is a jump through a portal (its two ends are the two tiles of a pair) */
export const isPortalJump = (p: Point, q: Point) => {
  for (let r = 0; r < REALMS.length; r++)
    for (const pt of portalsOf(r))
      if ((same(p, pt.a) && same(q, pt.b)) || (same(p, pt.b) && same(q, pt.a))) return true;
  return false;
};
const same = (p: Point, q: Point) => p.x === q.x && p.y === q.y;
/** How many portal jumps a road makes */
export const portalJumps = (route: Point[] | null | undefined): number => {
  let n = 0;
  for (let i = 1; route && i < route.length; i++) if (isPortalJump(route[i - 1]!, route[i]!)) n++;
  return n;
};
/** What a road costs in portals (paid when an army sets out) */
export const portalFee = (route: Point[] | null | undefined) => {
  const n = portalJumps(route);
  return { jumps: n, pokedollars: n * WORLD.portal.pokedollars, baies: n * WORLD.portal.baies };
};
const segLength = (p: Point, q: Point) => (isPortalJump(p, q) ? PORTAL_TILES : dist(p, q));

/** Length of a polyline in tiles (a jump through a portal counts for `PORTAL_TILES`) */
export const routeLength = (pts: Point[]) =>
  pts.reduce((s, p, i) => (i ? s + segLength(pts[i - 1]!, p) : 0), 0);

/** Seconds needed to march along a polyline */
export const routeSeconds = (pts: Point[]) =>
  Math.max(1, Math.round(routeLength(pts) / (WORLD.speed * WORLD.timeSpeed)));

/** Position along a polyline, in proportion to the elapsed time (the speed is constant; a portal is crossed in the middle of its jump) */
export function positionAlong(pts: Point[], departAt: Date, arriveAt: Date, now: Date): Point {
  const total = arriveAt.getTime() - departAt.getTime();
  const t = total <= 0 ? 1 : Math.min(1, Math.max(0, (now.getTime() - departAt.getTime()) / total));
  let left = routeLength(pts) * t;
  for (let i = 1; i < pts.length; i++) {
    const d = segLength(pts[i - 1]!, pts[i]!);
    if (left <= d || i === pts.length - 1) {
      if (isPortalJump(pts[i - 1]!, pts[i]!)) return left < d / 2 ? pts[i - 1]! : pts[i]!;
      const k = d > 0 ? Math.min(1, left / d) : 1;
      return {
        x: pts[i - 1]!.x + (pts[i]!.x - pts[i - 1]!.x) * k,
        y: pts[i - 1]!.y + (pts[i]!.y - pts[i - 1]!.y) * k,
      };
    }
    left -= d;
  }
  return pts[pts.length - 1]!;
}

/**
 * The road on foot (no portal) from `from` to `to`: a straight line when nothing is in the way, otherwise a detour
 * around the water / mountains it cannot cross (A* on the tiles, then straightened). `null` = no road exists.
 * Only the tile it leaves is free: a goal on ground the army cannot cross (a camp in the mountains without a Flying
 * Pokémon) has no road.
 */
function findWalkRoute(from: Point, to: Point, reach: Reach): Point[] | null {
  // The goal itself must be reachable too: a site, a camp or a city in the mountains (or in the water) can only be
  // reached by an army that can cross that ground. Only the tile an army leaves is free.
  if (!blockedOnRoad(from, to, reach, false)) return [from, to];
  const sx = Math.floor(from.x + 0.5),
    sy = Math.floor(from.y + 0.5),
    gx = Math.floor(to.x + 0.5),
    gy = Math.floor(to.y + 0.5);
  const ok = (x: number, y: number) => (x === sx && y === sy) || passable(x, y, reach);
  if (!ok(gx, gy)) return null;
  const N = WORLD.size,
    key = (x: number, y: number) => y * N + x;
  const g = new Map<number, number>([[key(sx, sy), 0]]);
  const prev = new Map<number, number>();
  const open: [number, number][] = [[Math.hypot(gx - sx, gy - sy), key(sx, sy)]]; // binary min-heap on f
  const push = (e: [number, number]) => {
    open.push(e);
    let i = open.length - 1;
    while (i > 0) {
      const par = (i - 1) >> 1;
      if (open[par]![0] <= open[i]![0]) break;
      [open[par], open[i]] = [open[i]!, open[par]!];
      i = par;
    }
  };
  const pop = () => {
    const top = open[0]!,
      last = open.pop()!;
    if (open.length) {
      open[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1,
          r = l + 1;
        let m = i;
        if (l < open.length && open[l]![0] < open[m]![0]) m = l;
        if (r < open.length && open[r]![0] < open[m]![0]) m = r;
        if (m === i) break;
        [open[m], open[i]] = [open[i]!, open[m]!];
        i = m;
      }
    }
    return top;
  };
  const closed = new Set<number>();
  let found = false;
  while (open.length) {
    const [, cur] = pop();
    if (closed.has(cur)) continue;
    closed.add(cur);
    const cx = cur % N,
      cy = (cur - cx) / N;
    if (cx === gx && cy === gy) {
      found = true;
      break;
    }
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        const nx = cx + dx,
          ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N || !ok(nx, ny)) continue;
        if (dx && dy && (!ok(cx + dx, cy) || !ok(cx, cy + dy))) continue; // no cutting corners
        const k = key(nx, ny);
        if (closed.has(k)) continue;
        const ng = g.get(cur)! + (dx && dy ? Math.SQRT2 : 1);
        if (ng < (g.get(k) ?? Infinity)) {
          g.set(k, ng);
          prev.set(k, cur);
          push([ng + Math.hypot(gx - nx, gy - ny), k]);
        }
      }
  }
  if (!found) return null;
  const cells: Point[] = [];
  for (let k: number | undefined = key(gx, gy); k !== undefined; k = prev.get(k))
    cells.push({ x: k % N, y: Math.floor(k / N) });
  cells.reverse();
  // Straighten: keep a tile only when the straight line to the next one would cross something
  const clear = (a: Point, b: Point) => {
    const len = dist(a, b),
      n = Math.max(1, Math.ceil(len * 8));
    for (let i = 0; i <= n; i++) {
      const x = Math.floor(a.x + 0.5 + ((b.x - a.x) * i) / n),
        y = Math.floor(a.y + 0.5 + ((b.y - a.y) * i) / n);
      if (!ok(x, y)) return false;
    }
    return true;
  };
  const pts: Point[] = [from];
  let i = 0;
  while (i < cells.length - 1) {
    let j = i + 1;
    while (j + 1 < cells.length && clear(pts[pts.length - 1]!, cells[j + 1]!)) j++;
    pts.push(cells[j]!);
    i = j;
  }
  if (pts.length === 1) pts.push(to);
  else pts[pts.length - 1] = to;
  return pts;
}

/** A stable 0..1 value per tile, to vary the colour of neighbouring tiles */
export const tileVariant = (x: number, y: number) => hash2(x * 3.1, y * 1.7);

// ---- Generated map -----------------------------------------------------------------------------------------------

export interface GeneratedNode extends Point {
  slot: number;
  type: WorldNodeType;
  level: number;
  amount: number;
}
/** A spot reserved for a city: sites and camps keep away from it */
export interface CityPlot extends Point {
  slot: number;
}
export interface GeneratedCamp extends Point {
  slot: number;
  level: number;
}

/** How many sites of a kind a kingdom has (some are richer in one kind) and how many wild camps */
export const realmNodeCount = (type: WorldNodeType, realm = 0) =>
  Math.round(WORLD.nodes.count[type] * realmDef(realm).nodeMult[type]);
export const realmCampCount = (_realm = 0) => WORLD.camps.count;

/** What moving the city to another kingdom costs (more for a bigger city) */
export const realmMoveCost = (cityLevel: number) => ({
  pokedollars: WORLD.realms.baseCost + WORLD.realms.perCityLevel * Math.max(0, cityLevel - 1),
  baies: WORLD.realms.baies,
});
export const REALM_COUNT = REALMS.length;

const center = (WORLD.size - 1) / 2;
/** 0 at the centre of the map, about 1 in the corners */
export const ring = (p: Point) => dist(p, { x: center, y: center }) / (center * Math.SQRT2);

/**
 * The resource sites and wild camps, generated once from the world seed: the same map every time.
 * Sites and camps are richer and stronger toward the centre, so the middle of the map is worth fighting for.
 */
export function generateWorld(realm = 0) {
  const def = realmDef(realm);
  const rng = mulberry32(WORLD.seed + realm * 7919);
  const ground = (p: Point) => {
    const t = terrainAt(p.x, p.y, realm);
    return t !== 'water' && !(def.avoidRock && t === 'rock');
  };
  const margin = 2;
  const portalEnds = portalsOf(realm).flatMap((q) => [q.a, q.b]);
  // City plots first: spread over the map, never in the water, far from each other
  const plots: CityPlot[] = [];
  const plotMargin = WORLD.cityTiles;
  for (let i = 0; i < 30_000 && plots.length < 200; i++) {
    const p = {
      x: plotMargin + Math.floor(rng() * (WORLD.size - 2 * plotMargin)),
      y: plotMargin + Math.floor(rng() * (WORLD.size - 2 * plotMargin)),
    };
    if (ring(p) < 0.3 || !ground(p)) continue;
    if (portalEnds.some((q) => dist(p, q) < PORTAL_CITY_CLEARANCE)) continue;
    if (plots.every((q) => dist(p, q) >= WORLD.spacing)) plots.push({ slot: plots.length, ...p });
  }
  const taken: Point[] = [];
  const free = (p: Point) =>
    ground(p) &&
    portalEnds.every((q) => dist(p, q) >= PORTAL_SITE_CLEARANCE) &&
    taken.every((q) => dist(p, q) >= 2.5) &&
    plots.every((q) => dist(p, q) >= WORLD.cityClearance);
  const spot = (): Point => {
    for (let i = 0; i < 500; i++) {
      const p = {
        x: margin + Math.floor(rng() * (WORLD.size - 2 * margin)),
        y: margin + Math.floor(rng() * (WORLD.size - 2 * margin)),
      };
      if (free(p)) {
        taken.push(p);
        return p;
      }
    }
    throw new Error('World generation: no free spot');
  };
  const levelAt = (p: Point, max: number) => {
    const r = Math.min(1, ring(p) + (rng() - 0.5) * 0.25);
    return Math.max(1, Math.min(max, max - Math.floor(r * max)));
  };
  const nodes: GeneratedNode[] = [];
  let slot = 0;
  for (const type of WORLD_NODE_TYPES)
    for (let i = 0; i < realmNodeCount(type, realm); i++) {
      const p = spot();
      const level = levelAt(p, 5);
      nodes.push({ slot: slot++, type, level, ...p, amount: WORLD.nodes.amount[type][level - 1]! });
    }
  const camps: GeneratedCamp[] = [];
  for (let i = 0; i < realmCampCount(realm); i++) {
    const p = spot();
    camps.push({ slot: i, level: levelAt(p, WORLD.camps.levels), ...p });
  }
  return { nodes, camps, plots };
}

// ---- Wild camps and militia --------------------------------------------------------------------------------------

export const campMonLevel = (campLevel: number) =>
  Math.round(WORLD.camps.monLevel.base + WORLD.camps.monLevel.perLevel * (campLevel - 1));

const stageFor = (level: number) => (level < 18 ? 1 : level < 34 ? 2 : 3);
const POOL = SPECIES.filter((s) => !s.isLegendary && !s.isMythical);

/** A team of wild Pokémon for a camp: species of a strength that grows with the level, deterministic from the seed */
export function wildTeam(monLevel: number, seed: number): BattleMon[] {
  const rng = mulberry32(seed);
  const targetBst = Math.min(540, 290 + monLevel * 3);
  const stars = monLevel >= 70 ? 3 : monLevel >= 40 ? 2 : 1;
  const stage = stageFor(monLevel);
  let pool = POOL.filter((s) => s.stage <= stage && Math.abs(s.bst - targetBst) <= 70);
  if (pool.length < 6) pool = POOL.filter((s) => s.stage <= stage);
  const team: BattleMon[] = [];
  for (let i = 0; i < WORLD.armySize; i++) {
    const sp = pool[Math.floor(rng() * pool.length)]!;
    team.push({ speciesId: sp.id, level: Math.max(2, monLevel - (WORLD.armySize - 1 - i)), stars });
  }
  return team;
}

/**
 * The boss of an event is ONE giant Pokémon, like a raid boss: a fully evolved species of a high total, with a big stat
 * boost stored in it (so a replay is faithful). It is still returned as a team of one, for the battle engine.
 */
export function bossTeam(slot: number, respawns: number): BattleMon[] {
  const seed = Math.imul(slot + 11, 2654435761) ^ Math.imul(respawns + 3, 40503) ^ WORLD.seed;
  const rng = mulberry32(seed);
  const pool = POOL.filter((s) => s.evolvesTo.length === 0 && s.bst >= WORLD.bosses.minBst);
  const sp = pool[Math.floor(rng() * pool.length)]!;
  return [
    { speciesId: sp.id, level: WORLD.bosses.monLevel, stars: WORLD.bosses.stars, boost: WORLD.bosses.boost },
  ];
}

/** The health of the whole boss team (as it is in a World fight): what one attack can take off at most */
export function bossTeamHp(seed: number): number {
  return bossTeam(seed, 0).reduce(
    (t, m) => t + Math.floor(computeStats(m.speciesId, m.stars, worldStatLevel(m.level)).hp * (m.boost ?? 1)),
    0,
  );
}

/** The whole health pool of a boss */
export const bossMaxHp = (seed: number) => bossTeamHp(seed) * WORLD.bosses.hpRounds;

/** A camp's team: changes every time the camp respawns */
export const campTeam = (campLevel: number, slot: number, respawns: number) =>
  wildTeam(
    campMonLevel(campLevel),
    Math.imul(slot + 1, 2654435761) ^ Math.imul(respawns + 7, 40503) ^ WORLD.seed,
  );

/** Guards of a city that has no army at home: they scale with the city level */
export const militia = (cityLevel: number, cityKey: number): BattleMon[] =>
  wildTeam(10 + cityLevel * 9, Math.imul(cityKey + 3, 2246822519) ^ WORLD.seed).map((m) => ({
    ...m,
    boost: WORLD.city.militiaBoost,
  }));

/**
 * The plot a new city takes: a free one, toward the outside of the map first (where the camps are weak) and, among
 * those, a random one so that players do not all start side by side.
 */
export function pickCityPlot(plots: CityPlot[], cities: Point[], rng: () => number): CityPlot {
  // A plot is free when no city is closer than the spacing (cities placed before a change of spacing are respected too)
  const free = plots.filter((p) => cities.every((c) => dist(c, p) >= WORLD.spacing));
  if (!free.length) throw new Error('World is full');
  const byRing = [...free].sort((a, b) => ring(b) - ring(a));
  // The outer half of what is left (at least 3 candidates)
  const pool = byRing.slice(0, Math.max(3, Math.ceil(byRing.length / 2)));
  return pool[Math.floor(rng() * pool.length)]!;
}

/**
 * Prepares a team for a World fight: every Pokémon gets the level its stats are computed from (`worldStatLevel`),
 * so what a Pokémon is counts for much more than its level. The real level is untouched (it is what the player
 * sees). The prepared teams are what gets stored with the fight, so a replay always plays what really happened.
 */
export const worldTeam = (team: BattleMon[]): BattleMon[] =>
  team.map((m) => ({
    ...m,
    statLevel: worldStatLevel(m.level),
    // only part of the awakening counts in the World (WORLD.power.awakeningWeight): half of the ranks
    ...(m.awakening ? { awakening: m.awakening * WORLD.power.awakeningWeight } : {}),
  }));

/**
 * The road an army takes from `from` to `to`: on foot (straight when nothing is in the way, otherwise around the water /
 * mountains it cannot cross), or through one of the kingdom's portals when that is clearly shorter (at least 10 %).
 * `null` = no road exists. A jump shows as two consecutive points that are the two ends of a portal.
 */
export function findRoute(from: Point, to: Point, reach: Reach, _exemptEnd = true): Point[] | null {
  const walk = findWalkRoute(from, to, reach);
  const walkLen = walk ? routeLength(walk) : Infinity;
  // Short trips never bother with a portal
  if (walkLen < 40 || reach.portals === false) return walk;
  let best = walk;
  let bestLen = walkLen;
  for (const p of portalsOf(reach.realm ?? 0))
    for (const [A, B] of [
      [p.a, p.b],
      [p.b, p.a],
    ] as const) {
      // Cheap lower bound first: straight to the portal, the jump, straight from the other end
      if (dist(from, A) + PORTAL_TILES + dist(B, to) >= bestLen * 0.9) continue;
      const r1 = findWalkRoute(from, A, reach);
      const r2 = r1 ? findWalkRoute(B, to, reach) : null;
      if (!r1 || !r2) continue;
      const len = routeLength(r1) + PORTAL_TILES + routeLength(r2);
      if (len < bestLen * 0.9) {
        best = [...r1, ...r2];
        bestLen = len;
      }
    }
  return best;
}

/** What the camps pay a player whose armies carry this much fatigue (1 = in full) */
export function campFatigueFactor(fatigue: number): number {
  const { free, span, minFactor } = WORLD.camps.fatigue;
  if (fatigue <= free) return 1;
  return Math.round(Math.max(minFactor, 1 - (fatigue - free) / span) * 100) / 100;
}
