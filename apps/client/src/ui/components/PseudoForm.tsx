import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../api/client';

/** A pseudo made by the game for a player who signed in with Google or Discord, until they pick their own */
export const isProvisionalPseudo = (pseudo?: string | null) => /^Dresseur\d{4}$/i.test(pseudo ?? '');

/** Choose or change the pseudo shown to the other players */
export function PseudoForm({ initial, onDone }: { initial: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const [pseudo, setPseudo] = useState(isProvisionalPseudo(initial) ? '' : initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await api.post('/api/auth/pseudo', { pseudo });
      await qc.invalidateQueries();
      setMsg({ ok: true, text: 'Pseudo enregistré.' });
      onDone?.();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : 'Erreur' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="email-auth" onSubmit={(e) => void submit(e)}>
      <input
        type="text"
        placeholder="Ton pseudo (2 à 20 caractères)"
        value={pseudo}
        onChange={(e) => setPseudo(e.target.value)}
        minLength={2}
        maxLength={20}
        autoFocus
        required
      />
      {msg && <div className={msg.ok ? 'notice-ok' : 'error'}>{msg.text}</div>}
      <button className="btn btn-red" disabled={busy}>
        {busy ? '…' : 'Valider'}
      </button>
    </form>
  );
}

/** Shown once, before the first Pokémon, to a player who signed in with Google or Discord */
export function PseudoPage({ current }: { current: string }) {
  return (
    <div className="login">
      <div className="login-box">
        <h2>Choisis ton pseudo</h2>
        <p>C’est le nom que verront les autres dresseurs. Tu pourras le changer dans les paramètres.</p>
        <PseudoForm initial={current} />
      </div>
    </div>
  );
}
