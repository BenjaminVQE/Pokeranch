import { describe, expect, it } from 'vitest';
import { RAID, emptyMods, simulateRaid } from '../src';

const team = [150, 149, 248, 9].map((speciesId) => ({ speciesId, level: 100, stars: 6 }));
const boss = { speciesId: 6, ...RAID.boss };

describe('simulateRaid', () => {
  it('is deterministic, lasts the set number of turns and never beats the boss', () => {
    const a = simulateRaid(team, boss, 42);
    const b = simulateRaid(team, boss, 42);
    expect(a).toEqual(b);
    expect(a.events.filter((e) => e.t === 'turn')).toHaveLength(RAID.turns);
    expect(a.damage).toBeLessThan(a.bossMax);
    expect(a.byMember.reduce((x, y) => x + y, 0)).toBe(a.damage);
  });
  it('the partner talent of a trainer boosts their own Pokémon', () => {
    const boost = emptyMods();
    boost.stat = { atk: 1, spa: 1 };
    let more = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const base = simulateRaid(team, boss, seed);
      const boosted = simulateRaid(team, boss, seed, RAID.turns, RAID.bossHp, [boost, boost, boost, boost]);
      if (boosted.damage > base.damage) more++;
    }
    expect(more).toBeGreaterThanOrEqual(9);
  });
});
