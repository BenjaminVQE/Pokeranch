import { useQuery } from '@tanstack/react-query';
import { BALL_TYPES, BALLS, FORM_ITEMS, GACHA, formsOfItem, getSpecies } from '@pokeranch/shared';
import type { BallType } from '@pokeranch/shared';
import { api } from '../../api/client';
import type { Bag } from '../../api/types';
import { useUi } from '../../stores/ui';
import { ItemIcon, Pokedollars } from '../components/common';

/** The Bag: everything the player owns that is not a Pokémon, in one place */
export function BagPage() {
  const setTab = useUi((s) => s.setTab);
  const { data } = useQuery({ queryKey: ['bag'], queryFn: () => api.get<Bag>('/api/bag'), staleTime: 0 });
  if (!data) return <div className="loading">Chargement…</div>;
  return <BagView bag={data} onOpen={setTab} />;
}

/** The content of a bag (the player's, or a player's seen by an admin) */
export function BagView({ bag, onOpen }: { bag: Bag; onOpen?: (tab: 'balls' | 'collection') => void }) {
  const owned = new Map(bag.formItems.map((i) => [i.slug, i.quantity]));
  const items = FORM_ITEMS.filter((i) => owned.has(i.slug));
  return (
    <div className="page bag-page">
      <section className="bag-section">
        <h3>Monnaies</h3>
        <div className="bag-money">
          <span>
            <b>Pokédollars</b> <Pokedollars value={bag.pokedollars} />
          </span>
          <span>
            <b>Baies</b> {bag.baies.toLocaleString('fr-FR')} <ItemIcon slug="oran-berry" size={24} />
          </span>
        </div>
      </section>

      <section className="bag-section">
        <h3>Balls</h3>
        <div className="bag-grid">
          {BALL_TYPES.map((b: BallType) => (
            <div key={b} className={`bag-item ${bag.balls[b] ? '' : 'empty'}`}>
              <ItemIcon slug={BALLS[b].itemSlug} size={40} />
              <b>{BALLS[b].label}</b>
              <span className="bag-qty">×{bag.balls[b].toLocaleString('fr-FR')}</span>
            </div>
          ))}
        </div>
        {onOpen && (
          <button className="btn btn-ghost small" onClick={() => onOpen('balls')}>
            Ouvrir des Balls
          </button>
        )}
      </section>

      <section className="bag-section">
        <h3>
          Objets de forme <small>{items.length}</small>
        </h3>
        {!items.length ? (
          <p className="hint">
            Aucun objet de forme pour l’instant. Les Plaques, Orbes et Méga-Gemmes se trouvent, très rarement,
            dans les Raids : ils donnent une Méga-Évolution ou une forme spéciale à un Pokémon.
          </p>
        ) : (
          <div className="bag-grid wide">
            {items.map((i) => {
              const gives = [...new Set(formsOfItem(i.slug).map((f) => getSpecies(f.formOf!).name))];
              return (
                <div key={i.slug} className="bag-item">
                  <ItemIcon slug={i.slug} size={40} />
                  <b>{i.name}</b>
                  <span className="bag-qty">×{owned.get(i.slug)}</span>
                  <small>{i.description}</small>
                  {gives.length > 0 && (
                    <small className="bag-gives">
                      Pour : {gives.slice(0, 4).join(', ')}
                      {gives.length > 4 ? '…' : ''}
                    </small>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {onOpen && !!items.length && (
          <button className="btn btn-ghost small" onClick={() => onOpen('collection')}>
            Les attacher dans la Collection
          </button>
        )}
      </section>

      <section className="bag-section">
        <h3>Objets rares</h3>
        <div className="bag-grid wide">
          <div className={`bag-item ${bag.shinyCharm ? '' : 'empty'}`}>
            <ItemIcon slug="shiny-charm" size={40} />
            <b>Charme Chroma</b>
            <span className="bag-qty">{bag.shinyCharm ? 'Obtenu' : 'Pas encore'}</span>
            <small>
              {bag.shinyCharm
                ? `Tes chances de Chromatique sont multipliées par ${GACHA.shinyCharmMultiplier}.`
                : 'Complète tout le Pokédex pour l’obtenir : chances de Chromatique multipliées.'}
            </small>
          </div>
        </div>
      </section>
    </div>
  );
}
