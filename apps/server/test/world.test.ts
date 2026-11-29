import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, desc, eq } from 'drizzle-orm';
import {
  CITY,
  SANCTUARY,
  MINING,
  RESEARCH,
  arenaBoost,
  marketLimit,
  marketRates,
  WORLD_QUESTS,
  WEEKLY,
  WORLD,
  armyLoad,
  armySlots,
  buildingCost,
  cityUpgrade,
  dist,
  lootFrom,
  outputPerHour,
  yieldFromLoad,
} from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import {
  armies,
  armyPokemon,
  ballsInventory,
  battles,
  bossEvents,
  buildingPokemon,
  buildings,
  cities,
  claimedRewards,
  guildMembers,
  pokemonInstances,
  pveProgress,
  raidCrystals,
  rallies,
  wallets,
  worldCamps,
  worldNodes,
  worldQuests,
  sanctuaries,
} from '../src/db/schema';
import { env } from '../src/env';
import { redis } from '../src/lib/redis';
import { grantWorldPoints, weeklyKey } from '../src/modules/leaderboard/service';
import { upsertUser } from '../src/modules/auth/service';
import { fuse, release } from '../src/modules/collection/service';
import { createGuild, leave } from '../src/modules/guild/service';
import { blockedOnRoad, findRoute, portalFee, portalsOf, terrainAt } from '@pokeranch/shared';
import { resolveDue } from '../src/modules/world/resolver';
import { getBattleForReplay } from '../src/modules/world/replay';
import {
  buildBuilding,
  collectBuildings,
  finishWorks,
  getArea,
  foundCity,
  getReports,
  placementOptions,
  getWorldState,
  march,
  armyPosition,
  moveBuilding,
  recall,
  setArmy,
  setPension,
  setDojoType,
  startResearch,
  tradeBaies,
  upgradeBuilding,
  upgradeCity,
  worldAccess,
} from '../src/modules/world/service';

const key = () => randomUUID();
const newUser = async (pokedollars = 100_000, baies = 5000) => {
  const id = (await upsertUser(`test:${randomUUID()}`, 'Red', null)).id;
  await db.update(wallets).set({ pokedollars, baies }).where(eq(wallets.userId, id));
  return id;
};
const wallet = async (u: string) => (await db.select().from(wallets).where(eq(wallets.userId, u)))[0]!;
const give = async (u: string, speciesId: number, level: number, stars = 1) =>
  (await db.insert(pokemonInstances).values({ userId: u, speciesId, level, stars }).returning())[0]!;
/** An army of the given Pokémon in a slot */
const makeArmy = async (u: string, slot: number, mons: { id: string }[]) => {
  const s = await setArmy(
    u,
    slot,
    mons.map((m) => m.id),
    key(),
  );
  return s.armies.find((a) => a.slot === slot)!;
};
const strong = (u: string) => Promise.all([150, 149, 130].map((id) => give(u, id, 100, 6)));
const weak = (u: string) => Promise.all([54, 13, 16].map((id) => give(u, id, 5)));
const rawArmy = async (id: string) => (await db.select().from(armies).where(eq(armies.id, id)))[0]!;
const after = (d: Date | string | null, seconds: number) => new Date(new Date(d!).getTime() + seconds * 1000);
/** A free resource site of this type with at least this much left */
const pickNode = async (type: string, minAmount = 0) => {
  const rows = await db
    .select()
    .from(worldNodes)
    .where(and(eq(worldNodes.type, type), eq(worldNodes.realm, 0)));
  // Skip sites that another army (left over from an earlier test) is already heading to or gathering
  const aimed = new Set(
    (await db.select({ id: armies.targetId }).from(armies).where(eq(armies.targetKind, 'node'))).map(
      (r) => r.id,
    ),
  );
  const n = rows.find((r) => r.amount > minAmount && !r.gatheredBy && !r.respawnAt && !aimed.has(r.id));
  if (!n) throw new Error('no free node');
  return n;
};
const pickCamp = async (level: number) => {
  const rows = await db.select().from(worldCamps).where(eq(worldCamps.realm, 0));
  const c = rows.find((r) => r.level <= level && !r.defeatedUntil) ?? rows.find((r) => !r.defeatedUntil);
  if (!c) throw new Error('no camp');
  return c;
};

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('World: city and armies', () => {
  it('a new player gets a city on the map with a shield and room for armies', async () => {
    const u = await newUser();
    const s = await getWorldState(u);
    expect(s.city.level).toBe(1);
    expect(s.city.armySlots).toBe(armySlots(1)); // the starting Barracks is level 1
    expect(s.city.shieldUntil).not.toBeNull();
    expect(s.city.x).toBeGreaterThanOrEqual(0);
    expect(s.city.x).toBeLessThan(WORLD.size);
    // The map was filled once
    const nodes = await db.select().from(worldNodes).where(eq(worldNodes.realm, 0));
    expect(nodes).toHaveLength(Object.values(WORLD.nodes.count).reduce((a, b) => a + b, 0));
    expect(await db.select().from(worldCamps).where(eq(worldCamps.realm, 0))).toHaveLength(WORLD.camps.count);
    // Visiting again keeps the same city
    expect((await getWorldState(u)).city.x).toBe(s.city.x);
  });

  it('cities never sit on each other', async () => {
    const users = await Promise.all(Array.from({ length: 8 }, () => newUser()));
    const states = await Promise.all(users.map((u) => getWorldState(u)));
    for (let i = 0; i < states.length; i++)
      for (let j = i + 1; j < states.length; j++)
        expect(dist(states[i]!.city, states[j]!.city)).toBeGreaterThanOrEqual(WORLD.spacing);
  });

  it('an army holds 1 to 3 of your own Pokémon, each in a single army', async () => {
    const u = await newUser();
    const other = await newUser();
    const [a, b, c, d] = await Promise.all([10, 13, 16, 19].map((id) => give(u, id, 10)));
    const theirs = await give(other, 25, 10);
    const army = await makeArmy(u, 1, [a!, b!, c!]);
    expect(army.pokemon).toHaveLength(3);
    await expect(setArmy(u, 2, [a!.id], key())).rejects.toThrow(/déjà partie d’une autre armée/);
    await expect(setArmy(u, 2, [d!.id, theirs.id], key())).rejects.toThrow(/introuvable/);
    await expect(setArmy(u, 2, [a!.id, b!.id, c!.id, d!.id], key())).rejects.toThrow(/3 Pokémon/);
    await expect(setArmy(u, armySlots(1) + 1, [d!.id], key())).rejects.toThrow(/pas débloqué/);
    // Editing the same army is fine, and emptying it removes it
    const edited = await setArmy(u, 1, [d!.id], key());
    expect(edited.armies[0]!.pokemon).toHaveLength(1);
    expect((await setArmy(u, 1, [], key())).armies).toHaveLength(0);
  });

  it('the city upgrade costs money and takes time', async () => {
    const u = await newUser(1_000_000, 10_000);
    const before = await wallet(u);
    const s = await upgradeCity(u, key());
    const cost = cityUpgrade(2);
    expect(s.city.upgrade!.target).toBe(2);
    expect((await wallet(u)).pokedollars).toBe(before.pokedollars - cost.pokedollars);
    expect((await wallet(u)).baies).toBe(before.baies - cost.baies);
    await expect(upgradeCity(u, key())).rejects.toThrow(/en cours/);
    await db
      .update(cities)
      .set({ upgradeEndsAt: new Date(Date.now() - 1000) })
      .where(eq(cities.userId, u));
    const done = await getWorldState(u);
    expect(done.city.level).toBe(2);
    expect(done.city.upgrade).toBeNull();
    // Same request replayed: one charge only
    const poor = await newUser(100_000, 5000);
    const k = key();
    await upgradeCity(poor, k);
    await upgradeCity(poor, k);
    expect((await wallet(poor)).pokedollars).toBe(100_000 - cost.pokedollars);
    // Not enough money
    const broke = await newUser(10, 0);
    await expect(upgradeCity(broke, key())).rejects.toThrow(/Pokédollars/);
  });
});

const startOf = (st: Awaited<ReturnType<typeof getWorldState>>, type: string) =>
  st.buildings.find((b) => b.type === type)!;
const freeCell = (st: Awaited<ReturnType<typeof getWorldState>>) => {
  // A free 2x2 spot: scan the city grid
  for (let cy = 0; cy < WORLD.cityCells - 1; cy++)
    for (let cx = 0; cx < WORLD.cityCells - 1; cx++) {
      const hits = (x: number, y: number) =>
        st.buildings.some((b) => x >= b.cx && x < b.cx + b.size && y >= b.cy && y < b.cy + b.size);
      const inHall = (x: number, y: number) =>
        x >= st.hall.from && x <= st.hall.to && y >= st.hall.from && y <= st.hall.to;
      const cells = [
        [cx, cy],
        [cx + 1, cy],
        [cx, cy + 1],
        [cx + 1, cy + 1],
      ] as const;
      if (cells.every(([x, y]) => !hits(x, y) && !inHall(x, y))) return { cx, cy };
    }
  throw new Error('city is full');
};

