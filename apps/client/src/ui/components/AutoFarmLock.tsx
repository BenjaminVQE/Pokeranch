import { useEffect, useState } from 'react';
import { postAuto, TAB_ID } from '../../lib/autoChannel';
import { presenceLimits } from '../../lib/autoPresence';
import { useUi } from '../../stores/ui';

/**
 * While the auto mode of the tall grass runs with its fight window, the rest of the game is out of reach: an invisible layer over everything
 * (under the fights themselves) catches every click, and a small banner keeps the stop button at hand. When the session
 * is over, its summary is shown once. With the window put away, the pages without fights (AUTO_TABS) stay open.
 */
export function AutoFarmLock() {
  const { autoFarm, stopAutoFarm, autoSummary, closeAutoSummary, autoPresenceOk, remoteAuto, setRemoteAuto } =
    useUi();
  const { autoHidden, setAutoHidden } = useUi();
  // « Still there? » (so that nobody leaves the auto mode running all night): the tab title changes to call the player back
  const askedAt = autoFarm?.askedAt ?? null;
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (askedAt === null) return;
    const answerMs = presenceLimits().answerMs;
    const tick = () => setLeft(Math.max(0, Math.ceil((askedAt + answerMs - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    const title = document.title;
    document.title = '⚠ Toujours là ? — PokéRanch';
    return () => {
      clearInterval(id);
      document.title = title;
    };
  }, [askedAt]);
  return (
    <>
      {autoFarm && (
        <>
          {/* the layer that catches every click, unless the player put the fight window away... */}
          {!autoHidden && (
            <div className="auto-lock" role="dialog" aria-label="Mode auto des hautes herbes" />
          )}
          {/* ...and the banner, above even the fights, so that the stop button is always within reach */}
          <div className="auto-banner">
            <span>
              ▶ <b>Auto</b> · {autoFarm.zoneName} · {autoFarm.fights} combat{autoFarm.fights > 1 ? 's' : ''} ·{' '}
              <span className="pokedollars">+{autoFarm.pokedollars.toLocaleString('fr-FR')} ₽</span>
            </span>
            <button
              className="btn btn-ghost small"
              title={
                autoHidden
                  ? 'Revenir à la fenêtre de combat'
                  : 'L’auto continue au même rythme : Collection, Pokédex, Sac, Classements et Guilde restent ouverts'
              }
              onClick={() => setAutoHidden(!autoHidden)}
            >
              {autoHidden ? '👁 Voir le combat' : '➖ Masquer le combat'}
            </button>
            <button className="btn btn-red small" onClick={() => stopAutoFarm('Tu as arrêté l’auto.')}>
              ⏹ Arrêter
            </button>
          </div>
        </>
      )}
      {!autoFarm && remoteAuto && (
        <>
          <div className="auto-lock" role="dialog" aria-label="Mode auto dans une autre fenêtre" />
          <div className="auto-banner">
            <span>
              ▶ <b>Auto en cours dans une autre fenêtre</b> · {remoteAuto.zoneName} · {remoteAuto.fights}{' '}
              combat
              {remoteAuto.fights > 1 ? 's' : ''} ·{' '}
              <span className="pokedollars">+{remoteAuto.pokedollars.toLocaleString('fr-FR')} ₽</span>
            </span>
            <button
              className="btn btn-red small"
              onClick={() => {
                postAuto({ type: 'stop', from: TAB_ID });
                setRemoteAuto(null);
              }}
            >
              ⏹ Arrêter l’auto
            </button>
          </div>
        </>
      )}
      {autoFarm && askedAt !== null && (
        <div className="auto-lock summary" role="alertdialog" aria-label="Contrôle de présence">
          <div className="auto-lock-card">
            <h3>Toujours là ?</h3>
            <p>
              L’auto est en pause. Confirme que tu es bien là pour continuer : sans réponse, il s’arrête dans{' '}
              <b>
                {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
              </b>
              .
            </p>
            <button
              className="btn btn-red big"
              onClick={() => autoPresenceOk(Date.now() + presenceLimits().everyMs)}
            >
              ✔ Je suis là, continuer
            </button>
            <button className="btn btn-ghost small" onClick={() => stopAutoFarm('Tu as arrêté l’auto.')}>
              Arrêter
            </button>
          </div>
        </div>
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
