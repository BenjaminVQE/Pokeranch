import {
  RARITIES,
  RARITY_COLOR,
  RARITY_LABEL,
  computePower,
  worldPower,
  getSpecies,
  talentOf,
  type Rarity,
  type TypeSlug,
} from '@pokeranch/shared';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useAwakeningTuning, useCollection } from '../../api/hooks';
import type { Instance } from '../../api/types';
import { Modal, PokeSprite } from './common';
import { PowerTag } from './PowerTag';
import { AttackStyleIcon } from './AttackStyle';
import { RankBadge } from './StarChip';
import { plain } from '../../lib/text';
import { TypeFilter, hasTypes } from './TypeFilter';

type Sort = 'power' | 'level' | 'stars' | 'dex' | 'rarity';
const LEVEL_STEPS = [1, 10, 20, 30, 50, 70, 100];

/** Does this Pokémon answer the search? By name; with `talents`, also by its talent (name or effect), word by word */
function matches(m: Instance, q: string, talents: boolean): boolean {
  const name = plain(getSpecies(m.speciesId).name);
  if (!talents) return name.includes(plain(q));
  const t = talentOf(m.speciesId, m.stars);
  const text = `${name} ${plain(t.name)} ${plain(t.description)}`;
  return plain(q)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** Search + sort + level / rarity / type / shiny filters, shared by every Pokémon picker */
export function usePokemonFilters(
  list: Instance[] | undefined,
  exclude: string[] = [],
  world = false,
  talents = false,
) {
  const [q, setQ] = useState('');
  const [rarity, setRarity] = useState<Rarity | ''>('');
  const [types, setTypes] = useState<TypeSlug[]>([]);
  const [minLevel, setMinLevel] = useState(1);
  const [sort, setSort] = useState<Sort>('power');
  const [shinyOnly, setShinyOnly] = useState(false);
  const [favOnly, setFavOnly] = useState(false);

  const sorted = useMemo(() => {
    // Power is computed once per Pokémon (not once per comparison): sorting hundreds of entries stays instant
    const powers = new Map<string, number>();
    for (const m of list ?? [])
      powers.set(m.id, (world ? worldPower : computePower)(m.speciesId, m.stars, m.level, m.awakening ?? 0));
    const power = (m: Instance) => powers.get(m.id) ?? 0;
    const rank = (m: Instance) => RARITIES.indexOf(getSpecies(m.speciesId).rarity);
    const cmp: Record<Sort, (a: Instance, b: Instance) => number> = {
      power: (a, b) => power(b) - power(a),
      level: (a, b) => b.level - a.level || power(b) - power(a),
      stars: (a, b) => b.stars - a.stars || b.level - a.level,
      dex: (a, b) => a.speciesId - b.speciesId || b.stars - a.stars,
      rarity: (a, b) => rank(b) - rank(a) || power(b) - power(a),
    };
    return (
      [...(list ?? [])]
        .filter((m) => !exclude.includes(m.id))
        .filter((m) => !q || matches(m, q, talents))
        .filter((m) => !rarity || getSpecies(m.speciesId).rarity === rarity)
        .filter((m) => hasTypes(getSpecies(m.speciesId).types, types))
        .filter((m) => m.level >= minLevel)
        .filter((m) => !shinyOnly || m.isShiny)
        .filter((m) => !favOnly || m.favorite)
        // Favourites first, then the chosen order
        .sort((a, b) => Number(b.favorite) - Number(a.favorite) || cmp[sort](a, b))
    );
  }, [list, q, exclude.join(','), rarity, types, minLevel, sort, shinyOnly, favOnly, world, talents]);

  const bar = (
    <>
      <div className="picker-filters">
        <input
          placeholder={talents ? 'Nom, talent, effet…' : 'Rechercher…'}
          aria-label={talents ? 'Rechercher par nom, talent ou effet' : 'Rechercher par nom'}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="light-input"
        />
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="power">Tri : puissance</option>
          <option value="level">Tri : niveau</option>
          <option value="stars">Tri : étoiles</option>
          <option value="rarity">Tri : rareté</option>
          <option value="dex">Tri : n° Pokédex</option>
        </select>
        <select value={minLevel} onChange={(e) => setMinLevel(Number(e.target.value))}>
          {LEVEL_STEPS.map((l) => (
            <option key={l} value={l}>
              {l === 1 ? 'Tous niveaux' : `Niveau ${l}+`}
            </option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={favOnly} onChange={(e) => setFavOnly(e.target.checked)} /> ★ Favoris
        </label>
        <label className="check">
          <input type="checkbox" checked={shinyOnly} onChange={(e) => setShinyOnly(e.target.checked)} /> ✦
          Chromatiques
        </label>
      </div>
      <TypeFilter value={types} onChange={setTypes} light />
      <div className="rarity-chips">
        <button className={`chip ${rarity === '' ? 'active' : ''}`} onClick={() => setRarity('')}>
          Toutes
        </button>
        {[...RARITIES].reverse().map((r) => (
          <button
            key={r}
            className={`chip rarity-chip ${rarity === r ? 'active' : ''}`}
            style={{ '--rc': RARITY_COLOR[r] } as CSSProperties}
            onClick={() => setRarity(rarity === r ? '' : r)}
          >
            {RARITY_LABEL[r]}
          </button>
        ))}
      </div>
      <p className="hint dark">{sorted.length} Pokémon</p>
    </>
  );
  return { sorted, bar };
}

const PAGE = 48;

/**
 * Progressive rendering for long lists: only the first `PAGE` items are in the DOM, more are added when the sentinel
 * (placed after the last rendered item) scrolls into view. Resets when the list changes (filters, search…).
 */
export function useProgressive<T>(items: T[], page = PAGE) {
  const [count, setCount] = useState(page);
  useEffect(() => setCount(page), [items, page]);
  const sentinel = useRef<HTMLDivElement>(null);
  const more = count < items.length;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !more) return;
    // Observe against the parent when it scrolls by itself (modal grid), else against the page
    const parent = el.parentElement;
    const scrolls = !!parent && /(auto|scroll)/.test(getComputedStyle(parent).overflowY);
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setCount((c) => c + page);
      },
      { root: scrolls ? parent : null, rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [more, count, page]);
  return {
    visible: more ? items.slice(0, count) : items,
    /** Render after the items, inside the scrolling container */
    sentinel: more ? <div ref={sentinel} className="load-more" aria-hidden /> : null,
  };
}

const TALENT_POP_WIDTH = 260;

/** Floating card next to the hovered Pokémon: its talent as a partner, at its own star level */
function TalentPop({ mon, anchor, flat }: { mon: Instance; anchor: DOMRect; flat: boolean }) {
  const t = talentOf(mon.speciesId, mon.stars, flat);
  const left = Math.max(
    8,
    Math.min(anchor.left + anchor.width / 2 - TALENT_POP_WIDTH / 2, window.innerWidth - TALENT_POP_WIDTH - 8),
  );
  // Above the card, or below it when the card is near the top of the screen
  const place =
    anchor.top > 160 ? { bottom: window.innerHeight - anchor.top + 6 } : { top: anchor.bottom + 6 };
  return createPortal(
    <div className="talent-pop" style={{ left, width: TALENT_POP_WIDTH, ...place }} role="tooltip">
      <b className="talent-name">{t.name}</b>
      <p>{t.description}</p>
      {t.scale > 1 && (
        <small>
          Puissance ×{t.scale.toFixed(1).replace('.', ',')} ({mon.stars}★)
        </small>
      )}
    </div>,
    document.body,
  );
}

/** Pick one Pokémon from your collection, with rarity / level filters. */
export function PokemonPicker({
  title,
  exclude = [],
  unique = true,
  world = false,
  talents = false,
  flat = false,
  onPick,
  onClose,
}: {
  title: string;
  exclude?: string[];
  /** One entry per species / star level / shiny (the default); false lists every copy */
  unique?: boolean;
  /** World mode: the power shown (and the default sort) is the World power, where level counts for much less */
  world?: boolean;
  /** Partner choice: each card names its talent (shown in full on hover or focus) and the search covers talents */
  talents?: boolean;
  /** PvP Arena: level, stars and awakening do not count there, so the cards do not show them */
  flat?: boolean;
  onPick: (m: Instance) => void;
  onClose: () => void;
}) {
  const [hover, setHover] = useState<{ mon: Instance; anchor: DOMRect } | null>(null);
  const show = (mon: Instance, el: HTMLElement) => {
    if (talents) setHover({ mon, anchor: el.getBoundingClientRect() });
  };
  const { data: list } = useCollection();
  const { minStars } = useAwakeningTuning();
  // `unique`: one entry per species / star level / shiny, the best copy (duplicates are hidden).
  // Otherwise identical copies (same species, stars, level, awakening and shininess) are stacked in one card with a
  // « ×N » count: picking it takes one of them, and the stack shrinks since the picked one is excluded.
  const { entries, counts } = useMemo(() => {
    const best = new Map<string, Instance>();
    const n = new Map<string, number>();
    // The Arena: every copy of a species is the same there, so one entry per species, and a species taken out (already
    // in the team) takes all its copies with it
    const gone = new Set(
      flat ? (list ?? []).filter((m) => exclude.includes(m.id)).map((m) => m.speciesId) : [],
    );
    for (const m of list ?? []) {
      if (exclude.includes(m.id) || gone.has(m.speciesId)) continue;
      // (a Pokémon that can awaken is told apart by its rank too: copies of two ranks never share an entry)
      const k = flat
        ? `${m.speciesId}`
        : unique
          ? `${m.speciesId}-${m.stars}-${m.isShiny}${m.stars >= minStars ? `-r${m.awakening ?? 0}` : ''}`
          : `${m.speciesId}-${m.stars}-${m.level}-${m.awakening ?? 0}-${m.isShiny}`;
      n.set(k, (n.get(k) ?? 0) + 1);
      const cur = best.get(k);
      // (in the Arena a shiny copy is the one to show: it fights the same and looks better)
      const better = flat
        ? !cur || (m.isShiny && !cur.isShiny) || (m.isShiny === cur.isShiny && m.favorite && !cur.favorite)
        : !cur || (m.favorite && !cur.favorite) || (m.favorite === cur.favorite && m.level > cur.level);
      if (better) best.set(k, m);
    }
    const counts = new Map<string, number>();
    for (const [k, m] of best) counts.set(m.id, n.get(k) ?? 1);
    return { entries: [...best.values()], counts };
  }, [list, exclude.join(','), unique, minStars, flat]);
  const { sorted, bar } = usePokemonFilters(entries, [], world, talents);
  const { visible, sentinel } = useProgressive(sorted);

  return (
    <Modal onClose={onClose} className="team-picker">
      <h2>{title}</h2>
      {bar}
      <div className="picker-grid" onScroll={() => setHover(null)}>
        {visible.map((m) => {
          const s = getSpecies(m.speciesId);
          return (
            <button
              key={m.id}
              className="picker-item"
              style={{ '--rc': RARITY_COLOR[s.rarity] } as CSSProperties}
              onClick={() => onPick(m)}
              onMouseEnter={(e) => show(m, e.currentTarget)}
              onMouseLeave={() => setHover(null)}
              onFocus={(e) => show(m, e.currentTarget)}
              onBlur={() => setHover(null)}
            >
              <AttackStyleIcon speciesId={m.speciesId} />
              {!unique && (counts.get(m.id) ?? 1) > 1 && (
                <span className="pick-count" title="Exemplaires identiques">
                  ×{counts.get(m.id)}
                </span>
              )}
              {m.isShiny && <span className="shiny-mark corner">✦</span>}
              {m.favorite && (
                <span className="fav-badge" title="Favori">
                  ★
                </span>
              )}
              <PokeSprite id={m.speciesId} shiny={m.isShiny} size={56} />
              <b>{s.name}</b>
              <small>{flat ? RARITY_LABEL[s.rarity] : `Niv. ${m.level} · ${RARITY_LABEL[s.rarity]}`}</small>
              {talents && <span className="pick-talent">{talentOf(m.speciesId, m.stars).name}</span>}
              {world && <PowerTag value={worldPower(m.speciesId, m.stars, m.level, m.awakening ?? 0)} />}
              {!flat && <RankBadge stars={m.stars} awakening={m.awakening ?? 0} />}
            </button>
          );
        })}
        {sentinel}
        {sorted.length === 0 && <p className="hint dark">Aucun Pokémon ne correspond aux filtres.</p>}
      </div>
      {hover && <TalentPop mon={hover.mon} anchor={hover.anchor} flat={flat} />}
    </Modal>
  );
}
