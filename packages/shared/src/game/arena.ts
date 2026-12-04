/**
 * The PvP Arena: players fight each other's teams without being online together. Everybody's Pokémon fight at the same
 * level, without stars nor awakening, with their own base stats; the partner's talent counts at its base strength.
 */
import { z } from 'zod';
import { BALL_TYPES, type BallType } from '../types/pokemon';
import { FORM_ITEMS, FORM_ITEM_BY_SLUG, getSpecies } from '../data';
import { mulberry32 } from '../rng';
import type { SideMods, Weather } from './talents';
import { talentBattle, talentOf } from './talents';

export const PVP = {
  teamSize: 3,
  level: 50,
  /** Legendary and Fabuleux Pokémon allowed in a team */
  maxLegendary: 1,
  attacksPerDay: 5,
  /** A fight not finished after this long counts as a defeat */
  fightMinutes: 15,
  /** Weekly points: what a won attack gives, and what the defender gets. A lost attack takes more the higher the league
   * (`loss` below). A score never goes under 0. */
  points: { win: 20, defended: 8, beaten: -8 },
  /** How many opponents are offered */
  opponents: 3,
  /** Arena tokens of a fight played to its end (none when it is given up or left): they pay rerolls */
  tokens: { win: 3, loss: 1 },
  /** The leagues of the week, by its points */
  leagues: [
    // (`loss`: points a lost attack takes from a player of this league)
    { id: 'bronze', name: 'Bronze', points: 1, color: '#d08b52', loss: 10 },
    { id: 'silver', name: 'Argent', points: 100, color: '#cbd5e1', loss: 15 },
    { id: 'gold', name: 'Or', points: 250, color: '#facc15', loss: 20 },
    { id: 'master', name: 'Maître', points: 450, color: '#c084fc', loss: 25 },
  ],
} as const;

/** What a lost attack takes from a player with these points */
export const arenaLoss = (points: number) => arenaLeague(points).league?.loss ?? PVP.leagues[0].loss;

/** The league these points of the week give (null: not in one yet), and the next one */
export function arenaLeague(points: number) {
  const reached = PVP.leagues.filter((l) => points >= l.points);
  return {
    league: reached[reached.length - 1] ?? null,
    next: PVP.leagues.find((l) => points < l.points) ?? null,
  };
}

/** The two teams of a player */
export type ArenaTeamKind = 'attack' | 'defense';

export const isArenaLegend = (speciesId: number) =>
  ['legendary', 'mythical'].includes(getSpecies(speciesId).rarity);

/** What stops a team from being used in the Arena (null: nothing) */
export function arenaTeamProblem(team: { speciesId: number }[]): string | null {
  if (team.length !== PVP.teamSize) return `Il faut ${PVP.teamSize} Pokémon.`;
  if (new Set(team.map((m) => m.speciesId)).size !== team.length)
    return 'Chaque Pokémon doit être d’une espèce différente.';
  if (team.filter((m) => isArenaLegend(m.speciesId)).length > PVP.maxLegendary)
    return `${PVP.maxLegendary} Légendaire ou Fabuleux au maximum par équipe.`;
  return null;
}

/** Has this species' talent any effect in a fight? (the ones that only bring money, XP or Balls are of no use here) */
export function hasArenaTalent(speciesId: number): boolean {
  const { mods, weather } = talentBattle(speciesId, 1, true);
  const empty = talentBattle(null).mods;
  return weather !== null || JSON.stringify(mods) !== JSON.stringify(empty);
}

/** The partner's talent as the Arena counts it: base strength, whatever its stars and rarity */
export const arenaTalent = (speciesId: number) => talentOf(speciesId, 1, true);

const add = (a: SideMods, b: SideMods): SideMods => {
  const out = structuredClone(a);
  for (const [key, value] of Object.entries(b) as [keyof SideMods, unknown][]) {
    const cur = out[key] as unknown;
    if (typeof value === 'number') (out[key] as unknown) = (cur as number) + value;
    else if (typeof value === 'boolean') (out[key] as unknown) = (cur as boolean) || value;
    else if (Array.isArray(value)) (out[key] as unknown) = [...new Set([...(cur as unknown[]), ...value])];
    else if (value && typeof value === 'object') {
      if (key === 'typeDamage' || key === 'resist' || key === 'stat') {
        const sum = { ...(cur as Record<string, number>) };
        for (const [k, v] of Object.entries(value as Record<string, number>)) sum[k] = (sum[k] ?? 0) + v;
        (out[key] as unknown) = sum;
      } else if (!cur) (out[key] as unknown) = structuredClone(value);
    }
  }
  return out;
};

/**
 * The modifiers and weather of a fight between two partners: each side gets its own talent plus what the other one does to
 * its opponents. Two different weathers cancel each other.
 */
