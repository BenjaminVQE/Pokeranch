import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { isReservedPseudo } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { ballsInventory, pokedexEntries, pokemonInstances, pveProgress, wallets } from '../src/db/schema';
import { redis } from '../src/lib/redis';
import { discordLinked, linkDiscord, setPseudo, upsertUser } from '../src/modules/auth/service';
import { openBalls } from '../src/modules/gacha/service';
import { equip, getAchievements, syncAchievements } from '../src/modules/achievements/service';
import { getProfile } from '../src/modules/profile/service';
import { getHistory, postMessage } from '../src/modules/chat/service';

const newUser = async () => (await upsertUser(`test:${randomUUID()}`, 'Gold', null)).id;

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('Discord achievement', () => {
  it('a Discord account gets the title and the gift once; a development login does not', async () => {
    // A fresh Discord-like id (a long number) on every run
    const snowflake = `9${String(Math.floor(Math.random() * 1e17)).padStart(17, '0')}`;
    const discord = (await upsertUser(snowflake, 'Dis', null)).id;
    const dev = (await upsertUser(`dev:${randomUUID()}`, 'Dev', null)).id;
    const before = (await db.select().from(wallets).where(eq(wallets.userId, discord)))[0]!.pokedollars;
    const r = await syncAchievements(discord);
    expect(r.unlocked).toContain('discord');
    const after = (await db.select().from(wallets).where(eq(wallets.userId, discord)))[0]!.pokedollars;
    expect(after - before).toBe(3000);
    const balls = await db.select().from(ballsInventory).where(eq(ballsInventory.userId, discord));
    expect(balls.find((b) => b.ballType === 'poke')!.quantity).toBeGreaterThanOrEqual(10);
    expect((await syncAchievements(discord)).unlocked).toEqual([]); // paid once
    expect((await syncAchievements(dev)).unlocked).not.toContain('discord');
    // The title can be equipped
    const list = await getAchievements(discord);
    expect(list.achievements.find((a) => a.id === 'discord')!.title).toBe('Wumpus');
  });
});

describe('Linking a Discord account', () => {
  const flake = () => `9${String(Math.floor(Math.random() * 1e17)).padStart(17, '0')}`;

  it('a linked Discord account signs in to the same player and earns the achievement', async () => {
    const player = await newUser();
    expect(await discordLinked(player)).toBe(false);
    expect((await syncAchievements(player)).unlocked).not.toContain('discord');
    const id = flake();
    await linkDiscord(player, id);
    expect(await discordLinked(player)).toBe(true);
    // Signing in with that Discord account gives the player they linked it to, pseudo untouched
    const again = await upsertUser(id, 'Autre nom', null);
    expect(again.id).toBe(player);
    expect(again.created).toBe(false);
    expect((await syncAchievements(player)).unlocked).toContain('discord');
    // Linking the same account again changes nothing; a second Discord account is refused
    await linkDiscord(player, id);
    await expect(linkDiscord(player, flake())).rejects.toThrow();
  });

  it('refuses a Discord account that already is a player of its own', async () => {
    const id = flake();
    await upsertUser(id, 'Existant', null);
    await expect(linkDiscord(await newUser(), id)).rejects.toThrow();
  });
});

