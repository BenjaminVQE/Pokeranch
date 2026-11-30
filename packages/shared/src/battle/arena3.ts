/**
 * The PvP Arena fight: three against three on the field, played turn by turn. The attacker chooses what each of their
 * Pokémon does; the defender's are played by the computer. Pure and deterministic: the state is plain data (it is saved
 * between two turns) and the randomness of a turn comes from the fight's seed and the turn number.
 * Damage is the one of the other modes (see engine.ts).
 */
import { MOVE_BY_SLUG, getSpecies, typeMultiplier } from '../data';
import { damageAttack, isSupport, type ArenaAttack } from '../game/arena-attacks';
import { PVP } from '../game/arena';
import { SCREEN, SUPPORTS, type SupportId } from '../game/arena-supports';
import { emptyMods, type SideMods, type Status, type Weather } from '../game/talents';
import { mulberry32 } from '../rng';
import type { BaseStats, TypeSlug } from '../types/pokemon';
import {
  chooseMove,
  makeFighter,
  rollDamage,
  STRUGGLE,
  type BattleMon,
  type Fighter,
  type Side,
} from './engine';

/** What is left of the damage of an attack that hits every opponent */
const SPREAD = 0.75;
/** A fight that goes on is decided on what is left of each team */
export const ARENA_MAX_TURNS = 40;

export interface ArenaUnit {
  speciesId: number;
  shiny: boolean;
  instanceId?: string;
  /** Its attacks (damaging ones and status ones) */
  attacks: string[];
  hp: number;
  maxHp: number;
  stats: BaseStats;
  status: Status | null;
  /** Toxik: turns spent badly poisoned (0: ordinary poison) */
  toxic: number;
  sleep: number;
  /** Vampigraine: which opponent gets what is drained */
  seededBy: number | null;
  resting: boolean;
  /** Status attacks already used (each works once) */
  used: string[];
  endured: boolean;
  acted: boolean;
  shieldUsed: boolean;
  lastStandUsed: boolean;
}

export interface ArenaState3 {
  seed: number;
  turn: number;
  /** [attacker, defender] */
  teams: [ArenaUnit[], ArenaUnit[]];
  mods: [SideMods, SideMods];
  weather: Weather | null;
  rocks: [boolean, boolean];
  screens: [Record<'physical' | 'special', number>, Record<'physical' | 'special', number>];
  winner: Side | null;
}

export interface ArenaAction {
  /** Which of the player's three Pokémon */
  from: number;
  attack: string;
  /** Which opponent (ignored by attacks on oneself or on everybody) */
  target: number;
}

/** One line of what happened, with what changes on screen */
export interface ArenaEvent {
  side: Side;
  idx: number;
  text?: string;
  hp?: number;
  badge?: Status | 'sleep' | null;
  /** The Pokémon moves forward (it attacks) */
  act?: boolean;
}

export type ArenaAim = 'foe' | 'foes' | 'self';
/** Who an attack is aimed at */
export function arenaAim(id: string): ArenaAim {
  if (isSupport(id)) {
    const t = SUPPORTS[id];
    return t.heal || t.boost || t.screen || t.rocks ? 'self' : 'foe';
  }
  return damageAttack(id)?.all ? 'foes' : 'foe';
}

/**
 * The opponents a Pokémon can reach from its place (0 left, 1 middle, 2 right; they face each other column by column), as
 * in the games' triple battles: the one in front and its neighbours. When none of them stands any more, the closest one
 * that does.
 */
export function arenaReach(from: number, foes: { hp: number }[]): number[] {
  const standing = foes.map((_, k) => k).filter((k) => foes[k]!.hp > 0);
  const near = standing.filter((k) => Math.abs(k - from) <= 1);
  if (near.length || !standing.length) return near;
  const closest = Math.min(...standing.map((k) => Math.abs(k - from)));
  return standing.filter((k) => Math.abs(k - from) === closest);
}

/** What a Pokémon can choose this turn (a status attack already used is gone) */
export const arenaChoices = (u: ArenaUnit) => {
  const left = u.attacks.filter((id) => !(isSupport(id) && u.used.includes(id)));
  return left.length ? left : ['tackle'];
};
/** Can this Pokémon be given an order? (a sleeping or resting one only waits) */
export const arenaCanAct = (u: ArenaUnit) => u.hp > 0 && !u.resting && u.sleep <= 0;

