import { mulberry32 } from '../rng';
import { RAID } from '../config/balance';
import { emptyMods, type SideMods, type Weather } from '../game/talents';
import type { StatKey, TypeSlug } from '../types/pokemon';
import { getSpecies } from '../data';
import { chooseMove, makeFighter, rollDamage, type BattleMon } from './engine';

export type RaidEvent =
  | { t: 'turn'; n: number }
  /** A talent of the party sets the weather for the whole fight */
  | { t: 'weather'; weather: Weather }
  /** Sandstorm / hail hurts a member at the end of a turn */
  | { t: 'residual'; member: number; dmg: number; hp: number }
  /** `from` / `to`: index of the member, or 'boss' */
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
  /** A member holds on with 1 HP (Fermeté) */
  | { t: 'endure'; member: number }
  /** A member heals (Vampirisme, Régénération, Dernier souffle) */
  | { t: 'heal'; member: number; amount: number; hp: number }
  | { t: 'ko'; member: number };

export interface RaidResult {
  events: RaidEvent[];
  /** Total damage dealt to the boss by the team */
  damage: number;
  /** Damage dealt by each member */
  byMember: number[];
  bossMax: number;
  hp: { max: number[]; left: number[] };
}

/**
 * The Raid: up to 4 Pokémon (one per player) hit an Ultra-Chimère for a fixed number of turns. Every Pokémon attacks
 * once per turn (fastest first); the boss strikes once per turn, at a random Pokémon still standing. The score is the
 * damage dealt in total. The boss is not meant to fall.
 */
