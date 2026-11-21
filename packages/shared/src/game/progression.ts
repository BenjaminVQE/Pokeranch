import { BATTLE, xpToNext } from '../config/balance';

/** Applies XP to a Pokémon, returns its new level / xp (xp = progress inside the current level). */
export function applyXp(level: number, xp: number, gained: number) {
  let l = level;
  let x = xp + gained;
  while (l < BATTLE.maxLevel && x >= xpToNext(l)) {
    x -= xpToNext(l);
    l++;
  }
  if (l >= BATTLE.maxLevel) x = 0;
  return { level: l, xp: x };
}
