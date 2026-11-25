import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { GYMS, GYMS_EXTREME, GYMS_HARD, HARD_GYM, PVE_REWARDS } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { pokemonInstances, pveProgress } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { assertModeOpen } from '../src/lib/modes';
import { gymClearPlayers, gymClears } from '../src/modules/admin/service';
import { resetModes, setDisabledModes } from '../src/lib/settings';
import { upsertUser } from '../src/modules/auth/service';
import { fightGrass, fightGym, fightTower, getPveState, setTeam } from '../src/modules/pve/service';

const key = () => randomUUID();
const newUser = async () => (await upsertUser(`test:${randomUUID()}`, 'Red', null)).id;
const give = async (userId: string, speciesId: number, level: number, n = 1) =>
  (
    await db
      .insert(pokemonInstances)
      .values(Array.from({ length: n }, () => ({ userId, speciesId, level })))
      .returning()
  ).map((r) => r.id);

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('PvE', () => {
  it('needs a Pokémon to fight', async () => {
    const u = await newUser();
    await expect(fightGrass(u, 'route-1', key())).rejects.toThrow(/Pokémon/);
  });

  it('a Pokémon at level 100 gains no more XP, the others of the team still do', async () => {
    const u = await newUser();
    const [maxed] = await give(u, 149, 100);
    const [young] = await give(u, 150, 60);
    await setTeam(u, [maxed!, young!]);
    const r = await fightGrass(u, 'route-1', key());
    const xp = r.rewards.xp as { instanceId: string; gained: number; levelAfter: number }[];
    expect(xp.find((x) => x.instanceId === maxed)).toMatchObject({ gained: 0, levelAfter: 100 });
    expect(xp.find((x) => x.instanceId === young)!.gained).toBeGreaterThan(0);
  });

  it('grass battle: strong team wins, gains XP, earns Pokédollars', async () => {
    const u = await newUser();
    const [id] = await give(u, 149, 60);
    const r = await fightGrass(u, 'route-1', key());
    expect(r.result.winner).toBe(0);
    expect((r.rewards.xp as { instanceId: string; gained: number }[])[0]).toMatchObject({ instanceId: id });
    expect(r.rewards.pokedollars).toBeGreaterThan(0);
    // Wild Pokémon are never added to the collection
    const mons = await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, u));
    expect(mons).toHaveLength(1);
  });

  it('partner talent (Cherche Miel) boosts the Pokédollars won, even if the partner does not fight', async () => {
    const { grassPokedollars, TALENT_BONUS } = await import('@pokeranch/shared');
    const { updateProfile } = await import('../src/modules/profile/service');
    const u = await newUser();
    await give(u, 149, 60);
    const [combee] = await give(u, 415, 5);
    await setTeam(
      u,
      (await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, u)))
        .filter((m) => m.speciesId === 149)
        .map((m) => m.id),
    );
    await updateProfile(u, { partnerInstanceId: combee! });
    const r = await fightGrass(u, 'route-1', key());
    expect(r.partner?.talent.name).toBe('Cherche Miel');
    expect(r.rewards.pokedollars).toBe(
      Math.round(grassPokedollars(r.enemy[0]!.level) * (1 + TALENT_BONUS.money)),
    );
    expect(r.player.map((m) => m.speciesId)).toEqual([149]);
  });

  it('locked zones and gyms are refused', async () => {
    const u = await newUser();
    await give(u, 149, 60);
    await expect(fightGrass(u, 'mont-argente', key())).rejects.toThrow(/badge/);
    await expect(fightGym(u, 3, key())).rejects.toThrow(/précédents/);
  });

  it('beating the first gym gives the badge and rewards once', async () => {
    const u = await newUser();
    await give(u, 9, 80);
    const r = await fightGym(u, 0, key());
    expect(r.result.winner).toBe(0);
    expect(r.rewards).toMatchObject({ badge: GYMS[0]!.badge, firstClear: true });
    const s = await getPveState(u);
    expect(s.badges).toBe(1);
    const again = await fightGym(u, 0, key());
    expect(again.rewards).toMatchObject({ firstClear: false });
    expect((await getPveState(u)).badges).toBe(1);
  });

  it('rematches of a cleared gym are limited to 2 a day; the first clear and the other modes are not', async () => {
    const u = await newUser();
    await give(u, 9, 80);
    expect((await getPveState(u)).rematch).toMatchObject({ left: 2, max: 2 });
    await fightGym(u, 0, key()); // first clear: not a rematch
    expect((await getPveState(u)).rematch.left).toBe(2);
    await fightGym(u, 0, key());
    await fightGym(u, 0, key());
    expect((await getPveState(u)).rematch.left).toBe(0);
    await expect(fightGym(u, 0, key())).rejects.toThrow(/Plus de revanche/);
    // The tall grass is still open
    await expect(fightGrass(u, 'route-1', key())).resolves.toBeTruthy();
  });

  it('losing gives no badge and reduced XP', async () => {
    const u = await newUser();
    await give(u, 10, 2);
    const r = await fightGym(u, 0, key());
    expect(r.result.winner).toBe(1);
    expect(r.rewards.won).toBe(false);
    expect((await getPveState(u)).badges).toBe(0);
  });

  it('tower climbs one floor at a time, concurrent requests cannot skip floors', async () => {
    const u = await newUser();
    await give(u, 150, 100);
    const rs = await Promise.allSettled(Array.from({ length: 5 }, () => fightTower(u, key())));
    const floors = rs
      .filter((r) => r.status === 'fulfilled')
      .map((r) => (r as PromiseFulfilledResult<Awaited<ReturnType<typeof fightTower>>>).value.ref);
    expect(new Set(floors).size).toBe(floors.length);
    const [p] = await db.select().from(pveProgress).where(eq(pveProgress.userId, u));
    expect(p!.towerMaxFloor).toBe(floors.length);
  });

  it('there is no energy limit: fights can be chained freely', async () => {
    const u = await newUser();
    await give(u, 149, 60);
    for (let i = 0; i < 70; i++) await fightGrass(u, 'route-1', key());
    expect((await getPveState(u)).wildWins).toBeGreaterThanOrEqual(60);
  });

  it('team can only contain own Pokémon', async () => {
    const a = await newUser();
    const b = await newUser();
    const [id] = await give(a, 1, 5);
    await expect(setTeam(b, [id!])).rejects.toThrow();
    await setTeam(a, [id!]);
    expect((await getPveState(a)).team).toEqual([id]);
  });

  it('idempotent battle: same key twice = one battle', async () => {
    const u = await newUser();
    await give(u, 149, 60);
    const k = key();
    const [r1, r2] = await Promise.all([fightGrass(u, 'route-1', k), fightGrass(u, 'route-1', k)]);
    expect(r1.battleId).toBe(r2.battleId);
    expect((await getPveState(u)).wildWins).toBe(1);
    expect([r1.replayed, r2.replayed]).toContain(true);
  });
});

