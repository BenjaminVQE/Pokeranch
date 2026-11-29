import { and, count, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import {
  PVP,
  arenaBattleMods,
  arenaTalent,
  arenaTeamProblem,
  hasArenaTalent,
  mulberry32,
  simulateBattle,
  type ArenaTeamKind,
  type BattleMon,
  type SupportId,
} from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import { arenaScores, arenaTeams, battles, pokemonInstances, users, wallets } from '../../db/schema';
import { lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { withIdempotency } from '../../lib/idempotency';
import { cryptoRandom } from '../../lib/rng';
import { cosmeticsOf } from '../achievements/service';
import { notifyAchievements } from '../achievements/notify';
import { isAdminCached } from '../admin/access';
import { weekKey } from '../leaderboard/service';
import { nextDigReset, parisDay } from '../mining/service';
import { getBalls } from '../player/service';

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
    return m
      ? [
          {
            instanceId: m.id,
            speciesId: m.speciesId,
            shiny: m.isShiny,
            support: slot.support as SupportId | null,
          },
        ]
      : [];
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
    team: { instanceId: string; support: SupportId | null }[];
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
  const problem = arenaTeamProblem(
    data.team.map((m) => ({ speciesId: byId.get(m.instanceId)!.speciesId, support: m.support })),
  );
  if (problem) throw new GameError(400, problem);
  if (data.partnerInstanceId && !hasArenaTalent(byId.get(data.partnerInstanceId)!.speciesId))
    throw new GameError(400, 'Le talent de ce partenaire n’a pas d’effet en combat.');
  const set = { team: data.team, partnerInstanceId: data.partnerInstanceId, updatedAt: new Date() };
  await db
    .insert(arenaTeams)
    .values({ userId, kind: data.kind, ...set })
    .onConflictDoUpdate({ target: [arenaTeams.userId, arenaTeams.kind], set });
  return { ok: true };
}

/**
 * Closes the weeks that are over: their first ones get a podium (it grants the title). Done the first time somebody comes
 * after Monday, and safe to call at any moment.
 */
export async function closeArenaWeeks(week = weekKey()) {
  const open = and(lt(arenaScores.week, week), eq(arenaScores.closed, false));
  const [pending] = await db.select({ n: count() }).from(arenaScores).where(open);
  if (!pending?.n) return;
  const winners = await db.transaction(async (tx) => {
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
      if (n >= PVP.podium || r.points <= 0 || (await isAdminCached(r.userId))) continue;
      placed.set(r.week, n + 1);
      first.push(r.userId);
      await tx
        .update(arenaScores)
        .set({ podium: true })
        .where(and(eq(arenaScores.userId, r.userId), eq(arenaScores.week, r.week)));
    }
    await tx.update(arenaScores).set({ closed: true }).where(open);
    return first;
  });
  for (const id of new Set(winners)) await notifyAchievements(id).catch(() => undefined);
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
  const ranked = [];
  for (const r of rows)
    if (r.points > 0 && !(await isAdminCached(r.userId)))
      ranked.push({
        rank: ranked.length + 1,
        points: r.points,
        wins: r.wins,
        losses: r.losses,
        user: { id: r.userId, pseudo: r.pseudo, avatar: r.avatar, ...cosmeticsOf(r) },
      });
  return { top: ranked.slice(0, 20), me: ranked.find((r) => r.user.id === userId) ?? null };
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

export async function getArenaState(userId: string) {
  await closeArenaWeeks();
  const week = weekKey();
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
    attack: await view('attack'),
    defense: await view('defense'),
    points: score?.points ?? 0,
    wins: score?.wins ?? 0,
    losses: score?.losses ?? 0,
    attacksLeft: Math.max(0, PVP.attacksPerDay - attacked.length),
    resetsAt: nextDigReset().toISOString(),
    opponents: await opponentsFor(userId, week, score?.points ?? 0, attacked),
    ranking: await ranking(week, userId),
  };
}

const fighter = (m: {
  instanceId: string;
  speciesId: number;
  shiny: boolean;
  support: SupportId | null;
}): BattleMon => ({
  speciesId: m.speciesId,
  level: PVP.level,
  stars: 1,
  awakening: 0,
  shiny: m.shiny,
  instanceId: m.instanceId,
  support: m.support,
});

