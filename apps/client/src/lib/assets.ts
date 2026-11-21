import type { TypeSlug } from '@pokeranch/shared';

export const spriteUrl = (id: number, shiny = false) => `/assets/pokemon/${shiny ? 'shiny/' : ''}${id}.webp`;
export const artworkUrl = (id: number, shiny = false) => `/assets/artwork/${shiny ? 'shiny/' : ''}${id}.webp`;
export const cryUrl = (id: number) => `/assets/cries/${id}.ogg`;
export const itemUrl = (slug: string) => `/assets/items/${slug}.png`;
export const typeIconUrl = (t: TypeSlug) => `/assets/types/${t}.png`;
export const animBase = (id: number, shiny = false) => `/assets/pokemon/anim/${shiny ? 'shiny/' : ''}${id}`;
export const dexNumber = (id: number) => `n°${String(id).padStart(4, '0')}`;
export const backgroundUrl = (key: string) => `/assets/backgrounds/${key}.webp`;
export const badgeUrl = (id: number) => `/assets/badges/${id}.webp`;

/**
 * The type PNGs are a coloured disc with the glyph pushed to the right (made to sit before a label).
 * To show the glyph centred in a round chip, each icon is shifted by its measured offset (dx, dy as a
 * fraction of the image size) on top of the disc colour.
 */
export const TYPE_ICON_FIT: Record<TypeSlug, { color: string; dx: number; dy: number }> = {
  normal: { color: '#9fa19f', dx: 0.162, dy: 0 },
  fighting: { color: '#ff8000', dx: 0.225, dy: 0 },
  flying: { color: '#81b9ef', dx: 0.2, dy: 0.025 },
  poison: { color: '#9040cc', dx: 0.175, dy: 0 },
  ground: { color: '#915121', dx: 0.188, dy: 0 },
  rock: { color: '#afa981', dx: 0.188, dy: 0 },
  bug: { color: '#91a119', dx: 0.2, dy: 0 },
  ghost: { color: '#704170', dx: 0.188, dy: 0 },
  steel: { color: '#60a1b8', dx: 0.2, dy: 0 },
  fire: { color: '#e62829', dx: 0.238, dy: 0 },
  water: { color: '#2980ef', dx: 0.25, dy: 0.012 },
  grass: { color: '#3fa129', dx: 0.2, dy: 0.037 },
  electric: { color: '#fac000', dx: 0.238, dy: -0.013 },
  psychic: { color: '#ef4179', dx: 0.213, dy: 0 },
  ice: { color: '#3fd8ff', dx: 0.213, dy: 0 },
  dragon: { color: '#5061e1', dx: 0.2, dy: 0.012 },
  dark: { color: '#50413f', dx: 0.188, dy: 0 },
  fairy: { color: '#ef71ef', dx: 0.188, dy: -0.013 },
};
