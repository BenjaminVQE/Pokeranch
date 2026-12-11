import {
  AWAKENING_ORNAMENT_PIPS,
  BALLS,
  ORNAMENT_STYLE,
  type BallType,
  type EmblemId,
  type OrnamentId,
} from '@pokeranch/shared';
import type { CSSProperties } from 'react';
import { itemUrl } from '../../lib/assets';
import { TitleEmblem } from './TitleEmblem';
import { TitleFlourish } from './TitleFlourish';

export interface TitleData {
  text: string;
  tier: string;
  ornament?: string | null;
  /** One of the 5 hardest achievements */
  elite?: boolean;
  /** Ball-opening titles show the matching Ball sprite instead of a symbol */
  ball?: string | null;
}

export type TitleSize = 'sm' | 'md' | 'lg' | 'xl';

const FX = [0, 1, 2, 3, 4, 5];
const FX_ELITE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
/** Colours of the Poké Ball title (Bronze has no ornament, so it would stay orange otherwise) */
const POKE_BALL_LOOK = { c1: '#f87171', c2: '#b91c1c' };
const TIER_STYLE: Record<string, { c1: string; c2: string }> = {
  bronze: { c1: '#fdba74', c2: '#9a3412' },
  silver: { c1: '#e2e8f0', c2: '#64748b' },
  gold: { c1: '#fde047', c2: '#b45309' },
  legendary: { c1: '#f0abfc', c2: '#6d28d9' },
};

/** Style level 1..5: the harder the achievement, the more elaborate the plaque */
export function titleLevel(t: { tier: string; elite?: boolean }): 1 | 2 | 3 | 4 | 5 {
  if (t.elite) return 5;
  return t.tier === 'legendary' ? 4 : t.tier === 'gold' ? 3 : t.tier === 'silver' ? 2 : 1;
}

/** What goes in the medallion: the Ball sprite for Ball titles, otherwise the title's symbol */
function Media({ ballSlug, glyph }: { ballSlug: string | null; glyph: string | null }) {
  if (ballSlug || glyph?.startsWith('item:')) {
    const slug = ballSlug ?? glyph!.slice(5);
    return (
      <span className="tb-art art-item">
        <img className="pixel" src={itemUrl(slug)} alt="" draggable={false} />
      </span>
    );
  }
  // « emblem:<id> »: one of the drawn emblems (vector art) instead of a text symbol
  if (glyph?.startsWith('emblem:')) return <TitleEmblem id={glyph.slice(7) as EmblemId} />;
  return glyph ? <span className="tb-sym">{glyph}</span> : null;
}

/** The Arena's titles move more at each league: how many balls circle them, shock waves and falling gold */
const ARENA_SHOW: Record<string, { balls?: number; waves?: number; gold?: number }> = {
  'arena-master': { balls: 2, waves: 1 },
  'arena-legend': { balls: 4, waves: 2, gold: 10 },
};

/**
 * The Pokédex Master's ring: a glossy sphere per type (all 18), each with its own symbol (original drawings, 24×24),
 * as the Pokédex holds every kind of Pokémon
 */
