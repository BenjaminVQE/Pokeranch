import { describe, expect, it } from 'vitest';
import {
  CITY,
  WORLD,
  barracksLevel,
  buildingCost,
  buildingSeconds,
  canPlace,
  capacityOf,
  collectedFrom,
  countAllowed,
  CITY_BUILDING_TYPES,
  rampartBoost,
  topBuildingLevel,
  maxBuildingLevel,
  outputPerHour,
  pendingOutput,
  settleBuilding,
  storageLevels,
  workersFor,
  type CityBuilding,
} from '../src';

const H = 3_600_000;
const t0 = new Date('2026-01-01T00:00:00Z');
const at = (h: number) => new Date(t0.getTime() + h * H);
const mine = (over: Partial<CityBuilding> = {}): CityBuilding => ({
  id: 'm',
  type: 'mine',
  level: 1,
  cx: 0,
  cy: 0,
  upgradeTarget: null,
  upgradeEndsAt: null,
  stored: 0,
  accruedAt: t0,
  ...over,
});
const cells = WORLD.cityCells;

describe('city buildings: rules', () => {
  it('costs and times grow with the level', () => {
    for (const type of Object.keys(CITY.buildings) as (keyof typeof CITY.buildings)[]) {
      expect(buildingCost(type, 2).pokedollars).toBeGreaterThan(buildingCost(type, 1).pokedollars);
      expect(buildingSeconds(type, 2)).toBeGreaterThan(buildingSeconds(type, 1));
    }
  });

  it('the starting layout fits in the city without overlap or touching the town hall', () => {
    const placed: { id: string; type: (typeof CITY.start)[number]['type']; cx: number; cy: number }[] = [];
    CITY.start.forEach((b, i) => {
      expect(canPlace(placed, b.type, b.cx, b.cy, cells)).toBe(true);
      placed.push({ id: String(i), type: b.type, cx: b.cx, cy: b.cy });
    });
  });

  it('placement: inside the city, off the town hall, no overlap; a building can move over its own cells', () => {
    const b = [{ id: 'a', type: 'mine' as const, cx: 1, cy: 1 }];
    expect(canPlace(b, 'mine', 2, 2, cells)).toBe(false); // overlaps
    expect(canPlace(b, 'mine', 3, 1, cells)).toBe(true);
    expect(canPlace(b, 'mine', 2, 1, cells, 'a')).toBe(true);
    expect(canPlace(b, 'mine', CITY.hall.from, CITY.hall.from, cells)).toBe(false); // on the town hall
    expect(canPlace(b, 'mine', CITY.hall.from - 1, 2, cells)).toBe(true); // right next to it
    expect(canPlace(b, 'mine', cells - 1, 0, cells)).toBe(false); // sticks out
    expect(canPlace(b, 'mine', -1, 0, cells)).toBe(false);
  });

  it('the Remparts are the walls of the city: they take no cell', () => {
    const walls = [{ id: 'w', type: 'rampart' as const, cx: 0, cy: 0 }];
    expect(canPlace(walls, 'mine', 0, 0, 16)).toBe(true);
    expect(canPlace([{ id: 'a', type: 'mine' as const, cx: 0, cy: 0 }], 'rampart', 0, 0, 16)).toBe(true);
  });

  it('limits grow with the city level', () => {
    expect(workersFor(1)).toBe(1);
    expect(workersFor(5)).toBeGreaterThan(workersFor(1));
    expect(countAllowed('lab', 1)).toBe(0);
    expect(countAllowed('lab', 2)).toBe(1);
    expect(maxBuildingLevel('mine', 1)).toBe(CITY.levelsPerTown);
    expect(maxBuildingLevel('mine', 5)).toBe(CITY.buildings.mine.maxLevel);
    // Above 5, only a bigger city opens the new levels
    expect(maxBuildingLevel('storage', 5)).toBe(5);
    expect(maxBuildingLevel('mine', 6)).toBe(9);
    expect(maxBuildingLevel('mine', WORLD.city.maxLevel)).toBe(topBuildingLevel('mine'));
  });

  it('late levels grow slower and no work lasts more than two days', () => {
    const { maxLevel, output } = CITY.buildings.mine;
    expect(outputPerHour('mine', maxLevel + 1)).toBeCloseTo(
      outputPerHour('mine', maxLevel) * output!.lateGrowth!,
    );
    for (const type of CITY_BUILDING_TYPES) {
      expect(buildingSeconds(type, topBuildingLevel(type))).toBeLessThanOrEqual(CITY.maxBuildSeconds);
      expect(CITY.buildings[type].countByTown).toHaveLength(WORLD.city.maxLevel);
      // The city keeps room for everything it may build
      expect(countAllowed(type, WORLD.city.maxLevel)).toBeGreaterThanOrEqual(countAllowed(type, 5));
    }
    expect(rampartBoost(5)).toBeCloseTo(1.3);
    expect(rampartBoost(8)).toBeCloseTo(1.39);
  });

  it('production accrues over time and stops at the capacity', () => {
    const rate = outputPerHour('mine', 1);
    expect(pendingOutput(mine(), at(2))).toBeCloseTo(rate * 2);
    expect(pendingOutput(mine(), at(1000))).toBeCloseTo(capacityOf(mine()));
    expect(pendingOutput(mine({ stored: 10 }), at(1))).toBeCloseTo(10 + rate);
    expect(pendingOutput(mine(), at(-5))).toBe(0);
  });

  it('a finished upgrade keeps the output made at the old rate, then speeds up', () => {
    const b = mine({ upgradeTarget: 2, upgradeEndsAt: at(2) });
    expect(settleBuilding(b, at(1))).toBe(b);
    const done = settleBuilding(b, at(10));
    expect(done.level).toBe(2);
    expect(done.accruedAt).toEqual(at(2));
    expect(done.stored).toBeCloseTo(outputPerHour('mine', 1) * 2);
    expect(pendingOutput(done, at(4))).toBeCloseTo(done.stored + outputPerHour('mine', 2) * 2);
  });

  it('a first construction produces nothing until it is done', () => {
    const b = mine({ level: 0, upgradeTarget: 1, upgradeEndsAt: at(1) });
    expect(pendingOutput(b, at(5))).toBe(0);
    const done = settleBuilding(b, at(5));
    expect(done.level).toBe(1);
    expect(pendingOutput(done, at(3))).toBeCloseTo(outputPerHour('mine', 1) * 2);
  });

  it('collection turns the output into the right resource', () => {
    expect(collectedFrom({ type: 'mine', level: 1 }, 12.9)).toEqual({ pokedollars: 12 });
    expect(collectedFrom({ type: 'berry', level: 1 }, 7.2)).toEqual({ baies: 7 });
    expect(collectedFrom({ type: 'pension', level: 1 }, 100.5)).toEqual({ xp: 100 });
    expect(collectedFrom({ type: 'lab', level: 1 }, 5)).toEqual({ balls: { poke: 5, great: 0 } });
    const lab = collectedFrom({ type: 'lab', level: CITY.lab.greatFromLevel }, 10) as {
      balls: { poke: number; great: number };
    };
    expect(lab.balls.poke + lab.balls.great).toBe(10);
    expect(lab.balls.great).toBe(Math.floor(10 * CITY.lab.greatShare));
  });

  it('Storehouse and Barracks levels are read from the finished buildings', () => {
    const list = [
      { type: 'storage' as const, level: 2 },
      { type: 'storage' as const, level: 3 },
      { type: 'barracks' as const, level: 4 },
      { type: 'mine' as const, level: 6 },
    ];
    expect(storageLevels(list)).toBe(5);
    expect(barracksLevel(list)).toBe(4);
    expect(barracksLevel([{ type: 'mine' as const, level: 1 }])).toBe(0);
  });
});

