import { and, eq, gte, sql } from 'drizzle-orm';
import { BALL_TYPES, BALLS, FORM_ITEM_BY_SLUG, arenaFormPrice, arenaMarketStock } from '@pokeranch/shared';
import { arenaWallets } from '../../db/schema';
import { addBaies, addBalls, addFormItem } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { withIdempotency } from '../../lib/idempotency';
import { redis } from '../../lib/redis';
import { getArenaShop } from '../../lib/settings';
import { nextDigReset, parisDay } from '../mining/service';
import { currentSeason } from './season';

/** What a player bought this season (Balls, Baies) and today (the stall), offer by offer */
const seasonKey = (season: string, userId: string) => `arena:shop:${season}:${userId}`;
const dayKey = (day: string, userId: string) => `arena:shop:day:${day}:${userId}`;

export interface MarketOffer {
  /** `ball:<type>`, `baies` or `form:<item>` */
  id: string;
  kind: 'ball' | 'baies' | 'form';
  /** The Ball type or the form item */
  slug: string;
  name: string;
  quantity: number;
  tokens: number;
  /** How many times it may be bought (0 = no limit), per season or per day */
  limit: number;
  per: 'season' | 'day';
  bought: number;
}

/** The market as one player sees it: everything on sale and what they already bought */
export async function shopView(userId: string) {
  const [shop, { season }] = await Promise.all([getArenaShop(), currentSeason()]);
  const day = parisDay(new Date());
  const [ofSeason, ofDay] = await Promise.all([
    redis.hgetall(seasonKey(season, userId)),
    redis.hgetall(dayKey(day, userId)),
  ]);
  const offers: MarketOffer[] = [];
  if (shop.forms.enabled)
    for (const slug of arenaMarketStock(day, shop.forms.stock)) {
      const id = `form:${slug}`;
      offers.push({
        id,
        kind: 'form',
        slug,
        name: FORM_ITEM_BY_SLUG[slug]?.name ?? slug,
        quantity: 1,
        tokens: arenaFormPrice(shop, slug),
        limit: shop.forms.perDay,
        per: 'day',
        bought: Number(ofDay[id] ?? 0),
      });
    }
  if (shop.baies.enabled)
    offers.push({
      id: 'baies',
      kind: 'baies',
      slug: 'baies',
      name: 'Baies',
      quantity: shop.baies.quantity,
      tokens: shop.baies.tokens,
      limit: shop.baies.perSeason,
      per: 'season',
      bought: Number(ofSeason.baies ?? 0),
    });
  for (const b of BALL_TYPES) {
    const o = shop.balls[b];
    if (!o?.enabled) continue;
    const id = `ball:${b}`;
    offers.push({
      id,
      kind: 'ball',
      slug: b,
      name: BALLS[b].label,
      quantity: o.quantity,
      tokens: o.tokens,
      limit: o.perSeason,
      per: 'season',
      bought: Number(ofSeason[id] ?? 0),
    });
  }
  return { offers, renewsAt: nextDigReset().toISOString() };
}

/** Buys one offer of the market with Arena tokens */
export async function buyOffer(userId: string, offerId: string, idempotencyKey: string) {
  const { offers } = await shopView(userId);
  const offer = offers.find((o) => o.id === offerId);
  if (!offer) throw new GameError(400, 'Le marchand ne vend pas cela aujourd’hui.');
  const key =
    offer.per === 'day'
      ? dayKey(parisDay(new Date()), userId)
      : seasonKey((await currentSeason()).season, userId);
  return withIdempotency(userId, idempotencyKey, async (tx) => {
    if (offer.limit > 0 && Number((await redis.hget(key, offer.id)) ?? 0) >= offer.limit)
      throw new GameError(
        400,
        offer.per === 'day'
          ? 'Déjà acheté aujourd’hui : l’étal change demain.'
          : 'Tu as atteint la limite de cet achat pour cette saison.',
      );
    // The tokens are taken only if the player has enough (two purchases at once cannot both pass)
    const [paid] = await tx
      .update(arenaWallets)
      .set({ tokens: sql`${arenaWallets.tokens} - ${offer.tokens}` })
      .where(and(eq(arenaWallets.userId, userId), gte(arenaWallets.tokens, offer.tokens)))
      .returning({ tokens: arenaWallets.tokens });
    if (!paid) throw new GameError(400, `Il te faut ${offer.tokens} jeton${offer.tokens > 1 ? 's' : ''}.`);
    if (offer.kind === 'ball')
      await addBalls(tx, userId, offer.slug as (typeof BALL_TYPES)[number], offer.quantity);
    else if (offer.kind === 'baies') await addBaies(tx, userId, offer.quantity);
    else await addFormItem(tx, userId, offer.slug, offer.quantity);
    await redis.hincrby(key, offer.id, 1);
    await redis.expire(key, offer.per === 'day' ? 3 * 86_400 : 60 * 86_400);
    return { offer: offer.id, quantity: offer.quantity, tokens: paid.tokens, replayed: false };
  });
}
