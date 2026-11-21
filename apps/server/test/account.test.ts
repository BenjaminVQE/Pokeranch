import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, sql } from '../src/db/client';
import {
  armies,
  chatMessages,
  cities,
  guildMembers,
  guilds,
  pokemonInstances,
  users,
  wallets,
} from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { deleteAccount } from '../src/modules/account/service';
import { upsertUser } from '../src/modules/auth/service';
import { createGuild } from '../src/modules/guild/service';
import { getWorldState } from '../src/modules/world/service';

const key = () => randomUUID();
const newUser = async () => {
  const id = (await upsertUser(`test:${randomUUID()}`, 'Red', null)).id;
  await db.update(wallets).set({ pokedollars: 100_000 }).where(eq(wallets.userId, id));
  return id;
};
const exists = async (id: string) => (await db.select().from(users).where(eq(users.id, id))).length === 1;

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('Account deletion', () => {
  it('erases the account and everything that belongs to it', async () => {
    const u = await newUser();
    await getWorldState(u);
    await db.insert(pokemonInstances).values({ userId: u, speciesId: 25, level: 10 });
    await db.insert(chatMessages).values({ userId: u, content: 'salut', type: 'message' });
    await redis.zadd('lb:pokedex', 12, u);
    await redis.zadd('lb:weekly:2099-01-01', 5, u);
    expect(await redis.zscore('lb:pokedex', u)).not.toBeNull();

    await deleteAccount(u);

    expect(await exists(u)).toBe(false);
    expect(await db.select().from(wallets).where(eq(wallets.userId, u))).toHaveLength(0);
    expect(await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, u))).toHaveLength(0);
    expect(await db.select().from(cities).where(eq(cities.userId, u))).toHaveLength(0);
    expect(await db.select().from(armies).where(eq(armies.userId, u))).toHaveLength(0);
    expect(await db.select().from(chatMessages).where(eq(chatMessages.userId, u))).toHaveLength(0);
    expect(await redis.zscore('lb:pokedex', u)).toBeNull();
    expect(await redis.zscore('lb:weekly:2099-01-01', u)).toBeNull();
    await redis.del('lb:weekly:2099-01-01');
  });

  it('a lone guild leader closes the guild', async () => {
    const u = await newUser();
    const { guildId } = await createGuild(
      u,
      { name: `Seul ${randomUUID().slice(0, 6)}`, tag: 'SL', description: '' },
      key(),
    );
    await deleteAccount(u);
    expect(await db.select().from(guilds).where(eq(guilds.id, guildId))).toHaveLength(0);
  });

  it('a leader with members must hand over first; a simple member just leaves', async () => {
    const leader = await newUser();
    const mate = await newUser();
    const { guildId } = await createGuild(
      leader,
      { name: `Duo ${randomUUID().slice(0, 6)}`, tag: 'DU', description: '' },
      key(),
    );
    await db.insert(guildMembers).values({ userId: mate, guildId, role: 'member' });
    await expect(deleteAccount(leader)).rejects.toThrow(/passe d’abord la main/);
    expect(await exists(leader)).toBe(true);
    await deleteAccount(mate);
    expect(await exists(mate)).toBe(false);
    expect(
      (await db.select().from(guildMembers).where(eq(guildMembers.guildId, guildId))).map((m) => m.userId),
    ).toEqual([leader]);
    // Now alone, the leader can go
    await deleteAccount(leader);
    expect(await exists(leader)).toBe(false);
  });

  it('an unknown account is refused', async () => {
    await expect(deleteAccount(randomUUID())).rejects.toThrow(/introuvable/);
  });
});
