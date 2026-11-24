import { describe, expect, it } from 'vitest';
import {
  EVOLUTION_LEVELS,
  REGIONAL_CHOICE_EVOLUTIONS,
  REGIONAL_FORMS,
  REGIONAL_ONLY_EVOLUTIONS,
  evolutionChoices,
  SPECIES,
  getSpecies,
} from '../src';

describe('evolutions that only exist from a regional form', () => {
  it("Galar's Linéon evolves into Ixon, Hoenn's Linéon does not", () => {
    const galarLinoone = REGIONAL_FORMS.find((r) => r.slug === 'linoone-galar')!;
    expect(getSpecies(galarLinoone.id).evolvesTo).toEqual([862]);
    expect(getSpecies(862).evolvesFrom).toBe(galarLinoone.id);
    expect(getSpecies(264).evolvesTo).toEqual([]);
  });

  it("Galar's M. Mime evolves into M. Glaquette, the plain M. Mime does not", () => {
    const galarMime = REGIONAL_FORMS.find((r) => r.slug === 'mr-mime-galar')!;
    expect(getSpecies(galarMime.id).evolvesTo).toEqual([866]);
    expect(getSpecies(122).evolvesTo).toEqual([]);
  });

  it('each re-wired evolution leaves the plain species and keeps a level after its parent', () => {
    for (const [to, from] of REGIONAL_ONLY_EVOLUTIONS) {
      const target = getSpecies(to);
      const parent = getSpecies(from);
      expect(target.evolvesFrom, target.name).toBe(from);
      expect(parent.evolvesTo, parent.name).toContain(to);
      expect(parent.regionalOf, parent.name).toBeDefined();
      expect(getSpecies(parent.regionalOf!).evolvesTo, target.name).not.toContain(to);
      // (a first-stage regional form has no level of its own; a second stage one is not above its evolution)
      expect(EVOLUTION_LEVELS[String(to)]!, target.name).toBeGreaterThanOrEqual(
        EVOLUTION_LEVELS[String(from)] ?? 0,
      );
    }
  });

  it("Galar's Slowking comes from Galar's Slowpoke, with its sibling", () => {
    expect(getSpecies(10164).evolvesTo.sort((a, b) => a - b)).toEqual([10165, 10172]);
  });

  it('no regional form is listed twice among the evolutions of a species', () => {
    for (const s of [...SPECIES, ...REGIONAL_FORMS])
      expect(new Set(s.evolvesTo).size).toBe(s.evolvesTo.length);
  });

  it('Hisui and Alola final forms are one more choice for the plain pre-evolution', () => {
    // Feurisson → Typhlosion or Typhlosion de Hisui, Pikachu → Raichu or Raichu d'Alola…
    expect(getSpecies(156).evolvesTo.sort((a, b) => a - b)).toEqual([157, 10233]);
    expect(getSpecies(25).evolvesTo.sort((a, b) => a - b)).toEqual([26, 10100]);
    for (const id of REGIONAL_CHOICE_EVOLUTIONS) {
      const form = getSpecies(id);
      expect(form.evolvesFrom, form.name).toBeDefined();
      expect(getSpecies(form.evolvesFrom!).evolvesTo, form.name).toContain(id);
      // they evolve at the level of the plain form (Typhlosion de Hisui as Typhlosion)
      expect(EVOLUTION_LEVELS[String(id)], form.name).toBe(EVOLUTION_LEVELS[String(form.regionalOf!)]);
    }
    expect(evolutionChoices(156, 100)).toEqual([157, 10233]);
    // …and the plain species is not touched: Typhlosion still has no further evolution
    expect(getSpecies(157).evolvesTo).toEqual([]);
  });
});
