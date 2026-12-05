import { create } from 'zustand';
import { RARITY_ORDER, type Rarity } from '@pokeranch/shared';

/**
 * Which Ball openings are animated: `none` = all of them, a rarity = only from that rarity up, `shiny` = only the shinies,
 * `all` = none (summary only)
 */
export type SkipBelow = 'none' | Rarity | 'shiny' | 'all';

const KEY = 'pokeranch.skipBelow';
const VALID = new Set<string>(['none', 'all', 'shiny', ...RARITY_ORDER]);

function load(): SkipBelow {
  try {
    const v = localStorage.getItem(KEY);
    return v && VALID.has(v) ? (v as SkipBelow) : 'none';
  } catch {
    return 'none';
  }
}

export const useOpeningPrefs = create<{ skipBelow: SkipBelow; setSkipBelow: (v: SkipBelow) => void }>(
  (set) => ({
    skipBelow: load(),
    setSkipBelow: (skipBelow) => {
      set({ skipBelow });
      try {
        localStorage.setItem(KEY, skipBelow);
      } catch {
        /* storage unavailable: the choice only lasts for this visit */
      }
    },
  }),
);

/** The pulls whose animation is played with this setting (a shiny always is: it is worth seeing) */
export function pullsToAnimate<T extends { rarity: Rarity; shiny: boolean }>(
  pulls: T[],
  skipBelow: SkipBelow,
): T[] {
  if (skipBelow === 'none') return pulls;
  if (skipBelow === 'all') return [];
  if (skipBelow === 'shiny') return pulls.filter((p) => p.shiny);
  const min = RARITY_ORDER.indexOf(skipBelow);
  return pulls.filter((p) => p.shiny || RARITY_ORDER.indexOf(p.rarity) >= min);
}