describe('regions', () => {
  it('a new region unlocks only after the previous League', async () => {
    const { GYMS, REGION_END } = await import('@pokeranch/shared');
    const u = await newUser();
    await give(u, 150, 100);
    await db.insert(pveProgress).values({ userId: u, gymBadges: REGION_END[0]! - 1 });
    // Johto's first gym is refused while Blue (Kanto Champion) is not beaten
    await expect(fightGym(u, REGION_END[0]!, key())).rejects.toThrow(/Termine d’abord la région Kanto/);
    const champion = GYMS[REGION_END[0]! - 1]!;
    expect(champion.isChampion).toBe(true);
    const r = await fightGym(u, champion.index, key());
    if (r.result.winner === 0) {
      expect(r.rewards).toMatchObject({ firstClear: true });
      expect((r.rewards as { balls: { master?: number } }).balls.master).toBe(1);
      expect((await getPveState(u)).badges).toBe(REGION_END[0]);
    }
  });
});

describe('PvE: hard Arenas', () => {
  const strongTeam = async (u: string) => {
    // A fully fused endgame team
    await db
      .insert(pokemonInstances)
      .values([150, 149, 384].map((speciesId) => ({ userId: u, speciesId, level: 100, stars: 6 })));
  };

  it('stay closed until every Arena is cleared, then have their own progress and pay more', async () => {
    const u = await newUser();
    await strongTeam(u);
    await expect(fightGym(u, 0, key(), 'hard')).rejects.toThrow(/s’ouvre quand toutes les Arènes/);
    expect((await getPveState(u)).hard).toMatchObject({ unlocked: false, badges: 0, gyms: [] });
    await db
      .insert(pveProgress)
      .values({ userId: u, gymBadges: GYMS.length })
      .onConflictDoUpdate({
        target: pveProgress.userId,
        set: { gymBadges: GYMS.length },
      });
    const state = await getPveState(u);
    expect(state.hard.unlocked).toBe(true);
    expect(state.hard.gyms).toHaveLength(GYMS.length);
    // In order: the second one is not open yet
    await expect(fightGym(u, 1, key(), 'hard')).rejects.toThrow(/Hard précédentes/);
    const r = await fightGym(u, 0, key(), 'hard');
    expect(r.result.winner).toBe(0);
    expect(r.rewards).toMatchObject({ firstClear: true, hard: true });
    expect(r.rewards.pokedollars).toBe(GYMS_HARD[0]!.reward.pokedollars);
    const after = await getPveState(u);
    expect(after.hard.badges).toBe(1);
    expect(after.badges).toBe(GYMS.length); // the normal progress is untouched
    // A rematch of a hard Arena pays more than the normal rematch
    const again = await fightGym(u, 0, key(), 'hard');
    expect(again.rewards).toMatchObject({ firstClear: false, hard: true });
    expect(again.rewards.pokedollars).toBe(
      GYMS_HARD[0]!.team.reduce((s, m) => s + m.level, 0) *
        PVE_REWARDS.gymRepeatPokedollarsPerLevel *
        HARD_GYM.repeatFactor,
    );
  });
});

