import { describe, expect, it } from 'vitest';
import {
  AWAKENING,
  AWAKENING_TUNING_DEFAULT,
  WORLD,
  computePower,
  computeStats,
  towerFloor,
  worldPower,
  worldStatLevel,
  worldTeam,
} from '../src';

describe('awakening ranks are a long climb', () => {
  it('has one gauge and one cost per rank, each rank longer than the previous one', () => {
    const { xp, baies } = AWAKENING_TUNING_DEFAULT;
    expect(xp).toHaveLength(AWAKENING.maxRank);
    expect(baies).toHaveLength(AWAKENING.maxRank);
    for (let i = 1; i < xp.length; i++) {
      expect(xp[i]!).toBeGreaterThan(xp[i - 1]!);
      expect(baies[i]!).toBeGreaterThan(baies[i - 1]!);
    }
  });

  it('asks for a lot of XP: the first rank alone is hundreds of Tower fights at level 100', () => {
    const towerFight = 4050; // XP a level 100 Pokémon gets from a high Tower floor
    expect(AWAKENING_TUNING_DEFAULT.xp[0]! / towerFight).toBeGreaterThan(200);
    expect(AWAKENING_TUNING_DEFAULT.xp.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(20_000_000);
  });

  it('the ranks multiply and add up: rank 5 is about ×4 the stats of a 6-star Pokémon', () => {
    const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
    const none = sum(computeStats(473, 6, 100) as never);
    const ranks = [0, 1, 2, 3, 4, 5].map((r) => sum(computeStats(473, 6, 100, r) as never) / none);
    // each rank is ×1.32 on the previous one (compounding)
    for (let r = 1; r <= 5; r++)
      expect(ranks[r]! / ranks[r - 1]!).toBeCloseTo(1 + AWAKENING_TUNING_DEFAULT.bonusPerRank, 1);
    expect(ranks[5]!).toBeGreaterThan(3.8);
    expect(ranks[5]!).toBeLessThan(4.2);
  });

  it('a 6-star Pokémon at rank 5 matches a Tower opponent of about floor 200 (not floor 125)', () => {
    const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
    const mine = sum(computeStats(473, 6, 100, 5) as never);
    const enemy = (floor: number) => {
      const t = towerFloor(floor).team[0]!;
      return sum(
        Object.fromEntries(
          Object.entries(computeStats(473, t.stars, 100)).map(([k, v]) => [
            k,
            Math.floor(v * (t.boost ?? 1)),
          ]),
        ) as never,
      );
    };
    expect(mine).toBeGreaterThan(enemy(190));
    expect(mine).toBeLessThan(enemy(215));
  });

  it('in the World only part of the awakening counts (the Tower and the Raids use the whole rank)', () => {
    const w = WORLD.power.awakeningWeight;
    expect(w).toBeGreaterThan(0);
    expect(w).toBeLessThan(1);
    // the prepared team of a World fight carries half of the ranks
    const [m] = worldTeam([{ speciesId: 150, level: 100, stars: 6, awakening: 4 }]);
    expect(m!.awakening).toBe(4 * w);
    expect(m!.statLevel).toBe(worldStatLevel(100));
    // a Pokémon with no awakening is left alone
    expect(worldTeam([{ speciesId: 150, level: 100, stars: 6 }])[0]!.awakening).toBeUndefined();
    // the World power follows the same weight, and is lower than the one with the whole rank
    expect(worldPower(150, 6, 100, 5)).toBe(computePower(150, 6, worldStatLevel(100), 5 * w));
    expect(worldPower(150, 6, 100, 5)).toBeLessThan(computePower(150, 6, worldStatLevel(100), 5));
    expect(worldPower(150, 6, 100, 5)).toBeGreaterThan(worldPower(150, 6, 100, 0));
    // the collection power (and the Tower) still use the whole rank
    expect(computePower(150, 6, 100, 5)).toBeGreaterThan(computePower(150, 6, 100, 5 * w));
  });
});
