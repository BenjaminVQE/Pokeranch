import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PVP,
  SUPPORTS,
  arenaSupportsOf,
  arenaTalent,
  arenaTeamProblem,
  getSpecies,
  hasArenaTalent,
  type ArenaTeamKind,
  type SupportId,
} from '@pokeranch/shared';
import { useEffect, useState } from 'react';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { useCollection } from '../../api/hooks';
import type { ArenaState, ArenaTeam, BattleResponse } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { spriteUrl } from '../../lib/assets';
import { STATUS_LABEL, statusIconUrl, type StatusIconId } from '../../lib/statusIcons';
import { useUi } from '../../stores/ui';
import { PokeSprite, TypeDots } from '../components/common';
import { PokemonPicker } from '../components/PokemonPicker';

type Slot = { instanceId: string; speciesId: number; shiny: boolean; support: SupportId | null };
type Partner = { instanceId: string; speciesId: number; shiny: boolean } | null;

const nf = (n: number) => n.toLocaleString('fr-FR');

/** Like the World, the Arena opens once every normal Arena is beaten: until then, show how far along the player is */
export function ArenaPage() {
  const setTab = useUi((s) => s.setTab);
  const { data: access } = useQuery({
    queryKey: ['world-access'],
    queryFn: () => api.get<{ unlocked: boolean; badges: number; required: number }>('/api/world/access'),
    refetchOnMount: 'always',
  });
  if (!access) return <div className="loading">Chargement…</div>;
  if (access.unlocked) return <ArenaGate />;
  return (
    <section className="wp-locked">
      <div className="wp-lock-icon">🔒</div>
      <h2>L’Arène PvP n’est pas encore ouverte</h2>
      <p>
        Bats <b>toutes les arènes</b> de toutes les régions pour défier les autres joueurs.
      </p>
      <div
        className="wp-lock-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={access.required}
        aria-valuenow={access.badges}
      >
        <span style={{ width: `${Math.min(100, (access.badges / access.required) * 100)}%` }} />
      </div>
      <small>
        {Math.min(access.badges, access.required)} / {access.required} arènes
      </small>
      <button className="btn btn-blue" onClick={() => setTab('gyms')}>
        Aller aux arènes
      </button>
    </section>
  );
}

function ArenaGate() {
  const { data } = useQuery({ queryKey: ['arena'], queryFn: () => api.get<ArenaState>('/api/arena') });
  if (!data) return <div className="loading">Chargement…</div>;
  return <Arena data={data} />;
}

const TEAM_LABEL: Record<ArenaTeamKind, { tab: string; hint: string }> = {
  attack: { tab: '⚔ Attaque', hint: 'L’équipe avec laquelle tu défies les autres joueurs.' },
  defense: {
    tab: '🛡 Défense',
    hint: 'L’équipe que les autres joueurs affrontent, même quand tu n’es pas connecté.',
  },
};

/** The status a technique gives, if any */
const statusOf = (id: SupportId): StatusIconId | null =>
  SUPPORTS[id].status ?? (SUPPORTS[id].sleep ? 'sleep' : null);

