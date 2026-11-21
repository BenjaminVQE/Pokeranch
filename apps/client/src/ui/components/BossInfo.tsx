import { useQuery } from '@tanstack/react-query';
import { BALLS } from '@pokeranch/shared';
import { api } from '../../api/client';
import type { BossRewardPool, BossView } from '../../api/types';

const nf = (n: number) => n.toLocaleString('fr-FR');

export interface BossEvent {
  boss: BossView | null;
  /** When the next boss appears (null while one is on the map) */
  nextAt: string | null;
  /** The kingdom this boss (or the next one) is in */
  realm: number;
  schedule: { gapHours: [number, number]; durationMinutes: number };
}

export const duration = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s >= 3600
    ? `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`
    : s >= 60
      ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`
      : `${s} s`;
};

/** The current boss event (null when there is none), refreshed often so the health bar stays alive */
export function useBoss(enabled = true) {
  return useQuery({
    queryKey: ['world-event'],
    queryFn: () => api.get<BossEvent>('/api/world/event'),
    enabled,
    refetchInterval: 10_000,
  });
}

export const poolText = (p: BossRewardPool) =>
  [
    `${nf(p.pokedollars)} ₽`,
    p.baies ? `${nf(p.baies)} Baies` : '',
    ...Object.entries(p.balls)
      .filter(([, n]) => n)
      .map(([b, n]) => `${n} ${BALLS[b as keyof typeof BALLS].label}${n! > 1 ? 's' : ''}`),
  ]
    .filter(Boolean)
    .join(' · ');

export function BossHealth({ boss }: { boss: Pick<BossView, 'hp' | 'maxHp'> }) {
  const pct = Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100));
  return (
    <div className="boss-hp" title={`${nf(boss.hp)} / ${nf(boss.maxHp)} PV`}>
      <div className="boss-hp-fill" style={{ width: `${pct}%` }} />
      <span>
        {Math.ceil(pct)} % · {nf(boss.hp)} PV
      </span>
    </div>
  );
}

/** What the boss pays: to everyone who hit it, and the pool shared by damage when it falls */
export function BossRewards({ boss }: { boss: BossView }) {
  const r = boss.rewards;
  return (
    <div className="boss-rewards">
      <div>
        <b>Si le boss tombe</b>
      </div>
      <div>
        🎁 Tous ceux qui l’ont frappé : <em>{poolText(r.participation)}</em>
      </div>
      <div>
        🏆 Butin partagé selon les dégâts : <em>{poolText(r.kill)}</em>{' '}
        <small>(les meilleurs reçoivent les Balls rares en premier)</small>
      </div>
      <div>
        ⏳ S’il repart vaincu : {Math.round(r.consolation * 100)} % de la récompense de participation pour
        ceux qui l’ont frappé.
      </div>
    </div>
  );
}

export function BossTop({ boss }: { boss: BossView }) {
  if (!boss.top.length) return <p className="wp-note">Personne n’a encore frappé ce boss.</p>;
  return (
    <ol className="boss-top">
      {boss.top.map((t, i) => (
        <li key={i} className={t.mine ? 'mine' : ''}>
          <span>{t.pseudo}</span>
          <b>{nf(t.damage)}</b>
        </li>
      ))}
    </ol>
  );
}

/** When the bosses come: the one on the map and how long it stays, or when the next one appears */
export function BossSchedule({ now }: { now: number }) {
  const { data } = useBoss();
  if (!data) return null;
  const { boss, nextAt, schedule } = data;
  const every = `Un boss apparaît ${schedule.gapHours[0]} à ${schedule.gapHours[1]} h après le départ du précédent et reste ${schedule.durationMinutes} min.`;
  return (
    <div className="boss-schedule" title={every}>
      {boss ? (
        <>
          <b>👑 Boss sur la carte</b>
          <span>repart dans {duration(Date.parse(boss.endsAt) - now)}</span>
        </>
      ) : nextAt ? (
        <>
          <b>👑 Prochain boss</b>
          <span>
            vers {new Date(nextAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} (dans{' '}
            {duration(Date.parse(nextAt) - now)})
          </span>
        </>
      ) : null}
    </div>
  );
}
