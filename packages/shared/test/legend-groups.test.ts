import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, LEGEND_GROUPS, ORNAMENT_STYLE, ORNAMENTS, getSpecies } from '../src';

describe('Legendary / Mythical groups (Panthéon)', () => {
  it('every group lists real, distinct Legendary or Mythical species', () => {
    for (const g of LEGEND_GROUPS) {
      expect(g.species.length, g.id).toBeGreaterThanOrEqual(2);
      expect(new Set(g.species).size, g.id).toBe(g.species.length);
      for (const id of g.species) {
        const s = getSpecies(id);
        expect(s.isLegendary || s.isMythical, `${g.id}: ${s.name}`).toBe(true);
      }
    }
  });

  it('group ids, titles and ornaments are unique, and every group has its achievement and its look', () => {
    expect(new Set(LEGEND_GROUPS.map((g) => g.id)).size).toBe(LEGEND_GROUPS.length);
    const titles = ACHIEVEMENTS.map((a) => a.title).filter(Boolean);
    expect(new Set(titles).size).toBe(titles.length);
    const ornaments = ACHIEVEMENTS.map((a) => a.ornament).filter(Boolean);
    expect(new Set(ornaments).size).toBe(ornaments.length);
    for (const g of LEGEND_GROUPS) {
      const a = ACHIEVEMENTS.find((x) => x.id === `legend-${g.id}`);
      expect(a, g.id).toBeDefined();
      expect(a!.target).toBe(g.species.length);
      expect(a!.stat).toBe(`group:${g.id}`);
      expect(ORNAMENTS[`legend-${g.id}` as keyof typeof ORNAMENTS], g.id).toBeTruthy();
      expect(ORNAMENT_STYLE[`legend-${g.id}` as keyof typeof ORNAMENT_STYLE], g.id).toBeDefined();
    }
  });

  it('the classic duos and trios are there (Latias & Latios, Dialga, Palkia & Giratina…)', () => {
    const by = (id: string) => LEGEND_GROUPS.find((g) => g.id === id)!.species;
    expect(by('eon')).toEqual([380, 381]);
    expect(by('creation')).toEqual([483, 484, 487]);
    expect(by('forces')).toEqual([641, 642, 645, 905]);
    expect(by('ruin')).toEqual([1001, 1002, 1003, 1004]);
  });
});
