import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../api/client';
import { useGuild, useMe } from '../../api/hooks';
import type { AchievementsResponse, Profile } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { getAntialias, setAntialias } from '../../lib/graphics';
import { useUi } from '../../stores/ui';
import { RewardLine } from '../components/Cosmetics';
import { ChangePassword } from '../components/EmailAuth';
import { OpeningSkipSelect } from '../components/OpeningSkipSelect';
import { Referral } from '../components/Referral';
import { RedeemCode } from '../components/RedeemCode';
import { SoundSettings } from '../components/SoundControl';
import { TitleBanner } from '../components/TitleBanner';

const DELETE_WORD = 'SUPPRIMER';

/** The settings are split in tabs, so that nobody has to scroll through everything */
const TABS = [
  { id: 'account', label: 'Compte' },
  { id: 'friends', label: 'Parrainage et code' },
  { id: 'game', label: 'Jeu et affichage' },
  { id: 'sound', label: 'Son' },
  { id: 'danger', label: 'Zone dangereuse' },
] as const;
type TabId = (typeof TABS)[number]['id'];
const TAB_KEY = 'pokeranch.settings.tab';
const loadTab = (): TabId => {
  try {
    const v = localStorage.getItem(TAB_KEY);
    return TABS.some((t) => t.id === v) ? (v as TabId) : 'account';
  } catch {
    return 'account';
  }
};

export function SettingsPage() {
  const { data: me } = useMe();
  const { data: guild } = useGuild();
  const { data: profile } = useQuery({
    queryKey: ['profile', 'me'],
    queryFn: () => api.get<Profile>('/api/profile/me'),
  });
  const user = me?.user;
  const [tab, setTab] = useState<TabId>(loadTab);
  const pick = (t: TabId) => {
    setTab(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* the tab just is not remembered */
    }
  };
  const since = profile?.user.createdAt ? new Date(profile.user.createdAt).toLocaleDateString('fr-FR') : null;

  return (
    <div className="page settings-page">
      <header className="settings-head">
        <div>
          <small>Mon compte</small>
          <h2>Paramètres</h2>
          <p>Ton compte, le son et la suppression de tes données.</p>
        </div>
      </header>

      <div className="settings-tabs gen-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={`${tab === t.id ? 'active' : ''} ${t.id === 'danger' ? 'danger-tab' : ''}`}
            onClick={() => {
              sfx.click();
              pick(t.id);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'account' && (
        <>
          <section className="settings-card">
            <h4>Compte</h4>
            <div className="settings-account">
              <span className="avatar-initial show">{user?.pseudo?.[0]?.toUpperCase()}</span>
              <div>
                <b>{user?.pseudo}</b>
                <small>
                  {since ? `Dresseur depuis le ${since}` : 'Dresseur'}
                  {guild?.guild ? ` · guilde ${guild.guild.name} [${guild.guild.tag}]` : ''}
                </small>
              </div>
            </div>
            <DiscordLink />
            <DiscordReward />
          </section>

          {me?.user?.hasPassword && (
            <>
              <h3 className="settings-section">Sécurité</h3>
              <ChangePassword />
            </>
          )}
        </>
      )}

      {tab === 'friends' && (
        <>
          <h3 className="settings-section">Parrainage</h3>
          <Referral />

          <h3 className="settings-section">Code</h3>
          <RedeemCode />
        </>
      )}

      {tab === 'game' && (
        <>
          <h3 className="settings-section">Ouverture des Balls</h3>
          <section className="settings-card">
            <h4>Animations</h4>
            <p className="hint">
              Choisis à partir de quelle rareté l’animation est jouée : en dessous, le résultat s’affiche
              directement. Un Chromatique est toujours animé, et dans une ouverture en lot seuls les Pokémon
              qui atteignent la rareté choisie sont animés (le résumé liste tout).
            </p>
            <OpeningSkipSelect />
          </section>

          <h3 className="settings-section">Affichage</h3>
          <section className="settings-card">
            <h4>Combats</h4>
            <AntialiasToggle />
          </section>
        </>
      )}

      {tab === 'sound' && (
        <section className="settings-card">
          <h4>Volume</h4>
          <div className="settings-sound">
            <SoundSettings />
          </div>
        </section>
      )}

      {tab === 'danger' && (
        <DeleteAccount
          hasGuild={!!guild?.guild}
          leaderWithMembers={guild?.guild?.role === 'leader' && guild.guild.members.length > 1}
        />
      )}
    </div>
  );
}

function AntialiasToggle() {
  const [on, setOn] = useState(getAntialias);
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          setAntialias(e.target.checked);
          setOn(e.target.checked);
        }}
      />{' '}
      Lissage des sprites (antialiasing)
      <small className="hint dark">
        Désactivé : sprites nets mais pixelisés, et un affichage un peu plus léger. Pris en compte au prochain
        combat.
      </small>
    </label>
  );
}

