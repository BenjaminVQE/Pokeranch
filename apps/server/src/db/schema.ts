import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    discordId: text('discord_id').notNull(),
    pseudo: text('pseudo').notNull(),
    avatar: text('avatar'),
    showcase: uuid('showcase').array().notNull().default([]),
    /** Favourite Pokémon shown next to the name */
    partnerInstanceId: uuid('partner_instance_id'),
    /** Equipped title (id of the achievement granting it; the ornament comes with the title) */
    titleAchievement: text('title_achievement'),
    /** First Pokémon chosen at account creation (null = not chosen yet) */
    starterSpeciesId: smallint('starter_species_id'),
    /** PvE team (up to 3 instance ids); empty = best Pokémon automatically */
    pveTeam: uuid('pve_team').array().notNull().default([]),
    /** The Professor Chen cinematics already shown to this player (ids of CINEMATIC_IDS) */
    seenCinematics: text('seen_cinematics').array().notNull().default([]),
    /** Suspended by an admin: cannot sign in */
    bannedAt: timestamp('banned_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('users_discord_id_idx').on(t.discordId)],
);

/** Extra ways to sign in to an account: a Discord or Google identity linked to a player by that player (one identity, one account) */
export const authLinks = pgTable(
  'auth_links',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    /** Same format as `users.discord_id`: the Discord id, or `google:<sub>` */
    identity: text('identity').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('auth_links_identity_idx').on(t.identity), index('auth_links_user_idx').on(t.userId)],
);

/** Form items (Plates, Orbs, Mega Stones…) a player owns: they only drop from Raids */
export const formItems = pgTable(
  'form_items',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    item: text('item').notNull(),
    quantity: integer('quantity').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.item] })],
);

/** E-mail + password login (Google / Discord players have no row here and no e-mail on file) */
export const authCredentials = pgTable('auth_credentials', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** Lower-cased */
  email: text('email').notNull().unique(),
  /** scrypt$N$r$p$salt$hash */
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Single-use links to choose a new password. Only the SHA-256 of the token is stored. */
export const passwordResets = pgTable(
  'password_resets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('password_resets_user_idx').on(t.userId)],
);

/** A guild rally: the members commit an army each, then everyone marches as one on a city or a boss camp */
export const rallies = pgTable(
  'rallies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    guildId: uuid('guild_id')
      .notNull()
      .references(() => guilds.id, { onDelete: 'cascade' }),
    hostUserId: uuid('host_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** city | boss */
    targetKind: text('target_kind').notNull(),
    /** A user id (city) or a camp id (boss) */
    targetId: uuid('target_id').notNull(),
    /** gathering | marching | done | cancelled */
    status: text('status').notNull().default('gathering'),
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    arriveAt: timestamp('arrive_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('rallies_guild_idx').on(t.guildId, t.status),
    index('rallies_start_idx').on(t.status, t.startAt),
  ],
);

export const rallyMembers = pgTable(
  'rally_members',
  {
    rallyId: uuid('rally_id')
      .notNull()
      .references(() => rallies.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    armyId: uuid('army_id')
      .notNull()
      .references(() => armies.id, { onDelete: 'cascade' }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.rallyId, t.userId] })],
);

/** A World boss: a temporary event (it appears somewhere on the map, stays a while, and only a guild rally can beat it) */
export const bossEvents = pgTable(
  'boss_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    x: smallint('x').notNull(),
    y: smallint('y').notNull(),
    /** Seeds its team */
    seed: integer('seed').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    /** When it leaves; moved to the moment it is beaten when it is */
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    /** active | defeated | expired */
    status: text('status').notNull().default('active'),
    /** What is left of its health pool, and the whole of it */
    hp: integer('hp').notNull().default(0),
    maxHp: integer('max_hp').notNull().default(0),
    /** The kingdom it is in */
    realm: smallint('realm').notNull().default(0),
  },
  (t) => [index('boss_events_status_idx').on(t.status, t.endsAt)],
);

/** What each player dealt to a boss (the kill reward is shared by it) */
export const bossDamage = pgTable(
  'boss_damage',
  {
    eventId: uuid('event_id')
      .notNull()
      .references(() => bossEvents.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    damage: integer('damage').notNull().default(0),
    attacks: integer('attacks').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.userId] })],
);

