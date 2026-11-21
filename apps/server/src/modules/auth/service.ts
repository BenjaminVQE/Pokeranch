import { eq } from 'drizzle-orm';
import { BALL_TYPES, STARTING } from '@pokeranch/shared';
import { db } from '../../db/client';
import { ballsInventory, gachaPity, users, wallets } from '../../db/schema';

/** Finds or creates a player. New players receive the starting kit in the same transaction. */
export async function upsertUser(discordId: string, pseudo: string, avatar: string | null) {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(users).where(eq(users.discordId, discordId));
    if (existing) {
      await tx.update(users).set({ pseudo, avatar }).where(eq(users.id, existing.id));
      return { ...existing, pseudo, avatar, created: false };
    }
    const [user] = await tx
      .insert(users)
      .values({ discordId, pseudo, avatar })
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
