/**
 * Every balancing number lives here. Never hard-code these values elsewhere.
 */
import { BALL_TYPES, type BallType, type Rarity } from '../types/pokemon';

/**
 * Rarity of every species, computed at import from ITS OWN base stat total (BST):
 *   legendary flag → Légendaire, mythical flag → Fabuleux,
 *   starter lines or BST >= epicMinBst → Épique, then Rare / Peu commun / Commun by BST.
 */
export const RARITY_THRESHOLDS = {
  commonMaxBst: 350,
  uncommonMaxBst: 479,
  epicMinBst: 570,
  /** Every member of the starter lines (all stages), as [first, last] national dex ranges */
  starterRanges: [
    [1, 9],
    [152, 160],
    [252, 260],
    [387, 395],
    [495, 503],
    [650, 658],
    [722, 730],
    [810, 818],
    [906, 914],
  ] as [number, number][],
};

export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'mythical', 'legendary'];

export const RARITY_LABEL: Record<Rarity, string> = {
  common: 'Commun',
  uncommon: 'Peu commun',
  rare: 'Rare',
  epic: 'Épique',
  legendary: 'Légendaire',
  mythical: 'Fabuleux',
};

export const RARITY_COLOR: Record<Rarity, string> = {
  common: '#9ca3af',
  uncommon: '#22c55e',
  rare: '#3b82f6',
  epic: '#a855f7',
  legendary: '#f59e0b',
  mythical: '#ec4899',
};

export interface BallConfig {
  label: string;
  itemSlug: string;
  /** Price in Pokédollars, null = not purchasable */
  price: number | null;
  /** Weights per rarity (relative) */
  weights: Record<Rarity, number>;
}

export const BALLS: Record<BallType, BallConfig> = {
  poke: {
    label: 'Poké Ball',
    itemSlug: 'poke-ball',
    price: 100,
    weights: { common: 610, uncommon: 300, rare: 78, epic: 12, mythical: 0, legendary: 0 },
  },
  great: {
    label: 'Super Ball',
    itemSlug: 'great-ball',
    price: 700,
    weights: { common: 250, uncommon: 410, rare: 285, epic: 50, mythical: 3.5, legendary: 1.5 },
  },
  ultra: {
    label: 'Hyper Ball',
    itemSlug: 'ultra-ball',
    price: null,
    weights: { common: 0, uncommon: 0, rare: 780, epic: 180, mythical: 24, legendary: 16 },
  },
  master: {
    label: 'Master Ball',
    itemSlug: 'master-ball',
    price: null,
    weights: { common: 0, uncommon: 0, rare: 0, epic: 700, mythical: 180, legendary: 120 },
  },
};

/** Prices an admin can set live for the Balls sold in the shop (Pokédollars per Ball) */
export const BALL_PRICE_LIMITS = { min: 1, max: 10_000_000 } as const;
/** The Balls that are on sale by default: the only ones whose price an admin changes */
export const SOLD_BALLS = BALL_TYPES.filter((b) => BALLS[b].price !== null);
export type BallPrices = Partial<Record<BallType, number>>;
/** The price of each Ball now: what an admin set, else the default of the game (null = not for sale) */
export function ballPricesOf(overrides: BallPrices = {}): Record<BallType, number | null> {
  const out = {} as Record<BallType, number | null>;
  for (const b of BALL_TYPES) out[b] = BALLS[b].price === null ? null : (overrides[b] ?? BALLS[b].price);
  return out;
}

export const GACHA = {
  /** 1 / shinyOdds chance on every pull */
  shinyOdds: 512,
  /** Charme Chroma (whole Pokédex caught): shiny chance multiplied by this (official games: ×3) */
  shinyCharmMultiplier: 3,
  /** Guaranteed epic (or better) after this many pulls without one */
  pityThreshold: 80,
  /** Balls a player can open at once (any number from 1) */
  maxPerOpen: 100,
  /** Balls a player can buy at once */
  maxPerBuy: 100,
  /** Buying at least this many Balls at once gives a discount… */
  bulkDiscountFrom: 10,
  /** …the price is multiplied by this */
  bulkPriceFactor: 0.9,
  /** Ball shakes before opening, by rarity */
  shakes: { common: 1, uncommon: 1, rare: 2, epic: 3, mythical: 3, legendary: 3 } as Record<Rarity, number>,
};

export const FUSION = {
  copiesRequired: 3,
  maxStars: 6,
  /** Stat bonus per star above 1 (multiplicative, 0.1 = +10% per star) */
  statBonusPerStar: 0.12,
};

/**
 * What a new player arrives with: 10 Poké Balls and 500 ₽. With the first daily gift (3 000 ₽, `DAILY`) that makes
 * 3 500 ₽, exactly the 5 Super Balls (700 ₽ each) the player can then buy.
 */
export const STARTING = {
  pokedollars: 500,
  balls: { poke: 10, great: 0, ultra: 0, master: 0 } as Record<BallType, number>,
};

/**
 * The daily gift. Tunable live by the admins (the server keeps the current values; these are the defaults).
 */
export interface DailyTuning {
  /** Claimable every N hours */
  cooldownHours: number;
  pokedollars: number;
  balls: Record<BallType, number>;
}
export const DAILY: DailyTuning = {
  cooldownHours: 20,
  /** 3 000 ₽ = 30 Poké Balls or a little over 4 Super Balls (100 / 700 ₽ in the shop) */
  pokedollars: 3000,
  balls: { poke: 3, great: 1, ultra: 0, master: 0 },
};
export const DAILY_TUNING_DEFAULT: DailyTuning = DAILY;
/** Limits the admins can set (checked by the server, used by the form) */
export const DAILY_LIMITS = {
  minCooldownHours: 1,
  maxCooldownHours: 168,
  maxPokedollars: 10_000_000,
  maxBalls: 10_000,
};

/**
 * The presence check of the tall grass' auto mode. Tunable live by the admins (these are the defaults).
 */
export interface PresenceTuning {
  /** « Toujours là ? » is asked every N minutes */
  everyMinutes: number;
  /** Time to answer before the auto mode stops */
  answerMinutes: number;
  /** A session never lasts longer, whatever the answers */
  maxMinutes: number;
}
export const PRESENCE_TUNING_DEFAULT: PresenceTuning = {
  everyMinutes: 90,
  answerMinutes: 2,
  maxMinutes: 120,
};
export const PRESENCE_LIMITS = {
  everyMinutes: { min: 5, max: 1440 },
  answerMinutes: { min: 1, max: 30 },
  maxMinutes: { min: 10, max: 1440 },
};

/** Pokédex completion milestones (percent of every Pokémon of the Pokédex, regional forms included) and their rewards */
export const POKEDEX_MILESTONES: {
  pct: number;
  pokedollars: number;
  balls: Partial<Record<BallType, number>>;
}[] = [
  { pct: 1, pokedollars: 1000, balls: { great: 2 } },
  { pct: 5, pokedollars: 3000, balls: { ultra: 1 } },
  { pct: 10, pokedollars: 5000, balls: { ultra: 2 } },
  { pct: 25, pokedollars: 15000, balls: { ultra: 5 } },
  { pct: 50, pokedollars: 40000, balls: { master: 1 } },
  { pct: 75, pokedollars: 80000, balls: { master: 2 } },
  { pct: 100, pokedollars: 200000, balls: { master: 5 } },
];

/** Selling a duplicate (released to the professor) */
export const RELEASE_REWARD: Record<Rarity, number> = {
  common: 10,
  uncommon: 25,
  rare: 80,
  epic: 300,
  mythical: 1500,
  legendary: 3000,
};

export const RATE_LIMITS = {
  gachaPerMinute: 60,
  authPerMinute: 10,
  /** E-mail login: wrong passwords tolerated per account in 15 minutes before it is paused */
  loginFailures: 8,
  /** Password-reset e-mails per address per hour */
  resetMailsPerHour: 3,
  chatPerMinute: 20,
};

