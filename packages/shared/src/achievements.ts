import { ACHIEVEMENT_REWARDS } from './config/balance';
import { PVP } from './game/arena';
import { GYMS, REGION_END, REGION_NAMES } from './pve/gyms';
import type { BallType } from './types/pokemon';

/**
 * Achievements: evaluated on the server from the player's stats.
 * Each one grants a title, the most prestigious also grant an animated ornament.
 */
export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'legendary';
export const TIER_LABEL: Record<AchievementTier, string> = {
  bronze: 'Bronze',
  silver: 'Argent',
  gold: 'Or',
  legendary: 'Légendaire',
};

/** Every ornament is unique: exactly one achievement grants it */
export const ORNAMENTS = {
  // Bronze
  pokeball: 'Poké Ball en orbite',
  wumpus: 'Wumpus, la mascotte de Discord',
  // Silver
  stardust: 'Poussière d’étoile',
  bubbles: 'Bulles',
  petals: 'Pétales de cerisier',
  wind: 'Bourrasque',
  hearts: 'Cœurs',
  // Gold
  aurora: 'Aurore boréale',
  globe: 'Planète en orbite',
  comet: 'Comète',
  fireworks: 'Feu d’artifice',
  halo: 'Halo divin',
  psywaves: 'Ondes psychiques',
  'fusion-core': 'Noyau de fusion',
  lightning: 'Éclairs',
  neon: 'Néon électrique',
  crown: 'Couronne royale',
  laurels: 'Lauriers d’or',
  vortex: 'Tourbillon',
  'dragon-wings': 'Ailes de dragon',
  // Legendary
  galaxy: 'Galaxie',
  rainbow: 'Arc-en-ciel prismatique',
  'angel-wings': 'Ailes célestes',
  eclipse: 'Éclipse',
  'cosmic-crown': 'Couronne cosmique',
  meteor: 'Pluie de météores',
  'shiny-aura': 'Aura chromatique',
  masterball: 'Aura Master Ball',
  beyond: 'Au-delà du Pilier',
  'tower-pillar': 'Pilier en flammes',
  'tower-crown': 'Couronne du Pilier',
  'tower-storm': 'Plafond brisé',
  'tower-nebula': 'Bouclier des cimes',
  'tower-volcano': 'Mur en miettes',
  'tower-sky': 'Escalier sans fin',
  'tower-pillars': 'Flèche de légende',
  'arena-ball': 'Sceau Poké Ball',
  'arena-silver': 'Sceau Super Ball',
  'arena-gold': 'Lancer Hyper Ball',
  'arena-master': 'Anneaux de capture',
  'arena-legend': 'Lauriers du champion',
  'shooting-star': 'Étoile filante',
  constellation: 'Constellation chromatique',
  prism: 'Prisme chromatique',
  'chroma-crown': 'Couronne de tous les éclats',
  runes: 'Runes anciennes',
  // Regional Leagues (Johto … Paldea)
  // Hard mode: one seal per region, and one for all of them
  'hard-kanto': 'Sceau Hard de Kanto',
  'hard-johto': 'Sceau Hard de Johto',
  'hard-hoenn': 'Sceau Hard de Hoenn',
  'hard-sinnoh': 'Sceau Hard de Sinnoh',
  'hard-unys': 'Sceau Hard d’Unys',
  'hard-kalos': 'Sceau Hard de Kalos',
  'hard-alola': 'Sceau Hard d’Alola',
  'hard-galar': 'Sceau Hard de Galar',
  'hard-paldea': 'Sceau Hard de Paldea',
  'hard-all': 'Couronne du Hard',
  // Extreme mode: one seal per region, and one for all of them
  'extreme-kanto': 'Sceau Extrême de Kanto',
  'extreme-johto': 'Sceau Extrême de Johto',
  'extreme-hoenn': 'Sceau Extrême de Hoenn',
  'extreme-sinnoh': 'Sceau Extrême de Sinnoh',
  'extreme-unys': 'Sceau Extrême d’Unys',
  'extreme-kalos': 'Sceau Extrême de Kalos',
  'extreme-alola': 'Sceau Extrême d’Alola',
  'extreme-galar': 'Sceau Extrême de Galar',
  'extreme-paldea': 'Sceau Extrême de Paldea',
  'extreme-all': 'Couronne de l’Extrême',
  // Awakening
  'extreme-first': 'Marque de l’Extrême',
  'awakening-1': 'Étincelle d’éveil',
  'awakening-2': 'Lien d’éveil',
  'awakening-3': 'Cristal d’éveil',
  'awakening-4': 'Énergie du Nord',
  'awakening-5': 'Éveil ultime',
  'awakening-pack': 'Meute éveillée',
  'awakening-team': 'Meute de légende',
  'league-johto': 'Cloches de Johto',
  'league-hoenn': 'Marées de Hoenn',
  'league-sinnoh': 'Neiges de Sinnoh',
  'league-unys': 'Foudre d’Unys',
  'league-kalos': 'Roses de Kalos',
  'league-alola': 'Soleil d’Alola',
  'league-galar': 'Flammes de Galar',
  'league-paldea': 'Éclats de Paldea',
  // Legendary groups
  'legend-birds': 'Ailes du Trio',
  'legend-beasts': 'Flammes des Bêtes',
  'legend-golems': 'Sceaux anciens',
  'legend-eon': 'Duo d’Éon',
  'legend-weather': 'Colère du climat',
  'legend-lakes': 'Reflets des Lacs',
  'legend-creation': 'Fil du Temps',
  'legend-justice': 'Épées de justice',
  'legend-truth': 'Vérité et Idéal',
  'legend-tapus': 'Esprits d’Alola',
  'legend-genetic': 'Hélice génétique',
  'legend-sunmoon': 'Soleil et Lune',
  'legend-swordshield': 'Épée et Bouclier',
  'legend-paradox': 'Énergie paradoxe',
  'legend-guardians': 'Souffle du Ciel',
  'legend-kalos': 'Équilibre de Kalos',
  'legend-forces': 'Tempête des Forces',
  'legend-sinnoh': 'Forges de Sinnoh',
  'legend-dreams': 'Rêves et cauchemars',
  'legend-sea': 'Perle des mers',
  'legend-wishes': 'Vœux étoilés',
  'legend-origin': 'Roue de la Création',
  'legend-musketeers': 'Lames des Mousquetaires',
  'legend-unova-myth': 'Victoire d’Unys',
  'legend-kalos-myth': 'Joyau de Kalos',
  'legend-cosmic': 'Chrysalide cosmique',
  'legend-alola-myth': 'Âme d’Alola',
  'legend-synthetic': 'Masque de chimère',
  'legend-meltan': 'Écrou d’acier',
  'legend-galar-saviors': 'Veille de Galar',
  'legend-regis': 'Code des Régis',
  'legend-crown': 'Cavalcade de la Couronne',
  'legend-ruin': 'Sceaux de Ruine',
  'legend-loyal': 'Pacte fidèle',
  'legend-paldea-secrets': 'Masque de Paldea',
} as const;
export type OrnamentId = keyof typeof ORNAMENTS;

/** The awakening titles show the rank they stand for as lit diamonds under the plaque (of 5): the rank, or 3 / 5 for the team ones */
export const AWAKENING_ORNAMENT_PIPS: Partial<Record<OrnamentId, number>> = {
  'awakening-1': 1,
  'awakening-2': 2,
  'awakening-3': 3,
  'awakening-4': 4,
  'awakening-5': 5,
  'awakening-pack': 3,
  'awakening-team': 5,
};

/** Particle families used by the title plaques */
export type OrnamentFx =
  | 'sparkle'
  | 'flame'
  | 'bubble'
  | 'rain'
  | 'orbit'
  | 'bolt'
  | 'petal'
  | 'heart'
  | 'note'
  | 'rune'
  | 'wave'
  | 'leaf'
  | 'star'
  | 'ember'
  | 'cloud'
  | 'wind';
