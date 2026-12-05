import { randomUUID } from 'node:crypto';
import { desc, eq, and, inArray, sql } from 'drizzle-orm';
import {
  FORM_ITEMS,
  RAID,
  crystalDifficulty,
  crystalReward,
  RAID_TUNING_DEFAULT,
  nightmareBeastOf,
  nightmareTierScale,
  type NightmareTuning,
  raidTierOf,
  scaledPct,
  raidTierScale,
  tiersFor,
  type RaidTier,
  type RaidTuning,
  simulateRaid,
  type BattleMon,
  type RaidResult,
} from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import { cities, pokemonInstances, raidProgress, users, type RaidPartyMember } from '../../db/schema';
import { addBaies, addBalls, addFormItem, addPokedollars, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { gameEvents } from '../../lib/events';
import { redis } from '../../lib/redis';
import { cryptoRandom } from '../../lib/rng';
import { getNightmareTuning, getRaidTuning } from '../../lib/settings';
import { trackFight } from '../../lib/usage';
import { isAdminCached } from '../admin/access';
import { parisDay } from '../mining/service';
import { activeCrystals, crystalDoneKey, getCrystal, monsAtCrystal } from './crystals';

// ---- The boss and the rewards -----------------------------------------------------------------------------------------

/** The Ultra-Chimère of a given Paris day: one after the other */
export function raidBeastOf(day: string): number {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  return RAID.beasts[((n % RAID.beasts.length) + RAID.beasts.length) % RAID.beasts.length]!;
}

export const raidBoss = (day: string): BattleMon => ({
  speciesId: raidBeastOf(day),
  level: RAID.boss.level,
  stars: RAID.boss.stars,
  boost: RAID.boss.boost,
});

/** The Nightmare Raid's boss of a given Paris day (a Legendary, much sturdier) */
export const nightmareBoss = (day: string, t: Pick<NightmareTuning, 'boost'>): BattleMon => ({
  speciesId: nightmareBeastOf(day),
  level: RAID.boss.level,
  stars: RAID.boss.stars,
  boost: t.boost,
});

// The Nightmare Raid keeps its daily counters in Redis: attempts, each player's best of the day, and the board's runs
const NM_TTL = 3 * 86_400;
const nmAttemptsKey = (day: string) => `raid:nm:att:${day}`;
const nmBestKey = (day: string) => `raid:nm:best:${day}`;
const nmBoardKey = (day: string) => `raid:nm:board:${day}`;
const nmRunKey = (id: string) => `raid:nm:run:${id}`;

async function nightmareAttempts(userId: string, day: string = parisDay(new Date())) {
  return Number((await redis.hget(nmAttemptsKey(day), userId)) ?? 0);
}

/** The Nightmare attempts a player has used today and what a day allows (for the admin) */
export async function nightmareAttemptsOf(userId: string) {
  return { attempts: await nightmareAttempts(userId), perDay: (await getNightmareTuning()).attemptsPerDay };
}

/** Admin: gives Nightmare attempts back to a player for today (`amount` null = all of them) */
export async function giveNightmareAttempts(userId: string, amount: number | null) {
  const day = parisDay(new Date());
  const used = await nightmareAttempts(userId, day);
  const attempts = amount === null ? 0 : Math.max(0, used - amount);
  await redis.hset(nmAttemptsKey(day), userId, attempts);
  await redis.expire(nmAttemptsKey(day), NM_TTL);
  return { attempts, perDay: (await getNightmareTuning()).attemptsPerDay };
}

/** Highest tier reached by `pct` % of the boss's HP removed */
export const raidTier = (pct: number, tiers?: RaidTier[]): number => raidTierOf(pct, tiers);

/** The form item of a drop: picked by weight */
export function pickFormItem(roll: () => number = cryptoRandom): string {
  const total = FORM_ITEMS.reduce((s, i) => s + i.weight, 0);
  let pick = roll() * total;
  for (const i of FORM_ITEMS) {
    pick -= i.weight;
    if (pick < 0) return i.slug;
  }
  return FORM_ITEMS[FORM_ITEMS.length - 1]!.slug;
}

/** Does this attempt drop a form item? Only by chance (the chance of its tier). */
export function rollRaidDrop(
  tier: number,
  roll: () => number = cryptoRandom,
  tuning: RaidTuning = RAID_TUNING_DEFAULT,
): { item: string | null } {
  const chance = tuning.tiers[tier]!.drop;
  if (!chance || roll() >= chance) return { item: null };
  return { item: pickFormItem(roll) };
}

async function ensureRow(tx: Tx | typeof db, userId: string, day: string) {
  await tx.insert(raidProgress).values({ userId, day }).onConflictDoNothing();
  // A new day: the daily counters start again
  await tx
    .update(raidProgress)
    .set({ day, attempts: 0, bestDamage: 0, bestRun: '', bestParty: [] })
    .where(and(eq(raidProgress.userId, userId), sql`${raidProgress.day} <> ${day}`));
  const [p] = await tx.select().from(raidProgress).where(eq(raidProgress.userId, userId));
  return p!;
}

/** The attempts a player has used today and what a day allows (for the admin) */
export async function raidAttemptsOf(userId: string) {
  const p = await ensureRow(db, userId, parisDay(new Date()));
  return { attempts: p.attempts, perDay: (await getRaidTuning()).attemptsPerDay };
}

/** Admin: gives attempts back to a player for today (`amount` null = all of them); never below zero used */
export async function giveRaidAttempts(userId: string, amount: number | null) {
  const p = await ensureRow(db, userId, parisDay(new Date()));
  const attempts = amount === null ? 0 : Math.max(0, p.attempts - amount);
  await db.update(raidProgress).set({ attempts }).where(eq(raidProgress.userId, userId));
  return { attempts, perDay: (await getRaidTuning()).attemptsPerDay };
}

// ---- Lobbies (short-lived, in Redis) ----------------------------------------------------------------------------------

const LOBBY_TTL = 20 * 60;
const lobbyKey = (id: string) => `raid:lobby:${id}`;
const inKey = (userId: string) => `raid:in:${userId}`;
const resultKey = (userId: string) => `raid:result:${userId}`;
const LOBBIES = 'raid:lobbies';

export interface LobbyMember {
  userId: string;
  pseudo: string;
  instanceId: string;
  speciesId: number;
  level: number;
  stars: number;
  /** Awakening rank (a lobby saved before it existed has none) */
  awakening?: number;
  shiny: boolean;
  /** Said they are ready to fight (the leader's launch is their own) */
  ready?: boolean;
  /**
   * No daily attempt left: comes to help the others. Fights like everybody, but gets no reward, uses no attempt and is
   * not ranked (kept up to date while waiting; decided again at the launch)
   */
  helper?: boolean;
}
interface Lobby {
  id: string;
  /** The Nightmare Raid (its own boss, attempts and rewards) */
  nightmare?: boolean;
  /** A World crystal's Raid (an extra one, without the daily attempts) */
  crystalId?: string;
  leader: string;
  createdAt: number;
  members: LobbyMember[];
}

async function getLobby(id: string): Promise<Lobby | null> {
  const raw = await redis.get(lobbyKey(id));
  return raw ? (JSON.parse(raw) as Lobby) : null;
}
async function saveLobby(l: Lobby) {
  await redis.set(lobbyKey(l.id), JSON.stringify(l), 'EX', LOBBY_TTL);
  await redis.sadd(LOBBIES, l.id);
  for (const m of l.members) await redis.set(inKey(m.userId), l.id, 'EX', LOBBY_TTL);
}
async function dropLobby(l: Lobby) {
  await redis.del(lobbyKey(l.id));
  await redis.srem(LOBBIES, l.id);
  for (const m of l.members) await redis.del(inKey(m.userId));
}

/** One change at a time per lobby (two players joining the last place at once must not both get in) */
async function withLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const k = `raid:lock:${id}`;
  for (let i = 0; i < 20; i++) {
    if ((await redis.set(k, '1', 'PX', 5000, 'NX')) === 'OK') {
      try {
        return await fn();
      } finally {
        await redis.del(k);
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new GameError(409, 'Le salon est occupé, réessaie.');
}

async function memberOf(userId: string, instanceId: string): Promise<LobbyMember> {
  const [row] = await db
    .select({
      id: pokemonInstances.id,
      speciesId: pokemonInstances.speciesId,
      level: pokemonInstances.level,
      stars: pokemonInstances.stars,
      awakening: pokemonInstances.awakening,
      shiny: pokemonInstances.isShiny,
      pseudo: users.pseudo,
    })
    .from(pokemonInstances)
    .innerJoin(users, eq(users.id, pokemonInstances.userId))
    .where(and(eq(pokemonInstances.id, instanceId), eq(pokemonInstances.userId, userId)));
  if (!row) throw new GameError(404, 'Pokémon introuvable.');
  return {
    userId,
    pseudo: row.pseudo,
    instanceId: row.id,
    speciesId: row.speciesId,
    level: row.level,
    stars: row.stars,
    awakening: row.awakening,
    shiny: row.shiny,
  };
}

/** A crystal's Raid is fought with a Pokémon of an army that stands at the crystal */
async function assertAtCrystal(userId: string, crystalId: string, instanceId: string) {
  const c = await getCrystal(crystalId);
  if (!c) throw new GameError(404, 'Cette faille s’est refermée.');
  if (!(await monsAtCrystal(userId, c)).includes(instanceId))
    throw new GameError(400, 'Ce Pokémon n’est pas dans une de tes armées arrivées à la faille.');
}

/** Has this player used every attempt of the day? (they may still join a daily Raid to help, without reward) */
async function outOfAttempts(userId: string, nightmare?: boolean) {
  if (nightmare) return (await nightmareAttempts(userId)) >= (await getNightmareTuning()).attemptsPerDay;
  const p = await ensureRow(db, userId, parisDay(new Date()));
  return p.attempts >= (await getRaidTuning()).attemptsPerDay;
}

/** Can this player enter a Raid (the daily one, or the one of a crystal)? The daily one is always open: without an
 * attempt left, they come as a helper */
async function assertCanEnter(userId: string, crystalId?: string) {
  if (!crystalId) return;
  if (!(await getCrystal(crystalId))) throw new GameError(404, 'Cette faille s’est refermée.');
  if (await redis.sismember(crystalDoneKey(crystalId), userId))
    throw new GameError(409, 'Tu as déjà affronté cette faille.');
}

async function myLobbyId(userId: string) {
  const id = await redis.get(inKey(userId));
  if (id && (await getLobby(id))) return id;
  if (id) await redis.del(inKey(userId));
  return null;
}

export async function createLobby(
  userId: string,
  instanceId: string,
  crystalId?: string,
  nightmare?: boolean,
) {
  if (await myLobbyId(userId)) throw new GameError(400, 'Tu es déjà dans un salon.');
  if (crystalId && nightmare) throw new GameError(400, 'Une faille du Monde n’est pas un Raid Cauchemar.');
  await assertCanEnter(userId, crystalId);
  if (crystalId) await assertAtCrystal(userId, crystalId, instanceId);
  const m = await memberOf(userId, instanceId);
  if (!crystalId && (await outOfAttempts(userId, nightmare))) m.helper = true;
  const l: Lobby = {
    id: randomUUID(),
    crystalId,
    ...(nightmare ? { nightmare: true } : {}),
    leader: userId,
    createdAt: Date.now(),
    members: [m],
  };
  await saveLobby(l);
  return { id: l.id };
}

export async function joinLobby(userId: string, lobbyId: string, instanceId: string) {
  if (await myLobbyId(userId)) throw new GameError(400, 'Tu es déjà dans un salon.');
  const target = await getLobby(lobbyId);
  if (!target) throw new GameError(404, 'Ce salon n’existe plus.');
  await assertCanEnter(userId, target.crystalId);
  if (target.crystalId) await assertAtCrystal(userId, target.crystalId, instanceId);
  const m = await memberOf(userId, instanceId);
  if (!target.crystalId && (await outOfAttempts(userId, target.nightmare))) m.helper = true;
  await withLock(lobbyId, async () => {
    const l = await getLobby(lobbyId);
    if (!l) throw new GameError(404, 'Ce salon n’existe plus.');
    if (l.members.length >= RAID.partySize) throw new GameError(409, 'Ce salon est complet.');
    l.members.push(m);
    await saveLobby(l);
  });
  return { id: lobbyId };
}

export async function leaveLobby(userId: string) {
  const id = await myLobbyId(userId);
  if (!id) return { ok: true };
  await withLock(id, async () => {
    const l = await getLobby(id);
    await redis.del(inKey(userId));
    if (!l) return;
    l.members = l.members.filter((m) => m.userId !== userId);
    if (!l.members.length) return dropLobby(l);
    if (l.leader === userId) l.leader = l.members[0]!.userId;
    await saveLobby(l);
  });
  return { ok: true };
}

/** The leader sends a member away */
export async function kickMember(userId: string, targetId: string) {
  const id = await myLobbyId(userId);
  if (!id) throw new GameError(400, 'Tu n’es dans aucun salon.');
  await withLock(id, async () => {
    const l = await getLobby(id);
    if (!l) throw new GameError(404, 'Ce salon n’existe plus.');
    if (l.leader !== userId) throw new GameError(403, 'Seul le chef du salon peut expulser.');
    if (targetId === userId) throw new GameError(400, 'Tu ne peux pas t’expulser toi-même.');
    if (!l.members.some((m) => m.userId === targetId))
      throw new GameError(404, 'Ce joueur n’est pas dans le salon.');
    l.members = l.members.filter((m) => m.userId !== targetId);
    await redis.del(inKey(targetId));
    await saveLobby(l);
  });
  return { ok: true };
}

export async function pickMon(userId: string, instanceId: string) {
  const id = await myLobbyId(userId);
  if (!id) throw new GameError(400, 'Tu n’es dans aucun salon.');
  const current = await getLobby(id);
  if (current?.crystalId) await assertAtCrystal(userId, current.crystalId, instanceId);
  const m = await memberOf(userId, instanceId);
  await withLock(id, async () => {
    const l = await getLobby(id);
    if (!l) throw new GameError(404, 'Ce salon n’existe plus.');
    l.members = l.members.map((x) => (x.userId === userId ? { ...m, helper: x.helper } : x));
    await saveLobby(l);
  });
  return { ok: true };
}

/** A member says they are ready (or no longer): nobody is taken into a fight without it */
export async function setReady(userId: string, ready: boolean) {
  const id = await myLobbyId(userId);
  if (!id) throw new GameError(400, 'Tu n’es dans aucun salon.');
  await withLock(id, async () => {
    const l = await getLobby(id);
    if (!l) throw new GameError(404, 'Ce salon n’existe plus.');
    l.members = l.members.map((x) => (x.userId === userId ? { ...x, ready } : x));
    await saveLobby(l);
  });
  return { ok: true };
}

// ---- State ------------------------------------------------------------------------------------------------------------

/** The players of a run as the board shows them: the admins are left out */
async function rankedMembers(party: (string | RaidPartyMember)[]) {
  const shown = [];
  for (const m of party) {
    if (typeof m === 'string') {
      // An older run: the pseudo is all there is
      const [u] = await db.select({ id: users.id }).from(users).where(eq(users.pseudo, m));
      if (u && (await isAdminCached(u.id))) continue;
      shown.push({ pseudo: m, mon: null });
    } else if (!(await isAdminCached(m.userId))) {
      const { pseudo, speciesId, level, stars, awakening, shiny } = m;
      shown.push({ pseudo, mon: { speciesId, level, stars, awakening, shiny } });
    }
  }
  return shown;
}

export async function getRaidState(userId: string) {
  const day = parisDay(new Date());
  const p = await ensureRow(db, userId, day);
  // One line per run: the members of a party share it
  const rows = await db
    .select({
      userId: raidProgress.userId,
      run: raidProgress.bestRun,
      party: raidProgress.bestParty,
      damage: raidProgress.bestDamage,
    })
    .from(raidProgress)
    .where(and(eq(raidProgress.day, day), sql`${raidProgress.bestDamage} > 0`))
    .orderBy(desc(raidProgress.bestDamage))
    .limit(200);
  // The admins are not ranked: their runs are only listed through the other players of the party, without them
  const runs = new Map<string, { party: (string | RaidPartyMember)[]; damage: number; me: boolean }>();
  for (const r of rows) {
    if (await isAdminCached(r.userId)) continue;
    const k = r.run || r.userId;
    const cur = runs.get(k);
    if (cur) cur.me ||= r.userId === userId;
    else runs.set(k, { party: r.party, damage: r.damage, me: r.userId === userId });
  }
  const board = await Promise.all(
    [...runs.values()].slice(0, 10).map(async (b, i) => ({
      rank: i + 1,
      players: await rankedMembers(b.party),
      damage: b.damage,
      me: b.me,
    })),
  );
  const ranked = p.bestDamage > 0 && !(await isAdminCached(userId));
  const better = [...runs.values()].filter((r) => r.damage > p.bestDamage).length;
  const mineId = await myLobbyId(userId);
  const mine = mineId ? await getLobby(mineId) : null;
  // Open lobbies (the ones that are full, or mine, are not offered)
  const open: {
    id: string;
    leader: string;
    crystalId?: string;
    nightmare?: boolean;
    members: LobbyMember[];
  }[] = [];
  for (const id of await redis.smembers(LOBBIES)) {
    const l = await getLobby(id);
    if (!l) {
      await redis.srem(LOBBIES, id);
      continue;
    }
    if (l.id !== mineId && l.members.length < RAID.partySize)
      open.push({
        id: l.id,
        leader: l.leader,
        crystalId: l.crystalId,
        nightmare: l.nightmare,
        members: l.members,
      });
  }
  const tuning = await getRaidTuning();
  const [myCity] = await db.select({ realm: cities.realm }).from(cities).where(eq(cities.userId, userId));
  const crystals = myCity
    ? await Promise.all(
        (await activeCrystals(myCity.realm)).map(async (c) => ({
          id: c.id,
          speciesId: c.speciesId,
          endsAt: c.endsAt.toISOString(),
          x: c.x,
          y: c.y,
          difficulty: crystalDifficulty(c.speciesId),
          tierScale: raidTierScale(c.speciesId, tuning.scaleOverrides),
          done: !!(await redis.sismember(crystalDoneKey(c.id), userId)),
          /** The Pokémon of my armies that stand at the crystal (the only ones that can fight there) */
          mons: await monsAtCrystal(userId, c),
        })),
      )
    : [];
  const rawResult = await redis.get(resultKey(userId));
  const nt = await getNightmareTuning();
  const nBoss = nightmareBoss(day, nt);
  const nScale = nightmareTierScale(nBoss.speciesId, nt.boost);
  const nUsed = await nightmareAttempts(userId, day);
  const nBest = Number((await redis.hget(nmBestKey(day), userId)) ?? 0);
  // The board: the best run of each team of the day (the same team only shows its best run), without the admins
  const nBoard = [];
  const seenTeams = new Set<string>();
  for (const runId of await redis.zrevrange(nmBoardKey(day), 0, 300)) {
    const raw = await redis.get(nmRunKey(runId));
    if (!raw) continue;
    const run = JSON.parse(raw) as { damage: number; party: RaidPartyMember[] };
    const players = await rankedMembers(run.party);
    if (!players.length) continue;
    const team = run.party
      .filter((m) => !m.helper)
      .map((m) => m.userId)
      .sort()
      .join(',');
    if (seenTeams.has(team)) continue;
    seenTeams.add(team);
    nBoard.push({
      rank: nBoard.length + 1,
      players,
      damage: run.damage,
      me: run.party.some((m) => m.userId === userId && !m.helper),
    });
    if (nBoard.length >= 10) break;
  }
  return {
    nightmare: {
      boss: nBoss,
      tierScale: nScale,
      attemptsLeft: Math.max(0, nt.attemptsPerDay - nUsed),
      attemptsPerDay: nt.attemptsPerDay,
      recommendedAwakening: nt.recommendedAwakening,
      bestDamage: nBest,
      tiers: nt.tiers.map((t) => ({
        pct: t.pct,
        label: t.label,
        pokedollars: t.pokedollars,
        balls: t.balls,
        drop: t.drop,
      })),
      board: nBoard,
    },
    day,
    boss: raidBoss(day),
    /** The tier thresholds are multiplied by this for the boss of the day (and by the `tierScale` of each crystal) */
    tierScale: raidTierScale(raidBoss(day).speciesId, tuning.scaleOverrides),
    bossHp: RAID.bossHp,
    turns: RAID.turns,
    partySize: RAID.partySize,
    attemptsLeft: Math.max(0, tuning.attemptsPerDay - p.attempts),
    attemptsPerDay: tuning.attemptsPerDay,
    bestDamage: p.bestDamage,
    recordDamage: p.recordDamage,
    rank: ranked ? better + 1 : null,
    drops: p.drops,
    crystalRewards: tuning.tiers.map((t) => ({ pokedollars: t.crystalPokedollars, baies: t.crystalBaies })),
    tiers: tuning.tiers.map((t) => ({
      pct: t.pct,
      label: t.label,
      pokedollars: t.pokedollars,
      balls: t.balls,
      drop: t.drop,
    })),
    board,
    crystals,
    lobby: mine
      ? {
          id: mine.id,
          crystalId: mine.crystalId,
          nightmare: mine.nightmare,
          leader: mine.leader,
          members: mine.members,
        }
      : null,
    open: open.slice(0, 20),
    result: rawResult ? (JSON.parse(rawResult) as unknown) : null,
  };
}

/** What the small « group » window needs, from Redis only (it is asked every few seconds, on every page) */
export async function getRaidDock(userId: string) {
  const id = await myLobbyId(userId);
  const l = id ? await getLobby(id) : null;
  const raw = await redis.get(resultKey(userId));
  const pending = raw ? (JSON.parse(raw) as { crystal?: boolean; nightmare?: boolean }) : null;
  // Groups of the day's Raid that can still be joined (the badge on the Raid menu icon). Crystal Raids are
  // not counted: they are joined from the World, by the armies standing at the crystal.
  let openGroups = 0;
  for (const other of await redis.smembers(LOBBIES)) {
    if (other === id) continue;
    const o = await getLobby(other);
    if (o && !o.crystalId && o.members.length < RAID.partySize) openGroups++;
  }
  return {
    openGroups,
    lobby: l
      ? { id: l.id, crystalId: l.crystalId, nightmare: l.nightmare, leader: l.leader, members: l.members }
      : null,
    partySize: RAID.partySize,
    result: pending ? { crystal: !!pending.crystal, nightmare: !!pending.nightmare } : null,
  };
}

export async function ackResult(userId: string) {
  await redis.del(resultKey(userId));
  return { ok: true };
}

// ---- The fight --------------------------------------------------------------------------------------------------------

/** The leader launches: one fight for the whole party, every member pays an attempt and is rewarded by the team score */
export async function launchLobby(userId: string) {
  const id = await myLobbyId(userId);
  if (!id) throw new GameError(400, 'Tu n’es dans aucun salon.');
  return withLock(id, async () => {
    const l = await getLobby(id);
    if (!l) throw new GameError(404, 'Ce salon n’existe plus.');
    if (l.leader !== userId) throw new GameError(403, 'Seul le chef du salon peut lancer.');
    const waiting = l.members.filter((m) => m.userId !== l.leader && !m.ready);
    if (waiting.length)
      throw new GameError(409, `Pas encore prêt : ${waiting.map((m) => m.pseudo).join(', ')}.`);
    const day = parisDay(new Date());
    const crystal = l.crystalId ? await getCrystal(l.crystalId) : null;
    if (l.crystalId && !crystal) throw new GameError(404, 'Cette faille s’est refermée.');
    // The Nightmare has its own boss, attempts and rewards (as the admins set them now)
    const nt = l.nightmare ? await getNightmareTuning() : null;
    const boss: BattleMon = nt
      ? nightmareBoss(day, nt)
      : crystal
        ? { ...raidBoss(day), speciesId: crystal.speciesId }
        : raidBoss(day);
    const nmUsed = new Map<string, number>();
    if (nt) for (const m of l.members) nmUsed.set(m.userId, await nightmareAttempts(m.userId, day));
    const seed = Math.floor(cryptoRandom() * 2 ** 31);
    const order = [...l.members].sort((a, b) => a.userId.localeCompare(b.userId));

    // The Pokémon must still be at the crystal when the leader launches
    if (crystal)
      for (const m of l.members)
        if (!(await monsAtCrystal(m.userId, crystal)).includes(m.instanceId))
          throw new GameError(
            409,
            `Le Pokémon de ${m.pseudo} n’est plus à la faille : il doit en choisir un autre.`,
          );
    // The tiers and rewards as the admins set them now (a fight is paid with the values it started with)
    const tuning = await getRaidTuning();
    const out = await db.transaction(async (tx) => {
      // Fresh data of every Pokémon (the level or the owner may have changed while waiting)
      const rows = await tx
        .select()
        .from(pokemonInstances)
        .where(
          inArray(
            pokemonInstances.id,
            l.members.map((m) => m.instanceId),
          ),
        );
      const progress = new Map<string, Awaited<ReturnType<typeof ensureRow>>>();
      // The members out of attempts: they help, without reward, attempt or ranking
      const helperIds = new Set<string>();
      const helpers = {
        add: (id: string, yes: boolean) => void (yes && helperIds.add(id)),
        has: (id: string) => helperIds.has(id),
      };
      for (const m of order) {
        await lockWallet(tx, m.userId);
        const p = await ensureRow(tx, m.userId, day);
        if (crystal) {
          // A crystal's Raid has its own single attempt, whatever happened to the daily ones
          if (await redis.sismember(crystalDoneKey(crystal.id), m.userId))
            throw new GameError(409, `${m.pseudo} a déjà affronté cette faille : il doit quitter le salon.`);
        } else if (nt) helpers.add(m.userId, nmUsed.get(m.userId)! >= nt.attemptsPerDay);
        else helpers.add(m.userId, p.attempts >= tuning.attemptsPerDay);
        progress.set(m.userId, p);
      }
      if (!crystal && order.every((m) => helpers.has(m.userId)))
        throw new GameError(
          409,
          'Plus personne n’a de tentative aujourd’hui : il faut au moins un joueur qui en a encore une.',
        );
      const mons: BattleMon[] = l.members.map((m) => {
        const r = rows.find((x) => x.id === m.instanceId && x.userId === m.userId);
        if (!r) throw new GameError(409, `Le Pokémon de ${m.pseudo} n’est plus disponible.`);
        return {
          speciesId: r.speciesId,
          level: r.level,
          stars: r.stars,
          awakening: r.awakening,
          shiny: r.isShiny,
          instanceId: r.id,
        };
      });
      const runId = randomUUID();
      const party: RaidPartyMember[] = order.map((m) => {
        const mon = mons[l.members.indexOf(m)]!;
        return {
          userId: m.userId,
          pseudo: m.pseudo,
          speciesId: mon.speciesId,
          level: mon.level,
          stars: mon.stars,
          awakening: mon.awakening ?? 0,
          shiny: !!mon.shiny,
          ...(helpers.has(m.userId) ? { helper: true } : {}),
        };
      });
      // Partner talents do not count in the Raids: the fight is Pokémon against boss, nothing else
      const result: RaidResult = simulateRaid(mons, boss, seed, RAID.turns, RAID.bossHp);
      const pct = (result.damage / result.bossMax) * 100;
      // (the thresholds are the ones of this boss: see `RAID.tierScale`)
      const tier = nt
        ? raidTierOf(
            pct,
            nt.tiers.map((x) => ({
              ...x,
              pct: scaledPct(x.pct, nightmareTierScale(boss.speciesId, nt.boost)),
            })) as never,
          )
        : raidTier(pct, tiersFor(boss.speciesId, tuning.tiers, tuning.scaleOverrides));
      const t = nt ? nt.tiers[tier]! : tuning.tiers[tier]!;
      const mine: Record<string, unknown> = {};
      for (const m of order) {
        const p = progress.get(m.userId)!;
        if (helpers.has(m.userId)) {
          mine[m.userId] = { formItem: null, record: false, attemptsLeft: 0, helper: true };
          continue;
        }
        if (nt) {
          // The Nightmare: its own rewards and attempts (counted in Redis once the fight is saved)
          await addPokedollars(tx, m.userId, t.pokedollars);
          for (const [b, n] of Object.entries(t.balls)) if (n) await addBalls(tx, m.userId, b as never, n);
          const item = t.drop && cryptoRandom() < t.drop ? pickFormItem() : null;
          if (item) await addFormItem(tx, m.userId, item, 1);
          await tx
            .update(raidProgress)
            .set({ drops: p.drops + (item ? 1 : 0) })
            .where(eq(raidProgress.userId, m.userId));
          mine[m.userId] = {
            formItem: item,
            record: false,
            attemptsLeft: Math.max(0, nt.attemptsPerDay - nmUsed.get(m.userId)! - 1),
          };
          continue;
        }
        // A crystal pays Pokédollars and Baies by tier; the daily Raid pays Balls and may drop a form item
        const cr = crystalReward(boss.speciesId, tier, tuning.tiers);
        if (crystal) {
          await addPokedollars(tx, m.userId, cr.pokedollars);
          await addBaies(tx, m.userId, cr.baies);
        } else {
          await addPokedollars(tx, m.userId, t.pokedollars);
          for (const [b, n] of Object.entries(t.balls)) if (n) await addBalls(tx, m.userId, b as never, n);
        }
        const drop = crystal ? { item: null as string | null } : rollRaidDrop(tier, undefined, tuning);
        if (drop.item) await addFormItem(tx, m.userId, drop.item, 1);
        await tx
          .update(raidProgress)
          .set({
            // A crystal's Raid is an extra: it uses no daily attempt and stays out of the day's board
            ...(crystal
              ? {}
              : {
                  attempts: p.attempts + 1,
                  ...(result.damage > p.bestDamage
                    ? { bestDamage: result.damage, bestRun: runId, bestParty: party }
                    : {}),
                  recordDamage: Math.max(p.recordDamage, result.damage),
                }),
            totalAttempts: p.totalAttempts + (crystal ? 0 : 1),
            drops: p.drops + (drop.item ? 1 : 0),
          })
          .where(eq(raidProgress.userId, m.userId));
        mine[m.userId] = {
          formItem: drop.item,
          record: !crystal && result.damage > p.recordDamage,
          attemptsLeft: tuning.attemptsPerDay - p.attempts - (crystal ? 0 : 1),
        };
      }
      return { mons, result, pct, tier, t, mine, helperIds, party, runId };
    });

    const base = {
      id: randomUUID(),
      day,
      boss,
      crystal: !!crystal,
      nightmare: !!nt,
      members: l.members.map((m, i) => ({
        userId: m.userId,
        pseudo: m.pseudo,
        speciesId: out.mons[i]!.speciesId,
        level: out.mons[i]!.level,
        stars: out.mons[i]!.stars,
        awakening: out.mons[i]!.awakening ?? 0,
        shiny: !!out.mons[i]!.shiny,
        helper: out.helperIds.has(m.userId),
      })),
      result: out.result,
      pct: Math.round(out.pct * 10) / 10,
      tier: out.tier,
      tierLabel: out.t.label,
      pokedollars: nt
        ? out.t.pokedollars
        : crystal
          ? crystalReward(boss.speciesId, out.tier, tuning.tiers).pokedollars
          : out.t.pokedollars,
      baies: crystal ? crystalReward(boss.speciesId, out.tier, tuning.tiers).baies : 0,
      difficulty: crystal ? crystalDifficulty(boss.speciesId) : 1,
      balls: crystal ? {} : out.t.balls,
    };
    for (const m of l.members)
      await redis.set(resultKey(m.userId), JSON.stringify({ ...base, me: out.mine[m.userId] }), 'EX', 3600);
    if (crystal) for (const m of l.members) await redis.sadd(crystalDoneKey(crystal.id), m.userId);
    if (nt) {
      const players = l.members.filter((m) => !out.helperIds.has(m.userId));
      for (const m of players) {
        await redis.hincrby(nmAttemptsKey(day), m.userId, 1);
        const best = Number((await redis.hget(nmBestKey(day), m.userId)) ?? 0);
        if (out.result.damage > best) await redis.hset(nmBestKey(day), m.userId, out.result.damage);
      }
      await redis.set(
        nmRunKey(out.runId),
        JSON.stringify({ damage: out.result.damage, party: out.party }),
        'EX',
        NM_TTL,
      );
      await redis.zadd(nmBoardKey(day), out.result.damage, out.runId);
      for (const k of [nmAttemptsKey(day), nmBestKey(day), nmBoardKey(day)]) await redis.expire(k, NM_TTL);
    }
    await dropLobby(l);
    for (const [i, m] of l.members.entries()) void trackFight(m.userId, [out.mons[i]!.speciesId]);
    const points = (nt ? nt.tiers[out.tier]?.points : tuning.tiers[out.tier]?.points) ?? 0;
    for (const m of l.members)
      if (!out.helperIds.has(m.userId))
        gameEvents.emit('progress', { userId: m.userId, weeklyPoints: points, newSpecies: [] });
    return { ok: true };
  });
}
