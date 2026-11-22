import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BALLS, FORM_ITEM_BY_SLUG, getSpecies, type BallType } from '@pokeranch/shared';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../api/client';
import type { Instance, RaidMember, RaidResultView, RaidState } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { PhaserOverlay } from '../../game/PhaserOverlay';
import { RaidScene } from '../../game/RaidScene';
import { artworkUrl } from '../../lib/assets';
import { useUi } from '../../stores/ui';
import { ItemIcon, PokeSprite, Stars } from '../components/common';
import { RaidDen } from '../components/RaidDen';
import { PokemonPicker } from '../components/PokemonPicker';

export function RaidPage() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [playing, setPlaying] = useState<string | null>(null);
  const [picking, setPicking] = useState<
    null | { kind: 'create'; crystalId?: string } | { kind: 'join'; id: string } | { kind: 'pick' }
  >(null);
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({
    queryKey: ['raid'],
    queryFn: () => api.get<RaidState>('/api/raid/state'),
    // The lobby changes as players come and go
    refetchInterval: () => (playing ? false : 2500),
  });
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get<{ user: { id: string } | null }>('/api/auth/me'),
  }).data?.user?.id;

  // A fight just ended (the leader launched): everybody in the lobby sees it
  useEffect(() => {
    if (data?.result && playing !== data.result.id) setPlaying(data.result.id);
  }, [data?.result, playing]);

  if (!data) return <p className="hint">Chargement…</p>;
  const boss = getSpecies(data.boss.speciesId);
  const refresh = () => qc.invalidateQueries({ queryKey: ['raid'] });
  const call = async (path: string, body: object = {}) => {
    if (busy) return;
    setBusy(true);
    try {
      await api.post(path, body);
      await refresh();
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
      void call('/api/raid/lobby/create', { instanceId: m.id, crystalId: p.crystalId });
    else if (p.kind === 'join') void call('/api/raid/lobby/join', { lobbyId: p.id, instanceId: m.id });
    else void call('/api/raid/lobby/pick', { instanceId: m.id });
  };
  const lobby = data.lobby;
  const isLeader = !!lobby && lobby.leader === me;

  return (
    <div className="raid-page">
      <section className="raid-hero">
        <div className="raid-rift" aria-hidden />
        <img className="raid-boss dynamax" src={artworkUrl(boss.id)} alt={boss.name} />
        <div className="raid-info">
          <h2>
            <RaidDen size={36} /> Raid Dynamax · {boss.name}
          </h2>
          <p>
            Un Pokémon Dynamax géant surgit d’une faille. Il a énormément de PV et frappe une fois par tour :
            à {data.partySize} dresseurs (un Pokémon chacun), infligez-lui un maximum de dégâts en{' '}
            {data.turns} tours ! Plus le score d’équipe est haut, meilleures sont les récompenses.
          </p>
          <div className="raid-stats">
            <span>
              Tentatives : <b>{data.attemptsLeft}</b> / {data.attemptsPerDay}
            </span>
            <span>
              Meilleur du jour : <b>{data.bestDamage.toLocaleString('fr-FR')}</b>
              {data.rank ? ` (n°${data.rank})` : ''}
            </span>
            <span>
              Record : <b>{data.recordDamage.toLocaleString('fr-FR')}</b>
            </span>
          </div>
        </div>
      </section>

      {lobby ? (
        <section className="raid-lobby">
          <h3>
            {lobby.crystalId ? '💎 Faille du Monde · ' : ''}Ton salon ({lobby.members.length}/{data.partySize}
            )
          </h3>
          <div className="raid-slots">
            {Array.from({ length: data.partySize }, (_, i) => {
              const m = lobby.members[i];
              return (
                <div key={i} className={`raid-slot ${m ? '' : 'empty'}`}>
                  {m ? (
                    <>
                      <PokeSprite id={m.speciesId} shiny={m.shiny} size={72} />
                      <b>
                        {m.pseudo} {m.userId === lobby.leader && '👑'}
                      </b>
                      <small>Niv. {m.level}</small>
                      <Stars n={m.stars} />
                      {m.userId === me && (
                        <button className="btn btn-ghost small" onClick={() => setPicking({ kind: 'pick' })}>
                          Changer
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
          <div className="raid-actions">
            {isLeader ? (
              <button
                className="btn btn-red big"
                disabled={busy}
                onClick={() => void call('/api/raid/lobby/launch')}
              >
                Entrer dans la faille ({lobby.members.length} joueur{lobby.members.length > 1 ? 's' : ''})
              </button>
            ) : (
              <span className="hint">Le chef du salon lancera le combat.</span>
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
          {data.attemptsLeft === 0 && (
            <p className="hint">Plus de tentative aujourd’hui : la faille se rouvre demain.</p>
          )}
          <button
            className="btn btn-red"
            disabled={busy || !data.attemptsLeft}
            onClick={() => setPicking({ kind: 'create' })}
          >
            Créer un salon
          </button>
          {data.open.length === 0 && <p className="hint">Aucun salon pour l’instant : crée le tien !</p>}
          {data.open.map((l) => (
            <div key={l.id} className="raid-open">
              <span>
                {l.crystalId ? '💎 ' : ''}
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
                disabled={busy || (!l.crystalId && !data.attemptsLeft)}
                onClick={() => setPicking({ kind: 'join', id: l.id })}
              >
                Rejoindre
              </button>
            </div>
          ))}
        </section>
      )}

      {!lobby && data.crystals.length > 0 && (
        <section className="raid-lobby">
          <h3>Failles du Monde</h3>
          <p className="hint">Un Raid en plus, sans utiliser tes tentatives du jour : une fois par faille.</p>
          {data.crystals.map((c) => (
            <div key={c.id} className="raid-open">
              <span>
                <b>💎 {getSpecies(c.speciesId).name}</b> · se referme à{' '}
                {new Date(c.endsAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </span>
              <PokeSprite id={c.speciesId} size={36} />
              <button
                className="btn btn-red small"
                disabled={busy || c.done}
                onClick={() => setPicking({ kind: 'create', crystalId: c.id })}
              >
                {c.done ? 'Déjà fait' : 'Créer un salon'}
              </button>
            </div>
          ))}
        </section>
      )}

      <section className="raid-tiers">
        <h3>Paliers de score</h3>
        {data.tiers.map((t) => (
          <div key={t.label} className="raid-tier">
            <b>{t.label}</b>
            <span>≥ {Math.round((t.pct / 100) * data.bossHp).toLocaleString('fr-FR')} dégâts</span>
            <span className="pokedollars">{t.pokedollars.toLocaleString('fr-FR')} ₽</span>
            <span>
              {(Object.entries(t.balls) as [BallType, number][]).map(([b, q]) => (
                <span key={b} className="loot-ball">
                  +{q} <ItemIcon slug={BALLS[b].itemSlug} size={22} />
                </span>
              ))}
            </span>
            <span className="raid-chance">
              {t.drop ? `Objet rare : ${(t.drop * 100).toFixed(1)} %` : '—'}
            </span>
          </div>
        ))}
        <p className="hint">
          Chaque joueur du groupe reçoit la récompense du palier atteint. Les Plaques, Orbes et Méga-Gemmes
          (formes spéciales) ne se trouvent que dans les Raids, et très rarement. Garantie : après{' '}
          {data.pityMax} tentatives avec une chance d’objet sans en trouver, la suivante en donne un (compteur
          : {data.pity}/{data.pityMax}).
        </p>
      </section>

      <section className="raid-board">
        <h3>Classement du jour</h3>
        {data.board.length === 0 && <p className="hint">Personne n’a encore frappé aujourd’hui.</p>}
        {data.board.map((b) => (
          <div key={b.rank} className={`raid-row ${b.me ? 'me' : ''}`}>
            <span>#{b.rank}</span>
            <b>{b.players.join(' · ')}</b>
            <span>{b.damage.toLocaleString('fr-FR')}</span>
          </div>
        ))}
      </section>

      {picking && (
        <PokemonPicker
          title="Quel Pokémon emmènes-tu dans la faille ?"
          unique={false}
          onPick={onPick}
          onClose={() => setPicking(null)}
        />
      )}
      {data.result && playing === data.result.id && (
        <RaidReplay
          r={data.result}
          me={me}
          onClose={async () => {
            await api.post('/api/raid/result/ack').catch(() => undefined);
            setPlaying(null);
            for (const k of ['raid', 'player', 'collection']) void qc.invalidateQueries({ queryKey: [k] });
          }}
        />
      )}
    </div>
  );
}

// ---- Entrance + replay ------------------------------------------------------------------------------------------------

const ENTRANCE_MS = 2500;

function RaidReplay({ r, me, onClose }: { r: RaidResultView; me?: string; onClose: () => void }) {
  const [phase, setPhase] = useState<'entrance' | 'battle' | 'summary'>('entrance');
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef({ value: 1 });

  useEffect(() => {
    if (phase !== 'entrance') return;
    sfx.reveal(4);
    const id = setTimeout(() => setPhase('battle'), ENTRANCE_MS);
    return () => clearTimeout(id);
  }, [phase]);

  if (phase === 'entrance')
    return (
      <div className="raid-entrance" role="status">
        <div className="raid-ring-halo" />
        <div className="raid-ring" />
        <p className="raid-warn">Une faille s’ouvre…</p>
      </div>
    );

  return (
    <div className="overlay battle-overlay">
      {phase === 'battle' && <div className="raid-whitefade" />}
      <div className="battle-window">
        {phase === 'battle' ? (
          <>
            <PhaserOverlay
              scene={RaidScene}
              data={{ r, speed: speedRef.current, onDone: () => setPhase('summary') }}
            />
            <div className="battle-controls">
              {[1, 2, 4].map((s) => (
                <button
                  key={s}
                  className={`btn btn-ghost small ${speed === s ? 'active' : ''}`}
                  onClick={() => {
                    speedRef.current.value = s;
                    setSpeed(s);
                  }}
                >
                  ×{s}
                </button>
              ))}
              <button className="btn btn-ghost small" onClick={() => setPhase('summary')}>
                Passer
              </button>
            </div>
          </>
        ) : (
          <RaidSummary r={r} me={me} onClose={onClose} />
        )}
      </div>
    </div>
  );
}

function RaidSummary({ r, me, onClose }: { r: RaidResultView; me?: string; onClose: () => void }) {
  const mine = r.me;
  const balls = Object.entries(r.balls).filter(([, q]) => q) as [BallType, number][];
  useEffect(() => {
    [0, 4, 7, 12].forEach((s, i) => setTimeout(() => sfx.coin(s), 200 + i * 110));
    if (mine.formItem) setTimeout(() => sfx.reveal(5), 900);
  }, [mine.formItem]);
  return (
    <>
      <div className="battle-result raid-result">
        <h2 className="win">{r.tierLabel.toUpperCase()} !</h2>
        <div className="raid-dmg">
          <b>{r.result.damage.toLocaleString('fr-FR')}</b> dégâts d’équipe <em>({r.pct} % de la Chimère)</em>
        </div>
        {mine.record && <div className="badge-won">🏆 Nouveau record personnel !</div>}
        <div className="raid-contrib">
          {r.members.map((m, k) => (
            <div key={m.userId} className={m.userId === me ? 'me' : ''}>
              <PokeSprite id={m.speciesId} shiny={m.shiny} size={48} />
              <small>{m.pseudo}</small>
              <b>{r.result.byMember[k]!.toLocaleString('fr-FR')}</b>
            </div>
          ))}
        </div>
        <div className="loot">
          <span className="pokedollars">+{r.pokedollars.toLocaleString('fr-FR')} ₽</span>
          {balls.map(([b, q]) => (
            <span key={b} className="loot-ball">
              +{q} <ItemIcon slug={BALLS[b].itemSlug} size={28} />
            </span>
          ))}
        </div>
        {mine.formItem && (
          <div className="raid-drop">
            <ItemIcon slug={mine.formItem} size={48} />
            <span>
              Objet rare trouvé : <b>{FORM_ITEM_BY_SLUG[mine.formItem]?.name ?? mine.formItem}</b> !
            </span>
          </div>
        )}
        <p className="hint">
          {mine.attemptsLeft > 0
            ? `Il te reste ${mine.attemptsLeft} tentative(s) aujourd’hui.`
            : 'Plus de tentative aujourd’hui : la faille se rouvre demain.'}
        </p>
        <button className="btn btn-red big" onClick={onClose}>
          Continuer
        </button>
      </div>
    </>
  );
}

export type { RaidMember };