export function arenaBattleMods(
  partnerA: number | null,
  partnerB: number | null,
): { mods: [SideMods, SideMods]; weather: Weather | null } {
  const a = talentBattle(partnerA, 1, true);
  const b = talentBattle(partnerB, 1, true);
  const weather = a.weather && b.weather && a.weather !== b.weather ? null : (a.weather ?? b.weather ?? null);
  return { mods: [add(a.mods[0], b.mods[1]), add(b.mods[0], a.mods[1])], weather };
}

/** The titles of the Arena that pay a reward, in rising order: set live by an admin, paid each season they are earned */
export const ARENA_REWARD_IDS = [
  'arena-league-bronze',
  'arena-league-silver',
  'arena-league-gold',
  'arena-league-master',
  'arena-champion',
] as const;
export type ArenaRewardId = (typeof ARENA_REWARD_IDS)[number];

const arenaRewardSchema = z.object({
  pokedollars: z.number().int().min(0).max(10_000_000),
  balls: z.record(z.enum(BALL_TYPES as [BallType, ...BallType[]]), z.number().int().min(0).max(1000)),
});
export const arenaRewardsSchema = z.object(
  Object.fromEntries(ARENA_REWARD_IDS.map((id) => [id, arenaRewardSchema])) as Record<
    ArenaRewardId,
    typeof arenaRewardSchema
  >,
);
export type ArenaRewards = z.infer<typeof arenaRewardsSchema>;
export const ARENA_REWARDS_DEFAULT = Object.fromEntries(
  ARENA_REWARD_IDS.map((id) => [id, { pokedollars: 0, balls: {} }]),
) as unknown as ArenaRewards;

/**
 * The Arena market: what Arena tokens buy. Balls and Baies are always on the shelves (`perSeason` 0 = no limit; the count
 * starts again with each season); a stall of form items (Mega Stones, Plates, Orbs…) changes every day, the same for
 * everybody, each item priced by how rare it drops. Set live by an admin. A token is worth about 800 ₽ (a reroll costs 10
 * of them for 8 000 ₽).
 */
const arenaOfferSchema = z.object({
  enabled: z.boolean(),
  quantity: z.number().int().min(1).max(100_000),
  tokens: z.number().int().min(1).max(10_000),
  perSeason: z.number().int().min(0).max(1000),
});
const price = z.number().int().min(1).max(10_000);
export const arenaShopSchema = z.object({
  balls: z.object({
    poke: arenaOfferSchema,
    great: arenaOfferSchema,
    ultra: arenaOfferSchema,
    master: arenaOfferSchema,
  }),
  baies: arenaOfferSchema,
  forms: z.object({
    enabled: z.boolean(),
    /** How many form items are on the stall each day */
    stock: z.number().int().min(1).max(30),
    /** How many of each item of the stall a player may buy a day */
    perDay: z.number().int().min(1).max(10),
    /** Price by how often the item drops (weight 1 = the rarest, 4 = the most common) */
    prices: z.object({ w1: price, w2: price, w3: price, w4: price }),
  }),
});
export type ArenaShop = z.infer<typeof arenaShopSchema>;
export const ARENA_SHOP_DEFAULT: ArenaShop = {
  balls: {
    poke: { enabled: true, quantity: 10, tokens: 1, perSeason: 0 },
    great: { enabled: true, quantity: 5, tokens: 4, perSeason: 10 },
    ultra: { enabled: true, quantity: 1, tokens: 8, perSeason: 5 },
    master: { enabled: true, quantity: 1, tokens: 50, perSeason: 1 },
  },
  baies: { enabled: true, quantity: 300, tokens: 2, perSeason: 20 },
  forms: { enabled: true, stock: 6, perDay: 1, prices: { w1: 150, w2: 90, w3: 70, w4: 50 } },
};

/** The price of a form item at the market, by how rare it drops */
export const arenaFormPrice = (shop: ArenaShop, slug: string) => {
  const w = Math.min(4, Math.max(1, FORM_ITEM_BY_SLUG[slug]?.weight ?? 2));
  return shop.forms.prices[`w${w}` as 'w1' | 'w2' | 'w3' | 'w4'];
};

/** The form items on the stall on a given day (YYYY-MM-DD): the same for everybody, different each day */
export function arenaMarketStock(day: string, size: number): string[] {
  let seed = 7;
  for (const ch of `market:${day}`) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) | 0;
  const rng = mulberry32(seed);
  const pool = FORM_ITEMS.map((i) => i.slug);
  const out: string[] = [];
  while (pool.length && out.length < size) out.push(...pool.splice(Math.floor(rng() * pool.length), 1));
  return out;
}
