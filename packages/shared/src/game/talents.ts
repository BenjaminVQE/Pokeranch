/**
 * Partner talents. Only the partner's talent applies, to the whole team.
 * Each official talent is reproduced as closely as the auto-battle allows; talents that act outside
 * battle in the games (finding items, fleeing…) are turned into PokéRanch rewards.
 */
import { TALENT_BONUS as T } from '../config/balance';
import { getSpecies } from '../data';
import abilitiesJson from '../data/abilities.json';
import type { AbilityData, StatKey, TypeSlug } from '../types/pokemon';

export const ABILITIES = abilitiesJson as AbilityData[];
const abilityName = new Map(ABILITIES.map((a) => [a.slug, a.name]));

export type Status = 'par' | 'brn' | 'psn';
export type Weather = 'sun' | 'rain' | 'sand' | 'hail';

/** Modifiers applied to one side of a battle */
export interface SideMods {
  /** Flat bonus to moves of a type */
  typeDamage: Partial<Record<TypeSlug, number>>;
  /** Extra bonus to moves of a type when the attacker is below 1/3 HP (Brasier, Torrent…) */
  pinch: { type: TypeSlug; pct: number } | null;
  stat: Partial<Record<StatKey, number>>;
  critBonus: number;
  /** Extra critical damage (Sniper) */
  critDamage: number;
  /** Accuracy multiplier bonus (negative = malus) */
  accuracyBonus: number;
  /** Types this side is immune to */
  immuneTypes: TypeSlug[];
  /** Damage reduction taken from a type (Isograisse…) */
  resist: Partial<Record<TypeSlug, number>>;
  /** Reduction of super effective damage taken (Filtre, Solide Roc) */
  superEffectiveReduction: number;
  /** Reduction of damage taken at full HP (Multiécaille) */
  fullHpReduction: number;
  /** Survive a lethal hit at full HP with 1 HP, once per Pokémon (Fermeté) */
  sturdy: boolean;
  /** Bonus for moves with power <= 60 (Technicien) */
  weakMoveBoost: number;
  /** Bonus for biting moves (Mâchoire Forte) */
  biteBoost: number;
  /** Status inflicted to an opponent hitting this side with a physical move */
  contactStatus: { status: Status; chance: number } | null;
  /** No damage from sandstorm / hail */
  weatherImmune: boolean;
  /** Fraction of the damage dealt that is healed (Vampirisme) */
  lifesteal: number;
  /** Fraction of max HP healed at the end of each turn */
  regen: number;
  /** Bonus damage against targets at or below `below` of their HP (Coup de grâce) */
  execute: { below: number; pct: number } | null;
  /** Bonus damage of the first attack of each Pokémon after it enters (Entrée fracassante) */
  opening: number;
  /** Bonus damage per fallen teammate, up to 2 (Rage de survivant) */
  revenge: number;
  /** Reduction of the first hit each Pokémon takes (Bouclier d'entrée) */
  shield: number;
  /** Fraction of physical damage taken that is returned to the attacker (Épines) */
  reflect: number;
  /** Not very effective hits count as neutral (Brise Moule, Querelleur) */
  resistBreak: boolean;
  /** Once per Pokémon, heals this fraction of max HP when falling to 25 % HP or less (Dernier souffle) */
  lastStand: number;
}

export const emptyMods = (): SideMods => ({
  typeDamage: {},
  pinch: null,
  stat: {},
  critBonus: 0,
  critDamage: 0,
  accuracyBonus: 0,
  immuneTypes: [],
  resist: {},
  superEffectiveReduction: 0,
  fullHpReduction: 0,
  sturdy: false,
  weakMoveBoost: 0,
  biteBoost: 0,
  contactStatus: null,
  weatherImmune: false,
  lifesteal: 0,
  regen: 0,
  execute: null,
  opening: 0,
  revenge: 0,
  shield: 0,
  reflect: 0,
  resistBreak: false,
  lastStand: 0,
});

/** Rewards bonuses (outside the battle itself) */
export interface TalentRewards {
  xp: number;
  money: number;
  /** Chance to find a Poké Ball after a victory (Ramassage) */
  ballChance: number;
}

export interface TalentDef {
  /** Modifies the player's side */
  mine?: (m: SideMods) => void;
  /** Modifies the enemy side */
  theirs?: (m: SideMods) => void;
  weather?: Weather;
  rewards?: Partial<TalentRewards>;
  /** Ceiling of the damage reduction this talent gives, whatever the stars (it would reach −90 % at 6 stars otherwise) */
  resistCap?: number;
  description: string;
}

const pct = (x: number) => `${Math.round(x * 100)} %`;

