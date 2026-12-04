import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { ARENA_REWARDS_DEFAULT, PVP, REROLL, defaultAttacks, rerollCost } from '@pokeranch/shared';
import { setArenaRewards } from '../src/lib/settings';
import { db, sql } from '../src/db/client';
import {
  arenaFights,
  arenaScores,
  arenaWallets,
  pokemonInstances,
  userAchievements,
  users,
  wallets,
} from '../src/db/schema';
import { currentSeason, setSeasonEnd } from '../src/modules/arena/season';
import { syncAchievements } from '../src/modules/achievements/service';
import {
  arenaAttacksOf,
  attack,
  giveArenaAttacks,
  closeArenaWeeks,
  forfeit,
  getArenaState,
  playTurn,
  reroll,
  setArenaTeam,
} from '../src/modules/arena/service';
import { arenaUsage } from '../src/modules/admin/service';

const newUser = async () => {
  const [u] = await db
    .insert(users)
    .values({ discordId: `test:${randomUUID()}`, pseudo: `A${randomUUID().slice(0, 8)}` })
    .returning({ id: users.id });
  await db.insert(wallets).values({ userId: u!.id, pokedollars: 0 });
  return u!.id;
};
const give = async (userId: string, speciesId: number, level = 5, stars = 1) =>
  (
    await db
      .insert(pokemonInstances)
      .values({ userId, speciesId, level, stars })
      .returning({ id: pokemonInstances.id })
  )[0]!.id;
const withTeam = async (species: number[], level = 5) => {
  const id = await newUser();
  const team = [];
  for (const s of species) team.push({ instanceId: await give(id, s, level) });
  for (const kind of ['attack', 'defense'] as const)
    await setArenaTeam(id, { kind, team, partnerInstanceId: null });
  return id;
};
const key = () => randomUUID();

