import { useEffect } from 'react';
import { useUi } from '../../stores/ui';

/**
 * A new version of the game is available. The banner offers to update now; if the player is not in the middle of
 * something (a fight, the auto mode, an opening), the update is applied by itself after a few minutes.
 */
export function UpdateBanner() {
  const apply = useUi((s) => s.applyUpdate);
  useEffect(() => {
    if (!apply) return;
    const id = setInterval(() => {
      const s = useUi.getState();
      const busy =
        s.battle || s.autoFarm || s.arenaBusy || s.opening || s.evolution || s.remoteAuto || s.otherWindow;
      if (!busy) apply();
    }, 3 * 60_000);
    return () => clearInterval(id);
  }, [apply]);
  if (!apply) return null;
  return (
    <div className="update-banner" role="status">
      <span>✨ Une nouvelle version du jeu est disponible.</span>
      <button className="btn btn-gold small" onClick={apply}>
        Mettre à jour
      </button>
    </div>
  );
}
