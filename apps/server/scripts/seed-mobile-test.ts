// Local test data for looking at the mobile layout: a player with a starter, many Pokémon, money and the World unlocked
import { eq } from 'drizzle-orm';
import { db, sql } from '../src/db/client';
import { pokemonInstances, pveProgress, users, wallets } from '../src/db/schema';
import { upsertUser } from '../src/modules/auth/service';
import { ensureCity } from '../src/modules/world/service';

if (process.env.NODE_ENV === 'production') throw new Error('Refusing to run in production.');
const u = await upsertUser('dev:mobtest', 'MobTest', null);
const mine = await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, u.id));
if (mine.length < 20) {
  const ids = [
    6, 25, 94, 130, 149, 150, 248, 373, 376, 384, 445, 448, 462, 475, 635, 706, 887, 1, 4, 7, 133, 143, 59,
    68,
  ];
  await db.insert(pokemonInstances).values(
    ids.map((speciesId, i) => ({
      userId: u.id,
      speciesId,
      level: 20 + ((i * 11) % 80),
      stars: 1 + (i % 6),
    })),
  );
}
await db.update(wallets).set({ pokedollars: 5_000_000, baies: 50_000 }).where(eq(wallets.userId, u.id));
await db.update(users).set({ starterSpeciesId: 1 }).where(eq(users.id, u.id));
await db
  .insert(pveProgress)
  .values({ userId: u.id, gymBadges: 112 })
  .onConflictDoUpdate({ target: pveProgress.userId, set: { gymBadges: 112 } });
await db
  .transaction((tx) => ensureCity(tx, u.id, new Date()))
  .catch((e) => console.log('city:', (e as Error).message));
console.log('ok', u.id);
await sql.end();
process.exit(0);
