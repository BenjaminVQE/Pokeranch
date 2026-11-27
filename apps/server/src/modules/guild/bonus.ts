import { eq } from 'drizzle-orm';
import { GUILD, SANCTUARY } from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import { guildMembers, guilds } from '../../db/schema';
import { sanctuariesHeld } from '../world/sanctuaries';

/** Bonus of the guild (its hall, and the sanctuaries it holds) on everything the player collects (armies and buildings); 0 without a guild */
export async function guildBonus(tx: Tx | typeof db, userId: string) {
  const [row] = await tx
    .select({ id: guilds.id, hall: guilds.hallLevel })
    .from(guildMembers)
    .innerJoin(guilds, eq(guilds.id, guildMembers.guildId))
    .where(eq(guildMembers.userId, userId));
  if (!row) return 0;
  const hall = GUILD.bonusByHall[Math.min(row.hall, GUILD.bonusByHall.length) - 1] ?? 0;
  const held = Math.min(SANCTUARY.maxCounted, await sanctuariesHeld(tx, row.id));
  return hall + SANCTUARY.bonus * held;
}
