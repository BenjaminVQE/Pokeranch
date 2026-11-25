import { create } from 'zustand';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface TypeChartState extends Box {
  open: boolean;
  setOpen: (open: boolean) => void;
  setBox: (b: Partial<Box>) => void;
}

const KEY = 'pokeranch.typechart';
const DEFAULT: Box & { open: boolean } = {
  x: Math.max(24, window.innerWidth - 560),
  y: 90,
  w: 520,
  h: 540,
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
    const { x, y, w, h, open } = s;
    localStorage.setItem(KEY, JSON.stringify({ x, y, w, h, open }));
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
  setBox: (b) => {
    set(b);
    save(get());
  },
}));
