import { mulberry32 } from '../rng';
import { RAID } from '../config/balance';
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
): RaidResult {
  if (!members.length) throw new Error('A Raid needs at least one Pokémon');
  const rng = mulberry32(seed);
  const team = members.map((m) => makeFighter(m));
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
        def.hp = Math.max(0, def.hp - dmg);
        events.push({ t: 'hit', from: 'boss', to, dmg, hp: def.hp, eff, crit });
        if (def.hp === 0) events.push({ t: 'ko', member: to });
        continue;
      }
      const att = team[who]!;
      if (att.hp <= 0 || boss.hp <= 0) continue;
      const move = chooseMove(att, boss);
      events.push({ t: 'move', from: who, move: move.slug });
      if (rng() * 100 >= move.accuracy) {
        events.push({ t: 'miss', from: who });
        continue;
      }
      const { dmg, eff, crit } = rollDamage(att, boss, move, rng, null);
      const dealt = Math.min(dmg, boss.hp);
      boss.hp -= dealt;
      byMember[who]! += dealt;
      events.push({ t: 'hit', from: who, to: 'boss', dmg: dealt, hp: boss.hp, eff, crit });
    }
  }
  return {
    events,
    damage: bossMax - boss.hp,
    byMember,
    bossMax,
    hp: { max: team.map((f) => f.stats.hp), left: team.map((f) => f.hp) },
  };
}
