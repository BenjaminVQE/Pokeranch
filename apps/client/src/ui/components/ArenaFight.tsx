import {
  SUPPORTS,
  TOWER_BG,
  arenaAim,
  arenaReach,
  attackName,
  attackTier,
  damageAttack,
  getSpecies,
  isSupport,
  type ArenaAction,
  type ArenaEvent,
} from '@pokeranch/shared';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, ApiError } from '../../api/client';
import type { ArenaFightView, ArenaFighterView } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { backgroundUrl } from '../../lib/assets';
import { STATUS_HELP, STATUS_LABEL, statusIconUrl } from '../../lib/statusIcons';
import { confirmDialog } from '../../stores/confirm';
import { useUi } from '../../stores/ui';
import { PokeSprite, TypeBadge } from './common';

type Result = { won: boolean; arenaPoints: number; tokens: number };
interface TurnReply {
  fight: ArenaFightView;
  events: ArenaEvent[];
  result: Result | null;
}

const LINE_MS = 800;
const SPEEDS = [1, 2, 4];
const PACE_KEY = 'pokeranch.arena.speed';
/** The speed chosen last time (per viewer, a convenience) */
const readPace = () => {
  try {
    const v = Number(localStorage.getItem(PACE_KEY));
    return SPEEDS.includes(v) ? v : 1;
  } catch {
    return 1;
  }
};

/**
 * The 3 against 3 fight of the PvP Arena: choose what each of your Pokémon does, then watch the turn. The server plays
 * it; closing the window loses nothing (the fight waits, a limited time).
 */
