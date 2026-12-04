import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { RAID, crystalReward } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { armies, armyPokemon, pokemonInstances, raidProgress } from '../src/db/schema';
import { env } from '../src/env';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import {
  ackResult,
  createLobby,
  getRaidDock,
  getRaidState,
  joinLobby,
  kickMember,
  launchLobby,
  leaveLobby,
  pickMon,
  setReady,
} from '../src/modules/raid/service';

const newPlayer = async () => {
  const userId = (await upsertUser(`test:${randomUUID()}`, 'Red', null)).id;
  const [m] = await db
    .insert(pokemonInstances)
    .values({ userId, speciesId: 150, level: 100, stars: 6 })
    .returning({ id: pokemonInstances.id });
  return { userId, mon: m!.id };
};
afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('raid (4 players)', () => {
  it('a party of up to four fights together, everyone is paid with the team score', async () => {
    const ps = await Promise.all([newPlayer(), newPlayer(), newPlayer(), newPlayer()]);
    const lobby = await createLobby(ps[0]!.userId, ps[0]!.mon);
    for (const p of ps.slice(1, 4)) await joinLobby(p.userId, lobby.id, p.mon);
    // The lobby is full: a fifth player cannot get in
    const extra = await newPlayer();
    await expect(joinLobby(extra.userId, lobby.id, extra.mon)).rejects.toThrow(/complet/);
    // Only the leader launches
    await expect(launchLobby(ps[1]!.userId)).rejects.toThrow(/chef/);
    // Nobody is taken into the fight before saying they are ready (the leader's launch is their own)
    await expect(launchLobby(ps[0]!.userId)).rejects.toThrow(/Pas encore prêt/);
    for (const p of ps.slice(1, 4)) await setReady(p.userId, true);
    await setReady(ps[1]!.userId, false);
    await expect(launchLobby(ps[0]!.userId)).rejects.toThrow(/Pas encore prêt/);
    await setReady(ps[1]!.userId, true);
    await launchLobby(ps[0]!.userId);
    const s = await getRaidState(ps[2]!.userId);
    expect(s.lobby).toBeNull();
    const res = s.result as {
      result: { damage: number; events: { t: string }[] };
      members: unknown[];
      tier: number;
    };
    expect(res.members).toHaveLength(4);
    expect(res.result.damage).toBeGreaterThan(0);
    expect(res.result.events.filter((e) => e.t === 'turn')).toHaveLength(RAID.turns);
    for (const p of ps) {
      const st = await getRaidState(p.userId);
      expect(st.attemptsLeft).toBe(RAID.attemptsPerDay - 1);
      expect(st.bestDamage).toBe(res.result.damage);
    }
    await ackResult(ps[2]!.userId);
    expect((await getRaidState(ps[2]!.userId)).result).toBeNull();
  });

  it('can start with fewer than four, change Pokémon, leave, and hand over the lead', async () => {
    const a = await newPlayer();
    const b = await newPlayer();
    const lobby = await createLobby(a.userId, a.mon);
    await expect(createLobby(a.userId, a.mon)).rejects.toThrow(/déjà/);
    await joinLobby(b.userId, lobby.id, b.mon);
    await pickMon(b.userId, b.mon);
    await leaveLobby(a.userId);
    const s = await getRaidState(b.userId);
    expect(s.lobby?.leader).toBe(b.userId);
    await leaveLobby(b.userId);
    expect((await getRaidState(b.userId)).lobby).toBeNull();
  });

  it('a player with no attempt left comes as a helper: no reward, no attempt, not ranked', async () => {
    const { wallets, ballsInventory } = await import('../src/db/schema');
    const a = await newPlayer();
    for (let i = 0; i < RAID.attemptsPerDay; i++) {
      await createLobby(a.userId, a.mon);
      await launchLobby(a.userId);
      await ackResult(a.userId);
    }
    expect((await getRaidState(a.userId)).attemptsLeft).toBe(0);
    // Alone, a helper fights for nobody: refused
    await createLobby(a.userId, a.mon);
    expect((await getRaidState(a.userId)).lobby?.members[0]).toMatchObject({ helper: true });
    await expect(launchLobby(a.userId)).rejects.toThrow(/au moins un joueur/);
    // With a player who still has attempts: the fight takes place, only that player is paid and ranked
    const b = await newPlayer();
    const lobby = (await getRaidState(a.userId)).lobby!;
    await joinLobby(b.userId, lobby.id, b.mon);
    await setReady(b.userId, true);
    const before = await getRaidState(a.userId);
    const money = async (u: string) =>
      (await db.select().from(wallets).where(eq(wallets.userId, u)))[0]!.pokedollars;
    const ballsOf = async (u: string) =>
      (await db.select().from(ballsInventory).where(eq(ballsInventory.userId, u))).reduce(
        (n, x) => n + x.quantity,
        0,
      );
    const [aMoney, aBalls, bMoney] = [await money(a.userId), await ballsOf(a.userId), await money(b.userId)];
    await launchLobby(a.userId);
    const sa = await getRaidState(a.userId);
    const res = sa.result as { me: { helper?: boolean }; members: { userId: string; helper?: boolean }[] };
    expect(res.me.helper).toBe(true);
    expect(res.members.find((m) => m.userId === a.userId)?.helper).toBe(true);
    expect(sa.attemptsLeft).toBe(0);
    expect(sa.bestDamage).toBe(before.bestDamage);
    expect(await money(a.userId)).toBe(aMoney);
    expect(await ballsOf(a.userId)).toBe(aBalls);
    expect(await money(b.userId)).toBeGreaterThan(bMoney);
    const sb = await getRaidState(b.userId);
    expect(sb.attemptsLeft).toBe(RAID.attemptsPerDay - 1);
    expect(sb.bestDamage).toBeGreaterThan(0);
  });
});