export function simulateRaid(
  members: BattleMon[],
  bossMon: BattleMon,
  seed: number,
  turns: number = RAID.turns,
  bossHp: number = RAID.bossHp,
  /** The partner talent of each member's trainer: it boosts that member's Pokémon */
  mods: SideMods[] = [],
  /** What the talents of the party do to the boss (its stats and accuracy go down), see `mergeFoeMods` */
  foeMods: SideMods = emptyMods(),
  weather: Weather | null = null,
): RaidResult {
  if (!members.length) throw new Error('A Raid needs at least one Pokémon');
  const rng = mulberry32(seed);
  const team = members.map((m, i) => makeFighter(m, mods[i] ?? emptyMods()));
  const boss = makeFighter(bossMon, foeMods);
  for (const f of team) f.team = team;
  boss.team = [boss];
  // The boss has a fixed, huge HP bar: it is the scale of the score, not something to empty
  boss.hp = bossHp;
  const bossMax = bossHp;
  const events: RaidEvent[] = [];
  if (weather) events.push({ t: 'weather', weather });
  const byMember = team.map(() => 0);

  for (let n = 1; n <= turns; n++) {
    events.push({ t: 'turn', n });
    // Everyone acts by speed, the boss included (a tie is settled by chance)
    const order: (number | 'boss')[] = [...team.map((_, i) => i), 'boss'];
    const spe = (x: number | 'boss') => (x === 'boss' ? boss.stats.spe : team[x]!.stats.spe) + rng() * 0.01;
    order.sort((a, b) => spe(b) - spe(a));
    for (const who of order) {
      if (who === 'boss') {
        const alive = team.map((f, i) => (f.hp > 0 ? i : -1)).filter((i) => i >= 0);
        if (!alive.length) continue;
        const to = alive[Math.floor(rng() * alive.length)]!;
        const def = team[to]!;
        const move = chooseMove(boss, def, weather);
        events.push({ t: 'move', from: 'boss', move: move.slug });
        if (rng() * 100 >= move.accuracy) {
          events.push({ t: 'miss', from: 'boss' });
          continue;
        }
        const { dmg, eff, crit } = rollDamage(boss, def, move, rng, weather);
        let left = Math.max(0, def.hp - dmg);
        // Fermeté: a full-HP Pokémon survives a lethal hit with 1 HP (once)
        const endure = left === 0 && def.mods.sturdy && def.hp === def.stats.hp && !def.endured;
        if (endure) {
          left = 1;
          def.endured = true;
        }
        def.hp = left;
        if (def.mods.shield) def.shieldUsed = true;
        events.push({ t: 'hit', from: 'boss', to, dmg, hp: def.hp, eff, crit });
        if (endure) events.push({ t: 'endure', member: to });
        // Épines: part of a physical hit is returned to the boss
        if (def.mods.reflect && move.category === 'physical' && dmg > 0) {
          const back = Math.min(boss.hp, Math.max(1, Math.floor(dmg * def.mods.reflect)));
          boss.hp -= back;
          byMember[to]! += back;
        }
        // Dernier souffle: once per Pokémon, heals when falling to 25 % HP or less
        if (def.hp > 0 && def.mods.lastStand && !def.lastStandUsed && def.hp <= def.stats.hp * 0.25) {
          def.lastStandUsed = true;
          const amount = Math.min(def.stats.hp - def.hp, Math.floor(def.stats.hp * def.mods.lastStand));
          def.hp += amount;
          events.push({ t: 'heal', member: to, amount, hp: def.hp });
        }
        if (def.hp === 0) events.push({ t: 'ko', member: to });
        continue;
      }
      const att = team[who]!;
      if (att.hp <= 0 || boss.hp <= 0) continue;
      const move = chooseMove(att, boss, weather);
      events.push({ t: 'move', from: who, move: move.slug });
      if (rng() * 100 >= move.accuracy) {
        att.acted = true;
        events.push({ t: 'miss', from: who });
        continue;
      }
      const { dmg, eff, crit } = rollDamage(att, boss, move, rng, weather);
      att.acted = true;
      const dealt = Math.min(dmg, boss.hp);
      boss.hp -= dealt;
      byMember[who]! += dealt;
      events.push({ t: 'hit', from: who, to: 'boss', dmg: dealt, hp: boss.hp, eff, crit });
      // Vampirisme: the attacker heals part of the damage it dealt
      if (att.mods.lifesteal && dealt > 0 && att.hp < att.stats.hp) {
        const amount = Math.min(att.stats.hp - att.hp, Math.max(1, Math.floor(dealt * att.mods.lifesteal)));
        att.hp += amount;
        events.push({ t: 'heal', member: who, amount, hp: att.hp });
      }
    }
    // End of turn: sandstorm / hail hurt the members that are not immune
    if (weather === 'sand' || weather === 'hail') {
      const immune: TypeSlug[] = weather === 'sand' ? ['rock', 'ground', 'steel'] : ['ice'];
      team.forEach((f, i) => {
        if (f.hp <= 0 || f.mods.weatherImmune || f.types.some((t) => immune.includes(t))) return;
        const dmg = Math.max(1, Math.floor(f.stats.hp / 16));
        f.hp = Math.max(0, f.hp - dmg);
        events.push({ t: 'residual', member: i, dmg, hp: f.hp });
        if (f.hp === 0) events.push({ t: 'ko', member: i });
      });
    }
    // End of turn: regeneration
    team.forEach((f, i) => {
      if (f.hp > 0 && f.mods.regen && f.hp < f.stats.hp) {
        const amount = Math.min(f.stats.hp - f.hp, Math.max(1, Math.floor(f.stats.hp * f.mods.regen)));
        f.hp += amount;
        events.push({ t: 'heal', member: i, amount, hp: f.hp });
      }
    });
  }
  return {
    events,
    damage: bossMax - boss.hp,
    byMember,
    bossMax,
    hp: { max: team.map((f) => f.stats.hp), left: team.map((f) => f.hp) },
  };
}

/**
 * How hard the Pokémon of a crystal is, as a multiplier of its rewards: a weak one (low stats: easy to hurt) pays less
 * than a solid one. Based on its base-stat total.
 */
export function crystalDifficulty(speciesId: number): number {
  const { reference, power, min, max } = RAID.crystals.difficulty;
  const raw = (getSpecies(speciesId).bst / reference) ** power;
  return Math.round(Math.min(max, Math.max(min, raw)) * 100) / 100;
}

/** What a typical team does to a boss (average of `runs` fights with fixed seeds, so it is always the same number) */
function referenceDamage(
  speciesId: number,
  team: BattleMon[] = RAID.tierScale.team.map((id) => ({
    speciesId: id,
    level: RAID.tierScale.level,
    stars: RAID.tierScale.stars,
  })),
  boost: number = RAID.boss.boost,
): number {
  const c = RAID.tierScale;
  const boss: BattleMon = { speciesId, level: RAID.boss.level, stars: RAID.boss.stars, boost };
  let sum = 0;
  for (let k = 1; k <= c.runs; k++) sum += simulateRaid(team, boss, k * 7919, RAID.turns, RAID.bossHp).damage;
  return sum / c.runs;
}
const scaleCache = new Map<number, number>();
let anchor = 0;

