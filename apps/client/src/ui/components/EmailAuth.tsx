import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../api/client';

type Mode = 'login' | 'register' | 'forgot';

/** Sign-in / sign-up with an e-mail and a password, and the « mot de passe oublié » request */
export function EmailAuth() {
  const qc = useQueryClient();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pseudo, setPseudo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const go = (m: Mode) => {
    setMode(m);
    setError('');
    setSent(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'forgot') {
        await api.post('/api/auth/forgot', { email });
        setSent(true);
      } else {
        await api.post(mode === 'login' ? '/api/auth/login' : '/api/auth/register', {
          email,
          password,
          ...(mode === 'register' ? { pseudo } : {}),
        });
        await qc.invalidateQueries({ queryKey: ['me'] });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'forgot' && sent)
    return (
      <div className="email-auth">
        <div className="notice-ok">
          Si un compte existe avec cette adresse, un e-mail vient de partir avec un lien pour choisir un
          nouveau mot de passe (valable 1 heure). Pense à regarder tes courriers indésirables.
        </div>
        <button className="link-btn" onClick={() => go('login')}>
          ← Retour à la connexion
        </button>
      </div>
    );

  return (
    <form className="email-auth" onSubmit={(e) => void submit(e)}>
      <div className="email-tabs" role="tablist">
        <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => go('login')}>
          Se connecter
        </button>
        <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => go('register')}>
          Créer un compte
        </button>
      </div>
      {mode === 'forgot' && (
        <small>Entre ton adresse e-mail : on t’envoie un lien pour changer ton mot de passe.</small>
      )}
      {mode === 'register' && (
        <input
          placeholder="Pseudo"
          autoComplete="nickname"
          value={pseudo}
          onChange={(e) => setPseudo(e.target.value)}
          minLength={2}
          maxLength={24}
          required
        />
      )}
      <input
        type="email"
        placeholder="Adresse e-mail"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
      />
      {mode !== 'forgot' && (
        <input
          type="password"
          placeholder={mode === 'register' ? 'Mot de passe (8 caractères minimum)' : 'Mot de passe'}
          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={mode === 'register' ? 8 : 1}
          maxLength={128}
          required
        />
      )}
      {error && <div className="error">{error}</div>}
      <button className="btn btn-red" disabled={busy}>
        {mode === 'login' ? 'Se connecter' : mode === 'register' ? 'Créer mon compte' : 'Envoyer le lien'}
      </button>
      {mode === 'login' && (
        <button type="button" className="link-btn" onClick={() => go('forgot')}>
          Mot de passe oublié ?
        </button>
      )}
      {mode === 'forgot' && (
        <button type="button" className="link-btn" onClick={() => go('login')}>
          ← Retour à la connexion
        </button>
      )}
    </form>
  );
}

/** Opened from the link of the recovery e-mail (`/?reset=…`): chooses the new password and signs in */
export function ResetPasswordPage({ token, onDone }: { token: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password !== again) return setError('Les deux mots de passe ne sont pas identiques.');
    setBusy(true);
    setError('');
    try {
      await api.post('/api/auth/reset', { token, password });
      onDone();
      await qc.invalidateQueries({ queryKey: ['me'] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <form className="login-box email-auth" onSubmit={(e) => void submit(e)}>
        <h1>Nouveau mot de passe</h1>
        <p>Choisis un nouveau mot de passe pour ton compte PokéRanch.</p>
        <input
          type="password"
          placeholder="Nouveau mot de passe (8 caractères minimum)"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          maxLength={128}
          required
        />
        <input
          type="password"
          placeholder="Répète-le"
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          required
        />
        {error && <div className="error">{error}</div>}
        <button className="btn btn-red big" disabled={busy}>
          Changer le mot de passe
        </button>
        <button type="button" className="link-btn" onClick={onDone}>
          Retour à l’accueil
        </button>
      </form>
    </div>
  );
}

/** Settings: change the password of an e-mail account */
export function ChangePassword() {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await api.post('/api/auth/password', { current, password });
      setCurrent('');
      setPassword('');
      setMsg({ ok: true, text: 'Mot de passe changé. Tes autres appareils ont été déconnectés.' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : 'Erreur' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="settings-card email-auth" onSubmit={(e) => void submit(e)}>
      <h4>Mot de passe</h4>
      <input
        type="password"
        placeholder="Mot de passe actuel"
        autoComplete="current-password"
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        required
      />
      <input
        type="password"
        placeholder="Nouveau mot de passe (8 caractères minimum)"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        minLength={8}
        maxLength={128}
        required
      />
      {msg && <div className={msg.ok ? 'notice-ok' : 'error'}>{msg.text}</div>}
      <button className="btn btn-red" disabled={busy}>
        Changer le mot de passe
      </button>
    </form>
  );
}
