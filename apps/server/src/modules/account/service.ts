import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { chatMessages, guildMembers, users } from '../../db/schema';
import { GameError } from '../../lib/errors';
import { redis } from '../../lib/redis';
import { leave } from '../guild/service';

/** Removes the player from every leaderboard (permanent ones and every weekly one that still exists) */
async function removeFromLeaderboards(userId: string) {
  let cursor = '0';
  do {
    const [next, keys] = await redis.scan(cursor, 'MATCH', 'lb:*', 'COUNT', 200);
    cursor = next;
    for (const k of keys) if (!k.startsWith('lb:announced:')) await redis.zrem(k, userId);
  } while (cursor !== '0');
}

/**
 * Deletes the account for good: everything the player owns goes with it (collection, Ranch, progress…
 * all rows cascade from the user), their chat messages are erased and they leave their guild.
 * A leader whose guild still has other members must hand it over first.
 */
export async function deleteAccount(userId: string) {
  const [u] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId));
  if (!u) throw new GameError(404, 'Compte introuvable.');
  const [m] = await db.select().from(guildMembers).where(eq(guildMembers.userId, userId));
  if (m?.role === 'leader') {
    const others = await db
      .select({ id: guildMembers.userId })
      .from(guildMembers)
      .where(eq(guildMembers.guildId, m.guildId));
    if (others.length > 1)
      throw new GameError(
        400,
        'Tu diriges une guilde qui a d’autres membres : passe d’abord la main à un officier (onglet Guilde).',
      );
  }
  if (m) await leave(userId); // a lone leader closes the guild
  await db.transaction(async (tx) => {
    await tx.delete(chatMessages).where(eq(chatMessages.userId, userId));
    await tx.delete(users).where(eq(users.id, userId));
  });
  await removeFromLeaderboards(userId);
}
