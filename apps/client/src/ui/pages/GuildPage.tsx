import { confirmDialog } from '../../stores/confirm';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GUILD } from '@pokeranch/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { useGuild, useMe, usePlayer } from '../../api/hooks';
import type { GuildRole, GuildSearchRow, GuildState } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { useUi } from '../../stores/ui';
import { ItemIcon, Modal } from '../components/common';

type G = NonNullable<GuildState['guild']>;
const ROLE_LABEL: Record<GuildRole, string> = { leader: 'Chef', officer: 'Officier', member: 'Membre' };
const RANK: Record<GuildRole, number> = { member: 0, officer: 1, leader: 2 };
const nf = (n: number) => n.toLocaleString('fr-FR');
const pct = (x: number) => `${Math.round(x * 100)} %`;

function fmt(sec: number) {
  if (sec < 60) return `${sec} s`;
  if (sec < 3600) return `${Math.floor(sec / 60)} min`;
  return `${Math.floor(sec / 3600)} h ${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}`;
}

/** Runs a server action: one at a time, errors become toasts, the guild / wallet data is refreshed after. */
function useAction() {
  const qc = useQueryClient();
  const { toast } = useUi();
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, ok?: string | ((r: T) => string | void)) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fn();
      const msg = typeof ok === 'function' ? ok(r) : ok;
      if (msg) toast(msg, 'success');
      sfx.click();
      await Promise.all(
        ['guild', 'player', 'world', 'guild-search', 'guild-players'].map((k) =>
          qc.invalidateQueries({ queryKey: [k] }),
        ),
      );
      return r;
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}
const post = <T,>(path: string, body: object = {}) =>
  api.post<T>(path, { ...body, idempotencyKey: newIdempotencyKey() });

export function GuildPage() {
  const { data } = useGuild();
  if (!data) return <div className="loading">Chargement…</div>;
  return (
    <div className="page guild-page">{data.guild ? <InGuild g={data.guild} /> : <NoGuild data={data} />}</div>
  );
}

// ---------------------------------------------------------------------------------------------------------------

function NoGuild({ data }: { data: GuildState }) {
  const { busy, run } = useAction();
  const { data: player } = usePlayer();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const { data: found } = useQuery({
    queryKey: ['guild-search', q],
    queryFn: () => api.get<GuildSearchRow[]>(`/api/guild/search?q=${encodeURIComponent(q)}`),
  });
  const requested = new Set(data.requested.map((r) => r.guildId));
  const afford = (player?.pokedollars ?? 0) >= data.createCost;

  return (
    <>
      <section className="guild-hero">
        <h2>Guildes</h2>
        <p>
          Rejoins une guilde pour aider tes amis à construire plus vite, recevoir leurs dons et profiter des
          bonus de la Maison de guilde sur la production de ton Ranch.
        </p>
        <button className="btn btn-gold" disabled={!afford} onClick={() => setCreating(true)}>
          Créer une guilde · {nf(data.createCost)} ₽
        </button>
      </section>

      {data.invites.length > 0 && (
        <section className="guild-card">
          <h3>Invitations</h3>
          {data.invites.map((i) => (
            <div key={i.guildId} className="guild-row">
              <b>
                {i.name} <small>[{i.tag}]</small>
              </b>
              <span className="grow" />
              <button
                className="btn btn-blue small"
                disabled={busy}
                onClick={() =>
                  run(
                    () => post('/api/guild/answer', { guildId: i.guildId, accept: true }),
                    'Bienvenue dans la guilde !',
                  )
                }
              >
                Accepter
              </button>
              <button
                className="btn btn-ghost small"
                disabled={busy}
                onClick={() => run(() => post('/api/guild/answer', { guildId: i.guildId, accept: false }))}
              >
                Refuser
              </button>
            </div>
          ))}
        </section>
      )}

      <section className="guild-card">
        <h3>Trouver une guilde</h3>
        <input
          className="guild-input"
          placeholder="Nom ou tag…"
          value={q}
          maxLength={40}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="guild-list">
          {(found ?? []).map((g) => (
            <div key={g.id} className="guild-row">
              <div className="guild-id">
                <b>
                  {g.name} <small>[{g.tag}]</small>
                </b>
                <small>{g.description || 'Pas de description.'}</small>
              </div>
              <span className="grow" />
              <small>
                Maison niv. {g.hallLevel} · {g.members}/{g.maxMembers}
              </small>
              {requested.has(g.id) ? (
                <button
                  className="btn btn-ghost small"
                  disabled={busy}
                  onClick={() => run(() => post('/api/guild/request/cancel', { guildId: g.id }))}
                >
                  Annuler la demande
                </button>
              ) : (
                <button
                  className="btn btn-blue small"
                  disabled={busy || g.members >= g.maxMembers}
                  onClick={() =>
                    run(
                      () => post<{ joined: boolean }>('/api/guild/request', { guildId: g.id }),
                      (r) => (r.joined ? 'Bienvenue dans la guilde !' : 'Demande envoyée.'),
                    )
                  }
                >
                  {g.members >= g.maxMembers ? 'Complète' : 'Demander à rejoindre'}
                </button>
              )}
            </div>
          ))}
          {found && found.length === 0 && <p className="guild-note">Aucune guilde trouvée.</p>}
        </div>
      </section>

      {creating && <CreateModal cost={data.createCost} onClose={() => setCreating(false)} />}
    </>
  );
}

