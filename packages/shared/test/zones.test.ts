import { describe, expect, it } from 'vitest';
import { GYMS, ZONES, getSpecies, mulberry32, rollWild } from '../src/index';

describe('tall grass zones', () => {
  it('open in the gym order and every region has zones', () => {
    for (let i = 1; i < ZONES.length; i++)
      expect(ZONES[i]!.requiredBadges).toBeGreaterThanOrEqual(ZONES[i - 1]!.requiredBadges);
    expect(new Set(ZONES.map((z) => z.regionIndex)).size).toBe(9);
    expect(ZONES[0]!.requiredBadges).toBe(0);
  });

  it('wild levels stay below the fight that opens the zone area, and ramp up overall', () => {
    for (const z of ZONES) {
      const gym = GYMS[z.requiredBadges]!;
      const gymLevel = Math.max(...gym.team.map((m) => m.level));
      expect(z.minLevel).toBeLessThan(gymLevel + 1);
      expect(z.maxLevel).toBeGreaterThan(z.minLevel);
    }
    expect(ZONES.at(-1)!.maxLevel).toBeGreaterThan(ZONES[0]!.maxLevel * 6);
  });

  it('every zone can roll wild Pokémon of its region, never Legendary or Mythical', () => {
    const rng = mulberry32(7);
    for (const z of ZONES)
      for (let i = 0; i < 60; i++) {
        const w = rollWild(z, rng);
        const sp = getSpecies(w.speciesId);
        expect(z.generations).toContain(sp.generation);
        expect(sp.isLegendary || sp.isMythical).toBe(false);
        expect(w.level).toBeGreaterThanOrEqual(z.minLevel);
        expect(w.level).toBeLessThanOrEqual(z.maxLevel);
      }
  });
});
