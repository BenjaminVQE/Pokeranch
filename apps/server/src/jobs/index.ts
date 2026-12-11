import { db } from '../db/client';
import { startDiscordWorker } from '../lib/discord';
import { gameEvents } from '../lib/events';
import { announce } from '../modules/chat/service';
import { hasShinyCharm } from '../modules/pokedex/service';
import { notifyAchievements } from '../modules/achievements/notify';
import { addWeeklyPoints, rebuildLeaderboards, refreshUserScores } from '../modules/leaderboard/service';
import { startWorldLoop } from '../modules/world/resolver';
import { startWeeklyJob } from './weekly';

export async function startJobs(log: (msg: string) => void) {
  gameEvents.on('announce', (a) => void announce(a).catch((e) => log(`announce failed: ${e}`)));
  // Every fight, Ball and haul sends a progress event. The weekly points are added at once, but the rankings and the
  // achievements are brought up to date at most every few seconds per player (they are heavy: many queries each)
  const refreshing = new Map<string, { timer: NodeJS.Timeout; newSpecies: number[]; dirty: boolean }>();
  const REFRESH_EVERY = 3000;
  const refresh = async (userId: string, newSpecies: number[]) => {
    // The rankings first, on their own: an error in the achievements must not keep them from moving
    await refreshUserScores(userId).catch((e) => log(`scores failed: ${e}`));
    // The last missing species was just caught: Charme Chroma unlocked
    if (newSpecies.length && (await hasShinyCharm(db, userId)))
      gameEvents.emit('announce', { kind: 'charm', userId });
    await notifyAchievements(userId);
  };
  gameEvents.on('progress', (p) => {
    void (async () => {
      await addWeeklyPoints(p.userId, p.weeklyPoints);
      const pending = refreshing.get(p.userId);
      if (pending) {
        pending.newSpecies.push(...p.newSpecies);
        pending.dirty = true;
        return;
      }
      const entry = {
        timer: undefined as unknown as NodeJS.Timeout,
        newSpecies: [...p.newSpecies],
        dirty: false,
      };
      // The first event of a burst is handled right away; the ones that follow are gathered into one update.
      // The timer is set first: even if this update fails, the player is not left out of the rankings for good
      refreshing.set(p.userId, entry);
      entry.timer = setTimeout(() => {
        refreshing.delete(p.userId);
        if (entry.dirty) void refresh(p.userId, entry.newSpecies).catch((e) => log(`progress failed: ${e}`));
      }, REFRESH_EVERY);
      entry.timer.unref?.();
      await refresh(p.userId, entry.newSpecies.splice(0));
    })().catch((e) => log(`progress failed: ${e}`));
  });
  const n = await rebuildLeaderboards();
  log(`Leaderboards rebuilt for ${n} players`);
  startDiscordWorker();
  startWorldLoop(log);
  await startWeeklyJob();
}
