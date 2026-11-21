import { forwardRef, type ReactNode } from 'react';

/** The small round-hexagon icons of the map menu (drawn here, no external picture) */
const I = {
  info: (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
      <circle cx="16" cy="16" r="13" fill="#2563eb" stroke="#fff" strokeWidth="2" />
      <circle cx="16" cy="9.5" r="2.2" fill="#fff" />
      <rect x="14" y="13.5" width="4" height="10" rx="1.6" fill="#fff" />
    </svg>
  ),
  up: (
    <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <path
        d="M16 3 4 16h7v12h10V16h7L16 3z"
        fill="#22c55e"
        stroke="#14532d"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M16 6.5 8.2 15h5.3v11h5V15h5.3L16 6.5z" fill="#86efac" opacity=".55" />
    </svg>
  ),
  coin: (
    <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <ellipse cx="16" cy="22" rx="10" ry="4.6" fill="#b45309" />
      <rect x="6" y="14" width="20" height="8" fill="#d97706" />
      <ellipse cx="16" cy="14" rx="10" ry="4.6" fill="#fbbf24" stroke="#92400e" strokeWidth="1.2" />
      <ellipse cx="16" cy="9" rx="8" ry="3.6" fill="#fde68a" stroke="#92400e" strokeWidth="1.2" />
    </svg>
  ),
  move: (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
      <path
        d="M16 3l5 6h-3.4v5.6H23V11l6 5-6 5v-3.6h-5.4V23H21l-5 6-5-6h3.4v-5.6H9V21l-6-5 6-5v3.6h5.4V9H11l5-6z"
        fill="#1d4ed8"
        stroke="#fff"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  ),
  swords: (
    <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <path
        d="M5 4h6l16 16-3 3L5 10V4z"
        fill="#e5e7eb"
        stroke="#374151"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M27 4h-6L5 20l3 3L27 10V4z"
        fill="#f3f4f6"
        stroke="#374151"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <rect x="3" y="21" width="9" height="3.2" rx="1" transform="rotate(45 7.5 22.6)" fill="#b91c1c" />
      <rect x="20" y="21" width="9" height="3.2" rx="1" transform="rotate(-45 24.5 22.6)" fill="#b91c1c" />
    </svg>
  ),
  scout: (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
      <path
        d="M4 12l15-6 3 8-15 6-3-8z"
        fill="#1d4ed8"
        stroke="#fff"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <rect
        x="20"
        y="8"
        width="8"
        height="9"
        rx="1.5"
        transform="rotate(20 24 12)"
        fill="#60a5fa"
        stroke="#fff"
        strokeWidth="1.2"
      />
      <path d="M11 20l-3 8M13 21l3 7" stroke="#374151" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  ),
  build: (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
      <path
        d="M6 24l12-12 4 4L10 28H6v-4z"
        fill="#9ca3af"
        stroke="#374151"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M17 6l5-2 7 7-2 5-4-1-6-6 0-3z"
        fill="#f59e0b"
        stroke="#78350f"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  ),
  home: (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
      <path
        d="M16 4 3 16h4v11h7v-7h4v7h7V16h4L16 4z"
        fill="#f8fafc"
        stroke="#1d4ed8"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  ),
  gather: (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
      <path
        d="M6 26 20 12l4 4L10 30z"
        fill="#b45309"
        stroke="#451a03"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M14 6c6-3 13 1 14 8-6 1-11-1-14-8z"
        fill="#9ca3af"
        stroke="#374151"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  ),
  rally: (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
      <path d="M8 4v24" stroke="#78350f" strokeWidth="2.6" strokeLinecap="round" />
      <path
        d="M9 5h17l-4 6 4 6H9V5z"
        fill="#ef4444"
        stroke="#7f1d1d"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  ),
};
export type MenuIcon = keyof typeof I;

export interface MenuItem {
  key: string;
  label: string;
  icon: MenuIcon;
  onClick: () => void;
  disabled?: boolean;
  /** The main action: it glows */
  primary?: boolean;
  /** Small text under the label (a cost, a time…) */
  hint?: string;
}

/**
 * A contextual menu laid on the map, like in a strategy game: a ribbon with the name and the level above the object,
 * and round-hexagon buttons under it. Its position is set from outside (it follows the object while the map moves).
 */
export const MapMenu = forwardRef<
  HTMLDivElement,
  { title: string; subtitle?: string; items: MenuItem[]; children?: ReactNode }
>(function MapMenu({ title, subtitle, items, children }, ref) {
  return (
    <div className="mapmenu" ref={ref} style={{ display: 'none' }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="mapmenu-top">
        <div className="mapmenu-ribbon">{title}</div>
        {subtitle && <div className="mapmenu-sub">{subtitle}</div>}
      </div>
      <div className="mapmenu-row">
        {items.map((it) => (
          <button
            key={it.key}
            className={`mapmenu-hex ${it.primary ? 'primary' : ''}`}
            disabled={it.disabled}
            onClick={it.onClick}
            aria-label={it.label}
            title={it.hint ? `${it.label} · ${it.hint}` : it.label}
          >
            <span className="mapmenu-hex-in">{I[it.icon]}</span>
            <span className="mapmenu-label">{it.label}</span>
            {it.hint && <span className="mapmenu-hint">{it.hint}</span>}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
});
