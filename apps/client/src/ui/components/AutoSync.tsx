import { useEffect } from 'react';
import { listenAuto, postAuto, TAB_ID } from '../../lib/autoChannel';
import { setBgTimeout } from '../../lib/bgTimer';
import { useUi } from '../../stores/ui';

/** Keeps the windows of the game informed about the auto mode: tells the others when it runs here, hears when it runs elsewhere */
export function AutoSync() {
  const running = useUi((s) => s.autoFarm !== null);
  const { setRemoteAuto, stopAutoFarm } = useUi();

  // This window runs it: say so, every 2 seconds (a worker timer: it keeps its pace in a hidden tab), and when it ends
  useEffect(() => {
    const announce = () => {
      const s = useUi.getState().autoFarm;
      postAuto({
        type: 'state',
        from: TAB_ID,
        state: s
          ? { zoneName: s.zoneName, fights: s.fights, wins: s.wins, pokedollars: s.pokedollars }
          : null,
      });
      return s !== null;
    };
    if (!running) {
      announce();
      return;
    }
    let cancel = () => {};
    const beat = () => {
      if (announce()) cancel = setBgTimeout(beat, 2000);
    };
    beat();
    return () => cancel();
  }, [running]);

  // The others: what they say about the auto mode, and the stop button of a locked window
  useEffect(() => {
    const off = listenAuto((m) => {
      if (m.type === 'state') setRemoteAuto(m.state ? { ...m.state, seenAt: Date.now() } : null);
      else if (m.type === 'hello') {
        const s = useUi.getState().autoFarm;
        if (s)
          postAuto({
            type: 'state',
            from: TAB_ID,
            state: { zoneName: s.zoneName, fights: s.fights, wins: s.wins, pokedollars: s.pokedollars },
          });
      } else if (m.type === 'stop') stopAutoFarm('Tu as arrêté l’auto depuis une autre fenêtre.');
    });
    postAuto({ type: 'hello', from: TAB_ID }); // a window that opens asks whether it is running somewhere
    // Nothing heard for a while: the window that ran it is gone (closed, reloaded): this one is free again
    const id = setInterval(() => {
      const r = useUi.getState().remoteAuto;
      if (r && Date.now() - r.seenAt > 7000) setRemoteAuto(null);
    }, 2000);
    return () => {
      off();
      clearInterval(id);
    };
  }, [setRemoteAuto, stopAutoFarm]);
  return null;
}
