import {
  realmDef,
  terrainAt as terrainAtRealm,
  terrainValue as terrainValueRealm,
  tileVariant,
} from '@pokeranch/shared';

/** Pictures drawn per tile in the pre-rendered terrain: more = smoother colour transitions when zoomed in */
const PX = 8;

type Palette = Record<string, string[]>;
/** The colours of each kingdom's ground: they must not be mistaken for one another */
const PALETTES: Palette[] = [
  {
    water: ['#2f6fb3', '#3a7cc2'],
    sand: ['#dccb90', '#d2c186'],
    grass: ['#6faa4a', '#78b552', '#6ba146'],
    forest: ['#3f7f3a', '#47893f'],
    rock: ['#7e838c', '#898e97'],
  },
  // Azur: bright turquoise sea, pale sand, lush tropical green
  {
    water: ['#1f9ec9', '#2bb0d6'],
    sand: ['#f1e6b8', '#ead9a2'],
    grass: ['#53b85f', '#5ec46a', '#4aae58'],
    forest: ['#237a52', '#2b8a5e'],
    rock: ['#8a96a6', '#96a2b2'],
  },
  // Basalte: dark ash ground, cold steel water, dim conifers
  {
    water: ['#2c4a6b', '#35567a'],
    sand: ['#8b8378', '#7f786e'],
    grass: ['#6e8a5a', '#78945f', '#657f52'],
    forest: ['#2f5a3f', '#376448'],
    rock: ['#4a4a55', '#55555f'],
  },
  // Ambre: orange dunes, dry scrub, small green oases
  {
    water: ['#27a79a', '#33b8a8'],
    sand: ['#e3b469', '#dba95c', '#e8bd77'],
    grass: ['#a8a24c', '#b3ad55', '#9e9845'],
    forest: ['#5e8a3a', '#689642'],
    rock: ['#b5683d', '#c2744a'],
  },
];
/** A small picture of a whole kingdom, to choose between them (one pixel per `step` tiles) */
export function drawRealmPreview(canvas: HTMLCanvasElement, r: number, size: number, step = 2) {
  const n = Math.ceil(size / step);
  canvas.width = canvas.height = n;
  const g = canvas.getContext('2d')!;
  const colors = PALETTES[r] ?? PALETTES[0]!;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const kind = terrainAtRealm(x * step, y * step, r);
      g.fillStyle = colors[kind]![0]!;
      g.fillRect(x, y, 1, 1);
    }
}

/** The kingdom being drawn (the page draws one map at a time; changing it drops what was baked for the other) */
let realm = 0;
const pal = () => PALETTES[realm] ?? PALETTES[0]!;
const terrainAt = (x: number, y: number) => terrainAtRealm(x, y, realm);
const terrainValue = (x: number, y: number) => terrainValueRealm(x, y, realm);
export function setTerrainRealm(r: number) {
  if (r === realm) return;
  realm = r;
  cache = null;
  details = null;
}

const hexToRgb = (h: string) =>
  [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] as const;

export interface TerrainTextures {
  size: number;
  /** The whole ground: one smooth picture of the map (colour of every tile, lit from the north-west, blurred) */
  ground: HTMLCanvasElement;
  /** White where there is water (blurred the same way), used to keep the animated reflections on the water only */
  water: HTMLCanvasElement;
  /** White where a kind of ground is, to keep its detail texture on it */
  masks: Record<'grass' | 'forest' | 'sand', HTMLCanvasElement>;
  /** White where there is land (everything but water), to cut the reflections off it */
  land: HTMLCanvasElement;
  /** Pixels of the pictures per tile */
  px: number;
}

let cache: TerrainTextures | null = null;

