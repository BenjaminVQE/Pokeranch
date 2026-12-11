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

const INK = '#0b0820';
/** A filled shape with the dark outline of the ornaments */
const drawn = (d: string, cls: string) => (
  <path d={d} className={cls} stroke={INK} strokeWidth="2.600" strokeLinejoin="round" />
);

/** A tiny ball of the Arena's ornaments, in the banner's colour */
const orb = (x: number, y: number, r: number) => (
  <g>
    <circle cx={x} cy={y} r={r + 1.4} className="e-k" />
    <path d={`M${x - r} ${y}a${r} ${r} 0 0 1 ${2 * r} 0z`} className="e-a" />
    <path d={`M${x - r} ${y}a${r} ${r} 0 0 0 ${2 * r} 0z`} className="e-w" />
    <path d={`M${x - r} ${y}h${2 * r}`} className="e-sk" strokeWidth="1.4" />
    <circle cx={x} cy={y} r={r * 0.32} className="e-w" stroke="#0b0820" strokeWidth="1.1" />
  </g>
);

/** The jewel at the outer tip of an ornament, with its two twinkles (as on the champion's laurels) */
const jewel = (
  <>
    <path
      d="M12 18l10 13-10 15L2 31z"
      className="e-a"
      stroke="#0b0820"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    <path d="M12 23l6 8-6 9-6-9z" className="e-b" />
    <path d="M12 23l-6 8h6z" className="e-w" opacity=".85" />
    <path d="M12 31h6l-6 9z" className="e-a" opacity=".55" />
    <path d="M17 4l1.5 4.5 4.5 1.5-4.5 1.5L17 16l-1.5-4.5-4.5-1.5 4.5-1.5z" className="e-w awk-twinkle" />
    <path d="M17 47l1.2 3.8 3.8 1.2-3.8 1.2L17 57l-1.2-3.8-3.8-1.2 3.8-1.2z" className="e-w awk-twinkle b" />
  </>
);

