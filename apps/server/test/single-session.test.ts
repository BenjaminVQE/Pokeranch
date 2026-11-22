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
