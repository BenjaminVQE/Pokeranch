import { and, desc, eq, inArray } from 'drizzle-orm';
import { checkFusion, EVOLUTION_LEVELS, getSpecies, RELEASE_REWARD, WEEKLY } from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import { armies, armyPokemon, buildingPokemon, pokemonInstances } from '../../db/schema';
import { addPokedollars, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { gameEvents } from '../../lib/events';
import { withIdempotency } from '../../lib/idempotency';
import { registerCaught } from '../pokedex/service';

export async function getCollection(userId: string) {
  return db
    .select({
      id: pokemonInstances.id,
      speciesId: pokemonInstances.speciesId,
      stars: pokemonInstances.stars,
      isShiny: pokemonInstances.isShiny,
      level: pokemonInstances.level,
      locked: pokemonInstances.locked,
      favorite: pokemonInstances.favorite,
      isNew: pokemonInstances.isNew,
      obtainedAt: pokemonInstances.obtainedAt,
    })
    .from(pokemonInstances)
    .where(eq(pokemonInstances.userId, userId))
    .orderBy(desc(pokemonInstances.obtainedAt));
}

export async function markCollectionSeen(userId: string) {
  await db.update(pokemonInstances).set({ isNew: false }).where(eq(pokemonInstances.userId, userId));
}

export async function setLocked(userId: string, instanceId: string, locked: boolean) {
  const rows = await db
    .update(pokemonInstances)
    .set({ locked })
    .where(and(eq(pokemonInstances.id, instanceId), eq(pokemonInstances.userId, userId)))
    .returning({ id: pokemonInstances.id });
  if (!rows.length) throw new GameError(404, 'Pokémon introuvable.');
  return { ok: true };
}

export async function setFavorite(userId: string, instanceId: string, favorite: boolean) {
  const rows = await db
    .update(pokemonInstances)
    .set({ favorite })
    .where(and(eq(pokemonInstances.id, instanceId), eq(pokemonInstances.userId, userId)))
    .returning({ id: pokemonInstances.id });
  if (!rows.length) throw new GameError(404, 'Pokémon introuvable.');
  return { ok: true };
}

/**
 * Pokémon that are part of an army cannot be released, and cannot be fused while the army is away (they would vanish from
 * a mission). An army that is at home may be fused: the Pokémon that is fused away just leaves it, the one that is kept
 * stays in place.
 */
async function assertNotInArmy(tx: Tx, ids: string[], opts: { homeArmyOk?: boolean } = {}) {
  const rows = await tx
    .select({ id: armyPokemon.instanceId, status: armies.status })
    .from(armyPokemon)
    .innerJoin(armies, eq(armies.id, armyPokemon.armyId))
    .where(inArray(armyPokemon.instanceId, ids));
  if (rows.length && !opts.homeArmyOk)
    throw new GameError(
      400,
      'Un Pokémon qui fait partie d’une armée ne peut pas être relâché : retire-le de l’armée.',
    );
  if (rows.some((r) => r.status !== 'home'))
    throw new GameError(
      400,
      'Une de ces armées est en mission : attends son retour (ou rappelle-la) pour fusionner.',
    );
  const [home] = await tx
    .select({ id: buildingPokemon.instanceId })
    .from(buildingPokemon)
    .where(inArray(buildingPokemon.instanceId, ids))
    .limit(1);
  if (home) throw new GameError(400, 'Un Pokémon qui vit à la Pension ne peut pas être fusionné ni relâché.');
}

export async function fuse(userId: string, instanceIds: string[], idempotencyKey: string) {
  if (new Set(instanceIds).size !== instanceIds.length)
    throw new GameError(400, 'Pokémon en double dans la sélection.');
  const result = await withIdempotency(userId, idempotencyKey, async (tx) => {
    await lockWallet(tx, userId);
    const rows = await tx
      .select()
      .from(pokemonInstances)
      .where(and(eq(pokemonInstances.userId, userId), inArray(pokemonInstances.id, instanceIds)))
      .orderBy(desc(pokemonInstances.isShiny), pokemonInstances.obtainedAt)
      .for('update');
    if (rows.length !== instanceIds.length) throw new GameError(404, 'Pokémon introuvable.');
    if (rows.some((r) => r.locked))
      throw new GameError(400, 'Un Pokémon verrouillé ne peut pas être fusionné.');
    await assertNotInArmy(tx, instanceIds, { homeArmyOk: true });

    const check = checkFusion(rows);
    if (!check.ok) throw new GameError(400, check.error);

    // Keep the first row (shiny first, then the oldest) and consume the others.
    // The Pokémon that stays is one of an army when there is one (the army keeps its place), otherwise the usual one
    const inArmy = new Set(
      (
        await tx
          .select({ id: armyPokemon.instanceId })
          .from(armyPokemon)
          .where(inArray(armyPokemon.instanceId, instanceIds))
      ).map((r) => r.id),
    );
    const keep = rows.find((r) => inArmy.has(r.id)) ?? rows[0]!;
    const consumed = rows.filter((r) => r.id !== keep.id);
    await tx.delete(pokemonInstances).where(
      inArray(
        pokemonInstances.id,
        consumed.map((r) => r.id),
      ),
    );
    const [updated] = await tx
      .update(pokemonInstances)
      .set({
        speciesId: check.resultSpeciesId,
        stars: check.resultStars,
        isShiny: check.resultShiny,
        level: Math.max(...rows.map((r) => r.level)),
        isNew: true,
      })
      .where(eq(pokemonInstances.id, keep.id))
      .returning();
    // The species and any shiny were registered when the three Pokémon were obtained: nothing new for the Pokédex
    return {
      instance: updated!,
      fromSpeciesId: keep.speciesId,
      consumedIds: consumed.map((r) => r.id),
      isNewSpecies: false,
      isNewShiny: false,
      replayed: false,
    };
  });
  if (!result.replayed && result.instance.stars >= 5)
    gameEvents.emit('announce', {
      kind: 'fusion',
      userId,
      speciesId: result.instance.speciesId,
      stars: result.instance.stars,
      shiny: result.instance.isShiny,
    });
  if (!result.replayed)
    gameEvents.emit('progress', {
      userId,
      weeklyPoints: WEEKLY.pointsPerFusion + (result.isNewSpecies ? WEEKLY.pointsPerNewSpecies : 0),
      newSpecies: result.isNewSpecies ? [result.instance.speciesId] : [],
    });
  return result;
}

/**
 * Makes a Pokémon take one of the evolutions of its species once its level has reached the level of that evolution.
 * A form with a single evolution takes it by itself when it levels up; this is how the player chooses when there are
 * several (Évoli, Ortide, Chenipotte…). The Pokémon keeps its id, level, stars and shininess.
 */
export async function evolve(userId: string, instanceId: string, to: number, idempotencyKey: string) {
  return withIdempotency(userId, idempotencyKey, async (tx) => {
    const [row] = await tx
      .select()
      .from(pokemonInstances)
      .where(and(eq(pokemonInstances.userId, userId), eq(pokemonInstances.id, instanceId)))
      .for('update');
    if (!row) throw new GameError(404, 'Pokémon introuvable.');
    if (!getSpecies(row.speciesId).evolvesTo.includes(to))
      throw new GameError(400, 'Ce Pokémon ne peut pas évoluer ainsi.');
    const need = EVOLUTION_LEVELS[String(to)] ?? Infinity;
    if (row.level < need)
      throw new GameError(400, `Il doit être au niveau ${need} pour évoluer en ${getSpecies(to).name}.`);
    const [instance] = await tx
      .update(pokemonInstances)
      .set({ speciesId: to, isNew: true })
      .where(eq(pokemonInstances.id, instanceId))
      .returning();
    const flags = await registerCaught(tx, userId, to, row.isShiny);
    gameEvents.emit('progress', { userId, weeklyPoints: 0, newSpecies: flags.isNewSpecies ? [to] : [] });
    return { instance: instance!, fromSpeciesId: row.speciesId, toSpeciesId: to, ...flags, replayed: false };
  });
}

/** Release Pokémon to the Professor in exchange for Pokédollars. */
export async function release(userId: string, instanceIds: string[], idempotencyKey: string) {
  const result = await withIdempotency(userId, idempotencyKey, async (tx) => {
    await lockWallet(tx, userId);
    const rows = await tx
      .select()
      .from(pokemonInstances)
      .where(and(eq(pokemonInstances.userId, userId), inArray(pokemonInstances.id, instanceIds)))
      .for('update');
    if (rows.length !== new Set(instanceIds).size) throw new GameError(404, 'Pokémon introuvable.');
    if (rows.some((r) => r.locked)) throw new GameError(400, 'Déverrouille d’abord ce Pokémon.');
    await assertNotInArmy(tx, instanceIds);
    const gain = rows.reduce(
      (s, r) => s + RELEASE_REWARD[getSpecies(r.speciesId).rarity] * 3 ** (r.stars - 1) * (r.isShiny ? 5 : 1),
      0,
    );
    await tx.delete(pokemonInstances).where(
      inArray(
        pokemonInstances.id,
        rows.map((r) => r.id),
      ),
    );
    const pokedollars = await addPokedollars(tx, userId, gain);
    return { gain, pokedollars, releasedIds: rows.map((r) => r.id) };
  });
  gameEvents.emit('progress', { userId, weeklyPoints: 0, newSpecies: [] });
  return result;
}
