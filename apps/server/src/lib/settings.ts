import { eq } from 'drizzle-orm';
import {
  DAILY_TUNING_DEFAULT,
  PRESENCE_TUNING_DEFAULT,
  type PresenceTuning,
  GAME_MODES,
  RAID_TUNING_DEFAULT,
  NIGHTMARE_TUNING_DEFAULT,
  type NightmareTuning,
  TOWER_TUNING_DEFAULT,
  type Announcement,
  AWAKENING_TUNING_DEFAULT,
  ARENA_REWARDS_DEFAULT,
  ARENA_SHOP_DEFAULT,
  PVP,
  type ArenaShop,
  type ArenaRewards,
  applyAwakeningLive,
  type AwakeningTuning,
  type BallPrices,
  type DailyTuning,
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

export const readSetting = read;
export const writeSetting = write;

export const getTowerTuning = () => read<TowerTuning>('tower', TOWER_TUNING_DEFAULT);
export const setTowerTuning = (t: TowerTuning, by: string) => write('tower', t, by);
export async function resetTowerTuning(by: string) {
  await db.delete(gameSettings).where(eq(gameSettings.key, 'tower'));
  cache.delete('tower');
  void by;
}

/** What the Arena's titles pay each season they are earned */
export const getArenaRewards = () => read<ArenaRewards>('arena-rewards', ARENA_REWARDS_DEFAULT);
export const setArenaRewards = (r: ArenaRewards, by: string) => write('arena-rewards', r, by);

/** How many PvP attacks a player has each day */
export const getArenaAttacksPerDay = async () =>
  (await read<{ perDay: number }>('arena-attacks', { perDay: PVP.attacksPerDay })).perDay;
export const setArenaAttacksPerDay = (perDay: number, by: string) => write('arena-attacks', { perDay }, by);

/** What the Arena merchant sells, and for how many tokens */
export const getArenaShop = () => read<ArenaShop>('arena-shop', ARENA_SHOP_DEFAULT);
export const setArenaShop = (s: ArenaShop, by: string) => write('arena-shop', s, by);

/** The modes an admin switched off (see `GAME_MODES`) */
export async function getDisabledModes(): Promise<GameModeId[]> {
  const v = await read<{ disabled: string[] }>('modes', { disabled: [] });
  const known = new Set<string>(GAME_MODES.map((m) => m.id));
  return v.disabled.filter((m): m is GameModeId => known.has(m));
}
export const setDisabledModes = (disabled: GameModeId[], by: string) => write('modes', { disabled }, by);
/** Every mode open again */
export async function resetModes() {
  await db.delete(gameSettings).where(eq(gameSettings.key, 'modes'));
  cache.delete('modes');
}

/** The Raid's tiers and rewards (the defaults of the game, or what an admin set) */
export const getRaidTuning = () => read<RaidTuning>('raid', RAID_TUNING_DEFAULT);
export const setRaidTuning = (t: RaidTuning, by: string) => write('raid', t, by);
export async function resetRaidTuning() {
  await db.delete(gameSettings).where(eq(gameSettings.key, 'raid'));
  cache.delete('raid');
}

/** The Nightmare Raid: its boss's strength, attempts, entry rank, tiers and rewards */
export const getNightmareTuning = () => read<NightmareTuning>('raid-nightmare', NIGHTMARE_TUNING_DEFAULT);
export const setNightmareTuning = (t: NightmareTuning, by: string) => write('raid-nightmare', t, by);
export async function resetNightmareTuning() {
  await db.delete(gameSettings).where(eq(gameSettings.key, 'raid-nightmare'));
  cache.delete('raid-nightmare');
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
export async function getAwakeningTuning(): Promise<AwakeningTuning> {
  // (a setting saved before the bonus and the stars could be tuned has only the gauge and the cost: the rest is the default)
  const t = { ...AWAKENING_TUNING_DEFAULT, ...(await read<Partial<AwakeningTuning>>('awakening', {})) };
  // The stats and rules of the server read the live values: keep them in step with the setting
  applyAwakeningLive(t);
  return t;
}
export async function setAwakeningTuning(t: AwakeningTuning, by: string) {
  await write('awakening', t, by);
  applyAwakeningLive(t);
}
export async function resetAwakeningTuning() {
  await db.delete(gameSettings).where(eq(gameSettings.key, 'awakening'));
  cache.delete('awakening');
  applyAwakeningLive(AWAKENING_TUNING_DEFAULT);
}

/** The daily gift (cooldown, Pokédollars, Balls): the defaults of the game, or what an admin set */
export async function getDailyTuning(): Promise<DailyTuning> {
  const t = await read<Partial<DailyTuning>>('daily', {});
  return { ...DAILY_TUNING_DEFAULT, ...t, balls: { ...DAILY_TUNING_DEFAULT.balls, ...(t.balls ?? {}) } };
}
export const setDailyTuning = (t: DailyTuning, by: string) => write('daily', t, by);
export async function resetDailyTuning() {
  await db.delete(gameSettings).where(eq(gameSettings.key, 'daily'));
  cache.delete('daily');
}

/** The auto mode's presence check (delays in minutes): the defaults of the game, or what an admin set */
export const getPresenceTuning = () => read<PresenceTuning>('presence', PRESENCE_TUNING_DEFAULT);
export const setPresenceTuning = (t: PresenceTuning, by: string) => write('presence', t, by);
export async function resetPresenceTuning() {
  await db.delete(gameSettings).where(eq(gameSettings.key, 'presence'));
  cache.delete('presence');
}
