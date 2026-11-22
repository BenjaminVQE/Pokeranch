import type { BattleEvent } from '@pokeranch/shared';

/**
 * How long BattleScene takes to replay a fight at ×1 (ms): the sum of what it waits for, event by event (see `play` in
 * BattleScene.ts, keep the two together). The auto mode uses it when the tab is hidden, so that a fight there lasts as
 * long as it would have if it had been watched: running in the background is not faster than doing it by hand.
 * (The result is at ×1; at a speed it is divided by that speed, then `SCENE_OVERHEAD_MS` is added.)
 */
/** What a watched fight spends before and around the replay itself (the scene starting, its pictures loading), whatever the speed. Measured. */
export const SCENE_OVERHEAD_MS = 4100;

export function battleDurationMs(events: BattleEvent[], hasPartner: boolean): number {
  let ms = 450 + (hasPartner ? 700 : 0); // the intro line, the partner's talent
  for (const e of events) {
    switch (e.t) {
      case 'send':
        ms += 350 + 500;
        break;
      case 'move':
        ms += 240 + 150; // the attack lunge (120 there and back), then a pause
        break;
      case 'miss':
        ms += 700;
        break;
      case 'hit': {
        ms += 450;
        // one line for a critical hit, one for the effectiveness
        if (e.crit && e.dmg > 0) ms += 650;
        if (e.eff === 0 || e.eff >= 2 || e.eff < 1) ms += 650;
        break;
      }
      case 'ko':
        ms += 450 + 400;
        break;
      case 'weather':
        ms += 1100;
        break;
      case 'endure':
      case 'status':
      case 'fullpara':
        ms += 800;
        break;
      case 'residual':
        ms += 700;
        break;
      case 'heal':
        ms += 650;
        break;
      case 'end':
        ms += 1200;
        break;
    }
  }
  return ms;
}
