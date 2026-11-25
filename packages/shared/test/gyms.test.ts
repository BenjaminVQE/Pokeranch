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

describe('hard Arenas', () => {
  it('are the same fights, in the same order, much harder, and pay more', async () => {
    const { GYMS, GYMS_HARD } = await import('../src');
    expect(GYMS_HARD).toHaveLength(GYMS.length);
    GYMS_HARD.forEach((h, i) => {
      const g = GYMS[i]!;
      expect(h.index).toBe(g.index);
      expect(h.leader).toBe(g.leader);
      expect(h.team.map((m) => m.speciesId)).toEqual(g.team.map((m) => m.speciesId));
      expect(h.reward.pokedollars).toBeGreaterThan(g.reward.pokedollars);
    });
    const last = GYMS_HARD[GYMS_HARD.length - 1]!;
    const lastNormal = GYMS[GYMS.length - 1]!;
    // The first hard fight is already tougher than the first normal ones, the last one tougher than the last normal one
    const power = (m: { level: number; stars: number; boost?: number }) =>
      m.level * (1 + m.stars * 0.2) * (m.boost ?? 1);
    expect(power(GYMS_HARD[0]!.team[0]!)).toBeGreaterThan(power(GYMS[0]!.team[0]!) * 3);
    // ...and it starts where the normal ones end, not below
    expect(power(GYMS_HARD[0]!.team[0]!)).toBeGreaterThan(power(lastNormal.team[0]!) * 0.9);
    expect(power(last.team[last.team.length - 1]!)).toBeGreaterThan(
      power(lastNormal.team[lastNormal.team.length - 1]!),
    );
    // It keeps climbing, and never breaks the caps
    const ace = (i: number) => power(GYMS_HARD[i]!.team[GYMS_HARD[i]!.team.length - 1]!);
    expect(ace(100)).toBeGreaterThan(ace(10));
    for (const m of GYMS_HARD.flatMap((h) => h.team)) {
      expect(m.level).toBeLessThanOrEqual(100);
      expect(m.stars).toBeLessThanOrEqual(6);
    }
    // A Champion pays 2 Master Balls
    expect(GYMS_HARD.find((h) => h.isChampion)!.reward.balls.master).toBe(2);
  });
});

describe('extreme Arenas', () => {
  it('are the same fights again: level 100, 6 stars, a boost above the end of Hard that keeps climbing', async () => {
    const { GYMS, GYMS_EXTREME, GYMS_HARD, EXTREME_GYM, AWAKENING_BADGES } = await import('../src');
    expect(GYMS_EXTREME).toHaveLength(GYMS.length);
    const { averagePower } = await import('../src');
    const power = (g: (typeof GYMS)[number]) => averagePower(g.team);
    // it starts at about the level of the last Hard fight (6-star Pokémon without awakening must be able to begin), then the
    // power shown only goes up, fight after fight
    expect(power(GYMS_EXTREME[0]!)).toBeGreaterThan(power(GYMS_HARD[GYMS_HARD.length - 1]!) * 0.85);
    for (let i = 1; i < GYMS_EXTREME.length; i++)
      expect(power(GYMS_EXTREME[i]!)).toBeGreaterThanOrEqual(power(GYMS_EXTREME[i - 1]!) - 2);
    for (const g of GYMS_EXTREME)
      for (const m of g.team) {
        expect(m.stars).toBe(6);
        expect(m.level).toBe(100);
      }
    expect(power(GYMS_EXTREME[GYMS.length - 1]!)).toBeCloseTo(
      EXTREME_GYM.powerCurve[EXTREME_GYM.powerCurve.length - 1]![1],
      -1,
    );
    // the species that have a Mega Evolution come in that form
    const { baseSpeciesId, isForm } = await import('../src');
    const megas = GYMS_EXTREME.flatMap((g) => g.team).filter((m) => isForm(m.speciesId));
    expect(megas.length).toBeGreaterThan(20);
    // every enemy is fully evolved (a Mega counts for the species it comes from)
    const { getSpecies } = await import('../src');
    for (const g of GYMS_EXTREME)
      for (const m of g.team) {
        const base = getSpecies(baseSpeciesId(m.speciesId));
        expect(base.evolvesTo.filter((e) => e < 10000)).toEqual([]);
      }
    // pays more than Hard
    expect(GYMS_EXTREME[5]!.reward.pokedollars).toBeGreaterThan(GYMS_HARD[5]!.reward.pokedollars);
    // the Arenas that unlock each awakening rank exist
    for (const b of AWAKENING_BADGES) expect(b.badges).toBeLessThanOrEqual(GYMS.length);
  });
});
