import type { BallType, Rarity } from '@pokeranch/shared';

export interface Me {
  id: string;
  pseudo: string;
  avatar: string | null;
  starterSpeciesId: number | null;
  /** The Professor Chen cinematics already shown to this player */
  seenCinematics?: string[];
  /** E-mail accounts only (Google / Discord players have no password) */
  hasPassword?: boolean;
  /** Listed in ADMIN_IDS on the server */
  isAdmin?: boolean;
}
export interface PlayerState {
  pokedollars: number;
  baies: number;
  balls: Record<BallType, number>;
  pity: { counter: number; threshold: number };
  totalOpened: number;
  nextDailyAt: string | null;
  /** What the daily gift gives right now (the admins can change it) */
  dailyReward: { pokedollars: number; balls: Record<BallType, number> };
  shinyCharm: boolean;
  shinyOdds: number;
}
export interface Pull {
  instanceId: string;
  speciesId: number;
  rarity: Rarity;
  shiny: boolean;
  pity: boolean;
  isNewSpecies: boolean;
  isNewShiny: boolean;
}
export interface OpenResult {
  pulls: Pull[];
  pityCounter: number;
  balls: Record<BallType, number>;
}
export interface Instance {
  id: string;
  speciesId: number;
  stars: number;
  isShiny: boolean;
  level: number;
  /** Awakening gauge (XP) of a 6-star Pokémon at the maximum level */
  xp: number;
  /** Awakening rank, 0 to 5 */
  awakening: number;
  locked: boolean;
  favorite: boolean;
  isNew: boolean;
  obtainedAt: string;
}
export interface FuseResult {
  instance: Instance;
  fromSpeciesId: number;
  consumedIds: string[];
  isNewSpecies: boolean;
  isNewShiny: boolean;
}
/** A Pokémon made to take one of its evolutions */
export interface EvolveResult {
  instance: Instance;
  fromSpeciesId: number;
  toSpeciesId: number;
  isNewSpecies: boolean;
  isNewShiny: boolean;
}
export interface PokedexEntry {
  speciesId: number;
  seen: boolean;
  caught: boolean;
  caughtShiny: boolean;
  isNew: boolean;
}
export interface Pokedex {
  entries: PokedexEntry[];
  /** Regional forms (Alola, Galar…): their own entries, outside the main Pokédex count */
  regional: { total: number; caught: number };
  caughtCount: number;
  shinyCount: number;
  shinyCharm: boolean;
  total: number;
  milestones: {
    pct: number;
    pokedollars: number;
    balls: Partial<Record<BallType, number>>;
    required: number;
    claimed: boolean;
  }[];
}

export interface LeaderboardResult {
  board: string;
  meta: { label: string; icon: string; unit: string };
  week?: string;
  entries: {
    rank: number;
    score: number;
    user: {
      id: string;
      pseudo: string;
      avatar: string | null;
      title: {
        text: string;
        tier: string;
        ornament: string | null;
        elite?: boolean;
        ball?: string | null;
      } | null;
      ornament: string | null;
    };
  }[];
  me: { rank: number; score: number } | null;
}

export interface ProfileMon {
  id: string;
  speciesId: number;
  stars: number;
  isShiny: boolean;
  level: number;
  awakening?: number;
  power: number;
}
export interface Profile {
  /** PvP Arena points of the week (they give the league) */
  arenaPoints: number;
  user: {
    id: string;
    pseudo: string;
    avatar: string | null;
    createdAt: string;
    starterSpeciesId: number | null;
    partner: ProfileMon | null;
    title: {
      text: string;
      tier: string;
      ornament: string | null;
      elite?: boolean;
      ball?: string | null;
    } | null;
  };
  achievements: { unlocked: string[]; total: number };
  showcase: ProfileMon[];
  showcaseAuto: boolean;
  stats: {
    pokemon: number;
    shinies: number;
    legendaries: number;
    pokedex: number;
    pokedexTotal: number;
    shinyDex: number;
    totalOpened: number;
    ballsOpened: Record<string, number>;
    power: number;
    maxStars: number;
    maxLevel: number;
    strongest: ProfileMon | null;
    shinyCharm: boolean;
  };
  dexByRegion: { region: string; caught: number; total: number }[];
  rarities: Record<import('@pokeranch/shared').Rarity, { caught: number; total: number }>;
  pve: {
    badges: number;
    /** Hard Arenas beaten */
    hardBadges: number;
    /** Extreme Arenas beaten */
    extremeBadges: number;
    gyms: {
      index: number;
      region: string;
      leader: string;
      badge: string;
      badgeSprite: number | null;
      isLeague: boolean;
      type: import('@pokeranch/shared').TypeSlug;
      beaten: boolean;
    }[];
    towerMaxFloor: number;
    wildWins: number;
    battlesWon: number;
    battlesLost: number;
    byMode: Record<string, { won: number; lost: number }>;
    pokedollarsEarned: number;
  };
  ranks: Record<string, { rank: number; score: number } | null>;
}