/** Original vector emblems drawn for the title medallions (see ui/components/TitleEmblem.tsx) */
export const EMBLEMS = [
  'pokeball',
  'ball-poke',
  'ball-great',
  'ball-ultra',
  'ball-master',
  'ball-champion',
  'ex-kanto',
  'ex-johto',
  'ex-hoenn',
  'ex-sinnoh',
  'ex-unys',
  'ex-kalos',
  'ex-alola',
  'ex-galar',
  'ex-paldea',
  'leaf',
  'clover',
  'mountain',
  'heart',
  'book',
  'globe',
  'sparkle',
  'feather',
  'eye',
  'fusion',
  'chevrons',
  'swords',
  'shield',
  'crown',
  'trophy',
  'tower',
  'dex',
  'gem',
  'burst',
  'pantheon',
  'crystal',
  'compass',
  'wingcrown',
  'towerbolt',
  'wumpus',
  'shootingstar',
  'constellation',
  'prism',
  'skull',
  'skullcrown',
  'whirl',
  'volcano',
  'crescent',
  'pearl',
  'wishstar',
  'plate',
  'rapier',
  'victory',
  'ring',
  'sunmoon',
  'hibiscus',
  'visor',
  'nut',
  'shieldsword',
  'braille',
  'horseshoe',
  'pillars',
  'paw',
  'mask',
  'nebula',
  'skyrainbow',
  'chosen',
  'justice',
  'storm',
  'eternamax',
  'paradox',
  'dna',
  'beasts',
  'pokedex',
  // Awakening: one drawing for each rank, then the team ones
  // The Tower's late floors
  'ceilingbreak',
  'peakshield',
  'wallbreak',
  'stairway',
  'spire',
  'awaken-spark',
  'awaken-link',
  'awaken-crystal',
  'awaken-aurora',
  'awaken-sun',
  'awaken-pack',
  'awaken-legend',
] as const;
export type EmblemId = (typeof EMBLEMS)[number];

/** Side ornaments drawn for the plaques (see ui/components/TitleFlourish.tsx) */
export const FLOURISHES = [
  'codex',
  'feathers',
  'blades',
  'horns',
  'scroll',
  'laurel',
  'arcs',
  'bolts',
  'waves',
  'aurora',
  // The Arena's own
  'dash',
  'rise',
  // Extreme mode's own
  'psytail',
  'phoenix',
  'tide',
  'gears',
  'duality',
  'antlers',
  'sunmoon',
  'crossed',
  'geode',
  'greatwings',
  // Hard mode's own
  'claws',
  'torches',
  'fangs',
  'chains',
  'batwing',
  'thorns',
  'bull',
  'scythes',
  'bones',
  'demon',
  'throw',
  'capture',
  'triumph',
  // The Tower's late floors
  'shards',
  'pennants',
  'rubble',
  'ropes',
  'rays',
] as const;
export type FlourishId = (typeof FLOURISHES)[number];

/**
 * Extreme mode: each region has its own emblem (what its legends are known for), side pieces and particles, in the
 * colours of its Hard title (the Master keeps the mode's violet)
 */
const EXTREME_STYLES = Object.fromEntries(
  (
    [
      ['kanto', '#f87171', '#7f1d1d', 'orbit', 'psytail'],
      ['johto', '#fbbf24', '#78350f', 'ember', 'phoenix'],
      ['hoenn', '#fb923c', '#7c2d12', 'wave', 'tide'],
      ['sinnoh', '#cbd5e1', '#1e293b', 'star', 'gears'],
      ['unys', '#f1f5f9', '#0f172a', 'bolt', 'duality'],
      ['kalos', '#f472b6', '#831843', 'petal', 'antlers'],
      ['alola', '#fdba74', '#9a3412', 'sparkle', 'sunmoon'],
      ['galar', '#c084fc', '#3b0764', 'flame', 'crossed'],
      ['paldea', '#a3e635', '#365314', 'rune', 'geode'],
    ] as const
  ).map(([key, c1, c2, fx, flourish]) => [
    `extreme-${key}`,
    {
      glyph: `emblem:ex-${key}`,
      emblem: `ex-${key}`,
      flourish,
      c1,
      c2,
      fx,
    } satisfies OrnamentStyle,
  ]),
) as Record<
  | 'extreme-kanto'
  | 'extreme-johto'
  | 'extreme-hoenn'
  | 'extreme-sinnoh'
  | 'extreme-unys'
  | 'extreme-kalos'
  | 'extreme-alola'
  | 'extreme-galar'
  | 'extreme-paldea',
  OrnamentStyle
>;

