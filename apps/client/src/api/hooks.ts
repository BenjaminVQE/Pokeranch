import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import type { Instance, Me, PlayerState, Pokedex } from './types';

export const useMe = () =>
  useQuery({ queryKey: ['me'], queryFn: () => api.get<{ user: Me | null }>('/api/auth/me') });
export const usePlayer = () =>
  useQuery({ queryKey: ['player'], queryFn: () => api.get<PlayerState>('/api/player/state') });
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
  return (patch: Partial<PlayerState>) =>
    qc.setQueryData<PlayerState>(['player'], (old) => (old ? { ...old, ...patch } : old));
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
