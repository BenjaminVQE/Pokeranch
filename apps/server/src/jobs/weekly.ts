import { Queue, Worker } from 'bullmq';
import { BALL_TYPES, WEEKLY, type BallType } from '@pokeranch/shared';
import { db } from '../db/client';
import { claimedRewards } from '../db/schema';
import { env } from '../env';
import { addBalls, addPokedollars } from '../lib/economy';
import { gameEvents } from '../lib/events';
import { redis } from '../lib/redis';
import { isAdminCached } from '../modules/admin/access';
import { weekKey, weeklyKey } from '../modules/leaderboard/service';

const connection = { url: env.REDIS_URL };

/** Pays the weekly leaderboard of `week`. Idempotent per user thanks to claimed_rewards. */
export async function payWeekly(week: string) {
  const raw = await redis.zrevrange(weeklyKey(week), 0, -1, 'WITHSCORES');
  let paid = 0;
  // Admins are not ranked: the places (and the rewards that go with them) count players only
  let rank = -1;
  for (let i = 0; i < raw.length; i += 2) {
    const userId = raw[i]!;
    if (await isAdminCached(userId)) continue;
    rank++;
    const reward: Partial<Record<BallType, number>> = {
      ...(WEEKLY.rewards[rank] ?? WEEKLY.participationReward),
    };
    const ok = await db.transaction(async (tx) => {
      const ins = await tx
        .insert(claimedRewards)
        .values({ userId, rewardKey: `weekly:${week}` })
        .onConflictDoNothing()
        .returning();
      if (!ins.length) return false;
      for (const b of BALL_TYPES) if (reward[b]) await addBalls(tx, userId, b, reward[b]!);
      if (rank === 0) await addPokedollars(tx, userId, WEEKLY.firstPlacePokedollars);
      return true;
    });
    if (ok) {
      paid++;
      if (rank === 0) gameEvents.emit('announce', { kind: 'weekly', userId, rank: rank + 1 });
    }
  }
  return paid;
}

export async function startWeeklyJob() {
  const queue = new Queue('weekly', { connection });
  await queue.upsertJobScheduler(
    'weekly-reset',
    { pattern: '0 0 * * 1', tz: 'Europe/Paris' },
    { name: 'reset' },
  );
  return new Worker(
    'weekly',
    async () => {
      // Runs Monday 00:00: pay the week that just ended
      const lastWeek = weekKey(new Date(Date.now() - 12 * 3600_000));
      await payWeekly(lastWeek);
    },
    { connection },
  );
}