/** What the admins did (moderation trail) */
export const adminLog = pgTable(
  'admin_log',
  {
    id: serial('id').primaryKey(),
    adminId: uuid('admin_id').references(() => users.id, { onDelete: 'set null' }),
    /** Kept as text: the target may be deleted afterwards */
    targetUserId: text('target_user_id'),
    targetPseudo: text('target_pseudo'),
    action: text('action').notNull(),
    details: jsonb('details').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('admin_log_created_idx').on(t.createdAt)],
);

/** Gift codes made by the admin (rewards typed in by players) */
export const giftCodes = pgTable(
  'gift_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Upper-case */
    code: text('code').notNull().unique(),
    label: text('label').notNull().default(''),
    rewards: jsonb('rewards')
      .$type<{ pokedollars: number; baies: number; balls: Record<string, number> }>()
      .notNull(),
    /** null = never expires */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    active: boolean('active').notNull().default(true),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('gift_codes_expires_idx').on(t.expiresAt)],
);

/** One redemption per player and code */
export const giftCodeRedemptions = pgTable(
  'gift_code_redemptions',
  {
    codeId: uuid('code_id')
      .notNull()
      .references(() => giftCodes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    redeemedAt: timestamp('redeemed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.codeId, t.userId] })],
);

/** Sponsorship: who brought whom (one sponsor per new player); `validatedAt` is when both were paid */
export const referrals = pgTable(
  'referrals',
  {
    refereeId: uuid('referee_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    referrerId: uuid('referrer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    validatedAt: timestamp('validated_at', { withTimezone: true }),
  },
  (t) => [index('referrals_referrer_idx').on(t.referrerId)],
);

export const wallets = pgTable('wallets', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  pokedollars: bigint('pokedollars', { mode: 'number' }).notNull().default(0),
  /** Pokédollars won since the beginning: what fights had paid before the counter existed, then every credit (all go through addPokedollars) */
  pokedollarsEarned: bigint('pokedollars_earned', { mode: 'number' }).notNull().default(0),
  baies: bigint('baies', { mode: 'number' }).notNull().default(0),
  lastDailyAt: timestamp('last_daily_at', { withTimezone: true }),
});

export const ballsInventory = pgTable(
  'balls_inventory',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ballType: text('ball_type').notNull(),
    quantity: integer('quantity').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.ballType] })],
);

