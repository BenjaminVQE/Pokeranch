import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '../../api/client';
import { artworkUrl } from '../../lib/assets';
import { ItemIcon } from '../components/common';
import { EmailAuth } from '../components/EmailAuth';

const ERRORS: Record<string, string> = {
  oauth_state: 'La connexion a expiré, réessaie.',
  kicked: 'Tu as été déconnecté : ton compte vient de se connecter ailleurs.',
  oauth_token: 'Le service de connexion a refusé la demande, réessaie.',
  oauth_denied: 'Connexion annulée.',
  banned: 'Ce compte est suspendu.',
};

// Brand marks, drawn inline (no external request)
const GoogleMark = () => (
  <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"
    />
    <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
    <path
      fill="#34A853"
      d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"
    />
  </svg>
);
const DiscordMark = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.2.5a18.3 18.3 0 0 0-6.4 0L8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9 -.3 13.5.1 18a19.9 19.9 0 0 0 6 3l.5-.7.4-.7a13 13 0 0 1-2-.9l.5-.4a14.2 14.2 0 0 0 12 0l.5.4c-.6.4-1.3.7-2 .9l.9 1.4a19.9 19.9 0 0 0 6-3c.5-5.2-.8-9.7-3.6-13.6zM8.3 15.3c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.1 1.1 2.1 2.4-.9 2.4-2.1 2.4zm7.4 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.1 1.1 2.1 2.4-.9 2.4-2.1 2.4z" />
  </svg>
);

const FEATURES: { slug: string; text: string }[] = [
  {
    slug: 'poke-ball',
    text: 'Ouvre des Balls, attrape des Pokémon de toutes les régions et chasse les Chromatiques',
  },
  { slug: 'rare-candy', text: 'Entraîne ton équipe et défie les Arènes de toutes les régions' },
  { slug: 'exp-share', text: 'Bâtis ta ville, envoie tes armées conquérir le Monde' },
  { slug: 'star-piece', text: 'Rejoins une guilde et grimpe dans les classements' },
];

export function LoginPage() {
  const { data: cfg } = useQuery({
    queryKey: ['auth-config'],
    queryFn: () => api.get<{ discord: boolean; google: boolean; devLogin: boolean }>('/api/auth/config'),
  });
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [err, setErr] = useState(() => ERRORS[new URLSearchParams(location.search).get('error') ?? ''] ?? '');

  const devLogin = async () => {
    try {
      await api.post('/api/auth/dev-login', { name });
      await qc.invalidateQueries({ queryKey: ['me'] });
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Erreur');
    }
  };

  return (
    <div className="login">
      <div className="login-starters">
        {[25, 1, 4, 7].map((id, i) => (
          <img key={id} src={artworkUrl(id)} style={{ animationDelay: `${i * 0.4}s` }} alt="" />
        ))}
      </div>
      <aside className="login-info">
        <p className="login-tagline">Le jeu de collection de Pokémon.</p>
        <ul className="login-features">
          {FEATURES.map((f) => (
            <li key={f.slug}>
              <ItemIcon slug={f.slug} size={28} />
              <span>{f.text}</span>
            </li>
          ))}
        </ul>
        <small>Connecte-toi, ou crée ton compte en un clic</small>
      </aside>
      <div className="login-box">
        <h1>
          <ItemIcon slug="poke-ball" size={40} /> PokéRanch
        </h1>
        {err && <div className="error">{err}</div>}
        <div className="login-providers">
          {/* Always shown, so the page looks the same everywhere; a provider without keys on this server is greyed out */}
          <ProviderButton href="/api/auth/google" ready={cfg?.google} className="btn-google">
            <GoogleMark /> Continuer avec Google
          </ProviderButton>
          <ProviderButton href="/api/auth/discord" ready={cfg?.discord} className="btn-discord">
            <DiscordMark /> Continuer avec Discord
          </ProviderButton>
          <div className="login-or">
            <span>ou avec ton e-mail</span>
          </div>
          <EmailAuth />
        </div>
        {cfg?.devLogin && (
          <details className="dev-details">
            <summary>Connexion de développement</summary>
            <form
              className="dev-login"
              onSubmit={(e) => {
                e.preventDefault();
                void devLogin();
              }}
            >
              <input
                placeholder="Pseudo"
                value={name}
                onChange={(e) => setName(e.target.value)}
                minLength={2}
                maxLength={24}
              />
              <button className="btn btn-red" disabled={name.length < 2}>
                Entrer
              </button>
            </form>
          </details>
        )}
      </div>
    </div>
  );
}

function ProviderButton({
  href,
  ready,
  className,
  children,
}: {
  href: string;
  ready?: boolean;
  className: string;
  children: React.ReactNode;
}) {
  if (ready)
    return (
      <a className={`btn ${className} big`} href={href}>
        {children}
      </a>
    );
  return (
    <span
      className={`btn ${className} big disabled`}
      aria-disabled="true"
      title="Pas encore configuré sur ce serveur"
    >
      {children}
    </span>
  );
}
