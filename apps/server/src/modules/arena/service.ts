import { ne, and, count, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import {
  ACHIEVEMENTS,
  PVP,
  arenaBattleMods,
  arenaCanAct,
  arenaChoices,
  arenaLeague,
  arenaLoss,
  arenaTeamProblem,
  createArenaFight,
  playArenaTurn,
  hasArenaTalent,
  mulberry32,
  type ArenaTeamKind,
  type ArenaAction,
  type ArenaState3,
  type ArenaUnit,
  defaultAttacks,
  rerollCost,
  rerollTokens,
  rollAttacks,
} from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import {
  arenaFights,
  arenaMovesets,
  arenaWallets,
  userAchievements,
  arenaScores,
  arenaTeams,
  battles,
  pokemonInstances,
  users,
  wallets,
} from '../../db/schema';
import { addPokedollars, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { withIdempotency } from '../../lib/idempotency';
import { cryptoRandom } from '../../lib/rng';
import { cosmeticsOf } from '../achievements/service';
import { notifyAchievements } from '../achievements/notify';
import { isAdminCached } from '../admin/access';
import { getArenaAttacksPerDay } from '../../lib/settings';
import { currentSeason } from './season';
import { shopView } from './shop';
import { nextDigReset, parisDay } from '../mining/service';

type Db = Tx | typeof db;
type TeamRow = typeof arenaTeams.$inferSelect;
/** Writes of the Arena take turns: two players attacking each other at once cannot block one another */
const ADVISORY_ARENA = 7_300_000;
const lockArena = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(${ADVISORY_ARENA})`);

/** The Pokémon of saved teams that still exist and belong to their player */
async function instancesOf(q: Db, rows: TeamRow[]) {
  const ids = rows.flatMap((r) => [
    ...r.team.map((m) => m.instanceId),
    ...(r.partnerInstanceId ? [r.partnerInstanceId] : []),
  ]);
  const found = ids.length
    ? await q.select().from(pokemonInstances).where(inArray(pokemonInstances.id, ids))
    : [];
  return new Map(found.map((m) => [m.id, m]));
}

/** A saved team as it would fight now */
function resolve(row: TeamRow, mons: Awaited<ReturnType<typeof instancesOf>>) {
  const own = (id: string | null) => {
    const m = id ? mons.get(id) : undefined;
    return m && m.userId === row.userId ? m : null;
  };
  const team = row.team.flatMap((slot) => {
    const m = own(slot.instanceId);
    return m ? [{ instanceId: m.id, speciesId: m.speciesId, shiny: m.isShiny }] : [];
  });
  const p = own(row.partnerInstanceId);
  const partner = p ? { instanceId: p.id, speciesId: p.speciesId, shiny: p.isShiny, stars: p.stars } : null;
  return { team, partner, ready: arenaTeamProblem(team) === null };
}

async function teamOf(q: Db, userId: string, kind: ArenaTeamKind) {
  const [row] = await q
    .select()
    .from(arenaTeams)
    .where(and(eq(arenaTeams.userId, userId), eq(arenaTeams.kind, kind)));
  return row ? resolve(row, await instancesOf(q, [row])) : null;
}

export async function setArenaTeam(
  userId: string,
  data: {
    kind: ArenaTeamKind;
    team: { instanceId: string }[];
    partnerInstanceId: string | null;
  },
) {
  const ids = [
    ...data.team.map((m) => m.instanceId),
    ...(data.partnerInstanceId ? [data.partnerInstanceId] : []),
  ];
  const mine = await db
    .select()
    .from(pokemonInstances)
    .where(and(eq(pokemonInstances.userId, userId), inArray(pokemonInstances.id, ids)));
  const byId = new Map(mine.map((m) => [m.id, m]));
  if (ids.some((id) => !byId.has(id))) throw new GameError(404, 'Pokémon introuvable.');
  const problem = arenaTeamProblem(data.team.map((m) => ({ speciesId: byId.get(m.instanceId)!.speciesId })));
  if (problem) throw new GameError(400, problem);
  if (data.partnerInstanceId && !hasArenaTalent(byId.get(data.partnerInstanceId)!.speciesId))
    throw new GameError(400, 'Le talent de ce partenaire n’a pas d’effet en combat.');
  const set = {
    team: data.team.map((m) => ({ instanceId: m.instanceId, support: null })),
    partnerInstanceId: data.partnerInstanceId,
    updatedAt: new Date(),
  };
  await db
    .insert(arenaTeams)
    .values({ userId, kind: data.kind, ...set })
    .onConflictDoUpdate({ target: [arenaTeams.userId, arenaTeams.kind], set });
  return { ok: true };
}

/**
 * Closes the seasons that are over: every Arena title is taken back, then the ones the finished season earned are
 * given for the next one (leagues from the points it ended with, and the champion for its first).
 * Done the first time somebody comes after its end, and safe to call at any moment.
 */
export async function closeArenaWeeks(running?: string) {
  const season = running ?? (await currentSeason()).season;
  const open = and(ne(arenaScores.week, season), eq(arenaScores.closed, false));
  const [pending] = await db.select({ n: count() }).from(arenaScores).where(open);
  if (!pending?.n) return;
  const players = await db.transaction(async (tx) => {
    await lockArena(tx);
    const rows = await tx
      .select()
      .from(arenaScores)
      .where(open)
      .orderBy(desc(arenaScores.points), desc(arenaScores.wins));
    const placed = new Map<string, number>();
    const first: string[] = [];
    for (const r of rows) {
      const n = placed.get(r.week) ?? 0;
      if (n >= 1 || r.points <= 0 || (await isAdminCached(r.userId))) continue;
      placed.set(r.week, n + 1);
      first.push(r.userId);
      await tx
        .update(arenaScores)
        .set({ podium: true })
        .where(and(eq(arenaScores.userId, r.userId), eq(arenaScores.week, r.week)));
    }
    await tx.update(arenaScores).set({ closed: true }).where(open);
    // The titles of the season before go (those just earned are given right after)
    const titleIds = ACHIEVEMENTS.filter((x) => x.category === 'PvP').map((x) => x.id);
    await tx.delete(userAchievements).where(inArray(userAchievements.achievementId, titleIds));
    await tx.update(users).set({ titleAchievement: null }).where(inArray(users.titleAchievement, titleIds));
    return rows.filter((r) => r.points > 0).map((r) => r.userId);
  });
  for (const id of new Set(players)) await notifyAchievements(id).catch(() => undefined);
}

interface ArenaRank {
  rank: number;
  points: number;
  wins: number;
  losses: number;
  user: { id: string; pseudo: string; avatar: string | null } & ReturnType<typeof cosmeticsOf>;
}

async function ranking(week: string, userId: string) {
  const rows = await db
    .select({
      userId: arenaScores.userId,
      points: arenaScores.points,
      wins: arenaScores.wins,
      losses: arenaScores.losses,
      pseudo: users.pseudo,
      avatar: users.avatar,
      titleAchievement: users.titleAchievement,
    })
    .from(arenaScores)
    .innerJoin(users, eq(users.id, arenaScores.userId))
    .where(eq(arenaScores.week, week))
    .orderBy(desc(arenaScores.points), desc(arenaScores.wins));
  // One ranking per league: a player's rank is among those of their league
  const leagues: Record<string, ArenaRank[]> = Object.fromEntries(PVP.leagues.map((l) => [l.id, []]));
  let me: ArenaRank | null = null;
  for (const r of rows) {
    const { league } = arenaLeague(r.points);
    if (!league || (await isAdminCached(r.userId))) continue;
    const list = leagues[league.id]!;
    const entry = {
      rank: list.length + 1,
      points: r.points,
      wins: r.wins,
      losses: r.losses,
      user: { id: r.userId, pseudo: r.pseudo, avatar: r.avatar, ...cosmeticsOf(r) },
    };
    list.push(entry);
    if (r.userId === userId) me = entry;
  }
  for (const id of Object.keys(leagues)) leagues[id] = leagues[id]!.slice(0, 20);
  return { leagues, me };
}

/** The same few opponents until the player has attacked one: close to their score, picked at random among the closest */
async function opponentsFor(userId: string, week: string, points: number, attacked: string[]) {
  const rows = await db.select().from(arenaTeams).where(eq(arenaTeams.kind, 'defense'));
  const others = rows.filter((r) => r.userId !== userId && !attacked.includes(r.userId));
  const mons = await instancesOf(db, others);
  const scores = await db.select().from(arenaScores).where(eq(arenaScores.week, week));
  const of = new Map(scores.map((s) => [s.userId, s.points]));
  const candidates = [];
  for (const r of others) {
    const t = resolve(r, mons);
    if (t.ready && !(await isAdminCached(r.userId)))
      candidates.push({ userId: r.userId, points: of.get(r.userId) ?? 0, ...t });
  }
  candidates.sort(
    (a, b) => Math.abs(a.points - points) - Math.abs(b.points - points) || a.userId.localeCompare(b.userId),
  );
  const near = candidates.slice(0, 10);
  let seed = attacked.length + 1;
  for (const ch of `${userId}${parisDay(new Date())}`) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) | 0;
  const rng = mulberry32(seed);
  const picked = [];
  while (near.length && picked.length < PVP.opponents)
    picked.push(...near.splice(Math.floor(rng() * near.length), 1));
  const names = picked.length
    ? await db
        .select({ id: users.id, pseudo: users.pseudo })
        .from(users)
        .where(
          inArray(
            users.id,
            picked.map((p) => p.userId),
          ),
        )
    : [];
  return picked.map((p) => ({
    userId: p.userId,
    pseudo: names.find((n) => n.id === p.userId)?.pseudo ?? '?',
    points: p.points,
    // The Pokémon and the partner are shown; the support techniques are not
    team: p.team.map((m) => ({ speciesId: m.speciesId, shiny: m.shiny })),
    partner: p.partner ? { speciesId: p.partner.speciesId, shiny: p.partner.shiny } : null,
  }));
}

/** A player's Arena points of the week (they give the league shown on the profile) */
export async function weekPoints(userId: string) {
  const [s] = await db
    .select({ points: arenaScores.points })
    .from(arenaScores)
    .where(and(eq(arenaScores.userId, userId), eq(arenaScores.week, (await currentSeason()).season)));
  return (await isAdminCached(userId)) ? 0 : (s?.points ?? 0);
}

export async function getArenaState(userId: string) {
  await settleExpired();
  await closeArenaWeeks();
  const [running] = await db.select().from(arenaFights).where(eq(arenaFights.userId, userId));
  const week = (await currentSeason()).season;
  const [score] = await db
    .select()
    .from(arenaScores)
    .where(and(eq(arenaScores.userId, userId), eq(arenaScores.week, week)));
  const attacked = score?.day === parisDay(new Date()) ? score.attacked : [];
  const view = async (kind: ArenaTeamKind) => {
    const t = await teamOf(db, userId, kind);
    return { team: t?.team ?? [], partner: t?.partner ?? null, ready: !!t?.ready };
  };
  return {
    fight: running ? await viewOf(db, running) : null,
    // The attacks rolled so far (a species not listed fights with its usual ones)
    movesets: Object.fromEntries(await movesetsOf(db, userId)),
    attack: await view('attack'),
    defense: await view('defense'),
    points: score?.points ?? 0,
    tokens: await tokensOf(db, userId),
    shop: await shopView(userId),
    wins: score?.wins ?? 0,
    losses: score?.losses ?? 0,
    attacksLeft: Math.max(0, (await getArenaAttacksPerDay()) - attacked.length),
    attacksPerDay: await getArenaAttacksPerDay(),
    resetsAt: nextDigReset().toISOString(),
    weekEndsAt: (await currentSeason()).endsAt,
    // Admins play with cheats: they are in no ranking, and the page says so
    unranked: await isAdminCached(userId),
    opponents: await opponentsFor(userId, week, score?.points ?? 0, attacked),
    ranking: await ranking(week, userId),
  };
}

/** The attacks a player rolled, species by species */
async function movesetsOf(q: Db, userId: string) {
  const rows = await q.select().from(arenaMovesets).where(eq(arenaMovesets.userId, userId));
  return new Map(rows.map((r) => [r.speciesId, r.attacks]));
}

const entrant =
  (movesets: Map<number, string[]>) => (m: { instanceId: string; speciesId: number; shiny: boolean }) => ({
    speciesId: m.speciesId,
    shiny: m.shiny,
    instanceId: m.instanceId,
    attacks: movesets.get(m.speciesId) ?? defaultAttacks(m.speciesId),
  });

const tokensOf = async (q: Db, userId: string) => {
  const [w] = await q.select().from(arenaWallets).where(eq(arenaWallets.userId, userId));
  return w?.tokens ?? 0;
};
/** New attacks for a species of the player, paid in Pókedollars or in Arena tokens */
export async function reroll(
  userId: string,
  speciesId: number,
  keep: string | null,
  idempotencyKey: string,
  pay: 'money' | 'tokens' = 'money',
) {
  return withIdempotency(userId, idempotencyKey, async (tx) => {
    await lockWallet(tx, userId);
    const [owned] = await tx
      .select({ id: pokemonInstances.id })
      .from(pokemonInstances)
      .where(and(eq(pokemonInstances.userId, userId), eq(pokemonInstances.speciesId, speciesId)))
      .limit(1);
    if (!owned) throw new GameError(404, 'Tu n’as pas ce Pokémon.');
    const current = (await movesetsOf(tx, userId)).get(speciesId) ?? defaultAttacks(speciesId);
    if (keep !== null && !current.includes(keep))
      throw new GameError(400, 'Il ne connaît pas cette attaque.');
    const next = rollAttacks(speciesId, current, keep, cryptoRandom);
    if (!next) throw new GameError(400, 'Ce Pokémon n’a pas d’autre attaque à apprendre.');
    const cost = pay === 'money' ? rerollCost(keep) : rerollTokens(keep);
    const [wallet] = await tx
      .select({ pokedollars: wallets.pokedollars })
      .from(wallets)
      .where(eq(wallets.userId, userId));
    let pokedollars = wallet!.pokedollars;
    let tokens = await tokensOf(tx, userId);
    if (pay === 'money') {
      if (pokedollars < cost) throw new GameError(400, `Il te faut ${cost.toLocaleString('fr-FR')} ₽.`);
      await addPokedollars(tx, userId, -cost);
      pokedollars -= cost;
    } else {
      if (tokens < cost) throw new GameError(400, `Il te faut ${cost} jetons d’arène.`);
      tokens -= cost;
      await tx.update(arenaWallets).set({ tokens }).where(eq(arenaWallets.userId, userId));
    }
    await tx
      .insert(arenaMovesets)
      .values({ userId, speciesId, attacks: next })
      .onConflictDoUpdate({
        target: [arenaMovesets.userId, arenaMovesets.speciesId],
        set: { attacks: next },
      });
    return { speciesId, attacks: next, cost, pokedollars, tokens, replayed: false };
  });
}

type FightRow = typeof arenaFights.$inferSelect;
type FightState = ArenaState3 & { partners?: [number | null, number | null] };
const expiresAt = (row: FightRow) => new Date(row.startedAt.getTime() + PVP.fightMinutes * 60_000);

/** The fight as the attacker may see it: not the seed, nor what the opponent's Pokémon know */
async function viewOf(q: Db, row: FightRow) {
  const state = row.state as ArenaState3;
  const [opponent] = await q.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, row.opponentId));
  const show = (u: ArenaUnit, mine: boolean) => ({
    speciesId: u.speciesId,
    shiny: u.shiny,
    hp: u.hp,
    maxHp: u.maxHp,
    status: u.sleep > 0 ? ('sleep' as const) : u.status,
    canAct: arenaCanAct(u),
    choices: mine ? arenaChoices(u) : [],
  });
  return {
    opponent: opponent?.pseudo ?? '?',
    turn: state.turn,
    weather: state.weather,
    winner: state.winner,
    expiresAt: expiresAt(row).toISOString(),
    mine: state.teams[0].map((u) => show(u, true)),
    theirs: state.teams[1].map((u) => show(u, false)),
  };
}

/** The end of a fight: both scores move, the fight is recorded and removed */
async function settle(tx: Tx, row: FightRow, won: boolean, played = false) {
  const { userId, opponentId } = row;
  const week = (await currentSeason()).season;
  await tx.insert(arenaScores).values({ userId, week }).onConflictDoNothing();
  const [score] = await tx
    .select()
    .from(arenaScores)
    .where(and(eq(arenaScores.userId, userId), eq(arenaScores.week, week)));
  const points = Math.max(0, score!.points + (won ? PVP.points.win : -arenaLoss(score!.points)));
  await tx
    .update(arenaScores)
    .set({ points, wins: score!.wins + (won ? 1 : 0), losses: score!.losses + (won ? 0 : 1) })
    .where(and(eq(arenaScores.userId, userId), eq(arenaScores.week, week)));
  // The defender's score moves too (not for the fights of an admin, who is in no ranking)
  if (!(await isAdminCached(userId))) {
    const theirs = won ? PVP.points.beaten : PVP.points.defended;
    await tx
      .insert(arenaScores)
      .values({ userId: opponentId, week, points: Math.max(0, theirs) })
      .onConflictDoUpdate({
        target: [arenaScores.userId, arenaScores.week],
        set: { points: sql`greatest(0, ${arenaScores.points} + ${theirs})` },
      });
  }
  // Tokens are for fights played to their end: giving up or leaving pays nothing
  const tokens = played ? (won ? PVP.tokens.win : PVP.tokens.loss) : 0;
  if (tokens)
    await tx
      .insert(arenaWallets)
      .values({ userId, tokens })
      .onConflictDoUpdate({
        target: arenaWallets.userId,
        set: { tokens: sql`${arenaWallets.tokens} + ${tokens}` },
      });
  const state = row.state as FightState;
  const team = (units: ArenaUnit[]) =>
    units.map((u) => ({
      speciesId: u.speciesId,
      level: PVP.level,
      stars: 1,
      shiny: u.shiny,
      instanceId: u.instanceId,
      attacks: u.attacks,
    }));
  await tx.insert(battles).values({
    userId,
    mode: 'arena',
    ref: opponentId,
    seed: state.seed,
    playerTeam: team(state.teams[0]),
    enemyTeam: team(state.teams[1]),
    winner: won ? 0 : 1,
    rewards: { won, arenaPoints: points - score!.points, partners: state.partners },
  });
  await tx.delete(arenaFights).where(eq(arenaFights.userId, userId));
  return { won, arenaPoints: points - score!.points, tokens };
}

/** The fights left unfinished for too long are defeats (settled when somebody comes) */
async function settleExpired() {
  const limit = new Date(Date.now() - PVP.fightMinutes * 60_000);
  const [late] = await db.select({ n: count() }).from(arenaFights).where(lt(arenaFights.startedAt, limit));
  if (!late?.n) return;
  const rows = await db.transaction(async (tx) => {
    await lockArena(tx);
    const late = await tx.select().from(arenaFights).where(lt(arenaFights.startedAt, limit));
    for (const row of late) await settle(tx, row, false);
    return late;
  });
  for (const row of rows) await titles(row.userId, row.opponentId);
}

/** Titles the new scores may have unlocked */
async function titles(...ids: string[]) {
  for (const id of ids) await notifyAchievements(id).catch(() => undefined);
}

/** Starts a fight: it counts as one of the day's attacks at once */
export async function attack(userId: string, opponentId: string, idempotencyKey: string) {
  if (opponentId === userId) throw new GameError(400, 'C’est ta propre équipe.');
  await settleExpired();
  await closeArenaWeeks();
  return withIdempotency(userId, idempotencyKey, async (tx) => {
    await lockArena(tx);
    const week = (await currentSeason()).season;
    const day = parisDay(new Date());
    const [running] = await tx.select().from(arenaFights).where(eq(arenaFights.userId, userId));
    if (running) throw new GameError(400, 'Termine d’abord ton combat en cours.');
    const mine = await teamOf(tx, userId, 'attack');
    if (!mine?.ready) throw new GameError(400, 'Compose d’abord ton équipe d’attaque.');
    // Nobody attacks without being open to attacks
    if (!(await teamOf(tx, userId, 'defense'))?.ready)
      throw new GameError(400, 'Compose d’abord ton équipe de défense.');
    const theirs = await teamOf(tx, opponentId, 'defense');
    if (!theirs?.ready || (await isAdminCached(opponentId)))
      throw new GameError(404, 'Cet adversaire n’est plus disponible.');
    await tx.insert(arenaScores).values({ userId, week }).onConflictDoNothing();
    const [score] = await tx
      .select()
      .from(arenaScores)
      .where(and(eq(arenaScores.userId, userId), eq(arenaScores.week, week)));
    const attacked = score!.day === day ? score!.attacked : [];
    if (attacked.length >= (await getArenaAttacksPerDay()))
      throw new GameError(400, 'Plus d’attaques aujourd’hui : reviens demain !');
    if (attacked.includes(opponentId)) throw new GameError(400, 'Tu l’as déjà affronté aujourd’hui.');
    await tx
      .update(arenaScores)
      .set({ day, attacked: [...attacked, opponentId] })
      .where(and(eq(arenaScores.userId, userId), eq(arenaScores.week, week)));

    const { mods, weather } = arenaBattleMods(
      mine.partner?.speciesId ?? null,
      theirs.partner?.speciesId ?? null,
    );
    const fresh = createArenaFight({
      teams: [
        mine.team.map(entrant(await movesetsOf(tx, userId))),
        theirs.team.map(entrant(await movesetsOf(tx, opponentId))),
      ],
      mods,
      weather,
      seed: Math.floor(cryptoRandom() * 2 ** 31),
    });
    // The partners are kept with the fight, for the statistics of what players use
    const state: FightState = {
      ...fresh,
      partners: [mine.partner?.speciesId ?? null, theirs.partner?.speciesId ?? null],
    };
    const [row] = await tx.insert(arenaFights).values({ userId, opponentId, state }).returning();
    return { fight: await viewOf(tx, row!), replayed: false };
  });
}

/** One turn of the running fight. A turn already played (a request sent twice) only shows where the fight stands. */
export async function playTurn(userId: string, turn: number, actions: ArenaAction[]) {
  await settleExpired();
  let over: string[] = [];
  const reply = await db.transaction(async (tx) => {
    await lockArena(tx);
    const [row] = await tx.select().from(arenaFights).where(eq(arenaFights.userId, userId));
    if (!row) throw new GameError(404, 'Ce combat est terminé.');
    const before = row.state as ArenaState3;
    if (turn !== before.turn) return { fight: await viewOf(tx, row), events: [], result: null };
    const { state, events } = playArenaTurn(before, actions);
    const next = { ...row, state };
    const view = await viewOf(tx, next);
    if (state.winner === null) {
      await tx.update(arenaFights).set({ state }).where(eq(arenaFights.userId, userId));
      return { fight: view, events, result: null };
    }
    over = [userId, row.opponentId];
    return { fight: view, events, result: await settle(tx, next, state.winner === 0, true) };
  });
  await titles(...over);
  return reply;
}

/** Gives up: the running fight is lost */
export async function forfeit(userId: string) {
  let over: string[] = [];
  const reply = await db.transaction(async (tx) => {
    await lockArena(tx);
    const [row] = await tx.select().from(arenaFights).where(eq(arenaFights.userId, userId));
    if (!row) throw new GameError(404, 'Ce combat est terminé.');
    over = [userId, row.opponentId];
    return { result: await settle(tx, row, false) };
  });
  await titles(...over);
  return reply;
}

/** Gives attacks of the day back (an admin's help): `amount` of them, or all; to one player, or to everybody */
export async function giveArenaAttacks(userId: string | null, amount: number | null) {
  const { season } = await currentSeason();
  const rows = await db
    .select()
    .from(arenaScores)
    .where(and(eq(arenaScores.week, season), userId ? eq(arenaScores.userId, userId) : sql`true`));
  let players = 0;
  for (const r of rows) {
    if (r.day !== parisDay(new Date()) || !r.attacked.length) continue;
    const attacked = amount === null ? [] : r.attacked.slice(0, Math.max(0, r.attacked.length - amount));
    await db
      .update(arenaScores)
      .set({ attacked })
      .where(and(eq(arenaScores.userId, r.userId), eq(arenaScores.week, season)));
    players++;
  }
  return { players };
}

/** The attacks a player used today */
export async function arenaAttacksOf(userId: string) {
  const { season } = await currentSeason();
  const [s] = await db
    .select()
    .from(arenaScores)
    .where(and(eq(arenaScores.userId, userId), eq(arenaScores.week, season)));
  return {
    used: s?.day === parisDay(new Date()) ? s.attacked.length : 0,
    perDay: await getArenaAttacksPerDay(),
  };
}
