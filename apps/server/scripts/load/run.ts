/**
 * Load test, step 3: N virtual players doing what players do (open Balls, fight, walk the World map, send armies, chat,
 * look at rankings) against the load-test server, then a table of latencies and errors per kind of request.
 *
 *   LOAD_USERS=100 LOAD_SECONDS=120 LOAD_SERVER_PID=<pid> pnpm load:run
 */
import { execFileSync } from 'node:child_process';
import { io, type Socket } from 'socket.io-client';
import postgres from 'postgres';
import { STARTER_CHOICES } from '@pokeranch/shared';

const URL_ = process.env.LOAD_URL ?? 'http://localhost:3200';
const USERS = Number(process.env.LOAD_USERS ?? 100);
const SECONDS = Number(process.env.LOAD_SECONDS ?? 120);
const THINK = [Number(process.env.LOAD_THINK_MIN ?? 500), Number(process.env.LOAD_THINK_MAX ?? 2500)];
const DB = process.env.LOAD_DATABASE_URL ?? 'postgres://pokeranch:pokeranch@localhost:5433/pokeranch_load';
const PID = process.env.LOAD_SERVER_PID;
if (new URL(URL_).port === '3100' || new URL(DB).pathname === '/pokeranch')
  throw new Error('Refusing to run against the dev server or database.');

const sql = postgres(DB, { max: 4 });
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const key = () => crypto.randomUUID();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- metrics
interface Stat {
  ms: number[];
  ok: number;
  client: number;
  server: number;
  net: number;
}
const stats = new Map<string, Stat>();
const setup = new Map<string, Stat>();
const record = (m: Map<string, Stat>, label: string, ms: number, status: number) => {
  const s = m.get(label) ?? { ms: [], ok: 0, client: 0, server: 0, net: 0 };
  s.ms.push(ms);
  if (status === 0) s.net++;
  else if (status >= 500) s.server++;
  else if (status >= 400) s.client++;
  else s.ok++;
  m.set(label, s);
};
const pct = (a: number[], p: number) =>
  a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((a.length * p) / 100))]! : 0;
const table = (m: Map<string, Stat>, seconds: number) => {
  const rows = [...m.entries()].sort((a, b) => b[1].ms.length - a[1].ms.length);
  console.log(
    'request'.padEnd(18),
    'n'.padStart(6),
    'req/s'.padStart(6),
    'ok'.padStart(6),
    '4xx'.padStart(5),
    '5xx'.padStart(5),
    'net'.padStart(4),
    'p50'.padStart(6),
    'p95'.padStart(6),
    'p99'.padStart(6),
    'max'.padStart(6),
  );
  for (const [k, s] of rows)
    console.log(
      k.padEnd(18),
      String(s.ms.length).padStart(6),
      (s.ms.length / seconds).toFixed(1).padStart(6),
      String(s.ok).padStart(6),
      String(s.client).padStart(5),
      String(s.server).padStart(5),
      String(s.net).padStart(4),
      pct(s.ms, 50).toFixed(0).padStart(6),
      pct(s.ms, 95).toFixed(0).padStart(6),
      pct(s.ms, 99).toFixed(0).padStart(6),
      Math.max(...s.ms)
        .toFixed(0)
        .padStart(6),
    );
};

// ---- a virtual player
class Player {
  cookie = '';
  id = '';
  socket: Socket | null = null;
  city = { x: 80, y: 80 };
  armyId: string | null = null;
  nodes: { id: string; x: number; y: number; busy?: boolean }[] = [];
  camps: { id: string; x: number; y: number }[] = [];
  constructor(
    public n: number,
    public into: Map<string, Stat>,
  ) {}

