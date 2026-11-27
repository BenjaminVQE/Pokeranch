import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { REALMS, WORLD, realmMoveCost, terrainAt } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import {
  cities,
  pokemonInstances,
  rallies,
  rallyMembers,
  wallets,
  worldCamps,
  worldNodes,
} from '../src/db/schema';
import { createGuild } from '../src/modules/guild/service';
import { resolveDue } from '../src/modules/world/resolver';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import { activeBoss, bossView, spawnBoss } from '../src/modules/world/bossEvents';
import {
  buildBuilding,
  changeRealm,
  ensureCity,
  finishTutorial,
  getArea,
  getWorldState,
  march,
  realmsOverview,
  scoutCity,
  setArmy,
} from '../src/modules/world/service';

const key = () => randomUUID();
const newUser = async (pokedollars = 2_000_000, baies = 50_000) => {
  const id = (await upsertUser(`test:${randomUUID()}`, 'Blue', null)).id;
  await db.update(wallets).set({ pokedollars, baies }).where(eq(wallets.userId, id));
  return id;
};
const wallet = async (u: string) => (await db.select().from(wallets).where(eq(wallets.userId, u)))[0]!;
const give = async (u: string, speciesId: number, level: number) =>
  (await db.insert(pokemonInstances).values({ userId: u, speciesId, level, stars: 1 }).returning())[0]!;
/** Makes the city old enough that the free first move is gone, and the cooldown over */
const age = (u: string, days: number) =>
  db
    .update(cities)
    .set({ createdAt: new Date(Date.now() - days * 86_400_000), movedAt: null })
    .where(eq(cities.userId, u));