describe('looting what is waiting in the producers', () => {
  const at = new Date('2026-01-01T12:00:00Z');
  const b = (id: string, type: 'mine' | 'berry' | 'lab' | 'storage', stored: number) => ({
    id,
    type,
    level: 3,
    cx: 0,
    cy: 0,
    upgradeTarget: null,
    upgradeEndsAt: null,
    stored,
    accruedAt: at,
    createdAt: at,
  });
  it('takes a share of each producer, keeps the rest in place, and ignores other buildings', async () => {
    const { storedLoot, WORLD } = await import('../src');
    const l = storedLoot([b('m', 'mine', 1000), b('f', 'berry', 100), b('s', 'storage', 500)], at);
    expect(l.pokedollars).toBe(Math.floor(1000 * WORLD.loot.storedShare));
    expect(l.baies).toBe(Math.floor(100 * WORLD.loot.storedShare));
    expect(l.takes).toEqual([
      { id: 'm', left: 1000 - Math.floor(1000 * WORLD.loot.storedShare) },
      { id: 'f', left: 100 - Math.floor(100 * WORLD.loot.storedShare) },
    ]);
  });
  it('an empty producer (collected in time) gives nothing', async () => {
    const { storedLoot } = await import('../src');
    const l = storedLoot([b('m', 'mine', 0)], at);
    expect(l.pokedollars).toBe(0);
    expect(l.takes).toEqual([]);
  });
});
