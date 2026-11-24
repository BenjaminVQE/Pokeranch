import { useNotifs } from './notifications';
import { CLIENT_ID } from '../lib/windowId';
import { SOCIAL, type Achievement, type ChatMessage } from '@pokeranch/shared';
import { useUi } from './ui';
import { io, type Socket } from 'socket.io-client';
import { create } from 'zustand';
import { sfx } from '../audio/sfx';

/** Messages kept in memory per channel (the older ones are loaded again when asked) */
const KEEP = 500;
/** Puts messages in order, once each (a reconnection sends the history again) */
const merge = (a: ChatMessage[], b: ChatMessage[], keep = KEEP) =>
  [...new Map([...a, ...b].map((m) => [m.id, m])).values()].sort((x, y) => x.id - y.id).slice(-keep);

interface ChatState {
  socket: Socket | null;
  messages: ChatMessage[];
  /** The guild channel (empty without a guild) */
  guildMessages: ChatMessage[];
  guildId: string | null;
  channel: 'global' | 'guild';
  online: number;
  /** Are there older messages to load (per channel), and is a page being loaded */
  hasMore: { global: boolean; guild: boolean };
  loadingOlder: boolean;
  loadOlder: () => Promise<void>;
  open: boolean;
  unread: number;
  unreadGuild: number;
  loadGuild: () => void;
  setChannel: (c: 'global' | 'guild') => void;
  connect: () => void;
  disconnect: () => void;
  setOpen: (o: boolean) => void;
  send: (content: string) => Promise<string | null>;
}

