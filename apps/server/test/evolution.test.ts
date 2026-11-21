import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { db, sql } from '../src/db/client';
import { pokedexEntries, pokemonInstances } from '../src/db/schema';
import { evolveAllDue, evolveByLevel } from '../src/lib/evolve';
import { evolve } from '../src/modules/collection/service';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});
const newUser = async () => (await upsertUser(`test:${randomUUID()}`, 'Evo', null)).id;
const give = async (u: string, speciesId: number, level: number, extra: object = {}) =>
  (
    await db
      .insert(pokemonInstances)
      .values({ userId: u, speciesId, level, ...extra })
      .returning()
  )[0]!;
const row = async (id: string) =>
  (await db.select().from(pokemonInstances).where(eq(pokemonInstances.id, id)))[0]!;

describe('evolution by level (server)', () => {
  it('evolves the same Pokémon (id, stars, shiny kept) and registers the new species in the Pokédex', async () => {
    const u = await newUser();
    const m = await give(u, 4, 20, { stars: 3, isShiny: true });
    expect(await db.transaction((tx) => evolveByLevel(tx, m.id, 4, 20))).toBe(5);
    const after = await row(m.id);
    expect(after).toMatchObject({ speciesId: 5, level: 20, stars: 3, isShiny: true });
    const dex = await db
      .select()
      .from(pokedexEntries)
      .where(and(eq(pokedexEntries.userId, u), eq(pokedexEntries.speciesId, 5)));
    expect(dex[0]).toMatchObject({ caught: true, caughtShiny: true });
    // Nothing to do below the level, or at the final stage
    expect(await db.transaction((tx) => evolveByLevel(tx, m.id, 5, 20))).toBeNull();
  });

  it('the start-up catch-up evolves Pokémon that were already above a threshold, once', async () => {
    const u = await newUser();
    const high = await give(u, 1, 50); // Bulbasaur level 50: Venusaur
    const low = await give(u, 1, 10);
    const eevee = await give(u, 133, 90);
    expect(await evolveAllDue()).toBeGreaterThanOrEqual(1);
    expect((await row(high.id)).speciesId).toBe(3);
    expect((await row(low.id)).speciesId).toBe(1);
    expect((await row(eevee.id)).speciesId).toBe(133);
    expect(await evolveAllDue()).toBe(0);
  });

  it('a form with several evolutions evolves only when the player picks one, once its level is there', async () => {
    const u = await newUser();
    const eevee = await give(u, 133, 40, { stars: 2 });
    const key = () => randomUUID();
    await expect(evolve(u, eevee.id, 25, key())).rejects.toThrow(/ne peut pas évoluer/); // Pikachu is not an Eevee evolution
    const young = await give(u, 133, 10);
    await expect(evolve(u, young.id, 134, key())).rejects.toThrow(/niveau/);
    const r = await evolve(u, eevee.id, 135, key()); // Jolteon
    expect(r.instance).toMatchObject({ speciesId: 135, level: 40, stars: 2 });
    expect(r.isNewSpecies).toBe(true);
    expect((await row(eevee.id)).speciesId).toBe(135);
    const dex = await db
      .select()
      .from(pokedexEntries)
      .where(and(eq(pokedexEntries.userId, u), eq(pokedexEntries.speciesId, 135)));
    expect(dex[0]).toMatchObject({ caught: true });
    // Someone else's Pokémon cannot be evolved
    await expect(evolve(await newUser(), young.id, 134, key())).rejects.toThrow(/introuvable/);
  });
});
