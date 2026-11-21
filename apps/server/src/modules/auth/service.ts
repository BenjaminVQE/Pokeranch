import { eq } from 'drizzle-orm';
import { BALL_TYPES, STARTING } from '@pokeranch/shared';
import { GameError } from '../../lib/errors';
import { db } from '../../db/client';
import { ballsInventory, gachaPity, users, wallets } from '../../db/schema';

/** Finds or creates a player. New players receive the starting kit in the same transaction. */
export async function upsertUser(discordId: string, pseudo: string, _avatar: string | null = null) {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(users).where(eq(users.discordId, discordId));
    if (existing) {
      // The pseudo is the player's own choice: a login never overwrites it. Profile pictures are not used.
      if (existing.avatar) await tx.update(users).set({ avatar: null }).where(eq(users.id, existing.id));
      return { ...existing, avatar: null, created: false };
    }
    const [user] = await tx
      .insert(users)
      .values({ discordId, pseudo, avatar: null })
      .onConflictDoNothing()
      .returning();
    if (!user) {
      const [again] = await tx.select().from(users).where(eq(users.discordId, discordId));
      return { ...again!, created: false };
    }
    await tx.insert(wallets).values({ userId: user.id, pokedollars: STARTING.pokedollars });
    await tx.insert(gachaPity).values({ userId: user.id });
    await tx
      .insert(ballsInventory)
      .values(BALL_TYPES.map((b) => ({ userId: user.id, ballType: b, quantity: STARTING.balls[b] })));
    return { ...user, created: true };
  });
}

/** Provisional pseudo of a player who signed in with Google or Discord: they pick their own right after */
export const provisionalPseudo = () => `Dresseur${Math.floor(1000 + Math.random() * 9000)}`;

/** The pseudo can only be chosen once, right after the first Google / Discord login: it is not changeable afterwards */
export async function setPseudo(userId: string, pseudo: string) {
  const [u] = await db.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, userId));
  if (!u || !/^Dresseur\d{4}$/i.test(u.pseudo))
    throw new GameError(403, 'Le pseudo ne peut pas être modifié.');
  await db.update(users).set({ pseudo }).where(eq(users.id, userId));
  return { pseudo };
}
