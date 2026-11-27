import { and, eq } from 'drizzle-orm';
import {
  GACHA,
  MINERAL_BY_KEY,
  MINING,
  blowTiles,
  buriedInfo,
  generateDig,
  type MiningTool,
} from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import { buildings, miningSessions, pokemonInstances } from '../../db/schema';
import { addFormItem, addPokedollars, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { gameEvents } from '../../lib/events';
import { redis } from '../../lib/redis';
import { cryptoRandom } from '../../lib/rng';
import { registerCaught } from '../pokedex/service';

type Session = typeof miningSessions.$inferSelect;

/** The day of the daily digs: the calendar day in France (like the weekly ranking), so it resets at local midnight */
export const parisDay = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const dayKey = (userId: string) => `mine:${userId}:${parisDay(new Date())}`;

/** When the digs of the day come back: the next midnight in France */
export function nextDigReset(now = new Date()): Date {
  const today = parisDay(now);
  let lo = now.getTime();
  let hi = lo + 26 * 3_600_000;
  while (hi - lo > 1000) {
    const mid = Math.floor((lo + hi) / 2);
    if (parisDay(new Date(mid)) === today) lo = mid;
    else hi = mid;
  }
  return new Date(hi);
}

/** Digs a day: the base ones, plus one per finished level of the Atelier de fossiles of the city */
async function digsPerDay(userId: string) {
  const rows = await db
    .select({ level: buildings.level, target: buildings.upgradeTarget, endsAt: buildings.upgradeEndsAt })
    .from(buildings)
    .where(and(eq(buildings.userId, userId), eq(buildings.type, 'fossil')));
  const now = Date.now();
  const extra = rows.map((b) => (b.target && b.endsAt && b.endsAt.getTime() <= now ? b.target : b.level));
  return MINING.dailyDigs + Math.max(0, ...extra);
}

async function digsUsed(userId: string) {
  return Number((await redis.get(dayKey(userId))) ?? 0);
}

/** Admin: the digs a player has started today */
export async function miningDigsOf(userId: string) {
  const perDay = await digsPerDay(userId);
  return { used: Math.min(await digsUsed(userId), perDay), perDay };
}

/** Admin: gives digs back to a player for today (`amount` null = all of them); never below zero used */
export async function giveMiningDigs(userId: string, amount: number | null) {
  if (amount === null) await redis.del(dayKey(userId));
  else
    // In one step, so a dig started at the same moment is not lost (DECRBY keeps the expiry of the day's counter)
    await redis.eval(
      "local n = tonumber(redis.call('get', KEYS[1]) or '0') if n > 0 then redis.call('decrby', KEYS[1], math.min(n, tonumber(ARGV[1]))) end",
      1,
      dayKey(userId),
      amount,
    );
  return miningDigsOf(userId);
}

/**
 * What the player is allowed to see of a session: the rock left on each tile, the slices of the items already dug out
 * and the details of the items already found. Never what is still buried (no hint: precision comes from what shows up).
 */
export async function sessionView(s: Session, gains?: Gains) {
  const dig = generateDig(s.seed);
  // Like in the game, an item shows up as its tiles are dug out: for each dug tile of an item, which picture and which slice of it
  const reveal: ({ item: string; size: number; ox: number; oy: number } | null)[] = s.layers.map(() => null);
  dig.items.forEach((it) => {
    const xs = it.cells.map((c) => c % MINING.width);
    const ys = it.cells.map((c) => Math.floor(c / MINING.width));
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const size = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) + 1;
    const { item } = buriedInfo(it);
    it.cells.forEach((c, k) => {
      if (s.layers[c] === 0) reveal[c] = { item, size, ox: xs[k]! - minX, oy: ys[k]! - minY };
    });
  });
  const found = s.found.map((n) => {
    const it = dig.items[n]!;
    return {
      index: n,
      kind: it.kind,
      id: it.id,
      cells: it.cells,
      ...buriedInfo(it),
      ...(it.kind === 'fossil' ? { speciesId: Number(it.id) } : {}),
      ...(it.kind === 'mineral' ? { value: MINERAL_BY_KEY[it.id]!.value } : {}),
    };
  });
  return {
    id: s.id,
    status: s.status,
    width: MINING.width,
    height: MINING.height,
    wall: s.wall,
    wallMax: MINING.wall,
    layers: s.layers,
    reveal,
    found,
    total: dig.items.length,
    gains: gains ?? null,
  };
}

export interface Gains {
  pokedollars: number;
  fossils: { speciesId: number; shiny: boolean; isNew: boolean }[];
  /** Form items found (slugs): they go to the Bag */
  items: string[];
}