const name = (u: ArenaUnit) => getSpecies(u.speciesId).name;
const alive = (team: ArenaUnit[]) => team.some((u) => u.hp > 0);
const scaled = (stats: BaseStats, by: Partial<BaseStats>): BaseStats => {
  const out = { ...stats };
  for (const [k, v] of Object.entries(by) as [keyof BaseStats, number][]) out[k] = Math.floor(out[k] * v);
  return out;
};

const asMon = (u: { speciesId: number; shiny: boolean }, level: number): BattleMon => ({
  speciesId: u.speciesId,
  level,
  stars: 1,
  shiny: u.shiny,
});

export interface ArenaEntrant {
  speciesId: number;
  shiny: boolean;
  instanceId?: string;
  attacks: string[];
}

export function createArenaFight(input: {
  teams: [ArenaEntrant[], ArenaEntrant[]];
  mods?: [SideMods, SideMods];
  weather?: Weather | null;
  seed: number;
}): ArenaState3 {
  const mods = input.mods ?? [emptyMods(), emptyMods()];
  const build = (side: Side): ArenaUnit[] =>
    input.teams[side].map((m) => {
      const f = makeFighter(asMon(m, PVP.level), mods[side]);
      return {
        speciesId: m.speciesId,
        shiny: m.shiny,
        instanceId: m.instanceId,
        attacks: m.attacks,
        hp: f.hp,
        maxHp: f.stats.hp,
        stats: f.stats,
        status: null,
        toxic: 0,
        sleep: 0,
        seededBy: null,
        resting: false,
        used: [],
        endured: false,
        acted: false,
        shieldUsed: false,
        lastStandUsed: false,
      };
    });
  return {
    seed: input.seed,
    turn: 1,
    teams: [build(0), build(1)],
    mods,
    weather: input.weather ?? null,
    rocks: [false, false],
    screens: [
      { physical: 0, special: 0 },
      { physical: 0, special: 0 },
    ],
    winner: null,
  };
}

/** The unit as the damage formulas see it */
function fighterOf(state: ArenaState3, side: Side, i: number, move?: ArenaAttack): Fighter {
  const build = (u: ArenaUnit): Fighter => ({
    ...makeFighter(asMon(u, PVP.level), state.mods[side]),
    stats: u.stats,
    hp: u.hp,
    status: u.status,
    endured: u.endured,
    acted: u.acted,
    shieldUsed: u.shieldUsed,
    lastStandUsed: u.lastStandUsed,
  });
  const team = state.teams[side].map(build);
  const f = team[i]!;
  f.team = team;
  if (move) f.moves = [move];
  return f;
}

const moveOf = (id: string): ArenaAttack => damageAttack(id) ?? MOVE_BY_SLUG['tackle']!;

/** What the computer does with a defender: its status attack when it is useful, otherwise its best hit */
function computerAction(state: ArenaState3, side: Side, from: number, rng: () => number): ArenaAction {
  const foe = (1 - side) as Side;
  const me = state.teams[side][from]!;
  const targets = arenaReach(from, state.teams[foe]).map((i) => ({ u: state.teams[foe][i]!, i }));
  const choices = arenaChoices(me);
  for (const id of choices.filter(isSupport)) {
    const t = SUPPORTS[id];
    if (t.heal && me.hp <= me.maxHp / 2) return { from, attack: id, target: from };
    if (t.rocks && !state.rocks[foe]) return { from, attack: id, target: from };
    if (t.screen && !state.screens[side][t.screen]) return { from, attack: id, target: from };
    if (t.boost && me.hp > me.maxHp * 0.6) return { from, attack: id, target: from };
    if (!t.heal && !t.rocks && !t.screen && !t.boost) {
      const open = targets.filter((x) => supportWorks(state, id, me, foe, x.i));
      if (open.length) return { from, attack: id, target: open[Math.floor(rng() * open.length)]!.i };
    }
  }
  const hits = choices.filter((id) => !isSupport(id)).map(moveOf);
  if (!hits.length) hits.push(moveOf('tackle'));
  let best = { score: -1, move: hits[0]!.slug, target: targets[0]!.i };
  for (const { u, i } of targets) {
    const d = fighterOf(state, foe, i);
    const a = fighterOf(state, side, from);
    a.moves = hits;
    const m = chooseMove(a, d, state.weather);
    // Rough worth of the hit: part of the target's health it takes, more when it finishes it
    const dmg = rollDamage(a, d, m, () => 0.5, state.weather).dmg;
    const score = Math.min(1, dmg / Math.max(1, u.hp)) + (dmg >= u.hp ? 1 : 0) + rng() * 0.05;
    if (score > best.score) best = { score, move: m.slug, target: i };
  }
  return { from, attack: best.move, target: best.target };
}