export const pokemonInstances = pgTable(
  'pokemon_instances',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    speciesId: smallint('species_id').notNull(),
    stars: smallint('stars').notNull().default(1),
    isShiny: boolean('is_shiny').notNull().default(false),
    level: smallint('level').notNull().default(5),
    /** At the maximum level of a 6-star Pokémon: the awakening gauge (XP) */
    xp: integer('xp').notNull().default(0),
    /** Awakening rank, 0 to 5 (needs 6 stars and the maximum level) */
    awakening: smallint('awakening').notNull().default(0),
    nickname: text('nickname'),
    locked: boolean('locked').notNull().default(false),
    /** Starred by the player (shown first when choosing a partner) */
    favorite: boolean('favorite').notNull().default(false),
    isNew: boolean('is_new').notNull().default(true),
    obtainedAt: timestamp('obtained_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('pokemon_instances_user_idx').on(t.userId, t.speciesId)],
);

export const pokedexEntries = pgTable(
  'pokedex_entries',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    speciesId: smallint('species_id').notNull(),
    seen: boolean('seen').notNull().default(true),
    caught: boolean('caught').notNull().default(false),
    caughtShiny: boolean('caught_shiny').notNull().default(false),
    isNew: boolean('is_new').notNull().default(true),
    firstCaughtAt: timestamp('first_caught_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.speciesId] })],
);

export const gachaPity = pgTable('gacha_pity', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  counter: integer('counter').notNull().default(0),
  totalOpened: integer('total_opened').notNull().default(0),
});

export const gachaLogs = pgTable(
  'gacha_logs',
  {
    id: serial('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ballType: text('ball_type').notNull(),
    speciesId: smallint('species_id').notNull(),
    isShiny: boolean('is_shiny').notNull(),
    rarity: text('rarity').notNull(),
    resultInstanceId: uuid('result_instance_id'),
    rngAudit: jsonb('rng_audit').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('gacha_logs_user_idx').on(t.userId, t.createdAt)],
);

export const claimedRewards = pgTable(
  'claimed_rewards',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    rewardKey: text('reward_key').notNull(),
    claimedAt: timestamp('claimed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.rewardKey] })],
);

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    response: jsonb('response'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: serial('id').primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    content: text('content').notNull(),
    type: text('type').notNull().default('message'),
    payload: jsonb('payload'),
    /** Set for a message of a guild's own channel (only its members see it) */
    guildId: uuid('guild_id').references(() => guilds.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('chat_messages_created_idx').on(t.createdAt)],
);

export const pveProgress = pgTable('pve_progress', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** Number of gyms beaten in order (0..13, 8+ = Conseil 4 / Maître) */
  gymBadges: integer('gym_badges').notNull().default(0),
  /** Hard mode (unlocked once every Arena is cleared): how many Hard Arenas are beaten, in order */
  hardBadges: integer('hard_badges').notNull().default(0),
  /** Extreme mode (unlocked once every Hard Arena is cleared): how many Extreme Arenas are beaten, in order */
  extremeBadges: integer('extreme_badges').notNull().default(0),
  towerMaxFloor: integer('tower_max_floor').notNull().default(0),
  wildWins: integer('wild_wins').notNull().default(0),
});

export const battles = pgTable(
  'battles',
  {
    id: serial('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** grass | gym | tower | raid */
    mode: text('mode').notNull(),
    ref: text('ref').notNull(),
    seed: integer('seed').notNull(),
    playerTeam: jsonb('player_team').notNull(),
    enemyTeam: jsonb('enemy_team').notNull(),
    winner: smallint('winner').notNull(),
    rewards: jsonb('rewards').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('battles_user_idx').on(t.userId, t.createdAt)],
);

export const userAchievements = pgTable(
  'user_achievements',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    achievementId: text('achievement_id').notNull(),
    unlockedAt: timestamp('unlocked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.achievementId] })],
);

/** The player's city on the world map (one per player; the key is the user id) */
export const cities = pgTable(
  'cities',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    x: smallint('x').notNull(),
    y: smallint('y').notNull(),
    level: smallint('level').notNull().default(1),
    /** Upgrade in progress: the level being built and when it is done (guildmates can help to shorten it) */
    upgradeTarget: smallint('upgrade_target'),
    upgradeEndsAt: timestamp('upgrade_ends_at', { withTimezone: true }),
    /** While in the future nobody can attack this city */
    shieldUntil: timestamp('shield_until', { withTimezone: true }),
    trophies: integer('trophies').notNull().default(0),
    /** Levels of the enemy Pokémon put out of the fight (ranking and milestone rewards) */
    killPoints: integer('kill_points').notNull().default(0),
    /** The kingdom it stands in, and when it last moved (a move has a cooldown) */
    realm: smallint('realm').notNull().default(0),
    movedAt: timestamp('moved_at', { withTimezone: true }),
    /** False while the player is being guided through their first buildings (new cities start empty); existing cities are done */
    tutorialDone: boolean('tutorial_done').notNull().default(true),
    /** Académie: finished research levels, and the one in progress (it counts once its time is over) */
    research: jsonb('research').$type<Record<string, number>>().notNull().default({}),
    researchTech: text('research_tech'),
    researchEndsAt: timestamp('research_ends_at', { withTimezone: true }),
    /** Dojo: the chosen type (changing it has a cooldown). Marché: Baies traded on `marketDay` */
    dojoType: text('dojo_type'),
    dojoChangedAt: timestamp('dojo_changed_at', { withTimezone: true }),
    marketDay: text('market_day'),
    marketUsed: integer('market_used').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('cities_pos_idx').on(t.realm, t.x, t.y)],
);

/** Resource sites generated from the world seed. `amount` is what is left; at 0 the site respawns later. */
export const worldNodes = pgTable(
  'world_nodes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slot: integer('slot').notNull(),
    type: text('type').notNull(),
    level: smallint('level').notNull(),
    x: smallint('x').notNull(),
    y: smallint('y').notNull(),
    amount: integer('amount').notNull(),
    /** The army gathering here right now (one at a time) */
    gatheredBy: uuid('gathered_by'),
    respawnAt: timestamp('respawn_at', { withTimezone: true }),
    realm: smallint('realm').notNull().default(0),
  },
  (t) => [uniqueIndex('world_nodes_slot_idx').on(t.realm, t.slot)],
);

/** Wild camps. `respawns` changes the team each time the camp comes back. */
export const worldCamps = pgTable(
  'world_camps',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slot: integer('slot').notNull(),
    level: smallint('level').notNull(),
    x: smallint('x').notNull(),
    y: smallint('y').notNull(),
    respawns: integer('respawns').notNull().default(0),
    defeatedUntil: timestamp('defeated_until', { withTimezone: true }),
    realm: smallint('realm').notNull().default(0),
  },
  (t) => [uniqueIndex('world_camps_slot_idx').on(t.realm, t.slot)],
);

/**
 * An army: up to 3 Pokémon of the player. Its position is never stored: it is computed from the departure and
 * arrival times. `nextEvent` / `nextEventAt` say what happens next (arrival, end of gathering, back home).
 */
export const armies = pgTable(
  'armies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    slot: smallint('slot').notNull(),
    /** home | marching | gathering | returning | garrison */
    status: text('status').notNull().default('home'),
    fromX: doublePrecision('from_x').notNull().default(0),
    fromY: doublePrecision('from_y').notNull().default(0),
    toX: doublePrecision('to_x').notNull().default(0),
    toY: doublePrecision('to_y').notNull().default(0),
    departAt: timestamp('depart_at', { withTimezone: true }),
    arriveAt: timestamp('arrive_at', { withTimezone: true }),
    /** node | camp | city | ally, and the id of what it is aiming at (a user id for a city) */
    targetKind: text('target_kind'),
    targetId: uuid('target_id'),
    nextEvent: text('next_event'),
    nextEventAt: timestamp('next_event_at', { withTimezone: true }),
    /** What the army carries back (resource units of the site type) */
    carriedType: text('carried_type'),
    carriedAmount: integer('carried_amount').notNull().default(0),
    /** Legs already spent chasing an enemy army that moved away */
    chaseLegs: smallint('chase_legs').notNull().default(0),
    /** The road of the current march when it is not a straight line: [from, …bends, to] (detour around water / mountains) */
    route: jsonb('route').$type<{ x: number; y: number }[]>(),
    gatherStartedAt: timestamp('gather_started_at', { withTimezone: true }),
    gatherEndsAt: timestamp('gather_ends_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('armies_user_slot_idx').on(t.userId, t.slot),
    index('armies_next_event_idx').on(t.nextEventAt),
  ],
);

/** Pokémon in an army: a Pokémon is in one army only */
export const armyPokemon = pgTable('army_pokemon', {
  instanceId: uuid('instance_id')
    .primaryKey()
    .references(() => pokemonInstances.id, { onDelete: 'cascade' }),
  armyId: uuid('army_id')
    .notNull()
    .references(() => armies.id, { onDelete: 'cascade' }),
  position: smallint('position').notNull().default(0),
});

/** What happened to a player's armies or city while they were away (kept for a while, replayable) */
export const worldReports = pgTable(
  'world_reports',
  {
    id: serial('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** camp | gather | attack | defense | reinforce */
    kind: text('kind').notNull(),
    battleId: integer('battle_id'),
    data: jsonb('data').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('world_reports_user_idx').on(t.userId, t.createdAt)],
);

export const guilds = pgTable(
  'guilds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    tag: text('tag').notNull(),
    description: text('description').notNull().default(''),
    /** Guild hall level, and what was donated toward the next one */
    hallLevel: smallint('hall_level').notNull().default(1),
    hallPokedollars: bigint('hall_pokedollars', { mode: 'number' }).notNull().default(0),
    hallBaies: bigint('hall_baies', { mode: 'number' }).notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('guilds_name_idx').on(sql`lower(${t.name})`),
    uniqueIndex('guilds_tag_idx').on(sql`lower(${t.tag})`),
  ],
);

/** One guild per player (the user id is the key) */
export const guildMembers = pgTable(
  'guild_members',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    guildId: uuid('guild_id')
      .notNull()
      .references(() => guilds.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('member'),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
    donatedPokedollars: bigint('donated_pokedollars', { mode: 'number' }).notNull().default(0),
    donatedBaies: bigint('donated_baies', { mode: 'number' }).notNull().default(0),
  },
  (t) => [index('guild_members_guild_idx').on(t.guildId)],
);

/** `request`: the player asks to join · `invite`: an officer invited the player */
export const guildRequests = pgTable(
  'guild_requests',
  {
    guildId: uuid('guild_id')
      .notNull()
      .references(() => guilds.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.guildId, t.userId] })],
);

