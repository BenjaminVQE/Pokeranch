import { describe, expect, it } from 'vitest';
import {
  AWAKENING,
  ACHIEVEMENT_BY_ID,
  GYMS_HARD,
  AWAKENING_TUNING_DEFAULT,
  PVE_REWARDS,
  WORLD,
  rewardOf,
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

  it('the Tower asks for awakening as it climbs: rank 3 about floor 200, rank 5 can reach floor 300', () => {
    const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
    const mine = (rank: number) => sum(computeStats(473, 6, 100, rank) as never);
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
    // a 6-star Pokémon without awakening is about the Summit (floor 100), each rank takes it further up
    expect(mine(0)).toBeGreaterThan(enemy(100));
    expect(mine(0)).toBeLessThan(enemy(125));
    expect(mine(3)).toBeGreaterThan(enemy(190));
    expect(mine(3)).toBeLessThan(enemy(230));
    // the top awakening beats the opponents of the last floors (it used to stop around floor 200)
    expect(mine(5)).toBeGreaterThan(enemy(299));
    expect(mine(4)).toBeGreaterThan(enemy(250));
    expect(mine(4)).toBeLessThan(enemy(299));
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

  it('the Tower pays in step with its difficulty and has achievements up to floor 300', () => {
    // the money of a floor follows the same curve as the stats of its opponents
    const pay = (f: number) => PVE_REWARDS.towerPokedollars(f);
    for (let f = 101; f <= 300; f += 25) expect(pay(f + 1)).toBeGreaterThan(pay(f));
    expect(pay(300) / pay(150)).toBeLessThan(6);
    // the last floor pays about what the last Hard Arenas pay for a first victory (within 10 %)
    const lastHard = GYMS_HARD.slice(-8).map((g) => g.reward.pokedollars);
    const avg = lastHard.reduce((a, b) => a + b, 0) / lastHard.length;
    expect(pay(300)).toBeGreaterThan(avg * 0.9);
    expect(pay(300)).toBeLessThan(avg * 1.1);
    const ids = ['tower-150', 'tower-200', 'tower-250', 'tower-300'];
    for (const id of ids) expect(ACHIEVEMENT_BY_ID[id], id).toBeDefined();
    expect(ACHIEVEMENT_BY_ID['tower-300']!.target).toBe(300);
    expect(rewardOf(ACHIEVEMENT_BY_ID['tower-300']!).pokedollars).toBeGreaterThan(
      rewardOf(ACHIEVEMENT_BY_ID['tower-200']!).pokedollars,
    );
  });
});