describe('achievements', () => {
  it('unlocks reached achievements once', async () => {
    const u = await newUser();
    await openBalls(u, 'poke', 10, randomUUID());
    const first = await syncAchievements(u);
    expect(first.stats.totalOpened).toBe(10);
    await db.insert(pveProgress).values({ userId: u, gymBadges: 8 });
    const second = await syncAchievements(u);
    expect(second.unlocked).toEqual(expect.arrayContaining(['badges-1', 'badges-8']));
    expect((await syncAchievements(u)).unlocked).toEqual([]);
    const list = await getAchievements(u);
    expect(list.achievements.find((a) => a.id === 'badges-8')?.unlockedAt).not.toBeNull();
    expect(list.achievements.find((a) => a.id === 'league')).toMatchObject({
      current: 8,
      target: 13,
      unlockedAt: null,
    });
    // the title carries its ornament
    expect(list.titles.find((t) => t.id === 'badges-8')).toMatchObject({
      title: 'Maître des Arènes',
      ornament: 'neon',
    });
    expect(list.titles.find((t) => t.id === 'badges-1')?.ornament).toBeNull();
  });

  it('only unlocked titles can be equipped; the title shows its ornament everywhere', async () => {
    const u = await newUser();
    await expect(equip(u, { title: 'league' })).rejects.toThrow(/non débloqué/);
    await db.insert(pveProgress).values({ userId: u, gymBadges: 8 });
    await syncAchievements(u);
    await equip(u, { title: 'badges-8' });
    const p = await getProfile(u);
    expect(p.user.title).toEqual({
      text: 'Maître des Arènes',
      tier: 'gold',
      ornament: 'neon',
      elite: false,
      ball: null,
    });
    await postMessage(u, 'Salut !');
    const h = await getHistory();
    expect(h.at(-1)?.user?.title?.ornament).toBe('neon');
    await equip(u, { title: null });
    expect((await getProfile(u)).user.title).toBeNull();
  });

  it('pays the reward once, even with concurrent syncs', async () => {
    const { rewardOf } = await import('@pokeranch/shared');
    const { getPlayerState } = await import('../src/modules/player/service');
    const u = await newUser();
    await db.insert(pokemonInstances).values({ userId: u, speciesId: 3, stars: 3, level: 5 });
    const before = await getPlayerState(u);
    const rs = await Promise.all([syncAchievements(u), syncAchievements(u), syncAchievements(u)]);
    expect(rs.flatMap((r) => r.unlocked)).toEqual(['stars-3']); // unlocked exactly once overall
    const after = await getPlayerState(u);
    const r = rewardOf({ id: 'stars-3' });
    expect(r.pokedollars).toBeGreaterThan(0);
    expect(after.pokedollars).toBe(before.pokedollars + r.pokedollars);
    // its Balls are paid too
    for (const [b, n] of Object.entries(r.balls))
      expect(after.balls[b as keyof typeof after.balls]).toBe(
        before.balls[b as keyof typeof before.balls] + n!,
      );
    expect((await syncAchievements(u)).unlocked).toEqual([]);
  });

  it('rewards are mixed: some only money/Balls, some only a title, harder ones pay more kinds', async () => {
    const { ACHIEVEMENTS, LEGEND_GROUPS, rewardOf } = await import('@pokeranch/shared');
    const kinds = (a: (typeof ACHIEVEMENTS)[number]) => {
      const r = rewardOf(a);
      return (a.title ? 1 : 0) + (r.pokedollars > 0 ? 1 : 0) + (Object.keys(r.balls).length > 0 ? 1 : 0);
    };
    // every achievement gives something
    for (const a of ACHIEVEMENTS) expect(kinds(a)).toBeGreaterThan(0);
    // all three combinations exist
    expect(ACHIEVEMENTS.some((a) => !a.title)).toBe(true); // money / Balls only
    expect(ACHIEVEMENTS.some((a) => a.title && kinds(a) === 1)).toBe(true); // title only
    expect(ACHIEVEMENTS.some((a) => kinds(a) === 3)).toBe(true); // title + money + Balls
    // difficulty: the average number of reward kinds grows with the tier
    const avg = (tier: string) => {
      // the Legendary-group titles and the Arena's are title-only by design: they are left out of this comparison
      const l = ACHIEVEMENTS.filter(
        (a) =>
          a.tier === tier &&
          !a.id.startsWith('arena-') &&
          !LEGEND_GROUPS.some((g) => `legend-${g.id}` === a.id),
      );
      return l.reduce((s, a) => s + kinds(a), 0) / l.length;
    };
    expect(avg('bronze')).toBeLessThan(avg('silver') + 0.01);
    expect(avg('silver')).toBeLessThan(avg('gold') + 0.01);
    expect(avg('gold')).toBeLessThan(avg('legendary') + 0.01);
    expect(avg('legendary')).toBeGreaterThanOrEqual(2.5);
    // ornaments only come with a title; Silver and above have one
    for (const a of ACHIEVEMENTS) {
      if (!a.title) expect(a.ornament).toBeUndefined();
      // (the Arena's Bronze title wears its Ball)
      else if (a.tier === 'bronze' && a.category !== 'PvP') expect(a.ornament).toBeUndefined();
      else if (a.tier !== 'bronze') expect(a.ornament).toBeDefined();
    }
  });

  it('an achievement without a title cannot be equipped', async () => {
    const u = await newUser();
    await db.insert(pokemonInstances).values({ userId: u, speciesId: 3, stars: 3, level: 5 });
    await syncAchievements(u);
    await expect(equip(u, { title: 'stars-3' })).rejects.toThrow(/non débloqué/);
  });

  it('stars & level achievements read the collection', async () => {
    const u = await newUser();
    await db.insert(pokemonInstances).values({ userId: u, speciesId: 3, stars: 6, level: 100 });
    const { unlocked } = await syncAchievements(u);
    expect(unlocked).toEqual(expect.arrayContaining(['stars-3', 'stars-6', 'level-100']));
    void eq;
  });
});

