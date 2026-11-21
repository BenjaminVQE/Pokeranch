import { and, eq, gt, isNull } from 'drizzle-orm';
import { PASSWORD_RESET, RATE_LIMITS, isReservedPseudo } from '@pokeranch/shared';
import { randomUUID } from 'node:crypto';
import { env } from '../../env';
import { db } from '../../db/client';
import { authCredentials, passwordResets, users } from '../../db/schema';
import { GameError } from '../../lib/errors';
import { sendMail } from '../../lib/mailer';
import { redis } from '../../lib/redis';
import { destroyUserSessions } from '../../lib/session';
import { DUMMY_HASH, hashPassword, hashToken, newResetToken, verifyPassword } from './password';
import { upsertUser } from './service';

const BAD_LOGIN = 'E-mail ou mot de passe incorrect.';

/** Creates a player with an e-mail and a password (the starter kit comes with the account like for any player) */
export async function registerWithEmail(email: string, password: string, pseudo: string) {
  if (isReservedPseudo(pseudo)) throw new GameError(400, 'Ce pseudo est réservé : choisis-en un autre.');
  const [taken] = await db
    .select({ id: authCredentials.userId })
    .from(authCredentials)
    .where(eq(authCredentials.email, email));
  if (taken) throw new GameError(409, 'Un compte existe déjà avec cette adresse e-mail.');
  const hash = await hashPassword(password);
  const user = await upsertUser(`local:${randomUUID()}`, pseudo, null);
  try {
    await db.insert(authCredentials).values({ userId: user.id, email, passwordHash: hash });
  } catch {
    // Two sign-ups with the same address at once: the unique index decides
    await db.delete(users).where(eq(users.id, user.id));
    throw new GameError(409, 'Un compte existe déjà avec cette adresse e-mail.');
  }
  return user;
}

/** Checks an e-mail + password. After too many failures the account is paused for a while. */
export async function loginWithEmail(email: string, password: string) {
  const failKey = `loginfail:${email}`;
  const failures = Number((await redis.get(failKey)) ?? 0);
  if (failures >= RATE_LIMITS.loginFailures)
    throw new GameError(
      429,
      'Trop d’essais. Réessaie dans quelques minutes, ou utilise « Mot de passe oublié ».',
    );
  const [cred] = await db.select().from(authCredentials).where(eq(authCredentials.email, email));
  const ok = await verifyPassword(password, cred?.passwordHash ?? DUMMY_HASH);
  if (!cred || !ok) {
    await redis.incr(failKey);
    await redis.expire(failKey, 15 * 60);
    throw new GameError(401, BAD_LOGIN);
  }
  await redis.del(failKey);
  return cred.userId;
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * Sends a recovery link. Always looks like a success to the caller, whether or not the address has an account, so
 * the form cannot be used to find out who plays.
 */
export async function requestPasswordReset(email: string) {
  const sentKey = `resetmail:${email}`;
  const sent = await redis.incr(sentKey);
  if (sent === 1) await redis.expire(sentKey, 3600);
  if (sent > RATE_LIMITS.resetMailsPerHour) return;
  const [cred] = await db.select().from(authCredentials).where(eq(authCredentials.email, email));
  if (!cred) return;
  const [user] = await db.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, cred.userId));
  const token = newResetToken();
  const expiresAt = new Date(Date.now() + PASSWORD_RESET.ttlMinutes * 60_000);
  await db.transaction(async (tx) => {
    // Only the latest link works
    await tx
      .update(passwordResets)
      .set({ usedAt: new Date() })
      .where(and(eq(passwordResets.userId, cred.userId), isNull(passwordResets.usedAt)));
    await tx.insert(passwordResets).values({ userId: cred.userId, tokenHash: hashToken(token), expiresAt });
  });
  const link = `${env.PUBLIC_URL}/?reset=${token}`;
  const pseudo = user?.pseudo ?? 'dresseur';
  await sendMail({
    to: email,
    subject: 'PokéRanch : réinitialise ton mot de passe',
    text: `Bonjour ${pseudo},\n\nTu as demandé à changer ton mot de passe PokéRanch. Ouvre ce lien (valable ${PASSWORD_RESET.ttlMinutes} minutes, utilisable une seule fois) :\n\n${link}\n\nSi tu n'es pas à l'origine de cette demande, ignore simplement ce message : ton mot de passe ne change pas.`,
    html: `<p>Bonjour ${esc(pseudo)},</p><p>Tu as demandé à changer ton mot de passe PokéRanch. Clique sur le bouton (valable ${PASSWORD_RESET.ttlMinutes} minutes, utilisable une seule fois) :</p><p><a href="${link}" style="background:#dc2626;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Choisir un nouveau mot de passe</a></p><p>Ou copie ce lien : <br>${link}</p><p style="color:#64748b">Si tu n'es pas à l'origine de cette demande, ignore simplement ce message : ton mot de passe ne change pas.</p>`,
  });
}

/** Uses a recovery link to set a new password. The link is spent and every open session is signed out. */
export async function resetPassword(token: string, password: string) {
  const hash = await hashPassword(password);
  const userId = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(passwordResets)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(passwordResets.tokenHash, hashToken(token)),
          isNull(passwordResets.usedAt),
          gt(passwordResets.expiresAt, new Date()),
        ),
      )
      .returning({ userId: passwordResets.userId });
    if (!row) throw new GameError(400, 'Ce lien n’est plus valide. Demande-en un nouveau.');
    await tx
      .update(authCredentials)
      .set({ passwordHash: hash })
      .where(eq(authCredentials.userId, row.userId));
    return row.userId;
  });
  await destroyUserSessions(userId);
  const [cred] = await db
    .select({ email: authCredentials.email })
    .from(authCredentials)
    .where(eq(authCredentials.userId, userId));
  if (cred) await redis.del(`loginfail:${cred.email}`);
  return userId;
}

/** A signed-in e-mail player changes their password (other sessions are signed out) */
export async function changePassword(
  userId: string,
  current: string,
  password: string,
  keepSession: string | null,
) {
  const [cred] = await db.select().from(authCredentials).where(eq(authCredentials.userId, userId));
  if (!cred)
    throw new GameError(400, 'Ce compte se connecte avec Google ou Discord : pas de mot de passe à changer.');
  if (!(await verifyPassword(current, cred.passwordHash)))
    throw new GameError(401, 'Mot de passe actuel incorrect.');
  await db
    .update(authCredentials)
    .set({ passwordHash: await hashPassword(password) })
    .where(eq(authCredentials.userId, userId));
  await destroyUserSessions(userId, keepSession);
}

export async function hasPassword(userId: string) {
  const [cred] = await db
    .select({ id: authCredentials.userId })
    .from(authCredentials)
    .where(eq(authCredentials.userId, userId));
  return Boolean(cred);
}