export interface BattleMonView {
  speciesId: number;
  level: number;
  stars: number;
  shiny?: boolean;
  boost?: number;
  instanceId?: string;
}
export interface XpGain {
  instanceId: string;
  speciesId: number;
  gained: number;
  levelBefore: number;
  levelAfter: number;
  xp: number;
  /** Awakening rank of the Pokémon (the XP of a maximum-level 6-star one fills the awakening gauge) */
  awakening?: number;
  /** The species it evolved into at this level (evolution by level) */
  evolvedTo?: number;
}
export interface BattleResponse {
  battleId: number;
  mode: 'grass' | 'gym' | 'tower';
  ref: string;
  player: BattleMonView[];
  enemy: BattleMonView[];
  result: import('@pokeranch/shared').BattleResult;
  rewards: {
    won: boolean;
    xp: XpGain[];
    pokedollars?: number;
    balls?: Partial<Record<BallType, number>>;
    badge?: string;
    badgeSprite?: number | null;
    firstClear?: boolean;
    floor?: number;
    foundBall?: boolean;
  };
  pokedollars: number;
  balls: Record<BallType, number>;
  partner: {
    instanceId: string;
    speciesId: number;
    shiny: boolean;
    stars: number;
    talent: { slug: string; name: string; description: string; scale: number };
  } | null;
}
export interface PveState {
  badges: number;
  towerMaxFloor: number;
  wildWins: number;
  team: string[];
  zones: (import('@pokeranch/shared').Zone & { unlocked: boolean })[];
  gyms: (import('@pokeranch/shared').Gym & { beaten: boolean; unlocked: boolean })[];
  /** Hard mode: the same Arenas, much harder, once every Arena is cleared */
  hard: {
    unlocked: boolean;
    badges: number;
    gyms: (import('@pokeranch/shared').Gym & { beaten: boolean; unlocked: boolean })[];
  };
  /** Extreme mode: a third time, once every Hard Arena is cleared */
  extreme: {
    unlocked: boolean;
    badges: number;
    gyms: (import('@pokeranch/shared').Gym & { beaten: boolean; unlocked: boolean })[];
  };
  nextFloor: import('@pokeranch/shared').TowerFloor;
  /** Live Tower money settings (beyond the first floors) */
  towerTuning: import('@pokeranch/shared').TowerTuning;
  /** Rematches of cleared Arenas left today */
  rematch: { left: number; max: number; resetsAt: string };
  partner: {
    instanceId: string;
    speciesId: number;
    shiny: boolean;
    stars: number;
    talent: { slug: string; name: string; description: string; scale: number };
  } | null;
}

export interface AchievementsResponse {
  achievements: (import('@pokeranch/shared').Achievement & {
    current: number;
    unlockedAt: string | null;
    reward: import('@pokeranch/shared').AchievementReward;
  })[];
  equipped: { title: string | null };
  titles: {
    id: string;
    title: string;
    tier: string;
    ornament: string | null;
    elite: boolean;
    ball: string | null;
  }[];
}

export type WorldNodeType = import('@pokeranch/shared').WorldNodeType;
export type ArmyStatus =
  'home' | 'marching' | 'gathering' | 'returning' | 'garrison' | 'standing' | 'rallying';
