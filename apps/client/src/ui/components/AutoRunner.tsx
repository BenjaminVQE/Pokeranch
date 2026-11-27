import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import type { BattleResponse } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { spriteUrl } from '../../lib/assets';
import { presenceLimits } from '../../lib/autoPresence';
import { setBgTimeout } from '../../lib/bgTimer';
import { useUi } from '../../stores/ui';

/**
 * The auto mode of the tall grass: one fight after the other, like by hand. It lives beside the pages, so that it goes on
 * while the player reads their Pokédex with the fight window put away, or is on another tab or window.
 */
export function AutoRunner() {
  const { autoFarm, battle, evolution, setBattle, stopAutoFarm, autoFarmAdd, autoPresenceAsk, toast } =
    useUi();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const fails = useRef(0);

  const fight = async (zoneId: string, zoneName: string) => {
    setBusy(true);
    try {
      const data = await api.post<BattleResponse>('/api/pve/grass', {
        zoneId,
        idempotencyKey: newIdempotencyKey(),
      });
      fails.current = 0;
      if (!useUi.getState().autoFarm) {
        // stopped while the fight was being asked for: no window pops up on the page the player went to
        for (const k of ['pve', 'player', 'collection', 'pokedex'])
          void qc.invalidateQueries({ queryKey: [k] });
        return;
      }
      // Warm the HTTP cache so the scene's own loader finds the sprites already downloaded
      for (const m of [...data.player, ...data.enemy]) new Image().src = spriteUrl(m.speciesId, !!m.shiny);
      setBattle({ data, intro: `Tu t’aventures dans : ${zoneName}…`, enemyName: '' });
    } catch (e) {
      // A passing problem (network hiccup, rate limit, server restart — frequent when the tab is in the background): wait a
      // little and try again, and only stop after several failures in a row
      const passing = !(e instanceof ApiError) || e.status === 429 || e.status >= 500;
      if (useUi.getState().autoFarm && passing && fails.current < 5) {
        fails.current += 1;
        await new Promise<void>((r) => setBgTimeout(r, 2000 * fails.current));
      } else {
        sfx.error();
        stopAutoFarm('Un combat n’a pas pu se lancer.');
        toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
      }
    } finally {
      setBusy(false);
    }
  };
  const fightRef = useRef(fight);
  fightRef.current = fight;

  useEffect(() => {
    // (paused while a presence check waits for its answer)
    if (!autoFarm || battle || busy || evolution || autoFarm.askedAt !== null) return;
    // (a worker timer: it keeps its pace when the player is on another tab)
    return setBgTimeout(() => {
      autoFarmAdd({ fights: 1 });
      void fightRef.current(autoFarm.zoneId, autoFarm.zoneName);
    }, 60);
  }, [autoFarm, battle, busy, evolution, autoFarmAdd]);

  // Presence check and session limit: the auto mode asks « still there? » now and then, and never runs more than a couple of
  // hours (timers of a worker: they keep their pace when the tab is hidden)
  const running = autoFarm !== null;
  const dueAt = autoFarm?.checkDueAt ?? 0;
  const askedAt = autoFarm?.askedAt ?? null;
  const startedAt = autoFarm?.startedAt ?? 0;
  useEffect(() => {
    if (!running) return;
    return setBgTimeout(
      () => stopAutoFarm('Durée maximale d’une session atteinte : relance-la quand tu veux.'),
      Math.max(0, startedAt + presenceLimits().maxMs - Date.now()),
    );
  }, [running, startedAt, stopAutoFarm]);
  useEffect(() => {
    if (!running || askedAt !== null) return;
    return setBgTimeout(() => autoPresenceAsk(), Math.max(0, dueAt - Date.now()));
  }, [running, askedAt, dueAt, autoPresenceAsk]);
  useEffect(() => {
    if (!running || askedAt === null) return;
    return setBgTimeout(
      () => stopAutoFarm('Pas de réponse au contrôle de présence : l’auto s’est arrêté.'),
      Math.max(0, askedAt + presenceLimits().answerMs - Date.now()),
    );
  }, [running, askedAt, stopAutoFarm]);
  return null;
}
