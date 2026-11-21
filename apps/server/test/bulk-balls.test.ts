import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { BALLS, GACHA, ballsPrice } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { ballsInventory, wallets } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { openBalls } from '../src/modules/gacha/service';
import { upsertUser } from '../src/modules/auth/service';
import { buyBalls } from '../src/modules/player/service';

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});
const key = () => randomUUID();
const newUser = async () => (await upsertUser(`test:${randomUUID()}`, 'Lot', null)).id;
const poke = async (u: string) =>
  (await db.select().from(ballsInventory).where(eq(ballsInventory.userId, u))).find(
    (b) => b.ballType === 'poke',
  )!.quantity;

describe('any quantity of Balls', () => {
  it('prices a bulk with the discount only from the threshold', () => {
    const p = BALLS.poke.price!;
    expect(ballsPrice(p, 1)).toBe(p);
    expect(ballsPrice(p, GACHA.bulkDiscountFrom - 1)).toBe(p * (GACHA.bulkDiscountFrom - 1));
    expect(ballsPrice(p, 10)).toBe(Math.round(p * 10 * GACHA.bulkPriceFactor));
    expect(ballsPrice(p, 37)).toBe(Math.round(p * 37 * GACHA.bulkPriceFactor));
  });

  it('buys 7 then 25 Balls, paying the right total', async () => {
    const u = await newUser();
    await db.update(wallets).set({ pokedollars: 1_000_000 }).where(eq(wallets.userId, u));
    const p = BALLS.poke.price!;
    const a = await buyBalls(u, 'poke', 7, key());
    expect(a.spent).toBe(7 * p);
    const b = await buyBalls(u, 'poke', 25, key());
    expect(b.spent).toBe(ballsPrice(p, 25));
  });

  it('opens 3, 17 and 50 Balls at once with no guarantee, and uses exactly that many', async () => {
    const u = await newUser();
    await db.update(ballsInventory).set({ quantity: 200 }).where(eq(ballsInventory.userId, u));
    for (const n of [3, 17, 50]) {
      const before = await poke(u);
      const r = await openBalls(u, 'poke', n, key());
      expect(r.pulls).toHaveLength(n);
      expect(await poke(u)).toBe(before - n);
    }
    await expect(openBalls(u, 'poke', 500, key())).rejects.toThrow(); // more than owned
  });
});
