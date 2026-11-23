import { useQuery } from '@tanstack/react-query';
import { BALLS } from '@pokeranch/shared';
import { useState, type ReactNode } from 'react';
import { ItemIcon } from './common';
import { api } from '../../api/client';
import { sfx } from '../../audio/sfx';
import { useUi } from '../../stores/ui';

interface Gift {
  pokedollars: number;
  baies: number;
  balls: Record<string, number>;
}
interface ReferralState {
  pseudo: string;
  referrals: { pseudo: string; validated: boolean; badges: number }[];
  validated: number;
  sponsor: string | null;
  config: {
    needed: number;
    maxPerSponsor: number;
    reward: Gift;
    welcome: Gift;
    milestones: ({ at: number } & Gift)[];
  };
}

/** A gift as icons (the Balls and Baies of the game), like everywhere else */
function GiftLine({ g }: { g: Gift }) {
  const parts: ReactNode[] = [];
  if (g.pokedollars) parts.push(<span key="p">{g.pokedollars.toLocaleString('fr-FR')} ₽</span>);
  if (g.baies)
    parts.push(
      <span key="b" className="gift-part">
        {g.baies.toLocaleString('fr-FR')} <ItemIcon slug="oran-berry" size={22} />
      </span>,
    );
  for (const [b, n] of Object.entries(g.balls)) {
    const ball = BALLS[b as keyof typeof BALLS];
    if (!ball) continue;
    parts.push(
      <span key={b} className="gift-part" title={ball.label}>
        {n} <ItemIcon slug={ball.itemSlug} size={24} />
      </span>,
    );
  }
  return (
    <span className="gift-line">
      {parts.map((p, i) => (
        <span key={i}>{p}</span>
      ))}
    </span>
  );
}

/** The steps are evenly spaced; the fill goes through them in order, so each step is reached exactly on its mark */
function MilestoneBar({
  validated,
  milestones,
}: {
  validated: number;
  milestones: ({ at: number } & Gift)[];
}) {
  const n = milestones.length;
  let seg = 0;
  let from = 0;
  for (let i = 0; i < n; i++) {
    if (validated >= milestones[i]!.at) {
      seg = i + 1;
      from = milestones[i]!.at;
    }
  }
  const next = milestones[seg];
  const frac = next ? (validated - from) / (next.at - from) : 0;
  const pct = Math.min(100, ((seg + frac) / n) * 100);
  return (
    <div className="mile-bar">
      <div className="mile-track" title={`${validated} / ${milestones[n - 1]?.at ?? 0} filleuls validés`}>
        <div className="mile-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="mile-steps">
        {milestones.map((m, i) => (
          <div
            key={m.at}
            title={`${Math.min(validated, m.at)} / ${m.at} filleuls validés`}
            className={`mile-step ${validated >= m.at ? 'done' : ''}`}
            style={{ left: `${((i + 1) / n) * 100}%` }}
          >
            <span className="mile-mark">{validated >= m.at ? '✓' : m.at}</span>
            <GiftLine g={m} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** « Parrainage » : the link with the player's pseudo, the filleuls and their progress, the rewards */
export function Referral() {
  const toast = useUi((s) => s.toast);
  const [copied, setCopied] = useState(false);
  const { data } = useQuery({
    queryKey: ['referral'],
    queryFn: () => api.get<ReferralState>('/api/referral'),
  });
  if (!data) return null;
  const link = `${location.origin}/?ref=${encodeURIComponent(data.pseudo)}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      sfx.click();
      toast('Lien copié !', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast('Copie impossible : sélectionne le lien à la main.', 'error');
    }
  };
  return (
    <section className="settings-card referral">
      <h4>Parrainage</h4>
      <p className="hint">
        Donne ton lien à tes amis. Dès qu’un ami inscrit avec ton lien a terminé Kanto et Johto (arènes et
        Ligues battues), tu gagnes <GiftLine g={data.config.reward} /> (jusqu’à {data.config.maxPerSponsor}{' '}
        filleuls). Lui reçoit <GiftLine g={data.config.welcome} /> dès son inscription.
      </p>
      <div className="referral-link">
        <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
        <button className="btn btn-red" onClick={() => void copy()}>
          {copied ? 'Copié ✓' : 'Copier'}
        </button>
      </div>
      <small className="hint">Le lien contient ton pseudo : il ne fonctionne plus si tu en changes.</small>
      {data.sponsor && (
        <p className="hint">
          Tu as été parrainé par <b>{data.sponsor}</b>.
        </p>
      )}
      <h5>
        Paliers ({data.validated} filleul{data.validated > 1 ? 's' : ''} validé{data.validated > 1 ? 's' : ''}
        )
      </h5>
      <MilestoneBar validated={data.validated} milestones={data.config.milestones} />
      <h5>Mes filleuls</h5>
      {!data.referrals.length && <p className="hint">Personne pour l’instant.</p>}
      <ul className="referral-kids">
        {data.referrals.map((k) => (
          <li key={k.pseudo}>
            <b>{k.pseudo}</b>
            <span>
              {k.validated ? 'Validé ✓' : `${k.badges} / ${data.config.needed} combats d’arène et de Ligue`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
