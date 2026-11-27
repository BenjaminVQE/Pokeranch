import { describe, expect, it } from 'vitest';
import {
  REALMS,
  WORLD,
  armyLoad,
  armySlots,
  campMonLevel,
  campTeam,
  cityUpgrade,
  dist,
  findRoute,
  isPortalJump,
  pickCityPlot,
  gatherSeconds,
  generateWorld,
  haulOf,
  lootFrom,
  loadForAmount,
  marchSeconds,
  militia,
  mulberry32,
  positionAt,
  ring,
  terrainAt,
  yieldFromLoad,
} from '../src';

describe('world map generation', () => {
  const w = generateWorld();
  it('is the same map every time, with the planned number of sites and camps', () => {
    expect(generateWorld()).toEqual(w);
    const count = (t: string) => w.nodes.filter((n) => n.type === t).length;
    expect(count('mine')).toBe(WORLD.nodes.count.mine);
    expect(count('berry')).toBe(WORLD.nodes.count.berry);
    expect(count('lab')).toBe(WORLD.nodes.count.lab);
    expect(w.camps).toHaveLength(WORLD.camps.count);
  });

  it('everything is inside the map and never stacked', () => {
    const all = [...w.nodes, ...w.camps];
    for (const p of all) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThan(WORLD.size);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThan(WORLD.size);
    }
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) expect(dist(all[i]!, all[j]!)).toBeGreaterThanOrEqual(2.5);
  });

  it('nothing is built on water', () => {
    for (const p of [...w.nodes, ...w.camps]) expect(terrainAt(p.x, p.y)).not.toBe('water');
  });

  it('the centre is richer and stronger than the edges', () => {
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const inner = w.nodes.filter((n) => ring(n) < 0.35).map((n) => n.level);
    const outer = w.nodes.filter((n) => ring(n) > 0.65).map((n) => n.level);
    expect(avg(inner)).toBeGreaterThan(avg(outer) + 1);
    const innerC = w.camps.filter((c) => ring(c) < 0.35).map((c) => c.level);
    const outerC = w.camps.filter((c) => ring(c) > 0.65).map((c) => c.level);
    expect(avg(innerC)).toBeGreaterThan(avg(outerC) + 2);
    for (const n of w.nodes) expect(n.amount).toBe(WORLD.nodes.amount[n.type][n.level - 1]);
  });
});

describe('marching and gathering', () => {
  it('travel time follows the distance and the position moves in a straight line', () => {
    const a = { x: 10, y: 10 };
    const b = { x: 40, y: 50 }; // 50 tiles
    const sec = marchSeconds(a, b);
    expect(sec).toBe(Math.round(50 / (WORLD.speed * WORLD.timeSpeed)));
    const t0 = new Date('2026-01-01T00:00:00Z');
    const t1 = new Date(t0.getTime() + sec * 1000);
    const mid = positionAt(a, b, t0, t1, new Date(t0.getTime() + (sec * 1000) / 2));
    expect(mid.x).toBeCloseTo(25);
    expect(mid.y).toBeCloseTo(30);
    expect(positionAt(a, b, t0, t1, new Date(t0.getTime() - 5000))).toEqual(a);
    expect(positionAt(a, b, t0, t1, new Date(t1.getTime() + 5000))).toEqual(b);
    expect(marchSeconds(a, a)).toBe(1);
  });

  it('an army carries more with higher levels, stars and a better Barracks', () => {
    const base = armyLoad([{ level: 20, stars: 1 }], 0);
    expect(armyLoad([{ level: 40, stars: 1 }], 0)).toBeGreaterThan(base);
    expect(armyLoad([{ level: 20, stars: 3 }], 0)).toBeGreaterThan(base);
    expect(armyLoad([{ level: 20, stars: 1 }], 5)).toBeGreaterThan(base);
  });

  it('what is gathered matches the load, the site level and the resource', () => {
    expect(yieldFromLoad('mine', 1, 300)).toBe(Math.floor(300 / WORLD.nodes.unitLoad.mine));
    expect(yieldFromLoad('mine', 5, 300)).toBe(
      Math.floor((300 / WORLD.nodes.unitLoad.mine) * (1 + WORLD.nodes.valuePerLevel * 4)),
    );
    expect(yieldFromLoad('berry', 1, 300)).toBe(Math.floor(300 / WORLD.nodes.unitLoad.berry));
    expect(yieldFromLoad('lab', 1, 300)).toBe(Math.floor(300 / WORLD.nodes.unitLoad.lab));
    // Round trip: the load needed for an amount brings back at least that amount
    for (const type of ['mine', 'berry', 'lab'] as const)
      for (const lv of [1, 3, 5])
        expect(yieldFromLoad(type, lv, loadForAmount(type, lv, 17))).toBeGreaterThanOrEqual(17);
    expect(gatherSeconds(WORLD.nodes.gatherPerMinute)).toBe(Math.round(60 / WORLD.timeSpeed));
  });

  it('hauls become the right resources (Super Balls from level 3)', () => {
    expect(haulOf('mine', 1, 50)).toEqual({ pokedollars: 50 });
    expect(haulOf('berry', 1, 9)).toEqual({ baies: 9 });
    expect(haulOf('lab', 1, 10)).toEqual({ balls: { poke: 10, great: 0 } });
    const rich = haulOf('lab', WORLD.nodes.greatFromLevel, 10) as { balls: { poke: number; great: number } };
    expect(rich.balls.great).toBe(Math.floor(10 * WORLD.nodes.greatShare));
    expect(rich.balls.poke + rich.balls.great).toBe(10);
  });
});