function CreateModal({ cost, onClose }: { cost: number; onClose: () => void }) {
  const { busy, run } = useAction();
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [description, setDescription] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(() => post('/api/guild/create', { name, tag, description }), 'Guilde créée !');
    if (r) onClose();
  };
  return (
    <Modal onClose={onClose} className="guild-modal">
      <h2>Créer une guilde</h2>
      <form className="guild-form" onSubmit={submit}>
        <label>
          Nom
          <input
            value={name}
            minLength={GUILD.name.min}
            maxLength={GUILD.name.max}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label>
          Tag (2 à 4 lettres)
          <input
            value={tag}
            minLength={GUILD.tag.min}
            maxLength={GUILD.tag.max}
            onChange={(e) => setTag(e.target.value.toUpperCase())}
            required
          />
        </label>
        <label>
          Description
          <textarea
            value={description}
            maxLength={GUILD.descriptionMax}
            rows={3}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <button className="btn btn-gold" disabled={busy}>
          Créer · {nf(cost)} ₽
        </button>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------------------------

function InGuild({ g }: { g: G }) {
  const { busy, run } = useAction();
  const { data: me } = useMe();
  const [now, setNow] = useState(() => Date.now());
  const [gifting, setGifting] = useState<G['members'][number] | null>(null);
  const [fetchedAt, setFetchedAt] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  // Remember when the data arrived: the countdowns run from there
  useEffect(() => setFetchedAt(Date.now()), [g]);
  const officer = RANK[g.role] >= RANK.officer;
  const leave = async () => {
    const last = g.members.length === 1;
    if (
      !(await confirmDialog(
        last ? 'Tu es le dernier membre : la guilde sera supprimée. Continuer ?' : 'Quitter la guilde ?',
        {
          title: 'Quitter la guilde',
          confirmLabel: 'Quitter',
          danger: true,
        },
      ))
    )
      return;
    void run(() => post('/api/guild/leave'), 'Tu as quitté la guilde.');
  };

  return (
    <>
      <section className="guild-hero">
        <h2>
          {g.name} <small>[{g.tag}]</small>
        </h2>
        <p>{g.description || 'Pas de description.'}</p>
        <div className="guild-stats">
          <span>
            Maison de guilde <b>niv. {g.hall.level}</b>
          </span>
          <span>
            Membres{' '}
            <b>
              {g.hall.members}/{g.hall.maxMembers}
            </b>
          </span>
          <span>
            Bonus de récolte <b>+{pct(g.hall.bonus)}</b>
          </span>
          <span>
            Rang <b>{ROLE_LABEL[g.role]}</b>
          </span>
        </div>
      </section>

      <section className="guild-card">
        <h3>Chantiers à aider</h3>
        {g.constructions.length === 0 && (
          <p className="guild-note">Aucun chantier en cours dans la guilde.</p>
        )}
        {g.constructions.map((c) => {
          const left = Math.max(0, c.secondsLeft - Math.floor((now - fetchedAt) / 1000));
          return (
            <div key={c.workId} className="guild-row">
              <div className="guild-id">
                <b>
                  {c.mine ? 'Toi' : c.ownerPseudo} · {c.kind === 'city' ? 'Hôtel de ville' : c.label} → niveau{' '}
                  {c.target}
                </b>
                <small>
                  {left > 0 ? `Encore ${fmt(left)}` : 'Terminé'} · aides {c.helps}/{c.maxHelps}
                </small>
              </div>
              <span className="grow" />
              {c.mine ? (
                <small className="muted">Tes amis peuvent t’aider</small>
              ) : (
                <button
                  className="btn btn-gold small"
                  disabled={busy || c.helpedByMe || c.helps >= c.maxHelps || left === 0}
                  onClick={() =>
                    run(
                      () => post<{ removedSeconds: number }>('/api/guild/help', { workId: c.workId }),
                      (r) => `Chantier accéléré de ${fmt(r.removedSeconds)} !`,
                    )
                  }
                >
                  {c.helpedByMe ? 'Aidé' : c.helps >= c.maxHelps ? 'Complet' : 'Aider'}
                </button>
              )}
            </div>
          );
        })}
      </section>

      <HallCard g={g} />

      {officer && <RequestsCard g={g} />}

      <section className="guild-card">
        <h3>
          Membres ({g.members.length}/{g.hall.maxMembers})
        </h3>
        {g.members
          .slice()
          .sort((a, b) => RANK[b.role] - RANK[a.role])
          .map((m) => {
            const isMe = m.userId === me?.user?.id;
            const canKick = officer && !isMe && RANK[m.role] < RANK[g.role];
            return (
              <div key={m.userId} className="guild-row">
                <div className="guild-id">
                  <b>{m.pseudo}</b>
                  <small>
                    {ROLE_LABEL[m.role]} · a donné {nf(m.donatedPokedollars)} ₽ et {nf(m.donatedBaies)} Baies
                  </small>
                </div>
                <span className="grow" />
                <ProfileButton userId={m.userId} />
                {!isMe && (
                  <button className="btn btn-blue small" disabled={busy} onClick={() => setGifting(m)}>
                    Offrir
                  </button>
                )}
                {g.role === 'leader' && !isMe && (
                  <>
                    <button
                      className="btn btn-ghost small"
                      disabled={busy}
                      onClick={() =>
                        run(() =>
                          post('/api/guild/role', {
                            userId: m.userId,
                            role: m.role === 'officer' ? 'member' : 'officer',
                          }),
                        )
                      }
                    >
                      {m.role === 'officer' ? 'Rétrograder' : 'Officier'}
                    </button>
                    <button
                      className="btn btn-ghost small"
                      disabled={busy}
                      onClick={async () => {
                        if (
                          await confirmDialog(`Donner la guilde à ${m.pseudo} ?`, { confirmLabel: 'Donner' })
                        )
                          void run(() => post('/api/guild/role', { userId: m.userId, role: 'leader' }));
                      }}
                    >
                      Chef
                    </button>
                  </>
                )}
                {canKick && (
                  <button
                    className="btn btn-ghost small"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await confirmDialog(`Exclure ${m.pseudo} ?`, {
                          confirmLabel: 'Exclure',
                          danger: true,
                        })
                      )
                        void run(() => post('/api/guild/kick', { userId: m.userId }));
                    }}
                  >
                    Exclure
                  </button>
                )}
              </div>
            );
          })}
      </section>

      <div className="guild-leave">
        <button className="btn btn-ghost" disabled={busy} onClick={leave}>
          Quitter la guilde
        </button>
      </div>

      {gifting && <GiftModal g={g} to={gifting} onClose={() => setGifting(null)} />}
    </>
  );
}

