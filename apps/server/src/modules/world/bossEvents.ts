import { and, desc, eq, gt, gte, inArray, lte, sql } from 'drizzle-orm';
import { FORM_ITEMS, REALMS, WORLD, bossMaxHp, terrainAt, type BallType } from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import {
  bossDamage,
  bossEvents,
  cities,
  guildMembers,
  pveProgress,
  users,
  worldReports,
} from '../../db/schema';
import { addBalls, addBaies, addFormItem, addPokedollars } from '../../lib/economy';
import { cryptoRandom } from '../../lib/rng';
import { getIo } from '../chat/service';

const MIN = 60_000;
const HOUR = 3_600_000;

/** Among these players, those who unlocked the World mode (a city alone is not enough: nothing is sent to the others) */
async function withWorldAccess(userIds: string[]) {
  if (!userIds.length) return [];
  const rows = await db
    .select({ id: pveProgress.userId })
    .from(pveProgress)
    .where(and(inArray(pveProgress.userId, userIds), gte(pveProgress.gymBadges, WORLD.unlock.badges)));
  return rows.map((r) => r.id);
}

/** The boss that is on a kingdom's map now, if any (each kingdom has its own) */
export async function activeBoss(now = new Date(), realm = 0) {
  const [b] = await db
    .select()
    .from(bossEvents)
    .where(and(eq(bossEvents.status, 'active'), eq(bossEvents.realm, realm), gt(bossEvents.endsAt, now)))
    .limit(1);
  return b ?? null;
}

/** Hours between a boss leaving and the next one: set by the previous boss's seed, so it is the same wherever it is computed */
const gapMs = (seed: number) => {
  const [lo, hi] = WORLD.bosses.gapHours;
  return (lo + ((Math.abs(seed) % 1000) / 1000) * (hi - lo)) * HOUR;
};

/** A free land tile in the middle of the map, away from every city */
async function pickSpot(rng: () => number, realm: number) {
  const cs = await db.select({ x: cities.x, y: cities.y }).from(cities).where(eq(cities.realm, realm));
  const lo = Math.round(WORLD.size * 0.2);
  const span = WORLD.size - 2 * lo;
  for (let i = 0; i < 800; i++) {
    const x = lo + Math.floor(rng() * span);
    const y = lo + Math.floor(rng() * span);
    const t = terrainAt(x, y, realm);
    if (t === 'water' || t === 'rock') continue;
    if (cs.some((c) => Math.hypot(c.x - x, c.y - y) < WORLD.bosses.minCityDistance)) continue;
    return { x, y };
  }
  return null;
}

/** Makes a boss appear now (the server's world loop calls it when it is time; tests call it directly) */
export async function spawnBoss(now = new Date(), rng: () => number = Math.random, realm = 0) {
  const spot = await pickSpot(rng, realm);
  if (!spot) return null;
  const seed = Math.floor(rng() * 2 ** 31);
  const max = bossMaxHp(seed);
  const [b] = await db
    .insert(bossEvents)
    .values({
      ...spot,
      realm,
      seed,
      hp: max,
      maxHp: max,
      startsAt: now,
      endsAt: new Date(now.getTime() + WORLD.bosses.durationMinutes * MIN),
    })
    .returning();
  // Everybody who lives in that kingdom hears about it (the client shows the pop-up to those who have the World mode)
  const io = getIo();
  if (io) {
    const dwellers = (
      await db.select({ userId: cities.userId }).from(cities).where(eq(cities.realm, realm))
    ).map((d) => d.userId);
    const allowed = await withWorldAccess(dwellers);
    const payload = {
      realm,
      id: b!.id,
      x: b!.x,
      y: b!.y,
      endsAt: b!.endsAt.toISOString(),
      hp: b!.hp,
      maxHp: b!.maxHp,
    };
    for (const id of allowed) io.to(`user:${id}`).emit('world:boss', payload);
  }
  return b!;
}

let lastTick = 0;
/**
 * Called by the world loop: closes the bosses that stayed too long and, when it is time, sends a new one. The first
 * boss of a map comes right away; the next ones a few hours after the previous one left.
 */
export async function tickBossEvents(now = new Date(), force = false) {
  if (!force && now.getTime() - lastTick < 15_000) return;
  lastTick = now.getTime();
  const gone = await db
    .update(bossEvents)
    .set({ status: 'expired' })
    .where(and(eq(bossEvents.status, 'active'), lte(bossEvents.endsAt, now)))
    .returning({ id: bossEvents.id });
  // The boss left unbeaten: those who hit it still get a share of the participation reward
  for (const g of gone) await db.transaction((tx) => payConsolation(tx, g.id));
  for (const r of REALMS) {
    if (await activeBoss(now, r.id)) continue;
    // A kingdom nobody lives in gets no boss (the first one always has its map)
    if (r.id > 0) {
      const [c] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(cities)
        .where(eq(cities.realm, r.id));
      if (!c!.n) continue;
    }
    const [last] = await db
      .select()
      .from(bossEvents)
      .where(eq(bossEvents.realm, r.id))
      .orderBy(desc(bossEvents.endsAt))
      .limit(1);
    if (last && now.getTime() < last.endsAt.getTime() + gapMs(last.seed)) continue;
    await spawnBoss(now, Math.random, r.id);
  }
}