export interface OrnamentStyle {
  /** Symbol drawn in the medallion above the plaque (or "item:<slug>" for an official item sprite) */
  glyph: string;
  /** Original emblem drawn in the medallion above the plaque */
  emblem: EmblemId;
  /** Ornate side decoration of the plaque (Gold and above) */
  flourish: FlourishId | null;
  /** Main / secondary colours */
  c1: string;
  c2: string;
  fx: OrnamentFx;
}
/** Look of each title: its own emblem + palette + particle family */
export const ORNAMENT_STYLE: Record<OrnamentId, OrnamentStyle> = {
  wumpus: { glyph: '☻', emblem: 'wumpus', flourish: null, c1: '#a5b4fc', c2: '#5865f2', fx: 'bubble' },
  pokeball: {
    glyph: 'item:poke-ball',
    emblem: 'pokeball',
    flourish: null,
    c1: '#f87171',
    c2: '#b91c1c',
    fx: 'orbit',
  },
  petals: { glyph: '✿', emblem: 'leaf', flourish: null, c1: '#fbcfe8', c2: '#ec4899', fx: 'leaf' },
  stardust: { glyph: '★', emblem: 'clover', flourish: null, c1: '#fde047', c2: '#a16207', fx: 'rain' },
  bubbles: { glyph: '○', emblem: 'pokeball', flourish: null, c1: '#bae6fd', c2: '#0ea5e9', fx: 'bubble' },
  wind: { glyph: '≋', emblem: 'mountain', flourish: null, c1: '#e0f2fe', c2: '#38bdf8', fx: 'wind' },
  hearts: { glyph: '♥', emblem: 'heart', flourish: null, c1: '#fda4af', c2: '#e11d48', fx: 'heart' },
  aurora: { glyph: '❖', emblem: 'book', flourish: 'waves', c1: '#5eead4', c2: '#8b5cf6', fx: 'wave' },
  globe: { glyph: '⊕', emblem: 'globe', flourish: 'arcs', c1: '#93c5fd', c2: '#1d4ed8', fx: 'orbit' },
  comet: { glyph: '☄', emblem: 'sparkle', flourish: 'bolts', c1: '#fef08a', c2: '#f59e0b', fx: 'orbit' },
  fireworks: {
    glyph: '✺',
    emblem: 'sparkle',
    flourish: 'scroll',
    c1: '#fde047',
    c2: '#92400e',
    fx: 'sparkle',
  },
  halo: {
    glyph: 'emblem:chosen',
    emblem: 'chosen',
    flourish: 'laurel',
    c1: '#fef9c3',
    c2: '#eab308',
    fx: 'star',
  },
  psywaves: { glyph: '☯', emblem: 'eye', flourish: 'scroll', c1: '#f0abfc', c2: '#a21caf', fx: 'wave' },
  'fusion-core': {
    glyph: '⚛',
    emblem: 'fusion',
    flourish: 'feathers',
    c1: '#fde68a',
    c2: '#6d28d9',
    fx: 'orbit',
  },
  lightning: { glyph: '⚡', emblem: 'chevrons', flourish: 'bolts', c1: '#fde047', c2: '#2563eb', fx: 'bolt' },
  'dragon-wings': {
    glyph: '⚔',
    emblem: 'swords',
    flourish: 'blades',
    c1: '#fca5a5',
    c2: '#7f1d1d',
    fx: 'flame',
  },
  neon: { glyph: '◈', emblem: 'shield', flourish: 'arcs', c1: '#67e8f9', c2: '#c026d3', fx: 'bolt' },
  crown: { glyph: '♛', emblem: 'crown', flourish: 'laurel', c1: '#fde047', c2: '#b45309', fx: 'sparkle' },
  laurels: { glyph: '❧', emblem: 'trophy', flourish: 'scroll', c1: '#fde68a', c2: '#ca8a04', fx: 'leaf' },
  vortex: { glyph: '֍', emblem: 'tower', flourish: 'waves', c1: '#c4b5fd', c2: '#6d28d9', fx: 'orbit' },
  galaxy: {
    glyph: 'emblem:pokedex',
    emblem: 'pokedex',
    flourish: 'codex',
    c1: '#67e8f9',
    c2: '#6d28d9',
    fx: 'star',
  },
  'shiny-aura': {
    glyph: '✦',
    emblem: 'gem',
    flourish: 'feathers',
    c1: '#fff7a8',
    c2: '#facc15',
    fx: 'sparkle',
  },
  rainbow: { glyph: '☀', emblem: 'burst', flourish: 'laurel', c1: '#f9a8d4', c2: '#3b82f6', fx: 'sparkle' },
  'shooting-star': {
    glyph: 'emblem:shootingstar',
    emblem: 'shootingstar',
    flourish: 'arcs',
    c1: '#fef9c3',
    c2: '#eab308',
    fx: 'star',
  },
  constellation: {
    glyph: 'emblem:constellation',
    emblem: 'constellation',
    flourish: 'feathers',
    c1: '#bfdbfe',
    c2: '#4f46e5',
    fx: 'star',
  },
  prism: {
    glyph: 'emblem:prism',
    emblem: 'prism',
    flourish: 'laurel',
    c1: '#a5f3fc',
    c2: '#c026d3',
    fx: 'sparkle',
  },
  'chroma-crown': {
    glyph: '♛',
    emblem: 'wingcrown',
    flourish: 'horns',
    c1: '#fde68a',
    c2: '#db2777',
    fx: 'sparkle',
  },
  beyond: { glyph: '☄', emblem: 'towerbolt', flourish: 'bolts', c1: '#e0e7ff', c2: '#6366f1', fx: 'cloud' },
  'tower-pillar': {
    glyph: 'emblem:towerbolt',
    emblem: 'towerbolt',
    flourish: 'blades',
    c1: '#fda4af',
    c2: '#7f1d1d',
    fx: 'ember',
  },
  'tower-crown': {
    glyph: 'emblem:wingcrown',
    emblem: 'wingcrown',
    flourish: 'horns',
    c1: '#fef08a',
    c2: '#6d28d9',
    fx: 'star',
  },
  'tower-storm': {
    glyph: 'emblem:ceilingbreak',
    emblem: 'ceilingbreak',
    flourish: 'shards',
    c1: '#bae6fd',
    c2: '#1e3a8a',
    fx: 'bolt',
  },
  'tower-nebula': {
    glyph: 'emblem:peakshield',
    emblem: 'peakshield',
    flourish: 'pennants',
    c1: '#f5d0fe',
    c2: '#4c1d95',
    fx: 'star',
  },
  'tower-volcano': {
    glyph: 'emblem:wallbreak',
    emblem: 'wallbreak',
    flourish: 'rubble',
    c1: '#fed7aa',
    c2: '#991b1b',
    fx: 'ember',
  },
  'tower-sky': {
    glyph: 'emblem:stairway',
    emblem: 'stairway',
    flourish: 'ropes',
    c1: '#e0f2fe',
    c2: '#0e7490',
    fx: 'cloud',
  },
  'tower-pillars': {
    glyph: 'emblem:spire',
    emblem: 'spire',
    flourish: 'rays',
    c1: '#fef3c7',
    c2: '#a16207',
    fx: 'rune',
  },
  'arena-ball': {
    glyph: 'emblem:ball-poke',
    emblem: 'ball-poke',
    flourish: 'dash',
    c1: '#e8a468',
    c2: '#7c3f12',
    fx: 'sparkle',
  },
  'arena-silver': {
    glyph: 'emblem:ball-great',
    emblem: 'ball-great',
    flourish: 'rise',
    c1: '#e2e8f0',
    c2: '#475569',
    fx: 'sparkle',
  },
  'arena-gold': {
    glyph: 'emblem:ball-ultra',
    emblem: 'ball-ultra',
    flourish: 'throw',
    c1: '#fde047',
    c2: '#854d0e',
    fx: 'sparkle',
  },
  'arena-master': {
    glyph: 'emblem:ball-master',
    emblem: 'ball-master',
    flourish: 'capture',
    c1: '#d8b4fe',
    c2: '#6b21a8',
    fx: 'sparkle',
  },
  'arena-legend': {
    glyph: 'emblem:ball-champion',
    emblem: 'ball-champion',
    flourish: 'triumph',
    c1: '#fcd34d',
    c2: '#9f1239',
    fx: 'sparkle',
  },
  masterball: { glyph: 'Ⓜ', emblem: 'burst', flourish: 'horns', c1: '#f0abfc', c2: '#7e22ce', fx: 'sparkle' },
  'angel-wings': {
    glyph: '✝',
    emblem: 'pantheon',
    flourish: 'feathers',
    c1: '#f8fafc',
    c2: '#7dd3fc',
    fx: 'star',
  },
  runes: { glyph: 'ᛟ', emblem: 'crystal', flourish: 'scroll', c1: '#67e8f9', c2: '#0e7490', fx: 'rune' },
  eclipse: { glyph: '☾', emblem: 'compass', flourish: 'horns', c1: '#fdba74', c2: '#431407', fx: 'ember' },
  'cosmic-crown': {
    glyph: '♚',
    emblem: 'wingcrown',
    flourish: 'feathers',
    c1: '#e879f9',
    c2: '#4f46e5',
    fx: 'orbit',
  },
  meteor: { glyph: '☄', emblem: 'towerbolt', flourish: 'blades', c1: '#fde68a', c2: '#ea580c', fx: 'rain' },
  'hard-kanto': {
    glyph: 'emblem:ex-kanto',
    emblem: 'ex-kanto',
    flourish: 'claws',
    c1: '#f87171',
    c2: '#7f1d1d',
    fx: 'ember',
  },
  'hard-johto': {
    glyph: 'emblem:ex-johto',
    emblem: 'ex-johto',
    flourish: 'torches',
    c1: '#fbbf24',
    c2: '#78350f',
    fx: 'ember',
  },
  'hard-hoenn': {
    glyph: 'emblem:ex-hoenn',
    emblem: 'ex-hoenn',
    flourish: 'fangs',
    c1: '#fb923c',
    c2: '#7c2d12',
    fx: 'ember',
  },
  'hard-sinnoh': {
    glyph: 'emblem:ex-sinnoh',
    emblem: 'ex-sinnoh',
    flourish: 'chains',
    c1: '#cbd5e1',
    c2: '#1e293b',
    fx: 'ember',
  },
  'hard-unys': {
    glyph: 'emblem:ex-unys',
    emblem: 'ex-unys',
    flourish: 'batwing',
    c1: '#f1f5f9',
    c2: '#0f172a',
    fx: 'ember',
  },
  'hard-kalos': {
    glyph: 'emblem:ex-kalos',
    emblem: 'ex-kalos',
    flourish: 'thorns',
    c1: '#f472b6',
    c2: '#831843',
    fx: 'ember',
  },
  'hard-alola': {
    glyph: 'emblem:ex-alola',
    emblem: 'ex-alola',
    flourish: 'bull',
    c1: '#fdba74',
    c2: '#9a3412',
    fx: 'ember',
  },
  'hard-galar': {
    glyph: 'emblem:ex-galar',
    emblem: 'ex-galar',
    flourish: 'scythes',
    c1: '#c084fc',
    c2: '#3b0764',
    fx: 'ember',
  },
  'hard-paldea': {
    glyph: 'emblem:ex-paldea',
    emblem: 'ex-paldea',
    flourish: 'bones',
    c1: '#a3e635',
    c2: '#365314',
    fx: 'ember',
  },
  'hard-all': {
    glyph: 'emblem:skull',
    emblem: 'skull',
    flourish: 'demon',
    c1: '#fecaca',
    c2: '#7f1d1d',
    fx: 'ember',
  },
  // Extreme mode: the crowned skull in purple, each region with its own shade and particles
  ...EXTREME_STYLES,
  'extreme-all': {
    glyph: 'emblem:skullcrown',
    emblem: 'skullcrown',
    flourish: 'greatwings',
    c1: '#e9d5ff',
    c2: '#6b21a8',
    fx: 'star',
  },
  // Awakening: the colours of the awakening gauge (cyan to violet)
  'extreme-first': {
    glyph: 'emblem:skullcrown',
    emblem: 'skullcrown',
    flourish: 'blades',
    c1: '#e9d5ff',
    c2: '#6b21a8',
    fx: 'ember',
  },
  'awakening-1': {
    glyph: 'emblem:awaken-spark',
    emblem: 'awaken-spark',
    flourish: 'aurora',
    c1: '#99f6e4',
    c2: '#0f766e',
    fx: 'sparkle',
  },

  'awakening-2': {
    glyph: 'emblem:awaken-link',
    emblem: 'awaken-link',
    flourish: 'aurora',
    c1: '#7dd3fc',
    c2: '#1d4ed8',
    fx: 'orbit',
  },

  'awakening-3': {
    glyph: 'emblem:awaken-crystal',
    emblem: 'awaken-crystal',
    flourish: 'aurora',
    c1: '#a5b4fc',
    c2: '#4338ca',
    fx: 'star',
  },

  'awakening-4': {
    glyph: 'emblem:awaken-aurora',
    emblem: 'awaken-aurora',
    flourish: 'aurora',
    c1: '#5eead4',
    c2: '#7c3aed',
    fx: 'wind',
  },

  'awakening-5': {
    glyph: 'emblem:awaken-sun',
    emblem: 'awaken-sun',
    flourish: 'aurora',
    c1: '#fde68a',
    c2: '#7c3aed',
    fx: 'sparkle',
  },

  'awakening-pack': {
    glyph: 'emblem:awaken-pack',
    emblem: 'awaken-pack',
    flourish: 'aurora',
    c1: '#67e8f9',
    c2: '#6d28d9',
    fx: 'rune',
  },

  'awakening-team': {
    glyph: 'emblem:awaken-legend',
    emblem: 'awaken-legend',
    flourish: 'aurora',
    c1: '#fef3c7',
    c2: '#6d28d9',
    fx: 'star',
  },

  'league-johto': {
    glyph: '✧',
    emblem: 'feather',
    flourish: 'scroll',
    c1: '#fde68a',
    c2: '#78716c',
    fx: 'sparkle',
  },
  'league-hoenn': {
    glyph: '≈',
    emblem: 'globe',
    flourish: 'waves',
    c1: '#38bdf8',
    c2: '#b91c1c',
    fx: 'wave',
  },
  'league-sinnoh': {
    glyph: '❄',
    emblem: 'crystal',
    flourish: 'arcs',
    c1: '#c7d2fe',
    c2: '#4f46e5',
    fx: 'star',
  },
  'league-unys': {
    glyph: '◐',
    emblem: 'chevrons',
    flourish: 'blades',
    c1: '#e5e7eb',
    c2: '#111827',
    fx: 'bolt',
  },
  'league-kalos': {
    glyph: '⚜',
    emblem: 'sparkle',
    flourish: 'laurel',
    c1: '#fbcfe8',
    c2: '#be185d',
    fx: 'petal',
  },
  'league-alola': {
    glyph: '☀',
    emblem: 'burst',
    flourish: 'feathers',
    c1: '#fdba74',
    c2: '#0e7490',
    fx: 'leaf',
  },
  'league-galar': {
    glyph: '♛',
    emblem: 'crown',
    flourish: 'horns',
    c1: '#f472b6',
    c2: '#4338ca',
    fx: 'flame',
  },
  'league-paldea': {
    glyph: '✪',
    emblem: 'compass',
    flourish: 'bolts',
    c1: '#fb923c',
    c2: '#7c3aed',
    fx: 'orbit',
  },
  'legend-birds': {
    glyph: '✦',
    emblem: 'feather',
    flourish: 'feathers',
    c1: '#bae6fd',
    c2: '#7c2d12',
    fx: 'wind',
  },
  'legend-beasts': {
    glyph: 'emblem:beasts',
    emblem: 'beasts',
    flourish: 'horns',
    c1: '#fcd34d',
    c2: '#7f1d1d',
    fx: 'ember',
  },
  'legend-golems': {
    glyph: '◆',
    emblem: 'shield',
    flourish: 'blades',
    c1: '#d6d3d1',
    c2: '#44403c',
    fx: 'rune',
  },
  'legend-eon': { glyph: '♡', emblem: 'heart', flourish: 'arcs', c1: '#fca5a5', c2: '#1d4ed8', fx: 'heart' },
  'legend-weather': {
    glyph: 'emblem:storm',
    emblem: 'storm',
    flourish: 'bolts',
    c1: '#34d399',
    c2: '#991b1b',
    fx: 'bolt',
  },
  'legend-lakes': {
    glyph: '◎',
    emblem: 'gem',
    flourish: 'waves',
    c1: '#c4b5fd',
    c2: '#0e7490',
    fx: 'bubble',
  },
  'legend-creation': {
    glyph: '⌛',
    emblem: 'compass',
    flourish: 'scroll',
    c1: '#a5b4fc',
    c2: '#4c1d95',
    fx: 'orbit',
  },
  'legend-justice': {
    glyph: 'emblem:justice',
    emblem: 'justice',
    flourish: 'blades',
    c1: '#93c5fd',
    c2: '#166534',
    fx: 'sparkle',
  },
  'legend-truth': {
    glyph: '☯',
    emblem: 'chevrons',
    flourish: 'bolts',
    c1: '#f8fafc',
    c2: '#1e293b',
    fx: 'bolt',
  },
  'legend-tapus': {
    glyph: '✿',
    emblem: 'leaf',
    flourish: 'laurel',
    c1: '#fde68a',
    c2: '#0f766e',
    fx: 'leaf',
  },
  'legend-genetic': {
    glyph: 'emblem:dna',
    emblem: 'dna',
    flourish: 'arcs',
    c1: '#f0abfc',
    c2: '#581c87',
    fx: 'wave',
  },
  'legend-sunmoon': {
    glyph: 'emblem:sunmoon',
    emblem: 'sunmoon',
    flourish: 'feathers',
    c1: '#fde047',
    c2: '#3730a3',
    fx: 'star',
  },
  'legend-swordshield': {
    glyph: 'emblem:shieldsword',
    emblem: 'shieldsword',
    flourish: 'horns',
    c1: '#7dd3fc',
    c2: '#9f1239',
    fx: 'flame',
  },
  'legend-paradox': {
    glyph: 'emblem:paradox',
    emblem: 'paradox',
    flourish: 'scroll',
    c1: '#fb923c',
    c2: '#6d28d9',
    fx: 'orbit',
  },
  'legend-guardians': {
    glyph: 'emblem:skyrainbow',
    emblem: 'skyrainbow',
    flourish: 'feathers',
    c1: '#e0f2fe',
    c2: '#b45309',
    fx: 'cloud',
  },
  'legend-kalos': {
    glyph: '❖',
    emblem: 'trophy',
    flourish: 'laurel',
    c1: '#86efac',
    c2: '#7f1d1d',
    fx: 'petal',
  },
  'legend-forces': {
    glyph: 'emblem:whirl',
    emblem: 'whirl',
    flourish: 'bolts',
    c1: '#86efac',
    c2: '#7c3aed',
    fx: 'wind',
  },
  'legend-sinnoh': {
    glyph: 'emblem:volcano',
    emblem: 'volcano',
    flourish: 'blades',
    c1: '#fdba74',
    c2: '#57534e',
    fx: 'ember',
  },
  'legend-dreams': {
    glyph: 'emblem:crescent',
    emblem: 'crescent',
    flourish: 'horns',
    c1: '#c4b5fd',
    c2: '#111827',
    fx: 'cloud',
  },
  'legend-sea': {
    glyph: 'emblem:pearl',
    emblem: 'pearl',
    flourish: 'waves',
    c1: '#a5f3fc',
    c2: '#0369a1',
    fx: 'bubble',
  },
  'legend-wishes': {
    glyph: 'emblem:wishstar',
    emblem: 'wishstar',
    flourish: 'arcs',
    c1: '#fde68a',
    c2: '#4f46e5',
    fx: 'star',
  },
  'legend-origin': {
    glyph: 'emblem:plate',
    emblem: 'plate',
    flourish: 'laurel',
    c1: '#fef3c7',
    c2: '#b45309',
    fx: 'star',
  },
  'legend-musketeers': {
    glyph: 'emblem:rapier',
    emblem: 'rapier',
    flourish: 'blades',
    c1: '#93c5fd',
    c2: '#1e3a8a',
    fx: 'sparkle',
  },
  'legend-unova-myth': {
    glyph: 'emblem:victory',
    emblem: 'victory',
    flourish: 'laurel',
    c1: '#fdba74',
    c2: '#0f766e',
    fx: 'note',
  },
  'legend-kalos-myth': {
    glyph: 'emblem:ring',
    emblem: 'ring',
    flourish: 'scroll',
    c1: '#f9a8d4',
    c2: '#7c2d12',
    fx: 'sparkle',
  },
  'legend-cosmic': {
    glyph: 'emblem:nebula',
    emblem: 'nebula',
    flourish: 'feathers',
    c1: '#c4b5fd',
    c2: '#1e1b4b',
    fx: 'orbit',
  },
  'legend-alola-myth': {
    glyph: 'emblem:hibiscus',
    emblem: 'hibiscus',
    flourish: 'bolts',
    c1: '#fde047',
    c2: '#7e22ce',
    fx: 'bolt',
  },
  'legend-synthetic': {
    glyph: 'emblem:visor',
    emblem: 'visor',
    flourish: 'arcs',
    c1: '#d1d5db',
    c2: '#374151',
    fx: 'rune',
  },
  'legend-meltan': {
    glyph: 'emblem:nut',
    emblem: 'nut',
    flourish: 'blades',
    c1: '#fcd34d',
    c2: '#78716c',
    fx: 'orbit',
  },
  'legend-galar-saviors': {
    glyph: 'emblem:eternamax',
    emblem: 'eternamax',
    flourish: 'horns',
    c1: '#fda4af',
    c2: '#6d28d9',
    fx: 'ember',
  },
  'legend-regis': {
    glyph: 'emblem:braille',
    emblem: 'braille',
    flourish: 'scroll',
    c1: '#e7e5e4',
    c2: '#065f46',
    fx: 'rune',
  },
  'legend-crown': {
    glyph: 'emblem:horseshoe',
    emblem: 'horseshoe',
    flourish: 'horns',
    c1: '#bae6fd',
    c2: '#6b21a8',
    fx: 'cloud',
  },
  'legend-ruin': {
    glyph: 'emblem:pillars',
    emblem: 'pillars',
    flourish: 'blades',
    c1: '#fca5a5',
    c2: '#450a0a',
    fx: 'ember',
  },
  'legend-loyal': {
    glyph: 'emblem:paw',
    emblem: 'paw',
    flourish: 'laurel',
    c1: '#86efac',
    c2: '#9d174d',
    fx: 'leaf',
  },
  'legend-paldea-secrets': {
    glyph: 'emblem:mask',
    emblem: 'mask',
    flourish: 'arcs',
    c1: '#fde68a',
    c2: '#0f766e',
    fx: 'petal',
  },
};

