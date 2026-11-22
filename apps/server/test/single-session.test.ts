import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from '../src/db/client';
import { buildApp } from '../src/app';
import { env } from '../src/env';
import { redis } from '../src/lib/redis';

let app: Awaited<ReturnType<typeof buildApp>>;
const ip = () => `10.2.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const login = async (name: string) => {
  const r = await app.inject({
    method: 'POST',
    url: '/api/auth/dev-login',
    payload: { name },
    remoteAddress: ip(),
  });
  return `sid=${r.cookies.find((x) => x.name === 'sid')!.value}`;
};
const me = async (cookie: string) =>
  (await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie }, remoteAddress: ip() })).json()
    .user;

beforeAll(async () => {
  app = await buildApp();
});
afterAll(async () => {
  env.SINGLE_SESSION = false;
  await app.close();
  await sql.end();
  redis.disconnect();
});

describe('one session per account', () => {
  it('signing in somewhere else signs the other places out', async () => {
    env.SINGLE_SESSION = true;
    const name = `Solo${randomUUID().slice(0, 6)}`;
    const first = await login(name);
    expect((await me(first))?.pseudo).toBe(name);
    const second = await login(name); // another device
    expect(await me(first)).toBeNull(); // the first one is out
    expect((await me(second))?.pseudo).toBe(name);
    // an API call of the old session is refused
    const r = await app.inject({
      method: 'GET',
      url: '/api/player/state',
      headers: { cookie: first },
      remoteAddress: ip(),
    });
    expect(r.statusCode).toBe(401);
    // another player is not affected
    const other = await login(`Autre${randomUUID().slice(0, 6)}`);
    expect(await me(other)).not.toBeNull();
    expect(await me(second)).not.toBeNull();
  });

  it('can be switched off (several sessions then live together)', async () => {
    env.SINGLE_SESSION = false;
    const name = `Duo${randomUUID().slice(0, 6)}`;
    const a = await login(name);
    const b = await login(name);
    expect(await me(a)).not.toBeNull();
    expect(await me(b)).not.toBeNull();
  });
});

describe('one window at a time', () => {
  it('a second window is refused until it takes over; a window that closes gives up its place', async () => {
    env.SINGLE_WINDOW = true;
    try {
      const cookie = await login(`Fenetre${randomUUID().slice(0, 6)}`);
      const call = (method: 'GET' | 'POST', url: string, win: string | null, payload?: object) =>
        app.inject({
          method,
          url,
          payload,
          headers: { cookie, ...(win ? { 'x-client-id': win } : {}) },
          remoteAddress: ip(),
        });
      // The first window gets the place
      expect((await call('GET', '/api/player/state', 'A')).statusCode).toBe(200);
      expect((await call('GET', '/api/player/state', 'A')).statusCode).toBe(200);
      // A second one is refused, with a code the game understands
      const refused = await call('GET', '/api/player/state', 'B');
      expect(refused.statusCode).toBe(409);
      expect(refused.json()).toMatchObject({ code: 'other_window' });
      expect((await call('GET', '/api/session/ping', 'B')).statusCode).toBe(409);
      // A request without a window id (a script, the tests) is not concerned
      expect((await call('GET', '/api/player/state', null)).statusCode).toBe(200);
      // B takes over: now it is A that is refused
      expect((await call('POST', '/api/session/takeover', 'B')).statusCode).toBe(200);
      expect((await call('GET', '/api/player/state', 'B')).statusCode).toBe(200);
      expect((await call('GET', '/api/player/state', 'A')).statusCode).toBe(409);
      // A window that is not the active one cannot release the place of the active one
      await call('POST', '/api/session/release', 'A', { clientId: 'A' });
      expect((await call('GET', '/api/player/state', 'A')).statusCode).toBe(409);
      // The active one closes: the place is free
      await call('POST', '/api/session/release', 'B', { clientId: 'B' });
      expect((await call('GET', '/api/player/state', 'A')).statusCode).toBe(200);
    } finally {
      env.SINGLE_WINDOW = false;
    }
  });
});
