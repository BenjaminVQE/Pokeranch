import { z } from 'zod';
import { TYPE_SLUGS } from '../types/pokemon';
import { GACHA } from '../config/balance';
import { MINING } from '../game/mining';
import { PVP } from '../game/arena';

export const ballTypeSchema = z.enum(['poke', 'great', 'ultra', 'master']);
export const idempotencyKeySchema = z.string().min(8).max(64);

export const gachaOpenSchema = z.object({
  ball: ballTypeSchema,
  count: z.number().int().min(1).max(GACHA.maxPerOpen),
  idempotencyKey: idempotencyKeySchema,
});
export type GachaOpenInput = z.infer<typeof gachaOpenSchema>;

export const shopBuySchema = z.object({
  ball: ballTypeSchema,
  quantity: z.number().int().min(1).max(GACHA.maxPerBuy),
  idempotencyKey: idempotencyKeySchema,
});

export const fuseSchema = z.object({
  instanceIds: z.array(z.string().uuid()).length(3),
  idempotencyKey: idempotencyKeySchema,
});

/** Makes a Pokémon take one of its evolutions (the one to take when its species has several) */
export const evolveSchema = z.object({
  instanceId: z.string().uuid(),
  to: z.number().int().positive(),
  idempotencyKey: idempotencyKeySchema,
});

export const releaseSchema = z.object({
  instanceIds: z.array(z.string().uuid()).min(1).max(100),
  idempotencyKey: idempotencyKeySchema,
});

export const lockSchema = z.object({ instanceId: z.string().uuid(), locked: z.boolean() });
export const formAttachSchema = z.object({
  instanceId: z.string().uuid(),
  item: z.string().min(1).max(40),
  /** The form wanted, when the item can give several to this species (Kyurem Noir / Blanc with the same item) */
  form: z.number().int().positive().optional(),
});
export const formDetachSchema = z.object({ instanceId: z.string().uuid() });
export const favoriteSchema = z.object({ instanceId: z.string().uuid(), favorite: z.boolean() });

export const awakenSchema = z.object({ instanceId: z.string().uuid(), idempotencyKey: idempotencyKeySchema });
export const claimSchema = z.object({ idempotencyKey: idempotencyKeySchema });

export const devLoginSchema = z.object({
  name: z
    .string()
    .min(2)
    .max(24)
    .regex(/^[\w\- ]+$/),
});

export const chatSendSchema = z.object({
  content: z.string().trim().min(1).max(300),
  channel: z.enum(['global', 'guild']).default('global'),
});

export const chatOlderSchema = z.object({
  beforeId: z.number().int().positive(),
  channel: z.enum(['global', 'guild']).default('global'),
});

export const chooseStarterSchema = z.object({ speciesId: z.number().int().positive() });

export const pveTeamSchema = z.object({ instanceIds: z.array(z.string().uuid()).min(1).max(3) });
export const grassSchema = z.object({ zoneId: z.string().max(40), idempotencyKey: idempotencyKeySchema });
export const gymSchema = z.object({
  gymIndex: z.number().int().min(0).max(199),
  hard: z.boolean().optional(),
  extreme: z.boolean().optional(),
  idempotencyKey: idempotencyKeySchema,
});
export const towerSchema = z.object({ idempotencyKey: idempotencyKeySchema });

export const arenaTeamSchema = z.object({
  kind: z.enum(['attack', 'defense']),
  team: z
    .array(z.object({ instanceId: z.string().uuid() }))
    .min(1)
    .max(PVP.teamSize),
  partnerInstanceId: z.string().uuid().nullable(),
});
export const arenaRerollSchema = z.object({
  speciesId: z.number().int().positive(),
  /** The attack to keep (null: both are rerolled) */
  keep: z.string().max(40).nullable(),
  /** Paid in Pókedollars, or in Arena tokens */
  pay: z.enum(['money', 'tokens']).default('money'),
  idempotencyKey: idempotencyKeySchema,
});
export const arenaBuySchema = z.object({
  /** `form:<item>` */
  offer: z.string().min(1).max(60),
  idempotencyKey: idempotencyKeySchema,
});
export const arenaAttackSchema = z.object({
  opponentId: z.string().uuid(),
  idempotencyKey: idempotencyKeySchema,
});

export const profileUpdateSchema = z.object({
  partnerInstanceId: z.string().uuid().nullable().optional(),
});

