import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  AWAKENING,
  AWAKENING_BADGES,
  AWAKENING_TUNING_DEFAULT,
  GYMS,
  awakeningBadgeCheck,
  WEEKLY,
  applyXp,
  canAwaken,
  computePower,
  computeStats,
  gainsXp,
} from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { pokemonInstances, pveProgress, users, wallets } from '../src/db/schema';
import { gameEvents } from '../src/lib/events';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import { awaken } from '../src/modules/collection/service';
import { fightTower } from '../src/modules/pve/service';
import { getAwakeningTuning, resetAwakeningTuning, setAwakeningTuning } from '../src/lib/settings';

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});
const key = () => randomUUID();
/** The Arena badges of the player (the awakening asks for them): everything by default, so the other rules can be tested */
const setBadges = async (u: string, hard: number, extreme: number) => {
  await db
    .insert(pveProgress)
    .values({ userId: u, gymBadges: GYMS.length, hardBadges: hard, extremeBadges: extreme })
    .onConflictDoUpdate({ target: pveProgress.userId, set: { hardBadges: hard, extremeBadges: extreme } });
};
const newUser = async (baies = 100_000, badges = true) => {
  const id = (await upsertUser(`test:${randomUUID()}`, 'Eveil', null)).id;
  await db.update(wallets).set({ baies }).where(eq(wallets.userId, id));
  if (badges) await setBadges(id, GYMS.length, GYMS.length);
  return id;
};
const give = async (u: string, extra: Partial<typeof pokemonInstances.$inferInsert> = {}) =>
  (
    await db
      .insert(pokemonInstances)
      .values({ userId: u, speciesId: 6, level: 100, stars: 6, ...extra })
      .returning()
  )[0]!;
const row = async (id: string) =>
  (await db.select().from(pokemonInstances).where(eq(pokemonInstances.id, id)))[0]!;
const baies = async (u: string) => (await db.select().from(wallets).where(eq(wallets.userId, u)))[0]!.baies;

describe('awakening rules (shared)', () => {
  it('only a 6-star Pokémon at the maximum level can awaken, up to the last rank', () => {
    expect(canAwaken(100, 6, 0)).toBe(true);
    expect(canAwaken(100, 5, 0)).toBe(false);
    expect(canAwaken(99, 6, 0)).toBe(false);
    expect(canAwaken(100, 6, AWAKENING.maxRank)).toBe(false);
    expect(gainsXp(99, 1, 0)).toBe(true);
    expect(gainsXp(100, 5, 0)).toBe(false);
    expect(gainsXp(100, 6, 0)).toBe(true);
    expect(gainsXp(100, 6, AWAKENING.maxRank)).toBe(false);
  });

  it('the gauge fills at the maximum level and stops when it is full; others still gain nothing', () => {
    const need = AWAKENING_TUNING_DEFAULT.xp[0]!;
    expect(applyXp(100, 0, 1000, { stars: 6, rank: 0 })).toEqual({ level: 100, xp: 1000 });
    expect(applyXp(100, need - 10, 5000, { stars: 6, rank: 0 })).toEqual({ level: 100, xp: need });
    expect(applyXp(100, 0, 1000, { stars: 5, rank: 0 }).xp).toBe(0);
    expect(applyXp(100, 0, 1000).xp).toBe(0);
    expect(applyXp(100, 0, 1000, { stars: 6, rank: AWAKENING.maxRank }).xp).toBe(0);
    // below the maximum level nothing changes: the XP still makes levels
    expect(applyXp(99, 0, 10, { stars: 6, rank: 0 }).level).toBe(99);
  });

  it('each rank adds its bonus to every stat and to the power', () => {
    const base = computeStats(6, 6, 100);
    const r5 = computeStats(6, 6, 100, 5);
    for (const k of Object.keys(base) as (keyof typeof base)[]) expect(r5[k]).toBeGreaterThan(base[k]);
    expect(computePower(6, 6, 100, 5)).toBeGreaterThan(computePower(6, 6, 100, 1));
    expect(computePower(6, 6, 100, 1)).toBeGreaterThan(computePower(6, 6, 100));
  });
});

