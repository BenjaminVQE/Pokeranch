import { FUSION } from '../config/balance';
import { EVOLUTION_LEVELS, getSpecies } from '../data';
import type { SpeciesData } from '../types/pokemon';

export interface FusionInput {
  speciesId: number;
  stars: number;
  isShiny: boolean;
}

export type FusionCheck =
  | { ok: true; resultSpeciesId: number; resultStars: number; resultShiny: boolean }
  | { ok: false; error: string };

/** Validates a fusion and computes its result: one more star, never a new species (evolving is done by level). Pure, used by the server and to preview in the client. */
export function checkFusion(items: FusionInput[]): FusionCheck {
  if (items.length !== FUSION.copiesRequired)
    return { ok: false, error: `Il faut ${FUSION.copiesRequired} exemplaires.` };
  const [first] = items;
  if (!first) return { ok: false, error: 'Aucun Pokémon.' };
  if (!items.every((i) => i.speciesId === first.speciesId))
    return { ok: false, error: 'Les Pokémon doivent être identiques.' };
  if (!items.every((i) => i.stars === first.stars))
    return { ok: false, error: 'Les Pokémon doivent avoir le même nombre d’étoiles.' };
  if (first.stars >= FUSION.maxStars) return { ok: false, error: 'Étoiles maximum déjà atteintes.' };
  return {
    ok: true,
    resultSpeciesId: first.speciesId,
    resultStars: first.stars + 1,
    resultShiny: items.some((i) => i.isShiny),
  };
}

/**
 * The species a Pokémon has become at `level` by evolution by level (the same one when it does not evolve). Each
 * species evolves at its own level (`EVOLUTION_LEVELS`: Charmander at 16, Charmeleon at 36, Pidgey at 18, Rattata at
 * 20…), and an evolution can follow another at once when the level is already there. A form with a single evolution
 * takes it on its own; one with several (Gloom, Eevee, Wurmple…) waits for the player to choose.
 */
export function levelEvolution(speciesId: number, level: number): number {
  let cur = speciesId;
  for (let i = 0; i < 3; i++) {
    const next = getSpecies(cur).evolvesTo;
    // A form with several evolutions waits for the player to choose (see `evolutionChoices`)
    if (next.length !== 1) break;
    if (level < (EVOLUTION_LEVELS[String(next[0]!)] ?? Infinity)) break;
    cur = next[0]!;
  }
  return cur;
}

/**
 * A species and all it comes from (Dracaufeu: Dracaufeu, Reptincel, Salamèche). A form also comes from the species it
 * is a form of, so a Mega Evolution belongs to the line of its base species.
 */
export function speciesLine(speciesId: number): SpeciesData[] {
  const line = new Map<number, SpeciesData>();
  const todo = [speciesId];
  while (todo.length > 0) {
    const id = todo.pop()!;
    if (line.has(id)) continue;
    const s = getSpecies(id);
    line.set(id, s);
    if (s.evolvesFrom) todo.push(s.evolvesFrom);
    if (s.formOf) todo.push(s.formOf);
  }
  return [...line.values()];
}

/** The level at which a species evolves (null when it is a final form, or when the player has to choose between several) */
export function evolutionLevelOf(speciesId: number): number | null {
  const next = getSpecies(speciesId).evolvesTo;
  return next.length === 1 ? (EVOLUTION_LEVELS[String(next[0]!)] ?? null) : null;
}

/** The evolutions a Pokémon of this level may be made to take when its species has several (empty when none is open yet) */
export function evolutionChoices(speciesId: number, level: number): number[] {
  const next = getSpecies(speciesId).evolvesTo;
  return next.length > 1 ? next.filter((to) => level >= (EVOLUTION_LEVELS[String(to)] ?? Infinity)) : [];
}
