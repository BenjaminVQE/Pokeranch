import { describe, expect, it } from 'vitest';
import { FORMS, MIXED_ATTACKER_GAP, MOVE_BY_SLUG, REGIONAL_FORMS, SPECIES, getSpecies } from '../src';

const categories = (moves: string[]) => new Set(moves.map((m) => MOVE_BY_SLUG[m]!.category));

describe('mixed attackers', () => {
  it('a species with about equal Attack and Special Attack has a move of each category', () => {
    for (const s of [...SPECIES, ...FORMS, ...REGIONAL_FORMS]) {
      const { atk, spa } = s.stats;
      if (Math.abs(atk - spa) <= MIXED_ATTACKER_GAP * Math.max(atk, spa))
        expect(categories(s.moves).size, s.name).toBe(2);
    }
  });

  it('Cancrelove keeps its strong move and gets a special one', () => {
    expect(getSpecies(795).moves).toEqual(['bug-buzz', 'close-combat']);
  });
});