describe('awakening (server)', () => {
  it('awakens a full gauge for Baies, one rank at a time, and refuses everything else', async () => {
    const u = await newUser(20_000);
    const t = AWAKENING_TUNING_DEFAULT;
    const m = await give(u, { xp: 0 });
    await expect(awaken(u, m.id, key())).rejects.toThrow(/jauge/);
    await db
      .update(pokemonInstances)
      .set({ xp: t.xp[0]! - 1 })
      .where(eq(pokemonInstances.id, m.id));
    await expect(awaken(u, m.id, key())).rejects.toThrow(/jauge/);

    await db.update(pokemonInstances).set({ xp: t.xp[0]! }).where(eq(pokemonInstances.id, m.id));
    const k = key();
    const r = await awaken(u, m.id, k);
    expect(r.awakening).toBe(1);
    expect(await row(m.id)).toMatchObject({ awakening: 1, xp: 0 });
    expect(await baies(u)).toBe(20_000 - t.baies[0]!);
    // the same request twice is paid once
    await awaken(u, m.id, k);
    expect(await baies(u)).toBe(20_000 - t.baies[0]!);
    // the next rank needs a bigger gauge
    await db.update(pokemonInstances).set({ xp: t.xp[0]! }).where(eq(pokemonInstances.id, m.id));
    await expect(awaken(u, m.id, key())).rejects.toThrow(/jauge/);
  });

  it('refuses a Pokémon under 6 stars, under the maximum level, at the last rank, or without enough Baies', async () => {
    const u = await newUser(100_000);
    const five = await give(u, { stars: 5, xp: 999_999 });
    await expect(awaken(u, five.id, key())).rejects.toThrow(/6 étoiles/);
    const low = await give(u, { level: 99, xp: 999_999 });
    await expect(awaken(u, low.id, key())).rejects.toThrow(/niveau 100/);
    const top = await give(u, { awakening: AWAKENING.maxRank, xp: 999_999 });
    await expect(awaken(u, top.id, key())).rejects.toThrow(/dernier rang/);
    const poor = await newUser(0);
    const mine = await give(poor, { xp: AWAKENING_TUNING_DEFAULT.xp[0]! });
    await expect(awaken(poor, mine.id, key())).rejects.toThrow(/Baies/);
    expect((await row(mine.id)).awakening).toBe(0);
    // not somebody else's Pokémon
    await expect(awaken(u, mine.id, key())).rejects.toThrow(/introuvable/);
  });

  it('a fight fills the gauge of a 6-star Pokémon at level 100, not a 5-star one', async () => {
    const u = await newUser();
    const six = await give(u, { speciesId: 150 });
    const five = await give(u, { speciesId: 149, stars: 5 });
    await db
      .update(users)
      .set({ pveTeam: [six.id, five.id] })
      .where(eq(users.id, u));
    await fightTower(u, key());
    expect((await row(six.id)).xp).toBeGreaterThan(0);
    expect((await row(five.id)).xp).toBe(0);
  });
});

describe('awakening and the Arena badges', () => {
  it('asks for the Hard mode, then for parts of the Extreme mode, rank after rank', () => {
    expect(AWAKENING_BADGES).toHaveLength(AWAKENING.maxRank);
    expect(awakeningBadgeCheck(1, 0, 0).ok).toBe(false);
    expect(awakeningBadgeCheck(1, GYMS.length, 0).ok).toBe(true);
    // rank 2 = Kanto and Johto in Extreme, rank 5 = the whole Extreme mode
    const kantoJohto = AWAKENING_BADGES[1]!.badges;
    expect(awakeningBadgeCheck(2, GYMS.length, kantoJohto - 1).ok).toBe(false);
    expect(awakeningBadgeCheck(2, GYMS.length, kantoJohto).ok).toBe(true);
    expect(awakeningBadgeCheck(5, GYMS.length, GYMS.length - 1).ok).toBe(false);
    expect(awakeningBadgeCheck(5, GYMS.length, GYMS.length).ok).toBe(true);
    const need = AWAKENING_BADGES.filter((b) => b.mode === 'extreme').map((b) => b.badges);
    expect(need).toEqual([...need].sort((a, b) => a - b));
  });

  it('refuses a full gauge without the badges of the rank, and accepts it once they are there', async () => {
    const u = await newUser(100_000, false);
    const m = await give(u, { xp: AWAKENING_TUNING_DEFAULT.xp[0]! });
    await expect(awaken(u, m.id, key())).rejects.toThrow(/Hard/);
    await setBadges(u, GYMS.length - 1, 0);
    await expect(awaken(u, m.id, key())).rejects.toThrow(/Hard/);
    await setBadges(u, GYMS.length, 0);
    await expect(awaken(u, m.id, key())).resolves.toMatchObject({ awakening: 1 });
    // the second rank asks for Kanto and Johto in Extreme
    await db
      .update(pokemonInstances)
      .set({ xp: AWAKENING_TUNING_DEFAULT.xp[1]! })
      .where(eq(pokemonInstances.id, m.id));
    await expect(awaken(u, m.id, key())).rejects.toThrow(/Extrême/);
    await setBadges(u, GYMS.length, AWAKENING_BADGES[1]!.badges);
    await expect(awaken(u, m.id, key())).resolves.toMatchObject({ awakening: 2 });
  });
});