/** Weekly leaderboard points (reset every Monday 00:00 Europe/Paris) */
export const WEEKLY = {
  pointsPerPull: { common: 1, uncommon: 2, rare: 5, epic: 20, mythical: 60, legendary: 100 } as Record<
    Rarity,
    number
  >,
  pointsPerShiny: 200,
  pointsPerNewSpecies: 10,
  /** Fusion: points by the number of stars the result reaches, index = stars − 2 (a fusion to ★6 needs 243 copies: it pays much more) */
  pointsPerFusion: [3, 15, 75, 150, 300] as number[],
  /** Awakening: points when a rank is reached, index = the rank reached minus 1 (a long climb, so it pays more with each rank) */
  pointsPerAwakening: [100, 200, 350, 550, 800] as number[],
  pointsPerWin: { grass: 2, gym: 40, tower: 25 } as Record<'grass' | 'gym' | 'tower', number>,
  /**
   * Weekly ceilings of the points that can be farmed: opening Balls (captures) and the tall grass stop counting after
   * these many points a week, so that they cannot take over the board. Fights that are harder to repeat are not capped.
   */
  caps: { pulls: 25_000, grass: 25_000 },
  /**
   * The World counts too, so that its hour of play weighs about as much as an hour of fights. Gathering and camps
   * are partly idle income: together they stop counting after `farmCap` points a week. Fights between players
   * (cities, armies) are not capped.
   */
  world: {
    /** Per haul brought home: base + perLevel × site level */
    gather: { base: 6, perLevel: 4 },
    /** Per wild camp beaten: base + perLevel × camp level */
    camp: { base: 15, perLevel: 5 },
    cityWin: 60,
    cityDefend: 30,
    fieldWin: 25,
    farmCap: 3000,
  },
  /** Rewards by final rank (index 0 = 1st) */
  rewards: [
    { master: 5, ultra: 3 },
    { master: 1, ultra: 2 },
    { master: 1, ultra: 2 },
    { ultra: 2 },
    { ultra: 1 },
  ] as Partial<Record<BallType, number>>[],
  /** Pokédollars on top of the Balls for the winner of the week */
  firstPlacePokedollars: 50_000,
  /** Everyone with points gets this */
  participationReward: { great: 3 } as Partial<Record<BallType, number>>,
};

export const SOCIAL = {
  /** Messages a player gets when the chat connects (announcements for the ticker come on top) */
  chatHistory: 100,
  /** Older messages loaded each time a player asks for more */
  chatPage: 50,
  /** Announcements (shiny, gyms…) kept for the ticker at the top of the page */
  chatAnnouncements: 20,
  chatMaxLength: 300,
  showcaseSize: 3,
};

/** Starters offered at account creation: the first form of each starter trio, all regions */
export const STARTER_CHOICES: number[] = RARITY_THRESHOLDS.starterRanges.flatMap(([a]) => [a, a + 3, a + 6]);

export const BATTLE = {
  teamSize: 3,
  /** Level of freshly obtained Pokémon (Balls, starter) */
  startLevel: 5,
  maxLevel: 100,
  /** Safety cap: after this many actions the side with the most HP % left wins */
  maxActions: 300,
  critChance: 1 / 24,
  critMultiplier: 1.5,
  stab: 1.5,
  /**
   * « Lutte », the typeless last resort of a Pokémon none of whose moves can hurt the target (a Normal move against a Ghost…):
   * it does hit whatever the type, but it is weak and costs the user a fraction of its max HP (never lethal)
   */
  struggle: { power: 25, recoil: 0.25 },
  /** XP gained by EACH team member per defeated enemy level */
  xpPerEnemyLevel: 9,
  /** Bonus multiplier against trainers (gyms, tower) */
  trainerXpBonus: 1.5,
  /** Fraction of XP kept on a defeat */
  defeatXpFactor: 0.3,
};

/** XP needed to go from `level` to `level + 1` */
export const xpToNext = (level: number) => Math.round(10 * level ** 1.5);

/**
 * Awakening (Éveil): the XP a Pokémon can no longer use at the maximum level fills a gauge instead, and each full gauge
 * (plus some Baies) raises its awakening rank. Only a 6-star Pokémon at the maximum level can awaken, so the stars
 * still matter: they are the entrance. Each rank adds `statBonusPerRank` to every stat (on top of the stars' bonus).
 */
export const AWAKENING = {
  minStars: 6,
  maxRank: 5,
  /** Stat bonus of each rank, compounding (0.32: ×1.32 per rank, ×4 at rank 5 — about a Tower enemy of floor 200 for a 6-star one) */
  statBonusPerRank: 0.32,
};
/**
 * What the awakening costs and gives. Tunable live by the admins: the gauge to fill (XP) and the Baies, index = the rank
 * being reached minus 1; the stat bonus of each rank; the stars needed to be allowed to awaken.
 */
export interface AwakeningTuning {
  xp: number[];
  baies: number[];
  /** Stat bonus of each rank, compounding (0.32 = ×1.32 per rank) */
  bonusPerRank: number;
  /** Stars needed to fill the gauge and awaken */
  minStars: number;
}
export const AWAKENING_TUNING_DEFAULT: AwakeningTuning = {
  xp: [1_000_000, 2_000_000, 4_000_000, 7_000_000, 12_000_000],
  baies: [1_000, 2_500, 5_000, 9_000, 15_000],
  bonusPerRank: AWAKENING.statBonusPerRank,
  minStars: AWAKENING.minStars,
};
/** Limits the admins can set (checked by the server, used by the form) */
export const AWAKENING_LIMITS = {
  maxBonusPerRank: 1,
  /** The XP of a gauge (the XP column of a Pokémon holds up to about 2.1 billion) */
  maxXp: 1_000_000_000,
  maxBaies: 100_000_000,
};
/**
 * The values of the tuning that stats and rules read everywhere (computeStats, canAwaken…): the server loads them from the
 * admin settings, the client from the server. One place to set them, instead of passing the tuning through every call.
 */
export const awakeningLive = {
  bonusPerRank: AWAKENING.statBonusPerRank,
  minStars: AWAKENING.minStars,
};
export function applyAwakeningLive(t: Partial<Pick<AwakeningTuning, 'bonusPerRank' | 'minStars'>>) {
  if (typeof t.bonusPerRank === 'number' && Number.isFinite(t.bonusPerRank))
    awakeningLive.bonusPerRank = Math.max(0, Math.min(AWAKENING_LIMITS.maxBonusPerRank, t.bonusPerRank));
  if (typeof t.minStars === 'number' && Number.isInteger(t.minStars))
    awakeningLive.minStars = Math.max(1, Math.min(6, t.minStars));
}
/** Can this Pokémon still fill its awakening gauge (enough stars, maximum level, not at the last rank)? */
export const canAwaken = (level: number, stars: number, rank = 0) =>
  level >= BATTLE.maxLevel && stars >= awakeningLive.minStars && rank < AWAKENING.maxRank;
/** Does this Pokémon still gain XP (a level to climb, or a gauge to fill)? */
export const gainsXp = (level: number, stars: number, rank = 0) =>
  level < BATTLE.maxLevel || canAwaken(level, stars, rank);

/**
 * Tower money beyond the first hundred floors. Tunable live from the admin panel (the server keeps the current values;
 * these are the defaults): from floor `from` on, the base reward is multiplied by `multiplier`, and by `growth` more for
 * every floor above `from`.
 */
export interface TowerTuning {
  from: number;
  multiplier: number;
  growth: number;
  /** Difficulty: from this floor on, the enemies' stats also grow by `steepGrowth` per floor, compounding */
  steepFrom: number;
  steepGrowth: number;
}
/**
 * The last floor (300) pays about what the last Hard Arenas pay for a first victory (~125 000 ₽: the average of the last
 * eight is ~129 000), so that the top of the Tower is worth the same as the top of the Arenas. The money climbs on its own
 * curve (+2.25 % per floor beyond the Summit), not on the difficulty one.
 */
export const TOWER_TUNING_DEFAULT: TowerTuning = {
  from: 100,
  multiplier: 3,
  growth: 0.0225,
  // Awakening 5 made the floors 300-450 easy: beyond 500, +1 % compounding per floor (×1.6 at 550, ×2.7 at 600)
  steepFrom: 500,
  steepGrowth: 0.01,
};

export function towerPokedollarsOf(floor: number, t: TowerTuning = TOWER_TUNING_DEFAULT) {
  const base = 100 + floor * 25;
  if (floor <= t.from) return base;
  return Math.round(base * t.multiplier * (1 + (floor - t.from) * t.growth));
}

