import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { GUILD, buildingSeconds, cityUpgrade } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { cities, guildMembers, guilds, wallets } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import { setIo } from '../src/modules/chat/service';
import {
  answerInvite,
  createGuild,
  donate,
  getGuildState,
  gift,
  guildBonus,
  help,
  invite,
  kick,
  leave,
  requestJoin,
  respondRequest,
  setRole,
} from '../src/modules/guild/service';
import { buildBuilding, getWorldState, upgradeCity } from '../src/modules/world/service';

const key = () => randomUUID();
const newUser = async (pokedollars = 100_000, baies = 5000) => {
  const id = (await upsertUser(`test:${randomUUID()}`, 'Red', null)).id;
  await db.update(wallets).set({ pokedollars, baies }).where(eq(wallets.userId, id));
  return id;
};
const wallet = async (u: string) => (await db.select().from(wallets).where(eq(wallets.userId, u)))[0]!;
let n = 0;
const makeGuild = async (leader: string) => {
  n++;
  const tag = `T${Date.now().toString(36).slice(-2)}${n % 10}`.toUpperCase();
  const r = await createGuild(
    leader,
    { name: `Guilde ${randomUUID().slice(0, 8)}`, tag: tag.slice(0, 4), description: '' },
    key(),
  );
  return r.guildId;
};
/** Puts a player straight into a guild (setup shortcut) */
const addMember = async (guildId: string, userId: string, role = 'member') =>
  db.insert(guildMembers).values({ userId, guildId, role });
