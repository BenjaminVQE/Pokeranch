import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { db, sql } from '../src/db/client';
import { guildMembers, guilds } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import { getGuildHistory, getHistory, guildOf, postMessage } from '../src/modules/chat/service';

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('guild chat channel', () => {
  it('keeps the guild messages out of the global chat, and out of other guilds', async () => {
    const a = (await upsertUser(`test:${randomUUID()}`, 'Membre', null)).id;
    const loner = (await upsertUser(`test:${randomUUID()}`, 'Seul', null)).id;
    const [g] = await db
      .insert(guilds)
      .values({ name: `Chat ${randomUUID().slice(0, 6)}`, tag: 'CH', description: '' })
      .returning({ id: guilds.id });
    const [other] = await db
      .insert(guilds)
      .values({ name: `Autre ${randomUUID().slice(0, 6)}`, tag: 'AU', description: '' })
      .returning({ id: guilds.id });
    await db.insert(guildMembers).values({ userId: a, guildId: g!.id, role: 'leader' });
    expect(await guildOf(a)).toBe(g!.id);
    expect(await guildOf(loner)).toBeNull();

    const secret = `secret-${randomUUID()}`;
    await postMessage(a, secret, 'message', null, g!.id);
    const pub = `public-${randomUUID()}`;
    await postMessage(a, pub);

    expect((await getGuildHistory(g!.id)).map((m) => m.content)).toContain(secret);
    expect((await getGuildHistory(g!.id)).map((m) => m.content)).not.toContain(pub);
    expect((await getHistory()).map((m) => m.content)).toContain(pub);
    expect((await getHistory()).map((m) => m.content)).not.toContain(secret);
    expect(await getGuildHistory(other!.id)).toEqual([]);
  });
});