  // The answers are untyped JSON: this tool only reads a few fields of them
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async call(label: string, method: string, path: string, body?: unknown): Promise<any> {
    const t = performance.now();
    let status = 0;
    try {
      const r = await fetch(URL_ + path, {
        method,
        headers: {
          'content-type': 'application/json',
          cookie: this.cookie,
          'x-forwarded-for': `10.${(this.n >> 8) & 255}.${this.n & 255}.1`,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      status = r.status;
      const set = r.headers.getSetCookie?.() ?? [];
      if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
      const text = await r.text();
      try {
        return JSON.parse(text);
      } catch {
        return null;
      }
    } catch {
      status = 0;
      return null;
    } finally {
      record(this.into, label, performance.now() - t, status);
    }
  }

  async onboard() {
    await this.call('login', 'POST', '/api/auth/dev-login', { name: `Load${this.n}` });
    const me = await this.call('me', 'GET', '/api/auth/me');
    this.id = me?.user?.id ?? '';
    if (!this.id) throw new Error(`login failed for ${this.n}`);
    await this.call('starter', 'POST', '/api/player/starter', {
      speciesId: STARTER_CHOICES[this.n % STARTER_CHOICES.length],
    });
  }
  /** Gets the player a collection, a team, an army and a World city */
  async equip() {
    await this.call('open', 'POST', '/api/gacha/open', { ball: 'poke', count: 30, idempotencyKey: key() });
    const col = (await this.call('collection', 'GET', '/api/collection')) as { id: string }[] | null;
    const ids = (col ?? []).slice(0, 3).map((c) => c.id);
    if (ids.length) {
      await this.call('team', 'POST', '/api/pve/team', { instanceIds: ids });
      await this.call('army', 'POST', '/api/world/army', {
        slot: 1,
        instanceIds: ids,
        idempotencyKey: key(),
      });
    }
    await this.world();
  }

  async world() {
    const w = await this.call('world', 'GET', '/api/world');
    // A kingdom only holds so many cities: the players that find them all full play the other modes
    if (!w?.city) {
      this.noWorld = true;
      return;
    }
    this.city = { x: w.city.x, y: w.city.y };
    const a = (w?.armies ?? []).find((x: { slot: number }) => x.slot === 1) ?? (w?.armies ?? [])[0];
    this.armyId = a?.id ?? null;
    this.armyStatus = a?.status ?? 'home';
  }
  armyStatus = 'home';
  noWorld = false;
  async area() {
    const r = 28;
    const c = (v: number) => String(Math.max(0, Math.min(159, Math.round(v))));
    const q = new URLSearchParams({
      x0: c(this.city.x - r),
      y0: c(this.city.y - r),
      x1: c(this.city.x + r),
      y1: c(this.city.y + r),
    });
    const a = await this.call('world/area', 'GET', `/api/world/area?${q}`);
    if (a) {
      this.nodes = a.nodes ?? [];
      this.camps = a.camps ?? [];
    }
  }
  connect() {
    return new Promise<void>((resolve) => {
      const s = io(URL_, {
        extraHeaders: { cookie: this.cookie },
        transports: ['websocket'],
        reconnection: false,
      });
      this.socket = s;
      const t = performance.now();
      s.on('connect', () => {
        record(this.into, 'socket connect', performance.now() - t, 200);
        resolve();
      });
      s.on('connect_error', () => {
        record(this.into, 'socket connect', performance.now() - t, 0);
        resolve();
      });
    });
  }
  chat() {
    return new Promise<void>((resolve) => {
      if (!this.socket?.connected) return resolve();
      const t = performance.now();
      this.socket
        .timeout(10_000)
        .emit(
          'chat:send',
          { content: `salut ${this.n} ${Math.floor(Math.random() * 1000)}` },
          (err: unknown, r: { ok: boolean } | undefined) => {
            record(this.into, 'chat send', performance.now() - t, err ? 0 : r?.ok ? 200 : 429);
            resolve();
          },
        );
    });
  }
  async march() {
    if (!this.armyId) return;
    if (this.armyStatus === 'home' || this.armyStatus === 'standing') {
      if (!this.nodes.length && !this.camps.length) await this.area();
      const nodes = this.nodes.filter((n) => !n.busy);
      const target =
        Math.random() < 0.6 && nodes.length
          ? { kind: 'node', id: nodes[Math.floor(Math.random() * nodes.length)]!.id }
          : this.camps.length
            ? { kind: 'camp', id: this.camps[Math.floor(Math.random() * this.camps.length)]!.id }
            : null;
      if (target) {
        const r = await this.call('world/march', 'POST', '/api/world/march', {
          armyId: this.armyId,
          ...target,
          idempotencyKey: key(),
        });
        if (r?.armies) this.armyStatus = 'marching';
      }
    } else {
      const r = await this.call('world/recall', 'POST', '/api/world/recall', {
        armyId: this.armyId,
        idempotencyKey: key(),
      });
      // Refused: it is already back (or on its way): look again at what it is doing
      this.armyStatus = r?.armies ? 'returning' : 'home';
    }
  }

  async step() {
    let r = Math.random() * 100;
    // No World city: the share of World requests goes to fights and Balls
    if (this.noWorld && r >= 42 && r < 80) r = 20 + Math.random() * 22;
    if (r < 14) await this.call('player/state', 'GET', '/api/player/state');
    else if (r < 20) await this.call('collection', 'GET', '/api/collection');
    else if (r < 26)
      await this.call('gacha/open', 'POST', '/api/gacha/open', {
        ball: 'poke',
        count: 1 + Math.floor(Math.random() * 3),
        idempotencyKey: key(),
      });
    else if (r < 38)
      await this.call('pve/grass', 'POST', '/api/pve/grass', { zoneId: 'route-1', idempotencyKey: key() });
    else if (r < 42) await this.call('pve/tower', 'POST', '/api/pve/tower', { idempotencyKey: key() });
    else if (r < 56) await this.world();
    else if (r < 70) await this.area();
    else if (r < 80) await this.march();
    else if (r < 85) await this.call('leaderboard', 'GET', '/api/leaderboards/power');
    else if (r < 97) await this.call('world/reports', 'GET', '/api/world/reports');
    else await this.chat();
  }
}

// ---- run
const mem = async () => {
  if (!PID) return null;
  try {
    const [cpu, rss] = execFileSync('ps', ['-o', '%cpu=,rss=', '-p', PID], { encoding: 'utf8' })
      .trim()
      .split(/\s+/)
      .map(Number);
    return { cpu: cpu!, rssMb: rss! / 1024 };
  } catch {
    return null;
  }
};

console.log(`Preparing ${USERS} players on ${URL_} …`);
const players = Array.from({ length: USERS }, (_, i) => new Player(i + 1, setup));
const batch = async <T>(items: T[], size: number, f: (x: T) => Promise<void>) => {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(f));
};
const t0 = performance.now();
await batch(players, 10, (p) => p.onboard());
// What the game would have given them by now: every gym beaten (the World opens), money, Balls
await sql`insert into pve_progress (user_id, gym_badges) select id, 112 from users where pseudo like 'Load%' on conflict (user_id) do update set gym_badges = 112`;
await sql`update wallets set pokedollars = 500000, baies = 20000 where user_id in (select id from users where pseudo like 'Load%')`;
await sql`insert into balls_inventory (user_id, ball_type, quantity) select id, 'poke', 5000 from users where pseudo like 'Load%' on conflict (user_id, ball_type) do update set quantity = 5000`;
await batch(players, 10, (p) => p.equip());
console.log(`Ready in ${((performance.now() - t0) / 1000).toFixed(1)} s. Running for ${SECONDS} s …`);
await Promise.all(players.map((p) => p.connect()));

players.forEach((p) => (p.into = stats));
const stop = Date.now() + SECONDS * 1000;
const samples: { cpu: number; rssMb: number }[] = [];
const sampler = setInterval(async () => {
  const m = await mem();
  if (m) samples.push(m);
}, 3000);
const start = performance.now();
await Promise.all(
  players.map(async (p) => {
    await sleep(rnd(0, 2000));
    while (Date.now() < stop) {
      await p.step();
      await sleep(rnd(THINK[0]!, THINK[1]!));
    }
  }),
);
clearInterval(sampler);
const secs = (performance.now() - start) / 1000;
players.forEach((p) => p.socket?.close());

console.log(`\n=== ${USERS} players, ${secs.toFixed(0)} s ===`);
table(stats, secs);
const all = [...stats.values()];
const total = all.reduce((n, s) => n + s.ms.length, 0);
const errs = all.reduce((n, s) => n + s.server + s.net, 0);
console.log(
  `\nTotal: ${total} requests (${(total / secs).toFixed(1)}/s), ${errs} server or network errors (${((errs / Math.max(1, total)) * 100).toFixed(2)} %)`,
);
console.log('Setup (not counted above):');
table(setup, (performance.now() - t0) / 1000);
if (samples.length)
  console.log(
    `\nServer: CPU avg ${(samples.reduce((a, s) => a + s.cpu, 0) / samples.length).toFixed(0)} %, max ${Math.max(...samples.map((s) => s.cpu)).toFixed(0)} %, memory ${samples[samples.length - 1]!.rssMb.toFixed(0)} MB`,
  );
await sql.end();
process.exit(0);