/** Builds (once) the smooth pictures of the terrain: colours blended between tiles, with a soft hillshade */
export function terrainTextures(size: number): TerrainTextures {
  if (cache?.size === size) return cache;
  const raw = document.createElement('canvas');
  raw.width = raw.height = size * PX;
  const g = raw.getContext('2d')!;
  const mkMask = () => {
    const c = document.createElement('canvas');
    c.width = c.height = size * PX;
    return c;
  };
  const mask = mkMask();
  const m = mask.getContext('2d')!;
  const landRaw = mkMask();
  const lc = landRaw.getContext('2d')!;
  lc.fillStyle = '#fff';
  const kinds = { grass: mkMask(), forest: mkMask(), sand: mkMask() };
  const kc = {
    grass: kinds.grass.getContext('2d')!,
    forest: kinds.forest.getContext('2d')!,
    sand: kinds.sand.getContext('2d')!,
  };
  for (const c of Object.values(kc)) c.fillStyle = '#fff';
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const kind = terrainAt(x, y);
      const set = pal()[kind]!;
      const [r, gr, b] = hexToRgb(set[Math.floor(tileVariant(x, y) * set.length) % set.length]!);
      // Hillshade: the ground is lighter on slopes facing the north-west and darker on the others
      const slope = terrainValue(x - 1, y - 1) - terrainValue(x + 1, y + 1);
      const k = 1 + Math.max(-0.14, Math.min(0.14, slope * (kind === 'water' ? 0.2 : 0.9)));
      g.fillStyle = `rgb(${Math.min(255, r * k) | 0},${Math.min(255, gr * k) | 0},${Math.min(255, b * k) | 0})`;
      g.fillRect(x * PX, y * PX, PX, PX);
      if (kind === 'water') {
        m.fillStyle = '#fff';
        m.fillRect(x * PX, y * PX, PX, PX);
      } else {
        lc.fillRect(x * PX, y * PX, PX, PX);
      }
      if (kind === 'grass' || kind === 'forest' || kind === 'sand') {
        // Forest and sand also show the grass-ish texture a little at their edge thanks to the blur
        kc[kind].fillRect(x * PX, y * PX, PX, PX);
      }
    }
  // A light blur makes the tiles melt into each other (where the browser can filter canvases)
  const soften = (src: HTMLCanvasElement, blur: number) => {
    const out = document.createElement('canvas');
    out.width = out.height = src.width;
    const o = out.getContext('2d')!;
    o.imageSmoothingEnabled = true;
    if ('filter' in o) o.filter = `blur(${blur}px)`;
    o.drawImage(src, 0, 0);
    return out;
  };
  cache = {
    size,
    ground: soften(raw, PX * 0.2),
    water: soften(mask, PX * 0.2),
    land: soften(landRaw, PX * 0.12),
    masks: {
      grass: soften(kinds.grass, PX * 0.12),
      forest: soften(kinds.forest, PX * 0.12),
      sand: soften(kinds.sand, PX * 0.12),
    },
    px: PX,
  };
  return cache;
}

/** Height of the relief at a point: 0 on the plains, up to ~1.2 on the highest peaks (smooth: it is the terrain noise) */
export const reliefAt = (x: number, y: number) =>
  Math.max(0, Math.min(1.2, (terrainValue(x, y) - (realmDef(realm).terrain.forest - 0.055)) / 0.2));

const L = (() => {
  const v = [-0.55, -0.7, 0.85];
  const n = Math.hypot(...v);
  return v.map((c) => c / n) as [number, number, number];
})();

/** Rock → snow, by height */
const rockColor = (h: number): [number, number, number] => {
  // Basalte: dark volcanic stone that never gets snow; Ambre: red sandstone mesas
  if (realm === 2) return [52 + 46 * Math.min(1, h), 50 + 44 * Math.min(1, h), 60 + 46 * Math.min(1, h)];
  if (realm === 3) return [150 + 62 * Math.min(1, h), 84 + 52 * Math.min(1, h), 50 + 40 * Math.min(1, h)];
  if (h > 0.95) return [236, 242, 248];
  if (h > 0.8) {
    const t = (h - 0.8) / 0.15;
    return [158 + 78 * t, 164 + 78 * t, 172 + 76 * t];
  }
  if (h > 0.35) return [138 + (h - 0.35) * 44, 143 + (h - 0.35) * 46, 150 + (h - 0.35) * 48];
  const t = h / 0.35; // foothills: grey-green
  return [112 + 26 * t, 128 + 15 * t, 108 + 42 * t];
};

/**
 * Draws the mountains as a smooth relief: the terrain noise is a height field, every tile is two lit triangles whose
 * corners are lifted by their height. Tiles are drawn from the back to the front so that peaks hide what is behind.
 */
