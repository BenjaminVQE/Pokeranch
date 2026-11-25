/**
 * Gyms and Leagues of every region, fought in order: Kanto → … → Paldea.
 * French names from Poképédia. Teams are written with PokéAPI slugs (the game shows the official
 * French names). Levels, stars and rewards come from a smooth formula so progression never stops
 * but never explodes either: first clears only, one Master Ball per region Champion.
 */
import { FORMS, SPECIES } from '../data';
import { averagePower } from '../game/stats';
import type { BattleMon } from '../battle/engine';
import type { BallType, TypeSlug } from '../types/pokemon';

export interface Gym {
  /** Global index (the player's progress counts gyms beaten in this order) */
  index: number;
  region: string;
  regionIndex: number;
  /** Position inside the region (0..n) */
  step: number;
  leader: string;
  title: string;
  city: string;
  type: TypeSlug;
  badge: string;
  /** Official badge sprite id (assets/badges/{id}.webp), null when there is none (League members); Alola's 100-103 are drawn for the game */
  badgeSprite: number | null;
  isLeague: boolean;
  isChampion: boolean;
  bg: string;
  /** trio: even levels · ace: two warm-ups then a much stronger last Pokémon · duo: only two, but tougher */
  style: 'trio' | 'ace' | 'duo';
  team: BattleMon[];
  reward: { pokedollars: number; balls: Partial<Record<BallType, number>> };
}

type Row = [
  leader: string,
  city: string,
  type: TypeSlug,
  badge: string,
  badgeSprite: number | null,
  team: string[],
];
interface RegionDef {
  name: string;
  gymTitle: string;
  gyms: Row[];
  league: Row[];
  /** Kanto keeps 2-Pokémon teams for the first two gyms */
  easyStart?: boolean;
}

const L = (leader: string, type: TypeSlug, team: string[], city = 'Ligue Pokémon'): Row => [
  leader,
  city,
  type,
  `Victoire sur ${leader}`,
  null,
  team,
];