describe('title styles', () => {
  it('only the hardest achievements are elite (the hardest ones, « all shiny », the whole Extreme mode and the last awakening ranks), and all of them are legendary', async () => {
    const { ACHIEVEMENTS } = await import('@pokeranch/shared');
    const elite = ACHIEVEMENTS.filter((a) => a.elite);
    expect(elite.map((a) => a.id).sort()).toEqual([
      'awaken-5',
      'awaken-team-5',
      'charm',
      'dex-all',
      'extreme-all',
      'hard-all',
      'leagues-all',
      'open-5000',
      'shiny-all',
      'tower-100',
    ]);
    expect(elite.every((a) => a.tier === 'legendary')).toBe(true);
  });
});

describe('Ball titles', () => {
  it('the harder the Ball-opening title, the better the Ball shown in it', async () => {
    const { ACHIEVEMENTS } = await import('@pokeranch/shared');
    const balls = ACHIEVEMENTS.filter((a) => a.ball).sort((a, b) => a.target - b.target);
    expect(balls.map((a) => [a.title, a.tier, a.ball])).toEqual([
      ['Lanceur de Balls', 'bronze', 'poke'],
      ['Accro aux Balls', 'silver', 'great'],
      ['Magnat des Balls', 'gold', 'ultra'],
      ['Seigneur des Balls', 'legendary', 'master'],
    ]);
  });

  it('Legendary-group titles pay nothing but the title, and unlock when every species of the group is caught', async () => {
    const { ACHIEVEMENTS, LEGEND_GROUPS, rewardOf } = await import('@pokeranch/shared');
    const g = LEGEND_GROUPS.find((x) => x.id === 'eon')!;
    const a = ACHIEVEMENTS.find((x) => x.id === 'legend-eon')!;
    expect(a.title).toBe(g.title);
    expect(rewardOf(a)).toEqual({ pokedollars: 0, balls: {} });
    const u = await newUser();
    await db.insert(pokemonInstances).values({ userId: u, speciesId: g.species[0]!, level: 5 });
    await db.insert(pokedexEntries).values({ userId: u, speciesId: g.species[0]!, seen: true, caught: true });
    expect((await syncAchievements(u)).unlocked).not.toContain('legend-eon');
    await db.insert(pokedexEntries).values({ userId: u, speciesId: g.species[1]!, seen: true, caught: true });
    expect((await syncAchievements(u)).unlocked).toContain('legend-eon');
  });
});

describe('Reserved pseudos', () => {
  it('names that look like staff are refused to players, with or without tricks', async () => {
    for (const p of ['[ADMIN]', 'Admin', 'xX_4dm1n_Xx', 'Modo-Léa', 'PokéRanch', 'STAFF']) {
      expect(isReservedPseudo(p), p).toBe(true);
    }
    for (const p of ['Sacha', 'Pikachu42', 'Madmax']) expect(isReservedPseudo(p), p).toBe(false);
    const provisional = (
      await upsertUser(`9${String(Math.floor(Math.random() * 1e17)).padStart(17, '0')}`, 'Dresseur1234')
    ).id;
    await expect(setPseudo(provisional, '[ADMIN]')).rejects.toThrow();
    await expect(setPseudo(provisional, 'Sacha')).resolves.toEqual({ pseudo: 'Sacha' });
  });
});

