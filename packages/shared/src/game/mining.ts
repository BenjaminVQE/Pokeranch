import { FORM_ITEMS, FORM_ITEM_BY_SLUG } from '../data';
import { mulberry32 } from '../rng';

/**
 * Mining (the Underground of Diamond & Pearl): a wall of rock hides fossils and minerals. The player digs tile by tile
 * with a pickaxe or a hammer; the wall holds only so many blows before it collapses. A buried item is found when every
 * tile it covers has been dug out. Everything is generated and judged on the server; only the tiles already dug out
 * are ever sent to the player.
 */
export const MINING = {
  width: 13,
  height: 10,
  /** Digs a player can start per day (a dig in progress can always be resumed) */
  dailyDigs: 5,
  /** What a blow costs the wall (it starts at `wall`) */
  wall: 140,
  tools: {
    pick: { label: 'Pioche', cost: 2 },
    hammer: { label: 'Marteau', cost: 7 },
  },
  /** Rock layers on a tile (1 to 3) and how likely each is */
  layerWeights: [0.45, 0.35, 0.2],
  /** Chance that a wall hides a fossil (each wall hides 3 or 4 minerals as well) */
  fossilChance: 0.45,
  minerals: 3,
  /**
   * Chance that a wall hides a form item (Mega Stone, Plate, Orb): about one every two days for a player who digs
   * their 5 walls a day and uncovers it.
   */
  itemChance: 0.1,
  /**
   * Which form item it is: its drop weight (1 = the strongest … 4 = the most common) raised to this power, so the
   * common ones come up much more often in the Mine than the strongest
   */
  itemWeightPower: 1.5,
  fossilLevel: 5,
} as const;

export type MiningTool = keyof typeof MINING.tools;

/** Fossil species (the first stage), their item sprite and how the item is called */
export const FOSSILS: { speciesId: number; item: string; label: string }[] = [
  { speciesId: 138, item: 'helix-fossil', label: 'Fossile Nautile' },
  { speciesId: 140, item: 'dome-fossil', label: 'Fossile Dôme' },
  { speciesId: 142, item: 'old-amber', label: 'Ambre ancien' },
  { speciesId: 345, item: 'root-fossil', label: 'Fossile Racine' },
  { speciesId: 347, item: 'claw-fossil', label: 'Fossile Griffe' },
  { speciesId: 408, item: 'skull-fossil', label: 'Fossile Crâne' },
  { speciesId: 410, item: 'armor-fossil', label: 'Fossile Armure' },
  { speciesId: 564, item: 'cover-fossil', label: 'Fossile Couverture' },
  { speciesId: 566, item: 'plume-fossil', label: 'Fossile Plume' },
  { speciesId: 696, item: 'jaw-fossil', label: 'Fossile Mâchoire' },
  { speciesId: 698, item: 'sail-fossil', label: 'Fossile Voile' },
];
export const FOSSIL_BY_SPECIES = Object.fromEntries(FOSSILS.map((f) => [f.speciesId, f])) as Record<
  number,
  (typeof FOSSILS)[number]
>;

/**
 * Whole fossil lines (every stage): they are NOT in the Balls any more, the only way to get them is to mine the fossil
 * and let it evolve. (The Galar fossil pairs are not part of this yet.)
 */
export const FOSSIL_LINE_SPECIES = [
  138, 139, 140, 141, 142, 345, 346, 347, 348, 408, 409, 410, 411, 564, 565, 566, 567, 696, 697, 698, 699,
];

export interface Mineral {
  key: string;
  label: string;
  item: string;
  value: number;
  /** Cells it covers, relative to its top-left corner */
  shape: [number, number][];
  weight: number;
}
export const MINERALS: Mineral[] = [
  {
    key: 'heart-scale',
    label: 'Écaille Cœur',
    item: 'heart-scale',
    value: 4000,
    shape: [[0, 0]],
    weight: 30,
  },
  {
    key: 'red-shard',
    label: 'Tesson Rouge',
    item: 'red-shard',
    value: 8000,
    shape: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
    weight: 20,
  },
  {
    key: 'blue-shard',
    label: 'Tesson Bleu',
    item: 'blue-shard',
    value: 8000,
    shape: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
    weight: 20,
  },
  {
    key: 'yellow-shard',
    label: 'Tesson Jaune',
    item: 'yellow-shard',
    value: 10_000,
    shape: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
    weight: 12,
  },
  {
    key: 'green-shard',
    label: 'Tesson Vert',
    item: 'green-shard',
    value: 10_000,
    shape: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
    weight: 12,
  },
  {
    key: 'star-piece',
    label: 'Morceau d’Étoile',
    item: 'star-piece',
    value: 50_000,
    shape: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
    weight: 6,
  },
];
export const MINERAL_BY_KEY = Object.fromEntries(MINERALS.map((m) => [m.key, m])) as Record<string, Mineral>;

