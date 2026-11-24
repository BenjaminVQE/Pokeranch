import { and, eq, sql } from 'drizzle-orm';
import type { BallType } from '@pokeranch/shared';
import type { Tx } from '../db/client';
import { ballsInventory, formItems, wallets } from '../db/schema';
import { GameError } from './errors';

/** Locks the user's wallet row. Every economic operation calls this first: it serialises a user's ops. */
export async function lockWallet(tx: Tx, userId: string) {
  const [w] = await tx.select().from(wallets).where(eq(wallets.userId, userId)).for('update');
  if (!w) throw new GameError(404, 'Portefeuille introuvable.');
  return w;
}

export async function addPokedollars(tx: Tx, userId: string, delta: number) {
  const [w] = await tx
    .update(wallets)
    .set({
      pokedollars: sql`${wallets.pokedollars} + ${delta}`,
      // a credit also feeds the « won since the beginning » counter of the profile (it never goes down)
      ...(delta > 0 ? { pokedollarsEarned: sql`${wallets.pokedollarsEarned} + ${delta}` } : {}),
    })
    .where(and(eq(wallets.userId, userId), sql`${wallets.pokedollars} + ${delta} >= 0`))
    .returning({ pokedollars: wallets.pokedollars });
  if (!w) throw new GameError(400, 'Pas assez de Pokédollars.');
  return w.pokedollars;
}

export async function addBaies(tx: Tx, userId: string, delta: number) {
  const [w] = await tx
    .update(wallets)
    .set({ baies: sql`${wallets.baies} + ${delta}` })
    .where(and(eq(wallets.userId, userId), sql`${wallets.baies} + ${delta} >= 0`))
    .returning({ baies: wallets.baies });
  if (!w) throw new GameError(400, 'Pas assez de Baies.');
  return w.baies;
}

export async function addBalls(tx: Tx, userId: string, ball: BallType, delta: number) {
  if (delta > 0) {
    await tx
      .insert(ballsInventory)
      .values({ userId, ballType: ball, quantity: delta })
      .onConflictDoUpdate({
        target: [ballsInventory.userId, ballsInventory.ballType],
        set: { quantity: sql`${ballsInventory.quantity} + ${delta}` },
      });
    return;
  }
  const [row] = await tx
    .update(ballsInventory)
    .set({ quantity: sql`${ballsInventory.quantity} + ${delta}` })
    .where(
      and(
        eq(ballsInventory.userId, userId),
        eq(ballsInventory.ballType, ball),
        sql`${ballsInventory.quantity} + ${delta} >= 0`,
      ),
    )
    .returning();
  if (!row) throw new GameError(400, 'Pas assez de Balls.');
}

/** Gives (or takes, never below zero) form items: Plates, Orbs, Mega Stones… */
export async function addFormItem(tx: Tx, userId: string, item: string, delta: number) {
  if (delta > 0) {
    await tx
      .insert(formItems)
      .values({ userId, item, quantity: delta })
      .onConflictDoUpdate({
        target: [formItems.userId, formItems.item],
        set: { quantity: sql`${formItems.quantity} + ${delta}` },
      });
    return;
  }
  const [row] = await tx
    .update(formItems)
    .set({ quantity: sql`${formItems.quantity} + ${delta}` })
    .where(
      and(eq(formItems.userId, userId), eq(formItems.item, item), sql`${formItems.quantity} + ${delta} >= 0`),
    )
    .returning();
  if (!row) throw new GameError(400, 'Tu n’as pas cet objet.');
}
