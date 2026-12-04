import { GACHA, TOWER_TUNING_DEFAULT, type TowerTuning } from '../config/balance';
import { SPECIES, getSpecies } from '../data';
import { GYMS, REGION_END, REGION_NAMES } from './gyms';
import { mulberry32, weightedPick } from '../rng';
import type { BattleMon } from '../battle/engine';
import type { Rarity, TypeSlug } from '../types/pokemon';

// ---------------------------------------------------------------- Hautes herbes
export interface Zone {
  id: string;
  name: string;
  /** Region the zone belongs to (the map groups zones by region) */
  region: string;
  regionIndex: number;
  minLevel: number;
  maxLevel: number;
  /** Types found in the zone (empty = all types) */
  types: TypeSlug[];
  /** Generations of the region: wild Pokémon come from them */
  generations: number[];
  /** Number of gyms / League fights beaten (in order) needed to enter */
  requiredBadges: number;
  /** Name of the fight to win to open the zone (shown on the map), null when open from the start */
  unlockedBy: string | null;
  rarity: Partial<Record<Rarity, number>>;
  /** Pokémon shown on the zone card */
  icon: number;
  /** Battle background (assets/backgrounds/{bg}.webp) */
  bg: string;
}

/**
 * The tall grass follows the gyms: each zone opens at a given point of the gym order and its wild levels are
 * taken from the gym ramp (a bit under the gyms around it), so training is always useful and never trivial.
 */