export interface AchievementReward {
  pokedollars: number;
  balls: Partial<Record<BallType, number>>;
  /** Arena PvP tokens (only the Arena's season rewards pay some) */
  tokens?: number;
}
/** Money / Balls paid when the achievement unlocks (may be empty: some achievements only grant a title) */
export const rewardOf = (a: { id: string }): AchievementReward => ({
  pokedollars: ACHIEVEMENT_REWARDS[a.id]?.pokedollars ?? 0,
  balls: ACHIEVEMENT_REWARDS[a.id]?.balls ?? {},
});
export const hasReward = (a: { id: string }) => {
  const r = rewardOf(a);
  return r.pokedollars > 0 || Object.values(r.balls).some((q) => !!q);
};

/** Values the server computes for each player */
export interface AchievementStats {
  pokedex: number;
  regionsDone: number;
  shinyDex: number;
  shinyCharm: boolean;
  totalOpened: number;
  legendaryCaught: number;
  mythicalCaught: number;
  maxStars: number;
  maxLevel: number;
  battlesWon: number;
  badges: number;
  /** Hard Arenas beaten */
  hardBadges: number;
  /** Extreme Arenas beaten */
  extremeBadges: number;
  /** The highest awakening rank of a Pokémon of the player (0 to 5) */
  awakening: number;
  /** How many Pokémon are awakened (rank 1 or more), and how many are at the last rank */
  awakened: number;
  awakenedMax: number;
  tower: number;
  /** PvP Arena: the best week's points, and whether the player was first of the last week */
  arenaBest: number;
  arenaChampion: number;
  chatMessages: number;
  /** The account was created through Discord (not a development login) */
  discordLinked: boolean;
  /** How many species of each Legendary group the player has caught (see LEGEND_GROUPS) */
  groups: Record<string, number>;
}

