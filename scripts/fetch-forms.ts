/**
 * Writes the alternate forms (see packages/shared/src/config/forms.ts) from PokéAPI, ONCE:
 *   packages/shared/src/data/forms.json       the forms, as species of their own
 *   packages/shared/src/data/form-items.json  the Mega Stones (French names), the other form items are written by hand
 * Idempotent: raw responses are cached in .cache/pokeapi.
 * Usage: pnpm forms:fetch
 */
import { readFile, writeFile } from 'node:fs/promises';
import { FORM_DEFS, MEGA_ITEM_SLUGS, REGIONAL_DEFS } from '../packages/shared/src/config/forms';
import type { SpeciesData, TypeSlug } from '../packages/shared/src/types/pokemon';
import { createCachedJsonFetcher, idFromUrl } from './lib/http';
import { MOVE_POOL, STRONG_MOVE_BST } from './lib/moves';

const API = 'https://pokeapi.co/api/v2';
const OUT = 'packages/shared/src/data';
const getJson = createCachedJsonFetcher('.cache/pokeapi', 60);

type Named = { name: string; url: string };
interface ApiPokemon {
  id: number;
  name: string;
  species: Named;
  abilities: { is_hidden: boolean; slot: number; ability: Named }[];
  height: number;
  weight: number;
  types: { slot: number; type: Named }[];
  stats: { base_stat: number; stat: Named }[];
}
interface ApiPokemonForm {
  name: string;
  pokemon: Named;
  types: { slot: number; type: Named }[];
  sprites: { front_default: string | null };
}
interface ApiItem {
  names: { language: Named; name: string }[];
}
const STAT_MAP: Record<string, keyof SpeciesData['stats']> = {
  hp: 'hp',
  attack: 'atk',
  defense: 'def',
  'special-attack': 'spa',
  'special-defense': 'spd',
  speed: 'spe',
};

