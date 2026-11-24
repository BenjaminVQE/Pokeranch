import { and, desc, eq, gt, isNull, lt, ne } from 'drizzle-orm';
import type { Server } from 'socket.io';
import {
  ACHIEVEMENT_BY_ID,
  GYMS,
  RARITY_COLOR,
  SOCIAL,
  getSpecies,
  type ChatMessage,
} from '@pokeranch/shared';
import { db } from '../../db/client';
import { chatMessages, guildMembers, users } from '../../db/schema';
import { env } from '../../env';
import { postToDiscord } from '../../lib/discord';
import { cosmeticsOf } from '../achievements/service';
import type { Announcement } from '../../lib/events';

let io: Server | null = null;
export const setIo = (server: Server) => (io = server);
export const getIo = () => io;

/** The players connected right now: those who have a live connection with the game (the chat socket of an open page) */
export function onlineUserIds(): Set<string> {
  const out = new Set<string>();
  for (const [room, members] of io?.sockets.adapter.rooms ?? [])
    if (room.startsWith('user:') && members.size > 0) out.add(room.slice(5));
  return out;
}

/** The guild of a player (null when they have none) */
export async function guildOf(userId: string): Promise<string | null> {
  const [m] = await db
    .select({ guildId: guildMembers.guildId })
    .from(guildMembers)
    .where(eq(guildMembers.userId, userId));
  return m?.guildId ?? null;
}

export async function getGuildHistory(guildId: string): Promise<ChatMessage[]> {
  return getHistory(guildId);
}

const SELECT = {
  id: chatMessages.id,
  type: chatMessages.type,
  content: chatMessages.content,
  createdAt: chatMessages.createdAt,
  payload: chatMessages.payload,
  userId: users.id,
  pseudo: users.pseudo,
  avatar: users.avatar,
  titleAchievement: users.titleAchievement,
};
const channelOf = (guildId: string | null) =>
  guildId ? eq(chatMessages.guildId, guildId) : isNull(chatMessages.guildId);

/**
 * What a player gets when they connect: the last real messages of the channel (announcements do not count, they used
 * to push the messages out of the history), plus the recent announcements of the general channel for the ticker.
 */
export async function getHistory(guildId: string | null = null): Promise<ChatMessage[]> {
  const rows = await db
    .select(SELECT)
    .from(chatMessages)
    .leftJoin(users, eq(users.id, chatMessages.userId))
    .where(and(channelOf(guildId), ne(chatMessages.type, 'announce')))
    .orderBy(desc(chatMessages.id))
    .limit(SOCIAL.chatHistory);
  const announces = guildId
    ? []
    : await db
        .select(SELECT)
        .from(chatMessages)
        .leftJoin(users, eq(users.id, chatMessages.userId))
        .where(
          and(
            channelOf(null),
            eq(chatMessages.type, 'announce'),
            gt(chatMessages.createdAt, new Date(Date.now() - 24 * 3600_000)),
          ),
        )
        .orderBy(desc(chatMessages.id))
        .limit(SOCIAL.chatAnnouncements);
  return [...rows, ...announces].sort((a, b) => a.id - b.id).map(toMessage);
}

/** A page of older messages (the scroll back of the chat): the messages before `beforeId`, oldest first */
export async function getOlder(
  guildId: string | null,
  beforeId: number,
): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
  const rows = await db
    .select(SELECT)
    .from(chatMessages)
    .leftJoin(users, eq(users.id, chatMessages.userId))
    .where(and(channelOf(guildId), ne(chatMessages.type, 'announce'), lt(chatMessages.id, beforeId)))
    .orderBy(desc(chatMessages.id))
    .limit(SOCIAL.chatPage + 1);
  const hasMore = rows.length > SOCIAL.chatPage;
  return { messages: rows.slice(0, SOCIAL.chatPage).reverse().map(toMessage), hasMore };
}

function toMessage(r: {
  id: number;
  type: string;
  content: string;
  createdAt: Date;
  payload: unknown;
  userId: string | null;
  pseudo: string | null;
  avatar: string | null;
  titleAchievement?: string | null;
  guildId?: string | null;
}): ChatMessage {
  return {
    guildId: r.guildId ?? null,
    id: r.id,
    type: r.type as ChatMessage['type'],
    content: r.content,
    createdAt: r.createdAt.toISOString(),
    user: r.userId
      ? {
          id: r.userId,
          pseudo: r.pseudo ?? '?',
          avatar: r.avatar,
          ...cosmeticsOf({ titleAchievement: r.titleAchievement ?? null }),
        }
      : null,
    payload: (r.payload as ChatMessage['payload']) ?? null,
  };
}

export async function postMessage(
  userId: string | null,
  content: string,
  type: ChatMessage['type'] = 'message',
  payload: ChatMessage['payload'] = null,
  guildId: string | null = null,
) {
  const [row] = await db.insert(chatMessages).values({ userId, content, type, payload, guildId }).returning();
  const [u] = userId ? await db.select().from(users).where(eq(users.id, userId)) : [];
  const msg = toMessage({
    ...row!,
    userId: u?.id ?? null,
    pseudo: u?.pseudo ?? null,
    avatar: u?.avatar ?? null,
    titleAchievement: u?.titleAchievement ?? null,
  });
  if (guildId) {
    // The guild's channel: only its members receive it (to their own room, so a new member needs no re-join)
    const members = await db
      .select({ id: guildMembers.userId })
      .from(guildMembers)
      .where(eq(guildMembers.guildId, guildId));
    for (const m of members) io?.to(`user:${m.id}`).emit('chat:message', msg);
  } else io?.to('global').emit('chat:message', msg);
  return msg;
}

