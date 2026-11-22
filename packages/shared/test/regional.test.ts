import { describe, expect, it } from 'vitest';
import {
  EVOLUTION_LEVELS,
  PULL_POOL,
  REGIONAL_DEFS,
  REGIONAL_FORMS,
  SPECIES,
  TOTAL_SPECIES,
  baseSpeciesId,
  getSpecies,
  isMainDex,
} from '../src';

describe('regional forms', () => {
  it('are Pokémon of their own, outside the 1025 species of the main Pokédex', () => {
    expect(REGIONAL_FORMS).toHaveLength(REGIONAL_DEFS.length);
    expect(TOTAL_SPECIES).toBe(SPECIES.length);
    const ids = new Set(SPECIES.map((s) => s.id));
    for (const r of REGIONAL_FORMS) {
      expect(ids.has(r.id)).toBe(false);
      expect(isMainDex(r.id)).toBe(false);
      expect(baseSpeciesId(r.id)).toBe(r.id); // a Pokédex entry of its own
      expect(getSpecies(r.id).regionalOf).toBe(r.regionalOf);
      expect(r.assetKey).toBe(String(r.id));
    }
    expect(new Set(REGIONAL_FORMS.map((r) => r.id)).size).toBe(REGIONAL_FORMS.length);
  });

  it('include Darumacho de Galar, with its own types', () => {
    const d = REGIONAL_FORMS.find((r) => r.regionalOf === 555 && r.region === 'galar')!;
    expect(d.name).toBe('Darumacho de Galar');
    expect(d.types).toEqual(['ice']);
    expect(getSpecies(555).types).toEqual(['fire']);
  });

  it('an evolution line is as rare as its rarest form (a common first stage is not a cheap way to an epic one)', () => {
    const rank = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythical'];
    const root = (r: (typeof REGIONAL_FORMS)[number]): (typeof REGIONAL_FORMS)[number] => {
      const p = REGIONAL_FORMS.find((x) => x.id === r.evolvesFrom);
      return p ? root(p) : r;
    };
    for (const r of REGIONAL_FORMS) {
      const line = REGIONAL_FORMS.filter((x) => root(x).id === root(r).id);
      for (const x of line)
        expect(x.rarity).toBe(line.map((y) => y.rarity).sort((a, b) => rank.indexOf(b) - rank.indexOf(a))[0]);
    }
    const goodra = REGIONAL_FORMS.find((r) => r.slug === 'goodra-hisui')!;
    const sliggoo = REGIONAL_FORMS.find((r) => r.slug === 'sliggoo-hisui')!;
    expect(sliggoo.rarity).toBe(goodra.rarity);
  });

  it('come from the Balls, and evolve within their region', () => {
    for (const r of REGIONAL_FORMS) if (r.pullable) expect(PULL_POOL[r.rarity]).toContain(r.id);
    const rattata = REGIONAL_FORMS.find((r) => r.slug === 'rattata-alola')!;
    const raticate = REGIONAL_FORMS.find((r) => r.slug === 'raticate-alola')!;
    expect(raticate.evolvesFrom).toBe(rattata.id);
    expect(getSpecies(rattata.id).evolvesTo).toEqual([raticate.id]);
    expect(EVOLUTION_LEVELS[String(raticate.id)]).toBe(EVOLUTION_LEVELS['20']);
    // The base species is left alone: Rattata still evolves into Raticate only
    expect(getSpecies(19).evolvesTo).toEqual([20]);
  });
});

describe('Pokédex totals', () => {
  it('count every Pokémon, regional forms included (the achievements follow)', async () => {
    const { ACHIEVEMENT_BY_ID } = await import('../src');
    const { DEX_TOTAL } = await import('../src');
    expect(DEX_TOTAL).toBe(SPECIES.length + REGIONAL_FORMS.length);
    expect(ACHIEVEMENT_BY_ID['dex-all']!.target).toBe(DEX_TOTAL);
    expect(ACHIEVEMENT_BY_ID['shiny-all']!.target).toBe(DEX_TOTAL);
  });
});