export const REGIONS: RegionDef[] = [
  {
    name: 'Kanto',
    gymTitle: 'Champion d’Arène',
    easyStart: true,
    gyms: [
      ['Pierre', 'Argenta', 'rock', 'Badge Roche', 1, ['geodude', 'onix', 'onix']],
      ['Ondine', 'Azuria', 'water', 'Badge Cascade', 2, ['staryu', 'starmie', 'starmie']],
      ['Major Bob', 'Carmin sur Mer', 'electric', 'Badge Foudre', 3, ['voltorb', 'pikachu', 'raichu']],
      ['Érika', 'Céladopole', 'grass', 'Badge Prisme', 4, ['tangela', 'victreebel', 'vileplume']],
      ['Koga', 'Parmanie', 'poison', 'Badge Âme', 5, ['koffing', 'muk', 'weezing']],
      ['Morgane', 'Safrania', 'psychic', 'Badge Marais', 6, ['mr-mime', 'venomoth', 'alakazam']],
      ['Auguste', 'Cramois’Île', 'fire', 'Badge Volcan', 7, ['magmar', 'rapidash', 'arcanine']],
      ['Giovanni', 'Jadielle', 'ground', 'Badge Terre', 8, ['nidoqueen', 'nidoking', 'rhydon']],
    ],
    league: [
      L('Olga', 'ice', ['cloyster', 'jynx', 'lapras'], 'Plateau Indigo'),
      L('Aldo', 'fighting', ['hitmonchan', 'hitmonlee', 'machamp'], 'Plateau Indigo'),
      L('Agatha', 'ghost', ['arbok', 'golbat', 'gengar'], 'Plateau Indigo'),
      L('Peter', 'dragon', ['gyarados', 'aerodactyl', 'dragonite'], 'Plateau Indigo'),
      L('Blue', 'normal', ['pidgeot', 'alakazam', 'charizard'], 'Plateau Indigo'),
    ],
  },
  {
    name: 'Johto',
    gymTitle: 'Champion d’Arène',
    gyms: [
      ['Albert', 'Mauville', 'flying', 'Badge Zéphyr', 9, ['hoothoot', 'pidgeotto', 'noctowl']],
      ['Hector', 'Écorcia', 'bug', 'Badge Essaim', 10, ['metapod', 'kakuna', 'scyther']],
      ['Blanche', 'Doublonville', 'normal', 'Badge Plaine', 11, ['clefairy', 'furret', 'miltank']],
      ['Mortimer', 'Rosalia', 'ghost', 'Badge Brume', 12, ['gastly', 'haunter', 'gengar']],
      ['Chuck', 'Irisia', 'fighting', 'Badge Choc', 13, ['primeape', 'machoke', 'poliwrath']],
      ['Jasmine', 'Oliville', 'steel', 'Badge Minéral', 14, ['magnemite', 'magneton', 'steelix']],
      ['Frédo', 'Acajou', 'ice', 'Badge Glacier', 15, ['seel', 'dewgong', 'piloswine']],
      ['Sandra', 'Ébènelle', 'dragon', 'Badge Lever', 16, ['dragonair', 'kingdra', 'dragonite']],
    ],
    league: [
      L('Clément', 'psychic', ['xatu', 'slowbro', 'jynx']),
      L('Koga', 'poison', ['ariados', 'weezing', 'crobat']),
      L('Aldo', 'fighting', ['hitmontop', 'hitmonlee', 'machamp']),
      L('Marion', 'dark', ['murkrow', 'houndoom', 'umbreon']),
      L('Peter', 'dragon', ['aerodactyl', 'charizard', 'dragonite']),
    ],
  },
  {
    name: 'Hoenn',
    gymTitle: 'Champion d’Arène',
    gyms: [
      ['Roxanne', 'Mérouville', 'rock', 'Badge Roche', 17, ['geodude', 'graveler', 'nosepass']],
      ['Bastien', 'Myokara', 'fighting', 'Badge Poing', 18, ['machop', 'meditite', 'hariyama']],
      ['Voltère', 'Lavandia', 'electric', 'Badge Dynamo', 19, ['voltorb', 'magneton', 'manectric']],
      ['Adriane', 'Vermilava', 'fire', 'Badge Chaleur', 20, ['numel', 'camerupt', 'torkoal']],
      ['Norman', 'Clémenti-Ville', 'normal', 'Badge Balance', 21, ['spinda', 'vigoroth', 'slaking']],
      ['Alizée', 'Cimetronelle', 'flying', 'Badge Plume', 22, ['pelipper', 'skarmory', 'altaria']],
      ['Lévy & Tatia', 'Algatia', 'psychic', 'Badge Esprit', 23, ['lunatone', 'solrock', 'xatu']],
      ['Marc', 'Atalanopolis', 'water', 'Badge Pluie', 24, ['luvdisc', 'whiscash', 'milotic']],
    ],
    league: [
      L('Damien', 'dark', ['mightyena', 'sableye', 'absol']),
      L('Spectra', 'ghost', ['sableye', 'banette', 'dusclops']),
      L('Glacia', 'ice', ['sealeo', 'glalie', 'walrein']),
      L('Aragon', 'dragon', ['altaria', 'flygon', 'salamence']),
      L('Pierre Rochard', 'steel', ['skarmory', 'aggron', 'metagross']),
    ],
  },
  {
    name: 'Sinnoh',
    gymTitle: 'Champion d’Arène',
    gyms: [
      ['Pierrick', 'Charbourg', 'rock', 'Badge Charbon', 25, ['geodude', 'onix', 'cranidos']],
      ['Flo', 'Vestigion', 'grass', 'Badge Forêt', 26, ['cherubi', 'turtwig', 'roserade']],
      ['Mélina', 'Voilaroc', 'fighting', 'Badge Pavé', 27, ['meditite', 'machoke', 'lucario']],
      ['Lovis', 'Verchamps', 'water', 'Badge Palustre', 28, ['gyarados', 'quagsire', 'floatzel']],
      ['Kiméra', 'Unionpolis', 'ghost', 'Badge Relique', 29, ['drifblim', 'mismagius', 'gengar']],
      ['Charles', 'Joliberges', 'steel', 'Badge Mine', 30, ['bronzor', 'steelix', 'bastiodon']],
      ['Gladys', 'Frimapic', 'ice', 'Badge Glaçon', 31, ['sneasel', 'froslass', 'abomasnow']],
      ['Tanguy', 'Rivamar', 'electric', 'Badge Phare', 32, ['raichu', 'luxray', 'electivire']],
    ],
    league: [
      L('Aaron', 'bug', ['yanmega', 'scizor', 'drapion']),
      L('Terry', 'ground', ['hippowdon', 'golem', 'rhyperior']),
      L('Adrien', 'fire', ['rapidash', 'infernape', 'magmortar']),
      L('Lucio', 'psychic', ['mr-mime', 'alakazam', 'gallade']),
      L('Cynthia', 'dragon', ['spiritomb', 'lucario', 'garchomp']),
    ],
  },
  {
    name: 'Unys',
    gymTitle: 'Champion d’Arène',
    gyms: [
      ['Rachid, Noa & Armando', 'Ogoesse', 'normal', 'Badge Triple', 33, ['pansage', 'pansear', 'panpour']],
      ['Aloé', 'Maillard', 'normal', 'Badge Basique', 34, ['lillipup', 'herdier', 'watchog']],
      ['Artie', 'Volucité', 'bug', 'Badge Élytre', 36, ['sewaddle', 'dwebble', 'leavanny']],
      ['Inezia', 'Méanville', 'electric', 'Badge Volt', 37, ['emolga', 'blitzle', 'zebstrika']],
      ['Bardane', 'Port Yoneuve', 'ground', 'Badge Sismique', 38, ['drilbur', 'krokorok', 'excadrill']],
      ['Carolina', 'Parsemille', 'flying', 'Badge Jet', 39, ['ducklett', 'unfezant', 'swanna']],
      ['Zhu', 'Flocombe', 'ice', 'Badge Stalactite', 40, ['vanillish', 'cryogonal', 'beartic']],
      ['Iris', 'Janusia', 'dragon', 'Badge Légende', 41, ['fraxure', 'druddigon', 'haxorus']],
    ],
    league: [
      L('Anis', 'ghost', ['cofagrigus', 'golurk', 'chandelure']),
      L('Kunz', 'fighting', ['throh', 'sawk', 'conkeldurr']),
      L('Percila', 'dark', ['liepard', 'krookodile', 'bisharp']),
      L('Pieris', 'psychic', ['reuniclus', 'gothitelle', 'sigilyph']),
      L('Goyah', 'bug', ['escavalier', 'druddigon', 'volcarona']),
    ],
  },
  {
    name: 'Kalos',
    gymTitle: 'Champion d’Arène',
    gyms: [
      ['Violette', 'Neuvartault', 'bug', 'Badge Insecte', 43, ['surskit', 'masquerain', 'vivillon']],
      ['Lino', 'Relifac-le-Haut', 'rock', 'Badge Falaise', 44, ['amaura', 'tyrunt', 'tyrantrum']],
      ['Cornélia', 'Yantreizh', 'fighting', 'Badge Lutte', 45, ['mienfoo', 'machoke', 'lucario']],
      ['Amaro', 'Port Tempères', 'grass', 'Badge Plante', 46, ['jumpluff', 'weepinbell', 'gogoat']],
      ['Lem', 'Illumis', 'electric', 'Badge Tension', 47, ['emolga', 'magneton', 'heliolisk']],
      ['Valériane', 'Romant-sous-Bois', 'fairy', 'Badge Fée', 48, ['mawile', 'mr-mime', 'sylveon']],
      ['Astera', 'Flusselles', 'psychic', 'Badge Psy', 49, ['sigilyph', 'slowking', 'meowstic']],
      ['Urup', 'Auffrac-les-Congères', 'ice', 'Badge Iceberg', 50, ['abomasnow', 'cryogonal', 'avalugg']],
    ],
    league: [
      L('Malva', 'fire', ['pyroar', 'torkoal', 'talonflame']),
      L('Narcisse', 'water', ['clawitzer', 'starmie', 'barbaracle']),
      L('Thyméo', 'steel', ['klefki', 'probopass', 'aegislash']),
      L('Dracéna', 'dragon', ['dragalge', 'altaria', 'noivern']),
      L('Dianthéa', 'fairy', ['tyrantrum', 'goodra', 'gardevoir']),
    ],
  },
  {
    // Alola has no gyms in the games: the four Kahunas' Grand Trials replace them. The games give no badges for them, so
    // these four (ids 100-103) are original drawings made for this game.
    name: 'Alola',
    gymTitle: 'Doyen',
    gyms: [
      [
        'Pectorius',
        'Mele-Mele',
        'fighting',
        'Grande Épreuve de Mele-Mele',
        100,
        ['crabrawler', 'hariyama', 'primeape'],
      ],
      ['Alyxia', 'Akala', 'rock', 'Grande Épreuve d’Akala', 101, ['nosepass', 'boldore', 'lycanroc']],
      ['Danh', 'Ula-Ula', 'dark', 'Grande Épreuve d’Ula-Ula', 102, ['sableye', 'krokorok', 'persian']],
      ['Paulie', 'Poni', 'ground', 'Grande Épreuve de Poni', 103, ['dugtrio', 'gastrodon', 'mudsdale']],
    ],
    league: [
      L('Molène', 'steel', ['bisharp', 'magnezone', 'metagross']),
      L('Alyxia', 'rock', ['probopass', 'carbink', 'lycanroc']),
      L('Margie', 'ghost', ['sableye', 'dhelmise', 'palossand']),
      L('Kahili', 'flying', ['skarmory', 'crobat', 'toucannon']),
      L('Euphorbe', 'normal', ['lycanroc', 'ninetales', 'incineroar']),
    ],
  },
  {
    name: 'Galar',
    gymTitle: 'Champion d’Arène',
    gyms: [
      ['Percy', 'Greenbury', 'grass', 'Badge Plante', 51, ['wooloo', 'gossifleur', 'eldegoss']],
      ['Donna', 'Skifford', 'water', 'Badge Eau', 52, ['goldeen', 'arrokuda', 'drednaw']],
      ['Kabu', 'Motorby', 'fire', 'Badge Feu', 53, ['ninetales', 'arcanine', 'centiskorch']],
      ['Faïza', 'Old Chister', 'fighting', 'Badge Combat', 54, ['hitmontop', 'grapploct', 'machamp']],
      ['Sally', 'Corrifey', 'fairy', 'Badge Fée', 56, ['mawile', 'togekiss', 'alcremie']],
      ['Chaz', 'Ludester', 'rock', 'Badge Roche', 57, ['barbaracle', 'shuckle', 'coalossal']],
      ['Peterson', 'Smashings', 'dark', 'Badge Ténèbres', 59, ['scrafty', 'malamar', 'obstagoon']],
      ['Roy', 'Kickenham', 'dragon', 'Badge Dragon', 60, ['gigalith', 'sandaconda', 'duraludon']],
    ],
    // Galar has no Elite Four: the Champion Cup
    league: [
      L('Rosemary', 'dark', ['liepard', 'toxicroak', 'grimmsnarl'], 'Coupe des Champions'),
      L('Travis', 'fairy', ['gardevoir', 'mawile', 'hatterene'], 'Coupe des Champions'),
      L('Nabil', 'normal', ['dubwool', 'corviknight', 'snorlax'], 'Coupe des Champions'),
      L('Tarak', 'dragon', ['aegislash', 'dragapult', 'charizard'], 'Coupe des Champions'),
    ],
  },
  {
    name: 'Paldea',
    gymTitle: 'Champion d’Arène',
    gyms: [
      ['Éra', 'Sevaro', 'bug', 'Badge Insecte', 70, ['nymble', 'tarountula', 'teddiursa']],
      ['Colza', 'Cuencia', 'grass', 'Badge Plante', 71, ['petilil', 'smoliv', 'arboliva']],
      ['Mashynn', 'Levalendura', 'electric', 'Badge Électrik', 72, ['luxio', 'wattrel', 'bellibolt']],
      ['Kombu', 'Jarramanca', 'water', 'Badge Eau', 73, ['wugtrio', 'crabominable', 'veluza']],
      ['Okuba', 'Mezclamora', 'normal', 'Badge Normal', 74, ['komala', 'dudunsparce', 'staraptor']],
      ['Laïm', 'Frigao', 'ghost', 'Badge Spectre', 75, ['banette', 'mimikyu', 'houndstone']],
      ['Tully', 'Alforneira', 'psychic', 'Badge Psy', 76, ['farigiraf', 'gardevoir', 'espathra']],
      ['Grusha', 'Mont Nappé', 'ice', 'Badge Glace', 77, ['frosmoth', 'cetitan', 'altaria']],
    ],
    league: [
      L('Cayenn', 'ground', ['whiscash', 'camerupt', 'clodsire']),
      L('Popi', 'steel', ['copperajah', 'magnezone', 'tinkaton']),
      L('Okuba', 'flying', ['tropius', 'flamigo', 'staraptor']),
      L('Hassa', 'dragon', ['noivern', 'haxorus', 'baxcalibur']),
      L('Alisma', 'rock', ['espathra', 'gogoat', 'kingambit']),
    ],
  },
];

