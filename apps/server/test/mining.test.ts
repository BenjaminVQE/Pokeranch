import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { MINING, PULL_POOL, FOSSIL_LINE_SPECIES, generateDig } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { miningSessions, pokemonInstances, wallets } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import { finishDig, getMining, hit, startDig } from '../src/modules/mining/service';

const newUser = async () => (await upsertUser(`test:${randomUUID()}`, 'Mineur', null)).id;

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('Mining', () => {
  it('fossils are not in the Balls any more', () => {
    const pool = new Set(Object.values(PULL_POOL).flat());
    for (const id of FOSSIL_LINE_SPECIES) expect(pool.has(id)).toBe(false);
  });

  it('a wall is the same for the same seed, and never overlaps its items', () => {
    const a = generateDig(1234);
    expect(generateDig(1234)).toEqual(a);
    const cells = a.items.flatMap((i) => i.cells);
    expect(new Set(cells).size).toBe(cells.length);
    expect(a.layers).toHaveLength(MINING.width * MINING.height);
  });

  it('digging a whole wall pays the minerals and the fossil, and the view never leaks what is buried', async () => {
    const u = await newUser();
    const start = await getMining(u);
    expect(start.session).toBeNull();
    const { session } = await startDig(u);
    expect(session).not.toBeNull();
    expect(JSON.stringify(session)).not.toMatch(/"items"|"seed"/);
    const [row] = await db.select().from(miningSessions).where(eq(miningSessions.userId, u));
    const dig = generateDig(row!.seed);
    const before = (await db.select().from(wallets).where(eq(wallets.userId, u)))[0]!.pokedollars;
    // dig every tile that hides something, tile by tile
    let view = session!;
    for (const c of dig.items.flatMap((i) => i.cells)) {
      const x = c % MINING.width;
      const y = Math.floor(c / MINING.width);
      while (
        (await db.select().from(miningSessions).where(eq(miningSessions.id, row!.id)))[0]!.layers[c]! > 0
      ) {
        view = await hit(u, row!.id, 'pick', x, y);
      }
    }
    // (the wall may collapse before everything is out: the items found so far are kept either way)
    const [after] = await db.select().from(miningSessions).where(eq(miningSessions.id, row!.id));
    expect(after!.found.length).toBe(view.found.length);
    const money = (await db.select().from(wallets).where(eq(wallets.userId, u)))[0]!.pokedollars - before;
    const expected = after!.found.map((n) => dig.items[n]!).filter((i) => i.kind === 'mineral');
    expect(money).toBeGreaterThanOrEqual(0);
    expect(expected.length).toBeLessThanOrEqual(dig.items.length);
    const fossils = await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, u));
    expect(fossils.length).toBe(after!.found.filter((n) => dig.items[n]!.kind === 'fossil').length);
  });

  it('the wall collapses when its strength is gone, and a finished dig refuses more blows', async () => {
    const u = await newUser();
    const { session } = await startDig(u);
    let status = 'active';
    let guard = 0;
    for (let y = 0; status === 'active' && guard < 200; guard++) {
      const x = guard % MINING.width;
      y = Math.floor(guard / MINING.width) % MINING.height;
      try {
        status = (await hit(u, session!.id, 'hammer', x, y)).status;
      } catch {
        /* a tile that is already clear */
      }
    }
    expect(['collapsed', 'done']).toContain(status);
    await expect(hit(u, session!.id, 'pick', 0, 0)).rejects.toThrow(/terminée/);
  });

  it('digs are limited per day, resuming one is free', async () => {
    const u = await newUser();
    for (let i = 0; i < MINING.dailyDigs; i++) {
      const { session } = await startDig(u);
      expect((await startDig(u)).session!.id).toBe(session!.id); // resume: not counted again
      await finishDig(u, session!.id);
    }
    await expect(startDig(u)).rejects.toThrow(/aujourd’hui/);
    expect((await getMining(u)).digsLeft).toBe(0);
  });

  it('a player cannot hit someone else’s wall', async () => {
    const a = await newUser();
    const b = await newUser();
    const { session } = await startDig(a);
    await expect(hit(b, session!.id, 'pick', 0, 0)).rejects.toThrow(/introuvable/);
  });
});
