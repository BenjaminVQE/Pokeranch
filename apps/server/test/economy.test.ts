import { gameEvents } from '../src/lib/events';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  BALLS,
  DAILY,
  DAILY_TUNING_DEFAULT,
  GACHA,
  STARTING,
  WEEKLY,
  fusionPoints,
  mulberry32,
} from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { ballsInventory, gachaLogs, pokemonInstances, wallets } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { resetDailyTuning, setDailyTuning } from '../src/lib/settings';
import { upsertUser } from '../src/modules/auth/service';
import { openBalls } from '../src/modules/gacha/service';
import { buyBalls, claimDaily, getPlayerState } from '../src/modules/player/service';
import { fuse, release } from '../src/modules/collection/service';

const key = () => randomUUID();
const newUser = async () => (await upsertUser(`test:${randomUUID()}`, 'Sacha', null)).id;
const setBalls = (userId: string, ball: string, quantity: number) =>
  db
    .update(ballsInventory)
    .set({ quantity })
    .where(eq(ballsInventory.userId, userId))
    .then(() =>
      db
        .insert(ballsInventory)
        .values({ userId, ballType: ball, quantity })
        .onConflictDoUpdate({
          target: [ballsInventory.userId, ballsInventory.ballType],
          set: { quantity },
        }),
    );
const countInstances = async (userId: string) =>
  (await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, userId))).length;

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('gacha', () => {
  it('new players get the starting kit', async () => {
    const u = await newUser();
    const s = await getPlayerState(u);
    expect(s.balls.poke).toBe(STARTING.balls.poke);
    expect(s.pokedollars).toBe(STARTING.pokedollars);
  });

  it('100 concurrent single opens: exactly 100 Pokémon, no duplication', async () => {
    const u = await newUser();
    await setBalls(u, 'poke', 100);
    const results = await Promise.allSettled(
      Array.from({ length: 120 }, () => openBalls(u, 'poke', 1, key())),
    );
    const ok = results.filter((r) => r.status === 'fulfilled');
    expect(ok).toHaveLength(100);
    expect(await countInstances(u)).toBe(100);
    expect((await getPlayerState(u)).balls.poke).toBe(0);
    const logs = await db.select().from(gachaLogs).where(eq(gachaLogs.userId, u));
    expect(logs).toHaveLength(100);
  });

  it('same idempotency key sent 10 times concurrently = a single x10 opening', async () => {
    const u = await newUser();
    await setBalls(u, 'poke', 30);
    const k = key();
    const results = await Promise.all(Array.from({ length: 10 }, () => openBalls(u, 'poke', 10, k)));
    expect(new Set(results.map((r) => r.pulls.map((p) => p.instanceId).join())).size).toBe(1);
    expect(await countInstances(u)).toBe(10);
    expect((await getPlayerState(u)).balls.poke).toBe(20);
  });

  it('cannot open without balls', async () => {
    const u = await newUser();
    await expect(openBalls(u, 'master', 1, key())).rejects.toThrow(/Balls/);
  });

  it('pity counter persists and triggers', async () => {
    const u = await newUser();
    await setBalls(u, 'poke', GACHA.pityThreshold);
    const rs = [];
    for (let i = 0; i < GACHA.pityThreshold; i++) rs.push(await openBalls(u, 'poke', 1, key(), () => 0));
    expect(rs[rs.length - 1]!.pulls[0]!.pity).toBe(true);
    expect(rs[rs.length - 1]!.pulls[0]!.rarity).toMatch(/epic|legendary|mythical/);
  });

  it('marks first catch as new species', async () => {
    const u = await newUser();
    const rng = mulberry32(9);
    const r = await openBalls(u, 'poke', 10, key(), rng);
    const seen = new Set<number>();
    for (const p of r.pulls) {
      expect(p.isNewSpecies).toBe(!seen.has(p.speciesId));
      seen.add(p.speciesId);
    }
  });
});

