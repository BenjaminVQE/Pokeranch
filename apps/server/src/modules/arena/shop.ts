import { and, eq, gte, sql } from 'drizzle-orm';
import { FORM_ITEM_BY_SLUG, arenaFormPrice, arenaMarketStock } from '@pokeranch/shared';
import { arenaWallets } from '../../db/schema';
import { addFormItem } from '../../lib/economy';
import { GameError } from '../../lib/errors';
import { withIdempotency } from '../../lib/idempotency';
import { redis } from '../../lib/redis';
import { getArenaShop } from '../../lib/settings';
import { nextDigReset, parisDay } from '../mining/service';

/** What a player bought today at the stall, offer by offer */
const dayKey = (day: string, userId: string) => `arena:shop:day:${day}:${userId}`;

export interface MarketOffer {
  /** `form:<item>` */
  id: string;
  kind: 'form';
  /** The form item */
  slug: string;
  name: string;
  quantity: number;
  tokens: number;
  /** How many times it may be bought a day */
  limit: number;
  per: 'day';
  bought: number;
}

/** The market as one player sees it: everything on sale and what they already bought */
export async function shopView(userId: string) {
  const shop = await getArenaShop();
  const day = parisDay(new Date());
  const ofDay = await redis.hgetall(dayKey(day, userId));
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
  return { offers, renewsAt: nextDigReset().toISOString() };
}

/** Buys one offer of the market with Arena tokens */
export async function buyOffer(userId: string, offerId: string, idempotencyKey: string) {
  const { offers } = await shopView(userId);
  const offer = offers.find((o) => o.id === offerId);
  if (!offer) throw new GameError(400, 'Le marchand ne vend pas cela aujourd’hui.');
  const key = dayKey(parisDay(new Date()), userId);
  return withIdempotency(userId, idempotencyKey, async (tx) => {
    if (offer.limit > 0 && Number((await redis.hget(key, offer.id)) ?? 0) >= offer.limit)
      throw new GameError(400, 'Déjà acheté aujourd’hui : l’étal change demain.');
    // The tokens are taken only if the player has enough (two purchases at once cannot both pass)
    const [paid] = await tx
      .update(arenaWallets)
      .set({ tokens: sql`${arenaWallets.tokens} - ${offer.tokens}` })
      .where(and(eq(arenaWallets.userId, userId), gte(arenaWallets.tokens, offer.tokens)))
      .returning({ tokens: arenaWallets.tokens });
    if (!paid) throw new GameError(400, `Il te faut ${offer.tokens} jeton${offer.tokens > 1 ? 's' : ''}.`);
    await addFormItem(tx, userId, offer.slug, offer.quantity);
    await redis.hincrby(key, offer.id, 1);
    await redis.expire(key, 3 * 86_400);
    return { offer: offer.id, quantity: offer.quantity, tokens: paid.tokens, replayed: false };
  });
}