/** Battle background by gym type (pixel art terrains); Leagues use the official HD arena */
const BG_BY_TYPE: Record<TypeSlug, string> = {
  rock: 'mountain',
  water: 'beachshore',
  electric: 'thunderplains',
  grass: 'forest',
  poison: 'dampcave',
  psychic: 'city',
  fire: 'volcanocave',
  ground: 'desert',
  flying: 'meadow',
  bug: 'forest',
  normal: 'route',
  ghost: 'deepsea',
  fighting: 'mountain',
  steel: 'city',
  ice: 'icecave',
  dragon: 'earthycave',
  dark: 'dampcave',
  fairy: 'meadow',
};

/** Progression curve (balancing lives here, see also balance.ts) */
export const GYM_CURVE = {
  /** The 112 fights form ONE continuous ramp: each one is a little harder than the previous */
  startLevel: 6,
  endLevel: 98,
  /** < 1: fast at the start (new players level quickly), slower and harder near the end */
  curvePower: 0.68,
  /** Stars of the enemies go from ★1 up to this (a fully fused ★6 player team can beat the last fight) */
  /** Enemies stay unfused until this progress, then gain stars up to maxStars: the end needs FUSED Pokémon */
  starsFrom: 0.3,
  maxStars: 4,
  leagueLevelBonus: 2,
  championLevelBonus: 2,
  /** Past this progress, enemies get a small stat boost (levels are already capped at 100) */
  boostFrom: 0.9,
  boostSlope: 0.3,
  boostMax: 1.06,
  /** Each region restarts ~sawAmplitude lower and ends higher (a fresh start, then a climb) */
  sawAmplitude: 0.24,
  /** From midRampFrom to midRampTo the enemies get a growing stat bonus up to midBoost: matching their level is no longer enough */
  midRampFrom: 0.05,
  midRampTo: 0.7,
  midBoost: 0.1,
  /** Duo gyms (2 Pokémon) get this extra stat bonus so they are not easier than the others */
  duoBoost: 0.05,
  /** Enemy levels never go above this (the rest becomes a stat boost) */
  levelCap: 100,
  /**
   * Teams are faithful to the games, so their species differ a lot in strength. The level is adjusted by the
   * team's average base stat total compared with the expected one at this point of the ramp,
   * so the DIFFICULTY (not the level) rises smoothly.
   */
  refBstStart: 340,
  refBstEnd: 560,
  bstAdjustMin: 0.5,
  bstAdjustMax: 1.3,
  /** Money of a first clear: about 15 Poké Balls at the first gym (1 500 ₽), up to ~25 000 ₽ at the last gyms, ×1.25 / ×2.5 for the League / the Champion */
  moneyBase: 1500,
  moneyRange: 24000,
  moneyPower: 1.6,
};

