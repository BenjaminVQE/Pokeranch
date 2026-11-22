import {
  RARITY_COLOR,
  RARITY_LABEL,
  REGION_NAMES,
  grassPokedollars,
  type Rarity,
  type Zone,
} from '@pokeranch/shared';
import { useState, type CSSProperties } from 'react';
import { artworkUrl, backgroundUrl } from '../../lib/assets';
import { TypeBadge } from './common';

type MapZone = Zone & { unlocked: boolean };

const RARITIES: Rarity[] = ['common', 'uncommon', 'rare', 'epic'];

/**
 * World map of the tall grass: one band per region, zones linked by a path. A zone opens when the matching
 * gym / League fight is won, and its wild levels follow the gym ramp.
 */
export function GrassMap({
  zones,
  badges,
  busy,
  onExplore,
  autoZoneId,
  autoFights,
  onAuto,
  onStopAuto,
}: {
  zones: MapZone[];
  badges: number;
  busy: boolean;
  onExplore: (z: MapZone) => void;
  /** The zone being farmed in auto mode (null: not running) and how many fights it did */
  autoZoneId: string | null;
  autoFights: number;
  onAuto: (z: MapZone) => void;
  onStopAuto: () => void;
}) {
  // The most advanced open zone is selected by default
  const frontier = [...zones].reverse().find((z) => z.unlocked) ?? zones[0]!;
  const [selId, setSelId] = useState<string | null>(null);
  const sel = zones.find((z) => z.id === (selId ?? frontier.id)) ?? frontier;
  const next = zones.find((z) => !z.unlocked);
  // Accordion: only the region of the current frontier is open at first
  const [openRegions, setOpenRegions] = useState<Set<number>>(() => new Set([frontier.regionIndex]));
  const toggle = (ri: number) =>
    setOpenRegions((s) => {
      const n = new Set(s);
      if (n.has(ri)) n.delete(ri);
      else n.add(ri);
      return n;
    });

  return (
    <div className="grass-map">
      <section
        className={`zone-detail ${sel.unlocked ? '' : 'locked'}`}
        style={{ '--bg': `url(${backgroundUrl(sel.bg)})` } as CSSProperties}
      >
        <img src={artworkUrl(sel.icon)} alt="" />
        <div className="zd-info">
          <small>{sel.region}</small>
          <h3>{sel.name}</h3>
          <p className="zd-level">
            Pokémon sauvages :{' '}
            <b>
              Niv. {sel.minLevel} – {sel.maxLevel}
            </b>
          </p>
          <p className="zd-gain">
            Gain par victoire :{' '}
            <b>
              {grassPokedollars(sel.minLevel)} – {grassPokedollars(sel.maxLevel)} ₽
            </b>
          </p>
          <div className="badges">
            {sel.types.length ? (
              sel.types.map((t) => <TypeBadge key={t} type={t} small />)
            ) : (
              <span className="all-types">Tous types</span>
            )}
          </div>
          <div className="zd-rarity">
            {RARITIES.filter((r) => (sel.rarity[r] ?? 0) > 0).map((r) => (
              <span key={r} style={{ '--rc': RARITY_COLOR[r] } as CSSProperties}>
                {RARITY_LABEL[r]} {sel.rarity[r]} %
              </span>
            ))}
          </div>
        </div>
        <div className="zd-action">
          {sel.unlocked ? (
            <>
              <button
                className="btn btn-red"
                disabled={busy || autoZoneId !== null}
                onClick={() => onExplore(sel)}
              >
                Explorer
              </button>
              {autoZoneId === sel.id ? (
                <button className="btn btn-gold auto-btn on" onClick={onStopAuto}>
                  ⏹ Arrêter l’auto{' '}
                  <small>
                    {autoFights} combat{autoFights > 1 ? 's' : ''}
                  </small>
                </button>
              ) : (
                <button
                  className="btn btn-ghost auto-btn"
                  disabled={busy || autoZoneId !== null}
                  title="Enchaîne les combats tout seul : tu les regardes comme d’habitude, et ça s’arrête dès que tu quittes la page"
                  onClick={() => onAuto(sel)}
                >
                  ▶ Auto
                </button>
              )}
            </>
          ) : (
            <div className="lock">🔒 Bats {sel.unlockedBy} pour ouvrir cette zone</div>
          )}
        </div>
      </section>

      {next && (
        <p className="map-next">
          Prochaine zone : <b>{next.name}</b> — bats {next.unlockedBy} ({next.requiredBadges - badges}{' '}
          victoire
          {next.requiredBadges - badges > 1 ? 's' : ''} d’arène ou de Ligue)
        </p>
      )}

      {REGION_NAMES.map((region, ri) => {
        const rz = zones.filter((z) => z.regionIndex === ri);
        if (!rz.length) return null;
        const open = rz.filter((z) => z.unlocked).length;
        const expanded = openRegions.has(ri);
        return (
          <section
            key={region}
            className={`map-region ${open ? '' : 'closed'} ${expanded ? 'expanded' : ''}`}
          >
            <button
              type="button"
              className="map-region-head"
              aria-expanded={expanded}
              onClick={() => toggle(ri)}
            >
              <span className="mr-chevron" aria-hidden="true">
                ▸
              </span>
              <h4>{region}</h4>
              <small>
                {open}/{rz.length} zones
              </small>
              {!expanded && (
                <span className="mr-preview" aria-hidden="true">
                  {rz.slice(0, 6).map((z) => (
                    <img key={z.id} src={artworkUrl(z.icon)} alt="" className={z.unlocked ? '' : 'locked'} />
                  ))}
                </span>
              )}
            </button>
            {expanded && (
              <div className="map-path">
                {rz.map((z) => (
                  <button
                    key={z.id}
                    className={`map-node ${z.unlocked ? 'open' : 'locked'} ${z.id === sel.id ? 'sel' : ''} ${z.id === next?.id ? 'next' : ''}`}
                    style={{ '--bg': `url(${backgroundUrl(z.bg)})` } as CSSProperties}
                    onClick={() => setSelId(z.id)}
                    title={z.unlocked ? z.name : `${z.name} (verrouillée)`}
                  >
                    <span className="mn-disc">
                      <img src={artworkUrl(z.icon)} alt="" />
                      {!z.unlocked && <i className="mn-lock">🔒</i>}
                    </span>
                    <b>{z.name}</b>
                    <small>
                      Niv. {z.minLevel}-{z.maxLevel}
                    </small>
                  </button>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
