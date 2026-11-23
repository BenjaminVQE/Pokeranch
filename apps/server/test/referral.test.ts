import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { REFERRAL } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { pokedexEntries, users, wallets } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import { claimReferral, getReferral } from '../src/modules/referral/service';

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});
const mk = async (pseudo: string) =>
  await upsertUser(`test:${randomUUID()}`, `${pseudo}${randomUUID().slice(0, 4)}`, null);
const money = async (id: string) =>
  (await db.select().from(wallets).where(eq(wallets.userId, id)))[0]!.pokedollars;
const catchSome = (id: string, n: number) =>
  db
    .insert(pokedexEntries)
    .values(Array.from({ length: n }, (_, i) => ({ userId: id, speciesId: i + 1, caught: true })));

describe('sponsorship', () => {
  it('welcomes the new player, pays the sponsor only once the filleul really plays, once', async () => {
    const sponsor = await mk('Parrain');
    const kid = await mk('Filleul');
    const before = await money(kid.id);
    await expect(claimReferral(kid.id, kid.pseudo)).rejects.toThrow(/toi-même/);
    await expect(claimReferral(kid.id, 'Inconnu-xyz')).rejects.toThrow(/n’existe pas/);
    const r = await claimReferral(kid.id, sponsor.pseudo.toUpperCase());
    expect(r.sponsor).toBe(sponsor.pseudo);
    expect(await money(kid.id)).toBe(before + REFERRAL.welcome.pokedollars);
    await expect(claimReferral(kid.id, sponsor.pseudo)).rejects.toThrow(/déjà un parrain/);

    const sBefore = await money(sponsor.id);
    await catchSome(kid.id, REFERRAL.validateCaught - 1);
    expect((await getReferral(sponsor.id)).validated).toBe(0);
    expect(await money(sponsor.id)).toBe(sBefore);
    await db.insert(pokedexEntries).values({ userId: kid.id, speciesId: 500, caught: true });
    const s = await getReferral(sponsor.id);
    expect(s.validated).toBe(1);
    expect(s.referrals[0]).toMatchObject({ pseudo: kid.pseudo, validated: true });
    expect(await money(sponsor.id)).toBe(sBefore + REFERRAL.reward.pokedollars);
    await getReferral(sponsor.id); // looking again pays nothing more
    await getReferral(kid.id);
    expect(await money(sponsor.id)).toBe(sBefore + REFERRAL.reward.pokedollars);
  });

  it('refuses an account that is too old', async () => {
    const sponsor = await mk('Parrain');
    const old = await mk('Ancien');
    await db
      .update(users)
      .set({ createdAt: new Date(Date.now() - (REFERRAL.claimDays + 1) * 86_400_000) })
      .where(eq(users.id, old.id));
    await expect(claimReferral(old.id, sponsor.pseudo)).rejects.toThrow(/jours/);
  });
});
