import { awakeningLive, FUSION, WORLD } from '../config/balance';
import { getSpecies } from '../data';
import type { BaseStats, StatKey } from '../types/pokemon';
import { STAT_KEYS } from '../types/pokemon';

/** Effective stats: simplified official formula at the given level + star bonus, times the awakening rank bonus */
export function computeStats(speciesId: number, stars: number, level: number, awakening = 0): BaseStats {
  const base = getSpecies(speciesId).stats;
  // The stars add up; each awakening rank then multiplies on top (compounding: the climb is long, the top ranks must count)
  const mult = (1 + FUSION.statBonusPerStar * (stars - 1)) * (1 + awakeningLive.bonusPerRank) ** awakening;
  const out = {} as BaseStats;
  for (const k of STAT_KEYS as readonly StatKey[]) {
    const raw =
      k === 'hp'
        ? Math.floor((2 * base.hp * level) / 100) + level + 10
        : Math.floor((2 * base[k] * level) / 100) + 5;
    out[k] = Math.floor(raw * mult);
  }
  return out;
}

/** Single "power" number used for collection ranking */
export function computePower(speciesId: number, stars: number, level: number, awakening = 0): number {
  const s = computeStats(speciesId, stars, level, awakening);
  return Object.values(s).reduce((a, b) => a + b, 0);
}

/** The level that actually feeds the stats in the World: the real level pulled toward a reference level */
export const worldStatLevel = (level: number) =>
  Math.max(1, Math.round(WORLD.power.refLevel + (level - WORLD.power.refLevel) * WORLD.power.levelWeight));

/** "Power" in the World: what the Pokémon is (species, stars) counts far more than its level */
export function worldPower(speciesId: number, stars: number, level: number, awakening = 0): number {
  // (only part of the awakening counts in the World: see WORLD.power.awakeningWeight)
  return computePower(speciesId, stars, worldStatLevel(level), awakening * WORLD.power.awakeningWeight);
}
