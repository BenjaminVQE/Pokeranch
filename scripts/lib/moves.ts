import type { TypeSlug } from '../../packages/shared/src/types/pokemon';

/** Curated subset of official moves: [weak, strong] per category */
export const MOVE_POOL: Record<TypeSlug, { physical: [string, string]; special: [string, string] }> = {
  normal: { physical: ['tackle', 'body-slam'], special: ['swift', 'hyper-voice'] },
  fighting: { physical: ['brick-break', 'close-combat'], special: ['vacuum-wave', 'aura-sphere'] },
  flying: { physical: ['wing-attack', 'brave-bird'], special: ['gust', 'air-slash'] },
  poison: { physical: ['poison-fang', 'poison-jab'], special: ['acid', 'sludge-bomb'] },
  ground: { physical: ['bulldoze', 'earthquake'], special: ['mud-shot', 'earth-power'] },
  rock: { physical: ['rock-throw', 'stone-edge'], special: ['ancient-power', 'power-gem'] },
  bug: { physical: ['bug-bite', 'x-scissor'], special: ['struggle-bug', 'bug-buzz'] },
  ghost: { physical: ['shadow-sneak', 'shadow-claw'], special: ['hex', 'shadow-ball'] },
  steel: { physical: ['metal-claw', 'iron-head'], special: ['mirror-shot', 'flash-cannon'] },
  fire: { physical: ['fire-fang', 'flare-blitz'], special: ['ember', 'flamethrower'] },
  water: { physical: ['aqua-jet', 'waterfall'], special: ['water-gun', 'surf'] },
  grass: { physical: ['vine-whip', 'seed-bomb'], special: ['magical-leaf', 'energy-ball'] },
  electric: { physical: ['spark', 'wild-charge'], special: ['thunder-shock', 'thunderbolt'] },
  psychic: { physical: ['psycho-cut', 'zen-headbutt'], special: ['confusion', 'psychic'] },
  ice: { physical: ['ice-fang', 'icicle-crash'], special: ['powder-snow', 'ice-beam'] },
  dragon: { physical: ['dragon-tail', 'dragon-claw'], special: ['dragon-breath', 'dragon-pulse'] },
  dark: { physical: ['bite', 'crunch'], special: ['snarl', 'dark-pulse'] },
  fairy: { physical: ['spirit-break', 'play-rough'], special: ['fairy-wind', 'moonblast'] },
};
export const STRONG_MOVE_BST = 420;
