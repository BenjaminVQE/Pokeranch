import { describe, expect, it } from 'vitest';
import { checkFusion, computeStats } from '../src';

const three = (speciesId: number, stars: number, shiny = [false, false, false]) =>
  shiny.map((isShiny) => ({ speciesId, stars, isShiny }));

describe('checkFusion', () => {
  it('3 x ★1 Bulbizarre → ★2 Bulbizarre', () => {
    expect(checkFusion(three(1, 1))).toMatchObject({ ok: true, resultSpeciesId: 1, resultStars: 2 });
  });
  it('fusion only adds stars: it never changes the species (evolving is by level)', () => {
    for (const [id, stars] of [
      [1, 2],
      [2, 4],
      [172, 4],
      [133, 2],
      [150, 2],
    ] as const)
      expect(checkFusion(three(id, stars))).toMatchObject({
        ok: true,
        resultSpeciesId: id,
        resultStars: stars + 1,
      });
  });
  it('rejects mixed species / stars / wrong count / max stars', () => {
    expect(checkFusion([...three(1, 1).slice(0, 2), { speciesId: 4, stars: 1, isShiny: false }]).ok).toBe(
      false,
    );
    expect(checkFusion([...three(1, 1).slice(0, 2), { speciesId: 1, stars: 2, isShiny: false }]).ok).toBe(
      false,
    );
    expect(checkFusion(three(1, 1).slice(0, 2)).ok).toBe(false);
    expect(checkFusion(three(150, 6)).ok).toBe(false);
  });
  it('shiny is preserved', () => {
    expect(checkFusion(three(1, 1, [false, true, false]))).toMatchObject({ ok: true, resultShiny: true });
  });
});

describe('computeStats', () => {
  it('stars increase stats', () => {
    expect(computeStats(1, 3, 50).atk).toBeGreaterThan(computeStats(1, 1, 50).atk);
  });
});