// ---- Builders -------------------------------------------------------------
// A talent is one or two effects. `fx(a, b)` combines them, so two talents rarely end up identical.
const pinch = (type: TypeSlug, typeName: string): TalentDef => ({
  mine: (m) => {
    m.typeDamage[type] = T.pinchBase;
    m.pinch = { type, pct: T.pinchBonus };
  },
  description: `Attaques ${typeName} +${pct(T.pinchBase)}, et +${pct(T.pinchBonus)} de plus sous un tiers des PV`,
});
const typeBoost = (type: TypeSlug, value = T.typeDamage): TalentDef => ({
  mine: (m) => (m.typeDamage[type] = (m.typeDamage[type] ?? 0) + value),
  description: `Attaques ${TYPE_FR[type]} +${pct(value)}`,
});
const immune = (type: TypeSlug): TalentDef => ({
  mine: (m) => m.immuneTypes.push(type),
  description: `Immunité aux attaques ${TYPE_FR[type]}`,
});
const statUp = (stat: StatKey, value = T.stat): TalentDef => ({
  mine: (m) => (m.stat[stat] = (m.stat[stat] ?? 0) + value),
  description: `${STAT_FR[stat]} +${pct(value)}`,
});
const foeDown = (stat: StatKey, value = T.enemyStat): TalentDef => ({
  theirs: (m) => (m.stat[stat] = (m.stat[stat] ?? 0) - value),
  description: `${STAT_FR[stat]} adverse −${pct(value)}`,
});
const contact = (status: Status, label: string): TalentDef => ({
  mine: (m) => (m.contactStatus = { status, chance: T.contactStatusChance }),
  description: `Un adversaire qui frappe au corps à corps a ${pct(T.contactStatusChance)} de chances d’être ${label}`,
});
const weather = (w: Weather, text: string): TalentDef => ({ weather: w, description: text });
const evasion = (value = T.evasion): TalentDef => {
  const v = value * 0.5;
  return { theirs: (m) => (m.accuracyBonus -= v), description: `Précision adverse −${pct(v)}` };
};
const resist = (types: TypeSlug[], value = T.resist): TalentDef => ({
  mine: (m) => types.forEach((t) => (m.resist[t] = (m.resist[t] ?? 0) + value)),
  description: `Dégâts ${types.map((t) => TYPE_FR[t]).join(' et ')} subis −${pct(value)}`,
});
const seReduce = (value = T.superEffective): TalentDef => ({
  mine: (m) => (m.superEffectiveReduction += value),
  description: `Attaques super efficaces subies −${pct(value)}`,
});
const crit = (value = T.crit): TalentDef => ({
  mine: (m) => (m.critBonus += value),
  description: `Coups critiques +${pct(value)} de chances`,
});
const accuracy = (value = T.accuracy): TalentDef => ({
  mine: (m) => (m.accuracyBonus += value),
  description: `Précision +${pct(value)}`,
});
const allDamage = (value = T.adaptability): TalentDef => ({
  mine: (m) => {
    for (const t of Object.keys(TYPE_FR) as TypeSlug[]) m.typeDamage[t] = (m.typeDamage[t] ?? 0) + value;
  },
  description: `Toutes les attaques +${pct(value)}`,
});
// New mechanics
const vampire = (value = T.lifesteal): TalentDef => ({
  mine: (m) => (m.lifesteal += value),
  description: `Récupère ${pct(value)} des dégâts infligés`,
});
const regen = (value = T.regen): TalentDef => ({
  mine: (m) => (m.regen += value),
  description: `Récupère ${pct(value)} de ses PV à chaque tour`,
});
const execute = (pctBonus = T.executePct): TalentDef => ({
  mine: (m) => (m.execute = { below: T.executeBelow, pct: pctBonus }),
  description: `+${pct(pctBonus)} de dégâts contre un adversaire sous ${pct(T.executeBelow)} de PV`,
});
const opening = (value = T.opening): TalentDef => {
  const v = value * 0.7;
  return { mine: (m) => (m.opening += v), description: `Première attaque de chaque Pokémon +${pct(v)}` };
};
const revenge = (value = T.revenge): TalentDef => {
  const v = value * 0.6;
  return {
    mine: (m) => (m.revenge += v),
    // (one decimal: rounding 4,5 % to 5 % before the stars and the rarity showed more than the fight gave)
    description: `+${String(Math.round(v * 1000) / 10).replace('.', ',')} % de dégâts par équipier K.O. (2 au maximum)`,
  };
};
const shield = (value = T.shield): TalentDef => {
  const v = value * 0.5;
  return { mine: (m) => (m.shield += v), description: `Premier coup subi par chaque Pokémon −${pct(v)}` };
};
const reflect = (value = T.reflect): TalentDef => {
  const v = value * 0.5;
  return { mine: (m) => (m.reflect += v), description: `Renvoie ${pct(v)} des dégâts physiques subis` };
};
const breaker = (): TalentDef => ({
  mine: (m) => (m.resistBreak = true),
  description: 'Les attaques « peu efficaces » deviennent normales',
});
const lastStand = (value = T.lastStand): TalentDef => ({
  mine: (m) => (m.lastStand += value),
  description: `Récupère ${pct(value)} de ses PV (une fois) en passant sous 25 %`,
});
const weatherSafe = (): TalentDef => ({
  mine: (m) => (m.weatherImmune = true),
  description: 'Aucun dégât de météo',
});
const reward = (r: Partial<TalentRewards>): TalentDef => {
  const bits: string[] = [];
  if (r.xp) bits.push(`+${pct(r.xp)} d’XP`);
  if (r.money) bits.push(`+${pct(r.money)} de Pokédollars`);
  if (r.ballChance) bits.push(`${pct(r.ballChance)} de chances de trouver une Poké Ball après une victoire`);
  return { rewards: r, description: bits.join(', ') };
};

