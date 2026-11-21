import { CloseButton } from './common';
import { SOCIAL } from '@pokeranch/shared';
import { useEffect, useRef, useState } from 'react';
import { useChat } from '../../stores/chat';
import { useUi } from '../../stores/ui';
import { TitleBanner } from './TitleBanner';

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export function Chat() {
  const { messages, open, setOpen, unread, online, send, connect, disconnect } = useChat();
  const openProfile = useUi((s) => s.setProfile);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    connect();
    return () => disconnect();
  }, [connect, disconnect]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, open]);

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
        <div className="chat-list" ref={listRef}>
          {messages
            .filter((m) => m.type !== 'announce')
            .map((m) => (
              <div key={m.id} className="chat-msg">
                <div className="chat-head">
                  <button className="chat-author" onClick={() => m.user && openProfile(m.user.id)}>
                    {m.user?.pseudo ?? 'Système'}
                    <TitleBanner title={m.user?.title} size="sm" />
                  </button>
                  <span className="chat-time">{time(m.createdAt)}</span>
                </div>
                <p>{m.content}</p>
              </div>
            ))}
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
            placeholder="Écris un message…"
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