export const PVE_REWARDS = {
  /** Money of a won wild fight: coefficient × level^power (wild Pokémon level). ~13 ₽ at level 5, ~50 at 30, ~85 at 60, ~105 at 80 */
  grassPokedollarsCoef: 4,
  grassPokedollarsPower: 0.75,
  /** A won Arena fight that was already cleared: levels of the enemy team × this */
  gymRepeatPokedollarsPerLevel: 4,
  /** Rematches of an Arena already cleared, per trainer and per day (the rest of the money comes from the tall grass) */
  gymRematchesPerDay: 2,
  towerPokedollars: (floor: number, t: TowerTuning = TOWER_TUNING_DEFAULT) => towerPokedollarsOf(floor, t),
  /** Extra Balls on milestone floors */
  towerBalls: (floor: number): Partial<Record<BallType, number>> =>
    floor > 100 && floor % 10 === 0
      ? { master: 1 }
      : floor % 50 === 0
        ? { master: 1 }
        : floor % 10 === 0
          ? { ultra: 1 }
          : floor % 5 === 0
            ? { great: 2 }
            : {},
};

/** Pokédollars won for a wild fight against a Pokémon of this level */
export const grassPokedollars = (level: number) =>
  Math.round(PVE_REWARDS.grassPokedollarsCoef * level ** PVE_REWARDS.grassPokedollarsPower);

/** Partner talent: bonus given to the whole team in battle (see game/talents.ts) */
export const TALENT_BONUS = {
  /** Brasier / Torrent / Engrais / Essaim: always-on bonus + extra when below 1/3 HP (games: +50 % in danger) */
  pinchBase: 0.1,
  pinchBonus: 0.4,
  /** Talents boosting one move type */
  typeDamage: 0.15,
  /** Stat boost of the team */
  stat: 0.1,
  /** Stat drop of the enemy team (Intimidation ×1.5) */
  enemyStat: 0.1,
  /** Accuracy drop of the enemies (Pression, Voile Sable…) */
  evasion: 0.1,
  /** Added to the critical hit chance (Chanceux) */
  crit: 0.08,
  /** Extra critical damage (Sniper) */
  sniper: 0.5,
  /** Accuracy multiplier bonus (Regard Vif ×1, Œil Composé ×3) */
  accuracy: 0.1,
  /** Chance to inflict a status on contact (Statik, Corps Ardent…; games: 30 %) */
  contactStatusChance: 0.3,
  /** Damage reduction from resisted types (Isograisse; games: −50 %) */
  resist: 0.4,
  /** Super effective damage reduction (Filtre; games: −25 %) */
  superEffective: 0.25,
  /** Damage reduction at full HP (Multiécaille; games: −50 %) */
  fullHp: 0.4,
  /** Technicien (games: ×1.5 for power <= 60) */
  technician: 0.4,
  /** Mâchoire Forte (games: ×1.5 for biting moves) */
  strongJaw: 0.4,
  /** Adaptabilité: every move */
  adaptability: 0.12,
  /** Rewards */
  xp: 0.2,
  money: 0.25,
  /** Ramassage: chance to find a Poké Ball after a victory */
  ballChance: 0.15,
  /** Vampirisme: share of the damage dealt that is healed */
  lifesteal: 0.25,
  /** Regeneration: share of max HP healed at the end of each turn */
  regen: 0.06,
  /** Coup de grâce: extra damage against targets under `executeBelow` of their HP */
  executeBelow: 0.35,
  executePct: 0.35,
  /** Entrée fracassante: extra damage of the first attack after entering */
  opening: 0.3,
  /** Rage de survivant: extra damage per fallen teammate (up to 2) */
  revenge: 0.15,
  /** Bouclier d'entrée: reduction of the first hit each Pokémon takes */
  shield: 0.4,
  /** Épines: share of physical damage returned to the attacker */
  reflect: 0.25,
  /** Dernier souffle: heal at 25 % HP, once per Pokémon */
  lastStand: 0.3,
  /** The talent grows with the partner's stars: strength × (1 + starScale × (stars − 1)) */
  starScale: 0.1,
  /** The talent of a rare Pokémon is stronger than the same talent on a common one (Mew's Synchro vs Abra's) */
  rarityScale: { common: 1, uncommon: 1, rare: 1, epic: 1, mythical: 1.5, legendary: 2 } as Record<
    'common' | 'uncommon' | 'rare' | 'epic' | 'mythical' | 'legendary',
    number
  >,
};

/**
 * Reward of each achievement, granted once when it unlocks. Mixed on purpose, by difficulty:
 *  - easy ones pay a single kind of reward (money, Balls, or just a title)
 *  - middle ones pay two (a title + money or Balls, or money + Balls)
 *  - hard ones pay three (title + money + Balls)
 * Whether an achievement also grants a title is set in achievements.ts (`title`).
 */
export const ACHIEVEMENT_REWARDS: Record<
  string,
  { pokedollars?: number; balls?: Partial<Record<BallType, number>> }