/** Test helper: lets the next tick run without waiting */
export const resetBossTick = () => {
  lastTick = 0;
};

// ---- Damage, rewards -------------------------------------------------------------------------------------------------

type Pay = { pokedollars: number; baies: number; balls: Partial<Record<BallType, number>> };

async function pay(tx: Tx, userId: string, p: Pay) {
  if (p.pokedollars) await addPokedollars(tx, userId, p.pokedollars);
  if (p.baies) await addBaies(tx, userId, p.baies);
  for (const [b, n] of Object.entries(p.balls)) if (n) await addBalls(tx, userId, b as BallType, n);
}

/** The form item a player finds when the boss falls, if they do: the better their rank, the better the chance */
export function rollFormItem(rank: number, roll: () => number = cryptoRandom): string | null {
  const { base, top } = WORLD.bosses.formItem;
  if (roll() >= (top[rank] ?? base)) return null;
  const total = FORM_ITEMS.reduce((s, i) => s + i.weight, 0);
  let pick = roll() * total;
  for (const i of FORM_ITEMS) {
    pick -= i.weight;
    if (pick < 0) return i.slug;
  }
  return FORM_ITEMS[FORM_ITEMS.length - 1]!.slug;
}

/** What one player can deal to a boss at most */
export const bossCap = (maxHp: number) => Math.floor(maxHp * WORLD.bosses.maxShare);

const contributors = (tx: Tx, eventId: string) =>
  tx
    .select({ userId: bossDamage.userId, damage: bossDamage.damage })
    .from(bossDamage)
    .where(eq(bossDamage.eventId, eventId))
    .orderBy(desc(bossDamage.damage));

/**
 * Takes `perUser` damage off the boss. When its health reaches 0 it falls: everyone who hit it gets the participation
 * reward and the kill pool is shared by the share of the damage dealt (the rare Balls go to the best first). Returns the
 * state afterwards and the players to tell.
 */
export async function applyBossDamage(tx: Tx, eventId: string, perUser: Map<string, number>, t: Date) {
  const [boss] = await tx.select().from(bossEvents).where(eq(bossEvents.id, eventId)).for('update');
  if (!boss || boss.status !== 'active' || boss.endsAt.getTime() <= t.getTime())
    return { ok: false as const, defeated: false, hp: 0, maxHp: 0, notify: [] as string[] };
  let total = 0;
  const cap = bossCap(boss.maxHp);
  for (const [userId, dmg] of perUser) {
    // One player cannot take more than their share of the pool: the boss needs several of them
    const [prev] = await tx
      .select({ damage: bossDamage.damage })
      .from(bossDamage)
      .where(and(eq(bossDamage.eventId, eventId), eq(bossDamage.userId, userId)));
    const d = Math.min(Math.max(0, Math.floor(dmg)), Math.max(0, cap - (prev?.damage ?? 0)));
    if (!d) continue;
    total += d;
    await tx
      .insert(bossDamage)
      .values({ eventId, userId, damage: d, attacks: 1 })
      .onConflictDoUpdate({
        target: [bossDamage.eventId, bossDamage.userId],
        set: { damage: sql`${bossDamage.damage} + ${d}`, attacks: sql`${bossDamage.attacks} + 1` },
      });
  }
  const hp = Math.max(0, boss.hp - total);
  if (hp > 0) {
    await tx.update(bossEvents).set({ hp }).where(eq(bossEvents.id, eventId));
    return { ok: true as const, defeated: false, hp, maxHp: boss.maxHp, notify: [] as string[] };
  }
  await tx.update(bossEvents).set({ hp: 0, status: 'defeated', endsAt: t }).where(eq(bossEvents.id, eventId));
  const list = await contributors(tx, eventId);
  const sum = list.reduce((s2, c) => s2 + c.damage, 0) || 1;
  const kill = WORLD.bosses.kill;
  const gains = new Map<string, Pay>(
    list.map((c) => [
      c.userId,
      {
        pokedollars: WORLD.bosses.participation.pokedollars + Math.floor((kill.pokedollars * c.damage) / sum),
        baies: WORLD.bosses.participation.baies + Math.floor((kill.baies * c.damage) / sum),
        balls: { ...WORLD.bosses.participation.balls },
      },
    ]),
  );
  let i = 0;
  for (const [ball, n] of Object.entries(kill.balls))
    for (let k = 0; k < (n ?? 0); k++) {
      const g = gains.get(list[i++ % list.length]!.userId)!;
      g.balls[ball as BallType] = (g.balls[ball as BallType] ?? 0) + 1;
    }
  for (const c of list) {
    const g = gains.get(c.userId)!;
    await pay(tx, c.userId, g);
    // A Plate, an Orb or a Mega Stone: they only come from here
    const formItem = rollFormItem(list.indexOf(c));
    if (formItem) await addFormItem(tx, c.userId, formItem, 1);
    await tx.insert(worldReports).values({
      userId: c.userId,
      kind: 'boss',
      data: {
        defeated: true,
        damage: c.damage,
        share: Math.round((c.damage / sum) * 100),
        rank: list.indexOf(c) + 1,
        of: list.length,
        ...g,
        ...(formItem ? { formItem } : {}),
      },
    });
  }
  return { ok: true as const, defeated: true, hp: 0, maxHp: boss.maxHp, notify: list.map((c) => c.userId) };
}