function DeleteAccount({ hasGuild, leaderWithMembers }: { hasGuild: boolean; leaderWithMembers: boolean }) {
  const qc = useQueryClient();
  const { toast } = useUi();
  const [word, setWord] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const ready = word === DELETE_WORD && ok && !leaderWithMembers;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    try {
      await api.post('/api/account/delete', { confirm: word });
      sfx.click();
      qc.clear();
      location.hash = '';
      location.reload();
    } catch (err) {
      sfx.error();
      toast(err instanceof ApiError ? err.message : 'Erreur réseau', 'error');
      setBusy(false);
    }
  };

  return (
    <section className="settings-card danger">
      <h4>Supprimer mon compte</h4>
      <p>
        <b>Cette action est définitive et ne peut pas être annulée.</b> Sont supprimés pour toujours :
      </p>
      <ul>
        <li>ton compte et tous tes Pokémon, avec ta collection et ton Pokédex ;</li>
        <li>tes Balls, tes Pokédollars, tes Baies, ta progression (arènes, tour) et tes succès ;</li>
        <li>ta ville sur la carte du monde et tes armées ;</li>
        <li>
          ta place dans les classements
          {hasGuild
            ? ' et dans ta guilde (si tu en es le seul membre et le chef, la guilde disparaît avec toi)'
            : ''}{' '}
          ;
        </li>
        <li>les messages que tu as envoyés dans le chat.</li>
      </ul>
      {leaderWithMembers && (
        <p className="settings-warn">
          Tu diriges une guilde qui a d’autres membres : passe d’abord la main à un officier (onglet Guilde).
          La suppression est refusée tant que la guilde dépend de toi.
        </p>
      )}
      <form onSubmit={submit}>
        <label>
          Pour confirmer, recopie le mot <code>{DELETE_WORD}</code>
          <input
            value={word}
            onChange={(e) => setWord(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label className="settings-check">
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
          Je comprends que mon compte sera supprimé définitivement.
        </label>
        <button className="btn-danger" disabled={!ready || busy}>
          {busy ? 'Suppression…' : 'Supprimer définitivement mon compte'}
        </button>
      </form>
    </section>
  );
}

/** Link a Discord account to this one (so the player can also sign in with Discord and keeps the same progress) */
function DiscordLink() {
  const { toast } = useUi();
  const { data: cfg } = useQuery({
    queryKey: ['auth-config'],
    queryFn: () => api.get<{ discord: boolean }>('/api/auth/config'),
  });
  const { data } = useQuery({
    queryKey: ['auth-links'],
    queryFn: () => api.get<{ discord: boolean }>('/api/auth/links'),
    refetchOnMount: 'always',
  });
  // Coming back from Discord: say how it went, then clean the address
  useEffect(() => {
    const r = new URLSearchParams(location.search).get('link');
    if (!r) return;
    if (r === 'ok') toast('Compte Discord associé.', 'success');
    else if (r === 'taken') toast('Ce compte Discord est déjà utilisé par un autre joueur.', 'error');
    else toast('L’association a échoué, réessaie.', 'error');
    history.replaceState(null, '', `${location.pathname}${location.hash}`);
  }, [toast]);
  if (!data || !cfg?.discord) return null;
  return (
    <div className="discord-link">
      <h4>Discord</h4>
      {data.discord ? (
        <p>Ton compte Discord est associé : tu peux t’y connecter avec.</p>
      ) : (
        <>
          <p>
            Associe ton compte Discord pour pouvoir t’y connecter avec, sans perdre ta progression. Seul ton
            identifiant Discord est retenu.
          </p>
          <button className="btn btn-blue" onClick={() => (location.href = '/api/auth/discord?link=1')}>
            Associer mon compte Discord
          </button>
        </>
      )}
    </div>
  );
}

/** The reward for playing with a Discord account: a title, Pokédollars and Balls */
function DiscordReward() {
  const qc = useQueryClient();
  const { toast } = useUi();
  const { data } = useQuery({
    queryKey: ['achievements'],
    queryFn: () => api.get<AchievementsResponse>('/api/achievements'),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const [busy, setBusy] = useState(false);
  const a = data?.achievements.find((x) => x.id === 'discord');
  if (!a) return null;
  const done = !!a.unlockedAt;
  const equipped = data?.equipped.title === a.id;
  const equip = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.post('/api/achievements/equip', { title: equipped ? null : a.id });
      sfx.click();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['achievements'] }),
        qc.invalidateQueries({ queryKey: ['profile'] }),
      ]);
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`discord-reward ${done ? 'done' : ''}`}>
      <div className="dr-head">
        <b>{a.name}</b>
        <span className={`dr-state ${done ? 'ok' : ''}`}>{done ? 'Obtenu' : 'À obtenir'}</span>
      </div>
      <p>
        {done
          ? 'Bienvenue dans la discord ! Voici ta récompense :'
          : 'Associe ton compte Discord pour obtenir :'}
      </p>
      <div className="dr-body">
        {a.title && (
          <TitleBanner
            title={{
              text: a.title,
              tier: a.tier,
              ornament: a.ornament,
              elite: a.elite,
              ball: a.ball ?? null,
            }}
            size="sm"
          />
        )}
        <RewardLine reward={a.reward} />
      </div>
      {done && a.title && (
        <button className="btn btn-blue small" disabled={busy} onClick={equip}>
          {equipped ? 'Retirer le titre' : 'Équiper le titre'}
        </button>
      )}
    </div>
  );
}
