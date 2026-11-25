import { AwakeningPips } from './Awakening';

/**
 * The stars of a Pokémon as a number in a coloured chip (« 6 ★ »): readable at a glance when dozens of copies of the same
 * Pokémon sit side by side, which a row of six tiny stars is not. The colour climbs with the stars like the star rows do.
 */
export function StarChip({ n }: { n: number }) {
  const stars = Math.max(1, Math.min(6, n));
  return (
    <span className={`star-chip s${stars}`} title={`${stars} étoile${stars > 1 ? 's' : ''}`}>
      <b>{stars}</b>
      <i aria-hidden>★</i>
    </span>
  );
}

/** What sets two copies of the same Pokémon apart: its stars, and its awakening rank when it has one */
export function RankBadge({ stars, awakening = 0 }: { stars: number; awakening?: number }) {
  return (
    <span className="rank-badge">
      <StarChip n={stars} />
      {awakening > 0 && <AwakeningPips rank={awakening} size={9} />}
    </span>
  );
}
