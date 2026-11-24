import { useEffect, useRef, useState } from 'react';
import { AnnouncementIcon } from './AnnouncementIcons';
import { useNotifs } from '../../stores/notifications';
import { useUi } from '../../stores/ui';

const ago = (t: number) => {
  const m = Math.floor((Date.now() - t) / 60_000);
  return m < 1 ? 'à l’instant' : m < 60 ? `il y a ${m} min` : `il y a ${Math.floor(m / 60)} h`;
};

/** The bell: what happened while the player was not looking (a boss, a call for help…), each one can be marked as read */
export function NotificationBell() {
  const { list, read, readAll } = useNotifs();
  const { setTab, setFocusWorld } = useUi();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  return (
    <div className="bell" ref={ref}>
      <button
        className={`bell-btn ${list.length ? 'has' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications (${list.length})`}
        title="Notifications"
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
          <path
            d="M12 3a6 6 0 0 0-6 6v3.6L4.3 16A1 1 0 0 0 5.2 17.5h13.6a1 1 0 0 0 .9-1.5L18 12.6V9a6 6 0 0 0-6-6z"
            fill="currentColor"
          />
          <path d="M10 19a2 2 0 0 0 4 0z" fill="currentColor" />
        </svg>
        {list.length > 0 && <span className="bell-count">{list.length > 9 ? '9+' : list.length}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <header>
            <b>Notifications</b>
            <button className="link-btn" disabled={!list.length} onClick={readAll}>
              Tout marquer comme lu
            </button>
          </header>
          {list.length === 0 ? (
            <p className="bell-empty">Rien de nouveau.</p>
          ) : (
            <ul>
              {list.map((n) => (
                <li key={n.id} className={`bell-item k-${n.kind}`}>
                  <button
                    className="bell-go"
                    onClick={() => {
                      if (n.go) {
                        if (n.go.x !== undefined && n.go.y !== undefined)
                          setFocusWorld({ x: n.go.x, y: n.go.y, id: n.go.id ?? n.id });
                        setTab(n.go.tab);
                        setOpen(false);
                      }
                    }}
                    disabled={!n.go}
                  >
                    <b>
                      {n.kind === 'announce' && <AnnouncementIcon kind={n.tone ?? 'info'} size={16} />}{' '}
                      {n.title}
                    </b>
                    {n.text && <span>{n.text}</span>}
                    <small>{ago(n.at)}</small>
                  </button>
                  <button
                    className="bell-read"
                    onClick={() => read(n.id)}
                    title="Marquer comme lu"
                    aria-label="Marquer comme lu"
                  >
                    ✓
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
