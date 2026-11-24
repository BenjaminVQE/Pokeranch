import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { db, sql } from '../src/db/client';
import { battles, gachaLogs } from '../src/db/schema';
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

  it('adds up the Pokédollars won in fights since the beginning', async () => {
    const u = (await upsertUser(`test:${randomUUID()}`, 'Rich', null)).id;
    const row = (mode: string, rewards: Record<string, unknown>) => ({
      userId: u,
      mode,
      ref: 'x',
      seed: 1,
      playerTeam: [],
      enemyTeam: [],
      winner: 0,
      rewards,
    });
    await db.insert(battles).values([
      row('grass', { pokedollars: 120 }),
      row('gym', { pokedollars: 5000, badge: 1 }),
      row('tower', { pokedollars: 0 }),
      row('boss', { xp: 10 }), // no Pokédollars in this one
    ]);
    expect((await getProfile(u)).pve.fightPokedollars).toBe(5120);
    expect(
      (await getProfile((await upsertUser(`test:${randomUUID()}`, 'Poor', null)).id)).pve.fightPokedollars,
    ).toBe(0);
  });
});
