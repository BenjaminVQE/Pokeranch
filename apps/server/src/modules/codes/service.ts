import { randomInt } from 'node:crypto';
import { desc, eq, sql } from 'drizzle-orm';
import { BALL_TYPES, GIFT_CODE, type BallType } from '@pokeranch/shared';
import { db } from '../../db/client';
import { giftCodeRedemptions, giftCodes, users } from '../../db/schema';
import { addBaies, addBalls, addPokedollars, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { withIdempotency } from '../../lib/idempotency';
import { redis } from '../../lib/redis';

export interface GiftRewards {
  pokedollars: number;
  baies: number;
  balls: Record<string, number>;
}

/** Same message for "no such code", "expired" and "switched off", so codes cannot be probed */
const NOT_VALID = 'Ce code n’existe pas ou n’est plus valable.';

const normalize = (code: string) => code.trim().toUpperCase().replace(/\s+/g, '');

// ---- Players: redeem ------------------------------------------------------------------------------------------------
export async function redeemCode(userId: string, raw: string, key: string) {
  const code = normalize(raw);
  const wrongKey = `codewrong:${userId}`;
  if (Number((await redis.get(wrongKey)) ?? 0) >= GIFT_CODE.wrongAttemptsPerHour)
    throw new GameError(429, 'Trop d’essais. Réessaie dans une heure.');
  try {
    return await withIdempotency(userId, key, async (tx) => {
      await lockWallet(tx, userId);
      const [row] = await tx.select().from(giftCodes).where(eq(giftCodes.code, code)).for('update');
      if (!row || !row.active || (row.expiresAt && row.expiresAt.getTime() <= Date.now()))
        throw new GameError(404, NOT_VALID);
      const inserted = await tx
        .insert(giftCodeRedemptions)
        .values({ codeId: row.id, userId })
        .onConflictDoNothing()
        .returning({ id: giftCodeRedemptions.codeId });
      if (!inserted.length) throw new GameError(409, 'Tu as déjà utilisé ce code.');
      const r = row.rewards;
      if (r.pokedollars) await addPokedollars(tx, userId, r.pokedollars);
      if (r.baies) await addBaies(tx, userId, r.baies);
      for (const b of BALL_TYPES) if (r.balls[b]) await addBalls(tx, userId, b as BallType, r.balls[b]!);
      return { ok: true as const, label: row.label, rewards: r };
    });
  } catch (e) {
    if (e instanceof GameError && e.status === 404) {
      const n = await redis.incr(wrongKey);
      if (n === 1) await redis.expire(wrongKey, 3600);
    }
    throw e;
  }
}

// ---- Admin ----------------------------------------------------------------------------------------------------------
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I to read them out loud
export const generateCode = () => {
  const part = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `PKR-${part()}-${part()}`;
};

export async function createCode(
  adminId: string,
  input: { code?: string; label: string; rewards: GiftRewards; expiresInHours: number | null },
) {
  const clean: GiftRewards = {
    pokedollars: input.rewards.pokedollars,
    baies: input.rewards.baies,
    balls: Object.fromEntries(Object.entries(input.rewards.balls).filter(([, n]) => n > 0)),
  };
  const expiresAt = input.expiresInHours ? new Date(Date.now() + input.expiresInHours * 3_600_000) : null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = input.code ?? generateCode();
    const [row] = await db
      .insert(giftCodes)
      .values({ code, label: input.label, rewards: clean, expiresAt, createdBy: adminId })
      .onConflictDoNothing()
      .returning();
    if (row) return row;
    if (input.code) throw new GameError(409, 'Ce code existe déjà.');
  }
  throw new GameError(500, 'Impossible de générer un code, réessaie.');
}

export async function listCodes() {
  const rows = await db
    .select({
      id: giftCodes.id,
      code: giftCodes.code,
      label: giftCodes.label,
      rewards: giftCodes.rewards,
      expiresAt: giftCodes.expiresAt,
      active: giftCodes.active,
      createdAt: giftCodes.createdAt,
      uses: sql<number>`(select count(*)::int from gift_code_redemptions r where r.code_id = ${giftCodes.id})`,
    })
    .from(giftCodes)
    .orderBy(desc(giftCodes.createdAt))
    .limit(200);
  return rows;
}

export async function setCodeActive(id: string, active: boolean) {
  const [row] = await db
    .update(giftCodes)
    .set({ active })
    .where(eq(giftCodes.id, id))
    .returning({ id: giftCodes.id });
  if (!row) throw new GameError(404, 'Code introuvable.');
}

export async function deleteCode(id: string) {
  const [row] = await db.delete(giftCodes).where(eq(giftCodes.id, id)).returning({ id: giftCodes.id });
  if (!row) throw new GameError(404, 'Code introuvable.');
}

/** Who used a code, newest first */
export async function codeUsers(id: string) {
  return db
    .select({ pseudo: users.pseudo, redeemedAt: giftCodeRedemptions.redeemedAt })
    .from(giftCodeRedemptions)
    .innerJoin(users, eq(users.id, giftCodeRedemptions.userId))
    .where(eq(giftCodeRedemptions.codeId, id))
    .orderBy(desc(giftCodeRedemptions.redeemedAt))
    .limit(200);
}
