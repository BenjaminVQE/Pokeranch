import { useQueryClient } from '@tanstack/react-query';
import { TIER_LABEL, rewardOf } from '@pokeranch/shared';
import { useEffect } from 'react';
import { sfx } from '../../audio/sfx';
import { useUi } from '../../stores/ui';
import { RewardLine } from './Cosmetics';
import { TitleBanner } from './TitleBanner';

/** Animated banner shown when the server unlocks an achievement (one at a time) */
export function AchievementPopup() {
  const { achievementQueue, shiftAchievement, setTab } = useUi();
  const qc = useQueryClient();
  const a = achievementQueue[0];
  useEffect(() => {
    if (!a) return;
    sfx.jingle();
    if (a.tier === 'legendary') setTimeout(() => sfx.shiny(), 600);
    void qc.invalidateQueries({ queryKey: ['achievements'] });
    void qc.invalidateQueries({ queryKey: ['player'] });
    void qc.invalidateQueries({ queryKey: ['profile'] });
    void qc.invalidateQueries({ queryKey: ['pve'] });
    const t = setTimeout(shiftAchievement, 5200);
    return () => clearTimeout(t);
  }, [a, qc, shiftAchievement]);
  if (!a) return null;
  return (
    <button
      key={a.id}
      className={`achievement-popup tier-${a.tier}`}
      onClick={() => {
        shiftAchievement();
        setTab('profile');
      }}
    >
      <span className="popup-rays" aria-hidden />
      <span className="popup-medal">★</span>
      <span className="popup-body">
        <small>Succès débloqué ! · {TIER_LABEL[a.tier]}</small>
        <b>{a.name}</b>
        {a.title && (
          <span className="popup-reward">
            Titre :{' '}
            <TitleBanner
              title={{
                text: a.title,
                tier: a.tier,
                ornament: a.ornament ?? null,
                elite: a.elite,
                ball: a.ball ?? null,
              }}
              size="sm"
            />
          </span>
        )}
        <RewardLine reward={rewardOf(a)} />
      </span>
    </button>
  );
}
