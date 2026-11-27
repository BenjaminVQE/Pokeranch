import type { CityBuildingType, WorldNodeType } from '@pokeranch/shared';

/**
 * Pixel art drawn in code: low-resolution canvases, scaled up without smoothing. Every sprite is drawn on an
 * isometric grid: a 64-pixel-wide sprite covers one map tile (the town hall, 128 pixels, covers 2 × 2 tiles).
 */
type G = CanvasRenderingContext2D;

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return { c, g };
};

const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * f);
  const g = clamp(((n >> 8) & 255) * f);
  const b = clamp((n & 255) * f);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

const poly = (g: G, pts: [number, number][], fill: string, stroke?: string) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = 1;
    g.stroke();
  }
};

/** An isometric box: footprint of `k` × the full tile (unit `u` = half the sprite width), `h` pixels tall */
function box(
  g: G,
  cx: number,
  baseY: number,
  u: number,
  k: number,
  h: number,
  color: string,
  topColor = shade(color, 1.18),
) {
  const dx = u * k;
  const dy = (u * k) / 2;
  const top = baseY - h;
  const line = shade(color, 0.5);
  poly(
    g,
    [
      [cx - dx, top],
      [cx, top + dy],
      [cx, baseY + dy],
      [cx - dx, baseY],
    ],
    shade(color, 0.82),
    line,
  );
  poly(
    g,
    [
      [cx + dx, top],
      [cx, top + dy],
      [cx, baseY + dy],
      [cx + dx, baseY],
    ],
    shade(color, 0.62),
    line,
  );
  poly(
    g,
    [
      [cx, top - dy],
      [cx + dx, top],
      [cx, top + dy],
      [cx - dx, top],
    ],
    topColor,
    line,
  );
}

/** A flat isometric diamond on the ground */
function flat(g: G, cx: number, cy: number, u: number, k: number, color: string, stroke?: string) {
  const dx = u * k;
  const dy = (u * k) / 2;
  poly(
    g,
    [
      [cx, cy - dy],
      [cx + dx, cy],
      [cx, cy + dy],
      [cx - dx, cy],
    ],
    color,
    stroke,
  );
}

const dot = (g: G, x: number, y: number, r: number, color: string) => {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
};

const rect = (g: G, x: number, y: number, w: number, h: number, color: string) => {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
};

/** Sprite of a building. The footprint's centre is at (width / 2, anchorY) of the returned canvas. */
export interface Art {
  c: HTMLCanvasElement;
  /** y of the footprint centre in the sprite, in logical pixels */
  anchorY: number;
  /** Picture pixels per logical pixel (the smooth sprites are drawn bigger and shrunk, default 1) */
  res?: number;
}

const cache = new Map<string, Art>();
const memo = (key: string, make: () => Art) => {
  let a = cache.get(key);
  if (!a) {
    a = make();
    cache.set(key, a);
  }
  return a;
};

// ---- city buildings -----------------------------------------------------------------------------------------------

// ---- the shared look: grey bricks, orange roofs, soft shading (like the walls and the towers) ------------------------
const SS = 3; // drawn 3 times bigger, shrunk when shown, so the edges stay smooth

const ROOF = { top: '#cf7634', left: '#a2501f', right: '#7c3b16', line: '#5a2a0e' };

/** A bigger canvas with a logical coordinate system of `w` × `h` */
const smoothCanvas = (w: number, h: number) => {
  const { c, g } = canvas(w * SS, h * SS);
  g.imageSmoothingEnabled = true;
  g.scale(SS, SS);
  return { c, g };
};

/** Runs `fn` in the coordinates of one face of a box (x along the face, y from its top edge down), clipped to it */
function onFace(g: G, left: boolean, cx: number, top: number, hw: number, body: number, fn: () => void) {
  g.save();
  if (left) g.transform(1, 0.5, 0, 1, cx - hw, top);
  else g.transform(1, -0.5, 0, 1, cx, top + hw / 2);
  g.beginPath();
  g.rect(0, 0, hw, body);
  g.clip();
  fn();
  g.restore();
}

/** The two visible faces of a brick box: footprint half-width `hw`, `body` tall, its foot at (cx, base) */
function brickBody(g: G, cx: number, base: number, hw: number, body: number) {
  const top = base - body;
  const brick = (lit: number) => {
    const bw = 8,
      bh = 6;
    for (let row = 0; row * bh < body; row++)
      for (let col = -1; col * bw < hw + bw; col++) {
        const x = col * bw + (row % 2 ? bw / 2 : 0);
        const dark = (row * 7 + col * 13) % 3 === 0;
        g.fillStyle = dark ? shade('#4a4f59', lit) : shade('#868c96', lit);
        g.fillRect(x + 0.4, row * bh + 0.4, bw - 0.8, bh - 0.8);
      }
  };
  for (const [left, lit] of [
    [true, 1.05],
    [false, 0.72],
  ] as [boolean, number][])
    onFace(g, left, cx, top, hw, body, () => {
      g.fillStyle = shade('#3b3f47', lit);
      g.fillRect(0, 0, hw, body);
      brick(lit);
    });
}

