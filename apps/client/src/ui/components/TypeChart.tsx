import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { TYPES, TYPE_BY_SLUG, type TypeSlug } from '@pokeranch/shared';
import { useTypeChart } from '../../stores/typeChart';
import { useUi } from '../../stores/ui';

/** Pages that belong to the « Pokémon » section: the chart is shown there even when it is not pinned */
const POKEMON_TABS = ['collection', 'pokedex'];

const ROW = { gridTemplateColumns: `repeat(${TYPES.length + 1}, 1fr)` };
const label = (m: number) => (m === 0 ? '0' : m >= 2 ? '2' : m <= 0.5 ? '½' : '');

/**
 * Type effectiveness table (attacker in rows, defender in columns). A floating window: it can be moved, resized, and
 * pinned (then it follows the player from page to page) or left unpinned (then it only stays in the Pokémon section).
 */
export function TypeChart() {
  const tab = useUi((s) => s.tab);
  const { open, pinned, x, y, w, h, setOpen, setPinned, setBox } = useTypeChart();
  const [hover, setHover] = useState<{ a: TypeSlug | null; d: TypeSlug | null }>({ a: null, d: null });
  const ref = useRef<HTMLDivElement>(null);
  const visible = open && (pinned || POKEMON_TABS.includes(tab));

  // Remember the size the player gives it (the browser resizes the box, we only listen)
  useEffect(() => {
    const el = ref.current;
    if (!el || !visible) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      if (
        Math.abs(r.width - useTypeChart.getState().w) > 2 ||
        Math.abs(r.height - useTypeChart.getState().h) > 2
      )
        setBox({ w: Math.round(r.width), h: Math.round(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [visible, setBox]);

  if (!visible) return null;

  // Keep it inside the window even after the window got smaller
  const left = Math.max(0, Math.min(x, window.innerWidth - 120));
  const top = Math.max(0, Math.min(y, window.innerHeight - 60));

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const sx = e.clientX - left;
    const sy = e.clientY - top;
    const move = (ev: PointerEvent) =>
      setBox({
        x: Math.max(0, Math.min(ev.clientX - sx, window.innerWidth - 120)),
        y: Math.max(0, Math.min(ev.clientY - sy, window.innerHeight - 60)),
      });
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  };

  return (
    <div ref={ref} className="type-chart" style={{ left, top, width: w, height: h }}>
      <div className="tc-head" onPointerDown={startDrag}>
        <b>Table des types</b>
        <span className="tc-hint">
          {hover.a && hover.d
            ? `${TYPE_BY_SLUG[hover.a].name} → ${TYPE_BY_SLUG[hover.d].name} : ×${TYPE_BY_SLUG[hover.a].attack[hover.d] ?? 1}`
            : 'Attaquant en ligne, défenseur en colonne'}
        </span>
        <button
          className={`tc-btn ${pinned ? 'on' : ''}`}
          title={
            pinned
              ? 'Détacher : elle ne reste plus que dans la section Pokémon'
              : 'Accrocher : elle te suit sur toutes les pages'
          }
          onClick={() => setPinned(!pinned)}
        >
          {pinned ? 'Accrochée' : 'Accrocher'}
        </button>
        <button className="tc-btn" title="Fermer" onClick={() => setOpen(false)}>
          ✕
        </button>
      </div>
      <div className="tc-body">
        <div
          className="tc-grid"
          style={{ gridTemplateRows: `repeat(${TYPES.length + 1}, 1fr)` }}
          onMouseLeave={() => setHover({ a: null, d: null })}
        >
          <div className="tc-row" style={ROW}>
            <span className="tc-corner" />
            {TYPES.map((t) => (
              <span
                key={`c${t.slug}`}
                className={`tc-type ${hover.d === t.slug ? 'hl' : ''}`}
                style={{ background: t.color }}
                title={t.name}
              >
                {t.name.slice(0, 3)}
              </span>
            ))}
          </div>
          {TYPES.map((a) => (
            <div key={a.slug} className="tc-row" style={ROW}>
              <span
                className={`tc-type ${hover.a === a.slug ? 'hl' : ''}`}
                style={{ background: a.color }}
                title={a.name}
              >
                {a.name.slice(0, 3)}
              </span>
              {TYPES.map((d) => {
                const m = a.attack[d.slug] ?? 1;
                return (
                  <span
                    key={d.slug}
                    className={`tc-cell m${label(m) || 'n'} ${hover.a === a.slug || hover.d === d.slug ? 'hl' : ''}`}
                    onMouseEnter={() => setHover({ a: a.slug, d: d.slug })}
                  >
                    {label(m)}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="tc-legend">
        <span className="tc-cell m2">2</span> super efficace <span className="tc-cell m½">½</span> peu
        efficace <span className="tc-cell m0">0</span> aucun effet
      </div>
    </div>
  );
}
