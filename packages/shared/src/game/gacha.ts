import { BALLS, GACHA, RARITY_ORDER } from '../config/balance';
import { PULL_POOL } from '../data';
import { weightedPick } from '../rng';
import type { BallType, Rarity } from '../types/pokemon';

export interface PullResult {
  speciesId: number;
  rarity: Rarity;
  shiny: boolean;
  /** true when the pity system forced this rarity */
  pity: boolean;
  /** raw random values used, for audit logs */
  audit: number[];
}

const rank = (r: Rarity) => RARITY_ORDER.indexOf(r);

function restrictWeights(weights: Record<Rarity, number>, min: Rarity): Record<Rarity, number> {
  const out = { ...weights };
  for (const r of RARITY_ORDER) if (rank(r) < rank(min)) out[r] = 0;
  // Ball has no weight at/above min (should not happen with sane config): fall back to the min rarity
  if (Object.values(out).every((w) => w <= 0)) out[min] = 1;
  return out;
}

/**
 * Rolls `count` pulls. Pure function: all randomness comes from `rand` (crypto RNG on the server).
 * Returns the pulls and the updated pity counter.
 */
/** Shiny chance (0..1) depending on whether the player owns the Charme Chroma */
export function shinyChance(hasShinyCharm: boolean): number {
  return (hasShinyCharm ? GACHA.shinyCharmMultiplier : 1) / GACHA.shinyOdds;
}

export function rollPulls(
  ball: BallType,
  count: number,
  pityCounter: number,
  rand: () => number,
  hasShinyCharm = false,
): { pulls: PullResult[]; pityCounter: number } {
  const cfg = BALLS[ball];
  const pulls: PullResult[] = [];
  let pity = pityCounter;

  for (let i = 0; i < count; i++) {
    const audit: number[] = [];
    const r = () => {
      const v = rand();
      audit.push(v);
      return v;
    };
    let weights = cfg.weights;
    let forced = false;
    if (pity + 1 >= GACHA.pityThreshold) {
      weights = restrictWeights(weights, 'epic');
      forced = true;
    }
    const rarity = weightedPick(weights, r());
    const pool = PULL_POOL[rarity];
    const speciesId = pool[Math.min(pool.length - 1, Math.floor(r() * pool.length))]!;
    const shiny = r() < shinyChance(hasShinyCharm);
    pity = rank(rarity) >= rank('epic') ? 0 : pity + 1;
    pulls.push({ speciesId, rarity, shiny, pity: forced, audit });
  }
  return { pulls, pityCounter: pity };
}