const slugToId = new Map(SPECIES.map((s) => [s.slug, s.id]));
const SPECIES_BY_ID = new Map(SPECIES.map((s) => [s.id, s]));
function speciesId(slug: string): number {
  const id = slugToId.get(slug);
  if (!id) throw new Error(`Unknown species slug in gyms: ${slug}`);
  return id;
}

const TOTAL_FIGHTS = REGIONS.reduce((n, r) => n + r.gyms.length + r.league.length, 0);

function build(): Gym[] {
  const out: Gym[] = [];
  REGIONS.forEach((region, r) => {
    const rows = [
      ...region.gyms.map((g) => ({ g, league: false })),
      ...region.league.map((g) => ({ g, league: true })),
    ];
    rows.forEach(({ g, league }, step) => {
      const [leader, city, type, badge, badgeSprite, slugs] = g;
      const isChampion = league && step === rows.length - 1;
      const t = out.length / (TOTAL_FIGHTS - 1);
      const slotIds = g[5].map(speciesId);
      const size = region.easyStart && step < 2 ? 2 : 3;
      const teamIds = slotIds.slice(0, size);
      const avgBst =
        teamIds.reduce((sum, id) => sum + (SPECIES_BY_ID.get(id)?.bst ?? 450), 0) / teamIds.length;
      const refBst = GYM_CURVE.refBstStart + (GYM_CURVE.refBstEnd - GYM_CURVE.refBstStart) * t;
      const adjust = Math.min(GYM_CURVE.bstAdjustMax, Math.max(GYM_CURVE.bstAdjustMin, refBst / avgBst));
      const baseLevel =
        GYM_CURVE.startLevel + (GYM_CURVE.endLevel - GYM_CURVE.startLevel) * t ** GYM_CURVE.curvePower;
      // Position inside the region: the ramp dips at the start of each region and peaks at its League
      const u = rows.length > 1 ? step / (rows.length - 1) : 1;
      const wanted = baseLevel * adjust * (1 + GYM_CURVE.sawAmplitude * (u - 0.5));
      const bonus = isChampion ? GYM_CURVE.championLevelBonus : league ? GYM_CURVE.leagueLevelBonus : 0;
      const level = Math.max(2, Math.min(GYM_CURVE.levelCap, Math.round(wanted) + bonus));
      // What the level cap cannot express is added as a stat boost (weak teams late in the ramp)
      const overflow = Math.max(1, (wanted + bonus) / GYM_CURVE.levelCap);
      // The bonus peaks at midRampTo, then eases down: the end is already hard through levels and stars
      const rise = Math.min(
        1,
        Math.max(0, (t - GYM_CURVE.midRampFrom) / (GYM_CURVE.midRampTo - GYM_CURVE.midRampFrom)),
      );
      const fall =
        t > GYM_CURVE.midRampTo ? ((t - GYM_CURVE.midRampTo) / (1 - GYM_CURVE.midRampTo)) * 0.55 : 0;
      const mid = GYM_CURVE.midBoost * rise * (1 - fall);
      const lateBoost = Math.min(
        GYM_CURVE.boostMax,
        overflow * (1 + Math.max(0, t - GYM_CURVE.boostFrom) * GYM_CURVE.boostSlope),
      );
      const stars =
        t < GYM_CURVE.starsFrom
          ? 1
          : Math.min(
              GYM_CURVE.maxStars,
              2 +
                Math.floor(
                  ((t - GYM_CURVE.starsFrom) / (1 - GYM_CURVE.starsFrom)) * (GYM_CURVE.maxStars - 1),
                ),
            );
      const style: Gym['style'] = isChampion
        ? 'ace'
        : size === 3 && step % 4 === 2 && t > 0.1
          ? 'duo'
          : step % 4 === 3 || (league && step === rows.length - 2)
            ? 'ace'
            : 'trio';
      // The ace's lead grows with progress: a small edge early, a real threat at the end
      const boost =
        Math.round(Math.max(lateBoost, 1 + mid) * (style === 'duo' ? 1 + GYM_CURVE.duoBoost : 1) * 1000) /
        1000;
      const aceBonus = Math.round(1 + 3 * t);
      const mon = (slug: string, lv: number, st: number): BattleMon => ({
        speciesId: speciesId(slug),
        level: Math.max(2, Math.min(GYM_CURVE.levelCap, lv)),
        stars: Math.min(GYM_CURVE.maxStars, st),
        ...(boost > 1 ? { boost } : {}),
      });
      const team: BattleMon[] =
        style === 'duo'
          ? // Two Pokémon (the 2nd and 3rd of the roster), tougher than the usual trio members
            slugs.slice(1, 3).map((slug) => mon(slug, level + 3, stars))
          : style === 'ace'
            ? // Warm-ups below the curve, then an ace clearly above it
              slugs
                .slice(0, size)
                .map((slug, i) =>
                  i === size - 1
                    ? mon(slug, level + aceBonus, t < GYM_CURVE.starsFrom ? stars : stars + 1)
                    : mon(slug, level - aceBonus + 1 + i, stars),
                )
            : slugs.slice(0, size).map((slug, i) => mon(slug, level - (size - 1 - i), stars));
      const role = isChampion ? 2.5 : league ? 1.25 : 1;
      const money = Math.round(
        (GYM_CURVE.moneyBase + GYM_CURVE.moneyRange * t ** GYM_CURVE.moneyPower) * role,
      );
      const lastGym = !league && step === region.gyms.length - 1;
      // Balls are the real currency: early fights give plain Poké Balls, Super Balls come later, Hyper Balls
      // only from the third region on, and a Master Ball is kept for each region's Champion
      const balls: Partial<Record<BallType, number>> = isChampion
        ? { great: 4, ultra: 1 + Math.floor(r / 3), master: 1 }
        : league
          ? { great: 3 + Math.floor(r / 2), ...(r >= 2 ? { ultra: 1 } : {}) }
          : lastGym
            ? { great: 3, ...(r >= 2 ? { ultra: 1 } : {}) }
            : r === 0
              ? [{ poke: 5 }, { poke: 3, great: 1 }, { poke: 5 }][step % 3]!
              : r < 3
                ? [{ great: 1, poke: 3 }, { poke: 5, great: 1 }, { great: 2 }][step % 3]!
                : [{ great: 3 }, { great: 2, ultra: 1 }, { great: 4 }][step % 3]!;
      out.push({
        index: out.length,
        region: region.name,
        regionIndex: r,
        step,
        leader,
        title: isChampion
          ? region.name === 'Paldea'
            ? 'Maîtresse en Chef'
            : 'Maître de la Ligue'
          : league
            ? region.name === 'Galar'
              ? 'Coupe des Champions'
              : 'Conseil 4'
            : region.gymTitle,
        city,
        type,
        badge,
        badgeSprite,
        isLeague: league,
        isChampion,
        bg: league ? 'hd-elite4drake' : BG_BY_TYPE[type],
        style,
        team,
        reward: { pokedollars: money, balls },
      });
    });
  });
  return out;
}

