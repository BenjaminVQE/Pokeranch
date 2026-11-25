import { PRESENCE_TUNING_DEFAULT, type PresenceTuning } from '@pokeranch/shared';

/**
 * Limits of the auto mode of the tall grass, so that nobody leaves it running all night:
 *  - every `everyMs` the auto mode pauses and asks « Toujours là ? »: it goes on only if the player answers within `answerMs`,
 *    and stops if they do not;
 *  - whatever the answers, a session never lasts more than `maxMs`.
 * The admins set the delays (see `usePresenceTuning`).
 * (In development the values can be shortened to test: localStorage « pokeranch.debug.presence » = "everyMs,answerMs,maxMs".)
 */
let tuning: PresenceTuning = PRESENCE_TUNING_DEFAULT;
export const applyPresenceTuning = (t: PresenceTuning) => {
  tuning = t;
};

export function presenceLimits() {
  if (import.meta.env.DEV) {
    try {
      const raw = localStorage.getItem('pokeranch.debug.presence');
      if (raw) {
        const [everyMs, answerMs, maxMs] = raw.split(',').map(Number);
        if (everyMs && answerMs && maxMs) return { everyMs, answerMs, maxMs };
      }
    } catch {
      /* no storage */
    }
  }
  return {
    everyMs: tuning.everyMinutes * 60_000,
    answerMs: tuning.answerMinutes * 60_000,
    maxMs: tuning.maxMinutes * 60_000,
  };
}
