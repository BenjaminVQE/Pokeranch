import { BALLS, getSpecies, monPower, scaledPct, type BallType } from '@pokeranch/shared';
import { useEffect, useState } from 'react';
import type { RaidState } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { artworkUrl } from '../../lib/assets';
import { ItemIcon, PokeSprite, TypeBadge } from '../components/common';
import { RankBadge } from '../components/StarChip';
import { ExtremeIcon, HardIcon } from '../components/TitleEmblem';
import { EnemyPower } from '../components/PowerTag';
import { RaidDen } from '../components/RaidDen';
import { RaidLobby, useRaidState } from '../components/RaidLobby';

export function RaidPage() {
  const { data } = useRaidState();
  const [mode, setMode] = useState<'daily' | 'nightmare'>('daily');
  // Back on the page while in a Nightmare group (or its fight just ended): straight to it
  const inNightmare = !!data?.lobby?.nightmare || !!data?.result?.nightmare;
  useEffect(() => {
    if (inNightmare) setMode('nightmare');
  }, [inNightmare]);
  if (!data) return <p className="hint">Chargement…</p>;

  return (
    <div className="raid-page">
      <div className="difficulty-switch raid-switch">
        <button
          className={mode === 'daily' ? 'active' : ''}
          onClick={() => {
            sfx.click();
            setMode('daily');
          }}
        >
          <HardIcon /> Raid du jour
          <small>
            {data.attemptsLeft}/{data.attemptsPerDay}
          </small>
        </button>
        <button
          className={`nightmare ${mode === 'nightmare' ? 'active' : ''}`}
          onClick={() => {
            sfx.click();
            setMode('nightmare');
          }}
        >
          <ExtremeIcon /> Raid Cauchemar
          <small>
            {data.nightmare.attemptsLeft}/{data.nightmare.attemptsPerDay}
          </small>
        </button>
      </div>
      {mode === 'daily' ? <DailyRaid data={data} /> : <NightmareRaid data={data} />}
    </div>
  );
}

function DailyRaid({ data }: { data: RaidState }) {
  const boss = getSpecies(data.boss.speciesId);
  return (
    <>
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
        <Tiers tiers={data.tiers} scale={data.tierScale} bossHp={data.bossHp} />
        <p className="hint">
          Chaque joueur du groupe reçoit la récompense du palier atteint. Les Plaques, Orbes et Méga-Gemmes
          (formes spéciales) se trouvent très rarement, dans les Raids et à la Mine. Les talents des
          partenaires ne comptent pas dans les Raids.
        </p>
      </section>

      <section className="raid-board">
        <h3>Classement du jour</h3>
        <Board board={data.board} />
      </section>
    </>
  );
}

/** The Nightmare Raid: a Legendary much sturdier, for awakened Pokémon only */
function NightmareRaid({ data }: { data: RaidState }) {
  const n = data.nightmare;
  const boss = getSpecies(n.boss.speciesId);
  return (
    <>
      <section className="raid-hero nightmare">
        <div className="raid-rift" aria-hidden />
        <img className="raid-boss dynamax" src={artworkUrl(boss.id)} alt={boss.name} />
        <div className="raid-info">
          <h2>
            <RaidDen size={36} /> Raid Cauchemar · {boss.name}
          </h2>
          <div className="raid-types">
            {boss.types.map((t) => (
              <TypeBadge key={t} type={t} />
            ))}
          </div>
          <p>
            Un Légendaire déchaîné, bien plus solide que le Raid du jour : des Pokémon d’
            <b>éveil {n.recommendedAwakening} ou plus</b> sont conseillés. À {data.partySize} dresseurs, tenez{' '}
            {data.turns} tours et frappez aussi fort que possible : les meilleurs paliers demandent des
            équipes éveillées au maximum… et un peu de chance.
          </p>
          <div className="raid-stats">
            <span>
              Tentatives : <b>{n.attemptsLeft}</b> / {n.attemptsPerDay}
            </span>
            {n.bestDamage > 0 && (
              <span>
                Ton meilleur : <b>{n.bestDamage.toLocaleString('fr-FR')}</b>
              </span>
            )}
            <EnemyPower value={monPower(n.boss)} />
          </div>
        </div>
      </section>

      <RaidLobby data={data} nightmare />

      <section className="raid-tiers">
        <h3>Paliers du Cauchemar</h3>
        <Tiers tiers={n.tiers} scale={n.tierScale} bossHp={data.bossHp} />
        <p className="hint">
          Tentatives à part de celles du Raid du jour. Sans tentative restante, tu peux encore venir en
          soutien, sans récompense ni classement.
        </p>
      </section>

      <section className="raid-board">
        <h3>Classement du Cauchemar</h3>
        <Board board={n.board} />
      </section>
    </>
  );
}

function Tiers({ tiers, scale, bossHp }: { tiers: RaidState['tiers']; scale: number; bossHp: number }) {
  return (
    <>
      {tiers.map((t) => (
        <div key={t.label} className="raid-tier">
          <b>{t.label}</b>
          <span>≥ {Math.round((scaledPct(t.pct, scale) / 100) * bossHp).toLocaleString('fr-FR')} dégâts</span>
          <span className="pokedollars">{t.pokedollars.toLocaleString('fr-FR')} ₽</span>
          <span>
            {(Object.entries(t.balls) as [BallType, number][])
              .filter(([, q]) => q)
              .map(([b, q]) => (
                <span key={b} className="loot-ball">
                  +{q} <ItemIcon slug={BALLS[b].itemSlug} size={22} />
                </span>
              ))}
          </span>
          <span className="raid-chance">{t.drop ? `Objet rare : ${(t.drop * 100).toFixed(1)} %` : '—'}</span>
        </div>
      ))}
    </>
  );
}

function Board({ board }: { board: RaidState['board'] }) {
  return (
    <>
      {board.length === 0 && <p className="hint">Personne n’a encore frappé aujourd’hui.</p>}
      {board.map((b) => (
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
    </>
  );
}