describe('awakening values the admins can change', () => {
  it('the bonus per rank and the stars needed follow the admin setting, and the default comes back on reset', async () => {
    const base = computePower(6, 6, 100, 3);
    const admin = await newUser();
    try {
      await setAwakeningTuning({ ...AWAKENING_TUNING_DEFAULT, bonusPerRank: 0.35, minStars: 5 }, admin);
      // +35 % per rank instead of the default: the same rank-3 Pokémon is stronger
      expect(computePower(6, 6, 100, 3)).toBeGreaterThan(base);
      expect((await getAwakeningTuning()).bonusPerRank).toBe(0.35);
      // 5 stars are now enough to fill the gauge and to awaken
      expect(canAwaken(100, 5, 0)).toBe(true);
      expect(gainsXp(100, 5, 0)).toBe(true);
      expect(canAwaken(100, 4, 0)).toBe(false);
      const u = await newUser();
      const five = await give(u, { stars: 5, xp: AWAKENING_TUNING_DEFAULT.xp[0]! });
      await expect(awaken(u, five.id, key())).resolves.toBeTruthy();
      expect((await row(five.id)).awakening).toBe(1);
    } finally {
      await resetAwakeningTuning();
    }
    // back to the defaults
    expect(computePower(6, 6, 100, 3)).toBe(base);
    expect(canAwaken(100, 5, 0)).toBe(false);
    expect((await getAwakeningTuning()).minStars).toBe(AWAKENING_TUNING_DEFAULT.minStars);
  });

  it('a setting saved before these values existed (gauge and cost only) is completed with the defaults', async () => {
    const admin = await newUser();
    try {
      await setAwakeningTuning(
        { xp: AWAKENING_TUNING_DEFAULT.xp, baies: AWAKENING_TUNING_DEFAULT.baies } as never,
        admin,
      );
      const t = await getAwakeningTuning();
      expect(t.bonusPerRank).toBe(AWAKENING_TUNING_DEFAULT.bonusPerRank);
      expect(t.minStars).toBe(AWAKENING_TUNING_DEFAULT.minStars);
    } finally {
      await resetAwakeningTuning();
    }
  });
});

describe('awakening and the weekly ranking', () => {
  it('pays the points of the rank reached, once: a replayed request pays nothing more', async () => {
    const got: { userId: string; weeklyPoints: number }[] = [];
    const listener = (p: { userId: string; weeklyPoints: number }) => got.push(p);
    gameEvents.on('progress', listener);
    try {
      const u = await newUser();
      const m = await give(u, { xp: AWAKENING_TUNING_DEFAULT.xp[0]! });
      const k = key();
      await awaken(u, m.id, k);
      await awaken(u, m.id, k); // same request again (a double click, a retry)
      const mine = got.filter((p) => p.userId === u);
      expect(mine).toEqual([{ userId: u, weeklyPoints: WEEKLY.pointsPerAwakening[0]!, newSpecies: [] }]);
      // the second rank pays more
      await db
        .update(pokemonInstances)
        .set({ xp: AWAKENING_TUNING_DEFAULT.xp[1]! })
        .where(eq(pokemonInstances.id, m.id));
      await awaken(u, m.id, key());
      expect(got.filter((p) => p.userId === u).map((p) => p.weeklyPoints)).toEqual([
        WEEKLY.pointsPerAwakening[0],
        WEEKLY.pointsPerAwakening[1],
      ]);
    } finally {
      gameEvents.off('progress', listener);
    }
  });

  it('pays more with each rank', () => {
    const p = WEEKLY.pointsPerAwakening;
    expect(p).toHaveLength(AWAKENING.maxRank);
    for (let i = 1; i < p.length; i++) expect(p[i]!).toBeGreaterThan(p[i - 1]!);
  });
});
