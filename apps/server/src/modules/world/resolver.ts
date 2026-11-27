import { randomInt } from 'node:crypto';
import { guardiansOf, holderOf, protectedAt } from './sanctuaries';
import { progressQuest } from './quests';
import { researchBonus, researchOfUser, travelSeconds } from './research';
import { and, eq, gt, inArray, lte, sql } from 'drizzle-orm';
import {
  BATTLE,
  WEEKLY,
  findRoute,
  portalJumps,
  reachOf,
  routeSeconds,
  WORLD,
  applyXp,
  gainsXp,
  armyLoad,
  barracksLevel,
  campTeam,
  worldPower,
  gatherSeconds,
  grassPokedollars,
  haulOf,
  loadForAmount,
  lootFrom,
  bossTeam,
  simulateBattle,
  worldTeam,
  storageLevels,
  yieldFromLoad,
  type BallType,
  type BattleMon,
  type Point,
  type WorldNodeType,
  bestLevel,
  dojoBoost,
  type TypeSlug,
  getSpecies,
  SANCTUARY,
} from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import {
  armies,
  battles,
  cities,
  pokemonInstances,
  users,
  worldCamps,
  worldNodes,
  bossEvents,
  claimedRewards,
  rallies,
  rallyMembers,
  worldReports,
  sanctuaries,
  guildMembers,
} from '../../db/schema';
import { evolveByLevel } from '../../lib/evolve';
import { applyBossDamage, tickBossEvents } from './bossEvents';
import { takeCampFatigue } from '../../lib/campFatigue';
import { trackFight } from '../../lib/usage';
import { tickCrystals } from '../raid/crystals';
import { isAdminCached } from '../admin/access';
import { redis } from '../../lib/redis';
import { addBalls, addBaies, addPokedollars, lockWallet } from '../../lib/economy';
import { gameEvents } from '../../lib/events';
import { getAwakeningTuning } from '../../lib/settings';
import { getIo } from '../chat/service';
import { grantWorldPoints } from '../leaderboard/service';
import { guildBonus } from '../guild/bonus';
import {
  armyPosition,
  armyReach,
  cityDefenders,
  effectiveBuildings,
  takeStoredLoot,
  releaseRally,
  FROM_POINT,
  loadArmies,
  sameGuild,
  sendHome,
  type ArmyMon,
  type ArmyRow,
} from './service';

const HOUR = 3_600_000;
const MIN = 60_000;

/** Something to tell a player (and the map) once the transaction is committed */
export interface Notice {
  userId: string;
  kind:
    | 'camp'
    | 'gather'
    | 'attack'
    | 'defense'
    | 'reinforce'
    | 'army'
    | 'field'
    | 'rally'
    | 'boss'
    | 'sanctuary'
    | 'milestone';
  title: string;
  /** Weekly leaderboard points earned by this event (`farm` ones are capped per week) */
  points?: { userId: string; amount: number; farm: boolean };
}

interface Outcome {
  processed: boolean;
  notices: Notice[];
}

const toBattleMon = (m: ArmyMon): BattleMon => ({
  speciesId: m.speciesId,
  level: m.level,
  stars: m.stars,
  awakening: m.awakening,
  shiny: m.shiny,
  instanceId: m.instanceId,
});

/**
 * Kill points: the levels of the enemy Pokémon put out of the fight, by kind of fight. They feed the ranking and pay
 * a reward once at each milestone.
 */
async function awardKills(tx: Tx, userId: string, levels: number, kind: 'pvp' | 'camp' | 'boss') {
  await progressQuest(tx, userId, 'kills', Math.round(levels));
  const pts = Math.round(levels * WORLD.kills[kind]);
  if (pts <= 0) return;
  const [row] = await tx
    .update(cities)
    .set({ killPoints: sql`${cities.killPoints} + ${pts}` })
    .where(eq(cities.userId, userId))
    .returning({ total: cities.killPoints });
  if (!row) return;
  if (!(await isAdminCached(userId))) await redis.zadd('lb:kills', row.total, userId);
  for (const m of WORLD.kills.milestones) {
    if (row.total - pts >= m.at || row.total < m.at) continue;
    const ins = await tx
      .insert(claimedRewards)
      .values({ userId, rewardKey: `kills:${m.at}` })
      .onConflictDoNothing()
      .returning({ k: claimedRewards.rewardKey });
    if (!ins.length) continue;
    for (const [b, n] of Object.entries(m.balls)) if (n) await addBalls(tx, userId, b as BallType, n);
    await report(tx, userId, 'milestone', { at: m.at, balls: m.balls });
  }
}

async function report(
  tx: Tx,
  userId: string,
  kind: Notice['kind'],
  data: Record<string, unknown>,
  battleId: number | null = null,
) {
  await tx.insert(worldReports).values({ userId, kind, data, battleId });
}

/** An attacking army, with the boost its owner's Dojo gives to the Pokémon of the chosen type */
async function attackers(tx: Tx, userId: string, mons: ArmyMon[], t: Date) {
  const team = worldTeam(mons.map(toBattleMon));
  const [city] = await tx.select({ type: cities.dojoType }).from(cities).where(eq(cities.userId, userId));
  const type = city?.type as TypeSlug | null | undefined;
  const level = type ? bestLevel(await effectiveBuildings(tx, userId, t), 'dojo') : 0;
  if (!type || !level) return team;
  return team.map((m) =>
    getSpecies(m.speciesId).types.includes(type) ? { ...m, boost: (m.boost ?? 1) * dojoBoost(level) } : m,
  );
}

/** XP for every Pokémon of an army, saved in the database */
async function grantXp(tx: Tx, mons: ArmyMon[], gained: number) {
  const out: {
    instanceId: string;
    speciesId: number;
    gained: number;
    levelBefore: number;
    levelAfter: number;
    evolvedTo?: number;
  }[] = [];
  const awakeTuning = await getAwakeningTuning();
  for (const m of mons) {
    // A Pokémon at the maximum level gains nothing more, unless a 6-star one fills its awakening gauge
    const mine = gainsXp(m.level, m.stars, m.awakening) ? gained : 0;
    const next = applyXp(m.level, m.xp, mine, { stars: m.stars, rank: m.awakening, tuning: awakeTuning });
    if (mine > 0)
      await tx
        .update(pokemonInstances)
        .set({ level: next.level, xp: next.xp })
        .where(eq(pokemonInstances.id, m.instanceId));
    const evolvedTo =
      mine > 0 && next.level > m.level
        ? await evolveByLevel(tx, m.instanceId, m.speciesId, next.level)
        : null;
    out.push({
      instanceId: m.instanceId,
      speciesId: m.speciesId,
      gained: mine,
      levelBefore: m.level,
      levelAfter: next.level,
      ...(evolvedTo ? { evolvedTo } : {}),
    });
  }
  return out;
}

/** The army goes home from `from`, leaving at `at` (what it carries stays with it) */
async function goHome(tx: Tx, a: ArmyRow, home: Point, from: Point, at: Date) {
  const road = findRoute(from, home, {
    ...(await armyReach(tx, a.id)),
    portals: portalJumps(a.route) > 0,
  }) ?? [from, home];
  const research = await researchOfUser(tx, a.userId, at);
  const arriveAt = new Date(at.getTime() + travelSeconds(routeSeconds(road), research) * 1000);
  await tx
    .update(armies)
    .set({
      route: road.length > 2 ? road : null,
      status: 'returning',
      fromX: from.x,
      fromY: from.y,
      toX: home.x,
      toY: home.y,
      departAt: at,
      arriveAt,
      nextEvent: 'home',
      nextEventAt: arriveAt,
      gatherStartedAt: null,
      gatherEndsAt: null,
    })
    .where(eq(armies.id, a.id));
}

