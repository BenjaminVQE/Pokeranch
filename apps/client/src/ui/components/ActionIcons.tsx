import type { ReactNode } from 'react';

/**
 * The small action buttons of a Pokémon (showcase, favourite, lock): one set of icons drawn the same way
 * (thick rounded outline, flat colour fill when the option is on) so that they read as a family.
 */
const OUT = '#1e293b';

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke={OUT}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** Showcase: a medal on a ribbon */
export function IconMedal() {
  return (
    <Svg>
      <path d="M8 3l4 6 4-6" fill="#ef4444" />
      <circle cx="12" cy="15" r="6" fill="#facc15" />
      <path
        d="M12 11.8l1 2 2.2.3-1.6 1.5.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.5 2.2-.3z"
        fill="#fff7ae"
        strokeWidth="1.2"
      />
    </Svg>
  );
}

/** Favourite: a star, filled in gold when on */
export function IconStar({ on }: { on: boolean }) {
  return (
    <Svg>
      <path
        d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"
        fill={on ? '#facc15' : '#e2e8f0'}
      />
    </Svg>
  );
}

/** Lock: a padlock, closed and red when the Pokémon is locked, open and grey otherwise */
export function IconLock({ locked }: { locked: boolean }) {
  return (
    <Svg>
      <path d={locked ? 'M8 11V8a4 4 0 0 1 8 0v3' : 'M8 11V8a4 4 0 0 1 7.5-2'} />
      <rect x="5" y="11" width="14" height="10" rx="2.5" fill={locked ? '#f87171' : '#e2e8f0'} />
      <circle cx="12" cy="16" r="1.4" fill={OUT} stroke="none" />
    </Svg>
  );
}