async function payConsolation(tx: Tx, eventId: string) {
  const list = await contributors(tx, eventId);
  if (!list.length) return;
  const f = WORLD.bosses.consolation;
  const part = WORLD.bosses.participation;
  const g: Pay = {
    pokedollars: Math.floor(part.pokedollars * f),
    baies: Math.floor(part.baies * f),
    balls: Object.fromEntries(
      Object.entries(part.balls)
        .map(([b, n]) => [b, Math.floor((n ?? 0) * f)])
        .filter(([, n]) => (n as number) > 0),
    ) as Pay['balls'],
  };
  for (const c of list) {
    await pay(tx, c.userId, g);
    await tx
      .insert(worldReports)
      .values({ userId: c.userId, kind: 'boss', data: { defeated: false, damage: c.damage, ...g } });
  }
}

/**
 * When the next boss will appear (±15 s: the world loop checks every 15 s): the gap after the last one is set by its seed.
 * Returns null while a boss is on the map (the next one depends on when this one leaves or falls).
 */
export async function nextBossAt(now = new Date(), realm = 0): Promise<Date | null> {
  if (await activeBoss(now, realm)) return null;
  const [last] = await db
    .select()
    .from(bossEvents)
    .where(eq(bossEvents.realm, realm))
    .orderBy(desc(bossEvents.endsAt))
    .limit(1);
  if (!last) return now;
  return new Date(Math.max(now.getTime(), last.endsAt.getTime() + gapMs(last.seed)));
}

/** What the player sees of the boss: where, how much health, who hit it, their own part, and the rewards */
export async function bossView(userId: string) {
  const [home] = await db.select({ realm: cities.realm }).from(cities).where(eq(cities.userId, userId));
  const realm = home?.realm ?? 0;
  const b = await activeBoss(new Date(), realm);
  const schedule = { gapHours: WORLD.bosses.gapHours, durationMinutes: WORLD.bosses.durationMinutes };
  if (!b)
    return { boss: null, nextAt: (await nextBossAt(new Date(), realm))!.toISOString(), schedule, realm };
  const top = await db
    .select({ pseudo: users.pseudo, damage: bossDamage.damage, userId: bossDamage.userId })
    .from(bossDamage)
    .innerJoin(users, eq(users.id, bossDamage.userId))
    .where(eq(bossDamage.eventId, b.id))
    .orderBy(desc(bossDamage.damage))
    .limit(5);
  const [mine] = await db
    .select()
    .from(bossDamage)
    .where(and(eq(bossDamage.eventId, b.id), eq(bossDamage.userId, userId)));
  return {
    nextAt: null as string | null,
    schedule,
    realm,
    boss: {
      id: b.id,
      x: b.x,
      y: b.y,
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
      hp: b.hp,
      maxHp: b.maxHp,
      top: top.map((t) => ({ pseudo: t.pseudo, damage: t.damage, mine: t.userId === userId })),
      mine: { damage: mine?.damage ?? 0, attacks: mine?.attacks ?? 0, cap: bossCap(b.maxHp) },
      rewards: {
        participation: WORLD.bosses.participation,
        kill: WORLD.bosses.kill,
        consolation: WORLD.bosses.consolation,
      },
    },
  };
}

/** A player calls their guild for help against the boss: a notice to every guildmate (once a minute per player) */
export async function callGuildForBoss(userId: string) {
  const [home] = await db.select({ realm: cities.realm }).from(cities).where(eq(cities.userId, userId));
  const b = await activeBoss(new Date(), home?.realm ?? 0);
  if (!b) return { sent: 0 };
  const [me] = await db
    .select({ guildId: guildMembers.guildId, pseudo: users.pseudo })
    .from(guildMembers)
    .innerJoin(users, eq(users.id, guildMembers.userId))
    .where(eq(guildMembers.userId, userId));
  if (!me) return { sent: 0 };
  // Only the guildmates who live in the same kingdom can come
  const mates = await db
    .select({ userId: guildMembers.userId })
    .from(guildMembers)
    .innerJoin(cities, eq(cities.userId, guildMembers.userId))
    .where(and(eq(guildMembers.guildId, me.guildId), eq(cities.realm, b.realm)));
  const io = getIo();
  let sent = 0;
  const allowed = new Set(await withWorldAccess(mates.map((m) => m.userId)));
  for (const m of mates) {
    if (m.userId === userId || !allowed.has(m.userId)) continue;
    io?.to(`user:${m.userId}`).emit('world:boss-call', {
      from: me.pseudo,
      id: b.id,
      x: b.x,
      y: b.y,
      endsAt: b.endsAt.toISOString(),
      hp: b.hp,
      maxHp: b.maxHp,
    });
    sent++;
  }
  return { sent };
}