export function drawMountains(
  g: CanvasRenderingContext2D,
  toScreen: (x: number, y: number) => { x: number; y: number },
  s: number,
  box: { i0: number; i1: number; j0: number; j1: number },
  W: number,
  H: number,
  rock?: CanvasPattern | null,
  /** Only the tiles of the diagonals from..to (i + j), for baking in several steps; painter's order is kept */
  diag?: [number, number],
) {
  const lift = s * 0.95; // pixels per unit of height
  const cols = box.i1 - box.i0 + 2;
  // Heights at the corners of the visible tiles
  const hs = new Map<number, number>();
  const hAt = (i: number, j: number) => {
    const key = (j - box.j0) * cols + (i - box.i0);
    let h = hs.get(key);
    if (h === undefined) hs.set(key, (h = reliefAt(i, j)));
    return h;
  };
  const pt = (i: number, j: number) => {
    const p = toScreen(i, j);
    return { x: p.x, y: p.y - hAt(i, j) * lift };
  };
  const tri = (
    a: { x: number; y: number },
    b: { x: number; y: number },
    c: { x: number; y: number },
    color: string,
    alpha: number,
  ) => {
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.strokeStyle = color;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.lineTo(c.x, c.y);
    g.closePath();
    g.fill();
    if (alpha >= 1) g.stroke(); // hides the hairline seams between triangles
    if (rock && alpha > 0.4) {
      // Rock grain over the lighting (cracks, speckles, lichen)
      g.globalAlpha = alpha * 0.7;
      g.fillStyle = rock;
      g.fill();
    }
    g.globalAlpha = 1;
  };
  g.lineJoin = 'round';
  for (
    let d = Math.max(box.i0 + box.j0, diag?.[0] ?? -Infinity);
    d <= Math.min(box.i1 + box.j1, diag?.[1] ?? Infinity);
    d++
  ) {
    for (let i = Math.max(box.i0, d - box.j1); i <= Math.min(box.i1, d - box.j0); i++) {
      const j = d - i;
      const h00 = hAt(i, j);
      const h10 = hAt(i + 1, j);
      const h11 = hAt(i + 1, j + 1);
      const h01 = hAt(i, j + 1);
      const top = Math.max(h00, h10, h11, h01);
      if (top < 0.03) continue;
      const c = toScreen(i + 0.5, j + 0.5);
      if (c.x < -s * 2 || c.x > W + s * 2 || c.y < -s * 3 || c.y > H + s * 2) continue;
      const p00 = pt(i, j);
      const p10 = pt(i + 1, j);
      const p11 = pt(i + 1, j + 1);
      const p01 = pt(i, j + 1);
      // Two triangles per tile, each lit by its own normal (height in tile units)
      const shade = (
        a: [number, number, number],
        b: [number, number, number],
        cc: [number, number, number],
        hAvg: number,
      ) => {
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const v = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
        let nx = u[1]! * v[2]! - u[2]! * v[1]!;
        let ny = u[2]! * v[0]! - u[0]! * v[2]!;
        let nz = u[0]! * v[1]! - u[1]! * v[0]!;
        if (nz < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
        const len = Math.hypot(nx, ny, nz) || 1;
        const lit = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / len);
        const f = 0.42 + 0.78 * lit;
        const [r, gr, bl] = rockColor(hAvg);
        return `rgb(${Math.min(255, r * f) | 0},${Math.min(255, gr * f) | 0},${Math.min(255, bl * f) | 0})`;
      };
      const z = (h: number) => h * 0.95;
      // The foothills fade in over the plains instead of starting with a hard edge
      const fade = (h: number) => {
        const t = Math.max(0, Math.min(1, (h - 0.03) / 0.42));
        return t * t * (3 - 2 * t);
      };
      const hA = (h00 + h10 + h11) / 3;
      const hB = (h00 + h11 + h01) / 3;
      tri(p00, p10, p11, shade([i, j, z(h00)], [i + 1, j, z(h10)], [i + 1, j + 1, z(h11)], hA), fade(hA));
      tri(p00, p11, p01, shade([i, j, z(h00)], [i + 1, j + 1, z(h11)], [i, j + 1, z(h01)], hB), fade(hB));
    }
  }
}

// ---- Detail textures ----------------------------------------------------------------------------------------------
/** Small seeded generator so the textures are the same on every machine */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Draws `fn` at the 9 wrapped positions, so the texture tiles without a seam */
function tileable(size: number, fn: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  for (const dx of [-size, 0, size])
    for (const dy of [-size, 0, size]) {
      g.save();
      g.translate(dx, dy);
      fn(g);
      g.restore();
    }
  return c;
}

