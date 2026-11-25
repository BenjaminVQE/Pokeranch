import { AWAKENING, BATTLE, awakeningBadgeCheck } from '@pokeranch/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { useAwakeningTuning, usePve } from '../../api/hooks';
import type { Instance } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { confirmDialog } from '../../stores/confirm';
import { useUi } from '../../stores/ui';

const nf = (n: number) => n.toLocaleString('fr-FR');

/** The awakening rank: one diamond per rank, lit up to the Pokémon's rank */
export function AwakeningPips({ rank, size = 12 }: { rank: number; size?: number }) {
  return (
    <span
      className="awaken-pips"
      title={`Éveil : rang ${rank} sur ${AWAKENING.maxRank}`}
      aria-label={`Éveil rang ${rank}`}
    >
      {Array.from({ length: AWAKENING.maxRank }, (_, i) => (
        <i key={i} className={i < rank ? 'on' : ''} style={{ width: size, height: size }} />
      ))}
    </span>
  );
}

/**
 * Awakening of one Pokémon: the rank, the gauge that fills with the XP it earns once it is at the maximum level, and the
 * button to go up a rank when the gauge is full (it costs Baies). Only 6-star Pokémon can awaken.
 */
export function AwakeningRow({ inst, name }: { inst: Instance; name: string }) {
  const tuning = useAwakeningTuning();
  const pve = usePve().data;
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [busy, setBusy] = useState(false);
  if (inst.stars < tuning.minStars) return null;
  const rank = inst.awakening;
  const last = rank >= AWAKENING.maxRank;
  const need = tuning.xp[rank] ?? 0;
  const cost = tuning.baies[rank] ?? 0;
  const atMax = inst.level >= BATTLE.maxLevel;
  const full = atMax && !last && inst.xp >= need;
  // The Arenas: each rank also asks for badges (Hard, then Extreme)
  const badge = awakeningBadgeCheck(rank + 1, pve?.hard.badges ?? 0, pve?.extreme.badges ?? 0);
  const badgeOk = !pve || badge.ok;
  const pct = need > 0 ? Math.min(100, (inst.xp / need) * 100) : 0;

  const awaken = async () => {
    if (busy || !badgeOk) return;
    const ok = await confirmDialog(
      `Éveiller ${name} au rang ${rank + 1} ?\n\nÇa coûte ${nf(cost)} Baies et remet la jauge à zéro. Chaque rang multiplie toutes ses stats par ${Math.round((1 + tuning.bonusPerRank) * 100) / 100}.`,
      { title: 'Éveil', confirmLabel: 'Éveiller' },
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api.post('/api/collection/awaken', { instanceId: inst.id, idempotencyKey: newIdempotencyKey() });
      sfx.shiny();
      toast(`${name} s’éveille : rang ${rank + 1} !`, 'success');
      for (const k of ['collection', 'player', 'bag']) void qc.invalidateQueries({ queryKey: [k] });
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="awaken-row">
      <div className="awaken-head">
        <b>Éveil</b>
        <AwakeningPips rank={rank} />
        {last && <small>Rang maximum</small>}
      </div>
      {!last && (
        <>
          <div
            className={`awaken-gauge ${full ? 'full' : ''}`}
            role="progressbar"
            aria-valuenow={Math.round(pct)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div style={{ width: `${atMax ? pct : 0}%` }} />
            <span>{atMax ? `${nf(inst.xp)} / ${nf(need)} XP` : `Niveau ${BATTLE.maxLevel} requis`}</span>
          </div>
          {badge.need && (
            <small className={`awaken-badges ${badgeOk ? 'ok' : ''}`}>
              {badgeOk ? '✓' : '🔒'} Badges : {badge.need.label}
            </small>
          )}
          <button
            className="btn btn-gold small"
            disabled={busy || !full || !badgeOk}
            onClick={() => void awaken()}
          >
            {full && !badgeOk
              ? 'Badges manquants'
              : full
                ? `Éveiller · ${nf(cost)} Baies`
                : atMax
                  ? 'Jauge à remplir'
                  : 'Niveau 100 requis'}
          </button>
        </>
      )}
    </div>
  );
}