export const equipSchema = z.object({
  /** Achievement id whose title (with its ornament) is shown, or null */
  title: z.string().max(40).nullable(),
});

const coord = z.number().int().min(0).max(1000);
/** An order: to a site / camp / city (by id), or to any point of the map */
export const worldMarchSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.enum(['node', 'camp', 'city', 'ally', 'army', 'boss', 'sanctuary']),
    armyId: z.string().uuid(),
    /** Site / camp / army id, or the user id of the city */
    id: z.string().uuid(),
    idempotencyKey: idempotencyKeySchema,
  }),
  z.object({
    kind: z.literal('point'),
    armyId: z.string().uuid(),
    x: z.number().int().min(0).max(1000),
    y: z.number().int().min(0).max(1000),
    idempotencyKey: idempotencyKeySchema,
  }),
]);
export const worldArmySchema = z.object({
  slot: z.number().int().min(1).max(6),
  instanceIds: z.array(z.string().uuid()).max(3),
  idempotencyKey: idempotencyKeySchema,
});
export const worldRecallSchema = z.object({
  armyId: z.string().uuid(),
  idempotencyKey: idempotencyKeySchema,
});
export const worldRealmSchema = z.object({
  realm: z.number().int().min(0).max(20),
  idempotencyKey: idempotencyKeySchema,
});
export const worldFoundSchema = z.object({
  realm: z.number().int().min(0).max(20),
  x: z.number().int().min(0).max(1000),
  y: z.number().int().min(0).max(1000),
  idempotencyKey: idempotencyKeySchema,
});
export const worldResearchSchema = z.object({
  tech: z.enum(['harvest', 'load', 'march', 'industry', 'builders', 'vault', 'hunt']),
  idempotencyKey: z.string().min(8).max(64),
});
export const worldMarketSchema = z.object({
  direction: z.enum(['buy', 'sell']),
  baies: z.number().int().min(1).max(1_000_000),
  idempotencyKey: idempotencyKeySchema,
});
export const worldDojoSchema = z.object({ type: z.enum(TYPE_SLUGS), idempotencyKey: idempotencyKeySchema });
export const worldUpgradeSchema = z.object({ idempotencyKey: idempotencyKeySchema });
const cell = z.number().int().min(0).max(63);
export const worldBuildSchema = z.object({
  type: z.enum([
    'mine',
    'berry',
    'lab',
    'pension',
    'storage',
    'barracks',
    'watchtower',
    'rampart',
    'academy',
    'market',
    'dojo',
    'fossil',
    'arena',
  ]),
  cx: cell,
  cy: cell,
  idempotencyKey: idempotencyKeySchema,
});
export const worldBuildingSchema = z.object({
  buildingId: z.string().uuid(),
  idempotencyKey: idempotencyKeySchema,
});
export const worldBuildingMoveSchema = worldBuildingSchema.extend({ cx: cell, cy: cell });
/** No buildingId = collect everything that is ready */
export const worldCollectSchema = z.object({
  buildingId: z.string().uuid().optional(),
  idempotencyKey: idempotencyKeySchema,
});
export const worldPensionSchema = worldBuildingSchema.extend({
  instanceIds: z.array(z.string().uuid()).max(3),
});
export const worldAreaSchema = z.object({
  x0: z.coerce.number().pipe(coord),
  y0: z.coerce.number().pipe(coord),
  x1: z.coerce.number().pipe(coord),
  y1: z.coerce.number().pipe(coord),
});

const guildName = z
  .string()
  .trim()
  .min(3)
  .max(20)
  .regex(/^[\p{L}\p{N} '’_-]+$/u, 'Caractères non autorisés.');
export const guildCreateSchema = z.object({
  name: guildName,
  tag: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(4)
    .regex(/^[A-Z0-9]+$/, 'Lettres et chiffres seulement.'),
  description: z.string().trim().max(140).default(''),
  idempotencyKey: idempotencyKeySchema,
});
export const guildUserSchema = z.object({ userId: z.string().uuid() });
export const guildIdSchema = z.object({ guildId: z.string().uuid() });
export const guildRespondSchema = z.object({ userId: z.string().uuid(), accept: z.boolean() });
export const guildInviteAnswerSchema = z.object({ guildId: z.string().uuid(), accept: z.boolean() });
export const guildRoleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(['officer', 'member', 'leader']),
});
export const guildAmountsSchema = z.object({
  pokedollars: z.number().int().min(0).max(10_000_000).default(0),
  baies: z.number().int().min(0).max(1_000_000).default(0),
  idempotencyKey: idempotencyKeySchema,
});
export const guildGiftSchema = guildAmountsSchema.extend({ toUserId: z.string().uuid() });
/** workId: the building under construction, or the user id for a city upgrade */
export const guildHelpSchema = z.object({ workId: z.string().uuid(), idempotencyKey: idempotencyKeySchema });

