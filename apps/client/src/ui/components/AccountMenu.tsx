import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BALL_TYPES, BALLS } from '@pokeranch/shared';
import { api } from '../../api/client';
import { useGuild, useMe, usePlayer, usePokedex } from '../../api/hooks';
import { sfx } from '../../audio/sfx';
import { useUi } from '../../stores/ui';
import { ItemIcon } from './common';

const nf = (n: number) => n.toLocaleString('fr-FR');

/** Account button at the top right: summary on the button, profile / settings / sign out in the dropdown */
export function AccountMenu() {
  const { data: me } = useMe();
  const { data: player } = usePlayer();
  const { data: dex } = usePokedex();
  const { data: guild } = useGuild();
  const { tab, setTab } = useUi();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  const user = me?.user;
  const caught = dex?.caughtCount ?? 0;
  const total = dex?.total ?? 1025;
  const tag = guild?.guild?.tag;
  const logout = async () => {
    await api.post('/api/auth/logout');
    qc.clear();
    location.reload();
  };
  const go = (t: 'profile' | 'settings' | 'admin') => {
    sfx.click();
    setOpen(false);
    setTab(t);
  };

  return (
    <div className="account" ref={ref}>
      <button
        className={`account-btn ${open ? 'open' : ''} ${tab === 'profile' ? 'on-profile' : ''}`}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        {user?.avatar && <img className="avatar" src={user.avatar} alt="" />}
        <span className="account-text">
          <span className="account-name">
            {user?.pseudo}
            {tag && <em className="account-tag">{tag}</em>}
          </span>
          <span className="account-sub">
            <span className="account-money">{nf(player?.pokedollars ?? 0)} ₽</span>
            <span className="account-baies">
              <ItemIcon slug="oran-berry" size={14} /> {nf(player?.baies ?? 0)}
            </span>
          </span>
        </span>
        <svg className="account-chevron" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path
            d="M3 5.25 7 9.25 11 5.25"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <div className="account-panel" role="menu">
          <div className="account-card account-res">
            <div className="account-card-head">
              <span>Ressources</span>
              <b className="account-gold">{nf(player?.pokedollars ?? 0)} ₽</b>
            </div>
            <div className="account-balls">
              {BALL_TYPES.map((b) => (
                <span key={b} title={BALLS[b].label}>
                  <ItemIcon slug={BALLS[b].itemSlug} size={28} />
                  <b>{player?.balls[b] ?? 0}</b>
                </span>
              ))}
            </div>
            <div className="account-baies-row">
              <ItemIcon slug="oran-berry" size={18} /> {nf(player?.baies ?? 0)} Baies
            </div>
          </div>

          <div className="account-card">
            <div className="account-card-head">
              <span>Pokédex</span>
              <b>
                {caught}
                <small>/{total}</small>
              </b>
            </div>
            <div className="account-bar">
              <div style={{ width: `${Math.min(100, (caught / total) * 100)}%` }} />
            </div>
            <small className="account-card-note">
              {dex?.shinyCharm
                ? 'Charme Chroma obtenu'
                : `Complète-le pour le Charme Chroma · ${dex?.shinyCount ?? 0} ✦`}
            </small>
          </div>

          <button role="menuitem" className={tab === 'profile' ? 'active' : ''} onClick={() => go('profile')}>
            Mon profil
          </button>
          <button
            role="menuitem"
            className={tab === 'settings' ? 'active' : ''}
            onClick={() => go('settings')}
          >
            Paramètres
          </button>
          {user?.isAdmin && (
            <button role="menuitem" className={tab === 'admin' ? 'active' : ''} onClick={() => go('admin')}>
              Administration
            </button>
          )}
          <div className="account-sep" />
          <button role="menuitem" className="muted" onClick={logout}>
            Déconnexion
          </button>
        </div>
      )}
    </div>
  );
}
