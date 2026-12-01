import { describe, expect, it } from 'vitest';
import {
  EVOLUTION_LEVELS,
  FORMS,
  SPECIES,
  speciesLine,
  evolutionChoices,
  evolutionLevelOf,
  getSpecies,
  levelEvolution,
} from '../src';

describe('evolution by level', () => {
  it('uses the level of each line in the main games, not one level for all', () => {
    // Charmander 16 → Charmeleon 36 → Charizard
    expect(levelEvolution(4, 15)).toBe(4);
    expect(levelEvolution(4, 16)).toBe(5);
    expect(levelEvolution(4, 35)).toBe(5);
    expect(levelEvolution(4, 36)).toBe(6);
    expect(levelEvolution(6, 100)).toBe(6); // final stage
    // Bulbasaur 16 / 32, Caterpie 7 / 10, Pidgey 18 / 36, Rattata 20
    expect([levelEvolution(1, 16), levelEvolution(1, 32)]).toEqual([2, 3]);
    expect([levelEvolution(10, 6), levelEvolution(10, 7), levelEvolution(10, 10)]).toEqual([10, 11, 12]);
    expect([levelEvolution(16, 17), levelEvolution(16, 18), levelEvolution(16, 36)]).toEqual([16, 17, 18]);
    expect([levelEvolution(19, 19), levelEvolution(19, 20)]).toEqual([19, 20]);
    expect(evolutionLevelOf(4)).toBe(16);
    expect(evolutionLevelOf(5)).toBe(36);
    expect(evolutionLevelOf(6)).toBeNull();
  });

  it('a form with a single evolution takes it by level, even without a level in the games (Pichu, Pikachu, Arcanin…)', () => {
    expect(levelEvolution(172, 21)).toBe(172); // Pichu: friendship in the games, level 22 here
    expect(levelEvolution(172, 22)).toBe(25);
    // (Pikachu → Raichu is a choice since Raichu d'Alola exists: it waits for the player, like Évoli)
    expect(levelEvolution(25, 100)).toBe(25);
    expect(evolutionChoices(25, 29)).toEqual([]);
    expect(evolutionChoices(25, 30)).toEqual([26, 10100]);
    expect(levelEvolution(58, 33)).toBe(58); // Growlithe → Arcanine (stone, strong): 34
    expect(levelEvolution(58, 34)).toBe(59);
  });

  it('a form with several evolutions waits for the player (Évoli, Ortide, Chrysacier de Poichigeon, Kirlia…)', () => {
    for (const id of [133, 44, 265, 281]) expect(levelEvolution(id, 100)).toBe(id);
    expect(getSpecies(265).evolvesTo.length).toBe(2); // Wurmple
    expect(evolutionLevelOf(133)).toBeNull();
    // What may be chosen depends on the level of each evolution
    expect(evolutionChoices(133, 33)).toEqual([]);
    expect(evolutionChoices(133, 34)).toHaveLength(getSpecies(133).evolvesTo.length);
    expect(evolutionChoices(281, 29)).toEqual([]);
    expect(evolutionChoices(281, 30)).toEqual([282, 475]); // Kirlia → Gardevoir 30 and Gallade 30
    expect(evolutionChoices(1, 100)).toEqual([]); // a single evolution is not a choice
  });

  it('every evolution has a level, later than the one of the form it comes from', () => {
    for (const s of SPECIES) {
      if (!s.evolvesFrom) continue;
      const lvl = EVOLUTION_LEVELS[String(s.id)];
      expect(lvl, s.name).toBeDefined();
      const parentLvl = EVOLUTION_LEVELS[String(s.evolvesFrom)];
      if (parentLvl !== undefined) expect(lvl!, s.name).toBeGreaterThanOrEqual(parentLvl);
    }
  });

  it('every level in the data is plausible and every evolution it gives is a real next form', () => {
    for (const [to, lvl] of Object.entries(EVOLUTION_LEVELS)) {
      expect(lvl).toBeGreaterThanOrEqual(2);
      expect(lvl).toBeLessThanOrEqual(100);
      expect(getSpecies(Number(to)).stage).toBeGreaterThan(1);
    }
    for (let id = 1; id <= 1025; id++) {
      const to = levelEvolution(id, 100);
      if (to !== id) expect(getSpecies(to).stage).toBeGreaterThan(getSpecies(id).stage);
    }
  });
});

describe('species line', () => {
  const ids = (id: number) =>
    speciesLine(id)
      .map((s) => s.id)
      .sort((a, b) => a - b);
  it('goes back to the first form', () => {
    expect(ids(6)).toEqual([4, 5, 6]);
    expect(ids(4)).toEqual([4]);
  });
  it('includes the base species of a form', () => {
    const mega = FORMS.find((f) => f.formOf === 6)!;
    expect(ids(mega.id)).toEqual([4, 5, 6, mega.id]);
  });
});
