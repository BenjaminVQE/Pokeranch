import { useQuery } from '@tanstack/react-query';
import { BALLS, getSpecies, type BallType } from '@pokeranch/shared';
import { useState } from 'react';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { usePatchPlayer, usePve } from '../../api/hooks';
import type { BattleResponse, RaidState } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { artworkUrl, spriteUrl } from '../../lib/assets';
import { useUi } from '../../stores/ui';
import { ItemIcon } from '../components/common';
import { TeamPicker, TeamView } from './CombatPage';

/** How long the rift animation lasts before the fight (the fight request runs meanwhile) */
const ENTRANCE_MS = 3200;

export function RaidPage() {
  const { data } = useQuery({ queryKey: ['raid'], queryFn: () => api.get<RaidState>('/api/raid/state') });
  const { setBattle, toast } = useUi();
  const patch = usePatchPlayer();
  const [entering, setEntering] = useState(false);
  const [picking, setPicking] = useState(false);
  const { data: pve } = usePve();
  if (!data) return <p className="hint">Chargement…</p>;
  const boss = getSpecies(data.boss.speciesId);

  const enter = async () => {
    if (entering || !data.attemptsLeft) return;
    setEntering(true);
    sfx.reveal(4);
    try {
      const [res] = await Promise.all([
        api.post<BattleResponse>('/api/raid/fight', { idempotencyKey: newIdempotencyKey() }),
        new Promise((r) => setTimeout(r, ENTRANCE_MS)),
      ]);
      patch({ pokedollars: res.pokedollars, balls: res.balls });
      for (const m of [...res.player, ...res.enemy]) new Image().src = spriteUrl(m.speciesId, !!m.shiny);
      setBattle({ data: res, intro: `${boss.name} surgit de la faille !`, enemyName: boss.name });
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
    } finally {
      setEntering(false);
    }
  };

  return (
    <div className="raid-page">
      <section className="raid-hero">
        <div className="raid-rift" aria-hidden />
        <img className="raid-boss" src={artworkUrl(boss.id)} alt={boss.name} />
        <div className="raid-info">
          <h2>Faille Ultra · {boss.name}</h2>
          <p>
            Une Ultra-Chimère déchire le ciel. Impossible de la vaincre : inflige-lui un maximum de dégâts
            avant que ton équipe ne tombe ! Plus tu frappes fort, meilleures sont les récompenses.
          </p>
          <div className="raid-stats">
            <span>
              Tentatives : <b>{data.attemptsLeft}</b> / {data.attemptsPerDay}
            </span>
            <span>
              Meilleur du jour : <b>{data.bestDamage.toLocaleString('fr-FR')}</b>
              {data.rank ? ` (n°${data.rank})` : ''}
            </span>
            <span>
              Record : <b>{data.recordDamage.toLocaleString('fr-FR')}</b>
            </span>
          </div>
          <button
            className="btn btn-red big"
            disabled={entering || !data.attemptsLeft}
            onClick={() => void enter()}
          >
            {data.attemptsLeft ? 'Entrer dans la faille' : 'Faille refermée (reviens demain)'}
          </button>
          {pve && <TeamView pve={pve} onEdit={() => setPicking(true)} />}
        </div>
      </section>

      <section className="raid-tiers">
        <h3>Paliers de dégâts</h3>
        {data.tiers.map((t) => (
          <div key={t.label} className="raid-tier">
            <b>{t.label}</b>
            <span>≥ {t.pct} % des PV</span>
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
          Les Plaques, Orbes et Méga-Gemmes (formes spéciales) ne se trouvent que dans les Raids, et très
          rarement. Garantie : après {data.pityMax} tentatives avec une chance d’objet sans en trouver, la
          suivante en donne un (compteur : {data.pity}/{data.pityMax}).
        </p>
      </section>

      <section className="raid-board">
        <h3>Classement du jour</h3>
        {data.board.length === 0 && <p className="hint">Personne n’a encore frappé aujourd’hui.</p>}
        {data.board.map((b) => (
          <div key={b.rank} className={`raid-row ${b.me ? 'me' : ''}`}>
            <span>#{b.rank}</span>
            <b>{b.pseudo}</b>
            <span>{b.damage.toLocaleString('fr-FR')}</span>
          </div>
        ))}
      </section>

      {picking && pve && <TeamPicker current={pve.team} onClose={() => setPicking(false)} />}

      {entering && (
        <div className="raid-entrance" role="status">
          <div className="raid-flash" />
          <div className="raid-portal" />
          <img className="raid-silhouette" src={artworkUrl(boss.id)} alt="" />
          <p className="raid-warn">Une faille s’ouvre…</p>
          <p className="raid-name">{boss.name} approche !</p>
        </div>
      )}
    </div>
  );
}