async function battleRow(
  tx: Tx,
  userId: string,
  mode: string,
  ref: string,
  seed: number,
  player: BattleMon[],
  enemy: BattleMon[],
  winner: number,
  rewards: Record<string, unknown>,
) {
  const [row] = await tx
    .insert(battles)
    .values({ userId, mode, ref, seed, playerTeam: player, enemyTeam: enemy, winner, rewards })
    .returning({ id: battles.id });
  return row!.id;
}

// ---- Events ------------------------------------------------------------------------------------------------------

async function onArriveNode(
  tx: Tx,
  a: ArmyRow,
  mons: ArmyMon[],
  barracks: number,
  home: Point,
  t: Date,
): Promise<Notice[]> {
  const here = { x: a.toX, y: a.toY };
  const [node] = a.targetId
    ? await tx.select().from(worldNodes).where(eq(worldNodes.id, a.targetId)).for('update')
    : [];
  const fail = async (why: string) => {
    await goHome(tx, a, home, here, t);
    await report(tx, a.userId, 'gather', { ok: false, why, armySlot: a.slot });
    return [{ userId: a.userId, kind: 'gather', title: why } as Notice];
  };
  if (!node) return fail('Le site de récolte a disparu.');
  // A site that was depleted comes back at full strength once its timer is over
  let amount = node.amount;
  if (node.respawnAt && node.respawnAt.getTime() <= t.getTime()) {
    amount = WORLD.nodes.amount[node.type as WorldNodeType][node.level - 1]!;
    await tx.update(worldNodes).set({ amount, respawnAt: null }).where(eq(worldNodes.id, node.id));
  }
  if (amount <= 0) return fail('Le site était déjà épuisé.');
  if (node.gatheredBy && node.gatheredBy !== a.id) return fail('Une autre armée récoltait déjà ce site.');
  const type = node.type as WorldNodeType;
  const research = await researchOfUser(tx, a.userId, t);
  const load = Math.round(armyLoad(mons, barracks) * (1 + research.load));
  const possible = Math.min(amount, yieldFromLoad(type, node.level, load));
  if (possible <= 0) return fail('Cette armée ne peut rien porter.');
  const duration = Math.max(
    1,
    Math.round(gatherSeconds(loadForAmount(type, node.level, possible)) / (1 + research.harvest)),
  );
  const endsAt = new Date(t.getTime() + duration * 1000);
  await tx
    .update(worldNodes)
    .set({ amount: amount - possible, gatheredBy: a.id })
    .where(eq(worldNodes.id, node.id));
  await tx
    .update(armies)
    .set({
      status: 'gathering',
      fromX: here.x,
      fromY: here.y,
      carriedType: type,
      carriedAmount: possible,
      gatherStartedAt: t,
      gatherEndsAt: endsAt,
      nextEvent: 'gather_done',
      nextEventAt: endsAt,
    })
    .where(eq(armies.id, a.id));
  return [];
}

async function onGatherDone(tx: Tx, a: ArmyRow, home: Point, t: Date): Promise<Notice[]> {
  // Only a harvest that ran to its end counts: an army recalled early does not
  await progressQuest(tx, a.userId, 'gather', 1);
  const here = { x: a.toX, y: a.toY };
  if (a.targetId) {
    const [node] = await tx.select().from(worldNodes).where(eq(worldNodes.id, a.targetId)).for('update');
    if (node)
      await tx
        .update(worldNodes)
        .set({
          gatheredBy: null,
          respawnAt:
            node.amount <= 0 ? new Date(t.getTime() + WORLD.nodes.respawnMinutes * MIN) : node.respawnAt,
        })
        .where(eq(worldNodes.id, node.id));
  }
  await goHome(tx, a, home, here, t);
  return [];
}

async function onHome(tx: Tx, a: ArmyRow): Promise<Notice[]> {
  const notices: Notice[] = [];
  if (a.carriedType && a.carriedAmount > 0) {
    const [node] = a.targetId
      ? await tx.select({ level: worldNodes.level }).from(worldNodes).where(eq(worldNodes.id, a.targetId))
      : [];
    const bonus = await guildBonus(tx, a.userId);
    const amount = Math.floor(a.carriedAmount * (1 + bonus));
    const haul = haulOf(a.carriedType as WorldNodeType, node?.level ?? 1, amount);
    const got: { pokedollars?: number; baies?: number; balls?: { poke: number; great: number } } = {};
    if ('pokedollars' in haul && haul.pokedollars) {
      await addPokedollars(tx, a.userId, haul.pokedollars);
      got.pokedollars = haul.pokedollars;
    }
    if ('baies' in haul && haul.baies) {
      await addBaies(tx, a.userId, haul.baies);
      got.baies = haul.baies;
    }
    if ('balls' in haul && haul.balls) {
      if (haul.balls.poke) await addBalls(tx, a.userId, 'poke', haul.balls.poke);
      if (haul.balls.great) await addBalls(tx, a.userId, 'great', haul.balls.great);
      got.balls = haul.balls;
    }
    await report(tx, a.userId, 'gather', { ok: true, type: a.carriedType, armySlot: a.slot, bonus, ...got });
    notices.push({
      userId: a.userId,
      kind: 'gather',
      title: 'Ton armée est rentrée avec sa récolte.',
      points: {
        userId: a.userId,
        amount: WEEKLY.world.gather.base + WEEKLY.world.gather.perLevel * (node?.level ?? 1),
        farm: true,
      },
    });
  }
  await tx
    .update(armies)
    .set({
      status: 'home',
      departAt: null,
      arriveAt: null,
      targetKind: null,
      targetId: null,
      nextEvent: null,
      nextEventAt: null,
      carriedType: null,
      carriedAmount: 0,
      gatherStartedAt: null,
      gatherEndsAt: null,
    })
    .where(eq(armies.id, a.id));
  return notices;
}