/** A flat orange cap over a brick box (like the wall tops) */
function capSlab(g: G, cx: number, top: number, hw: number, cap = 4) {
  const ch = hw + 2,
    cd = ch / 2;
  poly(
    g,
    [
      [cx - ch, top - cap],
      [cx, top - cap + cd],
      [cx, top + cd],
      [cx - ch, top],
    ],
    ROOF.left,
    ROOF.line,
  );
  poly(
    g,
    [
      [cx + ch, top - cap],
      [cx, top - cap + cd],
      [cx, top + cd],
      [cx + ch, top],
    ],
    ROOF.right,
    ROOF.line,
  );
  poly(
    g,
    [
      [cx, top - cap - cd],
      [cx + ch, top - cap],
      [cx, top - cap + cd],
      [cx - ch, top - cap],
    ],
    ROOF.top,
    ROOF.line,
  );
}

/** An orange hip roof rising to a point */
function hipRoof(g: G, cx: number, top: number, hw: number, rise: number) {
  const ch = hw + 3,
    cd = ch / 2 + 1;
  const apex: [number, number] = [cx, top - rise];
  poly(g, [[cx - ch, top], [cx, top + cd], apex], ROOF.left, ROOF.line);
  poly(g, [[cx + ch, top], [cx, top + cd], apex], ROOF.right, ROOF.line);
  // Tile rows
  g.strokeStyle = 'rgba(60,24,6,0.35)';
  g.lineWidth = 0.7;
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    g.beginPath();
    g.moveTo(cx - ch * (1 - t), top - rise * t);
    g.lineTo(cx, top + cd - (rise + cd) * t);
    g.lineTo(cx + ch * (1 - t), top - rise * t);
    g.stroke();
  }
}

const woodDoor = (g: G, x: number, y: number, w: number, h: number) => {
  g.fillStyle = '#6b4220';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#8a5a2e';
  g.fillRect(x + 0.6, y + 0.6, w - 1.2, h - 1.2);
  g.strokeStyle = 'rgba(40,22,8,0.55)';
  g.lineWidth = 0.5;
  for (let i = 1; i < 4; i++) {
    g.beginPath();
    g.moveTo(x + (w * i) / 4, y);
    g.lineTo(x + (w * i) / 4, y + h);
    g.stroke();
  }
};
const windowPane = (g: G, x: number, y: number, w: number, h: number) => {
  g.fillStyle = '#2b3342';
  g.fillRect(x - 0.7, y - 0.7, w + 1.4, h + 1.4);
  g.fillStyle = '#7ab8e8';
  g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.fillRect(x, y, w * 0.4, h * 0.45);
};
const shadowPad = (g: G, cx: number, base: number, hw: number) => {
  g.fillStyle = 'rgba(30,22,10,0.28)';
  g.beginPath();
  g.ellipse(cx, base + hw * 0.2, hw * 1.15, hw * 0.55, 0, 0, Math.PI * 2);
  g.fill();
};
const BASE = 44;

