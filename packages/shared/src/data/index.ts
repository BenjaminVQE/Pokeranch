import { FOSSIL_LINE_SPECIES } from '../game/mining';
import type { MoveData, Rarity, SpeciesData, TypeData, TypeSlug } from '../types/pokemon';
import pokemonJson from './pokemon.json';
import typesJson from './types.json';
import movesJson from './moves.json';
import evolutionLevelsJson from './evolution-levels.json';

export const SPECIES = pokemonJson as SpeciesData[];
export const TYPES = typesJson as TypeData[];
export const MOVES = movesJson as MoveData[];
export const TOTAL_SPECIES = SPECIES.length;
const speciesById = new Map(SPECIES.map((s) => [s.id, s]));

/**
 * Level at which each species evolves from its previous form. The plain level-up evolutions of the main games come from
 * PokéAPI (`evolution-levels.json`); the others (stone, trade, friendship, move, place) have no level there, so they get
 * one here from how strong the evolution is (its base-stat total: 22 up to 400, 26 up to 470, 30 up to 520, 34 up to 560,
 * 38 above: Raichu 30, Arcanin 34, Eeveelutions 34), and always at least 6 levels after the form it comes from.
 */
export const EVOLUTION_LEVELS: Record<string, number> = (() => {
  const levels: Record<string, number> = { ...(evolutionLevelsJson as Record<string, number>) };
  for (const s of [...SPECIES].sort((a, b) => a.stage - b.stage)) {
    if (!s.evolvesFrom) continue;
    const parentLevel = levels[String(s.evolvesFrom)] ?? 0;
    const own = levels[String(s.id)];
    if (own === undefined) {
      const base = s.bst <= 400 ? 22 : s.bst <= 470 ? 26 : s.bst <= 520 ? 30 : s.bst <= 560 ? 34 : 38;
      levels[String(s.id)] = Math.min(80, Math.max(base, parentLevel + 6));
    } else if (own <= parentLevel) {
      // The form it comes from now evolves later than it does in the games (Marill 20, Azumarill 18): keep the order
      levels[String(s.id)] = parentLevel + 6;
    }
  }
  return levels;
})();
export const TYPE_BY_SLUG = Object.fromEntries(TYPES.map((t) => [t.slug, t])) as Record<TypeSlug, TypeData>;
export const MOVE_BY_SLUG = Object.fromEntries(MOVES.map((m) => [m.slug, m])) as Record<string, MoveData>;

export function getSpecies(id: number): SpeciesData {
  const s = speciesById.get(id);
  if (!s) throw new Error(`Unknown species ${id}`);
  return s;
}
export function findSpecies(id: number): SpeciesData | undefined {
  return speciesById.get(id);
}

/** Pullable species grouped by rarity */
export const PULL_POOL: Record<Rarity, number[]> = {
  common: [],
  uncommon: [],
  rare: [],
  epic: [],
  legendary: [],
  mythical: [],
};
// Fossil lines come from mining only (see game/mining.ts), never from the Balls
const FOSSIL_LINES = new Set(FOSSIL_LINE_SPECIES);
for (const s of SPECIES) if (s.pullable && !FOSSIL_LINES.has(s.id)) PULL_POOL[s.rarity].push(s.id);

/** Type effectiveness multiplier of an attack type against a defender's types */
export function typeMultiplier(attack: TypeSlug, defender: TypeSlug[]): number {
  return defender.reduce((m, d) => m * (TYPE_BY_SLUG[attack].attack[d] ?? 1), 1);
}