export interface DetailTextures {
  /** Tile coverage of each picture (in world tiles) */
  tiles: Record<'grass' | 'forest' | 'sand', number>;
  grass: HTMLCanvasElement;
  forest: HTMLCanvasElement;
  sand: HTMLCanvasElement;
  rock: HTMLCanvasElement;
}
let details: DetailTextures | null = null;

/** Procedural ground textures: grass blades, leaf clusters, sand grain, rock cracks */
export function detailTextures(): DetailTextures {
  if (details) return details;
  // Strokes of the grass / grain of the sand / leaves of the forest take the colours of the kingdom
  const T =
    [
      {
        g: ['rgba(36,92,28,0.55)', 'rgba(168,214,96,0.55)', 'rgba(96,150,52,0.5)'],
        f: ['rgba(52,112,46,0.65)', 'rgba(40,96,40,0.65)', 'rgba(150,205,110,0.45)'],
        s: ['rgba(160,136,76,0.5)', 'rgba(255,244,200,0.6)', 'rgba(176,150,90,0.35)'],
      },
      {
        g: ['rgba(20,100,60,0.5)', 'rgba(150,230,120,0.55)', 'rgba(60,170,90,0.5)'],
        f: ['rgba(30,130,86,0.65)', 'rgba(24,110,76,0.65)', 'rgba(130,230,170,0.45)'],
        s: ['rgba(190,170,110,0.45)', 'rgba(255,250,225,0.65)', 'rgba(210,190,130,0.3)'],
      },
      {
        g: ['rgba(40,60,36,0.6)', 'rgba(140,160,110,0.45)', 'rgba(80,104,64,0.5)'],
        f: ['rgba(34,70,52,0.7)', 'rgba(26,56,44,0.7)', 'rgba(100,150,120,0.35)'],
        s: ['rgba(90,84,76,0.5)', 'rgba(170,164,150,0.5)', 'rgba(110,104,92,0.35)'],
      },
      {
        g: ['rgba(120,100,30,0.5)', 'rgba(224,210,110,0.55)', 'rgba(160,140,50,0.5)'],
        f: ['rgba(90,130,50,0.65)', 'rgba(70,110,44,0.65)', 'rgba(190,220,110,0.45)'],
        s: ['rgba(190,120,50,0.5)', 'rgba(255,226,160,0.65)', 'rgba(200,130,60,0.38)'],
      },
    ][realm] ?? undefined;
  const th = T ?? {
    g: ['rgba(36,92,28,0.55)', 'rgba(168,214,96,0.55)', 'rgba(96,150,52,0.5)'],
    f: ['rgba(52,112,46,0.65)', 'rgba(40,96,40,0.65)', 'rgba(150,205,110,0.45)'],
    s: ['rgba(160,136,76,0.5)', 'rgba(255,244,200,0.6)', 'rgba(176,150,90,0.35)'],
  };
  const grass = tileable(160, (g) => {
    const r = rng(11);
    g.lineCap = 'round';
    for (let i = 0; i < 520; i++) {
      const x = r() * 160,
        y = r() * 160,
        len = 3 + r() * 7,
        lean = (r() - 0.5) * 3;
      g.strokeStyle = r() < 0.5 ? th.g[0]! : r() < 0.6 ? th.g[1]! : th.g[2]!;
      g.lineWidth = 0.9 + r() * 0.8;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + lean, y - len);
      g.stroke();
    }
    for (let i = 0; i < 70; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(250,220,90,0.5)'; // small flowers
      g.beginPath();
      g.arc(r() * 160, r() * 160, 0.9 + r() * 0.8, 0, Math.PI * 2);
      g.fill();
    }
  });
  const forest = tileable(192, (g) => {
    const r = rng(23);
    for (let i = 0; i < 70; i++) {
      const x = r() * 192,
        y = r() * 192,
        rad = 7 + r() * 10;
      g.fillStyle = 'rgba(16,52,22,0.55)';
      g.beginPath();
      g.arc(x + 2, y + 3, rad, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = r() < 0.5 ? th.f[0]! : th.f[1]!;
      g.beginPath();
      g.arc(x, y, rad * 0.9, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = th.f[2]!;
      g.beginPath();
      g.arc(x - rad * 0.3, y - rad * 0.35, rad * 0.42, 0, Math.PI * 2);
      g.fill();
    }
  });
  const sand = tileable(160, (g) => {
    const r = rng(37);
    for (let i = 0; i < 700; i++) {
      g.fillStyle = r() < 0.5 ? th.s[0]! : th.s[1]!;
      g.fillRect(r() * 160, r() * 160, 1 + r() * 1.4, 1 + r() * 1.2);
    }
    g.strokeStyle = th.s[2]!; // wind ripples
    g.lineWidth = 1.2;
    for (let i = 0; i < 9; i++) {
      const x = r() * 160,
        y = r() * 160;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 18, y - 4, x + 38, y);
      g.stroke();
    }
  });
  const rock = tileable(160, (g) => {
    const r = rng(53);
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = 'rgba(28,32,40,0.6)';
      g.lineWidth = 0.8 + r() * 0.9;
      g.beginPath();
      let x = r() * 160,
        y = r() * 160;
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) g.lineTo((x += (r() - 0.5) * 26), (y += (r() - 0.3) * 22));
      g.stroke();
    }
    for (let i = 0; i < 420; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(30,34,42,0.38)' : 'rgba(235,240,246,0.34)';
      g.fillRect(r() * 160, r() * 160, 1 + r() * 2.2, 1 + r() * 1.6);
    }
    for (let i = 0; i < 18; i++) {
      g.fillStyle = 'rgba(96,120,72,0.35)'; // lichen
      g.beginPath();
      g.arc(r() * 160, r() * 160, 3 + r() * 6, 0, Math.PI * 2);
      g.fill();
    }
  });
  details = { tiles: { grass: 2.2, forest: 3.4, sand: 2.4 }, grass, forest, sand, rock };
  return details;
}

