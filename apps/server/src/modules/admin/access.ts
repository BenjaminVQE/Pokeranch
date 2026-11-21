import { eq } from 'drizzle-orm';
import { env } from '../../env';
import { db } from '../../db/client';
import { adminLog, authCredentials, users } from '../../db/schema';
import { GameError } from '../../lib/errors';

/** The ids listed in ADMIN_IDS: a user id, the login id (`123…` Discord, `google:…`, `dev:test`) or an e-mail address */
export async function isAdmin(userId: string) {
  const list = env.ADMIN_IDS.split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  if (!list.length) return false;
  const [u] = await db
    .select({ id: users.id, login: users.discordId })
    .from(users)
    .where(eq(users.id, userId));
  if (!u) return false;
  if (list.includes(u.id.toLowerCase()) || list.includes(u.login.toLowerCase())) return true;
  const [c] = await db
    .select({ email: authCredentials.email })
    .from(authCredentials)
    .where(eq(authCredentials.userId, userId));
  return Boolean(c && list.includes(c.email.toLowerCase()));
}

const adminMemo = new Map<string, { admin: boolean; at: number }>();
/**
 * `isAdmin` for hot paths (rankings are updated after every action): the answer is kept for a minute. A change of
 * ADMIN_IDS needs a restart anyway.
 */
export async function isAdminCached(userId: string) {
  const known = adminMemo.get(userId);
  if (known && Date.now() - known.at < 60_000) return known.admin;
  const admin = await isAdmin(userId);
  adminMemo.set(userId, { admin, at: Date.now() });
  if (adminMemo.size > 5000) adminMemo.clear();
  return admin;
}

/** Anyone who is not an admin gets "not found", as if the admin routes did not exist */
export async function requireAdmin(userId: string) {
  if (!(await isAdmin(userId))) throw new GameError(404, 'Not found');
}

/** Writes the moderation trail */
export async function logAdmin(
  adminId: string,
  action: string,
  target: { id: string; pseudo: string } | null,
  details: object = {},
) {
  await db.insert(adminLog).values({
    adminId,
    targetUserId: target?.id ?? null,
    targetPseudo: target?.pseudo ?? null,
    action,
    details,
  });
}
