import { and, count, eq, lte } from 'drizzle-orm';
import {
  BALL_TYPES,
  POKEDEX_MILESTONES,
  REGIONAL_FORMS,
  TOTAL_SPECIES,
  type BallType,
} from '@pokeranch/shared';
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

/** Charme Chroma: owned once every species of the Pokédex has been caught. */
export async function hasShinyCharm(tx: Tx | typeof db, userId: string): Promise<boolean> {
  const [row] = await tx
    .select({ n: count() })
    .from(pokedexEntries)
    .where(
      and(
        eq(pokedexEntries.userId, userId),
        eq(pokedexEntries.caught, true),
        lte(pokedexEntries.speciesId, TOTAL_SPECIES),
      ),
    );
  return (row?.n ?? 0) >= TOTAL_SPECIES;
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
  // The 1025 species of the main Pokédex: the regional forms have their own entries and are not counted
  const main = entries.filter((e) => e.speciesId <= TOTAL_SPECIES);
  const caughtCount = main.filter((e) => e.caught).length;
  return {
    entries,
    caughtCount,
    shinyCount: main.filter((e) => e.caughtShiny).length,
    regional: {
      total: REGIONAL_FORMS.length,
      caught: entries.filter((e) => e.speciesId > TOTAL_SPECIES && e.caught).length,
    },
    shinyCharm: caughtCount >= TOTAL_SPECIES,
    total: TOTAL_SPECIES,
    milestones: POKEDEX_MILESTONES.map((m) => ({
      ...m,
      required: Math.ceil((m.pct / 100) * TOTAL_SPECIES),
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
      .where(
        and(
          eq(pokedexEntries.userId, userId),
          eq(pokedexEntries.caught, true),
          lte(pokedexEntries.speciesId, TOTAL_SPECIES),
        ),
      );
    if ((row?.n ?? 0) < Math.ceil((pct / 100) * TOTAL_SPECIES))
      throw new GameError(400, 'Palier non atteint.');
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