// ---- The ground, baked in small chunks ----------------------------------------------------------------------------
const CHUNK = 12; // tiles per side
const PAD = 1; // extra tiles baked around a chunk so that neighbours overlap (no seams)
/** Zoom steps the chunks are baked at: the one just above the real zoom is used (pictures are drawn a little smaller) */
const BUCKETS = [6, 10, 16, 24, 40, 56, 80, 112, 160];

interface Chunk {
  canvas: HTMLCanvasElement;
  zs: number;
  last: number;
}

let scratchCanvas: HTMLCanvasElement | null = null;

/** Draws the part of a texture that covers the given tiles, projected on the ground plane of a chunk picture */
function drawIsoRegion(
  target: CanvasRenderingContext2D,
  img: HTMLCanvasElement,
  px: number,
  tiles: { x0: number; y0: number; x1: number; y1: number },
  m: { a: number; b: number; c: number; d: number; e: number; f: number },
) {
  const sx = tiles.x0 * px,
    sy = tiles.y0 * px,
    sw = (tiles.x1 - tiles.x0) * px,
    sh = (tiles.y1 - tiles.y0) * px;
  if (sw <= 0 || sh <= 0) return;
  target.save();
  target.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
  target.imageSmoothingEnabled = true;
  target.drawImage(img, sx, sy, sw, sh, tiles.x0, tiles.y0, tiles.x1 - tiles.x0, tiles.y1 - tiles.y0);
  target.restore();
}

