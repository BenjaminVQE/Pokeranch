import type { EmblemId } from '@pokeranch/shared';
import type { CSSProperties, ReactNode } from 'react';

/**
 * Original emblems drawn for the title medallions (64×64 vector art, no emoji, no game sprite).
 * Colours come from the banner (--c1 light / --c2 dark) through the e-* classes in titles.css:
 *   e-a = main colour · e-b = dark colour · e-w = white highlight · e-k = deep outline
 *   e-sa / e-sb / e-sw = same colours as strokes
 */
/** `.tb-emblem *` re-centres every transform on its own box: a rotation around a point of the drawing needs the plain origin */
const ROT = { transformBox: 'view-box', transformOrigin: '0 0' } as const;

/** Dark rounded outline of a shape: drawn under the coloured fill of the same path */
const Out = ({ d }: { d: string }) => (
  <path d={d} className="e-k" stroke="#0b0820" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
);

/** A four-pointed spark (concave star) centred on (x, y) */
const spark = (x: number, y: number, r: number) =>
  `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z`;
/** A diamond (the awakening rank marker) centred on (x, y) */
const diamond = (x: number, y: number, w: number, h: number) =>
  `M${x} ${y - h}L${x + w} ${y}L${x} ${y + h}L${x - w} ${y}z`;

/** A Poké Ball drawn for the Arena titles, in its own colours whatever the plaque's: `top` is what its upper half wears */
const ball = (color: string, top?: ReactNode) => (
  <>
    <circle cx="32" cy="32" r="28" fill="#0b0820" />
    <path d="M7 32a25 25 0 0 1 50 0z" fill={color} />
    <path d="M7 32a25 25 0 0 0 50 0z" fill="#f8fafc" />
    {top}
    <rect x="5" y="29" width="54" height="6" fill="#0b0820" />
    <circle cx="32" cy="32" r="10" fill="#0b0820" />
    <circle cx="32" cy="32" r="6" fill="#f8fafc" />
    <path
      d="M12 25a21 21 0 0 1 8-10"
      stroke="#fff"
      strokeWidth="3"
      strokeLinecap="round"
      fill="none"
      opacity=".7"
    />
  </>
);

const INK = '#0b0820';
// (the banner's two colours, so an emblem matches its side pieces)
const MAIN = 'var(--c1)';
const SHADE = 'var(--c2)';
const LIGHT = '#fff';
/** An outlined shape (in the title's main colour by default) */
const ink = (d: string, fill = MAIN, width = 3) => (
  <path d={d} fill={fill} stroke={INK} strokeWidth={width} strokeLinejoin="round" />
);
/** A line in the main colour, with its dark edge */
const line = (d: string, width = 5) => (
  <>
    <path
      d={d}
      fill="none"
      stroke={INK}
      strokeWidth={width + 4}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d={d} fill="none" stroke={MAIN} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
  </>
);

/*
 * The regions' emblems of the Hard and Extreme titles: one simple shape each, in the title's own colours (and white for the light)
 */