type ZoneRow = [
  id: string,
  name: string,
  offset: number,
  span: number,
  types: TypeSlug[],
  icon: number,
  bg: string,
];
const ZONE_REGIONS: { generations: number[]; zones: ZoneRow[] }[] = [
  {
    generations: [1],
    zones: [
      ['route-1', 'Route 1', 0, 2, ['normal', 'flying'], 16, 'route'],
      ['foret-jade', 'Forêt de Jade', 0, 2, ['bug', 'grass', 'electric'], 25, 'forest'],
      ['mont-selenite', 'Mont Sélénite', 1, 2, ['rock', 'ground', 'fairy'], 35, 'earthycave'],
      ['centrale', 'Centrale', 2, 2, ['electric', 'steel'], 81, 'thunderplains'],
      ['tour-pokemon', 'Tour Pokémon', 3, 2, ['ghost', 'poison', 'psychic'], 92, 'deepsea'],
      ['parc-safari', 'Parc Safari', 4, 2, [], 115, 'meadow'],
      ['iles-ecume', 'Îles Écume', 5, 2, ['water', 'ice'], 87, 'icecave'],
      ['route-victoire', 'Route Victoire', 7, 3, ['fighting', 'dragon', 'rock', 'dark'], 68, 'dampcave'],
    ],
  },
  {
    generations: [2],
    zones: [
      ['route-30', 'Route 30', 0, 3, ['normal', 'flying', 'bug'], 163, 'route'],
      ['forêt-ilex', 'Forêt d’Ilex', 2, 3, ['grass', 'bug', 'psychic'], 187, 'forest'],
      ['lac-colere', 'Lac Colère', 5, 3, ['water', 'dragon'], 130, 'river'],
      ['mont-argente', 'Mont Argenté', 8, 4, [], 248, 'mountain'],
    ],
  },
  {
    generations: [3],
    zones: [
      ['route-101', 'Route 101', 0, 3, ['normal', 'bug', 'dark'], 261, 'route'],
      ['grotte-granite', 'Grotte Granite', 2, 3, ['rock', 'steel', 'fighting'], 304, 'earthycave'],
      ['jungle-119', 'Route 119', 4, 3, ['grass', 'bug', 'poison'], 273, 'forest'],
      ['abysse-marin', 'Abysse Marin', 7, 4, ['water', 'dragon'], 366, 'deepsea'],
    ],
  },
  {
    generations: [4],
    zones: [
      ['route-201', 'Route 201', 0, 3, ['normal', 'flying', 'bug'], 396, 'route'],
      ['foret-vestigion', 'Forêt Vestigion', 2, 3, ['grass', 'bug', 'ghost'], 415, 'forest'],
      ['mont-couronne', 'Mont Couronné', 5, 4, ['rock', 'ice', 'steel'], 473, 'icecave'],
      ['lac-courage', 'Lac Courage', 8, 4, [], 418, 'river'],
    ],
  },
  {
    generations: [5],
    zones: [
      ['foret-blanche', 'Forêt Blanche', 0, 3, ['grass', 'bug', 'normal'], 511, 'forest'],
      ['desert-resolu', 'Désert de la Résolution', 3, 3, ['ground', 'rock', 'dark'], 551, 'desert'],
      ['mont-foret', 'Mont Foré', 6, 3, ['ice', 'steel', 'dragon'], 615, 'icecave'],
      ['pont-skyarrow', 'Pont Haubans', 9, 4, [], 628, 'mountain'],
    ],
  },
  {
    generations: [6],
    zones: [
      ['route-5-kalos', 'Route 5', 0, 3, ['normal', 'grass', 'fairy'], 659, 'meadow'],
      ['grotte-reflet', 'Grotte Reflet', 3, 3, ['fairy', 'rock', 'steel'], 703, 'dampcave'],
      ['voie-victoire', 'Voie Victoire', 6, 4, ['fighting', 'dragon', 'ice'], 706, 'mountain'],
    ],
  },
  {
    generations: [7],
    zones: [
      ['mele-mele', 'Île Mele-Mele', 0, 3, ['normal', 'water', 'bug'], 728, 'beach'],
      ['jungle-akala', 'Jungle d’Akala', 2, 3, ['grass', 'bug', 'fairy'], 764, 'forest'],
      ['mont-lanakila', 'Mont Lanakila', 4, 5, ['ice', 'steel', 'dragon'], 784, 'icecave'],
    ],
  },
  {
    generations: [8],
    zones: [
      ['prairie-galar', 'Prairie Sauvage', 0, 3, [], 810, 'meadow'],
      ['mine-galar', 'Mine de Galar', 3, 3, ['rock', 'steel', 'ground'], 839, 'earthycave'],
      ['neige-couronnee', 'Neiges Couronnées', 6, 4, ['ice', 'dragon', 'psychic'], 880, 'icecave'],
    ],
  },
  {
    generations: [9],
    zones: [
      ['prairie-sud', 'Prairie du Sud', 0, 3, ['grass', 'normal', 'bug'], 906, 'meadow'],
      ['desert-asado', 'Désert Asado', 3, 3, ['ground', 'fire', 'dark'], 967, 'desert'],
      ['glaseado', 'Mont Glaseado', 6, 4, ['ice', 'water', 'dragon'], 998, 'icecave'],
      ['zone-zero', 'Zone Zéro', 8, 5, [], 1007, 'volcanocave'],
    ],
  },
];

/**
 * Average level of the gyms, smoothed (±5 fights) and never decreasing: the real difficulty the player faces,
 * without the jumps caused by the species of each team.
 */
const SMOOTH_GYM_LEVEL = (() => {
  const avg = GYMS.map((g) => g.team.reduce((s, m) => s + m.level, 0) / g.team.length);
  let peak = 0;
  return avg.map((_, i) => {
    const win = avg.slice(Math.max(0, i - 5), i + 6);
    peak = Math.max(peak, win.reduce((a, b) => a + b, 0) / win.length);
    return peak;
  });
})();
/** Rarity mix by progress through the game (0..1): commons fade out, rares and epics take over */
const rarityAt = (t: number): Partial<Record<Rarity, number>> => ({
  common: Math.round(80 - 72 * t),
  uncommon: Math.round(18 + 17 * t),
  rare: Math.round(2 + 43 * t),
  ...(t > 0.1 ? { epic: Math.round(25 * t) } : {}),
});

