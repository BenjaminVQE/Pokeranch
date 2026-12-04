import { BALLS, BALL_TYPES, type AchievementReward } from '@pokeranch/shared';
import { ItemIcon } from './common';

/** Trainer icon in the rankings: a Poké Ball (profile pictures are not used) */
export function TrainerAvatar({ size = 32 }: { avatar?: string | null; size?: number }) {
  return <ItemIcon slug="poke-ball" size={Math.round(size * 0.8)} />;
}

/** "+3 000 ₽ · +2 Hyper Balls" style reward line (only what the achievement pays; nothing if it pays nothing) */
export function RewardLine({ reward }: { reward: AchievementReward }) {
  const balls = BALL_TYPES.filter((b) => reward.balls[b]);
  if (!reward.pokedollars && !balls.length && !reward.tokens) return null;
  return (
    <span className="reward-line">
      {reward.pokedollars > 0 && (
        <b className="pokedollars">+{reward.pokedollars.toLocaleString('fr-FR')} ₽</b>
      )}
      {balls.map((b) => (
        <span key={b} className="reward-ball">
          +{reward.balls[b]} <ItemIcon slug={BALLS[b].itemSlug} size={20} />
        </span>
      ))}
      {!!reward.tokens && <span className="reward-ball">+{reward.tokens} 🎟</span>}
    </span>
  );
}
