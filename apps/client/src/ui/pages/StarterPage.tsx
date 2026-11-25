import { useQueryClient } from '@tanstack/react-query';
import { STARTER_CHOICES, getSpecies } from '@pokeranch/shared';
import { useState } from 'react';
import { api, ApiError } from '../../api/client';
import { useMe } from '../../api/hooks';
import type { Pull } from '../../api/types';
import { playCry, sfx } from '../../audio/sfx';
import { artworkUrl } from '../../lib/assets';
import { useUi } from '../../stores/ui';
import { ItemIcon, TypeBadge } from '../components/common';

const REGIONS = ['Kanto', 'Johto', 'Hoenn', 'Sinnoh', 'Unys', 'Kalos', 'Alola', 'Galar', 'Paldea'];

/** Shown once, right after account creation: the player picks a single starter. */
export function StarterPage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const setOpening = useUi((s) => s.setOpening);
  const [region, setRegion] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const trio = STARTER_CHOICES.slice(region * 3, region * 3 + 3);

  const pick = (id: number) => {
    setSelected(id);
    sfx.click();
    playCry(id, 0.5);
  };

  const confirm = async () => {
    if (selected === null || busy) return;
    setBusy(true);
    try {
      const r = await api.post<{ pull: Pull }>('/api/player/starter', { speciesId: selected });
      // The first Ball of the account is always opened on screen, whatever the setting of the animations
      setOpening({ ball: 'poke', pulls: [r.pull], always: true });
      await Promise.all(['me', 'collection', 'pokedex'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
    } catch (e) {
      sfx.error();
      setError(e instanceof ApiError ? e.message : 'Erreur réseau');
      setBusy(false);
    }
  };

  const chosen = selected !== null ? getSpecies(selected) : null;

  return (
    <div className="starter-page">
      <div className="prof-dialog">
        <ItemIcon slug="poke-ball" size={40} />
        <p>
          Bienvenue dans le monde des Pokémon, <b>{me?.user?.pseudo}</b> ! Avant de partir à l’aventure,
          choisis ton premier Pokémon. Choisis bien : <b>tu n’en auras qu’un seul</b> !
        </p>
      </div>

      <div className="gen-tabs starter-regions">
        {REGIONS.map((r, i) => (
          <button
            key={r}
            className={region === i ? 'active' : ''}
            onClick={() => {
              setRegion(i);
              setSelected(null);
            }}
          >
            {r}
          </button>
        ))}
      </div>

      <div className="starter-trio">
        {trio.map((id) => {
          const s = getSpecies(id);
          return (
            <button
              key={id}
              className={`starter-card type-${s.types[0]} ${selected === id ? 'selected' : ''}`}
              onClick={() => pick(id)}
            >
              <img src={artworkUrl(id)} alt="" draggable={false} />
              <b>{s.name}</b>
              <span className="badges">
                {s.types.map((t) => (
                  <TypeBadge key={t} type={t} small />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      {chosen && (
        <div className="starter-confirm">
          <p>
            Tu choisis <b>{chosen.name}</b> ? Ce choix est définitif.
          </p>
          {error && <div className="error">{error}</div>}
          <button className="btn btn-red big" disabled={busy} onClick={confirm}>
            Je te choisis, {chosen.name} !
          </button>
        </div>
      )}
    </div>
  );
}