async function onArriveCamp(tx: Tx, a: ArmyRow, mons: ArmyMon[], home: Point, t: Date): Promise<Notice[]> {
  const here = { x: a.toX, y: a.toY };
  const [camp] = a.targetId
    ? await tx.select().from(worldCamps).where(eq(worldCamps.id, a.targetId)).for('update')
    : [];
  if (!camp || (camp.defeatedUntil && camp.defeatedUntil.getTime() > t.getTime())) {
    await goHome(tx, a, home, here, t);
    await report(tx, a.userId, 'camp', {
      ok: false,
      why: 'Le camp avait déjà été vaincu.',
      armySlot: a.slot,
    });
    return [{ userId: a.userId, kind: 'camp', title: 'Le camp avait déjà été vaincu.' }];
  }
  const player = await attackers(tx, a.userId, mons, t);
  const enemy = worldTeam(campTeam(camp.level, camp.slot, camp.respawns));
  const seed = randomInt(0, 2 ** 31 - 1);
  const result = simulateBattle(player, enemy, seed);
  void trackFight(
    a.userId,
    mons.map((m) => m.speciesId),
  );
  const won = result.winner === 0;
  const defeated = result.kos[0]!.reduce((s, i) => s + enemy[i]!.level, 0);
  await awardKills(tx, a.userId, defeated, 'camp');
  if (won) await progressQuest(tx, a.userId, 'camps', 1);
  // Fatigue: the more the armies of this player fought camps lately, the less the camps give
  const { factor: tired } = await takeCampFatigue(a.userId, t);
  const { hunt } = await researchOfUser(tx, a.userId, t);
  const gained = Math.round(
    defeated *
      BATTLE.xpPerEnemyLevel *
      WORLD.camps.xpBonus *
      (won ? 1 : BATTLE.defeatXpFactor) *
      tired *
      (1 + hunt),
  );
  const xp = await grantXp(tx, mons, gained);
  const rewards: { pokedollars: number; balls: Partial<Record<BallType, number>> } = {
    pokedollars: 0,
    balls: {},
  };
  if (won) {
    const bonus = await guildBonus(tx, a.userId);
    rewards.pokedollars = Math.round(
      enemy.reduce((s, e) => s + grassPokedollars(e.level) * WORLD.camps.moneyFactor, 0) *
        (1 + bonus) *
        (1 + hunt) *
        tired,
    );
    if (rewards.pokedollars) await addPokedollars(tx, a.userId, rewards.pokedollars);
    for (let i = 0; i < enemy.length; i++) {
      if (randomInt(0, 1000) / 1000 < WORLD.camps.ballChance * tired) {
        const ball: BallType =
          camp.level >= WORLD.camps.ultraFromLevel && randomInt(0, 1000) / 1000 < WORLD.camps.ultraShare
            ? 'ultra'
            : camp.level >= WORLD.camps.greatFromLevel
              ? 'great'
              : 'poke';
        rewards.balls[ball] = (rewards.balls[ball] ?? 0) + 1;
      }
    }
    for (const [ball, n] of Object.entries(rewards.balls) as [BallType, number][])
      await addBalls(tx, a.userId, ball, n);
    await tx
      .update(worldCamps)
      .set({
        defeatedUntil: new Date(t.getTime() + WORLD.camps.respawnMinutes * MIN),
        respawns: camp.respawns + 1,
      })
      .where(eq(worldCamps.id, camp.id));
  }
  const battleId = await battleRow(tx, a.userId, 'camp', camp.id, seed, player, enemy, result.winner, {
    won,
    xp,
    ...rewards,
  });
  await report(
    tx,
    a.userId,
    'camp',
    {
      ok: true,
      won,
      campLevel: camp.level,
      armySlot: a.slot,
      xp,
      ...rewards,
      ...(tired < 1 ? { tired } : {}),
    },
    battleId,
  );
  await goHome(tx, a, home, here, t);
  return [
    {
      userId: a.userId,
      kind: 'camp',
      title: won ? 'Camp sauvage vaincu !' : 'Ton armée a été battue par un camp sauvage.',
      points: won
        ? {
            userId: a.userId,
            amount: Math.round((WEEKLY.world.camp.base + WEEKLY.world.camp.perLevel * camp.level) * tired),
            farm: true,
          }
        : undefined,
    },
  ];
}

async function onArriveCity(tx: Tx, a: ArmyRow, mons: ArmyMon[], home: Point, t: Date): Promise<Notice[]> {
  const here = { x: a.toX, y: a.toY };
  const defenderId = a.targetId;
  const [dCity] = defenderId ? await tx.select().from(cities).where(eq(cities.userId, defenderId)) : [];
  const back = async (why: string) => {
    await goHome(tx, a, home, here, t);
    await report(tx, a.userId, 'attack', { ok: false, why, armySlot: a.slot });
    return [{ userId: a.userId, kind: 'attack', title: why } as Notice];
  };
  if (!dCity || !defenderId) return back('Cette ville n’existe plus.');
  if (await sameGuild(tx, a.userId, defenderId))
    return back('Cette ville est celle d’un membre de ta guilde.');
  if (dCity.shieldUntil && dCity.shieldUntil.getTime() > t.getTime())
    return back('Cette ville est protégée par un bouclier.');

  // Defenders: the best Pokémon among the armies at home and the reinforcements (militia if none), with the Remparts
  const { team: enemy, buildings: dBuildings } = await cityDefenders(tx, defenderId, dCity, t);
  const player = await attackers(tx, a.userId, mons, t);
  const seed = randomInt(0, 2 ** 31 - 1);
  const result = simulateBattle(player, enemy, seed);
  void trackFight(
    a.userId,
    mons.map((m) => m.speciesId),
  );
  const won = result.winner === 0;
  const defeated = result.kos[0]!.reduce((s, i) => s + enemy[i]!.level, 0);
  await awardKills(tx, a.userId, defeated, 'pvp');
  // The defender earns points for the attackers they put out of the fight
  await awardKills(
    tx,
    defenderId,
    result.kos[1]!.reduce((s, i) => s + player[i]!.level, 0),
    'pvp',
  );
  const gained = Math.round(
    defeated * BATTLE.xpPerEnemyLevel * BATTLE.trainerXpBonus * (won ? 1 : BATTLE.defeatXpFactor),
  );
  const xp = await grantXp(tx, mons, gained);

  const loot: { pokedollars: number; baies: number; balls?: { poke: number; great: number } } = {
    pokedollars: 0,
    baies: 0,
  };
  if (won) {
    const wallet = await lockWallet(tx, defenderId);
    const take = lootFrom(wallet, dCity.level, storageLevels(dBuildings), researchBonus(dCity, t).vault);
    // What waits uncollected in the mines, fields and labs is stolen too (the defender keeps the rest there)
    const stored = await takeStoredLoot(tx, dBuildings, t);
    if (stored.pokedollars) await addPokedollars(tx, a.userId, stored.pokedollars);
    if (stored.baies) await addBaies(tx, a.userId, stored.baies);
    for (const b of ['poke', 'great'] as const)
      if (stored.balls[b]) await addBalls(tx, a.userId, b, stored.balls[b]);
    if (stored.balls.poke || stored.balls.great) loot.balls = stored.balls;
    if (take.pokedollars) {
      await addPokedollars(tx, defenderId, -take.pokedollars);
      await addPokedollars(tx, a.userId, take.pokedollars);
    }
    if (take.baies) {
      await addBaies(tx, defenderId, -take.baies);
      await addBaies(tx, a.userId, take.baies);
    }
    loot.pokedollars = take.pokedollars + stored.pokedollars;
    loot.baies = take.baies + stored.baies;
    await tx
      .update(cities)
      .set({ shieldUntil: new Date(t.getTime() + WORLD.city.shieldHoursAfterLoss * HOUR) })
      .where(eq(cities.userId, defenderId));
    await tx
      .update(cities)
      .set({ trophies: sql`${cities.trophies} + ${WORLD.trophies.win}` })
      .where(eq(cities.userId, a.userId));
  } else {
    await tx
      .update(cities)
      .set({ trophies: sql`${cities.trophies} + ${WORLD.trophies.defend}` })
      .where(eq(cities.userId, defenderId));
  }
  await dropShield(tx, a.userId, t);
  const [att] = await tx.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, a.userId));
  const [def] = await tx.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, defenderId));
  const battleId = await battleRow(tx, a.userId, 'raid', defenderId, seed, player, enemy, result.winner, {
    won,
    xp,
    ...loot,
  });
  await report(
    tx,
    a.userId,
    'attack',
    { ok: true, won, against: def?.pseudo, armySlot: a.slot, xp, ...loot },
    battleId,
  );
  await report(tx, defenderId, 'defense', { won: !won, by: att?.pseudo, ...loot }, battleId);
  await goHome(tx, a, home, here, t);
  return [
    {
      userId: a.userId,
      kind: 'attack',
      title: won ? `Tu as pillé la ville de ${def?.pseudo} !` : `Ton attaque contre ${def?.pseudo} a échoué.`,
      points: won ? { userId: a.userId, amount: WEEKLY.world.cityWin, farm: false } : undefined,
    },
    {
      userId: defenderId,
      kind: 'defense',
      title: won ? `${att?.pseudo} t’a attaqué et pillé !` : `Tu as repoussé l’attaque de ${att?.pseudo} !`,
      points: won ? undefined : { userId: defenderId, amount: WEEKLY.world.cityDefend, farm: false },
    },
  ];
}

