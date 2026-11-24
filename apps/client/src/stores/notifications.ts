import { create } from 'zustand';

export interface Notif {
  id: string;
  kind: 'boss' | 'call' | 'world' | 'info' | 'guild' | 'announce';
  title: string;
  /** Kind of announcement (picks the icon of an `announce` notification) */
  tone?: 'info' | 'event' | 'warning' | 'maintenance';
  text?: string;
  /** Where the bell takes the player when they click it */
  go?: { tab: 'world' | 'guild'; x?: number; y?: number; id?: string };
  at: number;
}

const KEY = 'pokeranch.notifs';
const MAX = 40;

interface Saved {
  list: Notif[];
  /** Ids already pushed (and maybe read): they never come back */
  seen: string[];
}
const load = (): Saved => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    if (s && Array.isArray(s.list) && Array.isArray(s.seen)) return s;
  } catch {
    /* no storage: the list just lives until the page closes */
  }
  return { list: [], seen: [] };
};
const save = (s: Saved) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ list: s.list, seen: s.seen.slice(-200) }));
  } catch {
    /* private window */
  }
};

interface NotifState extends Saved {
  /** Adds a notification once (an id that was already pushed, read or not, is ignored) */
  push: (n: Omit<Notif, 'at'> & { at?: number }) => void;
  /** Marks one as read: it disappears */
  read: (id: string) => void;
  readAll: () => void;
  /** Drops the notifications of these kinds (the player changed kingdom: the boss alerts of the old one no longer concern them) */
  purge: (kinds: Notif['kind'][]) => void;
}

export const useNotifs = create<NotifState>((set, get) => ({
  ...load(),
  push: (n) => {
    if (get().seen.includes(n.id)) return;
    const next = {
      list: [{ ...n, at: n.at ?? Date.now() }, ...get().list].slice(0, MAX),
      seen: [...get().seen, n.id],
    };
    save(next);
    set(next);
  },
  read: (id) => {
    const next = { list: get().list.filter((n) => n.id !== id), seen: get().seen };
    save(next);
    set(next);
  },
  purge: (kinds) => {
    const next = { list: get().list.filter((n) => !kinds.includes(n.kind)), seen: get().seen };
    save(next);
    set(next);
  },
  readAll: () => {
    const next = { list: [], seen: get().seen };
    save(next);
    set(next);
  },
}));