/** Combines effects: functions are chained, descriptions are joined. */
const fx = (...defs: TalentDef[]): TalentDef => ({
  mine: (m) => defs.forEach((d) => d.mine?.(m)),
  theirs: (m) => defs.forEach((d) => d.theirs?.(m)),
  weather: defs.find((d) => d.weather)?.weather,
  rewards: defs.reduce((acc, d) => {
    for (const [k, v] of Object.entries(d.rewards ?? {})) {
      const key = k as keyof TalentRewards;
      acc[key] = (acc[key] ?? 0) + (v as number);
    }
    return acc;
  }, {} as Partial<TalentRewards>),
  description: defs.map((d) => d.description).join(' · '),
});
const half = (x: number) => x / 2;

const STAT_FR: Record<StatKey, string> = {
  hp: 'PV',
  atk: 'Attaque',
  def: 'Défense',
  spa: 'Attaque Spéciale',
  spd: 'Défense Spéciale',
  spe: 'Vitesse',
};

const TYPE_FR: Record<TypeSlug, string> = {
  normal: 'Normal',
  fighting: 'Combat',
  flying: 'Vol',
  poison: 'Poison',
  ground: 'Sol',
  rock: 'Roche',
  bug: 'Insecte',
  ghost: 'Spectre',
  steel: 'Acier',
  fire: 'Feu',
  water: 'Eau',
  grass: 'Plante',
  electric: 'Électrik',
  psychic: 'Psy',
  ice: 'Glace',
  dragon: 'Dragon',
  dark: 'Ténèbres',
  fairy: 'Fée',
};

const S = T.stat;
const sm = half(T.stat);
const tm = half(T.typeDamage);

