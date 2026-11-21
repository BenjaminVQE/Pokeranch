import { CloseButton } from './common';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { sfx } from '../../audio/sfx';
import { useNotifs } from '../../stores/notifications';
import { useUi } from '../../stores/ui';
import { BossHealth, BossRewards, duration, poolText, useBoss } from './BossInfo';

const SEEN = 'pokeranch.boss-seen';
const seenId = () => {
  try {
    return localStorage.getItem(SEEN);
  } catch {
    return null;
  }
};

/**
 * A World boss is an event. A small card in the top right corner tells the players who have the World mode (right away by
 * the socket, or when they come back while it is still there); closing it leaves the notification in the bell.
 */
export function BossEventPopup() {
  const { bossAlert, setBossAlert, setTab, setFocusWorld, toast } = useUi();
  const push = useNotifs((s) => s.push);
  const [now, setNow] = useState(Date.now());
  const [dismissed, setDismissed] = useState<string | null>(seenId());
  const { data: access } = useQuery({
    queryKey: ['world-access'],
    queryFn: () => api.get<{ unlocked: boolean }>('/api/world/access'),
    staleTime: 60_000,
  });
  const unlocked = !!access?.unlocked;
  const { data: polled } = useBoss(unlocked);
  const boss = polled?.boss ?? null;
  // The socket tells right away; the details (health, rewards) come from the next refresh
  // An alert from another kingdom (kept from before a move) is not for this player
  const alertHere =
    bossAlert &&
    (polled?.realm === undefined || bossAlert.realm === undefined || bossAlert.realm === polled.realm)
      ? bossAlert
      : null;
  const known = boss ?? alertHere;
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  // Coming back while a boss is there: it goes to the bell too (once)
  useEffect(() => {
    if (unlocked && boss && Date.parse(boss.endsAt) > Date.now())
      push({
        id: `boss:${boss.id}`,
        kind: 'boss',
        title: 'Un boss est apparu dans le Monde',
        text: 'Frappez-le à plusieurs avant qu’il ne reparte.',
        go: { tab: 'world', x: boss.x, y: boss.y, id: boss.id },
      });
  }, [unlocked, boss, push]);
  const show = unlocked && !!known && known.id !== dismissed && Date.parse(known.endsAt) > now;
  useEffect(() => {
    if (show) sfx.reveal(2);
  }, [show, known?.id]);
  // It does not stay in the way: after a while it folds into the bell (the notification stays there)
  useEffect(() => {
    if (!show || !known) return;
    const id = known.id;
    const t = setTimeout(() => setDismissed(id), 25_000);
    return () => clearTimeout(t);
  }, [show, known]);
  if (!show || !known) return null;

  const close = () => {
    try {
      localStorage.setItem(SEEN, known.id);
    } catch {
      /* private window: it may show again */
    }
    setDismissed(known.id);
    setBossAlert(null);
  };
  const call = async () => {
    try {
      const r = await api.post<{ sent: number }>('/api/world/boss/call', {});
      toast(
        r.sent
          ? `Ta guilde est prévenue (${r.sent} membre${r.sent > 1 ? 's' : ''}).`
          : 'Tu n’as personne à prévenir dans une guilde.',
        r.sent ? 'success' : 'info',
      );
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
    }
  };
  return (
    <aside className="boss-toast" role="alert" aria-label="Un boss est apparu">
      <header>
        <b>👑 Boss du Monde</b>
        <CloseButton className="small" onClick={close} />
      </header>
      <p>
        Il est <b>trop résistant pour une seule armée</b> : il faut être plusieurs à le frapper.
      </p>
      {boss && <BossHealth boss={boss} />}
      <div className="boss-toast-time">Repart dans {duration(Date.parse(known.endsAt) - now)}</div>
      {boss && (
        <>
          <p className="boss-toast-gain">
            À la clé : jusqu’à <b>{poolText(boss.rewards.kill)}</b>, partagés selon les dégâts.
          </p>
          <details>
            <summary>Toutes les récompenses</summary>
            <BossRewards boss={boss} />
          </details>
        </>
      )}
      <div className="boss-toast-actions">
        <button
          className="btn btn-red small"
          onClick={() => {
            setFocusWorld({ x: known.x, y: known.y, id: known.id });
            setTab('world');
            close();
          }}
        >
          Voir sur la carte
        </button>
        <button className="btn btn-blue small" onClick={() => void call()}>
          Appeler la guilde
        </button>
      </div>
    </aside>
  );
}
