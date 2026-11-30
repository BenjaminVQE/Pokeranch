import { describe, expect, it } from 'vitest';
import {
  SPECIES,
  arenaBattleMods,
  arenaPoolOf,
  arenaLoss,
  arenaReach,
  attackTier,
  defaultAttacks,
  isSupport,
  mulberry32,
  rerollCost,
  rollAttacks,
  REROLL,
  arenaTalent,
  arenaTeamProblem,
  hasArenaTalent,
  isArenaLegend,
  arenaChoices,
  createArenaFight,
  playArenaTurn,
  talentBattle,
  talentOf,
} from '../src';

describe('PvP Arena', () => {
  it('checks a team: 3 species, one Legendary at most', () => {
    const m = (speciesId: number) => ({ speciesId });
    expect(arenaTeamProblem([m(6), m(3), m(150)])).toBeNull();
    expect(arenaTeamProblem([m(6), m(9)])).toMatch(/3 Pokémon/);
    expect(arenaTeamProblem([m(6), m(6), m(9)])).toMatch(/différente/);
    expect(arenaTeamProblem([m(150), m(151), m(9)])).toMatch(/Légendaire/);
    expect(isArenaLegend(150)).toBe(true);
    expect(isArenaLegend(6)).toBe(false);
  });

  it('starts every species with modest attacks: nothing above tier B', () => {
    for (const sp of SPECIES) {
      const own = defaultAttacks(sp.id);
      expect(own.length).toBeGreaterThan(0);
      expect(own.every((id) => ['B', 'C'].includes(attackTier(id)))).toBe(true);
      expect(own.filter((id) => attackTier(id) === 'B').length).toBeLessThanOrEqual(1);
    }
  });

  it('rerolls two attacks of the species, or the one that is not kept, which costs more', () => {
    expect(arenaPoolOf(6)).toEqual(expect.arrayContaining(['flamethrower', 'dragondance']));
    expect(arenaPoolOf(132)).toEqual([]);
    expect(rollAttacks(132, defaultAttacks(132), null, Math.random)).toBeNull();
    const rng = mulberry32(5);
    let current = defaultAttacks(6);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const next = rollAttacks(6, current, null, rng)!;
      expect(next).toHaveLength(2);
      expect(next.some((id) => !isSupport(id))).toBe(true);
      expect(next.every((id) => arenaPoolOf(6).includes(id) && !current.includes(id))).toBe(true);
      next.forEach((id) => seen.add(attackTier(id)));
      current = next;
    }
    expect([...seen].sort()).toEqual(['A', 'B', 'C', 'S']);
    const kept = rollAttacks(6, ['dragondance', 'flamethrower'], 'dragondance', rng)!;
    expect(kept[0]).toBe('dragondance');
    expect(isSupport(kept[1]!)).toBe(false);
    expect(rerollCost(null)).toBe(REROLL.base);
    expect(rerollCost('dragondance')).toBe(REROLL.base + REROLL.keep.S);
    expect(rerollCost('tackle')).toBeLessThan(rerollCost('flamethrower'));
  });

  it('counts a talent at its base strength, and adds what the other partner does', () => {
    // whatever the stars, in the description and in the fight (every talent, the ones with their own rule too)
    for (const sp of SPECIES) {
      expect(talentOf(sp.id, 6, true).description).toBe(talentOf(sp.id, 1, true).description);
      expect(talentBattle(sp.id, 6, true)).toEqual(talentBattle(sp.id, 1, true));
    }
    expect(arenaTalent(491).description).toBe('Récupère 15 % des dégâts infligés');
    const legend = SPECIES.find((x) => isArenaLegend(x.id) && hasArenaTalent(x.id))!;
    expect(arenaTalent(legend.id).scale).toBe(1);
    // Intimidate (Arbok, 24): the other side's Attack goes down
    const { mods } = arenaBattleMods(24, null);
    expect(mods[1].stat.atk).toBeCloseTo(talentBattle(24, 1, true).mods[1].stat.atk!);
    expect(mods[1].stat.atk).toBeLessThan(0);
    expect(mods[0].stat.atk ?? 0).toBe(0);
  });

  const team = (ids: number[], attacks: string[][] = []) =>
    ids.map((speciesId, i) => ({ speciesId, shiny: false, attacks: attacks[i] ?? ['tackle'] }));
  const fight = (mine: string[][], seed = 3, theirs: string[][] = []) =>
    createArenaFight({ teams: [team([143, 143, 143], mine), team([143, 143, 143], theirs)], seed });
  const order = (attack: string, target = 0) => [{ from: 0, attack, target }];

  it('plays 3 against 3 turn by turn, the same turn always giving the same result', () => {
    const start = fight([]);
    const one = playArenaTurn(start, order('tackle', 1));
    expect(playArenaTurn(start, order('tackle', 1))).toEqual(one);
    expect(start.turn).toBe(1);
    expect(one.state.turn).toBe(2);
    // the chosen opponent is hit, by our first Pokémon
    expect(one.state.teams[1][1]!.hp).toBeLessThan(start.teams[1][1]!.hp);
    let state = start;
    for (let i = 0; i < 60 && state.winner === null; i++) state = playArenaTurn(state, []).state;
    expect(state.winner).not.toBeNull();
  });

  it('hits what is within reach with a spread attack, rests after the strongest, uses a status attack once', () => {
    // from the left it reaches the opponent in front and the middle one only; from the middle, all three
    const hurt = (mine: string[][], from: number) =>
      playArenaTurn(fight(mine), [{ from, attack: 'earthquake', target: 0 }]).events.filter(
        (e) => e.side === 1 && e.hp !== undefined,
      );
    expect(new Set(hurt([['earthquake']], 0).map((e) => e.idx))).toEqual(new Set([0, 1]));
    expect(new Set(hurt([[], ['earthquake']], 1).map((e) => e.idx))).toEqual(new Set([0, 1, 2]));
    expect(arenaReach(0, [{ hp: 1 }, { hp: 1 }, { hp: 1 }])).toEqual([0, 1]);
    expect(arenaReach(2, [{ hp: 1 }, { hp: 1 }, { hp: 1 }])).toEqual([1, 2]);
    // nobody left within reach: the closest one standing
    expect(arenaReach(0, [{ hp: 0 }, { hp: 0 }, { hp: 5 }])).toEqual([2]);
    const beam = playArenaTurn(fight([['hyper-beam']]), order('hyper-beam')).state;
    expect(beam.teams[0][0]!.resting).toBe(true);
    const dance = playArenaTurn(fight([['swordsdance', 'tackle']]), order('swordsdance')).state;
    expect(dance.teams[0][0]!.stats.atk).toBe(dance.teams[0][1]!.stats.atk * 2);
    expect(arenaChoices(dance.teams[0][0]!)).toEqual(['tackle']);
  });

  it('puts statuses on the chosen opponent, and Steel cannot be poisoned', () => {
    // (90 % to land: try a few fights)
    const poisoned = [1, 2, 3, 4].map(
      (seed) => playArenaTurn(fight([['toxic']], seed), order('toxic', 1)).state.teams[1][1]!,
    );
    expect(poisoned.some((u) => u.status === 'psn' && u.hp < u.maxHp)).toBe(true);
    const steel = createArenaFight({ teams: [team([143], [['toxic']]), team([208])], seed: 1 });
    const out = playArenaTurn(steel, order('toxic'));
    expect(out.state.teams[1][0]!.status).toBeNull();
    expect(out.events.some((e) => e.text === 'Mais cela échoue…')).toBe(true);
  });

  it('takes more points for a defeat the higher the league', () => {
    expect([0, 50, 100, 250, 450].map(arenaLoss)).toEqual([10, 10, 15, 20, 25]);
  });
});
