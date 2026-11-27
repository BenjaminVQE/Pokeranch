import { ARENA, DOJO, MARKET } from '../config/balance';

/** What one Baie costs and what it sells for at a Marché of this level (Pokédollars) */
export function marketRates(level: number) {
  const tax = Math.max(0, MARKET.tax - MARKET.taxPerLevel * (level - 1));
  // The small margin keeps floating point from moving a price by 1
  return {
    tax,
    buy: Math.ceil(MARKET.baiePrice * (1 + tax) - 1e-9),
    sell: Math.floor(MARKET.baiePrice * (1 - tax) + 1e-9),
  };
}

/** Baies that can be traded in a day, both directions together */
export const marketLimit = (level: number) => MARKET.dailyBaiesPerLevel * level;

export const dojoBoost = (level: number) => 1 + DOJO.perLevel * level;
export const arenaBoost = (level: number) => 1 + ARENA.perLevel * level;
