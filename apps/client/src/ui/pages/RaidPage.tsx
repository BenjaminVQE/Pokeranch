import { BALLS, getSpecies, monPower, scaledPct, type BallType } from '@pokeranch/shared';
import { artworkUrl } from '../../lib/assets';
import { ItemIcon, PokeSprite, TypeBadge } from '../components/common';
import { RankBadge } from '../components/StarChip';
import { EnemyPower } from '../components/PowerTag';
import { RaidDen } from '../components/RaidDen';
import { RaidLobby, useRaidState } from '../components/RaidLobby';

export function RaidPage() {
  const { data } = useRaidState();
  if (!data) return <p className="hint">Chargement…</p>;
  const boss = getSpecies(data.boss.speciesId);

  return (
    <div className="raid-page">
      <section className="raid-hero">
        <div className="raid-rift" aria-hidden />
        <img className="raid-boss dynamax" src={artworkUrl(boss.id)} alt={boss.name} />
        <div className="raid-info">
          <h2>
            <RaidDen size={36} /> Raid Dynamax · {boss.name}
          </h2>
          <div className="raid-types">
            {boss.types.map((t) => (
              <TypeBadge key={t} type={t} />
            ))}
          </div>
          <p>
            Un Pokémon Dynamax géant surgit d’une faille. Il a énormément de PV et frappe une fois par tour :
            à {data.partySize} dresseurs (un Pokémon chacun), infligez-lui un maximum de dégâts en{' '}
            {data.turns} tours ! Plus le score d’équipe est haut, meilleures sont les récompenses.
          </p>
          <div className="raid-stats">
            <span>
              Tentatives : <b>{data.attemptsLeft}</b> / {data.attemptsPerDay}
            </span>
            <EnemyPower value={monPower(data.boss)} />
          </div>
        </div>
      </section>

      <RaidLobby data={data} />

      <section className="raid-tiers">
        <h3>Paliers de score</h3>
        {data.tiers.map((t) => (
          <div key={t.label} className="raid-tier">
            <b>{t.label}</b>
            <span>
              ≥ {Math.round((scaledPct(t.pct, data.tierScale) / 100) * data.bossHp).toLocaleString('fr-FR')}{' '}
              dégâts
            </span>
            <span className="pokedollars">{t.pokedollars.toLocaleString('fr-FR')} ₽</span>
            <span>
              {(Object.entries(t.balls) as [BallType, number][]).map(([b, q]) => (
                <span key={b} className="loot-ball">
                  +{q} <ItemIcon slug={BALLS[b].itemSlug} size={22} />
                </span>
              ))}
            </span>
            <span className="raid-chance">
              {t.drop ? `Objet rare : ${(t.drop * 100).toFixed(1)} %` : '—'}
            </span>
          </div>
        ))}
        <p className="hint">
          Chaque joueur du groupe reçoit la récompense du palier atteint. Les Plaques, Orbes et Méga-Gemmes
          (formes spéciales) se trouvent très rarement, dans les Raids et à la Mine. Les talents des
          partenaires ne comptent pas dans les Raids.
        </p>
      </section>

      <section className="raid-board">
        <h3>Classement du jour</h3>
        {data.board.length === 0 && <p className="hint">Personne n’a encore frappé aujourd’hui.</p>}
        {data.board.map((b) => (
          <div key={b.rank} className={`raid-row ${b.me ? 'me' : ''}`}>
            <span>#{b.rank}</span>
            <div className="raid-party">
              {b.players.map((pl, i) => (
                <div key={`${pl.pseudo}-${i}`} className="raid-player">
                  {pl.mon && <PokeSprite id={pl.mon.speciesId} shiny={pl.mon.shiny} size={44} />}
                  <b>{pl.pseudo}</b>
                  {pl.mon && (
                    <>
                      <small>
                        {getSpecies(pl.mon.speciesId).name} · Niv. {pl.mon.level}
                      </small>
                      <RankBadge stars={pl.mon.stars} awakening={pl.mon.awakening} />
                    </>
                  )}
                </div>
              ))}
            </div>
            <span>{b.damage.toLocaleString('fr-FR')}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