/** A player who attacks loses their newcomer / post-defeat shield */
async function dropShield(tx: Tx, userId: string, t: Date) {
  await tx
    .update(cities)
    .set({ shieldUntil: null })
    .where(and(eq(cities.userId, userId), gt(cities.shieldUntil, t)));
}

/** The army reached a sanctuary: beating its guardians gives it to the guild, with this army's team as the new guard */
async function onArriveSanctuary(
  tx: Tx,
  a: ArmyRow,
  mons: ArmyMon[],
  home: Point,
  t: Date,
): Promise<Notice[]> {
  const here = { x: a.toX, y: a.toY };
  const back = async (why: string): Promise<Notice[]> => {
    await goHome(tx, a, home, here, t);
    await report(tx, a.userId, 'sanctuary', { ok: false, why, armySlot: a.slot });
    return [{ userId: a.userId, kind: 'sanctuary', title: why }];
  };
  const [shrine] = a.targetId
    ? await tx.select().from(sanctuaries).where(eq(sanctuaries.id, a.targetId)).for('update')
    : [];
  const [member] = await tx
    .select({ g: guildMembers.guildId })
    .from(guildMembers)
    .where(eq(guildMembers.userId, a.userId));
  if (!shrine) return back('Ce sanctuaire a disparu.');
  if (!member) return back('Il faut une guilde pour prendre un sanctuaire.');
  const holder = holderOf(shrine, t);
  if (holder === member.g) return back('Ta guilde tient déjà ce sanctuaire.');
  if (protectedAt(shrine, t)) return back('Ce sanctuaire vient d’être pris : il est encore protégé.');

  const name = SANCTUARY.names[shrine.slot] ?? 'Sanctuaire';
  const player = await attackers(tx, a.userId, mons, t);
  const enemy = worldTeam(guardiansOf(shrine, t));
  const seed = randomInt(0, 2 ** 31 - 1);
  const result = simulateBattle(player, enemy, seed);
  void trackFight(
    a.userId,
    mons.map((m) => m.speciesId),
  );
  const won = result.winner === 0;
  const defeated = result.kos[0]!.reduce((s, i) => s + enemy[i]!.level, 0);
  await awardKills(tx, a.userId, defeated, holder ? 'pvp' : 'camp');
  const xp = await grantXp(
    tx,
    mons,
    Math.round(defeated * BATTLE.xpPerEnemyLevel * BATTLE.trainerXpBonus * (won ? 1 : BATTLE.defeatXpFactor)),
  );
  // Taking it from another guild is an attack on players
  if (holder) await dropShield(tx, a.userId, t);
  if (won)
    await tx
      .update(sanctuaries)
      .set({
        guildId: member.g,
        capturedBy: a.userId,
        guardians: mons.map((m) => ({
          speciesId: m.speciesId,
          level: m.level,
          stars: m.stars,
          awakening: m.awakening,
          shiny: m.shiny,
        })),
        heldUntil: new Date(t.getTime() + SANCTUARY.holdHours * HOUR),
        protectedUntil: new Date(t.getTime() + SANCTUARY.protectHours * HOUR),
        captures: shrine.captures + 1,
      })
      .where(eq(sanctuaries.id, shrine.id));
  const battleId = await battleRow(tx, a.userId, 'camp', shrine.id, seed, player, enemy, result.winner, {
    won,
    xp,
  });
  await report(tx, a.userId, 'sanctuary', { ok: true, won, name, armySlot: a.slot, xp }, battleId);
  const notices: Notice[] = [
    {
      userId: a.userId,
      kind: 'sanctuary',
      title: won ? `${name} : ta guilde le tient !` : `${name} : les gardiens ont tenu.`,
    },
  ];
  if (won && holder && shrine.capturedBy) {
    const [att] = await tx.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, a.userId));
    await report(
      tx,
      shrine.capturedBy,
      'sanctuary',
      { ok: true, lost: true, name, by: att?.pseudo },
      battleId,
    );
    notices.push({ userId: shrine.capturedBy, kind: 'sanctuary', title: `${name} : ta guilde l’a perdu.` });
  }
  await goHome(tx, a, home, here, t);
  return notices;
}

/**
 * The army reached the spot where an enemy army was. If the foe has moved on, it keeps chasing (a few legs at most);
 * otherwise the two armies fight. The winner stays where it is; the loser runs home, and whatever it carried is taken.
 */
