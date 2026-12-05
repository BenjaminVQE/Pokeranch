import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PVP,
  SUPPORTS,
  arenaLeague,
  arenaPoolOf,
  arenaTalent,
  arenaTeamProblem,
  attackName,
  attackTier,
  damageAttack,
  defaultAttacks,
  formsOfItem,
  getSpecies,
  hasArenaTalent,
  isSupport,
  type ArenaTeamKind,
} from '@pokeranch/shared';
import { useEffect, useState, type CSSProperties } from 'react';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { useCollection } from '../../api/hooks';
import type { ArenaFightView, ArenaState, ArenaTeam } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { STATUS_LABEL, statusIconUrl } from '../../lib/statusIcons';
import { useUi } from '../../stores/ui';
import { ItemIcon, MoveClassBadge, PokeSprite, TypeBadge, TypeDots } from '../components/common';
import { ArenaFight } from '../components/ArenaFight';
import { AttackRoulette } from '../components/AttackRoulette';
import { LeagueBadge } from '../components/LeagueBadge';
import { TitleEmblem } from '../components/TitleEmblem';
import { PokemonPicker } from '../components/PokemonPicker';

type Slot = { instanceId: string; speciesId: number; shiny: boolean };
type Partner = { instanceId: string; speciesId: number; shiny: boolean } | null;

const nf = (n: number) => n.toLocaleString('fr-FR');
/** « dans 3 j 5 h », « dans 5 h 12 min » */
const untilText = (iso: string) => {
  const min = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60_000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  return d ? `dans ${d} j ${h} h` : `dans ${h} h ${min % 60} min`;
};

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

/** The two attacks of a Pokémon, and the way into their reroll window */
function Attacks({ speciesId, attacks, tokens }: { speciesId: number; attacks: string[]; tokens: number }) {
  const [rolling, setRolling] = useState(false);
  const nothingElse = arenaPoolOf(speciesId).every((id) => attacks.includes(id));

  return (
    <div className="arena-attacks">
      {rolling && (
        <AttackRoulette
          speciesId={speciesId}
          attacks={attacks}
          tokens={tokens}
          onClose={() => setRolling(false)}
        />
      )}
      {attacks.map((id) => {
        const tier = attackTier(id);
        const status = isSupport(id) ? (SUPPORTS[id].status ?? (SUPPORTS[id].sleep ? 'sleep' : null)) : null;
        const move = isSupport(id) ? null : damageAttack(id);
        return (
          <div key={id} className="arena-attack">
            <span className={`arena-tier tier-${tier}`} title={`Tier ${tier}`}>
              {tier}
            </span>
            <div className="arena-attack-info">
              <b>
                {status && (
                  <img src={statusIconUrl(status)} alt={STATUS_LABEL[status]} width={18} height={18} />
                )}
                {attackName(id)}
              </b>
              {move ? (
                <small>
                  <TypeBadge type={move.type} small /> <MoveClassBadge category={move.category} /> Puiss.{' '}
                  {move.power} · Préc. {move.accuracy}
                  {move.recharge ? ' · repos ensuite' : ''}
                  {move.recoil ? ' · contrecoup' : ''}
                  {move.drop ? ' · baisse ses stats' : ''}
                </small>
              ) : (
                <small>{isSupport(id) ? SUPPORTS[id].description : ''}</small>
              )}
            </div>
          </div>
        );
      })}
      <button
        className="btn btn-gold small"
        disabled={nothingElse}
        title={nothingElse ? 'Ce Pokémon n’a pas d’autre attaque à apprendre' : undefined}
        onClick={() => setRolling(true)}
      >
        🎲 Relancer les attaques
      </button>
    </div>
  );
}

