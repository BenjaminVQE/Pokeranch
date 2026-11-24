import { ANNOUNCEMENT_KINDS } from '@pokeranch/shared';
import { useState } from 'react';
import { useAnnouncements, useMe } from '../../api/hooks';
import { useUi } from '../../stores/ui';
import { Modal } from './common';

const KEY = 'pokeranch.announcementsSeen';

/** id → the revision the player closed (an admin's « Réafficher » raises the revision) */
const readSeen = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
};
const writeSeen = (seen: Record<string, number>) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    /* private window: the announcement will simply show again */
  }
};

/** Opens the announcements of the admins one after the other, each once per player */
export function AnnouncementHost() {
  const { data: me } = useMe();
  const { data } = useAnnouncements(!!me?.user);
  const patchNotesOpen = useUi((s) => !!s.patchNotes);
  // Closed in this session even when the browser cannot store it
  const [closed, setClosed] = useState<Record<string, number>>({});
  if (!me?.user || patchNotesOpen) return null;
  const seen = { ...readSeen(), ...closed };
  const next = data?.items.find((a) => (seen[a.id] ?? 0) < a.rev);
  if (!next) return null;
  const close = () => {
    const done = { ...readSeen(), [next.id]: next.rev };
    // Forget the announcements an admin deleted, so the list does not grow forever
    const ids = new Set(data?.items.map((a) => a.id));
    for (const id of Object.keys(done)) if (!ids.has(id)) delete done[id];
    writeSeen(done);
    setClosed((c) => ({ ...c, [next.id]: next.rev }));
  };
  const k = ANNOUNCEMENT_KINDS[next.kind];
  return (
    <Modal onClose={close} className={`announcement ${next.kind}`}>
      <h3>
        {k.icon} {next.title}
      </h3>
      <p className="announcement-body">{next.body}</p>
      <div className="patch-actions">
        <button className="btn btn-red" onClick={close}>
          Compris
        </button>
      </div>
    </Modal>
  );
}