export const GYMS: Gym[] = build();
export const REGION_NAMES = REGIONS.map((r) => r.name);
/** Number of gyms needed to finish each region (cumulative) */
export const REGION_END = REGIONS.map((_, r) => GYMS.filter((g) => g.regionIndex <= r).length);

/**
 * HARD mode: once every Arena is cleared, the same 112 fights come back much harder, in the same order. The enemies start
 * where the normal ones end (a high level, fused Pokémon) and keep climbing, with a stat boost that grows over the ramp.
 * Each has its own progress (`hardBadges`), badges and bigger rewards.
 */
export const HARD_GYM = {
  levelFrom: 92,
  levelTo: 100,
  /** Stars of the enemies at the first and at the last fight (an ace gets one more) */
  starsFrom: 4,
  starsTo: 6,
  /** Stat boost of every enemy Pokémon at the first and at the last fight */
  boostFrom: 1.15,
  boostTo: 1.7,
  /** First clear: money × this, Balls × this, rounded (so a Champion pays 2 Master Balls) */
  moneyFactor: 4,
  ballFactor: 2,
  /** A won rematch pays the normal rematch money × this */
  repeatFactor: 2,
};

interface Ramp {
  levelFrom: number;
  levelTo: number;
  starsFrom: number;
  starsTo: number;
  /** Stat boost at the first and at the last fight (a straight line between the two) */
  boostFrom?: number;
  boostTo?: number;
  /**
   * Instead of a boost: the average power the enemies of each fight must have, by fight index (a straight line between the
   * points). The boost of each team is set to reach it, so the power shown to the player climbs steadily whatever the
   * species and the size of the teams.
   */
  powerCurve?: [index: number, power: number][];
  moneyFactor: number;
  /** The first clear never pays less than this (by fight index, straight lines between the points) */
  moneyFloor?: [index: number, pokedollars: number][];
  ballFactor: number;
  /** Every enemy is at the level of the ramp, the warm-ups of a team included */
  flatLevel?: boolean;
  /** Every enemy is fully evolved (the last stage of its line), as the Pokémon of the late game are */
  finals?: boolean;
  /** The enemies that have a Mega Evolution (or a Primal Reversion) come in that form */
  megas?: boolean;
}

