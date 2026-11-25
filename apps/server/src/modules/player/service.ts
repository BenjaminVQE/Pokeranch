import { eq } from 'drizzle-orm';
import { BALL_TYPES, GACHA, ballsPrice, shinyChance, type BallType } from '@pokeranch/shared';
import { db, type Tx } from '../../db/client';
import { ballsInventory, gachaPity, wallets } from '../../db/schema';
import { addBalls, addPokedollars, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { withIdempotency } from '../../lib/idempotency';
import { getBallPrices, getDailyTuning } from '../../lib/settings';
import { hasShinyCharm } from '../pokedex/service';

export async function getBalls(tx: Tx | typeof db, userId: string): Promise<Record<BallType, number>> {
  const rows = await tx.select().from(ballsInventory).where(eq(ballsInventory.userId, userId));
  const out = Object.fromEntries(BALL_TYPES.map((b) => [b, 0])) as Record<BallType, number>;
  for (const r of rows) out[r.ballType as BallType] = r.quantity;
  return out;
}

export async function getPlayerState(userId: string) {
  const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, userId));
  const [pity] = await db.select().from(gachaPity).where(eq(gachaPity.userId, userId));
  if (!wallet) throw new GameError(404, 'Joueur introuvable.');
  const daily = await getDailyTuning();
  const nextDailyAt = wallet.lastDailyAt
    ? new Date(wallet.lastDailyAt.getTime() + daily.cooldownHours * 3600_000).toISOString()
    : null;
  return {
    pokedollars: wallet.pokedollars,
    baies: wallet.baies,
    balls: await getBalls(db, userId),
    pity: { counter: pity?.counter ?? 0, threshold: GACHA.pityThreshold },
    totalOpened: pity?.totalOpened ?? 0,
    nextDailyAt,
    dailyReward: { pokedollars: daily.pokedollars, balls: daily.balls },
    shinyCharm: await hasShinyCharm(db, userId),
    shinyOdds: Math.round(1 / shinyChance(await hasShinyCharm(db, userId))),
  };
}

export async function claimDaily(userId: string, idempotencyKey: string) {
  const DAILY = await getDailyTuning();
  return withIdempotency(userId, idempotencyKey, async (tx) => {
    const w = await lockWallet(tx, userId);
    const now = new Date();
    if (w.lastDailyAt && now.getTime() - w.lastDailyAt.getTime() < DAILY.cooldownHours * 3600_000)
      throw new GameError(400, 'Récompense quotidienne déjà récupérée.');
    await tx.update(wallets).set({ lastDailyAt: now }).where(eq(wallets.userId, userId));
    const pokedollars = await addPokedollars(tx, userId, DAILY.pokedollars);
    for (const b of BALL_TYPES) if (DAILY.balls[b] > 0) await addBalls(tx, userId, b, DAILY.balls[b]);
    return {
      reward: { pokedollars: DAILY.pokedollars, balls: DAILY.balls },
      pokedollars,
      balls: await getBalls(tx, userId),
      nextDailyAt: new Date(now.getTime() + DAILY.cooldownHours * 3600_000).toISOString(),
    };
  });
}

export async function buyBalls(userId: string, ball: BallType, quantity: number, idempotencyKey: string) {
  const price = (await getBallPrices())[ball];
  if (price === null) throw new GameError(400, 'Cette Ball ne peut pas être achetée.');
  const total = ballsPrice(price, quantity);
  return withIdempotency(userId, idempotencyKey, async (tx) => {
    await lockWallet(tx, userId);
    const pokedollars = await addPokedollars(tx, userId, -total);
    await addBalls(tx, userId, ball, quantity);
    return { pokedollars, balls: await getBalls(tx, userId), spent: total };
  });
}

/** Everything a player owns that is not a Pokémon: money, Balls, form items, and the Charme Chroma */
export async function getBag(userId: string) {
  const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, userId));
  if (!wallet) throw new GameError(404, 'Joueur introuvable.');
  const { getFormItems } = await import('../collection/service');
  return {
    pokedollars: wallet.pokedollars,
    baies: wallet.baies,
    balls: await getBalls(db, userId),
    formItems: await getFormItems(userId),
    shinyCharm: await hasShinyCharm(db, userId),
  };
}
