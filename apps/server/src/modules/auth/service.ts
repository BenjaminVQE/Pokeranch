import { eq } from 'drizzle-orm';
import { BALL_TYPES, STARTING, isReservedPseudo } from '@pokeranch/shared';
import { GameError } from '../../lib/errors';
import { isAdmin } from '../admin/access';
import { db } from '../../db/client';
import { authLinks, ballsInventory, gachaPity, users, wallets } from '../../db/schema';

/** Finds or creates a player. New players receive the starting kit in the same transaction. */
export async function upsertUser(discordId: string, pseudo: string, _avatar: string | null = null) {
  return db.transaction(async (tx) => {
    let [existing] = await tx.select().from(users).where(eq(users.discordId, discordId));
    if (!existing) {
      // An identity the player linked to an account they already had signs in to that account
      const [link] = await tx.select().from(authLinks).where(eq(authLinks.identity, discordId));
      if (link) [existing] = await tx.select().from(users).where(eq(users.id, link.userId));
    }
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
  if (isReservedPseudo(pseudo) && !(await isAdmin(userId)))
    throw new GameError(400, 'Ce pseudo est réservé : choisis-en un autre.');
  const [u] = await db.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, userId));
  if (!u || !/^Dresseur\d{4}$/i.test(u.pseudo))
    throw new GameError(403, 'Le pseudo ne peut pas être modifié.');
  await db.update(users).set({ pseudo }).where(eq(users.id, userId));
  return { pseudo };
}

/** Whether the player can sign in with Discord: the account was created with it, or they linked it since */
export async function discordLinked(userId: string) {
  const [u] = await db.select({ login: users.discordId }).from(users).where(eq(users.id, userId));
  if (/^\d{15,25}$/.test(u?.login ?? '')) return true;
  const [link] = await db
    .select({ id: authLinks.userId })
    .from(authLinks)
    .where(eq(authLinks.userId, userId));
  return Boolean(link);
}

/** Links a Discord identity to the player's account. A Discord account that already is a player of its own is refused. */
export async function linkDiscord(userId: string, identity: string) {
  const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.discordId, identity));
  const [linked] = await db
    .select({ id: authLinks.userId })
    .from(authLinks)
    .where(eq(authLinks.identity, identity));
  if ((owner && owner.id !== userId) || (linked && linked.id !== userId))
    throw new GameError(409, 'Ce compte est déjà utilisé par un autre joueur.');
  if (owner || linked) return; // already this player's
  if (await discordLinked(userId)) throw new GameError(409, 'Un compte Discord est déjà associé.');
  await db.insert(authLinks).values({ userId, provider: 'discord', identity });
}
