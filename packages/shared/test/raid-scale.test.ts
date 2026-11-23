import { describe, expect, it } from 'vitest';
import {
  RAID,
  RAID_TUNING_DEFAULT,
  getSpecies,
  raidTierOf,
  raidTierScale,
  scaledPct,
  tiersFor,
} from '../src';

const id = (name: string) => RAID.beasts.find((b) => getSpecies(b).name === name)!;

describe('tiers of each Raid', () => {
  it('every boss has a factor in the allowed range, remembered between calls', () => {
    for (const b of RAID.beasts) {
      const s = raidTierScale(b);
      expect(s).toBeGreaterThanOrEqual(RAID.tierScale.min);
      expect(s).toBeLessThanOrEqual(RAID.tierScale.max);
      expect(raidTierScale(b)).toBe(s);
    }
  });

  it('a boss that wears teams down has lower thresholds than one they handle well', () => {
    expect(raidTierScale(id('Corvaillus'))).toBeLessThan(raidTierScale(id('Charmilly')));
    expect(raidTierScale(id('Charmilly'))).toBeLessThan(raidTierScale(id('Pikachu')));
  });

  it('the scaled tiers keep their order, the first stays at 0 and the top one stays reachable', () => {
    for (const b of RAID.beasts) {
      const tiers = tiersFor(b, RAID_TUNING_DEFAULT.tiers);
      expect(tiers[0]!.pct).toBe(0);
      for (let i = 1; i < tiers.length; i++) expect(tiers[i]!.pct).toBeGreaterThan(tiers[i - 1]!.pct);
      expect(tiers.at(-1)!.pct).toBeLessThanOrEqual(98);
      // everything else (rewards) is untouched
      expect(tiers.map((t) => t.pokedollars)).toEqual(RAID_TUNING_DEFAULT.tiers.map((t) => t.pokedollars));
    }
    expect(scaledPct(0, 1.3)).toBe(0);
    expect(scaledPct(50, 0.5)).toBe(25);
  });

  it('the same damage is a higher tier against the boss with lower thresholds', () => {
    const low = tiersFor(id('Corvaillus'), RAID_TUNING_DEFAULT.tiers);
    const high = tiersFor(id('Pikachu'), RAID_TUNING_DEFAULT.tiers);
    expect(raidTierOf(30, low)).toBeGreaterThan(raidTierOf(30, high));
  });
});