describe('PvP Arena', () => {
  beforeAll(async () => {
    await sql`truncate users cascade`;
  });

  it('refuses a team that breaks the rules', async () => {
    const u = await newUser();
    const ids = [await give(u, 150), await give(u, 151), await give(u, 6)];
    await expect(
      setArenaTeam(u, {
        kind: 'attack',
        team: ids.map((instanceId) => ({ instanceId })),
        partnerInstanceId: null,
      }),
    ).rejects.toThrow(/Légendaire/);
    const other = await newUser();
    await expect(
      setArenaTeam(other, {
        kind: 'attack',
        team: ids.map((instanceId) => ({ instanceId })),
        partnerInstanceId: null,
      }),
    ).rejects.toThrow(/introuvable/);
  });

  it('is played turn by turn: it counts at once, both scores move at the end, and it pays nothing', async () => {
    // sturdy teams on both sides: the fight lasts several turns
    const a = await withTeam([143, 131, 80]);
    const b = await withTeam([242, 113, 208]);
    const state = await getArenaState(a);
    expect(state.opponents.map((o) => o.userId)).toContain(b);
    expect(state.fight).toBeNull();
    // the week ends on a Monday at midnight in Paris, within 7 days
    const end = new Date(state.weekEndsAt);
    expect(
      end.toLocaleString('en-GB', { timeZone: 'Europe/Paris', weekday: 'short', hour: '2-digit' }),
    ).toMatch(/Mon.*00/);
    expect(end.getTime() - Date.now()).toBeLessThanOrEqual(7 * 86_400_000);
    const k = key();
    const started = await attack(a, b, k);
    expect(started.fight.mine).toHaveLength(3);
    expect(started.fight.theirs.every((m) => m.choices.length === 0)).toBe(true);
    expect(((await attack(a, b, k)) as { replayed: boolean }).replayed).toBe(true);
    await expect(attack(a, b, key())).rejects.toThrow(/en cours/);
    const during = await getArenaState(a);
    expect(during.fight?.turn).toBe(1);
    expect(during.attacksLeft).toBe(PVP.attacksPerDay - 1);
    const one = await playTurn(a, 1, []);
    expect(one.events.length).toBeGreaterThan(0);
    // sending the same turn again plays nothing
    expect((await playTurn(a, 1, [])).events).toHaveLength(0);
    let last = one;
    for (let turn = 2; !last.result; turn++) last = await playTurn(a, turn, []);
    const { won, tokens } = last.result;
    expect(tokens).toBe(won ? PVP.tokens.win : PVP.tokens.loss);
    expect((await getArenaState(a)).tokens).toBe(tokens);
    expect((await getArenaState(a)).points).toBe(won ? PVP.points.win : 0);
    expect((await getArenaState(b)).points).toBe(won ? 0 : PVP.points.defended);
    await expect(attack(a, b, key())).rejects.toThrow(/déjà affronté/);
    const [w] = await db.select().from(wallets).where(eq(wallets.userId, a));
    expect(w!.pokedollars).toBe(0);
  });

  it('counts a fight given up or left too long as a defeat', async () => {
    const a = await withTeam([6, 9, 3]);
    const b = await withTeam([19, 10, 13]);
    const c = await withTeam([19, 10, 13]);
    await attack(a, b, key());
    expect((await forfeit(a)).result.won).toBe(false);
    await attack(a, c, key());
    await db
      .update(arenaFights)
      .set({ startedAt: new Date(Date.now() - (PVP.fightMinutes + 1) * 60_000) })
      .where(eq(arenaFights.userId, a));
    const state = await getArenaState(a);
    expect(state.fight).toBeNull();
    expect(state.losses).toBe(2);
    expect((await getArenaState(b)).points).toBe(PVP.points.defended);
  });

  it('attacks with the attack team a player’s defense team, and asks for both', async () => {
    const a = await withTeam([6, 9, 3]);
    const b = await withTeam([19, 10, 13]);
    const other = [];
    for (const s of [25, 133, 143]) other.push({ instanceId: await give(b, s) });
    await setArenaTeam(b, { kind: 'attack', team: other, partnerInstanceId: null });
    const { fight } = await attack(a, b, key());
    expect(fight.theirs.map((m) => m.speciesId)).toEqual([19, 10, 13]);
    const c = await newUser();
    const team = [];
    for (const s of [1, 4, 7]) team.push({ instanceId: await give(c, s) });
    await setArenaTeam(c, { kind: 'attack', team, partnerInstanceId: null });
    await expect(attack(c, b, key())).rejects.toThrow(/défense/);
  });

  it('rerolls for Pokédollars, keeps the result for the species and fights with it', async () => {
    const a = await withTeam([6, 9, 3]);
    const b = await withTeam([19, 10, 13]);
    await expect(reroll(a, 6, null, key())).rejects.toThrow(/Il te faut/);
    await db.update(wallets).set({ pokedollars: 1_000_000 }).where(eq(wallets.userId, a));
    const k = key();
    const r = await reroll(a, 6, null, k);
    expect(r.cost).toBe(REROLL.base);
    expect(r.attacks).not.toEqual(defaultAttacks(6));
    expect((await reroll(a, 6, null, k)).replayed).toBe(true);
    const keep = r.attacks[0]!;
    const again = await reroll(a, 6, keep, key());
    expect(again.attacks).toContain(keep);
    const [w] = await db.select().from(wallets).where(eq(wallets.userId, a));
    expect(w!.pokedollars).toBe(1_000_000 - REROLL.base - rerollCost(keep));
    // …or paid in tokens
    await expect(reroll(a, 6, null, key(), 'tokens')).rejects.toThrow(/jetons/);
    await db.insert(arenaWallets).values({ userId: a, tokens: 25 });
    const free = await reroll(a, 6, null, key(), 'tokens');
    expect(free.tokens).toBe(25 - REROLL.tokens.base);
    expect(free.pokedollars).toBe(w!.pokedollars);
    await expect(reroll(a, 150, null, key())).rejects.toThrow(/pas ce Pokémon/);
    await expect(reroll(a, 6, 'splash', key())).rejects.toThrow(/ne connaît pas/);
    expect((await getArenaState(a)).movesets['6']).toEqual(free.attacks);
    const { fight } = await attack(a, b, key());
    expect(fight.mine[0]!.choices).toEqual(free.attacks);
  });

  it('gives the league titles of a finished season, and the champion title to the first for the next season', async () => {
    const [a, b] = [await newUser(), await newUser()];
    const titlesOf = async (userId: string) =>
      (await db.select().from(userAchievements).where(eq(userAchievements.userId, userId)))
        .map((r) => r.achievementId)
        .filter((id) => id.startsWith('arena-'))
        .sort();
    const week = (w: string, points: [string, number][]) =>
      db.insert(arenaScores).values(points.map(([userId, p]) => ({ userId, week: w, points: p })));
    // nothing during the running season, whatever the points
    const running = (await currentSeason()).season;
    await week(running, [
      [a, 300],
      [b, 120],
    ]);
    await syncAchievements(a);
    expect(await titlesOf(a)).toEqual([]);
    // it ends (its scores are now of a past one): the leagues and the first get their titles for the next
    const move = (from: string, to: string) =>
      db
        .update(arenaScores)
        .set({ week: to })
        .where(and(eq(arenaScores.week, from), inArray(arenaScores.userId, [a, b])));
    await move(running, '2020-01-06');
    await closeArenaWeeks();
    await closeArenaWeeks();
    expect(await titlesOf(a)).toEqual(
      ['arena-champion', 'arena-league-bronze', 'arena-league-gold', 'arena-league-silver'].sort(),
    );
    expect(await titlesOf(b)).toEqual(['arena-league-bronze', 'arena-league-silver']);
    await db.update(users).set({ titleAchievement: 'arena-champion' }).where(eq(users.id, a));
    // the next one ends with another first, and without the former one: their titles go
    await week('2020-01-13', [[b, 500]]);
    await closeArenaWeeks();
    expect(await titlesOf(a)).toEqual([]);
    expect(await titlesOf(b)).toEqual(expect.arrayContaining(['arena-champion', 'arena-league-master']));
    const [u] = await db.select({ title: users.titleAchievement }).from(users).where(eq(users.id, a));
    expect(u!.title).toBeNull();
  });

  it('lets an admin move the end of the season and give attacks back', async () => {
    const a = await withTeam([6, 9, 3]);
    const b = await withTeam([19, 10, 13]);
    await attack(a, b, key());
    await forfeit(a);
    expect((await arenaAttacksOf(a)).used).toBe(1);
    await giveArenaAttacks(a, null);
    expect((await arenaAttacksOf(a)).used).toBe(0);
    expect((await getArenaState(a)).attacksLeft).toBe(PVP.attacksPerDay);
    // The admins set how many attacks a day there are, live
    const { setArenaAttacksPerDay } = await import('../src/lib/settings');
    await setArenaAttacksPerDay(8, a);
    await new Promise((r) => setTimeout(r, 0));
    const st = await getArenaState(a);
    expect(st.attacksPerDay).toBe(8);
    expect(st.attacksLeft).toBe(8);
    await setArenaAttacksPerDay(PVP.attacksPerDay, a);
    const before = await currentSeason();
    const end = new Date(Date.now() + 3 * 86_400_000);
    await setSeasonEnd(end, 3, a);
    expect(await currentSeason()).toMatchObject({
      season: before.season,
      endsAt: end.toISOString(),
      days: 3,
    });
    // once it is over, the next season starts, with an empty ranking
    const next = await currentSeason(new Date(end.getTime() + 1000));
    expect(next.season).toBe(end.toISOString());
    expect(new Date(next.endsAt).getTime()).toBe(end.getTime() + 3 * 86_400_000);
    expect((await getArenaState(a)).points).toBe(0);
  });
});

