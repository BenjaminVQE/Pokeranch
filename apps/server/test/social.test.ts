import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { GYMS, WEEKLY } from '@pokeranch/shared';
import { sql } from '../src/db/client';
import { env } from '../src/env';
import { redis } from '../src/lib/redis';
import { payWeekly } from '../src/jobs/weekly';
import { upsertUser } from '../src/modules/auth/service';
import { openBalls } from '../src/modules/gacha/service';
import { getPlayerState } from '../src/modules/player/service';
import {
  addWeeklyPoints,
  getLeaderboard,
  getRanks,
  refreshUserScores,
  weekKey,
  weeklyKey,
} from '../src/modules/leaderboard/service';
import { getWorldState } from '../src/modules/world/service';
import { getProfile, setShowcase, updateProfile } from '../src/modules/profile/service';
import { getCollection, setFavorite } from '../src/modules/collection/service';

const newUser = async (name = 'Red') => (await upsertUser(`test:${randomUUID()}`, name, null)).id;

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('weekKey', () => {
  it('returns the Monday of the week in Paris time', () => {
    expect(weekKey(new Date('2026-11-12T12:00:00Z'))).toBe('2026-11-09'); // Thursday
    expect(weekKey(new Date('2026-11-09T00:30:00+01:00'))).toBe('2026-11-09'); // Monday 00:30 Paris
    expect(weekKey(new Date('2026-11-08T23:30:00+01:00'))).toBe('2026-11-02'); // Sunday 23:30 Paris
  });
});

describe('leaderboards', () => {
  it('pokédex board reflects catches', async () => {
    const u = await newUser();
    await openBalls(u, 'poke', 10, randomUUID());
    await refreshUserScores(u);
    const lb = await getLeaderboard('pokedex', u);
    expect(lb.me?.score).toBeGreaterThan(0);
  });
});

describe('World boards', () => {
  it('only players who are in the World (they have a city) are ranked on the World power board', async () => {
    const outsider = await newUser();
    await openBalls(outsider, 'poke', 10, randomUUID());
    await refreshUserScores(outsider);
    expect((await getLeaderboard('worldPower', outsider)).me).toBeNull();
    const settler = await newUser();
    await openBalls(settler, 'poke', 10, randomUUID());
    await getWorldState(settler); // the city is created on the first visit (tests: not a guided start)
    await refreshUserScores(settler);
    expect((await getLeaderboard('worldPower', settler)).me?.score).toBeGreaterThan(0);
  });
});

describe('admins are not ranked', () => {
  it('keeps admins out of every board, their ranks and the weekly rewards', async () => {
    const admin = await newUser('Boss');
    const player = await newUser('Joueur');
    const before = env.ADMIN_IDS;
    env.ADMIN_IDS = admin;
    // The weekly board lives in Redis, which outlives the test database: members left by earlier runs (their players no
    // longer exist) would fill the top of the board and push this test's player out of it
    await redis.del(weeklyKey());
    try {
      for (const u of [admin, player]) await openBalls(u, 'poke', 10, randomUUID());
      for (const u of [admin, player]) await refreshUserScores(u);
      await addWeeklyPoints(admin, 90_000_000);
      await addWeeklyPoints(player, 80_000_000 + Math.floor(Math.random() * 1_000_000));
      const ids = async (board: 'pokedex' | 'weekly') =>
        (await getLeaderboard(board, player)).entries.map((e) => e.user.id);
      expect(await ids('pokedex')).not.toContain(admin);
      expect((await getLeaderboard('pokedex', player)).me?.score).toBeGreaterThan(0);
      expect(await ids('weekly')).not.toContain(admin);
      expect(await ids('weekly')).toContain(player);
      expect((await getLeaderboard('weekly', admin)).me).toBeNull();
      expect((await getRanks(admin)).pokedex).toBeNull();
      expect((await getRanks(player)).weekly?.rank).toBeGreaterThan(0);
      // An admin who was ranked before being one (the board is stored) disappears from what is read, and from the rewards
      env.ADMIN_IDS = '';
      await redis.zadd(weeklyKey(), 99_999_999, admin);
      env.ADMIN_IDS = admin;
      expect(await ids('weekly')).not.toContain(admin);
      const week = '1998-02-02';
      await redis.del(weeklyKey(week));
      await redis.zadd(weeklyKey(week), 900, admin);
      await redis.zadd(weeklyKey(week), 100, player);
      await payWeekly(week);
      const got =
        await sql`select count(*)::int as n from claimed_rewards where reward_key = ${`weekly:${week}`} and user_id = ${admin}`;
      expect(got[0]!.n).toBe(0);
    } finally {
      env.ADMIN_IDS = before;
    }
  });
});

