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

/** Above this many pulls the summary groups the same Pokémon together, so a big batch stays readable */
const GROUP_FROM = 100;

function Summary({ pulls, onClose }: { pulls: OpeningPull[]; onClose: () => void }) {
  useEffect(() => {
    // A big batch only plays the sounds of its first cards and of its shinies (not hundreds of coins)
    const timers = pulls
      .map((p, i) => ({ p, i }))
      .filter(({ p, i }) => i < 20 || p.shiny)
      .slice(0, 40)
      .map(({ p }, k) =>
        setTimeout(
          () => {
            const rank = RARITY_ORDER.indexOf(p.rarity);
            if (p.shiny) sfx.shiny();
            else sfx.coin(k + rank * 2);
          },
          120 + k * 110,
        ),
      );
    return () => timers.forEach(clearTimeout);
  }, [pulls]);
  if (pulls.length === 1) return <SingleResult pull={pulls[0]!} onClose={onClose} />;
  const rank = (p: OpeningPull) => RARITY_ORDER.indexOf(p.rarity) * 2 + (p.shiny ? 1 : 0);
  const grouped = pulls.length > GROUP_FROM;
  // Grouped: one card per Pokémon (shiny apart), the rarest first, with how many came out
  const cards = grouped
    ? [
        ...pulls
          .reduce((m, p) => {
            const k = `${p.speciesId}-${p.shiny ? 1 : 0}`;
            const g = m.get(k);
            if (g) {
              g.count++;
              g.isNew ||= !!(p.isNewSpecies || p.isNewShiny);
            } else m.set(k, { pull: p, count: 1, isNew: !!(p.isNewSpecies || p.isNewShiny) });
            return m;
          }, new Map<string, { pull: OpeningPull; count: number; isNew: boolean }>())
          .values(),
      ].sort((a, b) => rank(b.pull) - rank(a.pull) || b.count - a.count)
    : pulls.map((p) => ({ pull: p, count: 1, isNew: !!(p.isNewSpecies || p.isNewShiny) }));
  const best = [...pulls].sort((a, b) => rank(b) - rank(a))[0];
  return (
    <div className="overlay summary" onClick={onClose}>
      <h2>{grouped ? `Résultats · ${pulls.length} Balls` : 'Résultats'}</h2>
      <div className="summary-grid">
        {cards.map(({ pull: p, count, isNew }, i) => (
          <div
            key={p.instanceId}
            className={`summary-card rarity-${p.rarity} ${p.shiny ? 'shiny' : ''} ${p === best ? 'best' : ''}`}
            style={
              { '--rc': RARITY_COLOR[p.rarity], animationDelay: `${Math.min(i, 30) * 60}ms` } as CSSProperties
            }
          >
            {isNew && <span className="new-badge">NEW</span>}
            {p.shiny && <span className="shiny-mark">✦</span>}
            {count > 1 && <span className="summary-count">×{count}</span>}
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