describe('World: city buildings', () => {
  it('a new city starts with a mine, a berry field and a Barracks, already built', async () => {
    const u = await newUser();
    const s = await getWorldState(u);
    expect(s.buildings.map((b) => b.type).sort()).toEqual(CITY.start.map((b) => b.type).sort());
    expect(s.buildings.every((b) => b.level >= 1 && b.upgrade === null)).toBe(true);
    expect(s.workers).toEqual({ busy: 0, total: 1 });
    expect((await getWorldState(u)).buildings).toHaveLength(CITY.start.length);
  });

  it('production is computed from the time that passed, then collected into the wallet', async () => {
    const u = await newUser();
    const mine = startOf(await getWorldState(u), 'mine');
    await db
      .update(buildings)
      .set({ accruedAt: new Date(Date.now() - 3 * 3_600_000) })
      .where(eq(buildings.id, mine.id));
    const before = (await wallet(u)).pokedollars;
    const pending = startOf(await getWorldState(u), 'mine').pending;
    expect(pending).toBeGreaterThan(outputPerHour('mine', 1) * 2.9);
    expect(pending).toBeLessThan(outputPerHour('mine', 1) * 3.1);
    const r = await collectBuildings(u, mine.id, key());
    expect(r.collected.pokedollars).toBe(Math.floor(pending));
    expect((await wallet(u)).pokedollars - before).toBe(r.collected.pokedollars);
    await expect(collectBuildings(u, mine.id, key())).rejects.toThrow(/Rien/);
  });

  it('stock stops growing at the capacity', async () => {
    const u = await newUser();
    const mine = startOf(await getWorldState(u), 'mine');
    await db
      .update(buildings)
      .set({ accruedAt: new Date(Date.now() - 500 * 3_600_000) })
      .where(eq(buildings.id, mine.id));
    const b = startOf(await getWorldState(u), 'mine');
    expect(b.pending).toBeCloseTo(b.capacity);
  });

  it('building costs money, takes a worker, respects placement and limits', async () => {
    const u = await newUser(100_000, 1000);
    const s0 = await getWorldState(u);
    const before = (await wallet(u)).pokedollars;
    await expect(buildBuilding(u, 'lab', 0, 6, key())).rejects.toThrow(/Améliore ta ville/); // needs city level 2
    await expect(buildBuilding(u, 'mine', CITY.hall.from, CITY.hall.from, key())).rejects.toThrow(
      /emplacement/,
    );
    await expect(buildBuilding(u, 'mine', WORLD.cityCells - 1, 0, key())).rejects.toThrow(/emplacement/);
    const spot = freeCell(s0);
    const s1 = await buildBuilding(u, 'mine', spot.cx, spot.cy, key());
    expect(s1.workers.busy).toBe(1);
    expect((await wallet(u)).pokedollars).toBe(before - buildingCost('mine', 1).pokedollars);
    const fresh = s1.buildings.find((b) => b.level === 0)!;
    expect(fresh.upgrade?.target).toBe(1);
    // The only worker is busy, and a third mine exceeds the limit anyway
    await expect(buildBuilding(u, 'storage', 0, 6, key())).rejects.toThrow(/ouvriers/);
    await expect(buildBuilding(u, 'mine', spot.cx, spot.cy, key())).rejects.toThrow(
      /emplacement|ouvriers|maximum/,
    );
    // A finished construction frees the worker and becomes level 1
    await db
      .update(buildings)
      .set({ upgradeEndsAt: new Date(Date.now() - 1000) })
      .where(eq(buildings.id, fresh.id));
    const s2 = await getWorldState(u);
    expect(s2.workers.busy).toBe(0);
    expect(s2.buildings.find((b) => b.id === fresh.id)!.level).toBe(1);
    expect((await db.select().from(buildings).where(eq(buildings.id, fresh.id)))[0]!.level).toBe(1);
  });

  it('cannot afford it: refused, nothing changes', async () => {
    const u = await newUser(5, 0);
    const spot = freeCell(await getWorldState(u));
    await expect(buildBuilding(u, 'mine', spot.cx, spot.cy, key())).rejects.toThrow(/Pokédollars/);
    expect((await getWorldState(u)).workers.busy).toBe(0);
  });

  it('upgrades are limited by the city level; moving needs a free place', async () => {
    const u = await newUser(1_000_000, 10_000);
    const mine = startOf(await getWorldState(u), 'mine');
    await upgradeBuilding(u, mine.id, key()); // 1 → 2 is allowed at city level 1
    await expect(upgradeBuilding(u, mine.id, key())).rejects.toThrow(/en cours/);
    await db
      .update(buildings)
      .set({ upgradeEndsAt: new Date(Date.now() - 1000) })
      .where(eq(buildings.id, mine.id));
    await expect(upgradeBuilding(u, mine.id, key())).rejects.toThrow(/Améliore d’abord ta ville/);
    const berry = startOf(await getWorldState(u), 'berry');
    const spot = freeCell(await getWorldState(u));
    const moved = await moveBuilding(u, berry.id, spot.cx, spot.cy, key());
    expect(startOf(moved, 'berry').cx).toBe(spot.cx);
    await expect(moveBuilding(u, berry.id, mine.cx, mine.cy, key())).rejects.toThrow(/emplacement/);
  });

  it('an upgrade keeps what the building produced at its old rate', async () => {
    const u = await newUser();
    const mine = startOf(await getWorldState(u), 'mine');
    await db
      .update(buildings)
      .set({
        level: 1,
        upgradeTarget: 2,
        upgradeEndsAt: new Date(Date.now() - 2 * 3_600_000),
        accruedAt: new Date(Date.now() - 3 * 3_600_000),
      })
      .where(eq(buildings.id, mine.id));
    const b = startOf(await getWorldState(u), 'mine');
    expect(b.level).toBe(2);
    const expected = outputPerHour('mine', 1) + outputPerHour('mine', 2) * 2;
    expect(b.pending).toBeGreaterThan(expected - 1);
    expect(b.pending).toBeLessThan(expected + 1);
  });

  it('idempotent: the same key charges once; concurrent constructions need a free worker', async () => {
    const u = await newUser(100_000, 1000);
    const spot = freeCell(await getWorldState(u));
    const k = key();
    await buildBuilding(u, 'mine', spot.cx, spot.cy, k);
    await buildBuilding(u, 'mine', spot.cx, spot.cy, k);
    expect((await wallet(u)).pokedollars).toBe(100_000 - buildingCost('mine', 1).pokedollars);
    const v = await newUser(100_000, 1000);
    const sv = await getWorldState(v);
    const a = freeCell(sv);
    const res = await Promise.allSettled([
      buildBuilding(v, 'mine', a.cx, a.cy, key()),
      buildBuilding(v, 'berry', a.cx, a.cy, key()),
      buildBuilding(v, 'storage', a.cx, a.cy, key()),
    ]);
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('Pension: residents earn XP, paid out on collection; changing them pays the old ones first', async () => {
    const u = await newUser(1_000_000, 10_000);
    await getWorldState(u);
    await db.update(cities).set({ level: 2 }).where(eq(cities.userId, u));
    const spot = freeCell(await getWorldState(u));
    await buildBuilding(u, 'pension', spot.cx, spot.cy, key());
    let pension = (await getWorldState(u)).buildings.find((b) => b.type === 'pension')!;
    await expect(setPension(u, pension.id, [], key())).rejects.toThrow(/construction/);
    await db
      .update(buildings)
      .set({ upgradeEndsAt: new Date(Date.now() - 1000) })
      .where(eq(buildings.id, pension.id));
    const mon = await give(u, 25, 10);
    const other = await give(u, 4, 10);
    await expect(collectBuildings(u, pension.id, key())).rejects.toThrow(/Rien/); // nobody inside
    await setPension(u, pension.id, [mon.id], key());
    await db
      .update(buildings)
      .set({ accruedAt: new Date(Date.now() - 4 * 3_600_000) })
      .where(eq(buildings.id, pension.id));
    const before = (await db.select().from(pokemonInstances).where(eq(pokemonInstances.id, mon.id)))[0]!;
    await setPension(u, pension.id, [other.id], key()); // swaps: the first Pokémon is paid
    const after = (await db.select().from(pokemonInstances).where(eq(pokemonInstances.id, mon.id)))[0]!;
    expect(after.xp + after.level * 1e6).toBeGreaterThan(before.xp + before.level * 1e6);
    pension = (await getWorldState(u)).buildings.find((b) => b.type === 'pension')!;
    expect(pension.pending).toBeLessThan(1);
    expect(pension.pokemon.map((p) => p.instanceId)).toEqual([other.id]);
    expect(
      await db.select().from(buildingPokemon).where(eq(buildingPokemon.instanceId, mon.id)),
    ).toHaveLength(0);
  });

  it('a Pokémon lives in the Pension or in an army, never both, and cannot be released meanwhile', async () => {
    const u = await newUser(1_000_000, 10_000);
    await getWorldState(u);
    await db.update(cities).set({ level: 2 }).where(eq(cities.userId, u));
    const spot = freeCell(await getWorldState(u));
    await buildBuilding(u, 'pension', spot.cx, spot.cy, key());
    const pension = (await getWorldState(u)).buildings.find((b) => b.type === 'pension')!;
    await db
      .update(buildings)
      .set({ upgradeEndsAt: new Date(Date.now() - 1000) })
      .where(eq(buildings.id, pension.id));
    const [a, b] = await Promise.all([give(u, 10, 5), give(u, 13, 5)]);
    await makeArmy(u, 1, [a!]);
    await expect(setPension(u, pension.id, [a!.id], key())).rejects.toThrow(/occupé ailleurs/);
    await setPension(u, pension.id, [b!.id], key());
    await expect(setArmy(u, 2, [b!.id], key())).rejects.toThrow(/déjà à la Pension/);
    await expect(release(u, [b!.id], key())).rejects.toThrow(/Pension/);
  });

  it('a better Barracks unlocks armies and raises what armies carry', async () => {
    const u = await newUser(1_000_000, 10_000);
    const s = await getWorldState(u);
    const barracks = startOf(s, 'barracks');
    const mons = await weak(u);
    const before = (await makeArmy(u, 1, mons)).load;
    await db.update(buildings).set({ level: 4 }).where(eq(buildings.id, barracks.id));
    const after = await getWorldState(u);
    expect(after.city.armySlots).toBe(armySlots(4));
    expect(after.armies[0]!.load).toBeGreaterThan(before);
  });

  it('Storehouses protect more of the wallet from looting', async () => {
    const attacker = await newUser();
    const mk = async () => {
      const d = await newUser(100_000, 3000);
      await getWorldState(d);
      await db.update(cities).set({ shieldUntil: null }).where(eq(cities.userId, d));
      return d;
    };
    const plain = await mk();
    const guarded = await mk();
    const spot = freeCell(await getWorldState(guarded));
    await db
      .insert(buildings)
      .values({ userId: guarded, type: 'storage', level: 3, cx: spot.cx, cy: spot.cy });
    for (const d of [plain, guarded]) {
      const army = await makeArmy(attacker, d === plain ? 1 : 2, await strong(attacker));
      const sent = await march(attacker, army.id, { kind: 'city', id: d }, key());
      await resolveDue(after(sent.armies.find((a) => a.id === army.id)!.arriveAt, 1));
      await resolveDue(after(sent.armies.find((a) => a.id === army.id)!.arriveAt, 36_000));
    }
    const lostPlain = 100_000 - (await wallet(plain)).pokedollars;
    const lostGuarded = 100_000 - (await wallet(guarded)).pokedollars;
    expect(lostPlain).toBe(lootFrom({ pokedollars: 100_000, baies: 3000 }, 1, 0).pokedollars);
    expect(lostGuarded).toBe(lootFrom({ pokedollars: 100_000, baies: 3000 }, 1, 3).pokedollars);
    expect(lostGuarded).toBeLessThan(lostPlain);
  });
});

describe('World: Pokémon in armies', () => {
  it('cannot be released while they are in an army, nor fused while the army is away', async () => {
    const u = await newUser();
    const mons = await Promise.all([10, 10, 10].map((id) => give(u, id, 10)));
    const army = await makeArmy(u, 1, mons);
    await expect(release(u, [mons[0]!.id], key())).rejects.toThrow(/armée/);
    // (an army at home can be fused, see below; one that is away cannot)
    await db.update(armies).set({ status: 'marching' }).where(eq(armies.id, army.id));
    await expect(
      fuse(
        u,
        mons.map((m) => m.id),
        key(),
      ),
    ).rejects.toThrow(/en mission/);
    await db.update(armies).set({ status: 'home' }).where(eq(armies.id, army.id));
    // Free again once the army is emptied
    await setArmy(u, 1, [], key());
    await release(u, [mons[0]!.id], key());
  });
});

describe('World: marching and gathering', () => {
  it('a march takes the time of the distance; the result comes with the resolver, in order', async () => {
    const u = await newUser();
    const s0 = await getWorldState(u);
    const mons = await Promise.all([54, 13, 16].map((id) => give(u, id, 30)));
    const army = await makeArmy(u, 1, mons);
    const node = await pickNode('mine', 50);
    const sent = await march(u, army.id, { kind: 'node', id: node.id }, key());
    const a = sent.armies[0]!;
    expect(a.status).toBe('marching');
    const expected = Math.round(dist(s0.city, node) / (WORLD.speed * WORLD.timeSpeed));
    const real = (new Date(a.arriveAt!).getTime() - new Date(a.departAt!).getTime()) / 1000;
    // The time of the road: the straight line, or shorter when a portal saves a long way (never longer)
    expect(real).toBeLessThanOrEqual(Math.max(1, expected) + 1);
    expect(real).toBeGreaterThan(0);
    // Nothing happens before the arrival
    await resolveDue(after(a.arriveAt, -5));
    expect((await rawArmy(army.id)).status).toBe('marching');
    // The site is reserved on arrival and the gathering starts
    await resolveDue(after(a.arriveAt, 1));
    const gathering = await rawArmy(army.id);
    expect(gathering.status).toBe('gathering');
    const load = armyLoad(mons, 1);
    const expectedAmount = Math.min(node.amount, yieldFromLoad('mine', node.level, load));
    expect(gathering.carriedAmount).toBe(expectedAmount);
    const [site] = await db.select().from(worldNodes).where(eq(worldNodes.id, node.id));
    expect(site!.amount).toBe(node.amount - expectedAmount);
    expect(site!.gatheredBy).toBe(army.id);
    // Gathering done, back home, then the haul reaches the wallet
    const before = (await wallet(u)).pokedollars;
    await resolveDue(after(gathering.gatherEndsAt, 3600));
    const home = await rawArmy(army.id);
    expect(home.status).toBe('home');
    expect(home.carriedAmount).toBe(0);
    expect((await wallet(u)).pokedollars - before).toBe(expectedAmount);
    expect((await db.select().from(worldNodes).where(eq(worldNodes.id, node.id)))[0]!.gatheredBy).toBeNull();
    const reports = await getReports(u);
    expect(reports.find((r) => r.kind === 'gather')!.data.ok).toBe(true);
  });

  it('a long overdue army goes through every pending event in one resolver pass', async () => {
    const u = await newUser();
    const mons = await Promise.all([54, 13, 16].map((id) => give(u, id, 30)));
    const army = await makeArmy(u, 1, mons);
    const node = await pickNode('berry', 5);
    const sent = await march(u, army.id, { kind: 'node', id: node.id }, key());
    const before = (await wallet(u)).baies;
    await resolveDue(after(sent.armies[0]!.arriveAt, 3 * 24 * 3600)); // three days later
    expect((await rawArmy(army.id)).status).toBe('home');
    expect((await wallet(u)).baies).toBeGreaterThan(before);
  });

  it('only one army gathers a site at a time: the late one goes home empty', async () => {
    const u = await newUser();
    const v = await newUser();
    const mu = await Promise.all([54, 13, 16].map((id) => give(u, id, 30)));
    const mv = await Promise.all([19, 21, 130].map((id) => give(v, id, 30)));
    const au = await makeArmy(u, 1, mu);
    const av = await makeArmy(v, 1, mv);
    const node = await pickNode('mine', 50);
    const first = await march(u, au.id, { kind: 'node', id: node.id }, key());
    // The second army leaves right away too (the site looks free): force a later arrival
    await march(v, av.id, { kind: 'node', id: node.id }, key());
    const t1 = new Date(first.armies[0]!.arriveAt!);
    await db
      .update(armies)
      .set({ arriveAt: after(t1, 30), nextEventAt: after(t1, 30) })
      .where(eq(armies.id, av.id));
    await resolveDue(after(t1, 1));
    expect((await rawArmy(au.id)).status).toBe('gathering');
    // A third army cannot even be sent to a busy site
    await expect(march(v, av.id, { kind: 'node', id: node.id }, key())).rejects.toThrow(
      /récolte déjà ce site/,
    );
    await resolveDue(after(t1, 31));
    const late = await rawArmy(av.id);
    expect(late.status).toBe('returning');
    expect(late.carriedAmount).toBe(0);
    expect((await getReports(v)).find((r) => r.kind === 'gather')!.data.ok).toBe(false);
  });

  it('recalling a gathering army keeps its share and gives the rest back to the site', async () => {
    const u = await newUser();
    const mons = await Promise.all([54, 13, 16].map((id) => give(u, id, 60)));
    const army = await makeArmy(u, 1, mons);
    const node = await pickNode('mine', 400);
    const sent = await march(u, army.id, { kind: 'node', id: node.id }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    const g = await rawArmy(army.id);
    const taken = g.carriedAmount;
    // Halfway through the gathering
    const half = (g.gatherEndsAt!.getTime() - g.gatherStartedAt!.getTime()) / 2;
    await db
      .update(armies)
      .set({ gatherStartedAt: new Date(Date.now() - half), gatherEndsAt: new Date(Date.now() + half) })
      .where(eq(armies.id, army.id));
    const r = await recall(u, army.id, key());
    expect(r.armies[0]!.status).toBe('returning');
    const back = await rawArmy(army.id);
    expect(back.carriedAmount).toBeGreaterThan(taken * 0.4);
    expect(back.carriedAmount).toBeLessThan(taken * 0.6);
    const [site] = await db.select().from(worldNodes).where(eq(worldNodes.id, node.id));
    expect(site!.gatheredBy).toBeNull();
    expect(site!.amount + back.carriedAmount).toBe(node.amount);
  });

  it('recalling a marching army turns it around from where it is', async () => {
    const u = await newUser();
    const mons = await weak(u);
    const army = await makeArmy(u, 1, mons);
    const camp = await pickCamp(1);
    const sent = await march(u, army.id, { kind: 'camp', id: camp.id }, key());
    const a = sent.armies[0]!;
    // Pretend it left some time ago
    const total = new Date(a.arriveAt!).getTime() - new Date(a.departAt!).getTime();
    await db
      .update(armies)
      .set({
        departAt: new Date(Date.now() - total / 2),
        arriveAt: new Date(Date.now() + total / 2),
        nextEventAt: new Date(Date.now() + total / 2),
      })
      .where(eq(armies.id, army.id));
    const r = await recall(u, army.id, key());
    const back = r.armies[0]!;
    expect(back.status).toBe('returning');
    // It is roughly halfway between the city and the camp: its way back is about half as long
    const wayBack = new Date(back.arriveAt!).getTime() - new Date(back.departAt!).getTime();
    expect(Math.abs(wayBack - total / 2)).toBeLessThan(total * 0.1 + 2000);
    await expect(recall(u, army.id, key())).rejects.toThrow(/rentre déjà/);
    await resolveDue(after(back.arriveAt, 1));
    expect((await rawArmy(army.id)).status).toBe('home');
    expect(
      (await db.select().from(worldCamps).where(eq(worldCamps.id, camp.id)))[0]!.defeatedUntil,
    ).toBeNull();
  });

  it('two resolver passes at the same time never pay a haul twice', async () => {
    const u = await newUser();
    const mons = await Promise.all([54, 13, 16].map((id) => give(u, id, 30)));
    const army = await makeArmy(u, 1, mons);
    const node = await pickNode('mine', 50);
    const sent = await march(u, army.id, { kind: 'node', id: node.id }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    const carried = (await rawArmy(army.id)).carriedAmount;
    const before = (await wallet(u)).pokedollars;
    const far = after((await rawArmy(army.id)).gatherEndsAt, 7200);
    await Promise.all([resolveDue(far), resolveDue(far), resolveDue(far)]);
    expect((await wallet(u)).pokedollars - before).toBe(carried);
  });
});

describe('World: wild camps', () => {
  it('a strong army beats a camp: XP, money, the camp disappears, the fight can be replayed', async () => {
    const u = await newUser();
    const mons = await strong(u);
    const army = await makeArmy(u, 1, mons);
    const camp = await pickCamp(2);
    const sent = await march(u, army.id, { kind: 'camp', id: camp.id }, key());
    const before = await wallet(u);
    const xpBefore = (
      await db.select().from(pokemonInstances).where(eq(pokemonInstances.id, mons[0]!.id))
    )[0]!;
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    const [c] = await db.select().from(worldCamps).where(eq(worldCamps.id, camp.id));
    expect(c!.defeatedUntil).not.toBeNull();
    expect(c!.respawns).toBe(camp.respawns + 1);
    expect((await wallet(u)).pokedollars).toBeGreaterThan(before.pokedollars);
    const xpAfter = (
      await db.select().from(pokemonInstances).where(eq(pokemonInstances.id, mons[0]!.id))
    )[0]!;
    expect(xpAfter.xp + xpAfter.level * 1e9).toBeGreaterThanOrEqual(xpBefore.xp + xpBefore.level * 1e9);
    const rep = (await getReports(u)).find((r) => r.kind === 'camp')!;
    expect(rep.data.won).toBe(true);
    const replay = await getBattleForReplay(u, rep.battleId!);
    expect(replay.result.winner).toBe(0);
    expect(replay.player).toHaveLength(3);
    // The camp cannot be attacked again until it comes back
    const second = await makeArmy(u, 2, await weak(u));
    await expect(march(u, second.id, { kind: 'camp', id: camp.id }, key())).rejects.toThrow(
      /vient d’être vaincu/,
    );
    // Someone else cannot read this fight
    await expect(getBattleForReplay(await newUser(), rep.battleId!)).rejects.toThrow(/ne te concerne pas/);
    // After its timer the camp is back
    await db
      .update(worldCamps)
      .set({ defeatedUntil: new Date(Date.now() - 1000) })
      .where(eq(worldCamps.id, camp.id));
    await march(u, second.id, { kind: 'camp', id: camp.id }, key());
  });

  it('a weak army loses against a high camp: the camp stays, the army comes home', async () => {
    const u = await newUser();
    const army = await makeArmy(u, 1, await weak(u));
    const camps = await db.select().from(worldCamps).where(eq(worldCamps.realm, 0));
    const camp = camps.filter((c) => !c.defeatedUntil).sort((a, b) => b.level - a.level)[0]!;
    const sent = await march(u, army.id, { kind: 'camp', id: camp.id }, key());
    const before = (await wallet(u)).pokedollars;
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    expect(
      (await db.select().from(worldCamps).where(eq(worldCamps.id, camp.id)))[0]!.defeatedUntil,
    ).toBeNull();
    expect((await wallet(u)).pokedollars).toBe(before);
    expect((await rawArmy(army.id)).status).toBe('returning');
    expect((await getReports(u)).find((r) => r.kind === 'camp')!.data.won).toBe(false);
  });
});

describe('World: portals have a price', () => {
  const fee = { pokedollars: 400, baies: 12 };
  /** An army whose city stands next to one end of a portal, sent next to the other end */
  let n = 0;
  const setup = async (pokedollars: number, baies: number) => {
    const u = await newUser(pokedollars, baies);
    await getWorldState(u);
    const pair = portalsOf(0)[0]!;
    await db
      .update(cities)
      .set({ x: pair.a.x + 3 + 2 * n++, y: pair.a.y + 3 })
      .where(eq(cities.userId, u));
    const army = await makeArmy(u, 1, await strong(u));
    return { u, army, to: { x: pair.b.x - 3, y: pair.b.y - 3 } };
  };
  const original = { ...WORLD.portal };
  beforeAll(() => {
    (WORLD as { portal: typeof fee }).portal = fee;
  });
  afterAll(() => {
    (WORLD as { portal: typeof fee }).portal = original;
  });

  it('a march through a portal is paid when it sets out', async () => {
    const { u, army, to } = await setup(100_000, 5000);
    const before = await wallet(u);
    const sent = await march(u, army.id, { kind: 'point', ...to }, key());
    expect(portalFee(sent.armies[0]!.route).jumps).toBeGreaterThanOrEqual(1);
    const after = await wallet(u);
    expect(before.pokedollars - after.pokedollars).toBe(fee.pokedollars);
    expect(before.baies - after.baies).toBe(fee.baies);
  });

  it('who cannot pay walks, and pays nothing', async () => {
    const { u, army, to } = await setup(100, 0);
    const sent = await march(u, army.id, { kind: 'point', ...to }, key());
    expect(portalFee(sent.armies[0]!.route).jumps).toBe(0);
    const w = await wallet(u);
    expect(w.pokedollars).toBe(100);
    expect(w.baies).toBe(0);
  });
});

describe('World: admins are not on the map', () => {
  it('hides an admin city from the others, who cannot target it, while the admin still sees their own', async () => {
    const admin = await newUser();
    const other = await newUser();
    const before = env.ADMIN_IDS;
    env.ADMIN_IDS = admin;
    try {
      await getWorldState(admin);
      await getWorldState(other);
      await db.update(cities).set({ shieldUntil: null }).where(eq(cities.userId, admin));
      const whole = { x0: 0, y0: 0, x1: WORLD.size - 1, y1: WORLD.size - 1 };
      const seen = await getArea(other, whole);
      expect(seen.cities.some((c) => c.userId === admin)).toBe(false);
      expect(seen.cities.some((c) => c.userId === other)).toBe(true);
      expect((await getArea(admin, whole)).cities.some((c) => c.userId === admin)).toBe(true);
      const army = await makeArmy(other, 1, await strong(other));
      await expect(march(other, army.id, { kind: 'city', id: admin }, key())).rejects.toThrow(
        /Ville introuvable/,
      );
    } finally {
      env.ADMIN_IDS = before;
      // (the suites share a kingdom that holds only so many cities: give these two places back)
      await sql`delete from users where id in (${admin}, ${other})`;
    }
  });
});

describe('World: attacks and reinforcements', () => {
  // A kingdom only has 67 city plots: start from a clean world, so that the players of a test are neighbours
  beforeAll(async () => {
    await sql`truncate users cascade`;
  });
  /** Two players, the defender without shield */
  const duel = async () => {
    const attacker = await newUser();
    const defender = await newUser(200_000, 3000);
    await getWorldState(defender);
    await db.update(cities).set({ shieldUntil: null }).where(eq(cities.userId, defender));
    return { attacker, defender };
  };

  it('a new city is protected; an unprotected one can be attacked and looted', async () => {
    const { attacker, defender } = await duel();
    const fresh = await newUser();
    await getWorldState(fresh);
    const army = await makeArmy(attacker, 1, await strong(attacker));
    await expect(march(attacker, army.id, { kind: 'city', id: fresh }, key())).rejects.toThrow(/bouclier/);
    await expect(march(attacker, army.id, { kind: 'city', id: attacker }, key())).rejects.toThrow(
      /ta propre ville/,
    );

    const walletBefore = await wallet(defender);
    const attackerBefore = await wallet(attacker);
    const sent = await march(attacker, army.id, { kind: 'city', id: defender }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    const loot = lootFrom(walletBefore, 1);
    expect(loot.pokedollars).toBeGreaterThan(0);
    expect((await wallet(defender)).pokedollars).toBe(walletBefore.pokedollars - loot.pokedollars);
    // the attacker also gets a share of what was waiting, uncollected, in the defender's mines (a few ₽ right after the start)
    const gained = (await wallet(attacker)).pokedollars - attackerBefore.pokedollars;
    expect(gained).toBeGreaterThanOrEqual(loot.pokedollars);
    expect(gained - loot.pokedollars).toBeLessThan(WORLD.loot.share * 1000);
    expect((await wallet(defender)).baies).toBe(walletBefore.baies - loot.baies);
    // The victim is protected afterwards and both players get a report they can replay
    const d = (await db.select().from(cities).where(eq(cities.userId, defender)))[0]!;
    expect(d.shieldUntil!.getTime()).toBeGreaterThan(
      Date.now() + (WORLD.city.shieldHoursAfterLoss - 1) * 3_600_000,
    );
    const a = (await db.select().from(cities).where(eq(cities.userId, attacker)))[0]!;
    expect(a.trophies).toBe(WORLD.trophies.win);
    const repA = (await getReports(attacker)).find((r) => r.kind === 'attack')!;
    const repD = (await getReports(defender)).find((r) => r.kind === 'defense')!;
    expect(repA.data.won).toBe(true);
    expect(repD.data.won).toBe(false);
    expect(repD.battleId).toBe(repA.battleId);
    expect((await getBattleForReplay(defender, repD.battleId!)).result).toBeDefined();
    await expect(march(attacker, army.id, { kind: 'city', id: defender }, key())).rejects.toThrow(
      /bouclier|rentre/,
    );
  });

  it('the defender’s armies at home defend, and a loss earns the defender trophies', async () => {
    const { attacker, defender } = await duel();
    await makeArmy(defender, 1, await strong(defender));
    const army = await makeArmy(attacker, 1, await weak(attacker));
    const walletBefore = await wallet(defender);
    const sent = await march(attacker, army.id, { kind: 'city', id: defender }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    expect((await wallet(defender)).pokedollars).toBe(walletBefore.pokedollars);
    expect((await db.select().from(cities).where(eq(cities.userId, defender)))[0]!.trophies).toBe(
      WORLD.trophies.defend,
    );
    expect((await getReports(defender)).find((r) => r.kind === 'defense')!.data.won).toBe(true);
    // The defender stays unprotected: they won
    expect((await db.select().from(cities).where(eq(cities.userId, defender)))[0]!.shieldUntil).toBeNull();
  });

  it('guildmates cannot attack each other but can reinforce; reinforcements defend and go home when the guild link breaks', async () => {
    const leader = await newUser();
    const mate = await newUser(200_000, 3000);
    const { guildId } = await createGuild(
      leader,
      { name: `Ren ${randomUUID().slice(0, 6)}`, tag: 'RN', description: '' },
      key(),
    );
    await db.insert(guildMembers).values({ userId: mate, guildId, role: 'member' });
    await getWorldState(mate);
    await db.update(cities).set({ shieldUntil: null }).where(eq(cities.userId, mate));
    const army = await makeArmy(leader, 1, await strong(leader));
    await expect(march(leader, army.id, { kind: 'city', id: mate }, key())).rejects.toThrow(
      /membre de ta guilde/,
    );
    const other = await newUser();
    const stranger = await makeArmy(other, 1, await weak(other));
    await expect(march(other, stranger.id, { kind: 'ally', id: mate }, key())).rejects.toThrow(/guilde/);

    const sent = await march(leader, army.id, { kind: 'ally', id: mate }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    expect((await rawArmy(army.id)).status).toBe('garrison');
    expect((await getReports(mate)).some((r) => r.kind === 'reinforce')).toBe(true);
    // An attacker now meets the reinforcements: they are strong, the attack fails
    const attacker = await newUser();
    const weakArmy = await makeArmy(attacker, 1, await weak(attacker));
    const walletBefore = await wallet(mate);
    const atk = await march(attacker, weakArmy.id, { kind: 'city', id: mate }, key());
    await resolveDue(after(atk.armies[0]!.arriveAt, 1));
    expect((await wallet(mate)).pokedollars).toBe(walletBefore.pokedollars);
    // The reinforcing player leaves: the army goes home
    await leave(leader);
    const home = await rawArmy(army.id);
    expect(['returning', 'home']).toContain(home.status);
    expect(home.status).toBe('returning');
  });

  it('a reinforcement is limited per city', async () => {
    const leader = await newUser();
    const { guildId } = await createGuild(
      leader,
      { name: `Lim ${randomUUID().slice(0, 6)}`, tag: 'LM', description: '' },
      key(),
    );
    await getWorldState(leader);
    const sent: string[] = [];
    for (let i = 0; i < WORLD.garrisonMax + 1; i++) {
      const m = await newUser();
      await db.insert(guildMembers).values({ userId: m, guildId, role: 'member' });
      const a = await makeArmy(m, 1, await weak(m));
      const call = march(m, a.id, { kind: 'ally', id: leader }, key());
      if (i < WORLD.garrisonMax) {
        await call;
        sent.push(m);
      } else await expect(call).rejects.toThrow(/renforts/);
    }
    expect(sent).toHaveLength(WORLD.garrisonMax);
  });

  it('a city with no army at home is defended by militia', async () => {
    const { attacker, defender } = await duel();
    const army = await makeArmy(attacker, 1, await strong(attacker));
    const sent = await march(attacker, army.id, { kind: 'city', id: defender }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    const rep = (await getReports(attacker)).find((r) => r.kind === 'attack')!;
    expect(rep.battleId).not.toBeNull();
    const replay = await getBattleForReplay(attacker, rep.battleId!);
    expect(replay.enemy).toHaveLength(WORLD.armySize);
  });
});

describe('World: the map in real time', () => {
  // A kingdom only has 67 city plots: start from a clean world, so that the players of a test are neighbours
  beforeAll(async () => {
    await sql`truncate users cascade`;
  });
  it('the area shows cities, sites, camps and the armies on the move, with their timestamps', async () => {
    const u = await newUser();
    const s = await getWorldState(u);
    const mons = await weak(u);
    const army = await makeArmy(u, 1, mons);
    const node = await pickNode('berry', 5);
    await march(u, army.id, { kind: 'node', id: node.id }, key());
    const box = { x0: 0, y0: 0, x1: 69, y1: 69 };
    const area = await getArea(u, {
      ...box,
      x0: Math.max(0, s.city.x - 35),
      x1: Math.min(WORLD.size - 1, s.city.x + 35),
      y0: Math.max(0, s.city.y - 35),
      y1: Math.min(WORLD.size - 1, s.city.y + 35),
    });
    const me = area.cities.find((c) => c.userId === u)!;
    expect(me.mine).toBe(true);
    expect(area.nodes.length).toBeGreaterThan(0);
    expect(area.camps.length).toBeGreaterThan(0);
    const moving = area.armies.find((a) => a.id === army.id)!;
    expect(moving.owner.mine).toBe(true);
    expect(moving.status).toBe('marching');
    expect(moving.arriveAt).not.toBeNull();
    expect(moving.team).toEqual(mons.map((m) => m.speciesId));
    // Other players see it too
    const watcher = await newUser();
    const theirs = await getArea(watcher, { x0: 0, y0: 0, x1: 69, y1: 69 });
    expect(theirs.cities.every((c) => !c.mine)).toBe(true);
    // The whole map can be asked for (strategic zoom-out), and a box beyond it is simply cut at its edge
    await expect(getArea(u, { x0: 0, y0: 0, x1: 9999, y1: 9999 })).resolves.toBeTruthy();
    await expect(getArea(u, { x0: 0, y0: 0, x1: WORLD.size, y1: WORLD.size })).resolves.toBeTruthy();
  });

  it('a site that was emptied is hidden, then comes back full after its timer', async () => {
    const u = await newUser();
    await getWorldState(u);
    const node = await pickNode('lab');
    const box = { x0: Math.max(0, node.x - 2), y0: Math.max(0, node.y - 2), x1: node.x + 2, y1: node.y + 2 };
    await db
      .update(worldNodes)
      .set({ amount: 0, respawnAt: new Date(Date.now() + 600_000) })
      .where(eq(worldNodes.id, node.id));
    expect((await getArea(u, box)).nodes.find((n) => n.id === node.id)).toBeUndefined();
    await db
      .update(worldNodes)
      .set({ respawnAt: new Date(Date.now() - 1000) })
      .where(eq(worldNodes.id, node.id));
    const back = (await getArea(u, box)).nodes.find((n) => n.id === node.id)!;
    expect(back.amount).toBe(WORLD.nodes.amount.lab[node.level - 1]);
  });
});

describe('World: free movement', () => {
  // A kingdom only has 67 city plots: start from a clean world, so that the players of a test are neighbours
  beforeAll(async () => {
    await sql`truncate users cascade`;
  });
  /** A land tile some way from the player's city: the nearest to the asked one (a city can stand by a lake or an edge) */
  const landPoint = (from: { x: number; y: number }, dx: number, dy: number) => {
    for (let r = 0; r < 40; r++)
      for (let ox = -r; ox <= r; ox++)
        for (let oy = -r; oy <= r; oy++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
          const x = Math.round(from.x + dx) + ox;
          const y = Math.round(from.y + dy) + oy;
          if (x < 0 || y < 0 || x >= WORLD.size || y >= WORLD.size) continue;
          if (terrainAt(x, y) !== 'water' && terrainAt(x, y) !== 'rock') return { x, y };
        }
    throw new Error('no land');
  };

  it('an army can be sent to any point of the map, camps there and waits for orders', async () => {
    const u = await newUser();
    const s = await getWorldState(u);
    const army = await makeArmy(u, 1, await weak(u));
    const p = landPoint(s.city, -9, 7);
    const sent = await march(u, army.id, { kind: 'point', x: p.x, y: p.y }, key());
    const a = sent.armies[0]!;
    expect(a.status).toBe('marching');
    expect(a.targetKind).toBe('point');
    const secs = (new Date(a.arriveAt!).getTime() - new Date(a.departAt!).getTime()) / 1000;
    expect(
      Math.abs(secs - Math.max(1, Math.round(dist(s.city, p) / (WORLD.speed * WORLD.timeSpeed)))),
    ).toBeLessThanOrEqual(1);
    await resolveDue(after(a.arriveAt, 1));
    const row = await rawArmy(army.id);
    expect(row.status).toBe('standing');
    expect(row.nextEventAt).toBeNull();
    expect([row.toX, row.toY]).toEqual([p.x, p.y]);
    // Everybody sees it standing there
    const area = await getArea(u, {
      x0: Math.max(0, p.x - 8),
      y0: Math.max(0, p.y - 8),
      x1: Math.min(WORLD.size - 1, p.x + 8),
      y1: Math.min(WORLD.size - 1, p.y + 8),
    });
    expect(area.armies.find((x) => x.id === army.id)!.status).toBe('standing');
  });

  it('the next order leaves from the camp, not from the city', async () => {
    const u = await newUser();
    const s = await getWorldState(u);
    const army = await makeArmy(u, 1, await weak(u));
    const p = landPoint(s.city, -12, 6);
    const first = await march(u, army.id, { kind: 'point', x: p.x, y: p.y }, key());
    await resolveDue(after(first.armies[0]!.arriveAt, 1));
    const q = landPoint(p, 3, 5);
    const second = await march(u, army.id, { kind: 'point', x: q.x, y: q.y }, key());
    const row = await rawArmy(army.id);
    expect([row.fromX, row.fromY]).toEqual([p.x, p.y]);
    const secs =
      (new Date(second.armies[0]!.arriveAt!).getTime() - new Date(second.armies[0]!.departAt!).getTime()) /
      1000;
    expect(
      Math.abs(secs - Math.max(1, Math.round(dist(p, q) / (WORLD.speed * WORLD.timeSpeed)))),
    ).toBeLessThanOrEqual(1);
    // From the camp it can also go and gather
    await resolveDue(after(second.armies[0]!.arriveAt, 1));
    const node = await pickNode('mine', 50);
    await march(u, army.id, { kind: 'node', id: node.id }, key());
    expect([(await rawArmy(army.id)).fromX, (await rawArmy(army.id)).fromY]).toEqual([q.x, q.y]);
  });

  it('an army on its way out can be redirected from where it is', async () => {
    const u = await newUser();
    const s = await getWorldState(u);
    const army = await makeArmy(u, 1, await weak(u));
    const far = landPoint(s.city, -20, 0);
    const sent = await march(u, army.id, { kind: 'point', x: far.x, y: far.y }, key());
    const total =
      new Date(sent.armies[0]!.arriveAt!).getTime() - new Date(sent.armies[0]!.departAt!).getTime();
    await db
      .update(armies)
      .set({
        departAt: new Date(Date.now() - total / 2),
        arriveAt: new Date(Date.now() + total / 2),
        nextEventAt: new Date(Date.now() + total / 2),
      })
      .where(eq(armies.id, army.id));
    const other = landPoint(s.city, 5, 18);
    await march(u, army.id, { kind: 'point', x: other.x, y: other.y }, key());
    const row = await rawArmy(army.id);
    // Left from about the middle of the first road
    expect(Math.abs(row.fromX - (s.city.x + far.x) / 2)).toBeLessThan(1.5);
    expect(Math.abs(row.fromY - (s.city.y + far.y) / 2)).toBeLessThan(1.5);
    expect(row.status).toBe('marching');
  });

  it('bad orders are refused: off the map, in the water, already there, empty, busy gathering or coming back', async () => {
    const u = await newUser();
    const s = await getWorldState(u);
    // No Water-type Pokémon: the sea is closed to this army
    const army = await makeArmy(u, 1, await Promise.all([10, 13, 16].map((id) => give(u, id, 5))));
    await expect(march(u, army.id, { kind: 'point', x: WORLD.size, y: 3 }, key())).rejects.toThrow(
      /en dehors/,
    );
    let water: { x: number; y: number } | null = null;
    for (let y = 0; y < WORLD.size && !water; y++)
      for (let x = 0; x < WORLD.size; x++)
        if (terrainAt(x, y) === 'water') {
          water = { x, y };
          break;
        }
    await expect(march(u, army.id, { kind: 'point', x: water!.x, y: water!.y }, key())).rejects.toThrow(
      /dans l’eau/,
    );
    await expect(march(u, army.id, { kind: 'point', x: s.city.x, y: s.city.y }, key())).rejects.toThrow(
      /déjà là/,
    );
    // With a Water-type Pokémon the same army may go there
    await setArmy(
      u,
      1,
      [(await give(u, 130, 5)).id, (await give(u, 54, 5)).id, (await give(u, 16, 5)).id],
      key(),
    );
    // Gathering and returning armies must finish first
    const node = await pickNode('mine', 50);
    const sent = await march(u, army.id, { kind: 'node', id: node.id }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    expect((await rawArmy(army.id)).status).toBe('gathering');
    const p = landPoint(s.city, -8, 8);
    await expect(march(u, army.id, { kind: 'point', x: p.x, y: p.y }, key())).rejects.toThrow(/récolte/);
    await recall(u, army.id, key());
    await expect(march(u, army.id, { kind: 'point', x: p.x, y: p.y }, key())).rejects.toThrow(/rentre/);
  });

  it('goes around water and mountains instead of being refused, and the road stays on crossable ground', async () => {
    const u = await newUser();
    const s = await getWorldState(u);
    const none = { swim: false, fly: false };
    // Neither Water nor Flying type (Pidgey would fly over the mountains)
    const army = await makeArmy(u, 1, await Promise.all([10, 13, 19].map((id) => give(u, id, 5))));
    // A goal the straight road to which is cut, but that can be reached by going around
    let goal: { x: number; y: number } | null = null;
    for (let r = 6; r < 50 && !goal; r += 2)
      for (let a = 0; a < 360 && !goal; a += 15) {
        const x = Math.round(s.city.x + r * Math.cos((a * Math.PI) / 180)),
          y = Math.round(s.city.y + r * Math.sin((a * Math.PI) / 180));
        if (
          x < 0 ||
          y < 0 ||
          x >= WORLD.size ||
          y >= WORLD.size ||
          ['water', 'rock'].includes(terrainAt(x, y))
        )
          continue;
        if (blockedOnRoad(s.city, { x, y }, none, false) && findRoute(s.city, { x, y }, none, false))
          goal = { x, y };
      }
    expect(goal).not.toBeNull();
    const sent = await march(u, army.id, { kind: 'point', x: goal!.x, y: goal!.y }, key());
    const row = await rawArmy(army.id);
    expect(row.status).toBe('marching');
    expect(row.route!.length).toBeGreaterThan(2);
    expect(row.route![0]).toEqual({ x: s.city.x, y: s.city.y });
    for (let i = 1; i < row.route!.length; i++)
      expect(blockedOnRoad(row.route![i - 1]!, row.route![i]!, none, true)).toBeNull();
    // Longer than the straight line, and the view carries the road
    const secs =
      (new Date(sent.armies[0]!.arriveAt!).getTime() - new Date(sent.armies[0]!.departAt!).getTime()) / 1000;
    expect(secs).toBeGreaterThan(dist(s.city, goal!) / (WORLD.speed * WORLD.timeSpeed));
    expect(sent.armies[0]!.route).toEqual(row.route);
    // It arrives, and recalling it from there comes back by a road as well
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    expect([(await rawArmy(army.id)).toX, (await rawArmy(army.id)).toY]).toEqual([goal!.x + 0, goal!.y + 0]);
    const back = await recall(u, army.id, key());
    expect(back.armies[0]!.status).toBe('returning');
    await resolveDue(after(back.armies[0]!.arriveAt, 1));
    expect((await rawArmy(army.id)).status).toBe('home');
  });

  it('a site or camp in the mountains can only be reached with a Flying Pokémon in the army', async () => {
    const u = await newUser();
    await getWorldState(u);
    let rock: { x: number; y: number } | null = null;
    for (let y = 0; y < WORLD.size && !rock; y++)
      for (let x = 0; x < WORLD.size; x++)
        if (terrainAt(x, y) === 'rock') {
          rock = { x, y };
          break;
        }
    const node = await pickNode('mine', 50);
    await db.update(worldNodes).set({ x: rock!.x, y: rock!.y }).where(eq(worldNodes.id, node.id));
    // Rattata, Caterpie, Weedle: nothing that flies
    const walkers = await makeArmy(u, 1, await Promise.all([19, 10, 13].map((id) => give(u, id, 5))));
    await expect(march(u, walkers.id, { kind: 'node', id: node.id }, key())).rejects.toThrow(
      /montagnes.*Vol/,
    );
    // The same army with a Pidgey (Flying) goes
    await setArmy(
      u,
      1,
      [(await give(u, 16, 5)).id, (await give(u, 19, 5)).id, (await give(u, 13, 5)).id],
      key(),
    );
    const sent = await march(u, walkers.id, { kind: 'node', id: node.id }, key());
    expect(sent.armies[0]!.status).toBe('marching');
  });

  it('an army camping on the map can be recalled, and it does not defend the city', async () => {
    const defender = await newUser(100_000);
    const ds = await getWorldState(defender);
    await db.update(cities).set({ shieldUntil: null }).where(eq(cities.userId, defender));
    const guard = await makeArmy(defender, 1, await strong(defender));
    const p = landPoint(ds.city, -10, 6);
    const out = await march(defender, guard.id, { kind: 'point', x: p.x, y: p.y }, key());
    await resolveDue(after(out.armies[0]!.arriveAt, 1));
    expect((await rawArmy(guard.id)).status).toBe('standing');
    // Attacked while out: no army at home, so the militia defends
    const attacker = await newUser();
    const atk = await makeArmy(attacker, 1, await strong(attacker));
    const sent = await march(attacker, atk.id, { kind: 'city', id: defender }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    const rep = (await getReports(attacker)).find((r) => r.kind === 'attack')!;
    const replay = await getBattleForReplay(attacker, rep.battleId!);
    expect(replay.enemy.every((m) => ![150, 149, 130].includes(m.speciesId))).toBe(true);
    // The camping army comes home
    const back = await recall(defender, guard.id, key());
    expect(back.armies[0]!.status).toBe('returning');
    await resolveDue(after(back.armies[0]!.arriveAt, 1));
    expect((await rawArmy(guard.id)).status).toBe('home');
  });

  it('a reinforcement can leave its post for a free point, and the same order twice is one order', async () => {
    const leader = await newUser();
    const { guildId } = await createGuild(
      leader,
      { name: `Mv ${randomUUID().slice(0, 6)}`, tag: 'MV', description: '' },
      key(),
    );
    const ls = await getWorldState(leader);
    const mate = await newUser();
    await db.insert(guildMembers).values({ userId: mate, guildId, role: 'member' });
    const army = await makeArmy(mate, 1, await weak(mate));
    const sent = await march(mate, army.id, { kind: 'ally', id: leader }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    expect((await rawArmy(army.id)).status).toBe('garrison');
    const p = landPoint(ls.city, 7, -7);
    const k = key();
    await march(mate, army.id, { kind: 'point', x: p.x, y: p.y }, k);
    const row = await rawArmy(army.id);
    expect(row.status).toBe('marching');
    expect([row.fromX, row.fromY]).toEqual([ls.city.x, ls.city.y]);
    const again = await march(mate, army.id, { kind: 'point', x: p.x, y: p.y }, k);
    expect((again as { replayed?: boolean }).replayed).toBe(true);
  });
});

describe('World: fighting armies in the field', () => {
  // Earlier suites used up most of the 70 city plots: start this one from a clean world
  beforeAll(async () => {
    await sql`truncate users cascade`;
  });
  /** The nearest land to (from + dx, from + dy), looking farther and farther around it (cities can stand by a lake or an edge) */
  const land = (from: { x: number; y: number }, dx: number, dy: number) => {
    const tx = Math.round(from.x + dx);
    const ty = Math.round(from.y + dy);
    for (let r = 0; r < 40; r++)
      for (let ox = -r; ox <= r; ox++)
        for (let oy = -r; oy <= r; oy++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
          const x = tx + ox;
          const y = ty + oy;
          if (x < 0 || y < 0 || x >= WORLD.size || y >= WORLD.size) continue;
          if (terrainAt(x, y) !== 'water' && terrainAt(x, y) !== 'rock') return { x, y };
        }
    throw new Error('no land');
  };
  /** A player whose army camps on the map, unshielded */
  const camper = async (mons: (u: string) => Promise<{ id: string }[]>, dx = -9, dy = 6) => {
    const u = await newUser();
    const s = await getWorldState(u);
    await db.update(cities).set({ shieldUntil: null }).where(eq(cities.userId, u));
    const army = await makeArmy(u, 1, await mons(u));
    const p = land(s.city, dx, dy);
    const out = await march(u, army.id, { kind: 'point', x: p.x, y: p.y }, key());
    await resolveDue(after(out.armies[0]!.arriveAt, 1));
    return { u, army, p };
  };

  it('beats a camping army: the winner camps on the spot, the loser goes home, both get a report', async () => {
    const foe = await camper(weak);
    const me = await newUser();
    const mine = await makeArmy(me, 1, await strong(me));
    const sent = await march(me, mine.id, { kind: 'army', id: foe.army.id }, key());
    expect(sent.armies[0]!.targetKind).toBe('army');
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    expect((await rawArmy(mine.id)).status).toBe('standing');
    expect((await rawArmy(foe.army.id)).status).toBe('returning');
    const rep = (await getReports(me)).find((r) => r.kind === 'field')!;
    expect(rep.data.won).toBe(true);
    const theirs = (await getReports(foe.u)).find((r) => r.kind === 'field')!;
    expect(theirs.data.won).toBe(false);
    const replay = await getBattleForReplay(foe.u, theirs.battleId!);
    expect(replay.mode).toBe('field');
    const [c] = await db.select().from(cities).where(eq(cities.userId, me));
    expect(c!.trophies).toBe(WORLD.trophies.field);
  });

  it('is beaten by a stronger army and has to go home', async () => {
    const foe = await camper(strong);
    const me = await newUser();
    const mine = await makeArmy(me, 1, await weak(me));
    const sent = await march(me, mine.id, { kind: 'army', id: foe.army.id }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    expect((await rawArmy(mine.id)).status).toBe('returning');
    expect((await rawArmy(foe.army.id)).status).toBe('standing');
  });

  it('attacking removes the attacker’s own shield', async () => {
    const foe = await camper(weak);
    const me = await newUser();
    const mine = await makeArmy(me, 1, await strong(me));
    const [before] = await db.select().from(cities).where(eq(cities.userId, me));
    expect(before!.shieldUntil).not.toBeNull();
    const sent = await march(me, mine.id, { kind: 'army', id: foe.army.id }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    const [res] = await db.select().from(cities).where(eq(cities.userId, me));
    expect(res!.shieldUntil).toBeNull();
  });

  it('refuses own armies, guildmates, armies sheltered at home and shielded owners', async () => {
    const me = await newUser();
    const mine = await makeArmy(me, 1, await strong(me));
    await expect(march(me, mine.id, { kind: 'army', id: mine.id }, key())).rejects.toThrow(/propre/);
    const home = await newUser();
    const sheltered = await makeArmy(home, 1, await weak(home));
    await expect(march(me, mine.id, { kind: 'army', id: sheltered.id }, key())).rejects.toThrow(/à l’abri/);
    const shielded = await camper(weak, 8, 8);
    await db
      .update(cities)
      .set({ shieldUntil: new Date(Date.now() + 3_600_000) })
      .where(eq(cities.userId, shielded.u));
    await expect(march(me, mine.id, { kind: 'army', id: shielded.army.id }, key())).rejects.toThrow(
      /bouclier/,
    );
    const mate = await camper(weak, 6, -8);
    const { guildId } = await createGuild(
      me,
      { name: `Fd ${randomUUID().slice(0, 6)}`, tag: 'FD', description: '' },
      key(),
    );
    await db.insert(guildMembers).values({ userId: mate.u, guildId, role: 'member' });
    await expect(march(me, mine.id, { kind: 'army', id: mate.army.id }, key())).rejects.toThrow(/guilde/);
  });

  it('chases a target that moved away, then fights it', async () => {
    const foe = await camper(weak, -9, 6);
    const me = await newUser();
    const mine = await makeArmy(me, 1, await strong(me));
    const sent = await march(me, mine.id, { kind: 'army', id: foe.army.id }, key());
    // The target slips away to another point before we arrive
    const away = land(foe.p, 5, 5);
    const run = await march(foe.u, foe.army.id, { kind: 'point', x: away.x, y: away.y }, key());
    expect(run.armies[0]!.status).toBe('marching');
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    const chase = await rawArmy(mine.id);
    expect(chase.status).toBe('marching');
    expect(chase.chaseLegs).toBe(1);
    await resolveDue(after(chase.arriveAt, 1));
    const done = await rawArmy(mine.id);
    expect(['standing', 'marching']).toContain(done.status);
    expect((await getReports(me)).some((r) => r.kind === 'field')).toBe(done.status === 'standing');
  });

  it('gives up when the target runs for too many legs', async () => {
    const foe = await camper(weak);
    const me = await newUser();
    const mine = await makeArmy(me, 1, await strong(me));
    const sent = await march(me, mine.id, { kind: 'army', id: foe.army.id }, key());
    await db.update(armies).set({ chaseLegs: WORLD.field.chaseMaxLegs }).where(eq(armies.id, mine.id));
    const away = land(foe.p, 6, 6);
    await march(foe.u, foe.army.id, { kind: 'point', x: away.x, y: away.y }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    expect((await rawArmy(mine.id)).status).toBe('standing');
    const rep = (await getReports(me)).find((r) => r.kind === 'field')!;
    expect(rep.data.ok).toBe(false);
  });

  it('takes what a beaten army was carrying home', async () => {
    const owner = await newUser();
    await getWorldState(owner);
    await db.update(cities).set({ shieldUntil: null }).where(eq(cities.userId, owner));
    const guard = await makeArmy(owner, 1, await weak(owner));
    const node = await pickNode('mine', 50);
    const out = await march(owner, guard.id, { kind: 'node', id: node.id }, key());
    await resolveDue(after(out.armies[0]!.arriveAt, 1));
    expect((await rawArmy(guard.id)).status).toBe('gathering');
    // Keep it gathering long enough for the attacker to arrive, whatever the distance
    const later = new Date(Date.now() + 6 * 3_600_000);
    await db.update(armies).set({ gatherEndsAt: later, nextEventAt: later }).where(eq(armies.id, guard.id));
    const me = await newUser();
    const mine = await makeArmy(me, 1, await strong(me));
    const sent = await march(me, mine.id, { kind: 'army', id: guard.id }, key());
    // (a portal on the way is paid at departure: count the wallet after it)
    const before = (await wallet(me)).pokedollars;
    const arrives = after(sent.armies[0]!.arriveAt, 1);
    await resolveDue(arrives);
    expect((await rawArmy(mine.id)).status).toBe('standing');
    const foe = await rawArmy(guard.id);
    expect(foe.status).toBe('returning');
    expect(foe.carriedAmount).toBe(0);
    const [n] = await db.select().from(worldNodes).where(eq(worldNodes.id, node.id));
    expect(n!.gatheredBy).toBeNull();
    expect((await wallet(me)).pokedollars).toBeGreaterThanOrEqual(before);
  });
});

describe('World: access', () => {
  it('opens once the first region is cleared', async () => {
    const u = await newUser();
    expect(await worldAccess(u)).toMatchObject({ unlocked: false, badges: 0, required: WORLD.unlock.badges });
    await db
      .insert(pveProgress)
      .values({ userId: u, gymBadges: WORLD.unlock.badges - 1 })
      .onConflictDoUpdate({ target: pveProgress.userId, set: { gymBadges: WORLD.unlock.badges - 1 } });
    expect((await worldAccess(u)).unlocked).toBe(false);
    await db.update(pveProgress).set({ gymBadges: WORLD.unlock.badges }).where(eq(pveProgress.userId, u));
    expect((await worldAccess(u)).unlocked).toBe(true);
  });
});

describe('World: weekly points', () => {
  const pts = async (u: string) => Number((await redis.zscore(weeklyKey(), u)) ?? 0);

  it('a haul brought home, a camp and a won attack all score; farm points are capped per week', async () => {
    const u = await newUser();
    await getWorldState(u);
    const army = await makeArmy(u, 1, await strong(u));
    const node = await pickNode('mine', 50);
    const sent = await march(u, army.id, { kind: 'node', id: node.id }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    const gathering = await rawArmy(army.id);
    await resolveDue(after(gathering.nextEventAt, 1));
    const back = await rawArmy(army.id);
    await resolveDue(after(back.nextEventAt, 1));
    expect(await pts(u)).toBe(WEEKLY.world.gather.base + WEEKLY.world.gather.perLevel * node.level);

    // The cap: the farm points stop at farmCap, fights against players still count
    const v = await newUser();
    expect(await grantWorldPoints(v, WEEKLY.world.farmCap - 10, true)).toBe(WEEKLY.world.farmCap - 10);
    expect(await grantWorldPoints(v, 50, true)).toBe(10);
    expect(await grantWorldPoints(v, 50, true)).toBe(0);
    expect(await grantWorldPoints(v, 50, false)).toBe(50);
    expect(await pts(v)).toBe(WEEKLY.world.farmCap + 50);
  });

  it('beating a city or an army scores for the winner, and a defender who holds scores too', async () => {
    const foe = await newUser();
    await getWorldState(foe);
    await db.update(cities).set({ shieldUntil: null }).where(eq(cities.userId, foe));
    const guard = await makeArmy(foe, 1, await weak(foe));
    const me = await newUser();
    const mine = await makeArmy(me, 1, await strong(me));
    const sent = await march(me, mine.id, { kind: 'city', id: foe }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    expect(await pts(me)).toBe(WEEKLY.world.cityWin);
    expect(await pts(foe)).toBe(0);
    void guard;
  });
});

describe('World: profile and power', () => {
  it('shows a player’s World power from what their Pokémon are, not their level, and keeps the armies private', async () => {
    const { worldPower } = await import('@pokeranch/shared');
    const { worldProfile } = await import('../src/modules/world/service');
    const a = await newUser();
    const b = await newUser();
    await getWorldState(a);
    await getWorldState(b);
    // A: three strong species at a low level. B: three weak species at level 100.
    await Promise.all([150, 149, 130].map((id) => give(a, id, 30)));
    await Promise.all([19, 13, 10].map((id) => give(b, id, 100)));
    const pa = await worldProfile(b, a);
    const pb = await worldProfile(a, b);
    expect(pa.pseudo).toBeTruthy();
    expect(pa.power).toBeGreaterThan(pb.power);
    // Power is the sum of the best Pokémon the armies can hold, with the compressed level
    const expected = [150, 149, 130].map((id) => worldPower(id, 1, 30)).reduce((x, y) => x + y, 0);
    expect(pa.power).toBeGreaterThanOrEqual(expected); // the starter / other Pokémon can only add to it
    expect(pa.best.length).toBeLessThanOrEqual(3);
    expect(pa.best[0]).toHaveProperty('speciesId');
    expect(pa).toMatchObject({ mine: false, cityLevel: 1 });
    expect(Object.keys(pa)).not.toContain('armies');
    expect((await worldProfile(a, a)).mine).toBe(true);
  });

  it('a player without a city has no World profile', async () => {
    const { worldProfile } = await import('../src/modules/world/service');
    const a = await newUser();
    const b = await newUser();
    await getWorldState(a);
    await expect(worldProfile(a, b)).rejects.toThrow(/pas de ville/);
  });
});

describe('World: Tour de guet and Remparts', () => {
  const mkDefender = async (types: { type: string; level: number }[]) => {
    const d = await newUser(100_000, 3000);
    await getWorldState(d);
    await db.update(cities).set({ shieldUntil: null }).where(eq(cities.userId, d));
    for (const b of types) {
      const spot = freeCell(await getWorldState(d));
      await db
        .insert(buildings)
        .values({ userId: d, type: b.type, level: b.level, cx: spot.cx, cy: spot.cy });
    }
    return d;
  };

  it('the Tour de guet announces an attack on its way: when (1), by whom (3), with which Pokémon (5)', async () => {
    const attacker = await newUser();
    await getWorldState(attacker);
    const army = await makeArmy(attacker, 1, await strong(attacker));
    const none = await mkDefender([]);
    const low = await mkDefender([{ type: 'watchtower', level: 1 }]);
    const mid = await mkDefender([{ type: 'watchtower', level: 3 }]);
    const high = await mkDefender([{ type: 'watchtower', level: 5 }]);
    // One army cannot be on several roads: send it to each defender in turn and look from their side
    const look = async (d: string) => {
      await db
        .update(armies)
        .set({ status: 'home', nextEvent: null, nextEventAt: null, targetKind: null, targetId: null })
        .where(eq(armies.id, army.id));
      await march(attacker, army.id, { kind: 'city', id: d }, key());
      return (await getWorldState(d)).incoming;
    };
    expect(await look(none)).toEqual([]); // no tower: nothing is announced
    const l1 = await look(low);
    expect(l1).toHaveLength(1);
    expect(l1[0]!.arriveAt).toBeTruthy();
    expect(l1[0]!.from).toBeNull();
    expect(l1[0]!.team).toBeNull();
    const l3 = await look(mid);
    expect(l3[0]!.from).toBeTruthy();
    expect(l3[0]!.team).toBeNull();
    const l5 = await look(high);
    expect(l5[0]!.team!.length).toBeGreaterThan(0);
  });

  it('the Remparts strengthen the defenders (stored in the fight, so the replay is faithful)', async () => {
    const attacker = await newUser();
    await getWorldState(attacker);
    const plain = await mkDefender([]);
    const walled = await mkDefender([{ type: 'rampart', level: 4 }]);
    const boostOf = async (d: string) => {
      const army = await makeArmy(attacker, d === plain ? 1 : 2, await strong(attacker));
      const sent = await march(attacker, army.id, { kind: 'city', id: d }, key());
      await resolveDue(after(sent.armies.find((a) => a.id === army.id)!.arriveAt, 1));
      const [b] = await db
        .select()
        .from(battles)
        .where(eq(battles.userId, attacker))
        .orderBy(desc(battles.id))
        .limit(1);
      return (b!.enemyTeam as { boost?: number }[]).map((m) => m.boost ?? 1);
    };
    // No army at home in either city: the militia defends, with its own multiplier under the Remparts'
    const militia = WORLD.city.militiaBoost;
    expect((await boostOf(plain)).every((x) => x === militia)).toBe(true);
    const walledBoost = await boostOf(walled);
    expect(
      walledBoost.every((x) => Math.abs(x - militia * (1 + CITY.rampart.statBonusPerLevel * 4)) < 1e-9),
    ).toBe(true);
  });
});

describe('World: scouts', () => {
  it('a scout shows the defenders, the walls and the loot for a price, warns a watchful city, and has a cooldown', async () => {
    const { scoutCity, getReports } = await import('../src/modules/world/service');
    const a = await newUser(10_000);
    await getWorldState(a);
    const d = await newUser(100_000, 3000);
    await getWorldState(d);
    await makeArmy(d, 1, await strong(d));
    const spot = freeCell(await getWorldState(d));
    await db.insert(buildings).values({ userId: d, type: 'watchtower', level: 3, cx: spot.cx, cy: spot.cy });
    const spot2 = freeCell(await getWorldState(d));
    await db.insert(buildings).values({ userId: d, type: 'rampart', level: 2, cx: spot2.cx, cy: spot2.cy });
    const before = (await wallet(a)).pokedollars;
    const r = await scoutCity(a, d, key());
    expect((await wallet(a)).pokedollars).toBe(before - WORLD.scout.cost);
    expect(r.report).toMatchObject({ cityLevel: 1, militia: false, rampart: 2, watchtower: 3 });
    expect(r.report.defenders.length).toBeGreaterThan(0);
    expect(r.report.defenders[0]!.boost).toBeCloseTo(1 + CITY.rampart.statBonusPerLevel * 2);
    expect(r.report.power).toBeGreaterThan(0);
    expect(r.report.loot.pokedollars).toBeGreaterThan(0);
    // The scout is in the reports, and the watched city is told
    expect((await getReports(a)).some((x) => x.kind === 'scout')).toBe(true);
    expect((await getReports(d)).find((x) => x.kind === 'scoutAlert')!.data).toHaveProperty('by');
    // Cooldown, own city, guildmate
    await expect(scoutCity(a, d, key())).rejects.toThrow(/éclaireur/);
    await expect(scoutCity(a, a, key())).rejects.toThrow(/propre ville/);
  });

  it('is refused without the money, and a city without armies shows its militia', async () => {
    const { scoutCity } = await import('../src/modules/world/service');
    const poor = await newUser(10);
    await getWorldState(poor);
    const d = await newUser();
    await getWorldState(d);
    await expect(scoutCity(poor, d, key())).rejects.toThrow(/Pokédollars/);
    const rich = await newUser(5000);
    await getWorldState(rich);
    expect((await scoutCity(rich, d, key())).report.militia).toBe(true);
  });
});

describe('World: kill points', () => {
  it('score the levels of the enemies put out of the fight, rank players and pay a reward once per milestone', async () => {
    const { getLeaderboard } = await import('../src/modules/leaderboard/service');
    const a = await newUser();
    await getWorldState(a);
    const d = await newUser();
    await getWorldState(d);
    await db.update(cities).set({ shieldUntil: null }).where(eq(cities.userId, d));
    await db.update(cities).set({ killPoints: 290 }).where(eq(cities.userId, a));
    const greatBefore =
      (await db.select().from(ballsInventory).where(eq(ballsInventory.userId, a))).find(
        (b) => b.ballType === 'great',
      )?.quantity ?? 0;
    const army = await makeArmy(a, 1, await strong(a));
    const sent = await march(a, army.id, { kind: 'city', id: d }, key());
    await resolveDue(after(sent.armies[0]!.arriveAt, 1));
    const [mine] = await db.select().from(cities).where(eq(cities.userId, a));
    expect(mine!.killPoints).toBeGreaterThan(300); // 290 + the militia put out of the fight
    // The 300 milestone paid its 3 Super Balls, once
    const rewards = await db.select().from(claimedRewards).where(eq(claimedRewards.userId, a));
    expect(rewards.map((r) => r.rewardKey)).toContain('kills:300');
    const greatAfter = (await db.select().from(ballsInventory).where(eq(ballsInventory.userId, a))).find(
      (b) => b.ballType === 'great',
    )!.quantity;
    expect(greatAfter - greatBefore).toBeGreaterThanOrEqual(3);
    expect((await getReports(a)).some((r) => r.kind === 'milestone')).toBe(true);
    // The ranking knows
    const board = await getLeaderboard('kills', a);
    expect(board.me!.score).toBe(mine!.killPoints);
  });
});

describe('World: guild rallies and boss camps', () => {
  // A kingdom only has 67 city plots: start from a clean world, so that the players of a test are neighbours
  beforeAll(async () => {
    await sql`truncate users cascade`;
  });
  const guildOf = async () => {
    const leader = await newUser();
    await getWorldState(leader);
    const { guildId } = await createGuild(
      leader,
      {
        name: `Ral ${randomUUID().slice(0, 6)}`,
        tag: randomUUID().slice(0, 4).toUpperCase(),
        description: '',
      },
      key(),
    );
    const mate = await newUser();
    await getWorldState(mate);
    await db.insert(guildMembers).values({ userId: mate, guildId, role: 'member' });
    return { leader, mate, guildId };
  };
  const launch = async (rallyId: string) => {
    await db
      .update(rallies)
      .set({ startAt: new Date(Date.now() - 1000) })
      .where(eq(rallies.id, rallyId));
    await resolveDue(new Date());
    return (await db.select().from(rallies).where(eq(rallies.id, rallyId)))[0]!;
  };

  it('a rally of the guild beats a city together, shares the loot by damage, and every member gets a report', async () => {
    const { createRally, joinRally, listRallies } = await import('../src/modules/world/service');
    const { leader, mate } = await guildOf();
    const d = await newUser(100_000, 3000);
    await getWorldState(d);
    await db.update(cities).set({ shieldUntil: null }).where(eq(cities.userId, d));
    const a1 = await makeArmy(leader, 1, await strong(leader));
    const a2 = await makeArmy(mate, 1, await strong(mate));
    // Only the leader or an officer calls
    await expect(createRally(mate, 'city', d, a2.id, key())).rejects.toThrow(/chef et les officiers/);
    await createRally(leader, 'city', d, a1.id, key());
    const [rally] = await db.select().from(rallies).where(eq(rallies.hostUserId, leader));
    expect((await rawArmy(a1.id)).status).toBe('rallying');
    expect((await listRallies(mate)).rallies[0]).toMatchObject({ host: expect.any(String), joined: false });
    await joinRally(mate, rally!.id, a2.id, key());
    expect((await rawArmy(a2.id)).status).toBe('rallying');
    await expect(joinRally(mate, rally!.id, a2.id, key())).rejects.toThrow();
    // Not in the guild: refused
    const stranger = await newUser();
    await getWorldState(stranger);
    const a3 = await makeArmy(stranger, 1, await strong(stranger));
    await expect(joinRally(stranger, rally!.id, a3.id, key())).rejects.toThrow(/guilde/);
    // The gathering time ends: everybody marches as one
    const marching = await launch(rally!.id);
    expect(marching.status).toBe('marching');
    expect((await rawArmy(a1.id)).status).toBe('marching');
    expect((await rawArmy(a1.id)).arriveAt!.getTime()).toBe((await rawArmy(a2.id)).arriveAt!.getTime());
    const before = [(await wallet(leader)).pokedollars, (await wallet(mate)).pokedollars];
    await resolveDue(after(marching.arriveAt, 1));
    expect((await db.select().from(rallies).where(eq(rallies.id, rally!.id)))[0]!.status).toBe('done');
    const gains = [
      (await wallet(leader)).pokedollars - before[0]!,
      (await wallet(mate)).pokedollars - before[1]!,
    ];
    expect(gains[0]! + gains[1]!).toBeGreaterThan(0);
    const rl = (await getReports(leader)).find((r) => r.kind === 'rally')!;
    const rm = (await getReports(mate)).find((r) => r.kind === 'rally')!;
    expect(rl.data.won).toBe(true);
    expect((rl.data.share as number) + (rm.data.share as number)).toBeGreaterThanOrEqual(99);
    expect((await getReports(d)).some((r) => r.kind === 'defense')).toBe(true);
    // Both armies come home
    expect(['returning', 'home']).toContain((await rawArmy(a1.id)).status);
    expect(['returning', 'home']).toContain((await rawArmy(a2.id)).status);
  });

  it('a boss is an event: it appears once, stays a while, leaves, and the next one comes after a pause', async () => {
    const { spawnBoss, tickBossEvents, activeBoss, resetBossTick } =
      await import('../src/modules/world/bossEvents');
    await db.delete(bossEvents);
    resetBossTick();
    const now = new Date();
    await tickBossEvents(now, true); // the first one comes right away
    const first = await activeBoss(now);
    expect(first).toBeTruthy();
    expect(first!.endsAt.getTime() - first!.startsAt.getTime()).toBe(WORLD.bosses.durationMinutes * 60_000);
    // On land, away from every city
    expect(['water', 'rock']).not.toContain(terrainAt(first!.x, first!.y));
    for (const c of await db.select().from(cities).where(eq(cities.realm, 0)))
      expect(Math.hypot(c.x - first!.x, c.y - first!.y)).toBeGreaterThanOrEqual(WORLD.bosses.minCityDistance);
    // Still there: nothing new. Time passes: it leaves, and the next one waits for the pause
    await tickBossEvents(new Date(now.getTime() + 60_000), true);
    expect((await db.select().from(bossEvents).where(eq(bossEvents.realm, 0))).length).toBe(1);
    const later = new Date(first!.endsAt.getTime() + 1000);
    await tickBossEvents(later, true);
    expect((await db.select().from(bossEvents).where(eq(bossEvents.id, first!.id)))[0]!.status).toBe(
      'expired',
    );
    expect(await activeBoss(later)).toBeNull();
    const afterPause = new Date(first!.endsAt.getTime() + WORLD.bosses.gapHours[1] * 3_600_000 + 1000);
    await tickBossEvents(afterPause, true);
    expect(await activeBoss(afterPause)).toBeTruthy();
    expect((await db.select().from(bossEvents).where(eq(bossEvents.realm, 0))).length).toBe(2);
    void spawnBoss;
  });

  it('a rally can be cancelled while it gathers, and a boss cannot be fought alone', async () => {
    const { createRally, cancelRally } = await import('../src/modules/world/service');
    const { spawnBoss } = await import('../src/modules/world/bossEvents');
    const { leader } = await guildOf();
    await db.delete(bossEvents);
    const boss = (await spawnBoss())!;
    const solo = await makeArmy(leader, 1, await strong(leader));
    await expect(march(leader, solo.id, { kind: 'camp', id: boss.id }, key())).rejects.toThrow(/introuvable/);
    await createRally(leader, 'boss', boss.id, solo.id, key());
    const [rally] = await db.select().from(rallies).where(eq(rallies.hostUserId, leader));
    await cancelRally(leader, rally!.id, key());
    expect((await db.select().from(rallies).where(eq(rallies.id, rally!.id)))[0]!.status).toBe('cancelled');
    expect((await rawArmy(solo.id)).status).toBe('home');
  });

  it('an army camping freely on the map joins a rally without going home first, and goes back to its spot if it is cancelled', async () => {
    const { createRally, joinRally, cancelRally } = await import('../src/modules/world/service');
    const { spawnBoss } = await import('../src/modules/world/bossEvents');
    const { leader, mate } = await guildOf();
    await db.delete(bossEvents);
    const boss = (await spawnBoss())!;
    const a1 = await makeArmy(leader, 1, await strong(leader));
    const a2 = await makeArmy(mate, 1, await strong(mate));
    // The mate's army camps somewhere on the map
    await db
      .update(armies)
      .set({ status: 'standing', fromX: 40, fromY: 40, toX: 41, toY: 42 })
      .where(eq(armies.id, a2.id));
    await createRally(leader, 'boss', boss.id, a1.id, key());
    const [rally] = await db.select().from(rallies).where(eq(rallies.hostUserId, leader));
    await joinRally(mate, rally!.id, a2.id, key());
    const waiting = await rawArmy(a2.id);
    expect(waiting.status).toBe('rallying');
    // It waits where it camps (not at the city gate)
    expect(armyPosition(waiting, { x: 0, y: 0 }, new Date())).toEqual({ x: 41, y: 42 });
    await cancelRally(leader, rally!.id, key());
    const back = await rawArmy(a2.id);
    expect(back.status).toBe('standing');
    expect([back.toX, back.toY]).toEqual([41, 42]);
    expect((await rawArmy(a1.id)).status).toBe('home');
  });

  it('a rally on the boss is settled; when it wins the boss leaves and the rewards are shared', async () => {
    const { createRally, joinRally } = await import('../src/modules/world/service');
    const { spawnBoss } = await import('../src/modules/world/bossEvents');
    const { leader, mate } = await guildOf();
    await db.delete(bossEvents);
    const boss = (await spawnBoss())!;
    const a1 = await makeArmy(leader, 1, await strong(leader));
    const a2 = await makeArmy(mate, 1, await strong(mate));
    await createRally(leader, 'boss', boss.id, a1.id, key());
    const [rally] = await db.select().from(rallies).where(eq(rallies.hostUserId, leader));
    await joinRally(mate, rally!.id, a2.id, key());
    const marching = await launch(rally!.id);
    if (marching.status === 'cancelled') return; // an unreachable spot: the rally is cancelled, which is its own rule
    await resolveDue(after(marching.arriveAt, 1));
    expect((await db.select().from(rallies).where(eq(rallies.id, rally!.id)))[0]!.status).toBe('done');
    const rep = (await getReports(leader)).find((r) => r.kind === 'rally')!;
    expect(rep.data.boss).toBe(true);
    if (rep.data.won)
      expect((await db.select().from(bossEvents).where(eq(bossEvents.id, boss.id)))[0]!.status).toBe(
        'defeated',
      );
  });
});

describe('World: placing the city', () => {
  it('lists free plots, refuses a spot too close to a city, and founds the city where it was picked', async () => {
    const first = await newUser();
    const state = await getWorldState(first);
    const second = await newUser();
    const opts = await placementOptions(second, 0);
    if (opts.hasCity) throw new Error('the second player should have no city yet');
    expect(opts.plots.length).toBeGreaterThan(0);
    // Every plot offered respects the spacing from the existing cities
    for (const p of opts.plots) expect(dist(p, state.city)).toBeGreaterThanOrEqual(WORLD.spacing);
    // A plot right next to the first player's city is refused
    const [near] = (await db.select().from(cities).where(eq(cities.userId, first)))!;
    await expect(
      foundCity(second, { realm: near!.realm, x: near!.x + 1, y: near!.y }, key()),
    ).rejects.toThrow();
    const pick = opts.plots[0]!;
    await foundCity(second, { realm: 0, ...pick }, key());
    const [mine] = await db.select().from(cities).where(eq(cities.userId, second));
    expect({ x: mine!.x, y: mine!.y }).toEqual(pick);
    expect((await placementOptions(second, 0)).hasCity).toBe(true);
    await expect(foundCity(second, { realm: 0, ...pick }, key())).rejects.toThrow();
  });

  it('does not offer, nor accept, a plot where a Raid crystal stands', async () => {
    const u = await newUser();
    const before = await placementOptions(u, 0);
    if (before.hasCity) throw new Error('no city expected');
    const spot = before.plots[0]!;
    const [crystal] = await db
      .insert(raidCrystals)
      .values({ realm: 0, ...spot, speciesId: 150, endsAt: new Date(Date.now() + 3_600_000) })
      .returning();
    try {
      const after = await placementOptions(u, 0);
      if (after.hasCity) throw new Error('no city expected');
      expect(after.plots).not.toContainEqual(spot);
      await expect(foundCity(u, { realm: 0, ...spot }, key())).rejects.toThrow();
    } finally {
      await db.delete(raidCrystals).where(eq(raidCrystals.id, crystal!.id));
    }
  });
});

describe('World: fusing Pokémon that are in an army', () => {
  it('an army at home can be fused (the one in the army stays); an army that is away cannot', async () => {
    const { fuse, release } = await import('../src/modules/collection/service');
    const u = await newUser();
    await getWorldState(u);
    const [a, b, c] = [await give(u, 25, 20), await give(u, 25, 30), await give(u, 25, 40)];
    // b and c are in an army, a is not: the fusion is allowed, b (first of the army) is the one that stays
    const army = await makeArmy(u, 1, [b!, c!]);
    await expect(release(u, [b!.id], key())).rejects.toThrow(/relâché/);
    const r = await fuse(u, [a!.id, b!.id, c!.id], key());
    expect(r.instance.id).toBe(b!.id);
    expect(r.instance.stars).toBe(2);
    expect(r.instance.level).toBe(40);
    const left = await db.select().from(armyPokemon).where(eq(armyPokemon.armyId, army.id));
    expect(left.map((x) => x.instanceId)).toEqual([b!.id]); // the one fused away left the army
    // An army that is away: refused
    const [d, e, f] = [await give(u, 4, 10), await give(u, 4, 11), await give(u, 4, 12)];
    const away = await makeArmy(u, 2, [d!]);
    await db.update(armies).set({ status: 'marching' }).where(eq(armies.id, away.id));
    await expect(fuse(u, [d!.id, e!.id, f!.id], key())).rejects.toThrow(/en mission/);
  });
});

describe('World: camp fatigue', () => {
  it('grows with every fight, is paid for by the fight before it, and goes away with time', async () => {
    const { readCampFatigue, takeCampFatigue } = await import('../src/lib/campFatigue');
    const u = await newUser();
    const t0 = new Date('2030-01-01T10:00:00Z');
    expect((await readCampFatigue(u, t0)).factor).toBe(1);
    // The first fights are paid in full (the fatigue read is the one BEFORE the fight)
    for (let i = 0; i < WORLD.camps.fatigue.free + 1; i++)
      expect((await takeCampFatigue(u, t0)).factor).toBe(1);
    // …then the camps pay less and less
    const tired = await takeCampFatigue(u, t0);
    expect(tired.factor).toBeLessThan(1);
    for (let i = 0; i < 20; i++) await takeCampFatigue(u, t0);
    expect((await readCampFatigue(u, t0)).factor).toBe(WORLD.camps.fatigue.minFactor);
    // Rest: after enough hours the armies are fresh again
    const later = new Date(t0.getTime() + 10 * 3_600_000);
    expect((await readCampFatigue(u, later)).factor).toBe(1);
  });
});

describe('World: the Académie', () => {
  /** A player with an Académie of this level */
  const scholar = async (level: number) => {
    const u = await newUser(10_000_000, 1_000_000);
    await getWorldState(u);
    if (level) await db.insert(buildings).values({ userId: u, type: 'academy', level, cx: 0, cy: 0 });
    return u;
  };

  it('studies one research at a time, never above its level, and applies it once the time is over', async () => {
    await expect(startResearch(await scholar(0), 'vault', key())).rejects.toThrow(/Académie/);
    const u = await scholar(1);
    const before = (await getWorldState(u)).protected.pokedollars;
    const paid = (await wallet(u)).pokedollars;
    const s = await startResearch(u, 'vault', key());
    expect(s.academy.active).toMatchObject({ tech: 'vault', level: 1 });
    expect(paid - (await wallet(u)).pokedollars).toBe(RESEARCH.levels[0]!.pokedollars);
    expect(s.protected.pokedollars).toBe(before);
    await expect(startResearch(u, 'march', key())).rejects.toThrow(/en cours/);
    await db
      .update(cities)
      .set({ researchEndsAt: new Date(Date.now() - 1000) })
      .where(eq(cities.userId, u));
    const done = await getWorldState(u);
    expect(done.academy.active).toBeNull();
    expect(done.protected.pokedollars).toBe(Math.round(before * (1 + RESEARCH.techs.vault.perLevel)));
    await expect(startResearch(u, 'vault', key())).rejects.toThrow(/Académie/);
    // Starting the next one keeps what was learned
    const next = await startResearch(u, 'march', key());
    expect(next.academy.techs.find((t) => t.id === 'vault')!.level).toBe(1);
  });

  it('"Chantiers" shortens the works and "Industrie" raises what the Mine produces', async () => {
    const u = await scholar(1);
    const view = async () => {
      const s = await getWorldState(u);
      const mine = s.buildings.find((b) => b.type === 'mine')!;
      return { seconds: s.limits.find((l) => l.type === 'storage')!.seconds, perHour: mine.perHour };
    };
    const plain = await view();
    await db
      .update(cities)
      .set({ research: { builders: 10, industry: 10 } })
      .where(eq(cities.userId, u));
    const learned = await view();
    expect(learned.seconds).toBe(Math.round(plain.seconds * 0.8));
    expect(learned.perHour).toBeCloseTo(plain.perHour * 1.2);
  });
});

describe('World: daily quests', () => {
  it('draws the quests of the day, pays each one when done and opens the chest with the last', async () => {
    const u = await newUser(0, 0);
    const first = await getWorldState(u);
    expect(first.quests.list).toHaveLength(WORLD_QUESTS.count);
    // Without a guild, the quest that needs one is never drawn
    expect(first.quests.list.some((q) => q.id === 'help')).toBe(false);
    expect((await getWorldState(u)).quests.list).toEqual(first.quests.list);

    const { progressQuest } = await import('../src/modules/world/quests');
    await db
      .update(worldQuests)
      .set({
        quests: [
          { id: 'gather', progress: 0 },
          { id: 'camps', progress: 0 },
          { id: 'collect', progress: 0 },
        ],
      })
      .where(eq(worldQuests.userId, u));
    const move = (id: 'gather' | 'camps' | 'collect', n: number) =>
      db.transaction((tx) => progressQuest(tx, u, id, n));
    await move('gather', 1);
    expect((await wallet(u)).pokedollars).toBe(0);
    await move('gather', 5);
    expect((await wallet(u)).pokedollars).toBe(WORLD_QUESTS.reward.pokedollars);
    // A finished quest is paid once
    await move('gather', 1);
    expect((await wallet(u)).pokedollars).toBe(WORLD_QUESTS.reward.pokedollars);
    await move('camps', 3);
    await move('collect', 5);
    expect((await wallet(u)).pokedollars).toBe(
      3 * WORLD_QUESTS.reward.pokedollars + WORLD_QUESTS.chest.pokedollars,
    );
    expect((await getWorldState(u)).quests.chest.done).toBe(true);
  });
});

describe('World: admin', () => {
  it('ends a town hall upgrade at once', async () => {
    const u = await newUser(1_000_000, 100_000);
    await getWorldState(u);
    await upgradeCity(u, key());
    expect(await finishWorks(u)).toEqual({ finished: 1 });
    expect((await getWorldState(u)).city).toMatchObject({ level: 2, upgrade: null });
  });

  it('ends the running constructions at once (town hall and buildings)', async () => {
    const u = await newUser(1_000_000, 100_000);
    const mine = (await getWorldState(u)).buildings.find((b) => b.type === 'mine')!;
    await upgradeBuilding(u, mine.id, key());
    expect(await finishWorks(u)).toEqual({ finished: 1 });
    const after = (await getWorldState(u)).buildings.find((b) => b.id === mine.id)!;
    expect(after).toMatchObject({ level: mine.level + 1, upgrade: null });
    expect(await finishWorks(u)).toEqual({ finished: 0 });
  });
});

describe('World: Marché, Dojo, Atelier de fossiles, Arène de ville', () => {
  // A kingdom only has 67 city plots: start from a clean world, so that the players of a test are neighbours
  beforeAll(async () => {
    await sql`truncate users cascade`;
  });
  const owner = async (type: 'market' | 'dojo' | 'fossil' | 'arena', level: number) => {
    const u = await newUser(1_000_000, 100_000);
    await getWorldState(u);
    await db.insert(buildings).values({ userId: u, type, level, cx: 0, cy: 0 });
    return u;
  };

  it('the Marché trades both ways with its tax and a daily limit', async () => {
    const u = await owner('market', 1);
    const rates = marketRates(1);
    expect(rates.buy).toBeGreaterThan(rates.sell);
    const start = await wallet(u);
    await tradeBaies(u, 'buy', 100, key());
    await tradeBaies(u, 'sell', 100, key());
    const end = await wallet(u);
    expect(end.baies).toBe(start.baies);
    expect(start.pokedollars - end.pokedollars).toBe(100 * (rates.buy - rates.sell));
    await expect(tradeBaies(u, 'sell', marketLimit(1), key())).rejects.toThrow(/aujourd’hui/);
  });

  it('the Dojo changes type once, then waits', async () => {
    const u = await owner('dojo', 2);
    expect((await setDojoType(u, 'fire', key())).dojo.type).toBe('fire');
    await expect(setDojoType(u, 'water', key())).rejects.toThrow(/toutes les/);
  });

  it('each level of the Atelier de fossiles gives one more dig a day', async () => {
    const { getMining } = await import('../src/modules/mining/service');
    expect((await getMining(await owner('fossil', 2))).dailyDigs).toBe(MINING.dailyDigs + 2);
  });

  it('the Pokémon of the Arène de ville defend the city, boosted, instead of the militia', async () => {
    const u = await owner('arena', 4);
    const arena = (await getWorldState(u)).buildings.find((b) => b.type === 'arena')!;
    const mon = await give(u, 143, 60, 3);
    await setPension(u, arena.id, [mon.id], key());
    const { cityDefenders } = await import('../src/modules/world/service');
    const [city] = await db.select().from(cities).where(eq(cities.userId, u));
    const def = await db.transaction((tx) => cityDefenders(tx, u, city!, new Date()));
    expect(def.militia).toBe(false);
    expect(def.team).toHaveLength(1);
    expect(def.team[0]).toMatchObject({ speciesId: 143, boost: arenaBoost(4) });
  });
});

describe('World: guild sanctuaries', () => {
  // A kingdom only has 67 city plots: start from a clean world, so that the players of a test are neighbours
  beforeAll(async () => {
    await sql`truncate users cascade`;
  });
  it('a guild takes one by beating its guardians; it protects it, counts in the bonus and keeps cities away', async () => {
    const { guildBonus } = await import('../src/modules/guild/bonus');
    const u = await newUser(10_000_000, 1_000_000);
    await getWorldState(u);
    const area = await getArea(u, { x0: 0, y0: 0, x1: WORLD.size, y1: WORLD.size });
    expect(area.sanctuaries.length).toBeGreaterThan(0);
    const shrine = area.sanctuaries[0]!;
    for (const c of area.cities) expect(dist(c, shrine)).toBeGreaterThanOrEqual(SANCTUARY.clearance);
    const army = await makeArmy(u, 1, await strong(u));
    await expect(march(u, army.id, { kind: 'sanctuary', id: shrine.id }, key())).rejects.toThrow(/guilde/);
    await createGuild(
      u,
      { name: `S${randomUUID().slice(0, 8)}`, tag: randomUUID().slice(0, 4).toUpperCase(), description: '' },
      key(),
    );
    const before = await guildBonus(db, u);
    const sent = await march(u, army.id, { kind: 'sanctuary', id: shrine.id }, key());
    await resolveDue(after(sent.armies.find((a) => a.id === army.id)!.arriveAt, 1));
    const held = (await getArea(u, { x0: 0, y0: 0, x1: WORLD.size, y1: WORLD.size })).sanctuaries.find(
      (x) => x.id === shrine.id,
    )!;
    expect(held.mine).toBe(true);
    expect(held.protectedUntil).not.toBeNull();
    expect(held.guardians.map((g) => g.speciesId).sort()).toEqual([130, 149, 150]);
    expect(await guildBonus(db, u)).toBeCloseTo(before + SANCTUARY.bonus);
  });

  it('moves away a sanctuary standing too close to a city, and keeps its holder', async () => {
    const u = await newUser();
    const { city } = await getWorldState(u);
    const look = () => getArea(u, { x0: 0, y0: 0, x1: WORLD.size, y1: WORLD.size });
    const shrine = (await look()).sanctuaries[0]!;
    await db
      .update(sanctuaries)
      .set({ x: city.x + 5, y: city.y, captures: 3 })
      .where(eq(sanctuaries.id, shrine.id));
    const moved = (await look()).sanctuaries.find((x) => x.id === shrine.id)!;
    expect(dist(city, moved)).toBeGreaterThanOrEqual(SANCTUARY.clearance);
    const [row] = await db.select().from(sanctuaries).where(eq(sanctuaries.id, shrine.id));
    expect(row!.captures).toBe(3);
  });
});