export async function getMining(userId: string) {
  const [s] = await db
    .select()
    .from(miningSessions)
    .where(and(eq(miningSessions.userId, userId), eq(miningSessions.status, 'active')));
  const perDay = await digsPerDay(userId);
  return {
    digsLeft: Math.max(0, perDay - (await digsUsed(userId))),
    dailyDigs: perDay,
    resetsAt: nextDigReset().toISOString(),
    session: s ? await sessionView(s) : null,
  };
}

/** Starts a dig (or resumes the one in progress, which costs nothing) */
export async function startDig(userId: string) {
  const [active] = await db
    .select()
    .from(miningSessions)
    .where(and(eq(miningSessions.userId, userId), eq(miningSessions.status, 'active')));
  if (active) return getMining(userId);
  const perDay = await digsPerDay(userId);
  const key = dayKey(userId);
  const n = await redis.incr(key);
  if (n === 1) await redis.expire(key, 90_000);
  if (n > perDay) {
    await redis.decr(key);
    throw new GameError(429, `Tu as déjà creusé ${perDay} fois aujourd’hui. Reviens demain !`);
  }
  const seed = Math.floor(cryptoRandom() * 2 ** 31);
  try {
    await db
      .insert(miningSessions)
      .values({ userId, seed, layers: generateDig(seed).layers, wall: MINING.wall });
  } catch (e) {
    await redis.decr(key);
    throw e;
  }
  return getMining(userId);
}

async function pay(
  tx: Tx,
  userId: string,
  s: Session,
  indexes: number[],
  gains: Gains,
  newSpecies: number[],
) {
  const dig = generateDig(s.seed);
  for (const n of indexes) {
    const it = dig.items[n]!;
    if (it.kind === 'mineral') {
      const v = MINERAL_BY_KEY[it.id]!.value;
      gains.pokedollars += v;
      await addPokedollars(tx, userId, v);
    } else if (it.kind === 'item') {
      await addFormItem(tx, userId, it.id, 1);
      gains.items.push(it.id);
    } else {
      const speciesId = Number(it.id);
      const shiny = cryptoRandom() < 1 / GACHA.shinyOdds;
      await tx
        .insert(pokemonInstances)
        .values({ userId, speciesId, level: MINING.fossilLevel, stars: 1, isShiny: shiny, xp: 0 });
      const r = await registerCaught(tx, userId, speciesId, shiny);
      gains.fossils.push({ speciesId, shiny, isNew: r.isNewSpecies });
      newSpecies.push(speciesId);
    }
  }
}

/** One blow of the pickaxe or the hammer */
export async function hit(userId: string, sessionId: string, tool: MiningTool, x: number, y: number) {
  const gains: Gains = { pokedollars: 0, fossils: [], items: [] };
  const newSpecies: number[] = [];
  const view = await db.transaction(async (tx) => {
    await lockWallet(tx, userId);
    const [s] = await tx
      .select()
      .from(miningSessions)
      .where(and(eq(miningSessions.id, sessionId), eq(miningSessions.userId, userId)))
      .for('update');
    if (!s) throw new GameError(404, 'Fouille introuvable.');
    if (s.status !== 'active') throw new GameError(400, 'Cette fouille est terminée.');
    const tiles = blowTiles(tool, x, y);
    const layers = [...s.layers];
    if (!tiles.some((t) => layers[t]! > 0)) throw new GameError(400, 'Il n’y a plus de roche ici.');
    for (const t of tiles) if (layers[t]! > 0) layers[t]!--;
    const wall = Math.max(0, s.wall - MINING.tools[tool].cost);
    // Items whose every tile is now dug out
    const dig = generateDig(s.seed);
    const fresh = dig.items
      .map((it, n) => ({ it, n }))
      .filter(({ it, n }) => !s.found.includes(n) && it.cells.every((c) => layers[c] === 0))
      .map(({ n }) => n);
    const found = [...s.found, ...fresh];
    const status = found.length >= dig.items.length ? 'done' : wall <= 0 ? 'collapsed' : 'active';
    const [next] = await tx
      .update(miningSessions)
      .set({ layers, wall, found, status })
      .where(eq(miningSessions.id, s.id))
      .returning();
    await pay(tx, userId, s, fresh, gains, newSpecies);
    return sessionView(next!, gains);
  });
  if (newSpecies.length) gameEvents.emit('progress', { userId, weeklyPoints: 0, newSpecies });
  return view;
}

/** Leaves the wall: what was found is kept */
export async function finishDig(userId: string, sessionId: string) {
  const [s] = await db
    .update(miningSessions)
    .set({ status: 'done' })
    .where(
      and(
        eq(miningSessions.id, sessionId),
        eq(miningSessions.userId, userId),
        eq(miningSessions.status, 'active'),
      ),
    )
    .returning();
  if (!s) throw new GameError(404, 'Fouille introuvable.');
  return sessionView(s);
}
