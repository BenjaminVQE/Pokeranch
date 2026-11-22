/**
 * Alternate forms. A form is a species of its own (own stats, types and picture) that does not count in the Pokédex: the
 * Pokédex entry is the base species. Two ways to get one:
 *  - by evolution (Rocabot → Lougaroc Jour / Nuit / Crépuscule): chosen like any evolution with a choice;
 *  - with a form item, which only drops from Raids (the World bosses): attach it to the base species to take the form,
 *    detach it to get the item back.
 */

export interface FormItem {
  /** PokéAPI item slug (also the name of the picture) */
  slug: string;
  name: string;
  description: string;
  /** Relative chance to drop from a Raid */
  weight: number;
}

export interface FormDef {
  /** PokéAPI Pokémon slug of the form */
  pokeapi: string;
  /** National Pokédex number of the species it is a form of (read from PokéAPI when absent: Mega Evolutions) */
  base?: number;
  label: string;
  /** The item that gives it (null: obtained by evolution) */
  item: string | null;
  /** Forms that PokéAPI lists as a « pokemon-form » of the base Pokémon (Arceus): same stats, other type, own pictures */
  pokemonForm?: boolean;
  /** Evolution forms: the species they evolve from */
  evolvesFrom?: number;
}

const plate = (slug: string, name: string): FormItem => ({
  slug,
  name,
  description: 'Une Plaque d’Arceus : attachée à un Arceus, elle lui donne la forme du type qu’elle porte.',
  weight: 1,
});

/** The form items written by hand (the Mega Stones come from data/form-items.json, see data/index.ts) */
export const HAND_FORM_ITEMS: FormItem[] = [
  plate('flame-plate', 'Plaque Flamme'),
  plate('splash-plate', 'Plaque Hydro'),
  plate('meadow-plate', 'Plaque Prairie'),
  plate('zap-plate', 'Plaque Volt'),
  plate('icicle-plate', 'Plaque Glace'),
  plate('fist-plate', 'Plaque Poing'),
  plate('toxic-plate', 'Plaque Toxik'),
  plate('earth-plate', 'Plaque Terre'),
  plate('sky-plate', 'Plaque Ciel'),
  plate('mind-plate', 'Plaque Esprit'),
  plate('insect-plate', 'Plaque Insecte'),
  plate('stone-plate', 'Plaque Roc'),
  plate('spooky-plate', 'Plaque Fantôme'),
  plate('draco-plate', 'Plaque Draco'),
  plate('dread-plate', 'Plaque Ténèbres'),
  plate('iron-plate', 'Plaque Fer'),
  plate('pixie-plate', 'Plaque Pixie'),
  {
    slug: 'griseous-orb',
    name: 'Orbe Platine',
    description: 'Donne sa forme Originelle à Giratina.',
    weight: 4,
  },
  {
    slug: 'adamant-orb',
    name: 'Orbe Adamant',
    description: 'Donne sa forme Originelle à Dialga.',
    weight: 4,
  },
  { slug: 'lustrous-orb', name: 'Orbe Perlé', description: 'Donne sa forme Originelle à Palkia.', weight: 4 },
  { slug: 'gracidea', name: 'Gracidée', description: 'Donne sa forme Ciel à Shaymin.', weight: 4 },
  {
    slug: 'reveal-glass',
    name: 'Miroir Révélateur',
    description: 'Donne leur forme Totémique à Boréas, Fulguris et Démétéros.',
    weight: 4,
  },
  {
    slug: 'rusted-sword',
    name: 'Épée Rouillée',
    description: 'Donne sa forme Épée Suprême à Zacian.',
    weight: 4,
  },
  {
    slug: 'rusted-shield',
    name: 'Bouclier Rouillé',
    description: 'Donne sa forme Bouclier Suprême à Zamazenta.',
    weight: 4,
  },
];

