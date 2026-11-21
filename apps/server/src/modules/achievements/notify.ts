import { ACHIEVEMENT_BY_ID } from '@pokeranch/shared';
import { gameEvents } from '../../lib/events';
import { getIo } from '../chat/service';
import { syncAchievements } from './service';

/** Unlocks reached achievements, pops a notification to the player, announces the best ones. */
export async function notifyAchievements(userId: string) {
  const { unlocked } = await syncAchievements(userId);
  for (const id of unlocked) {
    const a = ACHIEVEMENT_BY_ID[id];
    if (!a) continue;
    getIo()?.to(`user:${userId}`).emit('achievement', a);
    if (a.tier === 'legendary' || a.elite)
      gameEvents.emit('announce', { kind: 'achievement', userId, achievementId: id });
  }
}
