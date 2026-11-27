import { and, desc, eq, gt, lte, sql } from 'drizzle-orm';
import { RAID, REALMS, WORLD, terrainAt } from '@pokeranch/shared';
import { db } from '../../db/client';
import { armies, armyPokemon, cities, raidCrystals, sanctuaries } from '../../db/schema';
import { redis } from '../../lib/redis';

const MIN = 60_000;

/**
 * The Pokémon of a player that can take part in a crystal's Raid: those of their armies standing at the crystal (an army
 * has to be sent there across the map first). Returns the instance ids.
 */
export async function monsAtCrystal(
  userId: string,
  crystal: { x: number; y: number },
  reader: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] = db,
): Promise<string[]> {
  const rows = await reader
    .select({ id: armyPokemon.instanceId, x: armies.toX, y: armies.toY })
    .from(armyPokemon)
    .innerJoin(armies, eq(armies.id, armyPokemon.armyId))
    .where(and(eq(armies.userId, userId), eq(armies.status, 'standing')));
  return rows
    .filter((r) => Math.hypot(r.x - crystal.x, r.y - crystal.y) <= RAID.crystals.reach)
    .map((r) => r.id);
}

export const crystalDoneKey = (id: string) => `raid:crystal:${id}:done`;

/** The crystals on a kingdom's map now */
export async function activeCrystals(realm: number, now = new Date()) {
  return db
    .select()
    .from(raidCrystals)
    .where(and(eq(raidCrystals.realm, realm), gt(raidCrystals.endsAt, now)))
    .orderBy(raidCrystals.createdAt);
}

export async function getCrystal(id: string, now = new Date()) {
  const [c] = await db
    .select()
    .from(raidCrystals)
    .where(and(eq(raidCrystals.id, id), gt(raidCrystals.endsAt, now)));
  return c ?? null;
}

/** A free land tile away from the cities and the other crystals */
async function pickSpot(realm: number, rng: () => number) {
  // Cities, and the guild sanctuaries (nothing else should appear on top of them)
  const cs = [
    ...(await db.select({ x: cities.x, y: cities.y }).from(cities).where(eq(cities.realm, realm))),
    ...(await db
      .select({ x: sanctuaries.x, y: sanctuaries.y })
      .from(sanctuaries)
      .where(eq(sanctuaries.realm, realm))),
  ];
  const others = await activeCrystals(realm);
  const lo = Math.round(WORLD.size * 0.1);
  const span = WORLD.size - 2 * lo;
  for (let i = 0; i < 800; i++) {
    const x = lo + Math.floor(rng() * span);
    const y = lo + Math.floor(rng() * span);
    const t = terrainAt(x, y, realm);
    if (t === 'water' || t === 'rock') continue;
    if (cs.some((c) => Math.hypot(c.x - x, c.y - y) < RAID.crystals.minCityDistance)) continue;
    if (others.some((c) => Math.hypot(c.x - x, c.y - y) < 8)) continue;
    return { x, y };
  }
  return null;
}

export async function spawnCrystal(realm: number, now = new Date(), rng: () => number = Math.random) {
  const spot = await pickSpot(realm, rng);
  if (!spot) return null;
  const speciesId = RAID.beasts[Math.floor(rng() * RAID.beasts.length)]!;
  const [c] = await db
    .insert(raidCrystals)
    .values({
      realm,
      ...spot,
      speciesId,
      endsAt: new Date(now.getTime() + RAID.crystals.lifetimeMinutes * MIN),
    })
    .returning();
  return c!;
}

let lastTick = 0;
/** Called by the world loop: keeps a few crystals on every map where somebody lives (a new one every `gapMinutes`) */
export async function tickCrystals(now = new Date(), force = false) {
  if (!force && now.getTime() - lastTick < 20_000) return;
  lastTick = now.getTime();
  const gone = await db
    .delete(raidCrystals)
    .where(lte(raidCrystals.endsAt, new Date(now.getTime() - 30 * MIN)))
    .returning({ id: raidCrystals.id });
  for (const g of gone) await redis.del(crystalDoneKey(g.id));
  for (const r of REALMS) {
    if (r.id > 0) {
      const [c] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(cities)
        .where(eq(cities.realm, r.id));
      if (!c!.n) continue;
    }
    const live = await activeCrystals(r.id, now);
    if (live.length >= RAID.crystals.perRealm) continue;
    const [last] = await db
      .select({ at: raidCrystals.createdAt })
      .from(raidCrystals)
      .where(eq(raidCrystals.realm, r.id))
      .orderBy(desc(raidCrystals.createdAt))
      .limit(1);
    if (last && now.getTime() - last.at.getTime() < RAID.crystals.gapMinutes * MIN) continue;
    await spawnCrystal(r.id, now);
  }
}
