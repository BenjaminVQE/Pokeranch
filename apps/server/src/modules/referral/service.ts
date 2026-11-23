import { and, count, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { BALL_TYPES, REFERRAL, type BallType } from '@pokeranch/shared';
import { db } from '../../db/client';
import { pokedexEntries, referrals, users } from '../../db/schema';
import { addBaies, addBalls, addPokedollars, lockWallet } from '../../lib/economy';
import { GameError } from '../../lib/errors';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Gift = { pokedollars: number; baies: number; balls: Record<string, number> };

async function give(tx: Tx, userId: string, g: Gift) {
  await lockWallet(tx, userId);
  if (g.pokedollars) await addPokedollars(tx, userId, g.pokedollars);
  if (g.baies) await addBaies(tx, userId, g.baies);
  for (const b of BALL_TYPES) if (g.balls[b]) await addBalls(tx, userId, b as BallType, g.balls[b]!);
}

/** The new player opened a sponsor's link: they get a welcome gift, and the sponsor is paid once they really play */
export async function claimReferral(userId: string, sponsorPseudo: string) {
  const pseudo = sponsorPseudo.trim();
  return db.transaction(async (tx) => {
    const [me] = await tx.select().from(users).where(eq(users.id, userId));
    if (!me) throw new GameError(404, 'Compte introuvable.');
    const [already] = await tx.select().from(referrals).where(eq(referrals.refereeId, userId));
    if (already) throw new GameError(409, 'Tu as déjà un parrain.');
    if (Date.now() - me.createdAt.getTime() > REFERRAL.claimDays * 86_400_000)
      throw new GameError(
        400,
        `Le lien de parrainage doit être utilisé dans les ${REFERRAL.claimDays} jours qui suivent la création du compte.`,
      );
    const [sponsor] = await tx
      .select()
      .from(users)
      .where(sql`lower(${users.pseudo}) = ${pseudo.toLowerCase()}`);
    if (!sponsor) throw new GameError(404, 'Ce parrain n’existe pas.');
    if (sponsor.id === userId) throw new GameError(400, 'Tu ne peux pas te parrainer toi-même.');
    const [{ n }] = (await tx
      .select({ n: count() })
      .from(referrals)
      .where(eq(referrals.referrerId, sponsor.id))) as [{ n: number }];
    if (n >= REFERRAL.maxPerSponsor) throw new GameError(400, 'Ce parrain a atteint sa limite de filleuls.');
    await tx.insert(referrals).values({ refereeId: userId, referrerId: sponsor.id });
    await give(tx, userId, REFERRAL.welcome);
    return { sponsor: sponsor.pseudo, welcome: REFERRAL.welcome };
  });
}

/** Pays the sponsors whose referral has caught enough Pokémon (checked for one sponsor, or for one new player) */
async function validate(who: { referrerId?: string; refereeId?: string }) {
  const cond = who.referrerId
    ? eq(referrals.referrerId, who.referrerId)
    : eq(referrals.refereeId, who.refereeId!);
  const pending = await db
    .select()
    .from(referrals)
    .where(and(cond, isNull(referrals.validatedAt)));
  for (const r of pending) {
    const [{ n }] = (await db
      .select({ n: count() })
      .from(pokedexEntries)
      .where(and(eq(pokedexEntries.userId, r.refereeId), eq(pokedexEntries.caught, true)))) as [
      { n: number },
    ];
    if (n < REFERRAL.validateCaught) continue;
    await db.transaction(async (tx) => {
      // Only the first one to flip validated_at pays
      const done = await tx
        .update(referrals)
        .set({ validatedAt: new Date() })
        .where(and(eq(referrals.refereeId, r.refereeId), isNull(referrals.validatedAt)))
        .returning({ id: referrals.refereeId });
      if (!done.length) return;
      await give(tx, r.referrerId, REFERRAL.reward);
      const [{ total }] = (await tx
        .select({ total: count() })
        .from(referrals)
        .where(and(eq(referrals.referrerId, r.referrerId), isNotNull(referrals.validatedAt)))) as [
        { total: number },
      ];
      const bonus = REFERRAL.milestones[total];
      if (bonus) await give(tx, r.referrerId, bonus);
    });
  }
}

/** What the sponsor page shows: the link pseudo, the filleuls and their progress, the rewards */
export async function getReferral(userId: string) {
  await validate({ referrerId: userId });
  await validate({ refereeId: userId });
  const [me] = await db.select({ pseudo: users.pseudo }).from(users).where(eq(users.id, userId));
  const kids = await db
    .select({
      pseudo: users.pseudo,
      id: users.id,
      validatedAt: referrals.validatedAt,
      createdAt: referrals.createdAt,
    })
    .from(referrals)
    .innerJoin(users, eq(users.id, referrals.refereeId))
    .where(eq(referrals.referrerId, userId));
  const caught = new Map<string, number>();
  for (const k of kids) {
    if (k.validatedAt) continue;
    const [{ n }] = (await db
      .select({ n: count() })
      .from(pokedexEntries)
      .where(and(eq(pokedexEntries.userId, k.id), eq(pokedexEntries.caught, true)))) as [{ n: number }];
    caught.set(k.id, n);
  }
  const [mine] = await db
    .select({ sponsor: users.pseudo, validatedAt: referrals.validatedAt })
    .from(referrals)
    .innerJoin(users, eq(users.id, referrals.referrerId))
    .where(eq(referrals.refereeId, userId));
  const validated = kids.filter((k) => k.validatedAt).length;
  return {
    pseudo: me?.pseudo ?? '',
    referrals: kids.map((k) => ({
      pseudo: k.pseudo,
      validated: !!k.validatedAt,
      caught: k.validatedAt ? REFERRAL.validateCaught : (caught.get(k.id) ?? 0),
    })),
    validated,
    sponsor: mine?.sponsor ?? null,
    config: {
      validateCaught: REFERRAL.validateCaught,
      reward: REFERRAL.reward,
      welcome: REFERRAL.welcome,
      maxPerSponsor: REFERRAL.maxPerSponsor,
      milestones: Object.entries(REFERRAL.milestones).map(([at, g]) => ({ at: Number(at), ...g })),
    },
  };
}
