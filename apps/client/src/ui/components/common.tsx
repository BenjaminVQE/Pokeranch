import { RARITY_COLOR, RARITY_LABEL, TYPE_BY_SLUG, type Rarity, type TypeSlug } from '@pokeranch/shared';
import type { CSSProperties, ReactNode } from 'react';
import { TYPE_ICON_FIT, itemUrl, spriteUrl, typeIconUrl } from '../../lib/assets';
import { useAnimatedNumber } from '../../lib/useAnimatedNumber';

export function TypeBadge({ type, small }: { type: TypeSlug; small?: boolean }) {
  const t = TYPE_BY_SLUG[type];
  return (
    <span className={`type-badge${small ? ' small' : ''}`} style={{ background: t.color }}>
      <img src={typeIconUrl(type)} alt="" />
      {t.name}
    </span>
  );
}

/** The physical / special icon of a damaging move (the same badge as in the Collection) */
export function MoveClassBadge({ category }: { category: 'physical' | 'special' }) {
  return (
    <img
      className="move-cat"
      src={`/assets/ui/move-${category}.png?v=1`}
      width={32}
      height={14}
      alt={category === 'physical' ? 'Physique' : 'Spéciale'}
      title={category === 'physical' ? 'Attaque physique' : 'Attaque spéciale'}
      draggable={false}
    />
  );
}

/** Compact round type icons to read a Pokémon's types at a glance (glyph centred, see TYPE_ICON_FIT) */
const DOT = 26;
const ZOOM = 1.25;
export function TypeDots({ types }: { types: TypeSlug[] }) {
  return (
    <span className="type-dots">
      {types.map((t) => {
        const f = TYPE_ICON_FIT[t];
        return (
          <span key={t} className="type-dot" title={TYPE_BY_SLUG[t].name} style={{ background: f.color }}>
            <img
              src={typeIconUrl(t)}
              alt={TYPE_BY_SLUG[t].name}
              style={{
                width: DOT * ZOOM,
                height: DOT * ZOOM,
                left: DOT / 2 - (0.5 + f.dx) * DOT * ZOOM,
                top: DOT / 2 - (0.5 + f.dy) * DOT * ZOOM,
              }}
            />
          </span>
        );
      })}
    </span>
  );
}

export function RarityTag({ rarity }: { rarity: Rarity }) {
  return (
    <span className={`rarity-tag rarity-${rarity}`} style={{ '--rc': RARITY_COLOR[rarity] } as CSSProperties}>
      {RARITY_LABEL[rarity]}
    </span>
  );
}

export function PokeSprite({
  id,
  shiny,
  size = 96,
  silhouette,
  className = '',
}: {
  id: number;
  shiny?: boolean;
  size?: number;
  silhouette?: boolean;
  className?: string;
}) {
  return (
    <img
      className={`poke-sprite ${silhouette ? 'silhouette' : ''} ${className}`}
      src={spriteUrl(id, shiny)}
      width={size}
      height={size}
      loading="lazy"
      alt=""
      draggable={false}
    />
  );
}

export function ItemIcon({ slug, size = 32 }: { slug: string; size?: number }) {
  return <img className="pixel" src={itemUrl(slug)} width={size} height={size} alt="" draggable={false} />;
}

export function Pokedollars({ value }: { value: number }) {
  const v = useAnimatedNumber(value);
  return <span className="pokedollars">{v.toLocaleString('fr-FR')} ₽</span>;
}

/** The close cross of the game: a pixel-art X on a navy disc with a gold rim (same look everywhere) */
export function CloseButton({
  onClick,
  label = 'Fermer',
  className = '',
  title,
}: {
  onClick: () => void;
  label?: string;
  className?: string;
  title?: string;
}) {
  // A 9×9 pixel X
  const px = Array.from({ length: 9 }, (_, i) => [i, i] as const).concat(
    Array.from({ length: 9 }, (_, i) => [8 - i, i] as const).filter(([x, y]) => x !== y),
  );
  return (
    <button type="button" className={`x-btn ${className}`} onClick={onClick} aria-label={label} title={title}>
      <svg viewBox="0 0 9 9" width="14" height="14" shapeRendering="crispEdges" aria-hidden>
        {px.map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" />
        ))}
      </svg>
    </button>
  );
}

export function Modal({
  children,
  onClose,
  className = '',
}: {
  children: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal ${className}`} onClick={(e) => e.stopPropagation()}>
        <CloseButton className="modal-close" onClick={onClose} />
        {children}
      </div>
    </div>
  );
}

export function StatBar({
  label,
  value,
  max = 255,
  base,
}: {
  label: string;
  value: number;
  max?: number;
  /** For a Pokémon you own: `value` is its real stat, `base` the species one (the bar shows the species, out of `max`) */
  base?: number;
}) {
  const pct = Math.min(100, ((base ?? value) / max) * 100);
  const color = pct > 50 ? '#22c55e' : pct > 25 ? '#eab308' : '#ef4444';
  return (
    <div className={`stat-row ${base === undefined ? '' : 'owned'}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {base !== undefined && <span className="stat-base">base {base}</span>}
      <div className="stat-bar">
        <div style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}