async function onArriveArmy(tx: Tx, a: ArmyRow, mons: ArmyMon[], home: Point, t: Date): Promise<Notice[]> {
  const here = { x: a.toX, y: a.toY };
  const stop = async (why: string) => {
    await tx
      .update(armies)
      .set({
        status: 'standing',
        fromX: here.x,
        fromY: here.y,
        nextEvent: null,
        nextEventAt: null,
        chaseLegs: 0,
      })
      .where(eq(armies.id, a.id));
    await report(tx, a.userId, 'field', { ok: false, why, armySlot: a.slot });
    return [{ userId: a.userId, kind: 'army', title: why } as Notice];
  };
  const foeId = a.targetId;
  if (!foeId) return stop('Cette armée a disparu.');
  const [foe] = await tx
    .select()
    .from(armies)
    .where(eq(armies.id, foeId))
    .for('update', { skipLocked: true });
  if (!foe) {
    const [exists] = await tx.select({ id: armies.id }).from(armies).where(eq(armies.id, foeId));
    if (!exists) return stop('Cette armée a disparu.');
    // Being resolved elsewhere: look again in a moment
    await tx
      .update(armies)
      .set({ nextEventAt: new Date(Math.max(t.getTime(), Date.now()) + 2000) })
      .where(eq(armies.id, a.id));
    return [];
  }
  const [foeCity] = await tx.select().from(cities).where(eq(cities.userId, foe.userId));
  if (!foeCity) return stop('Cette armée a disparu.');
  if (foe.status === 'home' || foe.status === 'garrison')
    return stop('Cette armée a trouvé refuge dans une ville.');
  if (await sameGuild(tx, a.userId, foe.userId))
    return stop('Cette armée est celle d’un membre de ta guilde.');
  if (foeCity.shieldUntil && foeCity.shieldUntil.getTime() > t.getTime())
    return stop('Cette armée est protégée par un bouclier.');
  const foeHome = { x: foeCity.x, y: foeCity.y };
  const foeAt = armyPosition(foe, foeHome, t);
  const gap = Math.hypot(foeAt.x - here.x, foeAt.y - here.y);
  if (gap > WORLD.field.catchRadius) {
    // It moved on: chase it
    const road = findRoute(here, foeAt, {
      ...reachOf(
        mons.map((m) => m.speciesId),
        foeCity.realm,
      ),
      portals: false,
    });
    if (!road) return stop('Ta cible est hors d’atteinte : aucun chemin ne mène jusqu’à elle.');
    if (a.chaseLegs >= WORLD.field.chaseMaxLegs) return stop('Ton armée a perdu la trace de sa cible.');
    const chase = await researchOfUser(tx, a.userId, t);
    const arriveAt = new Date(t.getTime() + travelSeconds(routeSeconds(road), chase) * 1000);
    await tx
      .update(armies)
      .set({
        fromX: here.x,
        fromY: here.y,
        toX: foeAt.x,
        toY: foeAt.y,
        departAt: t,
        arriveAt,
        route: road.length > 2 ? road : null,
        nextEvent: 'arrive',
        nextEventAt: arriveAt,
        chaseLegs: a.chaseLegs + 1,
      })
      .where(eq(armies.id, a.id));
    return [];
  }
  const foeMons = ((await loadArmies(tx, foe.userId)).find((x) => x.id === foe.id)?.mons ?? []) as ArmyMon[];
  if (!foeMons.length) return stop('Cette armée est vide.');

  const player = await attackers(tx, a.userId, mons, t);
  const enemy = worldTeam(foeMons.map(toBattleMon));
  const seed = randomInt(0, 2 ** 31 - 1);
  const result = simulateBattle(player, enemy, seed);
  const won = result.winner === 0;
  const beaten = (team: BattleMon[], kos: number[]) => kos.reduce((s, i) => s + team[i]!.level, 0);
  const factor = (w: boolean) =>
    BATTLE.xpPerEnemyLevel * BATTLE.trainerXpBonus * (w ? 1 : BATTLE.defeatXpFactor);
  const xp = await grantXp(tx, mons, Math.round(beaten(enemy, result.kos[0]!) * factor(won)));
  await grantXp(tx, foeMons, Math.round(beaten(player, result.kos[1]!) * factor(!won)));
  await awardKills(tx, a.userId, beaten(enemy, result.kos[0]!), 'pvp');
  await awardKills(tx, foe.userId, beaten(player, result.kos[1]!), 'pvp');
  await dropShield(tx, a.userId, t);

  const loot: { pokedollars?: number; baies?: number; balls?: { poke: number; great: number } } = {};
  if (won) {
    // The beaten army runs home; what it was carrying goes to the winner
    let amount = foe.carriedAmount;
    if (foe.status === 'gathering' && foe.gatherStartedAt && foe.gatherEndsAt) {
      const total = foe.gatherEndsAt.getTime() - foe.gatherStartedAt.getTime();
      amount = Math.floor(
        foe.carriedAmount *
          (total > 0 ? Math.min(1, Math.max(0, (t.getTime() - foe.gatherStartedAt.getTime()) / total)) : 1),
      );
    }
    const type = foe.carriedType as WorldNodeType | null;
    const [node] =
      foe.targetId && type
        ? await tx.select({ level: worldNodes.level }).from(worldNodes).where(eq(worldNodes.id, foe.targetId))
        : [];
    await sendHome(tx, foe, t, true);
    await tx.update(armies).set({ carriedType: null, carriedAmount: 0 }).where(eq(armies.id, foe.id));
    if (type && amount > 0) {
      const haul = haulOf(type, node?.level ?? 1, amount);
      if ('pokedollars' in haul && haul.pokedollars) {
        await addPokedollars(tx, a.userId, haul.pokedollars);
        loot.pokedollars = haul.pokedollars;
      }
      if ('baies' in haul && haul.baies) {
        await addBaies(tx, a.userId, haul.baies);
        loot.baies = haul.baies;
      }
      if ('balls' in haul && haul.balls) {
        if (haul.balls.poke) await addBalls(tx, a.userId, 'poke', haul.balls.poke);
        if (haul.balls.great) await addBalls(tx, a.userId, 'great', haul.balls.great);
        loot.balls = haul.balls;
      }
    }
    await tx
      .update(armies)
      .set({
        status: 'standing',
        fromX: here.x,
        fromY: here.y,
        nextEvent: null,
        nextEventAt: null,
        chaseLegs: 0,
      })
      .where(eq(armies.id, a.id));
  } else {
    await goHome(tx, a, home, here, t);
    await tx.update(armies).set({ chaseLegs: 0 }).where(eq(armies.id, a.id));
  }
  await tx
    .update(cities)
    .set({ trophies: sql`${cities.trophies} + ${WORLD.trophies.field}` })
    .where(eq(cities.userId, won ? a.userId : foe.userId));
  const [att] = await tx.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, a.userId));
  const [def] = await tx.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, foe.userId));
  const battleId = await battleRow(tx, a.userId, 'field', foe.userId, seed, player, enemy, result.winner, {
    won,
    xp,
    ...loot,
  });
  await report(
    tx,
    a.userId,
    'field',
    { ok: true, won, against: def?.pseudo, armySlot: a.slot, xp, ...loot },
    battleId,
  );
  await report(
    tx,
    foe.userId,
    'field',
    { ok: true, won: !won, by: att?.pseudo, defended: true, armySlot: foe.slot, ...loot },
    battleId,
  );
  return [
    {
      userId: a.userId,
      kind: 'army',
      title: won
        ? `Ton armée a battu celle de ${def?.pseudo} !`
        : `Ton armée a été battue par celle de ${def?.pseudo}.`,
      points: won ? { userId: a.userId, amount: WEEKLY.world.fieldWin, farm: false } : undefined,
    },
    {
      userId: foe.userId,
      kind: 'army',
      title: won
        ? `${att?.pseudo} a attaqué ton armée et l’a battue !`
        : `Ton armée a repoussé l’attaque de ${att?.pseudo} !`,
      points: won ? undefined : { userId: foe.userId, amount: WEEKLY.world.fieldWin, farm: false },
    },
  ];
}

async function onArriveAlly(tx: Tx, a: ArmyRow, home: Point, t: Date): Promise<Notice[]> {
  const here = { x: a.toX, y: a.toY };
  const ownerId = a.targetId;
  const [ally] = ownerId ? await tx.select().from(cities).where(eq(cities.userId, ownerId)) : [];
  const [{ g }] = (
    ownerId
      ? await tx
          .select({ g: sql<number>`count(*)::int` })
          .from(armies)
          .where(
            and(eq(armies.targetId, ownerId), eq(armies.targetKind, 'ally'), eq(armies.status, 'garrison')),
          )
      : [{ g: 0 }]
  ) as [{ g: number }];
  if (!ally || !ownerId || !(await sameGuild(tx, a.userId, ownerId)) || g >= WORLD.garrisonMax) {
    await goHome(tx, a, home, here, t);
    return [
      {
        userId: a.userId,
        kind: 'reinforce',
        title: 'Ton armée n’a pas pu rejoindre cette ville : elle rentre.',
      },
    ];
  }
  await tx
    .update(armies)
    .set({ status: 'garrison', fromX: here.x, fromY: here.y, nextEvent: null, nextEventAt: null })
    .where(eq(armies.id, a.id));
  const [me] = await tx.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, a.userId));
  await report(tx, ownerId, 'reinforce', { from: me?.pseudo });
  return [
    { userId: ownerId, kind: 'reinforce', title: `${me?.pseudo} envoie des renforts dans ta ville.` },
    { userId: a.userId, kind: 'army', title: 'Ton armée est arrivée en renfort.' },
  ];
}

// ---- Resolver ----------------------------------------------------------------------------------------------------

