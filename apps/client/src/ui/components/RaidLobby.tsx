import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { useCollection } from '../../api/hooks';
import type { Instance, RaidState } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { useUi } from '../../stores/ui';
import { PokeSprite } from './common';
import { RankBadge } from './StarChip';
import { PokemonPicker } from './PokemonPicker';
import { RaidReplay } from './RaidReplay';

/** The state of the Raids, kept fresh while somebody is looking at a lobby */
export function useRaidState() {
  return useQuery({
    queryKey: ['raid'],
    queryFn: () => api.get<RaidState>('/api/raid/state'),
    refetchInterval: 2500,
  });
}

/**
 * Lobbies, party and fight of one Raid: the daily one (`crystalId` undefined) or the one of a World crystal.
 * Used by the Raid page and by the crystal's window on the World map.
 */
export function RaidLobby({
  data,
  crystalId,
  nightmare,
}: {
  data: RaidState;
  crystalId?: string;
  /** The Nightmare Raid's lobbies instead of the daily Raid's */
  nightmare?: boolean;
}) {
  const { data: collection } = useCollection();
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [playing, setPlaying] = useState<string | null>(null);
  const [picking, setPicking] = useState<
    null | { kind: 'create' } | { kind: 'join'; id: string } | { kind: 'pick' }
  >(null);
  const [busy, setBusy] = useState(false);
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get<{ user: { id: string } | null }>('/api/auth/me'),
  }).data?.user?.id;
  // A lobby of this Raid (a crystal's, the Nightmare's, or the daily one)
  const inScope = (x: { crystalId?: string; nightmare?: boolean }) =>
    crystalId ? x.crystalId === crystalId : !x.crystalId && !!x.nightmare === !!nightmare;

  // A fight just ended (the leader launched): everybody in the lobby sees it
  const result =
    data.result && !!data.result.crystal === !!crystalId && !!data.result.nightmare === !!nightmare
      ? data.result
      : null;
  useEffect(() => {
    if (result && playing !== result.id) setPlaying(result.id);
  }, [result, playing]);

  const call = async (path: string, body: object = {}) => {
    if (busy) return;
    setBusy(true);
    try {
      await api.post(path, body);
      await qc.invalidateQueries({ queryKey: ['raid'] });
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
    } finally {
      setBusy(false);
    }
  };
  const onPick = (m: Instance) => {
    const p = picking;
    setPicking(null);
    if (!p) return;
    if (p.kind === 'create')
      void call('/api/raid/lobby/create', {
        instanceId: m.id,
        crystalId,
        ...(nightmare ? { nightmare: true } : {}),
      });
    else if (p.kind === 'join') void call('/api/raid/lobby/join', { lobbyId: p.id, instanceId: m.id });
    else void call('/api/raid/lobby/pick', { instanceId: m.id });
  };

  const lobby = data.lobby && inScope(data.lobby) ? data.lobby : null;
  const elsewhere = data.lobby && !lobby;
  const isLeader = !!lobby && lobby.leader === me;
  const ready = !!lobby?.members.find((m) => m.userId === me)?.ready;
  const waiting = lobby?.members.filter((m) => m.userId !== lobby.leader && !m.ready) ?? [];
  const crystal = crystalId ? data.crystals.find((c) => c.id === crystalId) : null;
  // A crystal's Raid is fought with a Pokémon of an army that stands at the crystal
  const here = crystal?.mons ?? [];
  // The daily Raid stays open without an attempt left: the player comes to help, without reward nor ranking
  const canCreate = crystalId ? !!crystal && !crystal.done && here.length > 0 : true;
  const helping = !crystalId && (nightmare ? data.nightmare.attemptsLeft : data.attemptsLeft) === 0;
  // A crystal's Raid only offers the Pokémon standing at the crystal
  const hidden = crystalId ? (collection ?? []).filter((m) => !here.includes(m.id)).map((m) => m.id) : [];
  const open = data.open.filter(inScope);

  return (
    <>
      {elsewhere ? (
        <section className="raid-lobby">
          <p className="hint">
            Tu es déjà dans un autre salon de Raid (
            {data.lobby!.crystalId
              ? 'faille du Monde'
              : data.lobby!.nightmare
                ? 'Raid Cauchemar'
                : 'Raid du jour'}
            ).
          </p>
          <button
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => void call('/api/raid/lobby/leave')}
          >
            Quitter ce salon
          </button>
        </section>
      ) : lobby ? (
        <section className="raid-lobby">
          <h3>
            Ton salon ({lobby.members.length}/{data.partySize})
          </h3>
          <div className="raid-slots">
            {Array.from({ length: data.partySize }, (_, i) => {
              const m = lobby.members[i];
              return (
                <div key={i} className={`raid-slot ${m ? '' : 'empty'} ${m?.ready ? 'ready' : ''}`}>
                  {m ? (
                    <>
                      <PokeSprite id={m.speciesId} shiny={m.shiny} size={72} />
                      <b>
                        {m.pseudo} {m.userId === lobby.leader && '👑'}
                      </b>
                      <small>Niv. {m.level}</small>
                      <RankBadge stars={m.stars} awakening={m.awakening} />
                      {m.helper && (
                        <span
                          className="raid-helper"
                          title="Plus de tentative : aide sans récompense ni classement"
                        >
                          🤝 Soutien
                        </span>
                      )}
                      {m.userId !== lobby.leader && (
                        <span className={`raid-ready ${m.ready ? 'on' : ''}`}>
                          {m.ready ? '✔ Prêt' : 'Pas prêt'}
                        </span>
                      )}
                      {m.userId === me && (
                        <button className="btn btn-ghost small" onClick={() => setPicking({ kind: 'pick' })}>
                          Changer
                        </button>
                      )}
                      {isLeader && m.userId !== me && (
                        <button
                          className="btn btn-ghost small"
                          disabled={busy}
                          onClick={() => void call('/api/raid/lobby/kick', { userId: m.userId })}
                        >
                          Expulser
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="empty-slot">En attente…</span>
                  )}
                </div>
              );
            })}
          </div>
          {lobby.members.some((m) => m.helper) && !lobby.crystalId && (
            <p className="hint">
              🤝 Les joueurs en soutien n’ont plus de tentative : ils combattent pour aider, sans récompense
              ni classement. Il faut au moins un joueur qui en a encore une pour lancer.
            </p>
          )}
          <div className="raid-actions">
            {isLeader ? (
              <>
                <button
                  className="btn btn-red big"
                  disabled={busy || waiting.length > 0}
                  onClick={() => void call('/api/raid/lobby/launch')}
                >
                  Entrer dans la faille ({lobby.members.length} joueur{lobby.members.length > 1 ? 's' : ''})
                </button>
                {waiting.length > 0 && (
                  <span className="hint">En attente de : {waiting.map((m) => m.pseudo).join(', ')}</span>
                )}
              </>
            ) : (
              <>
                <button
                  className={`btn big ${ready ? 'btn-ghost' : 'btn-red'}`}
                  disabled={busy}
                  onClick={() => void call('/api/raid/lobby/ready', { ready: !ready })}
                >
                  {ready ? 'Je ne suis plus prêt' : 'Je suis prêt !'}
                </button>
                <span className="hint">
                  {ready
                    ? 'Le chef du salon lancera le combat.'
                    : 'Le combat ne peut pas partir tant que tu n’es pas prêt.'}
                </span>
              </>
            )}
            <button
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => void call('/api/raid/lobby/leave')}
            >
              Quitter le salon
            </button>
          </div>
        </section>
      ) : (
        <section className="raid-lobby">
          <h3>Salons ouverts</h3>
          {helping && (
            <p className="hint raid-helping">
              🤝 Plus de tentative aujourd’hui, mais tu peux encore aider : rejoins un groupe en{' '}
              <b>soutien</b>. Ton Pokémon combat avec eux, sans récompense ni classement pour toi, et sans
              utiliser de tentative.
            </p>
          )}
          {crystal?.done && <p className="hint">Tu as déjà affronté cette faille.</p>}
          {crystal && !crystal.done && here.length === 0 && (
            <p className="hint">
              Aucune de tes armées n’est arrivée à la faille : envoie-en une depuis la carte (clic sur la
              faille, « Envoyer une armée »), puis reviens choisir un de ses Pokémon.
            </p>
          )}
          <button
            className="btn btn-red"
            disabled={busy || !canCreate}
            onClick={() => setPicking({ kind: 'create' })}
          >
            {helping ? 'Créer un salon (soutien)' : 'Créer un salon'}
          </button>
          {open.length === 0 && <p className="hint">Aucun salon pour l’instant : crée le tien !</p>}
          {open.map((l) => (
            <div key={l.id} className="raid-open">
              <span>
                <b>{l.members.find((m) => m.userId === l.leader)?.pseudo ?? '?'}</b> · {l.members.length}/
                {data.partySize}
              </span>
              <span className="raid-open-mons">
                {l.members.map((m) => (
                  <PokeSprite key={m.userId} id={m.speciesId} shiny={m.shiny} size={36} />
                ))}
              </span>
              <button
                className="btn btn-blue small"
                disabled={busy || !canCreate}
                onClick={() => setPicking({ kind: 'join', id: l.id })}
              >
                {helping ? 'Aider (soutien)' : 'Rejoindre'}
              </button>
            </div>
          ))}
        </section>
      )}

      {picking && (
        <PokemonPicker
          title={
            nightmare
              ? `Quel Pokémon affronte le Cauchemar ? (éveil ${data.nightmare.recommendedAwakening}+ conseillé)`
              : 'Quel Pokémon emmènes-tu dans la faille ?'
          }
          unique={false}
          exclude={hidden}
          onPick={onPick}
          onClose={() => setPicking(null)}
        />
      )}
      {result && playing === result.id && (
        <RaidReplay
          r={result}
          me={me}
          onClose={async () => {
            await api.post('/api/raid/result/ack').catch(() => undefined);
            setPlaying(null);
            for (const k of ['raid', 'player', 'collection']) void qc.invalidateQueries({ queryKey: [k] });
          }}
        />
      )}
    </>
  );
}
