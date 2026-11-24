import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { SOCIAL } from '@pokeranch/shared';
import { sql } from '../src/db/client';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import { getHistory, getOlder, postMessage } from '../src/modules/chat/service';

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});

describe('chat history', () => {
  it('keeps the real messages when many announcements come in, and pages back to the oldest one', async () => {
    const u = (await upsertUser(`test:${randomUUID()}`, 'Bavard', null)).id;
    const tag = randomUUID().slice(0, 8);
    const total = SOCIAL.chatHistory + 70;
    for (let i = 0; i < total; i++) {
      await postMessage(u, `${tag} #${i}`);
      // an announcement after each message: they used to fill the history and push the messages out
      if (i % 2 === 0) await postMessage(null, `${tag} annonce ${i}`, 'announce');
    }

    const history = await getHistory();
    const real = history.filter((m) => m.type !== 'announce');
    expect(real).toHaveLength(SOCIAL.chatHistory);
    expect(real.at(-1)!.content).toBe(`${tag} #${total - 1}`);
    expect(history.filter((m) => m.type === 'announce').length).toBeLessThanOrEqual(SOCIAL.chatAnnouncements);
    expect(history.map((m) => m.id)).toEqual([...history.map((m) => m.id)].sort((a, b) => a - b));

    // scroll back page after page: every message of this test is found exactly once, announcements never
    const seen = real.map((m) => m.content);
    let before = real[0]!.id;
    for (let guard = 0; guard < 50; guard++) {
      const page = await getOlder(null, before);
      expect(page.messages.length).toBeLessThanOrEqual(SOCIAL.chatPage);
      expect(page.messages.every((m) => m.type !== 'announce' && m.id < before)).toBe(true);
      seen.unshift(...page.messages.map((m) => m.content));
      if (!page.hasMore || !page.messages.length) break;
      before = page.messages[0]!.id;
    }
    const mine = seen.filter((c) => c.startsWith(`${tag} #`));
    expect(mine).toHaveLength(total);
    expect(new Set(mine).size).toBe(total);
  }, 60_000);
});
