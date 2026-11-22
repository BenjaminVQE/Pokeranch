import { desc, eq, and, sql } from 'drizzle-orm';
import { FORM_ITEMS, RAID, type BattleMon } from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import { raidProgress, users } from '../../db/schema';
import { addBalls, addFormItem, addPokedollars } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { gameEvents } from '../../lib/events';
import { cryptoRandom } from '../../lib/rng';
import { fight } from '../pve/service';
import { parisDay } from '../mining/service';

/** The Ultra-Chimère of a given Paris day: one after the other */
export function raidBeastOf(day: string): number {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  return RAID.beasts[((n % RAID.beasts.length) + RAID.beasts.length) % RAID.beasts.length]!;
}

export const raidBoss = (day: string): BattleMon => ({
  speciesId: raidBeastOf(day),
  level: RAID.boss.level,
  stars: RAID.boss.stars,
  boost: RAID.boss.boost,
  hpBoost: RAID.boss.hpBoost,
});

/** Highest tier reached by `pct` % of the boss's HP removed */
export function raidTier(pct: number): number {
  let t = 0;
  RAID.tiers.forEach((x, i) => {
    if (pct >= x.pct) t = i;
  });
  return t;
}

/** The form item of a drop: picked by weight */
export function pickFormItem(roll: () => number = cryptoRandom): string {
  const total = FORM_ITEMS.reduce((s, i) => s + i.weight, 0);
  let pick = roll() * total;
  for (const i of FORM_ITEMS) {
    pick -= i.weight;
    if (pick < 0) return i.slug;
  }
  return FORM_ITEMS[FORM_ITEMS.length - 1]!.slug;
}

/** Does this attempt drop a form item? Sure drop once the guarantee counter is full. Returns the new counter too. */
export function rollRaidDrop(
  tier: number,
  pity: number,
  roll: () => number = cryptoRandom,
): { item: string | null; pity: number } {
  const chance = RAID.tiers[tier]!.drop;
  if (!chance) return { item: null, pity };
  const next = pity + 1;
  if (next >= RAID.pity || roll() < chance) return { item: pickFormItem(roll), pity: 0 };
  return { item: null, pity: next };
}

async function ensureRow(tx: Tx | typeof db, userId: string, day: string) {
  await tx.insert(raidProgress).values({ userId, day }).onConflictDoNothing();
  // A new day: the daily counters start again
  await tx
    .update(raidProgress)
    .set({ day, attempts: 0, bestDamage: 0 })
    .where(and(eq(raidProgress.userId, userId), sql`${raidProgress.day} <> ${day}`));
  const [p] = await tx.select().from(raidProgress).where(eq(raidProgress.userId, userId));
  return p!;
}

export async function getRaidState(userId: string) {
  const day = parisDay(new Date());
  const p = await ensureRow(db, userId, day);
  const board = await db
    .select({ userId: raidProgress.userId, pseudo: users.pseudo, damage: raidProgress.bestDamage })
    .from(raidProgress)
    .innerJoin(users, eq(users.id, raidProgress.userId))
    .where(and(eq(raidProgress.day, day), sql`${raidProgress.bestDamage} > 0`))
    .orderBy(desc(raidProgress.bestDamage))
    .limit(10);
  const [{ better } = { better: 0 }] = await db
    .select({ better: sql<number>`count(*)::int` })
    .from(raidProgress)
    .where(and(eq(raidProgress.day, day), sql`${raidProgress.bestDamage} > ${p.bestDamage}`));
  return {
    day,
    boss: raidBoss(day),
    attemptsLeft: Math.max(0, RAID.attemptsPerDay - p.attempts),
    attemptsPerDay: RAID.attemptsPerDay,
    bestDamage: p.bestDamage,
    recordDamage: p.recordDamage,
    rank: p.bestDamage > 0 ? better + 1 : null,
    pity: p.pity,
    pityMax: RAID.pity,
    drops: p.drops,
    tiers: RAID.tiers.map((t) => ({
      pct: t.pct,
      label: t.label,
      pokedollars: t.pokedollars,
      balls: t.balls,
      drop: t.drop,
    })),
    board: board.map((b, i) => ({
      rank: i + 1,
      pseudo: b.pseudo,
      damage: b.damage,
      me: b.userId === userId,
    })),
  };
}

export async function fightRaid(userId: string, key: string) {
  const day = parisDay(new Date());
  const boss = raidBoss(day);
  const r = await fight(userId, key, async () => ({
    mode: 'raid' as const,
    ref: day,
    enemy: [boss],
    trainer: false,
    onWin: async () => ({}),
    // Every attempt pays, victory or not: the damage is what counts
    onDone: async (tx, result) => {
      const p = await ensureRow(tx, userId, day);
      if (p.attempts >= RAID.attemptsPerDay)
        throw new GameError(429, 'Plus de tentative de Raid aujourd’hui : la faille se rouvre demain !');
      const max = result.hp[1]!.max.reduce((a, b) => a + b, 0);
      const damage = Math.max(0, max - result.hp[1]!.left.reduce((a, b) => a + b, 0));
      const pct = (damage / max) * 100;
      const tier = raidTier(pct);
      const t = RAID.tiers[tier]!;
      await addPokedollars(tx, userId, t.pokedollars);
      for (const [b, n] of Object.entries(t.balls)) if (n) await addBalls(tx, userId, b as never, n);
      const drop = rollRaidDrop(tier, p.pity);
      if (drop.item) await addFormItem(tx, userId, drop.item, 1);
      await tx
        .update(raidProgress)
        .set({
          attempts: p.attempts + 1,
          bestDamage: Math.max(p.bestDamage, damage),
          recordDamage: Math.max(p.recordDamage, damage),
          pity: drop.pity,
          totalAttempts: p.totalAttempts + 1,
          drops: p.drops + (drop.item ? 1 : 0),
        })
        .where(eq(raidProgress.userId, userId));
      return {
        raid: {
          damage,
          maxHp: max,
          pct: Math.round(pct * 10) / 10,
          tier,
          tierLabel: t.label,
          record: damage > p.recordDamage,
          attemptsLeft: RAID.attemptsPerDay - p.attempts - 1,
          formItem: drop.item,
        },
        pokedollars: t.pokedollars,
        balls: t.balls,
      };
    },
  }));
  if (!r.replayed) {
    const tier = (r.rewards as { raid?: { tier: number } }).raid?.tier ?? 0;
    gameEvents.emit('progress', { userId, weeklyPoints: RAID.weeklyPoints[tier] ?? 0, newSpecies: [] });
  }
  return r;
}
