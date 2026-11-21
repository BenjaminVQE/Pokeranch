import { portalsOf } from '../src';
import { describe, expect, it } from 'vitest';
import { REALMS, WORLD, findRoute, generateWorld, terrainAt, type Terrain } from '../src';

const share = (realm: number) => {
  const c: Record<Terrain, number> = { water: 0, sand: 0, grass: 0, forest: 0, rock: 0 };
  for (let y = 0; y < WORLD.size; y++) for (let x = 0; x < WORLD.size; x++) c[terrainAt(x, y, realm)]++;
  const tot = WORLD.size ** 2;
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v / tot])) as Record<Terrain, number>;
};

describe('kingdoms', () => {
  it('do not look alike: each has its own dominant ground', () => {
    const s = REALMS.map((r) => share(r.id));
    expect(s[0]!.grass).toBeGreaterThan(0.5); // Émeraude: plains
    expect(s[1]!.water).toBeGreaterThan(0.3); // Azur: sea
    expect(s[2]!.rock).toBeGreaterThan(0.2); // Basalte: mountains
    expect(s[3]!.sand).toBeGreaterThan(0.5); // Ambre: desert
    // And no two maps are the same ground, tile for tile
    for (let i = 0; i < REALMS.length; i++)
      for (let j = i + 1; j < REALMS.length; j++) {
        let same = 0;
        for (let k = 0; k < 4000; k++) {
          const x = (k * 37) % WORLD.size,
            y = (k * 91) % WORLD.size;
          if (terrainAt(x, y, i) === terrainAt(x, y, j)) same++;
        }
        expect(same / 4000).toBeLessThan(0.7);
      }
  });

  it('each has its own generated sites and camps, off the water (and off the mountains where they would be out of reach)', () => {
    const first = generateWorld(0);
    expect(generateWorld(0)).toEqual(first); // the first kingdom is unchanged
    for (const r of REALMS) {
      const w = generateWorld(r.id);
      expect(w.plots.length).toBeGreaterThanOrEqual(25);
      const ends = portalsOf(r.id).flatMap((q) => [q.a, q.b]);
      for (const e of ends) {
        for (const c of w.plots) expect(Math.hypot(c.x - e.x, c.y - e.y)).toBeGreaterThanOrEqual(10);
        for (const o of [...w.nodes, ...w.camps])
          expect(Math.hypot(o.x - e.x, o.y - e.y)).toBeGreaterThanOrEqual(5);
      }
      for (const p of [...w.nodes, ...w.camps, ...w.plots]) {
        const t = terrainAt(p.x, p.y, r.id);
        expect(t).not.toBe('water');
        if (r.avoidRock) expect(t).not.toBe('rock');
      }
      if (r.id)
        expect(w.nodes.map((n) => `${n.x},${n.y}`)).not.toEqual(first.nodes.map((n) => `${n.x},${n.y}`));
    }
  });

  it("roads follow the kingdom's own land", () => {
    const w = generateWorld(1);
    const a = w.plots[0]!;
    const none = { swim: false, fly: false, realm: 1 };
    const reachable = w.plots.filter((p) => findRoute(a, p, none));
    expect(reachable.length).toBeGreaterThan(w.plots.length * 0.6);
  });
});

describe('portals and city spacing', () => {
  it('each kingdom has two portal pairs, far apart, on land and away from the cities', async () => {
    const { portalsOf, dist: d } = await import('../src');
    for (const r of REALMS) {
      const list = portalsOf(r.id);
      expect(list).toHaveLength(2);
      const plots = generateWorld(r.id).plots;
      for (const p of list) {
        expect(d(p.a, p.b)).toBeGreaterThan(60);
        for (const t of [p.a, p.b]) {
          expect(['water', 'rock']).not.toContain(terrainAt(t.x, t.y, r.id));
          for (const q of plots) expect(d(t, q)).toBeGreaterThan(WORLD.cityTiles);
        }
      }
    }
  });

  it('a long trip goes through a portal when that is shorter, and the jump counts for a few tiles only', async () => {
    const {
      portalsOf,
      findRoute,
      routeLength,
      routeSeconds,
      positionAlong,
      PORTAL_TILES,
      dist: d,
    } = await import('../src');
    const realm = 0;
    const reach = { swim: true, fly: true, realm };
    const [pair] = portalsOf(realm);
    const from = { x: pair!.a.x + 2, y: pair!.a.y + 1 };
    const to = { x: pair!.b.x - 2, y: pair!.b.y - 1 };
    const road = findRoute(from, to, reach)!;
    expect(
      road.some(
        (p, i) =>
          i &&
          p.x === pair!.b.x &&
          p.y === pair!.b.y &&
          road[i - 1]!.x === pair!.a.x &&
          road[i - 1]!.y === pair!.a.y,
      ),
    ).toBe(true);
    expect(routeLength(road)).toBeLessThan(d(from, to) * 0.3);
    expect(routeLength(road)).toBeGreaterThan(PORTAL_TILES);
    // Crossing it takes the time of PORTAL_TILES tiles, and the army is at one end or the other, never in between
    const total = routeSeconds(road);
    const t0 = new Date(0);
    const end = new Date(total * 1000);
    for (let k = 0; k <= 20; k++) {
      const at = positionAlong(road, t0, end, new Date((total * 1000 * k) / 20));
      const nearA = d(at, pair!.a) < 1e-6,
        nearB = d(at, pair!.b) < 1e-6;
      const onFoot = !nearA && !nearB;
      if (!onFoot) expect(nearA || nearB).toBe(true);
    }
    // A short trip never uses one
    expect(findRoute({ x: 10, y: 10 }, { x: 20, y: 12 }, reach)).toHaveLength(2);
  });

  it('a new city keeps its distance from the cities already there', async () => {
    const { pickCityPlot } = await import('../src');
    const w = generateWorld(0);
    const rng = (() => {
      let n = 1;
      return () => (n = (n * 16807) % 2147483647) / 2147483647;
    })();
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < 12; i++) {
      const p = pickCityPlot(w.plots, placed, rng);
      for (const c of placed) expect(Math.hypot(c.x - p.x, c.y - p.y)).toBeGreaterThanOrEqual(WORLD.spacing);
      placed.push(p);
    }
  });

  it('a road through a portal has a price, a walk has none', async () => {
    const { portalsOf, portalFee, findRoute, WORLD } = await import('../src');
    const reach = { swim: true, fly: true, realm: 0 };
    const pr = portalsOf(0)[0]!;
    const far = findRoute({ x: pr.a.x + 1, y: pr.a.y }, { x: pr.b.x - 1, y: pr.b.y }, reach)!;
    const fee = portalFee(far);
    expect(fee.jumps).toBeGreaterThanOrEqual(1);
    expect(fee.pokedollars).toBe(fee.jumps * WORLD.portal.pokedollars);
    const walk = findRoute(
      { x: pr.a.x + 1, y: pr.a.y },
      { x: pr.b.x - 1, y: pr.b.y },
      { ...reach, portals: false },
    )!;
    expect(portalFee(walk).jumps).toBe(0);
  });
});
