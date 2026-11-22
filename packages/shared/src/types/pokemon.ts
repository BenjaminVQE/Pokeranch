export const TYPE_SLUGS = [
  'normal',
  'fighting',
  'flying',
  'poison',
  'ground',
  'rock',
  'bug',
  'ghost',
  'steel',
  'fire',
  'water',
  'grass',
  'electric',
  'psychic',
  'ice',
  'dragon',
  'dark',
  'fairy',
] as const;
export type TypeSlug = (typeof TYPE_SLUGS)[number];

/** Ordered from most common to rarest: Légendaire is the top rarity, above Fabuleux */
export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'mythical', 'legendary'] as const;
export type Rarity = (typeof RARITIES)[number];

export const STAT_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type BaseStats = Record<StatKey, number>;

export const FORM_REGIONS = ['alola', 'galar', 'hisui', 'paldea'] as const;
export type FormRegion = (typeof FORM_REGIONS)[number];

export interface SpeciesData {
  /** A regional form (Rattata d'Alola, Darumacho de Galar…): the species it is the regional form of. It has its own Pokédex entry (outside the 1025 species) and comes from the Balls like any Pokémon */
  regionalOf?: number;
  region?: FormRegion;
  /** A form of another species (Arceus Feu, Lougaroc Nuit…): the species it is a form of */
  formOf?: number;
  /** Short name of the form (« Feu », « Nuit »…) */
  formLabel?: string;
  /** Where the pictures of a form come from in the PokéAPI sprites repository (`493-fire`, `10007`…) */
  assetKey?: string;
  /** The item that gives this form (none: it comes by evolution) */
  formItem?: string;
  /** National Pokédex number */
  id: number;
  /** French name (displayed in game) */
  name: string;
  /** English slug, internal use only (never displayed) */
  slug: string;
  genus: string;
  flavor: string;
  generation: number;
  types: TypeSlug[];
  stats: BaseStats;
  bst: number;
  height: number;
  weight: number;
  captureRate: number;
  isLegendary: boolean;
  isMythical: boolean;
  isBaby: boolean;
  evolvesFrom: number | null;
  evolvesTo: number[];
  /** 1 = base stage, 2 = second stage, 3 = third stage */
  stage: number;
  chainId: number;
  rarity: Rarity;
  /** Can be pulled from Balls (every species is pullable) */
  pullable: boolean;
  moves: string[];
  /** Main talent (ability) slug */
  ability: string;
}

export interface AbilityData {
  slug: string;
  /** Official French name */
  name: string;
}

export interface TypeData {
  slug: TypeSlug;
  id: number;
  name: string;
  color: string;
  /** Multiplier when attacking a defender of the given type (only non-1 entries) */
  attack: Partial<Record<TypeSlug, number>>;
}

export interface MoveData {
  slug: string;
  name: string;
  type: TypeSlug;
  power: number;
  accuracy: number;
  category: 'physical' | 'special';
}

export type BallType = 'poke' | 'great' | 'ultra' | 'master';
export const BALL_TYPES: BallType[] = ['poke', 'great', 'ultra', 'master'];
