import { PATCH_NOTES, type PatchNoteKind } from '@pokeranch/shared';
import { useEffect } from 'react';
import { useMe } from '../../api/hooks';
import { useUi } from '../../stores/ui';
import { Modal } from './common';

const KEY = 'pokeranch.patchSeen';
const KIND: Record<PatchNoteKind, { label: string; cls: string }> = {
  new: { label: 'Nouveau', cls: 'new' },
  improved: { label: 'Amélioré', cls: 'improved' },
  fix: { label: 'Corrigé', cls: 'fix' },
  balance: { label: 'Équilibrage', cls: 'balance' },
};

const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const write = (id: string) => {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* private window: the notes will simply show again */
  }
};

/** Opens the patch notes by itself when a release the player has not read yet is out (once per release) */
export function PatchNotesHost() {
  const { patchNotes, setPatchNotes } = useUi();
  useEffect(() => {
    const latest = PATCH_NOTES[0]?.id;
    if (latest && read() !== latest) setPatchNotes('new');
  }, [setPatchNotes]);
  if (!patchNotes) return null;
  const seen = read();
  const unread = PATCH_NOTES.filter((n) => !seen || n.id > seen).slice(0, 3);
  const notes = patchNotes === 'new' && unread.length ? unread : PATCH_NOTES;
  const close = () => {
    if (PATCH_NOTES[0]) write(PATCH_NOTES[0].id);
    setPatchNotes(null);
  };
  return (
    <Modal onClose={close} className="patch-notes">
      <h3>
        {patchNotes === 'new'
          ? '✨ Nouveautés'
          : 'Toutes les notes de mise à jour (du plus récent au plus ancien)'}
      </h3>
      <div className="patch-list">
        {notes.map((n) => (
          <section key={n.id}>
            <header>
              <b>{n.title}</b>
              <small>{n.date}</small>
            </header>
            <ul>
              {n.items.map((it, i) => (
                <li key={i}>
                  <span className={`patch-tag ${KIND[it.kind].cls}`}>{KIND[it.kind].label}</span>
                  <span>{it.text}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="patch-actions">
        {patchNotes === 'new' && PATCH_NOTES.length > notes.length && (
          <button className="btn btn-ghost" onClick={() => setPatchNotes('all')}>
            Voir toutes les anciennes notes ({PATCH_NOTES.length - notes.length})
          </button>
        )}
        <button className="btn btn-red" onClick={close}>
          C’est noté !
        </button>
      </div>
    </Modal>
  );
}

/** « Nouveautés » link (footer / menu) */
export function PatchNotesLink({ className = 'link' }: { className?: string }) {
  const setPatchNotes = useUi((s) => s.setPatchNotes);
  const signedIn = !!useMe().data?.user;
  if (!signedIn) return null;
  return (
    <>
      <button className={className} onClick={() => setPatchNotes('all')}>
        Nouveautés
      </button>
      {' · '}
    </>
  );
}
