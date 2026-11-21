import { Queue, Worker } from 'bullmq';
import { env } from '../env';

const connection = { url: env.REDIS_URL };

export interface DiscordEmbed {
  title: string;
  description: string;
  color: number;
  thumbnail?: { url: string };
}

export const discordQueue = new Queue<{ embed: DiscordEmbed }>('discord', { connection });

export async function postToDiscord(embed: DiscordEmbed) {
  if (!env.DISCORD_WEBHOOK_URL) return;
  await discordQueue.add(
    'announce',
    { embed },
    { attempts: 5, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 200, removeOnFail: 500 },
  );
}

export function startDiscordWorker() {
  return new Worker<{ embed: DiscordEmbed }>(
    'discord',
    async (job) => {
      const res = await fetch(env.DISCORD_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'PokéRanch', embeds: [job.data.embed] }),
      });
      if (!res.ok) throw new Error(`Discord webhook ${res.status}`);
    },
    { connection, limiter: { max: 4, duration: 2000 } },
  );
}
