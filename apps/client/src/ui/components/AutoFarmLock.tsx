import { useUi } from '../../stores/ui';

/**
 * While the auto mode of the tall grass runs, the rest of the game is out of reach: an invisible layer over everything
 * (under the fights themselves) catches every click, and a small banner keeps the stop button at hand. When the session
 * is over, its summary is shown once.
 */
export function AutoFarmLock() {
  const { autoFarm, stopAutoFarm, autoSummary, closeAutoSummary } = useUi();
  return (
    <>
      {autoFarm && (
        <>
          {/* the layer that catches every click... */}
          <div className="auto-lock" role="dialog" aria-label="Mode auto des hautes herbes" />
          {/* ...and the banner, above even the fights, so that the stop button is always within reach */}
          <div className="auto-banner">
            <span>
              ▶ <b>Auto</b> · {autoFarm.zoneName} · {autoFarm.fights} combat{autoFarm.fights > 1 ? 's' : ''} ·{' '}
              <span className="pokedollars">+{autoFarm.pokedollars.toLocaleString('fr-FR')} ₽</span>
            </span>
            <button className="btn btn-red small" onClick={() => stopAutoFarm('Tu as arrêté l’auto.')}>
              ⏹ Arrêter
            </button>
          </div>
        </>
      )}
      {autoSummary && (
        <div className="auto-lock summary" role="dialog" aria-label="Session auto terminée">
          <div className="auto-lock-card">
            <h3>Session auto terminée</h3>
            <p>
              {autoSummary.zoneName} · {autoSummary.reason}
            </p>
            <div className="auto-lock-stats">
              <span>
                <b>{autoSummary.fights}</b> combat{autoSummary.fights > 1 ? 's' : ''}
              </span>
              <span>
                <b>{autoSummary.wins}</b> victoire{autoSummary.wins > 1 ? 's' : ''}
              </span>
              <span className="pokedollars">+{autoSummary.pokedollars.toLocaleString('fr-FR')} ₽</span>
            </div>
            <button className="btn btn-red big" onClick={closeAutoSummary}>
              OK
            </button>
          </div>
        </div>
      )}
    </>
  );
}