describe('weekly payout', () => {
  it('pays each player once even if run twice', async () => {
    const week = '1999-01-04';
    const a = await newUser('A');
    const b = await newUser('B');
    await redis.del(weeklyKey(week));
    await redis.zadd(weeklyKey(week), 100, a, 50, b);
    const before = (await getPlayerState(a)).balls;
    const moneyBefore = (await getPlayerState(a)).pokedollars;
    expect(await payWeekly(week)).toBe(2);
    expect(await payWeekly(week)).toBe(0);
    const after = (await getPlayerState(a)).balls;
    expect(after.master).toBe(before.master + 5);
    // Everybody with points also gets the participation reward, the top places included
    expect(after.great).toBe(before.great + (WEEKLY.participationReward.great ?? 0));
    expect((await getPlayerState(b)).balls.ultra).toBeGreaterThanOrEqual(WEEKLY.rewards[1]!.ultra!);
    // The winner of the week: 5 Master Balls and 50 000 Pokédollars
    expect(WEEKLY.rewards[0]).toEqual({ master: 5, ultra: 3 });
    expect((await getPlayerState(a)).pokedollars).toBe(moneyBefore + 50_000);
    await redis.del(weeklyKey(week));
  });
});

describe('weekly payout: players beyond the top places', () => {
  it('get the participation reward alone', async () => {
    const week = '1999-02-01';
    const users = await Promise.all(
      Array.from({ length: WEEKLY.rewards.length + 1 }, (_, i) => newUser(`W${i}`)),
    );
    await redis.del(weeklyKey(week));
    for (const [i, u] of users.entries()) await redis.zadd(weeklyKey(week), 1000 - i, u);
    const last = users[users.length - 1]!;
    const before = (await getPlayerState(last)).balls;
    await payWeekly(week);
    const after = (await getPlayerState(last)).balls;
    expect(after.great).toBe(before.great + (WEEKLY.participationReward.great ?? 0));
    expect(after.ultra).toBe(before.ultra);
    expect(after.master).toBe(before.master);
    await redis.del(weeklyKey(week));
  });
});

describe('profile', () => {
  it('showcase only accepts owned Pokémon', async () => {
    const a = await newUser();
    const b = await newUser();
    const r = await openBalls(a, 'poke', 1, randomUUID());
    await expect(setShowcase(b, [r.pulls[0]!.instanceId])).rejects.toThrow();
    await setShowcase(a, [r.pulls[0]!.instanceId]);
    const p = await getProfile(a);
    expect(p.showcase[0]!.id).toBe(r.pulls[0]!.instanceId);
  });
});

describe('profile editing', () => {
  it('partner is saved, stats are detailed', async () => {
    const a = await newUser();
    const r = await openBalls(a, 'poke', 10, randomUUID());
    const partner = r.pulls[0]!.instanceId;
    await updateProfile(a, { partnerInstanceId: partner });
    const p = await getProfile(a);
    expect(p.user.partner?.id).toBe(partner);
    expect(p.stats.pokemon).toBe(10);
    expect(p.dexByRegion).toHaveLength(9);
    expect(p.dexByRegion.reduce((s, g) => s + g.caught, 0)).toBe(p.stats.pokedex);
    expect(p.showcaseAuto).toBe(true);
    expect(p.pve.gyms).toHaveLength(GYMS.length);
  });

  it("cannot pick someone else's Pokémon as partner", async () => {
    const a = await newUser();
    const b = await newUser();
    const r = await openBalls(a, 'poke', 1, randomUUID());
    await expect(updateProfile(b, { partnerInstanceId: r.pulls[0]!.instanceId })).rejects.toThrow();
  });

  it('partner can be removed', async () => {
    const a = await newUser();
    const r = await openBalls(a, 'poke', 1, randomUUID());
    await updateProfile(a, { partnerInstanceId: r.pulls[0]!.instanceId });
    await updateProfile(a, { partnerInstanceId: null });
    expect((await getProfile(a)).user.partner).toBeNull();
  });

  it('chosen showcase keeps its order', async () => {
    const a = await newUser();
    const r = await openBalls(a, 'poke', 10, randomUUID());
    const ids = r.pulls
      .slice(0, 3)
      .map((p) => p.instanceId)
      .reverse();
    await setShowcase(a, ids);
    const p = await getProfile(a);
    expect(p.showcaseAuto).toBe(false);
    expect(p.showcase.map((m) => m.id)).toEqual(ids);
  });
});

describe('announcements', () => {
  it('a legendary pull posts an announcement in the chat', async () => {
    const { announce, getHistory } = await import('../src/modules/chat/service');
    const u = await newUser('Blue');
    await announce({ kind: 'legendary', userId: u, speciesId: 150, shiny: false, rarity: 'legendary' });
    const h = await getHistory();
    const last = h[h.length - 1]!;
    expect(last.type).toBe('announce');
    expect(last.content).toContain('Mewtwo');
    expect(last.content).toContain('Blue');
    expect(last.payload?.speciesId).toBe(150);
  });
});

describe('favourite Pokémon', () => {
  it('can be starred and unstarred by their owner only, and show in the collection', async () => {
    const a = await newUser();
    const b = await newUser();
    await openBalls(a, 'poke', 1, randomUUID());
    const mine = (await getCollection(a))[0]!;
    expect(mine.favorite).toBe(false);
    await setFavorite(a, mine.id, true);
    expect((await getCollection(a)).find((m) => m.id === mine.id)!.favorite).toBe(true);
    await expect(setFavorite(b, mine.id, false)).rejects.toThrow();
    await setFavorite(a, mine.id, false);
    expect((await getCollection(a)).find((m) => m.id === mine.id)!.favorite).toBe(false);
  });
});
