import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { dirname } from 'node:path';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

export async function fetchWithRetry(url: string, tries = 4): Promise<Response | null> {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'pokeranch-asset-importer' } });
      if (res.status === 404) return null;
      if (res.ok) return res;
      if (res.status === 429 || res.status >= 500) {
        await sleep(1000 * 2 ** i);
        continue;
      }
      throw new Error(`HTTP ${res.status} for ${url}`);
    } catch (e) {
      if (i === tries - 1) throw e;
      await sleep(1000 * 2 ** i);
    }
  }
  throw new Error(`Failed after ${tries} tries: ${url}`);
}

/** Fetch JSON with on-disk cache so the import is idempotent and gentle on PokéAPI. */
export function createCachedJsonFetcher(cacheDir: string, delayMs: number) {
  return async function getJson<T>(url: string): Promise<T> {
    const key = url
      .replace(/^https?:\/\//, '')
      .replace(/[^a-z0-9/_-]/gi, '_')
      .replace(/\/$/, '');
    const file = `${cacheDir}/${key}.json`;
    if (await exists(file)) return JSON.parse(await readFile(file, 'utf8')) as T;
    await sleep(delayMs);
    const res = await fetchWithRetry(url);
    if (!res) throw new Error(`404: ${url}`);
    const json = (await res.json()) as T;
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(json));
    return json;
  };
}

/** Run tasks with bounded concurrency. */
export async function pool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, i: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  let done = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
      done++;
      if (done % 50 === 0 || done === items.length) process.stdout.write(`\r  ${done}/${items.length}`);
    }
  });
  await Promise.all(workers);
  process.stdout.write('\n');
  return out;
}

export function idFromUrl(url: string): number {
  const m = url.match(/\/(\d+)\/?$/);
  if (!m) throw new Error(`No id in ${url}`);
  return Number(m[1]);
}