/** An Oran berry bush: a short trunk, a round canopy lit from the top left, and blue berries */
function oranBush(g: G, x: number, y: number, r: number) {
  const TAU = Math.PI * 2;
  g.fillStyle = 'rgba(20,40,15,0.3)';
  g.beginPath();
  g.ellipse(x, y + r * 0.45, r * 1.05, r * 0.4, 0, 0, TAU);
  g.fill();
  rect(g, x - r * 0.15, y - r * 0.15, r * 0.3, r * 0.7, '#6b4220');
  const blob = (bx: number, by: number, br: number, c1: string, c2: string) => {
    const gr = g.createRadialGradient(bx - br * 0.3, by - br * 0.35, br * 0.1, bx, by, br);
    gr.addColorStop(0, c1);
    gr.addColorStop(1, c2);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(bx, by, br, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(18,60,26,0.7)';
    g.lineWidth = 0.5;
    g.stroke();
  };
  blob(x - r * 0.55, y - r * 0.55, r * 0.62, '#7fd35f', '#2c8338');
  blob(x + r * 0.55, y - r * 0.55, r * 0.62, '#6cc653', '#2a7a34');
  blob(x, y - r * 1.05, r * 0.74, '#a2e582', '#348f3c');
  for (const [dx, dy] of [
    [-0.75, -0.45],
    [0.1, -1.4],
    [0.75, -0.4],
    [-0.15, -0.75],
    [0.45, -1.05],
    [-0.5, -1.05],
  ] as [number, number][]) {
    const bx = x + dx * r;
    const by = y + dy * r;
    g.fillStyle = '#2f6fd8';
    g.strokeStyle = '#173b8a';
    g.lineWidth = 0.4;
    g.beginPath();
    g.arc(bx, by, r * 0.2, 0, TAU);
    g.fill();
    g.stroke();
    dot(g, bx - r * 0.06, by - r * 0.07, r * 0.07, '#cfe2ff');
  }
}

/** The berry field: a low brick planter with tilled soil and three Oran bushes (same bricks as the other buildings) */
function drawBerryFieldS(g: G) {
  const cx = 32,
    hw = 22,
    body = 5,
    top = BASE - body;
  shadowPad(g, cx, BASE, hw);
  brickBody(g, cx, BASE, hw, body);
  // Stone coping, then the soil inside it
  flat(g, cx, top, hw, 1, '#a3a9b3', '#4a4f59');
  const d = hw * 0.84;
  flat(g, cx, top, d, 1, '#6b4a2b', '#3a2616');
  // Furrows along one direction of the plot
  const L: [number, number] = [cx - d, top],
    T: [number, number] = [cx, top - d / 2],
    R: [number, number] = [cx + d, top],
    B: [number, number] = [cx, top + d / 2];
  for (const t of [0.2, 0.4, 0.6, 0.8]) {
    g.beginPath();
    g.moveTo(L[0] + (T[0] - L[0]) * t, L[1] + (T[1] - L[1]) * t);
    g.lineTo(B[0] + (R[0] - B[0]) * t, B[1] + (R[1] - B[1]) * t);
    g.strokeStyle = 'rgba(52,32,16,0.7)';
    g.lineWidth = 1;
    g.stroke();
    g.strokeStyle = 'rgba(150,108,66,0.45)';
    g.lineWidth = 0.5;
    g.translate(0, 0.9);
    g.stroke();
    g.translate(0, -0.9);
  }
  // Bushes from back to front
  oranBush(g, cx, top - 3, 7);
  oranBush(g, cx - 10, top + 1, 6.5);
  oranBush(g, cx + 10, top + 1, 6.5);
  // A little basket of berries in front
  rect(g, cx - 3, top + 7, 6, 3, '#9a6b3a');
  dot(g, cx - 1.2, top + 6.8, 1.3, '#2f6fd8');
  dot(g, cx + 1.4, top + 6.8, 1.3, '#4f8be8');
}

function drawMineS(g: G) {
  const cx = 32,
    hw = 21,
    body = 14,
    top = BASE - body;
  shadowPad(g, cx, BASE, hw);
  brickBody(g, cx, BASE, hw, body);
  onFace(g, true, cx, top, hw, body, () => {
    // Arched dark mouth with wooden beams
    g.fillStyle = '#7c5a2e';
    g.fillRect(3.5, 2.5, 11, 11.5);
    g.fillStyle = '#17110c';
    g.beginPath();
    g.moveTo(5, 14);
    g.lineTo(5, 7);
    g.quadraticCurveTo(9, 2.5, 13, 7);
    g.lineTo(13, 14);
    g.closePath();
    g.fill();
  });
  capSlab(g, cx, top, hw);
  // Gold nuggets in front of the entrance and a little cart
  for (const [x, y, r] of [
    [22, 52, 2.4],
    [26, 54, 2.8],
    [30, 52, 2.4],
    [25, 50, 2.2],
  ] as [number, number, number][]) {
    g.fillStyle = '#fbbf24';
    g.strokeStyle = '#a16207';
    g.lineWidth = 0.6;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#fff3b0';
    g.fillRect(x - r * 0.5, y - r * 0.6, r * 0.5, r * 0.4);
  }
  g.fillStyle = '#5a3d1a';
  g.beginPath();
  g.moveTo(44, 50);
  g.lineTo(54, 50);
  g.lineTo(52, 56);
  g.lineTo(46, 56);
  g.closePath();
  g.fill();
  g.fillStyle = '#fbbf24';
  g.fillRect(45.5, 48.5, 7, 2);
  for (const x of [47, 51]) dot(g, x, 57, 1.4, '#1f2937');
}

function drawLabS(g: G) {
  const cx = 32,
    hw = 21,
    body = 19,
    top = BASE - body;
  shadowPad(g, cx, BASE, hw);
  brickBody(g, cx, BASE, hw, body);
  onFace(g, true, cx, top, hw, body, () => {
    windowPane(g, 3, 6, 5, 7);
    windowPane(g, 12, 6, 5, 7);
  });
  onFace(g, false, cx, top, hw, body, () => {
    // Poké Ball emblem
    g.fillStyle = '#f8fafc';
    g.beginPath();
    g.arc(10.5, 9, 5.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ef4444';
    g.beginPath();
    g.arc(10.5, 9, 5.5, Math.PI, 0);
    g.fill();
    g.fillStyle = '#1f2937';
    g.fillRect(5, 8.5, 11, 1.2);
    g.beginPath();
    g.arc(10.5, 9, 1.8, 0, Math.PI * 2);
    g.fill();
  });
  capSlab(g, cx, top, hw);
  // Blue glass dome on the roof
  const roof = top - 4;
  g.fillStyle = '#3b82f6';
  g.strokeStyle = '#1d4ed8';
  g.lineWidth = 0.8;
  g.beginPath();
  g.ellipse(cx, roof - 1, 11, 6, 0, Math.PI, 0);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.5)';
  g.beginPath();
  g.ellipse(cx - 4, roof - 5, 3.5, 1.8, -0.4, 0, Math.PI * 2);
  g.fill();
}

function drawPensionS(g: G) {
  const cx = 32,
    hw = 21,
    body = 14,
    top = BASE - body;
  shadowPad(g, cx, BASE, hw);
  brickBody(g, cx, BASE, hw, body);
  onFace(g, true, cx, top, hw, body, () => {
    woodDoor(g, 3.5, 5.5, 5.5, 8.5);
    windowPane(g, 12, 5, 5, 5.5);
  });
  onFace(g, false, cx, top, hw, body, () => {
    windowPane(g, 3, 5, 5, 5.5);
    // Heart sign
    g.fillStyle = '#ef4444';
    g.beginPath();
    g.arc(13, 6.5, 2, 0, Math.PI * 2);
    g.arc(16.6, 6.5, 2, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(11.2, 7.4);
    g.lineTo(18.4, 7.4);
    g.lineTo(14.8, 11.2);
    g.closePath();
    g.fill();
  });
  hipRoof(g, cx, top, hw, 15);
  // Brick chimney
  g.fillStyle = '#6b6f78';
  g.fillRect(40, top - 17, 4, 8);
  g.fillStyle = '#4a4f59';
  g.fillRect(39.2, top - 18.2, 5.6, 2);
}

function drawStorageS(g: G) {
  const cx = 32,
    hw = 22,
    body = 13,
    top = BASE - body;
  shadowPad(g, cx, BASE, hw);
  brickBody(g, cx, BASE, hw, body);
  onFace(g, true, cx, top, hw, body, () => {
    // Big double door
    woodDoor(g, 4, 3.5, 7, 9.5);
    woodDoor(g, 11.4, 3.5, 7, 9.5);
    g.fillStyle = '#fbbf24';
    g.fillRect(10.4, 8, 1.2, 1.2);
  });
  capSlab(g, cx, top, hw);
  // Crates
  const crate = (x: number, y: number, w: number, hgt: number) => {
    g.fillStyle = '#c98f4a';
    g.fillRect(x, y, w, hgt);
    g.strokeStyle = '#7a4f20';
    g.lineWidth = 0.7;
    g.strokeRect(x, y, w, hgt);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + w, y + hgt);
    g.moveTo(x + w, y);
    g.lineTo(x, y + hgt);
    g.stroke();
  };
  crate(46, 49, 7, 7);
  crate(50, 44, 6, 6);
  crate(12, 51, 6, 6);
  dot(g, 32, 52, 2.6, '#fbbf24');
}

function drawBarracksS(g: G) {
  const cx = 32,
    hw = 21,
    body = 15,
    top = BASE - body;
  shadowPad(g, cx, BASE, hw);
  brickBody(g, cx, BASE, hw, body);
  onFace(g, true, cx, top, hw, body, () => {
    woodDoor(g, 8, 6, 6, 9);
  });
  onFace(g, false, cx, top, hw, body, () => {
    // Shield with crossed swords
    g.fillStyle = '#1d4ed8';
    g.strokeStyle = '#fbbf24';
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(6, 2.5);
    g.lineTo(15, 2.5);
    g.lineTo(15, 9);
    g.lineTo(10.5, 13);
    g.lineTo(6, 9);
    g.closePath();
    g.fill();
    g.stroke();
    g.strokeStyle = '#e5e7eb';
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(7.5, 4.5);
    g.lineTo(13.5, 10);
    g.moveTo(13.5, 4.5);
    g.lineTo(7.5, 10);
    g.stroke();
  });
  hipRoof(g, cx, top, hw, 12);
  // Banner on a pole
  g.strokeStyle = '#5a4a30';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(52, BASE - 4);
  g.lineTo(52, 12);
  g.stroke();
  poly(
    g,
    [
      [52, 12],
      [62, 16],
      [52, 21],
    ],
    '#ef4444',
    '#7f1d1d',
  );
}

function drawWatchtowerS(g: G) {
  const cx = 32,
    hw = 13,
    body = 30,
    top = BASE - body;
  shadowPad(g, cx, BASE, hw + 4);
  brickBody(g, cx, BASE, hw, body);
  onFace(g, true, cx, top, hw, body, () => {
    woodDoor(g, 4, body - 9, 5, 9);
    windowPane(g, 4.5, 6, 4, 6);
    windowPane(g, 4.5, 16, 4, 5);
  });
  onFace(g, false, cx, top, hw, body, () => {
    windowPane(g, 4, 8, 4, 6);
  });
  capSlab(g, cx, top, hw);
  // Lantern room on top with a hip roof and a lit window
  const lt = top - 4;
  brickBody(g, cx, lt, 8, 9);
  onFace(g, true, cx, lt - 9, 8, 9, () => {
    g.fillStyle = '#fde68a';
    g.fillRect(2, 2, 4, 5);
  });
  hipRoof(g, cx, lt - 9, 8, 9);
  g.strokeStyle = '#2b2f36';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(cx, lt - 18);
  g.lineTo(cx, lt - 25);
  g.stroke();
  poly(
    g,
    [
      [cx, lt - 25],
      [cx + 8, lt - 22],
      [cx, lt - 19],
    ],
    '#38bdf8',
    'rgba(0,0,0,0.5)',
  );
}

function drawRampartS(g: G) {
  const cx = 32,
    hw = 22,
    body = 12,
    top = BASE - body;
  shadowPad(g, cx, BASE, hw);
  brickBody(g, cx, BASE, hw, body);
  onFace(g, true, cx, top, hw, body, () => {
    // Shield emblem
    g.fillStyle = '#1d4ed8';
    g.strokeStyle = '#fbbf24';
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(8, 2);
    g.lineTo(15, 2);
    g.lineTo(15, 7);
    g.lineTo(11.5, 10.5);
    g.lineTo(8, 7);
    g.closePath();
    g.fill();
    g.stroke();
  });
  capSlab(g, cx, top, hw, 3);
  // Battlements: a row of little orange teeth along the two front edges of the roof
  g.fillStyle = ROOF.left;
  g.strokeStyle = ROOF.line;
  g.lineWidth = 0.6;
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const x = cx - hw * (1 - t),
      y = top - 3 + (hw / 2) * (1 - t) + (hw / 2) * 0;
    g.fillRect(x - 1.6, y - 6 + (hw / 2) * (1 - t) * 0, 3.2, 4);
    g.strokeRect(x - 1.6, y - 6, 3.2, 4);
  }
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const x = cx + hw * t,
      y = top - 3 + (hw / 2) * t - (hw / 2) * 0;
    g.fillStyle = ROOF.right;
    g.fillRect(x - 1.6, y - 6, 3.2, 4);
    g.strokeRect(x - 1.6, y - 6, 3.2, 4);
  }
}