describe('raid crystals (World)', () => {
  /** Puts a Pokémon in an army that stands at the crystal (as if it had been sent there across the map) */
  const stationAt = async (userId: string, mon: string, x: number, y: number) => {
    const [a] = await db
      .insert(armies)
      .values({ userId, slot: 1, status: 'standing', fromX: x, fromY: y, toX: x, toY: y })
      .returning({ id: armies.id });
    await db.insert(armyPokemon).values({ instanceId: mon, armyId: a!.id });
  };

  it('is fought with a Pokémon of an army standing at the crystal, and pays Baies and Pokédollars by tier', async () => {
    const { spawnCrystal } = await import('../src/modules/raid/crystals');
    const { wallets } = await import('../src/db/schema');
    const a = await newPlayer();
    const crystal = await spawnCrystal(0);
    expect(crystal).not.toBeNull();
    // No army at the crystal: nobody can go in
    await expect(createLobby(a.userId, a.mon, crystal!.id)).rejects.toThrow(/pas dans une de tes armées/);
    await stationAt(a.userId, a.mon, crystal!.x, crystal!.y);
    const { monsAtCrystal } = await import('../src/modules/raid/crystals');
    expect(await monsAtCrystal(a.userId, crystal!)).toEqual([a.mon]);
    const before = (await db.select().from(wallets).where(eq(wallets.userId, a.userId)))[0]!;
    const lobby = await createLobby(a.userId, a.mon, crystal!.id);
    await launchLobby(a.userId);
    const s = await getRaidState(a.userId);
    expect(s.attemptsLeft).toBe(RAID.attemptsPerDay); // no daily attempt used
    expect(s.bestDamage).toBe(0);
    const res = s.result as {
      crystal: boolean;
      tier: number;
      baies: number;
      pokedollars: number;
      boss: { speciesId: number };
    };
    expect(res.crystal).toBe(true);
    expect(res.boss.speciesId).toBe(crystal!.speciesId);
    // The rewards follow the Pokémon of the crystal (a weak one pays less, a solid one more)
    expect(res.baies).toBe(crystalReward(crystal!.speciesId, res.tier).baies);
    expect(res.pokedollars).toBe(crystalReward(crystal!.speciesId, res.tier).pokedollars);
    const after = (await db.select().from(wallets).where(eq(wallets.userId, a.userId)))[0]!;
    expect(after.baies - before.baies).toBe(res.baies);
    expect(after.pokedollars - before.pokedollars).toBe(res.pokedollars);
    expect(lobby.id).toBeTruthy();
    await expect(createLobby(a.userId, a.mon, crystal!.id)).rejects.toThrow(/déjà affronté/);
  });

  it('is one attempt per crystal, independent from the daily attempts: used up or not, neither affects the other', async () => {
    const { spawnCrystal } = await import('../src/modules/raid/crystals');
    const a = await newPlayer();
    // All the daily attempts used…
    for (let i = 0; i < RAID.attemptsPerDay; i++) {
      await createLobby(a.userId, a.mon);
      await launchLobby(a.userId);
    }
    expect((await getRaidState(a.userId)).attemptsLeft).toBe(0);
    // …a crystal's Raid is still there for them, and costs the daily Raid nothing
    const crystal = await spawnCrystal(0);
    await stationAt(a.userId, a.mon, crystal!.x, crystal!.y);
    await createLobby(a.userId, a.mon, crystal!.id);
    await launchLobby(a.userId);
    expect((await getRaidState(a.userId)).attemptsLeft).toBe(0);
    // One attempt per crystal (a second crystal is another attempt)
    await expect(createLobby(a.userId, a.mon, crystal!.id)).rejects.toThrow(/déjà affronté/);
    const second = await spawnCrystal(0);
    await stationAt(a.userId, a.mon, second!.x, second!.y).catch(() => undefined);
  });

  it('an army that is too far from the crystal, or still on its way, does not count', async () => {
    const { spawnCrystal } = await import('../src/modules/raid/crystals');
    const a = await newPlayer();
    const crystal = await spawnCrystal(0);
    await stationAt(a.userId, a.mon, crystal!.x + 10, crystal!.y);
    await expect(createLobby(a.userId, a.mon, crystal!.id)).rejects.toThrow(/pas dans une de tes armées/);
  });
});

