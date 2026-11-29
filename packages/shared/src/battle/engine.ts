/**
 * Deterministic auto-battle engine. PURE: no I/O, no Date.now(), no Math.random().
 * Same input (teams + seed + modifiers) => same output. The server computes the result,
 * the client replays the log.
 */
import { BATTLE } from '../config/balance';
import { MOVE_BY_SLUG, getSpecies, typeMultiplier } from '../data';
import { mulberry32 } from '../rng';
import type { BaseStats, MoveData, TypeSlug } from '../types/pokemon';
import { emptyMods, type SideMods, type Status, type Weather } from '../game/talents';
import { SCREEN, SUPPORTS, type SupportId } from '../game/arena-supports';
import { computeStats } from '../game/stats';

export interface BattleMon {
  speciesId: number;
  level: number;
  stars: number;
  /** Awakening rank (0 to 5): a few more % on every stat */
  awakening?: number;
  shiny?: boolean;
  /** Optional extra stat multiplier (tower / late gyms scaling) */
  boost?: number;
  /** Level used for the stats and the damage formula instead of `level` (World fights); `level` stays the displayed one */
  statLevel?: number;
  /** Optional reference to the owner's instance */
  instanceId?: string;
  /** Support technique, used once in place of an attack (PvP Arena only) */
  support?: SupportId | null;
}

export type Side = 0 | 1;
export type ResidualCause = Status | Weather | 'reflect' | 'recoil' | 'seed' | 'rocks';
export type HealCause = 'drain' | 'regen' | 'laststand' | 'seed' | 'recover';

export type BattleEvent =
  | { t: 'weather'; weather: Weather }
  | { t: 'send'; side: Side; slot: number }
  | { t: 'move'; side: Side; move: string }
  | { t: 'miss'; side: Side }
  | { t: 'hit'; side: Side; dmg: number; hp: number; eff: number; crit: boolean }
  /** Fermeté: the Pokémon of `side` holds on with 1 HP */
  | { t: 'endure'; side: Side }
  /** `side` gets a status from the opposing team's talent or support technique (`bad`: Toxik) */
  | { t: 'status'; side: Side; status: Status; bad?: boolean }
  /** The Pokémon of `side` is asleep and cannot move, or wakes up */
  | { t: 'asleep'; side: Side; woke?: boolean }
  /** The Pokémon of `side` uses its support technique (`missed`: it fails) */
  | { t: 'support'; side: Side; support: SupportId; missed?: boolean }
  /** Paralysis: `side` cannot move this turn */
  | { t: 'fullpara'; side: Side }
  /** Residual damage on `side` (poison, burn, sandstorm, hail, Vampigraine, Piège de Roc) */
  | { t: 'residual'; side: Side; cause: ResidualCause; dmg: number; hp: number }
  /** `side` heals: drain after a hit, regeneration, last stand, Vampigraine, Soin */
  | { t: 'heal'; side: Side; cause: HealCause; amount: number; hp: number }
  | { t: 'ko'; side: Side; slot: number }
  | { t: 'end'; winner: Side };

export interface BattleResult {
  winner: Side;
  events: BattleEvent[];
  /** Max HP and remaining HP per mon, per side */
  hp: { max: number[]; left: number[] }[];
  /** Indices of enemies knocked out, per side (side 0 KOs = enemies the player defeated) */
  kos: number[][];
}

export interface Fighter {
  mon: BattleMon;
  types: TypeSlug[];
  stats: BaseStats;
  hp: number;
  moves: MoveData[];
  /** Team modifiers of this fighter's side (partner talent) */
  mods: SideMods;
  status: Status | null;
  /** Fermeté already used */
  endured: boolean;
  /** The Pokémon has attacked since it entered (Entrée fracassante) */
  acted: boolean;
  /** Bouclier d'entrée / Dernier souffle already used */
  shieldUsed: boolean;
  lastStandUsed: boolean;
  /** The whole team of this fighter (to count fallen teammates) */
  team: Fighter[];
  /** The support technique was used */
  supportUsed: boolean;
  /** Toxik: turns spent badly poisoned (0: ordinary poison) */
  toxic: number;
  /** Vampigraine planted on this Pokémon */
  seeded: boolean;
  /** Turns of sleep left */
  sleep: number;
}

