import { eq } from 'drizzle-orm';
import { TOWER_TUNING_DEFAULT, type TowerTuning } from '@pokeranch/shared';
import { db } from '../db/client';
import { gameSettings } from '../db/schema';

/** Values the admins change live. Kept a few seconds in memory (every fight reads them). */
const TTL = 5_000;
const cache = new Map<string, { at: number; value: unknown }>();

async function read<T>(key: string, fallback: T): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value as T;
  const [row] = await db.select().from(gameSettings).where(eq(gameSettings.key, key));
  const value = row ? ({ ...fallback, ...(row.value as object) } as T) : fallback;
  cache.set(key, { at: Date.now(), value });
  return value;
}

async function write(key: string, value: unknown, by: string | null) {
  await db
    .insert(gameSettings)
    .values({ key, value, updatedBy: by })
    .onConflictDoUpdate({ target: gameSettings.key, set: { value, updatedAt: new Date(), updatedBy: by } });
  cache.delete(key);
}

export const getTowerTuning = () => read<TowerTuning>('tower', TOWER_TUNING_DEFAULT);
export const setTowerTuning = (t: TowerTuning, by: string) => write('tower', t, by);
export async function resetTowerTuning(by: string) {
  await db.delete(gameSettings).where(eq(gameSettings.key, 'tower'));
  cache.delete('tower');
  void by;
}