const ELEMENTS: { c: string; d: string }[] = [
  // fire: three flames
  {
    c: '#ef4444',
    d: 'M12 3c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3-1-3 0-6 1-8zM5 9c0 2-2 3-2 6 0 2 1 4 3 5-1-2-1-4 0-6zm14 0c0 2 2 3 2 6 0 2-1 4-3 5 1-2 1-4 0-6z',
  },
  // water: a drop with its glint
  { c: '#3b82f6', d: 'M18 4c-6 1-11 5-11 11a5 5 0 0 0 10 0c0-4-2-5-2-7 0-2 1-3 3-4zm-7 13a2 1 0 1 1 0-.1z' },
  // grass: a leaf and its veins
  {
    c: '#22c55e',
    d: 'M12 2C6 5 4 10 6 15c1 3 4 5 5 5v2h2v-2c1 0 4-2 5-5 2-5 0-10-6-13zm0 5v11m0-8-3-2m3 5-4-2m4 0 3-2m-3 5 4-2',
  },
  // lightning: a bolt
  { c: '#eab308', d: 'M14 2 5 14h6l-2 8 10-13h-6l3-7z' },
  // psychic: an eye
  {
    c: '#ec4899',
    d: 'M12 6C6 6 2 12 2 12s4 6 10 6 10-6 10-6-4-6-10-6zm0 2.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zm-1 1.5a1.3 1.3 0 1 0 0 .1z',
  },
  // fighting: a fist
  { c: '#dc2626', d: 'M5 4h3v6H5zm4 0h3v6H9zm4 0h3v6h-3zm4 1h3v6h-3zM5 11h15v4l-3 2v4h-7v-3l-2-1h-2l-1-2z' },
  // darkness: a dark moon
  { c: '#334155', d: 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9zm2 0a3 3 0 0 0 6 0z' },
  // metal: a triangle between brackets
  { c: '#94a3b8', d: 'M7 9h10l-5 7zM3 5h5l-1 2H5v4H3zm18 0h-5l1 2h2v4h2zM8 19h8l1-2h2l-1 4H6l-1-4h2z' },
  // dragon: a hooked crest
  { c: '#a16207', d: 'M19 5C13 2 6 5 5 11c-1 5 2 9 7 10h7l-8-10c2-2 5-4 8-6zm-4 12a1 1 0 1 1 0 .1z' },
  // fairy: a sparkle held by two arcs
  {
    c: '#f9a8d4',
    d: 'M12 4l1.5 4 3.5 1-3.5 1-1.5 6-1.5-6L7 9l3.5-1zM4 6c0 7 3 13 8 14-3-3-5-8-5-14zm16 0c0 7-3 13-8 14 3-3 5-8 5-14z',
  },
  // flying: a wing of three feathers
  {
    c: '#93c5fd',
    d: 'M3 17c4-1 7-4 9-8 2-3 5-5 9-5-1 3-3 5-5 6 1 0 2 0 3-1-1 3-4 5-7 5 1 1 2 1 3 1-2 2-6 3-12 2z',
  },
  // poison: a skull drop with bubbles
  {
    c: '#a855f7',
    d: 'M12 3c-4 0-7 3-7 7 0 2 1 4 3 5v3h8v-3c2-1 3-3 3-5 0-4-3-7-7-7zm-3 6a1.6 1.6 0 1 1 0 3.2A1.6 1.6 0 0 1 9 9zm6 0a1.6 1.6 0 1 1 0 3.2A1.6 1.6 0 0 1 15 9zM9 19h6v2H9zM19 3a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z',
  },
  // ground: layers of earth under a peak
  { c: '#d97706', d: 'M12 4l6 8H6zM3 14h18v2H3zm2 3h14v2H5zm3 3h8v2H8z' },
  // rock: a cut stone
  { c: '#a8a29e', d: 'M8 3h8l5 6-3 11H6L3 9zm1 2-3 4 3 1 3-5zm6 0 3 5 3-1-3-4zM9 11l-2 7h10l-2-7z' },
  // bug: a beetle
  {
    c: '#84cc16',
    d: 'M9 3l2 3h2l2-3 1 1-2 3c2 1 3 3 3 5v4c0 3-2 5-5 5s-5-2-5-5v-4c0-2 1-4 3-5L8 4zm2 6v11h2V9zM4 11h3v2H4zm13 0h3v2h-3zM4 16h3v2H4zm13 0h3v2h-3z',
  },
  // ice: a snowflake
  {
    c: '#67e8f9',
    d: 'M11 2h2v5l2-2 1 1-3 3v2h2l3-3 1 1-2 2h5v2h-5l2 2-1 1-3-3h-2v2l3 3-1 1-2-2v5h-2v-5l-2 2-1-1 3-3v-2H9l-3 3-1-1 2-2H2v-2h5L5 7l1-1 3 3h2V7L8 4l1-1 2 2z',
  },
  // ghost: a floating spirit
  {
    c: '#6d28d9',
    d: 'M12 3a7 7 0 0 0-7 7v11l3-2 2 2 2-2 2 2 2-2 3 2V10a7 7 0 0 0-7-7zm-3 6a1.5 2 0 1 1 0 4 1.5 2 0 0 1 0-4zm6 0a1.5 2 0 1 1 0 4 1.5 2 0 0 1 0-4z',
  },
  // normal (colourless): a six-pointed star
  { c: '#d6d3d1', d: 'M12 2l2.5 6 6.5-1-4 5 4 5-6.5-1L12 22l-2.5-6L3 17l4-5-4-5 6.5 1z' },
];

function DexShow() {
  return (
    <span className="tb-dex" aria-hidden>
      <b />
      {/* (behind the plaque: the spheres never cross the name) */}
      <span className="dx-ring">
        {ELEMENTS.map((e, n) => {
          const turn = (n * 360) / ELEMENTS.length;
          return (
            <i key={e.c} style={{ '--tc': e.c, rotate: `${turn}deg` } as CSSProperties}>
              {/* the symbol stays upright while the ring turns */}
              <svg viewBox="0 0 24 24" style={{ rotate: `${-turn}deg` }}>
                <path d={e.d} />
              </svg>
            </i>
          );
        })}
      </span>
      {Array.from({ length: 8 }, (_, n) => (
        <em
          key={n}
          style={{ left: `${(n % 2 ? 78 : 0) + ((n * 9) % 22)}%`, animationDelay: `${n * -0.45}s` }}
        />
      ))}
    </span>
  );
}

function ArenaShow({ ornament }: { ornament: string }) {
  const { balls = 0, waves = 0, gold = 0 } = ARENA_SHOW[ornament] ?? {};
  return (
    <span className="tb-arena" aria-hidden>
      <b />
      {Array.from({ length: waves }, (_, n) => (
        <s key={n} style={{ animationDelay: `${n * -1.2}s` }} />
      ))}
      {Array.from({ length: balls }, (_, n) => (
        <i key={n} style={{ animationDelay: `${(n * -4.8) / balls}s` }} />
      ))}
      {Array.from({ length: gold }, (_, n) => (
        // on both sides of the name, which stays readable
        <em
          key={n}
          style={{ left: `${(n % 2 ? 80 : -2) + ((n * 7) % 21)}%`, animationDelay: `${n * -0.31}s` }}
        />
      ))}
    </span>
  );
}

/**
 * THE way a title is displayed everywhere in the app. The style grows with the difficulty:
 *  1 Bronze: plain text · 2 Silver: simple plaque + small symbol · 3 Gold: plaque, medallion, wings, glow
 *  4 Legendary: ornate frame, rotating rays, double wings · 5 the five hardest: + crown, spinning halo, rainbow frame
 * Only the size changes between places: 'sm' (chat, rankings, lists), 'md' (profile), 'lg', 'xl'.
 */
export function TitleBanner({ title, size = 'md' }: { title?: TitleData | null; size?: TitleSize }) {
  if (!title) return null;
  const lv = titleLevel(title);
  // The Hard and Extreme titles wear their region in the medallion, and their mode's skull on top of it
  // (the first and the Master of each mode have the skull as their emblem already)
  const mode = /^(hard|extreme)-(?!first)/.exec(title.ornament ?? '')?.[1];
  const marked = !!mode && title.ornament !== `${mode}-all`;
  const orn =
    title.ornament && title.ornament in ORNAMENT_STYLE ? ORNAMENT_STYLE[title.ornament as OrnamentId] : null;
  const look = { ...(orn ?? TIER_STYLE[title.tier] ?? TIER_STYLE.bronze!) };
  const fx = orn?.fx ?? 'none';
  // Ball titles: the harder the title, the better the Ball (Poké → Super → Hyper → Master)
  const ballSlug = title.ball && title.ball in BALLS ? BALLS[title.ball as BallType].itemSlug : null;
  // The drawn emblem of the ornament replaces its text symbol (many symbols are missing from the fonts and show as an empty box)
  const rawGlyph = orn?.glyph ?? null;
  const glyph =
    rawGlyph && !rawGlyph.startsWith('item:') && !rawGlyph.startsWith('emblem:') && orn?.emblem
      ? `emblem:${orn.emblem}`
      : rawGlyph;
  if (ballSlug && lv === 1) Object.assign(look, POKE_BALL_LOOK);
  const text = (
    <span className="tb-plate">
      {lv <= 2 && (ballSlug || glyph) && (
        <span className="tb-glyph" aria-hidden>
          <Media ballSlug={ballSlug} glyph={glyph} />
        </span>
      )}
      <span className="tb-text">{title.text}</span>
    </span>
  );
  return (
    <span
      className={`title-banner sz-${size} lv-${lv} tier-${title.tier} fx-${fx}${marked ? ' has-mark' : ''}${orn && title.ornament ? ` orn-${title.ornament}` : ''}`}
      style={{ '--c1': look.c1, '--c2': look.c2 } as CSSProperties}
    >
      {lv >= 3 && orn ? (
        <span className="tb-stage">
          <span className="tb-aura" aria-hidden />
          {lv >= 4 && <span className="tb-rays" aria-hidden />}
          {lv >= 4 && <span className="tb-frame" aria-hidden />}
          <span className="tb-medal" aria-hidden>
            <Media ballSlug={ballSlug} glyph={glyph} />
          </span>
          {lv >= 5 && <span className="tb-crest" aria-hidden />}
          {lv >= 5 && <span className="tb-halo" aria-hidden />}
          {orn.flourish ? (
            <>
              <TitleFlourish id={orn.flourish} side="left" />
              <TitleFlourish id={orn.flourish} side="right" />
            </>
          ) : (
            <>
              <span className="tb-wing left" aria-hidden />
              <span className="tb-wing right" aria-hidden />
              {lv >= 4 && <span className="tb-wing left b" aria-hidden />}
              {lv >= 4 && <span className="tb-wing right b" aria-hidden />}
            </>
          )}
          {(mode || title.ornament?.startsWith('hard-')) && <span className="tb-flames" aria-hidden />}
          {/* what only the Extreme has: lightning, orbiting sparks, a sweep of light */}
          {mode === 'extreme' && (
            <span className="tb-storm" aria-hidden>
              {['a', 'b', 'c', 'd'].map((k) => (
                <svg key={k} className={`tb-bolt-x ${k}`} viewBox="0 0 12 24">
                  <path d="M8 0 1 13h4l-2 11 8-14H7z" />
                </svg>
              ))}
              {[0, 1, 2, 3].map((n) => (
                <i key={n} style={{ animationDelay: `${n * -0.8}s` }} />
              ))}
              <b />
            </span>
          )}
          {title.ornament?.startsWith('arena-') && <ArenaShow ornament={title.ornament} />}
          {title.ornament === 'galaxy' && <DexShow />}
          {marked && (
            <span className="tb-skull" aria-hidden>
              <TitleEmblem id={mode === 'extreme' ? 'skullcrown' : 'skull'} />
            </span>
          )}
          {/* the awakening titles: the rank they stand for, as lit diamonds under the plaque */}
          {AWAKENING_ORNAMENT_PIPS[title.ornament as OrnamentId] !== undefined && (
            <span className="tb-ranks" aria-hidden>
              {[0, 1, 2, 3, 4].map((i) => (
                <i
                  key={i}
                  className={i < (AWAKENING_ORNAMENT_PIPS[title.ornament as OrnamentId] ?? 0) ? 'on' : ''}
                />
              ))}
            </span>
          )}
          <span className="tb-fx" aria-hidden>
            {(lv >= 5 ? FX_ELITE : FX).map((i) => (
              <i key={i} />
            ))}
          </span>
          {text}
        </span>
      ) : title.ornament?.startsWith('arena-') && orn?.flourish ? (
        // The first two Arena plaques wear small side pieces of their own, richer at each league
        <span className="tb-mini">
          <TitleFlourish id={orn.flourish} side="left" />
          {text}
          <TitleFlourish id={orn.flourish} side="right" />
          <ArenaShow ornament={title.ornament} />
        </span>
      ) : (
        text
      )}
    </span>
  );
}
