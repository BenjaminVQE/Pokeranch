import { eq } from 'drizzle-orm';
import { GUILD } from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import { guildMembers, guilds } from '../../db/schema';

/** Bonus of the guild hall on everything the player collects (armies and buildings); 0 without a guild */
export async function guildBonus(tx: Tx | typeof db, userId: string) {
  const [row] = await tx
    .select({ hall: guilds.hallLevel })
    .from(guildMembers)
    .innerJoin(guilds, eq(guilds.id, guildMembers.guildId))
    .where(eq(guildMembers.userId, userId));
  return row ? (GUILD.bonusByHall[Math.min(row.hall, GUILD.bonusByHall.length) - 1] ?? 0) : 0;
}
