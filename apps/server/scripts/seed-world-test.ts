/**
 * Dev only: creates test players with World cities at every stage (beginners to maxed out) so the map, the fights and
 * the rankings can be tried against many different neighbours. Run again at any time: it rebuilds the same players.
 *
 *   pnpm --filter @pokeranch/server seed:world
 *
 * Sign in as any of them with the development login (name = the pseudo below, e.g. "TestDebutant1").
 */
import { eq } from 'drizzle-orm';
import { CITY, WORLD, type CityBuildingType } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import {
  armies,
  armyPokemon,
  buildings,
  cities,
  pokemonInstances,
  pveProgress,
  users,
  wallets,
} from '../src/db/schema';
import { upsertUser } from '../src/modules/auth/service';
import { ensureCity } from '../src/modules/world/service';
import { rebuildLeaderboards } from '../src/modules/leaderboard/service';
import { redis } from '../src/lib/redis';

if (process.env.NODE_ENV === 'production') throw new Error('Refusing to run in production.');

interface Profile {
  name: string;
  city: number;
  /** [species, level, stars] */
  mons: [number, number, number][];
  pokedollars: number;
  baies: number;
  trophies: number;
  kills: number;
  /** City shield (hours): beginners are protected like real new cities */
  shieldHours: number;
  /** Fully built city (every building at the best level the city allows)? Otherwise only the starting buildings */
  built: boolean;
}

const mon = (s: number, l: number, st: number): [number, number, number] => [s, l, st];

const PROFILES: Profile[] = [
  // Beginners: city level 1, a few low Pokémon, still protected
  {
    name: 'TestDebutant1',
    city: 1,
    mons: [mon(6, 18, 1), mon(25, 16, 1), mon(18, 14, 1), mon(19, 12, 1)],
    pokedollars: 800,
    baies: 40,
    trophies: 0,
    kills: 0,
    shieldHours: 48,
    built: false,
  },
  {
    name: 'TestDebutant2',
    city: 1,
    mons: [mon(9, 20, 1), mon(26, 18, 1), mon(130, 22, 1)],
    pokedollars: 1500,
    baies: 80,
    trophies: 12,
    kills: 8,
    shieldHours: 0,
    built: false,
  },
  {
    name: 'TestDebutant3',
    city: 2,
    mons: [mon(3, 28, 1), mon(59, 26, 2), mon(65, 25, 1), mon(149, 30, 1), mon(94, 24, 1)],
    pokedollars: 4000,
    baies: 200,
    trophies: 40,
    kills: 60,
    shieldHours: 0,
    built: false,
  },
  // Middle: city 3, a real team
  {
    name: 'TestInter1',
    city: 3,
    mons: [
      mon(6, 55, 3),
      mon(9, 52, 2),
      mon(3, 54, 2),
      mon(130, 50, 3),
      mon(143, 56, 2),
      mon(149, 58, 3),
      mon(65, 50, 2),
      mon(68, 48, 2),
      mon(94, 52, 3),
    ],
    pokedollars: 25000,
    baies: 1200,
    trophies: 180,
    kills: 900,
    shieldHours: 0,
    built: true,
  },
  {
    name: 'TestInter2',
    city: 4,
    mons: [
      mon(248, 62, 3),
      mon(445, 64, 3),
      mon(373, 60, 3),
      mon(376, 61, 2),
      mon(635, 63, 3),
      mon(706, 60, 2),
      mon(612, 62, 3),
      mon(784, 59, 2),
      mon(398, 58, 3),
    ],
    pokedollars: 60000,
    baies: 3000,
    trophies: 420,
    kills: 2400,
    shieldHours: 0,
    built: true,
  },
  // Advanced: maxed city, stars 4 to 6, legendaries
  {
    name: 'TestAvance1',
    city: 5,
    mons: [
      mon(150, 95, 5),
      mon(384, 92, 5),
      mon(249, 90, 4),
      mon(483, 94, 5),
      mon(487, 93, 5),
      mon(644, 91, 4),
      mon(718, 90, 4),
      mon(889, 92, 5),
      mon(1007, 95, 5),
    ],
    pokedollars: 250000,
    baies: 12000,
    trophies: 1500,
    kills: 9000,
    shieldHours: 0,
    built: true,
  },
  {
    name: 'TestAvance2',
    city: 5,
    mons: [
      mon(493, 100, 6),
      mon(383, 98, 5),
      mon(382, 98, 5),
      mon(791, 96, 5),
      mon(792, 96, 5),
      mon(888, 97, 6),
      mon(1008, 99, 6),
      mon(643, 95, 5),
      mon(646, 94, 5),
    ],
    pokedollars: 600000,
    baies: 30000,
    trophies: 2600,
    kills: 15000,
    shieldHours: 0,
    built: true,
  },
  {
    name: 'TestAvance3',
    city: 5,
    mons: [
      mon(6, 90, 6),
      mon(9, 90, 6),
      mon(3, 90, 6),
      mon(149, 92, 5),
      mon(248, 91, 5),
      mon(445, 93, 6),
      mon(376, 90, 5),
      mon(635, 90, 5),
      mon(94, 94, 6),
    ],
    pokedollars: 120000,
    baies: 6000,
    trophies: 900,
    kills: 4000,
    shieldHours: 0,
    built: true,
  },
];

