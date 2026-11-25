import { describe, expect, it } from 'vitest';

describe('power of the opponents', () => {
  it('the average power counts the stat boost of the enemies, and is 0 for an empty team', async () => {
    const { averagePower, monPower, computePower } = await import('../src');
    expect(averagePower([])).toBe(0);
    const plain = { speciesId: 6, stars: 6, level: 100 };
    expect(monPower(plain)).toBe(computePower(6, 6, 100));
    expect(monPower({ ...plain, boost: 2 })).toBe(Math.round(computePower(6, 6, 100) * 2));
    expect(averagePower([plain, { ...plain, boost: 3 }])).toBe(
      Math.round((monPower(plain) + monPower({ ...plain, boost: 3 })) / 2),
    );
    expect(monPower({ ...plain, awakening: 2 })).toBeGreaterThan(monPower(plain));
  });
});
