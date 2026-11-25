import { RARITY_COLOR, RARITY_ORDER, getSpecies } from '@pokeranch/shared';
import { RarityTag } from './common';
import { useEffect, useState, type CSSProperties } from 'react';
import { playCry, sfx } from '../../audio/sfx';
import { artworkUrl } from '../../lib/assets';
import { BallOpeningScene } from '../../game/BallOpeningScene';
import { PhaserOverlay } from '../../game/PhaserOverlay';
import { useOpeningPrefs, pullsToAnimate } from '../../stores/openingPrefs';
import { useUi } from '../../stores/ui';
import { PokeSprite } from './common';

export function OpeningOverlay() {
  const { opening, setOpening } = useUi();
  const skipBelow = useOpeningPrefs((s) => s.skipBelow);
  const [phase, setPhase] = useState<'scene' | 'summary'>('scene');

  useEffect(() => setPhase('scene'), [opening]);
  if (!opening) return null;
  // Only the pulls the player wants to watch are animated: below their threshold the result is shown straight away,
  // and in a batch the animation is played for the ones that reach it (all of them are listed in the summary)
  const animated = opening.always ? opening.pulls : pullsToAnimate(opening.pulls, skipBelow);
  const multi = opening.pulls.length > 1;
  // Watched to the end: a single pull was already seen, so just close
  const finish = () => (multi ? setPhase('summary') : setOpening(null));
  // Skipped: always show what was obtained
  const skip = () => setPhase('summary');

  if (phase === 'summary' || animated.length === 0)
    return <Summary pulls={opening.pulls} onClose={() => setOpening(null)} />;
  return (
    <div className="overlay">
      <PhaserOverlay
        scene={BallOpeningScene}
        data={{ ball: opening.ball, pulls: animated, onDone: finish }}
      />
      <button className="btn btn-ghost skip-btn" onClick={skip}>
        Passer ⏭
      </button>
    </div>
  );
}

function Summary({ pulls, onClose }: { pulls: OpeningPull[]; onClose: () => void }) {
  useEffect(() => {
    pulls.forEach((p, i) =>
      setTimeout(
        () => {
          const rank = RARITY_ORDER.indexOf(p.rarity);
          if (p.shiny) sfx.shiny();
          else sfx.coin(i + rank * 2);
        },
        120 + i * 110,
      ),
    );
  }, [pulls]);
  if (pulls.length === 1) return <SingleResult pull={pulls[0]!} onClose={onClose} />;
  const best = [...pulls].sort((a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity))[0];
  return (
    <div className="overlay summary" onClick={onClose}>
      <h2>Résultats</h2>
      <div className="summary-grid">
        {pulls.map((p, i) => (
          <div
            key={p.instanceId}
            className={`summary-card rarity-${p.rarity} ${p.shiny ? 'shiny' : ''} ${p === best ? 'best' : ''}`}
            style={{ '--rc': RARITY_COLOR[p.rarity], animationDelay: `${i * 110}ms` } as CSSProperties}
          >
            {(p.isNewSpecies || p.isNewShiny) && <span className="new-badge">NEW</span>}
            {p.shiny && <span className="shiny-mark">✦</span>}
            <PokeSprite id={p.speciesId} shiny={p.shiny} size={88} />
            <span className="name">{getSpecies(p.speciesId).name}</span>
          </div>
        ))}
      </div>
      <button className="btn btn-red" onClick={onClose}>
        Super !
      </button>
    </div>
  );
}

/** One Ball skipped: big card with the official artwork, rarity and cry */
function SingleResult({ pull, onClose }: { pull: OpeningPull; onClose: () => void }) {
  useEffect(() => {
    const rank = RARITY_ORDER.indexOf(pull.rarity);
    sfx.reveal(rank);
    if (pull.shiny) setTimeout(() => sfx.shiny(), 250);
    const t = setTimeout(() => playCry(pull.speciesId), 200);
    return () => clearTimeout(t);
  }, [pull]);
  const s = getSpecies(pull.speciesId);
  return (
    <div className="overlay summary" onClick={onClose}>
      <div
        className={`single-result rarity-${pull.rarity} ${pull.shiny ? 'shiny' : ''}`}
        style={{ '--rc': RARITY_COLOR[pull.rarity] } as CSSProperties}
      >
        {(pull.isNewSpecies || pull.isNewShiny) && <span className="new-badge">NOUVEAU !</span>}
        <img src={artworkUrl(pull.speciesId, pull.shiny)} alt="" draggable={false} />
        <h2>
          {s.name}
          {pull.shiny && <span className="shiny-mark"> ✦</span>}
        </h2>
        <RarityTag rarity={pull.rarity} />
        {pull.shiny && <span className="shiny-label">✦ Chromatique ✦</span>}
      </div>
      <button className="btn btn-red" onClick={onClose}>
        Super !
      </button>
    </div>
  );
}

type OpeningPull = NonNullable<ReturnType<typeof useUi.getState>['opening']>['pulls'][number];
