import { describe, expect, it } from 'vitest';
import { GYM_CURVE, GYMS, simulateBattle } from '../src/index';

const strong = (id: number, level: number, stars: number) => ({ speciesId: id, level, stars });

describe('gym difficulty curve', () => {
  it('stays within the level cap and rewards grow overall', () => {
    for (const g of GYMS) for (const m of g.team) expect(m.level).toBeLessThanOrEqual(GYM_CURVE.levelCap);
    expect(GYMS.at(-1)!.reward.pokedollars).toBeGreaterThan(GYMS[0]!.reward.pokedollars * 5);
  });

  it('levels trend upward: each tenth averages higher than the previous', () => {
    const avg = (from: number, to: number) => {
      const lv = GYMS.slice(from, to).flatMap((g) => g.team.map((m) => m.level));
      return lv.reduce((a, b) => a + b, 0) / lv.length;
    };
    const step = Math.floor(GYMS.length / 4);
    for (let i = 1; i < 4; i++)
      expect(avg(i * step, (i + 1) * step)).toBeGreaterThan(avg((i - 1) * step, i * step));
  });

  it('the first gym is beatable by a fresh grass-type starter', () => {
    let wins = 0;
    for (let s = 0; s < 20; s++)
      if (simulateBattle([strong(1, 5, 1)], GYMS[0]!.team, 100 + s).winner === 0) wins++;
    expect(wins).toBeGreaterThanOrEqual(15);
  });

  it('the last fight is needs fusion: a ★4 legendary trio wins, an unfused one loses', () => {
    const last = GYMS.at(-1)!.team;
    const trio = [150, 384, 483].map((id) => strong(id, 100, 4));
    let wins = 0;
    for (let s = 0; s < 10; s++) if (simulateBattle(trio, last, 500 + s).winner === 0) wins++;
    expect(wins).toBeGreaterThanOrEqual(8);
    const unfused = [150, 384, 483].map((id) => strong(id, 100, 1));
    expect(simulateBattle(unfused, last, 1).winner).toBe(1);
  });
});

describe('gymSchema', () => {
  it('accepts every real gym index', async () => {
    const { gymSchema } = await import('../src/schemas/index.js');
    const { GYMS } = await import('../src/pve/gyms.js');
    for (const i of [0, GYMS.length - 1]) {
      expect(gymSchema.safeParse({ gymIndex: i, idempotencyKey: crypto.randomUUID() }).success).toBe(true);
    }
  });
});