/** Every talent of the game → its PokéRanch effect (all 224 are written, none falls back to a default) */
const TALENTS: Record<string, TalentDef> = {
  // Starters: power in danger, plus a small second effect per type
  blaze: fx(pinch('fire', 'Feu'), opening(half(T.opening))),
  torrent: fx(pinch('water', 'Eau'), shield(half(T.shield))),
  overgrow: fx(pinch('grass', 'Plante'), regen(half(T.regen))),
  swarm: fx(pinch('bug', 'Insecte'), revenge(half(T.revenge))),

  // Absorbing talents: immunity + a perk
  levitate: fx(immune('ground'), statUp('spe', sm)),
  'flash-fire': fx(immune('fire'), typeBoost('fire')),
  'water-absorb': fx(immune('water'), regen(half(T.regen))),
  'storm-drain': fx(immune('water'), typeBoost('water')),
  'dry-skin': fx(immune('water'), resist(['fire'], 0.25)),
  'volt-absorb': fx(immune('electric'), regen(half(T.regen))),
  'lightning-rod': fx(immune('electric'), typeBoost('electric')),
  'motor-drive': fx(immune('electric'), statUp('spe')),
  'sap-sipper': fx(immune('grass'), statUp('atk', sm)),
  'earth-eater': fx(immune('ground'), vampire(half(T.lifesteal))),
  'well-baked-body': fx(immune('fire'), statUp('def')),

  // Damage reduction
  'thick-fat': resist(['fire', 'ice']),
  heatproof: fx(resist(['fire']), statUp('spd', sm)),
  'water-bubble': fx(resist(['fire']), typeBoost('water')),
  damp: fx(resist(['fire'], 0.25), weatherSafe()),
  'water-veil': fx(resist(['fire'], 0.3), regen(half(T.regen))),
  'thermal-exchange': fx(resist(['fire'], 0.3), statUp('atk', sm)),
  justified: fx(resist(['dark'], 0.3), statUp('atk', sm)),
  'purifying-salt': fx(resist(['ghost'], 0.3), statUp('def', sm)),
  filter: seReduce(),
  'solid-rock': fx(seReduce(0.2), typeBoost('rock', tm)),
  'prism-armor': fx(seReduce(0.2), shield(half(T.shield))),
  'wonder-guard': fx(seReduce(0.3), shield(half(T.shield))),
  'color-change': fx(seReduce(0.15), evasion(0.05)),
  multiscale: {
    mine: (m) => (m.fullHpReduction += T.fullHp),
    description: `Tant qu’ils ont tous leurs PV, dégâts subis −${pct(T.fullHp)}`,
  },
  'shadow-shield': fx(
    {
      mine: (m) => (m.fullHpReduction += T.fullHp * 0.75),
      description: `À pleins PV, dégâts subis −${pct(T.fullHp * 0.75)}`,
    },
    typeBoost('ghost', tm),
  ),
  'ice-scales': statUp('spd', S * 2),
  fluffy: fx(statUp('def', S * 1.5), reflect(half(T.reflect))),
  'fur-coat': fx(statUp('def', S * 1.5), resist(['ice'], 0.25)),
  stamina: fx(statUp('def'), shield(half(T.shield))),
  'full-metal-body': fx(statUp('def'), shield(half(T.shield))),
  'good-as-gold': fx(shield(), statUp('spd', sm)),
  'friend-guard': fx(shield(half(T.shield)), statUp('hp')),
  disguise: shield(0.6),
  'ice-face': fx(shield(0.5), resist(['ice'], 0.3)),
  'shields-down': fx(shield(half(T.shield)), statUp('def')),
  'dauntless-shield': fx(statUp('def'), shield(half(T.shield))),
  'shield-dust': fx(shield(0.3), statUp('def', sm)),
  soundproof: shield(0.35),
  bulletproof: fx(shield(0.35), resist(['fighting'], 0.25)),
  'magma-armor': fx(shield(half(T.shield)), resist(['fire'], 0.25)),
  'suction-cups': fx(shield(0.3), statUp('hp', sm)),
  'rock-head': fx(shield(0.3), statUp('def', sm)),
  'sticky-hold': fx(statUp('def', sm), shield(0.2)),
  'battle-armor': fx(statUp('def'), crit(0.04)),
  'shell-armor': fx(statUp('def'), shield(0.2)),
  'clear-body': fx(statUp('def'), foeDown('atk', half(T.enemyStat))),
  'white-smoke': fx(statUp('def'), evasion(0.05)),
  'marvel-scale': fx(statUp('def', S * 1.5), lastStand(half(T.lastStand))),
  'water-compaction': statUp('def', S * 1.5),
  'light-metal': fx(statUp('spe', S * 1.5), statUp('def', sm)),
  'big-pecks': fx(statUp('def'), crit(0.04)),
  'leaf-guard': fx(statUp('def'), regen(half(T.regen))),
  'weak-armor': fx(reflect(half(T.reflect)), statUp('spe', sm)),

  // Survival & comebacks
  sturdy: {
    mine: (m) => (m.sturdy = true),
    description: 'Un Pokémon à pleins PV survit à un coup fatal avec 1 PV',
  },
  'wimp-out': lastStand(0.4),
  'emergency-exit': lastStand(0.4),
  defeatist: fx(lastStand(0.35), statUp('atk', sm)),
  'zero-to-hero': fx(lastStand(), statUp('atk')),
  'quick-feet': fx(statUp('spe'), lastStand(half(T.lastStand))),
  guts: fx(statUp('atk'), lastStand(half(T.lastStand))),
  'vital-spirit': fx(statUp('spd', sm), lastStand(half(T.lastStand))),
  berserk: fx(statUp('spa'), lastStand(half(T.lastStand))),
  'slow-start': fx(revenge(0.2), statUp('hp')),

  // Revenge / snowball
  defiant: fx(revenge(0.2), statUp('atk', sm)),
  steadfast: fx(revenge(), statUp('def', sm)),
  'beast-boost': fx(revenge(), statUp('atk', sm)),
  'anger-shell': fx(revenge(), statUp('spa', sm)),
  'soul-heart': fx(revenge(), statUp('spa', sm)),
  'chilling-neigh': fx(revenge(0.2), statUp('atk', sm)),
  'grim-neigh': fx(revenge(0.2), statUp('spa', sm)),
  moxie: fx(revenge(0.2), execute(half(T.executePct))),
  reckless: fx(allDamage(0.06), revenge(half(T.revenge))),
  aftermath: fx(revenge(half(T.revenge)), reflect(half(T.reflect))),
  rattled: fx(statUp('spe'), evasion(0.05)),

  // Finishers and openers
  merciless: execute(0.5),
  opportunist: fx(execute(), statUp('spe', sm)),
  rivalry: fx(execute(half(T.executePct)), statUp('atk', sm)),
  'sheer-force': fx(statUp('atk', S * 1.3), execute(half(T.executePct))),
  prankster: fx(opening(0.4), statUp('spe', sm)),
  stakeout: fx(opening(0.4), accuracy(0.05)),
  truant: opening(0.3),
  'speed-boost': fx(statUp('spe', S * 1.5), opening(half(T.opening))),
  dancer: fx(statUp('spe'), opening(half(T.opening))),
  'hunger-switch': fx(opening(half(T.opening)), statUp('spe', sm)),
  'stance-change': fx(opening(half(T.opening)), shield(half(T.shield))),
  commander: fx(opening(half(T.opening)), revenge(half(T.revenge))),
  contrary: fx(foeDown('spa', sm), opening(half(T.opening))),
  'intrepid-sword': fx(statUp('atk'), opening(half(T.opening))),
  'early-bird': fx(reward({ xp: T.xp * 0.5 }), opening(half(T.opening))),

  // Breaking resistances
  'mold-breaker': breaker(),
  scrappy: fx(breaker(), typeBoost('normal', tm)),
  'unseen-fist': fx(breaker(), typeBoost('fighting', tm)),
  corrosion: fx(breaker(), typeBoost('poison', tm)),
  turboblaze: fx(breaker(), typeBoost('fire', tm)),
  teravolt: fx(breaker(), typeBoost('electric', tm)),
  'mycelium-might': fx(breaker(), typeBoost('grass', tm)),
  'mega-launcher': fx(breaker(), statUp('spa', sm)),

  // Lifesteal & regeneration
  // Valeur fixe par étoile (voir badDreamsLifesteal), pas la mise à l'échelle habituelle
  'bad-dreams': vampire(0.15),
  'toxic-chain': fx(contact('psn', 'empoisonné'), typeBoost('poison', tm)),
  'poison-touch': fx(contact('psn', 'empoisonné'), vampire(half(T.lifesteal))),
  'poison-puppeteer': fx(contact('psn', 'empoisonné'), execute(half(T.executePct))),
  'liquid-ooze': fx(typeBoost('poison', tm), reflect(half(T.reflect))),
  regenerator: fx(regen(0.1), statUp('hp', sm)),
  healer: regen(0.08),
  hydration: fx(regen(), weatherSafe()),
  'cheek-pouch': fx(regen(half(T.regen)), reward({ money: 0.1 })),
  ripen: fx(regen(half(T.regen)), reward({ xp: 0.08 })),
  'cud-chew': regen(0.07),
  hospitality: regen(0.08),
  gluttony: fx(regen(), statUp('hp', sm)),
  comatose: fx(regen(), shield(half(T.shield))),
  'natural-cure': fx(regen(half(T.regen)), statUp('hp', sm)),
  'poison-heal': fx(regen(), vampire(half(T.lifesteal))),
  'rain-dish': fx(regen(half(T.regen)), typeBoost('water', tm)),
  'ice-body': fx(regen(half(T.regen)), typeBoost('ice', tm)),
  immunity: fx(regen(half(T.regen)), statUp('def', sm)),
  'shed-skin': fx(regen(half(T.regen)), evasion(0.05)),
  'flower-veil': fx(regen(half(T.regen)), typeBoost('grass', tm)),
  'sweet-veil': fx(regen(half(T.regen)), typeBoost('fairy', tm)),
  'seed-sower': fx(typeBoost('grass', tm), regen(half(T.regen))),
  'aroma-veil': fx(regen(half(T.regen)), statUp('spd', sm)),
  'sand-spit': fx(reflect(half(T.reflect)), typeBoost('rock', tm)),
  'supersweet-syrup': fx(evasion(0.08), reward({ money: 0.1 })),

  // Thorns & contact
  static: contact('par', 'paralysé'),
  'flame-body': contact('brn', 'brûlé'),
  'poison-point': contact('psn', 'empoisonné'),
  'effect-spore': fx(contact('par', 'paralysé'), regen(half(T.regen))),
  'rough-skin': reflect(),
  'iron-barbs': fx(reflect(), contact('psn', 'empoisonné')),
  'innards-out': reflect(0.4),
  gooey: fx(foeDown('spe'), reflect(half(T.reflect))),
  mummy: fx(reflect(half(T.reflect)), foeDown('spe', half(T.enemyStat))),
  'toxic-debris': fx(reflect(half(T.reflect)), contact('psn', 'empoisonné')),
  'gulp-missile': fx(reflect(half(T.reflect)), typeBoost('water', tm)),
  electromorphosis: fx(reflect(half(T.reflect)), typeBoost('electric', tm)),
  'wandering-spirit': fx(foeDown('spe'), reflect(half(T.reflect))),
  'lingering-aroma': fx(foeDown('spe', half(T.enemyStat)), reflect(half(T.reflect))),
  'cursed-body': fx(foeDown('spe'), evasion(0.05)),

  // Weather
  drought: weather('sun', 'Soleil pendant tout le combat : Feu +50 %, Eau −50 % (pour les deux camps)'),
  drizzle: weather('rain', 'Pluie pendant tout le combat : Eau +50 %, Feu −50 % (pour les deux camps)'),
  'sand-stream': weather(
    'sand',
    'Tempête de sable : chaque tour, les Pokémon non Roche/Sol/Acier perdent 1/16 de leurs PV',
  ),
  'snow-warning': weather('hail', 'Grêle : chaque tour, les Pokémon non Glace perdent 1/16 de leurs PV'),
  'orichalcum-pulse': fx(weather('sun', 'Soleil pendant tout le combat'), statUp('atk')),
  'solar-power': fx(weather('sun', 'Soleil pendant tout le combat'), statUp('spa', S * 2)),
  forecast: fx(weatherSafe(), allDamage(0.06)),
  'air-lock': fx(weatherSafe(), statUp('def')),
  overcoat: fx(weatherSafe(), statUp('def')),
  'magic-guard': fx(weatherSafe(), statUp('hp')),
  'sand-force': fx(typeBoost('rock'), typeBoost('ground'), typeBoost('steel'), weatherSafe()),
  'swift-swim': fx(statUp('spe', S * 1.5), typeBoost('water', tm)),
  chlorophyll: fx(statUp('spe', S * 1.5), typeBoost('grass', tm)),
  'sand-rush': fx(statUp('spe', S * 1.5), typeBoost('ground', tm)),
  'slush-rush': fx(statUp('spe', S * 1.5), typeBoost('ice', tm)),
  unburden: fx(statUp('spe', S * 1.5), {
    mine: (m) => (m.weakMoveBoost += T.technician / 2),
    description: `Attaques faibles +${pct(T.technician / 2)}`,
  }),
  'electric-surge': typeBoost('electric', T.typeDamage * 1.5),
  'psychic-surge': typeBoost('psychic', T.typeDamage * 1.5),
  'grassy-surge': fx(typeBoost('grass'), regen(half(T.regen))),
  // −30 % ×2 (Legendary) = −60 % at 1 star; the stars would push it to −90 % at 6 stars: it stops at −70 %
  'misty-surge': { ...fx(typeBoost('fairy'), resist(['dragon'], 0.3)), resistCap: 0.7 },
  'steam-engine': fx(statUp('spe', S * 1.5), typeBoost('fire', tm)),
  'wind-power': fx(typeBoost('electric', tm), shield(half(T.shield))),
  'wind-rider': fx(statUp('spe'), typeBoost('flying', tm)),
  'flower-gift': fx(statUp('atk', sm), statUp('spd', sm)),

  // Raw power
  'huge-power': statUp('atk', S * 2.5),
  'pure-power': fx(statUp('atk', S * 2), accuracy(0.05)),
  hustle: {
    mine: (m) => {
      m.stat.atk = (m.stat.atk ?? 0) + S * 2.5;
      m.accuracyBonus -= T.evasion / 2;
    },
    description: `Attaque +${pct(S * 2.5)}, mais précision −${pct(T.evasion / 2)}`,
  },
  'tough-claws': fx(statUp('atk', S * 1.3), contact('brn', 'brûlé')),
  'iron-fist': fx(typeBoost('fighting'), {
    mine: (m) => (m.weakMoveBoost += T.technician / 2),
    description: `Attaques faibles +${pct(T.technician / 2)}`,
  }),
  technician: {
    mine: (m) => (m.weakMoveBoost += T.technician),
    description: `Attaques de puissance 60 ou moins +${pct(T.technician)}`,
  },
  'strong-jaw': {
    mine: (m) => (m.biteBoost += T.strongJaw),
    description: `Attaques de morsure +${pct(T.strongJaw)}`,
  },
  adaptability: allDamage(),
  'punk-rock': fx(allDamage(0.06), resist(['fighting'], 0.2)),
  'power-spot': allDamage(0.1),
  'rks-system': allDamage(0.08),
  multitype: allDamage(0.06),
  'tera-shift': fx(allDamage(0.06), statUp('hp', sm)),
  protosynthesis: fx(typeBoost('fire', tm), statUp('atk', sm)),
  'quark-drive': fx(typeBoost('electric', tm), statUp('spe', sm)),
  'hadron-engine': fx(typeBoost('electric', tm), statUp('spa', sm)),
  battery: fx(typeBoost('electric', tm), statUp('spa', sm)),
  plus: fx(typeBoost('electric', tm), statUp('spa', sm)),
  minus: fx(typeBoost('electric', tm), statUp('spd', sm)),
  'fairy-aura': typeBoost('fairy', T.typeDamage * 1.5),
  'dark-aura': typeBoost('dark', T.typeDamage * 1.5),
  'aura-break': fx(foeDown('atk', sm), foeDown('spa', sm)),
  pixilate: typeBoost('fairy'),
  refrigerate: typeBoost('ice'),
  aerilate: typeBoost('flying'),
  galvanize: typeBoost('electric'),
  transistor: typeBoost('electric', T.typeDamage * 1.5),
  'dragons-maw': typeBoost('dragon', T.typeDamage * 1.5),
  steelworker: typeBoost('steel', T.typeDamage * 1.5),
  'rocky-payload': typeBoost('rock', T.typeDamage * 1.5),
  'magnet-pull': fx(foeDown('spe', sm), typeBoost('steel', tm)),
  'sword-of-ruin': foeDown('def', 0.2),
  'tablets-of-ruin': foeDown('atk', 0.2),
  'vessel-of-ruin': foeDown('spa', 0.2),
  'beads-of-ruin': foeDown('spd', 0.2),
  download: fx(foeDown('def', sm), statUp('atk', sm)),
  'hyper-cutter': foeDown('def'),
  intimidate: foeDown('atk', T.enemyStat * 1.5),
  unnerve: fx(foeDown('spa'), evasion(0.05)),
  unaware: fx(foeDown('atk', 0.08), foeDown('spa', 0.08)),
  stench: fx(evasion(0.08), foeDown('spe', half(T.enemyStat))),
  'cotton-down': foeDown('spe', 0.12),
  'shadow-tag': fx(foeDown('spe', 0.12), typeBoost('ghost', tm)),
  simple: fx(statUp('atk', sm), statUp('def', sm)),
  'cute-charm': fx(foeDown('atk', 0.08), reward({ xp: 0.08 })),
  dazzling: evasion(0.15),
  illusion: fx(evasion(0.12), crit(0.04)),
  telepathy: fx(evasion(0.1), statUp('spd', sm)),
  'wonder-skin': fx(evasion(0.1), shield(0.2)),
  pressure: fx(evasion(), foeDown('spe', half(T.enemyStat))),
  'sand-veil': fx(evasion(), resist(['ground'], 0.15)),
  'snow-cloak': fx(evasion(), resist(['ice'], 0.15)),
  'tangled-feet': fx(evasion(), statUp('spe', sm)),
  limber: fx(evasion(0.08), statUp('spe', sm)),
  illuminate: fx(accuracy(), crit(0.04)),
  'compound-eyes': accuracy(T.accuracy * 3),
  'keen-eye': fx(accuracy(), crit(0.04)),
  'no-guard': {
    mine: (m) => (m.accuracyBonus += 1),
    description: 'Les attaques ne ratent jamais',
  },
  'super-luck': crit(),
  sniper: {
    mine: (m) => {
      m.critDamage += T.sniper;
      m.critBonus += T.crit / 2;
    },
    description: `Coups critiques +${pct(T.sniper)} de dégâts, un peu plus fréquents`,
  },
  'own-tempo': fx(statUp('spd', sm), resist(['psychic'], 0.2)),
  oblivious: fx(statUp('spd', sm), resist(['ghost'], 0.2)),
  'inner-focus': fx(statUp('spd', sm), crit(0.04)),
  insomnia: fx(statUp('spd', sm), regen(half(T.regen))),
  'victory-star': fx(accuracy(), reward({ xp: 0.08 })),
  receiver: reward({ xp: 0.15 }),
  schooling: fx(statUp('hp'), statUp('def', sm)),

  // PokéRanch rewards (talents acting outside battle in the games)
  pickup: fx(reward({ ballChance: T.ballChance }), reward({ money: 0.05 })),
  'ball-fetch': reward({ ballChance: 0.25 }),
  'honey-gather': reward({ money: T.money }),
  pickpocket: fx(reward({ money: T.money * 0.8 }), evasion(0.05)),
  magician: fx(reward({ money: T.money * 0.8 }), crit(0.04)),
  frisk: fx(reward({ money: T.money * 0.6 }), foeDown('spe', half(T.enemyStat))),
  'run-away': fx(reward({ xp: T.xp * 0.6 }), evasion(0.05)),
  'serene-grace': fx(reward({ xp: T.xp }), reward({ ballChance: 0.05 })),
  synchronize: reward({ xp: T.xp * 1.2 }),
  trace: fx(reward({ xp: T.xp * 0.75 }), reward({ money: 0.1 })),
  anticipation: fx(reward({ xp: T.xp * 0.6 }), evasion(0.05)),
  forewarn: fx(reward({ xp: T.xp * 0.6 }), crit(0.04)),
};