/**
 * The factor of the tier thresholds for a boss: what the reference team does to it, divided by what it does on average
 * to the bosses of the daily rotation (kept between `min` and `max`). Computed once per boss, then remembered.
 */
export function raidTierScale(speciesId: number, overrides?: Record<string, number>): number {
  // An admin can set the factor of a boss by hand
  const set = overrides?.[String(speciesId)];
  if (set !== undefined && Number.isFinite(set) && set > 0) return set;
  const known = scaleCache.get(speciesId);
  if (known !== undefined) return known;
  if (!anchor) anchor = RAID.beasts.reduce((s, b) => s + referenceDamage(b), 0) / RAID.beasts.length;
  const { min, max } = RAID.tierScale;
  const scale = Math.round(Math.min(max, Math.max(min, referenceDamage(speciesId) / anchor)) * 100) / 100;
  scaleCache.set(speciesId, scale);
  return scale;
}

/** A threshold (% of the boss's HP) for a boss of the given scale; the first tier (0 %) always stays 0 */
export const scaledPct = (pct: number, scale: number) => (pct <= 0 ? 0 : Math.round(pct * scale * 10) / 10);

/** The tiers of the given boss */
export function tiersFor(
  speciesId: number,
  tiers: RaidTier[],
  overrides?: Record<string, number>,
): RaidTier[] {
  const scale = raidTierScale(speciesId, overrides);
  return tiers.map((t) => ({ ...t, pct: scaledPct(t.pct, scale) }));
}

/** One damage tier of the Raid, with everything it gives (the admin can change all of it live) */
export interface RaidTier {
  /** % of the boss's HP to reach it */
  pct: number;
  label: string;
  /** The daily Raid pays these to every member of the party… */
  pokedollars: number;
  balls: { great?: number; ultra?: number; master?: number };
  /** …with this chance (0..1) of a form item */
  drop: number;
  /** A World crystal pays these (before the adaptation to its Pokémon) */
  crystalPokedollars: number;
  crystalBaies: number;
  /** Weekly ranking points */
  points: number;
}
export interface RaidTuning {
  tiers: RaidTier[];
  attemptsPerDay: number;
  /** By hand, the factor of the tier thresholds of a boss (species id → factor); a boss that is not here uses the automatic one */
  scaleOverrides?: Record<string, number>;
}
/** What the game starts with; the admin panel can override it without a release */
export const RAID_TUNING_DEFAULT: RaidTuning = {
  tiers: RAID.tiers.map((t, i) => ({
    pct: t.pct,
    label: t.label,
    pokedollars: t.pokedollars,
    balls: { ...t.balls },
    drop: t.drop,
    crystalPokedollars: RAID.crystals.rewards[i]?.pokedollars ?? 0,
    crystalBaies: RAID.crystals.rewards[i]?.baies ?? 0,
    points: RAID.weeklyPoints[i] ?? 0,
  })),
  attemptsPerDay: RAID.attemptsPerDay,
};

/** Highest tier reached by `pct` % of the boss's HP removed */
export function raidTierOf(pct: number, tiers: RaidTier[] = RAID_TUNING_DEFAULT.tiers): number {
  let t = 0;
  tiers.forEach((x, i) => {
    if (pct >= x.pct) t = i;
  });
  return t;
}

/** A crystal's reward for a damage tier, adapted to its Pokémon (rounded to the nearest 10) */
export function crystalReward(
  speciesId: number,
  tier: number,
  tiers: RaidTier[] = RAID_TUNING_DEFAULT.tiers,
): { pokedollars: number; baies: number } {
  const base = tiers[tier]!;
  const k = crystalDifficulty(speciesId);
  const round = (n: number) => Math.round((n * k) / 10) * 10;
  return { pokedollars: round(base.crystalPokedollars), baies: round(base.crystalBaies) };
}

/**
 * What the partner talents of the whole party do to the boss, together: their stat drops and accuracy drops add up (with a
 * limit, so that four Intimidations do not make it harmless).
 */