/** Handles the next due event of one army. The event is dated at its own time, not at "now". */
async function processArmy(tx: Tx, armyId: string, now: Date): Promise<Outcome> {
  const [a] = await tx.select().from(armies).where(eq(armies.id, armyId)).for('update', { skipLocked: true });
  if (!a || !a.nextEvent || !a.nextEventAt || a.nextEventAt.getTime() > now.getTime())
    return { processed: false, notices: [] };
  const t = a.nextEventAt;
  // Locks in one fixed order (sorted ids) when two wallets are involved
  const ids =
    a.nextEvent === 'arrive' && a.targetKind === 'city' && a.targetId
      ? [a.userId, a.targetId].sort()
      : [a.userId];
  for (const id of ids) await lockWallet(tx, id).catch(() => undefined);
  const [city] = await tx.select().from(cities).where(eq(cities.userId, a.userId));
  if (!city) return { processed: false, notices: [] };
  const [mine] = (await loadArmies(tx, a.userId)).filter((x) => x.id === a.id);
  const mons = (mine?.mons ?? []) as ArmyMon[];
  const home = { x: city.x, y: city.y };
  const barracks = barracksLevel(await effectiveBuildings(tx, a.userId, t));

  let notices: Notice[] = [];
  if (a.nextEvent === 'arrive') {
    if (!mons.length) {
      await goHome(tx, a, home, { x: a.toX, y: a.toY }, t);
    } else if (a.targetKind === 'node') notices = await onArriveNode(tx, a, mons, barracks, home, t);
    else if (a.targetKind === 'camp') notices = await onArriveCamp(tx, a, mons, home, t);
    else if (a.targetKind === 'city') notices = await onArriveCity(tx, a, mons, home, t);
    else if (a.targetKind === 'ally') notices = await onArriveAlly(tx, a, home, t);
    else if (a.targetKind === 'army') notices = await onArriveArmy(tx, a, mons, home, t);
    else if (a.targetKind === 'rally') notices = await onArriveRally(tx, a, home, t);
    else if (a.targetKind === 'boss') notices = await onArriveBoss(tx, a, mons, home, t);
    else if (a.targetKind === 'sanctuary') notices = await onArriveSanctuary(tx, a, mons, home, t);
    else if (a.targetKind === 'point') {
      // The army camps where it was sent and waits for the next order
      await tx
        .update(armies)
        .set({ status: 'standing', fromX: a.toX, fromY: a.toY, nextEvent: null, nextEventAt: null })
        .where(eq(armies.id, a.id));
      notices = [{ userId: a.userId, kind: 'army', title: 'Ton armée est arrivée à destination.' }];
    } else await goHome(tx, a, home, { x: a.toX, y: a.toY }, t);
  } else if (a.nextEvent === 'gather_done') notices = await onGatherDone(tx, a, home, t);
  else if (a.nextEvent === 'home') notices = await onHome(tx, a);
  else await tx.update(armies).set({ nextEvent: null, nextEventAt: null }).where(eq(armies.id, a.id));
  return { processed: true, notices };
}

/** Weekly points of the World, once the events are committed */
async function awardPoints(notices: Notice[]) {
  for (const n of notices) {
    if (!n.points) continue;
    const given = await grantWorldPoints(n.points.userId, n.points.amount, n.points.farm).catch(() => 0);
    // Same path as every other action: refreshes the player's scores and achievements
    if (given) gameEvents.emit('progress', { userId: n.points.userId, weeklyPoints: 0, newSpecies: [] });
  }
}

/** Tells the players concerned, and every connected map to refresh */
export function emitNotices(notices: Notice[]) {
  const io = getIo();
  if (!io) return;
  for (const n of notices) io.to(`user:${n.userId}`).emit('world:event', { kind: n.kind, title: n.title });
  if (notices.length) io.to('global').emit('world:dirty', {});
}

/**
 * Resolves everything that is due, oldest first. Each army is handled in its own transaction and a long-overdue
 * army goes through all its pending events (arrive → gather → home) in order.
 */
export async function resolveDue(now = new Date(), maxEvents = 500) {
  const all: Notice[] = [];
  let events = 0;
  // Rallies whose gathering time is over leave first; bosses come and go
  await launchDueRallies(now);
  await closeStaleRallies(now);
  await tickBossEvents(now);
  await tickCrystals(now);
  for (let pass = 0; pass < 50; pass++) {
    const due = await db
      .select({ id: armies.id })
      .from(armies)
      .where(lte(armies.nextEventAt, now))
      .orderBy(armies.nextEventAt)
      .limit(100);
    if (!due.length) break;
    let progressed = false;
    for (const { id } of due) {
      const out = await db.transaction((tx) => processArmy(tx, id, now));
      if (out.processed) {
        progressed = true;
        events++;
        all.push(...out.notices);
      }
      if (events >= maxEvents) break;
    }
    if (!progressed || events >= maxEvents) break;
  }
  emitNotices(all);
  await awardPoints(all);
  return all;
}

let timer: NodeJS.Timeout | null = null;
let running = false;

/** Resolves due events every second */
export function startWorldLoop(log: (msg: string) => void) {
  if (timer) return;
  timer = setInterval(() => {
    if (running) return;
    running = true;
    resolveDue()
      .catch((e) => log(`world resolver failed: ${e}`))
      .finally(() => {
        running = false;
      });
  }, 1000);
}

// ---- Guild rallies ----------------------------------------------------------------------------------------------------

/** The rallies whose gathering time is over set off: every committed army marches, as one, to the target */
async function launchDueRallies(now: Date) {
  const due = await db
    .select({ id: rallies.id })
    .from(rallies)
    .where(and(eq(rallies.status, 'gathering'), lte(rallies.startAt, now)));
  for (const { id } of due) await db.transaction((tx) => launchRally(tx, id));
}

/**
 * A rally on the road whose armies were all recalled (or lost) never gets to fight: once its arrival time is well past and
 * none of its armies is still marching, it is closed so that it does not stay in the guild's list for ever.
 */
async function closeStaleRallies(now: Date) {
  const stale = await db
    .select({ id: rallies.id })
    .from(rallies)
    .where(and(eq(rallies.status, 'marching'), lte(rallies.arriveAt, new Date(now.getTime() - 30_000))));
  for (const { id } of stale)
    await db.transaction(async (tx) => {
      const members = await tx
        .select({ armyId: rallyMembers.armyId })
        .from(rallyMembers)
        .where(eq(rallyMembers.rallyId, id));
      const [live] = members.length
        ? await tx
            .select({ id: armies.id })
            .from(armies)
            .where(
              and(
                inArray(
                  armies.id,
                  members.map((m) => m.armyId),
                ),
                eq(armies.status, 'marching'),
                eq(armies.targetId, id),
              ),
            )
            .limit(1)
        : [];
      if (!live) await releaseRally(tx, id, 'cancelled');
    });
}

async function launchRally(tx: Tx, id: string) {
  const [r] = await tx.select().from(rallies).where(eq(rallies.id, id)).for('update');
  if (!r || r.status !== 'gathering') return;
  const members = await tx.select().from(rallyMembers).where(eq(rallyMembers.rallyId, id));
  const [host] = await tx.select().from(cities).where(eq(cities.userId, r.hostUserId));
  let to: Point | null = null;
  if (r.targetKind === 'city') {
    const [c] = await tx.select().from(cities).where(eq(cities.userId, r.targetId));
    if (c) to = { x: c.x, y: c.y };
  } else {
    const [ev] = await tx
      .select()
      .from(bossEvents)
      .where(and(eq(bossEvents.id, r.targetId), eq(bossEvents.status, 'active')));
    if (ev && ev.endsAt.getTime() > r.startAt.getTime()) to = { x: ev.x, y: ev.y };
  }
  const speciesIds: number[] = [];
  for (const m of members) {
    const mine = (await loadArmies(tx, m.userId)).find((x) => x.id === m.armyId);
    speciesIds.push(...(mine?.mons.map((x) => x.speciesId) ?? []));
  }
  // The group goes where any of its Pokémon can (a Flying one carries the rally over the mountains)
  const from = host ? { x: host.x, y: host.y } : null;
  const road =
    from && to ? findRoute(from, to, { ...reachOf(speciesIds, host?.realm ?? 0), portals: false }) : null;
  if (!from || !to || !road) {
    await releaseRally(tx, id, 'cancelled');
    for (const m of members)
      await report(tx, m.userId, 'rally', {
        ok: false,
        why: 'Le ralliement a été annulé : la cible n’est plus accessible.',
      });
    return;
  }
  const arriveAt = new Date(r.startAt.getTime() + routeSeconds(road) * 1000);
  const rows = await tx
    .select()
    .from(armies)
    .where(
      inArray(
        armies.id,
        members.map((m) => m.armyId),
      ),
    );
  for (const a of rows) {
    // An army that was camping on the map leaves from there (it did not have to come home first)
    const own = a.nextEvent === FROM_POINT;
    let start = from;
    let way = road;
    if (own) {
      start = { x: a.fromX, y: a.fromY };
      const mine = (await loadArmies(tx, a.userId)).find((x) => x.id === a.id);
      const found = findRoute(start, to, {
        ...reachOf(mine?.mons.map((x) => x.speciesId) ?? [], host?.realm ?? 0),
        portals: false,
      });
      if (!found) {
        await tx
          .update(armies)
          .set({ status: 'standing', targetKind: null, targetId: null, nextEvent: null, nextEventAt: null })
          .where(eq(armies.id, a.id));
        await report(tx, a.userId, 'rally', {
          ok: false,
          why: 'Ton armée ne peut pas rejoindre la cible depuis sa position.',
        });
        continue;
      }
      way = found;
    }
    const arrives = own ? new Date(r.startAt.getTime() + routeSeconds(way) * 1000) : arriveAt;
    await tx
      .update(armies)
      .set({
        status: 'marching',
        fromX: start.x,
        fromY: start.y,
        toX: to.x,
        toY: to.y,
        departAt: r.startAt,
        arriveAt: arrives,
        route: way.length > 2 ? way : null,
        targetKind: 'rally',
        targetId: id,
        chaseLegs: 0,
        nextEvent: 'arrive',
        nextEventAt: arrives,
      })
      .where(eq(armies.id, a.id));
  }
  await tx.update(rallies).set({ status: 'marching', arriveAt }).where(eq(rallies.id, id));
}