const EMBLEM: Record<EmblemId, ReactNode> = {
  // Kanto: a double helix, its two strands in the two colours
  'ex-kanto': (
    <>
      {line('M22 8c0 12 20 12 20 24S22 44 22 56', 5)}
      <path
        d="M42 8c0 12-20 12-20 24s20 12 20 24"
        fill="none"
        stroke={INK}
        strokeWidth="9"
        strokeLinecap="round"
      />
      <path
        d="M42 8c0 12-20 12-20 24s20 12 20 24"
        fill="none"
        stroke={SHADE}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path d="M27 14h10M28 32h8M27 50h10" stroke={LIGHT} strokeWidth="3.500" strokeLinecap="round" />
    </>
  ),
  // Johto: a feather
  'ex-johto': (
    <>
      {ink('M16 48C14 28 28 10 52 8c2 22-10 38-32 40z')}
      <path d="M20 46c14-4 26-16 31-37 2 22-10 38-31 37z" fill={SHADE} />
      <path d="M21 41c0-12 8-23 24-29-6 6-11 12-14 18z" fill={LIGHT} opacity=".75" />
      {line('M10 56L38 26', 3)}
    </>
  ),
  // Hoenn: an orb in its two halves
  'ex-hoenn': (
    <>
      <circle cx="32" cy="32" r="25" fill={INK} />
      <path d="M32 10a22 22 0 0 0 0 44c-9-8 9-15 0-22s9-14 0-22z" fill={MAIN} />
      <path d="M32 10a22 22 0 0 1 0 44c-9-8 9-15 0-22s9-14 0-22z" fill={SHADE} />
      <path
        d="M16 24l8 8-8 8M24 32H14M48 24l-8 8 8 8M40 32h10"
        fill="none"
        stroke={LIGHT}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  // Sinnoh: a diamond and its facets
  'ex-sinnoh': (
    <>
      {ink('M32 6l20 26-20 26-20-26z')}
      <path d="M32 6v52L12 32z" fill={MAIN} />
      <path d="M32 32h20L32 58z" fill={SHADE} />
      <path d="M32 6L12 32h20z" fill={LIGHT} opacity=".85" />
      <path
        d="M32 6l20 26-20 26-20-26zM12 32h40"
        fill="none"
        stroke={INK}
        strokeWidth="2.500"
        strokeLinejoin="round"
      />
    </>
  ),
  // Unys: the two opposites
  'ex-unys': (
    <>
      <circle cx="32" cy="32" r="25" fill={INK} />
      <circle cx="32" cy="32" r="22" fill={LIGHT} />
      <path d="M32 10a22 22 0 0 1 0 44 11 11 0 0 1 0-22 11 11 0 0 0 0-22z" fill={SHADE} />
      <circle cx="32" cy="21" r="4" fill={SHADE} />
      <circle cx="32" cy="43" r="4" fill={MAIN} />
    </>
  ),
  // Kalos: a cross
  'ex-kalos': (
    <>
      {ink('M10 18l8-8 14 14 14-14 8 8-14 14 14 14-8 8-14-14-14 14-8-8 14-14z')}
      <path d="M54 18l-8-8-14 14v16l14 14 8-8-14-14z" fill={SHADE} />
      <path d="M14 18l4-4 14 14" fill="none" stroke={LIGHT} strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="32" r="5" fill={LIGHT} stroke={INK} strokeWidth="2.500" />
    </>
  ),
  // Alola: the sun and the moon in front of it
  'ex-alola': (
    <>
      {ink('M32 3l7 11 13-3-2 13 11 8-11 8 2 13-13-3-7 11-7-11-13 3 2-13-11-8 11-8-2-13 13 3z', MAIN, 2.5)}
      <circle cx="32" cy="32" r="15" fill={LIGHT} stroke={INK} strokeWidth="2.500" />
      <path
        d="M38 18a15 15 0 1 0 8 24 14 14 0 0 1-8-24z"
        fill={SHADE}
        stroke={INK}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </>
  ),
  // Galar: a shield and its blade
  'ex-galar': (
    <>
      {ink('M32 7l21 7v15c0 13-9 23-21 28-12-5-21-15-21-28V14z')}
      <path d="M32 13l16 5v11c0 10-6 18-16 22z" fill={SHADE} />
      {ink('M32 13l4 7v18h8v6h-8v9h-8v-9h-8v-6h8V20z', LIGHT, 2.5)}
    </>
  ),
  // Paldea: a crystal
  'ex-paldea': (
    <>
      {ink('M20 12h24l10 14-22 30-22-30z')}
      <path d="M20 12l5 14H10z" fill={LIGHT} opacity=".85" />
      <path d="M39 26h15L32 56z" fill={SHADE} />
      <path d="M25 26h14L32 12z" fill={LIGHT} opacity=".6" />
      <path
        d="M10 26h44M20 12l5 14 7 30 7-30 5-14M25 26l7-14 7 14"
        fill="none"
        stroke={INK}
        strokeWidth="2.200"
        strokeLinejoin="round"
      />
    </>
  ),
  'ball-poke': ball('#ef4444'),
  // Great Ball: blue with its two red bands
  'ball-great': ball(
    '#2563eb',
    <>
      <path d="M11 20 18 12.5l7 10.5-11 4z" fill="#ef4444" />
      <path d="M53 20 46 12.5 39 23l11 4z" fill="#ef4444" />
    </>,
  ),
  // Ultra Ball: black with its yellow « H »
  'ball-ultra': ball(
    '#27272a',
    <>
      <path d="M16 29V15.5l8-5.500V20h16V10l8 5.500V29h-8v-3H24v3z" fill="#facc15" />
    </>,
  ),
  // Master Ball: purple, two pink bumps and the « M »
  'ball-master': ball(
    '#7e22ce',
    <>
      <circle cx="16" cy="19" r="5.500" fill="#f472b6" />
      <circle cx="48" cy="19" r="5.500" fill="#f472b6" />
      <path
        d="M24 23V10.500l8 7 8-7V23"
        stroke="#f8fafc"
        strokeWidth="3.500"
        fill="none"
        strokeLinejoin="round"
      />
    </>,
  ),
  // The champion's: a red and gold Ball in the middle, the crown set on top of the medallion
  'ball-champion': (
    <>
      <g transform="translate(-5.8 -5.8) scale(1.18)" style={ROT}>
        {ball('#be123c', <path d="M26 8h12v21H26z" fill="#facc15" />)}
      </g>
      <g className="crown-over" transform="translate(0 -24)" style={ROT}>
        <path
          d="M15 8 11-14l12 10 9-14 9 14 12-10-4 22z"
          fill="#facc15"
          stroke="#0b0820"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path d="M17 3h30" stroke="#a16207" strokeWidth="3" />
        <circle cx="11" cy="-14" r="3" fill="#fff7ae" />
        <circle cx="32" cy="-18" r="3.5" fill="#fff7ae" />
        <circle cx="53" cy="-14" r="3" fill="#fff7ae" />
        <circle cx="32" cy="-3" r="3" fill="#be123c" stroke="#fff7ae" strokeWidth="1.2" />
      </g>
    </>
  ),
  // Hard mode: a horned skull whose eyes burn in the colour of the region
  skull: (
    <>
      <path d="M17 25C6 21 3 11 9 3c2 9 8 13 17 14z" className="e-k" strokeWidth="3" strokeLinejoin="round" />
      <path
        d="M47 25c11-4 14-14 8-22-2 9-8 13-17 14z"
        className="e-k"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M17 25C7 21 5 12 10 6c2 8 7 11 14 12z" className="e-a" />
      <path d="M47 25c10-4 12-13 7-19-2 8-7 11-14 12z" className="e-a" />
      <path
        d="M32 12c-12 0-19 8-19 18 0 6 3 10 7 13v7c0 2 2 4 4 4h16c2 0 4-2 4-4v-7c4-3 7-7 7-13 0-10-7-18-19-18z"
        className="e-k"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M32 12c-12 0-19 8-19 18 0 6 3 10 7 13v7c0 2 2 4 4 4h16c2 0 4-2 4-4v-7c4-3 7-7 7-13 0-10-7-18-19-18z"
        className="e-w"
      />
      <path
        d="M20 30c0-4 4-6 7-4 2 2 2 6 0 8-3 2-7 0-7-4zM44 30c0-4-4-6-7-4-2 2-2 6 0 8 3 2 7 0 7-4z"
        className="e-a eye"
      />
      <path d="M32 36l-3.5 6h7z" className="e-k" />
      <path d="M24 50v7M28 50v7M32 50v7M36 50v7M40 50v7" className="e-sk teeth" strokeWidth="2" />
    </>
  ),
  // Master of the Hard: the same skull, crowned
  skullcrown: (
    <>
      <path
        d="M32 18c-11 0-18 7-18 17 0 6 3 9 7 12v6c0 2 2 4 4 4h14c2 0 4-2 4-4v-6c4-3 7-6 7-12 0-10-7-17-18-17z"
        className="e-k"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M32 18c-11 0-18 7-18 17 0 6 3 9 7 12v6c0 2 2 4 4 4h14c2 0 4-2 4-4v-6c4-3 7-6 7-12 0-10-7-17-18-17z"
        className="e-w"
      />
      <path
        d="M20 35c0-4 4-6 7-4 2 2 2 6 0 8-3 2-7 0-7-4zM44 35c0-4-4-6-7-4-2 2-2 6 0 8 3 2 7 0 7-4z"
        className="e-a eye"
      />
      <path d="M32 40l-3 5h6z" className="e-k" />
      <path d="M25 52v6M29 52v6M33 52v6M37 52v6" className="e-sk teeth" strokeWidth="2" />
      <path d="M14 20l3-14 8 8 7-12 7 12 8-8 3 14z" className="e-k" strokeWidth="4" strokeLinejoin="round" />
      <path d="M14 20l3-14 8 8 7-12 7 12 8-8 3 14z" className="e-a" />
      <circle cx="32" cy="9" r="2.4" className="e-w" />
    </>
  ),
  // Shooting star: a bright star with its streaks
  shootingstar: (
    <>
      <path d="M6 54L30 30" className="e-sw" strokeWidth="4" strokeLinecap="round" opacity=".35" />
      <path d="M12 58L32 38" className="e-sw" strokeWidth="3" strokeLinecap="round" opacity=".55" />
      <path d="M4 44L26 24" className="e-sw" strokeWidth="2.5" strokeLinecap="round" opacity=".5" />
      <polygon
        points="42.0,5.0 46.2,16.2 58.2,16.7 48.8,24.2 52.0,35.8 42.0,29.2 32.0,35.8 35.2,24.2 25.8,16.7 37.8,16.2"
        className="e-k"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <polygon
        points="42.0,5.0 46.2,16.2 58.2,16.7 48.8,24.2 52.0,35.8 42.0,29.2 32.0,35.8 35.2,24.2 25.8,16.7 37.8,16.2"
        className="e-a"
      />
      <polygon
        points="42.0,13.0 44.2,18.9 50.6,19.2 45.6,23.2 47.3,29.3 42.0,25.8 36.7,29.3 38.4,23.2 33.4,19.2 39.8,18.9"
        className="e-w"
        opacity=".9"
      />
    </>
  ),
  // Constellation: stars joined by lines
  constellation: (
    <>
      <path
        d="M10 46L24 26L40 36L54 14M40 36L46 54"
        className="e-sw"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity=".8"
      />
      <circle cx="10" cy="46" r="4.6" className="e-k" />
      <circle cx="10" cy="46" r="2.6" className="e-a" />
      <circle cx="24" cy="26" r="5.4" className="e-k" />
      <circle cx="24" cy="26" r="3.2" className="e-w" />
      <circle cx="54" cy="14" r="5" className="e-k" />
      <circle cx="54" cy="14" r="3" className="e-a" />
      <circle cx="46" cy="54" r="4.6" className="e-k" />
      <circle cx="46" cy="54" r="2.6" className="e-a" />
      <polygon
        points="40.0,24.0 42.9,32.0 51.4,32.3 44.8,37.5 47.1,45.7 40.0,41.0 32.9,45.7 35.2,37.5 28.6,32.3 37.1,32.0"
        className="e-k"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <polygon
        points="40.0,24.0 42.9,32.0 51.4,32.3 44.8,37.5 47.1,45.7 40.0,41.0 32.9,45.7 35.2,37.5 28.6,32.3 37.1,32.0"
        className="e-a"
      />
      <polygon
        points="40.0,30.0 41.5,33.9 45.7,34.1 42.5,36.8 43.5,40.9 40.0,38.6 36.5,40.9 37.5,36.8 34.3,34.1 38.5,33.9"
        className="e-w"
      />
    </>
  ),
  // Prism: a glass prism splitting the light into a rainbow
  prism: (
    <>
      <path d="M4 40L24 38" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".9" />
      <path d="M40 34L60 22" stroke="#f87171" strokeWidth="3" strokeLinecap="round" />
      <path d="M40 38L61 32" stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" />
      <path d="M40 42L61 42" stroke="#4ade80" strokeWidth="3" strokeLinecap="round" />
      <path d="M39 45L60 52" stroke="#60a5fa" strokeWidth="3" strokeLinecap="round" />
      <path d="M38 47L56 60" stroke="#c084fc" strokeWidth="3" strokeLinecap="round" />
      <path d="M32 8L54 50H10z" className="e-k" strokeWidth="6" strokeLinejoin="round" />
      <path d="M32 8L54 50H10z" className="e-a" />
      <path d="M32 8L10 50H32z" className="e-w" opacity=".55" />
      <path d="M32 8L54 50" className="e-sw" strokeWidth="2" opacity=".7" />
    </>
  ),
  // Wumpus, the Discord mascot: a round blue body, two small ears, big eyes and a wide smile
  wumpus: (
    <>
      <path d="M14 20c-4-8-2-14 6-14 5 0 8 4 9 9zM50 20c4-8 2-14-6-14-5 0-8 4-9 9z" className="e-k" />
      <path d="M8 38C8 22 18 14 32 14s24 8 24 24c0 12-10 20-24 20S8 50 8 38z" className="e-k" />
      <path d="M11 38c0-14 8-21 21-21s21 7 21 21c0 10-9 17-21 17S11 48 11 38z" className="e-a" />
      <path d="M17 24c4-4 9-5 14-5" className="e-sw" strokeWidth="3" strokeLinecap="round" opacity=".7" />
      <ellipse cx="23" cy="33" rx="6" ry="8" className="e-w" />
      <ellipse cx="41" cy="33" rx="6" ry="8" className="e-w" />
      <circle cx="24.5" cy="35" r="3.4" className="e-k" />
      <circle cx="39.5" cy="35" r="3.4" className="e-k" />
      <path d="M22 46c6 6 14 6 20 0" className="e-sk" strokeWidth="3.2" strokeLinecap="round" fill="none" />
    </>
  ),
  pokeball: (
    <>
      <circle cx="32" cy="32" r="27" className="e-k" />
      <path d="M5 32a27 27 0 0 1 54 0z" className="e-a" />
      <path d="M5 32a27 27 0 0 0 54 0z" className="e-w" />
      <rect x="5" y="29" width="54" height="6" className="e-k" />
      <circle cx="32" cy="32" r="10" className="e-k" />
      <circle cx="32" cy="32" r="6" className="e-w" />
      <path
        d="M13 24a22 22 0 0 1 14-12"
        className="e-sw"
        strokeWidth="3"
        strokeLinecap="round"
        opacity=".7"
      />
    </>
  ),
  leaf: (
    <>
      <path d="M10 54C8 26 26 8 56 8c0 28-16 46-40 46z" className="e-k" />
      <path d="M13 51C12 28 28 12 52 12c-1 24-14 38-34 38z" className="e-a" />
      <path d="M13 51C26 38 38 26 52 12c-1 24-14 38-34 38z" className="e-b" opacity=".35" />
      <path d="M10 56C22 40 36 26 52 12" className="e-sw" strokeWidth="2.5" strokeLinecap="round" />
      <path
        d="M26 40l10 2M32 32l9 1M22 46l4-6"
        className="e-sw"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".8"
      />
    </>
  ),
  clover: (
    <>
      <path d="M32 36C34 46 38 54 44 58" className="e-sb" strokeWidth="4" strokeLinecap="round" />
      {(
        [
          [22, 22],
          [42, 22],
          [22, 42],
          [42, 42],
        ] as const
      ).map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="13" className="e-k" />
          <circle cx={x} cy={y} r="10.5" className="e-a" />
          <circle cx={x! - 3} cy={y! - 3} r="3.5" className="e-w" opacity=".55" />
        </g>
      ))}
      <circle cx="32" cy="32" r="5" className="e-b" />
    </>
  ),
  mountain: (
    <>
      <path d="M2 56L22 18l11 18 9-13 20 33z" className="e-k" />
      <path d="M6 54L22 22l10 16 10-14 16 30z" className="e-b" />
      <path d="M22 22l-7 14 5-3 4 4 4-5-4-8z" className="e-w" />
      <path d="M42 24l-6 10 4-2 3 3 3-4z" className="e-w" />
      <path d="M22 18V6l12 4-12 4" className="e-a" />
      <path d="M22 18V6" className="e-sk" strokeWidth="2" />
    </>
  ),
  heart: (
    <>
      <path d="M32 58C8 42 4 24 14 14c8-7 16-3 18 5 2-8 10-12 18-5 10 10 6 28-18 44z" className="e-k" />
      <path d="M32 54C12 40 9 26 17 18c6-5 13-2 15 5 2-7 9-10 15-5 8 8 5 22-15 36z" className="e-a" />
      <path d="M19 22c2-4 6-5 9-2" className="e-sw" strokeWidth="3" strokeLinecap="round" opacity=".7" />
      <path d="M32 24c0 12-6 20-6 28" className="e-sb" strokeWidth="2" opacity=".35" />
    </>
  ),
  book: (
    <>
      <path d="M4 14c12-4 22-2 28 4 6-6 16-8 28-4v38c-12-4-22-2-28 4-6-6-16-8-28-4z" className="e-k" />
      <path d="M8 17c10-2 18 0 24 5v30c-6-5-14-7-24-5z" className="e-w" />
      <path d="M56 17c-10-2-18 0-24 5v30c6-5 14-7 24-5z" className="e-w" opacity=".88" />
      <path
        d="M13 26c5-1 9 0 14 2M13 33c5-1 9 0 14 2M13 40c5-1 9 0 14 2M37 28c5-2 9-3 14-2M37 35c5-2 9-3 14-2"
        className="e-sa"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path d="M32 22v30" className="e-sb" strokeWidth="2.5" />
    </>
  ),
  globe: (
    <>
      <circle cx="32" cy="32" r="26" className="e-k" />
      <circle cx="32" cy="32" r="23" className="e-a" />
      <path
        d="M9 32h46M32 9c-12 8-12 38 0 46M32 9c12 8 12 38 0 46M14 20h36M14 44h36"
        className="e-sb"
        strokeWidth="2.2"
        fill="none"
      />
      <path d="M20 16c4 4 2 8 8 9s5 6 1 8-9 2-10-3-5-6-3-11z" className="e-b" opacity=".55" />
      <ellipse
        cx="32"
        cy="32"
        rx="30"
        ry="8"
        className="e-sw"
        strokeWidth="2.4"
        transform="rotate(-25 32 32)"
        opacity=".85"
      />
    </>
  ),
  sparkle: (
    <>
      <path d="M32 2l8 22 22 8-22 8-8 22-8-22L2 32l22-8z" className="e-k" />
      <path d="M32 7l6.5 18.5L57 32l-18.5 6.5L32 57l-6.5-18.5L7 32l18.5-6.5z" className="e-a" />
      <path d="M32 7l6.5 18.5L32 32z M7 32l18.5-6.5L32 32z" className="e-w" opacity=".6" />
      <path d="M50 8l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" className="e-w" />
      <path d="M12 46l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" className="e-w" opacity=".85" />
    </>
  ),
  feather: (
    <>
      <path d="M52 6C28 8 12 24 12 46l-4 10 8-4c22 0 38-18 36-46z" className="e-k" />
      <path d="M49 10C30 12 16 26 16 44c14-2 26-14 33-34z" className="e-a" />
      <path d="M49 10C38 22 28 36 16 50c20-2 34-18 33-40z" className="e-b" opacity=".45" />
      <path d="M50 8C36 22 22 38 10 58" className="e-sw" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M26 36l-7-1M34 26l-8-1M41 18l-7-2"
        className="e-sw"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".8"
      />
    </>
  ),
  eye: (
    <>
      <path d="M2 32C12 14 22 8 32 8s20 6 30 24C52 50 42 56 32 56S12 50 2 32z" className="e-k" />
      <path d="M6 32C15 17 24 12 32 12s17 5 26 20C49 47 40 52 32 52S15 47 6 32z" className="e-w" />
      <circle cx="32" cy="32" r="13" className="e-b" />
      <circle cx="32" cy="32" r="10" className="e-a" />
      <circle cx="32" cy="32" r="5" className="e-k" />
      <circle cx="27" cy="27" r="3" className="e-w" />
      <path d="M32 2v5M14 8l3 4M50 8l-3 4" className="e-sa" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  fusion: (
    <>
      <circle cx="23" cy="26" r="17" className="e-b" opacity=".9" />
      <circle cx="41" cy="26" r="17" className="e-a" opacity=".9" />
      <circle cx="32" cy="42" r="17" className="e-w" opacity=".85" />
      <circle cx="23" cy="26" r="17" className="e-sk" strokeWidth="2" />
      <circle cx="41" cy="26" r="17" className="e-sk" strokeWidth="2" />
      <circle cx="32" cy="42" r="17" className="e-sk" strokeWidth="2" />
      <path d="M32 24l3 7 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1z" className="e-k" />
      <path d="M32 27l2 5 5 .6-4 3.6 1 5-4-2.6-4 2.6 1-5-4-3.6 5-.6z" className="e-a" />
    </>
  ),
  chevrons: (
    <>
      {[40, 26, 12].map((y, i) => (
        <g key={y}>
          <path d={`M6 ${y + 14}l26-${14}l26 ${14}l-8 6l-18-${9}l-18 ${9}z`} className="e-k" />
          <path
            d={`M10 ${y + 14}l22-${11}l22 ${11}l-4 3.5l-18-${8.5}l-18 ${8.5}z`}
            className={i === 2 ? 'e-w' : 'e-a'}
            opacity={i === 0 ? 0.65 : 1}
          />
        </g>
      ))}
    </>
  ),
  swords: (
    <>
      <g transform="translate(32 32) rotate(45) scale(1.12) translate(-32 -32)">
        <path d="M32 -3l4.5 7v33h-9V4z" className="e-k" />
        <path d="M32 1l2.4 4.6V35h-4.8V5.6z" className="e-w" />
        <rect x="19" y="36" width="26" height="6" rx="3" className="e-k" />
        <rect x="21" y="37.5" width="22" height="3" rx="1.5" className="e-b" />
        <rect x="29" y="42" width="6" height="13" className="e-k" />
        <rect x="30.5" y="43" width="3" height="11" className="e-a" />
        <circle cx="32" cy="58" r="4.6" className="e-k" />
        <circle cx="32" cy="58" r="2.8" className="e-a" />
      </g>
      <g transform="translate(32 32) rotate(-45) scale(1.12) translate(-32 -32)">
        <path d="M32 -3l4.5 7v33h-9V4z" className="e-k" />
        <path d="M32 1l2.4 4.6V35h-4.8V5.6z" className="e-a" />
        <rect x="19" y="36" width="26" height="6" rx="3" className="e-k" />
        <rect x="21" y="37.5" width="22" height="3" rx="1.5" className="e-b" />
        <rect x="29" y="42" width="6" height="13" className="e-k" />
        <rect x="30.5" y="43" width="3" height="11" className="e-w" />
        <circle cx="32" cy="58" r="4.6" className="e-k" />
        <circle cx="32" cy="58" r="2.8" className="e-w" />
      </g>
    </>
  ),
  shield: (
    <>
      <path d="M32 2l26 9v20c0 16-11 25-26 31C17 56 6 47 6 31V11z" className="e-k" />
      <path d="M32 7l21 7.5V31c0 12-8.5 19.5-21 25C19.5 50.5 11 43 11 31V14.5z" className="e-a" />
      <path d="M32 7l21 7.5V31c0 12-8.5 19.5-21 25z" className="e-b" opacity=".45" />
      <path d="M32 18l4.6 9.6 10.4 1.4-7.6 7.2 2 10.4-9.4-5-9.4 5 2-10.4-7.6-7.2 10.4-1.4z" className="e-w" />
    </>
  ),
  crown: (
    <>
      <path d="M4 50L8 16l14 16 10-22 10 22 14-16 4 34z" className="e-k" />
      <path d="M9 46L12 24l11 13 9-19 9 19 11-13 3 22z" className="e-a" />
      <path d="M9 46L12 24l11 13 9-19v28z" className="e-w" opacity=".35" />
      <rect x="6" y="48" width="52" height="9" rx="2" className="e-k" />
      <rect x="9" y="50" width="46" height="5" rx="1.5" className="e-b" />
      <circle cx="32" cy="14" r="4.5" className="e-w" />
      <circle cx="8" cy="16" r="3.5" className="e-w" />
      <circle cx="56" cy="16" r="3.5" className="e-w" />
      <circle cx="20" cy="52.5" r="2" className="e-w" />
      <circle cx="32" cy="52.5" r="2" className="e-w" />
      <circle cx="44" cy="52.5" r="2" className="e-w" />
    </>
  ),
  trophy: (
    <>
      <path d="M16 6h32v18c0 10-7 17-16 17S16 34 16 24z" className="e-k" />
      <path d="M19 9h26v15c0 8-5.5 14-13 14S19 32 19 24z" className="e-a" />
      <path d="M19 9h10v28c-6-2-10-7-10-13z" className="e-w" opacity=".4" />
      <path
        d="M16 12H6c0 12 4 18 12 20M48 12h10c0 12-4 18-12 20"
        className="e-sk"
        strokeWidth="6"
        fill="none"
      />
      <path
        d="M16 12H6c0 12 4 18 12 20M48 12h10c0 12-4 18-12 20"
        className="e-sa"
        strokeWidth="3"
        fill="none"
      />
      <rect x="28" y="40" width="8" height="10" className="e-k" />
      <rect x="29.5" y="40" width="5" height="10" className="e-b" />
      <rect x="16" y="50" width="32" height="9" rx="2" className="e-k" />
      <rect x="18.5" y="52" width="27" height="5" rx="1.5" className="e-a" />
      <path d="M32 14l2.4 5 5.4.8-4 3.8 1 5.4-4.8-2.6-4.8 2.6 1-5.4-4-3.8 5.4-.8z" className="e-w" />
    </>
  ),
  tower: (
    <>
      <path d="M14 60V22h-6V8h10v6h6V8h8v6h6V8h10v14h-6v38z" className="e-k" />
      <path d="M17 58V20h-6V11h4v6h10v-6h4v6h10v-6h4v9h-6v38z" className="e-a" transform="translate(0 0)" />
      <path d="M17 58V24h30v34z" className="e-b" opacity=".55" />
      <path d="M26 58V44a6 6 0 0 1 12 0v14z" className="e-k" />
      <rect x="29" y="28" width="6" height="9" rx="3" className="e-k" />
      <path d="M44 24v34" className="e-sw" strokeWidth="2" opacity=".4" />
    </>
  ),
  dex: (
    <>
      <rect x="6" y="6" width="52" height="52" rx="10" className="e-k" />
      <rect x="9" y="9" width="46" height="46" rx="8" className="e-a" />
      <path d="M9 36h46v11a8 8 0 0 1-8 8H17a8 8 0 0 1-8-8z" className="e-b" opacity=".5" />
      <circle cx="32" cy="26" r="15" className="e-k" />
      <circle cx="32" cy="26" r="11.5" className="e-w" />
      <circle cx="32" cy="26" r="8" className="e-b" />
      <circle cx="28.5" cy="22.5" r="3" className="e-w" opacity=".85" />
      <circle cx="16" cy="14" r="2.6" className="e-k" />
      <circle cx="24" cy="14" r="2.6" className="e-w" />
      <rect x="16" y="44" width="14" height="4" rx="2" className="e-k" />
      <rect x="34" y="44" width="14" height="4" rx="2" className="e-k" />
    </>
  ),
  gem: (
    <>
      <path d="M16 6h32l14 16-30 38L2 22z" className="e-k" />
      <path d="M18 10h28l11 13-25 31L7 23z" className="e-a" />
      <path d="M7 23h50L32 54z" className="e-b" opacity=".55" />
      <path d="M18 10l-5 13h14zM46 10l5 13H37zM27 23l5-13 5 13z" className="e-w" opacity=".7" />
      <path d="M27 23L32 54M37 23L32 54" className="e-sk" strokeWidth="1.2" opacity=".5" />
      <path d="M55 5l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" className="e-w" />
    </>
  ),
  burst: (
    <>
      <path
        d="M32 0l6 14 14-8-4 15 15 4-12 10 10 12-15-1 1 15-13-9-13 9 1-15-15 1 10-12L1 25l15-4-4-15 14 8z"
        className="e-k"
      />
      <path
        d="M32 6l5 12 12-7-3 13 13 3-10 9 8 10-13-1 1 13-11-7-11 7 1-13-13 1 8-10-10-9 13-3-3-13 12 7z"
        className="e-a"
      />
      <circle cx="32" cy="32" r="12" className="e-k" />
      <circle cx="32" cy="32" r="9" className="e-w" />
      <circle cx="32" cy="32" r="5" className="e-b" />
    </>
  ),
  pantheon: (
    <>
      <path d="M2 22L32 4l30 18z" className="e-k" />
      <path d="M8 20L32 8l24 12z" className="e-a" />
      <circle cx="32" cy="15" r="3.2" className="e-w" />
      <rect x="6" y="24" width="52" height="5" className="e-k" />
      <rect x="8" y="25" width="48" height="3" className="e-w" />
      {[12, 24, 36, 48].map((x) => (
        <g key={x}>
          <rect x={x - 1} y="30" width="8" height="22" className="e-k" />
          <rect x={x + 1} y="30" width="4" height="22" className="e-w" />
        </g>
      ))}
      <rect x="4" y="52" width="56" height="8" rx="1.5" className="e-k" />
      <rect x="6.5" y="54" width="51" height="4" className="e-b" />
    </>
  ),
  crystal: (
    <>
      <path d="M14 58c2-6 8-9 18-9s16 3 18 9z" className="e-k" />
      <path d="M17 57c3-4 8-5 15-5s12 1 15 5z" className="e-b" />
      <circle cx="32" cy="29" r="24" className="e-k" />
      <circle cx="32" cy="29" r="21" className="e-a" />
      <circle cx="32" cy="29" r="21" className="e-b" opacity=".4" />
      <path d="M16 20a18 18 0 0 1 14-9" className="e-sw" strokeWidth="4" strokeLinecap="round" opacity=".8" />
      <path d="M28 30l4-8 4 8-4 8z" className="e-w" opacity=".75" />
      <circle cx="42" cy="38" r="2" className="e-w" opacity=".7" />
    </>
  ),
  compass: (
    <>
      <circle cx="32" cy="32" r="28" className="e-k" />
      <circle cx="32" cy="32" r="24" className="e-b" opacity=".6" />
      <circle cx="32" cy="32" r="24" className="e-sa" strokeWidth="3" />
      <path d="M32 6l7 19 19 7-19 7-7 19-7-19-19-7 19-7z" className="e-k" />
      <path d="M32 9l5.5 17.5L55 32l-17.5 5.5L32 55l-5.5-17.5L9 32l17.5-5.5z" className="e-w" />
      <path d="M32 9l5.5 17.5L32 32z M32 55l-5.5-17.5L32 32z" className="e-a" />
      <circle cx="32" cy="32" r="4" className="e-k" />
    </>
  ),
  wingcrown: (
    <>
      {/* three feathers on each side, mirrored around the middle (x = 32) */}
      {(
        [
          [13, 25, -34],
          [9, 34, -14],
          [11, 43, 10],
        ] as const
      ).map(([x, y, r], i) => (
        <g key={i}>
          <ellipse cx={x} cy={y} rx="12" ry="4.8" transform={`rotate(${r} ${x} ${y})`} className="e-k" />
          <ellipse cx={x} cy={y} rx="10" ry="3.2" transform={`rotate(${r} ${x} ${y})`} className="e-w" />
          <ellipse
            cx={64 - x!}
            cy={y}
            rx="12"
            ry="4.8"
            transform={`rotate(${-r!} ${64 - x!} ${y})`}
            className="e-k"
          />
          <ellipse
            cx={64 - x!}
            cy={y}
            rx="10"
            ry="3.2"
            transform={`rotate(${-r!} ${64 - x!} ${y})`}
            className="e-w"
          />
        </g>
      ))}
      <path d="M18 54L15 22l11 11 6-16 6 16 11-11-3 32z" className="e-k" />
      <path d="M21 50L19.5 31l7 7 5.5-12 5.5 12 7-7L43 50z" className="e-a" />
      <rect x="18" y="49" width="28" height="8" rx="2.4" className="e-k" />
      <rect x="20" y="51.2" width="24" height="3.6" rx="1.6" className="e-b" />
      <circle cx="32" cy="42" r="2.8" className="e-w" />
      <circle cx="15" cy="21" r="2.3" className="e-w" />
      <circle cx="32" cy="15.5" r="2.5" className="e-w" />
      <circle cx="49" cy="21" r="2.3" className="e-w" />
    </>
  ),
  towerbolt: (
    <>
      <path d="M17 60V26h-5V12h8v5h5v-5h8v5h5v-5h8v14h-5v34z" className="e-k" />
      <path d="M20 58V24h-5v-8h3v5h9v-5h4v5h9v-5h3v8h-5v34z" className="e-b" opacity=".7" />
      <path d="M36 6L22 34h9l-5 24 18-30h-10l8-22z" className="e-k" transform="translate(2 0)" />
      <path
        d="M36 9L25 32h9l-3.5 18 14-24H35l6-17z"
        className="e-a"
        transform="translate(2 0) translate(-1 0)"
      />
      <path d="M38 12l-6 15" className="e-sw" strokeWidth="2" opacity=".7" />
    </>
  ),

  // Forces of nature: a four-bladed whirlwind
  whirl: (
    <>
      {[0, 90, 180, 270].map((r) => (
        <g key={r} style={ROT} transform={`rotate(${r} 32 32)`}>
          <Out d="M32 32C31 16 40 6 55 7c-2 13-9 22-23 25z" />
          <path d="M32 32C31 17 40 8 52 9c-2 11-8 19-20 23z" className={r % 180 ? 'e-b' : 'e-a'} />
          <path
            d="M36 14c5-4 9-5 13-5"
            className="e-sw"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity=".7"
          />
        </g>
      ))}
      <circle cx="32" cy="32" r="7.5" className="e-k" />
      <circle cx="32" cy="32" r="5" className="e-w" />
    </>
  ),
  // Sinnoh guardians: a volcano with its flame
  volcano: (
    <>
      <Out d="M3 58L23 22l7 7 6-15 24 44z" />
      <path d="M3 58L23 22l7 7 6-15 24 44z" className="e-b" />
      <path d="M36 14l-6 15 5 8 6-9 4 10 5-1z" className="e-a" />
      <path
        d="M36 14L33 30M38 30l3 14"
        className="e-sw"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity=".6"
      />
      <path d="M36 14c-8-5-4-11-1-14 0 5 6 6 8 11 1-2 2-4 1-6 4 4 3 11-8 9z" className="e-k" />
      <path d="M36 13c-5-3-3-7-1-10 1 3 5 4 6 8-1 2-3 3-5 2z" className="e-a" />
      <path d="M36 12c-2-1-1-3 0-4 0 2 2 2 2 3z" className="e-w" />
    </>
  ),
  // Dreams and nightmares: a crescent moon and its stars
  crescent: (
    <>
      <Out d="M41 5A27 27 0 1 0 59 43 21 21 0 0 1 41 5z" />
      <path d="M41 5A27 27 0 1 0 59 43 21 21 0 0 1 41 5z" className="e-a" />
      <path
        d="M22 22A17 17 0 0 0 24 46"
        className="e-sw"
        strokeWidth="3"
        strokeLinecap="round"
        opacity=".7"
      />
      <path d="M46 20l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" className="e-w" />
      <path d="M54 4l1.2 3 3 1.2-3 1.2L54 12l-1.2-2.6-3-1.2 3-1.2z" className="e-w" opacity=".8" />
    </>
  ),
  // Prince of the seas: a drop holding a pearl
  pearl: (
    <>
      <Out d="M32 3C45 21 52 30 52 41A20 20 0 0 1 12 41C12 30 19 21 32 3z" />
      <path d="M32 3C45 21 52 30 52 41A20 20 0 0 1 12 41C12 30 19 21 32 3z" className="e-a" />
      <path d="M32 3C45 21 52 30 52 41A20 20 0 0 1 32 61z" className="e-b" opacity=".45" />
      <path d="M19 38c0-6 3-11 7-16" className="e-sw" strokeWidth="3" strokeLinecap="round" opacity=".8" />
      <circle cx="32" cy="42" r="9" className="e-k" />
      <circle cx="32" cy="42" r="6.6" className="e-w" />
      <circle cx="30" cy="40" r="2" className="e-a" opacity=".7" />
    </>
  ),
  // Messenger of the stars: a wishing star in its ring
  wishstar: (
    <>
      <circle
        cx="32"
        cy="32"
        r="29"
        className="e-sa"
        strokeWidth="2"
        strokeDasharray="2 5"
        strokeLinecap="round"
      />
      <Out d="M32 6l6.5 17.1 18.2.9-14.2 11.4 4.8 17.6L32 43l-15.3 10 4.8-17.6L7.3 24l18.2-.9z" />
      <path
        d="M32 6l6.5 17.1 18.2.9-14.2 11.4 4.8 17.6L32 43l-15.3 10 4.8-17.6L7.3 24l18.2-.9z"
        className="e-a"
      />
      <path d="M32 6l6.5 17.1L32 32zM42.5 35.4l4.8 17.6L32 43z" className="e-w" opacity=".6" />
      <circle cx="58" cy="10" r="2.5" className="e-w" />
      <circle cx="8" cy="52" r="2" className="e-w" opacity=".8" />
    </>
  ),
  // Chosen of Arceus: the wheel of creation
  plate: (
    <>
      <circle cx="32" cy="32" r="29" className="e-k" />
      <circle cx="32" cy="32" r="25.5" className="e-a" />
      {[0, 45, 90, 135].map((r) => (
        <rect
          key={r}
          x="30.5"
          y="9"
          width="3"
          height="46"
          className="e-b"
          style={ROT}
          transform={`rotate(${r} 32 32)`}
        />
      ))}
      <circle cx="32" cy="32" r="17" className="e-k" />
      <circle cx="32" cy="32" r="14.5" className="e-w" />
      <circle cx="32" cy="32" r="14.5" className="e-a" opacity=".35" />
      {[0, 60, 120, 180, 240, 300].map((r) => (
        <circle
          key={r}
          cx="32"
          cy="9.5"
          r="3"
          className="e-w"
          style={ROT}
          transform={`rotate(${r + 30} 32 32)`}
        />
      ))}
      <circle cx="32" cy="32" r="6" className="e-k" />
      <circle cx="32" cy="32" r="3.6" className="e-a" />
    </>
  ),
  // Fourth musketeer: a rapier with a winged guard
  rapier: (
    <>
      <Out d="M32 2l5 38H27z" />
      <path d="M32 2l5 38H27z" className="e-w" />
      <path d="M32 2l2.5 38H32z" className="e-a" opacity=".5" />
      <Out d="M9 40c6-6 14-5 23-2 9-3 17-4 23 2-6 3-12 3-23 1-11 2-17 2-23-1z" />
      <path d="M9 40c6-6 14-5 23-2 9-3 17-4 23 2-6 3-12 3-23 1-11 2-17 2-23-1z" className="e-a" />
      <rect x="29" y="42" width="6" height="12" rx="1.5" className="e-k" />
      <rect x="30.2" y="43" width="3.6" height="10" className="e-b" />
      <circle cx="32" cy="58" r="4.2" className="e-k" />
      <circle cx="32" cy="58" r="2.6" className="e-a" />
    </>
  ),
  // Myths of Unova: a victory V crowned with a star
  victory: (
    <>
      <Out d="M6 14h13l13 28 13-28h13L40 58H24z" />
      <path d="M6 14h13l13 28 13-28h13L40 58H24z" className="e-a" />
      <path d="M19 14l13 28V58H24z" className="e-b" opacity=".4" />
      <path d="M19 14l13 28" className="e-sw" strokeWidth="2" opacity=".6" />
      <Out d="M32 0l3 6.5 7 .8-5.2 4.8 1.5 7-6.3-3.6-6.3 3.6 1.5-7L22 7.3l7-.8z" />
      <path d="M32 0l3 6.5 7 .8-5.2 4.8 1.5 7-6.3-3.6-6.3 3.6 1.5-7L22 7.3l7-.8z" className="e-w" />
    </>
  ),
  // Myths of Kalos: a ring set with a jewel
  ring: (
    <>
      <circle cx="32" cy="42" r="15" className="e-sk" strokeWidth="10" />
      <circle cx="32" cy="42" r="15" className="e-sa" strokeWidth="5.4" />
      <circle
        cx="32"
        cy="42"
        r="15"
        className="e-sw"
        strokeWidth="1.6"
        strokeDasharray="14 80"
        strokeDashoffset="-30"
        opacity=".8"
      />
      <Out d="M32 3l12 11-12 17L20 14z" />
      <path d="M32 3l12 11-12 17L20 14z" className="e-a" />
      <path d="M20 14h24L32 31z" className="e-b" opacity=".5" />
      <path d="M32 3l-5 11h10zM27 14l5 17 5-17" className="e-w" opacity=".55" />
      <path d="M50 8l1.4 3.4L55 13l-3.6 1.4L50 18l-1.4-3.6L45 13l3.6-1.6z" className="e-w" />
    </>
  ),
  // Cosmic lineage: sun and moon in one disc
  sunmoon: (
    <>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((r) => (
        <path
          key={r}
          d="M32 1v8"
          className="e-sa"
          strokeWidth="3.4"
          strokeLinecap="round"
          style={ROT}
          transform={`rotate(${r} 32 32)`}
        />
      ))}
      <circle cx="32" cy="32" r="21" className="e-k" />
      <circle cx="32" cy="32" r="18" className="e-a" />
      <path d="M39 15A18 18 0 1 0 47 46 14 14 0 0 1 39 15z" className="e-k" />
      <path d="M38 17A16 16 0 1 0 45 44 12.5 12.5 0 0 1 38 17z" className="e-b" />
      <path
        d="M26 24a10 10 0 0 0 0 16"
        className="e-sw"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity=".65"
      />
      <circle cx="46" cy="30" r="2" className="e-w" />
    </>
  ),
  // Myths of Alola: a hibiscus
  hibiscus: (
    <>
      {[0, 72, 144, 216, 288].map((r) => (
        <g key={r} style={ROT} transform={`rotate(${r} 32 32)`}>
          <ellipse cx="32" cy="17" rx="11" ry="14" className="e-k" />
          <ellipse cx="32" cy="17" rx="8.4" ry="11.4" className="e-a" />
          <path d="M32 8v14" className="e-sb" strokeWidth="1.6" strokeLinecap="round" opacity=".6" />
        </g>
      ))}
      <circle cx="32" cy="32" r="8" className="e-k" />
      <circle cx="32" cy="32" r="5.6" className="e-b" />
      <path d="M32 32l9-15" className="e-sk" strokeWidth="3" strokeLinecap="round" />
      <circle cx="41.5" cy="16.5" r="3.2" className="e-w" />
    </>
  ),
  // Synthetic chimera: a visored mask
  visor: (
    <>
      <Out d="M10 12h44v24c0 12-10 22-22 24C20 58 10 48 10 36z" />
      <path d="M10 12h44v24c0 12-10 22-22 24C20 58 10 48 10 36z" className="e-a" />
      <path d="M32 12h22v24c0 12-10 22-22 24z" className="e-b" opacity=".35" />
      <path d="M14 24h36v9H36l-4 4-4-4H14z" className="e-k" />
      <path d="M17 26.5h30v3.5H17z" className="e-w" opacity=".85" />
      <circle cx="16" cy="16" r="2" className="e-k" />
      <circle cx="48" cy="16" r="2" className="e-k" />
      <path d="M26 46h12M28 51h8" className="e-sk" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  // Steel smith: a hexagonal nut
  nut: (
    <>
      <Out d="M32 3l23 13v32L32 61 9 48V16z" />
      <path d="M32 3l23 13v32L32 61 9 48V16z" className="e-a" />
      <path d="M32 3l23 13v32L32 61z" className="e-b" opacity=".4" />
      <path d="M9 16l23 13 23-13" className="e-sw" strokeWidth="1.6" opacity=".6" />
      <circle cx="32" cy="32" r="13" className="e-k" />
      <circle cx="32" cy="32" r="10" className="e-sa" strokeWidth="0" />
      <circle cx="32" cy="32" r="10" className="e-w" opacity=".85" />
      <circle cx="32" cy="32" r="5.5" className="e-k" />
    </>
  ),
  // Saviour of Galar: a shield crossed by a sword
  shieldsword: (
    <>
      <Out d="M10 10h44v24c0 13-10 21-22 27C20 55 10 47 10 34z" />
      <path d="M10 10h44v24c0 13-10 21-22 27C20 55 10 47 10 34z" className="e-a" />
      <path d="M32 10h22v24c0 13-10 21-22 27z" className="e-b" opacity=".45" />
      <path d="M10 26h44" className="e-sk" strokeWidth="2" opacity=".5" />
      <Out d="M32 0l4 9v26H28V9z" />
      <path d="M32 0l4 9v26H28V9z" className="e-w" />
      <rect x="22" y="33" width="20" height="5" rx="2" className="e-k" />
      <rect x="23.5" y="34.2" width="17" height="2.6" className="e-a" />
      <rect x="29.6" y="38" width="4.8" height="12" className="e-k" />
      <rect x="30.8" y="39" width="2.4" height="10" className="e-b" />
    </>
  ),
  // Master of the Regis: the golems' stone slab with its seven dots
  braille: (
    <>
      <Out d="M32 3l29 55H3z" />
      <path d="M32 3l29 55H3z" className="e-b" />
      <path d="M32 3l29 55H32z" className="e-a" opacity=".3" />
      {(
        [
          [32, 21],
          [24, 35],
          [40, 35],
          [16, 49],
          [32, 49],
          [48, 49],
        ] as const
      ).map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="4.2" className="e-k" />
          <circle cx={x} cy={y} r="2.8" className="e-w" />
        </g>
      ))}
    </>
  ),
  // Rider of the Crown: a lucky horseshoe
  horseshoe: (
    <>
      <Out d="M10 60V30a22 22 0 0 1 44 0v30H41V31a9 9 0 0 0-18 0v29z" />
      <path d="M10 60V30a22 22 0 0 1 44 0v30H41V31a9 9 0 0 0-18 0v29z" className="e-a" />
      <path d="M32 8a22 22 0 0 1 22 22v30H41V31a9 9 0 0 0-9-9z" className="e-b" opacity=".4" />
      <path
        d="M14 30a18 18 0 0 1 12-17"
        className="e-sw"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity=".7"
      />
      {(
        [
          [16.5, 38],
          [16.5, 49],
          [47.5, 38],
          [47.5, 49],
          [21, 22],
          [43, 22],
        ] as const
      ).map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="1.9" className="e-k" />
      ))}
      <path d="M32 1l2 4.5 4.8.5-3.6 3.2 1 4.8L32 11.4l-4.2 2.6 1-4.8-3.6-3.2 4.8-.5z" className="e-w" />
    </>
  ),
  // Scourge of Ruin: four standing stones, cracked
  pillars: (
    <>
      {(
        [
          [5, 22],
          [19, 8],
          [33, 14],
          [47, 28],
        ] as const
      ).map(([x, top]) => (
        <g key={x}>
          <Out d={`M${x} 56V${top + 6}l5.5-6 5.5 6V56z`} />
          <path d={`M${x} 56V${top + 6}l5.5-6 5.5 6V56z`} className={x % 28 === 5 ? 'e-a' : 'e-b'} />
          <path
            d={`M${x + 5.5} ${top + 12}l-2 6 3 4-2 7`}
            className="e-sk"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      ))}
      <Out d="M1 62h62" />
      <path d="M1 62h62" className="e-sa" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  // Faithful friend: a paw print
  paw: (
    <>
      <Out d="M32 30c-10 0-17 9-17 17 0 8 6 11 12 10 3-.6 4-1.6 5-1.6s2 1 5 1.6c6 1 12-2 12-10 0-8-7-17-17-17z" />
      <path
        d="M32 30c-10 0-17 9-17 17 0 8 6 11 12 10 3-.6 4-1.6 5-1.6s2 1 5 1.6c6 1 12-2 12-10 0-8-7-17-17-17z"
        className="e-a"
      />
      {(
        [
          [11, 28, 6, 8, -20],
          [24, 14, 6, 9, -6],
          [40, 14, 6, 9, 6],
          [53, 28, 6, 8, 20],
        ] as const
      ).map(([x, y, rx, ry, rot]) => (
        <g key={x}>
          <ellipse
            cx={x}
            cy={y}
            rx={rx + 2}
            ry={ry + 2}
            className="e-k"
            style={ROT}
            transform={`rotate(${rot} ${x} ${y})`}
          />
          <ellipse
            cx={x}
            cy={y}
            rx={rx}
            ry={ry}
            className="e-a"
            style={ROT}
            transform={`rotate(${rot} ${x} ${y})`}
          />
        </g>
      ))}
      <path d="M22 44c3-4 8-5 12-3" className="e-sw" strokeWidth="2.4" strokeLinecap="round" opacity=".7" />
    </>
  ),
  // Secrets of Paldea: Ogerpon's mask with its leaf crown
  mask: (
    <>
      <Out d="M32 2c-3 6-9 9-14 9 2 5 8 8 14 8s12-3 14-8c-5 0-11-3-14-9z" />
      <path d="M32 2c-3 6-9 9-14 9 2 5 8 8 14 8s12-3 14-8c-5 0-11-3-14-9z" className="e-b" />
      <Out d="M9 29C9 18 19 14 32 14s23 4 23 15c0 15-10 31-23 31S9 44 9 29z" />
      <path d="M9 29C9 18 19 14 32 14s23 4 23 15c0 15-10 31-23 31S9 44 9 29z" className="e-a" />
      <path d="M32 14c13 0 23 4 23 15 0 15-10 31-23 31z" className="e-b" opacity=".3" />
      <path d="M15 31c3-4 9-4 12 0-3 3-9 3-12 0zM37 31c3-4 9-4 12 0-3 3-9 3-12 0z" className="e-k" />
      <path d="M26 46c4 3 8 3 12 0" className="e-sk" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="16" cy="42" r="3" className="e-w" opacity=".7" />
      <circle cx="48" cy="42" r="3" className="e-w" opacity=".7" />
    </>
  ),
  // Cosmic lineage: a spiral nebula
  nebula: (
    <>
      <circle cx="32" cy="32" r="29" className="e-k" />
      <circle cx="32" cy="32" r="26" className="e-b" />
      {[0, 180].map((r) => (
        <g key={r} style={ROT} transform={`rotate(${r} 32 32)`}>
          <path
            d="M33 31C33 26 38 24 42 27S48 38 40 44 22 47 15 38 14 18 26 10 45 7 54 17"
            className="e-sa"
            strokeWidth="4.4"
            strokeLinecap="round"
          />
          <path
            d="M33 31C33 26 38 24 42 27S48 38 40 44 22 47 15 38 14 18 26 10 45 7 54 17"
            className="e-sw"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity=".7"
          />
        </g>
      ))}
      <circle cx="32" cy="32" r="7" className="e-k" />
      <circle cx="32" cy="32" r="4.8" className="e-w" />
      <circle cx="14" cy="16" r="1.6" className="e-w" />
      <circle cx="51" cy="50" r="1.4" className="e-w" opacity=".8" />
      <circle cx="49" cy="13" r="1.2" className="e-w" opacity=".7" />
    </>
  ),
  // Guardian of the sky: a rainbow rising from a cloud
  skyrainbow: (
    <>
      <path d="M14 46a18 18 0 0 1 36 0" className="e-sk" strokeWidth="20" />
      <path d="M7 46a25 25 0 0 1 50 0" className="e-sb" strokeWidth="4.4" />
      <path d="M12 46a20 20 0 0 1 40 0" className="e-sw" strokeWidth="4.4" />
      <path d="M16.5 46a15.5 15.5 0 0 1 31 0" className="e-sa" strokeWidth="4.4" />
      <path d="M21 46a11 11 0 0 1 22 0" className="e-sb" strokeWidth="4.4" opacity=".75" />
      {(
        [
          [15, 51, 9],
          [29, 46, 12],
          [44, 51, 9],
        ] as const
      ).map(([cx, cy, r]) => (
        <circle key={cx} cx={cx} cy={cy} r={r + 2.4} className="e-k" />
      ))}
      <rect x="13" y="51" width="33" height="10.4" className="e-k" />
      {(
        [
          [15, 51, 9],
          [29, 46, 12],
          [44, 51, 9],
        ] as const
      ).map(([cx, cy, r]) => (
        <circle key={cx} cx={cx} cy={cy} r={r} className="e-w" />
      ))}
      <rect x="13" y="51" width="33" height="8" className="e-w" />
      <path d="M13 58h33" className="e-sa" strokeWidth="2" opacity=".5" />
      <path d="M21 41a8 8 0 0 1 8-5" className="e-sa" strokeWidth="2" strokeLinecap="round" opacity=".6" />
    </>
  ),
  // Chosen of the Legends: a radiant star under a halo
  chosen: (
    <>
      {[-72, -48, -24, 0, 24, 48, 72].map((r) => (
        <path
          key={r}
          d="M32 44V6"
          className="e-sa"
          strokeWidth={r % 48 === 0 ? 2.4 : 3.4}
          strokeLinecap="round"
          opacity={r % 48 === 0 ? 0.6 : 0.9}
          style={ROT}
          transform={`rotate(${r} 32 44)`}
        />
      ))}
      <path
        d="M32 18l5.4 18.6L56 42l-18.6 5.4L32 66l-5.4-18.6L8 42l18.6-5.4z"
        className="e-k"
        stroke="#0b0820"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M32 20l4.6 17.4L54 42l-17.4 4.6L32 64l-4.6-17.4L10 42l17.4-4.6z" className="e-a" />
      <path d="M32 20l4.6 17.4L32 42zM32 64l-4.6-17.4L32 42z" className="e-w" opacity=".7" />
      <circle cx="32" cy="42" r="4" className="e-w" />
      <ellipse cx="32" cy="9" rx="15" ry="5.6" className="e-sk" strokeWidth="6.6" />
      <ellipse cx="32" cy="9" rx="15" ry="5.6" className="e-sa" strokeWidth="3.4" />
      <path d="M22 7.6c4-2 10-2 14-1" className="e-sw" strokeWidth="1.2" strokeLinecap="round" opacity=".8" />
    </>
  ),
  // Knight of Justice: three swords fanned out
  justice: (
    <>
      {[-30, 30, 0].map((r) => (
        <g key={r} style={ROT} transform={`rotate(${r} 32 60)`}>
          <Out d={r === 0 ? 'M32 1l5 38h-10z' : 'M32 8l4 31h-8z'} />
          <path d={r === 0 ? 'M32 1l5 38h-10z' : 'M32 8l4 31h-8z'} className="e-w" />
          <path d={r === 0 ? 'M32 1l2.5 38H32z' : 'M32 8l2 31H32z'} className="e-a" opacity=".5" />
          <rect x="23" y="39" width="18" height="4.4" rx="2" className="e-k" />
          <rect x="24.4" y="40" width="15.2" height="2.4" className="e-a" />
          <rect x="30" y="43" width="4" height="12" className="e-k" />
          <rect x="31" y="44" width="2" height="10" className="e-b" />
        </g>
      ))}
      <circle cx="32" cy="60" r="4.6" className="e-k" />
      <circle cx="32" cy="60" r="2.8" className="e-a" />
    </>
  ),
  // Master of the Climate: sun, storm cloud, lightning and rain
  // Tower 150: an arrow breaking through a stone ceiling
  ceilingbreak: (
    <>
      <Out d="M3 7H25L29 13 23 20H3z" />
      <path d="M3 7H25L29 13 23 20H3z" className="e-b" />
      <Out d="M61 7H39L36 14 41 20H61z" />
      <path d="M61 7H39L36 14 41 20H61z" className="e-b" />
      <path d="M7 11H20M44 11H57" className="e-sw" strokeWidth="1.6" strokeLinecap="round" opacity=".5" />
      <Out d="M32 2L45 16H37V59H27V16H19z" />
      <path d="M32 2L45 16H37V59H27V16H19z" className="e-a" />
      <path d="M30 19V55" className="e-sw" strokeWidth="2" strokeLinecap="round" opacity=".7" />
      <path d={diamond(14, 28, 3, 3.5)} className="e-w" />
      <path d={diamond(51, 29, 3, 3.5)} className="e-w" />
      <path d={diamond(20, 38, 2, 2.5)} className="e-w" opacity=".8" />
      <path d={diamond(45, 40, 2, 2.5)} className="e-w" opacity=".8" />
    </>
  ),
  // Tower 400: a shield holding two snowy peaks under a star
  peakshield: (
    <>
      <Out d="M32 3L56 11V29C56 46 46 55 32 61 18 55 8 46 8 29V11z" />
      <path d="M32 3L56 11V29C56 46 46 55 32 61 18 55 8 46 8 29V11z" className="e-b" />
      <path d="M32 7L52 14V29C52 43 44 51 32 56z" fill={LIGHT} opacity=".08" />
      {ink('M12 45L24 25 30 34 38 21 52 45z')}
      <path d="M24 25l-4 7 4-2 3 3zM38 21l-5 8 5-3 4 3z" className="e-w" />
      <path d={spark(32, 13, 6)} className="e-w" />
    </>
  ),
  // Tower 500: a brick wall with a hole of light knocked through it
  wallbreak: (
    <>
      <Out d="M5 17H59V58H5z" />
      <path d="M5 17H59V58H5z" className="e-b" />
      <path
        d="M5 31H59M5 45H59M22 17V31M42 17V31M14 31V45M32 31V45M50 31V45M22 45V58M42 45V58"
        stroke={INK}
        strokeWidth="2.500"
      />
      <path d="M23 22L31 27 26 34 34 38 29 47 38 53 45 41 39 34 46 26 37 20z" fill={INK} />
      <path d="M26 24L31 28 28 34 35 38 32 46 38 49 42 41 36 34 42 27 37 23z" className="e-w" />
      {ink('M48 2h11v7H48z', MAIN, 2.5)}
      {ink('M4 4l9-2 1 6-9 2z', MAIN, 2.5)}
    </>
  ),
  // Tower 600: a stairway climbing to a star
  stairway: (
    <>
      <Out d="M4 59V49H16V39H28V29H40V19H52V9H60V59z" />
      <path d="M4 59V49H16V39H28V29H40V19H52V9H60V59z" className="e-b" />
      <path
        d="M5 49H16M17 39H28M29 29H40M41 19H52M53 9H59"
        stroke={MAIN}
        strokeWidth="3.500"
        strokeLinecap="round"
      />
      <path d={spark(19, 18, 9)} className="e-k" />
      <path d={spark(19, 18, 7)} className="e-w" />
      <path d={spark(33, 8, 4)} className="e-w" opacity=".85" />
      <circle cx="8" cy="31" r="1.800" className="e-w" opacity=".7" />
    </>
  ),
  // Tower 700: a lone spire under a halo, light pouring from its tip
  spire: (
    <>
      <path
        d="M32 15L5 4M32 15L59 4M32 15L3 24M32 15L61 24M32 15L9 40M32 15L55 40"
        className="e-sw"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".55"
      />
      <Out d="M32 3L41 21V56H23V21z" />
      <path d="M32 3L41 21V56H23V21z" className="e-a" />
      <path d="M32 3L41 21V56H32z" className="e-b" opacity=".45" />
      <path d="M30 28h4v9h-4zM30 42h4v7h-4z" fill={INK} />
      {ink('M13 55H51V62H13z', SHADE, 2.5)}
      <ellipse cx="32" cy="8" rx="13" ry="3.500" fill="none" stroke={INK} strokeWidth="5" />
      <ellipse cx="32" cy="8" rx="13" ry="3.500" fill="none" stroke={LIGHT} strokeWidth="2.200" />
    </>
  ),
  storm: (
    <>
      {[0, 60, 120, 180, 240, 300].map((r) => (
        <path
          key={r}
          d="M15 3v5"
          className="e-sw"
          strokeWidth="2.6"
          strokeLinecap="round"
          style={ROT}
          transform={`rotate(${r} 15 15)`}
        />
      ))}
      <circle cx="15" cy="15" r="7.4" className="e-k" />
      <circle cx="15" cy="15" r="5.4" className="e-w" />
      {(
        [
          [22, 34, 10],
          [35, 29, 13],
          [49, 35, 9],
        ] as const
      ).map(([cx, cy, r]) => (
        <circle key={cx} cx={cx} cy={cy} r={r + 2.4} className="e-k" />
      ))}
      <rect x="20" y="34" width="38" height="12.4" className="e-k" />
      {(
        [
          [22, 34, 10],
          [35, 29, 13],
          [49, 35, 9],
        ] as const
      ).map(([cx, cy, r]) => (
        <circle key={cx} cx={cx} cy={cy} r={r} className="e-a" />
      ))}
      <rect x="20" y="34" width="38" height="10" className="e-a" />
      <path d="M12 44h46" className="e-sb" strokeWidth="2.4" opacity=".7" />
      <path
        d="M38 34l-9 14h7l-5 13 14-17h-8l5-10z"
        className="e-k"
        stroke="#0b0820"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M38 35l-7 11h7l-3.4 9.6L45 43h-8l4-8z" className="e-w" />
      <path
        d="M17 48l-2 6M25 49l-2 6M49 48l-2 6M57 47l-2 6"
        className="e-sw"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </>
  ),
  // Sauveur de Galar: Eternatus' dark star, a spiked burst around a glowing core
  eternamax: (
    <>
      {[0, 45].map((r) => (
        <g key={r} style={ROT} transform={`rotate(${r} 32 32)`}>
          <Out d="M32 1l5 22h22l-18 9 18 9H37l-5 22-5-22H5l18-9-18-9h22z" />
        </g>
      ))}
      {[0, 45].map((r) => (
        <g key={r} style={ROT} transform={`rotate(${r} 32 32)`}>
          <path d="M32 3l4 20.5 20 8.5-20 8.5L32 61l-4-20.5L8 32l20-8.5z" className={r ? 'e-b' : 'e-a'} />
        </g>
      ))}
      <circle cx="32" cy="32" r="12" className="e-k" />
      <circle cx="32" cy="32" r="9.4" className="e-w" />
      <circle cx="32" cy="32" r="5" className="e-a" />
    </>
  ),
  // ---- Awakening: one drawing for each rank, in the colours of the awakening gauge ----
  // Rank 1: the spark, the first light of the bond between the trainer and the Pokémon
  'awaken-spark': (
    <>
      <circle cx="32" cy="32" r="31" className="e-k" opacity=".9" />
      <circle cx="32" cy="32" r="24.5" className="e-sa awk-ring" strokeWidth="1.6" strokeDasharray="2 4" />
      <g className="awk-pulse">
        <Out d={spark(32, 32, 22)} />
        <path d={spark(32, 32, 20)} className="e-a" />
        <path d={spark(32, 32, 10.5)} className="e-w" />
      </g>
      <circle cx="32" cy="32" r="3" className="e-b" />
      <circle cx="32" cy="32" r="1.6" className="e-w" />
      <path d={spark(13, 14, 4.2)} className="e-w awk-twinkle" />
      <path d={spark(51, 50, 3.6)} className="e-w awk-twinkle b" />
    </>
  ),
  // Rank 2: two rings linked by a spark, the synergy
  'awaken-link': (
    <>
      <circle cx="32" cy="32" r="31" className="e-k" opacity=".9" />
      <g className="awk-link">
        <circle cx="21" cy="32" r="15" className="e-sk" strokeWidth="9" />
        <circle cx="21" cy="32" r="15" className="e-sa" strokeWidth="5.4" />
        <circle cx="43" cy="32" r="15" className="e-sk" strokeWidth="9" />
        <circle cx="43" cy="32" r="15" className="e-sb" strokeWidth="5.4" />
        <circle cx="43" cy="32" r="15" className="e-sw" strokeWidth="1.2" opacity=".55" />
        <circle cx="21" cy="32" r="15" className="e-sw" strokeWidth="1.2" opacity=".55" />
        {/* the rings pass over and under each other */}
        <path
          d="M28.95 19.28A15 15 0 0 1 34.24 24.96"
          className="e-sk"
          strokeWidth="9"
          strokeLinecap="butt"
        />
        <path
          d="M28.95 19.28A15 15 0 0 1 34.24 24.96"
          className="e-sa"
          strokeWidth="5.4"
          strokeLinecap="butt"
        />
        <path
          d="M35.05 44.72A15 15 0 0 1 29.76 39.04"
          className="e-sk"
          strokeWidth="9"
          strokeLinecap="butt"
        />
        <path
          d="M35.05 44.72A15 15 0 0 1 29.76 39.04"
          className="e-sb"
          strokeWidth="5.4"
          strokeLinecap="butt"
        />
      </g>
      <path d={spark(32, 32, 7.5)} className="e-w awk-pulse" />
      <path d={spark(32, 8, 3.6)} className="e-w awk-twinkle" />
      <path d={spark(32, 56, 3.6)} className="e-w awk-twinkle b" />
    </>
  ),
  // Rank 3: the crystal that breaks the limits
  'awaken-crystal': (
    <>
      <circle cx="32" cy="32" r="31" className="e-k" opacity=".9" />
      <path d="M7 38A26 26 0 0 1 13 14" className="e-sa awk-ring" strokeWidth="2" strokeLinecap="round" />
      <path d="M57 26A26 26 0 0 1 51 50" className="e-sa awk-ring" strokeWidth="2" strokeLinecap="round" />
      <Out d="M32 4L47 21L40 52L32 60L24 52L17 21z" />
      <path d="M32 4L47 21L40 52L32 60L24 52L17 21z" className="e-a" />
      <path d="M32 4L17 21L24 52L32 60z" className="e-b" />
      <path d="M32 7L40 21H24z" className="e-w" opacity=".92" />
      <path d="M17 21H47M24 52L32 21L40 52" className="e-sw" strokeWidth="1" opacity=".55" fill="none" />
      <path d="M32 21V60" className="e-sw" strokeWidth="1" opacity=".35" fill="none" />
      <path d={spark(25, 15, 4.6)} className="e-w awk-twinkle" />
      <path d={spark(41, 40, 3.2)} className="e-w awk-twinkle b" />
    </>
  ),
  // Rank 4: the energy of the North, northern lights over a peak
  'awaken-aurora': (
    <>
      <clipPath id="awk-aurora-clip">
        <circle cx="32" cy="32" r="30" />
      </clipPath>
      <circle cx="32" cy="32" r="31" className="e-k" opacity=".94" />
      <circle cx="13" cy="15" r="1.5" className="e-w awk-twinkle" />
      <circle cx="51" cy="12" r="1.3" className="e-w awk-twinkle b" />
      <circle cx="55" cy="49" r="1.2" className="e-w awk-twinkle" />
      <circle cx="11" cy="48" r="1.1" className="e-w awk-twinkle b" />
      <g clipPath="url(#awk-aurora-clip)">
        <path
          d="M4 26C15 2 27 36 35 9S54 7 61 18"
          className="e-sk awk-ribbon"
          strokeWidth="10.5"
          strokeLinecap="round"
        />
        <path
          d="M4 26C15 2 27 36 35 9S54 7 61 18"
          className="e-sa awk-ribbon"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M3 41C15 17 27 46 38 23S54 22 62 32"
          className="e-sk awk-ribbon b"
          strokeWidth="9.5"
          strokeLinecap="round"
        />
        <path
          d="M3 41C15 17 27 46 38 23S54 22 62 32"
          className="e-sb awk-ribbon b"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M2 56C14 33 27 60 39 38S55 38 63 48"
          className="e-sk awk-ribbon"
          strokeWidth="8.5"
          strokeLinecap="round"
        />
        <path
          d="M2 56C14 33 27 60 39 38S55 38 63 48"
          className="e-sa awk-ribbon"
          strokeWidth="5"
          strokeLinecap="round"
          opacity=".9"
        />
        <path
          d="M6 23C16 4 28 33 35 11S53 10 58 18"
          className="e-sw awk-ribbon"
          strokeWidth="1.6"
          opacity=".85"
        />
        <path
          d="M5 38C16 20 28 43 38 25S53 25 60 32"
          className="e-sw awk-ribbon b"
          strokeWidth="1.3"
          opacity=".7"
        />
      </g>
    </>
  ),
  // Rank 5: the awakening at its peak, a sun with the five rank diamonds around it
  'awaken-sun': (
    <>
      <g className="awk-rays">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((r) => (
          <g key={r} style={ROT} transform={`rotate(${r} 32 32)`}>
            <Out d="M32 1L35.4 19L32 25L28.6 19z" />
            <path d="M32 3L34.4 18.6L32 22.6L29.6 18.6z" className={r % 90 ? 'e-b' : 'e-a'} />
          </g>
        ))}
      </g>
      <circle cx="32" cy="32" r="16" className="e-k" />
      <circle cx="32" cy="32" r="13.4" className="e-w" />
      <circle cx="32" cy="32" r="9.6" className="e-a" />
      <circle cx="32" cy="32" r="4.6" className="e-b" />
      <circle cx="32" cy="32" r="2" className="e-w" />
      <g className="awk-orbit">
        {[0, 1, 2, 3, 4].map((k) => {
          const a = ((-90 + k * 72) * Math.PI) / 180;
          const x = 32 + 24.5 * Math.cos(a);
          const y = 32 + 24.5 * Math.sin(a);
          return (
            <g key={k}>
              <path
                d={diamond(x, y, 4.6, 6.4)}
                className="e-k"
                stroke="#0b0820"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              <path d={diamond(x, y, 3.4, 5)} className="e-w" />
              <path d={diamond(x, y, 1.7, 2.6)} className="e-a" />
            </g>
          );
        })}
      </g>
    </>
  ),
  // Team, gold: three diamonds bound together, the pack
  'awaken-pack': (
    <>
      <circle cx="32" cy="32" r="31" className="e-k" opacity=".9" />
      <circle cx="32" cy="32" r="24.5" className="e-sa awk-ring" strokeWidth="1.4" strokeDasharray="2 4" />
      <path
        d="M32 15L15 45H49z"
        className="e-sa"
        strokeWidth="2"
        strokeLinejoin="round"
        fill="none"
        opacity=".85"
      />
      {[
        [32, 15, ''],
        [15, 45, 'b'],
        [49, 45, 'c'],
      ].map(([x, y, d]) => (
        <g key={`${x}`} className={`awk-diamond ${d}`}>
          <path
            d={diamond(x as number, y as number, 8.4, 11.6)}
            className="e-k"
            stroke="#0b0820"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path d={diamond(x as number, y as number, 7, 10)} className="e-a" />
          <path
            d={`M${x} ${(y as number) - 10}L${(x as number) + 7} ${y}H${x}z`}
            className="e-w"
            opacity=".55"
          />
          <path d={diamond(x as number, y as number, 3, 4.4)} className="e-w" />
        </g>
      ))}
      <path d={spark(32, 36, 5.6)} className="e-w awk-pulse" />
    </>
  ),
  // Team, legendary: a golden sunburst behind a crowned trio of diamonds
  'awaken-legend': (
    <>
      <g className="awk-rays">
        {Array.from({ length: 12 }, (_, k) => (
          <g key={k} style={ROT} transform={`rotate(${k * 30} 32 32)`}>
            <path d="M32 2V13" className="e-sa" strokeWidth="2.6" strokeLinecap="round" />
          </g>
        ))}
      </g>
      <circle cx="32" cy="32" r="21" className="e-k" />
      <circle cx="32" cy="32" r="18.6" className="e-b" />
      <path
        d={`M20 22L26 28L32 17L38 28L44 22L41 36H23z`}
        className="e-k"
        stroke="#0b0820"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d={`M21.4 24L26.4 29.4L32 19.4L37.6 29.4L42.6 24L40 34.6H24z`} className="e-a" />
      {[
        [16, 43, 5.4, 8, 'e-a'],
        [48, 43, 5.4, 8, 'e-a'],
        [32, 45, 7.4, 11, 'e-w'],
      ].map(([x, y, w, h, c], i) => (
        <g key={i}>
          <path
            d={diamond(x as number, y as number, (w as number) + 1.4, (h as number) + 1.8)}
            className="e-k"
            stroke="#0b0820"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d={diamond(x as number, y as number, w as number, h as number)} className={c as string} />
          <path
            d={diamond(x as number, y as number, (w as number) * 0.42, (h as number) * 0.5)}
            className={i === 2 ? 'e-a' : 'e-w'}
          />
        </g>
      ))}
      <path d={spark(32, 8, 4)} className="e-w awk-twinkle" />
    </>
  ),
  // Legend of Paldea: a flame and a lightning bolt facing each other (Koraidon and Miraidon)
  paradox: (
    <>
      <circle cx="32" cy="32" r="29" className="e-k" />
      <circle cx="32" cy="32" r="26" className="e-a" />
      <path d="M32 6a26 26 0 0 1 0 52z" className="e-b" />
      <path d="M32 6v52" className="e-sk" strokeWidth="2" />
      <path
        d="M21 50c-7-4-8-12-3-19 2 3 4 4 6 4-1-7 2-12 7-16 0 8 7 10 7 18 0 8-6 13-14 13h-3z"
        className="e-k"
        stroke="#0b0820"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M22 48c-5-3-6-10-2-15 2 2 4 3 6 2-1-6 1-10 5-13 0 7 6 9 6 16 0 6-5 10-11 10z"
        className="e-w"
      />
      <path
        d="M45 10L35 33h7l-4 21 14-26h-8l5-18z"
        className="e-k"
        stroke="#0b0820"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M44 13l-8 18h7l-3.4 16.4L50 29h-7z" className="e-a" />
    </>
  ),
  // Genetic prodigy: a DNA double helix
  dna: (
    <>
      <path
        d="M32.0 4.0 L36.3 6.0 L40.1 8.0 L43.0 10.0 L44.7 12.0 L44.9 14.0 L43.7 16.0 L41.2 18.0 L37.6 20.0 L33.5 22.0 L29.1 24.0 L25.1 26.0 L21.8 28.0 L19.7 30.0 L19.0 32.0 L19.7 34.0 L21.8 36.0 L25.1 38.0 L29.1 40.0 L33.5 42.0 L37.6 44.0 L41.2 46.0 L43.7 48.0 L44.9 50.0 L44.7 52.0 L43.0 54.0 L40.1 56.0 L36.3 58.0 L32.0 60.0"
        className="e-sk"
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32.0 4.0 L27.7 6.0 L23.9 8.0 L21.0 10.0 L19.3 12.0 L19.1 14.0 L20.3 16.0 L22.8 18.0 L26.4 20.0 L30.5 22.0 L34.9 24.0 L38.9 26.0 L42.2 28.0 L44.3 30.0 L45.0 32.0 L44.3 34.0 L42.2 36.0 L38.9 38.0 L34.9 40.0 L30.5 42.0 L26.4 44.0 L22.8 46.0 L20.3 48.0 L19.1 50.0 L19.3 52.0 L21.0 54.0 L23.9 56.0 L27.7 58.0 L32.0 60.0"
        className="e-sk"
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M40.1 8L23.9 8M44.5 15L19.5 15M33.5 22L30.5 22M20.6 29L43.4 29M21.8 36L42.2 36M35.6 43L28.4 43M44.9 50L19.1 50M38.3 57L25.7 57"
        className="e-sk"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M40.1 8L23.9 8M44.5 15L19.5 15M33.5 22L30.5 22M20.6 29L43.4 29M21.8 36L42.2 36M35.6 43L28.4 43M44.9 50L19.1 50M38.3 57L25.7 57"
        className="e-sb"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M32.0 4.0 L36.3 6.0 L40.1 8.0 L43.0 10.0 L44.7 12.0 L44.9 14.0 L43.7 16.0 L41.2 18.0 L37.6 20.0 L33.5 22.0 L29.1 24.0 L25.1 26.0 L21.8 28.0 L19.7 30.0 L19.0 32.0 L19.7 34.0 L21.8 36.0 L25.1 38.0 L29.1 40.0 L33.5 42.0 L37.6 44.0 L41.2 46.0 L43.7 48.0 L44.9 50.0 L44.7 52.0 L43.0 54.0 L40.1 56.0 L36.3 58.0 L32.0 60.0"
        className="e-sa"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32.0 4.0 L27.7 6.0 L23.9 8.0 L21.0 10.0 L19.3 12.0 L19.1 14.0 L20.3 16.0 L22.8 18.0 L26.4 20.0 L30.5 22.0 L34.9 24.0 L38.9 26.0 L42.2 28.0 L44.3 30.0 L45.0 32.0 L44.3 34.0 L42.2 36.0 L38.9 38.0 L34.9 40.0 L30.5 42.0 L26.4 44.0 L22.8 46.0 L20.3 48.0 L19.1 50.0 L19.3 52.0 L21.0 54.0 L23.9 56.0 L27.7 58.0 L32.0 60.0"
        className="e-sw"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="40.1" cy="8" r="2.6" className="e-w" />
      <circle cx="23.9" cy="8" r="2.6" className="e-w" />
      <circle cx="44.5" cy="15" r="2.6" className="e-w" />
      <circle cx="19.5" cy="15" r="2.6" className="e-w" />
      <circle cx="33.5" cy="22" r="2.6" className="e-w" />
      <circle cx="30.5" cy="22" r="2.6" className="e-w" />
      <circle cx="20.6" cy="29" r="2.6" className="e-w" />
      <circle cx="43.4" cy="29" r="2.6" className="e-w" />
      <circle cx="21.8" cy="36" r="2.6" className="e-w" />
      <circle cx="42.2" cy="36" r="2.6" className="e-w" />
      <circle cx="35.6" cy="43" r="2.6" className="e-w" />
      <circle cx="28.4" cy="43" r="2.6" className="e-w" />
      <circle cx="44.9" cy="50" r="2.6" className="e-w" />
      <circle cx="19.1" cy="50" r="2.6" className="e-w" />
      <circle cx="38.3" cy="57" r="2.6" className="e-w" />
      <circle cx="25.7" cy="57" r="2.6" className="e-w" />
    </>
  ),
  // Guardian of the beasts: thunder, fire and water, one coin each (Raikou, Entei, Suicune)
  beasts: (
    <>
      <path d="M32 17L17 45H47z" className="e-sk" strokeWidth="9" strokeLinejoin="round" />
      <path d="M32 17L17 45H47z" className="e-sa" strokeWidth="3.4" strokeLinejoin="round" opacity=".7" />
      {(
        [
          [32, 17],
          [17, 45],
          [47, 45],
        ] as const
      ).map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="14.5" className="e-k" />
          <circle cx={x} cy={y} r="12" className="e-a" />
          <circle cx={x} cy={y} r="12" className="e-sw" strokeWidth="1.2" opacity=".6" />
        </g>
      ))}
      <g transform="translate(32 17)">
        <path d="M3 -9L-5 1H0L-3 9L6 -2H1z" className="e-k" />
      </g>
      <g transform="translate(17 45)">
        <path
          d="M-1 -10C0 -6 6 -3 6 3A6.5 6.5 0 0 1 -7 3C-7 0 -5 -2 -4 -4C-3 -2 -2 -1 -1 -1C-2 -5 0 -7 -1 -10z"
          className="e-k"
        />
        <path d="M-0.5 8C-3.6 8 -4 4.4 -2 2.4C-1 4 1 4 1.4 2C3.4 4.4 3 8 -0.5 8z" className="e-a" />
      </g>
      <g transform="translate(47 45)">
        <path d="M0 -10C5 -3 8 0 8 4A8 8 0 0 1 -8 4C-8 0 -5 -3 0 -10z" className="e-k" />
        <path d="M-4 4a4.6 4.6 0 0 0 3.6 4.4" className="e-sa" strokeWidth="2" strokeLinecap="round" />
      </g>
    </>
  ),
  // Pokédex master: a handheld Pokédex with its lens and scanning screen
  pokedex: (
    <>
      <Out d="M14 3h36a8 8 0 0 1 8 8v42a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8V11a8 8 0 0 1 8-8z" />
      <path d="M14 3h36a8 8 0 0 1 8 8v42a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8V11a8 8 0 0 1 8-8z" className="e-w" />
      <path d="M36 3h14a8 8 0 0 1 8 8v42a8 8 0 0 1-8 8H36z" className="e-b" opacity=".18" />
      <circle cx="22" cy="19" r="9.5" className="e-k" />
      <circle cx="22" cy="19" r="7" className="e-a" />
      <circle cx="19.8" cy="16.8" r="2.2" className="e-w" />
      <rect x="37" y="11" width="15" height="4" rx="2" className="e-a" />
      <rect x="37" y="19" width="15" height="4" rx="2" className="e-a" opacity=".6" />
      <rect x="11" y="35" width="42" height="17" rx="4" className="e-k" />
      <rect x="13.4" y="37.4" width="37.2" height="12.2" rx="2.6" className="e-a" />
      <path d="M17 42h16M17 46h10" className="e-sk" strokeWidth="2" strokeLinecap="round" opacity=".7" />
      <circle cx="43.5" cy="43.5" r="3.4" className="e-w" />
    </>
  ),
};

/** Small icon of the Hard mode: the horned skull of the Hard seals, in their red (replaces the 🔥 emoji) */
export function HardIcon({ size = 16 }: { size?: number }) {
  return (
    <span
      className="hard-icon"
      style={{ '--c1': '#fca5a5', '--c2': '#7f1d1d', width: size, height: size } as CSSProperties}
      aria-hidden
    >
      <TitleEmblem id="skull" />
    </span>
  );
}

/** The icon of the Extreme mode: the Hard skull, crowned, in purple */
export function ExtremeIcon({ size = 16 }: { size?: number }) {
  return (
    <span
      className="hard-icon"
      style={{ '--c1': '#e9d5ff', '--c2': '#581c87', width: size, height: size } as CSSProperties}
      aria-hidden
    >
      <TitleEmblem id="skullcrown" />
    </span>
  );
}

export function TitleEmblem({ id }: { id: EmblemId }) {
  return (
    <svg className="tb-emblem" viewBox="0 0 64 64" aria-hidden focusable="false">
      {EMBLEM[id]}
    </svg>
  );
}

export const EMBLEM_IDS = Object.keys(EMBLEM) as EmblemId[];