export function makeFighter(mon: BattleMon, mods: SideMods = emptyMods()): Fighter {
  const sp = getSpecies(mon.speciesId);
  const stats = computeStats(mon.speciesId, mon.stars, mon.statLevel ?? mon.level, mon.awakening ?? 0);
  if (mon.boost && mon.boost !== 1)
    for (const k of Object.keys(stats) as (keyof BaseStats)[]) stats[k] = Math.floor(stats[k] * mon.boost);
  for (const [k, v] of Object.entries(mods.stat) as [keyof BaseStats, number][])
    stats[k] = Math.max(1, Math.floor(stats[k] * (1 + v)));
  const moves = sp.moves.map((m) => MOVE_BY_SLUG[m]).filter((m): m is MoveData => !!m);
  if (!moves.length) moves.push(MOVE_BY_SLUG['tackle']!);
  return {
    mon,
    types: sp.types,
    stats,
    hp: stats.hp,
    moves,
    mods,
    status: null,
    endured: false,
    acted: false,
    shieldUsed: false,
    lastStandUsed: false,
    team: [],
    supportUsed: false,
    toxic: 0,
    seeded: false,
    sleep: 0,
  };
}

/** Typeless last-resort move (official "Lutte"), used when no move can hurt the target. */
export const STRUGGLE = 'struggle';
const isTypeless = (m: MoveData) => m.slug === STRUGGLE;
/** Lutte has its own (low) power, whatever the data says */
const powerOf = (m: MoveData) => (isTypeless(m) ? BATTLE.struggle.power : m.power);
const BITE_MOVES = new Set(['bite', 'crunch', 'fire-fang', 'ice-fang', 'poison-fang', 'psychic-fangs']);

/** Effectiveness including the defending team's immunities */
function effectiveness(m: MoveData, d: Fighter) {
  if (isTypeless(m)) return 1;
  if (d.mods.immuneTypes.includes(m.type)) return 0;
  return typeMultiplier(m.type, d.types);
}

/** Effectiveness as it applies: Brise Moule-like talents turn resisted hits into neutral ones */
function trueEffectiveness(m: MoveData, a: Fighter, d: Fighter) {
  const e = effectiveness(m, d);
  return a.mods.resistBreak && e > 0 && e < 1 ? 1 : e;
}

/** Every multiplier except the random roll and the critical hit */
function multiplier(a: Fighter, d: Fighter, m: MoveData, weather: Weather | null) {
  if (isTypeless(m)) return 1;
  const eff = trueEffectiveness(m, a, d);
  let x = (a.types.includes(m.type) ? BATTLE.stab : 1) * eff;
  // Attacker's talent
  x *= 1 + (a.mods.typeDamage[m.type] ?? 0);
  if (a.mods.pinch && a.mods.pinch.type === m.type && a.hp <= a.stats.hp / 3) x *= 1 + a.mods.pinch.pct;
  if (a.mods.weakMoveBoost && m.power <= 60) x *= 1 + a.mods.weakMoveBoost;
  if (a.mods.biteBoost && BITE_MOVES.has(m.slug)) x *= 1 + a.mods.biteBoost;
  if (a.mods.execute && d.hp <= d.stats.hp * a.mods.execute.below) x *= 1 + a.mods.execute.pct;
  if (a.mods.opening && !a.acted) x *= 1 + a.mods.opening;
  if (a.mods.revenge) x *= 1 + a.mods.revenge * Math.min(2, a.team.filter((f) => f.hp <= 0).length);
  // Burn halves physical damage (like in the games)
  if (a.status === 'brn' && m.category === 'physical') x *= 0.5;
  // Defender's talent
  x *= 1 - (d.mods.resist[m.type] ?? 0);
  if (eff > 1) x *= 1 - d.mods.superEffectiveReduction;
  if (d.hp === d.stats.hp) x *= 1 - d.mods.fullHpReduction;
  if (d.mods.shield && !d.shieldUsed) x *= 1 - d.mods.shield;
  // Weather
  if (weather === 'sun') x *= m.type === 'fire' ? 1.5 : m.type === 'water' ? 0.5 : 1;
  if (weather === 'rain') x *= m.type === 'water' ? 1.5 : m.type === 'fire' ? 0.5 : 1;
  return x;
}

function expectedDamage(a: Fighter, d: Fighter, m: MoveData, weather: Weather | null) {
  const atk = m.category === 'physical' ? a.stats.atk : a.stats.spa;
  const def = m.category === 'physical' ? d.stats.def : d.stats.spd;
  return ((powerOf(m) * atk) / Math.max(1, def)) * multiplier(a, d, m, weather) * (m.accuracy / 100);
}

