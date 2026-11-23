import { describe, expect, it } from 'vitest';
import { RAID, crystalDifficulty, crystalReward, getSpecies } from '../src';

describe('crystal difficulty', () => {
  it('a Pokémon with weak stats pays less than a solid one, within the limits', () => {
    const { min, max } = RAID.crystals.difficulty;
    const pikachu = crystalDifficulty(25); // BST 320
    const snorlax = crystalDifficulty(143); // BST 540
    expect(pikachu).toBeLessThan(snorlax);
    for (const id of RAID.beasts) {
      const d = crystalDifficulty(id);
      expect(d).toBeGreaterThanOrEqual(min);
      expect(d).toBeLessThanOrEqual(max);
    }
    expect(getSpecies(25).bst).toBeLessThan(getSpecies(143).bst);
    // Same tier, same base reward: the weak one gets less of both
    const weak = crystalReward(25, 2);
    const strong = crystalReward(143, 2);
    expect(weak.pokedollars).toBeLessThan(strong.pokedollars);
    expect(weak.baies).toBeLessThan(strong.baies);
  });
});

describe('raid tiers', () => {
  it('have a reward, a crystal reward and weekly points each, in rising order', () => {
    expect(RAID.crystals.rewards).toHaveLength(RAID.tiers.length);
    expect(RAID.weeklyPoints).toHaveLength(RAID.tiers.length);
    for (let i = 1; i < RAID.tiers.length; i++) {
      expect(RAID.tiers[i]!.pct).toBeGreaterThan(RAID.tiers[i - 1]!.pct);
      expect(RAID.tiers[i]!.pokedollars).toBeGreaterThan(RAID.tiers[i - 1]!.pokedollars);
      expect(RAID.crystals.rewards[i]!.pokedollars).toBeGreaterThan(
        RAID.crystals.rewards[i - 1]!.pokedollars,
      );
    }
  });
});