/** Turns a game event into a chat announcement + Discord embed. */
export async function announce(a: Announcement) {
  const [u] = await db.select().from(users).where(eq(users.id, a.userId));
  const who = u?.pseudo ?? 'Un dresseur';
  let text: string;
  let color = 0xe3350d;
  let speciesId: number | undefined;
  let shiny = false;
  let parts: { before: string; hl: string; after: string; hlColor: string };
  switch (a.kind) {
    case 'shiny':
      speciesId = a.speciesId;
      shiny = true;
      text = `✦ ${who} a obtenu un ${getSpecies(a.speciesId).name} CHROMATIQUE !`;
      color = 0xffd000;
      parts = {
        before: 'a obtenu un',
        hl: getSpecies(a.speciesId).name,
        after: '(Chromatique ✦)',
        hlColor: '#facc15',
      };
      break;
    case 'legendary':
      speciesId = a.speciesId;
      shiny = a.shiny;
      text = `${a.rarity === 'mythical' ? '🌈' : '👑'} ${who} a obtenu ${getSpecies(a.speciesId).name}${a.shiny ? ' ✦ CHROMATIQUE' : ''}, un Pokémon ${a.rarity === 'mythical' ? 'Fabuleux' : 'Légendaire'} !`;
      color = parseInt(RARITY_COLOR[a.rarity].slice(1), 16);
      parts = {
        before: 'a obtenu',
        hl: getSpecies(a.speciesId).name,
        after: `(${a.rarity === 'mythical' ? 'Fabuleux' : 'Légendaire'}${a.shiny ? ' ✦ Chromatique' : ''})`,
        hlColor: RARITY_COLOR[a.rarity],
      };
      break;
    case 'gym': {
      const g = GYMS[a.gymIndex];
      text = `🏆 ${who} a battu ${g?.leader ?? 'le Maître'} et conquiert la Ligue de ${g?.region ?? '?'} !`;
      color = 0xf59e0b;
      parts = {
        before: 'a conquis la Ligue de',
        hl: g?.region ?? '?',
        after: `(${g?.leader ?? 'le Maître'})`,
        hlColor: '#f59e0b',
      };
      break;
    }
    case 'fusion': {
      speciesId = a.speciesId;
      shiny = a.shiny;
      const name = getSpecies(a.speciesId).name;
      text = `${a.stars >= 6 ? '🌈' : '🌟'} ${who} a fusionné un ${name}${a.shiny ? ' ✦' : ''} en ${'★'.repeat(a.stars)} !`;
      color = a.stars >= 6 ? 0xec4899 : 0xfb7185;
      parts = {
        before: 'a fusionné un',
        hl: name,
        after: `en ${'★'.repeat(a.stars)}`,
        hlColor: a.stars >= 6 ? '#f472b6' : '#fb7185',
      };
      break;
    }
    case 'tower':
      text = `🗼 ${who} a atteint l’étage ${a.floor} de la Tour de Combat !`;
      color = 0x6366f1;
      parts = {
        before: 'a atteint l’étage',
        hl: String(a.floor),
        after: 'de la Tour de Combat',
        hlColor: '#818cf8',
      };
      break;
    case 'charm':
      text = `✨ ${who} a complété TOUT le Pokédex et obtient le Charme Chroma ! Ses chances de Chromatique sont triplées !`;
      color = 0xffd000;
      parts = { before: 'a obtenu le', hl: 'Charme Chroma', after: '(Pokédex complet)', hlColor: '#facc15' };
      break;
    case 'achievement': {
      const ach = ACHIEVEMENT_BY_ID[a.achievementId];
      text = `🏅 ${who} débloque le succès « ${ach?.name ?? a.achievementId} »${ach?.title ? ` et le titre « ${ach.title} »` : ''} !`;
      color = ach?.tier === 'legendary' ? 0xec4899 : 0xf59e0b;
      parts = {
        before: 'a débloqué',
        hl: `« ${ach?.name ?? a.achievementId} »`,
        after: ach?.title ? `(titre « ${ach.title} »)` : '',
        hlColor: ach?.tier === 'legendary' ? '#f472b6' : '#f59e0b',
      };
      break;
    }
    case 'weekly':
      text = `📅 ${who} termine n°${a.rank} du classement hebdomadaire !`;
      color = 0xa855f7;
      parts = { before: 'termine n°' + a.rank, hl: 'du classement hebdo', after: '', hlColor: '#c084fc' };
      break;
  }
  await postMessage(a.userId, text, 'announce', { speciesId, shiny, kind: a.kind, parts });
  await postToDiscord({
    title: 'PokéRanch',
    description: text,
    color,
    thumbnail: speciesId
      ? { url: `${env.PUBLIC_URL}/assets/artwork/${shiny ? 'shiny/' : ''}${speciesId}.webp` }
      : undefined,
  });
}
