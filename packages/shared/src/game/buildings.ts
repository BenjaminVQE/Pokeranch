import { CITY, WORLD, type CityBuildingType } from '../config/balance';

export type { CityBuildingType } from '../config/balance';
export const CITY_BUILDING_TYPES = Object.keys(CITY.buildings) as CityBuildingType[];

/** What the pure rules need to know about a building (same shape as the database row) */
export interface CityBuilding {
  id: string;
  type: CityBuildingType;
  /** 0 while the very first construction is running */
  level: number;
  /** Top-left cell inside the city */
  cx: number;
  cy: number;
  upgradeTarget: number | null;
  upgradeEndsAt: Date | null;
  /** Output accrued up to `accruedAt` (not yet collected) */
  stored: number;
  accruedAt: Date;
}

const grow = (base: number, growth: number, level: number) => base * growth ** (level - 1);

export function buildingCost(type: CityBuildingType, level: number) {
  const { cost: c, costs } = CITY.buildings[type];
  const fixed = costs?.[level - 1];
  if (fixed) return { ...fixed };
  return {
    pokedollars: Math.round(grow(c.pokedollars, c.growth, level)),
    baies: Math.round(grow(c.baies, c.growth, level)),
  };
}

/** Seconds to reach `level` (divided by WORLD.timeSpeed by the caller through `speed`) */
export const buildingSeconds = (type: CityBuildingType, level: number, speed = 1) => {
  const t = CITY.buildings[type].seconds;
  return Math.max(1, Math.round(Math.min(CITY.maxBuildSeconds, grow(t.base, t.growth, level)) / speed));
};

export const workersFor = (cityLevel: number) =>
  CITY.workersByTown[Math.min(cityLevel, CITY.workersByTown.length) - 1] ?? 1;

export function maxBuildingLevel(type: CityBuildingType, cityLevel: number) {
  const b = CITY.buildings[type];
  if (cityLevel <= 5) return Math.min(b.maxLevel, cityLevel * CITY.levelsPerTown);
  return b.lateMax[Math.min(cityLevel - 6, b.lateMax.length - 1)]!;
}

/** The highest level a building can ever reach */
export const topBuildingLevel = (type: CityBuildingType) => CITY.buildings[type].lateMax.at(-1)!;

export const countAllowed = (type: CityBuildingType, cityLevel: number) =>
  CITY.buildings[type].countByTown[Math.min(cityLevel, CITY.buildings[type].countByTown.length) - 1] ?? 0;

export const pensionSlots = (level: number) =>
  level <= 0 ? 0 : (CITY.pensionSlots[Math.min(level, CITY.pensionSlots.length) - 1] ?? 1);

/** Output per hour of a producer at `level` */
export function outputPerHour(type: CityBuildingType, level: number) {
  const { output: o, maxLevel } = CITY.buildings[type];
  if (!o || level <= 0) return 0;
  const late = Math.max(0, level - maxLevel);
  return grow(o.base, o.growth, level - late) * (o.lateGrowth ?? o.growth) ** late;
}

export const isProducer = (type: CityBuildingType) => !!CITY.buildings[type].output;

/** The Remparts are not a building inside the city: they are its walls, so they take no cell and cannot be moved */
export const isWalls = (type: CityBuildingType) => type === 'rampart';

/** Cells covered by a building, as [cx, cy] */
export function cellsOf(type: CityBuildingType, cx: number, cy: number): [number, number][] {
  const n = isWalls(type) ? 0 : CITY.buildings[type].size;
  const out: [number, number][] = [];
  for (let dx = 0; dx < n; dx++) for (let dy = 0; dy < n; dy++) out.push([cx + dx, cy + dy]);
  return out;
}

const inHall = (x: number, y: number) =>
  x >= CITY.hall.from && x <= CITY.hall.to && y >= CITY.hall.from && y <= CITY.hall.to;

/** Whether `type` fits at (cx, cy): inside the city, off the town hall and off other buildings (except `ignoreId`) */
export function canPlace(
  buildings: Pick<CityBuilding, 'id' | 'type' | 'cx' | 'cy'>[],
  type: CityBuildingType,
  cx: number,
  cy: number,
  cells: number,
  ignoreId?: string,
) {
  const n = CITY.buildings[type].size;
  if (cx < 0 || cy < 0 || cx + n > cells || cy + n > cells) return false;
  const taken = new Set<string>();
  for (const b of buildings) {
    if (b.id === ignoreId) continue;
    for (const [x, y] of cellsOf(b.type, b.cx, b.cy)) taken.add(`${x},${y}`);
  }
  return cellsOf(type, cx, cy).every(([x, y]) => !inHall(x, y) && !taken.has(`${x},${y}`));
}

