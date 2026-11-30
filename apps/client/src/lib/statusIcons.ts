import type { Status } from '@pokeranch/shared';

export type StatusIconId = Status | 'sleep';
const FILE: Record<StatusIconId, string> = { psn: 'poison', par: 'paralysis', brn: 'burn', sleep: 'sleep' };
export const STATUS_LABEL: Record<StatusIconId, string> = {
  psn: 'Poison',
  par: 'Paralysie',
  brn: 'Brûlure',
  sleep: 'Sommeil',
};
export const STATUS_HELP: Record<StatusIconId, string> = {
  psn: 'Perd des PV à la fin de chaque tour',
  par: 'Vitesse ×0,5, 1 chance sur 4 de ne pas agir',
  brn: 'Perd 1/16 des PV par tour, attaques physiques ×0,5',
  sleep: 'Ne peut pas agir pendant 1 à 3 tours',
};
export const statusIconUrl = (id: StatusIconId) => `/assets/ui/status-${FILE[id]}.svg`;
