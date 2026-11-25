import type { FlourishId } from '@pokeranch/shared';
import type { ReactNode } from 'react';

/**
 * Side ornaments of the title plaques, drawn for the LEFT side in a 100×60 box (x=100 touches the plaque);
 * the right side is the same drawing mirrored in CSS. Original vector art, coloured by the banner:
 *   e-a main colour · e-b dark colour · e-w white · e-k deep outline · e-sa/e-sb/e-sw strokes
 */
const feather = (ex: number, ey: number, bend: number, cls: string, key: number) => (
  <g key={key}>
    <path
      d={`M100 ${31 + (ey > 30 ? 1 : -1)} Q ${60} ${(ey + 31) / 2 - bend} ${ex} ${ey} Q ${62} ${(ey + 31) / 2 + bend * 0.5} 100 ${33 + (ey > 30 ? 1 : -1)}z`}
      className="e-k"
    />
    <path
      d={`M99 ${31.5} Q ${62} ${(ey + 31) / 2 - bend * 0.8} ${ex + 3} ${ey} Q ${64} ${(ey + 31) / 2 + bend * 0.4} 99 ${32.8}z`}
      className={cls}
    />
    <path
      d={`M99 32 Q ${70} ${(ey + 32) / 2} ${ex + 6} ${ey}`}
      className="e-sa"
      strokeWidth="0.9"
      opacity=".7"
    />
  </g>
);

