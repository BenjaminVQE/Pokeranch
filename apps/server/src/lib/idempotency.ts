import { and, eq, sql } from 'drizzle-orm';
import { db, type Tx } from '../db/client';
import { idempotencyKeys } from '../db/schema';

/**
 * Runs `fn` inside a transaction guarded by an idempotency key.
 * The key row is inserted first: a concurrent request with the same key blocks on the
 * unique index until we commit, then gets the stored response instead of re-executing.
 */
export async function withIdempotency<T>(
  userId: string,
  key: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(idempotencyKeys)
      .values({ userId, key })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key });
    if (inserted.length === 0) {
      const [row] = await tx
        .select({ response: idempotencyKeys.response })
        .from(idempotencyKeys)
        .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)));
      return { ...(row?.response as object), replayed: true } as T;
    }
    const result = await fn(tx);
    await tx
      .update(idempotencyKeys)
      .set({ response: sql`${JSON.stringify(result)}::jsonb` })
      .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)));
    return result;
  });
}
