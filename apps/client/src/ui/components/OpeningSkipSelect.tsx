import { RARITY_LABEL, RARITY_ORDER } from '@pokeranch/shared';
import { useOpeningPrefs, type SkipBelow } from '../../stores/openingPrefs';

/** « Animations d'ouverture » : which Ball openings are played, the others go straight to the result */
export function OpeningSkipSelect() {
  const { skipBelow, setSkipBelow } = useOpeningPrefs();
  return (
    <label className="opening-skip">
      <span>Animations des Balls</span>
      <select value={skipBelow} onChange={(e) => setSkipBelow(e.target.value as SkipBelow)}>
        <option value="none">Toutes les voir</option>
        {RARITY_ORDER.slice(1).map((r) => (
          <option key={r} value={r}>
            À partir de : {RARITY_LABEL[r]}
          </option>
        ))}
        <option value="shiny">Seulement les shiny</option>
        <option value="all">Aucune (résultat direct)</option>
      </select>
    </label>
  );
}
