import { useUi } from '../../stores/ui';

/**
 * While the auto mode of the tall grass runs, the rest of the game is out of reach: a layer over everything (under the
 * fights themselves) leaves only the stop button. The player watches their fights, they do not play elsewhere meanwhile.
 */
export function AutoFarmLock() {
  const { autoFarm, setAutoFarm } = useUi();
  if (!autoFarm) return null;
  return (
    <div className="auto-lock" role="dialog" aria-label="Mode auto des hautes herbes">
      <div className="auto-lock-card">
        <h3>▶ Mode auto · {autoFarm.zoneName}</h3>
        <p>
          Les combats s’enchaînent tout seuls. Tant que l’auto tourne, le reste du jeu est bloqué : arrête-le
          pour jouer ailleurs.
        </p>
        <div className="auto-lock-stats">
          <span>
            <b>{autoFarm.fights}</b> combat{autoFarm.fights > 1 ? 's' : ''}
          </span>
          <span>
            <b>{autoFarm.wins}</b> victoire{autoFarm.wins > 1 ? 's' : ''}
          </span>
          <span className="pokedollars">+{autoFarm.pokedollars.toLocaleString('fr-FR')} ₽</span>
        </div>
        <button className="btn btn-red big" onClick={() => setAutoFarm(null)}>
          ⏹ Arrêter l’auto
        </button>
      </div>
    </div>
  );
}
