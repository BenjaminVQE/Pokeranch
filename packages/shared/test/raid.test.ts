import { describe, expect, it } from 'vitest';
import { RAID, emptyMods, mergeFoeMods, simulateRaid } from '../src';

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

describe('raid talents that act on the boss and the weather', () => {
  const frag = [150, 149, 248, 9].map((speciesId) => ({ speciesId, level: 100, stars: 6 }));
  const boss = { speciesId: 6, ...RAID.boss };
  it('stat and accuracy drops of the party weaken the boss, with a limit', () => {
    const one = emptyMods();
    one.stat = { atk: -0.4, spa: -0.4 };
    one.accuracyBonus = -0.3;
    const merged = mergeFoeMods([one, one, one, one]);
    expect(merged.stat.atk).toBe(-0.5); // four Intimidations are capped
    expect(merged.accuracyBonus).toBe(-0.4);
    let better = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const base = simulateRaid(frag, boss, seed);
      const weak = simulateRaid(frag, boss, seed, RAID.turns, RAID.bossHp, [], merged);
      const alive = (r: typeof base) => r.hp.left.reduce((a, b) => a + b, 0);
      if (alive(weak) > alive(base) || weak.damage > base.damage) better++;
    }
    expect(better).toBeGreaterThanOrEqual(9);
  });
  it('a sandstorm hurts the members that are not immune, at the end of every turn', () => {
    const r = simulateRaid(frag, boss, 3, RAID.turns, RAID.bossHp, [], emptyMods(), 'sand');
    expect(r.events[0]).toEqual({ t: 'weather', weather: 'sand' });
    expect(r.events.some((e) => e.t === 'residual')).toBe(true);
  });
});
