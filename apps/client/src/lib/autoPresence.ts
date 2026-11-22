/**
 * Limits of the auto mode of the tall grass, so that nobody leaves it running all night:
 *  - every `everyMs` the auto mode pauses and asks « Toujours là ? »: it goes on only if the player answers within `answerMs`,
 *    and stops if they do not;
 *  - whatever the answers, a session never lasts more than `maxMs`.
 * (In development the values can be shortened to test: localStorage « pokeranch.debug.presence » = "everyMs,answerMs,maxMs".)
 */
const DEFAULT = { everyMs: 30 * 60_000, answerMs: 2 * 60_000, maxMs: 2 * 3_600_000 };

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
  return DEFAULT;
}