/** Sum of the levels of the finished Storehouses */
export const storageLevels = (buildings: Pick<CityBuilding, 'type' | 'level'>[]) =>
  buildings.filter((b) => b.type === 'storage').reduce((s, b) => s + b.level, 0);

/** Level of the Barracks (the best one; 0 when there is none) */
export const barracksLevel = (buildings: Pick<CityBuilding, 'type' | 'level'>[]) =>
  Math.max(0, ...buildings.filter((b) => b.type === 'barracks').map((b) => b.level));

export const watchtowerLevel = (buildings: Pick<CityBuilding, 'type' | 'level'>[]) =>
  Math.max(0, ...buildings.filter((b) => b.type === 'watchtower').map((b) => b.level));
/** Best finished level of a kind of building (0 = none) */
export const bestLevel = (buildings: Pick<CityBuilding, 'type' | 'level'>[], type: CityBuildingType) =>
  Math.max(0, ...buildings.filter((b) => b.type === type).map((b) => b.level));
export const academyLevel = (buildings: Pick<CityBuilding, 'type' | 'level'>[]) =>
  Math.max(0, ...buildings.filter((b) => b.type === 'academy').map((b) => b.level));
export const rampartLevel = (buildings: Pick<CityBuilding, 'type' | 'level'>[]) =>
  Math.max(0, ...buildings.filter((b) => b.type === 'rampart').map((b) => b.level));
/** The stat multiplier the Remparts give to the Pokémon defending the city */
export function rampartBoost(level: number) {
  const r = CITY.rampart;
  const l = Math.max(0, level);
  const late = Math.max(0, l - r.lateFrom);
  return 1 + r.statBonusPerLevel * (l - late) + r.lateStatBonusPerLevel * late;
}

/** Output waiting in a producer at `now`: what was stored plus what accrued since, capped at its capacity */
export function pendingOutput(b: CityBuilding, now: Date, units = 1) {
  const o = CITY.buildings[b.type].output;
  if (!o || b.level <= 0) return 0;
  const rate = outputPerHour(b.type, b.level) * units;
  const cap = rate * o.capacityHours;
  const hours = Math.max(0, (now.getTime() - b.accruedAt.getTime()) / 3_600_000);
  return Math.min(cap, b.stored + rate * hours);
}

export const capacityOf = (b: Pick<CityBuilding, 'type' | 'level'>, units = 1) => {
  const o = CITY.buildings[b.type].output;
  return o && b.level > 0 ? outputPerHour(b.type, b.level) * units * o.capacityHours : 0;
};

/** Applies a finished construction: output is accrued up to the end of the work at the old rate, then the new level starts */
export function settleBuilding(b: CityBuilding, now: Date, units = 1): CityBuilding {
  if (!b.upgradeEndsAt || b.upgradeTarget === null || b.upgradeEndsAt.getTime() > now.getTime()) return b;
  const endsAt = b.upgradeEndsAt;
  return {
    ...b,
    stored: pendingOutput(b, endsAt, units),
    accruedAt: endsAt,
    level: b.upgradeTarget,
    upgradeTarget: null,
    upgradeEndsAt: null,
  };
}

/** What a collection gives, from the integer part of the output */
export function collectedFrom(b: Pick<CityBuilding, 'type' | 'level'>, amount: number) {
  const n = Math.floor(amount);
  if (b.type === 'mine') return { pokedollars: n };
  if (b.type === 'berry') return { baies: n };
  if (b.type === 'lab') {
    const great = b.level >= CITY.lab.greatFromLevel ? Math.floor(n * CITY.lab.greatShare) : 0;
    return { balls: { poke: n - great, great } };
  }
  if (b.type === 'pension') return { xp: n };
  return {};
}

/**
 * What an attacker can take from the output waiting, uncollected, in the producers of a city (a share of it, in each
 * building). `takes` lists what stays in each building afterwards. Collecting in time is what protects it.
 */
export function storedLoot(buildings: CityBuilding[], at: Date) {
  const out = {
    pokedollars: 0,
    baies: 0,
    balls: { poke: 0, great: 0 },
    takes: [] as { id: string; left: number }[],
  };
  for (const b of buildings) {
    if (!isProducer(b.type) || b.type === 'pension') continue;
    const pending = pendingOutput(b, at);
    const take = Math.floor(pending * WORLD.loot.storedShare);
    if (take <= 0) continue;
    const got = collectedFrom(b, take);
    if ('pokedollars' in got) out.pokedollars += got.pokedollars ?? 0;
    if ('baies' in got) out.baies += got.baies ?? 0;
    if ('balls' in got && got.balls) {
      out.balls.poke += got.balls.poke;
      out.balls.great += got.balls.great;
    }
    out.takes.push({ id: b.id, left: pending - take });
  }
  return out;
}
