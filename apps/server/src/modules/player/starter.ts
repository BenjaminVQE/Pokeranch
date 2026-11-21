import { eq } from 'drizzle-orm';
import { GACHA, STARTER_CHOICES, getSpecies } from '@pokeranch/shared';
import { db } from '../../db/client';
import { pokemonInstances, users } from '../../db/schema';
import { GameError } from '../../lib/errors';
import { gameEvents } from '../../lib/events';
import { cryptoRandom } from '../../lib/rng';
import { registerCaught } from '../pokedex/service';

/** One-time choice of the first Pokémon. The user row is locked so a double submit can never give two starters. */
export async function chooseStarter(userId: string, speciesId: number, rand = cryptoRandom) {
  if (!STARTER_CHOICES.includes(speciesId)) throw new GameError(400, 'Ce Pokémon n’est pas un starter.');
  const result = await db.transaction(async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.id, userId)).for('update');
    if (!u) throw new GameError(404, 'Dresseur introuvable.');
    if (u.starterSpeciesId !== null) throw new GameError(400, 'Tu as déjà choisi ton starter.');
    const shiny = rand() < 1 / GACHA.shinyOdds;
    await tx.update(users).set({ starterSpeciesId: speciesId }).where(eq(users.id, userId));
    const [inst] = await tx
      .insert(pokemonInstances)
      .values({ userId, speciesId, isShiny: shiny, locked: true })
      .returning({ id: pokemonInstances.id });
    const flags = await registerCaught(tx, userId, speciesId, shiny);
    return {
      pull: {
        instanceId: inst!.id,
        speciesId,
        rarity: getSpecies(speciesId).rarity,
        shiny,
        pity: false,
        ...flags,
      },
    };
  });
  gameEvents.emit('progress', { userId, weeklyPoints: 0, newSpecies: [speciesId] });
  if (result.pull.shiny) gameEvents.emit('announce', { kind: 'shiny', userId, speciesId });
  return result;
}
