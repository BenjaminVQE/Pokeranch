import { create } from 'zustand';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface TypeChartState extends Box {
  open: boolean;
  /** Pinned: follows the player on every page. Unpinned: only shown in the Pokémon section. */
  pinned: boolean;
  setOpen: (open: boolean) => void;
  setPinned: (pinned: boolean) => void;
  setBox: (b: Partial<Box>) => void;
}

const KEY = 'pokeranch.typechart';
const DEFAULT: Box & { pinned: boolean; open: boolean } = {
  x: Math.max(24, window.innerWidth - 560),
  y: 90,
  w: 520,
  h: 540,
  pinned: false,
  open: false,
};

function load(): typeof DEFAULT {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<typeof DEFAULT> | null;
    return { ...DEFAULT, ...(v ?? {}) };
  } catch {
    return DEFAULT;
  }
}
const save = (s: TypeChartState) => {
  try {
    const { x, y, w, h, pinned, open } = s;
    localStorage.setItem(KEY, JSON.stringify({ x, y, w, h, pinned, open }));
  } catch {
    /* storage unavailable: the chart just does not remember its place */
  }
};

export const useTypeChart = create<TypeChartState>((set, get) => ({
  ...load(),
  setOpen: (open) => {
    set({ open });
    save(get());
  },
  setPinned: (pinned) => {
    set({ pinned });
    save(get());
  },
  setBox: (b) => {
    set(b);
    save(get());
  },
}));