export type TargetKind = 'node' | 'camp' | 'city' | 'ally' | 'point' | 'army' | 'rally' | 'sanctuary';
export interface WorldPoint {
  x: number;
  y: number;
}
export interface WorldArmy {
  id: string;
  slot: number;
  status: ArmyStatus;
  from: WorldPoint;
  to: WorldPoint;
  /** The bends of a detour around water / mountains: [from, …, to], null for a straight road */
  route: WorldPoint[] | null;
  at: WorldPoint;
  departAt: string | null;
  arriveAt: string | null;
  targetKind: TargetKind | null;
  targetId: string | null;
  nextEvent: string | null;
  nextEventAt: string | null;
  carried: { type: WorldNodeType; amount: number } | null;
  gatherStartedAt: string | null;
  gatherEndsAt: string | null;
  load: number;
  pokemon: {
    instanceId: string;
    speciesId: number;
    level: number;
    stars: number;
    awakening: number;
    shiny: boolean;
  }[];
}
export type CityBuildingType = import('@pokeranch/shared').CityBuildingType;
export interface CityBuildingView {
  id: string;
  type: CityBuildingType;
  label: string;
  level: number;
  /** Top-left cell inside the city grid, and the size in cells */
  cx: number;
  cy: number;
  size: number;
  maxLevel: number;
  upgrade: { target: number; endsAt: string; secondsLeft: number; totalSeconds: number } | null;
  next: { level: number; cost: { pokedollars: number; baies: number }; seconds: number } | null;
  /** Output waiting at the time of the request, its capacity and the rate per hour (for the live counter) */
  pending: number;
  capacity: number;
  perHour: number;
  slots: number;
  pokemon: {
    instanceId: string;
    speciesId: number;
    level: number;
    stars: number;
    awakening: number;
    shiny: boolean;
  }[];
}
export interface WorldState {
  serverNow: string;
  /** Camp fatigue: what the camps pay (1 = in full) while the armies are tired */
  campFatigue?: { value: number; factor: number };
  size: number;
  armyCapacity: number;
  /** The city is cityTiles × cityTiles tiles, cut into cityCells × cityCells cells; the hall covers hall.from..to */
  cityTiles: number;
  cityCells: number;
  hall: { from: number; to: number };
  city: {
    x: number;
    y: number;
    /** The kingdom the city stands in */
    realm: number;
    /** The player is still being guided through their first steps */
    tutorial: boolean;
    level: number;
    maxLevel: number;
    armySlots: number;
    shieldUntil: string | null;
    trophies: number;
    upgrade: { target: number; endsAt: string; secondsLeft: number; totalSeconds: number } | null;
    next: { level: number; pokedollars: number; baies: number; seconds: number } | null;
  };
  guildBonus: number;
  protected: { pokedollars: number; baies: number };
  workers: { busy: number; total: number };
  limits: {
    type: CityBuildingType;
    label: string;
    size: number;
    count: number;
    max: number;
    cost: { pokedollars: number; baies: number };
    seconds: number;
  }[];
  buildings: CityBuildingView[];
  armies: WorldArmy[];
  /** The Académie (level 0 = none): every research, the one in progress, the price of the next levels */
  academy: {
    level: number;
    active: {
      tech: import('@pokeranch/shared').ResearchTech;
      level: number;
      endsAt: string;
      secondsLeft: number;
      totalSeconds: number;
    } | null;
    techs: {
      id: import('@pokeranch/shared').ResearchTech;
      level: number;
      next: { pokedollars: number; baies: number; seconds: number } | null;
    }[];
  };
  /** The Marché (level 0 = none): price of one Baie each way, and what was traded today */
  market: { level: number; tax: number; buy: number; sell: number; limit: number; used: number };
  dojo: { level: number; type: import('@pokeranch/shared').TypeSlug | null; changeAt: string | null };
  /** Today's quests: paid as soon as they are done, the chest once all of them are */
  quests: {
    resetAt: string;
    list: {
      id: import('@pokeranch/shared').WorldQuestId;
      progress: number;
      target: number;
      done: boolean;
    }[];
    reward: { pokedollars: number; baies: number };
    chest: { pokedollars: number; baies: number; greatBalls: number; done: boolean };
  };
  /** Levels of the Tour de guet and the Remparts (0 = none) */
  watchtower: number;
  rampart: number;
  /** Attacks on their way, as far as the Tour de guet shows them */
  incoming: {
    id: string;
    arriveAt: string | null;
    departAt: string | null;
    from: string | null;
    team: { speciesId: number; level: number; stars: number }[] | null;
  }[];
  unreadReports: number;
}
export interface BuildingsCollect {
  collected: {
    pokedollars: number;
    baies: number;
    balls: Record<BallType, number>;
    xp: { instanceId: string; speciesId: number; gained: number; levelBefore: number; levelAfter: number }[];
  };
  world: WorldState;
}
export interface WorldArea {
  serverNow: string;
  /** The guild sanctuaries of the kingdom */
  sanctuaries?: {
    id: string;
    name: string;
    x: number;
    y: number;
    guild: { id: string; tag: string; name: string } | null;
    mine: boolean;
    heldUntil: string | null;
    protectedUntil: string | null;
    guardians: { speciesId: number; level: number; stars: number }[];
  }[];
  /** Dynamax Raid crystals in sight */
  crystals?: { id: string; x: number; y: number; speciesId: number; endsAt: string }[];
  cities: {
    userId: string;
    pseudo: string;
    level: number;
    /** Level of the Remparts: the look of the walls */
    wall: number;
    x: number;
    y: number;
    tag: string | null;
    trophies: number;
    mine: boolean;
    ally: boolean;
    shielded: boolean;
  }[];
  nodes: {
    id: string;
    type: WorldNodeType;
    level: number;
    x: number;
    y: number;
    amount: number;
    busy: boolean;
  }[];
  camps: {
    id: string;
    level: number;
    x: number;
    y: number;
    slot: number;
    respawns: number;
    boss: boolean;
    endsAt: string | null;
    hp?: number;
    maxHp?: number;
  }[];
  armies: {
    id: string;
    owner: { userId: string; pseudo: string; mine: boolean; ally: boolean; shielded: boolean };
    status: ArmyStatus;
    from: WorldPoint;
    to: WorldPoint;
    route: WorldPoint[] | null;
    departAt: string | null;
    arriveAt: string | null;
    targetKind: TargetKind | null;
    /** Species of the Pokémon of the army (up to 3) */
    team: number[];
  }[];
}
export interface WorldReport {
  id: number;
  kind:
    | 'camp'
    | 'gather'
    | 'attack'
    | 'defense'
    | 'reinforce'
    | 'field'
    | 'scout'
    | 'scoutAlert'
    | 'rally'
    | 'boss'
    | 'sanctuary'
    | 'milestone';
  battleId: number | null;
  data: Record<string, unknown>;
  unread: boolean;
  createdAt: string;
}

