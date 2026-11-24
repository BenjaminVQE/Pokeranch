import { describe, expect, it } from 'vitest';
import { talentBattle, talentOf } from '../src';

const TOKOPISCO = 788;

describe("Tokopisco's talent (Brume)", () => {
  it('cuts the Dragon damage by about a third at 1 star and a half at 6 stars (it was 60 % to 90 %)', () => {
    const at = (stars: number) => talentBattle(TOKOPISCO, stars).mods[0].resist.dragon ?? 0;
    expect(at(1)).toBeCloseTo(0.34, 2);
    expect(at(6)).toBeCloseTo(0.51, 2);
    expect(at(6)).toBeLessThan(0.6);
  });

  it('shows the same figure in its description', () => {
    expect(talentOf(TOKOPISCO, 6).description).toContain('51');
    expect(talentOf(TOKOPISCO, 6).description).not.toContain('90');
  });
});
