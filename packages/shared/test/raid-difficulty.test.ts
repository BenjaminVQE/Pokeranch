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