export interface Talent {
  slug: string;
  name: string;
  description: string;
  weather: Weather | null;
  rewards: TalentRewards;
  /** Strength multiplier from the partner's stars (1 at ★1) */
  scale: number;
}

const NO_REWARDS: TalentRewards = { xp: 0, money: 0, ballChance: 0 };

/** Talents grow with the partner's stars: ×(1 + starScale per extra star) */
export const talentScale = (stars: number) => 1 + T.starScale * (Math.max(1, stars) - 1);

/** Mauvais Rêve (Darkrai): 15 % at 1★, +3 points per star, 30 % at 6★ */
export const badDreamsLifesteal = (stars: number) => 0.12 + 0.03 * Math.min(6, Math.max(1, stars));

/**
 * The « per fallen teammate » talents are little used: their bonus and the stat that goes with it (Attaque, Défense…) are
 * raised for the harder-to-get carriers. Easy species stay as they are; Fabuleux and Legendary already have their own factor.
 */
export const REVENGE_BOOST: Partial<Record<string, number>> = { rare: 1.4, epic: 2 };
const revengeBoost = (speciesId: number) => {
  const sp = getSpecies(speciesId);
  const probe = emptyMods();
  definition(speciesId).mine?.(probe);
  return probe.revenge > 0 ? (REVENGE_BOOST[sp.rarity] ?? 1) : 1;
};
/** The same boost in the description: only the parts about fallen teammates and the team's own stat */
const boostedPart = /K\.O\.|^(PV|Attaque|Défense|Vitesse)( Spéciale)? \+/;

