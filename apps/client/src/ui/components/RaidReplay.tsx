import { BALLS, FORM_ITEM_BY_SLUG, type BallType } from '@pokeranch/shared';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { RaidResultView } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { PhaserOverlay } from '../../game/PhaserOverlay';
import { RaidScene } from '../../game/RaidScene';
import { useUi } from '../../stores/ui';
import { ItemIcon, PokeSprite } from './common';

// ---- Entrance + replay ------------------------------------------------------------------------------------------------

const ENTRANCE_MS = 2500;

export function RaidReplay(props: { r: RaidResultView; me?: string; onClose: () => void }) {
  // In the body, so that it covers the whole screen even when opened from a window (the World map's crystal)
  return createPortal(<RaidReplayInner {...props} />, document.body);
}

function RaidReplayInner({ r, me, onClose }: { r: RaidResultView; me?: string; onClose: () => void }) {
  // Tells the rest of the game that a fight is on (the cinematics wait for it to be over)
  useEffect(() => {
    useUi.getState().setRaidReplay(true);
    return () => useUi.getState().setRaidReplay(false);
  }, []);
  const [phase, setPhase] = useState<'entrance' | 'battle' | 'summary'>('entrance');
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef({ value: 1 });

  useEffect(() => {
    if (phase !== 'entrance') return;
    sfx.reveal(4);
    const id = setTimeout(() => setPhase('battle'), ENTRANCE_MS);
    return () => clearTimeout(id);
  }, [phase]);

  if (phase === 'entrance')
    return (
      <div className="raid-entrance" role="status">
        <div className="raid-ring-halo" />
        <div className="raid-ring" />
        <p className="raid-warn">{r.nightmare ? 'Le Cauchemar s’éveille…' : 'Une faille s’ouvre…'}</p>
      </div>
    );

  return (
    <div className="overlay battle-overlay">
      {phase === 'battle' && <div className="raid-whitefade" />}
      <div className="battle-window">
        {phase === 'battle' ? (
          <>
            <PhaserOverlay
              scene={RaidScene}
              data={{ r, speed: speedRef.current, onDone: () => setPhase('summary') }}
            />
            <div className="battle-controls">
              {[1, 2, 4].map((s) => (
                <button
                  key={s}
                  className={`btn btn-ghost small ${speed === s ? 'active' : ''}`}
                  onClick={() => {
                    speedRef.current.value = s;
                    setSpeed(s);
                  }}
                >
                  ×{s}
                </button>
              ))}
            </div>
          </>
        ) : (
          <RaidSummary r={r} me={me} onClose={onClose} />
        )}
      </div>
    </div>
  );
}

function RaidSummary({ r, me, onClose }: { r: RaidResultView; me?: string; onClose: () => void }) {
  const mine = r.me;
  const balls = Object.entries(r.balls).filter(([, q]) => q) as [BallType, number][];
  useEffect(() => {
    [0, 4, 7, 12].forEach((s, i) => setTimeout(() => sfx.coin(s), 200 + i * 110));
    if (mine.formItem) setTimeout(() => sfx.reveal(5), 900);
  }, [mine.formItem]);
  return (
    <>
      <div className="battle-result raid-result">
        <h2 className="win">{r.tierLabel.toUpperCase()} !</h2>
        <div className="raid-dmg">
          <b>{r.result.damage.toLocaleString('fr-FR')}</b> dégâts d’équipe{' '}
          <em>
            ({r.pct} % {r.nightmare ? 'du Cauchemar' : 'de la Chimère'})
          </em>
        </div>
        {mine.record && <div className="badge-won">🏆 Nouveau record personnel !</div>}
        {mine.helper && (
          <div className="raid-helping">
            🤝 Merci pour ton aide ! Tu étais en soutien : pas de récompense ni de classement pour toi.
          </div>
        )}
        <div className="raid-contrib">
          {r.members.map((m, k) => (
            <div key={m.userId} className={m.userId === me ? 'me' : ''}>
              <PokeSprite id={m.speciesId} shiny={m.shiny} size={48} />
              <small>
                {m.helper ? '🤝 ' : ''}
                {m.pseudo}
              </small>
              <b>{r.result.byMember[k]!.toLocaleString('fr-FR')}</b>
            </div>
          ))}
        </div>
        {!mine.helper && (
          <div className="loot">
            <span className="pokedollars">+{r.pokedollars.toLocaleString('fr-FR')} ₽</span>
            {!!r.baies && (
              <span className="loot-ball">
                +{r.baies.toLocaleString('fr-FR')} <ItemIcon slug="oran-berry" size={26} /> Baies
              </span>
            )}
            {balls.map(([b, q]) => (
              <span key={b} className="loot-ball">
                +{q} <ItemIcon slug={BALLS[b].itemSlug} size={28} />
              </span>
            ))}
          </div>
        )}
        {mine.formItem && (
          <div className="raid-drop">
            <ItemIcon slug={mine.formItem} size={48} />
            <span>
              Objet rare trouvé : <b>{FORM_ITEM_BY_SLUG[mine.formItem]?.name ?? mine.formItem}</b> !
            </span>
          </div>
        )}
        <p className="hint">
          {mine.attemptsLeft > 0
            ? `Il te reste ${mine.attemptsLeft} tentative(s) aujourd’hui.`
            : 'Plus de tentative aujourd’hui : tu peux encore aider les autres en soutien.'}
        </p>
        <button className="btn btn-red big" onClick={onClose}>
          Continuer
        </button>
      </div>
    </>
  );
}