/** The Académie: a stone hall under a blue dome, an open book over the door */
function drawAcademyS(g: G) {
  const cx = 32,
    hw = 21,
    body = 16,
    top = BASE - body;
  shadowPad(g, cx, BASE, hw);
  brickBody(g, cx, BASE, hw, body);
  onFace(g, true, cx, top, hw, body, () => {
    woodDoor(g, 8, 7, 6, 9);
  });
  onFace(g, false, cx, top, hw, body, () => {
    // Open book
    g.fillStyle = '#f8fafc';
    g.strokeStyle = '#1e3a8a';
    g.lineWidth = 0.8;
    for (const dir of [-1, 1]) {
      g.beginPath();
      g.moveTo(10.5, 5);
      g.lineTo(10.5 + dir * 6, 3.5);
      g.lineTo(10.5 + dir * 6, 10);
      g.lineTo(10.5, 11.5);
      g.closePath();
      g.fill();
      g.stroke();
    }
  });
  capSlab(g, cx, top, hw, 3);
  // Dome, with a golden finial
  const foot = top - 3;
  const dome = g.createLinearGradient(cx - 13, 0, cx + 13, 0);
  dome.addColorStop(0, '#60a5fa');
  dome.addColorStop(1, '#1e40af');
  g.fillStyle = dome;
  g.strokeStyle = '#172554';
  g.lineWidth = 1;
  g.beginPath();
  g.ellipse(cx, foot, 13, 16, 0, Math.PI, Math.PI * 2);
  g.ellipse(cx, foot, 13, 5, 0, 0, Math.PI);
  g.fill();
  g.stroke();
  g.strokeStyle = '#fbbf24';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(cx, foot - 16);
  g.lineTo(cx, foot - 22);
  g.stroke();
  dot(g, cx, foot - 23, 2.4, '#fbbf24');
}

