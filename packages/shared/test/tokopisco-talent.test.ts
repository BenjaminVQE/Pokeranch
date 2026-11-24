import { describe, expect, it } from 'vitest';
import { talentBattle, talentOf } from '../src';

const TOKOPISCO = 788;

describe("Tokopisco's talent (Brume)", () => {
  const dragon = (stars: number) => talentBattle(TOKOPISCO, stars).mods[0].resist.dragon ?? 0;

  it('keeps its Dragon damage reduction at low stars (−60 % at 1 star)', () => {
    expect(dragon(1)).toBeCloseTo(0.6, 2);
  });

  it('stops at −70 % at 6 stars instead of reaching −90 %', () => {
    expect(dragon(6)).toBeCloseTo(0.7, 2);
    for (const stars of [1, 2, 3, 4, 5, 6]) expect(dragon(stars)).toBeLessThanOrEqual(0.7);
  });

  it('shows the same figures in its description (the Fairy bonus still grows with the stars)', () => {
    expect(talentOf(TOKOPISCO, 1).description).toContain('−60');
    expect(talentOf(TOKOPISCO, 6).description).toContain('−70');
    expect(talentOf(TOKOPISCO, 6).description).not.toContain('90');
  });
});
