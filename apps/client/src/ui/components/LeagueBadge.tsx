import { arenaLeague } from '@pokeranch/shared';
import type { CSSProperties } from 'react';

/** The Arena league the week's points give (nothing before the first one) */
export function LeagueBadge({ points }: { points: number }) {
  const { league } = arenaLeague(points);
  if (!league) return null;
  return (
    <span className="league-badge" style={{ '--lc': league.color } as CSSProperties}>
      ⚔ Ligue {league.name}
    </span>
  );
}