/** A brick hall under a coloured hip roof, with an emblem on its right wall */
function drawCivic(g: G, left: string, right: string, line: string, emblem: () => void) {
  const cx = 32,
    hw = 21,
    body = 16,
    top = BASE - body;
  shadowPad(g, cx, BASE, hw);
  brickBody(g, cx, BASE, hw, body);
  onFace(g, true, cx, top, hw, body, () => {
    woodDoor(g, 8, 7, 6, 9);
  });
  onFace(g, false, cx, top, hw, body, emblem);
  const ch = hw + 3,
    cd = ch / 2 + 1;
  const apex: [number, number] = [cx, top - 15];
  poly(g, [[cx - ch, top], [cx, top + cd], apex], left, line);
  poly(g, [[cx + ch, top], [cx, top + cd], apex], right, line);
}

/** Marché: a green roof and a coin */
const drawMarketS = (g: G) =>
  drawCivic(g, '#34d399', '#047857', '#064e3b', () => {
    dot(g, 11, 8, 5, '#fbbf24');
    dot(g, 11, 8, 2.4, '#b45309');
  });

/** Dojo: a red roof and a black belt */
const drawDojoS = (g: G) =>
  drawCivic(g, '#f87171', '#b91c1c', '#450a0a', () => {
    g.fillStyle = '#111827';
    g.fillRect(3, 6, 16, 3.4);
    g.fillRect(8, 8, 2.6, 6);
    g.fillRect(12, 8, 2.6, 5);
  });

