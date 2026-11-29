/**
 * Which support techniques of the PvP Arena each Pokémon can use: those its species learns in the games (any method, any
 * version). Read from the PokéAPI answers kept by `pnpm data:fetch` (.cache/pokeapi), no network.
 * Usage: pnpm exec tsx scripts/build-arena-supports.ts
 */
import { readFile, writeFile } from 'node:fs/promises';
import { FORMS, REGIONAL_FORMS, SPECIES } from '../packages/shared/src/data';
import { SUPPORT_IDS, SUPPORTS } from '../packages/shared/src/game/arena-supports';

const CACHE = '.cache/pokeapi/pokeapi_co/api/v2/pokemon';

async function learnset(id: number): Promise<Set<string> | null> {
  try {
    const raw = JSON.parse(await readFile(`${CACHE}/${id}.json`, 'utf8')) as {
      moves: { move: { name: string } }[];
    };
    return raw.moves.length ? new Set(raw.moves.map((m) => m.move.name)) : null;
  } catch {
    return null;
  }
}

const out: Record<number, string> = {};
let missing = 0;
for (const s of [...SPECIES, ...REGIONAL_FORMS, ...FORMS]) {
  // (a form without a learnset of its own takes its base species')
  const moves = (await learnset(s.id)) ?? (await learnset(s.formOf ?? s.regionalOf ?? s.id));
  if (!moves) {
    missing++;
    continue;
  }
  const can = SUPPORT_IDS.filter((id) => SUPPORTS[id].moves.some((m) => moves.has(m)));
  if (can.length) out[s.id] = can.join(' ');
}
await writeFile('packages/shared/src/data/arena-supports.json', `${JSON.stringify(out, null, 1)}\n`);
console.log(`${Object.keys(out).length} species with at least one technique, ${missing} without a learnset`);
