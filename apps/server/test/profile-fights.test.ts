import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { db, sql } from '../src/db/client';
import { battles, gachaLogs } from '../src/db/schema';
import { addPokedollars } from '../src/lib/economy';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import { getProfile } from '../src/modules/profile/service';

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('profile: fights dispatched by mode', () => {
  it('counts wins and defeats per mode, and groups the World fights against players', async () => {
    const u = (await upsertUser(`test:${randomUUID()}`, 'Fighter', null)).id;
    const row = (mode: string, winner: number) => ({
      userId: u,
      mode,
      ref: 'x',
      seed: 1,
      playerTeam: [],
      enemyTeam: [],
      winner,
      rewards: {},
    });
    await db
      .insert(battles)
      .values([
        row('grass', 0),
        row('grass', 0),
        row('grass', 1),
        row('gym', 0),
        row('tower', 1),
        row('camp', 0),
        row('boss', 1),
        row('raid', 0), // attack on a city: against a player
        row('field', 1), // attack on an army: against a player
        row('field', 0),
      ])
      .returning({ id: battles.id });
    const { pve } = await getProfile(u);
    expect(pve.byMode.grass).toEqual({ won: 2, lost: 1 });
    expect(pve.byMode.gym).toEqual({ won: 1, lost: 0 });
    expect(pve.byMode.tower).toEqual({ won: 0, lost: 1 });
    expect(pve.byMode.camp).toEqual({ won: 1, lost: 0 });
    expect(pve.byMode.boss).toEqual({ won: 0, lost: 1 });
    expect(pve.byMode.pvp).toEqual({ won: 2, lost: 1 });
    // the totals are the sum of every mode
    expect(pve.battlesWon).toBe(6);
    expect(pve.battlesLost).toBe(4);
  });

  it('counts the Balls opened by kind', async () => {
    const u = (await upsertUser(`test:${randomUUID()}`, 'Opener', null)).id;
    const log = (ballType: string) => ({
      userId: u,
      ballType,
      speciesId: 25,
      isShiny: false,
      rarity: 'common',
      rngAudit: {},
    });
    await db.insert(gachaLogs).values([log('poke'), log('poke'), log('poke'), log('master')]);
    const { stats } = await getProfile(u);
    expect(stats.ballsOpened).toEqual({ poke: 3, master: 1 });
  });

  it('counts the Pokédollars won since the beginning: credits only, never lowered by spending', async () => {
    const u = (await upsertUser(`test:${randomUUID()}`, 'Earner', null)).id;
    const start = (await getProfile(u)).pve.pokedollarsEarned;
    await db.transaction(async (tx) => {
      await addPokedollars(tx, u, 1000); // won
      await addPokedollars(tx, u, -300); // spent: does not lower the total
      await addPokedollars(tx, u, 20); // won
    });
    expect((await getProfile(u)).pve.pokedollarsEarned).toBe(start + 1020);
    // a refused debit (not enough money) changes nothing
    await expect(db.transaction((tx) => addPokedollars(tx, u, -999_999))).rejects.toThrow();
    expect((await getProfile(u)).pve.pokedollarsEarned).toBe(start + 1020);
  });
});