/** Atelier de fossiles: a sandy roof and an ammonite */
const drawFossilS = (g: G) =>
  drawCivic(g, '#d6b98c', '#a07c4b', '#5a4326', () => {
    g.strokeStyle = '#f5ead3';
    g.lineWidth = 1.4;
    g.beginPath();
    for (let a = 0; a < Math.PI * 5; a += 0.3) {
      const r = 0.5 + a * 0.36;
      g.lineTo(11 + Math.cos(a) * r, 8 + Math.sin(a) * r);
    }
    g.stroke();
  });

/** Arène de ville: a violet roof and a star */
const drawArenaS = (g: G) =>
  drawCivic(g, '#a78bfa', '#6d28d9', '#2e1065', () => {
    const points: [number, number][] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 2.4 : 6;
      const a = (Math.PI * i) / 5 - Math.PI / 2;
      points.push([11 + Math.cos(a) * r, 8 + Math.sin(a) * r]);
    }
    poly(g, points, '#fde047', '#854d0e');
  });

const SMOOTH_BUILDERS: Record<string, (g: G) => void> = {
  watchtower: drawWatchtowerS,
  rampart: drawRampartS,
  mine: drawMineS,
  lab: drawLabS,
  pension: drawPensionS,
  storage: drawStorageS,
  barracks: drawBarracksS,
  academy: drawAcademyS,
  market: drawMarketS,
  dojo: drawDojoS,
  fossil: drawFossilS,
  arena: drawArenaS,
  berry: drawBerryFieldS,
};

export function buildingArt(type: CityBuildingType): Art {
  return memo(`b:${type}`, () => {
    const { c, g } = smoothCanvas(64, 64);
    SMOOTH_BUILDERS[type]!(g);
    return { c, anchorY: BASE, res: SS };
  });
}

// The walls are the "Wall" model of Hover! (2013): one brick segment, rendered once for each of the two isometric
// directions of a tile edge. `start` / `end` are the bottom ends of the segment's centre line in the picture.
const wallImgs = { down: new Image(), up: new Image() };
let wallsLoaded = 0;
for (const k of ['down', 'up'] as const) {
  wallImgs[k].onload = () => {
    wallsLoaded++;
  };
  wallImgs[k].src = `/world/wall_${k}.png?v=1`;
}
export const WALL_SPRITE = {
  down: { start: { x: 46.9, y: 127.4 }, end: { x: 293.1, y: 250.5 } },
  up: { start: { x: 46.9, y: 250.5 }, end: { x: 293.1, y: 127.4 } },
} as const;
/** The brick wall pictures once both are loaded (null before, the drawn walls stand in) */
/**
 * The walls change material with the level of the Remparts: the stones (greys) and the capping (orange) of the model
 * are repainted, keeping their light and shade. `null` = the model as it is.
 */
export const WALL_STYLES: { name: string; stone: string; cap: string }[] = [
  { name: 'Palissade en bois', stone: '#9a6a3c', cap: '#c79a63' },
  { name: 'Pierre brute', stone: '#a79f8e', cap: '#8a8170' },
  { name: 'Brique', stone: '', cap: '' },
  { name: 'Fer', stone: '#6f86ad', cap: '#c3d4ec' },
  { name: 'Or', stone: '#c9a54a', cap: '#ffe066' },
  { name: 'Cristal rose', stone: '#c46aa8', cap: '#ff9fd6' },
  { name: 'Améthyste', stone: '#7458c4', cap: '#c4a8ff' },
  { name: 'Magma', stone: '#4a3438', cap: '#ff5a2a' },
  { name: 'Diamant', stone: '#bfe6f7', cap: '#4fe3f5' },
];
export const wallStyle = (level: number) =>
  WALL_STYLES[Math.min(Math.max(0, level), WALL_STYLES.length - 1)]!;

