import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BALL_TYPES, BALLS, FUSION, GAME_MODE_BY_TAB } from '@pokeranch/shared';
import { api } from '../../api/client';
import { usePlayer, useMe, useCollection, useModes, usePokedex, useRaidDock } from '../../api/hooks';
import { sfx } from '../../audio/sfx';
import { AccountMenu } from './AccountMenu';
import { RaidDen } from './RaidDen';
import { NotificationBell } from './NotificationBell';
import { AUTO_TABS, useUi, type Tab } from '../../stores/ui';
import { ItemIcon, Pokedollars } from './common';
import { useTypeChart } from '../../stores/typeChart';

const TABS: { id: Tab; label: string; icon: string; img?: string }[] = [
  { id: 'balls', label: 'Balls', icon: 'poke-ball', img: 'balls.png' },
  { id: 'collection', label: 'Collection', icon: 'exp-share', img: 'collection.png' },
  { id: 'grass', label: 'Hautes herbes', icon: 'rare-candy', img: 'grass.png' },
  { id: 'gyms', label: 'Arènes', icon: 'rare-candy', img: 'gym.png' },
  { id: 'tower', label: 'Tour de Combat', icon: 'rare-candy', img: 'tower.png' },
  { id: 'raid', label: 'Raid', icon: 'master-ball' },
  { id: 'world', label: 'Monde', icon: 'oran-berry', img: 'world.png' },
  { id: 'arena', label: 'Arène PvP', icon: 'ultra-ball', img: 'arena.png' },
  { id: 'mine', label: 'Mine', icon: 'helix-fossil', img: 'mine.png' },
  { id: 'guild', label: 'Guilde', icon: 'amulet-coin', img: 'guild.png' },
  { id: 'pokedex', label: 'Pokédex', icon: 'star-piece', img: 'pokedex.png' },
  { id: 'talents', label: 'Talents', icon: 'everstone' },
  { id: 'bag', label: 'Sac', icon: 'poke-ball', img: 'bag.png' },
  { id: 'ranking', label: 'Classements', icon: 'nugget', img: 'ranking.png' },
];

/** Sidebar sections, grouped */
const GROUPS: { label: string; ids: Tab[] }[] = [
  { label: 'Jouer', ids: ['balls', 'grass', 'gyms', 'tower', 'raid', 'world', 'arena', 'mine'] },
  { label: 'Pokémon', ids: ['collection', 'bag', 'pokedex', 'talents'] },
  { label: 'Communauté', ids: ['guild', 'ranking'] },
];

/** Bottom bar on phones: the five main sections, the others sit behind « Plus » */
const MAIN_MOBILE: Tab[] = ['balls', 'collection', 'grass', 'world', 'guild'];

/** Icon of the type table: a small grid of super effective (green) and not very effective (red) cells */
function ChartIcon() {
  const cells = [
    '#22c55e',
    '#475569',
    '#ef4444',
    '#475569',
    '#22c55e',
    '#475569',
    '#ef4444',
    '#475569',
    '#22c55e',
  ];
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
      <rect x="1" y="1" width="22" height="22" rx="4" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.5" />
      {cells.map((c, i) => (
        <rect
          key={i}
          x={3.5 + (i % 3) * 6.5}
          y={3.5 + Math.floor(i / 3) * 6.5}
          width="5"
          height="5"
          rx="1"
          fill={c}
        />
      ))}
    </svg>
  );
}

/** A menu icon: an item sprite, or one of the game's own pictures */
function TabIcon({ t, size }: { t: (typeof TABS)[number]; size: number }) {
  if (t.id === 'raid') return <RaidDen size={size} />;
  return t.img ? (
    <img
      src={`/assets/ui/${t.img}?v=11`}
      alt=""
      width={size}
      height={size}
      draggable={false}
      style={{ objectFit: 'contain', imageRendering: t.id === 'bag' ? 'pixelated' : undefined }}
    />
  ) : (
    <ItemIcon slug={t.icon} size={size} />
  );
}

