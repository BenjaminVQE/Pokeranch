import { FOSSIL_LINE_SPECIES } from '../game/mining';
import type { MoveData, Rarity, SpeciesData, TypeData, TypeSlug } from '../types/pokemon';
import pokemonJson from './pokemon.json';
import typesJson from './types.json';
import movesJson from './moves.json';
import evolutionLevelsJson from './evolution-levels.json';
import formsJson from './forms.json';
import regionalJson from './regional-forms.json';
import megaItemsJson from './form-items.json';
import { HAND_FORM_ITEMS, type FormItem } from '../config/forms';
import { MOVE_POOL } from './move-pool';

export const SPECIES = pokemonJson as SpeciesData[];
export const TYPES = typesJson as TypeData[];
export const MOVES = movesJson as MoveData[];
/** The 1025 species of the base game (their ids are 1..1025) */
export const TOTAL_SPECIES = SPECIES.length;
/** Alternate forms (Arceus Feu, Méga-Dracaufeu, Lougaroc Nuit…): species of their own, kept out of `SPECIES` so that the Pokédex and every pool of the game ignore them */
export const FORMS = formsJson as SpeciesData[];
/** Regional forms (Rattata d'Alola, Darumacho de Galar…): Pokémon of their own with their own Pokédex entry, outside the 1025 species */
export const REGIONAL_FORMS = regionalJson as SpeciesData[];
export const REGIONAL_IDS = new Set(REGIONAL_FORMS.map((s) => s.id));
/** Is this a species of the main Pokédex (the 1025 of the game), not a regional form? */
export const isMainDex = (id: number) => id <= TOTAL_SPECIES;
/** Every Pokémon of the Pokédex: the 1025 species and the regional forms (each one a Pokémon of its own) */
export const DEX_TOTAL = SPECIES.length + REGIONAL_FORMS.length;
/** The Pokédex region (generation) a regional form is listed in: its own (Hisui, the old Sinnoh, goes with Sinnoh) */
export const REGIONAL_GEN: Record<'alola' | 'galar' | 'hisui' | 'paldea', number> = {
  alola: 7,
  galar: 8,
  hisui: 4,
  paldea: 9,
};
/** The regional forms listed in the Pokédex of a region (generation) */
export const regionalsOfGen = (g: number) => REGIONAL_FORMS.filter((s) => REGIONAL_GEN[s.region!] === g);
const speciesById = new Map([...SPECIES, ...FORMS, ...REGIONAL_FORMS].map((s) => [s.id, s]));

/** Attack and Special Attack this close (share of the higher one): the species hits both ways */
export const MIXED_ATTACKER_GAP = 0.1;

/**
 * The data gives each species its moves in one category, the one of its higher attacking stat. When the two stats are
 * about equal, one of the moves is traded for its counterpart of the other category (same type, same strength): the one
 * that gains the most power by it (or loses the least), the second move when it makes no difference. A species with a
 * single move gets the counterpart as a second one.
 */
{
  const moveBySlug = new Map(MOVES.map((m) => [m.slug, m]));
  const strength = (slug: string) => {
    const m = moveBySlug.get(slug)!;
    return (m.power * (m.accuracy ?? 100)) / 100;
  };
  const counterpart = (slug: string): string | null => {
    for (const pool of Object.values(MOVE_POOL))
      for (const tier of [0, 1] as const) {
        if (pool.physical[tier] === slug) return pool.special[tier];
        if (pool.special[tier] === slug) return pool.physical[tier];
      }
    return null;
  };
  for (const s of speciesById.values()) {
    const { atk, spa } = s.stats;
    if (Math.abs(atk - spa) > MIXED_ATTACKER_GAP * Math.max(atk, spa)) continue;
    if (new Set(s.moves.map((m) => moveBySlug.get(m)?.category)).size !== 1) continue;
    const swaps = s.moves
      .map((slug, i) => ({ i, to: counterpart(slug), slug }))
      .filter((x): x is { i: number; to: string; slug: string } => x.to !== null)
      .map((x) => ({ ...x, gain: strength(x.to) - strength(x.slug) }))
      .sort((a, b) => b.gain - a.gain || b.i - a.i);
    const best = swaps[0];
    if (!best) continue;
    if (s.moves.length === 1) s.moves = [...s.moves, best.to];
    else s.moves = s.moves.map((m, i) => (i === best.i ? best.to : m));
  }
}
/**
 * Evolutions that only exist from a regional form in the games: Galar's Linéon (not Hoenn's) evolves into Ixon, Galar's
 * M. Mime into M. Glaquette, and so on. [evolution, regional form it really comes from]. The data files list them under
 * the plain species (the first parent PokéAPI gives), so they are re-wired here.
 */
