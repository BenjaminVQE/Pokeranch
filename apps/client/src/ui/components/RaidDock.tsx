import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '../../api/client';
import { useMe, useRaidDock } from '../../api/hooks';
import { sfx } from '../../audio/sfx';
import { useUi } from '../../stores/ui';
import { PokeSprite } from './common';

const KEY = 'pokeranch.raidDock.min';
const read = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

/**
 * A small window at the bottom right, on every page, while the player is in a Raid group (or a fight they were in is
 * over): the team at a glance, and a way back to it.
 */
export function RaidDock() {
  const qc = useQueryClient();
  const { tab, setTab, setCrystalToOpen, toast, autoFarm } = useUi();
  const me = useMe().data?.user;
  const [min, setMin] = useState(read);
  const { data } = useRaidDock(!!me);
  // (out of the way during the auto mode: Raids are out of reach then)
  if (autoFarm || !me || !data || (!data.lobby && !data.result)) return null;
  // The Raid page (and a crystal's window) already show the group in full
  if (tab === 'raid' && !data.lobby?.crystalId && !data.result?.crystal) return null;

  const crystal = data.lobby?.crystalId ? true : !!data.result?.crystal;
  const open = () => {
    sfx.click();
    if (crystal) {
      setTab('world');
      if (data.lobby?.crystalId) setCrystalToOpen(data.lobby.crystalId);
    } else setTab('raid');
  };
  const leave = async () => {
    try {
      await api.post('/api/raid/lobby/leave');
      await qc.invalidateQueries({ queryKey: ['raid-dock'] });
      await qc.invalidateQueries({ queryKey: ['raid'] });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
    }
  };
  const mine = data.lobby?.members.find((m) => m.userId === me.id);
  const setReady = async (ready: boolean) => {
    try {
      await api.post('/api/raid/lobby/ready', { ready });
      await qc.invalidateQueries({ queryKey: ['raid-dock'] });
      await qc.invalidateQueries({ queryKey: ['raid'] });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
    }
  };
  const toggle = () => {
    const next = !min;
    setMin(next);
    try {
      localStorage.setItem(KEY, next ? '1' : '0');
    } catch {
      /* private window */
    }
  };

  return (
    <aside className={`raid-dock ${min ? 'min' : ''}`} aria-label="Groupe de Raid">
      <button className="rd-head" onClick={toggle} aria-expanded={!min}>
        <span className="rd-title">
          {data.result
            ? '⚔ Raid terminé !'
            : `${crystal ? '💎' : data.lobby?.nightmare ? '😈' : '🌀'} Groupe de Raid`}
        </span>
        {data.lobby && (
          <small>
            {data.lobby.members.length}/{data.partySize}
          </small>
        )}
        <span className="rd-chevron" aria-hidden>
          {min ? '▴' : '▾'}
        </span>
      </button>
      {!min && (
        <div className="rd-body">
          {data.result ? (
            <p>Le combat a eu lieu : va voir le résultat et tes gains.</p>
          ) : (
            <div className="rd-team">
              {data.lobby!.members.map((m) => (
                <div key={m.userId} className={m.userId === me.id ? 'me' : ''} title={m.pseudo}>
                  <PokeSprite id={m.speciesId} shiny={m.shiny} size={40} />
                  <small>
                    {m.userId === data.lobby!.leader ? '👑 ' : m.ready ? '✔ ' : ''}
                    {m.pseudo}
                  </small>
                </div>
              ))}
              {Array.from({ length: data.partySize - data.lobby!.members.length }, (_, i) => (
                <div key={`empty-${i}`} className="empty">
                  <span>…</span>
                </div>
              ))}
            </div>
          )}
          <div className="rd-actions">
            {mine && !data.result && data.lobby!.leader !== me.id && (
              <button
                className={`btn small ${mine.ready ? 'btn-ghost' : 'btn-blue'}`}
                onClick={() => void setReady(!mine.ready)}
              >
                {mine.ready ? 'Plus prêt' : 'Prêt !'}
              </button>
            )}
            <button className="btn btn-red small" onClick={open}>
              {data.result ? 'Voir le résultat' : 'Ouvrir le groupe'}
            </button>
            {data.lobby && !data.result && (
              <button className="btn btn-ghost small" onClick={() => void leave()}>
                Quitter
              </button>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