export type GuildRole = 'leader' | 'officer' | 'member';
export interface GuildState {
  invites: { guildId: string; name: string; tag: string }[];
  requested: { guildId: string; name: string; tag: string }[];
  createCost: number;
  guild: null | {
    id: string;
    name: string;
    tag: string;
    description: string;
    role: GuildRole;
    hall: {
      level: number;
      maxLevel: number;
      members: number;
      maxMembers: number;
      bonus: number;
      maxHelps: number;
      next: null | {
        pokedollars: { have: number; need: number };
        baies: { have: number; need: number };
        nextBonus: number;
        nextMembers: number;
      };
    };
    members: {
      userId: string;
      pseudo: string;
      avatar: string | null;
      role: GuildRole;
      joinedAt: string;
      donatedPokedollars: number;
      donatedBaies: number;
    }[];
    requests: {
      userId: string;
      pseudo: string;
      avatar: string | null;
      kind: 'request' | 'invite';
      createdAt: string;
    }[];
    constructions: {
      workId: string;
      kind: 'city' | 'building';
      label: string;
      ownerId: string;
      ownerPseudo: string;
      target: number;
      endsAt: string;
      secondsLeft: number;
      helps: number;
      maxHelps: number;
      helpedByMe: boolean;
      mine: boolean;
    }[];
    gifts: { sent: { pokedollars: number; baies: number }; limit: { pokedollars: number; baies: number } };
  };
}
export interface GuildSearchRow {
  id: string;
  name: string;
  tag: string;
  description: string;
  hallLevel: number;
  members: number;
  maxMembers: number;
}