// The other test files leave enough cities to fill the first kingdom, and a new city would then start elsewhere
// (the test database is rebuilt for every run, and files run one after the other)
beforeAll(async () => {
  await db.delete(cities);
});

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('Kingdoms', () => {
  it('has several kingdoms, and a new city starts in the first one', async () => {
    expect(REALMS.length).toBeGreaterThanOrEqual(3);
    const u = await newUser();
    expect((await getWorldState(u)).city.realm).toBe(0);
  });

  it('the first move right after the city is created is free and takes the whole city along', async () => {
    const u = await newUser(1000, 0);
    const before = await getWorldState(u);
    const s = await changeRealm(u, 1, key());
    expect(s.city.realm).toBe(1);
    expect(s.city.level).toBe(before.city.level);
    expect(s.buildings).toHaveLength(before.buildings.length);
    expect(terrainAt(s.city.x, s.city.y, 1)).not.toBe('water');
    expect(s.city.shieldUntil).not.toBeNull();
    expect((await wallet(u)).pokedollars).toBe(1000);
    // The realm's map was created the first time somebody came
    expect((await db.select().from(worldNodes).where(eq(worldNodes.realm, 1))).length).toBeGreaterThan(100);
    expect((await db.select().from(worldCamps).where(eq(worldCamps.realm, 1))).length).toBe(
      WORLD.camps.count,
    );
  });

  it('then it costs a lot, there is a cooldown, and there must be enough money', async () => {
    const u = await newUser();
    await getWorldState(u);
    await age(u, 5);
    const poor = await newUser(1000, 0);
    await getWorldState(poor);
    await age(poor, 5);
    await expect(changeRealm(poor, 2, key())).rejects.toThrow(/Pokédollars/);
    const cost = realmMoveCost(1);
    expect(cost.pokedollars).toBeGreaterThanOrEqual(100_000);
    const s = await changeRealm(u, 2, key());
    expect(s.city.realm).toBe(2);
    const w = await wallet(u);
    expect(w.pokedollars).toBe(2_000_000 - cost.pokedollars);
    expect(w.baies).toBe(50_000 - cost.baies);
    // Right after, the cooldown applies
    await expect(changeRealm(u, 3, key())).rejects.toThrow(/avant de pouvoir repartir/);
    await expect(changeRealm(u, 2, key())).rejects.toThrow(/déjà dans ce royaume/);
    await expect(changeRealm(u, 99, key())).rejects.toThrow(/inconnu/);
    const o = await realmsOverview(u);
    expect(o.current).toBe(2);
    expect(o.cooldownUntil).not.toBeNull();
    expect(o.realms).toHaveLength(REALMS.length);
  });

  it('an admin changes kingdom whenever they like: free, no cooldown, trophies kept, but armies must be home', async () => {
    const a = (await upsertUser('dev:admintest', 'AdminTest', null)).id; // listed in ADMIN_IDS by the test setup
    await db.update(wallets).set({ pokedollars: 1000, baies: 0 }).where(eq(wallets.userId, a));
    await getWorldState(a);
    await age(a, 30); // far past the free first move
    await db.update(cities).set({ trophies: 42 }).where(eq(cities.userId, a));
    const ov = await realmsOverview(a);
    expect(ov.admin).toBe(true);
    expect(ov.cost).toEqual({ pokedollars: 0, baies: 0 });
    expect(ov.cooldownUntil).toBeNull();
    const first = await changeRealm(a, 1, key());
    expect(first.city.realm).toBe(1);
    // straight away again: a normal player would be stopped by the cooldown
    expect((await changeRealm(a, 2, key())).city.realm).toBe(2);
    expect((await changeRealm(a, 0, key())).city.realm).toBe(0);
    const [c] = await db.select().from(cities).where(eq(cities.userId, a));
    expect(c!.trophies).toBe(42);
    expect(c!.movedAt).toBeNull();
    expect((await wallet(a)).pokedollars).toBe(1000);
    // a regular player is still held back
    const u = await newUser(5_000_000, 500_000);
    await getWorldState(u);
    await age(u, 30);
    await changeRealm(u, 1, key());
    await expect(changeRealm(u, 2, key())).rejects.toThrow(/déménagé il y a peu/);
    expect((await realmsOverview(u)).admin).toBe(false);
  });

  it('every army must be at home to leave', async () => {
    const u = await newUser();
    const mons = await Promise.all([16, 19, 10].map((id) => give(u, id, 10)));
    await getWorldState(u);
    const army = (
      await setArmy(
        u,
        1,
        mons.map((m) => m.id),
        key(),
      )
    ).armies[0]!;
    const city = (await getWorldState(u)).city;
    // A point a few tiles away on land
    let p = { x: city.x + 3, y: city.y };
    for (let i = 0; i < 20 && ['water', 'rock'].includes(terrainAt(p.x, p.y, 0)); i++)
      p = { x: p.x + 1, y: p.y + 1 };
    await march(u, army.id, { kind: 'point', x: p.x, y: p.y }, key());
    await expect(changeRealm(u, 1, key())).rejects.toThrow(/à la maison/);
  });

  it('kingdoms do not mix: no march, no scouting and no map between players of different kingdoms', async () => {
    const a = await newUser();
    const b = await newUser();
    await getWorldState(a);
    await getWorldState(b);
    await changeRealm(b, 3, key());
    const mons = await Promise.all([16, 19, 10].map((id) => give(a, id, 10)));
    const army = (
      await setArmy(
        a,
        1,
        mons.map((m) => m.id),
        key(),
      )
    ).armies[0]!;
    await expect(march(a, army.id, { kind: 'city', id: b }, key())).rejects.toThrow(/Ville introuvable/);
    await expect(scoutCity(a, b, key())).rejects.toThrow(/Ville introuvable/);
    const whole = { x0: 0, y0: 0, x1: WORLD.size - 1, y1: WORLD.size - 1 };
    const seenByB = await getArea(b, whole);
    expect(seenByB.cities.some((c) => c.mine)).toBe(true);
    expect(seenByB.cities.every((c) => !c.userId || c.userId !== a)).toBe(true);
    const seenByA = await getArea(a, whole);
    expect(seenByA.cities.some((c) => c.userId === b)).toBe(false);
    // The sites around B are those of its own kingdom
    const ids = new Set(
      (await db.select({ id: worldNodes.id }).from(worldNodes).where(eq(worldNodes.realm, 3))).map(
        (r) => r.id,
      ),
    );
    expect(seenByB.nodes.length).toBeGreaterThan(0);
    expect(seenByB.nodes.every((n) => ids.has(n.id))).toBe(true);
  });

  it('each kingdom has its own boss', async () => {
    const u = await newUser();
    await getWorldState(u);
    await changeRealm(u, 2, key());
    const b = await spawnBoss(new Date(), Math.random, 2);
    expect(b!.realm).toBe(2);
    expect((await activeBoss(new Date(), 2))!.id).toBe(b!.id);
    expect(terrainAt(b!.x, b!.y, 2)).not.toBe('water');
    const view = await bossView(u);
    expect(view.boss!.id).toBe(b!.id);
    expect(view.realm).toBe(2);
    // The first kingdom's boss, if there is one, is another one
    const other = await activeBoss(new Date(), 0);
    if (other) expect(other.id).not.toBe(b!.id);
  });

  it('a rally on the road whose armies are all gone is closed instead of staying in the list', async () => {
    const leader = await newUser();
    await getWorldState(leader);
    const { guildId } = await createGuild(
      leader,
      { name: `Stale ${randomUUID().slice(0, 6)}`, tag: 'ST', description: '' },
      key(),
    );
    const mons = await Promise.all([16, 19, 10].map((id) => give(leader, id, 10)));
    const army = (
      await setArmy(
        leader,
        1,
        mons.map((m) => m.id),
        key(),
      )
    ).armies[0]!;
    const b = await spawnBoss(new Date(), Math.random, 0);
    const [r] = await db
      .insert(rallies)
      .values({
        guildId,
        hostUserId: leader,
        targetKind: 'boss',
        targetId: b!.id,
        status: 'marching',
        startAt: new Date(Date.now() - 600_000),
        arriveAt: new Date(Date.now() - 120_000),
      })
      .returning();
    await db.insert(rallyMembers).values({ rallyId: r!.id, userId: leader, armyId: army.id });
    await resolveDue(new Date());
    expect((await db.select().from(rallies).where(eq(rallies.id, r!.id)))[0]!.status).toBe('cancelled');
  });

  it('a guided city starts empty; the first Mine, Berry field and Barracks are free and ready at once', async () => {
    const u = await newUser(0, 0);
    await db.transaction((tx) => ensureCity(tx, u, new Date(), true));
    const s = await getWorldState(u);
    expect(s.city.tutorial).toBe(true);
    expect(s.buildings).toHaveLength(0);
    const after = await buildBuilding(u, 'mine', 1, 2, key());
    expect(after.buildings).toHaveLength(1);
    expect(after.buildings[0]).toMatchObject({ type: 'mine', level: 1, upgrade: null });
    expect((await wallet(u)).pokedollars).toBe(0); // free
    // A second mine is paid for like any other (and this player, with nothing, cannot afford it)
    await expect(buildBuilding(u, 'mine', 8, 2, key())).rejects.toThrow();
    await finishTutorial(u);
    const done = await getWorldState(u);
    expect(done.city.tutorial).toBe(false);
    // Skipping the rest of the tutorial puts the buildings it would have had built (the Mine is not doubled)
    expect(done.buildings.map((b) => b.type).sort()).toEqual(['barracks', 'berry', 'mine']);
  });

  it('a player who skips the tutorial at once gets the first buildings in the city, ready', async () => {
    const u = await newUser(0, 0);
    await db.transaction((tx) => ensureCity(tx, u, new Date(), true));
    await finishTutorial(u);
    const s = await getWorldState(u);
    expect(s.buildings.map((b) => b.type).sort()).toEqual(['barracks', 'berry', 'mine']);
    expect(s.buildings.every((b) => b.level === 1 && !b.upgrade)).toBe(true);
    // Finishing twice adds nothing
    await finishTutorial(u);
    expect((await getWorldState(u)).buildings).toHaveLength(3);
  });

  it('cities that exist already, and the usual start in the tests, are not in the tutorial', async () => {
    const u = await newUser();
    const s = await getWorldState(u);
    expect(s.city.tutorial).toBe(false);
    expect(s.buildings.length).toBeGreaterThan(0);
  });
});