/** Total strength of a partner's talent: its stars, and how rare the species is (Legendary ×2, Fabuleux ×1,5) */
export const partnerScale = (speciesId: number, stars: number) =>
  talentScale(stars) * (T.rarityScale[getSpecies(speciesId).rarity] ?? 1);

function definition(speciesId: number): TalentDef {
  const sp = getSpecies(speciesId);
  const def = TALENTS[sp.ability];
  if (!def) throw new Error(`No talent written for ability ${sp.ability} (species ${speciesId})`);
  return def;
}

/** Multiplies the numeric effects of a modifier set (immunities, weather and one-shot flags are not scaled). */
function scaleMods(m: SideMods, k: number) {
  if (k === 1) return;
  for (const t of Object.keys(m.typeDamage) as TypeSlug[]) m.typeDamage[t]! *= k;
  for (const t of Object.keys(m.resist) as TypeSlug[]) m.resist[t] = Math.min(0.75, m.resist[t]! * k);
  for (const st of Object.keys(m.stat) as StatKey[]) m.stat[st]! *= k;
  if (m.pinch) m.pinch = { ...m.pinch, pct: m.pinch.pct * k };
  m.critBonus *= k;
  m.critDamage *= k;
  m.accuracyBonus = m.accuracyBonus >= 1 ? m.accuracyBonus : m.accuracyBonus * k;
  m.superEffectiveReduction = Math.min(0.6, m.superEffectiveReduction * k);
  m.fullHpReduction = Math.min(0.6, m.fullHpReduction * k);
  m.weakMoveBoost *= k;
  m.biteBoost *= k;
  m.lifesteal *= k;
  m.regen *= k;
  if (m.execute) m.execute = { ...m.execute, pct: m.execute.pct * k };
  m.opening *= k;
  m.revenge *= k;
  m.shield = Math.min(0.8, m.shield * k);
  m.reflect *= k;
  m.lastStand = Math.min(0.8, m.lastStand * k);
  if (m.contactStatus)
    m.contactStatus = { ...m.contactStatus, chance: Math.min(0.6, m.contactStatus.chance * k) };
}

