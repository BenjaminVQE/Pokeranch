import { describe, expect, it } from 'vitest';
import { GACHA, PULL_POOL, RARITY_ORDER, getSpecies, mulberry32, rollPulls } from '../src';

describe('rollPulls', () => {
  it('only returns pullable species of the rolled rarity', () => {
    const { pulls } = rollPulls('poke', 500, 0, mulberry32(1));
    for (const p of pulls) {
      const s = getSpecies(p.speciesId);
      expect(s.pullable).toBe(true);
      expect(s.rarity).toBe(p.rarity);
      expect(PULL_POOL[p.rarity]).toContain(p.speciesId);
    }
  });

  it('is deterministic for a given random source', () => {
    const a = rollPulls('great', 10, 0, mulberry32(42));
    const b = rollPulls('great', 10, 0, mulberry32(42));
    expect(a).toEqual(b);
  });

  it('pity guarantees an epic+ at the threshold', () => {
    // a source that always returns 0 → always the first non-zero weight (common)
    const { pulls } = rollPulls('poke', 1, GACHA.pityThreshold - 1, () => 0);
    expect(RARITY_ORDER.indexOf(pulls[0]!.rarity)).toBeGreaterThanOrEqual(RARITY_ORDER.indexOf('epic'));
    expect(pulls[0]!.pity).toBe(true);
  });

  it('pity counter resets after an epic+ and increments otherwise', () => {
    const r1 = rollPulls('poke', 1, 5, () => 0);
    expect(r1.pityCounter).toBe(6);
    const r2 = rollPulls('master', 1, 5, () => 0);
    expect(r2.pityCounter).toBe(0);
  });

  it('opening many Balls at once gives no guarantee: only the pity counter forces a rarity', () => {
    // Plenty of common-only rolls in a row are possible (rand always 0 = the most common outcome)
    const { pulls } = rollPulls('poke', 10, 0, () => 0);
    expect(pulls.every((p) => p.rarity === 'common')).toBe(true);
    expect(pulls.some((p) => p.pity)).toBe(false);
  });

  it('hyper and master balls respect their minimum rarity', () => {
    const u = rollPulls('ultra', 300, 0, mulberry32(3)).pulls;
    expect(u.every((p) => RARITY_ORDER.indexOf(p.rarity) >= RARITY_ORDER.indexOf('rare'))).toBe(true);
    const m = rollPulls('master', 300, 0, mulberry32(4)).pulls;
    expect(m.every((p) => RARITY_ORDER.indexOf(p.rarity) >= RARITY_ORDER.indexOf('epic'))).toBe(true);
  });

  it('shiny rate is about 1/512', () => {
    const { pulls } = rollPulls('poke', 200_000, 0, mulberry32(7));
    const rate = pulls.filter((p) => p.shiny).length / pulls.length;
    expect(rate).toBeGreaterThan(1 / 700);
    expect(rate).toBeLessThan(1 / 400);
  });

  it('Charme Chroma triples the shiny chance', () => {
    // 0.004 is above 1/512 (≈0.00195) but below 3/512 (≈0.00586)
    expect(rollPulls('poke', 1, 0, () => 0.004).pulls[0]!.shiny).toBe(false);
    expect(rollPulls('poke', 1, 0, () => 0.004, true).pulls[0]!.shiny).toBe(true);
    const { pulls } = rollPulls('poke', 200_000, 0, mulberry32(11), true);
    const rate = pulls.filter((p) => p.shiny).length / pulls.length;
    expect(rate).toBeGreaterThan(3 / 700);
    expect(rate).toBeLessThan(3 / 400);
  });
});

describe('opening many Balls at once', () => {
  it('accepts up to as many as can be bought at once', async () => {
    const { GACHA, gachaOpenSchema } = await import('../src');
    const idem = crypto.randomUUID();
    expect(GACHA.maxPerOpen).toBeGreaterThanOrEqual(GACHA.maxPerBuy);
    expect(
      gachaOpenSchema.safeParse({ ball: 'poke', count: GACHA.maxPerOpen, idempotencyKey: idem }).success,
    ).toBe(true);
    expect(
      gachaOpenSchema.safeParse({ ball: 'poke', count: GACHA.maxPerOpen + 1, idempotencyKey: idem }).success,
    ).toBe(false);
  });
});