export const ZONES: Zone[] = (() => {
  const out: Zone[] = [];
  let start = 0;
  // Every zone is a visible step above the previous one, even where the gyms plateau (end of the game)
  let prevMin = 0;
  let prevMax = 0;
  ZONE_REGIONS.forEach((reg, regionIndex) => {
    for (const [id, name, offset, span, types, icon, bg] of reg.zones) {
      const req = Math.min(GYMS.length - 1, start + offset);
      const last = Math.min(GYMS.length - 1, req + span - 1);
      // Levels follow the smoothed gym levels: a zone never sits below the previous one, and its width grows
      // slowly with progress (5 levels early, 11 late)
      const tReq = req / (GYMS.length - 1);
      const rawMin = Math.max(2, Math.round(SMOOTH_GYM_LEVEL[req]! * 0.7));
      const rawMax = Math.max(
        rawMin + 5,
        Math.min(rawMin + 5 + Math.round(tReq * 6), Math.round(SMOOTH_GYM_LEVEL[last]! * 0.92)),
      );
      const step = prevMin < 20 ? 1 : 2;
      // ...but never above the strongest Pokémon of the fight that opens the zone
      const gymTop = Math.max(...GYMS[req]!.team.map((m) => m.level));
      const minLevel = Math.min(90, gymTop, Math.max(rawMin, prevMin + (prevMin ? step : 0)));
      const maxLevel = Math.min(98, Math.max(rawMax, minLevel + 5, prevMax + (prevMax ? step : 0)));
      prevMin = minLevel;
      prevMax = maxLevel;
      out.push({
        id,
        name,
        region: REGION_NAMES[regionIndex]!,
        regionIndex,
        minLevel,
        maxLevel,
        types,
        generations: reg.generations,
        requiredBadges: req,
        unlockedBy: req > 0 ? `${GYMS[req - 1]!.title} ${GYMS[req - 1]!.leader}` : null,
        rarity: rarityAt(req / (GYMS.length - 1)),
        icon,
        bg,
      });
    }
    start = REGION_END[regionIndex]!;
  });
  return out;
})();
export const ZONE_BY_ID = Object.fromEntries(ZONES.map((z) => [z.id, z])) as Record<string, Zone>;

/** Highest evolution stage that can appear at a given level */
const maxStageForLevel = (level: number) => (level < 18 ? 1 : level < 34 ? 2 : 3);

const isWildCandidate = (id: number) => {
  const s = getSpecies(id);
  return !s.isLegendary && !s.isMythical;
};

/** Not a first stage that still evolves, and not a baby: what the Tower's opponents beyond the Summit are made of */
const isEvolvedForm = (s: { stage: number; isBaby: boolean; evolvesTo: number[] }) =>
  !s.isBaby && (s.stage >= 2 || s.evolvesTo.length === 0);

export interface WildEncounter {
  speciesId: number;
  level: number;
  shiny: boolean;
}

/** Rolls a wild Pokémon for a zone. Pure: randomness comes from `rand` (crypto RNG on the server). */
export function rollWild(zone: Zone, rand: () => number): WildEncounter {
  const level = zone.minLevel + Math.floor(rand() * (zone.maxLevel - zone.minLevel + 1));
  const weights = { common: 0, uncommon: 0, rare: 0, epic: 0, mythical: 0, legendary: 0, ...zone.rarity };
  const stage = maxStageForLevel(level);
  const pool = (r: Rarity) =>
    SPECIES.filter(
      (s) =>
        s.rarity === r &&
        isWildCandidate(s.id) &&
        s.stage <= stage &&
        zone.generations.includes(s.generation) &&
        (zone.types.length === 0 || s.types.some((t) => zone.types.includes(t))),
    );
  let rarity = weightedPick(weights, rand());
  let candidates = pool(rarity);
  // Fallback if a zone has no species of that rarity
  for (const r of ['uncommon', 'common', 'rare'] as Rarity[])
    if (!candidates.length) candidates = pool((rarity = r));
  const speciesId = candidates[Math.floor(rand() * candidates.length)]!.id;
  return { speciesId, level, shiny: rand() < 1 / GACHA.shinyOdds };
}