describe('Charme Chroma', () => {
  it('a full Pokédex triples the shiny chance on Ball openings', async () => {
    const { pokedexEntries } = await import('../src/db/schema');
    const { SPECIES, REGIONAL_FORMS } = await import('@pokeranch/shared');
    const { hasShinyCharm } = await import('../src/modules/pokedex/service');
    const withCharm = await newUser();
    const without = await newUser();
    await db.insert(pokedexEntries).values(
      [...SPECIES, ...REGIONAL_FORMS].map((s) => ({
        userId: withCharm,
        speciesId: s.id,
        caught: true,
        isNew: false,
      })),
    );
    expect(await hasShinyCharm(db, withCharm)).toBe(true);
    // The 1025 base species alone are not enough: the regional forms are Pokémon of the Pokédex too
    const partial = await newUser();
    await db
      .insert(pokedexEntries)
      .values(SPECIES.map((s) => ({ userId: partial, speciesId: s.id, caught: true, isNew: false })));
    expect(await hasShinyCharm(db, partial)).toBe(false);
    expect(await hasShinyCharm(db, without)).toBe(false);
    // 0.004 is a shiny roll only with the charm (3/512 ≈ 0.0059 vs 1/512 ≈ 0.0020)
    const a = await openBalls(withCharm, 'poke', 1, key(), () => 0.004);
    const b = await openBalls(without, 'poke', 1, key(), () => 0.004);
    expect(a.pulls[0]!.shiny).toBe(true);
    expect(b.pulls[0]!.shiny).toBe(false);
    expect((await getPlayerState(withCharm)).shinyOdds).toBe(171);
  });
});

