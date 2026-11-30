/**
 * The attacks of the PvP Arena (with the games' values) and which ones each Pokémon can get. The attacks' values come from
 * PokéAPI (once, then cached); what each species learns comes from the answers kept by `pnpm data:fetch`.
 * Usage: pnpm exec tsx scripts/build-arena-attacks.ts
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { FORMS, REGIONAL_FORMS, SPECIES } from '../packages/shared/src/data';

/** The attacks a reroll can give, and what the ones with a drawback do */
const EXTRA: Record<
  string,
  { recoil?: number; recharge?: boolean; drop?: Record<string, number>; all?: boolean }
> = {
  'hyper-beam': { recharge: true },
  'giga-impact': { recharge: true },
  'close-combat': { drop: { def: 0.67, spd: 0.67 } },
  superpower: { drop: { atk: 0.67, def: 0.67 } },
  'draco-meteor': { drop: { spa: 0.5 } },
  'leaf-storm': { drop: { spa: 0.5 } },
  overheat: { drop: { spa: 0.5 } },
  'brave-bird': { recoil: 1 / 3 },
  'flare-blitz': { recoil: 1 / 3 },
  'double-edge': { recoil: 1 / 3 },
  'wood-hammer': { recoil: 1 / 3 },
  'wave-crash': { recoil: 1 / 3 },
  'head-smash': { recoil: 1 / 2 },
  'wild-charge': { recoil: 1 / 4 },
  earthquake: { all: true },
  surf: { all: true },
  discharge: { all: true },
  'rock-slide': { all: true },
  'heat-wave': { all: true },
  blizzard: { all: true },
  'dazzling-gleam': { all: true },
  'sludge-wave': { all: true },
};
const NAMES = [
  // normal
  'tackle',
  'swift',
  'body-slam',
  'return',
  'double-edge',
  'hyper-beam',
  'giga-impact',
  'hyper-voice',
  // fire, water, electric, grass
  'ember',
  'flame-wheel',
  'fire-punch',
  'flamethrower',
  'heat-wave',
  'fire-blast',
  'flare-blitz',
  'overheat',
  'water-gun',
  'water-pulse',
  'waterfall',
  'surf',
  'liquidation',
  'hydro-pump',
  'wave-crash',
  'thunder-shock',
  'spark',
  'thunder-punch',
  'discharge',
  'thunderbolt',
  'wild-charge',
  'thunder',
  'vine-whip',
  'razor-leaf',
  'seed-bomb',
  'giga-drain',
  'energy-ball',
  'power-whip',
  'wood-hammer',
  'leaf-storm',
  // ice, fighting, poison, ground
  'ice-shard',
  'ice-fang',
  'ice-punch',
  'ice-beam',
  'icicle-crash',
  'blizzard',
  'karate-chop',
  'brick-break',
  'drain-punch',
  'aura-sphere',
  'close-combat',
  'superpower',
  'focus-blast',
  'poison-sting',
  'poison-jab',
  'sludge-bomb',
  'sludge-wave',
  'gunk-shot',
  'mud-slap',
  'bulldoze',
  'earth-power',
  'earthquake',
  // flying, psychic, bug, rock
  'gust',
  'wing-attack',
  'air-slash',
  'drill-peck',
  'brave-bird',
  'hurricane',
  'confusion',
  'psybeam',
  'zen-headbutt',
  'psychic',
  'future-sight',
  'bug-bite',
  'x-scissor',
  'bug-buzz',
  'megahorn',
  'rock-throw',
  'ancient-power',
  'rock-slide',
  'power-gem',
  'stone-edge',
  'head-smash',
  // ghost, dragon, dark, steel, fairy
  'shadow-sneak',
  'shadow-claw',
  'shadow-ball',
  'phantom-force',
  'poltergeist',
  'dragon-breath',
  'dragon-claw',
  'dragon-pulse',
  'outrage',
  'draco-meteor',
  'bite',
  'night-slash',
  'dark-pulse',
  'crunch',
  'foul-play',
  'metal-claw',
  'iron-head',
  'flash-cannon',
  'meteor-mash',
  'fairy-wind',
  'draining-kiss',
  'dazzling-gleam',
  'play-rough',
  'moonblast',
];
/** Left out: they take two turns or lock their user in, which the Arena does not play */
const SKIP = new Set(['return', 'future-sight', 'phantom-force', 'outrage']);

const CACHE = '.cache/pokeapi/pokeapi_co/api/v2';
async function move(slug: string) {
  const file = `${CACHE}/arena-move/${slug}.json`;
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    const res = await fetch(`https://pokeapi.co/api/v2/move/${slug}`, {
      headers: { 'User-Agent': 'data-importer' },
    });
    if (!res.ok) throw new Error(`${slug}: HTTP ${res.status}`);
    const json = await res.json();
    await mkdir(`${CACHE}/arena-move`, { recursive: true });
    await writeFile(file, JSON.stringify(json));
    await new Promise((r) => setTimeout(r, 80));
    return json;
  }
}

const attacks = [];
for (const slug of NAMES.filter((n) => !SKIP.has(n))) {
  const m = await move(slug);
  if (!m.power) throw new Error(`${slug} has no power`);
  attacks.push({
    slug,
    name: m.names.find((n: { language: { name: string } }) => n.language.name === 'fr')?.name ?? slug,
    type: m.type.name,
    category: m.damage_class.name,
    power: m.power,
    accuracy: m.accuracy ?? 100,
    ...EXTRA[slug],
  });
}

async function learnset(id: number): Promise<Set<string> | null> {
  try {
    const raw = JSON.parse(await readFile(`${CACHE}/pokemon/${id}.json`, 'utf8')) as {
      moves: { move: { name: string } }[];
    };
    return raw.moves.length ? new Set(raw.moves.map((x) => x.move.name)) : null;
  } catch {
    return null;
  }
}
const learn: Record<number, string> = {};
for (const s of [...SPECIES, ...REGIONAL_FORMS, ...FORMS]) {
  const known = (await learnset(s.id)) ?? (await learnset(s.formOf ?? s.regionalOf ?? s.id));
  const can = attacks.filter((a) => known?.has(a.slug)).map((a) => a.slug);
  if (can.length) learn[s.id] = can.join(' ');
}
await writeFile('packages/shared/src/data/arena-attacks.json', `${JSON.stringify(attacks, null, 1)}\n`);
await writeFile('packages/shared/src/data/arena-learn.json', `${JSON.stringify(learn, null, 1)}\n`);
console.log(`${attacks.length} attacks, ${Object.keys(learn).length} species`);
