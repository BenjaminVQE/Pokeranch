import { mulberry32 } from '../rng';
import { RAID } from '../config/balance';
import { emptyMods, type SideMods } from '../game/talents';
import { getSpecies } from '../data';
import { chooseMove, makeFighter, rollDamage, type BattleMon } from './engine';

export type RaidEvent =
  | { t: 'turn'; n: number }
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
): RaidResult {
  if (!members.length) throw new Error('A Raid needs at least one Pokémon');
  const rng = mulberry32(seed);
  const team = members.map((m, i) => makeFighter(m, mods[i] ?? emptyMods()));
  const boss = makeFighter(bossMon);
  for (const f of team) f.team = team;
  boss.team = [boss];
  // The boss has a fixed, huge HP bar: it is the scale of the score, not something to empty
  boss.hp = bossHp;
  const bossMax = bossHp;
  const events: RaidEvent[] = [];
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
        const move = chooseMove(boss, def);
        events.push({ t: 'move', from: 'boss', move: move.slug });
        if (rng() * 100 >= move.accuracy) {
          events.push({ t: 'miss', from: 'boss' });
          continue;
        }
        const { dmg, eff, crit } = rollDamage(boss, def, move, rng, null);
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
      const move = chooseMove(att, boss);
      events.push({ t: 'move', from: who, move: move.slug });
      if (rng() * 100 >= move.accuracy) {
        att.acted = true;
        events.push({ t: 'miss', from: who });
        continue;
      }
      const { dmg, eff, crit } = rollDamage(att, boss, move, rng, null);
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
  /** Attempts with a drop chance without a drop, after which the next one is a sure drop */
  pity: number;
  attemptsPerDay: number;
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
  pity: RAID.pity,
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