export function TopBar() {
  const { data: me } = useMe();
  const { data: player } = usePlayer();
  const { data: collection } = useCollection();
  const { data: dex } = usePokedex();
  const { data: modes } = useModes();
  const { tab, setTab } = useUi();
  const autoOn = useUi((s) => s.autoFarm !== null);
  const shut = (id: Tab) => (autoOn && !AUTO_TABS.includes(id) ? 'auto-shut' : '');
  const { open: chartOpen, setOpen: setChartOpen } = useTypeChart();
  const qc = useQueryClient();
  const newInCollection = collection?.filter((i) => i.isNew).length ?? 0;
  // Groups (same species and stars) with enough free copies to fuse: the main way to get stronger late on
  const fusable = (() => {
    const n = new Map<string, number>();
    for (const i of collection ?? []) {
      if (i.locked || i.stars >= FUSION.maxStars) continue;
      const k = `${i.speciesId}-${i.stars}`;
      n.set(k, (n.get(k) ?? 0) + 1);
    }
    return [...n.values()].filter((c) => c >= FUSION.copiesRequired).length;
  })();
  const newInDex = dex?.entries.filter((e) => e.isNew).length ?? 0;

  const openRaids = useRaidDock(!!me?.user).data?.openGroups ?? 0;
  const raidTitle = `${openRaids} groupe${openRaids > 1 ? 's' : ''} de Raid ouvert${openRaids > 1 ? 's' : ''}`;

  const [more, setMore] = useState(false);
  const go = (t: Tab) => {
    sfx.click();
    setMore(false);
    setTab(t);
  };
  const badge = (id: Tab) => (
    <>
      {id === 'collection' && newInCollection > 0 && <span className="new-dot">{newInCollection}</span>}
      {id === 'collection' && fusable > 0 && (
        <span className="new-dot fuse-dot" title={`${fusable} fusion(s) possible(s)`}>
          ✦{fusable}
        </span>
      )}
      {id === 'raid' && openRaids > 0 && (
        <span className="new-dot" title={raidTitle}>
          {openRaids}
        </span>
      )}
      {id === 'pokedex' && newInDex > 0 && <span className="new-dot">{newInDex}</span>}
      {modes?.disabled.includes(GAME_MODE_BY_TAB[id] ?? '') && (
        <span className="maint-dot" title="En maintenance">
          🔧
        </span>
      )}
    </>
  );
  const logout = async () => {
    await api.post('/api/auth/logout');
    qc.clear();
    location.reload();
  };
  const moreTabs = TABS.filter((t) => !MAIN_MOBILE.includes(t.id));
  const moreActive = moreTabs.some((t) => t.id === tab) || tab === 'profile' || tab === 'admin';

  return (
    <>
      <aside className="sidebar">
        <div className="sb-logo">
          <ItemIcon slug="poke-ball" size={32} />
          <span>PokéRanch</span>
        </div>
        <nav className="sb-nav" aria-label="Navigation principale">
          {GROUPS.map((g) => (
            <div key={g.label} className="sb-group">
              <small>{g.label}</small>
              {g.ids.map((id) => {
                const t = TABS.find((x) => x.id === id)!;
                return (
                  <button
                    key={id}
                    className={`sb-item ${tab === id ? 'active' : ''} ${shut(id)}`}
                    onClick={() => go(id)}
                    title={t.label}
                  >
                    <span className="sb-ico">
                      <TabIcon t={t} size={24} />
                    </span>
                    <span className="sb-label">{t.label}</span>
                    {badge(id)}
                  </button>
                );
              })}
              {g.label === 'Pokémon' && (
                <button
                  className={`sb-item ${chartOpen ? 'active' : ''}`}
                  onClick={() => {
                    sfx.click();
                    setChartOpen(!chartOpen);
                  }}
                  title="Table des types"
                >
                  <span className="sb-ico">
                    <ChartIcon />
                  </span>
                  <span className="sb-label">Table des types</span>
                </button>
              )}
            </div>
          ))}
        </nav>
      </aside>

      <header className="topbar">
        <div className="topbar-row">
          <div className="logo">
            <ItemIcon slug="poke-ball" size={28} />
            <span>PokéRanch</span>
          </div>
          <div className="wallet">
            {player && (
              <div className="wallet-money">
                <Pokedollars value={player.pokedollars} />
                <span className="wallet-baies" title="Baies">
                  <ItemIcon slug="oran-berry" size={16} />
                  {player.baies.toLocaleString('fr-FR')}
                </span>
              </div>
            )}
            <div className="ball-counts">
              {player &&
                BALL_TYPES.map((b) => (
                  <span key={b} title={BALLS[b].label}>
                    <ItemIcon slug={BALLS[b].itemSlug} size={24} />
                    {player.balls[b]}
                  </span>
                ))}
            </div>
          </div>
          <div className="user">
            <NotificationBell />
            <AccountMenu />
            <button
              className={`profile-btn mobile-only ${tab === 'profile' ? 'active' : ''}`}
              onClick={() => go('profile')}
              title="Mon profil"
            >
              <span className="avatar-initial">{me?.user?.pseudo?.[0]?.toUpperCase()}</span>
            </button>
          </div>
        </div>
      </header>

      <nav className="bottom-nav" aria-label="Navigation principale">
        {TABS.filter((t) => MAIN_MOBILE.includes(t.id)).map((t) => (
          <button
            key={t.id}
            className={`${tab === t.id ? 'active' : ''} ${shut(t.id)}`}
            onClick={() => go(t.id)}
          >
            <span className="bn-icon">
              <TabIcon t={t} size={28} />
              {badge(t.id)}
            </span>
            <span className="bn-label">{t.label}</span>
          </button>
        ))}
        <button className={moreActive || more ? 'active' : ''} onClick={() => setMore((v) => !v)}>
          <span className="bn-icon bn-dots" aria-hidden="true">
            •••
            {openRaids > 0 ? (
              <span className="new-dot" title={raidTitle}>
                {openRaids}
              </span>
            ) : (
              newInDex > 0 && <span className="new-dot">{newInDex}</span>
            )}
          </span>
          <span className="bn-label">Plus</span>
        </button>
      </nav>

      {more && (
        <div className="more-backdrop" onClick={() => setMore(false)}>
          <div className="more-sheet" onClick={(e) => e.stopPropagation()}>
            {moreTabs.map((t) => (
              <button
                key={t.id}
                className={`${tab === t.id ? 'active' : ''} ${shut(t.id)}`}
                onClick={() => go(t.id)}
              >
                <TabIcon t={t} size={28} />
                <span>{t.label}</span>
                {badge(t.id)}
              </button>
            ))}
            <button className={tab === 'profile' ? 'active' : ''} onClick={() => go('profile')}>
              <ItemIcon slug="poke-ball" size={28} />
              <span>Mon profil</span>
            </button>
            <button className={tab === 'settings' ? 'active' : ''} onClick={() => go('settings')}>
              <span className="more-glyph">⚙</span>
              <span>Paramètres</span>
            </button>
            {me?.user?.isAdmin && (
              <button className={tab === 'admin' ? 'active' : ''} onClick={() => go('admin')}>
                <span className="more-glyph">⚒</span>
                <span>Administration</span>
              </button>
            )}
            <button onClick={logout}>
              <span className="more-glyph">⏻</span>
              <span>Se déconnecter</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
