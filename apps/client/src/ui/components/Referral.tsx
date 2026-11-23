import { useQuery } from '@tanstack/react-query';
import { BALLS } from '@pokeranch/shared';
import { useState } from 'react';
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
  referrals: { pseudo: string; validated: boolean; caught: number }[];
  validated: number;
  sponsor: string | null;
  config: {
    validateCaught: number;
    maxPerSponsor: number;
    reward: Gift;
    welcome: Gift;
    milestones: ({ at: number } & Gift)[];
  };
}

const giftText = (g: Gift) =>
  [
    g.pokedollars ? `${g.pokedollars.toLocaleString('fr-FR')} ₽` : '',
    g.baies ? `${g.baies.toLocaleString('fr-FR')} Baies` : '',
    ...Object.entries(g.balls).map(([b, n]) => `${n} ${BALLS[b as keyof typeof BALLS]?.label ?? b}`),
  ]
    .filter(Boolean)
    .join(' + ');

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
        Donne ton lien à tes amis. Dès qu’un ami inscrit avec ton lien a attrapé {data.config.validateCaught}{' '}
        Pokémon différents, tu gagnes <b>{giftText(data.config.reward)}</b> (jusqu’à{' '}
        {data.config.maxPerSponsor} filleuls). Lui reçoit <b>{giftText(data.config.welcome)}</b> dès son
        inscription.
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
      <ul className="referral-miles">
        {data.config.milestones.map((m) => (
          <li key={m.at} className={data.validated >= m.at ? 'done' : ''}>
            {data.validated >= m.at ? '✅' : '🎁'} {m.at} filleuls : {giftText(m)}
          </li>
        ))}
      </ul>
      <h5>Mes filleuls</h5>
      {!data.referrals.length && <p className="hint">Personne pour l’instant.</p>}
      <ul className="referral-kids">
        {data.referrals.map((k) => (
          <li key={k.pseudo}>
            <b>{k.pseudo}</b>
            <span>
              {k.validated ? '✅ validé' : `${k.caught} / ${data.config.validateCaught} Pokémon attrapés`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