/** The first army of a rally to arrive settles the whole fight for everyone */
async function onArriveRally(tx: Tx, a: ArmyRow, home: Point, t: Date): Promise<Notice[]> {
  const [r] = a.targetId
    ? await tx.select().from(rallies).where(eq(rallies.id, a.targetId)).for('update')
    : [];
  if (!r || r.status !== 'marching') {
    await goHome(tx, a, home, { x: a.toX, y: a.toY }, t);
    return [];
  }
  const members = await tx.select().from(rallyMembers).where(eq(rallyMembers.rallyId, r.id));
  const marching = await tx
    .select()
    .from(armies)
    .where(
      and(
        inArray(
          armies.id,
          members.map((m) => m.armyId),
        ),
        eq(armies.status, 'marching'),
      ),
    );
  const here = { x: a.toX, y: a.toY };
  const parts: { userId: string; army: ArmyRow; mons: ArmyMon[]; home: Point }[] = [];
  for (const army of marching) {
    const [c] = await tx.select().from(cities).where(eq(cities.userId, army.userId));
    const mons = ((await loadArmies(tx, army.userId)).find((x) => x.id === army.id)?.mons ?? []) as ArmyMon[];
    if (c && mons.length) parts.push({ userId: army.userId, army, mons, home: { x: c.x, y: c.y } });
  }
  const finish = async (notices: Notice[]) => {
    for (const p of parts) await goHome(tx, p.army, p.home, here, t);
    await tx.update(rallies).set({ status: 'done' }).where(eq(rallies.id, r.id));
    return notices;
  };
  const [hostRow] = await tx.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, r.hostUserId));

  // Wallets in a fixed order (everybody involved)
  const involved = [
    ...new Set([...parts.map((p) => p.userId), ...(r.targetKind === 'city' ? [r.targetId] : [])]),
  ].sort();
  for (const id of involved) await lockWallet(tx, id).catch(() => undefined);

  // The opponents
  let enemy: BattleMon[] = [];
  let dCity: typeof cities.$inferSelect | undefined;
  let dBuildings: Awaited<ReturnType<typeof effectiveBuildings>> = [];
  let boss: typeof bossEvents.$inferSelect | undefined;
  if (r.targetKind === 'city') {
    [dCity] = await tx.select().from(cities).where(eq(cities.userId, r.targetId));
    if (!dCity) {
      for (const p of parts)
        await report(tx, p.userId, 'rally', { ok: false, why: 'Cette ville n’existe plus.' });
      return finish([]);
    }
    if (dCity.shieldUntil && dCity.shieldUntil.getTime() > t.getTime()) {
      for (const p of parts)
        await report(tx, p.userId, 'rally', { ok: false, why: 'Cette ville est protégée par un bouclier.' });
      return finish([]);
    }
    const def = await cityDefenders(tx, r.targetId, dCity, t);
    enemy = def.team;
    dBuildings = def.buildings;
  } else {
    [boss] = await tx.select().from(bossEvents).where(eq(bossEvents.id, r.targetId)).for('update');
    if (!boss || boss.status !== 'active' || boss.endsAt.getTime() <= t.getTime()) {
      for (const p of parts)
        await report(tx, p.userId, 'rally', { ok: false, why: 'Le boss est parti ou a déjà été vaincu.' });
      return finish([]);
    }
    enemy = worldTeam(bossTeam(boss.seed, 0));
  }

  // One team: the strongest Pokémon of every committed army
  const pool = parts
    .flatMap((p) => p.mons.map((m) => ({ m, userId: p.userId })))
    .sort(
      (x, y) =>
        worldPower(y.m.speciesId, y.m.stars, y.m.level, y.m.awakening) -
        worldPower(x.m.speciesId, x.m.stars, x.m.level, x.m.awakening),
    )
    .slice(0, WORLD.rally.maxTeam);
  const player = worldTeam(pool.map((x) => toBattleMon(x.m)));
  const seed = randomInt(0, 2 ** 31 - 1);
  const result = simulateBattle(player, enemy, seed);
  const won = result.winner === 0;

  // Damage dealt by each Pokémon (the one on the field when the hit lands), then by each player
  const dmg = new Array(player.length).fill(0) as number[];
  const active: [number, number] = [0, 0];
  for (const e of result.events) {
    if (e.t === 'send') active[e.side] = e.slot;
    else if (e.t === 'hit' && e.side === 1) dmg[active[0]] = (dmg[active[0]] ?? 0) + e.dmg;
  }
  const byUser = new Map<string, number>();
  pool.forEach((x, i) => byUser.set(x.userId, (byUser.get(x.userId) ?? 0) + (dmg[i] ?? 0)));
  const total = [...byUser.values()].reduce((s, v) => s + v, 0);
  const shareOf = (u: string) => (total > 0 ? (byUser.get(u) ?? 0) / total : 1 / parts.length);
  const ranked = parts.map((p) => p.userId).sort((x, y) => (byUser.get(y) ?? 0) - (byUser.get(x) ?? 0));

  const defeated = result.kos[0]!.reduce((s, i) => s + enemy[i]!.level, 0);
  const gainedXp = Math.round(
    defeated * BATTLE.xpPerEnemyLevel * BATTLE.trainerXpBonus * (won ? 1 : BATTLE.defeatXpFactor),
  );
  const gains = new Map<
    string,
    { pokedollars: number; baies: number; balls: Partial<Record<BallType, number>> }
  >(parts.map((p) => [p.userId, { pokedollars: 0, baies: 0, balls: {} }]));
  if (won && r.targetKind === 'city' && dCity) {
    const wallet = await lockWallet(tx, r.targetId);
    const walletTake = lootFrom(
      wallet,
      dCity.level,
      storageLevels(dBuildings),
      researchBonus(dCity, t).vault,
    );
    if (walletTake.pokedollars) await addPokedollars(tx, r.targetId, -walletTake.pokedollars);
    if (walletTake.baies) await addBaies(tx, r.targetId, -walletTake.baies);
    // Plus what waits uncollected in the producers: the Balls go to the best fighter, the rest is shared with the money
    const stored = await takeStoredLoot(tx, dBuildings, t);
    const take = {
      pokedollars: walletTake.pokedollars + stored.pokedollars,
      baies: walletTake.baies + stored.baies,
    };
    for (const p of parts) {
      const g = gains.get(p.userId)!;
      g.pokedollars = Math.floor(take.pokedollars * shareOf(p.userId));
      g.baies = Math.floor(take.baies * shareOf(p.userId));
    }
    // What the shares leave out (rounding) goes to the best fighter
    const g0 = gains.get(ranked[0]!)!;
    g0.pokedollars += take.pokedollars - [...gains.values()].reduce((s, g) => s + g.pokedollars, 0);
    g0.baies += take.baies - [...gains.values()].reduce((s, g) => s + g.baies, 0);
    for (const b of ['poke', 'great'] as const)
      if (stored.balls[b]) g0.balls[b] = (g0.balls[b] ?? 0) + stored.balls[b];
    await tx
      .update(cities)
      .set({ shieldUntil: new Date(t.getTime() + WORLD.city.shieldHoursAfterLoss * HOUR) })
      .where(eq(cities.userId, r.targetId));
  }
  // A boss is not won in one fight: this rally takes off what it dealt, shared by each player's own damage
  let bossAfter: Awaited<ReturnType<typeof applyBossDamage>> | null = null;
  if (boss) {
    const dealt =
      result.hp[1]!.max.reduce((x, y) => x + y, 0) - result.hp[1]!.left.reduce((x, y) => x + y, 0);
    bossAfter = await applyBossDamage(
      tx,
      boss.id,
      new Map(parts.map((p) => [p.userId, Math.round(dealt * shareOf(p.userId))])),
      t,
    );
  }
  for (const p of parts) {
    const g = gains.get(p.userId)!;
    if (g.pokedollars) await addPokedollars(tx, p.userId, g.pokedollars);
    if (g.baies) await addBaies(tx, p.userId, g.baies);
    for (const [b, n] of Object.entries(g.balls)) if (n) await addBalls(tx, p.userId, b as BallType, n);
  }
  if (r.targetKind === 'city') {
    if (won)
      for (const p of parts)
        await tx
          .update(cities)
          .set({ trophies: sql`${cities.trophies} + ${WORLD.trophies.win}` })
          .where(eq(cities.userId, p.userId));
    else
      await tx
        .update(cities)
        .set({ trophies: sql`${cities.trophies} + ${WORLD.trophies.defend}` })
        .where(eq(cities.userId, r.targetId));
    await awardKills(
      tx,
      r.targetId,
      result.kos[1]!.reduce((s, i) => s + player[i]!.level, 0),
      'pvp',
    );
  }
  const battleId = await battleRow(
    tx,
    r.hostUserId,
    r.targetKind === 'city' ? 'raid' : 'boss',
    r.targetId,
    seed,
    player,
    enemy,
    result.winner,
    { won, rally: true },
  );
  const notices: Notice[] = [];
  const label =
    r.targetKind === 'city'
      ? ((await tx.select({ p: users.pseudo }).from(users).where(eq(users.id, r.targetId)))[0]?.p ?? '?')
      : 'le boss';
  for (const p of parts) {
    await dropShield(tx, p.userId, t);
    const xp = await grantXp(tx, p.mons, gainedXp);
    await awardKills(
      tx,
      p.userId,
      Math.round(defeated * shareOf(p.userId)),
      r.targetKind === 'city' ? 'pvp' : 'boss',
    );
    const g = gains.get(p.userId)!;
    await report(
      tx,
      p.userId,
      'rally',
      {
        ok: true,
        won: boss ? !!bossAfter?.defeated : won,
        against: label,
        boss: r.targetKind === 'boss',
        host: hostRow?.pseudo,
        share: Math.round(shareOf(p.userId) * 100),
        rank: ranked.indexOf(p.userId) + 1,
        of: ranked.length,
        xp,
        hpLeft: bossAfter?.hp,
        ...g,
      },
      battleId,
    );
    notices.push({
      userId: p.userId,
      kind: 'rally',
      title: boss
        ? bossAfter?.defeated
          ? 'Le boss est tombé !'
          : `Le ralliement a frappé le boss (il lui reste ${Math.round(((bossAfter?.hp ?? 0) / Math.max(1, bossAfter?.maxHp ?? 1)) * 100)} % de vie).`
        : won
          ? `Le ralliement a vaincu ${label} !`
          : `Le ralliement a échoué contre ${label}.`,
      points:
        won || boss
          ? {
              userId: p.userId,
              amount: r.targetKind === 'city' ? WEEKLY.world.cityWin : WEEKLY.world.fieldWin,
              farm: false,
            }
          : undefined,
    });
  }
  if (r.targetKind === 'city') {
    await report(
      tx,
      r.targetId,
      'defense',
      { won: !won, by: `${hostRow?.pseudo ?? '?'} et sa guilde`, ...(won ? gains.get(ranked[0]!) : {}) },
      battleId,
    );
    notices.push({
      userId: r.targetId,
      kind: 'defense',
      title: won ? `Un ralliement de guilde t’a pillé !` : 'Tu as repoussé un ralliement de guilde !',
    });
  }
  return finish(notices);
}

