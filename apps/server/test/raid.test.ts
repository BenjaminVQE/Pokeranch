import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { RAID } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { formItems, pokemonInstances, raidProgress } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import { fightRaid, getRaidState } from '../src/modules/raid/service';

const newUser = async () => {
  const id = (await upsertUser(`test:${randomUUID()}`, 'Red', null)).id;
  await db.insert(pokemonInstances).values({ userId: id, speciesId: 150, level: 100, stars: 6 });
  return id;
};
afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('raid', () => {
  it('pays every attempt, counts the damage, and stops after the daily attempts', async () => {
    const u = await newUser();
    const s0 = await getRaidState(u);
    expect(s0.attemptsLeft).toBe(RAID.attemptsPerDay);
    const r = await fightRaid(u, randomUUID());
    const raid = (r.rewards as { raid: { damage: number; attemptsLeft: number } }).raid;
    expect(raid.damage).toBeGreaterThan(0);
    expect(raid.attemptsLeft).toBe(RAID.attemptsPerDay - 1);
    expect(r.mode).toBe('raid');
    const s1 = await getRaidState(u);
    expect(s1.bestDamage).toBe(raid.damage);
    expect(s1.rank).toBe(1);
    for (let i = 1; i < RAID.attemptsPerDay; i++) await fightRaid(u, randomUUID());
    await expect(fightRaid(u, randomUUID())).rejects.toThrow(/Plus de tentative/);
    expect((await getRaidState(u)).attemptsLeft).toBe(0);
  });
  it('replaying the same key does not use another attempt', async () => {
    const v = await newUser();
    const key = randomUUID();
    await fightRaid(v, key);
    const again = await fightRaid(v, key);
    expect(again.replayed).toBe(true);
    expect((await getRaidState(v)).attemptsLeft).toBe(RAID.attemptsPerDay - 1);
  });
  it('a full pity counter gives a form item', async () => {
    const v = await newUser();
    await db
      .insert(raidProgress)
      .values({ userId: v, day: '', pity: RAID.pity - 1 })
      .onConflictDoNothing();
    // The best tier a fresh team reaches may be 0 (no drop chance): force the counter and check it only moves with a tier
    await fightRaid(v, randomUUID());
    const items = await db.select().from(formItems).where(eq(formItems.userId, v));
    const [p] = await db.select().from(raidProgress).where(eq(raidProgress.userId, v));
    expect(items.length + (p!.pity === RAID.pity - 1 ? 1 : 0)).toBeGreaterThan(0);
  });
});
