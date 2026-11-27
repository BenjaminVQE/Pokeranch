import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  AWAKENING,
  awakeningBadgeCheck,
  fusionPoints,
  BATTLE,
  baseSpeciesId,
  checkFusion,
  EVOLUTION_LEVELS,
  FORM_ITEM_BY_SLUG,
  FORM_ITEMS,
  formWithItem,
  formsWithItem,
  FUSION,
  getSpecies,
  RELEASE_REWARD,
  WEEKLY,
} from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import {
  armies,
  armyPokemon,
  buildingPokemon,
  formItems,
  pokemonInstances,
  pveProgress,
} from '../../db/schema';
import { addBaies, addFormItem, addPokedollars, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { gameEvents } from '../../lib/events';
import { withIdempotency } from '../../lib/idempotency';
import { getAwakeningTuning } from '../../lib/settings';
import { registerCaught } from '../pokedex/service';

export async function getCollection(userId: string) {
  return db
    .select({
      id: pokemonInstances.id,
      speciesId: pokemonInstances.speciesId,
      stars: pokemonInstances.stars,
      isShiny: pokemonInstances.isShiny,
      level: pokemonInstances.level,
      xp: pokemonInstances.xp,
      awakening: pokemonInstances.awakening,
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
  if (home)
    throw new GameError(
      400,
      'Un Pokémon placé à la Pension ou à l’Arène de ville ne peut pas être fusionné ni relâché.',
    );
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
    // A copy that is fused away while it wears a form item gives the item back
    await refundFormItems(tx, userId, consumed);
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
      weeklyPoints:
        fusionPoints(result.instance.stars) + (result.isNewSpecies ? WEEKLY.pointsPerNewSpecies : 0),
      newSpecies: result.isNewSpecies ? [result.instance.speciesId] : [],
    });
  return result;
}

/**
 * « Fusion auto »: every fusion that needs no choice, in one go. Three free (unlocked) copies of a species at the same
 * stars make one copy with one more star, and what that makes can be fused again, until nothing is left to do. A shiny is
 * never fused away, a Pokémon in a Pension or in an army that is away is left alone. Replaces dozens of requests (one per
 * fusion) by a single one.
 */
export async function fuseAuto(userId: string, idempotencyKey: string) {
  const result = await withIdempotency(userId, idempotencyKey, async (tx) => {
    await lockWallet(tx, userId);
    const rows = await tx
      .select()
      .from(pokemonInstances)
      .where(eq(pokemonInstances.userId, userId))
      .orderBy(pokemonInstances.obtainedAt)
      .for('update');
    // Out of reach: in a Pension, or in an army that is not at home
    const busy = new Set<string>([
      ...(await tx.select({ id: buildingPokemon.instanceId }).from(buildingPokemon)).map((r) => r.id),
      ...(
        await tx
          .select({ id: armyPokemon.instanceId })
          .from(armyPokemon)
          .innerJoin(armies, eq(armies.id, armyPokemon.armyId))
          .where(sql`${armies.status} <> 'home' and ${armies.userId} = ${userId}`)
      ).map((r) => r.id),
    ]);
    const inArmy = new Set(
      (
        await tx
          .select({ id: armyPokemon.instanceId })
          .from(armyPokemon)
          .innerJoin(armies, eq(armies.id, armyPokemon.armyId))
          .where(eq(armies.userId, userId))
      ).map((r) => r.id),
    );
    type Row = (typeof rows)[number];
    // (a shiny takes part in a fusion only with ordinary copies, so that the result is a shiny with one more star: never two shinies melted into one)
    const pool = rows.filter((r) => !r.locked && !busy.has(r.id));
    const consumed: string[] = [];
    const changed = new Map<string, Row>(); // the copies that stay, with their new stars and level
    const fusedByStars: Record<number, number> = {};
    let fusions = 0;
    // Group by species and stars, fuse by threes, and what is made goes back to the pool of the next star level
    const groups = new Map<string, Row[]>();
    const keyOf = (r: Row) => `${r.speciesId}:${r.stars}`;
    for (const r of pool) groups.set(keyOf(r), [...(groups.get(keyOf(r)) ?? []), r]);
    for (let stars = 1; stars < FUSION.maxStars; stars++) {
      for (const [k, list] of [...groups.entries()]) {
        if (!k.endsWith(`:${stars}`)) continue;
        for (;;) {
          const shinies = list.filter((r) => r.isShiny);
          const plain = list.filter((r) => !r.isShiny);
          // One shiny and two ordinary copies, or three ordinary copies; never two shinies together
          const three =
            shinies.length && plain.length >= FUSION.copiesRequired - 1
              ? [shinies[0]!, ...plain.slice(0, FUSION.copiesRequired - 1)]
              : plain.length >= FUSION.copiesRequired
                ? plain.slice(0, FUSION.copiesRequired)
                : null;
          if (!three) break;
          for (const r of three) list.splice(list.indexOf(r), 1);
          const keep = three.find((r) => inArmy.has(r.id)) ?? three.find((r) => r.isShiny) ?? three[0]!;
          for (const r of three) if (r.id !== keep.id) consumed.push(r.id);
          const made: Row = {
            ...keep,
            stars: keep.stars + 1,
            level: Math.max(...three.map((r) => r.level)),
            isShiny: three.some((r) => r.isShiny),
          };
          changed.set(keep.id, made);
          const next = `${made.speciesId}:${made.stars}`;
          groups.set(next, [...(groups.get(next) ?? []), made]);
          fusions++;
          fusedByStars[made.stars] = (fusedByStars[made.stars] ?? 0) + 1;
        }
      }
    }
    // What was consumed after having been made (a copy made at ★2 then used for a ★3) is not to be updated
    const gone = new Set(consumed);
    const updates = [...changed.values()].filter((r) => !gone.has(r.id));
    // The copies fused away that wear a form item give it back
    await refundFormItems(
      tx,
      userId,
      rows.filter((r) => gone.has(r.id)),
    );
    for (let i = 0; i < consumed.length; i += 500)
      await tx.delete(pokemonInstances).where(inArray(pokemonInstances.id, consumed.slice(i, i + 500)));
    for (const r of updates)
      await tx
        .update(pokemonInstances)
        .set({ stars: r.stars, level: r.level, isShiny: r.isShiny, isNew: true })
        .where(eq(pokemonInstances.id, r.id));
    return {
      fusions,
      fusedByStars,
      best: updates.reduce((m, r) => Math.max(m, r.stars), 0),
      replayed: false,
    };
  });
  if (!result.replayed && result.fusions > 0)
    gameEvents.emit('progress', {
      userId,
      // each fusion pays by the stars it reaches
      weeklyPoints: Object.entries(result.fusedByStars).reduce(
        (sum, [stars, n]) => sum + fusionPoints(Number(stars)) * n,
        0,
      ),
      newSpecies: [],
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
    const flags = await registerCaught(tx, userId, baseSpeciesId(to), row.isShiny);
    gameEvents.emit('progress', {
      userId,
      weeklyPoints: 0,
      newSpecies: flags.isNewSpecies ? [baseSpeciesId(to)] : [],
    });
    return { instance: instance!, fromSpeciesId: row.speciesId, toSpeciesId: to, ...flags, replayed: false };
  });
}

/** The form items a player owns */
export async function getFormItems(userId: string) {
  const rows = await db.select().from(formItems).where(eq(formItems.userId, userId));
  const qty = new Map(rows.map((r) => [r.item, r.quantity]));
  return FORM_ITEMS.map((i) => ({ slug: i.slug, quantity: qty.get(i.slug) ?? 0 })).filter(
    (i) => i.quantity > 0,
  );
}

/** A Pokémon that leaves the collection while it wears a form item gives the item back */
async function refundFormItems(tx: Tx, userId: string, rows: { speciesId: number }[]) {
  for (const r of rows) {
    const item = getSpecies(r.speciesId).formItem;
    if (item) await addFormItem(tx, userId, item, 1);
  }
}

/** Attaches a form item to a Pokémon of the species it works on: it takes the form, the item leaves the bag. */
export async function attachForm(userId: string, instanceId: string, item: string, formId?: number) {
  return db.transaction(async (tx) => {
    if (!FORM_ITEM_BY_SLUG[item]) throw new GameError(400, 'Objet inconnu.');
    const [row] = await tx
      .select()
      .from(pokemonInstances)
      .where(and(eq(pokemonInstances.userId, userId), eq(pokemonInstances.id, instanceId)))
      .for('update');
    if (!row) throw new GameError(404, 'Pokémon introuvable.');
    const options = formsWithItem(row.speciesId, item);
    if (!options.length) throw new GameError(400, 'Cet objet ne fait rien à ce Pokémon.');
    if (options.length > 1 && formId === undefined) throw new GameError(400, 'Choisis la forme voulue.');
    const form = formWithItem(row.speciesId, item, formId);
    if (!form) throw new GameError(400, 'Cet objet ne donne pas cette forme à ce Pokémon.');
    await addFormItem(tx, userId, item, -1);
    const [instance] = await tx
      .update(pokemonInstances)
      .set({ speciesId: form.id, isNew: true })
      .where(eq(pokemonInstances.id, instanceId))
      .returning();
    return { instance: instance! };
  });
}

/** Takes the item off: the Pokémon goes back to its base form and the item goes back to the bag. */
export async function detachForm(userId: string, instanceId: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(pokemonInstances)
      .where(and(eq(pokemonInstances.userId, userId), eq(pokemonInstances.id, instanceId)))
      .for('update');
    if (!row) throw new GameError(404, 'Pokémon introuvable.');
    const sp = getSpecies(row.speciesId);
    if (!sp.formItem || sp.formOf === undefined)
      throw new GameError(400, 'Ce Pokémon ne porte aucun objet de forme.');
    await addFormItem(tx, userId, sp.formItem, 1);
    const [instance] = await tx
      .update(pokemonInstances)
      .set({ speciesId: sp.formOf })
      .where(eq(pokemonInstances.id, instanceId))
      .returning();
    return { instance: instance! };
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
    await refundFormItems(tx, userId, rows);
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

/**
 * Awakening: a 6-star Pokémon at the maximum level whose gauge is full goes up one rank for some Baies (more stats).
 * The gauge fills with the XP it earns in fights, in the Pension and in the World once it is at the maximum level.
 */
export async function awaken(userId: string, instanceId: string, idempotencyKey: string) {
  const result = await withIdempotency(userId, idempotencyKey, async (tx) => {
    await lockWallet(tx, userId);
    const [m] = await tx
      .select()
      .from(pokemonInstances)
      .where(and(eq(pokemonInstances.id, instanceId), eq(pokemonInstances.userId, userId)))
      .for('update');
    if (!m) throw new GameError(404, 'Pokémon introuvable.');
    const tuning = await getAwakeningTuning();
    if (m.stars < tuning.minStars)
      throw new GameError(400, `Il faut ${tuning.minStars} étoiles pour pouvoir s’éveiller.`);
    if (m.level < BATTLE.maxLevel)
      throw new GameError(400, `Il doit d’abord atteindre le niveau ${BATTLE.maxLevel}.`);
    if (m.awakening >= AWAKENING.maxRank) throw new GameError(400, 'Ce Pokémon est déjà au dernier rang.');
    const need = tuning.xp[m.awakening] ?? Infinity;
    if (m.xp < need) throw new GameError(400, 'La jauge d’éveil n’est pas encore pleine.');
    // The Arenas: each rank also asks for badges (Hard, then Extreme)
    const [pg] = await tx
      .select({ hard: pveProgress.hardBadges, extreme: pveProgress.extremeBadges })
      .from(pveProgress)
      .where(eq(pveProgress.userId, userId));
    const badge = awakeningBadgeCheck(m.awakening + 1, pg?.hard ?? 0, pg?.extreme ?? 0);
    if (!badge.ok) throw new GameError(400, `Il te faut aussi ${badge.need!.label} pour ce rang d’éveil.`);
    const baies = await addBaies(tx, userId, -(tuning.baies[m.awakening] ?? 0));
    const rank = m.awakening + 1;
    await tx
      .update(pokemonInstances)
      .set({ awakening: rank, xp: 0 })
      .where(eq(pokemonInstances.id, instanceId));
    return { instanceId, awakening: rank, baies, replayed: false };
  });
  // The weekly ranking counts each rank reached (once: a replayed request pays nothing more)
  if (!result.replayed)
    gameEvents.emit('progress', {
      userId,
      weeklyPoints: WEEKLY.pointsPerAwakening[result.awakening - 1] ?? 0,
      newSpecies: [],
    });
  return result;
}