async function main() {
  const species = JSON.parse(await readFile(`${OUT}/pokemon.json`, 'utf8')) as SpeciesData[];
  const abilities = new Set(
    (JSON.parse(await readFile(`${OUT}/abilities.json`, 'utf8')) as { slug: string }[]).map((a) => a.slug),
  );
  const forms: SpeciesData[] = [];
  let own = 20000; // forms that are not Pokémon of their own in PokéAPI (Arceus) get an id here, away from every real one
  for (const def of FORM_DEFS) {
    const pf = def.pokemonForm ? await getJson<ApiPokemonForm>(`${API}/pokemon-form/${def.pokeapi}`) : null;
    const p = await getJson<ApiPokemon>(`${API}/pokemon/${pf ? pf.pokemon.name : def.pokeapi}`);
    const baseId = def.base ?? idFromUrl(p.species.url);
    const base = species.find((s) => s.id === baseId);
    if (!base) throw new Error(`No base species ${baseId} for ${def.pokeapi}`);
    const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    for (const st of p.stats) {
      const k = STAT_MAP[st.stat.name];
      if (k) stats[k] = st.base_stat;
    }
    const bst = Object.values(stats).reduce((a, b) => a + b, 0);
    const types = [...(pf ?? p).types].sort((a, b) => a.slot - b.slot).map((t) => t.type.name as TypeSlug);
    const cat = stats.atk >= stats.spa ? 'physical' : 'special';
    const tier = bst >= STRONG_MOVE_BST ? 1 : 0;
    const moves: string[] = [MOVE_POOL[types[0]!][cat][tier]];
    const second = types[1] ?? (types[0] !== 'normal' ? 'normal' : null);
    if (second) moves.push(MOVE_POOL[second][cat][tier]);
    // The talent of the form when the game has one written for it, otherwise the one of the base species
    const formAbility = [...p.abilities].sort((x, y) => x.slot - y.slot).find((x) => !x.is_hidden)
      ?.ability.name;
    forms.push({
      ...base,
      id: pf ? ++own : p.id,
      assetKey: pf ? (pf.sprites.front_default ?? '').split('/').pop()!.replace('.png', '') : String(p.id),
      name: def.label.startsWith('Méga')
        ? `Méga-${base.name}${def.label.slice(4)}`
        : def.label === 'Primal'
          ? `Primo-${base.name}`
          : `${base.name} ${def.label}`,
      slug: pf ? pf.name : p.name,
      types,
      stats,
      bst,
      height: p.height,
      weight: p.weight,
      formOf: base.id,
      formLabel: def.label,
      ...(def.item ? { formItem: def.item } : {}),
      evolvesFrom: def.evolvesFrom ?? null,
      evolvesTo: [],
      stage: def.evolvesFrom ? base.stage : 1,
      pullable: false,
      moves,
      ability: formAbility && abilities.has(formAbility) ? formAbility : base.ability,
    });
    console.log(`${p.id} ${def.pokeapi} → ${forms[forms.length - 1]!.name} (${bst})`);
  }
  await writeFile(`${OUT}/forms.json`, JSON.stringify(forms));

  // Regional forms: Pokémon of their own (id = their PokéAPI id), with the rarity of their species
  const regionalId = new Map<string, number>();
  const regionals: SpeciesData[] = [];
  const fetched = [];
  for (const def of REGIONAL_DEFS) {
    const p = await getJson<ApiPokemon>(`${API}/pokemon/${def.pokeapi}`);
    regionalId.set(`${def.region}:${def.base}`, p.id);
    fetched.push({ def, p });
  }
  for (const { def, p } of fetched) {
    const base = species.find((s) => s.id === def.base);
    if (!base) throw new Error(`No base species ${def.base} for ${def.pokeapi}`);
    const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    for (const st of p.stats) {
      const k = STAT_MAP[st.stat.name];
      if (k) stats[k] = st.base_stat;
    }
    const bst = Object.values(stats).reduce((a, b) => a + b, 0);
    const types = [...p.types].sort((a, b) => a.slot - b.slot).map((t) => t.type.name as TypeSlug);
    const cat = stats.atk >= stats.spa ? 'physical' : 'special';
    const tier = bst >= STRONG_MOVE_BST ? 1 : 0;
    const moves: string[] = [MOVE_POOL[types[0]!][cat][tier]];
    const second = types[1] ?? (types[0] !== 'normal' ? 'normal' : null);
    if (second) moves.push(MOVE_POOL[second][cat][tier]);
    const ab = [...p.abilities].sort((x, y) => x.slot - y.slot).find((x) => !x.is_hidden)?.ability.name;
    const parent = def.from ? regionalId.get(`${def.region}:${def.from}`) : undefined;
    if (def.from && !parent) throw new Error(`${def.pokeapi}: no ${def.region} form of ${def.from}`);
    regionals.push({
      ...base,
      id: p.id,
      assetKey: String(p.id),
      name: `${base.name} ${def.label}`,
      slug: p.name,
      types,
      stats,
      bst,
      height: p.height,
      weight: p.weight,
      regionalOf: base.id,
      region: def.region,
      evolvesFrom: parent ?? null,
      evolvesTo: [],
      stage: parent ? base.stage : base.stage,
      moves,
      ability: ab && abilities.has(ab) ? ab : base.ability,
    });
    console.log(`${p.id} ${def.pokeapi} → ${regionals[regionals.length - 1]!.name} (${bst})`);
  }
  // An evolution line of regional forms is as rare as its rarest form: otherwise a common first stage (Colimucus de
  // Hisui) would evolve into an epic one (Muplodocus de Hisui) for the price of a common Pokémon
  const RANK = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythical'];
  const rootOf = (r: SpeciesData): SpeciesData => {
    const parent = r.evolvesFrom ? regionals.find((x) => x.id === r.evolvesFrom) : undefined;
    return parent ? rootOf(parent) : r;
  };
  for (const r of regionals) {
    const line = regionals.filter((x) => rootOf(x).id === rootOf(r).id);
    r.rarity = line.map((x) => x.rarity).reduce((a, b) => (RANK.indexOf(b) > RANK.indexOf(a) ? b : a));
  }
  await writeFile(`${OUT}/regional-forms.json`, JSON.stringify(regionals));

  const items = [];
  for (const slug of MEGA_ITEM_SLUGS) {
    const it = await getJson<ApiItem>(`${API}/item/${slug}`);
    const name =
      it.names.find((n) => n.language.name === 'fr')?.name ??
      it.names.find((n) => n.language.name === 'en')?.name ??
      slug;
    items.push({ slug, name });
  }
  await writeFile(`${OUT}/form-items.json`, JSON.stringify(items, null, 1));
  console.log(`Done: ${forms.length} forms, ${regionals.length} regional forms, ${items.length} stones.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