// ---- E-mail accounts ----------------------------------------------------------------------------------------------
const emailSchema = z.string().trim().toLowerCase().max(254).email('Adresse e-mail invalide.');
const newPasswordSchema = z
  .string()
  .min(8, 'Le mot de passe doit faire au moins 8 caractères.')
  .max(128, 'Le mot de passe est trop long.');
/** Names that look like staff: only the admins may use them (nobody else can pass for one) */
export const isReservedPseudo = (pseudo: string) =>
  /admin|modo|moderat|staff|pokeranch|\bgm\b/.test(
    pseudo
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      // leet speak: 4dm1n, m0d0…
      .replace(/0/g, 'o')
      .replace(/[1!|]/g, 'i')
      .replace(/4/g, 'a')
      .replace(/[^a-z0-9]/g, (c) => (c === ' ' ? ' ' : '')),
  );
const pseudoField = z
  .string()
  .trim()
  .min(2, 'Le pseudo doit faire au moins 2 caractères.')
  .max(20, 'Le pseudo fait 20 caractères au maximum.')
  .refine((p) => !/^Dresseur\d{4}$/i.test(p), 'Choisis un pseudo à toi.');
export const pseudoSchema = z.object({ pseudo: pseudoField });
export const registerSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  pseudo: z.string().trim().min(2).max(24),
});
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: newPasswordSchema,
});
export const changePasswordSchema = z.object({
  current: z.string().min(1).max(128),
  password: newPasswordSchema,
});

// ---- Gift codes -----------------------------------------------------------------------------------------------------
/** Codes are typed by hand: letters, digits and dashes, case-insensitive */
export const giftCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{2,31}$/, 'Un code fait 3 à 32 caractères : lettres, chiffres et tirets.');
export const redeemCodeSchema = z.object({
  code: z.string().trim().min(1).max(40),
  idempotencyKey: idempotencyKeySchema,
});
export const giftRewardsSchema = z
  .object({
    pokedollars: z.number().int().min(0).max(1_000_000).default(0),
    baies: z.number().int().min(0).max(10_000).default(0),
    balls: z
      .object({
        poke: z.number().int().min(0).max(500).default(0),
        great: z.number().int().min(0).max(500).default(0),
        ultra: z.number().int().min(0).max(500).default(0),
        master: z.number().int().min(0).max(500).default(0),
      })
      .default({}),
  })
  .refine((r) => r.pokedollars + r.baies + Object.values(r.balls).reduce((a, b) => a + b, 0) > 0, {
    message: 'Mets au moins une récompense.',
  });
export const createGiftCodeSchema = z.object({
  /** Empty = generated */
  code: giftCodeSchema.optional(),
  label: z.string().trim().max(80).default(''),
  rewards: giftRewardsSchema,
  /** Validity from now, in hours (null = never expires) */
  expiresInHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 365)
    .nullable(),
});

// ---- Admin: players -------------------------------------------------------------------------------------------------
const ballDelta = z.number().int().min(-5000).max(5000).default(0);
/** Gives (or, negative, takes back) money, Berries, Balls and Arena tokens */
export const adminGrantSchema = z
  .object({
    pokedollars: z.number().int().min(-10_000_000).max(10_000_000).default(0),
    baies: z.number().int().min(-100_000).max(100_000).default(0),
    balls: z.object({ poke: ballDelta, great: ballDelta, ultra: ballDelta, master: ballDelta }).default({}),
    /** Arena PvP tokens */
    tokens: z.number().int().min(-100_000).max(100_000).default(0),
    note: z.string().trim().max(200).default(''),
  })
  .refine((g) => g.pokedollars || g.baies || g.tokens || Object.values(g.balls).some(Boolean), {
    message: 'Indique au moins un montant.',
  });