function ProfileButton({ userId }: { userId: string }) {
  const setProfile = useUi((s) => s.setProfile);
  return (
    <button className="btn btn-ghost small" onClick={() => setProfile(userId)}>
      Profil
    </button>
  );
}

function Bar({ have, need, label }: { have: number; need: number; label: React.ReactNode }) {
  return (
    <div className="hall-bar">
      <div className="bp-bar">
        <div style={{ width: `${Math.min(100, (have / need) * 100)}%` }} />
      </div>
      <small>
        {label} {nf(have)} / {nf(need)}
      </small>
    </div>
  );
}

function HallCard({ g }: { g: G }) {
  const { busy, run } = useAction();
  const { data: player } = usePlayer();
  const [pd, setPd] = useState('');
  const [ba, setBa] = useState('');
  const next = g.hall.next;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(
      () =>
        post<{ levelUp: boolean }>('/api/guild/donate', {
          pokedollars: Number(pd) || 0,
          baies: Number(ba) || 0,
        }),
      (r) => (r.levelUp ? 'La Maison de guilde passe au niveau supérieur !' : 'Merci pour ton don !'),
    ).then(() => {
      setPd('');
      setBa('');
    });
  };
  return (
    <section className="guild-card">
      <h3>Maison de guilde · niveau {g.hall.level}</h3>
      <p className="guild-note">
        Bonus : +{pct(g.hall.bonus)} sur ce que les armées de tous les membres rapportent · jusqu’à{' '}
        {g.hall.maxMembers} membres · {g.hall.maxHelps} aides par chantier (selon le niveau et le nombre de
        membres).
      </p>
      {next ? (
        <>
          <p className="guild-note">
            Niveau suivant : +{pct(next.nextBonus)} de production, {next.nextMembers} membres.
          </p>
          <p className="guild-note">
            Le coût suit la taille de la guilde : à {g.hall.maxMembers} membres, ça fait environ{' '}
            {nf(Math.ceil(next.pokedollars.need / g.hall.maxMembers))} ₽ et{' '}
            {nf(Math.ceil(next.baies.need / g.hall.maxMembers))} Baies par membre. Chacun donne ce qu’il veut,
            les dons s’additionnent.
          </p>
          <Bar have={next.pokedollars.have} need={next.pokedollars.need} label="₽" />
          <Bar
            have={next.baies.have}
            need={next.baies.need}
            label={<ItemIcon slug="oran-berry" size={14} />}
          />
          <form className="guild-donate" onSubmit={submit}>
            <input
              inputMode="numeric"
              placeholder={`₽ (tu as ${nf(player?.pokedollars ?? 0)})`}
              value={pd}
              onChange={(e) => setPd(e.target.value.replace(/\D/g, ''))}
            />
            <input
              inputMode="numeric"
              placeholder={`Baies (tu as ${nf(player?.baies ?? 0)})`}
              value={ba}
              onChange={(e) => setBa(e.target.value.replace(/\D/g, ''))}
            />
            <button className="btn btn-gold" disabled={busy || (!Number(pd) && !Number(ba))}>
              Donner
            </button>
          </form>
        </>
      ) : (
        <p className="guild-note">Niveau maximum atteint.</p>
      )}
    </section>
  );
}

