import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { GYMS, WEEKLY } from '@pokeranch/shared';
import { sql } from '../src/db/client';
import { redis } from '../src/lib/redis';
import { payWeekly } from '../src/jobs/weekly';
import { upsertUser } from '../src/modules/auth/service';
import { openBalls } from '../src/modules/gacha/service';
import { getPlayerState } from '../src/modules/player/service';
import { getLeaderboard, refreshUserScores, weekKey, weeklyKey } from '../src/modules/leaderboard/service';
import { getProfile, setShowcase, updateProfile } from '../src/modules/profile/service';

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

describe('weekly payout', () => {
  it('pays each player once even if run twice', async () => {
    const week = '1999-01-04';
    const a = await newUser('A');
    const b = await newUser('B');
    await redis.del(weeklyKey(week));
    await redis.zadd(weeklyKey(week), 100, a, 50, b);
    const before = (await getPlayerState(a)).balls;
    expect(await payWeekly(week)).toBe(2);
    expect(await payWeekly(week)).toBe(0);
    const after = (await getPlayerState(a)).balls;
    expect(after.master).toBe(before.master + (WEEKLY.rewards[0]!.master ?? 0));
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
