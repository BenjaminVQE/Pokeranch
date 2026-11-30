import { create } from 'zustand';
import type { BallType } from '@pokeranch/shared';
import type { BattleResponse, Pull } from '../api/types';

export type Tab =
  | 'balls'
  | 'collection'
  | 'grass'
  | 'gyms'
  | 'tower'
  | 'arena'
  | 'raid'
  | 'world'
  | 'guild'
  | 'settings'
  | 'pokedex'
  | 'talents'
  | 'bag'
  | 'mine'
  | 'ranking'
  | 'profile'
  | 'test'
  | 'ornaments'
  | 'titres'
  | 'mentions'
  | 'confidentialite'
  | 'conditions'
  | 'admin';

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error' | 'success';
}

interface UiState {
  /** The patch notes window: opened by itself on a new release ('new'), or by the player ('all') */
  /** A World crystal whose window must open (asked from elsewhere, e.g. the Raid group window) */
  crystalToOpen: string | null;
  setCrystalToOpen: (id: string | null) => void;
  /** A Pokémon whose Pokédex sheet must open (asked from elsewhere, e.g. a Collection card) */
  pokedexTarget: number | null;
  setPokedexTarget: (id: number | null) => void;
  patchNotes: 'new' | 'all' | null;
  setPatchNotes: (m: UiState['patchNotes']) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  /** `always`: the animation is played whatever the player's setting (the starter's first Ball) */
  opening: { ball: BallType; pulls: Pull[]; always?: boolean } | null;
  setOpening: (o: UiState['opening']) => void;
  evolution: { from: number; to: number; shiny: boolean; stars: number } | null;
  setEvolution: (e: UiState['evolution']) => void;
  /** A Raid fight is being replayed (it is not in `battle`: the Raid has its own scene) */
  raidReplay: boolean;
  setRaidReplay: (v: boolean) => void;
  battle: { data: BattleResponse; intro: string; enemyName: string } | null;
  setBattle: (b: UiState['battle']) => void;
  /** Auto mode of the tall grass: fights follow one another like by hand (you watch each one), only while the page is open and in front */
  autoFarm: {
    zoneId: string;
    zoneName: string;
    fights: number;
    wins: number;
    pokedollars: number;
    /** When the session started, and the presence check: when the next one is due and, once asked, since when it waits for an answer */
    startedAt: number;
    checkDueAt: number;
    askedAt: number | null;
  } | null;
  setAutoFarm: (a: UiState['autoFarm']) => void;
  /** The player put the fight window away: the auto mode goes on at the same pace and some pages stay open */
  autoHidden: boolean;
  setAutoHidden: (hidden: boolean) => void;
  /** An Arena fight or its reroll wheel is on screen (nothing pops over it) */
  arenaBusy: boolean;
  setArenaBusy: (busy: boolean) => void;
  /** A new version of the game is available: the function that applies it (reloads the page), or null */
  applyUpdate: (() => void) | null;
  setUpdate: (apply: (() => void) | null) => void;
  /** The game is open in another window (this one is locked until the player takes over) */
  otherWindow: boolean;
  setOtherWindow: (v: boolean) => void;
  /** The auto mode running in ANOTHER window of the game (this one is locked while it does) */
  remoteAuto: (import('../lib/autoChannel').RemoteAuto & { seenAt: number }) | null;
  setRemoteAuto: (a: UiState['remoteAuto']) => void;
  /** Presence check (so that nobody leaves the auto mode running all night): ask « still there? », and the answer */
  autoPresenceAsk: () => void;
  autoPresenceOk: (nextDueAt: number) => void;
  /** What the last auto session did, shown once it is over (until the player closes it) */
  autoSummary: { zoneName: string; fights: number; wins: number; pokedollars: number; reason: string } | null;
  closeAutoSummary: () => void;
  /** Ends the auto mode (the player, a defeat, an error, the page leaving the front…) and prepares its summary */
  stopAutoFarm: (reason: string) => void;
  /** Adds to the counters of the running auto mode */
  autoFarmAdd: (d: { fights?: number; wins?: number; pokedollars?: number }) => void;
  profile: string | null;
  setProfile: (id: string | null) => void;
  achievementQueue: import('@pokeranch/shared').Achievement[];
  pushAchievement: (a: import('@pokeranch/shared').Achievement) => void;
  shiftAchievement: () => void;
  /** Bumped when the server says something happened on the world map (an army arrived, a city was attacked…) */
  worldTick: number;
  /** A World boss just appeared (socket) */
  bossAlert: { id: string; x: number; y: number; endsAt: string; realm?: number } | null;
  setBossAlert: (b: UiState['bossAlert']) => void;
  /** Ask the World page to bring a place into view (and select the camp with this id) */
  focusWorld: { x: number; y: number; id?: string } | null;
  setFocusWorld: (f: UiState['focusWorld']) => void;
  bumpWorld: () => void;
  toasts: Toast[];
  toast: (text: string, kind?: Toast['kind']) => void;
}