export const useChat = create<ChatState>((set, get) => ({
  socket: null,
  messages: [],
  guildMessages: [],
  guildId: null,
  channel: 'global',
  online: 0,
  hasMore: { global: false, guild: false },
  loadingOlder: false,
  open: false,
  unread: 0,
  unreadGuild: 0,
  loadGuild: () => {
    const socket = get().socket;
    if (!socket) return;
    socket.emit('chat:guild', null, (r: { guildId: string | null; messages: ChatMessage[] }) =>
      set((s) => ({
        guildId: r.guildId,
        guildMessages: r.guildId === s.guildId ? merge(s.guildMessages, r.messages) : r.messages,
        hasMore: {
          ...s.hasMore,
          guild: r.messages.filter((m) => m.type !== 'announce').length >= SOCIAL.chatHistory,
        },
        // Without a guild there is no channel to be on
        channel: r.guildId ? s.channel : 'global',
        unreadGuild: r.guildId === s.guildId ? s.unreadGuild : 0,
      })),
    );
  },
  setChannel: (channel) =>
    set((s) => ({
      channel,
      unread: s.open && channel === 'global' ? 0 : s.unread,
      unreadGuild: s.open && channel === 'guild' ? 0 : s.unreadGuild,
    })),
  connect: () => {
    if (get().socket) return;
    const socket = io({ withCredentials: true });
    // Sent at every (re)connection: what was missed meanwhile is added, the older messages already loaded stay
    socket.on('chat:history', (messages: ChatMessage[]) =>
      set((s) => ({
        messages: merge(s.messages, messages),
        hasMore: {
          ...s.hasMore,
          global:
            s.hasMore.global || messages.filter((m) => m.type !== 'announce').length >= SOCIAL.chatHistory,
        },
      })),
    );
    socket.on('connect', () => get().loadGuild());
    socket.on('chat:message', (m: ChatMessage) => {
      // A message of the guild's channel: the badge is the one of that tab, and goes away when it is looked at
      if (m.guildId) {
        set((s) => ({
          guildMessages: merge(s.guildMessages, [m]),
          unreadGuild: s.open && s.channel === 'guild' ? s.unreadGuild : s.unreadGuild + 1,
        }));
        return;
      }
      const isAnnounce = m.type === 'announce';
      set((s) => ({
        messages: merge(s.messages, [m]),
        unread: (s.open && s.channel === 'global') || isAnnounce ? s.unread : s.unread + 1,
      }));
      // Announcements go to the ticker at the top of the page
      if (isAnnounce) sfx.reveal(2);
    });
    // Signed in somewhere else: this window's session is over, back to the sign-in page (with the reason)
    socket.on('session:replaced', () => {
      useUi.getState().stopAutoFarm('Ton compte s’est connecté ailleurs.');
      location.href = '/?error=kicked';
    });
    // Another window of the game took the place: this one is locked until the player takes it back
    socket.on('session:taken', (e: { by: string }) => {
      if (e.by !== CLIENT_ID) useUi.getState().setOtherWindow(true);
    });
    socket.on('online', (n: number) => set({ online: n }));
    // Achievements unlocked by the server for this player
    socket.on('achievement', (a: Achievement) => useUi.getState().pushAchievement(a));
    // Armies moving on the world map: refresh the map, and tell this player what happened to their armies / city
    socket.on('world:dirty', () => useUi.getState().bumpWorld());
    socket.on('world:event', (e: { kind: string; title: string }) => {
      useUi.getState().toast(e.title, e.kind === 'defense' ? 'error' : 'info');
      useNotifs
        .getState()
        .push({ id: `world:${Date.now()}:${e.title}`, kind: 'world', title: e.title, go: { tab: 'world' } });
      useUi.getState().bumpWorld();
      sfx.reveal(1);
    });
    // Gifts and donations inside the guild: always in the bell; a gift to you and a level of the hall also pop up
    socket.on(
      'guild:notice',
      (n: { id: string; kind: 'gift' | 'donation' | 'hall'; title: string; text?: string }) => {
        useNotifs
          .getState()
          .push({ id: n.id, kind: 'guild', title: n.title, text: n.text, go: { tab: 'guild' } });
        if (n.kind !== 'donation') {
          useUi.getState().toast(n.text ? `${n.title} ${n.text}` : n.title, 'success');
          sfx.coin(n.kind === 'gift' ? 4 : 7);
        }
      },
    );
    socket.on('world:boss', (b: { id: string; x: number; y: number; endsAt: string; realm?: number }) => {
      useUi.getState().setBossAlert(b);
      useNotifs.getState().push({
        id: `boss:${b.id}`,
        kind: 'boss',
        title: 'Un boss est apparu dans le Monde',
        text: 'Frappez-le à plusieurs avant qu’il ne reparte.',
        go: { tab: 'world', x: b.x, y: b.y, id: b.id },
      });
    });
    socket.on(
      'world:boss-call',
      (c: { from: string; id: string; x: number; y: number; hp: number; maxHp: number }) => {
        useNotifs.getState().push({
          id: `call:${c.from}:${Date.now()}`,
          kind: 'call',
          title: `${c.from} appelle la guilde à l’aide`,
          text: `Boss du Monde : ${Math.ceil((c.hp / Math.max(1, c.maxHp)) * 100)} % de vie restante.`,
          go: { tab: 'world', x: c.x, y: c.y, id: c.id },
        });
        useUi
          .getState()
          .toast(
            `${c.from} appelle la guilde à l’aide contre le boss du Monde (${Math.ceil((c.hp / Math.max(1, c.maxHp)) * 100)} % de vie restante) !`,
            'info',
          );
        sfx.reveal(2);
      },
    );
    set({ socket });
  },
  disconnect: () => {
    get().socket?.disconnect();
    set({ socket: null });
  },
  loadOlder: async () => {
    const { socket, channel, loadingOlder, messages, guildMessages } = get();
    const list = channel === 'guild' ? guildMessages : messages;
    const first = list.find((m) => m.type !== 'announce');
    if (!socket || loadingOlder || !first) return;
    set({ loadingOlder: true });
    const r = await new Promise<{ ok: boolean; messages?: ChatMessage[]; hasMore?: boolean }>((resolve) =>
      socket
        .timeout(8000)
        .emit('chat:older', { beforeId: first.id, channel }, (err: Error | null, res: never) =>
          resolve(err ? { ok: false } : res),
        ),
    );
    set((s) => ({
      loadingOlder: false,
      ...(r.ok
        ? {
            [channel === 'guild' ? 'guildMessages' : 'messages']: merge(
              channel === 'guild' ? s.guildMessages : s.messages,
              r.messages ?? [],
              Infinity,
            ),
            hasMore: { ...s.hasMore, [channel]: !!r.hasMore },
          }
        : {}),
    }));
  },
  setOpen: (open) =>
    set((s) => ({
      open,
      // What is on screen is read: the other channel keeps its badge until its tab is opened
      unread: open && s.channel === 'global' ? 0 : s.unread,
      unreadGuild: open && s.channel === 'guild' ? 0 : s.unreadGuild,
    })),
  send: (content) =>
    new Promise((resolve) => {
      const s = get().socket;
      if (!s) return resolve('Non connecté au chat.');
      s.emit('chat:send', { content, channel: get().channel }, (r: { ok: boolean; error?: string }) =>
        resolve(r.ok ? null : (r.error ?? 'Erreur')),
      );
    }),
}));
