/**
 * The PvP Arena: players fight each other's teams without being online together. Everybody's Pokémon fight at the same
 * level, without stars nor awakening, with their own base stats; the partner's talent counts at its base strength.
 */
import { getSpecies } from '../data';
import supportsJson from '../data/arena-supports.json';
import { SUPPORTS, type SupportId } from './arena-supports';
import type { SideMods, Weather } from './talents';
import { talentBattle, talentOf } from './talents';

export const PVP = {
  teamSize: 3,
  level: 50,
  /** Legendary and Fabuleux Pokémon allowed in a team */
  maxLegendary: 1,
  attacksPerDay: 5,
  /** Weekly points: what an attack gives or takes, and what the defender gets. A score never goes under 0. */
  points: { win: 20, loss: -10, defended: 8, beaten: -8 },
  /** The first ones of a week (with points) get the title */
  podium: 3,
  /** How many opponents are offered */
  opponents: 3,
} as const;

const learnt = supportsJson as Record<string, string>;
/** The support techniques this species can use */
export const arenaSupportsOf = (speciesId: number): SupportId[] =>
  (learnt[speciesId]?.split(' ') ?? []) as SupportId[];

/** The two teams of a player */
export type ArenaTeamKind = 'attack' | 'defense';

export const isArenaLegend = (speciesId: number) =>
  ['legendary', 'mythical'].includes(getSpecies(speciesId).rarity);

/** What stops a team from being used in the Arena (null: nothing) */
export function arenaTeamProblem(team: { speciesId: number; support: SupportId | null }[]): string | null {
  if (team.length !== PVP.teamSize) return `Il faut ${PVP.teamSize} Pokémon.`;
  if (new Set(team.map((m) => m.speciesId)).size !== team.length)
    return 'Chaque Pokémon doit être d’une espèce différente.';
  if (team.filter((m) => isArenaLegend(m.speciesId)).length > PVP.maxLegendary)
    return `${PVP.maxLegendary} Légendaire ou Fabuleux au maximum par équipe.`;
  const wrong = team.find((m) => m.support !== null && !arenaSupportsOf(m.speciesId).includes(m.support));
  if (wrong) return `${getSpecies(wrong.speciesId).name} ne connaît pas cette technique.`;
  const families = team.flatMap((m) => (m.support ? [SUPPORTS[m.support].family] : []));
  if (new Set(families).size !== families.length)
    return 'Chaque effet de soutien (sommeil, paralysie, soin…) ne se prend qu’une fois par équipe.';
  return null;
}

/** Has this species' talent any effect in a fight? (the ones that only bring money, XP or Balls are of no use here) */
export function hasArenaTalent(speciesId: number): boolean {
  const { mods, weather } = talentBattle(speciesId, 1, true);
  const empty = talentBattle(null).mods;
  return weather !== null || JSON.stringify(mods) !== JSON.stringify(empty);
}

/** The partner's talent as the Arena counts it: base strength, whatever its stars and rarity */
export const arenaTalent = (speciesId: number) => talentOf(speciesId, 1, true);

const add = (a: SideMods, b: SideMods): SideMods => {
  const out = structuredClone(a);
  for (const [key, value] of Object.entries(b) as [keyof SideMods, unknown][]) {
    const cur = out[key] as unknown;
    if (typeof value === 'number') (out[key] as unknown) = (cur as number) + value;
    else if (typeof value === 'boolean') (out[key] as unknown) = (cur as boolean) || value;
    else if (Array.isArray(value)) (out[key] as unknown) = [...new Set([...(cur as unknown[]), ...value])];
    else if (value && typeof value === 'object') {
      if (key === 'typeDamage' || key === 'resist' || key === 'stat') {
        const sum = { ...(cur as Record<string, number>) };
        for (const [k, v] of Object.entries(value as Record<string, number>)) sum[k] = (sum[k] ?? 0) + v;
        (out[key] as unknown) = sum;
      } else if (!cur) (out[key] as unknown) = structuredClone(value);
    }
  }
  return out;
};

/**
 * The modifiers and weather of a fight between two partners: each side gets its own talent plus what the other one does to
 * its opponents. Two different weathers cancel each other.
 */
export function arenaBattleMods(
  partnerA: number | null,
  partnerB: number | null,
): { mods: [SideMods, SideMods]; weather: Weather | null } {
  const a = talentBattle(partnerA, 1, true);
  const b = talentBattle(partnerB, 1, true);
  const weather = a.weather && b.weather && a.weather !== b.weather ? null : (a.weather ?? b.weather ?? null);
  return { mods: [add(a.mods[0], b.mods[1]), add(b.mods[0], a.mods[1])], weather };
}
