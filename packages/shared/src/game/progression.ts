import {
  AWAKENING_TUNING_DEFAULT,
  BATTLE,
  canAwaken,
  xpToNext,
  type AwakeningTuning,
} from '../config/balance';

/**
 * Applies XP to a Pokémon, returns its new level / xp (xp = progress inside the current level).
 * At the maximum level the XP fills the awakening gauge instead (only for a 6-star Pokémon that can still awaken: `awake`),
 * which stops when it is full: the player then chooses to awaken it.
 */
export function applyXp(
  level: number,
  xp: number,
  gained: number,
  awake?: { stars: number; rank: number; tuning?: AwakeningTuning },
) {
  let l = level;
  let x = xp + gained;
  while (l < BATTLE.maxLevel && x >= xpToNext(l)) {
    x -= xpToNext(l);
    l++;
  }
  if (l >= BATTLE.maxLevel) {
    if (awake && canAwaken(l, awake.stars, awake.rank)) {
      const need = (awake.tuning ?? AWAKENING_TUNING_DEFAULT).xp[awake.rank] ?? 0;
      x = Math.min(x, need);
    } else x = 0;
  }
  return { level: l, xp: x };
}
