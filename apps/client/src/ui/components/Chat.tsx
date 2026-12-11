import { CloseButton } from './common';
import { SOCIAL } from '@pokeranch/shared';
import { memo, useEffect, useRef, useState } from 'react';
import { useGuild } from '../../api/hooks';
import { useChat } from '../../stores/chat';
import { useUi } from '../../stores/ui';
import { TitleBanner } from './TitleBanner';

/** The hour, with the day when it is not today (the history goes back further than a day) */
const time = (iso: string) => {
  const d = new Date(iso);
  const hour = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return hour;
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (d.toDateString() === yesterday.toDateString()) return `hier ${hour}`;
  return `${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} ${hour}`;
};

type Msg = ReturnType<typeof useChat.getState>['messages'][number];

/**
 * The messages, apart from the input: typing a letter does not draw the dozens of title plaques again, and a new
 * message only draws its own row
 */
const MessageList = memo(function MessageList({
  messages,
  onAuthor,
}: {
  messages: Msg[];
  onAuthor: (id: string) => void;
}) {
  return messages
    .filter((m) => m.type !== 'announce')
    .map((m) => <MessageRow key={m.id} m={m} onAuthor={onAuthor} />);
});

const MessageRow = memo(function MessageRow({ m, onAuthor }: { m: Msg; onAuthor: (id: string) => void }) {
  return (
    <div className="chat-msg">
      <div className="chat-head">
        <button className="chat-author" onClick={() => m.user && onAuthor(m.user.id)}>
          {m.user?.pseudo ?? 'Système'}
          <TitleBanner title={m.user?.title} size="sm" />
        </button>
        <span className="chat-time">{time(m.createdAt)}</span>
      </div>
      <p>{m.content}</p>
    </div>
  );
});

export function Chat() {
  const chat = useChat();
  const { open, setOpen, online, send, connect, disconnect, channel, setChannel, guildId, loadGuild } = chat;
  const { data: guildState } = useGuild();
  const messages = channel === 'guild' ? chat.guildMessages : chat.messages;
  const unread = chat.unread + chat.unreadGuild;
  // The guild channel follows the player's guild (joined, left, kicked…)
  const myGuild = guildState?.guild?.id ?? null;
  useEffect(() => {
    if (guildState && myGuild !== guildId) loadGuild();
  }, [guildState, myGuild, guildId, loadGuild]);
  const openProfile = useUi((s) => s.setProfile);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    connect();
    return () => disconnect();
  }, [connect, disconnect]);

  // Down to the newest message when one arrives or the chat opens, but not when older ones are added on top
  const lastId = messages[messages.length - 1]?.id;
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [lastId, open, channel]);
  const older = async () => {
    const el = listRef.current;
    const before = el ? el.scrollHeight - el.scrollTop : 0;
    await chat.loadOlder();
    // Keep what the player was looking at in place
    requestAnimationFrame(() => {
      if (el) el.scrollTop = el.scrollHeight - before;
    });
  };

  const submit = async () => {
    const t = text.trim();
    if (!t) return;
    const err = await send(t);
    if (err) setError(err);
    else {
      setText('');
      setError('');
    }
  };

  return (
    <>
      <button
        className={`chat-fab ${open ? 'hidden' : ''}`}
        onClick={() => setOpen(true)}
        aria-label="Ouvrir le chat"
      >
        💬{unread > 0 && <span className="new-dot">{unread}</span>}
      </button>
      <aside className={`chat-panel ${open ? 'open' : ''}`}>
        <header>
          <h3>Chat</h3>
          <span className="online">● {online} en ligne</span>
          <CloseButton onClick={() => setOpen(false)} label="Fermer le chat" />
        </header>
        {guildId && (
          <nav className="chat-tabs">
            <button className={channel === 'global' ? 'on' : ''} onClick={() => setChannel('global')}>
              Général{chat.unread > 0 && <span className="new-dot">{chat.unread}</span>}
            </button>
            <button className={channel === 'guild' ? 'on' : ''} onClick={() => setChannel('guild')}>
              Guilde{chat.unreadGuild > 0 && <span className="new-dot">{chat.unreadGuild}</span>}
            </button>
          </nav>
        )}
        <div className="chat-list" ref={listRef}>
          {chat.hasMore[channel] && (
            <button className="chat-older" disabled={chat.loadingOlder} onClick={() => void older()}>
              {chat.loadingOlder ? 'Chargement…' : 'Voir les messages précédents'}
            </button>
          )}
          {/* closed: nothing drawn (the plaques are heavy, and the panel is on every page) */}
          {open && <MessageList messages={messages} onAuthor={openProfile} />}
        </div>
        {error && <div className="chat-error">{error}</div>}
        <form
          className="chat-input"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <input
            value={text}
            maxLength={SOCIAL.chatMaxLength}
            placeholder={channel === 'guild' ? 'Message à ta guilde…' : 'Écris un message…'}
            onChange={(e) => setText(e.target.value)}
          />
          <button className="btn btn-red" disabled={!text.trim()}>
            ▶
          </button>
        </form>
      </aside>
    </>
  );
}