export async function attack(userId: string, opponentId: string, idempotencyKey: string) {
  if (opponentId === userId) throw new GameError(400, 'C’est ta propre équipe.');
  await closeArenaWeeks();
  return withIdempotency(userId, idempotencyKey, async (tx) => {
    await lockWallet(tx, userId);
    await lockArena(tx);
    const week = weekKey();
    const day = parisDay(new Date());
    const mine = await teamOf(tx, userId, 'attack');
    if (!mine?.ready) throw new GameError(400, 'Compose d’abord ton équipe d’attaque.');
    // Nobody attacks without being open to attacks
    if (!(await teamOf(tx, userId, 'defense'))?.ready)
      throw new GameError(400, 'Compose d’abord ton équipe de défense.');
    const theirs = await teamOf(tx, opponentId, 'defense');
    const [opponent] = await tx.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, opponentId));
    if (!theirs?.ready || !opponent || (await isAdminCached(opponentId)))
      throw new GameError(404, 'Cet adversaire n’est plus disponible.');
    await tx.insert(arenaScores).values({ userId, week }).onConflictDoNothing();
    const [score] = await tx
      .select()
      .from(arenaScores)
      .where(and(eq(arenaScores.userId, userId), eq(arenaScores.week, week)));
    const attacked = score!.day === day ? score!.attacked : [];
    if (attacked.length >= PVP.attacksPerDay)
      throw new GameError(400, 'Plus d’attaques aujourd’hui : reviens demain !');
    if (attacked.includes(opponentId)) throw new GameError(400, 'Tu l’as déjà affronté aujourd’hui.');

    const player = mine.team.map(fighter);
    const enemy = theirs.team.map(fighter);
    const { mods, weather } = arenaBattleMods(
      mine.partner?.speciesId ?? null,
      theirs.partner?.speciesId ?? null,
    );
    const seed = Math.floor(cryptoRandom() * 2 ** 31);
    const result = simulateBattle(player, enemy, seed, mods, weather);
    const won = result.winner === 0;
    const delta = won ? PVP.points.win : PVP.points.loss;
    const points = Math.max(0, score!.points + delta);
    await tx
      .update(arenaScores)
      .set({
        points,
        wins: score!.wins + (won ? 1 : 0),
        losses: score!.losses + (won ? 0 : 1),
        day,
        attacked: [...attacked, opponentId],
      })
      .where(and(eq(arenaScores.userId, userId), eq(arenaScores.week, week)));
    // The defender's score moves too (not for the fights of an admin, who is in no ranking)
    if (!(await isAdminCached(userId))) {
      const theirDelta = won ? PVP.points.beaten : PVP.points.defended;
      await tx
        .insert(arenaScores)
        .values({ userId: opponentId, week, points: Math.max(0, theirDelta) })
        .onConflictDoUpdate({
          target: [arenaScores.userId, arenaScores.week],
          set: { points: sql`greatest(0, ${arenaScores.points} + ${theirDelta})` },
        });
    }

    const partner = mine.partner ? { ...mine.partner, talent: arenaTalent(mine.partner.speciesId) } : null;
    const rewards = {
      won,
      xp: [],
      // The Arena pays nothing: only points for the ranking
      pokedollars: 0,
      balls: {},
      arenaPoints: points - score!.points,
      partner: partner
        ? { speciesId: partner.speciesId, stars: 1, talent: partner.talent.slug, weather }
        : null,
    };
    const [row] = await tx
      .insert(battles)
      .values({
        userId,
        mode: 'arena',
        ref: opponentId,
        seed,
        playerTeam: player,
        enemyTeam: enemy,
        winner: result.winner,
        rewards,
      })
      .returning({ id: battles.id });
    const [wallet] = await tx
      .select({ pokedollars: wallets.pokedollars })
      .from(wallets)
      .where(eq(wallets.userId, userId));
    return {
      battleId: row!.id,
      mode: 'arena' as const,
      ref: opponentId,
      opponent: opponent.pseudo,
      player,
      enemy,
      result,
      rewards,
      pokedollars: wallet!.pokedollars,
      balls: await getBalls(tx, userId),
      partner,
      replayed: false,
    };
  });
}
