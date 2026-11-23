import { MOVE_BY_SLUG, RARITY_COLOR, getSpecies } from '@pokeranch/shared';
import type { CSSProperties } from 'react';
import { playCry } from '../../audio/sfx';
import { artworkUrl, dexNumber } from '../../lib/assets';
import { RarityTag, Stars, StatBar, TypeBadge } from './common';
import { TalentInfo } from './TalentInfo';

/**
 * Head (artwork, name, types, rarity) and body (stats, talent, moves) of a Pokémon sheet.
 * `stars` and `power` only exist for a Pokémon you own: they are hidden when omitted (announcements).
 */
export function SpeciesDetail({
  speciesId,
  shiny = false,
  stars,
  power,
}: {
  speciesId: number;
  shiny?: boolean;
  stars?: number;
  power?: number;
}) {
  const s = getSpecies(speciesId);
  return (
    <>
      <div className="detail-head" style={{ '--rc': RARITY_COLOR[s.rarity] } as CSSProperties}>
        <img className="artwork" src={artworkUrl(s.id, shiny)} alt="" onClick={() => playCry(s.id)} />
        <div>
          <div className="dex-num">{dexNumber(s.id)}</div>
          <h2>
            {s.name} {shiny && <span className="shiny-mark">✦</span>}
          </h2>
          {stars !== undefined && <Stars n={stars} />}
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
          <StatBar label="PV" value={s.stats.hp} />
          <StatBar label="Attaque" value={s.stats.atk} />
          <StatBar label="Défense" value={s.stats.def} />
          <StatBar label="Atq. Spé." value={s.stats.spa} />
          <StatBar label="Déf. Spé." value={s.stats.spd} />
          <StatBar label="Vitesse" value={s.stats.spe} />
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
