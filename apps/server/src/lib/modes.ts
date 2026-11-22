import type { FastifyRequest } from 'fastify';
import { GAME_MODES, type GameModeId } from '@pokeranch/shared';
import { isAdminCached } from '../modules/admin/access';
import { GameError } from './errors';
import { getDisabledModes } from './settings';

/** Refuses an action of a mode that an admin switched off (admins can still use it, to test the fix) */
export async function assertModeOpen(userId: string, mode: GameModeId) {
  if (!(await getDisabledModes()).includes(mode)) return;
  if (await isAdminCached(userId)) return;
  const label = GAME_MODES.find((m) => m.id === mode)?.label ?? mode;
  throw new GameError(503, `${label} : mode en maintenance pour l’instant, il revient bientôt !`);
}

/** Route hook: everything that changes the game in a module is refused while its mode is off (reading stays open) */
export const modeGate = (mode: GameModeId) => async (req: FastifyRequest) => {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  await assertModeOpen(req.userId, mode);
};
