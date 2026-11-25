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

/**
 * THE way a title is displayed everywhere in the app. The style grows with the difficulty:
 *  1 Bronze: plain text · 2 Silver: simple plaque + small symbol · 3 Gold: plaque, medallion, wings, glow
 *  4 Legendary: ornate frame, rotating rays, double wings · 5 the five hardest: + crown, spinning halo, rainbow frame
 * Only the size changes between places: 'sm' (chat, rankings, lists), 'md' (profile), 'lg', 'xl'.
 */
export function TitleBanner({ title, size = 'md' }: { title?: TitleData | null; size?: TitleSize }) {
  if (!title) return null;
  const lv = titleLevel(title);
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
      className={`title-banner sz-${size} lv-${lv} tier-${title.tier} fx-${fx}${orn && title.ornament ? ` orn-${title.ornament}` : ''}`}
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
          {title.ornament?.startsWith('hard-') && <span className="tb-flames" aria-hidden />}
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
      ) : (
        text
      )}
    </span>
  );
}