const FLOURISH: Record<FlourishId, ReactNode> = {
  /** Layered feathered wing */
  feathers: (
    <>
      {[
        [3, 8, 9, 'e-b'],
        [0, 20, 7, 'e-w'],
        [2, 32, 4, 'e-w'],
        [8, 44, 6, 'e-w'],
        [20, 54, 7, 'e-b'],
      ].map(([ex, ey, bend, cls], i) =>
        feather(ex as number, ey as number, bend as number, cls as string, i),
      )}
      <path d="M100 31C82 24 58 16 30 14" className="e-sa" strokeWidth="1.6" opacity=".9" />
      <circle cx="5" cy="9" r="2" className="e-w" />
    </>
  ),
  /** Sharp blade wing */
  blades: (
    <>
      {['M100 30L6 4L66 27z', 'M100 31L0 22L70 32z', 'M100 32L4 42L72 36z', 'M100 33L20 58L76 38z'].map(
        (d, i) => (
          <g key={d}>
            <path d={d} className="e-k" />
            <path
              d={d}
              className={i % 2 ? 'e-b' : 'e-a'}
              transform="translate(2 0) scale(.97 .97) translate(2 1)"
            />
            <path d={d} className="e-sw" strokeWidth="0.9" opacity=".6" />
          </g>
        ),
      )}
    </>
  ),
  /** Curved flame horn */
  horns: (
    <>
      <path d="M100 36C72 44 44 34 34 6c14 16 40 22 66 20z" className="e-k" />
      <path d="M100 34C76 40 52 32 42 12c12 12 32 18 58 16z" className="e-a" />
      <path d="M100 34C80 38 62 34 52 24c10 6 28 8 48 6z" className="e-w" opacity=".55" />
      <path d="M100 40C80 50 60 52 46 58c18-1 40-6 54-12z" className="e-k" />
      <path d="M100 40C82 48 66 50 54 54c16-1 34-5 46-10z" className="e-b" />
      <path d="M30 4l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z" className="e-w" />
    </>
  ),
  /** Curling scroll flourish */
  scroll: (
    <>
      <path
        d="M100 30C82 30 72 20 58 24c-12 4-12 18-1 18 7 0 9-8 3-10"
        className="e-sk"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M100 30C82 30 72 20 58 24c-12 4-12 18-1 18 7 0 9-8 3-10"
        className="e-sa"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M100 36C84 38 76 48 62 48c-10 0-11-11-2-11"
        className="e-sk"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M100 36C84 38 76 48 62 48c-10 0-11-11-2-11"
        className="e-sb"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M44 22c-6-2-12 2-12 8s6 8 10 5"
        className="e-sa"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".85"
      />
      <circle cx="30" cy="30" r="2.4" className="e-w" />
      <circle cx="44" cy="20" r="1.6" className="e-w" />
    </>
  ),
  /** Laurel branch */
  laurel: (
    <>
      <path d="M100 32C70 32 40 26 16 8" className="e-sa" strokeWidth="2.4" strokeLinecap="round" />
      {[
        [88, 25, -28],
        [74, 22, -34],
        [60, 19, -40],
        [46, 14, -48],
        [32, 9, -56],
        [88, 38, 28],
        [74, 38, 20],
        [60, 36, 12],
        [46, 31, 4],
        [32, 23, -6],
      ].map(([x, y, r], i) => (
        <g key={i}>
          <ellipse cx={x} cy={y} rx="9" ry="3.6" transform={`rotate(${r} ${x} ${y})`} className="e-k" />
          <ellipse
            cx={x}
            cy={y}
            rx="7.6"
            ry="2.6"
            transform={`rotate(${r} ${x} ${y})`}
            className={i % 3 === 0 ? 'e-w' : 'e-a'}
          />
        </g>
      ))}
      <circle cx="14" cy="7" r="2.2" className="e-w" />
    </>
  ),
  /** Thin double arcs ending in sparks */
  arcs: (
    <>
      <path d="M100 28C72 26 52 18 36 2" className="e-sk" strokeWidth="4" strokeLinecap="round" />
      <path d="M100 28C72 26 52 18 36 2" className="e-sa" strokeWidth="2" strokeLinecap="round" />
      <path d="M100 34C72 36 52 44 36 58" className="e-sk" strokeWidth="4" strokeLinecap="round" />
      <path d="M100 34C72 36 52 44 36 58" className="e-sa" strokeWidth="2" strokeLinecap="round" />
      <path d="M100 31C80 31 62 31 44 31" className="e-sa" strokeWidth="1.4" opacity=".7" />
      <path d="M32 2l1.8 4.2 4.2 1.8-4.2 1.8L32 14l-1.8-4.2L26 8l4.2-1.8z" className="e-w" />
      <path d="M32 58l1.8-4.2 4.2-1.8-4.2-1.8L32 46l-1.8 4.2L26 52l4.2 1.8z" className="e-w" />
      <circle cx="40" cy="31" r="2.2" className="e-w" />
    </>
  ),
  /** Lightning zigzags */
  bolts: (
    <>
      <path
        d="M100 30L82 20l8-1L66 8l10 6L52 4"
        className="e-sk"
        strokeWidth="5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d="M100 30L82 20l8-1L66 8l10 6L52 4"
        className="e-sa"
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d="M100 34l-18 10 8 1-24 11 10-6-24 10"
        className="e-sk"
        strokeWidth="5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d="M100 34l-18 10 8 1-24 11 10-6-24 10"
        className="e-sa"
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path d="M100 32H40" className="e-sw" strokeWidth="1.4" strokeDasharray="4 5" opacity=".8" />
      <circle cx="50" cy="4" r="2.2" className="e-w" />
      <circle cx="26" cy="56" r="2.2" className="e-w" />
    </>
  ),
  /** Ripple waves */
  waves: (
    <>
      {[
        ['M100 30C84 30 82 22 68 22s-14 8-28 8', 'e-sa', 2.6],
        ['M100 34C84 34 82 42 68 42s-14-8-28-8', 'e-sa', 2.6],
        ['M100 30C80 30 74 14 56 14s-20 16-40 16', 'e-sb', 2],
        ['M100 34C80 34 74 50 56 50s-20-16-40-16', 'e-sb', 2],
      ].map(([d, c, w], i) => (
        <g key={i}>
          <path d={d as string} className="e-sk" strokeWidth={(w as number) + 2.4} strokeLinecap="round" />
          <path d={d as string} className={c as string} strokeWidth={w as number} strokeLinecap="round" />
        </g>
      ))}
      <circle cx="14" cy="31" r="2.4" className="e-w" />
    </>
  ),
  /** Flowing ribbons of light, the northern lights of the awakening (the lower ones are the upper ones seen in a mirror) */
  aurora: (
    <>
      {[false, true].map((flip) => (
        <g
          key={String(flip)}
          transform={flip ? 'translate(0 64) scale(1 -1)' : undefined}
          className="awk-wave"
        >
          <path
            d="M100 30C85 29 80 13 63 13C50 13 44 24 30 22C20 20.5 14 12 3 6L5 13C15 19 22 29.5 32 31C46 33 52 22 63 22C76 22 84 36 100 34z"
            className="e-k"
          />
          <path
            d="M100 30.6C86 29.6 81 15 63 15C51 15 45 25.5 30 23.4C21 22 15 14.6 7 10.2C14 17 22 27.4 32 29.2C46 31.4 52 20 63 20C76 20 84 34 100 32.8z"
            className={flip ? 'e-b' : 'e-a'}
          />
          <path
            d="M100 32C80 31 66 22 52 22C40 22 30 28 14 18"
            className="e-sw"
            strokeWidth="1"
            opacity=".75"
            fill="none"
          />
        </g>
      ))}
      <path d="M8 6l1.4 3.6 3.6 1.4-3.6 1.4L8 16l-1.4-3.6L3 11l3.6-1.4z" className="e-w awk-twinkle" />
      <path d="M8 54l1.4 3.6 3.6 1.4-3.6 1.4L8 64l-1.4-3.6L3 59l3.6-1.4z" className="e-w awk-twinkle b" />
      <circle cx="26" cy="31" r="1.8" className="e-w" />
      <circle cx="44" cy="30" r="1.3" className="e-w awk-twinkle" />
    </>
  ),
};

export function TitleFlourish({ id, side }: { id: FlourishId; side: 'left' | 'right' }) {
  return (
    <svg className={`tb-flour ${side}`} viewBox="0 0 100 60" aria-hidden focusable="false">
      {FLOURISH[id]}
    </svg>
  );
}