function repaint(source: HTMLImageElement | HTMLCanvasElement, level: number): HTMLCanvasElement {
  const { c, g } = canvas(source.width, source.height);
  g.drawImage(source, 0, 0);
  const style = wallStyle(level);
  if (!style.stone) return c;
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const stone = rgb(style.stone);
  const cap = rgb(style.cap);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i]!,
      gr = d[i + 1]!,
      b = d[i + 2]!;
    const max = Math.max(r, gr, b),
      min = Math.min(r, gr, b);
    const light = (max + min) / 510;
    const sat = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
    // Orange (hue 8° to 48°) is the capping; greys are the stones; anything else (the pennant) stays as it is
    const orange =
      sat > 0.35 && max === r && gr >= b && (gr - b) / (max - min) > 0.13 && (gr - b) / (max - min) < 0.8;
    const to = orange ? cap : sat < 0.22 ? stone : null;
    if (!to) continue;
    const k = light / (orange ? 0.45 : 0.5);
    for (let j = 0; j < 3; j++) d[i + j] = Math.min(255, to[j]! * k);
  }
  g.putImageData(img, 0, 0);
  return c;
}

const wallCache = new Map<number, { down: HTMLCanvasElement; up: HTMLCanvasElement }>();
export function wallSprites(level: number) {
  if (wallsLoaded < 2) return null;
  const key = Math.min(Math.max(0, level), WALL_STYLES.length - 1);
  let a = wallCache.get(key);
  if (!a) {
    a = { down: repaint(wallImgs.down, key), up: repaint(wallImgs.up, key) };
    wallCache.set(key, a);
  }
  return a;
}

// The town hall is the Frozen Pokémon Center of Pokémon Black 2 / White 2 (a 3D model, rendered once to an isometric
// picture); a pennant on the roof shows the city level
const hallImg = new Image();
let hallReady = false;
hallImg.onload = () => {
  hallReady = true;
};
hallImg.src = '/world/hall.png';

/** The town hall covering 2 × 2 tiles (128 pixels wide) */
export function hallArt(level: number): Art {
  if (hallReady)
    return memo(`hall:img:${Math.min(10, level)}`, () => {
      const { c, g } = canvas(128, 128);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(hallImg, 0, 0, 128, 128);
      g.imageSmoothingEnabled = false;
      // Pennant on the roof, one notch per level
      rect(g, 96, 8, 1, 26, '#5a4a30');
      poly(
        g,
        [
          [97, 9],
          [111, 14],
          [97, 20],
        ],
        '#38bdf8',
        '#0c4a6e',
      );
      // Two rows of five notches
      for (let i = 0; i < Math.min(10, level); i++)
        rect(g, 99 + (i % 5) * 3, 23 + Math.floor(i / 5) * 3, 2, 2, '#fde047');
      return { c, anchorY: 84 };
    });
  return memo(`hall:${Math.min(5, level)}`, () => {
    const { c, g } = canvas(128, 128);
    const stone = '#b9b0a0';
    flat(g, 64, 90, 64, 0.98, '#8a7a5a', '#4b4130');
    // Keep
    box(g, 64, 94, 64, 0.62, 34 + level * 3, stone);
    poly(
      g,
      [
        [64 - 38, 94 - 34 - level * 3],
        [64, 94 - 34 - level * 3 - 20],
        [64 + 38, 94 - 34 - level * 3],
        [64, 94 - 34 - level * 3 + 20],
      ],
      '#b91c1c',
      '#6b0f0f',
    );
    // Corner towers
    for (const [x, y] of [
      [64, 62],
      [28, 82],
      [100, 82],
      [64, 108],
    ] as [number, number][]) {
      box(g, x, y, 64, 0.17, 30 + level * 2, shade(stone, 1.05));
      poly(
        g,
        [
          [x - 8, y - 30 - level * 2],
          [x, y - 44 - level * 2],
          [x + 8, y - 30 - level * 2],
          [x, y - 24 - level * 2],
        ],
        '#7f1d1d',
      );
    }
    // Gate and a flag
    poly(
      g,
      [
        [56, 104],
        [64, 108],
        [64, 116],
        [56, 112],
      ],
      '#2b1d10',
    );
    rect(g, 63, 8, 1, 34, '#5a4a30');
    poly(
      g,
      [
        [64, 9],
        [78, 14],
        [64, 20],
      ],
      '#38bdf8',
      '#0c4a6e',
    );
    return { c, anchorY: 90 };
  });
}

// ---- resource sites on the map ------------------------------------------------------------------------------------