export type AchievementStat = Exclude<keyof AchievementStats, 'groups'> | `group:${string}`;

export type AchievementCategory =
  | 'Pokédex'
  | 'Chromatiques'
  | 'Balls'
  | 'Légendes'
  | 'Fusion'
  | 'Éveil'
  | 'Combat'
  | 'Tour de Combat'
  | 'PvP'
  | 'Social';

export interface Achievement {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
  tier: AchievementTier;
  /** Title unlocked (some achievements only pay money / Balls) */
  title?: string;
  /** Ball sprite shown inside the title (Ball-opening titles: the harder, the better the Ball) */
  ball?: BallType;
  /** The 5 hardest achievements: their title gets the most elaborate plaque */
  elite?: boolean;
  /** Ornament unlocked (optional) */
  ornament?: OrnamentId;
  /** Progress: current value and target */
  stat: AchievementStat;
  target: number;
}

/** Legendary groups: each one gives a title only (no Pokédollars, no Balls), for catching every species of the group */
export const LEGEND_GROUPS: { id: string; title: string; description: string; species: number[] }[] = [
  {
    id: 'birds',
    title: 'Maître des Oiseaux',
    description: 'Capturer Artikodin, Électhor et Sulfura',
    species: [144, 145, 146],
  },
  {
    id: 'beasts',
    title: 'Gardien des Bêtes',
    description: 'Capturer Raikou, Entei et Suicune',
    species: [243, 244, 245],
  },
  {
    id: 'golems',
    title: 'Briseur de Sceaux',
    description: 'Capturer Regirock, Regice et Registeel',
    species: [377, 378, 379],
  },
  { id: 'eon', title: 'Compagnon d’Éon', description: 'Capturer Latias et Latios', species: [380, 381] },
  {
    id: 'weather',
    title: 'Maître du Climat',
    description: 'Capturer Kyogre, Groudon et Rayquaza',
    species: [382, 383, 384],
  },
  {
    id: 'lakes',
    title: 'Esprit des Lacs',
    description: 'Capturer Créhelf, Créfollet et Créfadet',
    species: [480, 481, 482],
  },
  {
    id: 'creation',
    title: 'Maître du Temps',
    description: 'Capturer Dialga, Palkia et Giratina',
    species: [483, 484, 487],
  },
  {
    id: 'justice',
    title: 'Chevalier de la Justice',
    description: 'Capturer Cobaltium, Terrakium et Viridium',
    species: [638, 639, 640],
  },
  {
    id: 'truth',
    title: 'Héros d’Unys',
    description: 'Capturer Reshiram, Zekrom et Kyurem',
    species: [643, 644, 646],
  },
  {
    id: 'tapus',
    title: 'Esprit d’Alola',
    description: 'Capturer les quatre Tokorico, Tokopiyon, Tokotoro et Tokopisco',
    species: [785, 786, 787, 788],
  },
  { id: 'genetic', title: 'Prodige Génétique', description: 'Capturer Mewtwo et Mew', species: [150, 151] },
  { id: 'sunmoon', title: 'Soleil et Lune', description: 'Capturer Solgaleo et Lunala', species: [791, 792] },
  {
    id: 'swordshield',
    title: 'Héros de Galar',
    description: 'Capturer Zacian et Zamazenta',
    species: [888, 889],
  },
  {
    id: 'paradox',
    title: 'Légende de Paldea',
    description: 'Capturer Koraidon et Miraidon',
    species: [1007, 1008],
  },
  { id: 'guardians', title: 'Gardien du Ciel', description: 'Capturer Lugia et Ho-Oh', species: [249, 250] },
  {
    id: 'kalos',
    title: 'Équilibre de Kalos',
    description: 'Capturer Xerneas, Yveltal et Zygarde',
    species: [716, 717, 718],
  },
  {
    id: 'forces',
    title: 'Maître des Forces',
    description: 'Capturer Boréas, Fulguris, Démétéros et Amovénus',
    species: [641, 642, 645, 905],
  },
  {
    id: 'sinnoh',
    title: 'Gardien de Sinnoh',
    description: 'Capturer Heatran, Regigigas et Cresselia',
    species: [485, 486, 488],
  },
  {
    id: 'dreams',
    title: 'Veilleur des Rêves',
    description: 'Capturer Darkrai et Cresselia',
    species: [491, 488],
  },
  {
    id: 'sea',
    title: 'Prince des Mers',
    description: 'Capturer Phione et Manaphy',
    species: [489, 490],
  },
  {
    id: 'wishes',
    title: 'Messager des Étoiles',
    description: 'Capturer Celebi, Jirachi et Deoxys',
    species: [251, 385, 386],
  },
  {
    id: 'origin',
    title: 'Élu d’Arceus',
    description: 'Capturer Arceus, Dialga, Palkia et Giratina',
    species: [493, 483, 484, 487],
  },
  {
    id: 'musketeers',
    title: 'Quatrième Mousquetaire',
    description: 'Capturer Cobaltium, Terrakium, Viridium et Keldeo',
    species: [638, 639, 640, 647],
  },
  {
    id: 'unova-myth',
    title: 'Mythes d’Unys',
    description: 'Capturer Victini, Keldeo, Meloetta et Genesect',
    species: [494, 647, 648, 649],
  },
  {
    id: 'kalos-myth',
    title: 'Mythes de Kalos',
    description: 'Capturer Diancie, Hoopa et Volcanion',
    species: [719, 720, 721],
  },
  {
    id: 'cosmic',
    title: 'Lignée Cosmique',
    description: 'Capturer Cosmog, Cosmovum, Solgaleo, Lunala et Necrozma',
    species: [789, 790, 791, 792, 800],
  },
  {
    id: 'alola-myth',
    title: 'Mythes d’Alola',
    description: 'Capturer Magearna, Marshadow et Zeraora',
    species: [801, 802, 807],
  },
  {
    id: 'synthetic',
    title: 'Chimère de Synthèse',
    description: 'Capturer Type:0 et Silvallié',
    species: [772, 773],
  },
  {
    id: 'meltan',
    title: 'Forgeron d’Acier',
    description: 'Capturer Meltan et Melmetal',
    species: [808, 809],
  },
  {
    id: 'galar-saviors',
    title: 'Sauveur de Galar',
    description: 'Capturer Zacian, Zamazenta et Éthernatos',
    species: [888, 889, 890],
  },
  {
    id: 'regis',
    title: 'Maître des Régis',
    description: 'Capturer Regirock, Regice, Registeel, Regieleki et Regidrago',
    species: [377, 378, 379, 894, 895],
  },
  {
    id: 'crown',
    title: 'Cavalier de la Couronne',
    description: 'Capturer Blizzeval, Spectreval et Sylveroy',
    species: [896, 897, 898],
  },
  {
    id: 'ruin',
    title: 'Fléau de Ruine',
    description: 'Capturer Chongjian, Baojian, Dinglu et Yuyu',
    species: [1001, 1002, 1003, 1004],
  },
  {
    id: 'loyal',
    title: 'Ami Fidèle',
    description: 'Capturer Félicanis, Fortusimia et Favianos',
    species: [1014, 1015, 1016],
  },
  {
    id: 'paldea-secrets',
    title: 'Secrets de Paldea',
    description: 'Capturer Ogerpon, Terapagos et Pêchaminus',
    species: [1017, 1024, 1025],
  },
];