/** The Mega Evolutions and Primal Reversions of each species, by species (a species can have several: X, Y…) */
const MEGA_FORMS = new Map<number, number[]>();
for (const f of FORMS)
  if (f.formOf && /^(Méga|Primal)/.test(f.formLabel ?? '')) {
    const list = MEGA_FORMS.get(f.formOf) ?? [];
    list.push(f.id);
    MEGA_FORMS.set(f.formOf, list);
  }

/** The last stage of the evolution line of a species (the first branch when there are several; never an alternate form) */
function finalStage(id: number): number {
  let cur = id;
  for (let i = 0; i < 4; i++) {
    const next = SPECIES_BY_ID.get(cur)?.evolvesTo.find((e) => SPECIES_BY_ID.has(e));
    if (next === undefined) break;
    cur = next;
  }
  return cur;
}

/** y at x on the straight lines between the points (sorted by x), flat beyond the ends */
function interpolate(points: [number, number][], x: number) {
  if (x <= points[0]![0]) return points[0]![1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i]!;
    const [x0, y0] = points[i - 1]!;
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return points[points.length - 1]![1];
}

/** The same Arena at another difficulty: its team keeps its shape (warm-ups below, an ace above) on the ramp of that mode */
function scaledGym(g: Gym, ramp: Ramp): Gym {
  const t = g.index / Math.max(1, GYMS.length - 1);
  const baseLevel = ramp.levelFrom + (ramp.levelTo - ramp.levelFrom) * t ** 0.8;
  const topLevel = Math.max(...g.team.map((m) => m.level));
  const lowStars = Math.min(...g.team.map((m) => m.stars));
  const stars = Math.min(6, Math.round(ramp.starsFrom + (ramp.starsTo - ramp.starsFrom) * t));
  const boostLine = (ramp.boostFrom ?? 1) + ((ramp.boostTo ?? 1) - (ramp.boostFrom ?? 1)) * t;
  const team = g.team.map((m, i) => ({
    ...m,
    // (some Arenas already boost their team: the mode sets its own boost below)
    boost: 1,
    // Several Megas for one species (Charizard X / Y): one by Arena, so the choice does not always fall on the same
    speciesId: (() => {
      const base = ramp.finals ? finalStage(m.speciesId) : m.speciesId;
      const megas = ramp.megas ? MEGA_FORMS.get(base) : undefined;
      return megas ? megas[(g.index + i) % megas.length]! : base;
    })(),
    level: ramp.flatLevel
      ? Math.round(baseLevel)
      : Math.max(2, Math.min(100, Math.round(baseLevel + (m.level - topLevel)))),
    stars: Math.min(6, stars + (m.stars > lowStars ? 1 : 0)),
  }));
  let boost = boostLine;
  if (ramp.powerCurve) {
    const target = interpolate(ramp.powerCurve, g.index);
    boost = target / Math.max(1, averagePower(team));
  }
  boost = Math.round(boost * 1000) / 1000;
  return {
    ...g,
    team: team.map((m) => ({ ...m, boost })),
    reward: {
      pokedollars: Math.max(
        g.reward.pokedollars * ramp.moneyFactor,
        ramp.moneyFloor ? Math.round(interpolate(ramp.moneyFloor, g.index)) : 0,
      ),
      balls: Object.fromEntries(
        Object.entries(g.reward.balls).map(([b, n]) => [b, Math.round((n ?? 0) * ramp.ballFactor)]),
      ) as Gym['reward']['balls'],
    },
  };
}
const hardGym = (g: Gym) => scaledGym(g, HARD_GYM);
export const GYMS_HARD: Gym[] = GYMS.map(hardGym);

