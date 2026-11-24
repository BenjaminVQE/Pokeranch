import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { GAME_MODE_BY_TAB, ballPricesOf, type Announcement, type BallType } from '@pokeranch/shared';
import { api } from './client';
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
