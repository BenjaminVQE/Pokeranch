import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, sql } from '../src/db/client';
import { adminLog, ballsInventory, pokemonInstances, users, wallets } from '../src/db/schema';
import { buildApp } from '../src/app';
import { redis } from '../src/lib/redis';

let app: Awaited<ReturnType<typeof buildApp>>;
const ip = () => `10.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const call = (method: 'GET' | 'POST' | 'DELETE', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { cookie }, remoteAddress: ip() });
const login = async (name: string) => {
  const r = await app.inject({
    method: 'POST',
    url: '/api/auth/dev-login',
    payload: { name },
    remoteAddress: ip(),
  });
  const c = r.cookies.find((x) => x.name === 'sid')!;
  return { cookie: `sid=${c.value}`, res: r };
};
const meOf = async (cookie: string) => (await call('GET', '/api/auth/me', cookie)).json().user;

let admin: string;
beforeAll(async () => {
  app = await buildApp();
  admin = (await login('AdminTest')).cookie;
});
afterAll(async () => {
  await app.close();
  await sql.end();
  redis.disconnect();
});

describe('admin access', () => {
  it('only the listed account is an admin, and everyone else gets "not found"', async () => {
    expect((await meOf(admin)).isAdmin).toBe(true);
    const { cookie } = await login(`Joueur${randomUUID().slice(0, 5)}`);
    expect((await meOf(cookie)).isAdmin).toBe(false);
    expect((await call('GET', '/api/admin/players', cookie)).statusCode).toBe(404);
    expect((await call('GET', '/api/admin/codes', cookie)).statusCode).toBe(404);
    expect(
      (
        await call('POST', '/api/admin/codes', cookie, {
          label: 'x',
          rewards: { pokedollars: 5 },
          expiresInHours: 1,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await app.inject({ method: 'GET', url: '/api/admin/players', remoteAddress: ip() })).statusCode,
    ).toBe(401);
  });
});

describe('gift codes', () => {
  const redeem = (cookie: string, code: string) =>
    call('POST', '/api/codes/redeem', cookie, { code, idempotencyKey: randomUUID() });

  it('an admin creates a code, a player redeems it once and gets the rewards', async () => {
    const code = `TEST-${randomUUID().slice(0, 6).toUpperCase()}`;
    const made = await call('POST', '/api/admin/codes', admin, {
      code,
      label: 'Test',
      rewards: { pokedollars: 500, baies: 20, balls: { great: 3 } },
      expiresInHours: 24,
    });
    expect(made.statusCode).toBe(200);
    const p = await login(`Joueur${randomUUID().slice(0, 5)}`);
    const id = (await meOf(p.cookie)).id as string;
    const before = (await db.select().from(wallets).where(eq(wallets.userId, id)))[0]!;
    // Typed in any case, with spaces
    const ok = await redeem(p.cookie, ` ${code.toLowerCase()} `);
    expect(ok.statusCode).toBe(200);
    const after = (await db.select().from(wallets).where(eq(wallets.userId, id)))[0]!;
    expect(after.pokedollars - before.pokedollars).toBe(500);
    expect(after.baies - before.baies).toBe(20);
    const great = (await db.select().from(ballsInventory).where(eq(ballsInventory.userId, id))).find(
      (b) => b.ballType === 'great',
    )!;
    expect(great.quantity).toBeGreaterThanOrEqual(3);
    expect((await redeem(p.cookie, code)).statusCode).toBe(409); // once per player
    // Another player can use it too
    const q = await login(`Joueur${randomUUID().slice(0, 5)}`);
    expect((await redeem(q.cookie, code)).statusCode).toBe(200);
    const list = (await call('GET', '/api/admin/codes', admin))
      .json()
      .codes.find((c: { code: string }) => c.code === code);
    expect(list.uses).toBe(2);
  });

  it('an expired or switched-off code, and an unknown one, all say the same thing', async () => {
    const code = `OLD-${randomUUID().slice(0, 6).toUpperCase()}`;
    const made = (
      await call('POST', '/api/admin/codes', admin, {
        code,
        label: '',
        rewards: { baies: 5 },
        expiresInHours: 1,
      })
    ).json().code;
    const p = await login(`Joueur${randomUUID().slice(0, 5)}`);
    // Switched off
    await call('POST', `/api/admin/codes/${made.id}/active`, admin, { active: false });
    const off = await redeem(p.cookie, code);
    expect(off.statusCode).toBe(404);
    await call('POST', `/api/admin/codes/${made.id}/active`, admin, { active: true });
    // Expired
    const { giftCodes } = await import('../src/db/schema');
    await db
      .update(giftCodes)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(giftCodes.id, made.id));
    const expired = await redeem(p.cookie, code);
    const unknown = await redeem(p.cookie, 'PAS-UN-CODE');
    expect(expired.statusCode).toBe(404);
    expect(expired.json().error).toBe(off.json().error);
    expect(unknown.json().error).toBe(off.json().error);
  });

  it('a code without expiry never expires, a duplicate name is refused, empty rewards are refused', async () => {
    const code = `FOREVER-${randomUUID().slice(0, 5).toUpperCase()}`;
    expect(
      (await call('POST', '/api/admin/codes', admin, { code, rewards: { baies: 1 }, expiresInHours: null }))
        .statusCode,
    ).toBe(200);
    expect(
      (await call('POST', '/api/admin/codes', admin, { code, rewards: { baies: 1 }, expiresInHours: null }))
        .statusCode,
    ).toBe(409);
    expect(
      (await call('POST', '/api/admin/codes', admin, { rewards: {}, expiresInHours: 1 })).statusCode,
    ).toBe(400);
    const generated = (
      await call('POST', '/api/admin/codes', admin, { rewards: { baies: 1 }, expiresInHours: 1 })
    ).json().code;
    expect(generated.code).toMatch(/^PKR-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  });

  it('pauses a player who keeps guessing codes', async () => {
    const p = await login(`Joueur${randomUUID().slice(0, 5)}`);
    for (let i = 0; i < 15; i++) await redeem(p.cookie, `FAUX-${i}`);
    expect((await redeem(p.cookie, 'ENCORE-UN')).statusCode).toBe(429);
  });
});

describe('player moderation', () => {
  const newPlayer = async () => {
    const pseudo = `Cible${randomUUID().slice(0, 5)}`;
    const p = await login(pseudo);
    return { ...p, pseudo, id: (await meOf(p.cookie)).id as string };
  };

  it('finds players, gives money / Balls / Pokémon, takes some back, and logs it', async () => {
    const t = await newPlayer();
    const found = (await call('GET', `/api/admin/players?q=${t.pseudo.slice(0, 7)}`, admin)).json();
    expect(found.players.some((x: { id: string }) => x.id === t.id)).toBe(true);
    const before = (await call('GET', `/api/admin/players/${t.id}`, admin)).json();
    expect(
      (
        await call('POST', `/api/admin/players/${t.id}/grant`, admin, {
          pokedollars: 1000,
          baies: 50,
          balls: { master: 2 },
          note: 'compensation',
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await call('POST', `/api/admin/players/${t.id}/pokemon`, admin, {
          speciesId: 25,
          level: 30,
          stars: 3,
          shiny: true,
          count: 2,
        })
      ).statusCode,
    ).toBe(200);
    const after = (await call('GET', `/api/admin/players/${t.id}`, admin)).json();
    expect(after.pokedollars - before.pokedollars).toBe(1000);
    expect(after.baies - before.baies).toBe(50);
    expect(after.balls.master - before.balls.master).toBe(2);
    const pikas = after.pokemon.filter((m: { speciesId: number }) => m.speciesId === 25);
    expect(pikas).toHaveLength(2);
    expect(pikas[0]).toMatchObject({ level: 30, stars: 3, shiny: true });
    // Take some back, but never below zero
    expect(
      (await call('POST', `/api/admin/players/${t.id}/grant`, admin, { pokedollars: -400 })).statusCode,
    ).toBe(200);
    expect(
      (await call('POST', `/api/admin/players/${t.id}/grant`, admin, { pokedollars: -999_999 })).statusCode,
    ).toBe(400);
    expect(
      (await call('DELETE', `/api/admin/players/${t.id}/pokemon/${pikas[0].id}`, admin)).statusCode,
    ).toBe(200);
    expect(
      (await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, t.id))).filter(
        (m) => m.speciesId === 25,
      ),
    ).toHaveLength(1);
    expect(
      (await call('POST', `/api/admin/players/${t.id}/pokemon`, admin, { speciesId: 99999 })).statusCode,
    ).toBeGreaterThanOrEqual(400);
    const log = (await db.select().from(adminLog).where(eq(adminLog.targetUserId, t.id))).map(
      (l) => l.action,
    );
    expect(log).toEqual(expect.arrayContaining(['grant', 'give_pokemon', 'remove_pokemon']));
  });

  it('a suspended player is signed out and cannot come back until reinstated', async () => {
    const t = await newPlayer();
    expect(
      (await call('POST', `/api/admin/players/${t.id}/ban`, admin, { banned: true, note: 'triche' }))
        .statusCode,
    ).toBe(200);
    expect(await meOf(t.cookie)).toBeNull();
    const again = await app.inject({
      method: 'POST',
      url: '/api/auth/dev-login',
      payload: { name: t.pseudo },
      remoteAddress: ip(),
    });
    expect(again.statusCode).toBe(403);
    expect((await call('POST', `/api/admin/players/${t.id}/ban`, admin, { banned: false })).statusCode).toBe(
      200,
    );
    expect((await login(t.pseudo)).res.statusCode).toBe(200);
  });

  it('deletes a player for good, but never an admin or oneself', async () => {
    const t = await newPlayer();
    const me = (await meOf(admin)).id as string;
    expect((await call('DELETE', `/api/admin/players/${me}`, admin)).statusCode).toBe(400);
    expect((await call('DELETE', `/api/admin/players/${t.id}`, admin, { note: 'spam' })).statusCode).toBe(
      200,
    );
    expect(await db.select().from(users).where(eq(users.id, t.id))).toHaveLength(0);
    expect((await call('GET', `/api/admin/players/${t.id}`, admin)).statusCode).toBe(404);
    const trail = (await db.select().from(adminLog).where(eq(adminLog.targetUserId, t.id))).find(
      (l) => l.action === 'delete_player',
    );
    expect(trail?.targetPseudo).toBe(t.pseudo); // the log outlives the player
    const log = (await call('GET', '/api/admin/log', admin)).json().log;
    expect(log.length).toBeGreaterThan(0);
  });
});

describe('admin: search among a player’s Pokémon', () => {
  it('filters by name (accents ignored) or number, level and shiny, and sorts', async () => {
    const { cookie } = await login(`Cible${randomUUID().slice(0, 5)}`);
    const target = (await meOf(cookie)).id as string;
    // Pikachu (25) lv 5, Pikachu shiny lv 40, Élektek (125) lv 70, Mew (151) lv 100
    await db.insert(pokemonInstances).values([
      { userId: target, speciesId: 25, level: 5 },
      { userId: target, speciesId: 25, level: 40, isShiny: true },
      { userId: target, speciesId: 125, level: 70 },
      { userId: target, speciesId: 151, level: 100 },
    ]);
    const get = async (qs: string) =>
      (await call('GET', `/api/admin/players/${target}${qs}`, admin)).json() as {
        pokemon: { speciesId: number; level: number }[];
        pokemonTotal: number;
        pokemonMatching: number;
      };
    const all = await get('');
    expect(all.pokemonTotal).toBeGreaterThanOrEqual(4);
    expect((await get('?q=pikachu')).pokemon.map((m) => m.level).sort((a, b) => a - b)).toEqual([5, 40]);
    expect((await get('?q=25')).pokemonMatching).toBe(2);
    expect((await get('?q=elektek')).pokemon.map((m) => m.speciesId)).toEqual([125]); // « Élektek »
    expect((await get('?q=zzzz')).pokemonMatching).toBe(0);
    const high = await get('?q=pikachu&minLevel=30');
    expect(high.pokemon.map((m) => m.level)).toEqual([40]);
    expect(high.pokemonTotal).toBe(all.pokemonTotal); // the total does not depend on the search
    expect((await get('?q=pikachu&shiny=1')).pokemon.map((m) => m.level)).toEqual([40]);
    const byLevel = (await get('?sort=level')).pokemon.map((m) => m.level);
    expect(byLevel).toEqual([...byLevel].sort((a, b) => b - a));
  });
});

describe('admin: Hard badges', () => {
  it('sets the Hard Arena count apart from the normal one, and shows it', async () => {
    const { cookie } = await login(`Hard${randomUUID().slice(0, 5)}`);
    const target = (await meOf(cookie)).id as string;
    const set = (body: object) => call('POST', `/api/admin/players/${target}/badges`, admin, body);
    expect((await set({ badges: 20 })).statusCode).toBe(200);
    expect((await set({ badges: 7, hard: true })).statusCode).toBe(200);
    const d = (await call('GET', `/api/admin/players/${target}`, admin)).json();
    expect(d).toMatchObject({ gymBadges: 20, hardBadges: 7 });
    // not beyond the number of Arenas, and normal badges untouched by a Hard change
    await set({ badges: 500, hard: true }).then((r) => expect(r.statusCode).toBe(400));
    expect((await call('GET', `/api/admin/players/${target}`, admin)).json()).toMatchObject({
      gymBadges: 20,
    });
  });
});

describe('live settings: Nightmare Raid', () => {
  it('a first tier above 0 % is refused with a message that says why', async () => {
    const { NIGHTMARE_TUNING_DEFAULT: NT } = await import('@pokeranch/shared');
    const bad = { ...NT, tiers: NT.tiers.map((t, i) => (i === 0 ? { ...t, pct: 2 } : t)) };
    const r = await call('POST', '/api/admin/settings/nightmare', admin, bad);
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/premier palier doit commencer à 0/);
    expect((await call('POST', '/api/admin/settings/nightmare', admin, NT)).statusCode).toBe(200);
    expect((await call('POST', '/api/admin/settings/nightmare/reset', admin)).statusCode).toBe(200);
  });
});

describe('live settings: Tower money', () => {
  it('an admin changes the money beyond the first floors, players feel it at once, and others cannot', async () => {
    const { TOWER_TUNING_DEFAULT, towerPokedollarsOf } = await import('@pokeranch/shared');
    const { getTowerTuning } = await import('../src/lib/settings');
    // The default: unchanged below the limit, much better above
    expect(towerPokedollarsOf(100)).toBe(100 + 100 * 25);
    expect(towerPokedollarsOf(150)).toBeGreaterThan(towerPokedollarsOf(100) * 5);
    // …and it keeps climbing with the floors up to what the last Hard Arenas pay (~126 000 ₽ at floor 300)
    expect(towerPokedollarsOf(300)).toBeGreaterThan(towerPokedollarsOf(250));
    expect(towerPokedollarsOf(300)).toBeLessThan(140_000);
    const player = (await login('TowerPlayer')).cookie;
    expect((await call('GET', '/api/admin/settings/tower', player)).statusCode).toBe(404);
    expect(
      (await call('POST', '/api/admin/settings/tower', player, { from: 100, multiplier: 9, growth: 0 }))
        .statusCode,
    ).toBe(404);
    const set = await call('POST', '/api/admin/settings/tower', admin, {
      from: 100,
      multiplier: 10,
      growth: 0,
    });
    expect(set.statusCode).toBe(200);
    await new Promise((r) => setTimeout(r, 0));
    expect((await getTowerTuning()).multiplier).toBe(10);
    const state = (await call('GET', '/api/pve/state', player)).json();
    expect(state.towerTuning.multiplier).toBe(10);
    // The difficulty beyond floor 500 is tuned the same way: the next floor's enemies follow it
    const { towerFloor } = await import('@pokeranch/shared');
    expect(towerFloor(499).team[0]!.boost).toBeCloseTo(1 + 399 * 0.005);
    expect(towerFloor(600).team[0]!.boost).toBeGreaterThan(3.5 * 2.6);
    expect(towerFloor(600, { steepFrom: 500, steepGrowth: 0 }).team[0]!.boost).toBeCloseTo(3.5);
    const steep = await call('POST', '/api/admin/settings/tower', admin, {
      from: 100,
      multiplier: 10,
      growth: 0,
      steepFrom: 150,
      steepGrowth: 0.05,
    });
    expect(steep.statusCode).toBe(200);
    await new Promise((r) => setTimeout(r, 0));
    const next = (await call('GET', '/api/pve/state', player)).json().nextFloor;
    expect(next.team[0].boost).toBe(towerFloor(1, { steepFrom: 150, steepGrowth: 0.05 }).team[0]!.boost);
    // Invalid values are refused
    expect(
      (await call('POST', '/api/admin/settings/tower', admin, { from: 0, multiplier: 1, growth: 0 }))
        .statusCode,
    ).toBe(400);
    const reset = await call('POST', '/api/admin/settings/tower/reset', admin);
    expect(reset.json().tuning).toEqual(TOWER_TUNING_DEFAULT);
    expect((await getTowerTuning()).multiplier).toBe(TOWER_TUNING_DEFAULT.multiplier);
  });
});

describe('admin: giving regional and alternate forms', () => {
  it('a regional form has its own Pokédex entry, a Mega counts for its base species', async () => {
    const { REGIONAL_FORMS, FORMS } = await import('@pokeranch/shared');
    const { pokedexEntries } = await import('../src/db/schema');
    const t = await meOf((await login('FormTarget')).cookie);
    const regional = REGIONAL_FORMS.find((r) => r.regionalOf === 555 && r.region === 'galar')!;
    const mega = FORMS.find((f) => f.formOf === 6)!;
    for (const speciesId of [regional.id, mega.id]) {
      const r = await call('POST', `/api/admin/players/${t.id}/pokemon`, admin, { speciesId, level: 20 });
      expect(r.statusCode).toBe(200);
    }
    const dex = await db.select().from(pokedexEntries).where(eq(pokedexEntries.userId, t.id));
    const ids = dex.map((e) => e.speciesId);
    expect(ids).toContain(regional.id);
    expect(ids).toContain(6); // the Mega counts as Charizard
    expect(ids).not.toContain(mega.id);
  });

  it('shows the form items a player’s Pokémon wear (a Mega, not a regional form)', async () => {
    const { FORMS, REGIONAL_FORMS } = await import('@pokeranch/shared');
    const t = await meOf((await login('WornTarget')).cookie);
    const mega = FORMS.find((f) => f.formOf === 6)!;
    const regional = REGIONAL_FORMS[0]!;
    for (const speciesId of [6, mega.id, regional.id])
      await call('POST', `/api/admin/players/${t.id}/pokemon`, admin, { speciesId, level: 20 });
    const r = await call('GET', `/api/admin/players/${t.id}/worn-items`, admin);
    expect(r.statusCode).toBe(200);
    const worn = (r.json() as { worn: { speciesId: number; item: string; baseId: number }[] }).worn;
    expect(worn).toHaveLength(1);
    expect(worn[0]).toMatchObject({ speciesId: mega.id, baseId: 6 });
    expect(worn[0]!.item).toBeTruthy();
  });
});

describe('switching a mode off', () => {
  it('refuses what changes the game for players, keeps reading and the admins open, and comes back', async () => {
    const player = (await login('ModePlayer')).cookie;
    // a starter so that a fight is possible
    await call('POST', '/api/player/starter', player, { speciesId: 4 });
    const fight = () => call('POST', '/api/pve/tower', player, { idempotencyKey: randomUUID() });
    expect(
      (await call('POST', '/api/admin/settings/modes', player, { disabled: ['tower'] })).statusCode,
    ).toBe(404);
    const off = await call('POST', '/api/admin/settings/modes', admin, {
      disabled: ['tower', 'world', 'mine', 'guild'],
    });
    expect(off.statusCode).toBe(200);
    expect((await call('GET', '/api/modes', player)).json().disabled).toContain('tower');
    // fights, orders, digging and guild actions are refused with a clear message…
    const r = await fight();
    expect(r.statusCode).toBe(503);
    expect(r.json().error).toMatch(/maintenance/);
    expect((await call('POST', '/api/world/march', player, {})).statusCode).toBe(503);
    expect((await call('POST', '/api/mining/start', player, {})).statusCode).toBe(503);
    expect((await call('POST', '/api/guild/leave', player, {})).statusCode).toBe(503);
    // …the other modes are open, reading is allowed, and an admin can still play (to test the fix)
    expect((await call('GET', '/api/pve/state', player)).statusCode).toBe(200);
    expect(
      (await call('POST', '/api/pve/grass', player, { zoneId: 'route-1', idempotencyKey: randomUUID() }))
        .statusCode,
    ).toBe(200);
    expect(
      (await call('POST', '/api/pve/tower', admin, { idempotencyKey: randomUUID() })).statusCode,
    ).not.toBe(503);
    // back on
    await call('POST', '/api/admin/settings/modes', admin, { disabled: [] });
    expect((await call('GET', '/api/modes', player)).json().disabled).toEqual([]);
    expect((await fight()).statusCode).not.toBe(503);
    const log = (await db.select().from(adminLog)).map((l) => l.action);
    expect(log).toContain('mode_settings');
  });
});

describe('usage statistics', () => {
  it('counts the pages players open and the actions they do, leaves the admins out, and is for admins only', async () => {
    const { flushUsage } = await import('../src/lib/usage');
    const p1 = await login('StatsOne');
    const p2 = await login('StatsTwo');
    await call('POST', '/api/usage/view', p1.cookie, { tab: 'raid' });
    await call('POST', '/api/usage/view', p1.cookie, { tab: 'raid' });
    await call('POST', '/api/usage/view', p2.cookie, { tab: 'raid' });
    await call('POST', '/api/usage/view', p2.cookie, { tab: 'world' });
    // an unknown page is refused, an admin's page views are not counted
    expect((await call('POST', '/api/usage/view', p1.cookie, { tab: 'admin' })).statusCode).toBe(400);
    await call('POST', '/api/usage/view', admin, { tab: 'pokedex' });
    // an action that changes the game counts under its route
    await call('POST', '/api/player/starter', p1.cookie, { speciesId: 4 });
    await call('POST', '/api/pve/grass', p1.cookie, { zoneId: 'route-1', idempotencyKey: randomUUID() });
    await flushUsage();
    expect((await call('GET', '/api/admin/stats', p1.cookie)).statusCode).toBe(404);
    const r = await call('GET', '/api/admin/stats?days=7', admin);
    expect(r.statusCode).toBe(200);
    const s = r.json() as {
      activePeriod: number;
      features: { feature: string; users: number; hits: number }[];
    };
    const f = (name: string) => s.features.find((x) => x.feature === name);
    expect(f('view:raid')).toMatchObject({ users: expect.any(Number), hits: expect.any(Number) });
    expect(f('view:raid')!.users).toBeGreaterThanOrEqual(2);
    expect(f('view:raid')!.hits).toBeGreaterThanOrEqual(3);
    expect(f('view:world')!.users).toBeGreaterThanOrEqual(1);
    expect(f('act:pve/grass')!.users).toBeGreaterThanOrEqual(1);
    expect(f('act:player/starter')).toBeDefined();
    expect(s.activePeriod).toBeGreaterThanOrEqual(2);
  });
});

describe('the bag', () => {
  it('a player sees what they own, an admin sees it too and can give or take form items', async () => {
    const player = await login('BagPlayer');
    const me = await meOf(player.cookie);
    const bag0 = (await call('GET', '/api/bag', player.cookie)).json();
    expect(bag0).toMatchObject({ formItems: [], shinyCharm: false });
    expect(bag0.balls.poke).toBeGreaterThanOrEqual(0);
    // Only an admin can reach another player's bag
    expect((await call('GET', `/api/admin/players/${me.id}/bag`, player.cookie)).statusCode).toBe(404);
    expect(
      (
        await call('POST', `/api/admin/players/${me.id}/form-item`, admin, {
          item: 'flame-plate',
          quantity: 2,
        })
      ).statusCode,
    ).toBe(200);
    expect((await call('GET', '/api/bag', player.cookie)).json().formItems).toEqual([
      { slug: 'flame-plate', quantity: 2 },
    ]);
    expect((await call('GET', `/api/admin/players/${me.id}/bag`, admin)).json().formItems).toHaveLength(1);
    // Taking back more than they have is refused; an unknown item too
    expect(
      (
        await call('POST', `/api/admin/players/${me.id}/form-item`, admin, {
          item: 'flame-plate',
          quantity: -5,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (await call('POST', `/api/admin/players/${me.id}/form-item`, admin, { item: 'nope', quantity: 1 }))
        .statusCode,
    ).toBe(400);
    await call('POST', `/api/admin/players/${me.id}/form-item`, admin, { item: 'flame-plate', quantity: -2 });
    expect((await call('GET', '/api/bag', player.cookie)).json().formItems).toEqual([]);
  });
});

describe('usage statistics: Pokémon and talents', () => {
  it('counts the Pokémon that fight and the talent of their partner', async () => {
    const { flushUsage } = await import('../src/lib/usage');
    const { fightGrass, setTeam } = await import('../src/modules/pve/service');
    const { upsertUser } = await import('../src/modules/auth/service');
    const { talentOf } = await import('@pokeranch/shared');
    const { users } = await import('../src/db/schema');
    const uid = (await upsertUser(`test:${randomUUID()}`, 'Fighter', null)).id;
    const [mon] = await db
      .insert(pokemonInstances)
      .values({ userId: uid, speciesId: 150, level: 90, stars: 3 })
      .returning({ id: pokemonInstances.id });
    await db.update(users).set({ partnerInstanceId: mon!.id }).where(eq(users.id, uid));
    await setTeam(uid, [mon!.id]);
    await fightGrass(uid, 'route-1', randomUUID());
    await new Promise((r) => setTimeout(r, 300)); // (the count is made right after the fight, not waited for)
    await flushUsage();
    const s = (await call('GET', '/api/admin/stats?days=7', admin)).json() as {
      features: { feature: string; users: number }[];
    };
    expect(s.features.find((f) => f.feature === 'mon:150')!.users).toBeGreaterThanOrEqual(1);
    expect(s.features.some((f) => f.feature === `talent:${talentOf(150, 3).slug}`)).toBe(true);
  });
});

describe('live settings: Raid tiers and rewards', () => {
  it('an admin changes the tiers, the rewards follow at once, bad values are refused, and the defaults come back', async () => {
    const { RAID_TUNING_DEFAULT } = await import('@pokeranch/shared');
    const { getRaidTuning } = await import('../src/lib/settings');
    const { raidTier, rollRaidDrop } = await import('../src/modules/raid/service');
    const player = (await login('RaidTuner')).cookie;
    expect((await call('GET', '/api/admin/settings/raid', player)).statusCode).toBe(404);
    const base = RAID_TUNING_DEFAULT;
    const custom = {
      tiers: [
        { ...base.tiers[0]!, pct: 0 },
        { ...base.tiers[1]!, pct: 5, pokedollars: 123_456, balls: { master: 7 }, drop: 1 },
      ],
      attemptsPerDay: 5,
    };
    expect((await call('POST', '/api/admin/settings/raid', admin, custom)).statusCode).toBe(200);
    const t = await getRaidTuning();
    expect(t.tiers).toHaveLength(2);
    // The functions follow the values the admin set
    expect(raidTier(4, t.tiers)).toBe(0);
    expect(raidTier(6, t.tiers)).toBe(1);
    expect(rollRaidDrop(1, () => 0, t).item).not.toBeNull(); // drop chance 100 %
    // The player's Raid page shows them
    const state = (await call('GET', '/api/raid/state', player)).json();
    expect(state.tiers).toHaveLength(2);
    expect(state.tiers[1].pokedollars).toBe(123_456);
    expect(state.attemptsPerDay).toBe(5);
    // Refused: a first tier above 0 %, tiers that do not rise, crazy values
    const bad = (b: object) => call('POST', '/api/admin/settings/raid', admin, b);
    expect((await bad({ ...custom, tiers: [{ ...base.tiers[0]!, pct: 5 }] })).statusCode).toBe(400);
    expect(
      (await bad({ ...custom, tiers: [base.tiers[0]!, { ...base.tiers[1]!, pct: 0 }] })).statusCode,
    ).toBe(400);
    expect((await bad({ ...custom, attemptsPerDay: 0 })).statusCode).toBe(400);
    expect((await bad({ ...custom, tiers: [{ ...base.tiers[0]!, drop: 2 }] })).statusCode).toBe(400);
    const reset = await call('POST', '/api/admin/settings/raid/reset', admin);
    expect(reset.json().tuning).toEqual(JSON.parse(JSON.stringify(RAID_TUNING_DEFAULT)));
    expect((await getRaidTuning()).tiers).toHaveLength(RAID_TUNING_DEFAULT.tiers.length);
  });
});

describe('admin: connected players', () => {
  it('lists who is connected, and can show the connected or the others only', async () => {
    const p = await login('OnlineCheck');
    const me = await meOf(p.cookie);
    const all = (await call('GET', '/api/admin/players?q=OnlineCheck', admin)).json();
    expect(all.players.find((x: { id: string }) => x.id === me.id)).toMatchObject({ online: false });
    expect(typeof all.onlineCount).toBe('number');
    // Nobody has a live connection in the tests: « connected only » is empty, « not connected » has the player
    const on = (await call('GET', '/api/admin/players?q=OnlineCheck&status=on', admin)).json();
    expect(on.players).toHaveLength(0);
    const off = (await call('GET', '/api/admin/players?q=OnlineCheck&status=off', admin)).json();
    expect(off.players.some((x: { id: string }) => x.id === me.id)).toBe(true);
    expect((await call('GET', '/api/admin/players?status=nope', admin)).statusCode).toBe(400);
  });
});

describe('script detection and weekly caps', () => {
  it('flags a metronome that never opens a page, and leaves a calm human alone', async () => {
    const { trackPace, trackUsage, flushUsage } = await import('../src/lib/usage');
    const { suspects } = await import('../src/modules/admin/service');
    const { upsertUser } = await import('../src/modules/auth/service');
    const bot = (await upsertUser(`test:${randomUUID()}`, 'BotLike', null)).id;
    const human = (await upsertUser(`test:${randomUUID()}`, 'Calm', null)).id;
    const t0 = Date.now() - 420_000; // (minutes ago, so the test does not cross midnight)
    // 300 actions exactly one per 250 ms: fast, regular, no page opened
    for (let i = 0; i < 300; i++) await trackPace(bot, t0 + i * 250);
    // a human: irregular gaps of a few seconds, and a page opened
    let t = t0;
    for (let i = 0; i < 60; i++) {
      t += 2000 + ((i * 7919) % 5000);
      await trackPace(human, t);
    }
    trackUsage(human, 'view:grass');
    await flushUsage();
    const list = await suspects(1, 5000);
    const b = list.find((s) => s.userId === bot);
    expect(b).toBeDefined();
    expect(b!.flags.join(' ')).toMatch(/0,4 s/);
    expect(b!.flags.join(' ')).toMatch(/Aucune page/);
    expect(b!.score).toBeGreaterThanOrEqual(4);
    expect(list.find((s) => s.userId === human)?.score ?? 0).toBeLessThan(2);
  });

  it('caps the weekly points of the farmable sources', async () => {
    const { capWeeklyPoints } = await import('../src/modules/leaderboard/service');
    const { WEEKLY } = await import('@pokeranch/shared');
    const u = (await login('CapCheck')).cookie;
    const me = await meOf(u);
    const cap = WEEKLY.caps.grass;
    expect(await capWeeklyPoints(me.id, 'grass', cap - 10)).toBe(cap - 10);
    expect(await capWeeklyPoints(me.id, 'grass', 50)).toBe(10); // only what is left under the ceiling
    expect(await capWeeklyPoints(me.id, 'grass', 50)).toBe(0);
    expect(await capWeeklyPoints(me.id, 'pulls', 50)).toBe(50); // each source has its own ceiling
  });
});

describe('team swaps in the suspects', () => {
  it('flags someone who switches the team Pokémon again and again within seconds', async () => {
    const { trackSwap } = await import('../src/lib/usage');
    const { suspects } = await import('../src/modules/admin/service');
    const { upsertUser } = await import('../src/modules/auth/service');
    const id = (await upsertUser(`test:${randomUUID()}`, 'Swapper', null)).id;
    const t0 = Date.now() - 60_000;
    for (let i = 0; i < 40; i++) await trackSwap(id, t0 + i * 1000);
    const s = (await suspects(1, 5000)).find((x) => x.userId === id);
    expect(s?.swaps).toBe(40);
    expect(s?.swapsFast).toBe(39);
    expect(s?.flags.join(' ')).toMatch(/Change de Pokémon/);
  });
});

describe('user agents in the suspects', () => {
  it('records the browsers and flags a tool that is not one', async () => {
    const { trackAgent, trackPace } = await import('../src/lib/usage');
    const { suspects } = await import('../src/modules/admin/service');
    const { upsertUser } = await import('../src/modules/auth/service');
    const id = (await upsertUser(`test:${randomUUID()}`, 'Agent', null)).id;
    await trackPace(id);
    await trackAgent(id, 'python-requests/2.31');
    const s = (await suspects(1, 5000)).find((x) => x.userId === id);
    expect(s?.agents[0]?.ua).toBe('python-requests/2.31');
    expect(s?.flags.join(' ')).toMatch(/User-agent/);
    const ok = (await upsertUser(`test:${randomUUID()}`, 'Human', null)).id;
    await trackPace(ok);
    await trackAgent(ok, 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120');
    expect((await suspects(1, 5000)).find((x) => x.userId === ok)?.flags.join(' ') ?? '').not.toMatch(
      /User-agent/,
    );
  });
});

describe('partner stats', () => {
  it('counts the Pokémon players chose as their Partner', async () => {
    const { usageStats } = await import('../src/modules/admin/service');
    const { db } = await import('../src/db/client');
    const { pokemonInstances, users } = await import('../src/db/schema');
    const { upsertUser } = await import('../src/modules/auth/service');
    const { eq } = await import('drizzle-orm');
    const u = (await upsertUser(`test:${randomUUID()}`, 'Duo', null)).id;
    const [mon] = await db
      .insert(pokemonInstances)
      .values({ userId: u, speciesId: 151, level: 10 })
      .returning();
    await db.update(users).set({ partnerInstanceId: mon!.id }).where(eq(users.id, u));
    const s = await usageStats(1);
    expect(s.partners.find((p) => p.speciesId === 151)?.players).toBeGreaterThanOrEqual(1);
    expect(s.withPartner).toBeGreaterThanOrEqual(1);
  });
});

describe('admin: giving, awakening and finding a player’s Pokémon', () => {
  const newPlayer = async () => {
    const p = await login(`Cible${randomUUID().slice(0, 5)}`);
    return { cookie: p.cookie, id: (await meOf(p.cookie)).id as string };
  };
  const give = (id: string, body: object) =>
    call('POST', `/api/admin/players/${id}/pokemon`, admin, { level: 100, stars: 6, count: 1, ...body });
  const detail = async (id: string, query: string) =>
    (await call('GET', `/api/admin/players/${id}?${query}`, admin)).json();

  it('gives a Pokémon with an awakening rank', async () => {
    const t = await newPlayer();
    expect((await give(t.id, { speciesId: 150, awakening: 3 })).statusCode).toBe(200);
    const mon = (await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, t.id))).find(
      (m) => m.speciesId === 150,
    )!;
    expect(mon.awakening).toBe(3);
    expect((await give(t.id, { speciesId: 150, awakening: 9 })).statusCode).toBe(400);
  });

  it('sets the rank and the gauge of the selected Pokémon, and logs it', async () => {
    const t = await newPlayer();
    await give(t.id, { speciesId: 150, count: 2 });
    const ids = (await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, t.id))).map(
      (m) => m.id,
    );
    const { AWAKENING_TUNING_DEFAULT } = await import('@pokeranch/shared');
    const r = await call('POST', `/api/admin/players/${t.id}/pokemon/awakening`, admin, {
      instanceIds: ids,
      rank: 2,
      gauge: 'full',
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().updated).toBe(2);
    const rows = await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, t.id));
    for (const m of rows) {
      expect(m.awakening).toBe(2);
      expect(m.xp).toBe(AWAKENING_TUNING_DEFAULT.xp[2]); // the gauge of the next rank, full
    }
    await call('POST', `/api/admin/players/${t.id}/pokemon/awakening`, admin, {
      instanceIds: ids,
      rank: 5,
      gauge: 'full',
    });
    for (const m of await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, t.id))) {
      expect(m.awakening).toBe(5);
      expect(m.xp).toBe(0); // nothing to fill at the last rank
    }
    expect(
      (
        await call('POST', `/api/admin/players/${t.id}/pokemon/awakening`, admin, {
          instanceIds: ids,
          rank: 6,
        })
      ).statusCode,
    ).toBe(400);
    // another player's Pokémon cannot be reached through this player
    const other = await newPlayer();
    expect(
      (
        await call('POST', `/api/admin/players/${other.id}/pokemon/awakening`, admin, {
          instanceIds: ids,
          rank: 1,
        })
      ).statusCode,
    ).toBe(404);
  });

  it('finds Pokémon by name (forms too), type, rarity, stars and awakening, and pages the list', async () => {
    const { FORMS } = await import('@pokeranch/shared');
    const mega = FORMS.find((f) => f.name === 'Méga-Rayquaza')!;
    const t = await newPlayer();
    await give(t.id, { speciesId: 384, stars: 3 }); // Rayquaza
    await give(t.id, { speciesId: mega.id, stars: 6, awakening: 4 }); // its Mega form
    await give(t.id, { speciesId: 25, stars: 1, level: 10, count: 30 }); // Pikachu ×30
    // a name finds the form too (accents and case ignored)
    const byName = await detail(t.id, 'q=rayquaza');
    expect(byName.pokemonMatching).toBe(2);
    expect(byName.pokemon.map((m: { speciesId: number }) => m.speciesId).sort()).toEqual(
      [384, mega.id].sort(),
    );
    expect((await detail(t.id, 'q=mega-ray')).pokemonMatching).toBe(1);
    expect((await detail(t.id, `q=${mega.id}`)).pokemonMatching).toBe(1); // by number
    // type, rarity, stars, awakening
    expect((await detail(t.id, 'type=electric')).pokemonMatching).toBe(30);
    expect((await detail(t.id, 'rarity=legendary')).pokemonMatching).toBeGreaterThanOrEqual(1);
    expect((await detail(t.id, 'stars=3')).pokemonMatching).toBe(1);
    const awakened = await detail(t.id, 'awakened=1');
    expect(awakened.pokemonMatching).toBe(1);
    expect(awakened.pokemon[0].awakening).toBe(4);
    // sorted by awakening: the awakened one first
    expect((await detail(t.id, 'sort=awakening')).pokemon[0].speciesId).toBe(mega.id);
    // paging: 32 Pokémon, 20 at first (the minimum), then everything
    const first = await detail(t.id, 'limit=20');
    expect(first.pokemon).toHaveLength(20);
    expect(first.pokemonMatching).toBe(32);
    expect((await detail(t.id, 'limit=60')).pokemon).toHaveLength(32);
    // a wrong value of a filter is refused
    expect((await call('GET', `/api/admin/players/${t.id}?type=nope`, admin)).statusCode).toBe(400);
  });
});

describe('admin: awakening settings', () => {
  const body = (over: object = {}) => ({
    xp: [10_000_000, 20_000_000, 40_000_000, 70_000_000, 120_000_000],
    baies: [47_000, 80_000, 195_000, 240_000, 320_000],
    bonusPerRank: 0.32,
    minStars: 6,
    ...over,
  });
  it('accepts gauges of tens of millions of XP (up to a billion) and refuses the absurd', async () => {
    try {
      const ok = await call('POST', '/api/admin/settings/awakening', admin, body());
      expect(ok.statusCode).toBe(200);
      expect(ok.json().tuning.xp[4]).toBe(120_000_000);
      const tooMuch = await call(
        'POST',
        '/api/admin/settings/awakening',
        admin,
        body({ xp: [1, 2, 3, 4, 2_000_000_000] }),
      );
      expect(tooMuch.statusCode).toBe(400);
      const tooManyBaies = await call(
        'POST',
        '/api/admin/settings/awakening',
        admin,
        body({ baies: [1, 2, 3, 4, 200_000_000] }),
      );
      expect(tooManyBaies.statusCode).toBe(400);
    } finally {
      await call('POST', '/api/admin/settings/awakening/reset', admin, {});
    }
  });
});

describe('admin: Tower floor of a player', () => {
  it('sets the last floor beaten (so the next fight is the following one), within limits, and logs it', async () => {
    const p = await login(`Tour${randomUUID().slice(0, 5)}`);
    const id = (await meOf(p.cookie)).id as string;
    expect((await call('GET', `/api/admin/players/${id}`, admin)).json().towerFloor).toBe(0);
    expect((await call('GET', `/api/admin/players/${id}`, admin)).json().arenaTokens).toBe(0);
    // Arena tokens are given and taken back like the rest, never below zero
    expect((await call('POST', `/api/admin/players/${id}/grant`, admin, { tokens: 25 })).statusCode).toBe(
      200,
    );
    expect((await call('GET', `/api/admin/players/${id}`, admin)).json().arenaTokens).toBe(25);
    expect((await call('POST', `/api/admin/players/${id}/grant`, admin, { tokens: -30 })).statusCode).toBe(
      400,
    );
    expect((await call('POST', `/api/admin/players/${id}/grant`, admin, { tokens: -25 })).statusCode).toBe(
      200,
    );
    expect((await call('GET', `/api/admin/players/${id}`, admin)).json().arenaTokens).toBe(0);
    const ok = await call('POST', `/api/admin/players/${id}/tower`, admin, { floor: 120 });
    expect(ok.statusCode).toBe(200);
    expect((await call('GET', `/api/admin/players/${id}`, admin)).json().towerFloor).toBe(120);
    // the player's own Tower state follows: the next floor is the 121st
    const pve = (await call('GET', '/api/pve/state', p.cookie)).json();
    expect(pve.towerMaxFloor).toBe(120);
    expect(pve.nextFloor.floor).toBe(121);
    // back to the start, and refused beyond the limit or below zero
    expect((await call('POST', `/api/admin/players/${id}/tower`, admin, { floor: 0 })).statusCode).toBe(200);
    expect((await call('POST', `/api/admin/players/${id}/tower`, admin, { floor: 5000 })).statusCode).toBe(
      400,
    );
    expect((await call('POST', `/api/admin/players/${id}/tower`, admin, { floor: -1 })).statusCode).toBe(400);
    // a simple player cannot do it
    expect((await call('POST', `/api/admin/players/${id}/tower`, p.cookie, { floor: 50 })).statusCode).toBe(
      404,
    );
  });
});
