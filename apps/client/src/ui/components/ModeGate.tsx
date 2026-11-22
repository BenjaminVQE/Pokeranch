import { GAME_MODE_BY_TAB, GAME_MODES } from '@pokeranch/shared';
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { useMe, useModes } from '../../api/hooks';
import { useUi } from '../../stores/ui';

/**
 * A mode an admin switched off (a bug on it) shows « en maintenance » instead of its page. Admins still get the page, with a
 * reminder, so they can test the fix.
 */
export function ModeGate({ tab, children }: { tab: string; children: ReactNode }) {
  const { data } = useModes();
  const { data: me } = useMe();
  const setTab = useUi((s) => s.setTab);
  const mode = GAME_MODE_BY_TAB[tab];
  const off = !!mode && !!data?.disabled.includes(mode);
  const label = GAME_MODES.find((m) => m.id === mode)?.label ?? '';
  // The auto mode of the tall grass cannot go on while the mode is off
  const autoFarm = useUi((s) => s.autoFarm);
  const stopAutoFarm = useUi((s) => s.stopAutoFarm);
  useEffect(() => {
    if (off && mode === 'grass' && autoFarm) stopAutoFarm('Les Hautes herbes sont en maintenance.');
  }, [off, mode, autoFarm, stopAutoFarm]);
  if (!off) return <>{children}</>;
  if (me?.user?.isAdmin)
    return (
      <>
        <div className="maint-banner">
          🔧 {label} est désactivé pour les joueurs (tu peux encore l’utiliser, comme admin).
        </div>
        {children}
      </>
    );
  return (
    <div className="maint-page">
      <div className="maint-card">
        <span className="maint-ico">🔧</span>
        <h2>{label} : en maintenance</h2>
        <p>
          Un problème a été repéré sur ce mode : il est fermé le temps de le corriger. Il revient très
          bientôt, le reste du jeu fonctionne normalement.
        </p>
        <button className="btn btn-red" onClick={() => setTab('balls')}>
          Retour aux Balls
        </button>
      </div>
    </div>
  );
}
