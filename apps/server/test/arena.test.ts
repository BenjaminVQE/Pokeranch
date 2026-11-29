import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { PVP, type SupportId } from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { arenaScores, pokemonInstances, userAchievements, users, wallets } from '../src/db/schema';
import { attack, closeArenaWeeks, getArenaState, setArenaTeam } from '../src/modules/arena/service';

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
const withTeam = async (species: number[], level = 5, supports: (SupportId | null)[] = []) => {
  const id = await newUser();
  const team = [];
  for (const [i, s] of species.entries())
    team.push({ instanceId: await give(id, s, level), support: supports[i] ?? null });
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
        team: ids.map((instanceId) => ({ instanceId, support: null })),
        partnerInstanceId: null,
      }),
    ).rejects.toThrow(/Légendaire/);
    const other = await newUser();
    await expect(
      setArenaTeam(other, {
        kind: 'attack',
        team: ids.map((instanceId) => ({ instanceId, support: null })),
        partnerInstanceId: null,
      }),
    ).rejects.toThrow(/introuvable/);
  });

  it('fights at level 50 whatever the levels, moves both scores and pays nothing', async () => {
    const a = await withTeam([6, 9, 3], 100, ['toxic', null, 'leechseed']);
    const b = await withTeam([19, 10, 13], 1);
    const state = await getArenaState(a);
    expect(state.opponents.map((o) => o.userId)).toContain(b);
    expect(state.attacksLeft).toBe(PVP.attacksPerDay);
    const k = key();
    const fight = await attack(a, b, k);
    expect([...fight.player, ...fight.enemy].every((m) => m.level === PVP.level && m.stars === 1)).toBe(true);
    expect(fight.rewards.won).toBe(true);
    expect(((await attack(a, b, k)) as { replayed: boolean }).replayed).toBe(true);
    await expect(attack(a, b, key())).rejects.toThrow(/déjà affronté/);
    const after = await getArenaState(a);
    expect(after.points).toBe(PVP.points.win);
    expect(after.attacksLeft).toBe(PVP.attacksPerDay - 1);
    expect((await getArenaState(b)).points).toBe(0);
    const [w] = await db.select().from(wallets).where(eq(wallets.userId, a));
    expect(w!.pokedollars).toBe(0);
  });

  it('attacks with the attack team a player’s defense team, and asks for both', async () => {
    const a = await withTeam([6, 9, 3]);
    const b = await withTeam([19, 10, 13]);
    const other = [];
    for (const s of [25, 133, 143]) other.push({ instanceId: await give(b, s), support: null });
    await setArenaTeam(b, { kind: 'attack', team: other, partnerInstanceId: null });
    const fight = await attack(a, b, key());
    expect(fight.enemy.map((m) => m.speciesId)).toEqual([19, 10, 13]);
    const c = await newUser();
    const team = [];
    for (const s of [1, 4, 7]) team.push({ instanceId: await give(c, s), support: null });
    await setArenaTeam(c, { kind: 'attack', team, partnerInstanceId: null });
    await expect(attack(c, b, key())).rejects.toThrow(/défense/);
  });

  it('gives the title to the first three of a finished week, once', async () => {
    const players = [];
    for (let i = 0; i < 5; i++) players.push(await newUser());
    await db
      .insert(arenaScores)
      .values(
        players.map((userId, i) => ({ userId, week: '2020-01-06', points: i === 4 ? 0 : 100 - i * 10 })),
      );
    await closeArenaWeeks();
    await closeArenaWeeks();
    const rows = await db.select().from(arenaScores).where(eq(arenaScores.week, '2020-01-06'));
    expect(
      rows
        .filter((r) => r.podium)
        .map((r) => r.userId)
        .sort(),
    ).toEqual(players.slice(0, 3).sort());
    expect(rows.every((r) => r.closed)).toBe(true);
    const titles = await db
      .select()
      .from(userAchievements)
      .where(eq(userAchievements.achievementId, 'arena-podium'));
    expect(titles).toHaveLength(3);
  });
});
