import { useQueryClient } from '@tanstack/react-query';
import { BALL_TYPES, BALLS } from '@pokeranch/shared';
import { useState, type FormEvent } from 'react';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { sfx } from '../../audio/sfx';
import { useUi } from '../../stores/ui';

interface Redeemed {
  label: string;
  rewards: { pokedollars: number; baies: number; balls: Record<string, number> };
}

/** « Code cadeau » : the player types a code made by the admin and gets its rewards */
export function RedeemCode() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.post<Redeemed>('/api/codes/redeem', { code, idempotencyKey: newIdempotencyKey() });
      const parts: string[] = [];
      if (r.rewards.pokedollars) parts.push(`${r.rewards.pokedollars.toLocaleString('fr-FR')} ₽`);
      if (r.rewards.baies) parts.push(`${r.rewards.baies} Baies`);
      for (const b of BALL_TYPES)
        if (r.rewards.balls[b]) parts.push(`${r.rewards.balls[b]} ${BALLS[b].label}`);
      setMsg({ ok: true, text: `Code accepté ! Tu reçois : ${parts.join(', ')}.` });
      toast(`+ ${parts.join(', ')}`, 'success');
      sfx.fanfare();
      setCode('');
      void qc.invalidateQueries({ queryKey: ['player'] });
    } catch (x) {
      sfx.error();
      setMsg({ ok: false, text: x instanceof ApiError ? x.message : 'Erreur' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="settings-card email-auth" onSubmit={(e) => void submit(e)}>
      <h4>Code cadeau</h4>
      <input
        placeholder="Entre ton code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        maxLength={40}
        autoComplete="off"
        spellCheck={false}
      />
      {msg && <div className={msg.ok ? 'notice-ok' : 'error'}>{msg.text}</div>}
      <button className="btn btn-red" disabled={busy || !code.trim()}>
        Valider le code
      </button>
    </form>
  );
}