describe('PvP Arena: what players use', () => {
  it('counts the Pokémon, partners and attacks of the fights and of the defense teams', async () => {
    await sql`truncate users cascade`;
    const a = await withTeam([143, 9, 6]);
    const b = await withTeam([143, 3, 6]);
    await attack(a, b, key());
    await forfeit(a);

    // (every fight: an earlier test moved the season into the future)
    const fights = await arenaUsage({ side: 'attack', period: 'all' });
    expect(fights.sample).toBe(1);
    expect(fights.species.map((s) => s.key).sort((x, y) => x - y)).toEqual([6, 9, 143]);
    expect(fights.attacks.length).toBeGreaterThan(0);
    expect(fights.recent[0]).toMatchObject({ won: false, partner: null });

    const defense = await arenaUsage({ side: 'defense' });
    expect(defense.sample).toBe(2);
    expect(defense.species.find((s) => s.key === 143)).toMatchObject({ n: 2, players: 2 });
    expect((await arenaUsage({ side: 'defense', userId: b })).sample).toBe(1);
  });
});

describe('PvP Arena: the rewards of the ranks', () => {
  it('are those the admins set, and add up from Bronze to the rank reached', async () => {
    await sql`truncate users cascade`;
    const a = await newUser();
    await setArenaRewards(
      {
        ...ARENA_REWARDS_DEFAULT,
        'arena-league-bronze': { pokedollars: 100, balls: {}, tokens: 10 },
        'arena-league-silver': { pokedollars: 1000, balls: {}, tokens: 0 },
        'arena-champion': { pokedollars: 5000, balls: {}, tokens: 20 },
      },
      a,
    );
    await db.insert(arenaScores).values({ userId: a, week: '2020-01-06', points: 120 });
    await closeArenaWeeks();
    const [w] = await db.select().from(wallets).where(eq(wallets.userId, a));
    expect(w!.pokedollars).toBe(6100);
    // Arena tokens too, added up the same way
    const [t] = await db.select().from(arenaWallets).where(eq(arenaWallets.userId, a));
    expect(t!.tokens).toBe(30);
    await setArenaRewards(ARENA_REWARDS_DEFAULT, a);
  });
});

