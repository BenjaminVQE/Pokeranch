import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, sql } from '../src/db/client';
import { users } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('Professor Chen cinematics', () => {
  it('a new account has seen none of them', async () => {
    const id = (await upsertUser(`test:${randomUUID()}`, 'Chen', null)).id;
    const [u] = await db.select({ s: users.seenCinematics }).from(users).where(eq(users.id, id));
    expect(u!.s).toEqual([]);
  });
});
