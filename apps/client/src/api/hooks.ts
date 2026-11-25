import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  AWAKENING_TUNING_DEFAULT,
  applyAwakeningLive,
  GAME_MODE_BY_TAB,
  type PresenceTuning,
  ballPricesOf,
  type Announcement,
  type AwakeningTuning,
  type BallType,
} from '@pokeranch/shared';
import { api } from './client';
import { applyPresenceTuning } from '../lib/autoPresence';
import type { RaidDockState } from './types';
import { useUi } from '../stores/ui';
import type { Instance, Me, PlayerState, Pokedex } from './types';

export const useMe = () =>
  useQuery({ queryKey: ['me'], queryFn: () => api.get<{ user: Me | null }>('/api/auth/me') });
/** True while a fight is on screen (animation, then recap): its winnings must not show before it is over */
const fightOnScreen = () => useUi.getState().battle !== null;
export const usePlayer = () =>
  useQuery({
    queryKey: ['player'],
    queryFn: () => api.get<PlayerState>('/api/player/state'),
    // Coming back to the window (or the network) during a fight must not reload the balance: the server already holds the
    // winnings, they appear with the recap
    refetchOnWindowFocus: () => !fightOnScreen(),
    refetchOnReconnect: () => !fightOnScreen(),
  });
/** The modes an admin switched off (refreshed now and then: a mode comes back without a reload) */
export const useModes = () =>
  useQuery({
    queryKey: ['modes'],
    queryFn: () => api.get<{ disabled: string[] }>('/api/modes'),
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
/** What the Balls cost now (an admin can change it live), falling back to the game's default until it is loaded */
export function useBallPrices(): Record<BallType, number | null> {
  const { data } = useQuery({
    queryKey: ['ball-prices'],
    queryFn: () => api.get<{ prices: Record<BallType, number | null> }>('/api/shop/prices'),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  return data?.prices ?? ballPricesOf();
}
/** What each awakening rank costs (gauge in XP, Baies): the admins can change it */
export function useAwakeningTuning(): AwakeningTuning {
  const { data } = useQuery({
    queryKey: ['awakening-tuning'],
    queryFn: () => api.get<{ tuning: AwakeningTuning }>('/api/collection/awakening'),
    staleTime: 60_000,
    refetchInterval: 120_000,
  });
  const tuning = data?.tuning ?? AWAKENING_TUNING_DEFAULT;
  // The power / stats computed on this side read the same live values as the server (bonus per rank, stars needed)
  applyAwakeningLive(tuning);
  return tuning;
}
/** The delays of the auto mode's presence check, as the admins set them */
export function usePresenceTuning(enabled: boolean) {
  const { data } = useQuery({
    queryKey: ['presence-tuning'],
    queryFn: () => api.get<{ tuning: PresenceTuning }>('/api/presence'),
    enabled,
    staleTime: 60_000,
    refetchInterval: 120_000,
  });
  if (data) applyPresenceTuning(data.tuning);
}
/** The pop-up announcements of the admins that are live now */
export const useAnnouncements = (enabled: boolean) =>
  useQuery({
    queryKey: ['announcements'],
    queryFn: () => api.get<{ items: Announcement[] }>('/api/announcements'),
    enabled,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
/** Is the mode of this tab switched off? (admins can still use it) */
export function useModeOff(tab: string): boolean {
  const { data } = useModes();
  const { data: me } = useMe();
  const mode = GAME_MODE_BY_TAB[tab];
  return !!mode && !!data?.disabled.includes(mode) && !me?.user?.isAdmin;
}
/** Is this mode switched off for the player? (admins can still use it) */
export function useModeDisabled(mode: string): boolean {
  const { data } = useModes();
  const { data: me } = useMe();
  return !!data?.disabled.includes(mode) && !me?.user?.isAdmin;
}
export const useCollection = () =>
  useQuery({ queryKey: ['collection'], queryFn: () => api.get<Instance[]>('/api/collection') });
/** The form items (Plates, Orbs, Mega Stones) the player owns */
export const useFormItems = () =>
  useQuery({
    queryKey: ['form-items'],
    queryFn: () => api.get<{ items: { slug: string; quantity: number }[] }>('/api/collection/form-items'),
  });

export const usePokedex = () =>
  useQuery({ queryKey: ['pokedex'], queryFn: () => api.get<Pokedex>('/api/pokedex') });

export function usePatchPlayer() {
  const qc = useQueryClient();
  // (a stable function: it can sit in the dependencies of an effect without running it again at every render)
  return useCallback(
    (patch: Partial<PlayerState>) =>
      qc.setQueryData<PlayerState>(['player'], (old) => (old ? { ...old, ...patch } : old)),
    [qc],
  );
}

export const useWorld = () =>
  useQuery({
    queryKey: ['world'],
    queryFn: () => api.get<import('./types').WorldState>('/api/world'),
    refetchInterval: 15_000,
  });

export const useGuild = () =>
  useQuery({
    queryKey: ['guild'],
    queryFn: () => api.get<import('./types').GuildState>('/api/guild'),
    refetchInterval: 20_000,
  });

export const usePve = () =>
  useQuery({
    queryKey: ['pve'],
    queryFn: () => api.get<import('./types').PveState>('/api/pve/state'),
    refetchInterval: 60_000,
  });

/** My Raid group and the number of open ones, polled on every page (small window and menu badge share it) */
export function useRaidDock(enabled = true) {
  return useQuery({
    queryKey: ['raid-dock'],
    queryFn: () => api.get<RaidDockState>('/api/raid/dock'),
    enabled,
    refetchInterval: 4000,
  });
}