describe('PvE: extreme Arenas', () => {
  it('stay closed until every Hard Arena is cleared, then have their own progress and pay the most', async () => {
    const u = await newUser();
    await db
      .insert(pokemonInstances)
      .values([150, 149, 384].map((speciesId) => ({ userId: u, speciesId, level: 100, stars: 6 })));
    await db
      .insert(pveProgress)
      .values({ userId: u, gymBadges: GYMS.length, hardBadges: GYMS.length - 1 })
      .onConflictDoUpdate({
        target: pveProgress.userId,
        set: { gymBadges: GYMS.length, hardBadges: GYMS.length - 1 },
      });
    await expect(fightGym(u, 0, key(), 'extreme')).rejects.toThrow(/Arènes Hard sont terminées/);
    expect((await getPveState(u)).extreme).toMatchObject({ unlocked: false, badges: 0, gyms: [] });
    await db.update(pveProgress).set({ hardBadges: GYMS.length }).where(eq(pveProgress.userId, u));
    const state = await getPveState(u);
    expect(state.extreme.unlocked).toBe(true);
    expect(state.extreme.gyms).toHaveLength(GYMS.length);
    await expect(fightGym(u, 1, key(), 'extreme')).rejects.toThrow(/Extrême précédentes/);
    const r = await fightGym(u, 0, key(), 'extreme');
    if (r.result.winner === 0) {
      expect(r.rewards).toMatchObject({ extreme: true });
      expect(r.rewards.pokedollars).toBe(GYMS_EXTREME[0]!.reward.pokedollars);
      expect((await getPveState(u)).extreme.badges).toBe(1);
    }
    // the normal and Hard progress are untouched
    const after = await getPveState(u);
    expect(after.badges).toBe(GYMS.length);
    expect(after.hard.badges).toBe(GYMS.length);
  });
});

describe('Arenas: each difficulty can be switched off on its own', () => {
  it('refuses the switched-off difficulty and leaves the others open', async () => {
    const u = await newUser();
    try {
      await setDisabledModes(['gyms-extreme'], u);
      await expect(assertModeOpen(u, 'gyms-extreme')).rejects.toThrow(/Extrême.*maintenance/);
      await expect(assertModeOpen(u, 'gyms')).resolves.toBeUndefined();
      await expect(assertModeOpen(u, 'gyms-hard')).resolves.toBeUndefined();
      await setDisabledModes(['gyms'], u);
      await expect(assertModeOpen(u, 'gyms')).rejects.toThrow(/Normal.*maintenance/);
      await expect(assertModeOpen(u, 'gyms-extreme')).resolves.toBeUndefined();
    } finally {
      await resetModes();
    }
  });
});

describe('Admin: how the players beat the Arenas', () => {
  it('lists the won Arena fights with the team of the player, and sums up what is used', async () => {
    const u = await newUser();
    await db
      .insert(pokemonInstances)
      .values([150, 149, 384].map((speciesId) => ({ userId: u, speciesId, level: 100, stars: 6 })));
    const r = await fightGym(u, 0, key(), 'normal');
    expect(r.result.winner).toBe(0);
    const clears = await gymClears({ mode: 'normal', gym: 0, limit: 200 });
    const mine = clears.rows.find((x) => x.userId === u);
    expect(mine).toMatchObject({ mode: 'normal', gymIndex: 0, firstClear: true });
    expect(mine!.team.map((m) => m.speciesId).sort()).toEqual([149, 150, 384]);
    expect(mine!.team.every((m) => m.stars === 6 && m.level === 100)).toBe(true);
    expect(clears.total).toBeGreaterThan(0);
    expect(clears.summary.species.length).toBeGreaterThan(0);
    // by player: the list has this player with the number of wins, and the fights of another player are not mixed in
    const players = await gymClearPlayers({ limit: 200 });
    const me = players.players.find((x) => x.userId === u);
    expect(me).toMatchObject({ wins: 1, firstClears: 1 });
    expect(me!.progress.normal).toBeGreaterThanOrEqual(1);
    const only = await gymClears({ userId: u, limit: 50 });
    expect(only.rows.every((x) => x.userId === u)).toBe(true);
    expect(only.total).toBe(1);
    // the other difficulties do not show a fight of the normal mode
    const hard = await gymClears({ mode: 'hard', gym: 0, limit: 200 });
    expect(hard.rows.find((x) => x.userId === u)).toBeUndefined();
  });
});