const FLOURISH: Record<FlourishId, ReactNode> = {
  /** Pokédex Master: the pages of the Pokédex fanning out like a wing, a Ball on each, ending on a jewel */
  codex: (
    <>
      {[
        ['M100 26L30 2L22 12z', 'n0'],
        ['M100 29L14 14L10 25z', 'n1'],
        ['M100 32L8 30L10 41z', 'n2'],
        ['M100 35L16 46L24 55z', 'n3'],
      ].map(([d, n]) => (
        <g key={d} className={`dx-page ${n}`}>
          {drawn(d!, 'e-b')}
          <path d={d!} className="e-a" opacity=".55" transform="translate(3 0) scale(.97 1)" />
        </g>
      ))}
      {/* the lines written on the pages */}
      <path
        d="M84 22L44 9M84 27L34 19M84 33L30 34M84 38L38 47"
        className="e-sw"
        strokeWidth="1.1"
        strokeDasharray="5 3"
        opacity=".75"
      />
      <g className="dx-ball a">{orb(40, 10, 4.2)}</g>
      <g className="dx-ball b">{orb(26, 31, 4.6)}</g>
      <g className="dx-ball c">{orb(38, 50, 4.2)}</g>
      <g transform="translate(-8 -1)">{jewel}</g>
    </>
  ),
  /** Extreme Kanto: a long curling tail, with the orbs of its mind around it */
  psytail: (
    <>
      {drawn(
        'M100 27C74 22 66 50 40 52C18 54 4 40 8 24C11 12 28 8 34 18C39 27 30 36 22 31C26 31 30 27 28 22C25 16 16 19 15 27C14 38 26 45 40 43C62 40 68 16 100 34z',
        'e-a',
      )}
      <path d="M97 30C74 27 66 47 40 48C24 49 12 40 11 28" className="e-sw" strokeWidth="1.6" opacity=".8" />
      {[
        [52, 14, 6],
        [70, 7, 4],
        [34, 6, 3],
      ].map(([x, y, r]) => (
        <g key={x}>
          <circle cx={x} cy={y} r={r} className="e-b" stroke={INK} strokeWidth="2" />
          <circle cx={x! - r! / 3} cy={y! - r! / 3} r={r! / 3} className="e-w awk-twinkle" />
        </g>
      ))}
    </>
  ),
  /** Extreme Johto: the rising feathers of the firebird */
  phoenix: (
    <>
      {drawn('M100 30C80 30 56 20 52 -6C68 4 74 18 100 22z', 'e-b')}
      {drawn('M100 33C74 36 40 28 28 0C52 8 66 24 100 25z', 'e-a')}
      {drawn('M100 36C70 46 28 40 6 14C36 20 62 32 100 29z', 'e-b')}
      {drawn('M100 38C76 54 42 58 14 40C44 42 68 38 100 32z', 'e-a')}
      <path
        d="M96 30C72 30 46 20 34 8M94 34C66 38 38 32 18 20"
        className="e-sw"
        strokeWidth="1.5"
        opacity=".85"
      />
      <path d="M18 50l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" className="e-w awk-twinkle" />
    </>
  ),
  /** Extreme Hoenn: peaks of the land above, a breaking wave of the sea below */
  tide: (
    <>
      {drawn('M100 30H20L38 8l8 11L60 -2l12 20 8-9 20 18z', 'e-a')}
      {drawn(
        'M100 33H34C24 33 14 40 16 50c2 8 14 9 17 2 2-5-3-9-7-6 0-9 16-10 22-2 8 10-2 22-18 22C12 66 0 52 2 40 10 46 12 36 22 33z',
        'e-b',
      )}
      <path d="M38 8l8 11M60 -2l4 16" className="e-sw" strokeWidth="2" />
      <path d="M96 37H40C30 38 22 44 22 52" className="e-sw" strokeWidth="1.8" opacity=".85" />
      <circle cx="7" cy="30" r="2.500" className="e-w awk-twinkle" />
      <circle cx="46" cy="56" r="2" className="e-w awk-twinkle b" />
    </>
  ),
  /** Extreme Sinnoh: the cogs of time */
  gears: (
    <>
      {drawn('M100 27H62v10h38z', 'e-b')}
      {(
        [
          [44, 31, 17, 10],
          [16, 14, 10, 8],
          [15, 49, 8, 8],
        ] as const
      ).map(([x, y, r, teeth]) => (
        <g key={x + y}>
          {drawn(
            Array.from({ length: teeth * 4 }, (_, i) => {
              const angle = (i / (teeth * 4)) * Math.PI * 2;
              const d = i % 4 < 2 ? r : r * 0.76;
              return `${i ? 'L' : 'M'}${(x + Math.cos(angle) * d).toFixed(1)} ${(y + Math.sin(angle) * d).toFixed(1)}`;
            }).join('') + 'z',
            'e-a',
          )}
          <circle cx={x} cy={y} r={r * 0.46} className="e-b" stroke={INK} strokeWidth="2" />
          <circle cx={x} cy={y} r={r * 0.16} className="e-w awk-twinkle" />
        </g>
      ))}
      <path d="M44 31V21M44 31l8 5" className="e-sw" strokeWidth="2.400" strokeLinecap="round" />
    </>
  ),
  /** Extreme Unys: lightning above, black flame below */
  duality: (
    <>
      {drawn('M100 28L66 22l8-8-34 2 10-9L2 4l30 14-9 5 33 2-7 7 51 1z', 'e-a')}
      {drawn(
        'M100 34C78 34 70 46 54 44c6-4 6-8 2-10-6 14-26 20-40 12 10 0 14-5 12-10C22 46 8 48 0 38c8 2 12 0 14-4-2 22 8 30 30 28 24-2 34-18 56-22z',
        'e-b',
      )}
      <path d="M92 28L62 20M70 14L42 15M56 11L16 8" className="e-sw" strokeWidth="1.600" opacity=".9" />
      <path d="M94 36C78 40 64 54 40 55" className="e-sa" strokeWidth="2.200" />
    </>
  ),
  /** Extreme Kalos: the branching antlers of life, with their lights */
  antlers: (
    <>
      {drawn(
        'M100 28C78 28 62 22 54 10L62 -4l-12 8-6-12-1 15-17-7 13 14-27 3 26 6-18 13 23-8 2 13 7-13c13 7 29 10 54 8z',
        'e-a',
      )}
      {drawn('M100 38C82 42 66 42 56 52l-18 2 14 3-4 11 11-9 13 5-8-10c10-8 22-10 36-11z', 'e-b')}
      <path d="M96 31C74 31 58 24 50 12" className="e-sw" strokeWidth="1.500" opacity=".85" />
      {[
        [27, 8],
        [17, 25],
        [44, -6],
        [34, 35],
      ].map(([x, y], i) => (
        <path
          key={x}
          d={`M${x} ${y! - 5}l4 5-4 5-4-5z`}
          className={`e-w awk-twinkle ${i % 2 ? 'b' : ''}`}
          stroke={INK}
          strokeWidth="1.500"
        />
      ))}
    </>
  ),
  /** Extreme Alola: a fan of sun rays closed by a crescent moon */
  sunmoon: (
    <>
      {[-78, -52, -26, 0, 26, 52, 78].map((turn, i) => {
        const angle = ((180 + turn) * Math.PI) / 180;
        const at = (d: number, off: number) =>
          `${(64 + Math.cos(angle + off) * d).toFixed(1)} ${(31 + Math.sin(angle + off) * d).toFixed(1)}`;
        const long = i % 2 ? 44 : 60;
        return (
          <g key={turn}>
            {drawn(`M${at(18, -0.17)}L${at(long, 0)}L${at(18, 0.17)}z`, i % 2 ? 'e-b' : 'e-a')}
          </g>
        );
      })}
      {drawn('M100 27H62v10h38z', 'e-a')}
      {drawn('M62 11a20 20 0 1 0 0 40 25 25 0 0 1 0-40z', 'e-b')}
      <path d="M52 20a16 16 0 0 0 0 23" className="e-sw" strokeWidth="2" opacity=".85" />
      <path d="M66 25l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" className="e-w awk-twinkle" />
    </>
  ),
  /** Extreme Galar: two crossed swords */
  crossed: (
    <>
      {drawn('M92 44L30 12 6 8l18 14 62 31z', 'e-w')}
      {drawn('M92 18L30 50 6 54l18-14 62-31z', 'e-a')}
      <path d="M88 48L22 14M88 14L22 48" className="e-sw" strokeWidth="1.400" opacity=".9" />
      {drawn('M82 36l-9 20-7-3 9-20z', 'e-b')}
      {drawn('M82 26L73 6l-7 3 9 20z', 'e-b')}
      <circle cx="94" cy="49" r="5" className="e-a" stroke={INK} strokeWidth="2.400" />
      <circle cx="94" cy="13" r="5" className="e-a" stroke={INK} strokeWidth="2.400" />
      <path d="M8 24l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" className="e-w awk-twinkle" />
    </>
  ),
  /** Extreme Paldea: a cluster of standing crystals */
  geode: (
    <>
      {(
        [
          [84, 52, 12, 40, -14],
          [64, 54, 15, 56, -26],
          [42, 52, 13, 42, -40],
          [22, 48, 11, 28, -56],
          [74, 56, 10, 22, 4],
        ] as const
      ).map(([x, y, w, h, turn], i) => (
        <g key={x} transform={`rotate(${turn} ${x} ${y})`}>
          {drawn(
            `M${x - w / 2} ${y}V${y - h * 0.74}L${x} ${y - h}L${x + w / 2} ${y - h * 0.74}V${y}z`,
            i % 2 ? 'e-b' : 'e-a',
          )}
          <path
            d={`M${x - w / 2 + 1} ${y - 1}V${y - h * 0.73}L${x} ${y - h + 2}V${y - 1}z`}
            className="e-w"
            opacity=".38"
          />
        </g>
      ))}
      <path d="M30 6l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" className="e-w awk-twinkle" />
    </>
  ),
  /** Master of the Extreme: great wings, the nine regions' jewels set along their upper edge */
  greatwings: (
    <>
      {/* from the outer feathers to the ones lying on top */}
      {(
        [
          ['M100 30C74 6 40 -16 -6 -14C14 -4 24 6 28 14C54 14 80 22 100 36z', 'e-a'],
          ['M100 32C72 16 40 2 -2 6C16 12 26 20 30 28C56 24 80 28 100 38z', 'e-b'],
          ['M100 34C74 24 42 18 4 26C20 30 30 36 34 42C58 36 82 34 100 40z', 'e-a'],
          ['M100 36C76 34 48 34 16 46C30 46 40 50 44 56C62 46 82 40 100 41z', 'e-b'],
          ['M100 38C82 42 60 50 38 66C52 62 60 63 64 68C74 54 88 46 100 43z', 'e-a'],
        ] as const
      ).map(([d, cls]) => (
        <g key={d}>{drawn(d, cls)}</g>
      ))}
      <path
        d="M96 31C70 12 42 -4 8 -11M96 33C70 22 40 10 8 8M96 35C70 28 44 24 14 27M96 37C74 36 50 38 26 45M96 39C80 44 66 52 48 62"
        className="e-sw"
        strokeWidth="1.500"
        opacity=".8"
      />
      {(
        [
          [90, 22, '#f87171'],
          [82, 15, '#fbbf24'],
          [73, 8, '#fb923c'],
          [63, 2, '#cbd5e1'],
          [52, -4, '#f1f5f9'],
          [41, -8, '#f472b6'],
          [30, -11, '#fdba74'],
          [18, -13, '#c084fc'],
          [5, -15, '#a3e635'],
        ] as const
      ).map(([x, y, color], i) => (
        <g key={`${x}-${y}`}>
          <path d={`M${x} ${y - 5}l4 5-4 5-4-5z`} fill={color} stroke={INK} strokeWidth="1.600" />
          <circle cx={x - 1} cy={y - 1.5} r="1.100" className={`e-w awk-twinkle ${i % 2 ? 'b' : ''}`} />
        </g>
      ))}
    </>
  ),
  /** Hard Kanto: three claw slashes */
  claws: (
    <>
      {drawn('M100 20C70 14 38 8 8 -2c20 16 50 24 92 29z', 'e-a')}
      {drawn('M100 30C70 30 34 28 0 20c24 18 60 21 100 18z', 'e-a')}
      {drawn('M100 40C76 46 46 50 14 46c20 16 56 12 86 2z', 'e-b')}
      <path
        d="M96 23C70 18 44 12 22 6M96 33C70 33 42 30 16 26M96 43C76 47 52 50 30 49"
        className="e-sw"
        strokeWidth="1.500"
        opacity=".85"
      />
      <circle cx="9" cy="52" r="3" className="e-a" stroke={INK} strokeWidth="1.500" />
    </>
  ),
  /** Hard Johto: two burning torches */
  torches: (
    <>
      {drawn('M100 29L40 34l2 8 58-5z', 'e-b')}
      {drawn('M46 30l-22 2 6 16 16-4z', 'e-w')}
      {drawn(
        'M36 33C12 34 2 18 14 -4c0 12 6 14 10 13C20 -1 30 -5 36 -8c-4 12 12 16 12 28 0 8-4 12-12 13z',
        'e-a',
      )}
      <path d="M35 30c-10 0-14-8-8-18 1 7 5 8 7 6 0 4 8 5 6 12z" className="e-w awk-twinkle" />
      <circle cx="9" cy="40" r="2.500" className="e-a awk-twinkle b" />
      <circle cx="56" cy="12" r="2" className="e-a awk-twinkle" />
    </>
  ),
  /** Hard Hoenn: open jaws full of fangs */
  fangs: (
    <>
      {drawn('M100 26C70 22 40 2 6 6l12 6-2 16 11-13 4 18 8-15 7 17 6-13 10 12 38 1z', 'e-a')}
      {drawn('M100 38C70 42 40 60 10 56l11-6-1-14 11 11 5-15 8 13 8-14 6 11 10-9 32 4z', 'e-b')}
      <path
        d="M18 12l-2 16 11-13M31 33l8-15M52 35l6-13M20 50l-1-14 11 11M36 32l8 13"
        className="e-sw"
        strokeWidth="1.600"
      />
    </>
  ),
  /** Hard Sinnoh: heavy chains and a hook */
  chains: (
    <>
      {[
        [86, 31, 0],
        [68, 31, 1],
        [50, 31, 0],
        [32, 31, 1],
      ].map(([x, y, thin]) => (
        <g key={x}>
          <ellipse cx={x} cy={y} rx="12" ry={thin ? 4 : 9} fill="none" stroke={INK} strokeWidth="8" />
          <ellipse
            cx={x}
            cy={y}
            rx="12"
            ry={thin ? 4 : 9}
            fill="none"
            className={thin ? 'e-sw' : 'e-sa'}
            strokeWidth="4"
          />
        </g>
      ))}
      {drawn('M22 28C8 26 0 36 4 48c3 8 15 10 18 1l-7 3c-5-3-4-12 7-13z', 'e-a')}
      {drawn('M24 26L12 4l-2 12-8-2 14 15z', 'e-b')}
    </>
  ),
  /** Hard Unys: a bat wing */
  batwing: (
    <>
      {drawn(
        'M100 28C80 8 46 -6 2 2c10 6 12 14 10 20 8-4 18-2 20 8 6-6 18-6 22 4 6-6 16-4 18 4 8-4 18-2 28-1z',
        'e-b',
      )}
      <path
        d="M98 28C76 10 44 2 8 4M98 29C74 18 44 16 14 22M98 30C74 24 52 24 33 30M98 31C82 28 66 30 55 34"
        className="e-sa"
        strokeWidth="2.400"
        strokeLinecap="round"
      />
      {drawn('M2 2l9-9 1 12z', 'e-a')}
    </>
  ),
  /** Hard Kalos: a thorny vine and its rose */
  thorns: (
    <>
      <path
        d="M100 32C84 20 70 44 54 34S30 18 20 30"
        fill="none"
        stroke={INK}
        strokeWidth="9"
        strokeLinecap="round"
      />
      <path
        d="M100 32C84 20 70 44 54 34S30 18 20 30"
        fill="none"
        className="e-sb"
        strokeWidth="5"
        strokeLinecap="round"
      />
      {drawn(
        'M86 27l-2-14 10 11zM70 36l-8 14 13-8zM52 32l1-16 8 15zM34 25l-10-12 15 7zM40 25l-1 15-7-13z',
        'e-w',
      )}
      <circle cx="15" cy="32" r="14" className="e-a" stroke={INK} strokeWidth="2.600" />
      <path
        d="M15 22c8 0 11 8 7 13s-13 4-13-3c0-5 7-7 9-3s-2 6-4 3"
        fill="none"
        stroke={INK}
        strokeWidth="2.200"
        strokeLinecap="round"
      />
      <path d="M6 26a11 11 0 0 1 9-7" className="e-sw" strokeWidth="2" />
    </>
  ),
  /** Hard Alola: great curved bull horns */
  bull: (
    <>
      {drawn('M100 22C62 22 26 28 10 -6 0 26 22 48 56 44c16-2 28-6 44-7z', 'e-a')}
      <path d="M12 6C14 30 34 40 56 37" className="e-sw" strokeWidth="2.200" opacity=".85" />
      <path
        d="M24 24l6-8M36 33l4-10M50 36l2-11M64 34v-9"
        fill="none"
        stroke={INK}
        strokeWidth="2.600"
        strokeLinecap="round"
      />
      {drawn('M78 20h10v22H78z', 'e-b')}
      <circle cx="83" cy="31" r="3" className="e-w" />
    </>
  ),
  /** Hard Galar: two scythes */
  scythes: (
    <>
      {drawn('M98 26L22 52l3 7 75-23z', 'e-b')}
      {drawn('M98 36L22 12l3-7 75 21z', 'e-b')}
      {drawn('M30 6C12 6 2 18 0 34c8-12 18-17 28-14z', 'e-w')}
      {drawn('M30 58C12 58 2 46 0 30c8 12 18 17 28 14z', 'e-a')}
      <circle cx="62" cy="31" r="5" className="e-a" stroke={INK} strokeWidth="2.600" />
    </>
  ),
  /** Hard Paldea: crossed bones */
  bones: (
    <>
      {[28, -28].map((turn) => (
        <g key={turn} transform={`rotate(${turn} 46 31)`}>
          {drawn(
            'M20 27h52c0-7 12-9 12-1 7 1 7 9 0 10 0 8-12 6-12-1H20c0 7-12 9-12 1-7-1-7-9 0-10 0-8 12-6 12 1z',
            turn > 0 ? 'e-a' : 'e-w',
          )}
        </g>
      ))}
      <circle cx="46" cy="31" r="7" className="e-b" stroke={INK} strokeWidth="2.600" />
      <path d="M100 31H68" className="e-sa" strokeWidth="5" />
    </>
  ),
  /** Master of the Hard: demon wings */
  demon: (
    <>
      {drawn(
        'M100 26C84 14 74 -10 40 -6c6 4 8 8 6 12C34 0 18 2 2 14c14-2 20 4 20 10C14 24 8 30 6 42c10-8 20-8 24-2 0 8 4 14 12 18-2-12 6-18 16-14 4-8 22-12 42-7z',
        'e-b',
      )}
      <path
        d="M98 27C80 16 66 0 44 -2M98 29C74 20 40 10 12 12M98 32C70 28 36 28 10 38M98 34C78 34 58 40 44 54"
        className="e-sa"
        strokeWidth="2.600"
        strokeLinecap="round"
      />
      {drawn('M40 -6l-4-10 12 8zM2 14L-6 6l14 2zM6 42l-7 8 3-13z', 'e-a')}
    </>
  ),
  /** Arena Bronze: two short trails and a stud */
  dash: (
    <>
      <path d="M100 22H56l8 7h36z" className="e-a af-line" stroke="#0b0820" strokeWidth="3" />
      <path d="M100 34H72l7 7h21z" className="e-b af-line b" stroke="#0b0820" strokeWidth="3" />
      <path d="M48 25.500l7-7 7 7-7 7z" className="e-w af-stud" stroke="#0b0820" strokeWidth="2.500" />
    </>
  ),
  /** Arena Silver: three rising blades, a ball at the tip and a spark */
  rise: (
    <>
      {[
        ['M100 20C78 18 56 14 34 4l8 14c20 7 38 9 58 10z', 'e-w'],
        ['M100 30C82 30 62 30 42 24l9 11c17 3 31 3 49 2z', 'e-a'],
        ['M100 39C86 41 72 44 56 42l9 9c13 0 23-2 35-5z', 'e-b'],
      ].map(([d, cls], i) => (
        <path
          key={d}
          d={d}
          className={`${cls} af-blade n${i}`}
          stroke="#0b0820"
          strokeWidth="3"
          strokeLinejoin="round"
        />
      ))}
      <g className="af-ball">{orb(24, 29, 8.5)}</g>
      <path
        d="M17 1l2.500 7.500L27 11l-7.500 2.500L17 21l-2.500-7.500L7 11l7.500-2.500z"
        className="e-w awk-twinkle"
      />
      <path
        d="M33 45l1.500 4.500 4.500 1.500-4.500 1.500L33 57l-1.500-4.500L27 51l4.500-1.500z"
        className="e-w awk-twinkle b"
      />
    </>
  ),
  /** A thrown ball and the trails it leaves behind */
  throw: (
    <>
      {[
        ['M100 24L34 14l4 6 62 10z', 'e-a'],
        ['M100 31L26 30l6 5 68 2z', 'e-w'],
        ['M100 38L40 48l7 3 53-7z', 'e-b'],
      ].map(([d, cls], i) => (
        <g key={d} className={`af-streak n${i}`}>
          <path d={d} className="e-sk" strokeWidth="3" strokeLinejoin="round" />
          <path d={d} className={cls} />
        </g>
      ))}
      <g className="af-ball">{orb(21, 15, 9)}</g>
      <path d="M8 32h10M24 49h9M2 22h6" className="e-sa" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  /** The rings of a capture closing around, with a ball caught on the outer one */
  capture: (
    <>
      {[
        ['M92 8C70 14 70 46 92 52', 5],
        ['M70 4C42 14 42 46 70 56', 3.4],
        ['M46 6C18 18 18 42 46 54', 2],
      ].map(([d, w], i) => (
        <g key={d} className={`af-ring n${i}`}>
          <path
            d={d as string}
            className="e-sk"
            strokeWidth={(w as number) + 2.6}
            strokeLinecap="round"
            fill="none"
          />
          <path
            d={d as string}
            className="e-sa"
            strokeWidth={w as number}
            strokeLinecap="round"
            fill="none"
          />
        </g>
      ))}
      <path d="M100 30H62" className="e-sw" strokeWidth="1.4" strokeDasharray="3 4" />
      <g className="af-ball">{orb(25, 30, 8)}</g>
      <path
        d="M8 12l1.5 4 4 1.5-4 1.5L8 23l-1.5-4-4-1.5 4-1.5zM9 42l1 3 3 1-3 1-1 3-1-3-3-1 3-1z"
        className="e-w"
      />
    </>
  ),
  /** The champion's golden laurels over crimson ribbons, each ending on a jewel */
  triumph: (
    <>
      {/* ribbons */}
      {[
        'M100 28C74 24 56 36 30 30l9 7-11 8c30 4 46-10 72-6z',
        'M100 36C84 40 70 56 48 55l7-5-9-5c22 1 32-13 54-13z',
      ].map((d) => (
        <g key={d} className="af-ribbon">
          <path d={d} className="e-k e-sk" strokeWidth="2.6" strokeLinejoin="round" />
          <path d={d} className="e-b" />
        </g>
      ))}
      <path d="M99 32C76 30 58 40 36 37" className="e-sa" strokeWidth="1.2" fill="none" opacity=".8" />
      {/* the two branches of the laurel */}
      <path
        d="M100 29C78 28 50 24 28 5"
        className="e-sa"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M100 37C78 40 52 46 26 42"
        className="e-sa"
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
      />
      {(
        [
          [84, 28, -128, 15],
          [84, 28, 150, 11],
          [70, 25.5, -130, 17],
          [70, 25.5, 158, 13],
          [55, 20.5, -122, 16],
          [55, 20.5, 170, 13],
          [41, 14, -110, 13],
          [41, 14, 188, 12],
          [29, 6, -145, 9],
          [78, 40, 140, 13],
          [62, 43, 145, 13],
          [62, 43, -150, 11],
          [45, 44, 150, 12],
          [45, 44, -155, 11],
        ] as const
      ).map(([x, y, turn, len], i) => {
        const w = len * 0.36;
        return (
          <g
            key={i}
            className="af-leaf"
            style={{ animationDelay: `${(i >> 1) * 0.16}s` }}
            transform={`translate(${x} ${y}) rotate(${turn})`}
          >
            <path
              d={`M0 0Q${len * 0.45} ${-w} ${len} 0Q${len * 0.45} ${w} 0 0z`}
              className="e-a"
              stroke="#0b0820"
              strokeWidth="0.8"
            />
            <path d={`M1 0Q${len * 0.45} ${-w * 0.7} ${len - 1} 0z`} className="e-w" opacity=".4" />
          </g>
        );
      })}
      {/* the jewel */}
      <path
        d="M12 18l10 13-10 15L2 31z"
        className="e-a"
        stroke="#0b0820"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M12 23l6 8-6 9-6-9z" className="e-b" />
      <path d="M12 23l-6 8h6z" className="e-w" opacity=".85" />
      <path d="M12 31h6l-6 9z" className="e-a" opacity=".55" />
      <path
        d="M17 4l1.5 4.5 4.500 1.5-4.5 1.500L17 16l-1.500-4.5-4.5-1.500 4.500-1.5z"
        className="e-w awk-twinkle"
      />
      <path
        d="M17 47l1.2 3.800 3.800 1.200-3.800 1.200L17 57l-1.200-3.800-3.800-1.200 3.8-1.200z"
        className="e-w awk-twinkle b"
      />
      <circle cx="35" cy="22" r="1.4" className="e-w awk-twinkle b" />
    </>
  ),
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
  /** Tower 150: stone shards flying off the plaque */
  shards: (
    <>
      <path d="M96 29H58M92 32H36" className="e-sa" strokeWidth="1.400" strokeLinecap="round" opacity=".7" />
      {drawn('M100 24L80 17 86 28z', 'e-a')}
      {drawn('M100 36L76 42 85 31z', 'e-b')}
      {drawn('M78 9L58 2 65 15z', 'e-a')}
      {drawn('M72 51L50 58 59 45z', 'e-b')}
      {drawn('M54 24L35 19 42 32z', 'e-w')}
      {drawn('M42 44L22 47 31 36z', 'e-a')}
      {drawn('M24 11L7 5 13 18z', 'e-b')}
      {drawn('M14 38L0 38 7 30z', 'e-w')}
    </>
  ),
  /** Tower 400: two pennants streaming from a spear */
  pennants: (
    <>
      <path d="M100 30H14" className="e-sk" strokeWidth="5" strokeLinecap="round" />
      <path d="M100 30H14" className="e-sw" strokeWidth="2" strokeLinecap="round" />
      {drawn('M96 28C80 22 64 8 38 5 50 12 56 18 58 23 48 21 38 23 28 28z', 'e-a')}
      {drawn('M96 32C80 38 64 52 38 55 50 48 56 42 58 37 48 39 38 37 28 32z', 'e-b')}
      <path d="M88 26C72 20 60 12 46 9" className="e-sw" strokeWidth="1.400" opacity=".6" />
      {drawn('M14 30L4 24 0 30 4 36z', 'e-w')}
    </>
  ),
  /** Tower 500: bricks knocked off the wall, tumbling away */
  rubble: (
    <>
      {drawn('M98 22l-14-2-2 8 14 2z', 'e-b')}
      {drawn('M97 38l-16 2 1 8 16-2z', 'e-a')}
      {drawn('M76 11l-14-4-3 8 14 4z', 'e-a')}
      {drawn('M72 34H58v8h14z', 'e-b')}
      {drawn('M66 51l-12 4 2 7 12-4z', 'e-b')}
      {drawn('M48 21l-12-3-2 7 12 3z', 'e-b')}
      {drawn('M42 42l-12 2 1 7 12-2z', 'e-a')}
      <circle cx="30" cy="10" r="2" className="e-w" />
      {jewel}
      <circle cx="54" cy="4" r="1.600" className="e-w" />
      <circle cx="86" cy="30" r="1.600" className="e-w" />
    </>
  ),
  /** Tower 600: a climbing rope ending in a hook */
  ropes: (
    <>
      <path
        d="M100 31C88 31 84 18 72 18S58 44 46 44 32 18 20 18 10 31 8 31"
        className="e-sk"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <path
        d="M100 31C88 31 84 18 72 18S58 44 46 44 32 18 20 18 10 31 8 31"
        className="e-sa"
        strokeWidth="4.500"
        strokeLinecap="round"
      />
      <path
        d="M100 31C88 31 84 18 72 18S58 44 46 44 32 18 20 18 10 31 8 31"
        className="e-sb"
        strokeWidth="4.500"
        strokeDasharray="2 4"
      />
      <circle cx="72" cy="18" r="3.500" className="e-w" stroke="#0b0820" strokeWidth="2" />
      <circle cx="46" cy="44" r="3.500" className="e-w" stroke="#0b0820" strokeWidth="2" />
      {jewel}
    </>
  ),
  /** Tower 700: a fan of light rays */
  rays: (
    <>
      {(
        [
          [44, -3, 34, 3, 'e-a'],
          [26, 5, 20, 13, 'e-w'],
          [20, 49, 26, 57, 'e-w'],
          [34, 59, 44, 65, 'e-a'],
        ] as const
      ).map(([x1, y1, x2, y2, cls]) => (
        <g key={x1 + '-' + y1}>{drawn(`M100 29L${x1} ${y1} ${x2} ${y2} 100 33z`, cls)}</g>
      ))}
      <circle cx="50" cy="12" r="1.800" className="e-w" />
      <circle cx="52" cy="50" r="1.800" className="e-w" />
      {jewel}
    </>
  ),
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
