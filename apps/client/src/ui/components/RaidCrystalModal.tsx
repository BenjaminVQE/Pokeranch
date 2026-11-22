import { getSpecies } from '@pokeranch/shared';
import { artworkUrl } from '../../lib/assets';
import { Modal, TypeBadge } from './common';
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
                {getSpecies(crystal.speciesId).types.map((t) => (
                  <TypeBadge key={t} type={t} />
                ))}
              </div>
              <p>
                Un Raid en plus : il n’utilise pas tes tentatives du jour, mais une seule fois par faille.
                Elle se referme à{' '}
                {new Date(crystal.endsAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                .
              </p>
            </div>
          </section>
          <RaidLobby data={data} crystalId={crystalId} />
        </div>
      )}
    </Modal>
  );
}
