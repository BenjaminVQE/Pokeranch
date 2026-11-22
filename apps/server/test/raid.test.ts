import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { RAID } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { pokemonInstances } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import {
  ackResult,
  createLobby,
  getRaidState,
  joinLobby,
  kickMember,
  launchLobby,
  leaveLobby,
  pickMon,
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

  it('a player with no attempt left cannot create or join a lobby', async () => {
    const a = await newPlayer();
    for (let i = 0; i < RAID.attemptsPerDay; i++) {
      await createLobby(a.userId, a.mon);
      await launchLobby(a.userId);
    }
    await expect(createLobby(a.userId, a.mon)).rejects.toThrow(/Plus de tentative/);
    expect((await getRaidState(a.userId)).attemptsLeft).toBe(0);
  });
});

describe('raid crystals (World)', () => {
  it('a crystal Raid uses no daily attempt and can be done once per player', async () => {
    const { spawnCrystal } = await import('../src/modules/raid/crystals');
    const a = await newPlayer();
    const crystal = await spawnCrystal(0);
    expect(crystal).not.toBeNull();
    const lobby = await createLobby(a.userId, a.mon, crystal!.id);
    await launchLobby(a.userId);
    const s = await getRaidState(a.userId);
    expect(s.attemptsLeft).toBe(RAID.attemptsPerDay);
    expect(s.bestDamage).toBe(0);
    expect((s.result as { crystal: boolean; boss: { speciesId: number } }).crystal).toBe(true);
    expect((s.result as { boss: { speciesId: number } }).boss.speciesId).toBe(crystal!.speciesId);
    expect(lobby.id).toBeTruthy();
    await expect(createLobby(a.userId, a.mon, crystal!.id)).rejects.toThrow(/déjà affronté/);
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