describe('city and attacks', () => {
  const w = generateWorld();
  it('city upgrades cost more and take longer each level; armies unlock with the Barracks', () => {
    for (let l = 3; l <= WORLD.city.maxLevel; l++) {
      expect(cityUpgrade(l).pokedollars).toBeGreaterThan(cityUpgrade(l - 1).pokedollars);
      expect(cityUpgrade(l).seconds).toBeGreaterThan(cityUpgrade(l - 1).seconds);
    }
    expect(armySlots(0)).toBe(2);
    expect(armySlots(5)).toBeGreaterThan(armySlots(0));
    expect(armySlots(99)).toBe(armySlots(10));
  });

  it('loot only takes a share of what is above the protected amount', () => {
    expect(lootFrom({ pokedollars: 1000, baies: 10 }, 1)).toEqual({ pokedollars: 0, baies: 0 });
    const l = lootFrom({ pokedollars: 103_000, baies: 1150 }, 1);
    expect(l.pokedollars).toBe(Math.floor((103_000 - WORLD.city.protectedPokedollars) * WORLD.loot.share));
    expect(l.baies).toBe(Math.floor((1150 - WORLD.city.protectedBaies) * WORLD.loot.share));
    // A bigger city and Storehouses protect more
    expect(lootFrom({ pokedollars: 103_000, baies: 1150 }, 5).pokedollars).toBeLessThan(l.pokedollars);
    expect(lootFrom({ pokedollars: 103_000, baies: 1150 }, 1, 3).pokedollars).toBeLessThan(l.pokedollars);
  });

  it('city plots: plenty, spaced, off the water, and a new city takes a free one toward the outside', () => {
    expect(w.plots.length).toBeGreaterThanOrEqual(25); // about 30 cities fit in a kingdom
    for (let i = 0; i < w.plots.length; i++) {
      expect(terrainAt(w.plots[i]!.x, w.plots[i]!.y)).not.toBe('water');
      for (let j = i + 1; j < w.plots.length; j++)
        expect(dist(w.plots[i]!, w.plots[j]!)).toBeGreaterThanOrEqual(WORLD.spacing);
    }
    for (const plot of w.plots)
      for (const site of [...w.nodes, ...w.camps])
        expect(dist(plot, site)).toBeGreaterThanOrEqual(WORLD.cityClearance);
    const rng = mulberry32(5);
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < 15; i++) {
      const p = pickCityPlot(w.plots, placed, rng);
      expect(placed.some((q) => q.x === p.x && q.y === p.y)).toBe(false);
      placed.push(p);
    }
    expect(placed.filter((p) => ring(p) >= 0.4).length).toBeGreaterThan(7);
    expect(() => pickCityPlot(w.plots, w.plots, rng)).toThrow(/full/);
  });
});

