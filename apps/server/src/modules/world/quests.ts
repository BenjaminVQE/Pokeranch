import { randomInt } from 'node:crypto';
import { and, eq, ne } from 'drizzle-orm';
import { WORLD_QUESTS, type WorldQuestId } from '@pokeranch/shared';
import type { Tx } from '../../db/client';
import { cities, guildMembers, worldQuests } from '../../db/schema';
import { addBalls, addBaies, addPokedollars } from '../../lib/economy';
import { nextDigReset, parisDay } from '../mining/service';

async function draw(tx: Tx, userId: string) {
  const [member] = await tx
    .select({ userId: guildMembers.userId })
    .from(guildMembers)
    .where(eq(guildMembers.userId, userId));
  const pool = (Object.keys(WORLD_QUESTS.list) as WorldQuestId[]).filter(
    (id) => member || !WORLD_QUESTS.list[id].guild,
  );
  const out: { id: string; progress: number }[] = [];
  while (out.length < WORLD_QUESTS.count && pool.length)
    out.push({ id: pool.splice(randomInt(0, pool.length), 1)[0]!, progress: 0 });
  return out;
}

/** Today's quests of a player, drawn on the first look of the day; the row stays locked until the end of `tx` */
async function todays(tx: Tx, userId: string, now: Date) {
  const day = parisDay(now);
  const find = () =>
    tx
      .select()
      .from(worldQuests)
      .where(and(eq(worldQuests.userId, userId), eq(worldQuests.day, day)))
      .for('update');
  const [row] = await find();
  if (row) return row;
  await tx.delete(worldQuests).where(and(eq(worldQuests.userId, userId), ne(worldQuests.day, day)));
  await tx
    .insert(worldQuests)
    .values({ userId, day, quests: await draw(tx, userId) })
    .onConflictDoNothing();
  return (await find())[0]!;
}

const reward = (cityLevel: number, base: { pokedollars: number; baies: number }) => ({
  pokedollars: base.pokedollars * cityLevel,
  baies: base.baies * cityLevel,
});

async function levelOf(tx: Tx, userId: string) {
  const [city] = await tx.select({ level: cities.level }).from(cities).where(eq(cities.userId, userId));
  return city?.level ?? null;
}

/** Moves a quest forward; one that gets done is paid at once, and the last one also opens the chest */
export async function progressQuest(
  tx: Tx,
  userId: string,
  id: WorldQuestId,
  amount: number,
  now = new Date(),
) {
  const level = await levelOf(tx, userId);
  if (level === null || amount <= 0) return;
  const row = await todays(tx, userId, now);
  const quest = row.quests.find((q) => q.id === id);
  const target = WORLD_QUESTS.list[id].target;
  if (!quest || quest.progress >= target) return;
  const quests = row.quests.map((q) =>
    q === quest ? { id, progress: Math.min(target, q.progress + amount) } : q,
  );
  await tx
    .update(worldQuests)
    .set({ quests })
    .where(and(eq(worldQuests.userId, userId), eq(worldQuests.day, row.day)));
  const isDone = (q: { id: string; progress: number }) =>
    q.progress >= WORLD_QUESTS.list[q.id as WorldQuestId].target;
  if (!isDone(quests.find((q) => q.id === id)!)) return;
  const all = quests.every(isDone);
  const gain = reward(level, WORLD_QUESTS.reward);
  const chest = reward(level, WORLD_QUESTS.chest);
  await addPokedollars(tx, userId, gain.pokedollars + (all ? chest.pokedollars : 0));
  await addBaies(tx, userId, gain.baies + (all ? chest.baies : 0));
  if (all) await addBalls(tx, userId, 'great', WORLD_QUESTS.chest.greatBalls);
}

export async function questsView(tx: Tx, userId: string, cityLevel: number, now: Date) {
  const row = await todays(tx, userId, now);
  const list = row.quests.map((q) => {
    const id = q.id as WorldQuestId;
    const target = WORLD_QUESTS.list[id].target;
    return { id, progress: q.progress, target, done: q.progress >= target };
  });
  return {
    resetAt: nextDigReset(now).toISOString(),
    list,
    reward: reward(cityLevel, WORLD_QUESTS.reward),
    chest: {
      ...reward(cityLevel, WORLD_QUESTS.chest),
      greatBalls: WORLD_QUESTS.chest.greatBalls,
      done: list.every((q) => q.done),
    },
  };
}