> = {
  // Priced by how hard each one REALLY is to get (not by its tier): the effort is estimated in Pokédollars of Balls
  // (Poké Ball 100 ₽, Super Ball 700 ₽; Hyper ≈ 5 000 ₽ and Master ≈ 30 000 ₽ by what they pull) or in hours of play,
  // and the reward grows with it, compressed so the top stays reasonable. Rough reward value in brackets.
  // Pokédex: 100 species ≈ 11 000 ₽ of Balls, 500 ≈ 96 000 ₽; a whole region needs its Legendaries, which only Super / Hyper /
  // Master Balls give (millions of ₽ of Balls), and the whole Pokédex is far beyond that.
  'dex-10': { pokedollars: 1000, balls: { poke: 5 } }, // (1.5k)
  'dex-100': { pokedollars: 3000, balls: { great: 1 } }, // (3.7k)
  'dex-250': { pokedollars: 5000, balls: { great: 3 } }, // (7k)
  'dex-500': { pokedollars: 8000, balls: { ultra: 1 } }, // (13k)
  'region-1': { pokedollars: 100000, balls: { master: 3, ultra: 10 } }, // (240k)
  'region-5': { pokedollars: 200000, balls: { master: 5, ultra: 20 } }, // (450k)
  'dex-all': { pokedollars: 300000, balls: { master: 6, ultra: 24 } }, // (600k)
  charm: { pokedollars: 120000, balls: { master: 3 } }, // (210k) unlocks with the whole Pokédex, and gives ×3 shiny
  // Chromatiques: 1/512 per pull, so ≈ 51 000 ₽ for the first, ≈ 515 000 ₽ for 10 species, ≈ 2.6 M ₽ for 50
  'shiny-1': { pokedollars: 6000, balls: { great: 4 } }, // (9k)
  'shiny-10': { pokedollars: 20000, balls: { ultra: 2, great: 3 } }, // (32k)
  'shiny-50': { pokedollars: 40000, balls: { master: 1, ultra: 2 } }, // (80k)
  'shiny-25': { pokedollars: 25000, balls: { ultra: 3 } },
  'shiny-100': { pokedollars: 60000, balls: { master: 1, ultra: 3 } },
  'shiny-250': { pokedollars: 100000, balls: { master: 2, ultra: 3 } },
  'shiny-500': { pokedollars: 150000, balls: { master: 3, ultra: 4 } },
  'shiny-all': { pokedollars: 300000, balls: { master: 5 } },
  // Balls opened (100 ₽ each)
  'open-50': {},
  'open-500': { pokedollars: 6000, balls: { great: 4 } }, // (9k)
  'open-2000': { pokedollars: 10000, balls: { ultra: 1, great: 6 } }, // (19k)
  'open-5000': { pokedollars: 15000, balls: { ultra: 2, great: 8 } }, // (31k)
  // Légendes: one Legendary ≈ 62 Hyper Balls, 20 of the 71 ≈ 1 500 Hyper Balls; one Mythical ≈ 42 Hyper, 10 of 23 ≈ 530 Hyper
  'legend-1': { pokedollars: 15000, balls: { ultra: 2, great: 4 } }, // (28k)
  'legend-20': { pokedollars: 60000, balls: { master: 2, ultra: 3 } }, // (135k)
  'mythical-1': { pokedollars: 10000, balls: { ultra: 1, great: 6 } }, // (19k)
  'mythical-10': { pokedollars: 40000, balls: { master: 1, ultra: 2 } }, // (80k)
  // Fusion & entraînement: ★★★ needs 9 copies of one species (≈ 170 000 ₽ of Balls), ★★★★★★ needs 243 (millions)
  'stars-3': { pokedollars: 10000, balls: { ultra: 1, great: 3 } }, // (17k)
  'stars-6': { pokedollars: 100000, balls: { master: 3, ultra: 4 } }, // (210k)
  'level-50': { pokedollars: 3000, balls: { great: 3 } }, // (5k)
  'level-100': { pokedollars: 20000, balls: { ultra: 3, great: 6 } }, // (39k)
  // Combat (hours of play)
  'wins-10': {},
  'arena-league-bronze': {},
  'arena-league-silver': {},
  'arena-league-gold': {},
  'arena-league-master': {},
  'arena-champion': {},
  'wins-200': { pokedollars: 2000, balls: { great: 1 } }, // (3k)
  'wins-1000': { pokedollars: 5000, balls: { great: 4 } }, // (8k)
  'badges-1': {},
  'badges-8': { pokedollars: 6000, balls: { great: 5 } }, // (9.5k)
  league: { pokedollars: 8000, balls: { ultra: 1 } }, // (13k)
  'leagues-3': { pokedollars: 20000, balls: { ultra: 3, great: 7 } }, // (40k)
  'leagues-6': { pokedollars: 30000, balls: { master: 1, ultra: 3 } }, // (75k)
  // Hard mode: the Hard League of each region (r = 0 Kanto … 8 Paldea), then every Hard Arena
  ...Object.fromEntries(
    Array.from({ length: 9 }, (_, r) => [
      `hard-r${r}`,
      { pokedollars: 25000 + 5000 * r, balls: { master: 1, ultra: 2 + Math.floor(r / 3) } },
    ]),
  ),
  'hard-all': { pokedollars: 300000, balls: { master: 5 } },
  // Extreme mode: worth more than the Hard one (the League of each region, r = 0 Kanto … 8 Paldea, then every Extreme Arena)
  'extreme-1': { pokedollars: 50000, balls: { ultra: 3 } },
  ...Object.fromEntries(
    Array.from({ length: 9 }, (_, r) => [
      `extreme-r${r}`,
      { pokedollars: 100000 + 20000 * r, balls: { master: 2 + Math.floor(r / 3), ultra: 4 } },
    ]),
  ),
  'extreme-all': { pokedollars: 1000000, balls: { master: 10 } },
  // Awakening: a rank costs a long climb in XP and Baies, and the last ones need the Extreme mode
  'awaken-1': { pokedollars: 50000, balls: { ultra: 3, great: 5 } },
  'awaken-2': { pokedollars: 100000, balls: { master: 1, ultra: 3 } },
  'awaken-3': { pokedollars: 200000, balls: { master: 2, ultra: 4 } },
  'awaken-4': { pokedollars: 400000, balls: { master: 3, ultra: 6 } },
  'awaken-5': { pokedollars: 800000, balls: { master: 5, ultra: 10 } },
  'awaken-team': { pokedollars: 150000, balls: { master: 2, ultra: 4 } },
  'awaken-team-5': { pokedollars: 2000000, balls: { master: 10 } },
  'leagues-all': { pokedollars: 60000, balls: { master: 2, ultra: 6 } }, // (150k)
  // One badge set and one League for each region after Kanto (r = 1 Johto … 8 Paldea): they grow with the region
  ...Object.fromEntries(
    Array.from({ length: 8 }, (_, i) => i + 1).flatMap((r) => [
      [
        `badges-r${r}`,
        { pokedollars: 3000 + 1500 * r, balls: r < 4 ? { great: 3 } : { ultra: r >= 6 ? 2 : 1 } },
      ],
      [
        `league-r${r}`,
        {
          pokedollars: 8000 + 3000 * r,
          balls: { ultra: 1 + Math.floor(r / 3), ...(r >= 6 ? { master: 1 } : {}) },
        },
      ],
    ]),
  ),
  // Tour
  'tower-10': { pokedollars: 2000, balls: { poke: 5 } }, // (2.5k)
  'tower-25': { pokedollars: 5000, balls: { great: 4 } }, // (8k)
  'tower-50': { pokedollars: 20000, balls: { ultra: 3, great: 7 } }, // (40k)
  'tower-100': { pokedollars: 40000, balls: { master: 1, ultra: 6 } }, // (100k): needs an endgame team
  'tower-150': { pokedollars: 60000, balls: { master: 1, ultra: 4 } },
  'tower-200': { pokedollars: 120000, balls: { master: 2, ultra: 4 } },
  'tower-250': { pokedollars: 200000, balls: { master: 3, ultra: 6 } },
  'tower-300': { pokedollars: 350000, balls: { master: 5, ultra: 10 } },
  'tower-400': { pokedollars: 500000, balls: { master: 6, ultra: 10 } },
  'tower-500': { pokedollars: 750000, balls: { master: 8, ultra: 12 } },
  'tower-600': { pokedollars: 1000000, balls: { master: 10, ultra: 15 } },
  'tower-700': { pokedollars: 1500000, balls: { master: 12, ultra: 20 } },
  // Social
  discord: { pokedollars: 3000, balls: { poke: 10, great: 3 } },
  'chat-50': {},
  'chat-500': { pokedollars: 3000, balls: { great: 2 } },
};

/**
 * World map (phase 4, Rise of Kingdoms style). One shared map: every player has a city, sends armies of Pokémon
 * across the map in real time to gather, fight wild camps, attack other cities or reinforce a guildmate.
 * Positions are computed from timestamps (an army has a departure and an arrival time): no tick moves anything.
 */
export type WorldNodeType = 'mine' | 'berry' | 'lab';

/**
 * The kingdoms (realms) of the World mode: separate maps, each with its own land, its own cities, sites, camps and
 * bosses. A player lives in one and can move to another for a high price (`WORLD.realms`).
 * `terrain`: the noise offset and scales, and the cut-offs of the terrain value (below `water` = water, up to `sand`,
 * `grass`, `forest`, then rock). `nodeMult`: how rich the realm is in each kind of site. `avoidRock`: cities, sites
 * and camps stay off the mountains (in a mountain realm they would be unreachable).
 */
export interface RealmDef {
  id: number;
  name: string;
  tagline: string;
  /** Short list of what makes it different, shown when choosing */
  traits: string[];
  /** Colour of its badge in the interface */
  color: string;
  terrain: {
    ox: number;
    oy: number;
    scaleA: number;
    scaleB: number;
    water: number;
    sand: number;
    grass: number;
    forest: number;
  };
  nodeMult: Record<'mine' | 'berry' | 'lab', number>;
  avoidRock: boolean;
}
export const REALMS: RealmDef[] = [
  {
    id: 0,
    name: 'Royaume d’Émeraude',
    tagline: 'Plaines, forêts et lacs : le royaume équilibré.',
    traits: ['Terrain varié', 'Sites répartis également'],
    color: '#22c55e',
    terrain: { ox: 0, oy: 0, scaleA: 9, scaleB: 3.5, water: 0.3, sand: 0.36, grass: 0.66, forest: 0.8 },
    nodeMult: { mine: 1, berry: 1, lab: 1 },
    avoidRock: false,
  },
  {
    id: 1,
    name: 'Archipel d’Azur',
    tagline: 'Des îles sous les vents : la mer est partout.',
    traits: ['Beaucoup d’eau : les Pokémon Eau sont précieux', 'Riche en champs de baies'],
    color: '#38bdf8',
    terrain: { ox: 517, oy: 233, scaleA: 7, scaleB: 3, water: 0.44, sand: 0.49, grass: 0.72, forest: 0.88 },
    nodeMult: { mine: 0.8, berry: 1.35, lab: 0.9 },
    avoidRock: true,
  },
  {
    id: 2,
    name: 'Pics de Basalte',
    tagline: 'Des chaînes de montagnes et de rares vallées.',
    traits: ['Montagnes : les Pokémon Vol ouvrent des raccourcis', 'Riche en mines'],
    color: '#a8a29e',
    terrain: { ox: 1291, oy: 877, scaleA: 13, scaleB: 4, water: 0.16, sand: 0.2, grass: 0.4, forest: 0.56 },
    nodeMult: { mine: 1.4, berry: 0.8, lab: 0.9 },
    avoidRock: true,
  },
  {
    id: 3,
    name: 'Dunes d’Ambre',
    tagline: 'Un désert brûlant, des oasis et des ruines.',
    traits: ['Désert presque sans eau', 'Riche en laboratoires'],
    color: '#f59e0b',
    terrain: {
      ox: 2203,
      oy: 1549,
      scaleA: 11,
      scaleB: 3.5,
      water: 0.18,
      sand: 0.58,
      grass: 0.7,
      forest: 0.8,
    },
    nodeMult: { mine: 0.9, berry: 0.7, lab: 1.5 },
    avoidRock: true,
  },
];
export const realmDef = (realm: number): RealmDef => REALMS[realm] ?? REALMS[0]!;