describe('shop & daily', () => {
  it('concurrent purchases never overdraw', async () => {
    const u = await newUser(); // starting Pokédollars, Poké Ball = BALLS.poke.price
    const price = BALLS.poke.price!;
    const affordable = Math.floor(STARTING.pokedollars / price);
    const rs = await Promise.allSettled(
      Array.from({ length: affordable + 10 }, () => buyBalls(u, 'poke', 1, key())),
    );
    expect(rs.filter((r) => r.status === 'fulfilled')).toHaveLength(affordable);
    const s = await getPlayerState(u);
    expect(s.pokedollars).toBe(STARTING.pokedollars - affordable * price);
    expect(s.balls.poke).toBe(STARTING.balls.poke + affordable);
  });

  it('daily can only be claimed once, even concurrently', async () => {
    const u = await newUser();
    const rs = await Promise.allSettled(Array.from({ length: 5 }, () => claimDaily(u, key())));
    expect(rs.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('the daily gift follows what the admins set, and the default comes back on reset', async () => {
    const u = await newUser();
    const before = (await getPlayerState(u)).pokedollars;
    expect((await getPlayerState(u)).dailyReward.pokedollars).toBe(DAILY.pokedollars);
    try {
      await setDailyTuning(
        { cooldownHours: 5, pokedollars: 12_345, balls: { poke: 0, great: 2, ultra: 1, master: 0 } },
        u,
      );
      expect((await getPlayerState(u)).dailyReward).toMatchObject({ pokedollars: 12_345 });
      const r = await claimDaily(u, key());
      expect(r.reward.pokedollars).toBe(12_345);
      expect(r.pokedollars).toBe(before + 12_345);
      expect(r.balls.ultra).toBe(1);
      // the next gift is 5 hours away, not 20
      const wait = new Date(r.nextDailyAt).getTime() - Date.now();
      expect(wait).toBeGreaterThan(4.9 * 3600_000);
      expect(wait).toBeLessThanOrEqual(5 * 3600_000);
      expect((await getPlayerState(u)).nextDailyAt).toBe(r.nextDailyAt);
    } finally {
      await resetDailyTuning();
    }
    expect((await getPlayerState(u)).dailyReward).toMatchObject({
      pokedollars: DAILY_TUNING_DEFAULT.pokedollars,
    });
  });

  it('cannot buy non-purchasable balls', async () => {
    const u = await newUser();
    await expect(buyBalls(u, 'master', 1, key())).rejects.toThrow();
  });
});

describe('fusion', () => {
  const give = async (userId: string, speciesId: number, stars: number, n: number, isShiny = false) =>
    (
      await db
        .insert(pokemonInstances)
        .values(Array.from({ length: n }, () => ({ userId, speciesId, stars, isShiny })))
        .returning({ id: pokemonInstances.id })
    ).map((r) => r.id);

  it('announces fusions to ★5 and ★6 only', async () => {
    const seen: { kind: string; stars?: number }[] = [];
    const on = (a: { kind: string; stars?: number }) => void seen.push(a);
    gameEvents.on('announce', on);
    try {
      const u = await newUser();
      await fuse(u, await give(u, 1, 3, 3), key()); // ★4: silent
      expect(seen.filter((a) => a.kind === 'fusion')).toHaveLength(0);
      await fuse(u, await give(u, 1, 4, 3), key()); // ★5
      await fuse(u, await give(u, 1, 5, 3), key()); // ★6
      expect(seen.filter((a) => a.kind === 'fusion').map((a) => a.stars)).toEqual([5, 6]);
    } finally {
      gameEvents.off('announce', on);
    }
  });

  it('a fusion pays weekly points by the stars it reaches, one by one or with the auto fusion', async () => {
    const got: { userId: string; weeklyPoints: number }[] = [];
    const on = (p: { userId: string; weeklyPoints: number }) => void got.push(p);
    gameEvents.on('progress', on);
    try {
      const u = await newUser();
      const mine = () => got.filter((p) => p.userId === u).map((p) => p.weeklyPoints);
      // (a new species adds its own points: the species 1 is not new for the Pokédex entry made by `give`, so none here)
      for (const stars of [1, 2, 3, 4, 5]) await fuse(u, await give(u, 1, stars, 3), key());
      const extra = (p: number) => p - WEEKLY.pointsPerNewSpecies;
      const pts = mine().map((p) => (WEEKLY.pointsPerFusion.includes(p) ? p : extra(p)));
      expect(pts).toEqual([2, 3, 4, 5, 6].map(fusionPoints));
      // the points grow with the stars
      expect(pts.every((p, i) => i === 0 || p > pts[i - 1]!)).toBe(true);
    } finally {
      gameEvents.off('progress', on);
    }
  });

  it('fuses 3 → 1 and only adds a star: the species never changes', async () => {
    const u = await newUser();
    const ids = await give(u, 1, 2, 3);
    const r = await fuse(u, ids, key());
    expect(r.instance).toMatchObject({ speciesId: 1, stars: 3 });
    expect(await countInstances(u)).toBe(1);
  });

  it('concurrent fusions on overlapping Pokémon: only one succeeds', async () => {
    const u = await newUser();
    const ids = await give(u, 4, 1, 5);
    const rs = await Promise.allSettled([
      fuse(u, ids.slice(0, 3), key()),
      fuse(u, ids.slice(2, 5), key()),
      fuse(u, [ids[0]!, ids[1]!, ids[4]!], key()),
    ]);
    expect(rs.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await countInstances(u)).toBe(3);
  });

  it("cannot fuse someone else's Pokémon", async () => {
    const a = await newUser();
    const b = await newUser();
    const ids = await give(a, 7, 1, 3);
    await expect(fuse(b, ids, key())).rejects.toThrow(/introuvable/);
  });

  it('shiny is kept', async () => {
    const u = await newUser();
    const ids = [...(await give(u, 7, 1, 2)), ...(await give(u, 7, 1, 1, true))];
    const r = await fuse(u, ids, key());
    expect(r.instance.isShiny).toBe(true);
  });

  it('release gives ₽ and removes the Pokémon; locked ones are protected', async () => {
    const u = await newUser();
    const ids = await give(u, 10, 1, 2);
    const before = (await db.select().from(wallets).where(eq(wallets.userId, u)))[0]!.pokedollars;
    await db.update(pokemonInstances).set({ locked: true }).where(eq(pokemonInstances.id, ids[1]!));
    await expect(release(u, ids, key())).rejects.toThrow();
    const r = await release(u, [ids[0]!], key());
    expect(r.pokedollars).toBe(before + r.gain);
    expect(await countInstances(u)).toBe(1);
  });
});