const roleOf = async (u: string) =>
  (await db.select().from(guildMembers).where(eq(guildMembers.userId, u)))[0]?.role;

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('Guilds: creation and membership', () => {
  it('creating a guild costs money and makes you the leader', async () => {
    const u = await newUser();
    const before = (await wallet(u)).pokedollars;
    await makeGuild(u);
    expect((await wallet(u)).pokedollars).toBe(before - GUILD.createCost);
    expect(await roleOf(u)).toBe('leader');
    const s = await getGuildState(u);
    expect(s.guild?.role).toBe('leader');
    expect(s.guild?.hall.level).toBe(1);
  });

  it('names and tags are unique whatever the case; one guild per player; money is needed', async () => {
    const a = await newUser();
    const b = await newUser();
    const poor = await newUser(10);
    const data = { name: `Dojo ${randomUUID().slice(0, 6)}`, tag: 'DJ1', description: '' };
    await createGuild(a, data, key()).catch(() => undefined);
    await expect(
      createGuild(b, { ...data, name: data.name.toUpperCase(), tag: 'ZZ9' }, key()),
    ).rejects.toThrow(/déjà pris/);
    const first = await newUser();
    await makeGuild(first);
    await expect(makeGuild(first)).rejects.toThrow(/Quitte/);
    await expect(
      createGuild(poor, { name: `Pauvre ${randomUUID().slice(0, 6)}`, tag: 'PV', description: '' }, key()),
    ).rejects.toThrow(/Pokédollars/);
  });

  it('request → an officer accepts → member', async () => {
    const leader = await newUser();
    const g = await makeGuild(leader);
    const p = await newUser();
    expect((await requestJoin(p, g)).joined).toBe(false);
    expect((await getGuildState(leader)).guild!.requests.map((r) => r.userId)).toContain(p);
    expect((await respondRequest(leader, p, true)).joined).toBe(true);
    expect(await roleOf(p)).toBe('member');
    // The request is gone
    expect((await getGuildState(leader)).guild!.requests).toHaveLength(0);
  });

  it('an invitation is accepted by the player; invite + earlier request joins at once', async () => {
    const leader = await newUser();
    const g = await makeGuild(leader);
    const p = await newUser();
    expect((await invite(leader, p)).joined).toBe(false);
    expect((await getGuildState(p)).invites.map((i) => i.guildId)).toEqual([g]);
    expect((await answerInvite(p, g, true)).joined).toBe(true);
    const q = await newUser();
    await requestJoin(q, g);
    expect((await invite(leader, q)).joined).toBe(true);
    const r = await newUser();
    await invite(leader, r);
    expect((await requestJoin(r, g)).joined).toBe(true);
  });

  it('a refused request or invitation changes nothing', async () => {
    const leader = await newUser();
    const g = await makeGuild(leader);
    const p = await newUser();
    await requestJoin(p, g);
    await respondRequest(leader, p, false);
    expect(await roleOf(p)).toBeUndefined();
    const q = await newUser();
    await invite(leader, q);
    await answerInvite(q, g, false);
    expect(await roleOf(q)).toBeUndefined();
    expect((await getGuildState(q)).invites).toHaveLength(0);
  });

  it('a full guild refuses new members (even under concurrent joins)', async () => {
    const leader = await newUser();
    const g = await makeGuild(leader);
    const max = GUILD.maxMembersByHall[0]!;
    for (let i = 1; i < max - 1; i++) await addMember(g, await newUser());
    // One seat left, three players want it
    const ps = await Promise.all([newUser(), newUser(), newUser()]);
    await Promise.all(ps.map((p) => invite(leader, p)));
    const results = await Promise.allSettled(ps.map((p) => answerInvite(p, g, true)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const members = await db.select().from(guildMembers).where(eq(guildMembers.guildId, g));
    expect(members).toHaveLength(max);
  });

  it('ranks: members cannot manage; officers cannot touch equals; the leader hands over the guild', async () => {
    const leader = await newUser();
    const g = await makeGuild(leader);
    const off = await newUser();
    const off2 = await newUser();
    const mem = await newUser();
    const outsider = await newUser();
    await addMember(g, off, 'officer');
    await addMember(g, off2, 'officer');
    await addMember(g, mem);
    await expect(invite(mem, outsider)).rejects.toThrow(/officiers/);
    await expect(kick(mem, off)).rejects.toThrow(/officiers/);
    await expect(kick(off, off2)).rejects.toThrow(/rang/);
    await expect(kick(off, leader)).rejects.toThrow(/rang/);
    await kick(off, mem);
    expect(await roleOf(mem)).toBeUndefined();
    await expect(setRole(off, off2, 'member')).rejects.toThrow(/chef/);
    await setRole(leader, off, 'leader');
    expect(await roleOf(off)).toBe('leader');
    expect(await roleOf(leader)).toBe('officer');
  });

  it('when the leader leaves, an officer takes over; the last one out closes the guild', async () => {
    const leader = await newUser();
    const g = await makeGuild(leader);
    const off = await newUser();
    const mem = await newUser();
    await addMember(g, mem);
    await addMember(g, off, 'officer');
    expect((await leave(leader)).disbanded).toBe(false);
    expect(await roleOf(off)).toBe('leader');
    await leave(mem);
    expect((await leave(off)).disbanded).toBe(true);
    expect(await db.select().from(guilds).where(eq(guilds.id, g))).toHaveLength(0);
  });
});

describe('Guilds: hall, gifts, help, Ranch bonus', () => {
  it('donations are clipped to what is missing and the hall levels up when both are full', async () => {
    const leader = await newUser(1_000_000, 100_000);
    const g = await makeGuild(leader);
    const cost = GUILD.hallUpgradeCost[0]!;
    const before = await wallet(leader);
    const first = await donate(leader, cost.pokedollars + 5000, 10, key());
    expect(first.donated.pokedollars).toBe(cost.pokedollars); // not a ₽ more than needed
    expect(first.levelUp).toBe(false);
    expect((await wallet(leader)).pokedollars).toBe(before.pokedollars - cost.pokedollars);
    await expect(donate(leader, 100, 0, key())).rejects.toThrow(/complet/);
    const last = await donate(leader, 0, cost.baies, key());
    expect(last.levelUp).toBe(true);
    const [row] = await db.select().from(guilds).where(eq(guilds.id, g));
    expect(row!.hallLevel).toBe(2);
    expect(row!.hallPokedollars).toBe(0);
    const me = (await db.select().from(guildMembers).where(eq(guildMembers.userId, leader)))[0]!;
    expect(me.donatedPokedollars).toBe(cost.pokedollars);
    expect(me.donatedBaies).toBe(cost.baies);
  });

  it('a donation is idempotent and needs a guild', async () => {
    const leader = await newUser();
    await makeGuild(leader);
    const k = key();
    await donate(leader, 100, 0, k);
    await donate(leader, 100, 0, k);
    const [m] = await db.select().from(guildMembers).where(eq(guildMembers.userId, leader));
    expect(m!.donatedPokedollars).toBe(100);
    await expect(donate(await newUser(), 100, 0, key())).rejects.toThrow(/aucune guilde/);
  });

  it('gifts move money between guildmates, within the daily limit', async () => {
    const leader = await newUser(50_000, 1000);
    const g = await makeGuild(leader);
    const friend = await newUser(0, 0);
    await addMember(g, friend);
    const stranger = await newUser();
    await expect(gift(leader, stranger, 100, 0, key())).rejects.toThrow(/pas dans ta guilde/);
    const before = (await wallet(leader)).pokedollars;
    await gift(leader, friend, 1500, 50, key());
    expect((await wallet(friend)).pokedollars).toBe(1500);
    expect((await wallet(friend)).baies).toBe(50);
    expect((await wallet(leader)).pokedollars).toBe(before - 1500);
    await expect(gift(leader, friend, 600, 0, key())).rejects.toThrow(/Limite quotidienne/);
    await gift(leader, friend, 500, 0, key()); // exactly the rest of the limit
    await expect(gift(leader, friend, 1, 0, key())).rejects.toThrow(/Limite/);
    const s = await getGuildState(leader);
    expect(s.guild!.gifts.sent.pokedollars).toBe(2000);
  });

  it('two players gifting each other at the same time never deadlock or lose money', async () => {
    const leader = await newUser(10_000, 100);
    const g = await makeGuild(leader);
    const friend = await newUser(10_000, 100);
    await addMember(g, friend);
    const total = (await wallet(leader)).pokedollars + (await wallet(friend)).pokedollars;
    await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        i % 2 ? gift(leader, friend, 100, 0, key()) : gift(friend, leader, 100, 0, key()),
      ),
    );
    expect((await wallet(leader)).pokedollars + (await wallet(friend)).pokedollars).toBe(total);
  });

  it('helping a city upgrade cuts its time once per helper, up to the limit', async () => {
    const owner = await newUser(1_000_000);
    const g = await makeGuild(owner);
    const helpers = await Promise.all(Array.from({ length: 5 }, () => newUser()));
    for (const h of helpers) await addMember(g, h);
    const started = await upgradeCity(owner, key());
    const total = cityUpgrade(2).seconds;
    expect(started.city.upgrade!.totalSeconds).toBe(total);
    const cut = Math.max(GUILD.helpMinSeconds, Math.round(total * GUILD.helpShare));
    const r1 = await help(helpers[0]!, owner, key());
    expect(r1.removedSeconds).toBeGreaterThanOrEqual(cut - 1);
    await expect(help(helpers[0]!, owner, key())).rejects.toThrow(/déjà aidé/);
    await expect(help(owner, owner, key())).rejects.toThrow(/toi-même/);
    await help(helpers[1]!, owner, key());
    await help(helpers[2]!, owner, key());
    await expect(help(helpers[3]!, owner, key())).rejects.toThrow(/toute l’aide/);
    // The owner sees the shorter wait and the guild sees the count
    const after = (await getWorldState(owner)).city.upgrade!;
    expect(after.secondsLeft).toBeLessThan(total - cut * 2);
    const c = (await getGuildState(owner)).guild!.constructions.find((x) => x.ownerId === owner)!;
    expect(c.helps).toBe(3);
    expect(c.mine).toBe(true);
    expect(c.target).toBe(2);
  });

  it('the help limit also follows the number of members: a small guild cannot rush every site', async () => {
    const { maxHelps } = await import('../src/modules/guild/service');
    expect(maxHelps(1, 2)).toBe(1);
    expect(maxHelps(1, 3)).toBe(1);
    expect(maxHelps(1, 5)).toBe(2);
    expect(maxHelps(1, 20)).toBe(GUILD.maxHelpsByHall[0]); // the hall's ceiling
    const owner = await newUser(1_000_000);
    const g = await makeGuild(owner);
    const mates = await Promise.all(Array.from({ length: 2 }, () => newUser()));
    for (const m of mates) await addMember(g, m);
    await upgradeCity(owner, key());
    await help(mates[0]!, owner, key());
    await expect(help(mates[1]!, owner, key())).rejects.toThrow(/toute l’aide/);
  });

  it('guildmates can also help a building under construction', async () => {
    const owner = await newUser(100_000);
    const g = await makeGuild(owner);
    const mate = await newUser();
    await addMember(g, mate);
    const st = await getWorldState(owner);
    // A free 2x2 spot next to the town hall
    const cx = 4;
    const cy = 12;
    const s1 = await buildBuilding(owner, 'storage', cx, cy, key());
    const fresh = s1.buildings.find((b) => b.level === 0)!;
    const total = buildingSeconds('storage', 1);
    const r = await help(mate, fresh.id, key());
    expect(r.removedSeconds).toBeGreaterThanOrEqual(Math.min(total, GUILD.helpMinSeconds) - 1);
    await expect(help(mate, fresh.id, key())).rejects.toThrow(/déjà aidé/);
    const listed = (await getGuildState(mate)).guild!.constructions.find((c) => c.workId === fresh.id)!;
    expect(listed.kind).toBe('building');
    expect(listed.label).toBe('Entrepôt');
    expect(listed.helps).toBe(1);
    expect(st.buildings.length).toBeGreaterThan(0);
  });

  it('you can only help your own guild, and only an upgrade in progress', async () => {
    const owner = await newUser(1_000_000);
    const g = await makeGuild(owner);
    const mate = await newUser();
    await addMember(g, mate);
    const other = await newUser();
    await makeGuild(other);
    await expect(help(mate, owner, key())).rejects.toThrow(/Chantier introuvable|Aucun chantier/);
    await upgradeCity(owner, key());
    await expect(help(other, owner, key())).rejects.toThrow(/pas de ta guilde/);
    await expect(help(await newUser(), owner, key())).rejects.toThrow(/aucune guilde/);
    // Finished
    await db
      .update(cities)
      .set({ upgradeEndsAt: new Date(Date.now() - 1000) })
      .where(eq(cities.userId, owner));
    await expect(help(mate, owner, key())).rejects.toThrow(/Aucun chantier/);
  });

  it('a helped upgrade can finish: the time never goes below zero', async () => {
    const owner = await newUser(1_000_000);
    const g = await makeGuild(owner);
    const mate = await newUser();
    await addMember(g, mate);
    await upgradeCity(owner, key());
    await db
      .update(cities)
      .set({ upgradeEndsAt: new Date(Date.now() + 3000) })
      .where(eq(cities.userId, owner));
    const r = await help(mate, owner, key());
    expect(r.secondsLeft).toBeLessThanOrEqual(1);
    await new Promise((res) => setTimeout(res, 1200));
    expect((await getWorldState(owner)).city.level).toBe(2);
  });

  it('the guild hall bonus grows with the hall level', async () => {
    const leader = await newUser();
    const g = await makeGuild(leader);
    expect(await guildBonus(db, leader)).toBe(GUILD.bonusByHall[0]);
    await db.update(guilds).set({ hallLevel: 3 }).where(eq(guilds.id, g));
    expect(await guildBonus(db, leader)).toBe(GUILD.bonusByHall[2]);
    expect(await guildBonus(db, await newUser())).toBe(0);
  });
});