/** AI: picks the move with the best expected damage (first one on ties, deterministic). */
export function chooseMove(a: Fighter, d: Fighter, weather: Weather | null = null): MoveData {
  let best = a.moves[0]!;
  let bestScore = -1;
  for (const m of a.moves) {
    const s = expectedDamage(a, d, m, weather);
    if (s > bestScore) {
      best = m;
      bestScore = s;
    }
  }
  if (bestScore <= 0 && MOVE_BY_SLUG[STRUGGLE]) return MOVE_BY_SLUG[STRUGGLE];
  return best;
}

export function rollDamage(a: Fighter, d: Fighter, m: MoveData, rng: () => number, weather: Weather | null) {
  const atk = m.category === 'physical' ? a.stats.atk : a.stats.spa;
  const def = m.category === 'physical' ? d.stats.def : d.stats.spd;
  const lvl = a.mon.statLevel ?? a.mon.level;
  const base =
    Math.floor(Math.floor((Math.floor((2 * lvl) / 5 + 2) * powerOf(m) * atk) / Math.max(1, def)) / 50) + 2;
  const eff = trueEffectiveness(m, a, d);
  const crit = rng() < BATTLE.critChance + a.mods.critBonus;
  const roll = 0.85 + rng() * 0.15;
  const critMult = crit ? BATTLE.critMultiplier * (1 + a.mods.critDamage) : 1;
  let dmg = Math.floor(base * multiplier(a, d, m, weather) * critMult * roll);
  if (eff > 0) dmg = Math.max(1, dmg);
  return { dmg, eff, crit };
}

type Screens = Record<'physical' | 'special', number>;

const scaled = (stats: BaseStats, by: Partial<BaseStats>): BaseStats => {
  const out = { ...stats };
  for (const [k, v] of Object.entries(by) as [keyof BaseStats, number][]) out[k] = Math.floor(out[k] * v);
  return out;
};

/** Would the technique do something now? (otherwise the Pokémon attacks and keeps it for later) */
function supportUseful(id: SupportId, a: Fighter, d: Fighter, rocksSet: boolean): boolean {
  const t = SUPPORTS[id];
  if (t.heal) return a.hp <= a.stats.hp * t.heal;
  if (t.rocks) return !rocksSet && d.team.some((f) => f !== d && f.hp > 0);
  if (t.boost || t.screen || t.lower) return true;
  if (t.immune?.some((x) => d.types.includes(x))) return false;
  if (t.type && d.mods.immuneTypes.includes(t.type)) return false;
  return t.seed ? !d.seeded : !d.status && !d.sleep;
}

const WEATHER_IMMUNE: Record<'sand' | 'hail', TypeSlug[]> = {
  sand: ['rock', 'ground', 'steel'],
  hail: ['ice'],
};

/**
 * @param mods team modifiers per side (partner talent), [player, enemy]
 * @param weather weather set by a talent for the whole battle (affects both sides, like in the games)
 */
