import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { STARTER_CHOICES } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { pokemonInstances } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import { chooseStarter } from '../src/modules/player/starter';

const newUser = async () => (await upsertUser(`test:${randomUUID()}`, 'Regis', null)).id;
const mons = (u: string) => db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, u));

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('starter', () => {
  it('offers the 27 base starters of every region', () => {
    expect(STARTER_CHOICES).toHaveLength(27);
    expect(STARTER_CHOICES).toEqual(expect.arrayContaining([1, 4, 7, 152, 906, 909, 912]));
    expect(STARTER_CHOICES).not.toContain(6);
  });

  it('gives the chosen starter, locked, and registers it in the Pokédex', async () => {
    const u = await newUser();
    const r = await chooseStarter(u, 4);
    expect(r.pull).toMatchObject({ speciesId: 4, isNewSpecies: true });
    const list = await mons(u);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ speciesId: 4, locked: true });
  });

  it('refuses non-starters and evolved starters', async () => {
    const u = await newUser();
    await expect(chooseStarter(u, 150)).rejects.toThrow();
    await expect(chooseStarter(u, 6)).rejects.toThrow();
  });

  it('only one starter, even with concurrent requests', async () => {
    const u = await newUser();
    const rs = await Promise.allSettled([1, 4, 7, 1, 4].map((id) => chooseStarter(u, id)));
    expect(rs.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await mons(u)).toHaveLength(1);
    await expect(chooseStarter(u, 7)).rejects.toThrow(/déjà/);
  });
});