/** A guildmate helped a construction (a city upgrade: work id = the city's user id; a building: its id) */
export const guildHelps = pgTable(
  'guild_helps',
  {
    workId: uuid('work_id').notNull(),
    target: smallint('target').notNull(),
    helperId: uuid('helper_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.workId, t.target, t.helperId] })],
);

export const guildGifts = pgTable(
  'guild_gifts',
  {
    id: serial('id').primaryKey(),
    fromId: uuid('from_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    toId: uuid('to_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    pokedollars: bigint('pokedollars', { mode: 'number' }).notNull().default(0),
    baies: bigint('baies', { mode: 'number' }).notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('guild_gifts_from_idx').on(t.fromId, t.createdAt)],
);

/** Buildings inside a city. The state is computed from timestamps: `stored` is the output accrued up to `accruedAt`. */
export const buildings = pgTable(
  'buildings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    /** 0 while the very first construction is running */
    level: smallint('level').notNull().default(0),
    /** Top-left cell inside the city grid */
    cx: smallint('cx').notNull(),
    cy: smallint('cy').notNull(),
    upgradeTarget: smallint('upgrade_target'),
    upgradeEndsAt: timestamp('upgrade_ends_at', { withTimezone: true }),
    stored: doublePrecision('stored').notNull().default(0),
    accruedAt: timestamp('accrued_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('buildings_user_idx').on(t.userId)],
);

/** Pokémon living in a Pension: a Pokémon is in one building or one army only */
export const buildingPokemon = pgTable('building_pokemon', {
  instanceId: uuid('instance_id')
    .primaryKey()
    .references(() => pokemonInstances.id, { onDelete: 'cascade' }),
  buildingId: uuid('building_id')
    .notNull()
    .references(() => buildings.id, { onDelete: 'cascade' }),
  placedAt: timestamp('placed_at', { withTimezone: true }).notNull().defaultNow(),
});

/** A digging session in the mine: the wall is rebuilt from `seed`, `layers` is what is left of it */
export const miningSessions = pgTable(
  'mining_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    seed: integer('seed').notNull(),
    /** Rock layers left on each tile */
    layers: jsonb('layers').$type<number[]>().notNull(),
    /** Indexes (in the wall's item list) of the items already found */
    found: jsonb('found').$type<number[]>().notNull().default([]),
    /** What is left of the wall's strength */
    wall: integer('wall').notNull(),
    /** active | done | collapsed */
    status: text('status').notNull().default('active'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('mining_sessions_user_idx').on(t.userId, t.status)],
);

/** A player of a Raid run, with the Pokémon they fought with */
export interface RaidPartyMember {
  userId: string;
  pseudo: string;
  speciesId: number;
  level: number;
  stars: number;
  awakening: number;
  shiny: boolean;
  /** Came to help without an attempt left (no reward, not ranked) */
  helper?: boolean;
}

/** Raid: attempts and best damage of the day (`pity` is not used any more: there is no drop guarantee) */
export const raidProgress = pgTable('raid_progress', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** Paris day (YYYY-MM-DD) the two counters below belong to */
  day: text('day').notNull().default(''),
  attempts: integer('attempts').notNull().default(0),
  bestDamage: integer('best_damage').notNull().default(0),
  /** The run that made the best score of the day (the party's members share it) and who was in it */
  bestRun: text('best_run').notNull().default(''),
  /** (a pseudo alone: a run saved before the Pokémon were kept) */
  bestParty: jsonb('best_party').$type<(string | RaidPartyMember)[]>().notNull().default([]),
  /** Attempts with a drop chance since the last drop */
  pity: integer('pity').notNull().default(0),
  /** All-time */
  totalAttempts: integer('total_attempts').notNull().default(0),
  drops: integer('drops').notNull().default(0),
  recordDamage: integer('record_damage').notNull().default(0),
});

/** Dynamax Raid crystals on the World map: a few at a time, each a Raid on its own Pokémon, for a few hours */
export const raidCrystals = pgTable(
  'raid_crystals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    realm: smallint('realm').notNull().default(0),
    x: smallint('x').notNull(),
    y: smallint('y').notNull(),
    speciesId: smallint('species_id').notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('raid_crystals_realm_idx').on(t.realm, t.endsAt)],
);
/** Game settings the admins can change without a release (key → JSON value) */
export const gameSettings = pgTable('game_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by'),
});

