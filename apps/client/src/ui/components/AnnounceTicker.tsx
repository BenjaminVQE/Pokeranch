import type { ChatMessage } from '@pokeranch/shared';
import { StarChip } from './StarChip';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useChat } from '../../stores/chat';
import { useUi } from '../../stores/ui';
import { Modal, PokeSprite } from './common';
import { SpeciesDetail } from './SpeciesDetail';

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const KEEP = 12;
/** Scroll speed, in pixels per second */
const SPEED = 55;
/** Old history may hold kinds that are no longer announced (overtakes, evolutions…) */
const SHOWN = new Set(['shiny', 'legendary', 'gym', 'tower', 'fusion', 'charm', 'achievement', 'weekly']);

function ago(iso: string, now: number) {
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  return `il y a ${Math.round(min / 60)} h`;
}

function Item({
  m,
  now,
  onSpecies,
}: {
  m: ChatMessage;
  now: number;
  onSpecies: (id: number, shiny: boolean) => void;
}) {
  const p = m.payload;
  const setProfile = useUi((s) => s.setProfile);
  const who = m.user?.id;
  return (
    <span className="ticker-item">
      <i className="ticker-dot" style={{ background: p?.parts?.hlColor ?? '#818cf8' }} />
      {p?.speciesId && (
        <button
          type="button"
          className="ticker-link"
          title="Voir le Pokémon"
          onClick={() => onSpecies(p.speciesId!, !!p.shiny)}
        >
          <PokeSprite id={p.speciesId} shiny={!!p.shiny} size={26} />
        </button>
      )}
      {p?.parts ? (
        <>
          {who ? (
            <button
              type="button"
              className="ticker-link ticker-who"
              title="Voir le profil"
              onClick={() => setProfile(who)}
            >
              {m.user?.pseudo}
            </button>
          ) : (
            <b className="ticker-who">Un dresseur</b>
          )}
          <span className="ticker-txt">{p.parts.before}</span>
          {p.speciesId ? (
            <button
              type="button"
              className="ticker-link"
              style={{ color: p.parts.hlColor }}
              title="Voir le Pokémon"
              onClick={() => onSpecies(p.speciesId!, !!p.shiny)}
            >
              {p.parts.hl}
            </button>
          ) : (
            <b style={{ color: p.parts.hlColor }}>{p.parts.hl}</b>
          )}
          {p.parts.after &&
            (stars(p.parts.after) ? (
              <span className="ticker-txt">
                en <StarChip n={stars(p.parts.after)} />
              </span>
            ) : (
              <span className="ticker-txt">{p.parts.after}</span>
            ))}
        </>
      ) : (
        <span>{m.content}</span>
      )}
      <small className="ticker-ago">{ago(m.createdAt, now)}</small>
    </span>
  );
}

/** « en 6 ★ » (or the older « en ★★★★★★ ») → 6, anything else → 0 */
const stars = (t: string) => Number(/^en (\d) ★$/.exec(t)?.[1]) || (/^en (★+)$/.exec(t)?.[1]?.length ?? 0);

/**
 * Band under the top bar of every page: rare announcements (shiny, Legendary / Mythical, high-value
 * achievements…) follow each other in a continuous loop, right to left. Hidden when nothing happened recently.
 */
export function AnnounceTicker() {
  const messages = useChat((s) => s.messages);
  const [now, setNow] = useState(() => Date.now());
  const [reps, setReps] = useState(2);
  const [setWidth, setSetWidth] = useState(0);
  // Few announcements that all fit in the band: they stay still, once (looping them would repeat the same ones side by side)
  const [fits, setFits] = useState(false);
  const bandRef = useRef<HTMLDivElement>(null);
  const setRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<{ id: number; shiny: boolean } | null>(null);
  const onSpecies = (id: number, shiny: boolean) => setView({ id, shiny });

  // The band is measured again when the window changes size
  const [vw, setVw] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setVw(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const items = messages
    .filter(
      (m) =>
        m.type === 'announce' &&
        SHOWN.has(m.payload?.kind ?? '') &&
        now - new Date(m.createdAt).getTime() < MAX_AGE_MS,
    )
    .slice(-KEEP)
    .reverse();
  const key = items.map((m) => m.id).join(',');

  // One copy of the set is measured; enough copies are rendered so the loop has no gap
  useLayoutEffect(() => {
    const w = setRef.current?.getBoundingClientRect().width ?? 0;
    const bw = bandRef.current?.clientWidth ?? 0;
    if (!w) return;
    setSetWidth(w);
    setFits(bw > 0 && w <= bw);
    setReps(Math.max(2, Math.ceil(bw / w) + 1));
  }, [key, vw]);

  if (!items.length) return null;
  return (
    <div className={`ticker ${fits ? 'still' : ''}`} ref={bandRef} role="status" aria-label="Annonces">
      <div
        className="ticker-track"
        style={
          {
            '--w': `${setWidth}px`,
            animationDuration: `${Math.max(8, setWidth / SPEED)}s`,
          } as React.CSSProperties
        }
      >
        {Array.from({ length: fits ? 1 : reps }, (_, i) => (
          <div key={i} className="ticker-set" ref={i === 0 ? setRef : undefined} aria-hidden={i > 0}>
            {items.map((m) => (
              <Item key={m.id} m={m} now={now} onSpecies={onSpecies} />
            ))}
          </div>
        ))}
      </div>
      {view && <SpeciesCard id={view.id} shiny={view.shiny} onClose={() => setView(null)} />}
    </div>
  );
}

function SpeciesCard({ id, shiny, onClose }: { id: number; shiny: boolean; onClose: () => void }) {
  return (
    <Modal onClose={onClose} className="detail-modal">
      <SpeciesDetail speciesId={id} shiny={shiny} />
    </Modal>
  );
}