export const REGIONAL_ONLY_EVOLUTIONS: [number, number][] = [
  [862, 10175], // Linéon de Galar → Ixon
  [863, 10161], // Miaouss de Galar → Berserkatt
  [864, 10173], // Corayon de Galar → Corayôme
  [865, 10166], // Canarticho de Galar → Palarticho
  [866, 10168], // M. Mime de Galar → M. Glaquette
  [867, 10179], // Tutafeh de Galar → Tutétékri
  [903, 10235], // Farfuret de Hisui → Farfurex
  [904, 10234], // Qwilfish de Hisui → Qwilpik
  [980, 10253], // Axoloto de Paldea → Terraiste
];
for (const [to, from] of REGIONAL_ONLY_EVOLUTIONS) {
  const target = speciesById.get(to);
  const parent = target?.evolvesFrom ? speciesById.get(target.evolvesFrom) : undefined;
  if (!target || !parent) continue;
  parent.evolvesTo = parent.evolvesTo.filter((id) => id !== to);
  target.evolvesFrom = from;
  speciesById.get(from)?.evolvesTo.push(to);
}
// Galar's Roigada comes from Galar's Ramoloss (like Galar's Flagadoss), not from nothing
const galarSlowking = speciesById.get(10172);
if (galarSlowking && !galarSlowking.evolvesFrom) {
  galarSlowking.evolvesFrom = 10164; // (the loop below adds it to Ramoloss de Galar's evolutions)
}
/**
 * Regional forms that come by evolution from the PLAIN pre-evolution (the games choose by place: Typhlosion de Hisui from
 * Feurisson, Raichu d'Alola from Pikachu…): they are one more choice for it, next to the usual evolution.
 */
export const REGIONAL_CHOICE_EVOLUTIONS = [
  10233, // Typhlosion de Hisui
  10236, // Clamiral de Hisui
  10244, // Archéduc de Hisui
  10237, // Fragilady de Hisui
  10240, // Gueriaigle de Hisui
  10243, // Séracrawl de Hisui
  10100, // Raichu d'Alola
  10114, // Noadkoko d'Alola
  10115, // Ossatueur d'Alola
];
for (const id of REGIONAL_CHOICE_EVOLUTIONS) {
  const form = speciesById.get(id);
  const parent = form?.regionalOf ? speciesById.get(form.regionalOf)?.evolvesFrom : undefined;
  if (form && !form.evolvesFrom && parent) form.evolvesFrom = parent; // (the loop below adds it to the parent's choices)
}
// A regional form that evolves (Rattata d'Alola → Raticate d'Alola) points to its regional parent
for (const r of REGIONAL_FORMS) if (r.evolvesFrom) speciesById.get(r.evolvesFrom)?.evolvesTo.push(r.id);
// A form that comes by evolution is one more choice for the species it evolves from (Rocabot: Jour, Nuit, Crépuscule)
for (const f of FORMS) if (f.evolvesFrom) speciesById.get(f.evolvesFrom)?.evolvesTo.push(f.id);

/** Every form item: the ones written by hand, and the Mega Stones (named from PokéAPI) */
export const FORM_ITEMS: FormItem[] = [
  ...HAND_FORM_ITEMS,
  ...(megaItemsJson as { slug: string; name: string }[]).map((m) => ({
    slug: m.slug,
    name: m.name,
    description: m.slug.endsWith('-orb')
      ? 'Attaché à son Pokémon, il lui donne sa Primo-Résurgence.'
      : 'Attachée à son Pokémon, elle lui donne sa Méga-Évolution.',
    weight: 2,
  })),
];
export const FORM_ITEM_BY_SLUG = Object.fromEntries(FORM_ITEMS.map((i) => [i.slug, i])) as Record<
  string,
  FormItem
>;
/** The species a form is a form of, or the species itself */
export const baseSpeciesId = (id: number) => speciesById.get(id)?.formOf ?? id;
/** Is it an alternate form? */
export const isForm = (id: number) => speciesById.get(id)?.formOf !== undefined;
/** The form a base species takes with an item (undefined when the item does nothing to it) */
export const formWithItem = (baseId: number, item: string, formId?: number) =>
  FORMS.find((f) => f.formOf === baseId && f.formItem === item && (formId === undefined || f.id === formId));
/** Every form an item gives to a species (some items give several: choose by id) */
export const formsWithItem = (baseId: number, item: string) =>
  FORMS.filter((f) => f.formOf === baseId && f.formItem === item);
/** The forms an item can give, with the species that can take each */
export const formsOfItem = (item: string) => FORMS.filter((f) => f.formItem === item);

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
    // (a regional form evolves at the level of the species it is the form of)
    const parentLevel = levels[String(speciesById.get(s.evolvesFrom)?.regionalOf ?? s.evolvesFrom)] ?? 0;
    const own = levels[String(s.id)];
    if (own === undefined) {
      const base = s.bst <= 400 ? 22 : s.bst <= 470 ? 26 : s.bst <= 520 ? 30 : s.bst <= 560 ? 34 : 38;
      levels[String(s.id)] = Math.min(80, Math.max(base, parentLevel + 6));
    } else if (own <= parentLevel) {
      // The form it comes from now evolves later than it does in the games (Marill 20, Azumarill 18): keep the order
      levels[String(s.id)] = parentLevel + 6;
    }
  }
  // An evolution form evolves at the level of the species it is a form of (Lougaroc Nuit as Lougaroc)
  for (const f of FORMS) if (f.evolvesFrom && f.formOf) levels[String(f.id)] = levels[String(f.formOf)] ?? 25;
  // A regional form evolves at the level of the species it is the regional form of
  for (const r of REGIONAL_FORMS)
    if (r.evolvesFrom && r.regionalOf) levels[String(r.id)] = levels[String(r.regionalOf)] ?? 25;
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
// The regional forms come from the Balls too, with the rarity of their species
for (const s of REGIONAL_FORMS)
  if (s.pullable && !FOSSIL_LINES.has(s.regionalOf!)) PULL_POOL[s.rarity].push(s.id);

/** Type effectiveness multiplier of an attack type against a defender's types */
export function typeMultiplier(attack: TypeSlug, defender: TypeSlug[]): number {
  return defender.reduce((m, d) => m * (TYPE_BY_SLUG[attack].attack[d] ?? 1), 1);
}
