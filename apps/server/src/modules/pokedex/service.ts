import { and, count, eq, inArray } from 'drizzle-orm';
import { BALL_TYPES, POKEDEX_MILESTONES, DEX_TOTAL, REGIONAL_FORMS, type BallType } from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import { claimedRewards, pokedexEntries } from '../../db/schema';
import { addBalls, addPokedollars, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { withIdempotency } from '../../lib/idempotency';

/** Registers a capture. Returns whether the species / its shiny form is new for this player. */
export async function registerCaught(tx: Tx, userId: string, speciesId: number, shiny: boolean) {
  const [before] = await tx
    .select()
    .from(pokedexEntries)
    .where(and(eq(pokedexEntries.userId, userId), eq(pokedexEntries.speciesId, speciesId)))
    .for('update');
  const isNewSpecies = !before?.caught;
  const isNewShiny = shiny && !before?.caughtShiny;
  if (!before) {
    await tx.insert(pokedexEntries).values({
      userId,
      speciesId,
      seen: true,
      caught: true,
      caughtShiny: shiny,
      isNew: true,
      firstCaughtAt: new Date(),
    });
  } else if (isNewSpecies || isNewShiny) {
    await tx
      .update(pokedexEntries)
      .set({
        caught: true,
        caughtShiny: before.caughtShiny || shiny,
        isNew: true,
        firstCaughtAt: before.firstCaughtAt ?? new Date(),
      })
      .where(and(eq(pokedexEntries.userId, userId), eq(pokedexEntries.speciesId, speciesId)));
  }
  return { isNewSpecies, isNewShiny };
}

/**
 * Registers many captures at once (an opening of hundreds of Balls): one read of the Pokédex and one write per species
 * that changes, instead of a read and a write per capture. Returns the flags of each capture, in order (only the first
 * capture of a new species / shiny is « new »).
 */
export async function registerCaughtMany(
  tx: Tx,
  userId: string,
  caught: { speciesId: number; shiny: boolean }[],
): Promise<{ isNewSpecies: boolean; isNewShiny: boolean }[]> {
  const ids = [...new Set(caught.map((c) => c.speciesId))];
  if (!ids.length) return [];
  const rows = await tx
    .select()
    .from(pokedexEntries)
    .where(and(eq(pokedexEntries.userId, userId), inArray(pokedexEntries.speciesId, ids)))
    .for('update');
  const state = new Map(rows.map((r) => [r.speciesId, { caught: r.caught, shiny: r.caughtShiny }]));
  const known = new Set(rows.map((r) => r.speciesId));
  const changed = new Set<number>();
  const flags = caught.map(({ speciesId, shiny }) => {
    const s = state.get(speciesId) ?? { caught: false, shiny: false };
    const isNewSpecies = !s.caught;
    const isNewShiny = shiny && !s.shiny;
    if (isNewSpecies || isNewShiny) changed.add(speciesId);
    state.set(speciesId, { caught: true, shiny: s.shiny || shiny });
    return { isNewSpecies, isNewShiny };
  });
  const now = new Date();
  const fresh = [...changed].filter((id) => !known.has(id));
  if (fresh.length)
    await tx.insert(pokedexEntries).values(
      fresh.map((speciesId) => ({
        userId,
        speciesId,
        seen: true,
        caught: true,
        caughtShiny: state.get(speciesId)!.shiny,
        isNew: true,
        firstCaughtAt: now,
      })),
    );
  for (const speciesId of changed) {
    if (!known.has(speciesId)) continue;
    const before = rows.find((r) => r.speciesId === speciesId)!;
    await tx
      .update(pokedexEntries)
      .set({
        caught: true,
        caughtShiny: state.get(speciesId)!.shiny,
        isNew: true,
        firstCaughtAt: before.firstCaughtAt ?? now,
      })
      .where(and(eq(pokedexEntries.userId, userId), eq(pokedexEntries.speciesId, speciesId)));
  }
  return flags;
}

/** Charme Chroma: owned once every species of the Pokédex has been caught. */
export async function hasShinyCharm(tx: Tx | typeof db, userId: string): Promise<boolean> {
  const [row] = await tx
    .select({ n: count() })
    .from(pokedexEntries)
    .where(and(eq(pokedexEntries.userId, userId), eq(pokedexEntries.caught, true)));
  return (row?.n ?? 0) >= DEX_TOTAL;
}

export async function getPokedex(userId: string) {
  const entries = await db
    .select({
      speciesId: pokedexEntries.speciesId,
      seen: pokedexEntries.seen,
      caught: pokedexEntries.caught,
      caughtShiny: pokedexEntries.caughtShiny,
      isNew: pokedexEntries.isNew,
    })
    .from(pokedexEntries)
    .where(eq(pokedexEntries.userId, userId));
  const claimed = await db
    .select({ key: claimedRewards.rewardKey })
    .from(claimedRewards)
    .where(eq(claimedRewards.userId, userId));
  // Every Pokémon counts the same: the species and the regional forms (each one has its own entry)
  const caughtCount = entries.filter((e) => e.caught).length;
  return {
    entries,
    caughtCount,
    shinyCount: entries.filter((e) => e.caughtShiny).length,
    regional: {
      total: REGIONAL_FORMS.length,
      caught: entries.filter((e) => REGIONAL_FORMS.some((r) => r.id === e.speciesId) && e.caught).length,
    },
    shinyCharm: caughtCount >= DEX_TOTAL,
    total: DEX_TOTAL,
    milestones: POKEDEX_MILESTONES.map((m) => ({
      ...m,
      required: Math.ceil((m.pct / 100) * DEX_TOTAL),
      claimed: claimed.some((c) => c.key === `dex:${m.pct}`),
    })),
  };
}

export async function markPokedexSeen(userId: string) {
  await db.update(pokedexEntries).set({ isNew: false }).where(eq(pokedexEntries.userId, userId));
}

export async function claimMilestone(userId: string, pct: number, idempotencyKey: string) {
  const m = POKEDEX_MILESTONES.find((x) => x.pct === pct);
  if (!m) throw new GameError(400, 'Palier inconnu.');
  return withIdempotency(userId, idempotencyKey, async (tx) => {
    await lockWallet(tx, userId);
    const [row] = await tx
      .select({ n: count() })
      .from(pokedexEntries)
      .where(and(eq(pokedexEntries.userId, userId), eq(pokedexEntries.caught, true)));
    if ((row?.n ?? 0) < Math.ceil((pct / 100) * DEX_TOTAL)) throw new GameError(400, 'Palier non atteint.');
    const ins = await tx
      .insert(claimedRewards)
      .values({ userId, rewardKey: `dex:${pct}` })
      .onConflictDoNothing()
      .returning();
    if (!ins.length) throw new GameError(400, 'Palier déjà récupéré.');
    const pokedollars = await addPokedollars(tx, userId, m.pokedollars);
    for (const b of BALL_TYPES) {
      const q = m.balls[b as BallType];
      if (q) await addBalls(tx, userId, b, q);
    }
    return { pokedollars, reward: m };
  });
}