// ---------------------------------------------------------------- Tour
/** The Tower is fought on the Sky Pillar (Pilier Céleste) */
export const TOWER_BG = 'hd-skypillar';

export interface TowerFloor {
  floor: number;
  boss: boolean;
  team: BattleMon[];
}

/** The Tower goes on after its Summit (floor 100): from the next floor on, « beyond the Summit », it gets much harder */
export const TOWER_SUMMIT = 100;

/**
 * Stats of the opponents above the Summit: +0.5 % per floor, so floor 300 is ×2.0 (it was +3 %, ×7: far above the last Hard
 * Arenas, whose 6-star trainers are at ×1.7). The top of the Tower is now about the top of the Hard Arenas, a little harder:
 * a 6-star team needs awakening rank 1 around floor 150, rank 2 around floor 250 and rank 3 for the last floors.
 */
export const TOWER_BEYOND_GROWTH = 0.005;

/** Deterministic floor generator: everybody faces the same team on the same floor. */
export function towerFloor(
  floor: number,
  t: Pick<TowerTuning, 'steepFrom' | 'steepGrowth'> = TOWER_TUNING_DEFAULT,
): TowerFloor {
  const rng = mulberry32(Math.imul(floor, 2654435761) ^ 0x5eed);
  const boss = floor % 10 === 0;
  const count = floor < 5 ? 1 : floor < 15 ? 2 : 3;
  const level = Math.min(100, 4 + Math.floor(floor * 0.9));
  const stars = Math.min(6, 1 + Math.floor(floor / 30) + (boss && floor >= 20 ? 1 : 0));
  const beyond = floor > TOWER_SUMMIT;
  // Beyond the Summit the enemies' stats grow with each floor (see TOWER_BEYOND_GROWTH)
  // From `steepFrom` on, a compounding growth on top of it: the Tower turns into a wall for awakened teams
  const steep = Math.pow(1 + t.steepGrowth, Math.max(0, floor - t.steepFrom));
  const boost = (1 + Math.max(0, floor - TOWER_SUMMIT) * TOWER_BEYOND_GROWTH) * steep;
  const weights: Record<Rarity, number> = {
    common: Math.max(0, 60 - floor),
    uncommon: Math.max(5, 40 - floor / 3),
    rare: 15 + floor / 2,
    epic: floor < 10 ? 0 : 2 + floor / 5,
    // Beyond the Summit: Legendary and Fabuleux Pokémon also stand among the regular opponents, more and more of them
    mythical: beyond ? (floor - TOWER_SUMMIT) * 0.4 : 0,
    legendary: beyond ? (floor - TOWER_SUMMIT) * 0.6 : 0,
  };
  const stage = maxStageForLevel(level);
  const team: BattleMon[] = [];
  for (let i = 0; i < count; i++) {
    // A boss ends with a Legendary or a Fabuleux; beyond the Summit, all three of its Pokémon are
    const legendaryBoss = boss && floor >= 30 && (i === count - 1 || beyond);
    const r: Rarity = legendaryBoss ? (rng() < 0.7 ? 'legendary' : 'mythical') : weightedPick(weights, rng());
    const rare = legendaryBoss || r === 'legendary' || r === 'mythical';
    // Beyond the Summit, the regular opponents are at least evolved forms (or Pokémon that do not evolve): no more first stages
    const pool = SPECIES.filter(
      (s) =>
        s.rarity === r &&
        (rare || (isWildCandidate(s.id) && s.stage <= stage && (!beyond || isEvolvedForm(s)))),
    );
    const sp = pool[Math.floor(rng() * pool.length)]!;
    team.push({ speciesId: sp.id, level, stars, boost });
  }
  return { floor, boss, team };
}