export function ArenaFight({
  fight,
  onLeave,
  onOver,
}: {
  fight: ArenaFightView;
  /** Put the window away: the fight can be taken up again */
  onLeave: () => void;
  /** The fight is over and its result was read */
  onOver: () => void;
}) {
  const toast = useUi((s) => s.toast);
  const setArenaBusy = useUi((s) => s.setArenaBusy);
  useEffect(() => {
    setArenaBusy(true);
    return () => setArenaBusy(false);
  }, [setArenaBusy]);
  const [view, setView] = useState(fight);
  const [orders, setOrders] = useState<ArenaAction[]>([]);
  const [aiming, setAiming] = useState<string | null>(null);
  const [line, setLine] = useState('Que doivent faire tes Pokémon ?');
  const [lunge, setLunge] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [pace, setPace] = useState(readPace);
  const speed = useRef(pace);
  speed.current = pace;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const toOrder = view.mine.map((u, i) => ({ u, i })).filter((x) => x.u.hp > 0 && x.u.canAct);
  const current = toOrder.find((x) => !orders.some((o) => o.from === x.i)) ?? null;
  // The opponents the Pokémon being ordered can reach from its place
  const reach = current ? arenaReach(current.i, view.theirs) : [];
  const left = Math.max(0, Math.floor((new Date(view.expiresAt).getTime() - now) / 1000));

  const send = async (actions: ArenaAction[]) => {
    setPlaying(true);
    setAiming(null);
    try {
      const r = await api.post<TurnReply>('/api/arena/turn', { turn: view.turn, actions });
      for (const e of r.events) {
        if (!alive.current) return;
        if (e.text) setLine(e.text);
        if (e.act) {
          setLunge(`${e.side}-${e.idx}`);
          sfx.click();
        }
        setView((v) => {
          const key = e.side === 0 ? 'mine' : 'theirs';
          return {
            ...v,
            [key]: v[key].map((u, k) =>
              k === e.idx
                ? {
                    ...u,
                    ...(e.hp !== undefined ? { hp: e.hp } : {}),
                    ...(e.badge !== undefined ? { status: e.badge } : {}),
                  }
                : u,
            ),
          };
        });
        await new Promise((res) => setTimeout(res, LINE_MS / speed.current));
        setLunge(null);
      }
      setView(r.fight);
      setOrders([]);
      if (r.result) {
        setResult(r.result);
        if (r.result.won) sfx.fanfare();
        else sfx.error();
      } else setLine('Que doivent faire tes Pokémon ?');
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
      // (the fight ended meanwhile: time ran out, or it was given up elsewhere)
      if (e instanceof ApiError && e.status === 404) onOver();
      setOrders([]);
    } finally {
      if (alive.current) setPlaying(false);
    }
  };

  const order = (attack: string, target: number) => {
    if (!current) return;
    const next = [...orders, { from: current.i, attack, target }];
    setOrders(next);
    setAiming(null);
    if (next.length === toOrder.length) void send(next);
  };
  const choose = (attack: string) => {
    sfx.click();
    // A target is asked for only when there is a choice to make
    if (arenaAim(attack) === 'foe' && reach.length > 1) setAiming(attack);
    else order(attack, reach[0] ?? 0);
  };
  const giveUp = async () => {
    const ok = await confirmDialog('Le combat compte comme une défaite.', {
      title: 'Abandonner ?',
      confirmLabel: 'Abandonner',
      danger: true,
    });
    if (!ok) return;
    try {
      const r = await api.post<{ result: Result }>('/api/arena/forfeit');
      setResult(r.result);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
    }
  };

  const unit = (u: ArenaFighterView, side: 0 | 1, i: number) => {
    const s = getSpecies(u.speciesId);
    const pct = (u.hp / u.maxHp) * 100;
    const targetable = side === 1 && aiming !== null && reach.includes(i);
    const tooFar = side === 1 && aiming !== null && u.hp > 0 && !reach.includes(i);
    return (
      <button
        key={i}
        type="button"
        className={`af-unit ${u.hp <= 0 ? 'ko' : ''} ${targetable ? 'target' : ''} ${tooFar ? 'far' : ''} ${side === 0 && current?.i === i && !playing ? 'turn' : ''} ${lunge === `${side}-${i}` ? `lunge-${side}` : ''}`}
        aria-disabled={!targetable}
        onClick={() => targetable && order(aiming!, i)}
      >
        <span className="af-box">
          <span className="af-name">
            {s.name}
            {u.status && (
              <span className="af-status">
                <img src={statusIconUrl(u.status)} alt={STATUS_LABEL[u.status]} width={20} height={20} />
                <span className="af-tip" role="tooltip">
                  <b>{STATUS_LABEL[u.status]}</b>
                  {STATUS_HELP[u.status]}
                </span>
              </span>
            )}
          </span>
          <span className="af-hp">
            <i
              style={{
                width: `${pct}%`,
                background: pct > 50 ? '#22c55e' : pct > 20 ? '#eab308' : '#ef4444',
              }}
            />
          </span>
          <small>
            {u.hp} / {u.maxHp}
          </small>
        </span>
        <PokeSprite id={u.speciesId} shiny={u.shiny} size={110} />
      </button>
    );
  };

  return createPortal(
    <div className="arena-fight" role="dialog" aria-label="Combat d’arène">
      <div className="af-window" style={{ backgroundImage: `url(${backgroundUrl(TOWER_BG)})` }}>
        <div className="af-top">
          <span>
            Contre <b>{view.opponent}</b> · tour {view.turn}
            {!result && ` · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
          </span>
          <span className="af-top-actions">
            {SPEEDS.map((v) => (
              <button
                key={v}
                className={`btn btn-ghost small ${pace === v ? 'active' : ''}`}
                aria-pressed={pace === v}
                onClick={() => {
                  setPace(v);
                  try {
                    localStorage.setItem(PACE_KEY, String(v));
                  } catch {
                    /* private window */
                  }
                }}
              >
                ×{v}
              </button>
            ))}
            {!result && (
              <>
                <button className="btn btn-ghost small" disabled={playing} onClick={onLeave}>
                  Reprendre plus tard
                </button>
                <button className="btn btn-red small" disabled={playing} onClick={() => void giveUp()}>
                  Abandonner
                </button>
              </>
            )}
          </span>
        </div>
        <div className="af-row theirs">{view.theirs.map((u, i) => unit(u, 1, i))}</div>
        <div className="af-row mine">{view.mine.map((u, i) => unit(u, 0, i))}</div>
        <div className="af-panel">
          {result ? (
            <div className="af-result">
              <h2 className={result.won ? 'win' : 'lose'}>{result.won ? 'VICTOIRE !' : 'Défaite…'}</h2>
              <p>
                {result.arenaPoints > 0 ? '+' : ''}
                {result.arenaPoints} points d’arène
                {result.tokens > 0 && ` · +${result.tokens} 🎟`}
              </p>
              <button className="btn btn-red" onClick={onOver}>
                Continuer
              </button>
            </div>
          ) : playing || (!current && toOrder.length > 0) ? (
            <p className="af-line" aria-live="polite">
              {line}
            </p>
          ) : !current ? (
            <>
              <p className="af-line">Aucun de tes Pokémon ne peut agir ce tour-ci.</p>
              <button className="btn btn-gold" onClick={() => void send([])}>
                Continuer
              </button>
            </>
          ) : (
            <>
              <p className="af-line">
                {aiming
                  ? `${attackName(aiming)} : clique sur l’adversaire visé`
                  : `Que doit faire ${getSpecies(current.u.speciesId).name} ?`}
              </p>
              <div className="af-moves">
                {current.u.choices.map((id) => {
                  const move = isSupport(id) ? null : damageAttack(id);
                  const aim = arenaAim(id);
                  return (
                    <button
                      key={id}
                      className={`af-move ${aiming === id ? 'on' : ''}`}
                      onClick={() => choose(id)}
                    >
                      <span className={`arena-tier tier-${attackTier(id)}`}>{attackTier(id)}</span>
                      <span>
                        <b>{attackName(id)}</b>
                        <small>
                          {move ? (
                            <>
                              <TypeBadge type={move.type} small /> {move.power} · préc. {move.accuracy}
                              {aim === 'foes' ? ' · tous les adversaires à portée' : ''}
                              {move.recharge ? ' · repos ensuite' : ''}
                              {move.recoil ? ' · contrecoup' : ''}
                              {move.drop ? ' · baisse ses stats' : ''}
                            </>
                          ) : isSupport(id) ? (
                            `${SUPPORTS[id].description} (une fois)`
                          ) : null}
                        </small>
                      </span>
                    </button>
                  );
                })}
              </div>
              {(orders.length > 0 || aiming) && (
                <button
                  className="btn btn-ghost small"
                  onClick={() => {
                    if (aiming) setAiming(null);
                    else setOrders(orders.slice(0, -1));
                  }}
                >
                  ← Retour
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
