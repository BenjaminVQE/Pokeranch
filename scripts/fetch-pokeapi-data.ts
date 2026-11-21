/**
 * Imports Pokémon data from PokéAPI ONCE and writes it to packages/shared/src/data.
 * Idempotent: raw responses are cached in .cache/pokeapi.
 * Usage: pnpm data:fetch [--max=1025]
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { RARITY_THRESHOLDS } from '../packages/shared/src/config/balance';
import type {
  AbilityData,
  MoveData,
  Rarity,
  SpeciesData,
  TypeData,
  TypeSlug,
} from '../packages/shared/src/types/pokemon';
import { TYPE_SLUGS } from '../packages/shared/src/types/pokemon';
import { createCachedJsonFetcher, idFromUrl, pool } from './lib/http';

const API = 'https://pokeapi.co/api/v2';
const OUT = 'packages/shared/src/data';
const MAX = Number(process.argv.find((a) => a.startsWith('--max='))?.split('=')[1] ?? 1025);
const getJson = createCachedJsonFetcher('.cache/pokeapi', 60);

type Named = { name: string; url: string };
type LangText = { language: Named; name?: string; genus?: string; flavor_text?: string; version?: Named };

interface ApiSpecies {
  id: number;
  name: string;
  names: LangText[];
  genera: LangText[];
  flavor_text_entries: LangText[];
  generation: Named;
  is_legendary: boolean;
  is_mythical: boolean;
  is_baby: boolean;
  capture_rate: number;
  evolves_from_species: Named | null;
  evolution_chain: { url: string };
  varieties: { is_default: boolean; pokemon: Named }[];
}
interface ApiPokemon {
  abilities: { is_hidden: boolean; slot: number; ability: Named }[];
  height: number;
  weight: number;
  types: { slot: number; type: Named }[];
  stats: { base_stat: number; stat: Named }[];
}
interface ChainLink {
  species: Named;
  evolves_to: ChainLink[];
}
interface ApiType {
  id: number;
  name: string;
  names: LangText[];
  damage_relations: Record<'double_damage_to' | 'half_damage_to' | 'no_damage_to', Named[]>;
}
interface ApiAbility {
  name: string;
  names: LangText[];
}
interface ApiMove {
  name: string;
  names: LangText[];
  power: number | null;
  accuracy: number | null;
  type: Named;
  damage_class: Named;
}

const TYPE_COLORS: Record<TypeSlug, string> = {
  normal: '#9FA19F',
  fighting: '#FF8000',
  flying: '#81B9EF',
  poison: '#9141CB',
  ground: '#915121',
  rock: '#AFA981',
  bug: '#91A119',
  ghost: '#704170',
  steel: '#60A1B8',
  fire: '#E62829',
  water: '#2980EF',
  grass: '#3FA129',
  electric: '#FAC000',
  psychic: '#EF4179',
  ice: '#3DCEF3',
  dragon: '#5060E1',
  dark: '#624D4E',
  fairy: '#EF70EF',
};

/** Curated subset of official moves: [weak, strong] per category */
const MOVE_POOL: Record<TypeSlug, { physical: [string, string]; special: [string, string] }> = {
  normal: { physical: ['tackle', 'body-slam'], special: ['swift', 'hyper-voice'] },
  fighting: { physical: ['brick-break', 'close-combat'], special: ['vacuum-wave', 'aura-sphere'] },
  flying: { physical: ['wing-attack', 'brave-bird'], special: ['gust', 'air-slash'] },
  poison: { physical: ['poison-fang', 'poison-jab'], special: ['acid', 'sludge-bomb'] },
  ground: { physical: ['bulldoze', 'earthquake'], special: ['mud-shot', 'earth-power'] },
  rock: { physical: ['rock-throw', 'stone-edge'], special: ['ancient-power', 'power-gem'] },
  bug: { physical: ['bug-bite', 'x-scissor'], special: ['struggle-bug', 'bug-buzz'] },
  ghost: { physical: ['shadow-sneak', 'shadow-claw'], special: ['hex', 'shadow-ball'] },
  steel: { physical: ['metal-claw', 'iron-head'], special: ['mirror-shot', 'flash-cannon'] },
  fire: { physical: ['fire-fang', 'flare-blitz'], special: ['ember', 'flamethrower'] },
  water: { physical: ['aqua-jet', 'waterfall'], special: ['water-gun', 'surf'] },
  grass: { physical: ['vine-whip', 'seed-bomb'], special: ['magical-leaf', 'energy-ball'] },
  electric: { physical: ['spark', 'wild-charge'], special: ['thunder-shock', 'thunderbolt'] },
  psychic: { physical: ['psycho-cut', 'zen-headbutt'], special: ['confusion', 'psychic'] },
  ice: { physical: ['ice-fang', 'icicle-crash'], special: ['powder-snow', 'ice-beam'] },
  dragon: { physical: ['dragon-tail', 'dragon-claw'], special: ['dragon-breath', 'dragon-pulse'] },
  dark: { physical: ['bite', 'crunch'], special: ['snarl', 'dark-pulse'] },
  fairy: { physical: ['spirit-break', 'play-rough'], special: ['fairy-wind', 'moonblast'] },
};
const STRONG_MOVE_BST = 420;

