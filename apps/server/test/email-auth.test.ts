import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, sql } from '../src/db/client';
import { authCredentials, passwordResets, users, wallets } from '../src/db/schema';
import { buildApp } from '../src/app';
import { outbox } from '../src/lib/mailer';
import { redis } from '../src/lib/redis';
import { hashPassword, verifyPassword } from '../src/modules/auth/password';

let app: Awaited<ReturnType<typeof buildApp>>;
const mail = () => `joueur-${randomUUID().slice(0, 8)}@example.com`;
const post = (url: string, payload: object, cookie?: string) =>
  app.inject({
    method: 'POST',
    url,
    payload,
    headers: cookie ? { cookie } : {},
    remoteAddress: `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
  });
const sid = (res: { cookies: { name: string; value: string }[] }) => {
  const c = res.cookies.find((x) => x.name === 'sid');
  return c ? `sid=${c.value}` : undefined;
};
const tokenFrom = (m: { text: string }) => /\?reset=([\w-]+)/.exec(m.text)![1]!;

beforeAll(async () => {
  app = await buildApp();
});
afterAll(async () => {
  await app.close();
  await sql.end();
  redis.disconnect();
});

describe('password hashing', () => {
  it('verifies the right password only, and never stores it', async () => {
    const h = await hashPassword('correct horse battery');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(h).not.toContain('correct');
    expect(await verifyPassword('correct horse battery', h)).toBe(true);
    expect(await verifyPassword('correct horse batterz', h)).toBe(false);
    expect(await hashPassword('correct horse battery')).not.toBe(h); // salted
  });
});

describe('e-mail accounts', () => {
  it('registers, gets the starting kit, and can log in again with the same password', async () => {
    const email = mail();
    const reg = await post('/api/auth/register', {
      email: email.toUpperCase(),
      password: 'motdepasse1',
      pseudo: 'Régis',
    });
    expect(reg.statusCode).toBe(200);
    const cookie = sid(reg)!;
    const me = (await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } })).json();
    expect(me.user).toMatchObject({ pseudo: 'Régis', hasPassword: true });
    const [w] = await db.select().from(wallets).where(eq(wallets.userId, me.user.id));
    expect(w).toBeTruthy();
    // The e-mail is kept lower-cased, the password only as a hash
    const [cred] = await db.select().from(authCredentials).where(eq(authCredentials.userId, me.user.id));
    expect(cred!.email).toBe(email);
    expect(cred!.passwordHash).not.toContain('motdepasse1');
    const login = await post('/api/auth/login', { email, password: 'motdepasse1' });
    expect(login.statusCode).toBe(200);
    expect(sid(login)).toBeTruthy();
  });

  it('refuses a second account with the same e-mail, a weak password and a bad address', async () => {
    const email = mail();
    await post('/api/auth/register', { email, password: 'motdepasse1', pseudo: 'Un' });
    expect(
      (await post('/api/auth/register', { email, password: 'autremotdepasse', pseudo: 'Deux' })).statusCode,
    ).toBe(409);
    expect(
      (await post('/api/auth/register', { email: mail(), password: 'court', pseudo: 'Trois' })).statusCode,
    ).toBe(400);
    expect(
      (await post('/api/auth/register', { email: 'pas-un-email', password: 'motdepasse1', pseudo: 'Quatre' }))
        .statusCode,
    ).toBe(400);
  });

  it('says the same thing for a wrong password and an unknown address', async () => {
    const email = mail();
    await post('/api/auth/register', { email, password: 'motdepasse1', pseudo: 'Cinq' });
    const wrong = await post('/api/auth/login', { email, password: 'faux-mot-de-passe' });
    const unknown = await post('/api/auth/login', { email: mail(), password: 'motdepasse1' });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json().error).toBe(unknown.json().error);
    expect(sid(wrong)).toBeUndefined();
  });

  it('pauses an account after too many wrong passwords, even for the right one', async () => {
    const email = mail();
    await post('/api/auth/register', { email, password: 'motdepasse1', pseudo: 'Six' });
    for (let i = 0; i < 8; i++) await post('/api/auth/login', { email, password: `faux-${i}-mdp-x` });
    expect((await post('/api/auth/login', { email, password: 'motdepasse1' })).statusCode).toBe(429);
    await redis.del(`loginfail:${email}`);
  });
});

describe('lost password', () => {
  it('mails a single-use link, the new password works, the old one and the link do not', async () => {
    const email = mail();
    const reg = await post('/api/auth/register', { email, password: 'ancienmdp1', pseudo: 'Sept' });
    const oldSession = sid(reg)!;
    outbox.length = 0;
    const res = await post('/api/auth/forgot', { email });
    expect(res.json()).toEqual({ ok: true });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe(email);
    const token = tokenFrom(outbox[0]!);
    // Only a hash of the token is stored
    const rows = await db.select().from(passwordResets);
    expect(rows.some((r) => r.tokenHash === token)).toBe(false);

    const done = await post('/api/auth/reset', { token, password: 'nouveaumdp2' });
    expect(done.statusCode).toBe(200);
    expect(sid(done)).toBeTruthy(); // signed in by the link
    expect((await post('/api/auth/login', { email, password: 'nouveaumdp2' })).statusCode).toBe(200);
    expect((await post('/api/auth/login', { email, password: 'ancienmdp1' })).statusCode).toBe(401);
    // Spent link, and the session opened before the change is gone
    expect((await post('/api/auth/reset', { token, password: 'encoreunautre3' })).statusCode).toBe(400);
    expect(
      (await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: oldSession } })).json().user,
    ).toBeNull();
  });

  it('answers the same for an unknown address and sends nothing', async () => {
    outbox.length = 0;
    const res = await post('/api/auth/forgot', { email: mail() });
    expect(res.json()).toEqual({ ok: true });
    expect(outbox).toHaveLength(0);
  });

  it('only the latest link works, and an expired one does not', async () => {
    const email = mail();
    await post('/api/auth/register', { email, password: 'motdepasse1', pseudo: 'Huit' });
    outbox.length = 0;
    await post('/api/auth/forgot', { email });
    await post('/api/auth/forgot', { email });
    const [first, second] = outbox.map(tokenFrom);
    expect((await post('/api/auth/reset', { token: first!, password: 'nouveaumdp3' })).statusCode).toBe(400);
    await db
      .update(passwordResets)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(passwordResets.tokenHash, (await import('../src/modules/auth/password')).hashToken(second!)));
    expect((await post('/api/auth/reset', { token: second!, password: 'nouveaumdp3' })).statusCode).toBe(400);
    expect(
      (await post('/api/auth/reset', { token: 'x'.repeat(43), password: 'nouveaumdp3' })).statusCode,
    ).toBe(400);
  });

  it('limits the mails sent to one address per hour', async () => {
    const email = mail();
    await post('/api/auth/register', { email, password: 'motdepasse1', pseudo: 'Neuf' });
    outbox.length = 0;
    for (let i = 0; i < 6; i++) await post('/api/auth/forgot', { email });
    expect(outbox).toHaveLength(3);
    await redis.del(`resetmail:${email}`);
  });
});

describe('changing the password while signed in', () => {
  it('needs the current password, keeps this session, signs the others out', async () => {
    const email = mail();
    const a = sid(await post('/api/auth/register', { email, password: 'motdepasse1', pseudo: 'Dix' }))!;
    const b = sid(await post('/api/auth/login', { email, password: 'motdepasse1' }))!;
    expect(
      (await post('/api/auth/password', { current: 'mauvais-mdp', password: 'nouveaumdp4' }, a)).statusCode,
    ).toBe(401);
    expect(
      (await post('/api/auth/password', { current: 'motdepasse1', password: 'nouveaumdp4' }, a)).statusCode,
    ).toBe(200);
    expect(
      (await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: a } })).json().user,
    ).not.toBeNull();
    expect(
      (await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: b } })).json().user,
    ).toBeNull();
    expect((await post('/api/auth/login', { email, password: 'nouveaumdp4' })).statusCode).toBe(200);
  });

  it('is refused for a Google / Discord player, who has no password', async () => {
    const dev = await post('/api/auth/dev-login', { name: `Dev${randomUUID().slice(0, 5)}` });
    const res = await post('/api/auth/password', { current: 'x', password: 'nouveaumdp5' }, sid(dev));
    expect(res.statusCode).toBe(400);
    expect((await db.select().from(users).where(eq(users.pseudo, 'nobody'))).length).toBe(0);
  });
});