describe('wild camps and militia', () => {
  it('a camp team has 3 Pokémon at the camp level, is deterministic and changes when the camp respawns', () => {
    const t = campTeam(5, 12, 0);
    expect(t).toHaveLength(WORLD.armySize);
    for (const m of t) expect(Math.abs(m.level - campMonLevel(5))).toBeLessThanOrEqual(WORLD.armySize);
    expect(campTeam(5, 12, 0)).toEqual(t);
    expect(campTeam(5, 12, 1)).not.toEqual(t);
    expect(campTeam(5, 13, 0)).not.toEqual(t);
  });

  it('camps get stronger with their level; militia with the city level', () => {
    expect(campMonLevel(10)).toBeGreaterThan(campMonLevel(1) + 60);
    const avgLevel = (t: { level: number }[]) => t.reduce((s, m) => s + m.level, 0) / t.length;
    expect(avgLevel(campTeam(9, 3, 0))).toBeGreaterThan(avgLevel(campTeam(2, 3, 0)));
    expect(avgLevel(militia(5, 1))).toBeGreaterThan(avgLevel(militia(1, 1)));
    expect(militia(2, 9)).toEqual(militia(2, 9));
  });
});

describe('terrain and Pokémon types', () => {
  it('Water-types swim, Flying-types cross mountains', async () => {
    const { reachOf } = await import('../src');
    expect(reachOf([7])).toEqual({ swim: true, fly: false }); // Carapuce
    expect(reachOf([16])).toEqual({ swim: false, fly: true }); // Roucool
    expect(reachOf([130])).toEqual({ swim: true, fly: true }); // Léviator
    expect(reachOf([4])).toEqual({ swim: false, fly: false });
  });

  it('a road over water or mountains is blocked unless the army can cross it', async () => {
    const { blockedOnRoad, terrainAt, WORLD } = await import('../src');
    const row = (kind: string) => {
      for (let y = 0; y < WORLD.size; y++) {
        let run = 0;
        for (let x = 0; x < WORLD.size; x++) {
          run = terrainAt(x, y) === kind ? run + 1 : 0;
          if (run >= 4) return { y, x: x - 1 };
        }
      }
      throw new Error('no ' + kind);
    };
    for (const [kind, need] of [
      ['water', 'swim'],
      ['rock', 'fly'],
    ] as const) {
      const r = row(kind);
      const a = { x: r.x - 6, y: r.y };
      const b = { x: r.x + 2, y: r.y };
      const none = { swim: false, fly: false };
      expect(blockedOnRoad(a, b, none)).not.toBeNull();
      expect(blockedOnRoad(a, b, { ...none, [need]: true })).toBeNull();
    }
  });
});

