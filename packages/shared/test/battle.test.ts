import { describe, expect, it } from 'vitest';
import {
  GYMS,
  ZONES,
  applyXp,
  getSpecies,
  mulberry32,
  rollWild,
  simulateBattle,
  towerFloor,
  typeMultiplier,
  xpToNext,
} from '../src';

describe('type chart', () => {
  it('uses the official chart', () => {
    expect(typeMultiplier('water', ['fire'])).toBe(2);
    expect(typeMultiplier('fire', ['water'])).toBe(0.5);
    expect(typeMultiplier('normal', ['ghost'])).toBe(0);
    expect(typeMultiplier('electric', ['water', 'flying'])).toBe(4);
    expect(typeMultiplier('ground', ['electric', 'flying'])).toBe(0);
  });
});

describe('simulateBattle', () => {
  const a = [{ speciesId: 7, level: 20, stars: 1 }];
  const b = [{ speciesId: 4, level: 20, stars: 1 }];

  it('is deterministic', () => {
    expect(simulateBattle(a, b, 123)).toEqual(simulateBattle(a, b, 123));
  });

  it('different seeds can change the log', () => {
    const logs = new Set(
      Array.from({ length: 20 }, (_, s) => JSON.stringify(simulateBattle(a, b, s).events)),
    );
    expect(logs.size).toBeGreaterThan(1);
  });

  it('type advantage wins: Carapuce beats Salamèche at equal level', () => {
    let wins = 0;
    for (let s = 0; s < 50; s++) if (simulateBattle(a, b, s).winner === 0) wins++;
    expect(wins).toBeGreaterThan(40);
  });

  it('a much higher level wins', () => {
    expect(
      simulateBattle([{ speciesId: 19, level: 50, stars: 1 }], [{ speciesId: 150, level: 5, stars: 1 }], 1)
        .winner,
    ).toBe(0);
  });

  it('log is consistent: ends with end, all KOs of the loser recorded', () => {
    const r = simulateBattle(
      [
        { speciesId: 25, level: 30, stars: 1 },
        { speciesId: 1, level: 30, stars: 1 },
      ],
      [
        { speciesId: 74, level: 28, stars: 1 },
        { speciesId: 95, level: 28, stars: 1 },
      ],
      9,
    );
    expect(r.events.at(-1)).toEqual({ t: 'end', winner: r.winner });
    const loser = 1 - r.winner;
    expect(r.hp[loser]!.left.every((h) => h === 0)).toBe(true);
    expect(r.kos[r.winner]!.length).toBe(2);
    // hp in hit events never negative and matches final state
    for (const e of r.events) if (e.t === 'hit') expect(e.hp).toBeGreaterThanOrEqual(0);
  });

  it('ghost immune to normal: Rattata never uses Charge on Fantominus, only Lutte', () => {
    const r = simulateBattle(
      [{ speciesId: 19, level: 10, stars: 1 }],
      [{ speciesId: 92, level: 10, stars: 1 }],
      3,
    );
    const moves = r.events
      .filter((e) => e.t === 'move' && e.side === 0)
      .map((e) => (e as { move: string }).move);
    expect(moves.length).toBeGreaterThan(0);
    expect(new Set(moves)).toEqual(new Set(['struggle']));
  });

  it('uses Lutte when every move is ineffective (Mewtwo vs Ténéfix)', () => {
    const r = simulateBattle(
      [{ speciesId: 150, level: 100, stars: 1 }],
      [{ speciesId: 302, level: 5, stars: 1 }],
      1,
    );
    expect(r.winner).toBe(0);
    expect(r.events).toContainEqual({ t: 'move', side: 0, move: 'struggle' });
  });

  it('Lutte is weak and costs the user a quarter of its max HP, but never kills it', () => {
    // (a sturdier Rattata than its opponent, so it is still healthy when it first falls back on Lutte)
    const r = simulateBattle(
      [{ speciesId: 19, level: 50, stars: 1 }],
      [{ speciesId: 92, level: 10, stars: 1 }],
      3,
    );
    const maxHp = r.hp[0]!.max[0]!;
    const recoils = r.events.filter((e) => e.t === 'residual' && e.cause === 'recoil');
    expect(recoils.length).toBeGreaterThan(0);
    // the first recoil is a quarter of the max HP
    expect((recoils[0] as { dmg: number }).dmg).toBe(Math.floor(maxHp * 0.25));
    // the user is never knocked out by its own recoil: it keeps at least 1 HP
    for (const e of recoils) expect((e as { hp: number }).hp).toBeGreaterThanOrEqual(1);
    // and only Lutte costs HP this way: a fight with real moves has no recoil
    const normal = simulateBattle(
      [{ speciesId: 19, level: 10, stars: 1 }],
      [{ speciesId: 16, level: 10, stars: 1 }],
      3,
    );
    expect(normal.events.some((e) => e.t === 'residual' && e.cause === 'recoil')).toBe(false);
  });

  it('Lutte hits much softer than the move it replaces (power 25, no type, no STAB)', () => {
    const r = simulateBattle(
      [{ speciesId: 19, level: 30, stars: 1 }],
      [{ speciesId: 92, level: 30, stars: 1 }],
      5,
    );
    const hits = r.events.filter((e) => e.t === 'hit' && e.side === 1) as { dmg: number; eff: number }[];
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(h.eff).toBe(1);
    // a level 30 Rattata cannot do more than a few dozen damage with a power 25 move
    for (const h of hits) expect(h.dmg).toBeLessThan(40);
  });

  it('terminates even when nobody can hurt the other', () => {
    const r = simulateBattle(
      [{ speciesId: 19, level: 10, stars: 1 }],
      [{ speciesId: 92, level: 1, stars: 1 }],
      1,
    );
    expect(r.events.at(-1)?.t).toBe('end');
  });
});