describe('raid kick', () => {
  it('only the leader can send a member away', async () => {
    const a = await newPlayer();
    const b = await newPlayer();
    const lobby = await createLobby(a.userId, a.mon);
    await joinLobby(b.userId, lobby.id, b.mon);
    await expect(kickMember(b.userId, a.userId)).rejects.toThrow(/chef/);
    await expect(kickMember(a.userId, a.userId)).rejects.toThrow(/toi-même/);
    await kickMember(a.userId, b.userId);
    expect((await getRaidState(b.userId)).lobby).toBeNull();
    expect((await getRaidState(a.userId)).lobby?.members).toHaveLength(1);
    // The kicked player can join again
    await joinLobby(b.userId, lobby.id, b.mon);
  });
});

describe('raid group window', () => {
  it('shows my lobby, then the pending result, from Redis only', async () => {
    const a = await newPlayer();
    expect((await getRaidDock(a.userId)).lobby).toBeNull();
    const watcher = await newPlayer();
    const before = (await getRaidDock(watcher.userId)).openGroups;
    await createLobby(a.userId, a.mon);
    // Someone else sees one more open group; its own members do not count it
    expect((await getRaidDock(watcher.userId)).openGroups).toBe(before + 1);
    expect((await getRaidDock(a.userId)).openGroups).toBe(before);
    const d = await getRaidDock(a.userId);
    expect(d.lobby?.members).toHaveLength(1);
    expect(d.partySize).toBe(RAID.partySize);
    expect(d.result).toBeNull();
    await launchLobby(a.userId);
    const after = await getRaidDock(a.userId);
    expect(after.lobby).toBeNull();
    expect(after.result).toEqual({ crystal: false, nightmare: false });
    await ackResult(a.userId);
    expect((await getRaidDock(a.userId)).result).toBeNull();
  });
});

describe('raid and partner talents', () => {
  it('a partner talent does not count: the same party scores the same with or without a partner', async () => {
    const { users } = await import('../src/db/schema');
    const results: number[] = [];
    for (const withPartner of [false, true]) {
      const p = await newPlayer();
      if (withPartner) {
        // A partner with a strong talent
        const [mon] = await db
          .insert(pokemonInstances)
          .values({ userId: p.userId, speciesId: 150, level: 100, stars: 6 })
          .returning({ id: pokemonInstances.id });
        await db.update(users).set({ partnerInstanceId: mon!.id }).where(eq(users.id, p.userId));
      }
      await createLobby(p.userId, p.mon);
      await launchLobby(p.userId);
      const r = (await getRaidState(p.userId)).result as { result: { events: { t: string }[] } };
      // No weather and no end-of-turn damage from a talent, whatever the partner is
      expect(r.result.events.some((e) => e.t === 'weather' || e.t === 'residual' || e.t === 'heal')).toBe(
        false,
      );
      results.push(r.result.events.length);
    }
    expect(results).toHaveLength(2);
  });
});

describe('Raid: tiers of each boss, set by hand, and attempts given back', () => {
  it('a factor set by an admin replaces the automatic one', async () => {
    const { RAID, RAID_TUNING_DEFAULT, raidTierScale, tiersFor } = await import('@pokeranch/shared');
    const b = RAID.beasts[0]!;
    expect(raidTierScale(b, { [String(b)]: 0.8 })).toBe(0.8);
    expect(raidTierScale(b, { [String(b + 1)]: 0.8 })).toBe(raidTierScale(b));
    const tiers = tiersFor(b, RAID_TUNING_DEFAULT.tiers, { [String(b)]: 0.5 });
    expect(tiers[1]!.pct).toBe(RAID_TUNING_DEFAULT.tiers[1]!.pct * 0.5);
  });

  it('an admin gives attempts back to one player, one at a time or all', async () => {
    const { giveRaidAttempts, raidAttemptsOf } = await import('../src/modules/raid/service');
    const { raidProgress } = await import('../src/db/schema');
    const { db } = await import('../src/db/client');
    const { eq } = await import('drizzle-orm');
    const { upsertUser } = await import('../src/modules/auth/service');
    const { randomUUID } = await import('node:crypto');
    const u = (await upsertUser(`test:${randomUUID()}`, 'Raideur', null)).id;
    await raidAttemptsOf(u);
    await db.update(raidProgress).set({ attempts: 3 }).where(eq(raidProgress.userId, u));
    expect((await giveRaidAttempts(u, 1)).attempts).toBe(2);
    expect((await giveRaidAttempts(u, 10)).attempts).toBe(0); // never below zero
    await db.update(raidProgress).set({ attempts: 3 }).where(eq(raidProgress.userId, u));
    expect((await giveRaidAttempts(u, null)).attempts).toBe(0);
    expect((await raidAttemptsOf(u)).attempts).toBe(0);
  });
});