export const WORLD = {
  /**
   * In the World, what a Pokémon is (its species and stars) decides a fight far more than its level: the level
   * only moves the stats a quarter as much as in the other modes (it is still shown, still earned, still counts).
   * `statLevel = refLevel + (level − refLevel) × levelWeight`, used for both sides of every World fight.
   */
  power: {
    refLevel: 50,
    levelWeight: 0.25,
    /**
     * How much of its awakening a Pokémon brings into the World (fights against players, camps, bosses, ranking): half of its
     * ranks, so that an awakened army does not crush the others there (the Tower and the Raids use the full rank)
     */
    awakeningWeight: 0.5,
  },
  /** Scouting a city: what it costs and how often the same city can be scouted */
  scout: { cost: 150, cooldownSeconds: 60 },
  /** Guild rallies: the leader or an officer calls, the members commit an army each, and they march as one */
  rally: { gatherMinutes: 5, maxArmies: 6, maxTeam: 9 },
  /**
   * Moving the city to another kingdom: it costs a lot (more with a bigger city), takes the whole city with it (level,
   * buildings, stock), can only be done with every army at home, and then a cooldown applies. The first move within
   * `freeHours` of the city's creation is free (to pick where to start); the city is shielded when it arrives.
   */
  realms: {
    baseCost: 200_000,
    perCityLevel: 50_000,
    baies: 5_000,
    cooldownHours: 72,
    freeHours: 24,
    arrivalShieldHours: 12,
  },
  /**
   * World bosses are events: one appears somewhere on the map, stays `durationMinutes`, and has a big pool of health
   * that no single attack can empty: every army that fights it (alone or in a guild rally) takes off what it deals,
   * and the boss only falls when SEVERAL players have hit it. Its team is strong and boosted.
   * `hpRounds`: its health pool is this many times the health of its whole team (one attack deals at most one team's worth).
   */
  bosses: {
    durationMinutes: 90,
    gapHours: [2, 5] as [number, number],
    /** Not closer than this to a city (tiles) */
    minCityDistance: 9,
    /** One giant Pokémon (a fully evolved species with at least this total), at this level and stars, its stats multiplied by `boost` */
    minBst: 500,
    monLevel: 70,
    stars: 4,
    boost: 2.2,
    hpRounds: 12,
    /** No player can deal more than this share of the boss's health: it takes at least 1 / maxShare players to beat it */
    maxShare: 0.3,
    /** Everyone who hit it gets this when it falls */
    participation: {
      pokedollars: 15_000,
      baies: 2000,
      balls: { great: 4, ultra: 2 } as Partial<Record<'poke' | 'great' | 'ultra' | 'master', number>>,
    },
    /** The kill pool, shared by the share of the damage each player dealt (the rare Balls go to the best first) */
    kill: {
      pokedollars: 200_000,
      baies: 20_000,
      balls: { great: 12, ultra: 8, master: 2 } as Partial<
        Record<'poke' | 'great' | 'ultra' | 'master', number>
      >,
    },
    /** When it leaves unbeaten, those who hit it still get this share of the participation reward */
    consolation: 0.5,
  },
  /**
   * Kill points: the levels of the enemy Pokémon put out of the fight, scaled by the kind of fight. They rank players
   * and unlock rewards at milestones (each paid once).
   */
  kills: {
    pvp: 1,
    camp: 0.25,
    boss: 0.5,
    milestones: [
      { at: 300, balls: { great: 3 } },
      { at: 1000, balls: { great: 3, ultra: 1 } },
      { at: 3000, balls: { ultra: 3 } },
      { at: 8000, balls: { master: 1 } },
    ] as { at: number; balls: Partial<Record<'poke' | 'great' | 'ultra' | 'master', number>> }[],
  },
  /** The map is size × size tiles */
  size: 160,
  /** Seed of the generated map (resource sites and wild camps) */
  seed: 20260101,
  /**
   * Using a portal costs: every jump an army makes costs this, paid when it sets out (its way back through the same
   * portals is included). A player who cannot pay walks.
   */
  portal: { pokedollars: 400, baies: 12 },
  /** Marching speed in tiles per second. Crossing the whole map (160 tiles) takes about 9 minutes on foot, a neighbouring city is about a minute away; the portals cut the long trips short */
  speed: 0.3,
  /** Every duration is divided by this: 1 = real time, raise it only to test */
  timeSpeed: 1,
  /**
   * The world mode opens once every gym is beaten, all regions included (`GYMS.length`, checked by a test).
   * Until then a player has no city, so cannot be attacked either.
   */
  unlock: { badges: 112 },
  /** Pokémon per army */
  armySize: 3,
  /** Armies a player can have, by Barracks level (index 0 = no Barracks) */
  armiesByBarracks: [2, 3, 3, 4, 5, 5, 5, 5, 6, 6, 6],
  /** Armies a city can host as reinforcements */
  garrisonMax: 3,
  /** Minimum distance, in tiles, between two cities (about 30 cities fit in a kingdom) */
  spacing: 22,
  /** A city is a walled square of cityTiles × cityTiles tiles, cut into cityCells × cityCells cells for its buildings */
  cityTiles: 8,
  cityCells: 16,
  /** Resource sites and camps stay at least this far from the middle of a city */
  cityClearance: 6.5,
  city: {
    maxLevel: 10,
    /** Cost / time to reach levels 2 to 5: base × growth^(L − 2) (the city starts at level 1) */
    cost: { pokedollars: 1500, baies: 100, growth: 3.5 },
    seconds: { base: 600, growth: 4 },
    /** Levels 6 to 10, one by one (the growth above would end in weeks of waiting) */
    late: [
      { pokedollars: 150_000, baies: 10_000, seconds: 18 * 3600 },
      { pokedollars: 300_000, baies: 18_000, seconds: 24 * 3600 },
      { pokedollars: 550_000, baies: 30_000, seconds: 36 * 3600 },
      { pokedollars: 900_000, baies: 45_000, seconds: 48 * 3600 },
      { pokedollars: 1_500_000, baies: 70_000, seconds: 72 * 3600 },
    ],
    /** Hours of protection for a new city, and after losing a defence */
    /** The militia (defenders of a city with no army at home) gets this multiplier on all its stats */
    militiaBoost: 1.15,
    shieldHoursNew: 12,
    shieldHoursAfterLoss: 8,
    /** Resources that can never be looted, per city level (the Storehouses add to it) */
    protectedPokedollars: 6000,
    protectedBaies: 400,
  },
  /** Army carry capacity ("load"): each Pokémon carries base + perLevel × level, +10 % per extra star */
  load: { base: 40, perLevel: 2, starBonus: 0.1, barracksBonusPerLevel: 0.1 },
  nodes: {
    /** Few sites for the number of cities (about 1.2 per city plot), so that holding them is worth fighting for */
    count: { mine: 110, berry: 90, lab: 50 } as Record<WorldNodeType, number>,
    /** Resources at a site, by site level 1..5 (in the resource's own unit) */
    amount: {
      mine: [1200, 2400, 4800, 9600, 19200],
      berry: [120, 240, 480, 960, 1920],
      lab: [12, 24, 48, 96, 192],
    } as Record<WorldNodeType, number[]>,
    /** Load units needed to carry one unit of the resource */
    unitLoad: { mine: 2, berry: 6, lab: 35 } as Record<WorldNodeType, number>,
    /** A better site gives more per load: ×(1 + valuePerLevel × (level − 1)) */
    valuePerLevel: 0.5,
    /** Load units gathered per minute by an army */
    gatherPerMinute: 60,
    respawnMinutes: 30,
    /** Super Balls in the Balls found at level 3+ sites */
    greatShare: 0.2,
    greatFromLevel: 3,
  },
  camps: {
    count: 130,
    levels: 10,
    respawnMinutes: 15,
    /** Wild Pokémon level of a camp of level C: base + perLevel × (C − 1) */
    monLevel: { base: 4, perLevel: 7.5 },
    /** XP, money and Balls come from the same formulas as the grass fights, with these bonuses */
    xpBonus: 1.2,
    moneyFactor: 6,
    ballChance: 0.35,
    /** Camps of level 5+ drop Super Balls; level 9+ camps drop Ultra Balls in `ultraShare` of the drops (not sold anywhere) */
    greatFromLevel: 5,
    ultraFromLevel: 9,
    ultraShare: 0.4,
    /**
     * Fatigue: every fight against a camp tires the player's armies, whatever the result. Up to `free` points there is
     * no penalty; above, what the camps give (money, Balls, XP, points) falls down to `minFactor` at `free + span`.
     * Fatigue goes away by `recoverPerHour`: about that many camp fights an hour are paid in full.
     */
    fatigue: { perFight: 1, free: 6, span: 8, minFactor: 0.1, recoverPerHour: 4 },
  },
  /**
   * Attacks on cities: share of the wallet above the protected amount that is stolen, and share of what is waiting
   * UNCOLLECTED in the mines, fields and labs (it is not protected: collecting in time is the defence)
   */
  loot: { share: 0.2, storedShare: 0.4 },
  /** Trophies won by the attacker (and the defender when it holds); `field` for a battle between armies */
  trophies: { win: 20, defend: 10, field: 8 },
  /** Fights between armies on the map: how close the attacker must get, and how long it keeps chasing a moving target */
  field: { catchRadius: 1.5, chaseMaxLegs: 8 },
};

