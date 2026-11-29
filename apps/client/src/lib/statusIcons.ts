import type { Status } from '@pokeranch/shared';

export type StatusIconId = Status | 'sleep';
const FILE: Record<StatusIconId, string> = { psn: 'poison', par: 'paralysis', brn: 'burn', sleep: 'sleep' };
export const STATUS_LABEL: Record<StatusIconId, string> = {
  psn: 'Poison',
  par: 'Paralysie',
  brn: 'Brûlure',
  sleep: 'Sommeil',
};
export const statusIconUrl = (id: StatusIconId) => `/assets/ui/status-${FILE[id]}.svg`;
