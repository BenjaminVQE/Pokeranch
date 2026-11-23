import { describe, expect, it } from 'vitest';
import { WORLD, campFatigueFactor } from '../src';

describe('camp fatigue', () => {
  it('costs nothing up to the free points, then falls down to the minimum', () => {
    const { free, span, minFactor } = WORLD.camps.fatigue;
    expect(campFatigueFactor(0)).toBe(1);
    expect(campFatigueFactor(free)).toBe(1);
    expect(campFatigueFactor(free + 1)).toBeLessThan(1);
    expect(campFatigueFactor(free + span / 2)).toBeCloseTo(0.5, 1);
    expect(campFatigueFactor(free + span)).toBe(minFactor);
    expect(campFatigueFactor(1000)).toBe(minFactor);
  });
});