/**
 * Every item fills a full square of tiles (its picture is square): 1×1 for the Écaille Cœur, 2×2 for the shards and the
 * Morceau d'Étoile, 3×3 for a fossil. So the picture shows up in clean slices as the rock comes off, never cut in a shape
 * that does not match it.
 */
const FOSSIL_SHAPES: [number, number][][] = [
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [0, 1],
    [1, 1],
    [2, 1],
    [0, 2],
    [1, 2],
    [2, 2],
  ],
];

/** A form item takes 2×2 tiles, like a shard: nothing tells it apart before the rock comes off */
const ITEM_SHAPE: [number, number][] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];

/** What a buried thing is called and which picture it has */
export function buriedInfo(it: Pick<BuriedItem, 'kind' | 'id'>): { label: string; item: string } {
  if (it.kind === 'fossil') {
    const f = FOSSIL_BY_SPECIES[Number(it.id)]!;
    return { label: f.label, item: f.item };
  }
  if (it.kind === 'item') return { label: FORM_ITEM_BY_SLUG[it.id]!.name, item: it.id };
  const m = MINERAL_BY_KEY[it.id]!;
  return { label: m.label, item: m.item };
}

export interface BuriedItem {
  kind: 'fossil' | 'mineral' | 'item';
  /** Fossil: the species id as a string · mineral: its key · item: the form item's slug */
  id: string;
  /** Tile indexes (y × width + x) */
  cells: number[];
}

export interface Dig {
  /** Rock layers left on each tile */
  layers: number[];
  items: BuriedItem[];
}

const idx = (x: number, y: number) => y * MINING.width + x;

/** The wall of a dig, from a seed: the same seed always gives the same wall */
export function generateDig(seed: number): Dig {
  const rand = mulberry32(seed);
  const { width: W, height: H } = MINING;
  const layers = Array.from({ length: W * H }, () => {
    const r = rand();
    return r < MINING.layerWeights[0] ? 1 : r < MINING.layerWeights[0] + MINING.layerWeights[1] ? 2 : 3;
  });
  const taken = new Set<number>();
  const items: BuriedItem[] = [];
  const place = (shape: [number, number][], kind: BuriedItem['kind'], id: string) => {
    const w = Math.max(...shape.map((c) => c[0])) + 1;
    const h = Math.max(...shape.map((c) => c[1])) + 1;
    for (let tries = 0; tries < 60; tries++) {
      const ox = Math.floor(rand() * (W - w + 1));
      const oy = Math.floor(rand() * (H - h + 1));
      const cells = shape.map(([dx, dy]) => idx(ox + dx, oy + dy));
      if (cells.some((c) => taken.has(c))) continue;
      cells.forEach((c) => taken.add(c));
      items.push({ kind, id, cells });
      return;
    }
  };
  if (rand() < MINING.fossilChance) {
    const f = FOSSILS[Math.floor(rand() * FOSSILS.length)]!;
    place(FOSSIL_SHAPES[Math.floor(rand() * FOSSIL_SHAPES.length)]!, 'fossil', String(f.speciesId));
  }
  const total = MINERALS.reduce((s, m) => s + m.weight, 0);
  const n = MINING.minerals + Math.floor(rand() * 2); // 3 or 4 minerals
  for (let i = 0; i < n; i++) {
    let x = rand() * total;
    const m = MINERALS.find((mm) => (x -= mm.weight) < 0) ?? MINERALS[0]!;
    place(m.shape, 'mineral', m.key);
  }
  // Rolled last, so that the walls of a given seed keep their rock, fossil and minerals where they were
  if (rand() < MINING.itemChance) {
    const w = (i: (typeof FORM_ITEMS)[number]) => i.weight ** MINING.itemWeightPower;
    let x = rand() * FORM_ITEMS.reduce((s, i) => s + w(i), 0);
    const drop = FORM_ITEMS.find((i) => (x -= w(i)) < 0) ?? FORM_ITEMS[0]!;
    place(ITEM_SHAPE, 'item', drop.slug);
  }
  return { layers, items };
}

/** Tiles a blow reaches: one with the pickaxe, a plus shape with the hammer */
export function blowTiles(tool: MiningTool, x: number, y: number): number[] {
  const at: [number, number][] =
    tool === 'pick'
      ? [[x, y]]
      : [
          [x, y],
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ];
  return at
    .filter(([a, b]) => a >= 0 && b >= 0 && a < MINING.width && b < MINING.height)
    .map(([a, b]) => idx(a, b));
}
