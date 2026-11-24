import type { AnnouncementKind } from '@pokeranch/shared';
import type { ReactNode } from 'react';

/** Same family as the action icons (thick rounded outline, flat colour fill), one per kind of announcement */
const OUT = '#1e293b';

function Svg({ size, children }: { size: number; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke={OUT}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="announce-icon"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export function AnnouncementIcon({ kind, size = 20 }: { kind: AnnouncementKind; size?: number }) {
  switch (kind) {
    case 'event': // party popper
      return (
        <Svg size={size}>
          <path d="M3.5 20.5l4-11.5 7.5 7.5z" fill="#facc15" />
          <path d="M14 4v2M19 9h2M17.5 5.5l1.2-1.2" stroke="#ef4444" />
          <circle cx="18" cy="14" r="1.1" fill="#38bdf8" stroke="none" />
          <circle cx="11" cy="5" r="1.1" fill="#4ade80" stroke="none" />
        </Svg>
      );
    case 'warning': // warning triangle
      return (
        <Svg size={size}>
          <path d="M12 3.5l9.5 16.5h-19z" fill="#facc15" />
          <path d="M12 10v4.5" />
          <circle cx="12" cy="17.2" r="1" fill={OUT} stroke="none" />
        </Svg>
      );
    case 'maintenance': // wrench
      return (
        <Svg size={size}>
          <path
            d="M14.7 6.3a4 4 0 0 0-5.4 5.2l-5.8 5.8a2 2 0 0 0 3.2 3.2l5.8-5.8a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.4-.6-.6-2.4z"
            fill="#94a3b8"
          />
        </Svg>
      );
    default: // information: a megaphone
      return (
        <Svg size={size}>
          <path d="M4 10v4h3l7 4V6L7 10z" fill="#38bdf8" />
          <path d="M7 14l1.4 5h2.6l-1-4.6" fill="#e2e8f0" />
          <path d="M17.5 9a4 4 0 0 1 0 6" />
        </Svg>
      );
  }
}