/**
 * What players use: one row per day, feature and player, with how many times (for the admin's statistics). Features
 * are « view:<page> » for the pages opened and « act:<route> » for the actions that change the game.
 */
export const usageDaily = pgTable(
  'usage_daily',
  {
    /** Paris day (YYYY-MM-DD) */
    day: text('day').notNull(),
    feature: text('feature').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    hits: integer('hits').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.feature, t.userId] }), index('usage_daily_day_idx').on(t.day)],
);

/** The daily World quests of a player (one row: the older days are dropped when a new one is drawn) */
export const worldQuests = pgTable(
  'world_quests',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: text('day').notNull(),
    quests: jsonb('quests').$type<{ id: string; progress: number }[]>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** Guild sanctuaries on the map. The holder only counts while `heldUntil` is in the future */
export const sanctuaries = pgTable(
  'sanctuaries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    realm: smallint('realm').notNull(),
    slot: smallint('slot').notNull(),
    x: smallint('x').notNull(),
    y: smallint('y').notNull(),
    guildId: uuid('guild_id').references(() => guilds.id, { onDelete: 'set null' }),
    /** Who took it (told when it is lost) and the team they left */
    capturedBy: uuid('captured_by').references(() => users.id, { onDelete: 'set null' }),
    guardians: jsonb('guardians')
      .$type<{ speciesId: number; level: number; stars: number; awakening?: number; shiny?: boolean }[]>()
      .notNull()
      .default([]),
    heldUntil: timestamp('held_until', { withTimezone: true }),
    protectedUntil: timestamp('protected_until', { withTimezone: true }),
    captures: integer('captures').notNull().default(0),
  },
  (t) => [uniqueIndex('sanctuaries_slot_idx').on(t.realm, t.slot)],
);

