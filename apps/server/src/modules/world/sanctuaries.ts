import { and, eq, gt, inArray } from 'drizzle-orm';
import { SANCTUARY, wildTeam, type BattleMon } from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import { guilds, sanctuaries } from '../../db/schema';

export type SanctuaryRow = typeof sanctuaries.$inferSelect;

export const holderOf = (s: SanctuaryRow, at: Date) =>
  s.guildId && s.heldUntil && s.heldUntil.getTime() > at.getTime() ? s.guildId : null;

export const protectedAt = (s: SanctuaryRow, at: Date) =>
  !!holderOf(s, at) && !!s.protectedUntil && s.protectedUntil.getTime() > at.getTime();

/** Who stands guard: the team of the holder, or the wild guardians (a new draw after every capture) */
export function guardiansOf(s: SanctuaryRow, at: Date): BattleMon[] {
  if (holderOf(s, at) && s.guardians.length)
    return s.guardians.map((m) => ({ ...m, boost: SANCTUARY.guardBoost }));
  return wildTeam(SANCTUARY.guardianLevel, Math.imul(s.realm * 31 + s.slot + 7, 40503) ^ s.captures);
}

/** What one player sees of the sanctuaries of a kingdom */
export async function sanctuaryViews(realm: number, myGuild: string | null, now: Date) {
  const rows = await db.select().from(sanctuaries).where(eq(sanctuaries.realm, realm));
  const ids = rows.map((r) => holderOf(r, now)).filter((x): x is string => !!x);
  const holders = ids.length
    ? await db
        .select({ id: guilds.id, tag: guilds.tag, name: guilds.name })
        .from(guilds)
        .where(inArray(guilds.id, ids))
    : [];
  return rows.map((r) => {
    const holder = holderOf(r, now);
    return {
      id: r.id,
      name: SANCTUARY.names[r.slot] ?? 'Sanctuaire',
      x: r.x,
      y: r.y,
      guild: holders.find((g) => g.id === holder) ?? null,
      mine: !!holder && holder === myGuild,
      heldUntil: holder ? r.heldUntil!.toISOString() : null,
      protectedUntil: protectedAt(r, now) ? r.protectedUntil!.toISOString() : null,
      guardians: guardiansOf(r, now).map(({ speciesId, level, stars }) => ({ speciesId, level, stars })),
    };
  });
}

/** How many sanctuaries a guild holds right now */
export async function sanctuariesHeld(tx: Tx | typeof db, guildId: string, now = new Date()) {
  const rows = await tx
    .select({ id: sanctuaries.id })
    .from(sanctuaries)
    .where(and(eq(sanctuaries.guildId, guildId), gt(sanctuaries.heldUntil, now)));
  return rows.length;
}
