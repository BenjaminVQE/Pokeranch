import { sql } from 'drizzle-orm';
import { db } from '../db/client';
import { isAdminCached } from '../modules/admin/access';
import { usageDaily } from '../db/schema';

/**
 * Usage statistics (what players open and do). Counted in memory and written in batches every half minute, so that
 * the game does not write to the database at every click.
 */
const buffer = new Map<string, number>();
let timer: NodeJS.Timeout | null = null;

export const usageDay = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

export function trackUsage(userId: string, feature: string) {
  const key = `${usageDay()}\t${feature.slice(0, 60)}\t${userId}`;
  buffer.set(key, (buffer.get(key) ?? 0) + 1);
  if (!timer) {
    timer = setInterval(() => void flushUsage().catch(() => undefined), 30_000);
    timer.unref();
  }
}

/** Writes what has been counted so far (the statistics read it first, so they are always up to date) */
export async function flushUsage() {
  if (!buffer.size) return;
  const rows = [...buffer.entries()];
  buffer.clear();
  try {
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500).map(([k, hits]) => {
        const [day, feature, userId] = k.split('\t') as [string, string, string];
        return { day, feature, userId, hits };
      });
      await db
        .insert(usageDaily)
        .values(chunk)
        .onConflictDoUpdate({
          target: [usageDaily.day, usageDaily.feature, usageDaily.userId],
          set: { hits: sql`${usageDaily.hits} + excluded.hits` },
        });
    }
  } catch (e) {
    // (a player deleted in between, or the database is away: the count of this batch is lost, nothing more)
    void e;
  }
}

/** Old rows go: three months are kept */
export async function pruneUsage(keepDays = 92) {
  const cutoff = usageDay(new Date(Date.now() - keepDays * 86_400_000));
  await db.delete(usageDaily).where(sql`${usageDaily.day} < ${cutoff}`);
}

/**
 * A fight: the Pokémon that took part (`mon:<species>`) and the talent of the partner that boosted the team
 * (`talent:<slug>`) are counted, for the statistics of what players use. Admins are left out.
 */
export async function trackFight(userId: string, speciesIds: number[], talentSlug?: string | null) {
  try {
    if (await isAdminCached(userId)) return;
    for (const id of new Set(speciesIds)) trackUsage(userId, `mon:${id}`);
    if (talentSlug) trackUsage(userId, `talent:${talentSlug}`);
  } catch {
    /* statistics never get in the way of a fight */
  }
}
