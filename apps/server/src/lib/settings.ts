import { eq } from 'drizzle-orm';
import {
  GAME_MODES,
  RAID_TUNING_DEFAULT,
  TOWER_TUNING_DEFAULT,
  type Announcement,
  AWAKENING_TUNING_DEFAULT,
  type AwakeningTuning,
  type BallPrices,
  ballPricesOf,
  type GameModeId,
  type RaidTuning,
  type TowerTuning,
} from '@pokeranch/shared';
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

/** The modes an admin switched off (see `GAME_MODES`) */
export async function getDisabledModes(): Promise<GameModeId[]> {
  const v = await read<{ disabled: string[] }>('modes', { disabled: [] });
  const known = new Set<string>(GAME_MODES.map((m) => m.id));
  return v.disabled.filter((m): m is GameModeId => known.has(m));
}
export const setDisabledModes = (disabled: GameModeId[], by: string) => write('modes', { disabled }, by);

/** The Raid's tiers and rewards (the defaults of the game, or what an admin set) */
export const getRaidTuning = () => read<RaidTuning>('raid', RAID_TUNING_DEFAULT);
export const setRaidTuning = (t: RaidTuning, by: string) => write('raid', t, by);
export async function resetRaidTuning() {
  await db.delete(gameSettings).where(eq(gameSettings.key, 'raid'));
  cache.delete('raid');
}

/** The pop-up announcements of the admins (newest first) */
export async function getAnnouncements(): Promise<Announcement[]> {
  return (await read<{ items: Announcement[] }>('announcements', { items: [] })).items;
}
export const setAnnouncements = (items: Announcement[], by: string) => write('announcements', { items }, by);

/** What the admins set for the price of the Balls in the shop (only what differs from the game's default) */
export const getBallPriceOverrides = async () =>
  (await read<{ prices: BallPrices }>('ballPrices', { prices: {} })).prices;
export const setBallPriceOverrides = (prices: BallPrices, by: string) => write('ballPrices', { prices }, by);
/** The price of each Ball in the shop right now */
export async function getBallPrices() {
  return ballPricesOf(await getBallPriceOverrides());
}

/** What the awakening ranks cost (gauge in XP, Baies): the defaults of the game, or what an admin set */
export const getAwakeningTuning = () => read<AwakeningTuning>('awakening', AWAKENING_TUNING_DEFAULT);
export const setAwakeningTuning = (t: AwakeningTuning, by: string) => write('awakening', t, by);
export async function resetAwakeningTuning() {
  await db.delete(gameSettings).where(eq(gameSettings.key, 'awakening'));
  cache.delete('awakening');
}