export const adminGivePokemonSchema = z.object({
  speciesId: z.number().int().min(1).max(30_000),
  level: z.number().int().min(1).max(100).default(5),
  stars: z.number().int().min(1).max(6).default(1),
  shiny: z.boolean().default(false),
  count: z.number().int().min(1).max(50).default(1),
  /** Awakening rank given with the Pokémon (0 to 5) */
  awakening: z.number().int().min(0).max(5).default(0),
  note: z.string().trim().max(200).default(''),
});
/** Sets the awakening rank of several Pokémon at once, and what is in their gauge */
export const adminSetAwakeningSchema = z.object({
  instanceIds: z.array(z.string().uuid()).min(1).max(500),
  rank: z.number().int().min(0).max(5),
  gauge: z.enum(['keep', 'full', 'empty']).default('keep'),
});
export const adminNoteSchema = z.object({ note: z.string().trim().max(200).default('') });

export const worldScoutSchema = z.object({ id: z.string().uuid(), idempotencyKey: idempotencyKeySchema });

export const worldRallySchema = z.object({
  targetKind: z.enum(['city', 'boss']),
  id: z.string().uuid(),
  armyId: z.string().uuid(),
  idempotencyKey: idempotencyKeySchema,
});
export const worldRallyJoinSchema = z.object({
  armyId: z.string().uuid(),
  idempotencyKey: idempotencyKeySchema,
});

export const miningStartSchema = z.object({ idempotencyKey: idempotencyKeySchema.optional() });
export const miningHitSchema = z.object({
  tool: z.enum(['pick', 'hammer']),
  x: z
    .number()
    .int()
    .min(0)
    .max(MINING.width - 1),
  y: z
    .number()
    .int()
    .min(0)
    .max(MINING.height - 1),
});

/**
 * The Raid's settings an admin saves. The server refuses what does not fit; the admin page checks the same rules first, to
 * say which field is wrong.
 */
const raidBalls = z.number().int().min(0).max(99).optional();
export const raidTuningSchema = z
  .object({
    tiers: z
      .array(
        z.object({
          pct: z.number().min(0).max(100),
          label: z.string().trim().min(1).max(24),
          pokedollars: z.number().int().min(0).max(100_000_000),
          balls: z.object({ great: raidBalls, ultra: raidBalls, master: raidBalls }),
          drop: z.number().min(0).max(1),
          crystalPokedollars: z.number().int().min(0).max(100_000_000),
          crystalBaies: z.number().int().min(0).max(10_000_000),
          points: z.number().int().min(0).max(100_000),
        }),
      )
      .min(1)
      .max(10),
    attemptsPerDay: z.number().int().min(1).max(20),
    scaleOverrides: z.record(z.string().regex(/^\d+$/), z.number().min(0.2).max(1.4)).optional(),
  })
  .refine((v) => v.tiers[0]!.pct === 0, 'Le premier palier doit commencer à 0 %.')
  .refine(
    (v) => v.tiers.every((t, i) => i === 0 || t.pct > v.tiers[i - 1]!.pct),
    'Les paliers doivent monter (chaque seuil au-dessus du précédent).',
  );

export const nightmareTuningSchema = z
  .object({
    boost: z.number().min(0.3).max(20),
    attemptsPerDay: z.number().int().min(1).max(20),
    recommendedAwakening: z.number().int().min(0).max(5),
    tiers: z
      .array(
        z.object({
          pct: z.number().min(0).max(100),
          label: z.string().trim().min(1).max(24),
          pokedollars: z.number().int().min(0).max(100_000_000),
          balls: z.object({ great: raidBalls, ultra: raidBalls, master: raidBalls }),
          drop: z.number().min(0).max(1),
          points: z.number().int().min(0).max(100_000),
        }),
      )
      .min(1)
      .max(10),
  })
  .refine((v) => v.tiers[0]!.pct === 0, 'Le premier palier doit commencer à 0 %.')
  .refine(
    (v) => v.tiers.every((t, i) => i === 0 || t.pct > v.tiers[i - 1]!.pct),
    'Les paliers doivent monter (chaque seuil au-dessus du précédent).',
  );

export const arenaTurnSchema = z.object({
  /** The turn being played: sending it twice plays it once */
  turn: z.number().int().min(1),
  actions: z
    .array(
      z.object({
        from: z.number().int().min(0).max(2),
        attack: z.string().max(40),
        target: z.number().int().min(0).max(2),
      }),
    )
    .max(3),
});