/** The market: what the Arena tokens buy, a stall of form items that changes every day */
function ArenaShop({ shop, tokens }: { shop: ArenaState['shop']; tokens: number }) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const buy = async (o: ArenaState['shop']['offers'][number]) => {
    if (busy) return;
    setBusy(true);
    try {
      await api.post('/api/arena/shop/buy', { offer: o.id, idempotencyKey: newIdempotencyKey() });
      sfx.click();
      toast(`Acheté : ${o.quantity > 1 ? `${o.quantity.toLocaleString('fr-FR')} ` : ''}${o.name}`, 'success');
      for (const k of ['arena', 'player', 'bag']) void qc.invalidateQueries({ queryKey: [k] });
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
    } finally {
      setBusy(false);
    }
  };
  const card = (o: ArenaState['shop']['offers'][number]) => {
    const left = o.limit ? o.limit - o.bought : null;
    const gives = [...new Set(formsOfItem(o.slug).map((f) => getSpecies(f.formOf!).name))];
    return (
      <div key={o.id} className={`shop-offer ${o.kind} ${left === 0 ? 'sold' : ''}`}>
        <ItemIcon slug={o.slug} size={40} />
        <b>
          {o.quantity > 1 ? `${o.quantity.toLocaleString('fr-FR')} × ` : ''}
          {o.name}
        </b>
        {gives.length > 0 && (
          <small className="shop-gives">
            Pour {gives.slice(0, 3).join(', ')}
            {gives.length > 3 ? '…' : ''}
          </small>
        )}
        <small>
          {left === null
            ? 'sans limite'
            : left === 0
              ? 'acheté aujourd’hui'
              : `${left} restant${left > 1 ? 's' : ''} aujourd’hui`}
        </small>
        <button
          className="btn btn-red small"
          disabled={busy || tokens < o.tokens || left === 0}
          onClick={() => void buy(o)}
        >
          🎟 {o.tokens}
        </button>
      </div>
    );
  };
  const stall = shop.offers;
  return (
    <section className="arena-box arena-shop">
      <div className="shop-merchant">
        <img src="/assets/ui/arena-merchant.png" alt="Le marchand de l’Arène" draggable={false} />
        <div className="shop-bubble">
          <b>Le marchand de l’Arène</b>
          <p>
            Bienvenue, champion ! Mes objets ne se paient qu’en jetons d’arène, gagnés en combat. L’étal
            change chaque jour à minuit : ne tarde pas trop.
          </p>
          <span className="shop-wallet">
            Tes jetons : 🎟 <b>{tokens}</b>
          </span>
        </div>
      </div>
      {stall.length === 0 && (
        <p className="hint">Le marchand est fermé pour l’instant. Reviens plus tard !</p>
      )}
      {stall.length > 0 && (
        <>
          <h4>Étal du jour</h4>
          <StallTimer renewsAt={shop.renewsAt} />
          <p className="hint">
            Méga-Gemmes, Plaques, Orbes… : des objets qu’on ne trouve sinon qu’au Raid. Les plus rares coûtent
            plus cher.
          </p>
          <div className="shop-offers">{stall.map(card)}</div>
        </>
      )}
    </section>
  );
}

