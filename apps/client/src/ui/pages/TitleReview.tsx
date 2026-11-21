import { ACHIEVEMENTS, ORNAMENTS, ORNAMENT_STYLE, TIER_LABEL, rewardOf } from '@pokeranch/shared';
import { useEffect, useState } from 'react';
import { RewardLine } from '../components/Cosmetics';
import { TitleBanner } from '../components/TitleBanner';

const FX_LABEL: Record<string, string> = {
  sparkle: 'Étincelles',
  flame: 'Flammes',
  bubble: 'Bulles',
  rain: 'Pluie',
  orbit: 'Orbite',
  bolt: 'Éclairs',
  petal: 'Pétales',
  heart: 'Cœurs',
  note: 'Notes',
  rune: 'Runes',
  wave: 'Ondes',
  leaf: 'Feuilles',
  star: 'Étoiles',
  ember: 'Braises',
  cloud: 'Nuages',
  wind: 'Vent',
};

/** Achievements that grant a title (the others only pay money / Balls) */
const TITLED = ACHIEVEMENTS.filter((a) => a.title);

/** Review the titles one by one: big plaque + everything that defines it (use ← → to move) */
export function TitleReview() {
  const [i, setI] = useState(() =>
    Math.max(0, Number(new URLSearchParams(location.search).get('n') ?? 1) - 1),
  );
  const n = TITLED.length;
  const go = (d: number) => setI((x) => (x + d + n) % n);
  useEffect(() => {
    const k = (e: KeyboardEvent) =>
      e.key === 'ArrowRight' ? go(1) : e.key === 'ArrowLeft' ? go(-1) : undefined;
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  const a = TITLED[i]!;
  const orn = a.ornament ? ORNAMENT_STYLE[a.ornament] : null;
  const title = {
    text: a.title ?? '',
    tier: a.tier,
    ornament: a.ornament ?? null,
    elite: a.elite,
    ball: a.ball ?? null,
  };
  return (
    <div className="page title-review">
      <div className="review-nav">
        <button className="btn btn-ghost" onClick={() => go(-1)}>
          ◀ Précédent
        </button>
        <b>
          Titre {i + 1} / {n}
        </b>
        <button className="btn btn-ghost" onClick={() => go(1)}>
          Suivant ▶
        </button>
      </div>

      <div className="review-stage">
        <TitleBanner title={title} size="xl" />
      </div>
      <div className="review-sizes">
        {(['sm', 'md', 'lg'] as const).map((s) => (
          <div key={s}>
            <small>{s === 'sm' ? 'Chat / classement' : s === 'md' ? 'Profil' : 'Grand'}</small>
            <TitleBanner title={title} size={s} />
          </div>
        ))}
      </div>

      <dl className="review-info">
        <dt>Titre</dt>
        <dd>{a.title}</dd>
        <dt>Succès</dt>
        <dd>
          {a.name} — {a.description}
        </dd>
        <dt>Niveau</dt>
        <dd>
          {TIER_LABEL[a.tier]} · catégorie {a.category}
        </dd>
        <dt>Ornement</dt>
        <dd>
          {a.ornament && orn ? (
            <>
              {ORNAMENTS[a.ornament]} <small>({a.ornament})</small>
            </>
          ) : (
            'Aucun (plaque simple)'
          )}
        </dd>
        {orn && (
          <>
            <dt>Symbole</dt>
            <dd>
              <span className="review-art">
                <TitleBanner
                  title={{ text: '', tier: title.tier, ornament: title.ornament, ball: title.ball }}
                  size="md"
                />
              </span>
              Symbole « {orn.glyph} »
            </dd>
            <dt>Couleurs</dt>
            <dd className="swatches">
              <span style={{ background: orn.c1 }} /> {orn.c1} <span style={{ background: orn.c2 }} />{' '}
              {orn.c2}
            </dd>
            <dt>Particules</dt>
            <dd>{FX_LABEL[orn.fx]}</dd>
          </>
        )}
        <dt>Récompense</dt>
        <dd>
          <RewardLine reward={rewardOf(a)} />
        </dd>
      </dl>

      <div className="review-jump">
        {TITLED.map((x, k) => (
          <button
            key={x.id}
            className={`${k === i ? 'active' : ''} tier-${x.tier}`}
            onClick={() => setI(k)}
            title={x.title}
          >
            {k + 1}
          </button>
        ))}
      </div>
    </div>
  );
}