describe('detours', () => {
  it('goes around water and mountains instead of refusing, and only along crossable tiles', async () => {
    const { blockedOnRoad, findRoute, routeLength, terrainAt, WORLD } = await import('../src');
    const none = { swim: false, fly: false };
    let checked = 0;
    for (let x = 10; x < WORLD.size - 10 && checked < 12; x += 7) {
      for (let y = 10; y < WORLD.size - 10 && checked < 12; y += 11) {
        const a = { x, y },
          b = { x: WORLD.size - 1 - x, y: WORLD.size - 1 - y };
        if (terrainAt(x, y) === 'water' || terrainAt(x, y) === 'rock') continue;
        if (!blockedOnRoad(a, b, none)) continue;
        const road = findRoute(a, b, { ...none, portals: false });
        if (!road) continue; // an enclosed goal: refused
        checked++;
        expect(road.length).toBeGreaterThan(2);
        expect(road[0]).toEqual(a);
        expect(road[road.length - 1]).toEqual(b);
        for (let i = 1; i < road.length; i++)
          expect(blockedOnRoad(road[i - 1]!, road[i]!, none, true)).toBeNull();
        expect(routeLength(road)).toBeGreaterThan(Math.hypot(a.x - b.x, a.y - b.y));
        expect(findRoute(a, b, { swim: true, fly: true, portals: false })).toEqual([a, b]); // nothing in the way with full reach
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('keeps the straight line when it is free, and measures a polyline', async () => {
    const { positionAlong, routeLength, routeSeconds } = await import('../src');
    const pts = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    expect(routeLength(pts)).toBe(20);
    expect(routeSeconds(pts)).toBeGreaterThan(0);
    const t0 = new Date(0),
      t1 = new Date(1000);
    expect(positionAlong(pts, t0, t1, new Date(500))).toEqual({ x: 10, y: 0 });
    expect(positionAlong(pts, t0, t1, new Date(750))).toEqual({ x: 10, y: 5 });
    expect(positionAlong(pts, t0, t1, new Date(5000))).toEqual({ x: 10, y: 10 });
  });
});

describe('world unlock', () => {
  it('opens once every gym of every region is beaten', async () => {
    const { WORLD, GYMS } = await import('../src');
    expect(WORLD.unlock.badges).toBe(GYMS.length);
  });
});

describe('World power: what a Pokémon is counts more than its level', () => {
  it('compresses the level toward the reference, keeping the order', async () => {
    const { worldStatLevel, WORLD } = await import('../src');
    expect(worldStatLevel(WORLD.power.refLevel)).toBe(WORLD.power.refLevel);
    expect(worldStatLevel(100)).toBeLessThan(100);
    expect(worldStatLevel(10)).toBeGreaterThan(10);
    expect(worldStatLevel(60)).toBeGreaterThan(worldStatLevel(40));
  });

  it('a strong species at a low level beats a weak one at level 100 in the World, not in the other modes', async () => {
    const { simulateBattle, worldTeam } = await import('../src');
    const strong = [{ speciesId: 149, level: 35, stars: 1 }]; // Dragonite
    const weak = [{ speciesId: 19, level: 100, stars: 1 }]; // Rattata
    let worldWins = 0,
      normalWins = 0;
    for (let seed = 1; seed <= 60; seed++) {
      if (simulateBattle(worldTeam(strong), worldTeam(weak), seed).winner === 0) worldWins++;
      if (simulateBattle(strong, weak, seed).winner === 0) normalWins++;
    }
    expect(worldWins).toBe(60);
    expect(normalWins).toBeLessThan(60);
  });

  it('with the same species, the higher level still wins, and the displayed level is unchanged', async () => {
    const { simulateBattle, worldTeam } = await import('../src');
    const high = worldTeam([{ speciesId: 6, level: 90, stars: 1 }]);
    const low = worldTeam([{ speciesId: 6, level: 40, stars: 1 }]);
    expect(high[0]!.level).toBe(90);
    let wins = 0;
    for (let seed = 1; seed <= 40; seed++) if (simulateBattle(high, low, seed).winner === 0) wins++;
    expect(wins).toBeGreaterThan(30);
  });

  it('one more star is worth far more than a few levels', async () => {
    const { worldPower } = await import('../src');
    expect(worldPower(6, 2, 40)).toBeGreaterThan(worldPower(6, 1, 60));
  });
});

describe('mountains and water in every kingdom', () => {
  it('an army without a Flying or Water type never walks through mountains or water, wherever it goes', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    let checked = 0;
    for (let realm = 0; realm < REALMS.length; realm++) {
      const reach = { swim: false, fly: false, realm };
      for (let i = 0; i < 50; i++) {
        const a = { x: Math.floor(rnd() * WORLD.size), y: Math.floor(rnd() * WORLD.size) };
        const b = { x: Math.floor(rnd() * WORLD.size), y: Math.floor(rnd() * WORLD.size) };
        if (['water', 'rock'].includes(terrainAt(a.x, a.y, realm))) continue;
        const road = findRoute(a, b, reach);
        if (!road) continue;
        checked++;
        for (let k = 1; k < road.length; k++) {
          const p = road[k - 1]!;
          const q = road[k]!;
          if (isPortalJump(p, q)) continue; // a portal goes over everything
          const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) * 40));
          let run = 0;
          for (let t = 0; t <= n; t++) {
            const x = Math.floor(p.x + 0.5 + ((q.x - p.x) * t) / n);
            const y = Math.floor(p.y + 0.5 + ((q.y - p.y) * t) / n);
            const ter = terrainAt(x, y, realm);
            const bad = (ter === 'rock' || ter === 'water') && !(k === 1 && t < 40); // the tile it leaves is free
            run = bad ? run + 1 : 0;
            // at most the corner of a tile may be clipped (a quarter of a tile), never a stretch of mountain
            expect(run, `${realm}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`).toBeLessThan(14);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(80);
  });
});