/** The PvP Arena: a player's two teams, one that attacks and one that defends */
export const arenaTeams = pgTable(
  'arena_teams',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** attack | defense */
    kind: text('kind').notNull(),
    /** In fighting order */
    team: jsonb('team').notNull().$type<{ instanceId: string; support: string | null }[]>(),
    partnerInstanceId: uuid('partner_instance_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] })],
);

/** The PvP Arena: a player's week */
export const arenaScores = pgTable(
  'arena_scores',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Monday of the week (Europe/Paris), as YYYY-MM-DD */
    week: text('week').notNull(),
    points: integer('points').notNull().default(0),
    wins: integer('wins').notNull().default(0),
    losses: integer('losses').notNull().default(0),
    /** The day (Europe/Paris) the two fields below are about, and the opponents attacked that day */
    day: text('day').notNull().default(''),
    attacked: jsonb('attacked').notNull().default([]).$type<string[]>(),
    /** Set once the week is over: among the first ones */
    podium: boolean('podium').notNull().default(false),
    closed: boolean('closed').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.userId, t.week] }), index('arena_scores_week_idx').on(t.week, t.points)],
);

/** The PvP Arena: the attacks a player rolled for a species (none stored: the species' usual ones) */
export const arenaMovesets = pgTable(
  'arena_movesets',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    speciesId: integer('species_id').notNull(),
    attacks: jsonb('attacks').notNull().$type<string[]>(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.speciesId] })],
);

/** The PvP Arena: the fight a player is playing (one at a time), saved between two turns */
export const arenaFights = pgTable('arena_fights', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  opponentId: uuid('opponent_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  state: jsonb('state').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
});

/** The PvP Arena: the tokens won in fights (they pay rerolls) */
export const arenaWallets = pgTable('arena_wallets', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokens: integer('tokens').notNull().default(0),
});