/** The pages that stay open while the auto mode runs with its fights hidden: none of them starts a fight */
export const AUTO_TABS: readonly Tab[] = ['grass', 'collection', 'pokedex', 'bag', 'ranking', 'guild'];

let toastId = 0;
export const useUi = create<UiState>((set, get) => ({
  // The old « Combat » page became three entries of the menu
  tab:
    ((location.hash.replace('#/', '') === 'combat' ? 'grass' : location.hash.replace('#/', '')) as Tab) ||
    'balls',
  setTab: (tab) => {
    const { autoFarm, tab: current, toast } = get();
    if (autoFarm && !AUTO_TABS.includes(tab)) {
      toast('Indisponible pendant l’auto : arrête-le pour y aller.', 'info');
      location.hash = `/${current}`; // (the browser's back button changed the address already)
      return;
    }
    location.hash = `/${tab}`;
    set({ tab });
  },
  opening: null,
  setOpening: (opening) => set({ opening }),
  raidReplay: false,
  setRaidReplay: (raidReplay) => set({ raidReplay }),
  evolution: null,
  setEvolution: (evolution) => set({ evolution }),
  battle: null,
  setBattle: (battle) => set({ battle }),
  autoFarm: null,
  setAutoFarm: (autoFarm) => set({ autoFarm, autoHidden: false }),
  autoHidden: false,
  setAutoHidden: (autoHidden) => set({ autoHidden }),
  arenaBusy: false,
  setArenaBusy: (arenaBusy) => set({ arenaBusy }),
  crystalToOpen: null,
  setCrystalToOpen: (crystalToOpen) => set({ crystalToOpen }),
  pokedexTarget: null,
  setPokedexTarget: (pokedexTarget) => set({ pokedexTarget }),
  patchNotes: null,
  setPatchNotes: (patchNotes) => set({ patchNotes }),
  applyUpdate: null,
  setUpdate: (applyUpdate) => set({ applyUpdate }),
  otherWindow: false,
  setOtherWindow: (otherWindow) => set({ otherWindow }),
  remoteAuto: null,
  setRemoteAuto: (remoteAuto) => set({ remoteAuto }),
  autoPresenceAsk: () => set((s) => (s.autoFarm ? { autoFarm: { ...s.autoFarm, askedAt: Date.now() } } : s)),
  autoPresenceOk: (nextDueAt) =>
    set((s) => (s.autoFarm ? { autoFarm: { ...s.autoFarm, askedAt: null, checkDueAt: nextDueAt } } : s)),
  autoSummary: null,
  closeAutoSummary: () => set({ autoSummary: null }),
  stopAutoFarm: (reason) =>
    set((s) =>
      s.autoFarm
        ? {
            autoFarm: null,
            autoHidden: false,
            autoSummary:
              s.autoFarm.fights > 0
                ? {
                    zoneName: s.autoFarm.zoneName,
                    fights: s.autoFarm.fights,
                    wins: s.autoFarm.wins,
                    pokedollars: s.autoFarm.pokedollars,
                    reason,
                  }
                : null,
          }
        : s,
    ),
  autoFarmAdd: (d) =>
    set((s) =>
      s.autoFarm
        ? {
            autoFarm: {
              ...s.autoFarm,
              fights: s.autoFarm.fights + (d.fights ?? 0),
              wins: s.autoFarm.wins + (d.wins ?? 0),
              pokedollars: s.autoFarm.pokedollars + (d.pokedollars ?? 0),
            },
          }
        : s,
    ),
  profile: null,
  setProfile: (profile) => set({ profile }),
  achievementQueue: [],
  pushAchievement: (a) => set((s) => ({ achievementQueue: [...s.achievementQueue, a] })),
  shiftAchievement: () => set((s) => ({ achievementQueue: s.achievementQueue.slice(1) })),
  worldTick: 0,
  bossAlert: null,
  setBossAlert: (bossAlert) => set({ bossAlert }),
  focusWorld: null,
  setFocusWorld: (focusWorld) => set({ focusWorld }),
  bumpWorld: () => set((s) => ({ worldTick: s.worldTick + 1 })),
  toasts: [],
  toast: (text, kind = 'info') => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts, { id, text, kind }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3500);
  },
}));