export type CityBuildingType =
  | 'mine'
  | 'berry'
  | 'lab'
  | 'pension'
  | 'storage'
  | 'barracks'
  | 'watchtower'
  | 'rampart'
  | 'academy'
  | 'market'
  | 'dojo'
  | 'fossil'
  | 'arena';

export interface CityBuildingConfig {
  label: string;
  /** Square footprint, in city cells (a cell is half a tile) */
  size: number;
  /** Highest level with a city of level 5 or less */
  maxLevel: number;
  /** Highest level with a city of level 6, 7, 8, 9 and 10 */
  lateMax: number[];
  /** How many may be built, by city level (index 0 = level 1) */
  countByTown: number[];
  /** Cost / time of reaching level L: base × growth^(L − 1) */
  cost: { pokedollars: number; baies: number; growth: number };
  /** Fixed price of each level (index 0 = level 1), when the curve is not used */
  costs?: { pokedollars: number; baies: number }[];
  seconds: { base: number; growth: number };
  /** Output per hour at level L, and hours of output a producer holds before it is full */
  /** (levels above `maxLevel` grow by `lateGrowth` instead of `growth`, so that late cities do not print money) */
  output?: { base: number; growth: number; lateGrowth?: number; capacityHours: number };
}

/** Price of each level of the Académie, the Marché, the Dojo and the Arène de ville */
const CIVIC_COSTS = [
  { pokedollars: 50_000, baies: 3_000 },
  { pokedollars: 80_000, baies: 5_000 },
  { pokedollars: 120_000, baies: 7_500 },
  { pokedollars: 180_000, baies: 11_000 },
  { pokedollars: 250_000, baies: 15_000 },
  { pokedollars: 350_000, baies: 20_000 },
  { pokedollars: 480_000, baies: 28_000 },
  { pokedollars: 650_000, baies: 36_000 },
  { pokedollars: 850_000, baies: 45_000 },
  { pokedollars: 1_100_000, baies: 60_000 },
];

/** The buildings inside a city. The town hall is the city itself (its level is the city level). */
export const CITY = {
  /** Builders (Machoc): constructions at the same time, by city level */
  workersByTown: [1, 1, 2, 2, 3, 3, 4, 4, 4, 5],
  /** A building reaches at most `levelsPerTown × city level` (capped by its own maximum) */
  levelsPerTown: 2,
  /** No construction ever takes longer than this */
  maxBuildSeconds: 48 * 3600,
  /** The town hall covers these cells in the middle of the city */
  hall: { from: 6, to: 9 },
  buildings: {
    mine: {
      label: 'Mine de Pokédollars',
      size: 2,
      maxLevel: 8,
      lateMax: [9, 10, 11, 12, 14],
      countByTown: [2, 2, 3, 3, 4, 4, 5, 5, 5, 6],
      cost: { pokedollars: 150, baies: 0, growth: 1.55 },
      seconds: { base: 30, growth: 1.7 },
      output: { base: 200, growth: 1.3, lateGrowth: 1.1, capacityHours: 8 },
    },
    berry: {
      label: 'Champ de Baies',
      size: 2,
      maxLevel: 8,
      lateMax: [9, 10, 11, 12, 14],
      countByTown: [2, 2, 3, 3, 4, 4, 5, 5, 5, 6],
      cost: { pokedollars: 120, baies: 0, growth: 1.5 },
      seconds: { base: 30, growth: 1.7 },
      output: { base: 180, growth: 1.35, lateGrowth: 1.22, capacityHours: 8 },
    },
    lab: {
      label: 'Labo du Prof',
      size: 2,
      maxLevel: 6,
      lateMax: [6, 7, 8, 9, 10],
      countByTown: [0, 1, 1, 1, 2, 2, 2, 3, 3, 3],
      cost: { pokedollars: 800, baies: 60, growth: 1.8 },
      seconds: { base: 600, growth: 2 },
      /** Poké Balls per hour; Super Balls from `greatFromLevel`, at `greatShare` of that rate */
      output: { base: 1, growth: 1.3, lateGrowth: 1.1, capacityHours: 8 },
    },
    pension: {
      label: 'Pension',
      size: 2,
      maxLevel: 6,
      lateMax: [6, 7, 8, 9, 10],
      countByTown: [0, 1, 1, 1, 2, 2, 2, 2, 2, 3],
      cost: { pokedollars: 600, baies: 40, growth: 1.7 },
      seconds: { base: 300, growth: 1.9 },
      /** XP per hour and per Pokémon placed inside */
      output: { base: 400, growth: 1.3, lateGrowth: 1.1, capacityHours: 12 },
    },
    storage: {
      label: 'Entrepôt',
      size: 2,
      maxLevel: 5,
      lateMax: [6, 7, 8, 9, 10],
      countByTown: [1, 1, 2, 2, 3, 3, 3, 4, 4, 4],
      cost: { pokedollars: 400, baies: 30, growth: 1.7 },
      seconds: { base: 120, growth: 2 },
    },
    barracks: {
      label: 'Caserne',
      size: 2,
      maxLevel: 5,
      lateMax: [6, 7, 8, 9, 10],
      countByTown: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      cost: { pokedollars: 500, baies: 40, growth: 1.9 },
      seconds: { base: 180, growth: 2 },
    },
    watchtower: {
      label: 'Tour de guet',
      size: 2,
      maxLevel: 5,
      lateMax: [5, 5, 5, 5, 5],
      countByTown: [0, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      cost: { pokedollars: 500, baies: 40, growth: 1.8 },
      seconds: { base: 240, growth: 1.9 },
    },
    rampart: {
      label: 'Remparts',
      size: 2,
      maxLevel: 5,
      lateMax: [6, 6, 7, 7, 8],
      countByTown: [0, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      cost: { pokedollars: 2000, baies: 100, growth: 2.4 },
      /** Round prices per level, in place of the growth curve */
      costs: [
        { pokedollars: 2_000, baies: 100 },
        { pokedollars: 5_000, baies: 250 },
        { pokedollars: 10_000, baies: 600 },
        { pokedollars: 25_000, baies: 1_500 },
        { pokedollars: 60_000, baies: 3_500 },
        { pokedollars: 150_000, baies: 8_000 },
        { pokedollars: 350_000, baies: 20_000 },
        { pokedollars: 800_000, baies: 50_000 },
      ],
      seconds: { base: 300, growth: 2 },
    },
    academy: {
      label: 'Académie',
      size: 2,
      maxLevel: 2,
      lateMax: [2, 4, 6, 8, 10],
      countByTown: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1],
      cost: { pokedollars: 50_000, baies: 3_000, growth: 1.5 },
      costs: CIVIC_COSTS,
      seconds: { base: 3600, growth: 1.4 },
    },
    market: {
      label: 'Marché',
      size: 2,
      maxLevel: 2,
      lateMax: [2, 4, 6, 8, 10],
      countByTown: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1],
      cost: { pokedollars: 50_000, baies: 3_000, growth: 1.5 },
      costs: CIVIC_COSTS,
      seconds: { base: 3600, growth: 1.4 },
    },
    dojo: {
      label: 'Dojo',
      size: 2,
      maxLevel: 2,
      lateMax: [2, 4, 6, 8, 10],
      countByTown: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1],
      cost: { pokedollars: 50_000, baies: 3_000, growth: 1.5 },
      costs: CIVIC_COSTS,
      seconds: { base: 3600, growth: 1.4 },
    },
    arena: {
      label: 'Arène de ville',
      size: 2,
      maxLevel: 2,
      lateMax: [2, 4, 6, 8, 10],
      countByTown: [0, 0, 0, 0, 0, 0, 0, 1, 1, 1],
      cost: { pokedollars: 50_000, baies: 3_000, growth: 1.5 },
      costs: CIVIC_COSTS,
      seconds: { base: 3600, growth: 1.4 },
    },
    fossil: {
      label: 'Atelier de fossiles',
      size: 2,
      maxLevel: 1,
      lateMax: [1, 2, 2, 3, 3],
      countByTown: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1],
      cost: { pokedollars: 100_000, baies: 6_000, growth: 3 },
      costs: [
        { pokedollars: 100_000, baies: 6_000 },
        { pokedollars: 400_000, baies: 20_000 },
        { pokedollars: 1_000_000, baies: 50_000 },
      ],
      seconds: { base: 4 * 3600, growth: 3 },
    },
  } as Record<CityBuildingType, CityBuildingConfig>,
  /** Tour de guet: from which level it tells what (1 = an attack is coming and when, 3 = who, 5 = with which Pokémon) */
  watchtower: { whoFromLevel: 3, teamFromLevel: 5, scoutAlertFromLevel: 2 },
  /** Remparts: every Pokémon that defends the city gets +this share of all its stats, per level */
  rampart: { statBonusPerLevel: 0.06, lateFrom: 5, lateStatBonusPerLevel: 0.03 },
  /** Pension: Pokémon places by level (index 0 = level 1) */
  pensionSlots: [1, 1, 2, 2, 3, 3, 3, 4, 4, 5],
  lab: { greatFromLevel: 3, greatShare: 0.2 },
  /** Each Entrepôt level protects this much more from looting */
  storageProtects: { pokedollars: 8000, baies: 550 },
  /** What a new city starts with (already built): type, level, top-left cell */
  start: [
    { type: 'mine', level: 1, cx: 1, cy: 2 },
    { type: 'berry', level: 1, cx: 12, cy: 2 },
    { type: 'barracks', level: 1, cx: 2, cy: 11 },
  ] as { type: CityBuildingType; level: number; cx: number; cy: number }[],
};