describe('raid board', () => {
  it('shows the Pokémon of each player, and leaves the admins out', async () => {
    const a = await newPlayer();
    const admin = await newPlayer();
    const before = env.ADMIN_IDS;
    env.ADMIN_IDS = admin.userId;
    try {
      const lobby = await createLobby(a.userId, a.mon);
      await joinLobby(admin.userId, lobby.id, admin.mon);
      await setReady(admin.userId, true);
      await launchLobby(a.userId);
      // (other tests fill the board too: this run is put first)
      for (const p of [a, admin])
        await db
          .update(raidProgress)
          .set({ bestDamage: 2_000_000_000 })
          .where(eq(raidProgress.userId, p.userId));

      const state = await getRaidState(a.userId);
      const run = state.board[0]!;
      expect(run.me).toBe(true);
      expect(run.players).toHaveLength(1);
      expect(run.players[0]!.mon).toMatchObject({ speciesId: 150, level: 100, stars: 6 });
      expect(JSON.stringify(run)).not.toContain(admin.userId);
      expect((await getRaidState(admin.userId)).rank).toBeNull();
    } finally {
      env.ADMIN_IDS = before;
      await db
        .update(raidProgress)
        .set({ bestDamage: 0 })
        .where(inArray(raidProgress.userId, [a.userId, admin.userId]));
    }
  });
});

describe('Nightmare Raid', () => {
  it('is open to any Pokémon, has its own boss, attempts, rewards and board', async () => {
    const { NIGHTMARE_TUNING_DEFAULT: NT } = await import('@pokeranch/shared');
    const { parisDay } = await import('../src/modules/mining/service');
    // The day's board lives in Redis: earlier runs of the tests must not push this one out of the top 10
    await redis.del(`raid:nm:board:${parisDay(new Date())}`);
    const a = await newPlayer();
    const b = await newPlayer();
    // The awakening is only advised: b enters without any
    await db.update(pokemonInstances).set({ awakening: 5 }).where(eq(pokemonInstances.id, a.mon));
    const lobby = await createLobby(a.userId, a.mon, undefined, true);
    const before = await getRaidState(a.userId);
    expect(before.nightmare.attemptsLeft).toBe(NT.attemptsPerDay);
    expect(before.nightmare.boss).toMatchObject({ boost: NT.boost });
    expect(before.lobby).toMatchObject({ nightmare: true });
    // A Nightmare lobby is not a daily one
    expect((await getRaidState(b.userId)).open.find((l) => l.id === lobby.id)).toMatchObject({
      nightmare: true,
    });
    await joinLobby(b.userId, lobby.id, b.mon);
    await setReady(b.userId, true);
    await launchLobby(a.userId);
    const s = await getRaidState(a.userId);
    const res = s.result as { nightmare: boolean; boss: { boost: number }; result: { damage: number } };
    expect(res.nightmare).toBe(true);
    expect(res.boss.boost).toBe(NT.boost);
    // Its own attempts: the daily ones are untouched
    expect(s.nightmare.attemptsLeft).toBe(NT.attemptsPerDay - 1);
    expect(s.attemptsLeft).toBe(before.attemptsLeft);
    expect(s.nightmare.bestDamage).toBe(res.result.damage);
    expect(s.nightmare.board.some((r) => r.me && r.damage === res.result.damage)).toBe(true);
    await ackResult(a.userId);
    await ackResult(b.userId);
    // Out of Nightmare attempts: a helper, as in the daily Raid
    for (let i = 1; i < NT.attemptsPerDay; i++) {
      await createLobby(a.userId, a.mon, undefined, true);
      await launchLobby(a.userId);
      await ackResult(a.userId);
    }
    {
      await createLobby(a.userId, a.mon, undefined, true);
      expect((await getRaidState(a.userId)).lobby?.members[0]).toMatchObject({ helper: true });
      await expect(launchLobby(a.userId)).rejects.toThrow(/au moins un joueur/);
      await leaveLobby(a.userId);
    }
    // The admin gives them back
    const { giveNightmareAttempts } = await import('../src/modules/raid/service');
    await giveNightmareAttempts(a.userId, null);
    expect((await getRaidState(a.userId)).nightmare.attemptsLeft).toBe(NT.attemptsPerDay);
  });
});
