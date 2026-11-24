import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import type { RealmsOverview } from '../../api/types';
import { confirmDialog } from '../../stores/confirm';
import { useNotifs } from '../../stores/notifications';
import { useUi } from '../../stores/ui';
import { Modal } from './common';
import { drawRealmPreview } from './terrainArt';

const nf = (n: number) => n.toLocaleString('fr-FR');
const when = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

const useRealms = (enabled: boolean) =>
  useQuery({
    queryKey: ['world-realms'],
    queryFn: () => api.get<RealmsOverview>('/api/world/realms'),
    enabled,
    refetchOnMount: 'always',
  });

/** A small picture of the kingdom's land, so that they are told apart at a glance */
function Preview({ realm, size }: { realm: number; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawRealmPreview(ref.current, realm, size);
  }, [realm, size]);
  return <canvas ref={ref} className="realm-preview" aria-hidden />;
}

/** The kingdom the city stands in (name chip in the World header); clicking opens the choice of another one */
export function RealmButton({ realm, size }: { realm: number; size: number }) {
  const [open, setOpen] = useState(false);
  const { data } = useRealms(true);
  const cur = data?.realms.find((r) => r.id === realm);
  return (
    <>
      <button
        className="btn btn-ghost small realm-chip"
        style={{ borderColor: cur?.color }}
        onClick={() => setOpen(true)}
        title="Changer de royaume"
      >
        <i style={{ background: cur?.color ?? '#64748b' }} />
        {cur?.name ?? 'Royaume'}
      </button>
      {open && <RealmModal size={size} onClose={() => setOpen(false)} />}
    </>
  );
}

function RealmModal({ size, onClose }: { size: number; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useUi();
  const { data } = useRealms(true);
  const [busy, setBusy] = useState(false);
  if (!data)
    return (
      <Modal onClose={onClose}>
        <p className="wp-note">Chargement…</p>
      </Modal>
    );

  const move = async (id: number, name: string) => {
    const costText = data.admin
      ? 'Mode admin : le déménagement est gratuit et sans délai.'
      : data.free
        ? 'Ce premier déménagement est gratuit.'
        : `Le déménagement coûte ${nf(data.cost.pokedollars)} ₽ et ${nf(data.cost.baies)} Baies.`;
    const ok = await confirmDialog(
      data.admin
        ? `${costText}\n\nTa ville, ses bâtiments et ses stocks te suivent dans ${name}, sur une nouvelle place. Tes trophées sont gardés et tu pourras repartir quand tu veux ; toutes tes armées doivent être à la maison.`
        : `${costText}\n\nTa ville, ses bâtiments et ses stocks te suivent dans ${name} ; elle reçoit une nouvelle place et un bouclier temporaire. Tes trophées sont remis à zéro, tu ne verras plus les joueurs de ton ancien royaume et tu ne pourras pas repartir avant un moment.`,
      { title: `S’installer dans ${name} ?`, confirmLabel: 'Déménager', danger: !data.free },
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api.post('/api/world/realm', { realm: id, idempotencyKey: newIdempotencyKey() });
      toast(`Bienvenue dans ${name} !`, 'success');
      // The boss of the old kingdom no longer concerns this player
      useUi.getState().setBossAlert(null);
      useNotifs.getState().purge(['boss', 'call']);
      for (const k of ['world', 'world-area', 'player', 'world-realms', 'world-event', 'world-rallies'])
        void qc.invalidateQueries({ queryKey: [k] });
      onClose();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose} className="realm-modal">
      <h3>Les royaumes</h3>
      <p className="wp-note">
        Chaque royaume a sa propre carte, ses villes, ses sites, ses camps et son boss.{' '}
        {data.admin ? (
          <>
            <b>Mode admin : gratuit et sans délai, tu peux changer quand tu veux</b> (toutes tes armées
            doivent être à la maison).
          </>
        ) : (
          <>
            Changer de royaume coûte cher :{' '}
            {data.free ? (
              <b>ton premier déménagement est gratuit jusqu’au {when(data.freeUntil!)}.</b>
            ) : (
              <b>
                {nf(data.cost.pokedollars)} ₽ + {nf(data.cost.baies)} Baies
              </b>
            )}
            , toutes tes armées doivent être à la maison, et un délai s’applique ensuite.
          </>
        )}
      </p>
      {data.cooldownUntil && (
        <p className="wp-warn">Tu pourras déménager à nouveau le {when(data.cooldownUntil)}.</p>
      )}
      <div className="realm-list">
        {data.realms.map((r) => (
          <article
            key={r.id}
            className={`realm-card${r.id === data.current ? ' here' : ''}`}
            style={{ ['--realm' as string]: r.color }}
          >
            <Preview realm={r.id} size={size} />
            <div className="realm-body">
              <h4>{r.name}</h4>
              <small>{r.tagline}</small>
              <ul>
                {r.traits.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
              <small className="realm-pop">
                {r.players} joueur{r.players > 1 ? 's' : ''}
              </small>
            </div>
            {r.id === data.current ? (
              <span className="realm-here">Ton royaume</span>
            ) : (
              <button
                className="btn btn-red small"
                disabled={busy || !!data.cooldownUntil}
                onClick={() => void move(r.id, r.name)}
              >
                S’y installer
              </button>
            )}
          </article>
        ))}
      </div>
    </Modal>
  );
}
