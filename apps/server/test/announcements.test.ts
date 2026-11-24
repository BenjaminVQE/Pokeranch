import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { sql } from '../src/db/client';
import { redis } from '../src/lib/redis';

let app: Awaited<ReturnType<typeof buildApp>>;
const ip = () => `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { cookie }, remoteAddress: ip() });
const login = async (name: string) => {
  const r = await app.inject({
    method: 'POST',
    url: '/api/auth/dev-login',
    payload: { name },
    remoteAddress: ip(),
  });
  return `sid=${r.cookies.find((x) => x.name === 'sid')!.value}`;
};

let admin: string;
let player: string;
const made: string[] = [];
beforeAll(async () => {
  app = await buildApp();
  admin = await login('AdminTest');
  player = await login(`Joueur${randomUUID().slice(0, 5)}`);
});
afterAll(async () => {
  for (const id of made) await call('DELETE', `/api/admin/announcements/${id}`, admin);
  await app.close();
  await sql.end();
  redis.disconnect();
});

describe('announcements', () => {
  it('only an admin manages them, and a visitor cannot read the live list', async () => {
    expect((await call('GET', '/api/admin/announcements', player)).statusCode).toBe(404);
    expect(
      (await call('POST', '/api/admin/announcements', player, { title: 'x', body: 'y' })).statusCode,
    ).toBe(404);
    expect(
      (await app.inject({ method: 'GET', url: '/api/announcements', remoteAddress: ip() })).statusCode,
    ).toBe(401);
  });

  it('a published announcement reaches players until it is switched off, expired or deleted', async () => {
    const created = await call('POST', '/api/admin/announcements', admin, {
      title: 'Test annonce',
      body: 'Ligne 1\nLigne 2',
      kind: 'event',
    });
    expect(created.statusCode).toBe(200);
    const a = created.json().item;
    made.push(a.id);
    expect(a.rev).toBe(1);
    const live = async () =>
      (await call('GET', '/api/announcements', player)).json().items.map((x: { id: string }) => x.id);
    // the live setting is cached a few seconds: wait it out between changes
    const settle = () => new Promise((r) => setTimeout(r, 5200));
    await settle();
    expect(await live()).toContain(a.id);

    await call('PATCH', `/api/admin/announcements/${a.id}`, admin, { active: false });
    await settle();
    expect(await live()).not.toContain(a.id);

    const back = await call('PATCH', `/api/admin/announcements/${a.id}`, admin, {
      active: true,
      republish: true,
    });
    expect(back.json().item.rev).toBe(2);
    await call('PATCH', `/api/admin/announcements/${a.id}`, admin, {
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    await settle();
    expect(await live()).not.toContain(a.id);

    expect((await call('DELETE', `/api/admin/announcements/${a.id}`, admin)).statusCode).toBe(200);
    made.pop();
    expect(
      (await call('PATCH', `/api/admin/announcements/${a.id}`, admin, { active: true })).statusCode,
    ).toBe(404);
  }, 40_000);

  it('refuses an empty or too long message', async () => {
    expect((await call('POST', '/api/admin/announcements', admin, { title: '', body: 'x' })).statusCode).toBe(
      400,
    );
    expect(
      (await call('POST', '/api/admin/announcements', admin, { title: 'x', body: 'a'.repeat(1501) }))
        .statusCode,
    ).toBe(400);
  });
});
