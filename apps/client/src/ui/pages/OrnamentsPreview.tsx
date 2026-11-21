import { ACHIEVEMENTS, TIER_LABEL, type AchievementTier } from '@pokeranch/shared';
import { useState } from 'react';
import { TitleBanner } from '../components/TitleBanner';

const TIERS: AchievementTier[] = ['legendary', 'gold', 'silver', 'bronze'];
const SIZES = [
  { label: 'Chat / classement', compact: true, px: 13 },
  { label: 'Profil', compact: false, px: 15 },
  { label: 'Grand', compact: false, px: 20 },
];

/** Preview of every title plaque (title + ornament together, one unique ornament per achievement) */
export function OrnamentsPreview() {
  const [mode, setMode] = useState(1);
  const cur = SIZES[mode]!;
  return (
    <div className="page ornaments-preview">
      <h2>Aperçu des titres</h2>
      <p className="hint">
        {ACHIEVEMENTS.length} succès : chaque titre a sa plaque, et l’ornement fait partie du titre. Les
        effets débordent du cadre volontairement.
      </p>
      <div className="chips center">
        {SIZES.map((s, i) => (
          <button key={s.label} className={`chip ${mode === i ? 'active' : ''}`} onClick={() => setMode(i)}>
            {s.label}
          </button>
        ))}
      </div>
      {TIERS.map((tier) => (
        <section key={tier}>
          <h3 className={`tier-heading tier-${tier}`}>{TIER_LABEL[tier]}</h3>
          <div className="preview-grid" style={{ ['--cell' as string]: cur.compact ? '200px' : '300px' }}>
            {ACHIEVEMENTS.filter((a) => a.tier === tier && a.title).map((a) => (
              <div key={a.id} className="preview-cell">
                <div
                  className="preview-stage"
                  style={{ fontSize: cur.px, minHeight: cur.compact ? 40 : 110 }}
                >
                  <TitleBanner
                    title={{
                      text: a.title!,
                      tier: a.tier,
                      ornament: a.ornament ?? null,
                      elite: a.elite,
                      ball: a.ball ?? null,
                    }}
                    size={cur.compact ? 'sm' : cur.px > 15 ? 'lg' : 'md'}
                  />
                </div>
                <b>{a.name}</b>
                <small>{a.description}</small>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