/** One of the two teams: its draft, saved with its own button */
function TeamEditor({
  kind,
  saved,
  other,
  onDirty,
}: {
  kind: ArenaTeamKind;
  saved: ArenaTeam;
  /** The other team, as saved (it can be copied) */
  other: ArenaTeam;
  onDirty: (dirty: boolean) => void;
}) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data: collection } = useCollection();
  const [team, setTeam] = useState<Slot[]>(saved.team);
  const [partner, setPartner] = useState<Partner>(saved.partner);
  const [picking, setPicking] = useState<number | 'partner' | null>(null);
  const [busy, setBusy] = useState(false);
  // What the server holds replaces the draft only when it changes (a refresh must not undo what is being composed)
  const version = JSON.stringify([saved.team, saved.partner]);
  useEffect(() => {
    setTeam(saved.team);
    setPartner(saved.partner);
  }, [version]);

  const dirty =
    JSON.stringify([team.map((m) => [m.instanceId, m.support]), partner?.instanceId ?? null]) !==
    JSON.stringify([saved.team.map((m) => [m.instanceId, m.support]), saved.partner?.instanceId ?? null]);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const problem = arenaTeamProblem(team);

  const save = async () => {
    setBusy(true);
    try {
      await api.post('/api/arena/team', {
        kind,
        team: team.map((m) => ({ instanceId: m.instanceId, support: m.support })),
        partnerInstanceId: partner?.instanceId ?? null,
      });
      sfx.coin(4);
      toast(`Équipe ${kind === 'attack' ? 'd’attaque' : 'de défense'} enregistrée.`, 'success');
      await qc.invalidateQueries({ queryKey: ['arena'] });
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
    } finally {
      setBusy(false);
    }
  };
  const move = (i: number, by: number) => {
    const next = [...team];
    const [m] = next.splice(i, 1);
    next.splice(i + by, 0, m!);
    setTeam(next);
  };
  // The talents that only bring money or XP are of no use in a fight
  const useless = (collection ?? []).filter((m) => !hasArenaTalent(m.speciesId)).map((m) => m.id);
  const talent = partner ? arenaTalent(partner.speciesId) : null;

  return (
    <>
      <p className="hint">{TEAM_LABEL[kind].hint}</p>
      {team.length === 0 && other.ready && (
        <button
          className="btn btn-ghost small arena-copy"
          onClick={() => {
            setTeam(other.team);
            setPartner(other.partner);
          }}
        >
          Copier l’équipe {kind === 'attack' ? 'de défense' : 'd’attaque'}
        </button>
      )}
      <div className="arena-team">
        {Array.from({ length: PVP.teamSize }, (_, i) => {
          const m = team[i];
          if (!m)
            return (
              <button key={i} className="arena-slot empty" onClick={() => setPicking(i)}>
                + Pokémon
              </button>
            );
          const s = getSpecies(m.speciesId);
          return (
            <div key={m.instanceId} className="arena-slot">
              <small className="arena-order">N° {i + 1}</small>
              <button className="arena-mon" title="Changer" onClick={() => setPicking(i)}>
                <PokeSprite id={m.speciesId} shiny={m.shiny} size={72} />
                <b>{s.name}</b>
              </button>
              <TypeDots types={s.types} />
              <select
                className="light-input"
                value={m.support ?? ''}
                onChange={(e) => {
                  const support = (e.target.value || null) as SupportId | null;
                  setTeam(team.map((x, k) => (k === i ? { ...x, support } : x)));
                }}
              >
                <option value="">Aucune technique</option>
                {arenaSupportsOf(m.speciesId).map((id) => {
                  const by = team.find(
                    (x, k) => k !== i && x.support && SUPPORTS[x.support].family === SUPPORTS[id].family,
                  );
                  return (
                    <option key={id} value={id} disabled={!!by}>
                      {SUPPORTS[id].name}
                      {by ? ` (déjà prise par ${getSpecies(by.speciesId).name})` : ''}
                    </option>
                  );
                })}
              </select>
              {m.support && statusOf(m.support) && (
                <span className="arena-status">
                  <img src={statusIconUrl(statusOf(m.support)!)} alt="" width={34} height={34} />
                  {STATUS_LABEL[statusOf(m.support)!]}
                </span>
              )}
              <small className="arena-desc">
                {m.support ? SUPPORTS[m.support].description : 'Il attaque à chaque tour'}
              </small>
              <div className="arena-moves">
                <button className="btn btn-ghost small" disabled={i === 0} onClick={() => move(i, -1)}>
                  ◀
                </button>
                <button
                  className="btn btn-ghost small"
                  disabled={i === team.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ▶
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="arena-partner">
        {partner && talent ? (
          <>
            <PokeSprite id={partner.speciesId} shiny={partner.shiny} size={56} />
            <div>
              <b>
                Partenaire : {getSpecies(partner.speciesId).name} ·{' '}
                <span className="talent-name">{talent.name}</span>
              </b>
              <p>{talent.description}</p>
            </div>
          </>
        ) : (
          <p>Choisis un partenaire : son talent renforce toute l’équipe (à sa puissance de base).</p>
        )}
        <button className="btn btn-blue small" onClick={() => setPicking('partner')}>
          {partner ? 'Changer' : 'Choisir'}
        </button>
      </div>
      {team.length === PVP.teamSize && problem && <p className="arena-problem">{problem}</p>}
      <button className="btn btn-red" disabled={busy || !dirty || !!problem} onClick={() => void save()}>
        Enregistrer l’équipe {kind === 'attack' ? 'd’attaque' : 'de défense'}
      </button>
      {typeof picking === 'number' && (
        <PokemonPicker
          title="Pokémon de ton équipe d’arène"
          flat
          exclude={team.filter((_, k) => k !== picking).map((m) => m.instanceId)}
          onClose={() => setPicking(null)}
          onPick={(m) => {
            const next = [...team];
            const slot = { instanceId: m.id, speciesId: m.speciesId, shiny: m.isShiny };
            // (a technique stays only if the new Pokémon knows it too)
            const kept = next[picking]?.support;
            if (picking < next.length)
              next[picking] = {
                ...slot,
                support: kept && arenaSupportsOf(m.speciesId).includes(kept) ? kept : null,
              };
            else next.push({ ...slot, support: null });
            setTeam(next);
            setPicking(null);
          }}
        />
      )}
      {picking === 'partner' && (
        <PokemonPicker
          title="Partenaire d’arène"
          talents
          flat
          exclude={useless}
          onClose={() => setPicking(null)}
          onPick={(m) => {
            setPartner({ instanceId: m.id, speciesId: m.speciesId, shiny: m.isShiny });
            setPicking(null);
          }}
        />
      )}
    </>
  );
}

function Arena({ data }: { data: ArenaState }) {
  const qc = useQueryClient();
  const { toast, setBattle, battle, setProfile } = useUi();
  const [tab, setTab] = useState<ArenaTeamKind>('attack');
  const [attackDirty, setAttackDirty] = useState(false);
  const [, setDefenseDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const ready = data.attack.ready && data.defense.ready;
  const fight = async (opponent: ArenaState['opponents'][number]) => {
    setBusy(true);
    try {
      const res = await api.post<BattleResponse>('/api/arena/attack', {
        opponentId: opponent.userId,
        idempotencyKey: newIdempotencyKey(),
      });
      for (const m of [...res.player, ...res.enemy]) new Image().src = spriteUrl(m.speciesId, !!m.shiny);
      setBattle({ data: res, intro: `Tu défies ${opponent.pseudo} !`, enemyName: opponent.pseudo });
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
      await qc.invalidateQueries({ queryKey: ['arena'] });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page arena-page">
      <h2 className="arena-title">
        <img src="/assets/ui/arena.png" alt="" width={44} height={44} draggable={false} />
        Arène PvP
      </h2>
      <p className="hint">
        Tout le monde au niveau {PVP.level}, sans étoiles ni éveil, avec les stats de base de l’espèce.{' '}
        {PVP.maxLegendary} Légendaire ou Fabuleux au maximum. Une équipe pour attaquer, une pour te défendre.
      </p>
      <div className="arena-score">
        <span>
          <b>{nf(data.points)}</b> points cette semaine
        </span>
        <span>
          {data.wins} victoire{data.wins > 1 ? 's' : ''} · {data.losses} défaite{data.losses > 1 ? 's' : ''}
        </span>
        <span>
          <b>{data.attacksLeft}</b>/{PVP.attacksPerDay} attaques aujourd’hui
        </span>
      </div>

      <section className="arena-box">
        <h3>Mes équipes</h3>
        <div className="arena-tabs">
          {(['attack', 'defense'] as const).map((k) => (
            <button
              key={k}
              className={`btn btn-ghost small ${tab === k ? 'active' : ''}`}
              onClick={() => setTab(k)}
            >
              {TEAM_LABEL[k].tab}
              {!data[k].ready && ' (à composer)'}
            </button>
          ))}
        </div>
        {/* both stay mounted: switching tabs loses nothing of a draft */}
        <div hidden={tab !== 'attack'}>
          <TeamEditor kind="attack" saved={data.attack} other={data.defense} onDirty={setAttackDirty} />
        </div>
        <div hidden={tab !== 'defense'}>
          <TeamEditor kind="defense" saved={data.defense} other={data.attack} onDirty={setDefenseDirty} />
        </div>
      </section>

      <section className="arena-box">
        <h3>Adversaires</h3>
        {!ready && <p className="hint">Enregistre tes deux équipes pour pouvoir attaquer.</p>}
        {data.opponents.length === 0 && (
          <p className="hint">
            Personne à affronter pour l’instant : les équipes des autres joueurs apparaîtront ici.
          </p>
        )}
        {data.opponents.map((o) => (
          <div key={o.userId} className="arena-opponent">
            <div className="arena-who">
              <button className="link" onClick={() => setProfile(o.userId)}>
                {o.pseudo}
              </button>
              <small>{nf(o.points)} points</small>
            </div>
            <div className="arena-foes">
              {o.team.map((m, i) => (
                <PokeSprite key={i} id={m.speciesId} shiny={m.shiny} size={48} />
              ))}
              {o.partner && (
                <small title={arenaTalent(o.partner.speciesId).description}>
                  Talent : <span className="talent-name">{arenaTalent(o.partner.speciesId).name}</span>
                </small>
              )}
            </div>
            <button
              className="btn btn-red small"
              disabled={busy || !!battle || !ready || attackDirty || data.attacksLeft <= 0}
              title={attackDirty ? 'Enregistre d’abord ton équipe d’attaque' : undefined}
              onClick={() => void fight(o)}
            >
              Attaquer
            </button>
          </div>
        ))}
        <p className="hint">
          Victoire : +{PVP.points.win} points. Défaite : {PVP.points.loss} points. Une attaque réussie contre
          toi : {PVP.points.beaten} points, repoussée : +{PVP.points.defended}.
        </p>
      </section>

      <section className="arena-box">
        <h3>Classement de la semaine</h3>
        <p className="hint">
          Les {PVP.podium} premiers de la semaine gagnent le titre « Champion de l’Arène ».
        </p>
        {data.ranking.top.length === 0 && <p className="hint">Aucun combat cette semaine.</p>}
        {data.ranking.top.map((r) => (
          <div
            key={r.user.id}
            className={`rank-row ${r.rank <= PVP.podium ? `top-${r.rank}` : ''} ${r.user.id === data.ranking.me?.user.id ? 'me' : ''}`}
          >
            <span className="rank">{r.rank}</span>
            <button className="link" onClick={() => setProfile(r.user.id)}>
              {r.user.pseudo}
            </button>
            <span className="arena-points">{nf(r.points)} pts</span>
          </div>
        ))}
        {data.ranking.me && data.ranking.me.rank > data.ranking.top.length && (
          <p className="hint">
            Toi : {data.ranking.me.rank}ᵉ avec {nf(data.ranking.me.points)} points.
          </p>
        )}
      </section>
    </div>
  );
}
