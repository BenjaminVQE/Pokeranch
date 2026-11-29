import type { BattleEvent } from '@pokeranch/shared';

/**
 * How long BattleScene takes to replay a fight at ×1 (ms): the sum of what it waits for, event by event (see `play` in
 * BattleScene.ts, keep the two together). The auto mode uses it for the fights nobody draws (window put away, hidden
 * tab), so that they last as long as watched ones: this duration divided by the speed, plus the scene's overhead.
 */
/** What a watched fight spends around the replay itself (scene starting, pictures loading, frame rounding), whatever the
 * speed. It depends on the machine: this is only the value used until a watched fight has been timed. */
export const SCENE_OVERHEAD_MS = 800;
/** A timing above this is not the machine being slow (the computer slept, the page froze…) */
export const SCENE_OVERHEAD_MAX_MS = 4000;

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
      case 'asleep':
        ms += 700;
        break;
      case 'support':
        ms += 900;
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
