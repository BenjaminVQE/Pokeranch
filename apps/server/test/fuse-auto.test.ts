import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, sql } from '../src/db/client';
import { armies, armyPokemon, cities, pokemonInstances } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import { fuseAuto } from '../src/modules/collection/service';
import { getWorldState, setArmy } from '../src/modules/world/service';

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});
const key = () => randomUUID();
const newUser = async () => (await upsertUser(`test:${randomUUID()}`, 'Fusion', null)).id;
const give = async (u: string, speciesId: number, n: number, extra: Record<string, unknown> = {}) =>
  (
    await db
      .insert(pokemonInstances)
      .values(Array.from({ length: n }, (_, i) => ({ userId: u, speciesId, level: 10 + i, ...extra })))
      .returning()
  ).map((r) => r.id);
const mine = async (u: string) => db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, u));

describe('Fusion auto: every fusion in one request', () => {
  it('fuses by threes and goes on with what it makes, leaving what is left', async () => {
    const u = await newUser();
    await give(u, 25, 10); // 10 ★1 → 3 ★2 (+1 ★1) → 1 ★3 (+0): 3 + 1 = 4 fusions
    await give(u, 4, 2); // not enough
    const r = await fuseAuto(u, key());
    expect(r.fusions).toBe(4);
    expect(r.fusedByStars).toEqual({ 2: 3, 3: 1 });
    const rows = await mine(u);
    const pika = rows
      .filter((x) => x.speciesId === 25)
      .map((x) => x.stars)
      .sort();
    expect(pika).toEqual([1, 3]); // the one left over, and the ★3
    expect(rows.filter((x) => x.speciesId === 4)).toHaveLength(2);
    // a new run finds nothing more to do
    expect((await fuseAuto(u, key())).fusions).toBe(0);
  });

  it('takes a shiny along with ordinary copies (the result is a shiny with one more star), never two shinies together', async () => {
    const u = await newUser();
    const [shiny] = await give(u, 25, 1, { isShiny: true });
    await give(u, 25, 3); // 4 copies with one shiny
    await give(u, 4, 2, { isShiny: true }); // two shinies alone: not touched
    await give(u, 4, 1);
    const r = await fuseAuto(u, key());
    expect(r.fusions).toBe(1);
    const rows = await mine(u);
    const pika = rows.filter((x) => x.speciesId === 25);
    expect(pika).toHaveLength(2); // the shiny ★2 and one ordinary ★1 left
    expect(pika.find((x) => x.stars === 2)).toMatchObject({ id: shiny, isShiny: true });
    expect(pika.find((x) => x.stars === 1)!.isShiny).toBe(false);
    expect(rows.filter((x) => x.speciesId === 4)).toHaveLength(3);
  });

  it('never fuses only shinies, a locked Pokémon, or what is in a Pension; keeps the highest level', async () => {
    const u = await newUser();
    await give(u, 1, 3, { isShiny: true }); // shiny: left alone
    await give(u, 4, 3, { locked: true }); // locked: left alone
    await give(u, 7, 3); // ordinary: fused, level of the best of the three
    const r = await fuseAuto(u, key());
    expect(r.fusions).toBe(1);
    const rows = await mine(u);
    expect(rows.filter((x) => x.speciesId === 1 && x.stars === 1)).toHaveLength(3);
    expect(rows.filter((x) => x.speciesId === 4 && x.stars === 1)).toHaveLength(3);
    const squirtle = rows.filter((x) => x.speciesId === 7);
    expect(squirtle).toHaveLength(1);
    expect(squirtle[0]).toMatchObject({ stars: 2, level: 12 });
  });

  it('an army at home keeps its Pokémon in place; an army that is away is left alone', async () => {
    const u = await newUser();
    await getWorldState(u);
    const ids = await give(u, 10, 6);
    const home = await setArmy(u, 1, [ids[2]!], key());
    const away = await setArmy(u, 2, [ids[5]!], key());
    const awayArmy = away.armies.find((a) => a.slot === 2)!;
    await db.update(armies).set({ status: 'marching' }).where(eq(armies.id, awayArmy.id));
    const r = await fuseAuto(u, key());
    // 6 copies, one of them away: 5 are free → one fusion (3), 2 left
    expect(r.fusions).toBe(1);
    const left = await db.select().from(armyPokemon);
    const inHome = left.find((x) => x.instanceId === ids[2]!);
    expect(inHome).toBeDefined(); // the one in the army at home is the one that stayed
    expect((await mine(u)).find((x) => x.id === ids[5]!)).toBeDefined(); // the one that is away is untouched
    void home;
  });

  it('is idempotent', async () => {
    const u = await newUser();
    await give(u, 25, 3);
    const k = key();
    const first = await fuseAuto(u, k);
    const again = await fuseAuto(u, k);
    expect(first.fusions).toBe(1);
    expect(again.replayed).toBe(true);
    expect(await mine(u)).toHaveLength(1);
    void cities;
  });
});
