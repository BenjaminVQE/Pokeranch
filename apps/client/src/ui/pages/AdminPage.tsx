import { AnnouncementIcon } from '../components/AnnouncementIcons';
import { confirmDialog } from '../../stores/confirm';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AWAKENING,
  AWAKENING_LIMITS,
  FUSION,
  TOWER_ADMIN_MAX_FLOOR,
  type AwakeningTuning,
  RARITIES,
  RARITY_LABEL,
  TYPES,
  type Rarity,
  type TypeSlug,
  BALL_PRICE_LIMITS,
  ANNOUNCEMENT_KINDS,
  ANNOUNCEMENT_LIMITS,
  announcementLive,
  arenaTalent,
  ARENA_REWARD_IDS,
  type ArenaRewardId,
  type ArenaRewards,
  type ArenaShop,
  type BallType,
  damageAttack,
  type Announcement,
  type AnnouncementKind,
  BALL_TYPES,
  BALLS,
  FORMS,
  FORM_ITEMS,
  FORM_ITEM_BY_SLUG,
  GAME_MODES,
  GYMS,
  REGIONAL_FORMS,
  SPECIES,
  TYPE_BY_SLUG,
  getSpecies,
  scaledPct,
  talentName,
  towerPokedollarsOf,
  towerFloor,
  type RaidTier,
  type RaidTuning,
  raidTuningSchema,
  nightmareTuningSchema,
  PVP,
  type TowerTuning,
  type NightmareTuning,
  type NightmareTier,
  type DailyTuning,
  DAILY_LIMITS,
  PRESENCE_LIMITS,
  type PresenceTuning,
} from '@pokeranch/shared';
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { api, ApiError } from '../../api/client';
import type { Bag } from '../../api/types';
import { useUi } from '../../stores/ui';
import { BagView } from './BagPage';
import { AwakeningPips } from '../components/Awakening';
import { badgeUrl, typeIconUrl } from '../../lib/assets';
import { ItemIcon, PokeSprite } from '../components/common';
import { StarChip } from '../components/StarChip';
import { ExtremeIcon, HardIcon } from '../components/TitleEmblem';

type View = 'codes' | 'players' | 'world' | 'gyms' | 'arena' | 'stats' | 'settings' | 'log';
const nf = (n: number) => n.toLocaleString('fr-FR');
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
/**
 * Every gym of the game by region, to tell which badge is which: the ones up to the chosen count are lit, a click picks
 * "everything up to this one". The name of the badge, its gym and its leader show when hovering (and below).
 */