/**
 * Guilds. The guild hall (Maison de guilde) is levelled up together with donations; its level sets the size of the
 * guild and the bonuses of every member's Ranch. Index 0 = hall level 1.
 */
export const GUILD = {
  createCost: 5000,
  name: { min: 3, max: 20 },
  tag: { min: 2, max: 4 },
  descriptionMax: 140,
  maxMembersByHall: [20, 30, 40, 50, 60],
  /**
   * What must be donated (both resources) to go from hall level L to L + 1 (index = L − 1). It is priced per member the
   * guild can hold at that level (`maxMembersByHall[L − 1]`), so it grows with the number of players who share it:
   * each member's share is about a day of the daily gift and some play (₽), and a couple of berry trips (Baies).
   *   level 1 → 2: 20 members × 1 500 ₽ / 15 Baies · 2 → 3: 30 × 2 500 / 25 · 3 → 4: 40 × 4 000 / 40 · 4 → 5: 50 × 6 000 / 60
   * (the Baies are scarcer than money: one army brings ≈ 140 per berry trip)
   */
  hallUpgradeCost: [
    { pokedollars: 30_000, baies: 300 },
    { pokedollars: 75_000, baies: 750 },
    { pokedollars: 160_000, baies: 1600 },
    { pokedollars: 300_000, baies: 3000 },
  ],
  /** Bonus on everything the members' armies bring back, by hall level */
  bonusByHall: [0, 0.04, 0.08, 0.12, 0.16],
  /** Construction help: each help removes this share of the total build time (at least `helpMinSeconds`) */
  helpShare: 0.1,
  helpMinSeconds: 10,
  /** How many guildmates can help one construction, by hall level (a ceiling) */
  maxHelpsByHall: [3, 4, 5, 6, 7],
  /** …and at most this share of the other members of the guild (at least 1): a small guild cannot rush every site */
  helpMemberShare: 0.5,
  /** Gifts between guildmates: what one player may send in 24 hours */
  giftDailyLimit: { pokedollars: 2000, baies: 100 },
};

/**
 * The welcome cinematic (before the login): Professor Oak lends a Kanto starter and fights it with his Tauros.
 * It is a scripted demo played locally with the real battle engine: nothing is saved and the player always wins
 * (checked by a test for every starter, over many seeds).
 */
export const INTRO_DEMO = {
  starters: [1, 4, 7],
  starterLevel: 26,
  taurosId: 128,
  taurosLevel: 12,
  seed: 7,
} as const;

/** E-mail accounts */
export const PASSWORD_RESET = {
  /** Validity of the link sent by e-mail */
  ttlMinutes: 60,
} as const;

/** Sponsorship: a link with the pseudo of the sponsor; both sides are rewarded once the new player is really playing */
export const REFERRAL = {
  /** The new player must claim the link within this many days of creating the account */
  claimDays: 7,
  /** A referral counts (and pays) once the new player has done Kanto and Johto: all their badges and both Leagues (the 2nd region's Ligue is the last of REGION_END[1]) */
  validateRegions: 2,
  /** At most this many referrals per sponsor (against farming with fake accounts) */
  maxPerSponsor: 50,
  /** The new player gets this once, when claiming */
  welcome: { pokedollars: 5000, baies: 0, balls: { great: 2 } as Record<string, number> },
  /** The sponsor gets this for each validated referral */
  reward: { pokedollars: 20_000, baies: 500, balls: { ultra: 1 } as Record<string, number> },
  /** Bonus when the number of validated referrals reaches the key */
  milestones: {
    3: { pokedollars: 0, baies: 0, balls: { ultra: 3 } as Record<string, number> },
    10: { pokedollars: 50_000, baies: 2000, balls: { master: 1 } as Record<string, number> },
    25: { pokedollars: 150_000, baies: 5000, balls: { master: 2 } as Record<string, number> },
  } as Record<number, { pokedollars: number; baies: number; balls: Record<string, number> }>,
} as const;

/** Gift codes created by the admin and typed in by players */
export const GIFT_CODE = {
  /** Largest reward an admin can put in one code (a typo guard, not a game rule) */
  maxPokedollars: 1_000_000,
  maxBaies: 10_000,
  maxBallsPerType: 500,
  /** Wrong codes a player may type per hour before being paused (against guessing) */
  wrongAttemptsPerHour: 15,
  /** Longest validity an admin can set */
  maxDays: 365,
} as const;

/** Price of `quantity` Balls at `unitPrice` each (a discount from `GACHA.bulkDiscountFrom` Balls) */
export const ballsPrice = (unitPrice: number, quantity: number) =>
  Math.round(unitPrice * quantity * (quantity >= GACHA.bulkDiscountFrom ? GACHA.bulkPriceFactor : 1));

/**
 * Raids: a Dynamax rift opens on a giant Pokémon. It cannot be beaten: the whole point is to deal as much damage as possible
 * with your team, a few times a day. The harder you hit, the bigger the reward. Form items (Plates, Orbs, Mega Stones,
 * a big buff) only drop here, and rarely.
 */