describe('PvP Arena: the market', () => {
  it('sells the form items of the day for tokens, once a day each, and nothing else', async () => {
    await sql`truncate users cascade`;
    const { ARENA_SHOP_DEFAULT, arenaMarketStock, arenaFormPrice } = await import('@pokeranch/shared');
    const { setArenaShop } = await import('../src/lib/settings');
    const { buyOffer, shopView } = await import('../src/modules/arena/shop');
    const { formItems } = await import('../src/db/schema');
    const { parisDay } = await import('../src/modules/mining/service');
    const u = await newUser();
    const shop = ARENA_SHOP_DEFAULT;
    await setArenaShop(shop, u);
    await db.insert(arenaWallets).values({ userId: u, tokens: 10 });
    // No Balls nor Baies at the market
    await expect(buyOffer(u, 'ball:great', key())).rejects.toThrow(/ne vend pas/);
    await expect(buyOffer(u, 'baies', key())).rejects.toThrow(/ne vend pas/);
    // Not enough tokens
    await expect(
      buyOffer(u, `form:${arenaMarketStock(parisDay(new Date()), shop.forms.stock)[0]}`, key()),
    ).rejects.toThrow(/Il te faut/);

    // The stall: the same items for everybody on a day, once a day each
    const stock = arenaMarketStock(parisDay(new Date()), shop.forms.stock);
    expect(stock).toHaveLength(shop.forms.stock);
    expect(new Set(stock).size).toBe(stock.length);
    expect(arenaMarketStock('2020-01-01', 6)).not.toEqual(arenaMarketStock('2020-01-02', 6));
    const item = stock[0]!;
    await db.update(arenaWallets).set({ tokens: 1000 }).where(eq(arenaWallets.userId, u));
    await buyOffer(u, `form:${item}`, key());
    await expect(buyOffer(u, `form:${item}`, key())).rejects.toThrow(/aujourd’hui/);
    const notToday = (await import('@pokeranch/shared')).FORM_ITEMS.find((i) => !stock.includes(i.slug))!;
    await expect(buyOffer(u, `form:${notToday.slug}`, key())).rejects.toThrow(/ne vend pas/);
    const owned = await db.select().from(formItems).where(eq(formItems.userId, u));
    expect(owned).toEqual([expect.objectContaining({ item, quantity: 1 })]);
    expect((await db.select().from(arenaWallets).where(eq(arenaWallets.userId, u)))[0]!.tokens).toBe(
      1000 - arenaFormPrice(shop, item),
    );
    const view = await shopView(u);
    expect(view.offers.find((o) => o.id === `form:${item}`)).toMatchObject({ bought: 1, per: 'day' });
    expect(view.offers.every((o) => o.kind === 'form')).toBe(true);
    await setArenaShop(ARENA_SHOP_DEFAULT, u);
  });
});