describe('progression', () => {
  it('applyXp levels up and keeps the remainder', () => {
    expect(applyXp(5, 0, xpToNext(5) + 3)).toEqual({ level: 6, xp: 3 });
    expect(applyXp(99, 0, 10_000_000)).toEqual({ level: 100, xp: 0 });
  });
});

describe('PvE content', () => {
  it('gym teams are the expected Pokémon', () => {
    expect(GYMS[0]!.team.map((m) => getSpecies(m.speciesId).name)).toEqual(['Racaillou', 'Onix']);
    expect(GYMS[12]!.team.map((m) => getSpecies(m.speciesId).name)).toContain('Dracaufeu');
  });
  it('wild Pokémon respect the zone (types, level, no legendaries)', () => {
    const rng = mulberry32(5);
    for (const z of ZONES)
      for (let i = 0; i < 50; i++) {
        const w = rollWild(z, rng);
        const s = getSpecies(w.speciesId);
        expect(w.level).toBeGreaterThanOrEqual(z.minLevel);
        expect(w.level).toBeLessThanOrEqual(z.maxLevel);
        expect(s.isLegendary || s.isMythical).toBe(false);
        if (z.types.length) expect(s.types.some((t) => z.types.includes(t))).toBe(true);
      }
  });
  it('the Tower goes on beyond its Summit, much harder, with Legendary opponents, and never breaks', () => {
    const isTop = (id: number) => getSpecies(id).isLegendary || getSpecies(id).isMythical;
    expect(towerFloor(130)).toEqual(towerFloor(130));
    expect(towerFloor(130).team[0]!.boost!).toBeGreaterThan(towerFloor(100).team[0]!.boost!);
    // Below the Summit nothing changed
    expect(towerFloor(100).team[0]!.boost).toBe(1);
    // A boss beyond the Summit: its three Pokémon are all Legendary or Fabuleux
    for (const f of [110, 150, 200, 300]) {
      const t = towerFloor(f);
      expect(t.boss).toBe(true);
      expect(t.team).toHaveLength(3);
      expect(t.team.every((m) => isTop(m.speciesId))).toBe(true);
    }
    // Every floor can be generated, and Legendaries show up among regular floors far enough
    let tops = 0;
    for (let f = 101; f <= 400; f++) {
      const t = towerFloor(f);
      expect(t.team.length).toBe(3);
      if (!t.boss) tops += t.team.filter((m) => isTop(m.speciesId)).length;
      // The others are evolved forms (or Pokémon that do not evolve), never a first stage that still evolves, never a baby
      for (const m of t.team) {
        const s = getSpecies(m.speciesId);
        if (isTop(m.speciesId)) continue;
        expect(s.isBaby, s.name).toBe(false);
        expect(s.stage >= 2 || s.evolvesTo.length === 0, s.name).toBe(true);
      }
    }
    expect(tops).toBeGreaterThan(40);
  });

  it('tower floors are deterministic and get harder', () => {
    expect(towerFloor(42)).toEqual(towerFloor(42));
    expect(towerFloor(50).team[0]!.level).toBeGreaterThan(towerFloor(5).team[0]!.level);
    expect(
      towerFloor(30).team.some(
        (m) => getSpecies(m.speciesId).isLegendary || getSpecies(m.speciesId).isMythical,
      ),
    ).toBe(true);
  });
});
