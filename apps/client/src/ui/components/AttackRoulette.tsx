import { useQueryClient } from '@tanstack/react-query';
import {
  ARENA_TIERS,
  arenaPoolOf,
  attackName,
  attackTier,
  damageAttack,
  getSpecies,
  isSupport,
  rerollCost,
  rerollTokens,
  type ArenaTier,
} from '@pokeranch/shared';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { usePatchPlayer, usePlayer } from '../../api/hooks';
import { sfx } from '../../audio/sfx';
import { confirmDialog } from '../../stores/confirm';
import { useUi } from '../../stores/ui';
import { MoveClassBadge, TypeBadge } from './common';

/** Height of a line of a reel (see `.rl-item`) and how many go by before the result */
const ITEM = 64;
const BEFORE = 30;
const TITLE: Record<ArenaTier, string> = { C: 'Commune', B: 'Rare', A: 'Épique !', S: 'LÉGENDAIRE !' };

function Item({ id }: { id: string }) {
  const tier = attackTier(id);
  const move = isSupport(id) ? null : damageAttack(id);
  return (
    <div className={`rl-item rl-${tier}`}>
      <span className={`arena-tier tier-${tier}`}>{tier}</span>
      <b>{attackName(id)}</b>
      {move ? (
        <span className="rl-badges">
          <TypeBadge type={move.type} small />
          <MoveClassBadge category={move.category} />
        </span>
      ) : (
        <small>Statut</small>
      )}
    </div>
  );
}

/**
 * One reel. `spin` false: it stands on `result`. `spin` true (mounted anew for each draw): it scrolls upward and stops
 * on it, in the middle line.
 */
function Reel({
  speciesId,
  result,
  spin,
  ms,
  onStop,
}: {
  speciesId: number;
  result: string;
  spin: boolean;
  ms: number;
  onStop: () => void;
}) {
  const items = useMemo(() => {
    const pool = arenaPoolOf(speciesId);
    const any = () => pool[Math.floor(Math.random() * pool.length)] ?? result;
    return [...Array.from({ length: spin ? BEFORE : 1 }, any), result, any()];
  }, [speciesId, result, spin]);
  const [run, setRun] = useState(false);
  const [stopped, setStopped] = useState(false);
  const tier = attackTier(result);
  const stop = useRef(onStop);
  stop.current = onStop;

  useEffect(() => {
    if (!spin) return;
    // (one frame after the reel is on screen, so that the movement is drawn)
    const start = requestAnimationFrame(() => requestAnimationFrame(() => setRun(true)));
    // the clicks of the wheel, slower and slower
    const ticks: number[] = [];
    for (let t = 80, gap = 80; t < ms - 150; t += gap, gap *= 1.12)
      ticks.push(window.setTimeout(() => sfx.click(), t));
    const end = window.setTimeout(() => {
      setStopped(true);
      sfx.reveal(ARENA_TIERS.indexOf(tier) + 1);
      stop.current();
    }, ms);
    return () => {
      cancelAnimationFrame(start);
      ticks.forEach(clearTimeout);
      clearTimeout(end);
    };
  }, [spin, ms, tier]);

  return (
    <div className={`rl-reel ${stopped ? `done done-${tier}` : ''}`}>
      <div className="rl-window">
        <div
          className="rl-strip"
          style={
            {
              transform: `translateY(${spin && run ? -(BEFORE - 1) * ITEM : 0}px)`,
              transitionDuration: `${ms}ms`,
            } as CSSProperties
          }
        >
          {items.map((id, i) => (
            <Item key={i} id={id} />
          ))}
        </div>
        <span className="rl-line" aria-hidden />
      </div>
      {stopped && (
        <>
          <span className="rl-burst" aria-hidden>
            {Array.from({ length: tier === 'S' ? 18 : tier === 'A' ? 12 : 0 }, (_, i) => (
              <i key={i} style={{ '--a': `${(360 / (tier === 'S' ? 18 : 12)) * i}deg` } as CSSProperties} />
            ))}
          </span>
          <strong className="rl-title">{TITLE[tier]}</strong>
        </>
      )}
    </div>
  );
}

const nf = (n: number) => n.toLocaleString('fr-FR');

/**
 * The reroll window of a Pokémon's two attacks: lock one if wanted, pay, watch the wheel of each attack drawn, and start
 * again from there. The stronger the tier that comes out, the louder.
 */
