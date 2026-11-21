import { animBase, spriteUrl } from './assets';

/** An animated Pokémon sprite sheet (Showdown frames packed in a grid, with a delay per frame) */
interface Atlas {
  img: HTMLImageElement;
  frames: { x: number; y: number; w: number; h: number }[];
  starts: number[];
  total: number;
}

const atlases = new Map<string, Atlas | 'loading' | 'missing'>();
const stills = new Map<string, HTMLImageElement>();

function still(id: number, shiny: boolean) {
  const key = `${id}${shiny ? 's' : ''}`;
  let i = stills.get(key);
  if (!i) {
    i = new Image();
    i.src = spriteUrl(id, shiny);
    stills.set(key, i);
  }
  return i.complete && i.naturalWidth > 0 ? i : null;
}

function load(id: number, shiny: boolean) {
  const key = `${id}${shiny ? 's' : ''}`;
  atlases.set(key, 'loading');
  const base = animBase(id, shiny);
  void (async () => {
    try {
      const meta = (await (await fetch(`${base}.json`)).json()) as {
        frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }>;
        meta: { delays: number[] };
      };
      const img = new Image();
      img.src = `${base}.png`;
      await img.decode();
      const names = Object.keys(meta.frames).sort((a, b) => Number(a) - Number(b));
      const frames = names.map((n) => meta.frames[n]!.frame);
      const starts: number[] = [];
      let total = 0;
      frames.forEach((_, i) => {
        starts.push(total);
        total += Math.max(20, meta.meta.delays[i] ?? 80);
      });
      atlases.set(key, { img, frames, starts, total });
    } catch {
      atlases.set(key, 'missing');
    }
  })();
}

const ZOOM = 4;
const PAD = 8;
const enlarged = new Map<string, HTMLCanvasElement>();
/**
 * A frame enlarged four times with smooth contours: bilinear enlargement, a light blur, then the transparency is pushed
 * back to a sharp edge. The result looks drawn at a higher definition instead of showing the pixels of the small sprite.
 * Made once per frame and kept.
 */
function enlargedFrame(
  key: string,
  i: number,
  img: HTMLImageElement,
  f: { x: number; y: number; w: number; h: number },
) {
  const k = `${key}:${i}`;
  let c = enlarged.get(k);
  if (c) return c;
  const W = f.w * ZOOM + PAD * 2;
  const H = f.h * ZOOM + PAD * 2;
  const a = document.createElement('canvas');
  a.width = W;
  a.height = H;
  const ga = a.getContext('2d')!;
  ga.imageSmoothingEnabled = true;
  ga.imageSmoothingQuality = 'high';
  ga.drawImage(img, f.x, f.y, f.w, f.h, PAD, PAD, f.w * ZOOM, f.h * ZOOM);
  c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const gc = c.getContext('2d', { willReadFrequently: true })!;
  gc.filter = 'blur(2.6px)';
  gc.drawImage(a, 0, 0);
  gc.filter = 'none';
  const d = gc.getImageData(0, 0, W, H);
  for (let p = 3; p < d.data.length; p += 4) {
    const al = d.data[p]! / 255;
    d.data[p] = Math.max(0, Math.min(1, (al - 0.5) * 4.5 + 0.5)) * 255;
  }
  gc.putImageData(d, 0, 0);
  enlarged.set(k, c);
  return c;
}

/**
 * Draws a Pokémon standing on the point (x, y): animated when its sheet is loaded, its still sprite meanwhile.
 * `scale` is screen pixels per sprite pixel, `flip` mirrors it, `phase` offsets the animation (ms).
 */
export function drawPokemon(
  g: CanvasRenderingContext2D,
  id: number,
  shiny: boolean,
  x: number,
  y: number,
  scale: number,
  flip: boolean,
  time: number,
  phase = 0,
  /** Smooth it even when enlarged (a giant sprite looks jagged with nearest-neighbour scaling) */
  smooth = false,
) {
  const key = `${id}${shiny ? 's' : ''}`;
  let a = atlases.get(key);
  if (!a) {
    load(id, shiny);
    a = 'loading';
  }
  let img: CanvasImageSource | null = null;
  let sx = 0;
  let sy = 0;
  let w = 0;
  let h = 0;
  if (a !== 'loading' && a !== 'missing') {
    const t = (time + phase) % a.total;
    let i = a.frames.length - 1;
    for (let k = 0; k < a.starts.length; k++)
      if (a.starts[k]! > t) {
        i = Math.max(0, k - 1);
        break;
      }
    const f = a.frames[i]!;
    if (smooth && scale >= 2) {
      // Giant sprite: the enlarged, smoothed frame (its transparent border keeps the feet on the ground)
      const big = enlargedFrame(key, i, a.img, f);
      const k = scale / ZOOM;
      g.save();
      g.translate(x, y);
      if (flip) g.scale(-1, 1);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(big, -(big.width * k) / 2, -(big.height - PAD) * k, big.width * k, big.height * k);
      g.restore();
      return { w: f.w * scale, h: f.h * scale };
    }
    img = a.img;
    sx = f.x;
    sy = f.y;
    w = f.w;
    h = f.h;
  } else {
    const s = still(id, shiny);
    if (s) {
      img = s;
      w = s.naturalWidth;
      h = s.naturalHeight;
    }
  }
  if (!img) return { w: 0, h: 0 };
  const dw = w * scale;
  const dh = h * scale;
  g.save();
  g.translate(x, y);
  if (flip) g.scale(-1, 1);
  // Crisp when enlarged, smooth when shrunk (nearest-neighbour shrinking shimmers while the camera zooms)
  g.imageSmoothingEnabled = smooth || scale < 1;
  if (smooth) g.imageSmoothingQuality = 'high';
  g.drawImage(img, sx, sy, w, h, -dw / 2, -dh, dw, dh);
  g.restore();
  return { w: dw, h: dh };
}
