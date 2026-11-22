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

/**
 * Regional forms (Alola, Galar, Hisui, Paldea): ordinary Pokémon of their own, with their own Pokédex entry (outside the
 * 1025 species of the main Pokédex), pulled from the Balls with the rarity of their species. Written once by
 * scripts/fetch-forms.ts into data/regional-forms.json.
 */
export interface RegionalDef {
  /** PokéAPI Pokémon slug */
  pokeapi: string;
  /** National Pokédex number of the species it is the regional form of */
  base: number;
  region: 'alola' | 'galar' | 'hisui' | 'paldea';
  /** Shown after the name: « d’Alola », « de Galar »… (Tauros: « de Paldea (Combat) ») */
  label: string;
  /** National number of the species it evolves from, when that one has a regional form of the same region too */
  from?: number;
}

const A = (pokeapi: string, base: number, from?: number): RegionalDef => ({
  pokeapi,
  base,
  region: 'alola',
  label: 'd’Alola',
  from,
});
const G = (pokeapi: string, base: number, from?: number): RegionalDef => ({
  pokeapi,
  base,
  region: 'galar',
  label: 'de Galar',
  from,
});
const H = (pokeapi: string, base: number, from?: number): RegionalDef => ({
  pokeapi,
  base,
  region: 'hisui',
  label: 'de Hisui',
  from,
});

export const REGIONAL_DEFS: RegionalDef[] = [
  A('rattata-alola', 19),
  A('raticate-alola', 20, 19),
  A('raichu-alola', 26),
  A('sandshrew-alola', 27),
  A('sandslash-alola', 28, 27),
  A('vulpix-alola', 37),
  A('ninetales-alola', 38, 37),
  A('diglett-alola', 50),
  A('dugtrio-alola', 51, 50),
  A('meowth-alola', 52),
  A('persian-alola', 53, 52),
  A('geodude-alola', 74),
  A('graveler-alola', 75, 74),
  A('golem-alola', 76, 75),
  A('grimer-alola', 88),
  A('muk-alola', 89, 88),
  A('exeggutor-alola', 103),
  A('marowak-alola', 105),
  G('meowth-galar', 52),
  G('ponyta-galar', 77),
  G('rapidash-galar', 78, 77),
  G('slowpoke-galar', 79),
  G('slowbro-galar', 80, 79),
  G('slowking-galar', 199),
  G('farfetchd-galar', 83),
  G('weezing-galar', 110),
  G('mr-mime-galar', 122),
  G('articuno-galar', 144),
  G('zapdos-galar', 145),
  G('moltres-galar', 146),
  G('corsola-galar', 222),
  G('zigzagoon-galar', 263),
  G('linoone-galar', 264, 263),
  G('darumaka-galar', 554),
  G('darmanitan-galar-standard', 555, 554),
  G('yamask-galar', 562),
  G('stunfisk-galar', 618),
  H('growlithe-hisui', 58),
  H('arcanine-hisui', 59, 58),
  H('voltorb-hisui', 100),
  H('electrode-hisui', 101, 100),
  H('typhlosion-hisui', 157),
  H('qwilfish-hisui', 211),
  H('sneasel-hisui', 215),
  H('samurott-hisui', 503),
  H('lilligant-hisui', 549),
  H('zorua-hisui', 570),
  H('zoroark-hisui', 571, 570),
  H('braviary-hisui', 628),
  H('sliggoo-hisui', 705),
  H('goodra-hisui', 706, 705),
  H('avalugg-hisui', 713),
  H('decidueye-hisui', 724),
  { pokeapi: 'wooper-paldea', base: 194, region: 'paldea', label: 'de Paldea' },
  { pokeapi: 'tauros-paldea-combat-breed', base: 128, region: 'paldea', label: 'de Paldea (Combat)' },
  { pokeapi: 'tauros-paldea-blaze-breed', base: 128, region: 'paldea', label: 'de Paldea (Flammes)' },
  { pokeapi: 'tauros-paldea-aqua-breed', base: 128, region: 'paldea', label: 'de Paldea (Aquatique)' },
];
