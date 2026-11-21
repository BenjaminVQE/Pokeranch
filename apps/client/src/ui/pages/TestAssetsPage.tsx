import { BALL_TYPES, BALLS, TYPE_SLUGS, getSpecies } from '@pokeranch/shared';
import { playCry } from '../../audio/sfx';
import { artworkUrl, spriteUrl } from '../../lib/assets';
import { ItemIcon, TypeBadge } from '../components/common';

/** Phase 0 acceptance page: Bulbizarre, its shiny form and its cry. */
export function TestAssetsPage() {
  const s = getSpecies(1);
  return (
    <div className="page test-page">
      <h2>Test des assets</h2>
      <div className="test-row">
        {[false, true].map((shiny) => (
          <figure key={String(shiny)} className="test-card">
            <img src={artworkUrl(1, shiny)} width={220} height={220} alt="" />
            <img src={spriteUrl(1, shiny)} width={96} height={96} alt="" />
            <figcaption>
              {s.name} {shiny ? '✦ Chromatique' : ''}
            </figcaption>
          </figure>
        ))}
      </div>
      <button className="btn btn-red big" onClick={() => playCry(1, 0.7)}>
        🔊 Cri de {s.name}
      </button>
      <p className="flavor">{s.flavor}</p>
      <div className="badges wrap">
        {TYPE_SLUGS.map((t) => (
          <TypeBadge key={t} type={t} />
        ))}
      </div>
      <div className="badges">
        {BALL_TYPES.map((b) => (
          <span key={b} className="test-ball">
            <ItemIcon slug={BALLS[b].itemSlug} size={60} />
            {BALLS[b].label}
          </span>
        ))}
      </div>
    </div>
  );
}
