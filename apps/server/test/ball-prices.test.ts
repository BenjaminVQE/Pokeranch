import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { BALLS, ballPricesOf, ballsPrice } from '@pokeranch/shared';
import { buildApp } from '../src/app';
import { db, sql } from '../src/db/client';
import { wallets } from '../src/db/schema';
import { redis } from '../src/lib/redis';

let app: Awaited<ReturnType<typeof buildApp>>;
const ip = () => `10.8.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const call = (method: 'GET' | 'POST', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { cookie }, remoteAddress: ip() });
const login = async (name: string) => {
  const r = await app.inject({
    method: 'POST',
    url: '/api/auth/dev-login',
    payload: { name },
    remoteAddress: ip(),
  });
  const cookie = `sid=${r.cookies.find((x) => x.name === 'sid')!.value}`;
  const me = await app.inject({
    method: 'GET',
    url: '/api/auth/me',
    headers: { cookie },
    remoteAddress: ip(),
  });
  return { cookie, id: me.json().user.id as string };
};

let admin: string;
let player: { cookie: string; id: string };
beforeAll(async () => {
  app = await buildApp();
  admin = (await login('AdminTest')).cookie;
  player = await login(`Joueur${randomUUID().slice(0, 5)}`);
  await db.update(wallets).set({ pokedollars: 10_000_000 }).where(eq(wallets.userId, player.id));
});
afterAll(async () => {
  await call('POST', '/api/admin/settings/ball-prices/reset', admin);
  await app.close();
  await sql.end();
  redis.disconnect();
});

const buy = (quantity: number) =>
  call('POST', '/api/shop/buy', player.cookie, { ball: 'poke', quantity, idempotencyKey: randomUUID() });

describe('Ball prices', () => {
  it('only an admin changes them, and a Ball that is not on sale has no price', async () => {
    expect(
      (await call('POST', '/api/admin/settings/ball-prices', player.cookie, { poke: 1, great: 1 }))
        .statusCode,
    ).toBe(404);
    const prices = ballPricesOf();
    expect(prices.poke).toBe(BALLS.poke.price);
    expect(prices.ultra).toBeNull();
    expect(prices.master).toBeNull();
  });

  it('the purchase uses the price an admin set, until the defaults are restored', async () => {
    expect((await buy(1)).json().spent).toBe(BALLS.poke.price);

    const set = await call('POST', '/api/admin/settings/ball-prices', admin, {
      poke: 250,
      great: BALLS.great.price,
    });
    expect(set.statusCode).toBe(200);
    expect(set.json().prices.poke).toBe(250);
    expect((await call('GET', '/api/shop/prices', player.cookie)).json().prices.poke).toBe(250);
    expect((await buy(3)).json().spent).toBe(750);
    expect((await buy(20)).json().spent).toBe(ballsPrice(250, 20));

    const back = await call('POST', '/api/admin/settings/ball-prices/reset', admin);
    expect(back.json().prices.poke).toBe(BALLS.poke.price);
    expect((await buy(1)).json().spent).toBe(BALLS.poke.price);
  });

  it('refuses a price that is zero, negative, fractional or missing', async () => {
    const bad = (b: object) =>
      call('POST', '/api/admin/settings/ball-prices', admin, b).then((r) => r.statusCode);
    expect(await bad({ poke: 0, great: 700 })).toBe(400);
    expect(await bad({ poke: -5, great: 700 })).toBe(400);
    expect(await bad({ poke: 10.5, great: 700 })).toBe(400);
    expect(await bad({ poke: 100 })).toBe(400);
  });
});