/**
 * EXTREME mode: once every Hard Arena is cleared, the same 112 fights come back a third time. Every enemy is level 100 and
 * at 6 stars, and the stat boost starts above where the Hard one ends and keeps climbing. It is made for awakened
 * Pokémon: the awakening ranks are unlocked by clearing parts of it (see `AWAKENING_BADGES`). Own progress (`extremeBadges`).
 */
export const EXTREME_GYM = {
  levelFrom: 100,
  levelTo: 100,
  starsFrom: 6,
  starsTo: 6,
  /**
   * The average power of the enemies of each fight, by fight index: it only goes up, so the number shown to the player
   * climbs fight after fight. It is set from what a team of 6-star Pokémon (the ones players have when they get here),
   * choosing the right types and holding the awakening rank of that part, can beat 7 times out of 10: no awakening for the
   * first fights, then rank 1 until the end of Johto (26), rank 2 until Sinnoh (52), rank 3 until Kalos (78), rank 4 after.
   * (The species of each Arena make some fights harder or easier than their power says: about a quarter of them ask for
   * one more rank, so the whole stays beatable without ever needing the rank that the fight itself unlocks.)
   */
  powerCurve: [
    [0, 2950],
    [8, 3100],
    [25, 3550],
    [51, 4100],
    [77, 4800],
    [111, 6200],
  ] as [number, number][],
  flatLevel: true,
  finals: true,
  megas: true,
  /** First clear: money × this, Balls × this */
  moneyFactor: 8,
  /**
   * But the early fights (whose base reward is tiny) pay more than 12 000 ₽ when the mode changes, without jumping straight to
   * the 150 000 ₽ of the last Hard fights: the floor climbs from 50 000 ₽ and meets the × factor above around the 52nd fight,
   * which takes over from there.
   */
  moneyFloor: [
    [0, 50_000],
    [25, 90_000],
    [51, 170_000],
  ] as [number, number][],
  ballFactor: 3,
  /** A won rematch pays the normal rematch money × this */
  repeatFactor: 3,
};
export const GYMS_EXTREME: Gym[] = GYMS.map((g) => scaledGym(g, EXTREME_GYM));

