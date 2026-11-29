import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { OtherWindowLock } from './components/OtherWindowLock';
import { AutoSync } from './components/AutoSync';
import { AutoFarmLock } from './components/AutoFarmLock';
import { AutoRunner } from './components/AutoRunner';
import { TalentsPage } from './pages/TalentsPage';
import { TypeChart } from './components/TypeChart';
import { PseudoPage, isProvisionalPseudo } from './components/PseudoForm';
import { useMe } from '../api/hooks';
import { useUi, type Tab } from '../stores/ui';
import { EvolutionOverlay } from './components/EvolutionOverlay';
import { AchievementPopup } from './components/AchievementPopup';
import { useAwakeningTuning, usePresenceTuning } from '../api/hooks';
import { BossEventPopup } from './components/BossEventPopup';
import { Chat } from './components/Chat';
import { OpeningOverlay } from './components/OpeningOverlay';
import { api } from '../api/client';
import { BagPage } from './pages/BagPage';
import { ModeGate } from './components/ModeGate';
import { RaidDock } from './components/RaidDock';
import { PatchNotesHost, PatchNotesLink } from './components/PatchNotes';
import { AnnouncementHost } from './components/Announcements';
import { ProfileModal } from './components/ProfileModal';
import { Toasts } from './components/Toasts';
import { ConfirmHost } from './components/ConfirmHost';
import { AnnounceTicker } from './components/AnnounceTicker';
import { TopBar } from './components/TopBar';
import { CollectionPage } from './pages/CollectionPage';
import { ArenaPage } from './pages/ArenaPage';
import { CombatPage } from './pages/CombatPage';
import { GuildPage } from './pages/GuildPage';
import { RaidPage } from './pages/RaidPage';
import { WorldPage } from './pages/WorldPage';
import { SettingsPage } from './pages/SettingsPage';
import { BattleOverlay } from './components/BattleOverlay';
import { AdminPage } from './pages/AdminPage';
import { GachaPage } from './pages/GachaPage';
import { CinematicHost } from './components/CinematicHost';
import { IntroPage } from './pages/IntroPage';
import { LoginPage } from './pages/LoginPage';
import { ResetPasswordPage } from './components/EmailAuth';
import { MiningPage } from './pages/MiningPage';
import { PokedexPage } from './pages/PokedexPage';
import { ProfilePage } from './pages/ProfilePage';
import { RankingPage } from './pages/RankingPage';
import { StarterPage } from './pages/StarterPage';
import { TestAssetsPage } from './pages/TestAssetsPage';
import { OrnamentsPreview } from './pages/OrnamentsPreview';
import { TitleReview } from './pages/TitleReview';
import { LegalLinks, LegalPage } from './pages/LegalPage';

function Footer() {
  return (
    <footer className="footer">
      <LegalLinks />
      <PatchNotesLink className="link" />
      Fan game non officiel, non affilié à Nintendo / The Pokémon Company.
    </footer>
  );
}

/** The welcome cinematic plays every time a visitor who is not signed in arrives (except when coming back from a
 * login attempt or a password-recovery link, where the person is already past it) */
const skipIntro = () => {
  const q = new URLSearchParams(location.search);
  return q.has('error') || q.has('reset');
};