/** 2×2 slots of the 16×16 city grid that do not touch the town hall (cells 6 to 9) */
const SLOTS: [number, number][] = [];
for (let cy = 0; cy < 16; cy += 2)
  for (let cx = 0; cx < 16; cx += 2) {
    const overlapsHall =
      cx + 1 >= CITY.hall.from && cx <= CITY.hall.to && cy + 1 >= CITY.hall.from && cy <= CITY.hall.to;
    if (!overlapsHall) SLOTS.push([cx, cy]);
  }

const ORDER: CityBuildingType[] = [
  'barracks',
  'mine',
  'berry',
  'lab',
  'pension',
  'storage',
  'watchtower',
  'rampart',
];

async function seed(p: Profile) {
  const u = await upsertUser(`dev:${p.name.toLowerCase()}`, p.name, null);
  const now = new Date();
  await db.transaction(async (tx) => {
    // Start from scratch every time
    await tx.delete(armies).where(eq(armies.userId, u.id));
    await tx.delete(pokemonInstances).where(eq(pokemonInstances.userId, u.id));
    await tx.delete(buildings).where(eq(buildings.userId, u.id));
    const ids: string[] = [];
    for (const [speciesId, level, stars] of p.mons) {
      const [row] = await tx
        .insert(pokemonInstances)
        .values({ userId: u.id, speciesId, level, stars, isNew: false })
        .returning({ id: pokemonInstances.id });
      ids.push(row!.id);
    }
    await tx
      .update(users)
      .set({ starterSpeciesId: p.mons[0]![0], pveTeam: ids.slice(0, 3) })
      .where(eq(users.id, u.id));
    await tx
      .update(wallets)
      .set({ pokedollars: p.pokedollars, baies: p.baies })
      .where(eq(wallets.userId, u.id));
    // The World mode opens after the whole adventure
    await tx
      .insert(pveProgress)
      .values({
        userId: u.id,
        gymBadges: WORLD.unlock.badges,
        towerMaxFloor: p.city * 10,
        wildWins: p.city * 100,
      })
      .onConflictDoUpdate({
        target: pveProgress.userId,
        set: { gymBadges: WORLD.unlock.badges, towerMaxFloor: p.city * 10 },
      });

    await tx.delete(cities).where(eq(cities.userId, u.id));
    const city = await ensureCity(tx, u.id, now);
    await tx
      .update(cities)
      .set({
        level: p.city,
        trophies: p.trophies,
        killPoints: p.kills,
        shieldUntil: p.shieldHours ? new Date(now.getTime() + p.shieldHours * 3_600_000) : null,
      })
      .where(eq(cities.userId, u.id));

    // Buildings: the starting ones (beginners) or a full city built on the free slots
    let barracksLevel = 1;
    if (p.built) {
      await tx.delete(buildings).where(eq(buildings.userId, u.id));
      let slot = 0;
      for (const type of ORDER) {
        const cfg = CITY.buildings[type];
        const count = cfg.countByTown[Math.min(p.city, cfg.countByTown.length) - 1] ?? 0;
        const level = Math.min(cfg.maxLevel, CITY.levelsPerTown * p.city);
        for (let i = 0; i < count && slot < SLOTS.length; i++) {
          const [cx, cy] = SLOTS[slot++]!;
          await tx.insert(buildings).values({ userId: u.id, type, level, cx, cy, accruedAt: now });
          if (type === 'barracks') barracksLevel = level;
        }
      }
    }
    // Armies of 3 Pokémon each, as many as the Barracks allow
    const slots = Math.min(
      WORLD.armiesByBarracks[Math.min(barracksLevel, WORLD.armiesByBarracks.length - 1)] ?? 1,
      Math.floor(ids.length / WORLD.armySize),
    );
    for (let s = 1; s <= slots; s++) {
      const [army] = await tx
        .insert(armies)
        .values({ userId: u.id, slot: s, fromX: city.x, fromY: city.y, toX: city.x, toY: city.y })
        .returning();
      await tx
        .insert(armyPokemon)
        .values(
          ids
            .slice((s - 1) * WORLD.armySize, s * WORLD.armySize)
            .map((instanceId, position) => ({ instanceId, armyId: army!.id, position })),
        );
    }
  });
  const [c] = await db.select().from(cities).where(eq(cities.userId, u.id));
  console.log(
    `${p.name.padEnd(14)} ville niv. ${p.city} en (${c!.x}, ${c!.y}) · ${p.mons.length} Pokémon · ${p.built ? 'ville construite' : 'bâtiments de départ'}`,
  );
}

for (const p of PROFILES) await seed(p);
await rebuildLeaderboards();
await sql.end();
redis.disconnect();
console.log(
  `\n${PROFILES.length} joueurs prêts. Connexion de développement : ${PROFILES.map((p) => p.name).join(', ')}`,
);
