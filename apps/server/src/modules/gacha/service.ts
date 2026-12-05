import { eq, sql } from 'drizzle-orm';
import { BALLS, WEEKLY, rollPulls, type BallType, type Rarity } from '@pokeranch/shared';
import { gachaLogs, gachaPity, pokemonInstances } from '../../db/schema';
import { addBalls, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { gameEvents } from '../../lib/events';
import { capWeeklyPoints } from '../leaderboard/service';
import { withIdempotency } from '../../lib/idempotency';
import { cryptoRandom } from '../../lib/rng';
import { getBalls } from '../player/service';
import { hasShinyCharm, registerCaughtMany } from '../pokedex/service';

export interface OpenedPull {
  instanceId: string;
  speciesId: number;
  rarity: string;
  shiny: boolean;
  pity: boolean;
  isNewSpecies: boolean;
  isNewShiny: boolean;
}

export async function openBalls(
  userId: string,
  ball: BallType,
  count: number,
  idempotencyKey: string,
  rand = cryptoRandom,
) {
  if (!BALLS[ball]) throw new GameError(400, 'Ball inconnue.');
  const result = await withIdempotency(userId, idempotencyKey, async (tx) => {
    await lockWallet(tx, userId);
    await addBalls(tx, userId, ball, -count);

    const [pityRow] = await tx.select().from(gachaPity).where(eq(gachaPity.userId, userId)).for('update');
    const charm = await hasShinyCharm(tx, userId);
    const { pulls, pityCounter } = rollPulls(ball, count, pityRow?.counter ?? 0, rand, charm);
    await tx
      .update(gachaPity)
      .set({ counter: pityCounter, totalOpened: sql`${gachaPity.totalOpened} + ${count}` })
      .where(eq(gachaPity.userId, userId));

    const instances = await tx
      .insert(pokemonInstances)
      .values(pulls.map((p) => ({ userId, speciesId: p.speciesId, isShiny: p.shiny })))
      .returning({ id: pokemonInstances.id });

    const allFlags = await registerCaughtMany(tx, userId, pulls);
    const opened: OpenedPull[] = [];
    for (const [i, p] of pulls.entries()) {
      const flags = allFlags[i]!;
      opened.push({
        instanceId: instances[i]!.id,
        speciesId: p.speciesId,
        rarity: p.rarity,
        shiny: p.shiny,
        pity: p.pity,
        ...flags,
      });
    }
    await tx.insert(gachaLogs).values(
      pulls.map((p, i) => ({
        userId,
        ballType: ball,
        speciesId: p.speciesId,
        isShiny: p.shiny,
        rarity: p.rarity,
        resultInstanceId: instances[i]!.id,
        rngAudit: { r: p.audit, pity: p.pity },
      })),
    );
    return { pulls: opened, pityCounter, balls: await getBalls(tx, userId), replayed: false };
  });

  if (!result.replayed) {
    const pullPoints = result.pulls.reduce(
      (s, p) =>
        s +
        WEEKLY.pointsPerPull[p.rarity as Rarity] +
        (p.shiny ? WEEKLY.pointsPerShiny : 0) +
        (p.isNewSpecies ? WEEKLY.pointsPerNewSpecies : 0),
      0,
    );
    gameEvents.emit('progress', {
      userId,
      // (capped per week: opening Balls cannot take over the ranking)
      weeklyPoints: await capWeeklyPoints(userId, 'pulls', pullPoints),
      newSpecies: result.pulls.filter((p) => p.isNewSpecies).map((p) => p.speciesId),
    });
    for (const p of result.pulls) {
      if (p.rarity === 'legendary' || p.rarity === 'mythical')
        gameEvents.emit('announce', {
          kind: 'legendary',
          userId,
          speciesId: p.speciesId,
          shiny: p.shiny,
          rarity: p.rarity,
        });
      else if (p.shiny) gameEvents.emit('announce', { kind: 'shiny', userId, speciesId: p.speciesId });
    }
  }
  return result;
}