function RequestsCard({ g }: { g: G }) {
  const { busy, run } = useAction();
  const [q, setQ] = useState('');
  const { data: players } = useQuery({
    queryKey: ['guild-players', q],
    queryFn: () => api.get<{ id: string; pseudo: string }[]>(`/api/guild/players?q=${encodeURIComponent(q)}`),
    enabled: q.trim().length >= 2,
  });
  const asks = g.requests.filter((r) => r.kind === 'request');
  const invited = g.requests.filter((r) => r.kind === 'invite');
  return (
    <section className="guild-card">
      <h3>Recrutement</h3>
      {asks.map((r) => (
        <div key={r.userId} className="guild-row">
          <b>{r.pseudo}</b>
          <small>demande à rejoindre</small>
          <span className="grow" />
          <button
            className="btn btn-blue small"
            disabled={busy}
            onClick={() =>
              run(
                () => post('/api/guild/respond', { userId: r.userId, accept: true }),
                `${r.pseudo} rejoint la guilde.`,
              )
            }
          >
            Accepter
          </button>
          <button
            className="btn btn-ghost small"
            disabled={busy}
            onClick={() => run(() => post('/api/guild/respond', { userId: r.userId, accept: false }))}
          >
            Refuser
          </button>
        </div>
      ))}
      {invited.map((r) => (
        <div key={r.userId} className="guild-row">
          <b>{r.pseudo}</b>
          <small>invitation envoyée</small>
        </div>
      ))}
      <input
        className="guild-input"
        placeholder="Inviter un joueur (pseudo)…"
        value={q}
        maxLength={40}
        onChange={(e) => setQ(e.target.value)}
      />
      {(players ?? []).map((p) => (
        <div key={p.id} className="guild-row">
          <b>{p.pseudo}</b>
          <span className="grow" />
          <button
            className="btn btn-blue small"
            disabled={busy}
            onClick={() =>
              run(
                () => post<{ joined: boolean }>('/api/guild/invite', { userId: p.id }),
                (r) => (r.joined ? `${p.pseudo} rejoint la guilde.` : 'Invitation envoyée.'),
              )
            }
          >
            Inviter
          </button>
        </div>
      ))}
    </section>
  );
}

function GiftModal({ g, to, onClose }: { g: G; to: G['members'][number]; onClose: () => void }) {
  const { busy, run } = useAction();
  const [pd, setPd] = useState('');
  const [ba, setBa] = useState('');
  const left = {
    pokedollars: Math.max(0, g.gifts.limit.pokedollars - g.gifts.sent.pokedollars),
    baies: Math.max(0, g.gifts.limit.baies - g.gifts.sent.baies),
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(
      () =>
        post('/api/guild/gift', {
          toUserId: to.userId,
          pokedollars: Number(pd) || 0,
          baies: Number(ba) || 0,
        }),
      `Cadeau envoyé à ${to.pseudo} !`,
    );
    if (r) onClose();
  };
  return (
    <Modal onClose={onClose} className="guild-modal">
      <h2>Offrir à {to.pseudo}</h2>
      <p className="guild-note">
        Il te reste aujourd’hui {nf(left.pokedollars)} ₽ et {nf(left.baies)} Baies à offrir.
      </p>
      <form className="guild-form" onSubmit={submit}>
        <label>
          Pokédollars
          <input inputMode="numeric" value={pd} onChange={(e) => setPd(e.target.value.replace(/\D/g, ''))} />
        </label>
        <label>
          Baies
          <input inputMode="numeric" value={ba} onChange={(e) => setBa(e.target.value.replace(/\D/g, ''))} />
        </label>
        <button className="btn btn-gold" disabled={busy || (!Number(pd) && !Number(ba))}>
          Offrir
        </button>
      </form>
    </Modal>
  );
}