export function AttackRoulette({
  speciesId,
  attacks,
  tokens: owned,
  onClose,
}: {
  speciesId: number;
  attacks: string[];
  /** Arena tokens of the player when the window opens */
  tokens: number;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const patch = usePatchPlayer();
  const setArenaBusy = useUi((s) => s.setArenaBusy);
  useEffect(() => {
    setArenaBusy(true);
    return () => setArenaBusy(false);
  }, [setArenaBusy]);
  const { data: player } = usePlayer();
  const [current, setCurrent] = useState(attacks);
  const [locked, setLocked] = useState<string | null>(null);
  const [tokens, setTokens] = useState(owned);
  // The draw being shown: its number, and which attacks it turned (the locked one stays still)
  const [draw, setDraw] = useState<{ n: number; turned: string[] }>({ n: 0, turned: [] });
  const [stopped, setStopped] = useState(0);
  const [busy, setBusy] = useState(false);
  const spinning = draw.n > 0 && stopped < draw.turned.length;
  const done = draw.n > 0 && !spinning;
  const best = Math.max(0, ...draw.turned.map((id) => ARENA_TIERS.indexOf(attackTier(id))));
  const cost = rerollCost(locked);
  const poor = !!player && player.pokedollars < cost;
  const tokenCost = rerollTokens(locked);
  const nothingElse = arenaPoolOf(speciesId).every((id) => current.includes(id));

  const reroll = async (pay: 'money' | 'tokens') => {
    // A legendary attack is not thrown away by a click made too fast
    const lost = current.find((id) => id !== locked && attackTier(id) === 'S');
    if (
      lost &&
      !(await confirmDialog(`${attackName(lost)} (tier S) n’est pas verrouillée : elle sera remplacée.`, {
        title: 'Relancer quand même ?',
        confirmLabel: pay === 'money' ? `Payer ${nf(cost)} ₽` : `Payer ${tokenCost} jetons`,
      }))
    )
      return;
    setBusy(true);
    try {
      const r = await api.post<{ attacks: string[]; pokedollars: number; tokens: number }>(
        '/api/arena/reroll',
        {
          speciesId,
          keep: locked,
          pay,
          idempotencyKey: newIdempotencyKey(),
        },
      );
      patch({ pokedollars: r.pokedollars });
      setTokens(r.tokens);
      setStopped(0);
      setDraw((d) => ({ n: d.n + 1, turned: r.attacks.filter((id) => id !== locked) }));
      setCurrent(r.attacks);
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    void qc.invalidateQueries({ queryKey: ['arena'] });
    onClose();
  };

  return createPortal(
    <div
      className={`overlay rl-overlay ${done ? `rl-best-${ARENA_TIERS[best]}` : ''}`}
      role="dialog"
      aria-label="Relancer les attaques"
    >
      <div className="rl-box">
        <h3>Attaques de {getSpecies(speciesId).name}</h3>
        <div className="rl-reels">
          {current.map((id) => {
            const turned = draw.turned.includes(id);
            return (
              <div key={`${draw.n}-${id}`} className={`rl-slot ${locked === id ? 'kept' : ''}`}>
                <Reel
                  speciesId={speciesId}
                  result={id}
                  spin={turned}
                  ms={2400 + Math.max(0, draw.turned.indexOf(id)) * 900}
                  onStop={() => setStopped((n) => n + 1)}
                />
                <button
                  className={`btn small ${locked === id ? 'btn-gold' : 'btn-ghost'}`}
                  disabled={spinning || busy}
                  aria-pressed={locked === id}
                  onClick={() => {
                    sfx.click();
                    setLocked(locked === id ? null : id);
                  }}
                >
                  {locked === id ? '🔒 Verrouillée' : '🔓 Verrouiller'}
                </button>
              </div>
            );
          })}
        </div>
        <div className="rl-pay">
          <button
            className="btn btn-red big"
            disabled={busy || spinning || poor || nothingElse}
            onClick={() => void reroll('money')}
          >
            🎲 {locked ? 'Relancer l’autre' : 'Relancer les 2'} · {nf(cost)} ₽
          </button>
          <button
            className="btn btn-gold big"
            disabled={busy || spinning || tokens < tokenCost || nothingElse}
            onClick={() => void reroll('tokens')}
          >
            🎟 {tokenCost} jetons
          </button>
        </div>
        <small className="rl-note">
          {nothingElse
            ? 'Ce Pokémon n’a pas d’autre attaque à apprendre.'
            : player
              ? `Tu as ${nf(player.pokedollars)} ₽ et ${tokens} jeton${tokens > 1 ? 's' : ''}.`
              : ''}
        </small>
        <button className="btn btn-ghost" disabled={spinning || busy} onClick={close}>
          Fermer
        </button>
      </div>
    </div>,
    document.body,
  );
}
