import { and, asc, desc, eq, gt, inArray, ne, sql } from 'drizzle-orm';
import { CITY, GUILD, WORLD, buildingSeconds, cityUpgrade, type CityBuildingType } from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import {
  buildings,
  cities,
  guildGifts,
  guildHelps,
  guildMembers,
  guildRequests,
  guilds,
  users,
} from '../../db/schema';
import { addBaies, addPokedollars, lockWallet } from '../../lib/economy';
import { recallAllies } from '../world/service';
import { progressQuest } from '../world/quests';
import { GameError } from '../../lib/errors';
import { withIdempotency } from '../../lib/idempotency';
import { getIo } from '../chat/service';

type Reader = Tx | typeof db;
export type GuildRole = 'leader' | 'officer' | 'member';
const RANK: Record<GuildRole, number> = { member: 0, officer: 1, leader: 2 };
const DAY = 24 * 3_600_000;

/** Tells guild members something that happened in the guild (the client shows it in the bell, and as a pop-up when it is for them) */
function guildNotice(
  userIds: string[],
  notice: { kind: 'gift' | 'donation' | 'hall'; title: string; text?: string },
) {
  const io = getIo();
  if (!io) return;
  const id = `guild:${notice.kind}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
  for (const u of userIds) io?.to(`user:${u}`).emit('guild:notice', { id, ...notice });
}
const pseudoOf = async (userId: string) =>
  (await db.select({ p: users.pseudo }).from(users).where(eq(users.id, userId)))[0]?.p ?? 'Un membre';
const amounts = (pokedollars: number, baies: number) =>
  [
    pokedollars ? `${pokedollars.toLocaleString('fr-FR')} ₽` : '',
    baies ? `${baies.toLocaleString('fr-FR')} Baies` : '',
  ]
    .filter(Boolean)
    .join(' + ');

const maxMembers = (hall: number) =>
  GUILD.maxMembersByHall[Math.min(hall, GUILD.maxMembersByHall.length) - 1]!;
const hallCost = (hall: number) => GUILD.hallUpgradeCost[hall - 1] ?? null;
const bonusOf = (hall: number) => GUILD.bonusByHall[Math.min(hall, GUILD.bonusByHall.length) - 1] ?? 0;
/** Helps one construction can get: the hall's ceiling, and a share of the guild's other members */
export const maxHelps = (hall: number, members: number) =>
  Math.min(
    GUILD.maxHelpsByHall[Math.min(hall, GUILD.maxHelpsByHall.length) - 1]!,
    Math.max(1, Math.ceil(Math.max(0, members - 1) * GUILD.helpMemberShare)),
  );

async function membership(tx: Reader, userId: string) {
  const [row] = await tx
    .select({
      role: guildMembers.role,
      guildId: guildMembers.guildId,
      guild: guilds,
    })
    .from(guildMembers)
    .innerJoin(guilds, eq(guilds.id, guildMembers.guildId))
    .where(eq(guildMembers.userId, userId));
  return row ? { ...row, role: row.role as GuildRole } : null;
}

async function requireMember(tx: Reader, userId: string) {
  const m = await membership(tx, userId);
  if (!m) throw new GameError(400, 'Tu n’es dans aucune guilde.');
  return m;
}

function requireRole(role: GuildRole, min: GuildRole) {
  if (RANK[role] < RANK[min])
    throw new GameError(403, min === 'leader' ? 'Réservé au chef de guilde.' : 'Réservé aux officiers.');
}

export { guildBonus } from './bonus';

/** Adds a player to a guild: capacity checked under a lock on the guild row, pending requests cleared. */
async function join(tx: Tx, guildId: string, userId: string) {
  const [g] = await tx.select().from(guilds).where(eq(guilds.id, guildId)).for('update');
  if (!g) throw new GameError(404, 'Guilde introuvable.');
  if (await membership(tx, userId)) throw new GameError(400, 'Tu es déjà dans une guilde.');
  const [count] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(guildMembers)
    .where(eq(guildMembers.guildId, guildId));
  if ((count?.n ?? 0) >= maxMembers(g.hallLevel)) throw new GameError(400, 'Cette guilde est pleine.');
  await tx.insert(guildMembers).values({ userId, guildId, role: 'member' });
  await tx.delete(guildRequests).where(eq(guildRequests.userId, userId));
}

// ---------------------------------------------------------------------------------------------------------------

export async function getGuildState(userId: string) {
  const now = new Date();
  const pending = await db
    .select({
      guildId: guilds.id,
      name: guilds.name,
      tag: guilds.tag,
      kind: guildRequests.kind,
    })
    .from(guildRequests)
    .innerJoin(guilds, eq(guilds.id, guildRequests.guildId))
    .where(eq(guildRequests.userId, userId));
  const m = await membership(db, userId);
  const base = {
    invites: pending
      .filter((p) => p.kind === 'invite')
      .map(({ guildId, name, tag }) => ({ guildId, name, tag })),
    requested: pending
      .filter((p) => p.kind === 'request')
      .map(({ guildId, name, tag }) => ({ guildId, name, tag })),
    createCost: GUILD.createCost,
  };
  if (!m) return { ...base, guild: null };

  const g = m.guild;
  const members = await db
    .select({
      userId: users.id,
      pseudo: users.pseudo,
      avatar: users.avatar,
      role: guildMembers.role,
      joinedAt: guildMembers.joinedAt,
      donatedPokedollars: guildMembers.donatedPokedollars,
      donatedBaies: guildMembers.donatedBaies,
    })
    .from(guildMembers)
    .innerJoin(users, eq(users.id, guildMembers.userId))
    .where(eq(guildMembers.guildId, g.id))
    .orderBy(asc(guildMembers.joinedAt));
  const isOfficer = RANK[m.role] >= RANK.officer;
  const requests = isOfficer
    ? await db
        .select({
          userId: users.id,
          pseudo: users.pseudo,
          avatar: users.avatar,
          kind: guildRequests.kind,
          createdAt: guildRequests.createdAt,
        })
        .from(guildRequests)
        .innerJoin(users, eq(users.id, guildRequests.userId))
        .where(eq(guildRequests.guildId, g.id))
        .orderBy(asc(guildRequests.createdAt))
    : [];

  // Constructions running for the members (city upgrades and buildings), with the help they already got
  const cityWorks = await db
    .select({
      ownerId: cities.userId,
      ownerPseudo: users.pseudo,
      target: cities.upgradeTarget,
      endsAt: cities.upgradeEndsAt,
    })
    .from(cities)
    .innerJoin(guildMembers, eq(guildMembers.userId, cities.userId))
    .innerJoin(users, eq(users.id, cities.userId))
    .where(and(eq(guildMembers.guildId, g.id), gt(cities.upgradeEndsAt, now)));
  const buildingWorks = await db
    .select({
      workId: buildings.id,
      ownerId: buildings.userId,
      ownerPseudo: users.pseudo,
      type: buildings.type,
      target: buildings.upgradeTarget,
      endsAt: buildings.upgradeEndsAt,
    })
    .from(buildings)
    .innerJoin(guildMembers, eq(guildMembers.userId, buildings.userId))
    .innerJoin(users, eq(users.id, buildings.userId))
    .where(and(eq(guildMembers.guildId, g.id), gt(buildings.upgradeEndsAt, now)));
  const works = [
    ...cityWorks.map((w) => ({ workId: w.ownerId, kind: 'city' as const, label: 'Ville', ...w })),
    ...buildingWorks.map((w) => ({
      kind: 'building' as const,
      label: CITY.buildings[w.type as CityBuildingType]?.label ?? w.type,
      ...w,
    })),
  ].sort((x, y) => x.endsAt!.getTime() - y.endsAt!.getTime());
  const helps = works.length
    ? await db
        .select({ workId: guildHelps.workId, target: guildHelps.target, helperId: guildHelps.helperId })
        .from(guildHelps)
        .where(
          inArray(
            guildHelps.workId,
            works.map((w) => w.workId),
          ),
        )
    : [];
  const sent = await giftsSent(db, userId, now);
  const cost = hallCost(g.hallLevel);
  return {
    ...base,
    guild: {
      id: g.id,
      name: g.name,
      tag: g.tag,
      description: g.description,
      role: m.role,
      hall: {
        level: g.hallLevel,
        maxLevel: GUILD.maxMembersByHall.length,
        members: members.length,
        maxMembers: maxMembers(g.hallLevel),
        bonus: bonusOf(g.hallLevel),
        maxHelps: maxHelps(g.hallLevel, members.length),
        next: cost
          ? {
              pokedollars: { have: g.hallPokedollars, need: cost.pokedollars },
              baies: { have: g.hallBaies, need: cost.baies },
              nextBonus: bonusOf(g.hallLevel + 1),
              nextMembers: maxMembers(g.hallLevel + 1),
            }
          : null,
      },
      members: members.map((x) => ({ ...x, role: x.role as GuildRole, joinedAt: x.joinedAt.toISOString() })),
      requests: requests.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
      constructions: works.map((w) => {
        const mine = helps.filter((h) => h.workId === w.workId && h.target === w.target);
        return {
          workId: w.workId,
          kind: w.kind,
          label: w.label,
          ownerId: w.ownerId,
          ownerPseudo: w.ownerPseudo,
          target: w.target!,
          endsAt: w.endsAt!.toISOString(),
          secondsLeft: Math.max(0, Math.ceil((w.endsAt!.getTime() - now.getTime()) / 1000)),
          helps: mine.length,
          maxHelps: maxHelps(g.hallLevel, members.length),
          helpedByMe: mine.some((h) => h.helperId === userId),
          mine: w.ownerId === userId,
        };
      }),
      gifts: { sent, limit: GUILD.giftDailyLimit },
    },
  };
}

async function giftsSent(tx: Reader, userId: string, now: Date) {
  const [r] = await tx
    .select({
      pokedollars: sql<number>`coalesce(sum(${guildGifts.pokedollars}), 0)::bigint`,
      baies: sql<number>`coalesce(sum(${guildGifts.baies}), 0)::bigint`,
    })
    .from(guildGifts)
    .where(and(eq(guildGifts.fromId, userId), gt(guildGifts.createdAt, new Date(now.getTime() - DAY))));
  return { pokedollars: Number(r?.pokedollars ?? 0), baies: Number(r?.baies ?? 0) };
}

export async function searchGuilds(q: string) {
  const term = q.trim().toLowerCase();
  const rows = await db
    .select({
      id: guilds.id,
      name: guilds.name,
      tag: guilds.tag,
      description: guilds.description,
      hallLevel: guilds.hallLevel,
      members: sql<number>`(select count(*)::int from guild_members m where m.guild_id = ${guilds.id})`,
    })
    .from(guilds)
    .where(
      term
        ? sql`lower(${guilds.name}) like ${`%${term}%`} or lower(${guilds.tag}) like ${`%${term}%`}`
        : undefined,
    )
    .orderBy(desc(guilds.hallLevel), desc(guilds.createdAt))
    .limit(20);
  return rows.map((g) => ({ ...g, maxMembers: maxMembers(g.hallLevel) }));
}

/** Players who could be invited: not in a guild, pseudo matching the search */
export async function searchPlayers(userId: string, q: string) {
  const term = q.trim().toLowerCase();
  if (term.length < 2) return [];
  const m = await requireMember(db, userId);
  requireRole(m.role, 'officer');
  return db
    .select({ id: users.id, pseudo: users.pseudo, avatar: users.avatar })
    .from(users)
    .where(
      and(
        sql`lower(${users.pseudo}) like ${`%${term}%`}`,
        ne(users.id, userId),
        sql`not exists (select 1 from guild_members gm where gm.user_id = ${users.id})`,
      ),
    )
    .limit(10);
}

export async function createGuild(
  userId: string,
  data: { name: string; tag: string; description: string },
  key: string,
) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    if (await membership(tx, userId)) throw new GameError(400, 'Quitte ta guilde avant d’en créer une.');
    const taken = await tx
      .select({ id: guilds.id })
      .from(guilds)
      .where(
        sql`lower(${guilds.name}) = ${data.name.toLowerCase()} or lower(${guilds.tag}) = ${data.tag.toLowerCase()}`,
      );
    if (taken.length) throw new GameError(400, 'Ce nom ou ce tag est déjà pris.');
    await addPokedollars(tx, userId, -GUILD.createCost);
    const [g] = await tx.insert(guilds).values(data).returning({ id: guilds.id });
    await tx.insert(guildMembers).values({ userId, guildId: g!.id, role: 'leader' });
    await tx.delete(guildRequests).where(eq(guildRequests.userId, userId));
    return { guildId: g!.id };
  });
}

/** The player asks to join. If this guild had already invited them, they simply join. */
export async function requestJoin(userId: string, guildId: string) {
  return db.transaction(async (tx) => {
    if (await membership(tx, userId)) throw new GameError(400, 'Tu es déjà dans une guilde.');
    const [g] = await tx.select({ id: guilds.id }).from(guilds).where(eq(guilds.id, guildId));
    if (!g) throw new GameError(404, 'Guilde introuvable.');
    const [existing] = await tx
      .select()
      .from(guildRequests)
      .where(and(eq(guildRequests.guildId, guildId), eq(guildRequests.userId, userId)));
    if (existing?.kind === 'invite') {
      await join(tx, guildId, userId);
      return { joined: true };
    }
    const mine = await tx
      .select({ g: guildRequests.guildId })
      .from(guildRequests)
      .where(and(eq(guildRequests.userId, userId), eq(guildRequests.kind, 'request')));
    if (!existing && mine.length >= 5) throw new GameError(400, 'Tu as déjà 5 demandes en attente.');
    await tx.insert(guildRequests).values({ guildId, userId, kind: 'request' }).onConflictDoNothing();
    return { joined: false };
  });
}

export async function cancelRequest(userId: string, guildId: string) {
  await db
    .delete(guildRequests)
    .where(
      and(
        eq(guildRequests.guildId, guildId),
        eq(guildRequests.userId, userId),
        eq(guildRequests.kind, 'request'),
      ),
    );
}

/** An officer invites a player. If the player had already asked to join, they join right away. */
export async function invite(actorId: string, targetId: string) {
  return db.transaction(async (tx) => {
    const m = await requireMember(tx, actorId);
    requireRole(m.role, 'officer');
    const [target] = await tx.select({ id: users.id }).from(users).where(eq(users.id, targetId));
    if (!target) throw new GameError(404, 'Joueur introuvable.');
    if (await membership(tx, targetId)) throw new GameError(400, 'Ce joueur est déjà dans une guilde.');
    const [existing] = await tx
      .select()
      .from(guildRequests)
      .where(and(eq(guildRequests.guildId, m.guildId), eq(guildRequests.userId, targetId)));
    if (existing?.kind === 'request') {
      await join(tx, m.guildId, targetId);
      return { joined: true };
    }
    await tx
      .insert(guildRequests)
      .values({ guildId: m.guildId, userId: targetId, kind: 'invite' })
      .onConflictDoNothing();
    return { joined: false };
  });
}

/** An officer answers a join request */
export async function respondRequest(actorId: string, userId: string, accept: boolean) {
  return db.transaction(async (tx) => {
    const m = await requireMember(tx, actorId);
    requireRole(m.role, 'officer');
    const [req] = await tx
      .select()
      .from(guildRequests)
      .where(
        and(
          eq(guildRequests.guildId, m.guildId),
          eq(guildRequests.userId, userId),
          eq(guildRequests.kind, 'request'),
        ),
      );
    if (!req) throw new GameError(404, 'Demande introuvable.');
    if (!accept) {
      await tx
        .delete(guildRequests)
        .where(and(eq(guildRequests.guildId, m.guildId), eq(guildRequests.userId, userId)));
      return { joined: false };
    }
    await join(tx, m.guildId, userId);
    return { joined: true };
  });
}

/** The player answers an invitation */
export async function answerInvite(userId: string, guildId: string, accept: boolean) {
  return db.transaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(guildRequests)
      .where(
        and(
          eq(guildRequests.guildId, guildId),
          eq(guildRequests.userId, userId),
          eq(guildRequests.kind, 'invite'),
        ),
      );
    if (!inv) throw new GameError(404, 'Invitation introuvable.');
    if (!accept) {
      await tx
        .delete(guildRequests)
        .where(and(eq(guildRequests.guildId, guildId), eq(guildRequests.userId, userId)));
      return { joined: false };
    }
    await join(tx, guildId, userId);
    return { joined: true };
  });
}

export async function leave(userId: string) {
  return db.transaction(async (tx) => {
    const m = await requireMember(tx, userId);
    await tx.select().from(guilds).where(eq(guilds.id, m.guildId)).for('update');
    await recallAllies(tx, userId);
    if (m.role === 'leader') {
      const others = await tx
        .select({ userId: guildMembers.userId, role: guildMembers.role })
        .from(guildMembers)
        .where(and(eq(guildMembers.guildId, m.guildId), ne(guildMembers.userId, userId)))
        .orderBy(asc(guildMembers.joinedAt));
      const heir = others.find((o) => o.role === 'officer') ?? others[0];
      if (!heir) {
        // Alone in the guild: it disappears
        await tx.delete(guilds).where(eq(guilds.id, m.guildId));
        return { disbanded: true };
      }
      await tx.update(guildMembers).set({ role: 'leader' }).where(eq(guildMembers.userId, heir.userId));
    }
    await tx.delete(guildMembers).where(eq(guildMembers.userId, userId));
    return { disbanded: false };
  });
}

export async function kick(actorId: string, targetId: string) {
  return db.transaction(async (tx) => {
    const m = await requireMember(tx, actorId);
    requireRole(m.role, 'officer');
    if (actorId === targetId) throw new GameError(400, 'Utilise « Quitter la guilde ».');
    const t = await membership(tx, targetId);
    if (!t || t.guildId !== m.guildId) throw new GameError(404, 'Ce joueur n’est pas dans ta guilde.');
    if (RANK[t.role] >= RANK[m.role])
      throw new GameError(403, 'Tu ne peux pas exclure un membre de rang égal ou supérieur.');
    await recallAllies(tx, targetId);
    await tx.delete(guildMembers).where(eq(guildMembers.userId, targetId));
  });
}

/** The leader promotes / demotes a member, or hands over the guild */
export async function setRole(actorId: string, targetId: string, role: GuildRole) {
  return db.transaction(async (tx) => {
    const m = await requireMember(tx, actorId);
    requireRole(m.role, 'leader');
    if (actorId === targetId) throw new GameError(400, 'Tu es déjà le chef.');
    const t = await membership(tx, targetId);
    if (!t || t.guildId !== m.guildId) throw new GameError(404, 'Ce joueur n’est pas dans ta guilde.');
    await tx.update(guildMembers).set({ role }).where(eq(guildMembers.userId, targetId));
    if (role === 'leader')
      await tx.update(guildMembers).set({ role: 'officer' }).where(eq(guildMembers.userId, actorId));
  });
}

export async function updateDescription(actorId: string, description: string) {
  return db.transaction(async (tx) => {
    const m = await requireMember(tx, actorId);
    requireRole(m.role, 'officer');
    await tx
      .update(guilds)
      .set({ description: description.slice(0, GUILD.descriptionMax) })
      .where(eq(guilds.id, m.guildId));
  });
}

/** Donation to the guild hall. It never takes more than what is still missing for the next level. */
export async function donate(userId: string, pokedollars: number, baies: number, key: string) {
  const r = await donateIn(userId, pokedollars, baies, key);
  if (!(r as { replayed?: boolean }).replayed) {
    const members = await db
      .select({ id: guildMembers.userId })
      .from(guildMembers)
      .where(eq(guildMembers.guildId, (await membership(db, userId))?.guildId ?? ''));
    const from = await pseudoOf(userId);
    const text = amounts(r.donated.pokedollars, r.donated.baies);
    // Everybody sees a donation in their bell; a level of the hall is announced to the whole guild
    guildNotice(
      members.map((m) => m.id).filter((id) => id !== userId),
      { kind: 'donation', title: `${from} a donné ${text} à la Maison de guilde` },
    );
    if (r.levelUp)
      guildNotice(
        members.map((m) => m.id),
        {
          kind: 'hall',
          title: `La Maison de guilde passe au niveau ${r.hallLevel} !`,
          text: 'Merci pour vos dons.',
        },
      );
  }
  return r;
}

async function donateIn(userId: string, pokedollars: number, baies: number, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const m = await requireMember(tx, userId);
    const [g] = await tx.select().from(guilds).where(eq(guilds.id, m.guildId)).for('update');
    const cost = hallCost(g!.hallLevel);
    if (!cost) throw new GameError(400, 'La Maison de guilde est au niveau maximum.');
    const gp = Math.min(pokedollars, Math.max(0, cost.pokedollars - g!.hallPokedollars));
    const gb = Math.min(baies, Math.max(0, cost.baies - g!.hallBaies));
    if (gp + gb <= 0)
      throw new GameError(
        400,
        pokedollars + baies <= 0 ? 'Indique un montant.' : 'Cette ressource est déjà au complet.',
      );
    if (gp) await addPokedollars(tx, userId, -gp);
    if (gb) await addBaies(tx, userId, -gb);
    const havePd = g!.hallPokedollars + gp;
    const haveBa = g!.hallBaies + gb;
    const levelUp = havePd >= cost.pokedollars && haveBa >= cost.baies;
    await tx
      .update(guilds)
      .set(
        levelUp
          ? { hallLevel: g!.hallLevel + 1, hallPokedollars: 0, hallBaies: 0 }
          : { hallPokedollars: havePd, hallBaies: haveBa },
      )
      .where(eq(guilds.id, g!.id));
    await tx
      .update(guildMembers)
      .set({
        donatedPokedollars: sql`${guildMembers.donatedPokedollars} + ${gp}`,
        donatedBaies: sql`${guildMembers.donatedBaies} + ${gb}`,
      })
      .where(eq(guildMembers.userId, userId));
    return {
      donated: { pokedollars: gp, baies: gb },
      levelUp,
      hallLevel: levelUp ? g!.hallLevel + 1 : g!.hallLevel,
    };
  });
}

/** A gift to a guildmate, limited per 24 hours */
export async function gift(userId: string, toId: string, pokedollars: number, baies: number, key: string) {
  const r = await giftIn(userId, toId, pokedollars, baies, key);
  if (!(r as { replayed?: boolean }).replayed)
    guildNotice([toId], {
      kind: 'gift',
      title: `${await pseudoOf(userId)} t’a envoyé un cadeau !`,
      text: amounts(pokedollars, baies),
    });
  return r;
}

async function giftIn(userId: string, toId: string, pokedollars: number, baies: number, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    if (userId === toId) throw new GameError(400, 'Tu ne peux pas t’envoyer un cadeau.');
    if (pokedollars + baies <= 0) throw new GameError(400, 'Indique un montant.');
    // Both wallets are locked in a fixed order: two players gifting each other never deadlock
    for (const id of [userId, toId].sort()) await lockWallet(tx, id);
    const m = await requireMember(tx, userId);
    const t = await membership(tx, toId);
    if (!t || t.guildId !== m.guildId) throw new GameError(400, 'Ce joueur n’est pas dans ta guilde.');
    const now = new Date();
    const sent = await giftsSent(tx, userId, now);
    const lim = GUILD.giftDailyLimit;
    if (sent.pokedollars + pokedollars > lim.pokedollars)
      throw new GameError(
        400,
        `Limite quotidienne : ${lim.pokedollars} ₽ (il t’en reste ${Math.max(0, lim.pokedollars - sent.pokedollars)}).`,
      );
    if (sent.baies + baies > lim.baies)
      throw new GameError(
        400,
        `Limite quotidienne : ${lim.baies} Baies (il t’en reste ${Math.max(0, lim.baies - sent.baies)}).`,
      );
    if (pokedollars) {
      await addPokedollars(tx, userId, -pokedollars);
      await addPokedollars(tx, toId, pokedollars);
    }
    if (baies) {
      await addBaies(tx, userId, -baies);
      await addBaies(tx, toId, baies);
    }
    await tx.insert(guildGifts).values({ fromId: userId, toId, pokedollars, baies });
    return { sent: { pokedollars, baies } };
  });
}

/**
 * Helps a guildmate's construction (a building, or the city when `workId` is their user id): removes a share of
 * its total time. Limited helps per construction, one per helper.
 */
export async function help(userId: string, workId: string, key: string) {
  return withIdempotency(userId, key, async (tx) => {
    await lockWallet(tx, userId);
    const m = await requireMember(tx, userId);
    const now = new Date();
    const [b] = await tx.select().from(buildings).where(eq(buildings.id, workId)).for('update');
    const [c] = b ? [] : await tx.select().from(cities).where(eq(cities.userId, workId)).for('update');
    const ownerId = b?.userId ?? c?.userId;
    if (!ownerId) throw new GameError(404, 'Chantier introuvable.');
    if (ownerId === userId) throw new GameError(400, 'Tu ne peux pas t’aider toi-même.');
    const owner = await membership(tx, ownerId);
    if (!owner || owner.guildId !== m.guildId) throw new GameError(403, 'Ce joueur n’est pas de ta guilde.');
    const endsAt0 = b?.upgradeEndsAt ?? c?.upgradeEndsAt ?? null;
    const target = b?.upgradeTarget ?? c?.upgradeTarget ?? null;
    if (!endsAt0 || target === null || endsAt0.getTime() <= now.getTime())
      throw new GameError(400, 'Aucun chantier à aider ici.');
    const done = await tx
      .select({ h: guildHelps.helperId })
      .from(guildHelps)
      .where(and(eq(guildHelps.workId, workId), eq(guildHelps.target, target)));
    if (done.some((d) => d.h === userId)) throw new GameError(400, 'Tu as déjà aidé ce chantier.');
    const [{ n: memberCount } = { n: 0 }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(guildMembers)
      .where(eq(guildMembers.guildId, m.guildId));
    if (done.length >= maxHelps(m.guild.hallLevel, memberCount))
      throw new GameError(400, 'Ce chantier a déjà reçu toute l’aide possible.');
    const total = b
      ? buildingSeconds(b.type as CityBuildingType, target, WORLD.timeSpeed)
      : cityUpgrade(target).seconds;
    const cut = Math.max(GUILD.helpMinSeconds, Math.round(total * GUILD.helpShare));
    const endsAt = new Date(Math.max(now.getTime(), endsAt0.getTime() - cut * 1000));
    await tx.insert(guildHelps).values({ workId, target, helperId: userId });
    await progressQuest(tx, userId, 'help', 1, now);
    if (b) await tx.update(buildings).set({ upgradeEndsAt: endsAt }).where(eq(buildings.id, b.id));
    else await tx.update(cities).set({ upgradeEndsAt: endsAt }).where(eq(cities.userId, workId));
    return {
      removedSeconds: Math.round((endsAt0.getTime() - endsAt.getTime()) / 1000),
      secondsLeft: Math.ceil((endsAt.getTime() - now.getTime()) / 1000),
      helps: done.length + 1,
    };
  });
}
