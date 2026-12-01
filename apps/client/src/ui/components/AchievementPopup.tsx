import { useQueryClient } from '@tanstack/react-query';
import { TIER_LABEL, rewardOf, type AchievementReward } from '@pokeranch/shared';
import { useEffect } from 'react';
import { sfx } from '../../audio/sfx';
import { useUi } from '../../stores/ui';
import { RewardLine } from './Cosmetics';
import { TitleBanner } from './TitleBanner';

/** Animated banner shown when the server unlocks an achievement (one at a time) */
export function AchievementPopup() {
  const { achievementQueue, shiftAchievement, setTab } = useUi();
  // A fight in progress (animation, then recap): the achievements it unlocked wait for its end, so that the banner does not
  // spoil the result or cover the scene. They stay in the queue and appear one by one once the fight is closed.
  const fighting = useUi((s) => s.battle !== null);
  const qc = useQueryClient();
  const a = fighting ? undefined : achievementQueue[0];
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
        <RewardLine reward={(a as { reward?: AchievementReward }).reward ?? rewardOf(a)} />
      </span>
    </button>
  );
}