const fr = (arr: LangText[], field: 'name' | 'genus' = 'name') =>
  arr.find((x) => x.language.name === 'fr')?.[field] ??
  arr.find((x) => x.language.name === 'en')?.[field] ??
  '';

const STAT_MAP: Record<string, keyof SpeciesData['stats']> = {
  hp: 'hp',
  attack: 'atk',
  defense: 'def',
  'special-attack': 'spa',
  'special-defense': 'spd',
  speed: 'spe',
};

async function main() {
  await mkdir(OUT, { recursive: true });

  console.log('Types…');
  const types: TypeData[] = [];
  for (const slug of TYPE_SLUGS) {
    const t = await getJson<ApiType>(`${API}/type/${slug}`);
    const attack: TypeData['attack'] = {};
    for (const d of t.damage_relations.double_damage_to) attack[d.name as TypeSlug] = 2;
    for (const d of t.damage_relations.half_damage_to) attack[d.name as TypeSlug] = 0.5;
    for (const d of t.damage_relations.no_damage_to) attack[d.name as TypeSlug] = 0;
    types.push({ slug, id: t.id, name: fr(t.names), color: TYPE_COLORS[slug], attack });
  }

  console.log('Moves…');
  // 'struggle' (Lutte) is the typeless last-resort move used when nothing else can hit
  const moveSlugs = [
    ...new Set([...Object.values(MOVE_POOL).flatMap((p) => [...p.physical, ...p.special]), 'struggle']),
  ];
  const moves: MoveData[] = [];
  for (const slug of moveSlugs) {
    const m = await getJson<ApiMove>(`${API}/move/${slug}`);
    moves.push({
      slug,
      name: fr(m.names),
      type: m.type.name as TypeSlug,
      power: m.power ?? 40,
      accuracy: m.accuracy ?? 100,
      category: m.damage_class.name === 'physical' ? 'physical' : 'special',
    });
  }

  console.log(`Species 1..${MAX}…`);
  const ids = Array.from({ length: MAX }, (_, i) => i + 1);
  const species = await pool(ids, 6, (id) => getJson<ApiSpecies>(`${API}/pokemon-species/${id}`));

  console.log('Pokémon (stats, types)…');
  const pokemon = await pool(species, 6, (s) => {
    const def = s.varieties.find((v) => v.is_default) ?? s.varieties[0]!;
    return getJson<ApiPokemon>(def.pokemon.url);
  });

  console.log('Evolution chains…');
  const chainUrls = [...new Set(species.map((s) => s.evolution_chain.url))];
  const chains = await pool(chainUrls, 6, (u) => getJson<{ id: number; chain: ChainLink }>(u));

  // Walk chains: stage, evolvesTo
  const stageOf = new Map<number, number>();
  const evolvesTo = new Map<number, number[]>();
  const chainIdOf = new Map<number, number>();
  for (const c of chains) {
    const walk = (link: ChainLink, depth: number) => {
      const id = idFromUrl(link.species.url);
      stageOf.set(id, depth);
      chainIdOf.set(id, c.id);
      evolvesTo.set(
        id,
        link.evolves_to.map((l) => idFromUrl(l.species.url)).filter((x) => x <= MAX),
      );
      link.evolves_to.forEach((l) => walk(l, depth + 1));
    };
    walk(c.chain, 1);
  }

  // Main talent of each species: first non-hidden ability (official French name fetched below)
  const abilityOf = pokemon.map((p) => {
    const a = [...p.abilities].sort((x, y) => x.slot - y.slot).find((x) => !x.is_hidden) ?? p.abilities[0];
    return a?.ability.name ?? 'run-away';
  });
  console.log('Abilities (talents)…');
  const abilitySlugs = [...new Set(abilityOf)];
  const abilities: AbilityData[] = await pool(abilitySlugs, 6, async (slug) => {
    const a = await getJson<ApiAbility>(`${API}/ability/${slug}`);
    return { slug, name: fr(a.names) };
  });

  const out: SpeciesData[] = species.map((s, i) => {
    const p = pokemon[i]!;
    const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    for (const st of p.stats) {
      const k = STAT_MAP[st.stat.name];
      if (k) stats[k] = st.base_stat;
    }
    const bst = Object.values(stats).reduce((a, b) => a + b, 0);
    const typesList = [...p.types].sort((a, b) => a.slot - b.slot).map((t) => t.type.name as TypeSlug);

    // Rarity from the species' own stats (every species is pullable)
    const isStarter = RARITY_THRESHOLDS.starterRanges.some(([a, b]) => s.id >= a && s.id <= b);
    let rarity: Rarity;
    if (s.is_legendary) rarity = 'legendary';
    else if (s.is_mythical) rarity = 'mythical';
    else if (isStarter || bst >= RARITY_THRESHOLDS.epicMinBst) rarity = 'epic';
    else if (bst <= RARITY_THRESHOLDS.commonMaxBst) rarity = 'common';
    else if (bst <= RARITY_THRESHOLDS.uncommonMaxBst) rarity = 'uncommon';
    else rarity = 'rare';

    // Signature moves: primary type move + secondary type (or Normal) move
    const cat = stats.atk >= stats.spa ? 'physical' : 'special';
    const tier = bst >= STRONG_MOVE_BST ? 1 : 0;
    const mv: string[] = [MOVE_POOL[typesList[0]!][cat][tier]];
    const second = typesList[1] ?? (typesList[0] !== 'normal' ? 'normal' : null);
    if (second) mv.push(MOVE_POOL[second][cat][tier]);

    // French first; English only when no translation exists yet (recent generations)
    let flavorEntries = s.flavor_text_entries.filter((f) => f.language.name === 'fr');
    if (!flavorEntries.length) flavorEntries = s.flavor_text_entries.filter((f) => f.language.name === 'en');
    const flavor = (flavorEntries[flavorEntries.length - 1]?.flavor_text ?? '')
      .replace(/[\n\f­]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      id: s.id,
      name: fr(s.names),
      slug: s.name,
      genus: fr(s.genera, 'genus'),
      flavor,
      generation: idFromUrl(s.generation.url),
      types: typesList,
      stats,
      bst,
      height: p.height,
      weight: p.weight,
      captureRate: s.capture_rate,
      isLegendary: s.is_legendary,
      isMythical: s.is_mythical,
      isBaby: s.is_baby,
      evolvesFrom: s.evolves_from_species ? idFromUrl(s.evolves_from_species.url) : null,
      evolvesTo: evolvesTo.get(s.id) ?? [],
      stage: stageOf.get(s.id) ?? 1,
      chainId: chainIdOf.get(s.id) ?? 0,
      rarity,
      pullable: true,
      moves: mv,
      ability: abilityOf[i]!,
    };
  });

  await writeFile(`${OUT}/pokemon.json`, JSON.stringify(out));
  await writeFile(`${OUT}/types.json`, JSON.stringify(types, null, 1));
  await writeFile(`${OUT}/moves.json`, JSON.stringify(moves, null, 1));
  await writeFile(`${OUT}/abilities.json`, JSON.stringify(abilities, null, 1));

  const byRarity = out
    .filter((s) => s.pullable)
    .reduce<Record<string, number>>((acc, s) => {
      acc[s.rarity] = (acc[s.rarity] ?? 0) + 1;
      return acc;
    }, {});
  console.log(`Done: ${out.length} species, ${moves.length} moves, ${types.length} types.`);
  console.log('Pullable pool by rarity:', byRarity);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