const a = (x: Achievement) => x;

export const ACHIEVEMENTS: Achievement[] = [
  // Pokédex
  a({
    id: 'dex-10',
    name: 'Premiers pas',
    description: 'Capturer 10 espèces',
    category: 'Pokédex',
    tier: 'bronze',
    stat: 'pokedex',
    target: 10,
  }),
  a({
    id: 'dex-100',
    name: 'Collectionneur',
    description: 'Capturer 100 espèces',
    category: 'Pokédex',
    tier: 'silver',
    title: 'Collectionneur',
    ornament: 'pokeball',
    stat: 'pokedex',
    target: 100,
  }),
  a({
    id: 'dex-250',
    name: 'Naturaliste',
    description: 'Capturer 250 espèces',
    category: 'Pokédex',
    tier: 'silver',
    title: 'Naturaliste',
    ornament: 'petals',
    stat: 'pokedex',
    target: 250,
  }),
  a({
    id: 'dex-500',
    name: 'Encyclopédie vivante',
    description: 'Capturer 500 espèces',
    category: 'Pokédex',
    tier: 'gold',
    title: 'Érudit Pokémon',
    ornament: 'aurora',
    stat: 'pokedex',
    target: 500,
  }),
  a({
    id: 'dex-all',
    name: 'Maître du Pokédex',
    description: 'Capturer les 1082 Pokémon (espèces et formes régionales)',
    category: 'Pokédex',
    tier: 'legendary',
    elite: true,
    title: 'Maître du Pokédex',
    ornament: 'galaxy',
    stat: 'pokedex',
    target: 1082,
  }),
  a({
    id: 'charm',
    name: 'Charme Chroma',
    description: 'Obtenir le Charme Chroma',
    category: 'Pokédex',
    tier: 'legendary',
    elite: true,
    title: 'Porteur du Charme',
    ornament: 'shiny-aura',
    stat: 'shinyCharm',
    target: 1,
  }),
  a({
    id: 'region-1',
    name: 'Spécialiste régional',
    description: 'Compléter le Pokédex d’une région',
    category: 'Pokédex',
    tier: 'silver',
    stat: 'regionsDone',
    target: 1,
  }),
  a({
    id: 'region-5',
    name: 'Globe-trotter',
    description: 'Compléter le Pokédex de 5 régions',
    category: 'Pokédex',
    tier: 'gold',
    title: 'Globe-trotter',
    ornament: 'globe',
    stat: 'regionsDone',
    target: 5,
  }),
  // Chromatiques
  a({
    id: 'shiny-1',
    name: 'Ça brille !',
    description: 'Obtenir un Pokémon chromatique',
    category: 'Chromatiques',
    tier: 'silver',
    title: 'Chanceux',
    ornament: 'stardust',
    stat: 'shinyDex',
    target: 1,
  }),
  a({
    id: 'shiny-10',
    name: 'Chasseur de Chromatiques',
    description: 'Obtenir 10 espèces chromatiques',
    category: 'Chromatiques',
    tier: 'gold',
    title: 'Chasseur de Chromatiques',
    ornament: 'comet',
    stat: 'shinyDex',
    target: 10,
  }),
  a({
    id: 'shiny-50',
    name: 'Galaxie chromatique',
    description: 'Obtenir 50 espèces chromatiques',
    category: 'Chromatiques',
    tier: 'legendary',
    title: 'Étoile Chromatique',
    ornament: 'rainbow',
    stat: 'shinyDex',
    target: 50,
  }),
  a({
    id: 'shiny-25',
    name: 'Œil pour les éclats',
    description: 'Obtenir 25 espèces chromatiques',
    category: 'Chromatiques',
    tier: 'gold',
    stat: 'shinyDex',
    target: 25,
  }),
  a({
    id: 'shiny-100',
    name: 'Pluie d’éclats',
    description: 'Obtenir 100 espèces chromatiques',
    category: 'Chromatiques',
    tier: 'legendary',
    title: 'Étoile Filante',
    ornament: 'shooting-star',
    stat: 'shinyDex',
    target: 100,
  }),
  a({
    id: 'shiny-250',
    name: 'Constellation vivante',
    description: 'Obtenir 250 espèces chromatiques',
    category: 'Chromatiques',
    tier: 'legendary',
    title: 'Constellation Vivante',
    ornament: 'constellation',
    stat: 'shinyDex',
    target: 250,
  }),
  a({
    id: 'shiny-500',
    name: 'Collectionneur d’arcs-en-ciel',
    description: 'Obtenir 500 espèces chromatiques',
    category: 'Chromatiques',
    tier: 'legendary',
    title: 'Prisme Vivant',
    ornament: 'prism',
    stat: 'shinyDex',
    target: 500,
  }),
  a({
    id: 'shiny-all',
    name: 'Tous en chromatique',
    description: 'Obtenir les 1082 Pokémon en chromatique',
    category: 'Chromatiques',
    tier: 'legendary',
    elite: true,
    title: 'Maître Chromatique',
    ornament: 'chroma-crown',
    stat: 'shinyDex',
    target: 1082,
  }),
  // Balls
  a({
    id: 'open-50',
    name: 'Lanceur de Balls',
    description: 'Ouvrir 50 Balls',
    category: 'Balls',
    tier: 'bronze',
    title: 'Lanceur de Balls',
    ball: 'poke',
    stat: 'totalOpened',
    target: 50,
  }),
  a({
    id: 'open-500',
    name: 'Pluie de Balls',
    description: 'Ouvrir 500 Balls',
    category: 'Balls',
    tier: 'silver',
    title: 'Accro aux Balls',
    ball: 'great',
    ornament: 'bubbles',
    stat: 'totalOpened',
    target: 500,
  }),
  a({
    id: 'open-2000',
    name: 'Usine à Balls',
    description: 'Ouvrir 2000 Balls',
    category: 'Balls',
    tier: 'gold',
    title: 'Magnat des Balls',
    ball: 'ultra',
    ornament: 'fireworks',
    stat: 'totalOpened',
    target: 2000,
  }),
  a({
    id: 'open-5000',
    name: 'Légende du Gacha',
    description: 'Ouvrir 5000 Balls',
    category: 'Balls',
    tier: 'legendary',
    elite: true,
    title: 'Seigneur des Balls',
    ball: 'master',
    ornament: 'masterball',
    stat: 'totalOpened',
    target: 5000,
  }),
  // Légendes
  a({
    id: 'legend-1',
    name: 'Rencontre légendaire',
    description: 'Obtenir un Pokémon Légendaire',
    category: 'Légendes',
    tier: 'gold',
    title: 'Élu des Légendes',
    ornament: 'halo',
    stat: 'legendaryCaught',
    target: 1,
  }),
  a({
    id: 'legend-20',
    name: 'Panthéon',
    description: 'Obtenir 20 espèces Légendaires',
    category: 'Légendes',
    tier: 'legendary',
    title: 'Gardien du Panthéon',
    ornament: 'angel-wings',
    stat: 'legendaryCaught',
    target: 20,
  }),
  a({
    id: 'mythical-1',
    name: 'Mythe vivant',
    description: 'Obtenir un Pokémon Fabuleux',
    category: 'Légendes',
    tier: 'gold',
    title: 'Gardien des Mythes',
    ornament: 'psywaves',
    stat: 'mythicalCaught',
    target: 1,
  }),
  a({
    id: 'mythical-10',
    name: 'Archéologue des Mythes',
    description: 'Obtenir 10 espèces Fabuleuses',
    category: 'Légendes',
    tier: 'legendary',
    title: 'Oracle',
    ornament: 'runes',
    stat: 'mythicalCaught',
    target: 10,
  }),
  // Fusion & entraînement
  a({
    id: 'stars-3',
    name: 'Évolution !',
    description: 'Fusionner un Pokémon jusqu’à ★★★',
    category: 'Fusion',
    tier: 'bronze',
    stat: 'maxStars',
    target: 3,
  }),
  a({
    id: 'stars-6',
    name: 'Perfection',
    description: 'Fusionner un Pokémon jusqu’à ★★★★★★',
    category: 'Fusion',
    tier: 'legendary',
    title: 'Maître de la Fusion',
    ornament: 'fusion-core',
    stat: 'maxStars',
    target: 6,
  }),
  a({
    id: 'level-50',
    name: 'Entraînement sérieux',
    description: 'Entraîner un Pokémon jusqu’au niveau 50',
    category: 'Fusion',
    tier: 'bronze',
    stat: 'maxLevel',
    target: 50,
  }),
  a({
    id: 'level-100',
    name: 'Niveau 100',
    description: 'Entraîner un Pokémon jusqu’au niveau 100',
    category: 'Fusion',
    tier: 'gold',
    title: 'Entraîneur d’Élite',
    ornament: 'lightning',
    stat: 'maxLevel',
    target: 100,
  }),
  // Combat
  // The PvP Arena: a title for each league reached (kept), and one for the week's first (held until the next one)
  ...(
    [
      ['bronze', 'Challenger de Bronze', 'bronze', 'arena-ball'],
      ['silver', 'Challenger d’Argent', 'silver', 'arena-silver'],
      ['gold', 'Challenger d’Or', 'gold', 'arena-gold'],
      ['master', 'Maître de l’Arène', 'legendary', 'arena-master'],
    ] as const
  ).map(([id, title, tier, ornament]) => {
    const league = PVP.leagues.find((l) => l.id === id)!;
    return a({
      id: `arena-league-${id}`,
      name: `Ligue ${league.name}`,
      description: `Finir une saison de l’Arène PvP en ligue ${league.name} (${league.points} point${league.points > 1 ? 's' : ''}) : le titre est à toi pendant la saison suivante`,
      category: 'PvP',
      tier,
      title,
      ornament,
      stat: 'arenaBest',
      target: league.points,
    });
  }),
  a({
    id: 'arena-champion',
    name: 'Champion de la saison',
    description: 'Finir 1er de l’Arène PvP : le titre est à toi pendant la saison suivante',
    category: 'PvP',
    tier: 'legendary',
    title: 'Champion de l’Arène',
    ornament: 'arena-legend',
    stat: 'arenaChampion',
    target: 1,
  }),
  a({
    id: 'wins-10',
    name: 'Premiers combats',
    description: 'Gagner 10 combats',
    category: 'Combat',
    tier: 'bronze',
    title: 'Combattant',
    stat: 'battlesWon',
    target: 10,
  }),
  a({
    id: 'wins-200',
    name: 'Vétéran',
    description: 'Gagner 200 combats',
    category: 'Combat',
    tier: 'silver',
    stat: 'battlesWon',
    target: 200,
  }),
  a({
    id: 'wins-1000',
    name: 'Invaincu',
    description: 'Gagner 1000 combats',
    category: 'Combat',
    tier: 'gold',
    title: 'Seigneur de Guerre',
    ornament: 'dragon-wings',
    stat: 'battlesWon',
    target: 1000,
  }),
  a({
    id: 'badges-1',
    name: 'Premier badge',
    description: 'Battre un Champion d’Arène',
    category: 'Combat',
    tier: 'bronze',
    title: 'Challenger',
    stat: 'badges',
    target: 1,
  }),
  a({
    id: 'badges-8',
    name: 'Huit badges',
    description: 'Obtenir les 8 badges de Kanto',
    category: 'Combat',
    tier: 'gold',
    title: 'Maître des Arènes',
    ornament: 'neon',
    stat: 'badges',
    target: 8,
  }),
  a({
    id: 'league',
    name: 'Maître de Kanto',
    description: 'Battre la Ligue de Kanto',
    category: 'Combat',
    tier: 'gold',
    title: 'Maître de la Ligue',
    ornament: 'crown',
    stat: 'badges',
    target: REGION_END[0]!,
  }),
  // One badge set and one League per region after Kanto (the ones above cover Kanto)
  ...REGION_NAMES.slice(1).flatMap((region, i) => {
    const r = i + 1;
    const key = region.toLowerCase() as 'johto';
    const gyms = GYMS.filter((g) => g.regionIndex === r && !g.isLeague).length;
    const of = region === 'Unys' ? 'd’Unys' : region === 'Alola' ? 'd’Alola' : `de ${region}`;
    return [
      a({
        id: `badges-r${r}`,
        name: `Badges ${of}`,
        description: `Obtenir les ${gyms} badges ${of}`,
        category: 'Combat',
        tier: 'silver',
        stat: 'badges',
        target: REGION_END[r - 1]! + gyms,
      }),
      a({
        id: `league-r${r}`,
        name: `Maître ${of}`,
        description: `Battre la Ligue ${of}`,
        category: 'Combat',
        tier: 'gold',
        title: `Champion ${of}`,
        ornament: `league-${key}` as OrnamentId,
        stat: 'badges',
        target: REGION_END[r]!,
      }),
    ];
  }),
  // Hard mode: the Hard League of each region, then all of them
  ...REGION_NAMES.map((region, r) => {
    const key = region.toLowerCase();
    const of = region === 'Unys' ? 'd’Unys' : region === 'Alola' ? 'd’Alola' : `de ${region}`;
    return a({
      id: `hard-r${r}`,
      name: `Hard : ${region}`,
      description: `Battre la Ligue ${of} en mode Hard`,
      category: 'Combat',
      tier: 'legendary',
      title: `Champion Hard ${of}`,
      ornament: `hard-${key}` as OrnamentId,
      stat: 'hardBadges',
      target: REGION_END[r]!,
    });
  }),
  a({
    id: 'hard-all',
    name: 'Maître du Hard',
    description: 'Terminer toutes les Arènes en mode Hard',
    category: 'Combat',
    tier: 'legendary',
    elite: true,
    title: 'Maître du Hard',
    ornament: 'hard-all',
    stat: 'hardBadges',
    target: GYMS.length,
  }),
  // Extreme mode: the first Arena, the League of each region, then all of them
  a({
    id: 'extreme-1',
    name: 'Entrée dans l’Extrême',
    description: 'Battre la première Arène en mode Extrême',
    category: 'Combat',
    tier: 'gold',
    title: 'Défieur de l’Extrême',
    ornament: 'extreme-first',
    stat: 'extremeBadges',
    target: 1,
  }),
  ...REGION_NAMES.map((region, r) => {
    const key = region.toLowerCase();
    const of = region === 'Unys' ? 'd’Unys' : region === 'Alola' ? 'd’Alola' : `de ${region}`;
    return a({
      id: `extreme-r${r}`,
      name: `Extrême : ${region}`,
      description: `Battre la Ligue ${of} en mode Extrême`,
      category: 'Combat',
      tier: 'legendary',
      title: `Champion Extrême ${of}`,
      ornament: `extreme-${key}` as OrnamentId,
      stat: 'extremeBadges',
      target: REGION_END[r]!,
    });
  }),
  a({
    id: 'extreme-all',
    name: 'Maître de l’Extrême',
    description: 'Terminer toutes les Arènes en mode Extrême',
    category: 'Combat',
    tier: 'legendary',
    elite: true,
    title: 'Maître de l’Extrême',
    ornament: 'extreme-all',
    stat: 'extremeBadges',
    target: GYMS.length,
  }),
  // Awakening: each rank reached, then a whole team awakened
  a({
    id: 'awaken-1',
    name: 'Premier Éveil',
    description: 'Éveiller un Pokémon (rang 1)',
    category: 'Éveil',
    tier: 'gold',
    title: 'Éveillé',
    ornament: 'awakening-1',
    stat: 'awakening',
    target: 1,
  }),
  a({
    id: 'awaken-2',
    name: 'Synergie',
    description: 'Atteindre le rang 2 d’éveil avec un Pokémon',
    category: 'Éveil',
    tier: 'gold',
    title: 'Lié à son Pokémon',
    ornament: 'awakening-2',
    stat: 'awakening',
    target: 2,
  }),
  a({
    id: 'awaken-3',
    name: 'Au-delà du potentiel',
    description: 'Atteindre le rang 3 d’éveil avec un Pokémon',
    category: 'Éveil',
    tier: 'legendary',
    title: 'Briseur de limites',
    ornament: 'awakening-3',
    stat: 'awakening',
    target: 3,
  }),
  a({
    id: 'awaken-4',
    name: 'L’énergie du Nord',
    description: 'Atteindre le rang 4 d’éveil avec un Pokémon',
    category: 'Éveil',
    tier: 'legendary',
    title: 'Porteur de l’Énergie',
    ornament: 'awakening-4',
    stat: 'awakening',
    target: 4,
  }),
  a({
    id: 'awaken-5',
    name: 'Éveil ultime',
    description: 'Atteindre le rang 5 d’éveil avec un Pokémon',
    category: 'Éveil',
    tier: 'legendary',
    elite: true,
    title: 'Maître de l’Éveil',
    ornament: 'awakening-5',
    stat: 'awakening',
    target: 5,
  }),
  a({
    id: 'awaken-team',
    name: 'Équipe éveillée',
    description: 'Avoir 3 Pokémon éveillés',
    category: 'Éveil',
    tier: 'gold',
    title: 'Chef de meute',
    ornament: 'awakening-pack',
    stat: 'awakened',
    target: 3,
  }),
  a({
    id: 'awaken-team-5',
    name: 'Meute de légende',
    description: 'Avoir 9 Pokémon au rang 5 d’éveil (3 équipes complètes)',
    category: 'Éveil',
    tier: 'legendary',
    elite: true,
    title: 'Légende vivante',
    ornament: 'awakening-team',
    stat: 'awakenedMax',
    target: 9,
  }),
  a({
    id: 'leagues-3',
    name: 'Triple Couronne',
    description: 'Conquérir les Ligues de Kanto, Johto et Hoenn',
    category: 'Combat',
    tier: 'gold',
    title: 'Triple Champion',
    ornament: 'laurels',
    stat: 'badges',
    target: REGION_END[2]!,
  }),
  a({
    id: 'leagues-6',
    name: 'Grand Voyageur',
    description: 'Conquérir 6 Ligues',
    category: 'Combat',
    tier: 'legendary',
    title: 'Conquérant des Régions',
    ornament: 'eclipse',
    stat: 'badges',
    target: REGION_END[5]!,
  }),
  a({
    id: 'leagues-all',
    name: 'Maître Pokémon',
    description: 'Conquérir les Ligues des 9 régions',
    category: 'Combat',
    tier: 'legendary',
    elite: true,
    title: 'Maître Pokémon Suprême',
    ornament: 'cosmic-crown',
    stat: 'badges',
    target: REGION_END[8]!,
  }),
  // Legendary groups (title only)
  ...LEGEND_GROUPS.map((g) =>
    a({
      id: `legend-${g.id}`,
      name: g.title,
      description: g.description,
      category: 'Légendes',
      tier: 'legendary',
      title: g.title,
      ornament: `legend-${g.id}` as OrnamentId,
      stat: `group:${g.id}`,
      target: g.species.length,
    }),
  ),
  // Tour
  a({
    id: 'tower-10',
    name: 'Grimpeur',
    description: 'Atteindre l’étage 10 de la Tour de Combat',
    category: 'Tour de Combat',
    tier: 'bronze',
    stat: 'tower',
    target: 10,
  }),
  a({
    id: 'tower-25',
    name: 'Haute altitude',
    description: 'Atteindre l’étage 25 de la Tour de Combat',
    category: 'Tour de Combat',
    tier: 'silver',
    title: 'Alpiniste',
    ornament: 'wind',
    stat: 'tower',
    target: 25,
  }),
  a({
    id: 'tower-50',
    name: 'Vertige',
    description: 'Atteindre l’étage 50 de la Tour de Combat',
    category: 'Tour de Combat',
    tier: 'gold',
    title: 'Conquérant de la Tour',
    ornament: 'vortex',
    stat: 'tower',
    target: 50,
  }),
  a({
    id: 'tower-100',
    name: 'Sommet du Pilier',
    description: 'Atteindre l’étage 100 de la Tour de Combat',
    category: 'Tour de Combat',
    tier: 'legendary',
    elite: true,
    title: 'Maître de la Tour',
    ornament: 'meteor',
    stat: 'tower',
    target: 100,
  }),
  a({
    id: 'tower-150',
    name: 'Au-delà du Sommet',
    description: 'Atteindre l’étage 150 de la Tour de Combat',
    category: 'Tour de Combat',
    tier: 'gold',
    title: 'Briseur de Plafond',
    ornament: 'tower-storm',
    stat: 'tower',
    target: 150,
  }),
  a({
    id: 'tower-200',
    name: 'Là où le ciel s’arrête',
    description: 'Atteindre l’étage 200 de la Tour de Combat',
    category: 'Tour de Combat',
    tier: 'legendary',
    title: 'Au-delà des Nuages',
    ornament: 'beyond',
    stat: 'tower',
    target: 200,
  }),
  a({
    id: 'tower-250',
    name: 'Aux portes du ciel',
    description: 'Atteindre l’étage 250 de la Tour de Combat',
    category: 'Tour de Combat',
    tier: 'legendary',
    title: 'Seigneur du Pilier',
    ornament: 'tower-pillar',
    stat: 'tower',
    target: 250,
  }),
  a({
    id: 'tower-300',
    name: 'Le dernier étage',
    description: 'Atteindre l’étage 300 de la Tour de Combat',
    category: 'Tour de Combat',
    tier: 'legendary',
    title: 'Souverain de la Tour',
    ornament: 'tower-crown',
    stat: 'tower',
    target: 300,
  }),
  a({
    id: 'tower-400',
    name: 'Plus haut que le Pilier',
    description: 'Atteindre l’étage 400 de la Tour de Combat',
    category: 'Tour de Combat',
    tier: 'legendary',
    title: 'Gardien des Cimes',
    ornament: 'tower-nebula',
    stat: 'tower',
    target: 400,
  }),
  a({
    id: 'tower-500',
    name: 'Le mur des 500',
    description: 'Atteindre l’étage 500 de la Tour de Combat',
    category: 'Tour de Combat',
    tier: 'legendary',
    title: 'Brise-Mur',
    ornament: 'tower-volcano',
    stat: 'tower',
    target: 500,
  }),
  a({
    id: 'tower-600',
    name: 'L’air se raréfie',
    description: 'Atteindre l’étage 600 de la Tour de Combat',
    category: 'Tour de Combat',
    tier: 'legendary',
    title: 'Éternel Grimpeur',
    ornament: 'tower-sky',
    stat: 'tower',
    target: 600,
  }),
  a({
    id: 'tower-700',
    name: 'Toucher l’infini',
    description: 'Atteindre l’étage 700 de la Tour de Combat',
    category: 'Tour de Combat',
    tier: 'legendary',
    title: 'Légende de la Tour',
    ornament: 'tower-pillars',
    stat: 'tower',
    target: 700,
  }),
  // Social
  a({
    id: 'discord',
    name: 'La discord !',
    description: 'Se connecter avec son compte Discord',
    category: 'Social',
    tier: 'silver',
    ornament: 'wumpus',
    title: 'Wumpus',
    stat: 'discordLinked',
    target: 1,
  }),
  a({
    id: 'chat-50',
    name: 'Bavard',
    description: 'Envoyer 50 messages dans le chat',
    category: 'Social',
    tier: 'bronze',
    title: 'Pipelette',
    stat: 'chatMessages',
    target: 50,
  }),
  a({
    id: 'chat-500',
    name: 'Âme de la bande',
    description: 'Envoyer 500 messages dans le chat',
    category: 'Social',
    tier: 'silver',
    title: 'Cœur du groupe',
    ornament: 'hearts',
    stat: 'chatMessages',
    target: 500,
  }),
];

export const ACHIEVEMENT_BY_ID = Object.fromEntries(ACHIEVEMENTS.map((x) => [x.id, x])) as Record<
  string,
  Achievement
>;

/** Value of a stat as a number (booleans count as 0/1) */
export const statValue = (s: AchievementStats, k: AchievementStat) =>
  k.startsWith('group:')
    ? (s.groups[k.slice(6)] ?? 0)
    : Number(s[k as Exclude<keyof AchievementStats, 'groups'>]);

/** Ids of the achievements reached with these stats */
export function reachedAchievements(s: AchievementStats): string[] {
  return ACHIEVEMENTS.filter((x) => statValue(s, x.stat) >= x.target).map((x) => x.id);
}

/** Titles a player can equip from unlocked achievement ids (the ornament comes with its title) */
export function unlockedCosmetics(ids: string[]) {
  const list = ids
    .map((id) => ACHIEVEMENT_BY_ID[id])
    .filter((x): x is Achievement & { title: string } => !!x?.title);
  return {
    titles: list.map((x) => ({
      id: x.id,
      title: x.title,
      tier: x.tier,
      ornament: x.ornament ?? null,
      elite: !!x.elite,
      ball: x.ball ?? null,
    })),
  };
}
