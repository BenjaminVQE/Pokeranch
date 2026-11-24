import { describe, expect, it } from 'vitest';
import { AWAKENING, AWAKENING_TUNING_DEFAULT } from '../src';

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

  it('costs a real pile of Baies too: the whole climb is several times what a realm change costs', () => {
    const total = AWAKENING_TUNING_DEFAULT.baies.reduce((a, b) => a + b, 0);
    expect(AWAKENING_TUNING_DEFAULT.baies[0]!).toBeGreaterThanOrEqual(10_000);
    expect(total).toBeGreaterThanOrEqual(300_000);
  });
});
