import {
  CITY,
  isPortalJump,
  portalFee,
  portalsOf,
  bossTeam,
  campMonLevel,
  campTeam,
  canPlace,
  isWalls,
  cellsOf,
  findRoute,
  marchSeconds,
  positionAlong,
  reachOf,
  routeSeconds,
  positionAt,
  terrainAt,
  type CityBuildingType,
  researchShare,
} from '@pokeranch/shared';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { WorldArea, WorldState } from '../../api/types';
import { drawPokemon } from '../../lib/pokeAnim';
import { createGround, drawIsoRegion2, setTerrainRealm, terrainTextures } from './terrainArt';
import { buildingArt, hallArt, nodeArt, towerArt, WALL_SPRITE, wallSprites } from './worldArt';

export type Selection =
  | { kind: 'city'; id: string }
  | { kind: 'node'; id: string }
  | { kind: 'camp'; id: string }
  | { kind: 'crystal'; id: string }
  | { kind: 'sanctuary'; id: string }
  | { kind: 'army'; id: string }
  | { kind: 'building'; id: string };

export interface WorldMapHandle {
  centerOn: (x: number, y: number, zoom?: number) => void;
  zoomBy: (factor: number) => void;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A building being placed (or moved) inside the player's city */
export interface Placing {
  type: CityBuildingType;
  ignoreId?: string;
}

/** Where a selected army was ordered to go: a thing on the map, or any tile */
export type OrderTarget =
  | { kind: 'node' | 'camp' | 'city' | 'army' | 'sanctuary'; id: string }
  | { kind: 'point'; x: number; y: number };

interface Props {
  state: WorldState;
  area: WorldArea | undefined;
  /** server time minus client time, in ms, so armies move in step with the server */
  clockOffset: number;
  selected: Selection | null;
  onSelect: (s: Selection | null) => void;
  onViewport: (box: Box) => void;
  placing: Placing | null;
  /** The player tapped a cell while placing */
  onPlace: (cx: number, cy: number, valid: boolean) => void;
  /** An army is waiting for its destination: the next tap on the map gives it */
  ordering: string | null;
  /** What the player owns, to know whether the portals can be paid */
  fund?: { pokedollars: number; baies: number };
  onOrder: (target: OrderTarget) => void;
  /** The mouse rests on a city (null when it leaves): `x`, `y` are page coordinates of the base */
  onHoverCity?: (h: { id: string; x: number; y: number } | null) => void;
  /** Where the selected object is on the canvas (CSS pixels from its top-left; `r` = its size), null when out of sight */
  onAnchor?: (a: { x: number; y: number; r: number } | null) => void;
}

/** Beyond this zoom-out the map is drawn as a strategic view: simple icons instead of buildings and Pokémon */
const STRATEGIC_BELOW = 30;
const NODE_COLOR: Record<string, string> = { mine: '#9ca3af', berry: '#f472b6', lab: '#a78bfa' };
const COLOR = { mine: '#38bdf8', ally: '#4ade80', enemy: '#f87171' };

/**
 * Where the building grid of the player's city lies on the map: a walkway (in tiles) is left between it and the walls,
 * so that no building stands on them. `cell` is the side of a grid cell, in tiles.
 */
const WALL_MARGIN = 0.65;
/** The two walls in front of the buildings are drawn lower, so that they do not hide the last row */
const NEAR_WALL_HEIGHT = 0.55;
function cityGrid(state: { city: { x: number; y: number }; cityTiles: number; cityCells: number }) {
  const side = state.cityTiles - 2 * WALL_MARGIN;
  return {
    ox: state.city.x + 0.5 - side / 2,
    oy: state.city.y + 0.5 - side / 2,
    cell: side / state.cityCells,
  };
}

// Water: the ACNH water texture (a tileable pattern of light reflections), laid on the ground plane and drifting
const waterImg = new Image();
let waterReady = false;
waterImg.onload = () => {
  waterReady = true;
};
waterImg.src = '/world/water.png';

interface Hit {
  sel: Selection;
  x: number;
  y: number;
  r: number;
  priority: number;
}

interface Item {
  depth: number;
  draw: () => void;
}

export const WorldMap = forwardRef<WorldMapHandle, Props>(function WorldMap(props, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const view = useRef({ cx: props.state.city.x + 0.5, cy: props.state.city.y + 0.5, s: 70 });
  const hits = useRef<Hit[]>([]);
  const previewRoad = useRef<{ key: string; road: { x: number; y: number }[] | null }>({
    key: '',
    road: null,
  });
  const lastBox = useRef('');
  const hover = useRef<{ x: number; y: number } | null>(null);

  useImperativeHandle(ref, () => ({
    centerOn: (x, y, zoom) => {
      view.current.cx = x;
      view.current.cy = y;
      if (zoom) view.current.s = zoom;
    },
    zoomBy: (factor) => {
      view.current.s *= factor;
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current!;
    const g = canvas.getContext('2d')!;
    let raf = 0;
    let dpr = 1;
    let W = 0;
    let H = 0;
    let scratch: HTMLCanvasElement | null = null;
    setTerrainRealm(propsRef.current.state.city.realm);
    const groundRef = createGround(propsRef.current.state.size);
    let lastWaterKey = '';
    let lastWaterAt = 0;
    // Where the reflections picture was drawn (origin of the map on screen, zoom): while the view moves it is only
    // shifted / scaled, redrawing it from scratch is the costly part
    let waterOrigin = { x: 0, y: 0 };
    let waterScale = 0;
    let hoveredCity: string | null = null;
    let lastAnchor = '';

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      dpr = window.devicePixelRatio || 1;
      W = r.width;
      H = r.height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    // ---- isometric projection: tile (x, y) → screen
    // The whole map can be seen at once (like a strategy game): the zoom-out stops where it fits the screen
    const minZoom = () => {
      const size = propsRef.current.state.size;
      return Math.max(3.5, 0.95 * Math.min(W / size, (2 * H) / size));
    };
    const clampView = () => {
      const v = view.current;
      v.s = Math.min(160, Math.max(minZoom(), v.s));
      const size = propsRef.current.state.size;
      v.cx = Math.min(size, Math.max(0, v.cx));
      v.cy = Math.min(size, Math.max(0, v.cy));
    };
    const toScreen = (x: number, y: number) => {
      const v = view.current;
      return {
        x: W / 2 + (x - v.cx - (y - v.cy)) * (v.s / 2),
        y: H / 2 + (x - v.cx + (y - v.cy)) * (v.s / 4),
      };
    };
    const toWorld = (sx: number, sy: number) => {
      const v = view.current;
      const u = (sx - W / 2) / (v.s / 2);
      const w = (sy - H / 2) / (v.s / 4);
      return { x: v.cx + (u + w) / 2, y: v.cy + (w - u) / 2 };
    };

    // ---- input: drag to pan, wheel / pinch to zoom, tap to select (or to place a building)
    const pointers = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch = 0;
    const local = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, local(e));
      moved = 0;
      pinch = 0;
    };
    const onMove = (e: PointerEvent) => {
      const cur = local(e);
      hover.current = cur;
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      pointers.set(e.pointerId, cur);
      const v = view.current;
      if (pointers.size === 1) {
        // Dragging moves the world under the finger: invert the isometric step
        const du = (cur.x - prev.x) / (v.s / 2);
        const dw = (cur.y - prev.y) / (v.s / 4);
        v.cx -= (du + dw) / 2;
        v.cy -= (dw - du) / 2;
        moved += Math.abs(cur.x - prev.x) + Math.abs(cur.y - prev.y);
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        if (pinch) v.s *= d / pinch;
        pinch = d;
        moved += 10;
      }
      clampView();
    };
    const cellAt = (sx: number, sy: number) => {
      const { state, placing } = propsRef.current;
      const w = toWorld(sx, sy);
      const { ox, oy, cell } = cityGrid(state);
      const size = placing ? (state.limits.find((l) => l.type === placing.type)?.size ?? 2) : 1;
      return { cx: Math.round((w.x - ox) / cell - size / 2), cy: Math.round((w.y - oy) / cell - size / 2) };
    };
    const validCell = (cx: number, cy: number) => {
      const { state, placing } = propsRef.current;
      if (!placing) return false;
      return canPlace(state.buildings, placing.type, cx, cy, state.cityCells, placing.ignoreId);
    };
    const onUp = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      pointers.delete(e.pointerId);
      pinch = 0;
      if (!p || moved >= 6 || pointers.size !== 0) return;
      const c = local(e);
      if (propsRef.current.placing) {
        const cell = cellAt(c.x, c.y);
        propsRef.current.onPlace(cell.cx, cell.cy, validCell(cell.cx, cell.cy));
        return;
      }
      let best: Hit | null = null;
      let bestScore = Infinity;
      const wantsOrder = !!propsRef.current.ordering;
      for (const h of hits.current) {
        if (wantsOrder && h.sel.kind === 'building') continue;
        // Only enemy armies out in the open can be aimed at
        if (wantsOrder && h.sel.kind === 'army') {
          const id = h.sel.id;
          const foe = propsRef.current.area?.armies.find((a) => a.id === id);
          if (!foe || foe.owner.mine || foe.owner.ally) continue;
        }
        const d = Math.hypot(h.x - c.x, h.y - c.y);
        if (d <= h.r + 6) {
          const score = d - h.priority * 30;
          if (score < bestScore) {
            best = h;
            bestScore = score;
          }
        }
      }
      if (wantsOrder) {
        const size = propsRef.current.state.size;
        if (
          best &&
          (best.sel.kind === 'node' ||
            best.sel.kind === 'camp' ||
            best.sel.kind === 'city' ||
            best.sel.kind === 'army' ||
            best.sel.kind === 'sanctuary')
        ) {
          propsRef.current.onOrder({ kind: best.sel.kind, id: best.sel.id });
        } else {
          // Any tile of the map
          const w = toWorld(c.x, c.y);
          propsRef.current.onOrder({
            kind: 'point',
            x: Math.min(size - 1, Math.max(0, Math.floor(w.x))),
            y: Math.min(size - 1, Math.max(0, Math.floor(w.y))),
          });
        }
        return;
      }
      propsRef.current.onSelect(best ? best.sel : null);
    };
    const onWheel = (e: WheelEvent) => {
      // The wheel zooms the map (like in a strategy game); the page does not scroll over it
      e.preventDefault();
      const v = view.current;
      const c = local(e);
      const before = toWorld(c.x, c.y);
      // Mice report lines or pages on some browsers: bring everything to pixels
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      v.s *= Math.exp(-Math.max(-300, Math.min(300, dy)) * 0.0015);
      clampView();
      const after = toWorld(c.x, c.y);
      // The tile under the cursor stays under it
      v.cx += before.x - after.x;
      v.cy += before.y - after.y;
      clampView();
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    const onLeave = () => {
      hover.current = null;
    };
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    // ---- drawing helpers
    const quad = (pts: { x: number; y: number }[], fill: string, stroke?: string) => {
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
      g.fillStyle = fill;
      g.fill();
      if (stroke) {
        g.strokeStyle = stroke;
        g.lineWidth = 1;
        g.stroke();
      }
    };
    // Labels are drawn once into a small picture and then only copied: text rendering is slow on a canvas
    const labels = new Map<string, { c: HTMLCanvasElement; w: number; h: number }>();
    const label = (text: string, x: number, y: number, color = '#fff', size = 12) => {
      const key = `${text}|${color}|${size}|${dpr}`;
      let e = labels.get(key);
      if (!e) {
        const font = `800 ${size}px Nunito, system-ui, sans-serif`;
        g.font = font;
        const pad = 4;
        const w = Math.ceil(g.measureText(text).width) + pad * 2;
        const h = Math.ceil(size * 1.3) + pad * 2;
        const c = document.createElement('canvas');
        c.width = Math.ceil(w * dpr);
        c.height = Math.ceil(h * dpr);
        const t = c.getContext('2d')!;
        t.scale(dpr, dpr);
        t.font = font;
        t.textAlign = 'center';
        t.lineWidth = 3;
        t.strokeStyle = 'rgba(0,0,0,0.8)';
        t.strokeText(text, w / 2, pad + size);
        t.fillStyle = color;
        t.fillText(text, w / 2, pad + size);
        if (labels.size > 500) labels.clear();
        labels.set(key, (e = { c, w, h }));
      }
      g.drawImage(e.c, x - e.w / 2, y - 4 - size, e.w, e.h);
    };
    const shadow = (x: number, y: number, rx: number) => {
      g.fillStyle = 'rgba(0,0,0,0.28)';
      g.beginPath();
      g.ellipse(x, y, rx, rx * 0.45, 0, 0, Math.PI * 2);
      g.fill();
    };
    const ground = (x: number, y: number, rx: number, color: string, width = 3) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      g.ellipse(x, y, rx, rx * 0.5, 0, 0, Math.PI * 2);
      g.stroke();
    };

    /**
     * Adds a road to the current path: the points of the polyline, and no line across the map where the army jumps
     * through a portal (the line stops at one end and starts again at the other)
     */
    const traceRoad = (
      route: { x: number; y: number }[] | null | undefined,
      start: { x: number; y: number },
      end: { x: number; y: number },
    ) => {
      g.moveTo(start.x, start.y);
      if (!route) {
        g.lineTo(end.x, end.y);
        return;
      }
      for (let i = 1; i < route.length; i++) {
        const q = route[i]!;
        const m = i === route.length - 1 ? end : toScreen(q.x + 0.5, q.y + 0.5);
        if (isPortalJump(route[i - 1]!, q)) g.moveTo(m.x, m.y);
        else g.lineTo(m.x, m.y);
      }
    };

    // ---- frame
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const { state, area, clockOffset, selected, placing, ordering, fund } = propsRef.current;
      clampView();
      const v = view.current;
      const s = v.s;
      const t = new Date(Date.now() + clockOffset);
      const T = now;

      // Visible part of the map, in tiles
      const corners = [toWorld(0, 0), toWorld(W, 0), toWorld(0, H), toWorld(W, H)];
      const bx0 = Math.min(...corners.map((c) => c.x));
      const bx1 = Math.max(...corners.map((c) => c.x));
      const by0 = Math.min(...corners.map((c) => c.y));
      const by1 = Math.max(...corners.map((c) => c.y));
      const q = (n: number, up: boolean) => (up ? Math.ceil(n / 4) * 4 : Math.floor(n / 4) * 4);
      const snapped = {
        x0: Math.max(0, q(bx0 - 2, false)),
        y0: Math.max(0, q(by0 - 2, false)),
        x1: Math.min(state.size - 1, q(bx1 + 2, true)),
        y1: Math.min(state.size - 1, q(by1 + 2, true)),
      };
      const k = `${snapped.x0},${snapped.y0},${snapped.x1},${snapped.y1}`;
      if (k !== lastBox.current && snapped.x1 - snapped.x0 <= 170 && snapped.y1 - snapped.y0 <= 170) {
        lastBox.current = k;
        propsRef.current.onViewport(snapped);
      }

      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Open sea around the world
      g.fillStyle = '#16335f';
      g.fillRect(0, 0, W, H);
      // Pixel art stays crisp when enlarged, and is smoothed when it is shrunk (no shimmering)
      g.imageSmoothingEnabled = s < 64;

      // 1. Ground: baked once into a picture bigger than the screen, then only moved while panning (the heavy
      // part: tiles, textures, mountains). It is baked again when the zoom settles or the view leaves its margin.
      const tex = terrainTextures(state.size);
      groundRef.draw(g, { toScreen, s, W, H, dpr, bounds: { x0: bx0, y0: by0, x1: bx1, y1: by1 } });

      // Reflections drifting over the water (and the open sea): two layers on a half-size scratch canvas, the land
      // cut out of it, then laid over the ground
      if (waterReady) {
        const sw = Math.max(2, Math.round((W * dpr) / 2));
        const sh = Math.max(2, Math.round((H * dpr) / 2));
        if (!scratch || scratch.width !== sw || scratch.height !== sh) {
          scratch = document.createElement('canvas');
          scratch.width = sw;
          scratch.height = sh;
          waterScale = 0;
        }
        // The reflections drift slowly: when the view is still they are redrawn 20 times a second, not every frame
        const o0 = toScreen(0, 0);
        const waterKey = `${o0.x.toFixed(1)},${o0.y.toFixed(1)},${s},${sw},${sh}`;
        const moved = waterKey !== lastWaterKey;
        const fresh = waterScale === 0;
        // Still: redrawn 15 times a second. Moving: at most 8 times a second, the picture follows the map in between.
        if (fresh || now - lastWaterAt > (moved ? 120 : 66)) {
          lastWaterKey = waterKey;
          lastWaterAt = now;
          waterOrigin = { x: o0.x, y: o0.y };
          waterScale = s;
          const sc = scratch.getContext('2d')!;
          const ratio = dpr / 2;
          sc.setTransform(1, 0, 0, 1, 0, 0);
          sc.globalCompositeOperation = 'source-over';
          sc.clearRect(0, 0, sw, sh);
          const layer = (tiles: number, vx: number, vy: number, alpha: number) => {
            const pat = sc.createPattern(waterImg, 'repeat');
            if (!pat) return;
            const kk = (tiles / waterImg.width) * s;
            const o2 = toScreen((vx * T) / 1000, (vy * T) / 1000);
            pat.setTransform(
              new DOMMatrix([
                ratio * (kk / 2),
                ratio * (kk / 4),
                ratio * (-kk / 2),
                ratio * (kk / 4),
                ratio * o2.x,
                ratio * o2.y,
              ]),
            );
            sc.globalAlpha = alpha;
            sc.fillStyle = pat;
            sc.fillRect(0, 0, sw, sh);
            sc.globalAlpha = 1;
          };
          layer(4, 0.06, 0.035, 0.34);
          layer(6.5, -0.04, 0.05, 0.24);
          sc.globalCompositeOperation = 'destination-out';
          drawIsoRegion2(sc, tex.land, toScreen(0, 0), tex.px, s, ratio, {
            x0: bx0 - 1,
            y0: by0 - 1,
            x1: bx1 + 1,
            y1: by1 + 1,
          });
          sc.globalCompositeOperation = 'source-over';
        }
        g.save();
        g.imageSmoothingEnabled = true;
        const kw = s / waterScale;
        g.translate(o0.x - waterOrigin.x * kw, o0.y - waterOrigin.y * kw);
        g.scale(kw, kw);
        g.drawImage(scratch, 0, 0, W, H);
        g.restore();
      }
      // Beyond the border there is nothing: dim it so the map reads as an island, not as more map
      {
        const c0 = toScreen(0, 0);
        const c1 = toScreen(state.size, 0);
        const c2 = toScreen(state.size, state.size);
        const c3 = toScreen(0, state.size);
        g.save();
        g.beginPath();
        g.rect(0, 0, W, H);
        g.moveTo(c0.x, c0.y);
        g.lineTo(c1.x, c1.y);
        g.lineTo(c2.x, c2.y);
        g.lineTo(c3.x, c3.y);
        g.closePath();
        g.fillStyle = 'rgba(6, 10, 26, 0.88)';
        g.fill('evenodd');
        g.restore();
      }
      // Border of the world
      g.lineWidth = Math.max(3, s * 0.12);
      quad(
        [toScreen(0, 0), toScreen(state.size, 0), toScreen(state.size, state.size), toScreen(0, state.size)],
        'rgba(0,0,0,0)',
        'rgba(226,214,160,0.6)',
      );

      const items: Item[] = [];
      const found: Hit[] = [];
      const isSel = (kind: Selection['kind'], id: string) => selected?.kind === kind && selected.id === id;
      const army = (owner: { mine: boolean; userId: string }) =>
        owner.mine
          ? COLOR.mine
          : area?.cities.find((c) => c.userId === owner.userId)?.ally
            ? COLOR.ally
            : COLOR.enemy;
      const scale = s / 64;
      // Pokémon sprites are ~100 px tall: about a tile and a half on screen next to the 64 px buildings
      const pk = s / 150;
      const far = s < STRATEGIC_BELOW;

      if (area) {
        // 2. Marching paths
        for (const a of area.armies) {
          const col = army(a.owner);
          const f = toScreen(a.from.x + 0.5, a.from.y + 0.5);
          const e = toScreen(a.to.x + 0.5, a.to.y + 0.5);
          g.strokeStyle = col;
          g.globalAlpha = a.status === 'returning' ? 0.35 : 0.65;
          g.lineWidth = 2;
          g.setLineDash([8, 7]);
          g.lineDashOffset = -(T / 40);
          g.beginPath();
          traceRoad(a.route, f, e);
          g.stroke();
          g.setLineDash([]);
          g.globalAlpha = 1;
        }

        // 3. Cities: ground and the two far walls first, the two near walls after the buildings
        for (const c of area.cities) {
          const n = state.cityTiles;
          const ox = c.x + 0.5 - n / 2;
          const oy = c.y + 0.5 - n / 2;
          const col = c.mine ? COLOR.mine : c.ally ? COLOR.ally : COLOR.enemy;
          // Off screen: nothing to draw (walls, towers and the hall are many small pictures)
          {
            const mid = toScreen(c.x + 0.5, c.y + 0.5);
            const reach = far ? 30 : s * (n / 2 + 2) + 140;
            if (mid.x < -reach || mid.x > W + reach || mid.y < -reach || mid.y > H + reach) continue;
          }
          if (far) {
            // Strategic view: a marker in the owner's colour with the city level
            const m = toScreen(c.x + 0.5, c.y + 0.5);
            if (m.x < -30 || m.x > W + 30 || m.y < -30 || m.y > H + 30) continue;
            const rad = Math.max(5, Math.min(14, s * 0.55)) * (c.mine ? 1.3 : 1);
            items.push({
              depth: c.x + c.y + 2,
              draw: () => {
                shadow(m.x, m.y + rad * 0.7, rad);
                g.fillStyle = col;
                g.strokeStyle = c.shielded ? '#fde047' : '#fff';
                g.lineWidth = c.mine ? 2.5 : 1.5;
                g.beginPath();
                g.rect(m.x - rad, m.y - rad, rad * 2, rad * 2);
                g.fill();
                g.stroke();
                if (rad >= 7) {
                  g.fillStyle = '#0f172a';
                  g.font = `800 ${Math.round(rad * 1.2)}px Nunito, system-ui, sans-serif`;
                  g.textAlign = 'center';
                  g.textBaseline = 'middle';
                  g.fillText(String(c.level), m.x, m.y + 1);
                  g.textBaseline = 'alphabetic';
                }
                if ((c.mine || c.ally) && s >= 8) label(c.pseudo, m.x, m.y - rad - 4, '#fff', 11);
                if (isSel('city', c.userId)) ground(m.x, m.y, rad * 1.6, '#fde047', 3);
              },
            });
            found.push({ sel: { kind: 'city', id: c.userId }, x: m.x, y: m.y, r: rad + 6, priority: 3 });
            continue;
          }
          const P = (dx: number, dy: number) => toScreen(ox + dx, oy + dy);
          const wallH = Math.max(6, s * 0.3);
          // My own walls are read from my city (fresher than the map), and can be tapped
          const rampart = c.mine ? state.buildings.find((b) => b.type === 'rampart') : undefined;
          const wallLevel = rampart?.level ?? c.wall;
          // Ground inside the walls
          quad([P(0, 0), P(n, 0), P(n, n), P(0, n)], '#a89466', 'rgba(60,45,20,0.8)');
          if (placing && c.mine) {
            g.strokeStyle = 'rgba(255,255,255,0.22)';
            g.lineWidth = 1;
            g.beginPath();
            const grid = cityGrid(state);
            const G = (cx: number, cy: number) =>
              toScreen(grid.ox + cx * grid.cell, grid.oy + cy * grid.cell);
            for (let i = 0; i <= state.cityCells; i++) {
              const a1 = G(i, 0);
              const a2 = G(i, state.cityCells);
              const b1 = G(0, i);
              const b2 = G(state.cityCells, i);
              g.moveTo(a1.x, a1.y);
              g.lineTo(a2.x, a2.y);
              g.moveTo(b1.x, b1.y);
              g.lineTo(b2.x, b2.y);
            }
            g.stroke();
          }
          const wall = (
            a: { x: number; y: number },
            b: { x: number; y: number },
            light: boolean,
            tiles: number,
            height = 1,
          ) => {
            const sprites = wallSprites(wallLevel);
            if (sprites) {
              // Brick segments laid end to end along the edge, the nearest drawn last
              const [l, r] = a.x <= b.x ? [a, b] : [b, a];
              const dir = r.y >= l.y ? 'down' : 'up';
              const sp = WALL_SPRITE[dir];
              const img = sprites[dir];
              const count = Math.max(1, Math.round(tiles));
              const f =
                (Math.hypot(r.x - l.x, r.y - l.y) /
                  count /
                  Math.hypot(sp.end.x - sp.start.x, sp.end.y - sp.start.y)) *
                1.03;
              g.imageSmoothingEnabled = true;
              g.imageSmoothingQuality = 'medium';
              const order = Array.from({ length: count }, (_, i) => i);
              if (dir === 'up') order.reverse();
              for (const i of order) {
                const px = l.x + ((r.x - l.x) * i) / count;
                const py = l.y + ((r.y - l.y) * i) / count;
                // Squashed toward the line of its foot (a slope), which stays where it is
                const slope = (r.y - l.y) / (r.x - l.x);
                g.save();
                g.translate(px, py);
                g.transform(1, slope * (1 - height), 0, height, 0, 0);
                g.drawImage(img, -sp.start.x * f, -sp.start.y * f, img.width * f, img.height * f);
                g.restore();
              }
              return;
            }
            const h = wallH * height;
            quad(
              [a, b, { x: b.x, y: b.y - h }, { x: a.x, y: a.y - h }],
              light ? '#c9c0ad' : '#9d9482',
              'rgba(40,32,20,0.9)',
            );
            // Crenellations: a dashed line along the top
            g.strokeStyle = 'rgba(60,50,35,0.9)';
            g.lineWidth = Math.max(2, s * 0.05);
            g.setLineDash([Math.max(3, s * 0.07), Math.max(3, s * 0.07)]);
            g.beginPath();
            g.moveTo(a.x, a.y - h - 1);
            g.lineTo(b.x, b.y - h - 1);
            g.stroke();
            g.setLineDash([]);
          };
          // Far walls (west and north edges)
          wall(P(0, n), P(0, 0), false, n);
          wall(P(0, 0), P(n, 0), true, n);
          // Near walls (drawn after the buildings): east edge has the gate
          const gate = 0.14;
          items.push({
            depth: ox + oy + 2 * n + 0.05,
            draw: () => {
              const half = n / 2;
              wall(P(n, 0), P(n, half - gate * n), true, half - gate * n, NEAR_WALL_HEIGHT);
              wall(P(n, half + gate * n), P(n, n), true, half - gate * n, NEAR_WALL_HEIGHT);
              wall(P(n, n), P(0, n), false, n, NEAR_WALL_HEIGHT);
              // Corner towers: grey bricks and an orange cap like the walls, with the owner's pennant
              const tower = towerArt(col, wallLevel);
              const kt = s / 64;
              for (const [dx, dy] of [
                [0, 0],
                [n, 0],
                [n, n],
                [0, n],
              ] as [number, number][]) {
                const p = P(dx, dy);
                g.imageSmoothingEnabled = true;
                g.drawImage(tower.c, p.x - 26 * kt, p.y - tower.anchorY * kt, 52 * kt, 92 * kt);
              }
              if (!rampart) return;
              if (isSel('building', rampart.id)) {
                g.strokeStyle = '#fde047';
                g.lineWidth = 3;
                g.beginPath();
                [P(0, 0), P(n, 0), P(n, n), P(0, n)].forEach((p, i) =>
                  i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y),
                );
                g.closePath();
                g.stroke();
              }
              if (rampart.upgrade) {
                const left = Math.max(
                  0,
                  Math.ceil((Date.parse(rampart.upgrade.endsAt) - (Date.now() + clockOffset)) / 1000),
                );
                const p = P(n, n);
                label(
                  `🧱 ${left >= 3600 ? `${Math.floor(left / 3600)} h` : left >= 60 ? `${Math.ceil(left / 60)} min` : `${left} s`}`,
                  p.x,
                  p.y + s * 0.2,
                  '#fde68a',
                  11,
                );
              }
            },
          });
          // Tapping anywhere along my walls selects the Remparts (the far corner first: the menu opens there)
          if (rampart && s >= 34)
            for (const t of [0, 0.25, 0.5, 0.75])
              for (const p of [P(n * t, 0), P(n, n * t), P(n * (1 - t), n), P(0, n * (1 - t))])
                found.push({
                  sel: { kind: 'building', id: rampart.id },
                  x: p.x,
                  y: p.y - wallH / 2,
                  r: Math.max(14, s * 0.4),
                  priority: 2,
                });
          // Town hall
          const hall = hallArt(c.level);
          const hc = toScreen(c.x + 0.5, c.y + 0.5);
          items.push({
            depth: c.x + c.y + 1,
            draw: () => {
              shadow(hc.x, hc.y, s * 0.75);
              g.drawImage(hall.c, hc.x - 64 * scale, hc.y - hall.anchorY * scale, 128 * scale, 128 * scale);
              label(
                `${c.tag ? `[${c.tag}] ` : ''}${c.pseudo}`,
                hc.x,
                hc.y - 100 * scale,
                c.mine ? '#7dd3fc' : '#fff',
                Math.max(11, Math.min(15, s * 0.2)),
              );
              if (c.shielded) label('🛡', hc.x + 46 * scale, hc.y - 70 * scale, '#fff', 14);
              if (isSel('city', c.userId)) ground(hc.x, hc.y, s * 1.1, '#fde047', 4);
            },
          });
          found.push({
            sel: { kind: 'city', id: c.userId },
            x: hc.x,
            y: hc.y - 30 * scale,
            r: s * 0.85,
            priority: 3,
          });
        }

        // 4. Buildings of my own city (the others' interiors are not shown)
        if (s >= 34) {
          const { ox, oy, cell } = cityGrid(state);
          for (const b of state.buildings) {
            if (isWalls(b.type)) continue;
            const wx = ox + (b.cx + b.size / 2) * cell;
            const wy = oy + (b.cy + b.size / 2) * cell;
            const c = toScreen(wx, wy);
            const art = buildingArt(b.type);
            const k2 = scale * ((b.size * cell) / 1);
            const building = !!b.upgrade && b.level === 0;
            items.push({
              depth: wx + wy,
              draw: () => {
                if (c.x < -s * 2 || c.x > W + s * 2 || c.y < -s * 2 || c.y > H + s * 2) return;
                shadow(c.x, c.y, s * 0.4 * b.size * cell);
                g.globalAlpha = building ? 0.5 : 1;
                g.drawImage(
                  art.c,
                  c.x - (art.c.width / (art.res ?? 1) / 2) * k2,
                  c.y - art.anchorY * k2,
                  (art.c.width / (art.res ?? 1)) * k2,
                  (art.c.height / (art.res ?? 1)) * k2,
                );
                g.globalAlpha = 1;
                if (building) {
                  g.strokeStyle = '#8b5a2b';
                  g.lineWidth = 2;
                  g.strokeRect(c.x - s * 0.22, c.y - s * 0.45, s * 0.44, s * 0.4);
                }
                if (b.upgrade) {
                  const left = Math.max(
                    0,
                    Math.ceil((Date.parse(b.upgrade.endsAt) - (Date.now() + clockOffset)) / 1000),
                  );
                  label(
                    left >= 3600
                      ? `${Math.floor(left / 3600)} h`
                      : left >= 60
                        ? `${Math.ceil(left / 60)} min`
                        : `${left} s`,
                    c.x,
                    c.y - 40 * k2,
                    '#fde68a',
                    11,
                  );
                } else if (s >= 52) label(`Niv. ${b.level}`, c.x, c.y + 22 * k2, '#fff', 11);
                // A bubble when a producer has something to collect
                if (b.perHour > 0 && b.pending >= 1 && !b.upgrade) {
                  const bob = Math.sin(T / 300 + wx) * 3;
                  g.fillStyle = 'rgba(15,23,42,0.9)';
                  g.strokeStyle = '#fde047';
                  g.lineWidth = 2;
                  g.beginPath();
                  g.arc(c.x, c.y - 50 * k2 + bob, Math.max(8, s * 0.13), 0, Math.PI * 2);
                  g.fill();
                  g.stroke();
                  label('!', c.x, c.y - 50 * k2 + bob + 4, '#fde047', 12);
                }
                if (isSel('building', b.id)) ground(c.x, c.y, s * 0.45 * b.size * cell + 8, '#fde047', 3);
              },
            });
            found.push({
              sel: { kind: 'building', id: b.id },
              x: c.x,
              y: c.y - 14 * k2,
              r: Math.max(14, s * 0.38 * b.size * cell),
              priority: 5,
            });
          }
        }

        // 5. Resource sites
        for (const nd of area.nodes) {
          const c = toScreen(nd.x + 0.5, nd.y + 0.5);
          if (c.x < -s || c.x > W + s || c.y < -s || c.y > H + s) continue;
          if (far) {
            const r = Math.max(2.5, s * 0.17);
            items.push({
              depth: nd.x + nd.y + 1,
              draw: () => {
                g.fillStyle = NODE_COLOR[nd.type] ?? '#fff';
                g.strokeStyle = nd.busy ? '#fca5a5' : 'rgba(0,0,0,0.75)';
                g.lineWidth = 1;
                g.beginPath();
                g.moveTo(c.x, c.y - r);
                g.lineTo(c.x + r, c.y);
                g.lineTo(c.x, c.y + r);
                g.lineTo(c.x - r, c.y);
                g.closePath();
                g.fill();
                g.stroke();
                if (isSel('node', nd.id)) ground(c.x, c.y, r * 2.2, '#fde047', 2.5);
              },
            });
            found.push({
              sel: { kind: 'node', id: nd.id },
              x: c.x,
              y: c.y,
              r: Math.max(7, r + 4),
              priority: 1,
            });
            continue;
          }
          const art = nodeArt(nd.type, nd.level);
          items.push({
            depth: nd.x + nd.y + 1,
            draw: () => {
              g.drawImage(art.c, c.x - 24 * scale, c.y - art.anchorY * scale, 48 * scale, 48 * scale);
              if (s >= 44)
                label(`Niv. ${nd.level}`, c.x, c.y + 14 * scale, nd.busy ? '#fca5a5' : '#e2e8f0', 11);
              if (isSel('node', nd.id)) ground(c.x, c.y, s * 0.4, '#fde047');
            },
          });
          found.push({
            sel: { kind: 'node', id: nd.id },
            x: c.x,
            y: c.y - 8 * scale,
            r: Math.max(12, s * 0.28),
            priority: 1,
          });
        }

        // 5 bis. Portals: swirling rings (a pair links two far-away places; armies use them on their own)
        for (const [pi, pair] of portalsOf(state.city.realm).entries())
          for (const end of [pair.a, pair.b]) {
            const c = toScreen(end.x + 0.5, end.y + 0.5);
            if (c.x < -s * 2 || c.x > W + s * 2 || c.y < -s * 2 || c.y > H + s * 2) continue;
            items.push({
              depth: end.x + end.y,
              draw: () => {
                const hue = pi === 0 ? '168,85,247' : '34,211,238';
                const pulse = 0.5 + 0.5 * Math.sin(T / 420 + pi);
                const r = Math.max(5, s * 0.55);
                shadow(c.x, c.y, r * 0.8);
                for (let k = 0; k < 3; k++) {
                  g.strokeStyle = `rgba(${hue},${0.9 - k * 0.22})`;
                  g.lineWidth = Math.max(1.5, s * 0.06);
                  g.beginPath();
                  g.ellipse(
                    c.x,
                    c.y - r * 0.5,
                    r * (0.45 + k * 0.22) * (0.9 + 0.1 * pulse),
                    r * (0.9 + k * 0.4) * (0.9 + 0.1 * pulse) * 0.55,
                    0,
                    T / 600 + k,
                    T / 600 + k + Math.PI * 1.5,
                  );
                  g.stroke();
                }
                g.fillStyle = `rgba(${hue},${0.25 + 0.2 * pulse})`;
                g.beginPath();
                g.ellipse(c.x, c.y - r * 0.5, r * 0.4, r * 0.55, 0, 0, Math.PI * 2);
                g.fill();
                if (s >= 26)
                  label('Portail', c.x, c.y + s * 0.2, '#e9d5ff', Math.max(10, Math.min(13, s * 0.18)));
              },
            });
          }

        // 6. Wild camps: the lead Pokémon, alive, on a red mark
        for (const cp of area.camps) {
          const c = toScreen(cp.x + 0.5, cp.y + 0.5);
          if (c.x < -s || c.x > W + s || c.y < -s * 1.5 || c.y > H + s) continue;
          if (far) {
            const r = Math.max(3, s * 0.2);
            items.push({
              depth: cp.x + cp.y + 1,
              draw: () => {
                g.fillStyle = cp.boss ? '#a855f7' : '#ef4444';
                g.strokeStyle = cp.boss ? '#fde047' : '#450a0a';
                g.lineWidth = cp.boss ? 2 : 1.2;
                g.beginPath();
                g.arc(c.x, c.y, cp.boss ? r * 1.5 : r, 0, Math.PI * 2);
                g.fill();
                g.stroke();
                if (r >= 5) {
                  g.fillStyle = '#fff';
                  g.fillRect(c.x - r * 0.45, c.y - r * 0.12, r * 0.9, r * 0.24);
                }
                if (isSel('camp', cp.id)) ground(c.x, c.y, r * 2.2, '#fde047', 2.5);
              },
            });
            found.push({
              sel: { kind: 'camp', id: cp.id },
              x: c.x,
              y: c.y,
              r: Math.max(7, r + 4),
              priority: 2,
            });
            continue;
          }
          const team = cp.boss ? bossTeam(cp.slot, cp.respawns) : campTeam(cp.level, cp.slot, cp.respawns);
          items.push({
            depth: cp.x + cp.y + 1,
            draw: () => {
              ground(
                c.x,
                c.y,
                cp.boss ? s * 0.6 : s * 0.42,
                cp.boss ? 'rgba(250,204,21,0.95)' : 'rgba(248,113,113,0.9)',
                cp.boss ? 4 : 3,
              );
              shadow(c.x, c.y, s * 0.3);
              if (cp.boss)
                drawPokemon(
                  g,
                  team[0]!.speciesId,
                  false,
                  c.x,
                  c.y + s * 0.04,
                  pk * 2.8,
                  false,
                  T,
                  cp.slot * 37,
                  true,
                );
              else
                team.slice(0, 2).forEach((m, i) => {
                  drawPokemon(
                    g,
                    m.speciesId,
                    false,
                    c.x + (i ? s * 0.2 : -s * 0.08),
                    c.y + (i ? s * 0.04 : s * 0.02),
                    pk * 0.95,
                    i === 1,
                    T,
                    i * 170 + cp.slot * 37,
                  );
                });
              if (s >= 34)
                label(
                  cp.boss ? '👑 BOSS' : `Niv. ${campMonLevel(cp.level)}`,
                  c.x,
                  c.y + s * 0.3,
                  '#fecaca',
                  Math.max(10, Math.min(13, s * 0.18)),
                );
              if (isSel('camp', cp.id)) ground(c.x, c.y, s * 0.55, '#fde047', 4);
            },
          });
          found.push({
            sel: { kind: 'camp', id: cp.id },
            x: c.x,
            y: c.y - s * 0.2,
            r: Math.max(14, s * 0.4),
            priority: 2,
          });
        }

        // 6b. Dynamax Raid crystals: a ring of red slabs around a hole, with the Pokémon that waits inside
        for (const cr of area.crystals ?? []) {
          const c = toScreen(cr.x + 0.5, cr.y + 0.5);
          if (c.x < -s || c.x > W + s || c.y < -s * 1.5 || c.y > H + s) continue;
          const rr = Math.max(5, far ? s * 0.3 : s * 0.45);
          items.push({
            depth: cr.x + cr.y + 1,
            draw: () => {
              g.save();
              g.fillStyle = 'rgba(244,63,94,0.25)';
              g.beginPath();
              g.ellipse(c.x, c.y, rr * 1.5, rr * 1.0, 0, 0, Math.PI * 2);
              g.fill();
              for (let i = 0; i < 7; i++) {
                const a = (Math.PI * 2 * i) / 7;
                const px = c.x + Math.cos(a) * rr;
                const py = c.y + Math.sin(a) * rr * 0.6;
                g.fillStyle = '#fb7185';
                g.strokeStyle = '#9f1239';
                g.lineWidth = 1.5;
                g.beginPath();
                g.ellipse(px, py, rr * 0.36, rr * 0.24, 0, 0, Math.PI * 2);
                g.fill();
                g.stroke();
              }
              g.fillStyle = '#1a0510';
              g.beginPath();
              g.ellipse(c.x, c.y, rr * 0.5, rr * 0.3, 0, 0, Math.PI * 2);
              g.fill();
              g.restore();
              if (!far) {
                drawPokemon(g, cr.speciesId, false, c.x, c.y - s * 0.1, pk * 1.6, false, T, 0, true);
                if (s >= 34)
                  label(
                    '💎 Raid Dynamax',
                    c.x,
                    c.y + s * 0.42,
                    '#fecdd3',
                    Math.max(10, Math.min(13, s * 0.18)),
                  );
              }
              if (isSel('crystal', cr.id)) ground(c.x, c.y, rr * 1.7, '#fde047', 3);
            },
          });
          found.push({
            sel: { kind: 'crystal', id: cr.id },
            x: c.x,
            y: c.y - s * 0.1,
            r: Math.max(12, rr * 1.4),
            priority: 2,
          });
        }

        // 6c. Guild sanctuaries: three stone pillars around a crystal, the colour tells who holds it
        for (const sh of area.sanctuaries ?? []) {
          const c = toScreen(sh.x + 0.5, sh.y + 0.5);
          if (c.x < -s || c.x > W + s || c.y < -s * 1.5 || c.y > H + s) continue;
          const u = Math.max(7, far ? s * 0.35 : s * 0.6);
          const colour = sh.mine ? '#4ade80' : sh.guild ? '#f87171' : '#e2e8f0';
          items.push({
            depth: sh.x + sh.y + 1,
            draw: () => {
              ground(c.x, c.y, u * 1.5, colour, 3);
              g.strokeStyle = '#1e293b';
              g.lineWidth = 1.2;
              for (const [dx, dy, h] of [
                [-1, 0, 1.4],
                [1, 0, 1.4],
                [0, -0.45, 1.8],
              ] as const) {
                g.fillStyle = '#94a3b8';
                g.fillRect(c.x + dx * u - u * 0.18, c.y + dy * u - u * h, u * 0.36, u * h);
                g.strokeRect(c.x + dx * u - u * 0.18, c.y + dy * u - u * h, u * 0.36, u * h);
              }
              // The crystal, floating over the middle
              const y = c.y - u * 0.8 + Math.sin(T / 500) * u * 0.1;
              g.fillStyle = colour;
              g.beginPath();
              g.moveTo(c.x, y - u * 0.7);
              g.lineTo(c.x + u * 0.4, y);
              g.lineTo(c.x, y + u * 0.5);
              g.lineTo(c.x - u * 0.4, y);
              g.closePath();
              g.fill();
              g.stroke();
              if (s >= 26)
                label(
                  sh.guild ? `[${sh.guild.tag}] ${sh.name}` : sh.name,
                  c.x,
                  c.y + s * 0.45,
                  colour,
                  Math.max(10, Math.min(13, s * 0.18)),
                );
              if (isSel('sanctuary', sh.id)) ground(c.x, c.y, u * 2, '#fde047', 3);
            },
          });
          found.push({
            sel: { kind: 'sanctuary', id: sh.id },
            x: c.x,
            y: c.y - u * 0.6,
            r: Math.max(14, u * 1.2),
            priority: 2,
          });
        }

        // 7. Armies: Pokémon walking in formation along their road, or waiting on their site
        for (const a of area.armies) {
          const moving = (a.status === 'marching' || a.status === 'returning') && a.departAt && a.arriveAt;
          const at = (when: Date) =>
            a.route
              ? positionAlong(a.route, new Date(a.departAt!), new Date(a.arriveAt!), when)
              : positionAt(a.from, a.to, new Date(a.departAt!), new Date(a.arriveAt!), when);
          const p = moving ? at(t) : { x: a.to.x, y: a.to.y };
          // Heading = where the road goes next (it bends on a detour)
          const ahead = moving ? at(new Date(t.getTime() + 3000)) : a.to;
          const dx = moving && (ahead.x !== p.x || ahead.y !== p.y) ? ahead.x - p.x : a.to.x - a.from.x;
          const dy = moving && (ahead.x !== p.x || ahead.y !== p.y) ? ahead.y - p.y : a.to.y - a.from.y;
          const len = Math.hypot(dx, dy) || 1;
          const dir = { x: dx / len, y: dy / len };
          const perp = { x: -dir.y, y: dir.x };
          // Screen heading decides which way the creatures face
          const flip = dx - dy > 0;
          const col = army(a.owner);
          const base = { x: p.x + 0.5 + (moving ? 0 : 0.35), y: p.y + 0.5 + (moving ? 0 : -0.35) };
          const centre = toScreen(base.x, base.y);
          if (far) {
            const r = Math.max(2.5, s * 0.14);
            items.push({
              depth: base.x + base.y,
              draw: () => {
                g.fillStyle = col;
                g.strokeStyle = '#fff';
                g.lineWidth = 1;
                g.beginPath();
                g.arc(centre.x, centre.y, r, 0, Math.PI * 2);
                g.fill();
                g.stroke();
                if (isSel('army', a.id)) ground(centre.x, centre.y, r * 2.4, '#fde047', 2.5);
              },
            });
            found.push({
              sel: { kind: 'army', id: a.id },
              x: centre.x,
              y: centre.y,
              r: Math.max(7, r + 4),
              priority: 4,
            });
            continue;
          }
          found.push({
            sel: { kind: 'army', id: a.id },
            x: centre.x,
            y: centre.y - s * 0.25,
            r: Math.max(16, s * 0.42),
            priority: 4,
          });
          a.team.forEach((sp, i) => {
            const back = moving ? i * 0.26 : 0;
            const side =
              (i === 0 ? 0 : i === 1 ? -0.2 : 0.2) * (moving ? 1 : 1.3) + (moving ? 0 : (i - 1) * 0.1);
            const wx = base.x - dir.x * back + perp.x * side;
            const wy = base.y - dir.y * back + perp.y * side;
            const c = toScreen(wx, wy);
            items.push({
              depth: wx + wy,
              draw: () => {
                const hop = moving ? Math.abs(Math.sin(T / 130 + i * 1.7)) * s * 0.07 : 0;
                shadow(c.x, c.y, s * 0.2);
                if (i === 0) ground(c.x, c.y, s * 0.3, col, 2.5);
                // Dust kicked up behind a marching army
                if (moving && i === a.team.length - 1) {
                  for (let d = 0; d < 3; d++) {
                    const ph = (T / 500 + d / 3) % 1;
                    g.fillStyle = `rgba(226,214,180,${0.35 * (1 - ph)})`;
                    g.beginPath();
                    g.arc(
                      c.x - (dx - dy > 0 ? -1 : 1) * ph * s * 0.2,
                      c.y - ph * s * 0.12,
                      s * 0.05 + ph * s * 0.06,
                      0,
                      Math.PI * 2,
                    );
                    g.fill();
                  }
                }
                drawPokemon(g, sp, false, c.x, c.y - hop, pk * 0.9, flip, T, i * 130);
                if (i === 0 && s >= 30 && !a.owner.mine)
                  label(a.owner.pseudo, c.x, c.y - s * 0.7, '#fecaca', 10);
                if (i === 0 && isSel('army', a.id)) ground(c.x, c.y, s * 0.42, '#fde047', 3.5);
              },
            });
          });
        }

        // 8. My armies at home stroll around inside the walls: each walks to a spot, rests, then picks another
        const { ox, oy, cell: f } = cityGrid(state);
        const taken = new Set<number>();
        const GRID = state.cityCells;
        for (let cx = CITY.hall.from; cx <= CITY.hall.to; cx++)
          for (let cy = CITY.hall.from; cy <= CITY.hall.to; cy++) taken.add(cx * GRID + cy);
        for (const b of state.buildings)
          for (const [cx, cy] of cellsOf(b.type, b.cx, b.cy)) taken.add(cx * GRID + cy);
        const free = (x: number, y: number) =>
          x >= 1 &&
          y >= 1 &&
          x < GRID - 1 &&
          y < GRID - 1 &&
          !taken.has(Math.floor(x) * GRID + Math.floor(y));
        // Cheap deterministic noise in [0, 1)
        const rnd = (a: number, b: number, c: number) => {
          const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
          return v - Math.floor(v);
        };
        // Where this army goes on its n-th stroll: a free spot reachable in a straight line from the last one
        const spots = new Map<string, { x: number; y: number }>();
        const spotOf = (seed: number, step: number): { x: number; y: number } => {
          const k = `${seed}:${step}`;
          const known = spots.get(k);
          if (known) return known;
          let out = { x: 13.2, y: 3 + (seed % 5) * 2.2 };
          if (step > 0) {
            const prev = spotOf(seed, step - 1);
            for (let tries = 0; tries < 8; tries++) {
              const c = {
                x: 1.5 + rnd(seed, step, tries) * (GRID - 3),
                y: 1.5 + rnd(seed + 9, step, tries + 3) * (GRID - 3),
              };
              if (Math.hypot(c.x - prev.x, c.y - prev.y) < 2) continue;
              let clear = free(c.x, c.y);
              for (let q = 1; clear && q <= 8; q++)
                clear = free(prev.x + ((c.x - prev.x) * q) / 8, prev.y + ((c.y - prev.y) * q) / 8);
              if (clear) {
                out = c;
                break;
              }
              out = prev;
            }
          }
          if (spots.size > 400) spots.clear();
          spots.set(k, out);
          return out;
        };
        (far ? [] : state.armies)
          .filter((a) => a.status === 'home')
          .forEach((a, n) => {
            const seed = a.slot * 17 + 3;
            const period = 9000 + (seed % 5) * 900;
            const clock = T + seed * 1300;
            const step = Math.floor(clock / period);
            const ph = (clock % period) / period;
            const from = spotOf(seed, step);
            const to = spotOf(seed, step + 1);
            // Walks during the first 55% of the cycle, then rests
            const w = Math.min(1, ph / 0.55);
            const e = w * w * (3 - 2 * w);
            const walking = ph < 0.55 && (from.x !== to.x || from.y !== to.y);
            const cx = from.x + (to.x - from.x) * e;
            const cy = from.y + (to.y - from.y) * e;
            const dx = to.x - from.x;
            const dy = to.y - from.y;
            const len = Math.hypot(dx, dy) || 1;
            const dir = { x: dx / len, y: dy / len };
            const perp = { x: -dir.y, y: dir.x };
            // Looks the way it walks (the cell axes are the world axes)
            const flip = dx - dy > 0;
            a.pokemon.forEach((m, i) => {
              const back = walking ? i * 0.5 : 0.25 * i;
              const side = (i === 0 ? 0 : i === 1 ? -0.4 : 0.4) * (walking ? 0.8 : 1.2);
              const wx = ox + (cx - dir.x * back + perp.x * side) * f;
              const wy = oy + (cy - dir.y * back + perp.y * side) * f;
              const c = toScreen(wx, wy);
              items.push({
                depth: wx + wy,
                draw: () => {
                  const hop = walking ? Math.abs(Math.sin(T / 150 + i * 1.7)) * s * 0.05 : 0;
                  shadow(c.x, c.y, s * 0.18);
                  drawPokemon(g, m.speciesId, m.shiny, c.x, c.y - hop, pk * 0.85, flip, T, i * 160 + n * 400);
                },
              });
            });
          });
      }

      // 9. Everything depth-sorted (farther first)
      items.sort((x, y) => x.depth - y.depth);
      for (const it of items) it.draw();

      // 10. Placement preview: footprint (green / red) and a translucent building
      if (placing && hover.current) {
        const cell = cellAt(hover.current.x, hover.current.y);
        const ok = validCell(cell.cx, cell.cy);
        const size = state.limits.find((l) => l.type === placing.type)?.size ?? 2;
        const { ox, oy, cell: f } = cityGrid(state);
        const P = (cx: number, cy: number) => toScreen(ox + cx * f, oy + cy * f);
        quad(
          [
            P(cell.cx, cell.cy),
            P(cell.cx + size, cell.cy),
            P(cell.cx + size, cell.cy + size),
            P(cell.cx, cell.cy + size),
          ],
          ok ? 'rgba(34,197,94,0.45)' : 'rgba(239,68,68,0.45)',
          ok ? '#22c55e' : '#ef4444',
        );
        const c = P(cell.cx + size / 2, cell.cy + size / 2);
        const art = buildingArt(placing.type);
        const k2 = scale * size * f;
        g.globalAlpha = 0.65;
        g.drawImage(
          art.c,
          c.x - (art.c.width / (art.res ?? 1) / 2) * k2,
          c.y - art.anchorY * k2,
          (art.c.width / (art.res ?? 1)) * k2,
          (art.c.height / (art.res ?? 1)) * k2,
        );
        g.globalAlpha = 1;
      }
      // 11. Order preview: the road the selected army would take, with its travel time
      if (ordering && hover.current) {
        const army = state.armies.find((a) => a.id === ordering);
        if (army) {
          const w = toWorld(hover.current.x, hover.current.y);
          const tx = Math.min(state.size - 1, Math.max(0, Math.floor(w.x)));
          const ty = Math.min(state.size - 1, Math.max(0, Math.floor(w.y)));
          const here =
            (army.status === 'marching' || army.status === 'returning') && army.departAt && army.arriveAt
              ? army.route
                ? positionAlong(army.route, new Date(army.departAt), new Date(army.arriveAt), t)
                : positionAt(army.from, army.to, new Date(army.departAt), new Date(army.arriveAt), t)
              : army.status === 'home'
                ? { x: state.city.x, y: state.city.y }
                : army.to;
          // The road it would take: a detour when water / mountains are in the way (cached while the mouse stays put)
          const pk = `${army.id}:${Math.round(here.x * 2)}:${Math.round(here.y * 2)}:${tx}:${ty}:${Math.floor((fund?.pokedollars ?? 0) / 100)}:${fund?.baies ?? 0}`;
          if (previewRoad.current.key !== pk) {
            const reach = reachOf(
              army.pokemon.map((m) => m.speciesId),
              state.city.realm,
            );
            let r = findRoute(here, { x: tx, y: ty }, reach, false);
            // Same rule as the server: a portal that cannot be paid is not taken
            const fee = portalFee(r);
            if (
              fee.jumps > 0 &&
              ((fund?.pokedollars ?? 0) < fee.pokedollars || (fund?.baies ?? 0) < fee.baies)
            )
              r = findRoute(here, { x: tx, y: ty }, { ...reach, portals: false }, false);
            previewRoad.current = { key: pk, road: r };
          }
          const road = previewRoad.current.road;
          const a1 = toScreen(here.x + 0.5, here.y + 0.5);
          const b1 = toScreen(tx + 0.5, ty + 0.5);
          g.strokeStyle = '#fde047';
          g.lineWidth = 3;
          g.setLineDash([10, 8]);
          g.lineDashOffset = -(T / 30);
          g.beginPath();
          traceRoad(road, a1, b1);
          g.stroke();
          g.setLineDash([]);
          quad(
            [toScreen(tx, ty), toScreen(tx + 1, ty), toScreen(tx + 1, ty + 1), toScreen(tx, ty + 1)],
            terrainAt(tx, ty, state.city.realm) === 'water' ? 'rgba(239,68,68,0.45)' : 'rgba(253,224,71,0.4)',
            '#fde047',
          );
          const secs = Math.round(
            (road ? routeSeconds(road) : marchSeconds(here, { x: tx, y: ty })) /
              (1 + researchShare('march', state.academy.techs.find((t) => t.id === 'march')!.level)),
          );
          label(
            secs >= 3600
              ? `${Math.floor(secs / 3600)} h ${String(Math.floor((secs % 3600) / 60)).padStart(2, '0')}`
              : secs >= 60
                ? `${Math.floor(secs / 60)} min ${String(secs % 60).padStart(2, '0')} s`
                : `${secs} s`,
            b1.x,
            b1.y - s * 0.35,
            '#fde047',
            13,
          );
          const fee = portalFee(road);
          if (fee.jumps > 0)
            label(
              `Portail : −${fee.pokedollars.toLocaleString('fr-FR')} ₽ · −${fee.baies} Baies`,
              b1.x,
              b1.y - s * 0.35 - 18,
              '#e9d5ff',
              12,
            );
        }
      }
      hits.current = found;
      // The selected object's position, for the menu laid over the map (only when it changed)
      const selNow = selected
        ? found.find((h) => h.sel.kind === selected.kind && h.sel.id === selected.id)
        : undefined;
      const anchorKey = selNow
        ? `${Math.round(selNow.x)},${Math.round(selNow.y)},${Math.round(selNow.r)}`
        : '';
      if (anchorKey !== lastAnchor) {
        lastAnchor = anchorKey;
        propsRef.current.onAnchor?.(selNow ? { x: selNow.x, y: selNow.y, r: selNow.r } : null);
      }
      // Hovering a base (not while dragging the map): tell the page, which shows that player's World profile
      let over: Hit | null = null;
      if (hover.current && pointers.size === 0 && !placing && !ordering) {
        let best = Infinity;
        for (const h of found) {
          if (h.sel.kind !== 'city') continue;
          const d = Math.hypot(h.x - hover.current.x, h.y - hover.current.y);
          if (d <= h.r && d < best) {
            best = d;
            over = h;
          }
        }
      }
      const overId = over?.sel.id ?? null;
      if (overId !== hoveredCity) {
        hoveredCity = overId;
        const r = canvas.getBoundingClientRect();
        propsRef.current.onHoverCity?.(
          over ? { id: over.sel.id, x: r.left + over.x, y: r.top + over.y } : null,
        );
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, []);

  return <canvas ref={canvasRef} className={`world-canvas ${props.ordering ? 'ordering' : ''}`} />;
});
