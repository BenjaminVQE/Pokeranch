/**
 * The two attacks of a Pokémon in the PvP Arena. They are its species' (for each player), drawn among what the species
 * learns in the games, and can be rerolled for Pokédollars. Damaging attacks and the status ones (see SUPPORTS) share the
 * draw; each has a tier that says how strong it is.
 */
import { MOVE_BY_SLUG, getSpecies } from '../data';
import { attackStyle } from './stats';
import attacksJson from '../data/arena-attacks.json';
import learnJson from '../data/arena-learn.json';
import supportsJson from '../data/arena-supports.json';
import type { BaseStats, MoveData } from '../types/pokemon';
import { SUPPORTS, type SupportId } from './arena-supports';

export interface ArenaAttack extends MoveData {
  /** Part of the damage dealt that comes back on the user */
  recoil?: number;
  /** The user rests on its next turn */
  recharge?: boolean;
  /** What it multiplies on its user's stats after hitting */
  drop?: Partial<BaseStats>;
  /** Hits every opponent (3 against 3) */
  all?: boolean;
}
export const ARENA_ATTACKS = attacksJson as ArenaAttack[];
const BY_SLUG = new Map(ARENA_ATTACKS.map((a) => [a.slug, a]));
/** A damaging attack by its slug: the Arena's values, or the game's for the ones the species start with */
export const damageAttack = (slug: string): ArenaAttack | undefined =>
  BY_SLUG.get(slug) ?? MOVE_BY_SLUG[slug];
export const isSupport = (id: string): id is SupportId => id in SUPPORTS;

export const ARENA_TIERS = ['C', 'B', 'A', 'S'] as const;
export type ArenaTier = (typeof ARENA_TIERS)[number];

export const REROLL = {
  /** Pokédollars of a reroll of both attacks */
  base: 8000,
  /** Added when one is kept, by its tier */
  keep: { C: 2000, B: 6000, A: 17_000, S: 52_000 } as Record<ArenaTier, number>,
  /** The same reroll paid in Arena tokens */
  tokens: { base: 10, keep: { C: 3, B: 8, A: 22, S: 65 } as Record<ArenaTier, number> },
  /** Chances of each tier (shared again among the tiers the species can get) */
  odds: { C: 60, B: 31, A: 8, S: 1 } as Record<ArenaTier, number>,
};

const SUPPORT_TIER: Record<SupportId, ArenaTier> = {
  sing: 'C',
  hypnosis: 'B',
  sleeppowder: 'A',
  lovelykiss: 'A',
  spore: 'S',
  stunspore: 'C',
  thunderwave: 'B',
  glare: 'A',
  willowisp: 'B',
  toxic: 'B',
  leechseed: 'B',
  stealthrock: 'B',
  recover: 'A',
  swordsdance: 'A',
  nastyplot: 'A',
  calmmind: 'B',
  quiverdance: 'S',
  dragondance: 'S',
  irondefense: 'C',
  agility: 'C',
  charm: 'C',
  reflect: 'B',
  lightscreen: 'B',
};

export const damageTier = (power: number): ArenaTier =>
  power <= 60 ? 'C' : power <= 80 ? 'B' : power <= 100 ? 'A' : 'S';
export const attackTier = (id: string): ArenaTier =>
  isSupport(id) ? SUPPORT_TIER[id] : damageTier(damageAttack(id)?.power ?? 0);
export const attackName = (id: string) =>
  isSupport(id) ? SUPPORTS[id].name : (damageAttack(id)?.name ?? id);

const learn = learnJson as Record<string, string>;
const supports = supportsJson as Record<string, string>;
/** Every attack a reroll can give to this species */
export const arenaPoolOf = (speciesId: number): string[] => [
  ...(learn[speciesId]?.split(' ') ?? []),
  ...(supports[speciesId]?.split(' ') ?? []),
];

/**
 * What a species fights with before any reroll: modest attacks only (one of tier B and one of tier C at most), so that
 * rerolling is worth it. Among what it learns: its own types first, then the way it hits best.
 */
export const defaultAttacks = (speciesId: number): string[] => {
  const sp = getSpecies(speciesId);
  const style = attackStyle(speciesId);
  const rank = (a: ArenaAttack) =>
    (sp.types.includes(a.type) ? 1000 : 0) + (style === 'mixed' || a.category === style ? 500 : 0) + a.power;
  const usable = arenaPoolOf(speciesId)
    .filter((id) => !isSupport(id))
    .map((id) => damageAttack(id)!)
    // (nothing with a drawback to start with)
    .filter((a) => !a.recoil && !a.recharge && !a.drop)
    .sort((a, b) => rank(b) - rank(a) || a.slug.localeCompare(b.slug));
  const b = usable.find((a) => damageTier(a.power) === 'B');
  // The second one of another type than the first when there is one
  const cs = usable.filter((a) => damageTier(a.power) === 'C');
  const c = cs.find((a) => a.type !== b?.type) ?? cs[0];
  const chosen = [b, c].filter((a) => a !== undefined).map((a) => a.slug);
  return chosen.length ? chosen : ['tackle'];
};

export const rerollCost = (keep: string | null) => REROLL.base + (keep ? REROLL.keep[attackTier(keep)] : 0);

export const rerollTokens = (keep: string | null) =>
  REROLL.tokens.base + (keep ? REROLL.tokens.keep[attackTier(keep)] : 0);

function draw(candidates: string[], rng: () => number): string | undefined {
  const tiers = ARENA_TIERS.filter((t) => candidates.some((id) => attackTier(id) === t));
  let at = rng() * tiers.reduce((s, t) => s + REROLL.odds[t], 0);
  const tier = tiers.find((t) => (at -= REROLL.odds[t]) < 0) ?? tiers[tiers.length - 1];
  const of = candidates.filter((id) => attackTier(id) === tier);
  return of[Math.floor(rng() * of.length)];
}

/**
 * New attacks for a species: both, or the one that is not `keep`. A reroll never gives back what was there, and there is
 * always at least one damaging attack. Null when the species has nothing else to get.
 */
export function rollAttacks(
  speciesId: number,
  current: string[],
  keep: string | null,
  rng: () => number,
): string[] | null {
  const pool = arenaPoolOf(speciesId).filter((id) => !current.includes(id));
  const hurting = pool.filter((id) => !isSupport(id));
  if (keep) {
    const next = draw(isSupport(keep) ? hurting : pool, rng);
    if (!next) return null;
    return current.indexOf(keep) === 0 ? [keep, next] : [next, keep];
  }
  const first = draw(hurting, rng);
  if (!first) return null;
  const second = draw(
    pool.filter((id) => id !== first),
    rng,
  );
  return second ? [first, second] : [first];
}
