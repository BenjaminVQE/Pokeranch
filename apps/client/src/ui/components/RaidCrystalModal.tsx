import { getSpecies, monPower, scaledPct } from '@pokeranch/shared';
import { artworkUrl } from '../../lib/assets';
import { Modal, TypeBadge } from './common';
import { EnemyPower } from './PowerTag';
import { RaidDen } from './RaidDen';
import { RaidLobby, useRaidState } from './RaidLobby';

/** The window of a Raid crystal on the World map: its Pokémon, the lobbies, the party and the fight */
export function RaidCrystalModal({ crystalId, onClose }: { crystalId: string; onClose: () => void }) {
  const { data } = useRaidState();
  const crystal = data?.crystals.find((c) => c.id === crystalId);
  return (
    <Modal onClose={onClose} className="raid-modal">
      {!data ? (
        <p className="hint">Chargement…</p>
      ) : !crystal ? (
        <p className="hint">Cette faille s’est refermée.</p>
      ) : (
        <div className="raid-page">
          <section className="raid-hero">
            <div className="raid-rift" aria-hidden />
            <img
              className="raid-boss dynamax"
              src={artworkUrl(crystal.speciesId)}
              alt={getSpecies(crystal.speciesId).name}
            />
            <div className="raid-info">
              <h2>
                <RaidDen size={36} /> Faille Dynamax · {getSpecies(crystal.speciesId).name}
              </h2>
              <div className="raid-types">
                <span className={`crystal-try ${crystal.done ? 'used' : ''}`}>
                  Ta tentative : {crystal.done ? 'utilisée' : 'disponible'}
                </span>
                {getSpecies(crystal.speciesId).types.map((t) => (
                  <TypeBadge key={t} type={t} />
                ))}
                <EnemyPower value={monPower({ ...data.boss, speciesId: crystal.speciesId })} />
              </div>
              <p>
                1 tentative par faille, que tu gagnes ou que tu perdes : elle n’a aucun lien avec les
                tentatives du Raid du jour. La faille paie des Baies et des Pokédollars selon les dégâts.
                Envoie une armée dessus, puis choisis un de ses Pokémon. Elle se referme à{' '}
                {new Date(crystal.endsAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                .
              </p>
            </div>
          </section>
          <div className="crystal-cols">
            <div className="crystal-lobby">
              <RaidLobby data={data} crystalId={crystalId} />
            </div>
            <section className="raid-tiers">
              <h3>Récompenses par palier de dégâts</h3>
              <p className="hint">
                Elles s’adaptent à la solidité du Pokémon de la faille : ×{crystal.difficulty} ici (un Pokémon
                aux stats faibles paie moins, un solide paie plus).
              </p>
              {data.tiers.map((t, i) => (
                <div key={t.label} className="raid-tier crystal">
                  <b>{t.label}</b>
                  <span>
                    ≥{' '}
                    {Math.round((scaledPct(t.pct, crystal.tierScale) / 100) * data.bossHp).toLocaleString(
                      'fr-FR',
                    )}{' '}
                    dégâts
                  </span>
                  <span className="pokedollars">
                    {(
                      Math.round((data.crystalRewards[i]!.pokedollars * crystal.difficulty) / 10) * 10
                    ).toLocaleString('fr-FR')}{' '}
                    ₽
                  </span>
                  <span>
                    {(
                      Math.round((data.crystalRewards[i]!.baies * crystal.difficulty) / 10) * 10
                    ).toLocaleString('fr-FR')}{' '}
                    Baies
                  </span>
                </div>
              ))}
            </section>
          </div>
        </div>
      )}
    </Modal>
  );
}