/** Mega Evolutions and Primal Reversions: [PokéAPI form, the stone / orb that gives it, label] */
const MEGAS: [string, string, string][] = [
  ['venusaur-mega', 'venusaurite', 'Méga'],
  ['charizard-mega-x', 'charizardite-x', 'Méga X'],
  ['charizard-mega-y', 'charizardite-y', 'Méga Y'],
  ['blastoise-mega', 'blastoisinite', 'Méga'],
  ['beedrill-mega', 'beedrillite', 'Méga'],
  ['pidgeot-mega', 'pidgeotite', 'Méga'],
  ['alakazam-mega', 'alakazite', 'Méga'],
  ['slowbro-mega', 'slowbronite', 'Méga'],
  ['gengar-mega', 'gengarite', 'Méga'],
  ['kangaskhan-mega', 'kangaskhanite', 'Méga'],
  ['pinsir-mega', 'pinsirite', 'Méga'],
  ['gyarados-mega', 'gyaradosite', 'Méga'],
  ['aerodactyl-mega', 'aerodactylite', 'Méga'],
  ['mewtwo-mega-x', 'mewtwonite-x', 'Méga X'],
  ['mewtwo-mega-y', 'mewtwonite-y', 'Méga Y'],
  ['ampharos-mega', 'ampharosite', 'Méga'],
  ['steelix-mega', 'steelixite', 'Méga'],
  ['scizor-mega', 'scizorite', 'Méga'],
  ['heracross-mega', 'heracronite', 'Méga'],
  ['houndoom-mega', 'houndoominite', 'Méga'],
  ['tyranitar-mega', 'tyranitarite', 'Méga'],
  ['sceptile-mega', 'sceptilite', 'Méga'],
  ['blaziken-mega', 'blazikenite', 'Méga'],
  ['swampert-mega', 'swampertite', 'Méga'],
  ['gardevoir-mega', 'gardevoirite', 'Méga'],
  ['sableye-mega', 'sablenite', 'Méga'],
  ['mawile-mega', 'mawilite', 'Méga'],
  ['aggron-mega', 'aggronite', 'Méga'],
  ['medicham-mega', 'medichamite', 'Méga'],
  ['manectric-mega', 'manectite', 'Méga'],
  ['sharpedo-mega', 'sharpedonite', 'Méga'],
  ['camerupt-mega', 'cameruptite', 'Méga'],
  ['altaria-mega', 'altarianite', 'Méga'],
  ['banette-mega', 'banettite', 'Méga'],
  ['absol-mega', 'absolite', 'Méga'],
  ['glalie-mega', 'glalitite', 'Méga'],
  ['salamence-mega', 'salamencite', 'Méga'],
  ['metagross-mega', 'metagrossite', 'Méga'],
  ['latias-mega', 'latiasite', 'Méga'],
  ['latios-mega', 'latiosite', 'Méga'],
  ['lopunny-mega', 'lopunnite', 'Méga'],
  ['garchomp-mega', 'garchompite', 'Méga'],
  ['lucario-mega', 'lucarionite', 'Méga'],
  ['abomasnow-mega', 'abomasite', 'Méga'],
  ['gallade-mega', 'galladite', 'Méga'],
  ['audino-mega', 'audinite', 'Méga'],
  ['diancie-mega', 'diancite', 'Méga'],
  ['groudon-primal', 'red-orb', 'Primal'],
  ['kyogre-primal', 'blue-orb', 'Primal'],
];
/** The stones and orbs of the Mega Evolutions (their French names come from PokéAPI, see scripts/fetch-forms.ts) */
export const MEGA_ITEM_SLUGS = MEGAS.map(([, item]) => item);

const ARCEUS: [string, string, string][] = [
  ['fire', 'Feu', 'flame-plate'],
  ['water', 'Eau', 'splash-plate'],
  ['grass', 'Plante', 'meadow-plate'],
  ['electric', 'Électrik', 'zap-plate'],
  ['ice', 'Glace', 'icicle-plate'],
  ['fighting', 'Combat', 'fist-plate'],
  ['poison', 'Poison', 'toxic-plate'],
  ['ground', 'Sol', 'earth-plate'],
  ['flying', 'Vol', 'sky-plate'],
  ['psychic', 'Psy', 'mind-plate'],
  ['bug', 'Insecte', 'insect-plate'],
  ['rock', 'Roche', 'stone-plate'],
  ['ghost', 'Spectre', 'spooky-plate'],
  ['dragon', 'Dragon', 'draco-plate'],
  ['dark', 'Ténèbres', 'dread-plate'],
  ['steel', 'Acier', 'iron-plate'],
  ['fairy', 'Fée', 'pixie-plate'],
];

export const FORM_DEFS: FormDef[] = [
  ...ARCEUS.map(([t, label, item]) => ({
    pokeapi: `arceus-${t}`,
    base: 493,
    label,
    item,
    pokemonForm: true,
  })),
  { pokeapi: 'giratina-origin', base: 487, label: 'Originel', item: 'griseous-orb' },
  { pokeapi: 'dialga-origin', base: 483, label: 'Originel', item: 'adamant-orb' },
  { pokeapi: 'palkia-origin', base: 484, label: 'Originel', item: 'lustrous-orb' },
  { pokeapi: 'shaymin-sky', base: 492, label: 'Ciel', item: 'gracidea' },
  { pokeapi: 'tornadus-therian', base: 641, label: 'Totémique', item: 'reveal-glass' },
  { pokeapi: 'thundurus-therian', base: 642, label: 'Totémique', item: 'reveal-glass' },
  { pokeapi: 'landorus-therian', base: 645, label: 'Totémique', item: 'reveal-glass' },
  { pokeapi: 'zacian-crowned', base: 888, label: 'Épée Suprême', item: 'rusted-sword' },
  { pokeapi: 'zamazenta-crowned', base: 889, label: 'Bouclier Suprême', item: 'rusted-shield' },
  ...MEGAS.map(([pokeapi, item, label]) => ({ pokeapi, label, item })),
  // By evolution: Rocabot (744) evolves into Lougaroc (745, Jour) or one of these
  { pokeapi: 'lycanroc-midnight', base: 745, label: 'Nuit', item: null, evolvesFrom: 744 },
  { pokeapi: 'lycanroc-dusk', base: 745, label: 'Crépuscule', item: null, evolvesFrom: 744 },
];