export interface ScoutReport {
  targetId: string;
  pseudo: string;
  cityLevel: number;
  shielded: boolean;
  militia: boolean;
  rampart: number;
  watchtower: number;
  power: number;
  defenders: { speciesId: number; level: number; stars: number; boost: number }[];
  loot: {
    pokedollars: number;
    baies: number;
    balls?: { poke: number; great: number };
    stored?: { pokedollars: number; baies: number };
  };
}

export interface Rally {
  id: string;
  host: string;
  mine: boolean;
  target: string;
  status: 'gathering' | 'marching';
  startAt: string;
  arriveAt: string | null;
  members: string[];
  joined: boolean;
  full: boolean;
}

export interface BossRewardPool {
  pokedollars: number;
  baies: number;
  balls: Partial<Record<'poke' | 'great' | 'ultra' | 'master', number>>;
}
/** The World boss event as one player sees it */
export interface BossView {
  id: string;
  x: number;
  y: number;
  startsAt: string;
  endsAt: string;
  hp: number;
  maxHp: number;
  top: { pseudo: string; damage: number; mine: boolean }[];
  mine: { damage: number; attacks: number; cap: number };
  rewards: { participation: BossRewardPool; kill: BossRewardPool; consolation: number };
}

export interface RealmsOverview {
  current: number;
  /** An admin moves their city freely (no cost, no delay) */
  admin?: boolean;
  cost: { pokedollars: number; baies: number };
  /** The first move after the city's creation is free */
  free: boolean;
  freeUntil: string | null;
  cooldownUntil: string | null;
  realms: { id: number; name: string; tagline: string; traits: string[]; color: string; players: number }[];
}

/** What a player owns besides Pokémon */
export interface Bag {
  pokedollars: number;
  baies: number;
  balls: Record<BallType, number>;
  formItems: { slug: string; quantity: number }[];
  shinyCharm: boolean;
}
export interface RaidMember {
  /** Said they are ready to fight (never needed from the leader) */
  ready?: boolean;
  /** No attempt left: helps without reward nor ranking */
  helper?: boolean;
  userId: string;
  pseudo: string;
  instanceId?: string;
  speciesId: number;
  level: number;
  stars: number;
  awakening?: number;
  shiny: boolean;
}
export type RaidEvent =
  | { t: 'turn'; n: number }
  | { t: 'weather'; weather: 'sun' | 'rain' | 'sand' | 'hail' }
  | { t: 'residual'; member: number; dmg: number; hp: number }
  | { t: 'move'; from: number | 'boss'; move: string }
  | { t: 'miss'; from: number | 'boss' }
  | {
      t: 'hit';
      from: number | 'boss';
      to: number | 'boss';
      dmg: number;
      hp: number;
      eff: number;
      crit: boolean;
    }
  | { t: 'endure'; member: number }
  | { t: 'heal'; member: number; amount: number; hp: number }
  | { t: 'ko'; member: number };