export function App() {
  const { data, isLoading } = useMe();
  const { tab, setTab } = useUi();
  const [intro, setIntro] = useState(() => !skipIntro());
  // Usage statistics: the page the player opens is counted (anonymous counts for the admins; the server ignores unknown pages)
  const signedIn = !!data?.user;
  usePresenceTuning(signedIn);
  useEffect(() => {
    if (signedIn) void api.post('/api/usage/view', { tab }).catch(() => undefined);
  }, [tab, signedIn]);
  // The link of the recovery e-mail (`/?reset=…`): the token is taken out of the address bar right away
  const [resetToken, setResetToken] = useState<string | null>(() =>
    new URLSearchParams(location.search).get('reset'),
  );
  useEffect(() => {
    if (new URLSearchParams(location.search).has('reset'))
      history.replaceState(null, '', location.pathname + location.hash);
  }, []);
  // A sponsorship link (`/?ref=Pseudo`): kept until the player is signed in, then claimed once
  useEffect(() => {
    const ref = new URLSearchParams(location.search).get('ref');
    if (ref) {
      try {
        localStorage.setItem('pokeranch:ref', ref.slice(0, 24));
      } catch {
        /* storage blocked: the link is lost, nothing else */
      }
      history.replaceState(null, '', location.pathname + location.hash);
    }
  }, []);
  const qc = useQueryClient();
  useEffect(() => {
    if (!signedIn) return;
    let ref: string | null = null;
    try {
      ref = localStorage.getItem('pokeranch:ref');
      if (ref) localStorage.removeItem('pokeranch:ref');
    } catch {
      /* ignore */
    }
    if (!ref) return;
    void api
      .post<{ sponsor: string }>('/api/referral/claim', { pseudo: ref })
      .then((r) => {
        useUi.getState().toast(`Parrainé par ${r.sponsor} : cadeau de bienvenue reçu !`, 'success');
        void qc.invalidateQueries({ queryKey: ['player'] });
      })
      .catch(() => undefined);
  }, [signedIn, qc]);
  const endIntro = () => setIntro(false);

  // The pages that fit the window (the World) need the real height of what sits above them: top bar + news ticker
  useEffect(() => {
    const set = () => {
      const m = document.querySelector('main');
      if (m)
        document.documentElement.style.setProperty(
          '--topbar-h',
          `${Math.round(m.getBoundingClientRect().top + window.scrollY)}px`,
        );
    };
    set();
    const ro = new ResizeObserver(set);
    for (const el of document.querySelectorAll('.topbar, .ticker')) ro.observe(el);
    // the ticker appears once its data is loaded: look again when the page's elements change
    const mo = new MutationObserver(() => {
      set();
      for (const el of document.querySelectorAll('.topbar, .ticker')) ro.observe(el);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', set);
    return () => {
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('resize', set);
    };
  }, [data, tab]);
  useEffect(() => {
    const onHash = () => setTab((location.hash.replace('#/', '') as Tab) || 'balls');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [setTab]);

  // The legal texts are public: read before signing in
  if (tab === 'mentions' || tab === 'confidentialite' || tab === 'conditions')
    return (
      <>
        <LegalPage kind={tab} />
        <Footer />
      </>
    );
  if (tab === 'titres')
    return (
      <>
        <TitleReview />
        <Footer />
      </>
    );
  if (tab === 'ornaments')
    return (
      <>
        <OrnamentsPreview />
        <Footer />
      </>
    );
  if (tab === 'test')
    return (
      <>
        <TestAssetsPage />
        <Footer />
      </>
    );
  if (isLoading) return <div className="loading full">Chargement…</div>;
  if (!data?.user && resetToken)
    return <ResetPasswordPage token={resetToken} onDone={() => setResetToken(null)} />;
  if (!data?.user && intro) return <IntroPage onDone={endIntro} />;
  if (!data?.user)
    return (
      <>
        <LoginPage />
        <Footer />
      </>
    );

  if (isProvisionalPseudo(data.user.pseudo))
    return (
      <>
        <PseudoPage current={data.user.pseudo} />
        <Footer />
      </>
    );

  if (data.user.starterSpeciesId === null)
    return (
      <>
        <StarterPage />
        <Footer />
      </>
    );

  return (
    <div className="app">
      <TopBar />
      <AnnounceTicker />
      <main>
        {tab === 'balls' && <GachaPage />}
        {tab === 'collection' && <CollectionPage />}
        {(tab === 'grass' || tab === 'gyms' || tab === 'tower') && (
          <ModeGate tab={tab}>
            <CombatPage sub={tab} />
          </ModeGate>
        )}
        {tab === 'arena' && (
          <ModeGate tab="arena">
            <ArenaPage />
          </ModeGate>
        )}
        {tab === 'raid' && (
          <ModeGate tab="raid">
            <RaidPage />
          </ModeGate>
        )}
        {tab === 'world' && (
          <ModeGate tab="world">
            <WorldPage />
          </ModeGate>
        )}
        {tab === 'guild' && (
          <ModeGate tab="guild">
            <GuildPage />
          </ModeGate>
        )}
        {tab === 'settings' && <SettingsPage />}
        {tab === 'admin' && data.user.isAdmin && <AdminPage />}
        {tab === 'pokedex' && <PokedexPage />}
        {tab === 'talents' && <TalentsPage />}
        {tab === 'bag' && <BagPage />}
        {tab === 'mine' && (
          <ModeGate tab="mine">
            <MiningPage />
          </ModeGate>
        )}
        {tab === 'ranking' && <RankingPage />}
        {tab === 'profile' && <ProfilePage />}
      </main>
      <Footer />
      <Chat />
      <AutoFarmLock />
      <AutoSync />
      <AutoRunner />
      <OtherWindowLock />
      <TypeChart />
      <RaidDock />
      <PatchNotesHost />
      <CinematicHost />
      <AnnouncementHost />
      <ProfileModal />
      <OpeningOverlay />
      <EvolutionOverlay />
      <BattleOverlay />
      <AwakeningSync />
      <AchievementPopup />
      <BossEventPopup />
      <Toasts />
      <ConfirmHost />
    </div>
  );
}

/** Keeps the live awakening values (bonus per rank, stars needed) up to date on every page, not only in the Collection */
function AwakeningSync() {
  useAwakeningTuning();
  return null;
}
