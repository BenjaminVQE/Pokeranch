import { describe, expect, it } from 'vitest';
import { INTRO_DEMO, simulateBattle } from '../src';

describe('welcome cinematic battle', () => {
  it('the lent starter always beats Oak’s Tauros, whatever the starter, and the fight is not a one-hit joke', () => {
    for (const sid of INTRO_DEMO.starters)
      for (let seed = 1; seed <= 120; seed++) {
        const r = simulateBattle(
          [{ speciesId: sid, level: INTRO_DEMO.starterLevel, stars: 1 }],
          [{ speciesId: INTRO_DEMO.taurosId, level: INTRO_DEMO.taurosLevel, stars: 1 }],
          seed,
        );
        expect(r.winner).toBe(0);
        expect(r.hp[0]!.left[0]).toBeGreaterThan(0);
      }
  });

  it('the fixed seed gives several exchanges for each starter', () => {
    for (const sid of INTRO_DEMO.starters) {
      const r = simulateBattle(
        [{ speciesId: sid, level: INTRO_DEMO.starterLevel, stars: 1 }],
        [{ speciesId: INTRO_DEMO.taurosId, level: INTRO_DEMO.taurosLevel, stars: 1 }],
        INTRO_DEMO.seed,
      );
      expect(r.events.filter((e) => e.t === 'move').length).toBeGreaterThanOrEqual(3);
    }
  });
});
