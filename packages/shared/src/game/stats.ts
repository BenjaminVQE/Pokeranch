import { awakeningLive, FUSION, WORLD } from '../config/balance';
import { MOVE_BY_SLUG, getSpecies } from '../data';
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

export type AttackStyle = 'physical' | 'special' | 'mixed';

/**
 * How a species hits, to tell at a glance: the category of its best attack (move power × the stat it uses, the choice the
 * auto battle makes). When its best physical and its best special attack are within 10 % of each other, it is « mixed ».
 */
export function attackStyle(speciesId: number): AttackStyle {
  const sp = getSpecies(speciesId);
  const best = { physical: 0, special: 0 };
  for (const slug of sp.moves) {
    const m = MOVE_BY_SLUG[slug];
    if (!m || m.power <= 0) continue;
    const v = m.power * (m.category === 'physical' ? sp.stats.atk : sp.stats.spa);
    best[m.category] = Math.max(best[m.category], v);
  }
  // (no attack at all: the species falls back on Charge, a physical move)
  if (!best.physical && !best.special) return 'physical';
  if (
    best.physical &&
    best.special &&
    Math.abs(best.physical - best.special) / Math.max(best.physical, best.special) <= 0.1
  )
    return 'mixed';
  return best.physical >= best.special ? 'physical' : 'special';
}