export function simulateBattle(
  teamA: BattleMon[],
  teamB: BattleMon[],
  seed: number,
  mods: [SideMods, SideMods] = [emptyMods(), emptyMods()],
  weather: Weather | null = null,
): BattleResult {
  if (!teamA.length || !teamB.length) throw new Error('Both teams need at least one Pokémon');
  const rng = mulberry32(seed);
  const sides = [
    teamA.map((m) => makeFighter(m, mods[0])),
    teamB.map((m) => makeFighter(m, mods[1])),
  ] as const;
  for (const team of sides) for (const f of team) f.team = team;
  const active: [number, number] = [0, 0];
  const events: BattleEvent[] = [];
  if (weather) events.push({ t: 'weather', weather });
  // Opponent appears first, like in the games
  events.push({ t: 'send', side: 1, slot: 0 }, { t: 'send', side: 0, slot: 0 });
  const kos: number[][] = [[], []];
  let winner: Side | null = null;
  let actions = 0;

  const alive = (s: Side) => sides[s].some((f) => f.hp > 0);
  /** Piège de Roc laid on a side */
  const rocks: [boolean, boolean] = [false, false];
  /** Turns of screen left on each side */
  const screens: [Screens, Screens] = [
    { physical: 0, special: 0 },
    { physical: 0, special: 0 },
  ];

  const useSupport = (side: Side, id: SupportId, att: Fighter, def: Fighter) => {
    const foe = (1 - side) as Side;
    const t = SUPPORTS[id];
    att.supportUsed = true;
    if (t.accuracy !== undefined && rng() * 100 >= t.accuracy) {
      events.push({ t: 'support', side, support: id, missed: true });
      return;
    }
    events.push({ t: 'support', side, support: id });
    if (t.status) {
      def.status = t.status;
      if (t.status === 'psn') def.toxic = 1;
      events.push({ t: 'status', side: foe, status: t.status, ...(t.status === 'psn' ? { bad: true } : {}) });
    }
    if (t.sleep) def.sleep = 1 + Math.floor(rng() * 3);
    if (t.seed) def.seeded = true;
    if (t.rocks) rocks[foe] = true;
    if (t.boost) att.stats = scaled(att.stats, t.boost);
    if (t.lower) def.stats = scaled(def.stats, t.lower);
    if (t.screen) screens[side][t.screen] = SCREEN.turns;
    if (t.heal) {
      const amount = Math.min(att.stats.hp - att.hp, Math.floor(att.stats.hp * t.heal));
      att.hp += amount;
      events.push({ t: 'heal', side, cause: 'recover', amount, hp: att.hp });
    }
  };

  /** Piège de Roc hurts the Pokémon that comes in. Returns the damage dealt. */
  const enter = (side: Side) => {
    const f = sides[side][active[side]]!;
    if (!rocks[side]) return;
    const dmg = Math.min(f.hp, Math.floor((f.stats.hp / 8) * typeMultiplier('rock', f.types)));
    if (dmg <= 0) return;
    f.hp -= dmg;
    events.push({ t: 'residual', side, cause: 'rocks', dmg, hp: f.hp });
  };

  /** Handles a KO on `side`. Returns true when the battle is over. */
  const knockOut = (side: Side): boolean => {
    events.push({ t: 'ko', side, slot: active[side] });
    kos[1 - side]!.push(active[side]);
    if (!alive(side)) {
      winner = (1 - side) as Side;
      return true;
    }
    active[side]++;
    events.push({ t: 'send', side, slot: active[side] });
    enter(side);
    // (knocked out by the rocks on the way in: the next one comes)
    return sides[side][active[side]]!.hp <= 0 ? knockOut(side) : false;
  };

  turns: while (winner === null) {
    const f0 = sides[0][active[0]]!;
    const f1 = sides[1][active[1]]!;
    // Paralysis halves speed (like in the games)
    const spe = (f: Fighter) => (f.status === 'par' ? f.stats.spe / 2 : f.stats.spe);
    const first: Side = spe(f0) > spe(f1) ? 0 : spe(f1) > spe(f0) ? 1 : rng() < 0.5 ? 0 : 1;
    for (const side of [first, (1 - first) as Side]) {
      const foe = (1 - side) as Side;
      const att = sides[side][active[side]]!;
      const def = sides[foe][active[foe]]!;
      if (att.hp <= 0 || def.hp <= 0) continue;
      actions++;
      if (att.sleep > 0) {
        att.sleep--;
        events.push({ t: 'asleep', side });
        if (!att.sleep) events.push({ t: 'asleep', side, woke: true });
        continue;
      }
      if (att.status === 'par' && rng() < 0.25) {
        events.push({ t: 'fullpara', side });
        continue;
      }
      const support = att.mon.support;
      if (support && !att.supportUsed && supportUseful(support, att, def, rocks[foe])) {
        useSupport(side, support, att, def);
        continue;
      }
      const move = chooseMove(att, def, weather);
      events.push({ t: 'move', side, move: move.slug });
      // Accuracy: attacker's bonus, defender's evasion (enemy side's accuracyBonus holds the malus)
      if (rng() * 100 >= move.accuracy * (1 + att.mods.accuracyBonus)) {
        events.push({ t: 'miss', side });
        att.acted = true;
        continue;
      }
      const roll = rollDamage(att, def, move, rng, weather);
      const { eff, crit } = roll;
      // Protection / Mur Lumière of the side that is hit
      const screened = screens[foe][move.category] > 0 && roll.dmg > 0;
      const dmg = screened ? Math.max(1, Math.floor(roll.dmg * SCREEN.factor)) : roll.dmg;
      att.acted = true;
      let left = Math.max(0, def.hp - dmg);
      // Fermeté: a full-HP Pokémon survives a lethal hit with 1 HP (once)
      const endure = left === 0 && def.mods.sturdy && def.hp === def.stats.hp && !def.endured;
      if (endure) {
        left = 1;
        def.endured = true;
      }
      def.hp = left;
      if (def.mods.shield) def.shieldUsed = true;
      events.push({ t: 'hit', side: foe, dmg, hp: def.hp, eff, crit });
      if (endure) events.push({ t: 'endure', side: foe });
      // Vampirisme: the attacker heals part of the damage it dealt
      if (att.mods.lifesteal && dmg > 0 && att.hp < att.stats.hp) {
        const amount = Math.min(att.stats.hp - att.hp, Math.max(1, Math.floor(dmg * att.mods.lifesteal)));
        att.hp += amount;
        events.push({ t: 'heal', side, cause: 'drain', amount, hp: att.hp });
      }
      // Épines: part of a physical hit is returned (never fatal)
      if (def.mods.reflect && move.category === 'physical' && dmg > 0 && att.hp > 1) {
        const back = Math.min(att.hp - 1, Math.max(1, Math.floor(dmg * def.mods.reflect)));
        att.hp -= back;
        events.push({ t: 'residual', side, cause: 'reflect', dmg: back, hp: att.hp });
      }
      // Lutte: the user pays for the last resort with part of its max HP (never lethal, like Épines)
      if (isTypeless(move) && att.hp > 1) {
        const back = Math.min(att.hp - 1, Math.max(1, Math.floor(att.stats.hp * BATTLE.struggle.recoil)));
        att.hp -= back;
        events.push({ t: 'residual', side, cause: 'recoil', dmg: back, hp: att.hp });
      }
      // Dernier souffle: once per Pokémon, heal when falling to 25 % HP or less
      if (def.hp > 0 && def.mods.lastStand && !def.lastStandUsed && def.hp <= def.stats.hp * 0.25) {
        def.lastStandUsed = true;
        const amount = Math.min(def.stats.hp - def.hp, Math.floor(def.stats.hp * def.mods.lastStand));
        def.hp += amount;
        events.push({ t: 'heal', side: foe, cause: 'laststand', amount, hp: def.hp });
      }
      // Contact talents of the defending team (Statik, Corps Ardent, Point Poison…)
      const cs = def.mods.contactStatus;
      if (cs && move.category === 'physical' && !att.status && dmg > 0 && rng() < cs.chance) {
        att.status = cs.status;
        events.push({ t: 'status', side, status: cs.status });
      }
      if (def.hp === 0) {
        if (knockOut(foe)) break turns;
        break; // a fresh Pokémon comes in: start a new turn
      }
    }

    for (const s of screens) {
      if (s.physical > 0) s.physical--;
      if (s.special > 0) s.special--;
    }

    // End of turn: regeneration, then residual damage (status, weather)
    for (const side of [0, 1] as Side[]) {
      const f = sides[side][active[side]]!;
      if (f.hp <= 0) continue;
      if (f.mods.regen && f.hp < f.stats.hp) {
        const amount = Math.min(f.stats.hp - f.hp, Math.max(1, Math.floor(f.stats.hp * f.mods.regen)));
        f.hp += amount;
        events.push({ t: 'heal', side, cause: 'regen', amount, hp: f.hp });
      }
      const hits: [ResidualCause, number][] = [];
      if (f.status === 'psn') hits.push(['psn', f.toxic ? Math.min(15, f.toxic++) / 16 : 1 / 8]);
      if (f.status === 'brn') hits.push(['brn', 1 / 16]);
      if (
        (weather === 'sand' || weather === 'hail') &&
        !f.types.some((t) => WEATHER_IMMUNE[weather].includes(t)) &&
        !f.mods.weatherImmune
      )
        hits.push([weather, 1 / 16]);
      if (f.seeded) hits.push(['seed', 1 / 8]);
      for (const [cause, frac] of hits) {
        const dmg = Math.max(1, Math.floor(f.stats.hp * frac));
        const taken = Math.min(f.hp, dmg);
        f.hp = Math.max(0, f.hp - dmg);
        events.push({ t: 'residual', side, cause, dmg, hp: f.hp });
        // Vampigraine: what is drained goes to the opponent
        if (cause === 'seed') {
          const other = (1 - side) as Side;
          const g = sides[other][active[other]]!;
          const amount = g.hp > 0 ? Math.min(g.stats.hp - g.hp, taken) : 0;
          if (amount > 0) {
            g.hp += amount;
            events.push({ t: 'heal', side: other, cause: 'seed', amount, hp: g.hp });
          }
        }
        if (f.hp === 0) {
          if (knockOut(side)) break turns;
          break;
        }
      }
    }

    if (actions >= BATTLE.maxActions) {
      const pct = (s: Side) => sides[s].reduce((a, f) => a + f.hp / f.stats.hp, 0);
      winner = pct(0) >= pct(1) ? 0 : 1;
    }
  }
  events.push({ t: 'end', winner: winner! });
  return {
    winner: winner!,
    events,
    hp: sides.map((fs) => ({ max: fs.map((f) => f.stats.hp), left: fs.map((f) => f.hp) })),
    kos,
  };
}
