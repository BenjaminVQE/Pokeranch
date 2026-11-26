import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FORM_ITEM_BY_SLUG, FOSSILS, MINING, getSpecies, type MiningTool } from '@pokeranch/shared';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { sfx } from '../../audio/sfx';
import { useUi } from '../../stores/ui';
import { ItemIcon, PokeSprite } from '../components/common';

interface FoundItem {
  index: number;
  kind: 'fossil' | 'mineral' | 'item';
  id: string;
  cells: number[];
  label: string;
  item: string;
  speciesId?: number;
  value?: number;
}
interface Gains {
  pokedollars: number;
  fossils: { speciesId: number; shiny: boolean; isNew: boolean }[];
  items: string[];
}
interface DigView {
  id: string;
  status: 'active' | 'done' | 'collapsed';
  width: number;
  height: number;
  wall: number;
  wallMax: number;
  layers: number[];
  reveal: ({ item: string; size: number; ox: number; oy: number } | null)[];
  found: FoundItem[];
  total: number;
  gains: Gains | null;
}
interface MiningState {
  digsLeft: number;
  dailyDigs: number;
  /** When the digs of the day come back */
  resetsAt: string;
  session: DigView | null;
}

const nf = (n: number) => n.toLocaleString('fr-FR');
const clock = (ms: number) => {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/**
 * The mine (first version): dig a wall with a pickaxe or a hammer, find minerals (money) and fossils (a Pokémon of the
 * fossil lines, which no longer come out of the Balls).
 */
export function MiningPage() {
  const qc = useQueryClient();
  const { toast } = useUi();
  const { data } = useQuery({ queryKey: ['mining'], queryFn: () => api.get<MiningState>('/api/mining') });
  const [tool, setTool] = useState<MiningTool>('pick');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<DigView | null>(null);
  const [shake, setShake] = useState(0);
  // Time left before the digs of the day come back (counted down every second)
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const untilReset = data ? Date.parse(data.resetsAt) - now : 0;
  useEffect(() => {
    if (data && data.digsLeft <= 0 && untilReset <= 0) void qc.invalidateQueries({ queryKey: ['mining'] });
  }, [data, untilReset, qc]);

  const setSession = (session: DigView | null) =>
    qc.setQueryData<MiningState>(['mining'], (old) => (old ? { ...old, session } : old));
  const refreshAll = () => {
    for (const k of ['mining', 'player', 'collection', 'pokedex', 'bag'])
      void qc.invalidateQueries({ queryKey: [k] });
  };
  const fail = (e: unknown) => {
    sfx.error();
    toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
  };

  if (!data) return <div className="loading">Chargement…</div>;
  const s = data.session;

  const start = async () => {
    setBusy(true);
    try {
      const r = await api.post<MiningState>('/api/mining/start', {});
      setLast(null);
      qc.setQueryData(['mining'], r);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const dig = async (x: number, y: number) => {
    if (!s || s.status !== 'active' || busy) return;
    setBusy(true);
    try {
      const v = await api.post<DigView>(`/api/mining/${s.id}/hit`, { tool, x, y });
      setShake((n) => n + 1);
      sfx.bounce(0);
      if (v.gains && (v.gains.pokedollars || v.gains.fossils.length || v.gains.items.length)) {
        for (const slug of v.gains.items)
          toast(`Objet rare trouvé ! ${FORM_ITEM_BY_SLUG[slug]?.name ?? slug} est dans ton Sac.`, 'success');
        if (v.gains.items.length) sfx.fanfare();
        if (v.gains.fossils.length) {
          sfx.fanfare();
          for (const f of v.gains.fossils)
            toast(
              `Fossile trouvé ! ${getSpecies(f.speciesId).name} rejoint ta collection${f.isNew ? ' (nouveau)' : ''}.`,
              'success',
            );
        } else if (v.gains.pokedollars) {
          sfx.coin(2);
        }
        if (v.gains.pokedollars) toast(`+${nf(v.gains.pokedollars)} ₽`, 'success');
        refreshAll();
      }
      if (v.status !== 'active') {
        setLast(v);
        setSession(null);
        refreshAll();
      } else setSession(v);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const leave = async () => {
    if (!s) return;
    try {
      const v = await api.post<DigView>(`/api/mining/${s.id}/finish`, {});
      setLast(v);
      setSession(null);
      refreshAll();
    } catch (e) {
      fail(e);
    }
  };

  const foundAt = new Map<number, FoundItem>();
  for (const f of s?.found ?? []) for (const c of f.cells) foundAt.set(c, f);
  const cracked = s ? 6 + 94 * (1 - s.wall / s.wallMax) : 0;

  return (
    <div className="page mine-page">
      <h2>La mine</h2>
      <p className="mine-intro">
        Creuse la paroi pour trouver des <b>minerais</b> (revendus en Pokédollars) et des <b>fossiles</b> : un
        fossile te donne un Pokémon préhistorique, qui n’existe plus dans les Balls. Très rarement, un objet
        de forme (Méga-Gemme, Plaque, Orbe) y est aussi enfoui. La fissure en haut grandit à chaque coup :
        quand elle arrive au bout, la paroi s’effondre. Elle ne tient que quelques dizaines de coups : frappe
        où tu as vu un morceau d’objet, pas au hasard.
      </p>

      {!s && (
        <section className="mine-menu">
          {last && (
            <div className="mine-result">
              <h3>{last.status === 'collapsed' ? 'La paroi s’est effondrée !' : 'Fouille terminée'}</h3>
              <p>
                {last.found.length} trésor{last.found.length > 1 ? 's' : ''} sur {last.total} trouvé
                {last.found.length > 1 ? 's' : ''}.
              </p>
              <div className="mine-found">
                {last.found.map((f) => (
                  <span key={f.index} title={f.label}>
                    {f.kind === 'fossil' ? (
                      <PokeSprite id={f.speciesId!} size={48} />
                    ) : (
                      <ItemIcon slug={f.item} size={32} />
                    )}
                    <small>
                      {f.kind === 'fossil'
                        ? getSpecies(f.speciesId!).name
                        : f.kind === 'item'
                          ? f.label
                          : `+${f.value} ₽`}
                    </small>
                  </span>
                ))}
              </div>
            </div>
          )}
          <p>
            Fouilles restantes aujourd’hui : <b>{data.digsLeft}</b> / {data.dailyDigs}
          </p>
          {data.digsLeft <= 0 && (
            <p className="mine-timer">
              Nouvelles fouilles dans <b>{clock(untilReset)}</b>
            </p>
          )}
          <button className="btn btn-red" disabled={busy || data.digsLeft <= 0} onClick={() => void start()}>
            {data.digsLeft <= 0 ? 'Reviens demain' : 'Creuser une paroi'}
          </button>
          <details className="mine-fossils">
            <summary>Fossiles à trouver</summary>
            <div className="mine-found">
              {FOSSILS.map((f) => (
                <span key={f.speciesId} title={f.label}>
                  <ItemIcon slug={f.item} size={36} />
                  <small>{getSpecies(f.speciesId).name}</small>
                </span>
              ))}
            </div>
          </details>
        </section>
      )}

      {s && (
        <section className="mine-console">
          <div className="mine-screen">
            <div className="mine-top" title={`Solidité de la paroi : ${s.wall} / ${s.wallMax}`}>
              <svg
                className="mine-crack"
                viewBox="0 0 400 40"
                preserveAspectRatio="none"
                style={{ clipPath: `inset(0 0 0 ${100 - cracked}%)` }}
                aria-hidden
              >
                <path d="M0 20 L20 8 L40 28 L60 8 L80 28 L100 8 L120 28 L140 8 L160 28 L180 8 L200 28 L220 8 L240 28 L260 8 L280 28 L300 8 L320 28 L340 8 L360 28 L380 8 L400 20" />
              </svg>
            </div>
            <div key={shake} className="mine-grid" style={{ gridTemplateColumns: `repeat(${s.width}, 1fr)` }}>
              {s.layers.map((l, i) => {
                const x = i % s.width;
                const y = Math.floor(i / s.width);
                const r = s.reveal[i];
                const f = foundAt.get(i);
                return (
                  <button
                    key={i}
                    className={`mine-tile ${l > 0 ? `rock l${l} v${(x * 7 + y * 3) % 4}` : 'clear'} ${f ? 'found' : ''}`}
                    disabled={busy || s.status !== 'active' || (l === 0 && tool === 'pick')}
                    onClick={() => void dig(x, y)}
                    aria-label={l > 0 ? `Roche (${l})` : 'Case dégagée'}
                  >
                    {l === 0 && r && (
                      <span
                        className="mine-item"
                        style={{
                          backgroundImage: `url(/assets/items/${r.item}.png)`,
                          backgroundSize: `${r.size * 100}% ${r.size * 100}%`,
                          backgroundPosition:
                            r.size > 1
                              ? `${(r.ox / (r.size - 1)) * 100}% ${(r.oy / (r.size - 1)) * 100}%`
                              : 'center',
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <aside className="mine-side">
            <button
              className={`mine-tool hammer ${tool === 'hammer' ? 'on' : ''}`}
              onClick={() => setTool('hammer')}
              title="Marteau : 5 cases en croix, use vite la paroi (−7)"
              aria-label="Marteau"
            >
              <svg viewBox="0 0 48 48" aria-hidden>
                {/* Sledgehammer: wooden handle, steel head across its end with two darker faces */}
                <path d="M7 43 L31 19" className="wood" />
                <g transform="rotate(45 31 17)">
                  <rect x="15" y="10" width="32" height="14" rx="2" className="steel" />
                  <rect x="15" y="10" width="6" height="14" rx="2" className="face" />
                  <rect x="41" y="10" width="6" height="14" rx="2" className="face" />
                  <rect x="22" y="12" width="18" height="3" rx="1.5" className="shine" />
                </g>
              </svg>
              <small>5 cases · −{MINING.tools.hammer.cost}</small>
            </button>
            <button
              className={`mine-tool pick ${tool === 'pick' ? 'on' : ''}`}
              onClick={() => setTool('pick')}
              title="Pioche : une case, use peu la paroi (−2)"
              aria-label="Pioche"
            >
              <svg viewBox="0 0 48 48" aria-hidden>
                {/* Pickaxe: wooden handle and a curved steel head with two points */}
                <path d="M7 43 L30 20" className="wood" />
                <path d="M9 12 Q40 2 44 36 Q32 17 9 12 Z" className="steel" />
                <path d="M13 13 Q36 8 41 29" className="shine-line" />
              </svg>
              <small>1 case · −{MINING.tools.pick.cost}</small>
            </button>
            <div className="mine-info">
              Trésors
              <b>
                {s.found.length} / {s.total}
              </b>
            </div>
            <button className="btn btn-ghost small" onClick={() => void leave()}>
              Quitter
            </button>
          </aside>
        </section>
      )}
    </div>
  );
}