describe('Guilds: notices', () => {
  it('a gift tells the receiver, a donation the others, a level of the hall everybody — once', async () => {
    const sent: { room: string; event: string; payload: { kind: string; title: string; text?: string } }[] =
      [];
    setIo({
      to: (room: string) => ({
        emit: (event: string, payload: never) => sent.push({ room, event, payload }),
      }),
    } as never);
    try {
      const leader = await newUser(1_000_000, 100_000);
      const g = await makeGuild(leader);
      const friend = await newUser(0, 0);
      await addMember(g, friend);
      const k = key();
      await gift(leader, friend, 1500, 50, k);
      await gift(leader, friend, 1500, 50, k); // replayed: nothing more is sent
      const gifts = sent.filter((m) => m.payload.kind === 'gift');
      expect(gifts).toHaveLength(1);
      expect(gifts[0]!.room).toBe(`user:${friend}`);
      expect(gifts[0]!.event).toBe('guild:notice');
      expect(gifts[0]!.payload.text).toContain('1\u202f500');
      sent.length = 0;
      await donate(leader, 5000, 0, key());
      // the donor is not told about their own donation; the other member is
      expect(sent.filter((m) => m.payload.kind === 'donation').map((m) => m.room)).toEqual([
        `user:${friend}`,
      ]);
      sent.length = 0;
      const cost = GUILD.hallUpgradeCost[0]!;
      await donate(leader, cost.pokedollars, cost.baies, key());
      expect(
        sent
          .filter((m) => m.payload.kind === 'hall')
          .map((m) => m.room)
          .sort(),
      ).toEqual([`user:${leader}`, `user:${friend}`].sort());
    } finally {
      setIo(null as never);
    }
  });
});