/** Small sites scattered over the map (a quarter of a tile) */
export function nodeArt(type: WorldNodeType, level: number): Art {
  return memo(`n:${type}:${level}`, () => {
    if (type === 'berry') {
      const { c, g } = smoothCanvas(48, 48);
      const n = 1 + (level >= 4 ? 1 : 0) + (level >= 8 ? 1 : 0);
      const spots: [number, number, number][] = [
        [24, 34, 6.5],
        [15, 37, 5],
        [33, 37, 5],
      ];
      // back to front: the first bush is the biggest
      for (let i = 0; i < n; i++) oranBush(g, ...spots[i]!);
      return { c, anchorY: 36, res: SS };
    }
    // Mines and labs: a small brick hut in the same style as the city buildings
    const { c, g } = smoothCanvas(48, 48);
    const cx = 24,
      hw = 12,
      base = 36,
      body = type === 'mine' ? 7 + level : 9 + level;
    const top = base - body;
    shadowPad(g, cx, base, hw);
    brickBody(g, cx, base, hw, body);
    if (type === 'mine') {
      onFace(g, true, cx, top, hw, body, () => {
        g.fillStyle = '#17110c';
        g.beginPath();
        g.moveTo(2.5, body);
        g.lineTo(2.5, body - 5);
        g.quadraticCurveTo(5.5, body - 9, 8.5, body - 5);
        g.lineTo(8.5, body);
        g.closePath();
        g.fill();
      });
      capSlab(g, cx, top, hw, 3);
      for (let i = 0; i < level + 1; i++) {
        g.fillStyle = '#fbbf24';
        g.strokeStyle = '#a16207';
        g.lineWidth = 0.5;
        g.beginPath();
        g.arc(30 + (i % 3) * 3.6, 40 - Math.floor(i / 3) * 3, 1.7, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    } else {
      onFace(g, false, cx, top, hw, body, () => {
        g.fillStyle = '#f8fafc';
        g.beginPath();
        g.arc(6, body / 2, 3.2, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#ef4444';
        g.beginPath();
        g.arc(6, body / 2, 3.2, Math.PI, 0);
        g.fill();
        g.fillStyle = '#1f2937';
        g.fillRect(2.8, body / 2 - 0.4, 6.4, 0.8);
      });
      hipRoof(g, cx, top, hw, 9);
    }
    return { c, anchorY: 34, res: SS };
  });
}

/**
 * A corner tower of the city walls, in the style of the wall model (grey bricks, orange cap), drawn at 3× and shrunk
 * so it stays smooth. The pennant takes the colour of the owner. Foot of the tower at (width / 2, anchorY).
 */
export function towerArt(flag: string, level: number): Art {
  return memo(`tower:${flag}:${level}`, () => {
    const K = 3;
    const W = 52,
      H = 92;
    const { c, g } = canvas(W * K, H * K);
    g.imageSmoothingEnabled = true;
    g.scale(K, K);
    const cx = W / 2,
      base = 72,
      hw = 10,
      hh = 5,
      body = 34,
      cap = 5;
    // Bricks drawn in a flat rectangle, then laid on a face with a transform
    const bricks = (lit: number) => {
      const bw = 8,
        bh = 6;
      for (let row = 0; row * bh < body; row++)
        for (let col = -1; col * bw < hw + bw; col++) {
          const x = col * bw + (row % 2 ? bw / 2 : 0);
          const dark = (row * 7 + col * 13) % 3 === 0;
          g.fillStyle = dark ? shade('#4a4f59', lit) : shade('#868c96', lit);
          g.fillRect(x + 0.4, body - (row + 1) * bh + 0.4, bw - 0.8, bh - 0.8);
        }
    };
    // Left face (lit) and right face (shade), each a parallelogram of bricks
    const drawFace = (left: boolean, lit: number) => {
      g.save();
      if (left) g.transform(1, 0.5, 0, 1, cx - hw, base - body);
      else g.transform(1, -0.5, 0, 1, cx, base + hh - body);
      g.beginPath();
      g.rect(0, 0, hw, body);
      g.clip();
      g.fillStyle = shade('#3b3f47', lit);
      g.fillRect(0, 0, hw, body);
      bricks(lit);
      g.restore();
    };
    drawFace(true, 1.05);
    drawFace(false, 0.72);
    // Orange cap: a slightly wider slab with a lit top
    const ch = hw + 2,
      cd = hh + 1,
      top = base - body;
    poly(
      g,
      [
        [cx - ch, top - cap],
        [cx, top - cap + cd],
        [cx, top + cd],
        [cx - ch, top],
      ],
      '#a2501f',
      '#5a2a0e',
    );
    poly(
      g,
      [
        [cx + ch, top - cap],
        [cx, top - cap + cd],
        [cx, top + cd],
        [cx + ch, top],
      ],
      '#7c3b16',
      '#4a2209',
    );
    poly(
      g,
      [
        [cx, top - cap - cd],
        [cx + ch, top - cap],
        [cx, top - cap + cd],
        [cx - ch, top - cap],
      ],
      '#cf7634',
      '#6b320f',
    );
    // Pennant in the owner's colour
    const poleTop = top - cap - 18;
    g.strokeStyle = '#2b2f36';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(cx, top - cap);
    g.lineTo(cx, poleTop);
    g.stroke();
    poly(
      g,
      [
        [cx, poleTop],
        [cx + 13, poleTop + 4],
        [cx, poleTop + 8],
      ],
      flag,
      'rgba(0,0,0,0.55)',
    );
    return { c: repaint(c, level), anchorY: base };
  });
}
