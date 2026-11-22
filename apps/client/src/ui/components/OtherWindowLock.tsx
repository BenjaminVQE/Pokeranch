import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '../../api/client';
import { useMe } from '../../api/hooks';
import { setBgTimeout } from '../../lib/bgTimer';
import { useUi } from '../../stores/ui';

/**
 * One window of the game at a time. A window that is not the active one is locked behind this notice; « Utiliser cette
 * fenêtre » takes the place (and locks the other one in its turn). A window that is open also says it is there every 20 s,
 * which keeps its place and finds out when another one took it.
 */
export function OtherWindowLock() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { otherWindow, setOtherWindow, stopAutoFarm } = useUi();
  const signedIn = !!me?.user;

  // Heartbeat (a worker timer: it keeps its pace in a hidden tab)
  useEffect(() => {
    if (!signedIn || otherWindow) return;
    let cancel = () => {};
    const beat = () => {
      void api.get('/api/session/ping').catch(() => {});
      cancel = setBgTimeout(beat, 20_000);
    };
    cancel = setBgTimeout(beat, 20_000);
    return () => cancel();
  }, [signedIn, otherWindow]);

  // Whatever this window was doing for its player, it stops when it is no longer the one in use
  useEffect(() => {
    if (otherWindow) stopAutoFarm('Le jeu a été ouvert dans une autre fenêtre.');
  }, [otherWindow, stopAutoFarm]);

  if (!otherWindow || !signedIn) return null;
  const takeOver = async () => {
    await api.post('/api/session/takeover');
    setOtherWindow(false);
    await qc.invalidateQueries();
  };
  return (
    <div
      className="auto-lock summary"
      style={{ zIndex: 200 }}
      role="alertdialog"
      aria-label="Jeu ouvert dans une autre fenêtre"
    >
      <div className="auto-lock-card">
        <h3>Le jeu est ouvert dans une autre fenêtre</h3>
        <p>
          PokéRanch ne peut être utilisé que dans une seule fenêtre à la fois. Utilise cette fenêtre : l’autre
          sera mise en pause.
        </p>
        <button className="btn btn-red big" onClick={() => void takeOver()}>
          Utiliser cette fenêtre
        </button>
      </div>
    </div>
  );
}
