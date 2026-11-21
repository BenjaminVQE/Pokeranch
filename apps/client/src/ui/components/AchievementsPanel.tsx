import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ACHIEVEMENTS, TIER_LABEL, type AchievementCategory } from '@pokeranch/shared';
import { useState } from 'react';
import { api, ApiError } from '../../api/client';
import type { AchievementsResponse } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { useUi } from '../../stores/ui';
import { RewardLine } from './Cosmetics';
import { TitleBanner } from './TitleBanner';
import { TitleList } from './TitleList';

const CATEGORIES: AchievementCategory[] = [
  'Pokédex',
  'Chromatiques',
  'Balls',
  'Légendes',
  'Fusion',
  'Combat',
  'Tour de Combat',
  'Social',
];

/** Own achievements: progress, and equip a title (the ornament comes with it) */
export function AchievementsPanel() {
  const qc = useQueryClient();
  const { toast } = useUi();
  const [cat, setCat] = useState<AchievementCategory | 'all'>('all');
  const { data } = useQuery({
    queryKey: ['achievements'],
    queryFn: () => api.get<AchievementsResponse>('/api/achievements'),
    // Always fresh when the panel opens: unlocks can happen any time (battles, chat, Ball openings)
    staleTime: 0,
    refetchOnMount: 'always',
  });
  if (!data) return null;

  const equip = async (body: { title: string | null }) => {
    try {
      await api.post('/api/achievements/equip', body);
      sfx.coin(6);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['achievements'] }),
        qc.invalidateQueries({ queryKey: ['profile'] }),
      ]);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
    }
  };

  const unlocked = data.achievements.filter((a) => a.unlockedAt).length;
  const list = data.achievements.filter((a) => cat === 'all' || a.category === cat);

  const titled = data.achievements.filter((a) => a.title);
  const ownedTitles = titled.filter((a) => a.unlockedAt).length;

  return (
    <>
      <section className="profile-card">
        <h3>
          Mes titres{' '}
          <small>
            {ownedTitles}/{titled.length}
          </small>
        </h3>
        <TitleList data={data} onEquip={(id) => equip({ title: id })} />
      </section>

      <section className="profile-card">
        <h3>
          Succès{' '}
          <small>
            {unlocked}/{data.achievements.length}
          </small>
        </h3>

        <div className="gen-tabs">
          <button className={cat === 'all' ? 'active' : ''} onClick={() => setCat('all')}>
            Tous
          </button>
          {CATEGORIES.map((c) => (
            <button key={c} className={cat === c ? 'active' : ''} onClick={() => setCat(c)}>
              {c}
            </button>
          ))}
        </div>

        <div className="achievement-grid">
          {list.map((a) => {
            const done = !!a.unlockedAt;
            return (
              <div key={a.id} className={`achievement tier-${a.tier} ${done ? 'done' : ''}`}>
                <div className="ach-medal">
                  <span>{done ? '★' : '?'}</span>
                </div>
                <div className="ach-body">
                  <b>{a.name}</b>
                  <small>{a.description}</small>
                  {a.title && (
                    <div className="ach-reward">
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
                    </div>
                  )}
                  <RewardLine reward={a.reward} />
                  {!done && (
                    <div className="ach-progress">
                      <div style={{ width: `${(a.current / a.target) * 100}%` }} />
                      <span>
                        {a.current}/{a.target}
                      </span>
                    </div>
                  )}
                </div>
                <span className="ach-tier">{TIER_LABEL[a.tier]}</span>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

/** Other players: unlocked achievements only */
export function AchievementsSummary({ unlocked }: { unlocked: string[] }) {
  const list = ACHIEVEMENTS.filter((a) => unlocked.includes(a.id));
  return (
    <section className="profile-card">
      <h3>
        Succès{' '}
        <small>
          {list.length}/{ACHIEVEMENTS.length}
        </small>
      </h3>
      <div className="achievement-mini">
        {list.length ? (
          list.map((a) => (
            <span key={a.id} className={`ach-mini tier-${a.tier}`} title={a.description}>
              ★ {a.name}
            </span>
          ))
        ) : (
          <small className="muted">Aucun succès pour l’instant.</small>
        )}
      </div>
    </section>
  );
}
