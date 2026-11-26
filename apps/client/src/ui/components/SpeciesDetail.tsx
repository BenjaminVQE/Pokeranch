import { MOVE_BY_SLUG, RARITY_COLOR, getSpecies, type BaseStats, type StatKey } from '@pokeranch/shared';
import { useState, type CSSProperties } from 'react';
import { playCry, sfx } from '../../audio/sfx';
import { artworkUrl, dexNumber } from '../../lib/assets';
import { RarityTag, StatBar, TypeBadge } from './common';
import { TalentInfo } from './TalentInfo';
import { RankBadge } from './StarChip';

const STAT_LABELS: [StatKey, string][] = [
  ['hp', 'PV'],
  ['atk', 'Attaque'],
  ['def', 'Défense'],
  ['spa', 'Atq. Spé.'],
  ['spd', 'Déf. Spé.'],
  ['spe', 'Vitesse'],
];

/**
 * Head (artwork, name, types, rarity) and body (stats, talent, moves) of a Pokémon sheet.
 * `stars` and `power` only exist for a Pokémon you own: they are hidden when omitted (announcements).
 */
export function SpeciesDetail({
  speciesId,
  shiny = false,
  stars,
  awakening,
  power,
  owned,
}: {
  speciesId: number;
  shiny?: boolean;
  stars?: number;
  awakening?: number;
  power?: number;
  /** The real stats of your copy (stars, level, awakening); without it, the species' base stats are shown */
  owned?: { stats: BaseStats; level: number };
}) {
  const s = getSpecies(speciesId);
  // An owned Pokémon can also be read like in the Pokédex, with the species' base stats
  const [showBase, setShowBase] = useState(false);
  const mine = showBase ? undefined : owned;
  return (
    <>
      <div className="detail-head" style={{ '--rc': RARITY_COLOR[s.rarity] } as CSSProperties}>
        <img className="artwork" src={artworkUrl(s.id, shiny)} alt="" onClick={() => playCry(s.id)} />
        <div>
          <div className="dex-num">{dexNumber(s.id)}</div>
          <h2>
            {s.name} {shiny && <span className="shiny-mark">✦</span>}
          </h2>
          {stars !== undefined && <RankBadge stars={stars} awakening={awakening} />}
          <div className="badges">
            {s.types.map((t) => (
              <TypeBadge key={t} type={t} />
            ))}
            <RarityTag rarity={s.rarity} />
          </div>
          {power !== undefined && (
            <div className="power">
              Puissance : <b>{power}</b>
            </div>
          )}
          <button className="btn btn-ghost small" onClick={() => playCry(s.id)}>
            🔊 Cri
          </button>
        </div>
      </div>

      <div className="detail-body">
        <div className="stats">
          <h4>{mine ? `Stats actuelles (Niv. ${mine.level})` : 'Stats de base'}</h4>
          {owned && (
            <div className="stats-switch" role="group" aria-label="Statistiques affichées">
              {[false, true].map((base) => (
                <button
                  key={String(base)}
                  className={`btn small ${showBase === base ? 'btn-blue' : 'btn-ghost'}`}
                  aria-pressed={showBase === base}
                  onClick={() => {
                    sfx.click();
                    setShowBase(base);
                  }}
                >
                  {base ? 'De base' : 'Mon Pokémon'}
                </button>
              ))}
            </div>
          )}
          {mine && <p className="stats-note">Meilleur exemplaire : étoiles, niveau et éveil comptés.</p>}
          {STAT_LABELS.map(([k, label]) => (
            <StatBar
              key={k}
              label={label}
              value={mine ? mine.stats[k] : s.stats[k]}
              base={mine ? s.stats[k] : undefined}
            />
          ))}
        </div>
        <div className="moves">
          <TalentInfo speciesId={s.id} stars={stars ?? 1} hideScale={stars === undefined} />
          <h4>Attaques</h4>
          <MoveList moves={s.moves} />
        </div>
      </div>
    </>
  );
}

/** The moves of a Pokémon: type, physical or special, name and power */
export function MoveList({ moves }: { moves: string[] }) {
  return (
    <>
      {moves.map((m) => {
        const mv = MOVE_BY_SLUG[m];
        return mv ? (
          <div key={m} className="move">
            <TypeBadge type={mv.type} small />
            <img
              className="move-cat"
              src={`/assets/ui/move-${mv.category}.png?v=1`}
              width={41}
              height={18}
              alt={mv.category === 'physical' ? 'Physique' : 'Spéciale'}
              title={mv.category === 'physical' ? 'Attaque physique' : 'Attaque spéciale'}
              draggable={false}
            />{' '}
            <b>{mv.name}</b> <span>Puiss. {mv.power}</span>
          </div>
        ) : null;
      })}
    </>
  );
}
