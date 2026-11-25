import { and, eq } from 'drizzle-orm';
import { simulateBattle, type BattleMon } from '@pokeranch/shared';
import { db } from '../../db/client';
import { battles, worldReports } from '../../db/schema';
import { GameError } from '../../lib/errors';

/**
 * A world battle in the same shape as a PvE battle, so the battle window can replay it. Only the players who
 * were in it (the attacker, and the defender through their report) can see it. The fight is re-simulated from its seed.
 */
export async function getBattleForReplay(userId: string, battleId: number) {
  const [b] = await db.select().from(battles).where(eq(battles.id, battleId));
  if (!b) throw new GameError(404, 'Combat introuvable.');
  if (b.userId !== userId) {
    const [r] = await db
      .select({ id: worldReports.id })
      .from(worldReports)
      .where(and(eq(worldReports.battleId, battleId), eq(worldReports.userId, userId)));
    if (!r) throw new GameError(403, 'Ce combat ne te concerne pas.');
  }
  const player = b.playerTeam as BattleMon[];
  const enemy = b.enemyTeam as BattleMon[];
  const defender = b.userId !== userId;
  // A defender sees the fight from their side: their Pokémon on the player side
  const a = defender ? enemy : player;
  const z = defender ? player : enemy;
  const result = simulateBattle(a, z, b.seed);
  const rewards = b.rewards as Record<string, unknown>;
  return {
    battleId: b.id,
    mode: b.mode,
    ref: b.ref,
    player: a.map((m) => ({
      speciesId: m.speciesId,
      level: m.level,
      stars: m.stars,
      awakening: m.awakening ?? 0,
      shiny: !!m.shiny,
      instanceId: m.instanceId,
    })),
    enemy: z.map((m) => ({
      speciesId: m.speciesId,
      level: m.level,
      stars: m.stars,
      awakening: m.awakening ?? 0,
      shiny: !!m.shiny,
      instanceId: m.instanceId,
    })),
    result,
    rewards: {
      won: defender ? result.winner === 0 : !!rewards.won,
      xp: defender ? [] : (rewards.xp ?? []),
      pokedollars: defender ? 0 : (rewards.pokedollars ?? 0),
      balls: defender ? {} : (rewards.balls ?? {}),
    },
    pokedollars: 0,
    balls: { poke: 0, great: 0, ultra: 0, master: 0 },
    partner: null,
    replayed: true,
  };
}