export interface RaidResultView {
  id: string;
  day: string;
  crystal?: boolean;
  /** A Nightmare Raid */
  nightmare?: boolean;
  boss: { speciesId: number; level: number; stars: number };
  members: RaidMember[];
  result: {
    events: RaidEvent[];
    damage: number;
    byMember: number[];
    bossMax: number;
    hp: { max: number[]; left: number[] };
  };
  pct: number;
  tier: number;
  tierLabel: string;
  pokedollars: number;
  baies?: number;
  difficulty?: number;
  balls: Partial<Record<BallType, number>>;
  /** `helper`: came without an attempt left, to help (no reward, not ranked) */
  me: { formItem: string | null; record: boolean; attemptsLeft: number; helper?: boolean };
}
export interface RaidState {
  day: string;
  boss: { speciesId: number; level: number; stars: number };
  bossHp: number;
  /** The thresholds of `tiers` are multiplied by this for today's boss */
  tierScale: number;
  turns: number;
  partySize: number;
  attemptsLeft: number;
  attemptsPerDay: number;
  bestDamage: number;
  recordDamage: number;
  rank: number | null;
  drops: number;
  /** What a World crystal pays by tier (same order as `tiers`) */
  crystalRewards: { pokedollars: number; baies: number }[];
  tiers: {
    pct: number;
    label: string;
    pokedollars: number;
    balls: Partial<Record<BallType, number>>;
    drop: number;
  }[];
  board: {
    rank: number;
    /** `mon` is missing for the runs saved before the Pokémon were kept */
    players: {
      pseudo: string;
      mon: {
        speciesId: number;
        level: number;
        stars: number;
        awakening: number;
        shiny: boolean;
      } | null;
    }[];
    damage: number;
    me: boolean;
  }[];
  crystals: {
    id: string;
    speciesId: number;
    endsAt: string;
    x: number;
    y: number;
    /** Multiplier of the rewards: a solid Pokémon pays more than a weak one */
    difficulty: number;
    /** Its own factor of the tier thresholds */
    tierScale: number;
    done: boolean;
    /** Pokémon of my armies standing at the crystal: the only ones that can fight there */
    mons: string[];
  }[];
  lobby: {
    id: string;
    crystalId?: string;
    nightmare?: boolean;
    leader: string;
    members: RaidMember[];
  } | null;
  open: { id: string; leader: string; crystalId?: string; nightmare?: boolean; members: RaidMember[] }[];
  result: RaidResultView | null;
  /** The Nightmare Raid: a Legendary much sturdier, for awakened Pokémon, with its own attempts and board */
  nightmare: {
    boss: { speciesId: number; level: number; stars: number; boost: number };
    tierScale: number;
    attemptsLeft: number;
    attemptsPerDay: number;
    /** Advised only: anyone may enter */
    recommendedAwakening: number;
    bestDamage: number;
    tiers: RaidState['tiers'];
    board: RaidState['board'];
  };
}

/** The small Raid group window: my lobby, and whether a fight I was in has ended */
export interface RaidDockState {
  /** Groups of the day's Raid with a free place (mine excluded) */
  openGroups: number;
  lobby: {
    id: string;
    crystalId?: string;
    nightmare?: boolean;
    leader: string;
    members: RaidMember[];
  } | null;
  partySize: number;
  result: { crystal: boolean; nightmare?: boolean } | null;
}

export interface ArenaFighter {
  speciesId: number;
  shiny: boolean;
}
export interface ArenaTeam {
  team: (ArenaFighter & { instanceId: string })[];
  partner: (ArenaFighter & { instanceId: string }) | null;
  ready: boolean;
}
export interface ArenaFighterView {
  speciesId: number;
  shiny: boolean;
  hp: number;
  maxHp: number;
  status: import('@pokeranch/shared').Status | 'sleep' | null;
  canAct: boolean;
  /** What it can do this turn (empty for the opponent's) */
  choices: string[];
}
export interface ArenaFightView {
  opponent: string;
  turn: number;
  winner: 0 | 1 | null;
  expiresAt: string;
  mine: ArenaFighterView[];
  theirs: ArenaFighterView[];
}
export interface ArenaState {
  fight: ArenaFightView | null;
  movesets: Record<string, string[]>;
  attack: ArenaTeam;
  defense: ArenaTeam;
  points: number;
  wins: number;
  losses: number;
  attacksLeft: number;
  resetsAt: string;
  weekEndsAt: string;
  tokens: number;
  /** PvP attacks a day (set by the admins) */
  attacksPerDay: number;
  /** The market: what tokens buy (the stall of form items changes every day) */
  shop: {
    offers: {
      id: string;
      kind: 'form';
      slug: string;
      name: string;
      quantity: number;
      tokens: number;
      limit: number;
      per: 'day';
      bought: number;
    }[];
    renewsAt: string;
  };
  unranked: boolean;
  opponents: {
    userId: string;
    pseudo: string;
    points: number;
    team: ArenaFighter[];
    partner: ArenaFighter | null;
  }[];
  /** One ranking per league (by league id) */
  ranking: { leagues: Record<string, ArenaRank[]>; me: ArenaRank | null };
}
export interface ArenaRank {
  rank: number;
  points: number;
  wins: number;
  losses: number;
  user: { id: string; pseudo: string };
}