function supportWorks(
  state: ArenaState3,
  id: SupportId,
  user: ArenaUnit,
  foe: Side,
  target: number,
): boolean {
  const t = SUPPORTS[id];
  const d = state.teams[foe][target]!;
  if (t.heal) return user.hp < user.maxHp;
  if (t.rocks) return !state.rocks[foe];
  if (t.boost || t.screen) return true;
  if (t.lower) return true;
  const types: TypeSlug[] = getSpecies(d.speciesId).types;
  if (t.immune?.some((x) => types.includes(x))) return false;
  if (t.type && state.mods[foe].immuneTypes.includes(t.type)) return false;
  return t.seed ? d.seededBy === null : !d.status && !d.sleep;
}

/**
 * Plays one turn: the player's orders, the computer's, everyone in order of Speed, then what happens at the end of a turn.
 * Returns the new state (the one given is not changed) and what to show.
 */
export function playArenaTurn(
  previous: ArenaState3,
  actions: ArenaAction[],
): { state: ArenaState3; events: ArenaEvent[] } {
  const state: ArenaState3 = structuredClone(previous);
  const events: ArenaEvent[] = [];
  if (state.winner !== null) return { state, events };
  const rng = mulberry32((state.seed ^ Math.imul(state.turn, 0x9e3779b1)) >>> 0);
  const unit = (s: Side, i: number) => state.teams[s][i]!;
  const say = (side: Side, idx: number, text: string, extra: Partial<ArenaEvent> = {}) =>
    events.push({ side, idx, text, ...extra });

  const hurt = (side: Side, i: number, amount: number, text: string) => {
    const u = unit(side, i);
    u.hp = Math.max(0, u.hp - amount);
    say(side, i, text, { hp: u.hp });
    if (u.hp === 0) knockOut(side, i);
  };
  const heal = (side: Side, i: number, amount: number, text: string) => {
    const u = unit(side, i);
    const given = Math.min(u.maxHp - u.hp, amount);
    if (given <= 0 || u.hp <= 0) return;
    u.hp += given;
    say(side, i, text, { hp: u.hp });
  };
  const knockOut = (side: Side, i: number) => {
    say(side, i, `${name(unit(side, i))} est K.O. !`, { badge: null });
    if (!alive(state.teams[side]) && state.winner === null) state.winner = (1 - side) as Side;
  };

  // The orders: the player's (one per Pokémon that can act), the computer's for the defender
  const orders: { side: Side; action: ArenaAction }[] = [];
  for (const [i, u] of state.teams[0].entries()) {
    if (u.hp <= 0) continue;
    const asked = actions.find((a) => a.from === i);
    const choices = arenaChoices(u);
    orders.push({
      side: 0,
      action: asked && choices.includes(asked.attack) ? asked : { from: i, attack: choices[0]!, target: 0 },
    });
  }
  for (const [i, u] of state.teams[1].entries())
    if (u.hp > 0) orders.push({ side: 1, action: computerAction(state, 1, i, rng) });
  const speed = (o: { side: Side; action: ArenaAction }) => {
    const u = unit(o.side, o.action.from);
    return u.status === 'par' ? u.stats.spe / 2 : u.stats.spe;
  };
  const order = orders
    .map((o) => ({ o, tie: rng() }))
    .sort((a, b) => speed(b.o) - speed(a.o) || a.tie - b.tie);

  for (const {
    o: { side, action },
  } of order) {
    if (state.winner !== null) break;
    const foe = (1 - side) as Side;
    const i = action.from;
    const att = unit(side, i);
    if (att.hp <= 0) continue;
    if (att.resting) {
      att.resting = false;
      say(side, i, `${name(att)} doit se reposer !`);
      continue;
    }
    if (att.sleep > 0) {
      att.sleep--;
      say(side, i, att.sleep ? `${name(att)} dort…` : `${name(att)} se réveille !`, {
        badge: att.sleep ? 'sleep' : att.status,
      });
      continue;
    }
    if (att.status === 'par' && rng() < 0.25) {
      say(side, i, `${name(att)} est paralysé ! Il ne peut pas attaquer !`);
      continue;
    }
    // The chosen opponent fell meanwhile (or is out of reach): another one it can reach takes the attack
    const standing = state.teams[foe].map((_, k) => k).filter((k) => unit(foe, k).hp > 0);
    const reach = arenaReach(i, state.teams[foe]);
    const target = reach.includes(action.target) ? action.target : reach[0]!;

    if (isSupport(action.attack)) {
      const id = action.attack;
      const t = SUPPORTS[id];
      att.used.push(id);
      say(side, i, `${name(att)} utilise ${t.name} !`, { act: true });
      if (!supportWorks(state, id, att, foe, target)) {
        say(side, i, 'Mais cela échoue…');
        continue;
      }
      if (t.accuracy !== undefined && rng() * 100 >= t.accuracy) {
        say(side, i, 'Mais cela rate !');
        continue;
      }
      const d = unit(foe, target);
      if (t.status) {
        d.status = t.status;
        if (t.status === 'psn') d.toxic = 1;
        const how = { psn: 'gravement empoisonné', par: 'paralysé', brn: 'brûlé' }[t.status];
        say(foe, target, `${name(d)} est ${how} !`, { badge: t.status });
      }
      if (t.sleep) {
        d.sleep = 1 + Math.floor(rng() * 3);
        say(foe, target, `${name(d)} s’endort !`, { badge: 'sleep' });
      }
      if (t.seed) {
        d.seededBy = i;
        say(foe, target, `${name(d)} est infecté par Vampigraine !`);
      }
      if (t.rocks) {
        state.rocks[foe] = true;
        say(side, i, 'Des pierres pointues flottent autour de l’équipe adverse !');
        // In 3 against 3 everybody is already out: they are hurt at once
        for (const k of standing) {
          const u = unit(foe, k);
          const dmg = Math.floor((u.maxHp / 8) * typeMultiplier('rock', getSpecies(u.speciesId).types));
          if (dmg > 0 && u.hp > 0) hurt(foe, k, dmg, `Des pierres pointues blessent ${name(u)} !`);
        }
      }
      if (t.boost) {
        att.stats = scaled(att.stats, t.boost);
        say(side, i, `${name(att)} se renforce !`);
      }
      if (t.lower) {
        d.stats = scaled(d.stats, t.lower);
        say(foe, target, `L’Attaque de ${name(d)} baisse beaucoup !`);
      }
      if (t.screen) {
        state.screens[side][t.screen] = SCREEN.turns;
        say(
          side,
          i,
          `L’équipe est protégée des attaques ${t.screen === 'physical' ? 'physiques' : 'spéciales'} !`,
        );
      }
      if (t.heal) heal(side, i, Math.floor(att.maxHp * t.heal), `${name(att)} se soigne !`);
      continue;
    }

    const move = moveOf(action.attack);
    const targets = move.all ? reach : [target];
    say(side, i, `${name(att)} utilise ${move.name} !`, { act: true });
    let dealt = 0;
    for (const k of targets) {
      const def = unit(foe, k);
      if (def.hp <= 0) continue;
      const a = fighterOf(state, side, i, move);
      const d = fighterOf(state, foe, k);
      if (rng() * 100 >= move.accuracy * (1 + a.mods.accuracyBonus)) {
        say(foe, k, `${name(def)} évite l’attaque !`);
        continue;
      }
      const roll = rollDamage(a, d, move, rng, state.weather);
      let dmg = roll.dmg;
      if (dmg > 0 && move.all) dmg = Math.max(1, Math.floor(dmg * SPREAD));
      if (dmg > 0 && state.screens[foe][move.category] > 0)
        dmg = Math.max(1, Math.floor(dmg * SCREEN.factor));
      if (roll.eff === 0) {
        say(foe, k, `Ça n’affecte pas ${name(def)}…`);
        continue;
      }
      // Fermeté: a full-HP Pokémon survives a lethal hit with 1 HP (once)
      const endure = dmg >= def.hp && d.mods.sturdy && def.hp === def.maxHp && !def.endured;
      if (endure) {
        dmg = def.hp - 1;
        def.endured = true;
      }
      if (d.mods.shield) def.shieldUsed = true;
      dealt += Math.min(dmg, def.hp);
      const notes = [
        roll.crit ? 'Coup critique !' : '',
        roll.eff >= 2 ? 'C’est super efficace !' : roll.eff < 1 ? 'Ce n’est pas très efficace…' : '',
      ]
        .filter(Boolean)
        .join(' ');
      hurt(foe, k, dmg, `${name(def)} perd ${Math.min(dmg, def.hp)} PV. ${notes}`.trim());
      if (endure) say(foe, k, `${name(def)} tient bon grâce à Fermeté !`);
      // Contact talents of the team that is hit (Statik, Corps Ardent, Point Poison…)
      const cs = d.mods.contactStatus;
      if (cs && move.category === 'physical' && !att.status && dmg > 0 && rng() < cs.chance) {
        att.status = cs.status;
        say(side, i, `${name(att)} subit un contrecoup de statut !`, { badge: cs.status });
      }
      if (d.mods.reflect && move.category === 'physical' && dmg > 0 && att.hp > 1)
        hurt(
          side,
          i,
          Math.min(att.hp - 1, Math.max(1, Math.floor(dmg * d.mods.reflect))),
          `${name(att)} est blessé par le contre-coup !`,
        );
      if (def.hp > 0 && d.mods.lastStand && !def.lastStandUsed && def.hp <= def.maxHp * 0.25) {
        def.lastStandUsed = true;
        heal(
          foe,
          k,
          Math.floor(def.maxHp * d.mods.lastStand),
          `${name(def)} puise dans ses dernières forces !`,
        );
      }
    }
    att.acted = true;
    const mods = state.mods[side];
    if (mods.lifesteal && dealt > 0)
      heal(
        side,
        i,
        Math.max(1, Math.floor(dealt * mods.lifesteal)),
        `${name(att)} récupère des PV en frappant !`,
      );
    // The price of the strongest attacks
    if (dealt > 0) {
      const recoil = action.attack === STRUGGLE ? 0.25 : move.recoil;
      if (recoil && att.hp > 1)
        hurt(
          side,
          i,
          Math.min(att.hp - 1, Math.max(1, Math.floor(dealt * recoil))),
          `${name(att)} subit le contrecoup !`,
        );
      if (move.drop) {
        att.stats = scaled(att.stats, move.drop);
        say(side, i, `Les stats de ${name(att)} baissent !`);
      }
      if (move.recharge) att.resting = true;
    }
  }

  // End of the turn: screens wear off, regeneration, poison, burn, Vampigraine, weather
  for (const s of state.screens) {
    if (s.physical > 0) s.physical--;
    if (s.special > 0) s.special--;
  }
  for (const side of [0, 1] as Side[])
    for (const [i, u] of state.teams[side].entries()) {
      if (u.hp <= 0 || state.winner !== null) continue;
      const mods = state.mods[side];
      if (mods.regen)
        heal(side, i, Math.max(1, Math.floor(u.maxHp * mods.regen)), `${name(u)} récupère un peu de PV.`);
      const part = (x: number) => Math.max(1, Math.floor(u.maxHp * x));
      if (u.status === 'psn')
        hurt(side, i, part(u.toxic ? Math.min(15, u.toxic++) / 16 : 1 / 8), `${name(u)} souffre du poison !`);
      if (u.hp > 0 && u.status === 'brn') hurt(side, i, part(1 / 16), `${name(u)} souffre de sa brûlure !`);
      if (u.hp > 0 && u.seededBy !== null) {
        const taken = Math.min(u.hp, part(1 / 8));
        const by = u.seededBy;
        hurt(side, i, taken, `Vampigraine draine ${name(u)} !`);
        const other = (1 - side) as Side;
        heal(other, by, taken, `${name(unit(other, by))} récupère les PV drainés !`);
      }
      const types = getSpecies(u.speciesId).types;
      const immune =
        state.weather === 'sand' ? ['rock', 'ground', 'steel'] : state.weather === 'hail' ? ['ice'] : null;
      if (u.hp > 0 && immune && !mods.weatherImmune && !types.some((t) => immune.includes(t)))
        hurt(
          side,
          i,
          part(1 / 16),
          `${state.weather === 'sand' ? 'La tempête de sable' : 'La grêle'} frappe ${name(u)} !`,
        );
    }

  if (state.winner === null && state.turn >= ARENA_MAX_TURNS) {
    const left = (s: Side) => state.teams[s].reduce((a, u) => a + u.hp / u.maxHp, 0);
    // (the attacker must do better than the defender)
    state.winner = left(0) > left(1) ? 0 : 1;
  }
  state.turn++;
  return { state, events };
}
