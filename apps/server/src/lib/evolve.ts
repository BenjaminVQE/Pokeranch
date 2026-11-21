import { eq, gte } from 'drizzle-orm';
import { EVOLUTION_LEVELS, levelEvolution } from '@pokeranch/shared';
import type { Tx } from '../db/client';
import { pokemonInstances } from '../db/schema';
import { registerCaught } from '../modules/pokedex/service';

/**
 * Evolves a Pokémon whose level now calls for it (stage 1 → 2 → 3). The instance keeps its id, level, stars and
 * shininess; the new species is registered in the Pokédex. Returns the new species, or null when nothing changed.
 */
export async function evolveByLevel(
  tx: Tx,
  instanceId: string,
  speciesId: number,
  level: number,
): Promise<number | null> {
  const to = levelEvolution(speciesId, level);
  if (to === speciesId) return null;
  const [row] = await tx
    .update(pokemonInstances)
    .set({ speciesId: to })
    .where(eq(pokemonInstances.id, instanceId))
    .returning({ userId: pokemonInstances.userId, shiny: pokemonInstances.isShiny });
  if (row) await registerCaught(tx, row.userId, to, row.shiny);
  return to;
}

/**
 * Catch-up, run once at start-up (and harmless afterwards): Pokémon that were above an evolution level before the
 * rule existed evolve now. Returns how many evolved.
 */
export async function evolveAllDue(): Promise<number> {
  const { db } = await import('../db/client');
  const rows = await db
    .select({ id: pokemonInstances.id, speciesId: pokemonInstances.speciesId, level: pokemonInstances.level })
    .from(pokemonInstances)
    .where(gte(pokemonInstances.level, Math.min(...Object.values(EVOLUTION_LEVELS))));
  let n = 0;
  for (const r of rows) {
    if (levelEvolution(r.speciesId, r.level) === r.speciesId) continue;
    await db.transaction((tx) => evolveByLevel(tx, r.id, r.speciesId, r.level));
    n++;
  }
  return n;
}