/** The percentages of a description multiplied by the talent's strength (stars, rarity): « +24 % d'XP » → « +36 % d'XP » */
export function scaleDescription(text: string, k: number) {
  if (k === 1) return text;
  return text.replace(/(\d+(?:[.,]\d+)?)(?=[\s\u00a0\u202f]?%(?![\s\u00a0\u202f]de PV))/g, (n) => {
    const v = Math.round(Number(n.replace(',', '.')) * k * 10) / 10;
    return String(v).replace('.', ',');
  });
}

/** « Dégâts Dragon subis −90 % » → « −70 % » when the talent has a ceiling on its damage reduction */
function capResistText(text: string, cap?: number) {
  if (cap === undefined) return text;
  const max = Math.round(cap * 100);
  return text.replace(/subis −(\d+(?:,\d+)?)/g, (all, n: string) =>
    Number(n.replace(',', '.')) > max ? `subis −${max}` : all,
  );
}

/** Talent of a species, with its team effect description (`stars` = the partner's stars). */
/** The displayed name of a talent from its slug (the ability slug of the Pokémon) */
export const talentName = (slug: string): string => abilityName.get(slug) ?? slug;

/** `flat`: the talent at its base strength, whatever the stars and the rarity (the PvP Arena) */
export function talentOf(speciesId: number, stars = 1, flat = false): Talent {
  const sp = getSpecies(speciesId);
  const def = definition(speciesId);
  const k = flat ? 1 : partnerScale(speciesId, stars);
  const boost = flat ? 1 : revengeBoost(speciesId);
  const rewards = { ...NO_REWARDS, ...def.rewards };
  for (const key of Object.keys(rewards) as (keyof TalentRewards)[]) rewards[key] *= k;
  return {
    slug: sp.ability,
    name: abilityName.get(sp.ability) ?? sp.ability,
    description:
      sp.ability === 'bad-dreams'
        ? `Récupère ${Math.round(badDreamsLifesteal(flat ? 1 : stars) * 100)} % des dégâts infligés`
        : capResistText(
            def.description
              .split(' · ')
              .map((part) => scaleDescription(part, boostedPart.test(part) ? k * boost : k))
              .join(' · '),
            def.resistCap,
          ),
    weather: def.weather ?? null,
    rewards,
    scale: k,
  };
}

/** Battle modifiers [player side, enemy side] and weather produced by the partner's talent. */
export function talentBattle(
  speciesId: number | null,
  stars = 1,
  flat = false,
): {
  mods: [SideMods, SideMods];
  weather: Weather | null;
} {
  const mine = emptyMods();
  const theirs = emptyMods();
  if (speciesId === null) return { mods: [mine, theirs], weather: null };
  const def = definition(speciesId);
  def.mine?.(mine);
  def.theirs?.(theirs);
  const k = flat ? 1 : partnerScale(speciesId, stars);
  scaleMods(mine, k);
  scaleMods(theirs, k);
  const boost = flat ? 1 : revengeBoost(speciesId);
  if (boost !== 1) {
    mine.revenge *= boost;
    for (const st of Object.keys(mine.stat) as StatKey[]) mine.stat[st]! *= boost;
  }
  if (getSpecies(speciesId).ability === 'bad-dreams') mine.lifesteal = badDreamsLifesteal(flat ? 1 : stars);
  if (def.resistCap !== undefined)
    for (const t of Object.keys(mine.resist) as TypeSlug[])
      mine.resist[t] = Math.min(def.resistCap, mine.resist[t]!);
  return { mods: [mine, theirs], weather: def.weather ?? null };
}
