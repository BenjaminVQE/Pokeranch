/**
 * Writes packages/shared/src/data/evolution-levels.json: for each species, the level at which it evolves from its
 * previous form in the main games (PokéAPI's pokemon_evolution.csv). Only plain "level up" evolutions count: those that
 * need an item, a trade, friendship, a known move, a place, a party member… are left out (they evolve by fusion).
 * Usage: pnpm evolution:fetch
 */
import { writeFile } from 'node:fs/promises';

const CSV = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_evolution.csv';
const res = await fetch(CSV);
if (!res.ok) throw new Error(`PokéAPI CSV: HTTP ${res.status}`);
const [head, ...rows] = (await res.text()).trim().split('\n');
const cols = head!.split(',');
const idx = (name: string) => cols.indexOf(name);
const forbidden = [
  'trigger_item_id',
  'held_item_id',
  'known_move_id',
  'known_move_type_id',
  'minimum_happiness',
  'minimum_beauty',
  'minimum_affection',
  'party_species_id',
  'party_type_id',
  'trade_species_id',
  'location_id',
  'needs_overworld_rain',
  'turn_upside_down',
  'near_special_rock',
  'used_move_id',
  'minimum_move_count',
  'minimum_steps',
  'minimum_damage_taken',
].map(idx);
const levels: Record<string, number> = {};
for (const line of rows) {
  const c = line.split(',');
  if (c[idx('evolution_trigger_id')] !== '1') continue; // level up
  const lvl = Number(c[idx('minimum_level')]);
  if (!lvl) continue;
  if (forbidden.some((i) => i >= 0 && c[i] && c[i] !== '0')) continue;
  const to = c[idx('evolved_species_id')]!;
  levels[to] = Math.min(levels[to] ?? 999, lvl);
}
const sorted = Object.fromEntries(Object.entries(levels).sort((a, b) => Number(a[0]) - Number(b[0])));
await writeFile('packages/shared/src/data/evolution-levels.json', JSON.stringify(sorted) + '\n');
console.log(`${Object.keys(sorted).length} evolutions by level written`);