export const RAID = {
  /** One Dynamax Pokémon per day, in turn */
  beasts: [3, 6, 9, 25, 68, 94, 99, 131, 133, 143, 569, 823, 849, 869, 879, 884] as number[],
  /** Raid crystals on the World map: an extra Raid (no daily attempt used), once per crystal and per player */
  crystals: {
    perRealm: 3,
    lifetimeMinutes: 180,
    gapMinutes: 25,
    /** The walls reach 4 tiles from the middle of a city (5.7 in a corner) */
    minCityDistance: 8,
    /** An army must stand this close to the crystal (tiles) for its Pokémon to take part */
    reach: 1.5,
    /** The rewards follow the Pokémon in the crystal: (its base-stat total / `reference`) ^ `power`, kept between `min` and `max` */
    difficulty: { reference: 520, power: 2, min: 0.5, max: 1.5 },
    /** What a crystal pays by damage tier (same tiers as the daily Raid): Pokédollars and Baies, nothing else */
    rewards: [
      { pokedollars: 3000, baies: 150 },
      { pokedollars: 8000, baies: 400 },
      { pokedollars: 20_000, baies: 1000 },
      { pokedollars: 45_000, baies: 2200 },
      { pokedollars: 100_000, baies: 5000 },
      { pokedollars: 200_000, baies: 10_000 },
    ] as { pokedollars: number; baies: number }[],
  },
  /** Players in a Raid (one Pokémon each) and turns fought */
  partySize: 4,
  turns: 10,
  attemptsPerDay: 3,
  /** The boss is not meant to fall: its HP bar (fixed) is only the scale of the score */
  bossHp: 30_000,
  /** `boost`: the boss's stats are multiplied by it (under 1 it is less sturdy and hits a little less hard) */
  boss: { level: 100, stars: 6, boost: 0.7 },
  /**
   * Every boss has its own tiers: the thresholds are multiplied by the boss's `scale`, which is how well a typical team
   * (the one below) does against it compared with the average boss. A boss that most teams scratch has lower thresholds,
   * one that is easy for them has higher ones, so that the same tier means the same effort on any day.
   */
  tierScale: {
    team: [376, 373, 248, 448] as number[], // Métalosse, Drattak, Tyranocif, Lucario
    stars: 4,
    level: 100,
    runs: 30,
    min: 0.5,
    /** (the top tier, at 72 %, must stay reachable: 72 x 1.35 = 97 %) */
    max: 1.35,
  },
  /** Damage tiers, in % of the boss's HP: the reward is the one of the highest tier reached */
  tiers: [
    {
      pct: 0,
      label: 'Égratignure',
      pokedollars: 1000,
      balls: { great: 1 } as Partial<Record<BallType, number>>,
      drop: 0,
    },
    { pct: 8, label: 'Impact', pokedollars: 3000, balls: { great: 2 }, drop: 0.002 },
    { pct: 19, label: 'Choc', pokedollars: 8000, balls: { ultra: 1 }, drop: 0.005 },
    { pct: 33, label: 'Fracas', pokedollars: 20000, balls: { ultra: 2 }, drop: 0.012 },
    { pct: 50, label: 'Cataclysme', pokedollars: 50000, balls: { ultra: 4, master: 1 }, drop: 0.03 },
    { pct: 72, label: 'Apocalypse', pokedollars: 120000, balls: { ultra: 6, master: 2 }, drop: 0.05 },
  ],
  /** Weekly points for an attempt, by tier index */
  weeklyPoints: [2, 5, 10, 20, 40, 70] as number[],
};

/** The highest Tower floor an admin can set for a player (the Tower itself has no end, the form needs a limit) */
export const TOWER_ADMIN_MAX_FLOOR = 999;

/** Weekly points of a fusion that gives a Pokémon `stars` stars (2 to 6) */
export const fusionPoints = (stars: number) =>
  WEEKLY.pointsPerFusion[Math.max(0, Math.min(WEEKLY.pointsPerFusion.length - 1, stars - 2))]!;

/**
 * Researches of the Académie: one at a time, no builder needed. A research cannot go above the level of the
 * Académie. `perLevel` is the share gained (or removed, for building times) by each level.
 */
export const RESEARCH = {
  maxLevel: 10,
  /** Price and duration of reaching level L (index 0 = level 1), the same for every research */
  levels: [
    { pokedollars: 20_000, baies: 1_500, hours: 1 },
    { pokedollars: 35_000, baies: 2_500, hours: 2 },
    { pokedollars: 60_000, baies: 4_000, hours: 4 },
    { pokedollars: 90_000, baies: 6_000, hours: 6 },
    { pokedollars: 130_000, baies: 8_500, hours: 8 },
    { pokedollars: 180_000, baies: 12_000, hours: 12 },
    { pokedollars: 250_000, baies: 16_000, hours: 18 },
    { pokedollars: 350_000, baies: 22_000, hours: 24 },
    { pokedollars: 500_000, baies: 30_000, hours: 36 },
    { pokedollars: 700_000, baies: 40_000, hours: 48 },
  ],
  techs: {
    harvest: { label: 'Récolte', icon: '⛏️', perLevel: 0.03, effect: 'vitesse de récolte sur les sites' },
    load: { label: 'Logistique', icon: '🎒', perLevel: 0.02, effect: 'charge transportée par les armées' },
    march: { label: 'Marche', icon: '👟', perLevel: 0.02, effect: 'vitesse des armées (hors ralliements)' },
    industry: {
      label: 'Industrie',
      icon: '🏭',
      perLevel: 0.02,
      effect: 'production des mines, champs et labos',
    },
    builders: { label: 'Chantiers', icon: '🧱', perLevel: 0.02, effect: 'de durée des travaux' },
    vault: {
      label: 'Coffres',
      icon: '🔒',
      perLevel: 0.05,
      effect: 'de ressources en plus à l’abri du pillage',
    },
    hunt: { label: 'Chasse', icon: '🏕️', perLevel: 0.03, effect: 'Pokédollars et XP des camps' },
  },
};
export type ResearchTech = keyof typeof RESEARCH.techs;

/**
 * Daily quests of the World: `count` of them are drawn from the list each day (French time). Each pays as soon as it is
 * done; doing all of them opens the chest. Money and Baies are multiplied by the town hall level.
 */
export const WORLD_QUESTS = {
  count: 3,
  reward: { pokedollars: 2_000, baies: 150 },
  chest: { pokedollars: 5_000, baies: 400, greatBalls: 3 },
  list: {
    gather: { label: 'Terminer des récoltes sur des sites', icon: '⛏️', target: 3, guild: false },
    camps: { label: 'Vaincre des camps sauvages', icon: '🏕️', target: 3, guild: false },
    kills: { label: 'Mettre K.O. des niveaux de Pokémon ennemis', icon: '⚔️', target: 200, guild: false },
    collect: { label: 'Collecter la production de tes bâtiments', icon: '🧺', target: 5, guild: false },
    help: { label: 'Aider les chantiers de ta guilde', icon: '🤝', target: 2, guild: true },
  },
};
export type WorldQuestId = keyof typeof WORLD_QUESTS.list;

/** Marché: Baies and Pokédollars traded at a base price, minus a tax that shrinks with its level */
export const MARKET = { baiePrice: 10, tax: 0.3, taxPerLevel: 0.02, dailyBaiesPerLevel: 30_000 };
/** Dojo: one type chosen; the Pokémon of that type get more stats when your army attacks (not bosses nor rallies) */
export const DOJO = { perLevel: 0.02, changeHours: 12 };
/** Arène de ville: Pokémon that always defend the city, with more stats */
export const ARENA = { slots: 3, perLevel: 0.015 };

/**
 * Guild sanctuaries: a few per kingdom. A guild takes one by beating its guardians with an army, then holds it for
 * `holdHours` (the winning team stays as guardians). Each one held adds to what its members collect in the World.
 */
export const SANCTUARY = {
  names: ['Sanctuaire de l’Aube', 'Sanctuaire du Zénith', 'Sanctuaire du Crépuscule'],
  bonus: 0.04,
  maxCounted: 3,
  holdHours: 24,
  /** Just after a capture nobody can attack it */
  protectHours: 1,
  guardianLevel: 70,
  /** Stat multiplier of the team left to guard it */
  guardBoost: 1.2,
  /** Distance kept between a sanctuary and any city or city plot (the walls of a city reach 4 tiles from its middle) */
  clearance: 14,
};