export function mergeFoeMods(list: SideMods[]): SideMods {
  const out = emptyMods();
  for (const m of list) {
    for (const k of Object.keys(m.stat) as StatKey[]) out.stat[k] = (out.stat[k] ?? 0) + (m.stat[k] ?? 0);
    out.accuracyBonus += m.accuracyBonus;
  }
  for (const k of Object.keys(out.stat) as StatKey[]) out.stat[k] = Math.max(-0.5, out.stat[k] ?? 0);
  out.accuracyBonus = Math.max(-0.4, out.accuracyBonus);
  return out;
}

// ---- The Nightmare Raid -------------------------------------------------------------------------------------------------

/**
 * The Nightmare Raid: the endgame one, for awakened teams. A Legendary Pokémon (its own rotation) with much stronger
 * stats, its own daily attempts, tiers, rewards and board. Meant for awakened Pokémon (advised, not required).
 */
export const NIGHTMARE = {
  beasts: [
    150, 249, 250, 382, 383, 384, 483, 484, 487, 643, 644, 646, 716, 717, 791, 792, 888, 889, 890, 1007, 1008,
  ] as number[],
  /** The team its tiers are measured with: four Legendaries awakened to the maximum */
  reference: { team: [150, 384, 491, 6] as number[], stars: 6, awakening: 5 },
};

export interface NightmareTier {
  pct: number;
  label: string;
  pokedollars: number;
  balls: { great?: number; ultra?: number; master?: number };
  /** Chance (0..1) of a form item */
  drop: number;
  points: number;
}
export interface NightmareTuning {
  /** The boss's stats are multiplied by this (the daily Raid's boss: 0.7) */
  boost: number;
  attemptsPerDay: number;
  /** The awakening rank advised to the players (only a hint: anyone may enter) */
  recommendedAwakening: number;
  tiers: NightmareTier[];
}
/**
 * A team awakened to the maximum does ~30 % on average (Hantise needs good types, Cauchemar a lucky day); an awakening 3
 * team ~18 %. The rewards are a first guess: the admin sets them.
 */
export const NIGHTMARE_TUNING_DEFAULT: NightmareTuning = {
  boost: 2.5,
  attemptsPerDay: 3,
  recommendedAwakening: 3,
  tiers: [
    { pct: 0, label: 'Frisson', pokedollars: 10_000, balls: { ultra: 2 }, drop: 0.01, points: 5 },
    { pct: 8, label: 'Effroi', pokedollars: 30_000, balls: { ultra: 4 }, drop: 0.02, points: 12 },
    { pct: 16, label: 'Terreur', pokedollars: 60_000, balls: { master: 1 }, drop: 0.04, points: 25 },
    { pct: 26, label: 'Épouvante', pokedollars: 120_000, balls: { master: 2 }, drop: 0.07, points: 45 },
    { pct: 38, label: 'Hantise', pokedollars: 220_000, balls: { master: 3 }, drop: 0.1, points: 75 },
    { pct: 52, label: 'Cauchemar', pokedollars: 400_000, balls: { master: 5 }, drop: 0.15, points: 120 },
  ],
};

/** The Nightmare boss of a given Paris day: one after the other */
export function nightmareBeastOf(day: string): number {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  const b = NIGHTMARE.beasts;
  return b[((n % b.length) + b.length) % b.length]!;
}

const nightmareScales = new Map<string, number>();
const nightmareAnchors = new Map<number, number>();
/**
 * Like `raidTierScale`, for the Nightmare: what the reference team (awakened) does to this boss compared with the
 * average of the rotation, so that the same tier means the same effort every day.
 */
export function nightmareTierScale(
  speciesId: number,
  boost: number = NIGHTMARE_TUNING_DEFAULT.boost,
): number {
  const k = `${speciesId}:${boost}`;
  const known = nightmareScales.get(k);
  if (known !== undefined) return known;
  const r = NIGHTMARE.reference;
  const team: BattleMon[] = r.team.map((id) => ({
    speciesId: id,
    level: 100,
    stars: r.stars,
    awakening: r.awakening,
  }));
  let anchor = nightmareAnchors.get(boost);
  if (!anchor) {
    anchor =
      NIGHTMARE.beasts.reduce((s, b) => s + referenceDamage(b, team, boost), 0) / NIGHTMARE.beasts.length;
    nightmareAnchors.set(boost, anchor);
  }
  const { min, max } = RAID.tierScale;
  const scale =
    Math.round(Math.min(max, Math.max(min, referenceDamage(speciesId, team, boost) / anchor)) * 100) / 100;
  nightmareScales.set(k, scale);
  return scale;
}