function BadgePicker({
  count,
  onPick,
  hard = false,
  extreme = false,
}: {
  count: number;
  onPick: (n: number) => void;
  hard?: boolean;
  extreme?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const regions = [...new Set(GYMS.map((g) => g.region))];
  const shown = hover !== null ? GYMS[hover] : count > 0 ? GYMS[count - 1] : null;
  return (
    <div className={`admin-badges ${hard ? 'hard' : ''} ${extreme ? 'extreme' : ''}`}>
      {regions.map((r) => (
        <div key={r} className="admin-badge-region">
          <span className="region-name">{r}</span>
          <div className="badge-row">
            {GYMS.filter((g) => g.region === r).map((g) => (
              <button
                key={g.index}
                type="button"
                className={`admin-badge ${g.index < count ? 'on' : ''} ${g.isLeague ? 'league' : ''}`}
                title={`#${g.index + 1} · ${g.badge} — ${g.leader} (${g.city})`}
                onMouseEnter={() => setHover(g.index)}
                onMouseLeave={() => setHover(null)}
                onClick={() => onPick(g.index + 1 === count ? g.index : g.index + 1)}
              >
                <img
                  className={`badge-img ${g.index < count ? 'won' : ''} ${g.badgeSprite ? '' : 'round'}`}
                  src={g.badgeSprite ? badgeUrl(g.badgeSprite) : typeIconUrl(g.type)}
                  style={{ '--tc': TYPE_BY_SLUG[g.type].color } as CSSProperties}
                  alt=""
                />
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="admin-badge-info">
        {shown ? (
          <>
            <b>#{shown.index + 1}</b> {shown.badge} — {shown.leader} · {shown.city} ({shown.region})
            {hover === null && <small> (dernier badge obtenu)</small>}
          </>
        ) : (
          'Aucun badge.'
        )}
      </p>
    </div>
  );
}

const err = (e: unknown) => (e instanceof ApiError ? e.message : 'Erreur');

/** Moderation tools, only reachable (and only answered by the server) for the accounts listed in ADMIN_IDS */
export function AdminPage() {
  const [view, setView] = useState<View>('players');
  // In groups: the players, what they do in the game, and the game's settings
  const groups: [View, string][][] = [
    [
      ['players', 'Joueurs'],
      ['stats', 'Stats'],
      ['log', 'Journal'],
    ],
    [
      ['codes', 'Codes cadeaux'],
      ['world', 'Monde'],
      ['gyms', 'Arènes'],
      ['arena', 'Arène PvP'],
    ],
    [['settings', 'Réglages']],
  ];
  return (
    <div className="admin-page">
      <header className="admin-head">
        <h2>Administration</h2>
      </header>
      <nav className="admin-subtabs admin-nav" aria-label="Administration">
        {groups.map((g, i) => (
          <div key={i} className="admin-nav-group">
            {g.map(([v, label]) => (
              <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
                {label}
              </button>
            ))}
          </div>
        ))}
      </nav>
      {view === 'codes' && <Codes />}
      {view === 'players' && <Players />}
      {view === 'world' && <WorldAdmin />}
      {view === 'gyms' && <GymClears />}
      {view === 'arena' && <ArenaUsage />}
      {view === 'stats' && <Stats />}
      {view === 'settings' && <Settings />}
      {view === 'log' && <Log />}
    </div>
  );
}

// ---- Gift codes ---------------------------------------------------------------------------------------------------
interface CodeRow {
  id: string;
  code: string;
  label: string;
  rewards: { pokedollars: number; baies: number; balls: Record<string, number> };
  expiresAt: string | null;
  active: boolean;
  createdAt: string;
  uses: number;
}

const DURATIONS: [string, number | null][] = [
  ['1 heure', 1],
  ['6 heures', 6],
  ['24 heures', 24],
  ['3 jours', 72],
  ['7 jours', 168],
  ['30 jours', 720],
  ['Sans expiration', null],
];

function rewardText(r: CodeRow['rewards']) {
  const parts: string[] = [];
  if (r.pokedollars) parts.push(`${nf(r.pokedollars)} ₽`);
  if (r.baies) parts.push(`${nf(r.baies)} Baies`);
  for (const b of BALL_TYPES) if (r.balls[b]) parts.push(`${r.balls[b]} ${BALLS[b].label}`);
  return parts.join(' · ');
}

function Codes() {
  const qc = useQueryClient();
  const { toast } = useUi();
  const { data } = useQuery({
    queryKey: ['admin-codes'],
    queryFn: () => api.get<{ codes: CodeRow[] }>('/api/admin/codes'),
  });
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [pokedollars, setPokedollars] = useState(0);
  const [baies, setBaies] = useState(0);
  const [balls, setBalls] = useState<Record<BallType, number>>({ poke: 0, great: 0, ultra: 0, master: 0 });
  const [dur, setDur] = useState<string>('24');
  const [custom, setCustom] = useState(1);
  const [unit, setUnit] = useState<'h' | 'j'>('j');
  const [busy, setBusy] = useState(false);
  const [users, setUsers] = useState<{ id: string; list: { pseudo: string; redeemedAt: string }[] } | null>(
    null,
  );

  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-codes'] });
  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const expiresInHours =
        dur === 'custom' ? custom * (unit === 'j' ? 24 : 1) : dur === 'never' ? null : Number(dur);
      const r = await api.post<{ code: CodeRow }>('/api/admin/codes', {
        ...(code.trim() ? { code: code.trim() } : {}),
        label,
        rewards: { pokedollars, baies, balls },
        expiresInHours,
      });
      toast(`Code créé : ${r.code.code}`, 'success');
      setCode('');
      setLabel('');
      await refresh();
    } catch (x) {
      toast(err(x), 'error');
    } finally {
      setBusy(false);
    }
  };
  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await refresh();
    } catch (x) {
      toast(err(x), 'error');
    }
  };
  const status = (c: CodeRow) =>
    !c.active ? 'Désactivé' : c.expiresAt && new Date(c.expiresAt) <= new Date() ? 'Expiré' : 'Actif';

  return (
    <div className="admin-grid">
      <form className="settings-card admin-form" onSubmit={(e) => void create(e)}>
        <h4>Nouveau code</h4>
        <input
          placeholder="Code (vide = généré, ex. PKR-AB12-CD34)"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={32}
        />
        <input
          placeholder="Note interne (facultatif)"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={80}
        />
        <div className="admin-row">
          <label>
            Pokédollars
            <input
              type="number"
              min={0}
              value={pokedollars}
              onChange={(e) => setPokedollars(Number(e.target.value))}
            />
          </label>
          <label>
            Baies
            <input type="number" min={0} value={baies} onChange={(e) => setBaies(Number(e.target.value))} />
          </label>
        </div>
        <div className="admin-row">
          {BALL_TYPES.map((b) => (
            <label key={b}>
              <ItemIcon slug={BALLS[b].itemSlug} size={20} /> {BALLS[b].label}
              <input
                type="number"
                min={0}
                value={balls[b]}
                onChange={(e) => setBalls({ ...balls, [b]: Number(e.target.value) })}
              />
            </label>
          ))}
        </div>
        <label>
          Valable
          <select value={dur} onChange={(e) => setDur(e.target.value)}>
            {DURATIONS.map(([l, h]) => (
              <option key={l} value={h === null ? 'never' : String(h)}>
                {l}
              </option>
            ))}
            <option value="custom">Durée personnalisée…</option>
          </select>
        </label>
        {dur === 'custom' && (
          <div className="admin-row">
            <input type="number" min={1} value={custom} onChange={(e) => setCustom(Number(e.target.value))} />
            <select value={unit} onChange={(e) => setUnit(e.target.value as 'h' | 'j')}>
              <option value="h">heures</option>
              <option value="j">jours</option>
            </select>
          </div>
        )}
        <button className="btn btn-red" disabled={busy}>
          Créer le code
        </button>
      </form>

      <div className="settings-card admin-list">
        <h4>Codes ({data?.codes.length ?? 0})</h4>
        {data?.codes.map((c) => (
          <div key={c.id} className={`admin-code ${status(c) !== 'Actif' ? 'off' : ''}`}>
            <div>
              <b className="code-text">{c.code}</b>
              <button
                className="link-btn"
                onClick={() =>
                  void navigator.clipboard?.writeText(c.code).then(() => toast('Code copié', 'success'))
                }
              >
                copier
              </button>
              <span className={`badge st-${status(c)}`}>{status(c)}</span>
            </div>
            <small>
              {rewardText(c.rewards)} {c.label && `· ${c.label}`}
            </small>
            <small>
              Expire : {c.expiresAt ? when(c.expiresAt) : 'jamais'} ·{' '}
              <button
                className="link-btn"
                onClick={() =>
                  void act(async () =>
                    setUsers({
                      id: c.id,
                      list: (
                        await api.get<{ users: { pseudo: string; redeemedAt: string }[] }>(
                          `/api/admin/codes/${c.id}/users`,
                        )
                      ).users,
                    }),
                  )
                }
              >
                {c.uses} utilisation{c.uses > 1 ? 's' : ''}
              </button>
            </small>
            {users?.id === c.id && (
              <small className="admin-users">
                {users.list.length
                  ? users.list.map((u) => `${u.pseudo} (${when(u.redeemedAt)})`).join(', ')
                  : 'Personne pour l’instant'}
              </small>
            )}
            <div className="admin-actions">
              <button
                className="btn btn-ghost small"
                onClick={() =>
                  void act(() => api.post(`/api/admin/codes/${c.id}/active`, { active: !c.active }))
                }
              >
                {c.active ? 'Désactiver' : 'Réactiver'}
              </button>
              <button
                className="btn btn-ghost small"
                onClick={async () => {
                  if (
                    await confirmDialog(`Supprimer le code ${c.code} ?`, {
                      confirmLabel: 'Supprimer',
                      danger: true,
                    })
                  )
                    void act(() => api.delete(`/api/admin/codes/${c.id}`));
                }}
              >
                Supprimer
              </button>
            </div>
          </div>
        ))}
        {data && !data.codes.length && <small>Aucun code pour l’instant.</small>}
      </div>
    </div>
  );
}

// ---- Players ------------------------------------------------------------------------------------------------------
interface PlayerRow {
  id: string;
  pseudo: string;
  kind: string;
  banned: boolean;
  createdAt: string;
  pokedollars: number | null;
  baies: number | null;
  pokemon: number;
  /** Connected right now (a page of the game is open) */
  online: boolean;
}
interface PlayerDetail {
  id: string;
  pseudo: string;
  kind: string;
  email: string | null;
  createdAt: string;
  banned: boolean;
  isAdmin: boolean;
  pokedollars: number;
  baies: number;
  balls: Record<BallType, number>;
  guildRole: string | null;
  gymBadges: number;
  /** Hard Arenas beaten */
  hardBadges: number;
  /** Extreme Arenas beaten */
  extremeBadges: number;
  /** Last Tower floor beaten */
  towerFloor: number;
  /** Arena PvP tokens */
  arenaTokens: number;
  maxBadges: number;
  pokemon: {
    id: string;
    speciesId: number;
    level: number;
    stars: number;
    awakening: number;
    xp: number;
    shiny: boolean;
    locked: boolean;
  }[];
  /** All the player's Pokémon / those matching the search (the list grows with « see more ») */
  pokemonTotal: number;
  pokemonMatching: number;
}

function Players() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  // Show the connected players, the others, or both
  const [showOn, setShowOn] = useState(true);
  const [showOff, setShowOff] = useState(true);
  const status = showOn && showOff ? 'all' : showOn ? 'on' : 'off';
  const { data } = useQuery({
    queryKey: ['admin-players', term, status],
    queryFn: () =>
      api.get<{ total: number; onlineCount: number; players: PlayerRow[] }>(
        `/api/admin/players?q=${encodeURIComponent(term)}&status=${status}`,
      ),
    refetchInterval: 15_000,
  });
  const players = showOn || showOff ? (data?.players ?? []) : [];
  return (
    <div className="admin-grid">
      <div className="settings-card admin-list">
        <form
          className="admin-row"
          onSubmit={(e) => {
            e.preventDefault();
            setTerm(q);
          }}
        >
          <input placeholder="Pseudo ou identifiant" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn btn-red">Chercher</button>
        </form>
        <div className="admin-actions">
          <label className="admin-check">
            <input type="checkbox" checked={showOn} onChange={(e) => setShowOn(e.target.checked)} />
            <span className="online-dot" aria-hidden /> Connectés{data ? ` (${data.onlineCount})` : ''}
          </label>
          <label className="admin-check">
            <input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />{' '}
            Déconnectés
          </label>
        </div>
        <small>
          {data ? `${nf(data.total)} joueurs au total · ${term ? 'résultats' : 'les plus récents'}` : '…'}
        </small>
        {!players.length && data && <p className="hint">Aucun joueur à afficher avec ces filtres.</p>}
        {players.map((p) => (
          <button
            key={p.id}
            className={`admin-player ${open === p.id ? 'on' : ''}`}
            onClick={() => setOpen(p.id)}
          >
            <b>
              <span
                className={`online-dot ${p.online ? 'on' : ''}`}
                title={p.online ? 'Connecté' : 'Déconnecté'}
              />{' '}
              {p.pseudo}
            </b>
            <small>
              {p.kind} · {p.pokemon} Pokémon · {nf(p.pokedollars ?? 0)} ₽{p.banned && ' · SUSPENDU'}
            </small>
          </button>
        ))}
      </div>
      {open ? (
        <PlayerPanel key={open} id={open} onGone={() => setOpen(null)} />
      ) : (
        <div className="settings-card">
          <small>Choisis un joueur dans la liste.</small>
        </div>
      )}
    </div>
  );
}

function PlayerPanel({ id, onGone }: { id: string; onGone: () => void }) {
  const qc = useQueryClient();
  const { toast } = useUi();
  // Search among the player's Pokémon: name or number (forms too), type, rarity, stars, level, shiny, awakened, order
  const [mq, setMq] = useState('');
  const [mqTerm, setMqTerm] = useState('');
  const [minLevel, setMinLevel] = useState(1);
  const [onlyShiny, setOnlyShiny] = useState(false);
  const [onlyAwakened, setOnlyAwakened] = useState(false);
  const [monType, setMonType] = useState<TypeSlug | ''>('');
  const [monRarity, setMonRarity] = useState<Rarity | ''>('');
  const [monStars, setMonStars] = useState(0);
  const [monSort, setMonSort] = useState<'recent' | 'level' | 'stars' | 'dex' | 'awakening'>('recent');
  const [monLimit, setMonLimit] = useState(60);
  useEffect(() => {
    const t = setTimeout(() => setMqTerm(mq.trim()), 250);
    return () => clearTimeout(t);
  }, [mq]);
  // A new search starts again with the first page
  useEffect(() => {
    setMonLimit(60);
  }, [mqTerm, minLevel, onlyShiny, onlyAwakened, monType, monRarity, monStars, monSort]);
  const { data: p } = useQuery({
    queryKey: [
      'admin-player',
      id,
      mqTerm,
      minLevel,
      onlyShiny,
      onlyAwakened,
      monType,
      monRarity,
      monStars,
      monSort,
      monLimit,
    ],
    queryFn: () =>
      api.get<PlayerDetail>(
        `/api/admin/players/${id}?q=${encodeURIComponent(mqTerm)}&minLevel=${minLevel}&shiny=${onlyShiny ? 1 : 0}` +
          `&awakened=${onlyAwakened ? 1 : 0}&type=${monType}&rarity=${monRarity}&stars=${monStars}&sort=${monSort}&limit=${monLimit}`,
      ),
    placeholderData: (prev) => prev,
  });
  const [badges, setBadges] = useState<number | null>(null);
  const [hardBadges, setHardBadges] = useState<number | null>(null);
  const [extremeBadges, setExtremeBadges] = useState<number | null>(null);
  const [tower, setTower] = useState<number | null>(null);
  const [money, setMoney] = useState({
    pokedollars: 0,
    baies: 0,
    poke: 0,
    great: 0,
    ultra: 0,
    master: 0,
    tokens: 0,
  });
  const [search, setSearch] = useState('');
  const [pick, setPick] = useState<number | null>(null);
  const [mon, setMon] = useState({ level: 5, stars: 1, shiny: false, count: 1, awakening: 0 });
  // The awakening to put on the selected Pokémon
  const [setRank, setSetRank] = useState({ rank: 1, gauge: 'keep' as 'keep' | 'full' | 'empty' });
  const [confirmName, setConfirmName] = useState('');
  const [sec, setSec] = useState<'res' | 'prog' | 'mons' | 'bag' | 'ref' | 'mod'>('res');
  const [sel, setSel] = useState<Set<string>>(new Set());

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['admin-player', id] });
    await qc.invalidateQueries({ queryKey: ['admin-bag', id] });
    await qc.invalidateQueries({ queryKey: ['admin-players'] });
    // when the admin edits their own account, the rest of the game must follow too (top bar, collection…)
    for (const k of ['player', 'collection', 'pokedex', 'pve']) void qc.invalidateQueries({ queryKey: [k] });
  };
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast(ok, 'success');
      await refresh();
    } catch (x) {
      toast(err(x), 'error');
    }
  };
  if (!p) return <div className="settings-card">Chargement…</div>;

  const plain = (x: string) =>
    x
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  const matches =
    search.trim().length >= 2
      ? [...SPECIES, ...REGIONAL_FORMS, ...FORMS]
          .filter((s) => plain(s.name).includes(plain(search.trim())) || String(s.id) === search.trim())
          .slice(0, 12)
      : [];

  return (
    <div className="settings-card admin-panel">
      <h4>
        {p.pseudo} {p.isAdmin && <span className="badge">admin</span>}{' '}
        {p.banned && <span className="badge st-Désactivé">suspendu</span>}
      </h4>
      <small>
        {p.kind}
        {p.email && ` · ${p.email}`} · inscrit le {when(p.createdAt)}
        {p.guildRole && ` · guilde (${p.guildRole})`}
      </small>
      <small>
        {nf(p.pokedollars)} ₽ · {nf(p.baies)} Baies · 🎟 {nf(p.arenaTokens)} jetons d’arène ·{' '}
        {BALL_TYPES.map((b) => `${p.balls[b]} ${BALLS[b].label}`).join(' · ')}
      </small>

      <nav className="admin-subtabs">
        {(
          [
            ['res', 'Ressources'],
            ['prog', 'Progression'],
            ['mons', 'Pokémon'],
            ['bag', 'Sac'],
            ['ref', 'Parrainage'],
            ...(p.isAdmin ? [] : [['mod', 'Modération']]),
          ] as [typeof sec, string][]
        ).map(([k, label]) => (
          <button key={k} className={sec === k ? 'on' : ''} onClick={() => setSec(k)}>
            {label}
          </button>
        ))}
      </nav>

      {sec === 'res' && (
        <>
          <h5>Donner / reprendre (négatif = reprendre)</h5>
          <div className="admin-row">
            {(['pokedollars', 'baies', ...BALL_TYPES, 'tokens'] as const).map((k) => (
              <label key={k}>
                {k === 'pokedollars'
                  ? 'Pokédollars'
                  : k === 'baies'
                    ? 'Baies'
                    : k === 'tokens'
                      ? '🎟 Jetons d’arène'
                      : BALLS[k].label}
                <input
                  type="number"
                  value={money[k]}
                  onChange={(e) => setMoney({ ...money, [k]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <button
            className="btn btn-red small"
            onClick={() =>
              void act(async () => {
                await api.post(`/api/admin/players/${id}/grant`, {
                  pokedollars: money.pokedollars,
                  baies: money.baies,
                  balls: { poke: money.poke, great: money.great, ultra: money.ultra, master: money.master },
                  tokens: money.tokens,
                });
                setMoney({ pokedollars: 0, baies: 0, poke: 0, great: 0, ultra: 0, master: 0, tokens: 0 });
              }, 'Fait')
            }
          >
            Appliquer
          </button>
        </>
      )}

      {sec === 'prog' && (
        <>
          <RaidAttempts id={id} act={act} />
          <MineDigs id={id} act={act} />
          <FinishWorks id={id} act={act} />
          <ArenaAttacks id={id} act={act} />
          <h5>
            Badges d'arène ({p.gymBadges} / {p.maxBadges})
          </h5>
          <div className="admin-row">
            <label>
              Nombre de badges
              <input
                type="number"
                min={0}
                max={p.maxBadges}
                value={badges ?? p.gymBadges}
                onChange={(e) => setBadges(Number(e.target.value))}
              />
            </label>
            <button
              className="btn btn-red small"
              onClick={() =>
                void act(async () => {
                  await api.post(`/api/admin/players/${id}/badges`, { badges: badges ?? p.gymBadges });
                  setBadges(null);
                }, 'Fait')
              }
            >
              Appliquer
            </button>
            <button className="btn small" onClick={() => setBadges(p.maxBadges)}>
              Tous
            </button>
            <button className="btn small" onClick={() => setBadges(0)}>
              Aucun
            </button>
          </div>
          <BadgePicker count={Math.min(p.maxBadges, badges ?? p.gymBadges)} onPick={setBadges} />

          <h5>
            🔥 Badges d'arène Hard ({p.hardBadges} / {p.maxBadges})
          </h5>
          <p className="hint">Le mode Hard s'ouvre quand les {p.maxBadges} badges normaux sont obtenus.</p>
          <div className="admin-row">
            <label>
              Nombre de badges Hard
              <input
                type="number"
                min={0}
                max={p.maxBadges}
                value={hardBadges ?? p.hardBadges}
                onChange={(e) => setHardBadges(Number(e.target.value))}
              />
            </label>
            <button
              className="btn btn-red small"
              onClick={() =>
                void act(async () => {
                  await api.post(`/api/admin/players/${id}/badges`, {
                    badges: hardBadges ?? p.hardBadges,
                    hard: true,
                  });
                  setHardBadges(null);
                }, 'Fait')
              }
            >
              Appliquer
            </button>
            <button className="btn small" onClick={() => setHardBadges(p.maxBadges)}>
              Tous
            </button>
            <button className="btn small" onClick={() => setHardBadges(0)}>
              Aucun
            </button>
          </div>
          <BadgePicker
            hard
            count={Math.min(p.maxBadges, hardBadges ?? p.hardBadges)}
            onPick={setHardBadges}
          />

          <h5>
            ☠ Badges d'arène Extrême ({p.extremeBadges} / {p.maxBadges})
          </h5>
          <p className="hint">
            Le mode Extrême s'ouvre quand les {p.maxBadges} badges Hard sont obtenus. Il conditionne aussi les
            rangs d'éveil 2 à 5.
          </p>
          <div className="admin-row">
            <label>
              Nombre de badges Extrême
              <input
                type="number"
                min={0}
                max={p.maxBadges}
                value={extremeBadges ?? p.extremeBadges}
                onChange={(e) => setExtremeBadges(Number(e.target.value))}
              />
            </label>
            <button
              className="btn btn-red small"
              onClick={() =>
                void act(async () => {
                  await api.post(`/api/admin/players/${id}/badges`, {
                    badges: extremeBadges ?? p.extremeBadges,
                    extreme: true,
                  });
                  setExtremeBadges(null);
                }, 'Fait')
              }
            >
              Appliquer
            </button>
            <button className="btn small" onClick={() => setExtremeBadges(p.maxBadges)}>
              Tous
            </button>
            <button className="btn small" onClick={() => setExtremeBadges(0)}>
              Aucun
            </button>
          </div>
          <BadgePicker
            extreme
            count={Math.min(p.maxBadges, extremeBadges ?? p.extremeBadges)}
            onPick={setExtremeBadges}
          />

          <h5>Tour de Combat (étage {p.towerFloor})</h5>
          <p className="hint">
            Dernier étage battu : le prochain combat sera l’étage {(tower ?? p.towerFloor) + 1}. Remettre 0
            refait monter la Tour depuis le début ; le classement de la Tour suit.
          </p>
          <div className="admin-row">
            <label>
              Dernier étage battu
              <input
                type="number"
                min={0}
                max={TOWER_ADMIN_MAX_FLOOR}
                value={tower ?? p.towerFloor}
                onChange={(e) => setTower(Number(e.target.value))}
              />
            </label>
            <button
              className="btn btn-red small"
              disabled={
                tower === null ||
                !Number.isInteger(tower) ||
                tower < 0 ||
                tower > TOWER_ADMIN_MAX_FLOOR ||
                tower === p.towerFloor
              }
              onClick={() =>
                void act(async () => {
                  await api.post(`/api/admin/players/${id}/tower`, { floor: tower });
                  setTower(null);
                }, `Tour : étage ${tower}`)
              }
            >
              Appliquer
            </button>
            {[0, 50, 100, 120, 150, 200, 250, 300].map((f) => (
              <button key={f} className="btn small" onClick={() => setTower(f)}>
                {f === 0 ? 'Début' : f}
              </button>
            ))}
          </div>
        </>
      )}

      {sec === 'mons' && (
        <>
          <h5>Donner des Pokémon</h5>
          <input
            placeholder="Nom ou numéro du Pokémon"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPick(null);
            }}
          />
          <div className="admin-matches">
            {matches.map((s) => (
              <button
                key={s.id}
                className={pick === s.id ? 'on' : ''}
                onClick={() => setPick(s.id)}
                type="button"
              >
                <PokeSprite id={s.id} size={40} /> {s.name}
              </button>
            ))}
          </div>
          <div className="admin-row">
            <label>
              Niveau
              <input
                type="number"
                min={1}
                max={100}
                value={mon.level}
                onChange={(e) => setMon({ ...mon, level: Number(e.target.value) })}
              />
            </label>
            <label>
              Étoiles
              <input
                type="number"
                min={1}
                max={6}
                value={mon.stars}
                onChange={(e) => setMon({ ...mon, stars: Number(e.target.value) })}
              />
            </label>
            <label>
              Quantité
              <input
                type="number"
                min={1}
                max={50}
                value={mon.count}
                onChange={(e) => setMon({ ...mon, count: Number(e.target.value) })}
              />
            </label>
            <label className="admin-check">
              <input
                type="checkbox"
                checked={mon.shiny}
                onChange={(e) => setMon({ ...mon, shiny: e.target.checked })}
              />{' '}
              Chromatique
            </label>
            <label>
              Éveil (rang)
              <select
                value={mon.awakening}
                onChange={(e) => setMon({ ...mon, awakening: Number(e.target.value) })}
              >
                {Array.from({ length: AWAKENING.maxRank + 1 }, (_, r) => (
                  <option key={r} value={r}>
                    {r === 0 ? 'Aucun' : `Rang ${r}`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            className="btn btn-red small"
            disabled={pick === null}
            onClick={() =>
              void act(
                () => api.post(`/api/admin/players/${id}/pokemon`, { speciesId: pick, ...mon }),
                pick ? `${getSpecies(pick).name} donné` : '',
              )
            }
          >
            Donner
          </button>

          <h5>
            Pokémon du joueur (
            {p.pokemonMatching === p.pokemonTotal
              ? p.pokemonTotal
              : `${p.pokemonMatching} sur ${p.pokemonTotal}`}
            )
          </h5>
          <div className="admin-actions admin-mon-search">
            <input
              placeholder="Chercher un Pokémon du joueur (nom ou n°, formes comprises)"
              value={mq}
              onChange={(e) => setMq(e.target.value)}
            />
            <select value={monType} onChange={(e) => setMonType(e.target.value as TypeSlug | '')}>
              <option value="">Tous types</option>
              {TYPES.map((t) => (
                <option key={t.slug} value={t.slug}>
                  {t.name}
                </option>
              ))}
            </select>
            <select value={monRarity} onChange={(e) => setMonRarity(e.target.value as Rarity | '')}>
              <option value="">Toutes raretés</option>
              {[...RARITIES].reverse().map((r) => (
                <option key={r} value={r}>
                  {RARITY_LABEL[r]}
                </option>
              ))}
            </select>
            <select value={monStars} onChange={(e) => setMonStars(Number(e.target.value))}>
              <option value={0}>Toutes étoiles</option>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} ★
                </option>
              ))}
            </select>
            <select value={minLevel} onChange={(e) => setMinLevel(Number(e.target.value))}>
              {[1, 5, 10, 20, 30, 50, 70, 100].map((l) => (
                <option key={l} value={l}>
                  {l === 1 ? 'Tous niveaux' : `Niveau ${l}+`}
                </option>
              ))}
            </select>
            <select value={monSort} onChange={(e) => setMonSort(e.target.value as typeof monSort)}>
              <option value="recent">Tri : récents</option>
              <option value="level">Tri : niveau</option>
              <option value="stars">Tri : étoiles</option>
              <option value="awakening">Tri : éveil</option>
              <option value="dex">Tri : n° Pokédex</option>
            </select>
            <label className="check">
              <input type="checkbox" checked={onlyShiny} onChange={(e) => setOnlyShiny(e.target.checked)} /> ✦
              Chromatiques
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={onlyAwakened}
                onChange={(e) => setOnlyAwakened(e.target.checked)}
              />{' '}
              ✺ Éveillés
            </label>
            {(mq || monType || monRarity || monStars || minLevel > 1 || onlyShiny || onlyAwakened) && (
              <button
                type="button"
                className="btn btn-ghost small"
                onClick={() => {
                  setMq('');
                  setMonType('');
                  setMonRarity('');
                  setMonStars(0);
                  setMinLevel(1);
                  setOnlyShiny(false);
                  setOnlyAwakened(false);
                }}
              >
                Effacer les filtres
              </button>
            )}
          </div>
          <p className="hint">
            {p.pokemon.length} affichés sur {p.pokemonMatching}
            {p.pokemonMatching !== p.pokemonTotal ? ` (${p.pokemonTotal} au total)` : ''}.
          </p>
          <p className="hint">
            Clique sur les cartes pour les sélectionner (coche rouge), puis « Retirer la sélection » en enlève
            plusieurs d’un coup. Le lien « retirer » d’une carte n’enlève que celle-ci.
          </p>
          <div className="admin-actions">
            <button
              className="btn btn-ghost small"
              onClick={() => setSel(new Set(p.pokemon.map((m) => m.id)))}
            >
              Tout sélectionner ({p.pokemon.length})
            </button>
            <button
              className="btn btn-ghost small"
              disabled={!p.pokemon.some((m) => m.shiny)}
              onClick={() => setSel(new Set(p.pokemon.filter((m) => m.shiny).map((m) => m.id)))}
            >
              Les chromatiques ✦
            </button>
            <button
              className="btn btn-ghost small"
              disabled={!p.pokemon.length}
              onClick={() =>
                setSel((cur) => new Set(p.pokemon.filter((m) => !cur.has(m.id)).map((m) => m.id)))
              }
            >
              Inverser
            </button>
            <button className="btn btn-ghost small" disabled={!sel.size} onClick={() => setSel(new Set())}>
              Désélectionner
            </button>
            <button
              className="btn btn-red small"
              disabled={!sel.size}
              onClick={async () => {
                const ids = [...sel];
                if (
                  await confirmDialog(`Retirer ${ids.length} Pokémon de ${p.pseudo} ? C’est définitif.`, {
                    confirmLabel: `Retirer ${ids.length}`,
                    danger: true,
                  })
                )
                  void act(async () => {
                    // The server takes 500 at a time
                    for (let i = 0; i < ids.length; i += 500)
                      await api.post(`/api/admin/players/${id}/pokemon/remove`, {
                        instanceIds: ids.slice(i, i + 500),
                      });
                    setSel(new Set());
                  }, `${ids.length} Pokémon retirés`);
              }}
            >
              Retirer la sélection ({sel.size})
            </button>
          </div>
          <div className="admin-actions admin-awaken-set">
            <b>✺ Éveil de la sélection</b>
            <select
              value={setRank.rank}
              onChange={(e) => setSetRank({ ...setRank, rank: Number(e.target.value) })}
            >
              {Array.from({ length: AWAKENING.maxRank + 1 }, (_, r) => (
                <option key={r} value={r}>
                  {r === 0 ? 'Rang 0 (aucun)' : `Rang ${r}`}
                </option>
              ))}
            </select>
            <select
              value={setRank.gauge}
              onChange={(e) => setSetRank({ ...setRank, gauge: e.target.value as 'keep' | 'full' | 'empty' })}
            >
              <option value="keep">Jauge : inchangée</option>
              <option value="full">Jauge : pleine (prêt à éveiller)</option>
              <option value="empty">Jauge : vide</option>
            </select>
            <button
              className="btn btn-blue small"
              disabled={!sel.size}
              onClick={() =>
                void act(
                  async () => {
                    await api.post(`/api/admin/players/${id}/pokemon/awakening`, {
                      instanceIds: [...sel].slice(0, 500),
                      rank: setRank.rank,
                      gauge: setRank.gauge,
                    });
                  },
                  `Éveil appliqué à ${Math.min(sel.size, 500)} Pokémon`,
                )
              }
            >
              Appliquer à la sélection ({sel.size})
            </button>
          </div>
          <div className="admin-mons">
            {p.pokemon.map((m) => (
              <div
                key={m.id}
                className={`${sel.has(m.id) ? 'sel' : ''} ${m.shiny ? 'shiny' : ''}`}
                title={`${getSpecies(m.speciesId).name}${m.shiny ? ' ✦ chromatique' : ''} niv. ${m.level} · ${m.stars}★`}
                onClick={() =>
                  setSel((cur) => {
                    const next = new Set(cur);
                    if (!next.delete(m.id)) next.add(m.id);
                    return next;
                  })
                }
              >
                {sel.has(m.id) && <span className="admin-mon-check">✓</span>}
                <PokeSprite id={m.speciesId} shiny={m.shiny} size={44} />
                <b className="admin-mon-name">{getSpecies(m.speciesId).name}</b>
                <small>
                  {m.shiny ? '✦ ' : ''}Niv. {m.level} · {m.stars}★
                </small>
                {m.awakening > 0 && <AwakeningPips rank={m.awakening} size={9} />}
                <button
                  className="link-btn"
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (
                      await confirmDialog(`Retirer ${getSpecies(m.speciesId).name} de ${p.pseudo} ?`, {
                        confirmLabel: 'Retirer',
                        danger: true,
                      })
                    )
                      void act(
                        () => api.delete(`/api/admin/players/${id}/pokemon/${m.id}`),
                        'Pokémon retiré',
                      );
                  }}
                >
                  retirer
                </button>
              </div>
            ))}
          </div>
          {p.pokemon.length < p.pokemonMatching && (
            <div className="admin-actions">
              <button
                className="btn btn-ghost small"
                onClick={() => setMonLimit((l) => Math.min(1000, l + 120))}
                disabled={monLimit >= 1000}
              >
                Voir plus (+120)
              </button>
              {monLimit >= 1000 && <small className="hint">1 000 maximum : affine la recherche.</small>}
            </div>
          )}
        </>
      )}

      {sec === 'bag' && <AdminBag id={id} act={act} />}
      {sec === 'ref' && <AdminReferral id={id} pseudo={p.pseudo} act={act} />}

      {sec === 'mod' && !p.isAdmin && (
        <>
          <h5>Modération</h5>
          <div className="admin-actions">
            <button
              className="btn btn-ghost small"
              onClick={() =>
                void act(
                  () => api.post(`/api/admin/players/${id}/ban`, { banned: !p.banned }),
                  p.banned ? 'Réintégré' : 'Suspendu et déconnecté',
                )
              }
            >
              {p.banned ? 'Réintégrer' : 'Suspendre (déconnecte et bloque)'}
            </button>
          </div>
          <label>
            Supprimer ce joueur pour de bon : recopie son pseudo ({p.pseudo})
            <input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} />
          </label>
          <button
            className="btn btn-red small"
            disabled={confirmName !== p.pseudo}
            onClick={() =>
              void act(async () => {
                await api.delete(`/api/admin/players/${id}`);
                onGone();
              }, 'Joueur supprimé')
            }
          >
            Supprimer définitivement
          </button>
        </>
      )}
    </div>
  );
}

