import { useNotifs } from './notifications';
import { CLIENT_ID } from '../lib/windowId';
import type { Achievement, ChatMessage } from '@pokeranch/shared';
import { useUi } from './ui';
import { io, type Socket } from 'socket.io-client';
import { create } from 'zustand';
import { sfx } from '../audio/sfx';

interface ChatState {
  socket: Socket | null;
  messages: ChatMessage[];
  online: number;
  open: boolean;
  unread: number;
  connect: () => void;
  disconnect: () => void;
  setOpen: (o: boolean) => void;
  send: (content: string) => Promise<string | null>;
}

export const useChat = create<ChatState>((set, get) => ({
  socket: null,
  messages: [],
  online: 0,
  open: false,
  unread: 0,
  connect: () => {
    if (get().socket) return;
    const socket = io({ withCredentials: true });
    socket.on('chat:history', (messages: ChatMessage[]) => set({ messages }));
    socket.on('chat:message', (m: ChatMessage) => {
      const isAnnounce = m.type === 'announce';
      set((s) => ({
        messages: [...s.messages.slice(-199), m],
        unread: s.open || isAnnounce ? s.unread : s.unread + 1,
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
  setOpen: (open) => set({ open, unread: open ? 0 : get().unread }),
  send: (content) =>
    new Promise((resolve) => {
      const s = get().socket;
      if (!s) return resolve('Non connecté au chat.');
      s.emit('chat:send', { content }, (r: { ok: boolean; error?: string }) =>
        resolve(r.ok ? null : (r.error ?? 'Erreur')),
      );
    }),
}));
