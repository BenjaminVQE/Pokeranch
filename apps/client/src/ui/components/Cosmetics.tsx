import { BALLS, BALL_TYPES, type AchievementReward } from '@pokeranch/shared';
import { ItemIcon } from './common';

/** Round trainer avatar (Discord avatar or Poké Ball) */
export function TrainerAvatar({ avatar, size = 32 }: { avatar: string | null; size?: number }) {
  return avatar ? (
    <img className="trainer-avatar" src={avatar} width={size} height={size} alt="" />
  ) : (
    <ItemIcon slug="poke-ball" size={Math.round(size * 0.8)} />
  );
}

/** "+3 000 ₽ · +2 Hyper Balls" style reward line (only what the achievement pays; nothing if it pays nothing) */
export function RewardLine({ reward }: { reward: AchievementReward }) {
  const balls = BALL_TYPES.filter((b) => reward.balls[b]);
  if (!reward.pokedollars && !balls.length) return null;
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
    </span>
  );
}