/** One army against the boss: the fight is full strength, and what it deals is taken off the boss's health pool */
async function onArriveBoss(tx: Tx, a: ArmyRow, mons: ArmyMon[], home: Point, t: Date): Promise<Notice[]> {
  const here = { x: a.toX, y: a.toY };
  const [boss] = a.targetId ? await tx.select().from(bossEvents).where(eq(bossEvents.id, a.targetId)) : [];
  if (!boss || boss.status !== 'active' || boss.endsAt.getTime() <= t.getTime()) {
    await goHome(tx, a, home, here, t);
    await report(tx, a.userId, 'boss', {
      ok: false,
      why: 'Le boss est parti ou a déjà été vaincu.',
      armySlot: a.slot,
    });
    return [{ userId: a.userId, kind: 'boss', title: 'Le boss est parti ou a déjà été vaincu.' }];
  }
  const player = worldTeam(mons.map(toBattleMon));
  const enemy = worldTeam(bossTeam(boss.seed, 0));
  const seed = randomInt(0, 2 ** 31 - 1);
  const result = simulateBattle(player, enemy, seed);
  const dealt = result.hp[1]!.max.reduce((x, y) => x + y, 0) - result.hp[1]!.left.reduce((x, y) => x + y, 0);
  const after = await applyBossDamage(tx, boss.id, new Map([[a.userId, dealt]]), t);
  const defeatedLevels = result.kos[0]!.reduce((s2, i) => s2 + enemy[i]!.level, 0);
  await awardKills(tx, a.userId, defeatedLevels, 'boss');
  const xp = await grantXp(
    tx,
    mons,
    Math.round(defeatedLevels * BATTLE.xpPerEnemyLevel * BATTLE.trainerXpBonus),
  );
  await dropShield(tx, a.userId, t);
  const battleId = await battleRow(tx, a.userId, 'boss', boss.id, seed, player, enemy, result.winner, {
    won: result.winner === 0,
    damage: dealt,
  });
  await report(
    tx,
    a.userId,
    'boss',
    {
      ok: true,
      hit: true,
      damage: dealt,
      hpLeft: after.hp,
      maxHp: after.maxHp,
      defeated: after.defeated,
      armySlot: a.slot,
      xp,
    },
    battleId,
  );
  await goHome(tx, a, home, here, t);
  const pct = Math.round((after.hp / Math.max(1, after.maxHp)) * 100);
  return [
    {
      userId: a.userId,
      kind: 'boss',
      title: after.defeated
        ? 'Le boss est tombé !'
        : `Ton armée a frappé le boss : il lui reste ${pct} % de vie.`,
      points: { userId: a.userId, amount: WEEKLY.world.fieldWin, farm: false },
    },
  ];
}