/** Time left before the stall changes: a countdown and a bar that empties, green then yellow, orange and red */
function StallTimer({ renewsAt }: { renewsAt: string }) {
  const qc = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.max(0, new Date(renewsAt).getTime() - now);
  // A new stall at midnight: ask for it
  useEffect(() => {
    if (left === 0) void qc.invalidateQueries({ queryKey: ['arena'] });
  }, [left, qc]);
  const day = 24 * 3600_000;
  const share = Math.min(1, left / day);
  const level = share > 0.5 ? 'ok' : share > 0.25 ? 'mid' : share > 0.1 ? 'low' : 'end';
  const h = Math.floor(left / 3600_000);
  const m = Math.floor((left % 3600_000) / 60_000);
  const sec = Math.floor((left % 60_000) / 1000);
  const text =
    h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min ${String(sec).padStart(2, '0')} s`;
  return (
    <div className={`stall-timer ${level}`}>
      <span>
        Nouvel étal dans <b>{text}</b>
      </span>
      <div
        className="stall-bar"
        role="progressbar"
        aria-label="Temps restant avant le prochain étal"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share * 100)}
      >
        <i style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

/** What there is to play for: the season's league, the tokens, the titles */
function LeagueCard({ points, tokens, endsAt }: { points: number; tokens: number; endsAt: string }) {
  const { league, next } = arenaLeague(points);
  const from = league?.points ?? 0;
  return (
    <div className="arena-box league-card">
      <div className="league-line">
        {league ? <LeagueBadge points={points} /> : <b>Pas encore de ligue cette saison</b>}
        <span className="arena-tokens" title="Gagnés en combat, ils paient des rerolls et le marchand">
          🎟 <b>{tokens}</b> jeton{tokens > 1 ? 's' : ''}
        </span>
      </div>
      {next && (
        <>
          <div className="league-bar">
            <i
              style={{
                width: `${Math.max(0, Math.min(100, ((points - from) / (next.points - from)) * 100))}%`,
                background: next.color,
              }}
            />
          </div>
          <small>
            Encore {nf(next.points - points)} point{next.points - points > 1 ? 's' : ''} pour la ligue{' '}
            {next.name}.
          </small>
        </>
      )}
      <small>
        Points remis à zéro <b>{untilText(endsAt)}</b> ; le 1er devient alors Champion de l’Arène.
      </small>
      <small>
        La ligue où tu finis la saison te donne son titre pendant la saison suivante. Combat joué jusqu’au
        bout : {PVP.tokens.win} jetons si tu gagnes, {PVP.tokens.loss} sinon.
      </small>
    </div>
  );
}

/** The week's ranking, league by league (the player's own is shown first) */
function LeagueRanking({
  ranking,
  points,
  onProfile,
}: {
  ranking: ArenaState['ranking'];
  points: number;
  onProfile: (id: string) => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const shown = chosen ?? arenaLeague(points).league?.id ?? PVP.leagues[0]!.id;
  const list = ranking.leagues[shown] ?? [];
  const mine = ranking.me;
  return (
    <>
      <div className="arena-tabs league-tabs">
        {PVP.leagues.map((l) => (
          <button
            key={l.id}
            className={`btn btn-ghost small ${shown === l.id ? 'on' : ''}`}
            style={{ '--lc': l.color } as CSSProperties}
            aria-pressed={shown === l.id}
            onClick={() => setChosen(l.id)}
          >
            {l.name} · {ranking.leagues[l.id]?.length ?? 0}
          </button>
        ))}
      </div>
      {list.length === 0 && <p className="hint">Personne dans cette ligue cette saison.</p>}
      {list.map((r) => (
        <div
          key={r.user.id}
          className={`rank-row ${r.rank <= 3 ? `top-${r.rank}` : ''} ${r.user.id === mine?.user.id ? 'me' : ''}`}
        >
          <span className="rank">{r.rank}</span>
          <button className="link" onClick={() => onProfile(r.user.id)}>
            {r.user.pseudo}
          </button>
          <span className="arena-points">{nf(r.points)} pts</span>
        </div>
      ))}
      {mine &&
        !list.some((r) => r.user.id === mine.user.id) &&
        arenaLeague(mine.points).league?.id === shown && (
          <p className="hint">
            Toi : {mine.rank}ᵉ avec {nf(mine.points)} points.
          </p>
        )}
    </>
  );
}

/** One of the two teams: its draft, saved with its own button */
function TeamEditor({
  kind,
  saved,
  other,
  movesets,
  tokens,
  onDirty,
}: {
  movesets: ArenaState['movesets'];
  tokens: number;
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
    JSON.stringify([team.map((m) => m.instanceId), partner?.instanceId ?? null]) !==
    JSON.stringify([saved.team.map((m) => m.instanceId), saved.partner?.instanceId ?? null]);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const problem = arenaTeamProblem(team);

  const save = async () => {
    setBusy(true);
    try {
      await api.post('/api/arena/team', {
        kind,
        team: team.map((m) => ({ instanceId: m.instanceId })),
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
              <Attacks
                speciesId={m.speciesId}
                attacks={movesets[m.speciesId] ?? defaultAttacks(m.speciesId)}
                tokens={tokens}
              />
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
            if (picking < next.length) next[picking] = slot;
            else next.push(slot);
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
  const { toast, setProfile } = useUi();
  // The fight window: open when a fight starts or is taken up again; its fight is kept until its result is read
  const [fighting, setFighting] = useState<ArenaFightView | null>(null);
  const [tab, setTab] = useState<ArenaTeamKind>('attack');
  const [view, setView] = useState<'fight' | 'market'>('fight');
  const [attackDirty, setAttackDirty] = useState(false);
  const [, setDefenseDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const ready = data.attack.ready && data.defense.ready;
  const fight = async (opponent: ArenaState['opponents'][number]) => {
    setBusy(true);
    try {
      const res = await api.post<{ fight?: ArenaFightView }>('/api/arena/attack', {
        opponentId: opponent.userId,
        idempotencyKey: newIdempotencyKey(),
      });
      if (res.fight) setFighting(res.fight);
      await qc.invalidateQueries({ queryKey: ['arena'] });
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
        {PVP.maxLegendary} Légendaire ou Fabuleux au maximum. Combats à 3 contre 3 : tu joues tes tours en
        attaque, la défense d’un joueur est jouée par l’ordinateur.
      </p>
      <LeagueCard points={data.points} tokens={data.tokens} endsAt={data.weekEndsAt} />
      <div className="difficulty-switch arena-views">
        <button
          className={view === 'fight' ? 'active' : ''}
          onClick={() => {
            sfx.click();
            setView('fight');
          }}
        >
          <ArenaViewIcon emblem="shieldsword" c1="#fde68a" c2="#7c2d12" /> Combats
          <small>
            {data.attacksLeft}/{data.attacksPerDay} attaques
          </small>
        </button>
        <button
          className={`market ${view === 'market' ? 'active' : ''}`}
          onClick={() => {
            sfx.click();
            setView('market');
          }}
        >
          <ArenaViewIcon emblem="gem" c1="#a7f3d0" c2="#064e3b" /> Marché
          <small>🎟 {data.tokens}</small>
        </button>
      </div>
      {view === 'market' && <ArenaShop shop={data.shop} tokens={data.tokens} />}
      <div hidden={view !== 'fight'} className="arena-fight-view">
        <div className="arena-score">
          <span>
            <b>{nf(data.points)}</b> points cette saison
          </span>
          <span>
            {data.wins} victoire{data.wins > 1 ? 's' : ''} · {data.losses} défaite{data.losses > 1 ? 's' : ''}
          </span>
          <span>
            <b>{data.attacksLeft}</b>/{data.attacksPerDay} attaques aujourd’hui
          </span>
        </div>

        {data.fight && !fighting && (
          <section className="arena-box arena-resume">
            <b>Un combat contre {data.fight.opponent} t’attend</b>
            <button className="btn btn-gold" onClick={() => setFighting(data.fight)}>
              Reprendre le combat
            </button>
          </section>
        )}
        {fighting && (
          <ArenaFight
            fight={fighting}
            onLeave={() => {
              setFighting(null);
              void qc.invalidateQueries({ queryKey: ['arena'] });
            }}
            onOver={() => {
              setFighting(null);
              for (const k of ['arena', 'player']) void qc.invalidateQueries({ queryKey: [k] });
            }}
          />
        )}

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
            <TeamEditor
              kind="attack"
              saved={data.attack}
              other={data.defense}
              movesets={data.movesets}
              tokens={data.tokens}
              onDirty={setAttackDirty}
            />
          </div>
          <div hidden={tab !== 'defense'}>
            <TeamEditor
              kind="defense"
              saved={data.defense}
              other={data.attack}
              movesets={data.movesets}
              tokens={data.tokens}
              onDirty={setDefenseDirty}
            />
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
                  <span key={i} className="arena-foe">
                    <PokeSprite id={m.speciesId} shiny={m.shiny} size={48} />
                    <TypeDots types={getSpecies(m.speciesId).types} />
                  </span>
                ))}
                {o.partner && (
                  <small title={arenaTalent(o.partner.speciesId).description}>
                    Talent : <span className="talent-name">{arenaTalent(o.partner.speciesId).name}</span>
                  </small>
                )}
              </div>
              <button
                className="btn btn-red small"
                disabled={busy || !!data.fight || !ready || attackDirty || data.attacksLeft <= 0}
                title={attackDirty ? 'Enregistre d’abord ton équipe d’attaque' : undefined}
                onClick={() => void fight(o)}
              >
                Attaquer
              </button>
            </div>
          ))}
          <p className="hint">
            Victoire : +{PVP.points.win} points. Défaite (ou combat abandonné, ou non terminé en{' '}
            {PVP.fightMinutes} minutes) : {PVP.leagues.map((l) => `−${l.loss} en ${l.name}`).join(', ')}. Une
            attaque réussie contre toi : {PVP.points.beaten} points, repoussée : +{PVP.points.defended}.
          </p>
        </section>

        <section className="arena-box">
          <h3>Classement des ligues</h3>
          {data.unranked && (
            <p className="hint">Compte admin : tes combats ne comptent pas dans le classement.</p>
          )}
          <LeagueRanking ranking={data.ranking} points={data.points} onProfile={setProfile} />
        </section>
      </div>
    </div>
  );
}

/** The icon of a tab of the Arena page, drawn like the Arenas' difficulty icons */
function ArenaViewIcon({ emblem, c1, c2 }: { emblem: 'shieldsword' | 'gem'; c1: string; c2: string }) {
  return (
    <span
      className="hard-icon"
      style={{ '--c1': c1, '--c2': c2, width: 20, height: 20 } as CSSProperties}
      aria-hidden
    >
      <TitleEmblem id={emblem} />
    </span>
  );
}