describe('Hard mode achievements', () => {
  it('one per region, unlocked by the Hard Arenas of that region, plus one for all of them', async () => {
    const { ACHIEVEMENTS, GYMS, REGION_END, REGION_NAMES, rewardOf } = await import('@pokeranch/shared');
    const hard = ACHIEVEMENTS.filter((a) => a.id.startsWith('hard-'));
    expect(hard).toHaveLength(REGION_NAMES.length + 1);
    expect(hard.every((a) => a.title && a.ornament && rewardOf(a).balls.master)).toBe(true);
    const u = await newUser();
    await db.insert(pveProgress).values({ userId: u, gymBadges: GYMS.length, hardBadges: REGION_END[1]! });
    const { unlocked } = await syncAchievements(u);
    expect(unlocked).toEqual(expect.arrayContaining(['hard-r0', 'hard-r1']));
    expect(unlocked).not.toContain('hard-r2');
    expect(unlocked).not.toContain('hard-all');
    await db.update(pveProgress).set({ hardBadges: GYMS.length }).where(eq(pveProgress.userId, u));
    const more = await syncAchievements(u);
    expect(more.unlocked).toContain('hard-all');
    expect(more.unlocked).toContain('hard-r8');
  });
});

describe('Extreme mode and awakening achievements', () => {
  const seed = async (u: string, ranks: number[], extreme: number) => {
    if (ranks.length)
      await db
        .insert(pokemonInstances)
        .values(ranks.map((awakening) => ({ userId: u, speciesId: 150, level: 100, stars: 6, awakening })));
    await db
      .insert(pveProgress)
      .values({ userId: u, extremeBadges: extreme })
      .onConflictDoUpdate({ target: pveProgress.userId, set: { extremeBadges: extreme } });
  };

  it('unlocks the Extreme ones with the Extreme Arenas beaten, with their titles and rewards, once', async () => {
    const { ACHIEVEMENT_BY_ID, GYMS, REGION_END } = await import('@pokeranch/shared');
    const u = await newUser();
    await seed(u, [], REGION_END[1]!); // Kanto and Johto done in Extreme
    const first = await syncAchievements(u);
    expect(first.unlocked).toEqual(expect.arrayContaining(['extreme-1', 'extreme-r0', 'extreme-r1']));
    expect(first.unlocked).not.toContain('extreme-r2');
    expect(first.unlocked).not.toContain('extreme-all');
    // a title and an ornament each
    for (const id of ['extreme-1', 'extreme-r0', 'extreme-r1']) {
      expect(ACHIEVEMENT_BY_ID[id]!.title).toBeTruthy();
      expect(ACHIEVEMENT_BY_ID[id]!.ornament).toBeTruthy();
    }
    expect((await syncAchievements(u)).unlocked).toEqual([]); // paid once
    await db.update(pveProgress).set({ extremeBadges: GYMS.length }).where(eq(pveProgress.userId, u));
    expect((await syncAchievements(u)).unlocked).toContain('extreme-all');
  });

  it('unlocks the awakening ones by the highest rank, and the team ones by how many Pokémon are awakened', async () => {
    const u = await newUser();
    await seed(u, [2, 1, 0], 0);
    const r = (await syncAchievements(u)).unlocked;
    expect(r).toEqual(expect.arrayContaining(['awaken-1', 'awaken-2']));
    expect(r).not.toContain('awaken-3');
    expect(r).not.toContain('awaken-team'); // only 2 Pokémon are awakened
    await db
      .insert(pokemonInstances)
      .values({ userId: u, speciesId: 149, level: 100, stars: 6, awakening: 1 });
    const more = (await syncAchievements(u)).unlocked;
    expect(more).toContain('awaken-team');
    expect(more).not.toContain('awaken-team-5');
    // the legendary pack asks for nine Pokémon at the last rank (three whole teams): eight are not enough
    const v = await newUser();
    await seed(v, [5, 5, 5, 5, 5, 5, 5, 5], 0);
    const eight = (await syncAchievements(v)).unlocked;
    expect(eight).toEqual(expect.arrayContaining(['awaken-5', 'awaken-team']));
    expect(eight).not.toContain('awaken-team-5');
    await db
      .insert(pokemonInstances)
      .values({ userId: v, speciesId: 150, level: 100, stars: 6, awakening: 5 });
    expect((await syncAchievements(v)).unlocked).toContain('awaken-team-5');
  });
});
