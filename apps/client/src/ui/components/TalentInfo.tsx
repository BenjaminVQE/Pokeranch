import { talentOf } from '@pokeranch/shared';

/** Official talent of a species and what it does when this Pokémon is your partner */
export function TalentInfo({
  speciesId,
  stars = 1,
  hideScale = false,
}: {
  speciesId: number;
  stars?: number;
  hideScale?: boolean;
}) {
  const t = talentOf(speciesId, stars);
  return (
    <div className="talent-info">
      <h4>
        Talent : <span className="talent-name">{t.name}</span>
      </h4>
      <p>
        <b>En partenaire :</b> {t.description}
      </p>
      {!hideScale && (
        <small className="talent-scale">
          Puissance ×{t.scale.toFixed(1).replace('.', ',')}
          {stars > 1 ? ` (${stars}★)` : ' · +10 % par étoile'}
        </small>
      )}
    </div>
  );
}