/** A player's bag as they see it, and form items to give or take back (Raid items, to test or to make up for a bug) */
function AdminBag({
  id,
  act,
}: {
  id: string;
  act: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const { data } = useQuery({
    queryKey: ['admin-bag', id],
    queryFn: () => api.get<Bag>(`/api/admin/players/${id}/bag`),
  });
  const { data: worn } = useQuery({
    queryKey: ['admin-worn', id],
    queryFn: () =>
      api.get<{
        worn: { id: string; speciesId: number; level: number; stars: number; shiny: boolean; item: string }[];
      }>(`/api/admin/players/${id}/worn-items`),
  });
  const [item, setItem] = useState(FORM_ITEMS[0]!.slug);
  const [qty, setQty] = useState(1);
  if (!data) return <p className="hint">Chargement…</p>;
  return (
    <>
      <BagView bag={data} />
      <h5>Objets de forme portés ({worn?.worn.length ?? '…'})</h5>
      {worn && !worn.worn.length && <p className="hint">Aucun Pokémon ne porte d’objet de forme.</p>}
      <div className="stat-table">
        {worn?.worn.map((w) => (
          <div key={w.id} className="stat-row">
            <span className="stat-name">
              <PokeSprite id={w.speciesId} shiny={w.shiny} size={36} /> {getSpecies(w.speciesId).name}
            </span>
            <span className="stat-users">{FORM_ITEM_BY_SLUG[w.item]?.name ?? w.item}</span>
            <span className="stat-hits">
              Niv. {w.level} · {w.stars}★
            </span>
          </div>
        ))}
      </div>
      <h5>Donner / reprendre un objet de forme (négatif = reprendre)</h5>
      <div className="admin-row">
        <label>
          Objet
          <select value={item} onChange={(e) => setItem(e.target.value)}>
            {FORM_ITEMS.map((i) => (
              <option key={i.slug} value={i.slug}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Quantité
          <input
            type="number"
            min={-999}
            max={999}
            value={qty}
            onChange={(e) => setQty(Number(e.target.value))}
          />
        </label>
      </div>
      <button
        className="btn btn-red small"
        disabled={!qty}
        onClick={() =>
          void act(
            () => api.post(`/api/admin/players/${id}/form-item`, { item, quantity: qty }),
            `${qty > 0 ? 'Donné' : 'Repris'} : ${FORM_ITEM_BY_SLUG[item]?.name}`,
          )
        }
      >
        Appliquer
      </button>
    </>
  );
}

/** The Raid attempts of one player today, and a way to give them back (a number, or all of them) */
function RaidAttempts({
  id,
  act,
}: {
  id: string;
  act: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['admin-raid-attempts', id],
    queryFn: () =>
      api.get<{ attempts: number; perDay: number; nightmare: { attempts: number; perDay: number } }>(
        `/api/admin/players/${id}/raid-attempts`,
      ),
  });
  const give = (amount: number | null, ok: string, nightmare = false) =>
    void act(async () => {
      await api.post(`/api/admin/players/${id}/raid-attempts`, { amount, nightmare });
      await qc.invalidateQueries({ queryKey: ['admin-raid-attempts', id] });
    }, ok);
  return (
    <>
      <h5>
        Raid : {data ? `${data.attempts} / ${data.perDay} tentatives utilisées aujourd’hui` : 'tentatives'}
      </h5>
      <div className="admin-actions">
        <button
          className="btn btn-ghost small"
          disabled={!data?.attempts}
          onClick={() => give(1, '1 tentative redonnée')}
        >
          Redonner 1 tentative
        </button>
        <button
          className="btn btn-red small"
          disabled={!data?.attempts}
          onClick={() => give(null, 'Tentatives du jour remises à zéro')}
        >
          Tout redonner
        </button>
      </div>
      <h5>
        Raid Cauchemar :{' '}
        {data
          ? `${data.nightmare.attempts} / ${data.nightmare.perDay} tentatives utilisées aujourd’hui`
          : 'tentatives'}
      </h5>
      <div className="admin-actions">
        <button
          className="btn btn-ghost small"
          disabled={!data?.nightmare.attempts}
          onClick={() => give(1, '1 tentative Cauchemar redonnée', true)}
        >
          Redonner 1 tentative
        </button>
        <button
          className="btn btn-red small"
          disabled={!data?.nightmare.attempts}
          onClick={() => give(null, 'Tentatives Cauchemar remises à zéro', true)}
        >
          Tout redonner
        </button>
      </div>
    </>
  );
}

/** The Mine digs of one player today, and a way to give them back (a number, or all of them) */
function MineDigs({
  id,
  act,
}: {
  id: string;
  act: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['admin-mine-digs', id],
    queryFn: () => api.get<{ used: number; perDay: number }>(`/api/admin/players/${id}/mine-digs`),
  });
  const give = (amount: number | null, ok: string) =>
    void act(async () => {
      await api.post(`/api/admin/players/${id}/mine-digs`, { amount });
      await qc.invalidateQueries({ queryKey: ['admin-mine-digs', id] });
    }, ok);
  return (
    <>
      <h5>Mine : {data ? `${data.used} / ${data.perDay} fouilles utilisées aujourd’hui` : 'fouilles'}</h5>
      <div className="admin-actions">
        <button
          className="btn btn-ghost small"
          disabled={!data?.used}
          onClick={() => give(1, '1 fouille redonnée')}
        >
          Redonner 1 fouille
        </button>
        <button
          className="btn btn-red small"
          disabled={!data?.used}
          onClick={() => give(null, 'Fouilles du jour remises à zéro')}
        >
          Tout redonner
        </button>
      </div>
    </>
  );
}

/** The PvP Arena attacks of one player today, and a way to give them back */
function ArenaAttacks({
  id,
  act,
}: {
  id: string;
  act: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['admin-arena-attacks', id],
    queryFn: () => api.get<{ used: number; perDay: number }>(`/api/admin/players/${id}/arena-attacks`),
  });
  const give = (amount: number | null, ok: string) =>
    void act(async () => {
      await api.post(`/api/admin/players/${id}/arena-attacks`, { amount });
      await qc.invalidateQueries({ queryKey: ['admin-arena-attacks', id] });
    }, ok);
  return (
    <>
      <h5>
        Arène PvP : {data ? `${data.used} / ${data.perDay} attaques utilisées aujourd’hui` : 'attaques'}
      </h5>
      <div className="admin-actions">
        <button
          className="btn btn-ghost small"
          disabled={!data?.used}
          onClick={() => give(1, '1 attaque redonnée')}
        >
          Redonner 1 attaque
        </button>
        <button
          className="btn btn-red small"
          disabled={!data?.used}
          onClick={() => give(null, 'Attaques du jour redonnées')}
        >
          Tout redonner
        </button>
      </div>
    </>
  );
}

const ARENA_REWARD_LABEL: Record<ArenaRewardId, string> = {
  'arena-league-bronze': 'Ligue Bronze',
  'arena-league-silver': 'Ligue Argent',
  'arena-league-gold': 'Ligue Or',
  'arena-league-master': 'Ligue Maître',
  'arena-champion': 'Champion (1er)',
};

/** What each rank of the PvP Arena, and its champion, win at the end of a season */
function ArenaRewardsCard() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data } = useQuery({
    queryKey: ['admin-arena-rewards'],
    queryFn: () => api.get<ArenaRewards>('/api/admin/settings/arena-rewards'),
  });
  const [draft, setDraft] = useState<ArenaRewards | null>(null);
  const shown = draft ?? data;
  if (!shown) return <div className="settings-card">Chargement…</div>;
  const set = (id: ArenaRewardId, patch: Partial<ArenaRewards[ArenaRewardId]>) =>
    setDraft({ ...shown, [id]: { ...shown[id], ...patch } });
  const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
  const save = async () => {
    try {
      await api.post('/api/admin/settings/arena-rewards', shown);
      toast('Récompenses enregistrées.', 'success');
      await qc.invalidateQueries({ queryKey: ['admin-arena-rewards'] });
      setDraft(null);
      await qc.invalidateQueries({ queryKey: ['achievements'] });
      await qc.invalidateQueries({ queryKey: ['admin-log'] });
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  return (
    <div className="settings-card admin-panel">
      <h4>🎁 Arène PvP : récompenses de fin de saison</h4>
      <p className="hint">
        Données à chaque fin de saison, selon les points atteints. Elles s’additionnent : un joueur en ligue
        Or reçoit celles de Bronze, d’Argent et d’Or ; le Champion reçoit la sienne en plus de celles de sa
        ligue.
      </p>
      <div className="arena-rewards">
        <table>
          <thead>
            <tr>
              <th>Rang</th>
              <th>Pokédollars</th>
              {BALL_TYPES.map((b) => (
                <th key={b}>{BALLS[b].label}</th>
              ))}
              <th>🎟 Jetons</th>
            </tr>
          </thead>
          <tbody>
            {ARENA_REWARD_IDS.map((id) => (
              <tr key={id}>
                <th>{ARENA_REWARD_LABEL[id]}</th>
                <td>
                  <input
                    type="number"
                    min={0}
                    aria-label={`${ARENA_REWARD_LABEL[id]} : Pokédollars`}
                    value={shown[id].pokedollars}
                    onChange={(e) => set(id, { pokedollars: num(e.target.value) })}
                  />
                </td>
                {BALL_TYPES.map((b) => (
                  <td key={b}>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      aria-label={`${ARENA_REWARD_LABEL[id]} : ${BALLS[b].label}`}
                      value={shown[id].balls[b] ?? 0}
                      onChange={(e) => set(id, { balls: { ...shown[id].balls, [b]: num(e.target.value) } })}
                    />
                  </td>
                ))}
                <td>
                  <input
                    type="number"
                    min={0}
                    aria-label={`${ARENA_REWARD_LABEL[id]} : jetons d’arène`}
                    value={shown[id].tokens ?? 0}
                    onChange={(e) => set(id, { tokens: num(e.target.value) })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="admin-actions">
        <button className="btn btn-red small" disabled={!draft} onClick={() => void save()}>
          Enregistrer
        </button>
        <button className="btn btn-ghost small" disabled={!draft} onClick={() => setDraft(null)}>
          Annuler
        </button>
      </div>
    </div>
  );
}

const WEIGHT_LABEL = {
  w1: 'Plaques (les plus rares)',
  w2: 'Méga-Gemmes',
  w3: 'Masques, Rouleaux, Orbe Vert…',
  w4: 'Orbes de Sinnoh, Gracidée… (les plus courants)',
} as const;

/** What the Arena market sells: Balls and Baies (per season), and the daily stall of form items (priced by rarity) */
function ArenaShopCard() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data } = useQuery({
    queryKey: ['admin-arena-shop'],
    queryFn: () => api.get<ArenaShop>('/api/admin/settings/arena-shop'),
  });
  const [draft, setDraft] = useState<ArenaShop | null>(null);
  const shown = draft ?? data;
  if (!shown) return <div className="settings-card">Chargement…</div>;
  const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
  const save = async () => {
    try {
      await api.post('/api/admin/settings/arena-shop', shown);
      toast('Marché enregistré.', 'success');
      setDraft(null);
      await qc.invalidateQueries({ queryKey: ['admin-arena-shop'] });
      await qc.invalidateQueries({ queryKey: ['arena'] });
      await qc.invalidateQueries({ queryKey: ['admin-log'] });
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  const forms = shown.forms;
  const setForms = (patch: Partial<ArenaShop['forms']>) =>
    setDraft({ ...shown, forms: { ...forms, ...patch } });
  return (
    <div className="settings-card admin-panel">
      <h4>🛒 Arène PvP : marché</h4>
      <p className="hint">
        Payé en jetons d’arène (3 par victoire, 1 par défaite ; un reroll en coûte 10 pour 8 000 ₽, soit
        environ 800 ₽ le jeton).
      </p>
      <h5>Étal du jour : objets de forme</h5>
      <p className="hint">
        Chaque jour à minuit, de nouveaux objets tirés au hasard parmi les {FORM_ITEMS.length} (les mêmes pour
        tous). Prix selon leur rareté au Raid.
      </p>
      <div className="admin-row">
        <label className="check">
          <input
            type="checkbox"
            checked={forms.enabled}
            onChange={(e) => setForms({ enabled: e.target.checked })}
          />{' '}
          Étal ouvert
        </label>
        <label>
          Objets par jour
          <input
            type="number"
            min={1}
            max={30}
            value={forms.stock}
            onChange={(e) => setForms({ stock: num(e.target.value) })}
          />
        </label>
        <label>
          Achats par objet et par jour
          <input
            type="number"
            min={1}
            max={10}
            value={forms.perDay}
            onChange={(e) => setForms({ perDay: num(e.target.value) })}
          />
        </label>
      </div>
      <div className="admin-row">
        {(Object.keys(WEIGHT_LABEL) as (keyof typeof WEIGHT_LABEL)[]).map((w) => (
          <label key={w}>
            {WEIGHT_LABEL[w]} (jetons)
            <input
              type="number"
              min={1}
              value={forms.prices[w]}
              onChange={(e) => setForms({ prices: { ...forms.prices, [w]: num(e.target.value) } })}
            />
          </label>
        ))}
      </div>
      <div className="admin-actions">
        <button className="btn btn-red small" disabled={!draft} onClick={() => void save()}>
          Enregistrer
        </button>
        <button className="btn btn-ghost small" disabled={!draft} onClick={() => setDraft(null)}>
          Annuler
        </button>
      </div>
    </div>
  );
}

/** When the PvP Arena's ranking starts again, and attacks given back to everybody */
/** How many PvP attacks a player has each day */
function AttacksPerDay() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data } = useQuery({
    queryKey: ['admin-arena-attacks-per-day'],
    queryFn: () => api.get<{ perDay: number }>('/api/admin/settings/arena-attacks'),
  });
  const [draft, setDraft] = useState<number | null>(null);
  if (!data) return null;
  const value = draft ?? data.perDay;
  const save = async () => {
    try {
      await api.post('/api/admin/settings/arena-attacks', { perDay: value });
      toast('Attaques par jour enregistrées : actif tout de suite.', 'success');
      setDraft(null);
      for (const k of ['admin-arena-attacks-per-day', 'arena', 'admin-log'])
        await qc.invalidateQueries({ queryKey: [k] });
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  return (
    <div className="admin-row">
      <label>
        Attaques par jour et par joueur
        <input
          type="number"
          min={1}
          max={50}
          value={value}
          onChange={(e) => setDraft(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
        />
        <small className="hint">
          Par défaut : {PVP.attacksPerDay}. Un même adversaire une fois par jour.
        </small>
      </label>
      <button
        className="btn btn-red small"
        disabled={draft === null || draft === data.perDay}
        onClick={() => void save()}
      >
        Enregistrer
      </button>
    </div>
  );
}

function ArenaCard() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data } = useQuery({
    queryKey: ['admin-settings-arena'],
    queryFn: () => api.get<{ endsAt: string; days: number }>('/api/admin/settings/arena'),
  });
  // The field of the browser works in local time
  const local = (iso: string) => {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  };
  const [draft, setDraft] = useState<{ end: string; days: number } | null>(null);
  useEffect(() => {
    if (data && !draft) setDraft({ end: local(data.endsAt), days: data.days });
  }, [data, draft]);
  if (!data || !draft) return <div className="settings-card">Chargement…</div>;
  const send = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast(ok, 'success');
      setDraft(null);
      await qc.invalidateQueries({ queryKey: ['admin-settings-arena'] });
      await qc.invalidateQueries({ queryKey: ['arena'] });
      await qc.invalidateQueries({ queryKey: ['admin-log'] });
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  return (
    <div className="settings-card admin-panel">
      <h4>⚔ Arène PvP : saison du classement</h4>
      <AttacksPerDay />
      <p className="hint">
        À la remise à zéro, les points repartent à zéro et le 1er devient Champion de l’Arène. Les saisons
        suivantes durent le nombre de jours indiqué.
      </p>
      <div className="admin-row">
        <label>
          Prochaine remise à zéro
          <input
            type="datetime-local"
            value={draft.end}
            onChange={(e) => setDraft({ ...draft, end: e.target.value })}
          />
        </label>
        <label>
          Durée des saisons suivantes (jours)
          <input
            type="number"
            min={1}
            max={60}
            value={draft.days}
            onChange={(e) => setDraft({ ...draft, days: Number(e.target.value) })}
          />
        </label>
      </div>
      <div className="admin-actions">
        <button
          className="btn btn-red small"
          disabled={!draft.end}
          onClick={() =>
            void send(
              () =>
                api.post('/api/admin/settings/arena', {
                  endsAt: new Date(draft.end).toISOString(),
                  days: draft.days,
                }),
              'Saison enregistrée.',
            )
          }
        >
          Enregistrer
        </button>
        <button
          className="btn btn-blue small"
          onClick={() =>
            void send(() => api.post('/api/admin/arena/attacks', {}), 'Attaques du jour redonnées à tous.')
          }
        >
          Redonner les attaques à tous
        </button>
      </div>
    </div>
  );
}

/** Ends at once the constructions running in a player's city (town hall and buildings) */
function FinishWorks({
  id,
  act,
}: {
  id: string;
  act: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  return (
    <>
      <h5>Monde : constructions</h5>
      <div className="admin-actions">
        <button
          className="btn btn-blue small"
          onClick={() =>
            void act(async () => {
              const r = await api.post<{ finished: number }>(`/api/admin/players/${id}/finish-works`, {});
              if (!r.finished) throw new ApiError(400, 'Aucun chantier en cours.');
            }, 'Chantiers terminés')
          }
        >
          Terminer les chantiers en cours
        </button>
      </div>
    </>
  );
}

/** Gives a player a filleul by hand (a friend they brought before the sponsorship existed) */
function AdminReferral({
  id,
  pseudo,
  act,
}: {
  id: string;
  pseudo: string;
  act: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const [kid, setKid] = useState('');
  const [validate, setValidate] = useState(true);
  const [welcome, setWelcome] = useState(false);
  const { data } = useQuery({
    queryKey: ['admin-referral', id],
    queryFn: () =>
      api.get<{
        referrals: { pseudo: string; validated: boolean }[];
        validated: number;
        sponsor: string | null;
      }>(`/api/admin/players/${id}/referral`),
  });
  const qc = useQueryClient();
  return (
    <>
      <h5>Ajouter un filleul à {pseudo}</h5>
      <p className="hint">
        Pour un ami amené avant la mise à jour. « Valider tout de suite » paie le parrain (récompense + palier
        éventuel) sans attendre Kanto et Johto ; le cadeau de bienvenue du filleul est à part.
      </p>
      <label>
        Pseudo du filleul
        <input value={kid} onChange={(e) => setKid(e.target.value)} maxLength={24} />
      </label>
      <label className="check">
        <input type="checkbox" checked={validate} onChange={(e) => setValidate(e.target.checked)} /> Valider
        tout de suite (payer le parrain)
      </label>
      <label className="check">
        <input type="checkbox" checked={welcome} onChange={(e) => setWelcome(e.target.checked)} /> Donner
        aussi le cadeau de bienvenue au filleul
      </label>
      <button
        className="btn btn-red small"
        disabled={kid.trim().length < 2}
        onClick={() =>
          void act(async () => {
            await api.post(`/api/admin/players/${id}/referral`, { pseudo: kid, validate, welcome });
            setKid('');
            await qc.invalidateQueries({ queryKey: ['admin-referral', id] });
          }, 'Filleul ajouté')
        }
      >
        Ajouter le filleul
      </button>
      <h5>
        Filleuls actuels ({data?.validated ?? 0} validé{(data?.validated ?? 0) > 1 ? 's' : ''})
      </h5>
      {data?.sponsor && <p className="hint">Parrainé par {data.sponsor}.</p>}
      <ul className="referral-kids">
        {(data?.referrals ?? []).map((r) => (
          <li key={r.pseudo}>
            <b>{r.pseudo}</b>
            <span>{r.validated ? 'Validé ✓' : 'En cours'}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

// ---- World ----------------------------------------------------------------------------------------------------------
interface RealmBoss {
  realm: number;
  name: string;
  boss: { x: number; y: number; hp: number; maxHp: number; endsAt: string } | null;
  nextAt: string | null;
}
function WorldAdmin() {
  const qc = useQueryClient();
  const { toast } = useUi();
  const { data } = useQuery({
    queryKey: ['admin-boss'],
    queryFn: () => api.get<{ realms: RealmBoss[] }>('/api/admin/world/bosses'),
    refetchInterval: 10_000,
  });
  const act = async (path: string, realm: number, ok: string) => {
    try {
      await api.post(path, { realm });
      toast(ok, 'success');
      await qc.invalidateQueries({ queryKey: ['admin-boss'] });
    } catch (x) {
      toast(err(x), 'error');
    }
  };
  return (
    <>
      {data?.realms.map((r) => (
        <div key={r.realm} className="settings-card admin-panel">
          <h4>Boss : {r.name}</h4>
          <small>
            {r.boss
              ? `Un boss est sur la carte en (${r.boss.x}, ${r.boss.y}) : ${nf(r.boss.hp)} / ${nf(r.boss.maxHp)} PV, repart ${when(r.boss.endsAt)}.`
              : `Aucun boss sur la carte. Prochain prévu : ${when(r.nextAt)} (seulement si des joueurs y vivent).`}
          </small>
          <div className="admin-row">
            <button
              className="btn btn-red small"
              disabled={!!r.boss}
              onClick={() => void act('/api/admin/world/boss/spawn', r.realm, 'Boss envoyé')}
            >
              Faire apparaître un boss
            </button>
            <button
              className="btn small"
              disabled={!r.boss}
              onClick={() => void act('/api/admin/world/boss/end', r.realm, 'Boss retiré')}
            >
              Retirer le boss
            </button>
          </div>
        </div>
      ))}
    </>
  );
}

// ---- Log ----------------------------------------------------------------------------------------------------------
// ---- Statistics: what players use ---------------------------------------------------------------------------------
const FEATURE_LABEL: Record<string, string> = {
  'view:balls': 'Page Balls',
  'view:collection': 'Page Collection',
  'view:grass': 'Page Hautes herbes',
  'view:gyms': 'Page Arènes',
  'view:tower': 'Page Tour de Combat',
  'view:raid': 'Page Raid',
  'view:world': 'Page Monde',
  'view:guild': 'Page Guilde',
  'view:pokedex': 'Page Pokédex',
  'view:talents': 'Page Talents',
  'view:mine': 'Page Mine',
  'view:ranking': 'Page Classements',
  'view:profile': 'Page Profil',
  'view:settings': 'Page Réglages',
  'view:bag': 'Page Sac',
  'act:gacha/open': 'Ouvrir des Balls',
  'act:shop/buy': 'Acheter des Balls',
  'act:pve/grass': 'Combats : Hautes herbes',
  'act:pve/gym': 'Combats : Arènes',
  'act:pve/tower': 'Combats : Tour',
  'act:pve/team': 'Choisir l’équipe de combat',
  'act:raid/lobby': 'Raid : salons (créer, rejoindre, lancer)',
  'act:raid/result': 'Raid : résultats vus',
  'act:world/march': 'Monde : envoyer une armée',
  'act:world/rally': 'Monde : ralliements',
  'act:world/build': 'Monde : constructions',
  'act:mining/start': 'Mine : creuser',
  'act:collection/fuse': 'Fusionner',
  'act:collection/fuse-auto': 'Fusion automatique',
  'act:collection/release': 'Relâcher des Pokémon',
  'act:collection/form': 'Formes (objets de Raid)',
  'act:collection/evolve': 'Évolutions au choix',
  'act:guild/help': 'Guilde : aider un chantier',
  'act:guild/gift': 'Guilde : dons',
  'act:player/daily': 'Cadeau quotidien',
  'act:pokedex/milestone': 'Pokédex : paliers',
  'act:achievements/equip': 'Équiper un titre',
};
const featureLabel = (f: string) => {
  if (f.startsWith('mon:')) return getSpecies(Number(f.slice(4))).name;
  if (f.startsWith('talent:')) return talentName(f.slice(7));
  return featureLabelOf(f);
};
const featureLabelOf = (f: string) =>
  FEATURE_LABEL[f] ?? f.replace(/^(view|act):/, (m) => (m === 'view:' ? 'Page ' : ''));

function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <span className="stat-spark" aria-hidden>
      {values.map((v, i) => (
        <i key={i} style={{ height: `${Math.max(6, (v / max) * 100)}%`, opacity: v ? 1 : 0.25 }} />
      ))}
    </span>
  );
}

/** Who might be playing with a script: pace of the actions, farming of the tall grass, no page ever opened */
function Suspects() {
  const [days, setDays] = useState(1);
  const { data } = useQuery({
    queryKey: ['admin-suspects', days],
    queryFn: () =>
      api.get<{
        suspects: {
          userId: string;
          pseudo: string;
          days: number;
          actions: number;
          grass: number;
          hours: number;
          meanMs: number;
          cv: number;
          minMs: number;
          fast: number;
          views: number;
          agents: { ua: string; at: string }[];
          swaps: number;
          swapsFast: number;
          swapMeanMs: number;
          flags: string[];
          score: number;
        }[];
      }>(`/api/admin/stats/suspects?days=${days}`),
    refetchInterval: 60_000,
  });
  const list = data?.suspects ?? [];
  return (
    <div className="settings-card admin-panel">
      <h4>🕵️ Activité suspecte (scripts)</h4>
      <p className="hint">
        Repère les comptes dont le rythme ressemble à un script : actions plus rapides que 0,4 s, rythme trop
        régulier, activité presque 24 h sur 24, beaucoup de combats de Hautes herbes, ou jamais une page du
        jeu ouverte. Le mode Auto du jeu est lui-même très régulier : un rythme régulier seul n’est qu’un
        indice. Les comptes admin sont exclus.
      </p>
      <div className="admin-actions">
        {[1, 3, 7].map((d) => (
          <button
            key={d}
            className={`btn small ${days === d ? 'btn-red' : 'btn-ghost'}`}
            onClick={() => setDays(d)}
          >
            {d === 1 ? 'Aujourd’hui' : `${d} jours`}
          </button>
        ))}
      </div>
      {!list.length && <p className="hint">Rien à signaler pour l’instant.</p>}
      <div className="suspect-list">
        {list.map((p) => (
          <div key={p.userId} className={`suspect-row ${p.score >= 4 ? 'high' : p.score >= 2 ? 'mid' : ''}`}>
            <div className="suspect-head">
              <b>{p.pseudo}</b>
              <span className="suspect-score" title="Score de suspicion">
                {p.score}
              </span>
            </div>
            <small>
              {p.actions.toLocaleString('fr-FR')} actions · {p.grass.toLocaleString('fr-FR')} combats herbes ·{' '}
              {p.hours} h actives · écart moyen {p.meanMs ? `${(p.meanMs / 1000).toFixed(1)} s` : '—'}{' '}
              (régularité {p.cv}) · plus court {p.minMs} ms · {p.views} pages ouvertes · {p.swaps} changements
              de Pokémon
              {p.swaps > 1
                ? ` (${p.swapsFast} en moins de 3 s, écart moyen ${(p.swapMeanMs / 1000).toFixed(1)} s)`
                : ''}
            </small>
            <small className="suspect-ua">
              {p.agents.length
                ? p.agents.map((a) => <div key={a.ua}>🖥 {a.ua}</div>)
                : 'User-agent : pas encore vu'}
            </small>
            <div className="suspect-flags">
              {p.flags.length ? (
                p.flags.map((f) => <span key={f}>{f}</span>)
              ) : (
                <span className="ok">RAS</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** What players open and do: pages and actions, by number of different players, over a few days */
function Stats() {
  const [days, setDays] = useState(7);
  const { data } = useQuery({
    queryKey: ['admin-stats', days],
    queryFn: () =>
      api.get<{
        days: number;
        today: string;
        registered: number;
        partners: { speciesId: number; players: number; shiny: number }[];
        withPartner: number;
        activePeriod: number;
        activeByDay: { day: string; users: number }[];
        features: { feature: string; users: number; hits: number; byDay: number[] }[];
      }>(`/api/admin/stats?days=${days}`),
    refetchInterval: 30_000,
  });
  if (!data) return <div className="settings-card">Chargement…</div>;
  const pages = data.features.filter((f) => f.feature.startsWith('view:'));
  const actions = data.features.filter((f) => f.feature.startsWith('act:'));
  const mons = data.features.filter((f) => f.feature.startsWith('mon:')).slice(0, 25);
  const talents = data.features.filter((f) => f.feature.startsWith('talent:')).slice(0, 20);
  const maxDay = Math.max(1, ...data.activeByDay.map((d) => d.users));
  const todayUsers = data.activeByDay.find((d) => d.day === data.today)?.users ?? 0;
  const table = (title: string, rows: typeof data.features) => (
    <div className="settings-card admin-panel">
      <h4>{title}</h4>
      {!rows.length && <p className="hint">Pas encore de données.</p>}
      <div className="stat-table">
        {rows.map((f) => (
          <div key={f.feature} className="stat-row">
            <span className="stat-name">
              {f.feature.startsWith('mon:') && <PokeSprite id={Number(f.feature.slice(4))} size={28} />}{' '}
              {featureLabel(f.feature)}
            </span>
            <span className="stat-bar">
              <i style={{ width: `${data.activePeriod ? (f.users / data.activePeriod) * 100 : 0}%` }} />
            </span>
            <span className="stat-users" title="Joueurs différents">
              {f.users}{' '}
              <small>({data.activePeriod ? Math.round((f.users / data.activePeriod) * 100) : 0} %)</small>
            </span>
            <span className="stat-hits" title="Nombre d’utilisations">
              ×{f.hits.toLocaleString('fr-FR')}
            </span>
            <Spark values={f.byDay} />
          </div>
        ))}
      </div>
    </div>
  );
  return (
    <>
      <div className="settings-card admin-panel">
        <h4>📊 Ce qu’utilisent les joueurs</h4>
        <div className="admin-actions">
          {[1, 7, 30].map((d) => (
            <button
              key={d}
              className={`btn small ${days === d ? 'btn-red' : 'btn-ghost'}`}
              onClick={() => setDays(d)}
            >
              {d === 1 ? 'Aujourd’hui' : `${d} jours`}
            </button>
          ))}
        </div>
        <div className="admin-preview">
          <div>
            <small>Joueurs actifs ({days === 1 ? 'aujourd’hui' : `${days} j`})</small>
            <b>{data.activePeriod}</b>
          </div>
          <div>
            <small>Actifs aujourd’hui</small>
            <b>{todayUsers}</b>
          </div>
          <div>
            <small>Inscrits</small>
            <b>{data.registered}</b>
          </div>
          <div>
            <small>Moyenne par jour</small>
            <b>{Math.round(data.activeByDay.reduce((s, d) => s + d.users, 0) / data.days)}</b>
          </div>
        </div>
        <h5>Joueurs actifs par jour</h5>
        <div className={`stat-days ${data.activeByDay.length > 14 ? 'many' : ''}`}>
          {data.activeByDay.map((d) => (
            <div key={d.day} title={`${d.day} : ${d.users}`}>
              <i style={{ height: `${Math.max(4, (d.users / maxDay) * 100)}%` }} />
              <small>{d.day.slice(5)}</small>
            </div>
          ))}
        </div>
        <p className="hint">
          Seules les pages ouvertes et les actions qui changent le jeu sont comptées (pas de contenu, pas de
          messages), et les comptes admin sont exclus. Un joueur compte une fois par fonctionnalité, quel que
          soit le nombre de clics. Les données sont gardées 3 mois.
        </p>
      </div>
      <Suspects />
      {table('Pages ouvertes', pages)}
      {table('Actions', actions)}
      {table('Pokémon les plus utilisés en combat (top 25)', mons)}
      <div className="settings-card admin-panel">
        <h4>🤝 Pokémon choisis comme Partenaire (top 30)</h4>
        <p className="hint">
          Le Partenaire est le Pokémon affiché sur le profil du joueur. C’est l’état actuel de tous les
          comptes (pas une période) : {data.withPartner} joueur{data.withPartner > 1 ? 's' : ''} sur{' '}
          {data.registered} en ont un.
        </p>
        {!data.partners.length && <p className="hint">Personne n’a encore choisi de partenaire.</p>}
        <div className="stat-table">
          {data.partners.map((p) => (
            <div key={p.speciesId} className="stat-row">
              <span className="stat-name">
                <PokeSprite id={p.speciesId} size={28} /> {getSpecies(p.speciesId).name}
              </span>
              <span className="stat-bar">
                <i style={{ width: `${data.withPartner ? (p.players / data.withPartner) * 100 : 0}%` }} />
              </span>
              <span className="stat-users" title="Joueurs qui l’ont comme partenaire">
                {p.players}{' '}
                <small>({data.withPartner ? Math.round((p.players / data.withPartner) * 100) : 0} %)</small>
              </span>
              <span className="stat-hits" title="Dont chromatiques">
                {p.shiny ? `✦ ${p.shiny}` : ''}
              </span>
            </div>
          ))}
        </div>
      </div>
      {table('Talents de partenaire les plus utilisés (top 20)', talents)}
    </>
  );
}

// ---- What players use in the PvP Arena ----------------------------------------------------------------------------
interface UsageCount<K> {
  key: K;
  n: number;
  wins: number;
  players: number;
}
interface ArenaUsageData {
  sample: number;
  wins: number;
  withoutPartner: number;
  species: UsageCount<number>[];
  partners: UsageCount<number>[];
  attacks: UsageCount<string>[];
  players: { userId: string; pseudo: string; teams: number; wins: number }[];
  recent: {
    id: number;
    at: string;
    pseudo: string;
    opponent: string;
    won: boolean;
    team: { speciesId: number; attacks: string[] }[];
    partner: number | null;
  }[];
}
const attackName = (slug: string) => damageAttack(slug)?.name ?? slug;

function ArenaUsage() {
  const [side, setSide] = useState<'attack' | 'defense'>('attack');
  const [period, setPeriod] = useState<'season' | 'all'>('season');
  const [userId, setUserId] = useState('');
  const params = new URLSearchParams({ side, period });
  if (userId) params.set('userId', userId);
  const { data } = useQuery({
    queryKey: ['admin-arena-usage', side, period, userId],
    queryFn: () => api.get<ArenaUsageData>(`/api/admin/arena/usage?${params.toString()}`),
    placeholderData: (prev) => prev,
  });
  const attacking = side === 'attack';
  const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
  const rows = <K extends number | string>(
    title: string,
    list: UsageCount<K>[],
    name: (key: K) => string,
    sprite: boolean,
  ) => (
    <>
      <h5>{title}</h5>
      {!list.length && <p className="hint">Pas encore de données.</p>}
      <div className="stat-table">
        {list.map((x) => (
          <div key={x.key} className="stat-row">
            <span className="stat-name">
              {sprite && <PokeSprite id={Number(x.key)} size={28} />} {name(x.key)}
            </span>
            <span className="stat-bar">
              <i style={{ width: `${pct(x.n, data!.sample)}%` }} />
            </span>
            <span className="stat-users" title="Équipes qui l’emmènent">
              {x.n} <small>({pct(x.n, data!.sample)} %)</small>
            </span>
            <span className="stat-hits" title="Joueurs différents">
              {x.players} joueur{x.players > 1 ? 's' : ''}
            </span>
            <span className="stat-hits" title="Victoires de ces combats">
              {attacking ? `${pct(x.wins, x.n)} % gagnés` : ''}
            </span>
          </div>
        ))}
      </div>
    </>
  );
  return (
    <div className="settings-card admin-panel gym-clears">
      <h4>🏟 Ce que les joueurs utilisent dans l’Arène PvP</h4>
      <div className="admin-row">
        <label>
          Équipes
          <select value={side} onChange={(e) => setSide(e.target.value as typeof side)}>
            <option value="attack">Attaque (combats joués)</option>
            <option value="defense">Défense (en place maintenant)</option>
          </select>
        </label>
        {attacking && (
          <label>
            Période
            <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
              <option value="season">Saison en cours</option>
              <option value="all">Tous les combats</option>
            </select>
          </label>
        )}
        <label>
          Joueur
          <select value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">Tous les joueurs</option>
            {data?.players.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.pseudo}
                {attacking ? ` (${p.teams} combat${p.teams > 1 ? 's' : ''})` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!data && <p className="hint">Chargement…</p>}
      {data && (
        <>
          <p className="hint">
            {data.sample} {attacking ? 'combat' : 'équipe'}
            {data.sample > 1 ? 's' : ''}
            {attacking && data.sample > 0 ? ` · ${pct(data.wins, data.sample)} % gagnés par l’attaquant` : ''}
            {data.sample > 0 ? ` · sans partenaire : ${pct(data.withoutPartner, data.sample)} %` : ''}. Les
            comptes admin ne sont pas comptés.
          </p>
          {rows('Pokémon', data.species, (id) => getSpecies(id).name, true)}
          {rows(
            'Partenaires (talent)',
            data.partners,
            (id) => `${getSpecies(id).name} · ${talentName(arenaTalent(id).slug)}`,
            true,
          )}
          {rows('Attaques', data.attacks, attackName, false)}
          {attacking && data.recent.length > 0 && (
            <>
              <h5>Derniers combats</h5>
              <div className="gc-list">
                {data.recent.map((r) => (
                  <div key={r.id} className={`gc-row ${r.won ? 'won' : 'lost'}`}>
                    <div className="gc-who">
                      <b>
                        {new Date(r.at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}
                      </b>
                      <small>
                        {new Date(r.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                      </small>
                    </div>
                    <div className="gc-gym">
                      <b>{r.pseudo}</b>
                      <small>
                        contre {r.opponent} · {r.won ? 'victoire' : 'défaite'}
                      </small>
                    </div>
                    <div className="gc-team">
                      {r.team.map((m, i) => (
                        <span
                          key={i}
                          title={`${getSpecies(m.speciesId).name} : ${m.attacks.map(attackName).join(', ')}`}
                        >
                          <PokeSprite id={m.speciesId} size={40} />
                        </span>
                      ))}
                    </div>
                    <div className="gc-partner">
                      {r.partner !== null ? (
                        <span title={getSpecies(r.partner).name}>
                          <PokeSprite id={r.partner} size={34} />
                          <small>{talentName(arenaTalent(r.partner).slug)}</small>
                        </span>
                      ) : (
                        <small className="hint">pas de partenaire</small>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

// ---- Settings (changed live, no release needed) -------------------------------------------------------------------
const PREVIEW_FLOORS = [50, 100, 101, 110, 125, 150, 200, 300];

type SettingsTab = 'general' | 'economy' | 'raid' | 'tower' | 'arena';
const SETTINGS_TABS: [SettingsTab, string][] = [
  ['general', 'Général'],
  ['economy', 'Économie'],
  ['raid', 'Raids'],
  ['tower', 'Tour'],
  ['arena', 'Arène PvP'],
];

/** The Raids' settings: the daily Raid and the Nightmare, one tab each */
function RaidSettings() {
  const [raid, setRaid] = useState<'daily' | 'nightmare'>('daily');
  return (
    <>
      <div className="difficulty-switch">
        <button className={raid === 'daily' ? 'active' : ''} onClick={() => setRaid('daily')}>
          <HardIcon /> Raid du jour
        </button>
        <button
          className={`nightmare ${raid === 'nightmare' ? 'active' : ''}`}
          onClick={() => setRaid('nightmare')}
        >
          <ExtremeIcon /> Raid Cauchemar
        </button>
      </div>
      {raid === 'daily' ? <RaidCard /> : <NightmareCard />}
    </>
  );
}

/** The live settings of the game, by theme */
/** Every value set in the admin panel, as JSON: copied and downloaded, to give to Claude */
function ExportSettingsButton() {
  const toast = useUi((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const data = await api.get<unknown>('/api/admin/settings/export');
      const text = JSON.stringify(data, null, 2);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      a.download = `pokeranch-reglages-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      const copied = await navigator.clipboard?.writeText(text).then(
        () => true,
        () => false,
      );
      toast(copied ? 'Réglages téléchargés et copiés.' : 'Réglages téléchargés.', 'success');
    } catch (e) {
      toast(err(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button className="btn btn-blue admin-export" disabled={busy} onClick={() => void run()}>
      📋 Exporter tous les réglages
    </button>
  );
}

function Settings() {
  const [tab, setTab] = useState<SettingsTab>('general');
  return (
    <>
      <ExportSettingsButton />
      <nav className="admin-subtabs" aria-label="Réglages">
        {SETTINGS_TABS.map(([k, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === 'general' && (
        <>
          <AnnouncementsCard />
          <ModesCard />
          <PresenceCard />
        </>
      )}
      {tab === 'economy' && (
        <>
          <BallPricesCard />
          <DailyCard />
          <AwakeningCard />
        </>
      )}
      {tab === 'raid' && <RaidSettings />}
      {tab === 'tower' && <TowerCard />}
      {tab === 'arena' && (
        <>
          <ArenaCard />
          <ArenaRewardsCard />
          <ArenaShopCard />
        </>
      )}
    </>
  );
}

/** What each awakening rank costs (the gauge to fill in XP, and the Baies), editable live */
function AwakeningCard() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data } = useQuery({
    queryKey: ['admin-settings-awakening'],
    queryFn: () =>
      api.get<{ tuning: AwakeningTuning; defaults: AwakeningTuning }>('/api/admin/settings/awakening'),
  });
  const [draft, setDraft] = useState<AwakeningTuning | null>(null);
  useEffect(() => {
    if (data && !draft) setDraft(data.tuning);
  }, [data, draft]);
  if (!data || !draft) return <div className="settings-card">Chargement…</div>;
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.tuning);
  const invalid =
    [...draft.xp, ...draft.baies].some((n) => !Number.isInteger(n) || n < 0) ||
    draft.xp.some((n) => n < 1 || n > AWAKENING_LIMITS.maxXp) ||
    draft.baies.some((n) => n > AWAKENING_LIMITS.maxBaies) ||
    !Number.isInteger(draft.minStars) ||
    draft.minStars < 1 ||
    draft.minStars > FUSION.maxStars ||
    !(draft.bonusPerRank >= 0 && draft.bonusPerRank <= AWAKENING_LIMITS.maxBonusPerRank);
  const send = async (path: string, body?: object) => {
    try {
      const r = await api.post<{ tuning: AwakeningTuning }>(path, body ?? {});
      setDraft(r.tuning);
      toast('Réglage enregistré : actif tout de suite pour les joueurs.', 'success');
      await qc.invalidateQueries({ queryKey: ['admin-settings-awakening'] });
      await qc.invalidateQueries({ queryKey: ['awakening-tuning'] });
      await qc.invalidateQueries({ queryKey: ['admin-log'] });
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  const set = (key: 'xp' | 'baies', i: number, v: number) =>
    setDraft({ ...draft, [key]: draft[key].map((x, j) => (j === i ? v : x)) });
  return (
    <div className="settings-card admin-panel">
      <h4>✺ Éveil : étoiles, bonus de stats, jauge et coût des rangs</h4>
      <p className="hint">
        Un Pokémon avec assez d’étoiles et niveau 100 remplit une jauge avec l’XP qu’il gagne ; quand elle est
        pleine, le joueur peut l’éveiller contre des Baies ({AWAKENING.maxRank} rangs). Une jauge déjà
        commencée garde ses points si tu changes le coût.
      </p>
      <div className="admin-row">
        <label>
          Étoiles nécessaires (1 à {FUSION.maxStars})
          <input
            type="number"
            min={1}
            max={FUSION.maxStars}
            step={1}
            value={draft.minStars}
            onChange={(e) => setDraft({ ...draft, minStars: Number(e.target.value) })}
          />
        </label>
        <label>
          Bonus de stats par rang (en %)
          <input
            type="number"
            min={0}
            max={AWAKENING_LIMITS.maxBonusPerRank * 100}
            step={0.5}
            value={Math.round(draft.bonusPerRank * 1000) / 10}
            onChange={(e) => setDraft({ ...draft, bonusPerRank: Number(e.target.value) / 100 })}
          />
        </label>
      </div>
      <p className="hint">
        Chaque rang multiplie les stats par {Math.round((1 + draft.bonusPerRank) * 100) / 100} (les rangs se
        cumulent) : au rang {AWAKENING.maxRank}, ×
        {Math.round((1 + draft.bonusPerRank) ** AWAKENING.maxRank * 100) / 100} les stats, en plus du bonus
        des étoiles. Le bonus s’applique tout de suite à la puissance et aux combats, pour tous les joueurs.
      </p>
      <div className="admin-awaken-grid">
        <div className="admin-awaken-line head">
          <span />
          <b>Jauge à remplir (XP)</b>
          <b>Coût (Baies)</b>
        </div>
        {draft.xp.map((_, i) => (
          <div key={i} className="admin-awaken-line">
            <span>Rang {i + 1}</span>
            <input
              type="number"
              min={1}
              max={AWAKENING_LIMITS.maxXp}
              step={1000}
              value={draft.xp[i]}
              aria-invalid={!(draft.xp[i]! >= 1 && draft.xp[i]! <= AWAKENING_LIMITS.maxXp)}
              onChange={(e) => set('xp', i, Number(e.target.value))}
            />
            <input
              type="number"
              min={0}
              max={AWAKENING_LIMITS.maxBaies}
              step={100}
              value={draft.baies[i]}
              aria-invalid={!(draft.baies[i]! >= 0 && draft.baies[i]! <= AWAKENING_LIMITS.maxBaies)}
              onChange={(e) => set('baies', i, Number(e.target.value))}
            />
            {(draft.xp[i]! > AWAKENING_LIMITS.maxXp || draft.baies[i]! > AWAKENING_LIMITS.maxBaies) && (
              <small className="admin-awaken-error">
                Trop grand : {draft.xp[i]! > AWAKENING_LIMITS.maxXp ? 'XP' : 'Baies'} à{' '}
                {(draft.xp[i]! > AWAKENING_LIMITS.maxXp
                  ? AWAKENING_LIMITS.maxXp
                  : AWAKENING_LIMITS.maxBaies
                ).toLocaleString('fr-FR')}{' '}
                au maximum.
              </small>
            )}
            {(draft.xp[i] !== data.tuning.xp[i] || draft.baies[i] !== data.tuning.baies[i]) && (
              <small className="hint">
                avant : {data.tuning.xp[i]!.toLocaleString('fr-FR')} XP ·{' '}
                {data.tuning.baies[i]!.toLocaleString('fr-FR')} Baies
              </small>
            )}
          </div>
        ))}
      </div>
      <div className="admin-actions">
        <button
          className="btn btn-red small"
          disabled={!dirty || invalid}
          onClick={() => void send('/api/admin/settings/awakening', draft)}
        >
          Enregistrer
        </button>
        <button className="btn btn-ghost small" disabled={!dirty} onClick={() => setDraft(data.tuning)}>
          Annuler
        </button>
        <button
          className="btn btn-ghost small"
          onClick={() => void send('/api/admin/settings/awakening/reset')}
        >
          Valeurs par défaut
        </button>
      </div>
    </div>
  );
}

/** The price of the Balls in the shop, editable live (players see it within a minute, the purchase uses it at once) */
function BallPricesCard() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  type State = {
    prices: Record<string, number | null>;
    defaults: Record<string, number>;
    labels: Record<string, string>;
  };
  const { data } = useQuery({
    queryKey: ['admin-settings-ball-prices'],
    queryFn: () => api.get<State>('/api/admin/settings/ball-prices'),
  });
  const [draft, setDraft] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (data && !draft) setDraft(data.prices as Record<string, number>);
  }, [data, draft]);
  if (!data || !draft) return <div className="settings-card">Chargement…</div>;
  const keys = Object.keys(data.defaults);
  const dirty = keys.some((k) => draft[k] !== data.prices[k]);
  const invalid = keys.some((k) => !Number.isInteger(draft[k]) || draft[k]! < BALL_PRICE_LIMITS.min);
  const send = async (path: string, body?: object) => {
    try {
      const r = await api.post<State>(path, body ?? {});
      setDraft(r.prices as Record<string, number>);
      toast('Prix enregistrés : valables tout de suite à l’achat.', 'success');
      await qc.invalidateQueries({ queryKey: ['admin-settings-ball-prices'] });
      await qc.invalidateQueries({ queryKey: ['ball-prices'] });
      await qc.invalidateQueries({ queryKey: ['admin-log'] });
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  return (
    <div className="settings-card admin-panel">
      <h4>🛒 Prix des Balls en boutique</h4>
      <p className="hint">
        Prix à l’unité, en Pokédollars. Le rabais de 10 % à partir de 10 Balls achetées d’un coup reste
        appliqué. Les Balls qui ne se vendent pas (Hyper, Master) n’ont pas de prix.
      </p>
      <div className="admin-row">
        {keys.map((k) => (
          <label key={k}>
            {data.labels[k]}
            <input
              type="number"
              min={BALL_PRICE_LIMITS.min}
              max={BALL_PRICE_LIMITS.max}
              step={10}
              value={draft[k] ?? ''}
              onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })}
            />
            <small className="hint">
              Par défaut : {data.defaults[k]!.toLocaleString('fr-FR')} ₽
              {draft[k] !== data.prices[k] && ` · actuel : ${data.prices[k]!.toLocaleString('fr-FR')} ₽`}
            </small>
          </label>
        ))}
      </div>
      <div className="admin-actions">
        <button
          className="btn btn-red small"
          disabled={!dirty || invalid}
          onClick={() => void send('/api/admin/settings/ball-prices', draft)}
        >
          Enregistrer
        </button>
        <button
          className="btn btn-ghost small"
          disabled={!dirty}
          onClick={() => setDraft(data.prices as Record<string, number>)}
        >
          Annuler
        </button>
        <button
          className="btn btn-ghost small"
          onClick={() => void send('/api/admin/settings/ball-prices/reset')}
        >
          Prix par défaut
        </button>
      </div>
    </div>
  );
}

/** Pop-up announcements shown to every player (once per player, until an admin « republishes » it) */
function AnnouncementsCard() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data } = useQuery({
    queryKey: ['admin-announcements'],
    queryFn: () => api.get<{ items: Announcement[] }>('/api/admin/announcements'),
  });
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<AnnouncementKind>('info');
  const [expires, setExpires] = useState('');
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['admin-announcements'] });
    await qc.invalidateQueries({ queryKey: ['announcements'] });
    await qc.invalidateQueries({ queryKey: ['admin-log'] });
  };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast(ok, 'success');
      await refresh();
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  if (!data) return <div className="settings-card">Chargement…</div>;
  const create = () =>
    run(async () => {
      await api.post('/api/admin/announcements', {
        title,
        body,
        kind,
        expiresAt: expires ? new Date(expires).toISOString() : null,
      });
      setTitle('');
      setBody('');
      setExpires('');
    }, 'Annonce publiée : les joueurs la verront à leur prochaine actualisation (moins d’une minute).');
  return (
    <div className="settings-card admin-panel">
      <h4>📣 Annonces pop-up</h4>
      <p className="hint">
        Une carte discrète s’affiche en haut à droite chez chaque joueur connecté (elle ne bloque rien et
        disparaît toute seule après quelques secondes), puis l’annonce reste dans ses notifications 🔔 jusqu’à
        ce qu’il la marque comme lue. « Réafficher » la renvoie à tous. Texte simple, sans mise en forme.
      </p>
      <div className="admin-announce-form">
        <input
          value={title}
          maxLength={ANNOUNCEMENT_LIMITS.title}
          placeholder="Titre"
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          value={body}
          rows={4}
          maxLength={ANNOUNCEMENT_LIMITS.body}
          placeholder="Message aux joueurs"
          onChange={(e) => setBody(e.target.value)}
        />
        <div className="row">
          <div className="announce-kinds" role="radiogroup" aria-label="Catégorie">
            {(Object.entries(ANNOUNCEMENT_KINDS) as [AnnouncementKind, { label: string }][]).map(([k, v]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                className={`announce-kind ${kind === k ? 'on' : ''}`}
                onClick={() => setKind(k)}
              >
                <AnnouncementIcon kind={k} size={18} />
                {v.label}
              </button>
            ))}
          </div>
          <label>
            Expire le (facultatif){' '}
            <input type="datetime-local" value={expires} onChange={(e) => setExpires(e.target.value)} />
          </label>
          <button
            className="btn btn-red"
            disabled={!title.trim() || !body.trim()}
            onClick={() => void create()}
          >
            Publier
          </button>
        </div>
      </div>
      <div className="admin-announce-list">
        {data.items.length === 0 && <p className="hint">Aucune annonce.</p>}
        {data.items.map((a) => {
          const live = announcementLive(a);
          return (
            <div key={a.id} className={`admin-announce ${live ? 'live' : 'off'}`}>
              <div>
                <b>
                  <AnnouncementIcon kind={a.kind} size={18} /> {a.title}
                </b>
                <small>
                  {live ? '✅ En ligne' : a.active ? '⌛ Expirée' : '⏸ Désactivée'} · créée le{' '}
                  {new Date(a.createdAt).toLocaleString('fr-FR')}
                  {a.expiresAt && ` · expire le ${new Date(a.expiresAt).toLocaleString('fr-FR')}`}
                </small>
                <p>{a.body}</p>
              </div>
              <div className="row">
                <button
                  className="btn btn-ghost"
                  onClick={() =>
                    void run(
                      () => api.patch(`/api/admin/announcements/${a.id}`, { active: !a.active }),
                      a.active ? 'Annonce désactivée.' : 'Annonce réactivée.',
                    )
                  }
                >
                  {a.active ? 'Désactiver' : 'Réactiver'}
                </button>
                <button
                  className="btn btn-ghost"
                  onClick={() =>
                    void run(
                      () => api.patch(`/api/admin/announcements/${a.id}`, { republish: true, active: true }),
                      'Annonce réaffichée à tous.',
                    )
                  }
                >
                  Réafficher
                </button>
                <button
                  className="btn btn-ghost danger"
                  onClick={async () => {
                    if (
                      await confirmDialog(`Supprimer « ${a.title} » ?`, {
                        confirmLabel: 'Supprimer',
                        danger: true,
                      })
                    )
                      void run(() => api.delete(`/api/admin/announcements/${a.id}`), 'Annonce supprimée.');
                  }}
                >
                  Supprimer
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Switching a mode off when it has a bug: players see « en maintenance », nothing in it can be played */
function ModesCard() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data } = useQuery({
    queryKey: ['admin-settings-modes'],
    queryFn: () => api.get<{ disabled: string[] }>('/api/admin/settings/modes'),
  });
  if (!data) return <div className="settings-card">Chargement…</div>;
  const toggle = async (id: string) => {
    const off = data.disabled.includes(id);
    const label = GAME_MODES.find((m) => m.id === id)?.label ?? id;
    if (
      !off &&
      !(await confirmDialog(`Désactiver « ${label} » pour tous les joueurs ?`, {
        confirmLabel: 'Désactiver',
        danger: true,
      }))
    )
      return;
    const disabled = off ? data.disabled.filter((m) => m !== id) : [...data.disabled, id];
    try {
      await api.post('/api/admin/settings/modes', { disabled });
      toast(off ? `${label} est de nouveau ouvert.` : `${label} est fermé aux joueurs.`, 'success');
      await qc.invalidateQueries({ queryKey: ['admin-settings-modes'] });
      await qc.invalidateQueries({ queryKey: ['modes'] });
      await qc.invalidateQueries({ queryKey: ['admin-log'] });
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  return (
    <div className="settings-card admin-panel">
      <h4>🔧 Modes de jeu</h4>
      <p className="hint">
        Un mode désactivé affiche « en maintenance » aux joueurs et refuse ce qui change le jeu (combats,
        ordres, achats…). Tu peux toujours l’utiliser, pour tester la correction. Les armées du Monde déjà en
        route continuent leur chemin.
      </p>
      <div className="admin-modes">
        {GAME_MODES.map((m) => {
          const off = data.disabled.includes(m.id);
          return (
            <button
              key={m.id}
              className={`admin-mode ${off ? 'off' : 'on'}`}
              onClick={() => void toggle(m.id)}
            >
              <b>{m.label}</b>
              <span>{off ? '⛔ Désactivé' : '✅ Actif'}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const RAID_FIELDS: Record<string, string> = {
  pct: '« Dès % PV » (0 à 100)',
  label: 'nom (1 à 24 caractères)',
  pokedollars: '« ₽ (Raid) » (nombre entier)',
  great: 'Super Balls (entier, 99 au plus)',
  ultra: 'Hyper Balls (entier, 99 au plus)',
  master: 'Master Balls (entier, 99 au plus)',
  drop: '« Objet rare % » (0 à 100)',
  crystalPokedollars: '« ₽ (faille) » (nombre entier)',
  crystalBaies: '« Baies (faille) » (entier, 10 000 000 au plus)',
  points: '« Points hebdo » (entier, 100 000 au plus)',
};

/** What stops the Raid's settings from being saved, field by field (the server's own rules) */
function raidProblems(draft: RaidTuning, bossName: (id: string) => string): string[] {
  const r = raidTuningSchema.safeParse(draft);
  if (r.success) return [];
  return r.error.issues.map((issue) => {
    const [root, key] = issue.path;
    if (root === 'tiers' && typeof key === 'number') {
      const field = String(issue.path[issue.path.length - 1]);
      return `Palier « ${draft.tiers[key]?.label ?? key + 1} » : ${RAID_FIELDS[field] ?? field} à corriger.`;
    }
    if (root === 'scaleOverrides')
      return `Seuil de ${bossName(String(key))} : ${draft.scaleOverrides?.[String(key)]} est refusé, il faut entre 0,2 et 1,4 (ou laisser vide).`;
    if (root === 'attemptsPerDay') return 'Tentatives par jour : un nombre entier de 1 à 20.';
    return issue.message;
  });
}

/** The Raid's tiers and everything they give, editable live (no release) */
function RaidCard() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data } = useQuery({
    queryKey: ['admin-settings-raid'],
    queryFn: () =>
      api.get<{
        tuning: RaidTuning;
        defaults: RaidTuning;
        autoScales: { speciesId: number; name: string; scale: number }[];
      }>('/api/admin/settings/raid'),
  });
  const [draft, setDraft] = useState<RaidTuning | null>(null);
  useEffect(() => {
    if (data && !draft) setDraft(data.tuning);
  }, [data, draft]);
  if (!data || !draft) return <div className="settings-card">Chargement…</div>;
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.tuning);
  const setTier = (i: number, patch: Partial<RaidTier>) =>
    setDraft({ ...draft, tiers: draft.tiers.map((t, k) => (k === i ? { ...t, ...patch } : t)) });
  const send = async (path: string, body?: object) => {
    try {
      const r = await api.post<{ tuning: RaidTuning }>(path, body ?? {});
      setDraft(r.tuning);
      toast('Raid enregistré : actif tout de suite.', 'success');
      await qc.invalidateQueries({ queryKey: ['admin-settings-raid'] });
      await qc.invalidateQueries({ queryKey: ['raid'] });
      await qc.invalidateQueries({ queryKey: ['admin-log'] });
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  const bossHp = 30_000;
  const problems = raidProblems(
    draft,
    (id) => data.autoScales.find((b) => String(b.speciesId) === id)?.name ?? `n° ${id}`,
  );
  const num = (v: number, set: (n: number) => void, step = 1) => (
    <input type="number" min={0} step={step} value={v} onChange={(e) => set(Number(e.target.value))} />
  );
  return (
    <div className="settings-card admin-panel">
      <h4>🌀 Raid : paliers et récompenses</h4>
      <p className="hint">
        Chaque palier se déclenche à partir d’un % des PV du boss ({bossHp.toLocaleString('fr-FR')} PV). Le
        Raid du jour paie les Pokédollars et les Balls à chaque membre du groupe (avec la chance d’objet rare)
        ; une faille du Monde paie les montants « faille » (Pokédollars et Baies, ensuite adaptés à la
        solidité du Pokémon). Les changements s’appliquent aux prochains combats.
      </p>
      <p className="hint">
        Ces % sont ceux d’un boss moyen : chaque boss (et chaque faille) a ses propres seuils, qui sont ces %
        x un facteur calculé automatiquement (entre 0,5 et 1,35) d’après les dégâts d’une équipe type contre
        lui. Un boss qui use les équipes a des seuils plus bas, un boss facile en a de plus hauts. Les
        récompenses ne changent pas.
      </p>
      <div className="raid-admin">
        <div className="raid-admin-head">
          <span>Palier</span>
          <span>Dès % PV</span>
          <span>₽ (Raid)</span>
          <span>Super</span>
          <span>Hyper</span>
          <span>Master</span>
          <span>Objet rare %</span>
          <span>₽ (faille)</span>
          <span>Baies (faille)</span>
          <span>Points hebdo</span>
          <span />
        </div>
        {draft.tiers.map((t, i) => (
          <div key={i} className="raid-admin-row">
            <input value={t.label} maxLength={24} onChange={(e) => setTier(i, { label: e.target.value })} />
            <span title={`${Math.round((t.pct / 100) * bossHp).toLocaleString('fr-FR')} dégâts`}>
              {num(t.pct, (n) => setTier(i, { pct: n }), 1)}
              <small>≈ {Math.round((t.pct / 100) * bossHp).toLocaleString('fr-FR')}</small>
            </span>
            {num(t.pokedollars, (n) => setTier(i, { pokedollars: n }), 100)}
            {num(t.balls.great ?? 0, (n) => setTier(i, { balls: { ...t.balls, great: n } }))}
            {num(t.balls.ultra ?? 0, (n) => setTier(i, { balls: { ...t.balls, ultra: n } }))}
            {num(t.balls.master ?? 0, (n) => setTier(i, { balls: { ...t.balls, master: n } }))}
            {num(Math.round(t.drop * 1000) / 10, (n) => setTier(i, { drop: n / 100 }), 0.1)}
            {num(t.crystalPokedollars, (n) => setTier(i, { crystalPokedollars: n }), 100)}
            {num(t.crystalBaies, (n) => setTier(i, { crystalBaies: n }), 10)}
            {num(t.points, (n) => setTier(i, { points: n }))}
            <button
              className="btn btn-ghost small"
              disabled={draft.tiers.length <= 1 || i === 0}
              title="Supprimer ce palier"
              onClick={() => setDraft({ ...draft, tiers: draft.tiers.filter((_, k) => k !== i) })}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <div className="admin-actions">
        <button
          className="btn btn-ghost small"
          disabled={draft.tiers.length >= 10}
          onClick={() => {
            const last = draft.tiers[draft.tiers.length - 1]!;
            setDraft({
              ...draft,
              tiers: [
                ...draft.tiers,
                {
                  ...last,
                  label: 'Nouveau palier',
                  pct: Math.min(100, Math.round(last.pct) + 5),
                  balls: { ...last.balls },
                },
              ],
            });
          }}
        >
          + Ajouter un palier
        </button>
      </div>
      <h5>Seuils de chaque boss</h5>
      <p className="hint">
        Facteur appliqué aux % de palier pour chaque boss du Raid du jour. Laisse vide pour garder le facteur
        automatique ; entre une valeur (0,2 à 1,4) pour le fixer à la main. Au-dessus de 1, il faut plus de
        dégâts pour chaque palier ; en dessous de 1, moins. Les failles du Monde utilisent toujours le facteur
        automatique.
      </p>
      <div className="raid-scales">
        {data.autoScales.map((b) => {
          const set = draft.scaleOverrides?.[String(b.speciesId)];
          const scale = set ?? b.scale;
          return (
            <div key={b.speciesId} className="raid-scale-row">
              <span className="raid-scale-name">
                <PokeSprite id={b.speciesId} size={28} /> {b.name}
              </span>
              <input
                type="number"
                min={0.2}
                max={1.4}
                step={0.05}
                placeholder={`auto ${b.scale}`}
                value={set ?? ''}
                onChange={(e) => {
                  const next = { ...(draft.scaleOverrides ?? {}) };
                  if (e.target.value === '') delete next[String(b.speciesId)];
                  else next[String(b.speciesId)] = Number(e.target.value);
                  setDraft({ ...draft, scaleOverrides: next });
                }}
              />
              <small>
                ×{scale}
                {draft.tiers.slice(1).map((t) => (
                  <span key={t.label}>
                    {' · '}
                    {t.label} {Math.round((scaledPct(t.pct, scale) / 100) * bossHp).toLocaleString('fr-FR')}
                  </span>
                ))}
              </small>
            </div>
          );
        })}
      </div>
      <div className="admin-row">
        <label>
          Tentatives par jour
          <input
            type="number"
            min={1}
            max={20}
            value={draft.attemptsPerDay}
            onChange={(e) => setDraft({ ...draft, attemptsPerDay: Number(e.target.value) })}
          />
        </label>
      </div>
      <div className="admin-actions">
        <button
          className="btn btn-red small"
          disabled={!dirty || problems.length > 0}
          onClick={() => void send('/api/admin/settings/raid', draft)}
        >
          Enregistrer
        </button>
        <button className="btn btn-ghost small" disabled={!dirty} onClick={() => setDraft(data.tuning)}>
          Annuler
        </button>
        <button className="btn btn-ghost small" onClick={() => void send('/api/admin/settings/raid/reset')}>
          Valeurs par défaut
        </button>
      </div>
      {problems.length > 0 && (
        <ul className="admin-problems" role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DailyCard() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data } = useQuery({
    queryKey: ['admin-settings-daily'],
    queryFn: () => api.get<{ tuning: DailyTuning; defaults: DailyTuning }>('/api/admin/settings/daily'),
  });
  const [draft, setDraft] = useState<DailyTuning | null>(null);
  useEffect(() => {
    if (data && !draft) setDraft(data.tuning);
  }, [data, draft]);
  if (!data || !draft) return <div className="settings-card">Chargement…</div>;
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.tuning);
  const send = async (path: string, body?: object) => {
    try {
      const r = await api.post<{ tuning: DailyTuning }>(path, body ?? {});
      setDraft(r.tuning);
      toast('Réglage enregistré : actif tout de suite pour les joueurs.', 'success');
      await qc.invalidateQueries({ queryKey: ['admin-settings-daily'] });
      await qc.invalidateQueries({ queryKey: ['admin-log'] });
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  return (
    <div className="settings-card admin-panel">
      <h4>🎁 Récompense quotidienne (Cadeau du Professeur)</h4>
      <p className="hint">
        Ce que reçoit un joueur quand il récupère son cadeau, et le délai avant le suivant. Les changements
        s’appliquent dès la prochaine récupération ; le compte à rebours d’un joueur qui attend déjà suit le
        nouveau délai.
      </p>
      <div className="admin-row">
        <label>
          Délai entre deux cadeaux (heures)
          <input
            type="number"
            min={DAILY_LIMITS.minCooldownHours}
            max={DAILY_LIMITS.maxCooldownHours}
            step={1}
            value={draft.cooldownHours}
            onChange={(e) => setDraft({ ...draft, cooldownHours: Number(e.target.value) })}
          />
        </label>
        <label>
          Pokédollars
          <input
            type="number"
            min={0}
            max={DAILY_LIMITS.maxPokedollars}
            step={100}
            value={draft.pokedollars}
            onChange={(e) => setDraft({ ...draft, pokedollars: Number(e.target.value) })}
          />
        </label>
      </div>
      <div className="admin-row">
        {BALL_TYPES.map((b) => (
          <label key={b}>
            {BALLS[b].label}
            <input
              type="number"
              min={0}
              max={DAILY_LIMITS.maxBalls}
              step={1}
              value={draft.balls[b]}
              onChange={(e) => setDraft({ ...draft, balls: { ...draft.balls, [b]: Number(e.target.value) } })}
            />
          </label>
        ))}
      </div>
      <div className="admin-actions">
        <button
          className="btn btn-red small"
          disabled={!dirty}
          onClick={() => void send('/api/admin/settings/daily', draft)}
        >
          Enregistrer
        </button>
        <button className="btn btn-ghost small" disabled={!dirty} onClick={() => setDraft(data.tuning)}>
          Annuler
        </button>
        <button className="btn btn-ghost small" onClick={() => void send('/api/admin/settings/daily/reset')}>
          Valeurs par défaut
        </button>
      </div>
    </div>
  );
}

const PRESENCE_FIELDS: { key: keyof PresenceTuning; label: string }[] = [
  { key: 'everyMinutes', label: '« Toujours là ? » toutes les (minutes)' },
  { key: 'answerMinutes', label: 'Temps pour répondre (minutes)' },
  { key: 'maxMinutes', label: 'Durée maximale d’une session (minutes)' },
];

function PresenceCard() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data } = useQuery({
    queryKey: ['admin-settings-presence'],
    queryFn: () =>
      api.get<{ tuning: PresenceTuning; defaults: PresenceTuning }>('/api/admin/settings/presence'),
  });
  const [draft, setDraft] = useState<PresenceTuning | null>(null);
  useEffect(() => {
    if (data && !draft) setDraft(data.tuning);
  }, [data, draft]);
  if (!data || !draft) return <div className="settings-card">Chargement…</div>;
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.tuning);
  const send = async (path: string, body?: object) => {
    try {
      const r = await api.post<{ tuning: PresenceTuning }>(path, body ?? {});
      setDraft(r.tuning);
      toast('Réglage enregistré : pris en compte par les joueurs en quelques minutes.', 'success');
      await qc.invalidateQueries({ queryKey: ['admin-settings-presence'] });
      await qc.invalidateQueries({ queryKey: ['presence-tuning'] });
      await qc.invalidateQueries({ queryKey: ['admin-log'] });
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  return (
    <div className="settings-card admin-panel">
      <h4>⏱ Combat automatique (anti-AFK)</h4>
      <p className="hint">
        Dans les Hautes herbes, l’auto se met en pause pour demander « Toujours là ? » et s’arrête sans
        réponse. Il s’arrête aussi à la durée maximale, quoi que le joueur réponde.
      </p>
      <div className="admin-row">
        {PRESENCE_FIELDS.map((f) => (
          <label key={f.key}>
            {f.label}
            <input
              type="number"
              min={PRESENCE_LIMITS[f.key].min}
              max={PRESENCE_LIMITS[f.key].max}
              step={1}
              value={draft[f.key]}
              onChange={(e) => setDraft({ ...draft, [f.key]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      {draft.maxMinutes <= draft.everyMinutes && (
        <p className="hint">
          ⚠ La session s’arrête avant la première question : « Toujours là ? » ne s’affichera jamais.
        </p>
      )}
      <div className="admin-actions">
        <button
          className="btn btn-red small"
          disabled={!dirty}
          onClick={() => void send('/api/admin/settings/presence', draft)}
        >
          Enregistrer
        </button>
        <button className="btn btn-ghost small" disabled={!dirty} onClick={() => setDraft(data.tuning)}>
          Annuler
        </button>
        <button
          className="btn btn-ghost small"
          onClick={() => void send('/api/admin/settings/presence/reset')}
        >
          Valeurs par défaut
        </button>
      </div>
    </div>
  );
}

/** The Nightmare Raid: its boss's strength, attempts, entry rank, tiers and rewards */
function NightmareCard() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data } = useQuery({
    queryKey: ['admin-settings-nightmare'],
    queryFn: () =>
      api.get<{
        tuning: NightmareTuning;
        defaults: NightmareTuning;
        scales: { speciesId: number; name: string; scale: number }[];
      }>('/api/admin/settings/nightmare'),
  });
  const [draft, setDraft] = useState<NightmareTuning | null>(null);
  useEffect(() => {
    if (data && !draft) setDraft(data.tuning);
  }, [data, draft]);
  if (!data || !draft) return <div className="settings-card">Chargement…</div>;
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.tuning);
  const setTier = (i: number, patch: Partial<NightmareTier>) =>
    setDraft({ ...draft, tiers: draft.tiers.map((t, k) => (k === i ? { ...t, ...patch } : t)) });
  const send = async (path: string, body?: object) => {
    try {
      const r = await api.post<{ tuning: NightmareTuning }>(path, body ?? {});
      setDraft(r.tuning);
      toast('Raid Cauchemar enregistré : actif tout de suite.', 'success');
      await qc.invalidateQueries({ queryKey: ['admin-settings-nightmare'] });
      await qc.invalidateQueries({ queryKey: ['raid'] });
      await qc.invalidateQueries({ queryKey: ['admin-log'] });
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  const bossHp = 30_000;
  const num = (v: number, set: (n: number) => void, step = 1, disabled = false) => (
    <input
      type="number"
      min={0}
      step={step}
      value={v}
      disabled={disabled}
      onChange={(e) => set(Number(e.target.value))}
    />
  );
  // What the server would refuse, said before saving
  const check = nightmareTuningSchema.safeParse(draft);
  const problems = check.success
    ? []
    : check.error.issues.map((issue) => {
        const [root, key] = issue.path;
        if (root === 'tiers' && typeof key === 'number') {
          const field = String(issue.path[issue.path.length - 1]);
          return `Palier « ${draft.tiers[key]?.label ?? key + 1} » : ${RAID_FIELDS[field] ?? field} à corriger.`;
        }
        if (root === 'boost') return 'Solidité du boss : entre 0,3 et 20.';
        if (root === 'attemptsPerDay') return 'Tentatives par jour : un nombre entier de 1 à 20.';
        if (root === 'recommendedAwakening') return 'Éveil conseillé : un nombre entier de 0 à 5.';
        return issue.message;
      });
  return (
    <div className="settings-card admin-panel">
      <h4>😈 Raid Cauchemar : difficulté, paliers et récompenses</h4>
      <p className="hint">
        Un Légendaire par jour (rotation à part), conseillé aux Pokémon éveillés (sans obligation), avec ses
        propres tentatives et son classement. Les stats du boss sont multipliées par la « solidité » (Raid du
        jour : 0,7). Avec 2,5, une équipe de Légendaires éveil 5 fait ~30 % en moyenne, une équipe éveil 3 ~18
        %. Comme pour le Raid, chaque boss a son facteur de seuils (calculé d’après une équipe éveil 5).
      </p>
      <div className="admin-row">
        <label>
          Solidité du boss
          {num(draft.boost, (n) => setDraft({ ...draft, boost: n }), 0.1)}
          <small className="hint">Multiplie ses stats</small>
        </label>
        <label>
          Tentatives par jour
          {num(draft.attemptsPerDay, (n) => setDraft({ ...draft, attemptsPerDay: n }))}
          <small className="hint">À part du Raid du jour</small>
        </label>
        <label>
          Éveil conseillé
          {num(draft.recommendedAwakening, (n) => setDraft({ ...draft, recommendedAwakening: n }))}
          <small className="hint">Affiché aux joueurs, pas obligatoire</small>
        </label>
      </div>
      <div className="raid-admin">
        <div className="raid-admin-head nightmare-admin">
          <span>Palier</span>
          <span>Dès % PV</span>
          <span>₽</span>
          <span>Super</span>
          <span>Hyper</span>
          <span>Master</span>
          <span>Objet rare %</span>
          <span>Points hebdo</span>
          <span />
        </div>
        {draft.tiers.map((t, i) => (
          <div key={i} className="raid-admin-row nightmare-admin">
            <input value={t.label} maxLength={24} onChange={(e) => setTier(i, { label: e.target.value })} />
            <span>
              {num(t.pct, (n) => setTier(i, { pct: n }), 1, i === 0 && t.pct === 0)}
              <small>≈ {Math.round((t.pct / 100) * bossHp).toLocaleString('fr-FR')}</small>
            </span>
            {num(t.pokedollars, (n) => setTier(i, { pokedollars: n }), 1000)}
            {num(t.balls.great ?? 0, (n) => setTier(i, { balls: { ...t.balls, great: n } }))}
            {num(t.balls.ultra ?? 0, (n) => setTier(i, { balls: { ...t.balls, ultra: n } }))}
            {num(t.balls.master ?? 0, (n) => setTier(i, { balls: { ...t.balls, master: n } }))}
            {num(Math.round(t.drop * 1000) / 10, (n) => setTier(i, { drop: n / 100 }), 0.1)}
            {num(t.points, (n) => setTier(i, { points: n }))}
            <button
              className="btn btn-ghost small"
              disabled={draft.tiers.length <= 1 || i === 0}
              title="Supprimer ce palier"
              onClick={() => setDraft({ ...draft, tiers: draft.tiers.filter((_, k) => k !== i) })}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <details>
        <summary>Facteur des seuils de chaque boss ({data.scales.length})</summary>
        <div className="admin-preview">
          {data.scales.map((b) => (
            <div key={b.speciesId}>
              <small>{b.name}</small>
              <b>×{b.scale.toFixed(2)}</b>
            </div>
          ))}
        </div>
      </details>
      <div className="admin-actions">
        <button
          className="btn btn-ghost small"
          disabled={draft.tiers.length >= 10}
          onClick={() => {
            const last = draft.tiers[draft.tiers.length - 1]!;
            setDraft({
              ...draft,
              tiers: [
                ...draft.tiers,
                { ...last, label: 'Nouveau palier', pct: Math.min(100, last.pct + 10) },
              ],
            });
          }}
        >
          + Palier
        </button>
        <button
          className="btn btn-red small"
          disabled={!dirty || problems.length > 0}
          onClick={() => void send('/api/admin/settings/nightmare', draft)}
        >
          Enregistrer
        </button>
        <button className="btn btn-ghost small" disabled={!dirty} onClick={() => setDraft(data.tuning)}>
          Annuler
        </button>
        <button
          className="btn btn-ghost small"
          onClick={() => void send('/api/admin/settings/nightmare/reset')}
        >
          Valeurs par défaut
        </button>
      </div>
      {problems.length > 0 && (
        <ul className="admin-problems" role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

const STEEP_PREVIEW_FLOORS = [420, 500, 550, 600, 700];

function TowerCard() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const { data } = useQuery({
    queryKey: ['admin-settings-tower'],
    queryFn: () => api.get<{ tuning: TowerTuning; defaults: TowerTuning }>('/api/admin/settings/tower'),
  });
  const [draft, setDraft] = useState<TowerTuning | null>(null);
  useEffect(() => {
    if (data && !draft) setDraft(data.tuning);
  }, [data, draft]);
  if (!data || !draft) return <div className="settings-card">Chargement…</div>;
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.tuning);
  const send = async (path: string, body?: object) => {
    try {
      const r = await api.post<{ tuning: TowerTuning }>(path, body ?? {});
      setDraft(r.tuning);
      toast('Réglage enregistré : actif tout de suite pour les joueurs.', 'success');
      await qc.invalidateQueries({ queryKey: ['admin-settings-tower'] });
      await qc.invalidateQueries({ queryKey: ['admin-log'] });
    } catch (e) {
      toast(err(e), 'error');
    }
  };
  const num = (k: keyof TowerTuning, label: string, hint: string, step: number) => (
    <label>
      {label}
      <input
        type="number"
        step={step}
        min={0}
        value={draft[k]}
        onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })}
      />
      <small className="hint">{hint}</small>
    </label>
  );
  return (
    <div className="settings-card admin-panel">
      <h4>🗼 Tour de Combat : gains en Pokédollars</h4>
      <p className="hint">
        Au-delà de l’étage de départ, la récompense de base (100 + 25 × étage) est multipliée, puis augmente
        encore à chaque étage. Les changements s’appliquent dès le prochain combat des joueurs.
      </p>
      <div className="admin-row">
        {num('from', 'À partir de l’étage', 'En dessous : récompense normale', 1)}
        {num('multiplier', 'Multiplicateur', 'Appliqué dès l’étage suivant', 0.5)}
        {num('growth', 'Hausse par étage', '0,03 = +3 % par étage au-dessus', 0.01)}
      </div>
      <h5>Difficulté de fin de tour</h5>
      <p className="hint">
        Au-delà de l’étage 100, les adversaires gagnent +0,5 % de stats par étage. À partir de l’étage choisi
        ici, s’y ajoute une hausse composée par étage : la Tour devient un mur pour les équipes éveillées.
      </p>
      <div className="admin-row">
        {num('steepFrom', 'Raide à partir de l’étage', 'Avant : progression normale', 10)}
        {num('steepGrowth', 'Hausse composée par étage', '0,01 = +1 % par étage, cumulé', 0.005)}
      </div>
      <div className="admin-preview">
        {STEEP_PREVIEW_FLOORS.map((f) => (
          <div key={f}>
            <small>Étage {f}</small>
            <b>×{towerFloor(f, draft).team[0]!.boost!.toFixed(1)}</b>
            {dirty && (
              <small className="hint">avant : ×{towerFloor(f, data.tuning).team[0]!.boost!.toFixed(1)}</small>
            )}
          </div>
        ))}
      </div>
      <h5>Aperçu (récompense par victoire)</h5>
      <div className="admin-preview">
        {PREVIEW_FLOORS.map((f) => (
          <div key={f}>
            <small>Étage {f}</small>
            <b>{towerPokedollarsOf(f, draft).toLocaleString('fr-FR')} ₽</b>
            {dirty && (
              <small className="hint">
                avant : {towerPokedollarsOf(f, data.tuning).toLocaleString('fr-FR')}
              </small>
            )}
          </div>
        ))}
      </div>
      <div className="admin-actions">
        <button
          className="btn btn-red small"
          disabled={!dirty}
          onClick={() => void send('/api/admin/settings/tower', draft)}
        >
          Enregistrer
        </button>
        <button className="btn btn-ghost small" disabled={!dirty} onClick={() => setDraft(data.tuning)}>
          Annuler
        </button>
        <button className="btn btn-ghost small" onClick={() => void send('/api/admin/settings/tower/reset')}>
          Valeurs par défaut
        </button>
      </div>
    </div>
  );
}

// ---- How the players beat the Arenas -------------------------------------------------------------------------------
interface GymClearMon {
  speciesId: number;
  stars: number;
  level: number;
  awakening: number;
  shiny: boolean;
}
interface GymClearRow {
  id: number;
  at: string;
  userId: string;
  pseudo: string;
  mode: 'normal' | 'hard' | 'extreme';
  gymIndex: number;
  leader: string;
  region: string;
  team: GymClearMon[];
  partner: { speciesId: number; stars?: number; talent: string } | null;
  firstClear: boolean;
}
interface GymClears {
  total: number;
  rows: GymClearRow[];
  summary: {
    sample: number;
    avgStars: number;
    avgAwakening: number;
    withoutPartner: number;
    species: { speciesId: number; n: number }[];
    partners: { speciesId: number; talent: string; n: number }[];
  };
}
const MODE_LABEL = { normal: 'Normal', hard: 'Hard', extreme: 'Extrême' } as const;

interface GymClearPlayer {
  userId: string;
  pseudo: string;
  wins: number;
  firstClears: number;
  lastAt: string;
  progress: { normal: number; hard: number; extreme: number };
}

/**
 * How the players beat the Arenas, one player at a time: the list of the players who won fights (how far they got in each
 * difficulty), then, for the one picked, the team and the partner of each fight they won.
 */
function GymClears() {
  const [player, setPlayer] = useState<{ id: string; pseudo: string } | null>(null);
  return (
    <div className="settings-card admin-panel gym-clears">
      <h4>⚔ Comment les joueurs passent les Arènes</h4>
      {player ? (
        <GymClearsOfPlayer player={player} onBack={() => setPlayer(null)} />
      ) : (
        <GymClearPlayers onPick={(id, pseudo) => setPlayer({ id, pseudo })} />
      )}
    </div>
  );
}

function GymClearPlayers({ onPick }: { onPick: (id: string, pseudo: string) => void }) {
  const [q, setQ] = useState('');
  const { data, isFetching } = useQuery({
    queryKey: ['admin-gym-clear-players', q],
    queryFn: () =>
      api.get<{ players: GymClearPlayer[] }>(
        `/api/admin/gym-clears/players?q=${encodeURIComponent(q.trim())}&limit=60`,
      ),
    placeholderData: (prev) => prev,
  });
  return (
    <>
      <p className="hint">
        Choisis un joueur pour voir, combat par combat, l’équipe et le partenaire avec lesquels il a gagné ses
        Arènes.
      </p>
      <div className="admin-row">
        <label>
          Chercher un joueur
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pseudo…" />
        </label>
      </div>
      <div className="gc-players">
        {data?.players.map((p) => (
          <button key={p.userId} className="gc-player" onClick={() => onPick(p.userId, p.pseudo)}>
            <b>{p.pseudo}</b>
            <small>
              {p.wins} victoire{p.wins > 1 ? 's' : ''} · dernière le{' '}
              {new Date(p.lastAt).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}
            </small>
            <span className="gc-progress">
              <span className="normal">
                Normal {p.progress.normal}/{GYMS.length}
              </span>
              <span className="hard">
                Hard {p.progress.hard}/{GYMS.length}
              </span>
              <span className="extreme">
                Extrême {p.progress.extreme}/{GYMS.length}
              </span>
            </span>
          </button>
        ))}
        {data && !data.players.length && <p className="hint">Aucun joueur{q ? ' avec ce pseudo' : ''}.</p>}
        {isFetching && !data && <p className="hint">Chargement…</p>}
      </div>
    </>
  );
}

function GymClearsOfPlayer({
  player,
  onBack,
}: {
  player: { id: string; pseudo: string };
  onBack: () => void;
}) {
  const [mode, setMode] = useState<'' | 'normal' | 'hard' | 'extreme'>('');
  const [gym, setGym] = useState('');
  const [firstOnly, setFirstOnly] = useState(true);
  const [limit, setLimit] = useState(60);
  const params = new URLSearchParams({ userId: player.id, limit: String(limit) });
  if (mode) params.set('mode', mode);
  if (gym !== '') params.set('gym', gym);
  if (firstOnly) params.set('firstOnly', 'true');
  const { data, isFetching } = useQuery({
    queryKey: ['admin-gym-clears', player.id, mode, gym, firstOnly, limit],
    queryFn: () => api.get<GymClears>(`/api/admin/gym-clears?${params.toString()}`),
    placeholderData: (prev) => prev,
  });
  const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
  const s = data?.summary;
  return (
    <>
      <div className="admin-actions">
        <button className="btn btn-ghost small" onClick={onBack}>
          ← Tous les joueurs
        </button>
        <b className="gc-title">{player.pseudo}</b>
      </div>
      <div className="admin-row">
        <label>
          Difficulté
          <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <option value="">Toutes</option>
            <option value="normal">Normal</option>
            <option value="hard">Hard</option>
            <option value="extreme">Extrême</option>
          </select>
        </label>
        <label>
          Arène
          <select value={gym} onChange={(e) => setGym(e.target.value)}>
            <option value="">Toutes</option>
            {GYMS.map((g) => (
              <option key={g.index} value={g.index}>
                n° {g.index + 1} · {g.leader} ({g.region})
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={firstOnly} onChange={(e) => setFirstOnly(e.target.checked)} />
          Premières victoires seulement
        </label>
      </div>
      {data && (
        <p className="hint">
          {data.total.toLocaleString('fr-FR')} combat{data.total > 1 ? 's' : ''} gagné
          {data.total > 1 ? 's' : ''}
          {isFetching ? ' …' : ''}
        </p>
      )}
      {s && s.sample > 0 && (
        <div className="gc-summary">
          <div>
            <h5>Ses Pokémon les plus utilisés</h5>
            <div className="gc-top">
              {s.species.map((x) => (
                <span
                  key={x.speciesId}
                  title={`${getSpecies(x.speciesId).name} : ${pct(x.n, s.sample)} % des combats`}
                >
                  <PokeSprite id={x.speciesId} size={36} />
                  <b>{pct(x.n, s.sample)} %</b>
                </span>
              ))}
            </div>
          </div>
          <div>
            <h5>Ses partenaires (talent)</h5>
            <div className="gc-top">
              {s.partners.map((x) => (
                <span
                  key={`${x.speciesId}${x.talent}`}
                  title={`${getSpecies(x.speciesId).name} · ${talentName(x.talent)}`}
                >
                  <PokeSprite id={x.speciesId} size={36} />
                  <b>{pct(x.n, s.sample)} %</b>
                  <small>{talentName(x.talent)}</small>
                </span>
              ))}
              {!s.partners.length && <small className="hint">Aucun partenaire noté.</small>}
            </div>
            <small className="hint">
              Sans partenaire : {pct(s.withoutPartner, s.sample)} % · étoiles moyennes{' '}
              {s.avgStars.toLocaleString('fr-FR')} · éveil moyen {s.avgAwakening.toLocaleString('fr-FR')}
            </small>
          </div>
        </div>
      )}
      <div className="gc-list">
        {data?.rows.map((r) => (
          <div key={r.id} className={`gc-row ${r.mode}`}>
            <div className="gc-who">
              <b>{new Date(r.at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}</b>
              <small>
                {new Date(r.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </small>
            </div>
            <div className="gc-gym">
              <span className={`gc-mode ${r.mode}`}>{MODE_LABEL[r.mode]}</span>
              <b>
                n° {r.gymIndex + 1} · {r.leader}
              </b>
              <small>
                {r.region}
                {r.firstClear ? ' · 1ʳᵉ victoire' : ' · revanche'}
              </small>
            </div>
            <div className="gc-team">
              {r.team.map((m, i) => (
                <span
                  key={i}
                  title={`${getSpecies(m.speciesId).name} niv. ${m.level} · ${m.stars}★ · éveil ${m.awakening}`}
                >
                  <PokeSprite id={m.speciesId} shiny={m.shiny} size={40} />
                  <StarChip n={m.stars} />
                  <small>Niv. {m.level}</small>
                  {m.awakening > 0 && <AwakeningPips rank={m.awakening} size={8} />}
                </span>
              ))}
            </div>
            <div className="gc-partner">
              {r.partner ? (
                <span title={`${getSpecies(r.partner.speciesId).name} · ${talentName(r.partner.talent)}`}>
                  <PokeSprite id={r.partner.speciesId} size={34} />
                  <small>{talentName(r.partner.talent)}</small>
                  {r.partner.stars ? <StarChip n={r.partner.stars} /> : null}
                </span>
              ) : (
                <small className="hint">pas de partenaire</small>
              )}
            </div>
          </div>
        ))}
        {data && !data.rows.length && <p className="hint">Aucun combat gagné avec ces filtres.</p>}
      </div>
      {data && data.rows.length < data.total && (
        <div className="admin-actions">
          <button
            className="btn btn-ghost small"
            onClick={() => setLimit((l) => Math.min(300, l + 60))}
            disabled={limit >= 300}
          >
            Voir plus (+60)
          </button>
          {limit >= 300 && <small className="hint">300 maximum : affine les filtres.</small>}
        </div>
      )}
    </>
  );
}

const ACTIONS: Record<string, string> = {
  grant: 'a donné / repris des ressources à',
  give_pokemon: 'a donné des Pokémon à',
  remove_pokemon: 'a retiré un Pokémon à',
  set_awakening: 'a modifié l’éveil de Pokémon de',
  ban: 'a suspendu',
  unban: 'a réintégré',
  delete_player: 'a supprimé',
  set_badges: 'a réglé les badges de',
  set_tower: 'a réglé l’étage de la Tour de',
  spawn_boss: 'a fait apparaître un boss',
  end_boss: 'a retiré le boss',
  tower_settings: 'a réglé les gains de la Tour',
  arena_settings: 'a réglé la saison de l’Arène PvP',
  arena_attacks: 'a redonné des attaques d’arène',
  arena_rewards: 'a réglé les récompenses de l’Arène PvP',
  arena_shop: 'a réglé le marché de l’Arène PvP',
  daily_settings: 'a réglé la récompense quotidienne',
  presence_settings: 'a réglé le contrôle de présence du combat auto',
  mode_settings: 'a changé les modes de jeu',
  announcement: 'a géré les annonces pop-up',
  ball_price_settings: 'a changé le prix des Balls',
  awakening_settings: 'a réglé le coût de l’Éveil',
  raid_settings: 'a réglé les récompenses du Raid',
  grant_form_item: 'a donné / repris un objet de forme à',
};
function Log() {
  const { data } = useQuery({
    queryKey: ['admin-log'],
    queryFn: () =>
      api.get<{
        log: {
          id: number;
          action: string;
          targetPseudo: string | null;
          details: Record<string, unknown>;
          createdAt: string;
          admin: string | null;
        }[];
      }>('/api/admin/log'),
  });
  return (
    <div className="settings-card admin-list">
      <h4>Journal de modération</h4>
      {data?.log.map((l) => (
        <div key={l.id} className="admin-code">
          <b>
            {l.admin ?? '?'} {ACTIONS[l.action] ?? l.action} {l.targetPseudo ?? ''}
          </b>
          <small>
            {when(l.createdAt)} {Object.keys(l.details).length ? `· ${JSON.stringify(l.details)}` : ''}
          </small>
        </div>
      ))}
    </div>
  );
}