/** Bakes one chunk of the ground (tiles, tonal variation, detail textures, mountains) into its own picture */
function bakeChunk(size: number, ci: number, cj: number, zs: number): HTMLCanvasElement {
  const tex = terrainTextures(size);
  const det = detailTextures();
  const N = CHUNK + 2 * PAD;
  const lift = Math.ceil(zs * 1.25);
  const w = Math.ceil(N * zs);
  const h = Math.ceil((N * zs) / 2 + lift);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  const x0 = ci * CHUNK - PAD;
  const y0 = cj * CHUNK - PAD;
  // local picture position of the tile point (x, y)
  const local = (x: number, y: number) => ({
    x: (x - x0 - (y - y0)) * (zs / 2) + (N * zs) / 2,
    y: (x - x0 + (y - y0)) * (zs / 4) + lift,
  });
  const m = {
    a: zs / 2,
    b: zs / 4,
    c: -zs / 2,
    d: zs / 4,
    e: (-x0 + y0) * (zs / 2) + (N * zs) / 2,
    f: (-x0 - y0) * (zs / 4) + lift,
  };
  const box = {
    i0: Math.max(0, x0),
    i1: Math.min(size - 1, x0 + N - 1),
    j0: Math.max(0, y0),
    j1: Math.min(size - 1, y0 + N - 1),
  };
  const present = new Set<string>();

  // Tiles: crisp diamonds batched by (ground, variant, shade)
  const buckets = new Map<string, number[]>();
  for (let j = box.j0; j <= box.j1; j++)
    for (let i = box.i0; i <= box.i1; i++) {
      const c = local(i + 0.5, j + 0.5);
      const kind = terrainAt(i, j);
      present.add(kind);
      const set = pal()[kind]!;
      const slope = terrainValue(i - 1, j - 1) - terrainValue(i + 1, j + 1);
      const step = Math.round(Math.max(-0.14, Math.min(0.14, slope * (kind === 'water' ? 0.2 : 0.9))) * 30);
      const key = `${kind}|${Math.floor(tileVariant(i, j) * set.length) % set.length}|${step}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = []));
      b.push(c.x, c.y);
    }
  for (const [key, pts] of buckets) {
    const [kind, v, st] = key.split('|');
    const [r, gr, bl] = hexToRgb(pal()[kind!]![Number(v)]!);
    const k = 1 + Number(st) / 30;
    g.fillStyle = `rgb(${Math.min(255, r * k) | 0},${Math.min(255, gr * k) | 0},${Math.min(255, bl * k) | 0})`;
    g.beginPath();
    for (let n = 0; n < pts.length; n += 2) {
      const x = pts[n]!,
        y = pts[n + 1]!,
        dw = zs + 1.2,
        dh = zs / 2 + 0.8;
      g.moveTo(x, y - dh / 2);
      g.lineTo(x + dw / 2, y);
      g.lineTo(x, y + dh / 2);
      g.lineTo(x - dw / 2, y);
      g.closePath();
    }
    g.fill();
  }
  const region = { x0: box.i0, y0: box.j0, x1: box.i1 + 1, y1: box.j1 + 1 };
  // Soft tonal variation
  g.globalAlpha = 0.32;
  drawIsoRegion(g, tex.ground, tex.px, region, m);
  g.globalAlpha = 1;

  // Detail textures kept on their own ground by a mask
  if (!scratchCanvas) scratchCanvas = document.createElement('canvas');
  if (scratchCanvas.width < w || scratchCanvas.height < h) {
    scratchCanvas.width = Math.max(w, scratchCanvas.width);
    scratchCanvas.height = Math.max(h, scratchCanvas.height);
  }
  const sc = scratchCanvas.getContext('2d')!;
  for (const kind of ['grass', 'forest', 'sand'] as const) {
    if (!present.has(kind) || zs < 24) continue; // too small to show texture (it would only shimmer)
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.globalCompositeOperation = 'source-over';
    sc.clearRect(0, 0, scratchCanvas.width, scratchCanvas.height);
    const pat = sc.createPattern(det[kind], 'repeat');
    if (!pat) continue;
    const tp = det.tiles[kind] / det[kind].width; // tiles per texture pixel
    pat.setTransform(new DOMMatrix([m.a * tp, m.b * tp, m.c * tp, m.d * tp, m.e, m.f]));
    sc.fillStyle = pat;
    sc.fillRect(0, 0, w, h);
    sc.globalCompositeOperation = 'destination-in';
    drawIsoRegion(sc, tex.masks[kind], tex.px, region, m);
    g.globalAlpha = kind === 'forest' ? 0.9 : 0.8;
    g.drawImage(scratchCanvas, 0, 0, w, h, 0, 0, w, h);
    g.globalAlpha = 1;
  }

  // Mountains (rock grain anchored on the world, so it is continuous from one chunk to the next)
  const rockPat = zs >= 24 ? g.createPattern(det.rock, 'repeat') : null;
  rockPat?.setTransform(new DOMMatrix([zs / 110, 0, 0, zs / 110, m.e, m.f]));
  drawMountains(g, local, zs, box, w, h, rockPat);
  return canvas;
}

export interface GroundView {
  toScreen: (x: number, y: number) => { x: number; y: number };
  s: number;
  W: number;
  H: number;
  dpr: number;
  /** Visible part of the map, in tiles */
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** Time spent baking per frame at most, in ms */
  budget?: number;
}

/** The ground of the whole map, cut in chunks that are baked on demand, kept, and only drawn (cheap) while panning */
export function createGround(size: number) {
  const chunks = new Map<string, Chunk>();
  let frame = 0;
  const key = (zs: number, ci: number, cj: number) => `${zs}:${ci},${cj}`;
  const n = Math.ceil(size / CHUNK);
  // The ground as last drawn: while the view does not move (and nothing new was baked) it is reused as is
  let composite: HTMLCanvasElement | null = null;
  let compositeKey = '';
  let version = 0;

  return {
    /** Draws the ground, baking a few missing chunks; returns how many visible chunks are still missing */
    draw(g: CanvasRenderingContext2D, v: GroundView): number {
      frame++;
      const { s, toScreen, W, H, dpr, bounds } = v;
      const here = toScreen(0, 0);
      const viewKey = `${here.x.toFixed(2)},${here.y.toFixed(2)},${s},${W},${H},${dpr},${version}`;
      if (composite && compositeKey === viewKey) {
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(composite, 0, 0);
        g.restore();
        return 0;
      }
      const want = s * Math.min(dpr, 1.5);
      const zs = BUCKETS.find((b) => b >= want * 0.95) ?? BUCKETS[BUCKETS.length - 1]!;
      const f = s / zs;
      const N = CHUNK + 2 * PAD;
      const lift = Math.ceil(zs * 1.25);
      const rectOf = (ci: number, cj: number) => {
        const p = toScreen(ci * CHUNK - PAD, cj * CHUNK - PAD);
        const x = p.x - ((N * zs) / 2) * f;
        const y = p.y - lift * f;
        return { x, y, w: Math.ceil(N * zs) * f, h: Math.ceil((N * zs) / 2 + lift) * f };
      };
      const c0 = Math.max(0, Math.floor(bounds.x0 / CHUNK) - 1);
      const c1 = Math.min(n - 1, Math.floor(bounds.x1 / CHUNK) + 1);
      const r0 = Math.max(0, Math.floor(bounds.y0 / CHUNK) - 1);
      const r1 = Math.min(n - 1, Math.floor(bounds.y1 / CHUNK) + 1);
      const visible: { ci: number; cj: number; r: ReturnType<typeof rectOf> }[] = [];
      for (let cj = r0; cj <= r1; cj++)
        for (let ci = c0; ci <= c1; ci++) {
          const r = rectOf(ci, cj);
          if (r.x > W || r.y > H || r.x + r.w < 0 || r.y + r.h < 0) continue;
          visible.push({ ci, cj, r });
        }
      visible.sort((a, b) => a.ci + a.cj - (b.ci + b.cj) || a.ci - b.ci);
      const get = (ci: number, cj: number) => {
        const c = chunks.get(key(zs, ci, cj));
        if (c) return c;
        // Fall back on a chunk baked at another zoom, scaled, while the right one is not ready
        for (const other of BUCKETS) {
          const o = chunks.get(key(other, ci, cj));
          if (o) return o;
        }
        return null;
      };
      const missing = visible.filter(({ ci, cj }) => !chunks.has(key(zs, ci, cj)));

      if (!composite || composite.width !== Math.round(W * dpr) || composite.height !== Math.round(H * dpr)) {
        composite = document.createElement('canvas');
        composite.width = Math.round(W * dpr);
        composite.height = Math.round(H * dpr);
      }
      const cg = composite.getContext('2d')!;
      cg.setTransform(1, 0, 0, 1, 0, 0);
      cg.clearRect(0, 0, composite.width, composite.height);
      // Placeholder: the soft picture of the whole map, under the chunks that are not ready
      const anyBlank = visible.some(({ ci, cj }) => !get(ci, cj));
      if (anyBlank) {
        const tex = terrainTextures(size);
        const o = toScreen(0, 0);
        const k = s / tex.px;
        cg.save();
        cg.setTransform(dpr * (k / 2), dpr * (k / 4), dpr * (-k / 2), dpr * (k / 4), dpr * o.x, dpr * o.y);
        cg.imageSmoothingEnabled = true;
        cg.drawImage(tex.ground, 0, 0);
        cg.restore();
      }

      cg.save();
      cg.setTransform(dpr, 0, 0, dpr, 0, 0);
      cg.imageSmoothingEnabled = true;
      cg.imageSmoothingQuality = 'medium';
      for (const { ci, cj } of visible) {
        const c = get(ci, cj);
        if (!c) continue;
        c.last = frame;
        const cf = s / c.zs;
        const p = toScreen(ci * CHUNK - PAD, cj * CHUNK - PAD);
        cg.drawImage(
          c.canvas,
          p.x - ((N * c.zs) / 2) * cf,
          p.y - Math.ceil(c.zs * 1.25) * cf,
          c.canvas.width * cf,
          c.canvas.height * cf,
        );
      }
      cg.restore();
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(composite, 0, 0);
      g.restore();

      // Bake the nearest missing chunks (a time budget per frame); when everything visible is there, the ring around
      const cx = (bounds.x0 + bounds.x1) / 2;
      const cy = (bounds.y0 + bounds.y1) / 2;
      const dist = (ci: number, cj: number) => Math.hypot((ci + 0.5) * CHUNK - cx, (cj + 0.5) * CHUNK - cy);
      const queue = missing.map(({ ci, cj }) => ({ ci, cj }));
      if (!queue.length) {
        for (let cj = Math.max(0, r0 - 1); cj <= Math.min(n - 1, r1 + 1); cj++)
          for (let ci = Math.max(0, c0 - 1); ci <= Math.min(n - 1, c1 + 1); ci++)
            if (!chunks.has(key(zs, ci, cj))) queue.push({ ci, cj });
      }
      queue.sort((a, b) => dist(a.ci, a.cj) - dist(b.ci, b.cj));
      const t0 = performance.now();
      const budget = v.budget ?? 7;
      let baked = 0;
      for (const q of queue) {
        if (performance.now() - t0 > budget) break;
        chunks.set(key(zs, q.ci, q.cj), { canvas: bakeChunk(size, q.ci, q.cj, zs), zs, last: frame });
        baked++;
      }
      // Nothing missing and nothing new: the picture of this view can be reused until the view moves
      if (baked) version++;
      compositeKey = baked || missing.length ? '' : viewKey;
      // Keep the memory bounded: forget the chunks that were not drawn for a long time
      if (chunks.size > 280) {
        const old = [...chunks.entries()].sort((a, b) => a[1].last - b[1].last).slice(0, chunks.size - 230);
        for (const [k] of old) chunks.delete(k);
      }
      return missing.length;
    },
  };
}

/** Draws a picture laid on the ground plane of the screen (pixel (u, v) ↔ tile (u · tilesPerPixel, v · tilesPerPixel)) */
export function drawIsoImage(
  target: CanvasRenderingContext2D,
  img: CanvasImageSource,
  origin: { x: number; y: number },
  tilesPerPixel: number,
  s: number,
  ratio: number,
) {
  const k = tilesPerPixel * s;
  target.save();
  target.setTransform(
    ratio * (k / 2),
    ratio * (k / 4),
    ratio * (-k / 2),
    ratio * (k / 4),
    ratio * origin.x,
    ratio * origin.y,
  );
  target.imageSmoothingEnabled = true;
  target.imageSmoothingQuality = 'high';
  target.drawImage(img, 0, 0);
  target.restore();
}

/** Same as `drawIsoImage` but only the part of the picture that covers the given tiles (what is on screen) */
export function drawIsoRegion2(
  target: CanvasRenderingContext2D,
  img: HTMLCanvasElement,
  origin: { x: number; y: number },
  px: number,
  s: number,
  ratio: number,
  tiles: { x0: number; y0: number; x1: number; y1: number },
) {
  const x0 = Math.max(0, Math.floor(tiles.x0)),
    y0 = Math.max(0, Math.floor(tiles.y0));
  const x1 = Math.min(img.width / px, Math.ceil(tiles.x1)),
    y1 = Math.min(img.height / px, Math.ceil(tiles.y1));
  if (x1 <= x0 || y1 <= y0) return;
  const k = s;
  target.save();
  target.setTransform(
    ratio * (k / 2),
    ratio * (k / 4),
    ratio * (-k / 2),
    ratio * (k / 4),
    ratio * origin.x,
    ratio * origin.y,
  );
  target.imageSmoothingEnabled = true;
  target.imageSmoothingQuality = 'low';
  target.drawImage(img, x0 * px, y0 * px, (x1 - x0) * px, (y1 - y0) * px, x0, y0, x1 - x0, y1 - y0);
  target.restore();
}
