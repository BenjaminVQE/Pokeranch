import { ANNOUNCEMENT_KINDS, type Announcement } from '@pokeranch/shared';
import { useEffect, useState } from 'react';
import { useAnnouncements, useMe } from '../../api/hooks';
import { useNotifs } from '../../stores/notifications';
import { CloseButton } from './common';

/** How long the card stays: a little more for a long message (the bell keeps the text anyway) */
const showMs = (a: Announcement) => Math.min(20_000, 7_000 + a.body.length * 40);

/**
 * The admins' announcements never block the game: a card slides in at the top right, goes away by itself after a while
 * (or when closed), and the announcement stays in the notification bell until the player marks it as read.
 * Each announcement (and each « Réafficher ») is pushed to the bell once, so a player never gets it twice.
 */
export function AnnouncementHost() {
  const { data: me } = useMe();
  const { data } = useAnnouncements(!!me?.user);
  const push = useNotifs((s) => s.push);
  const [queue, setQueue] = useState<Announcement[]>([]);

  useEffect(() => {
    if (!data) return;
    const fresh: Announcement[] = [];
    for (const a of data.items) {
      const id = `announce:${a.id}:${a.rev}`;
      if (useNotifs.getState().seen.includes(id)) continue;
      push({
        id,
        kind: 'announce',
        title: `${ANNOUNCEMENT_KINDS[a.kind].icon} ${a.title}`,
        text: a.body,
      });
      fresh.push(a);
    }
    if (fresh.length) setQueue((q) => [...q, ...fresh]);
  }, [data, push]);

  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => setQueue((q) => q.slice(1)), showMs(current));
    return () => clearTimeout(t);
  }, [current]);
  if (!current) return null;
  return (
    <aside className={`announce-toast k-${current.kind}`} role="status" aria-live="polite">
      <b>
        {ANNOUNCEMENT_KINDS[current.kind].icon} {current.title}
      </b>
      <p>{current.body}</p>
      <small>Elle reste dans tes notifications 🔔</small>
      <CloseButton className="announce-close" onClick={() => setQueue((q) => q.slice(1))} />
    </aside>
  );
}
