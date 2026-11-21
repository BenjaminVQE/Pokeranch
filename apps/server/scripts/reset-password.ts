/**
 * Sets a new password for an e-mail account (when the mail-based reset is not available).
 *   pnpm exec tsx scripts/reset-password.ts <email> <new password, 8 characters at least>
 * On the VPS: docker compose -f docker-compose.prod.yml --env-file .env exec server pnpm exec tsx scripts/reset-password.ts <email> <password>
 */
import { eq } from 'drizzle-orm';
import { db, sql } from '../src/db/client';
import { authCredentials } from '../src/db/schema';
import { hashPassword } from '../src/modules/auth/password';

const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 8) {
  console.error('Usage: tsx scripts/reset-password.ts <email> <new password (8 characters at least)>');
  process.exit(1);
}
const done = await db
  .update(authCredentials)
  .set({ passwordHash: await hashPassword(password) })
  .where(eq(authCredentials.email, email.trim().toLowerCase()))
  .returning({ id: authCredentials.userId });
console.log(done.length ? 'Mot de passe changé.' : 'Aucun compte avec cet e-mail.');
await sql.end();