/** The three difficulties of the Arenas */
export type GymMode = 'normal' | 'hard' | 'extreme';
export const GYMS_BY_MODE: Record<GymMode, Gym[]> = { normal: GYMS, hard: GYMS_HARD, extreme: GYMS_EXTREME };

/**
 * Badges needed to awaken to each rank (index = rank reached − 1), on top of the XP and the Baies:
 * rank 1: every Hard Arena; rank 2: Kanto and Johto in Extreme; rank 3: Hoenn and Sinnoh; rank 4: Unys and Kalos;
 * rank 5: the whole Extreme mode.
 */
export interface AwakeningBadges {
  mode: 'hard' | 'extreme';
  /** Arenas of the mode to have beaten */
  badges: number;
  /** What it means for the player, after « il faut… » (« battre Alisma… en mode Hard », « finir Kanto et Johto en mode Extrême »…) */
  label: string;
}
const regionEnd = (name: string) => REGION_END[REGION_NAMES.indexOf(name)]!;
export const AWAKENING_BADGES: AwakeningBadges[] = [
  {
    mode: 'hard',
    badges: GYMS.length,
    label: 'battre Alisma, la dernière dresseuse de Paldea, en mode Hard',
  },
  { mode: 'extreme', badges: regionEnd('Johto'), label: 'finir Kanto et Johto en mode Extrême' },
  { mode: 'extreme', badges: regionEnd('Sinnoh'), label: 'finir Hoenn et Sinnoh en mode Extrême' },
  { mode: 'extreme', badges: regionEnd('Kalos'), label: 'finir Unys et Kalos en mode Extrême' },
  {
    mode: 'extreme',
    badges: GYMS.length,
    label: 'battre Alisma, la dernière dresseuse de Paldea, en mode Extrême',
  },
];
/** The badge condition to reach `rank` (1 to 5) and whether the given progress meets it */
export function awakeningBadgeCheck(rank: number, hardBadges: number, extremeBadges: number) {
  const need = AWAKENING_BADGES[rank - 1];
  if (!need) return { need: null, ok: true };
  return { need, ok: (need.mode === 'hard' ? hardBadges : extremeBadges) >= need.badges };
}
