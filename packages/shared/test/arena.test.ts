import { describe, expect, it } from 'vitest';
import {
  PVP,
  SPECIES,
  arenaBattleMods,
  arenaSupportsOf,
  arenaTalent,
  arenaTeamProblem,
  hasArenaTalent,
  isArenaLegend,
  simulateBattle,
  talentBattle,
  type BattleMon,
  type SupportId,
} from '../src';

const mon = (speciesId: number, support: SupportId | null = null): BattleMon => ({
  speciesId,
  level: PVP.level,
  stars: 1,
  support,
});

describe('PvP Arena', () => {
  it('checks a team: 3 species, one Legendary at most, no technique twice', () => {
    const m = (speciesId: number, support: SupportId | null = null) => ({ speciesId, support });
    expect(arenaTeamProblem([m(6, 'toxic'), m(3, 'leechseed'), m(150, 'recover')])).toBeNull();
    expect(arenaTeamProblem([m(6, 'leechseed'), m(3), m(9)])).toMatch(/ne connaît pas/);
    expect(arenaSupportsOf(6)).toContain('dragondance');
    expect(arenaSupportsOf(132)).toEqual([]);
    expect(arenaTeamProblem([m(6), m(9)])).toMatch(/3 Pokémon/);
    expect(arenaTeamProblem([m(6), m(6), m(9)])).toMatch(/différente/);
    expect(arenaTeamProblem([m(150), m(151), m(9)])).toMatch(/Légendaire/);
    expect(arenaTeamProblem([m(6, 'toxic'), m(9, 'toxic'), m(3)])).toMatch(/une fois/);
    expect(arenaTeamProblem([m(3, 'sleeppowder'), m(94, 'hypnosis'), m(9)])).toMatch(/une fois/);
    expect(isArenaLegend(150)).toBe(true);
    expect(isArenaLegend(6)).toBe(false);
  });

  it('counts a talent at its base strength, and adds what the other partner does', () => {
    const legend = SPECIES.find((s) => isArenaLegend(s.id) && hasArenaTalent(s.id))!;
    expect(arenaTalent(legend.id).scale).toBe(1);
    // Intimidate (Arbok, 24): the other side's Attack goes down
    const { mods } = arenaBattleMods(24, null);
    expect(mods[1].stat.atk).toBeCloseTo(talentBattle(24, 1, true).mods[1].stat.atk!);
    expect(mods[1].stat.atk).toBeLessThan(0);
    expect(mods[0].stat.atk ?? 0).toBe(0);
  });

  const events = (a: BattleMon, b: BattleMon, seed: number) => simulateBattle([a], [b], seed).events;
  /** The first seed where the support technique of the player's Pokémon does not miss */
  const landed = (a: BattleMon, b: BattleMon) => {
    for (let seed = 1; seed < 60; seed++) {
      const e = events(a, b, seed);
      if (e.some((x) => x.t === 'support' && x.side === 0 && !x.missed)) return e;
    }
    throw new Error('never landed');
  };

  it('uses each support technique once, with its effect', () => {
    // Snorlax (143) against Snorlax: long enough for every effect to show
    const foe = mon(143);
    const toxic = landed(mon(143, 'toxic'), foe);
    const poison = toxic.filter((e) => e.t === 'residual' && e.side === 1 && e.cause === 'psn');
    expect(poison.length).toBeGreaterThan(1);
    expect(
      poison[1]!.t === 'residual' && poison[0]!.t === 'residual' && poison[1]!.dmg > poison[0]!.dmg,
    ).toBe(true);
    expect(toxic.filter((e) => e.t === 'support' && e.side === 0)).toHaveLength(1);
    expect(landed(mon(143, 'thunderwave'), foe).some((e) => e.t === 'status' && e.status === 'par')).toBe(
      true,
    );
    expect(landed(mon(143, 'willowisp'), foe).some((e) => e.t === 'status' && e.status === 'brn')).toBe(true);
    const seed = landed(mon(143, 'leechseed'), foe);
    expect(seed.some((e) => e.t === 'residual' && e.side === 1 && e.cause === 'seed')).toBe(true);
    expect(landed(mon(143, 'recover'), foe).some((e) => e.t === 'heal' && e.cause === 'recover')).toBe(true);
    const rocks = simulateBattle([mon(143, 'stealthrock'), mon(143)], [mon(6), mon(6)], 3).events;
    expect(rocks.some((e) => e.t === 'residual' && e.side === 1 && e.cause === 'rocks')).toBe(true);
  });

  it('puts to sleep, raises stats and sets up screens', () => {
    const foe = mon(143);
    expect(landed(mon(143, 'hypnosis'), foe).some((e) => e.t === 'asleep' && e.side === 1)).toBe(true);
    const hits = (a: BattleMon) =>
      events(a, foe, 7).flatMap((e) => (e.t === 'hit' && e.side === 1 ? [e.dmg] : []));
    expect(hits(mon(143, 'swordsdance'))[0]!).toBeGreaterThan(hits(mon(143))[0]! * 1.7);
    const taken = (a: BattleMon) =>
      events(a, foe, 7).flatMap((e) => (e.t === 'hit' && e.side === 0 ? [e.dmg] : []));
    expect(taken(mon(143, 'reflect'))[1]!).toBeLessThan(taken(mon(143))[1]! * 0.7);
  });

  it('does not poison a Steel type: it attacks instead', () => {
    const e = events(mon(143, 'toxic'), mon(208), 5);
    expect(e.some((x) => x.t === 'support')).toBe(false);
    expect(e.some((x) => x.t === 'move' && x.side === 0)).toBe(true);
  });
});
