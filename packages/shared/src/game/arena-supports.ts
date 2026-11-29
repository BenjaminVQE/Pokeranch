/**
 * Support techniques of the PvP Arena: one per Pokémon, among those its species learns in the games. It takes the place of
 * an attack, once in the fight (the first time it can do something). Their values are the games' ones.
 * `moves`: the moves of the games that give it (see scripts/build-arena-supports.ts, to run again after a change here).
 * `family`: one technique of a family per team (two ways to put to sleep are the same family).
 */
import type { Status } from './talents';
import type { BaseStats, TypeSlug } from '../types/pokemon';

export interface SupportDef {
  name: string;
  family: string;
  moves: string[];
  /** Chances to succeed (%), for the ones aimed at the opponent */
  accuracy?: number;
  /** The status it gives */
  status?: Status;
  sleep?: boolean;
  seed?: boolean;
  /** Its type, when a talent or a type can be immune to it */
  type?: TypeSlug;
  immune?: TypeSlug[];
  /** What it multiplies on its user */
  boost?: Partial<BaseStats>;
  /** What it multiplies on the opponent */
  lower?: Partial<BaseStats>;
  screen?: 'physical' | 'special';
  rocks?: boolean;
  heal?: number;
}

/** Protection / Mur Lumière: turns, and what is left of the damage of their category */
export const SCREEN = { turns: 5, factor: 0.5 };

const defs = {
  toxic: {
    name: 'Toxik',
    family: 'poison',
    moves: ['toxic'],
    accuracy: 90,
    status: 'psn',
    type: 'poison',
    immune: ['poison', 'steel'],
  },
  thunderwave: {
    name: 'Cage-Éclair',
    family: 'paralysis',
    moves: ['thunder-wave'],
    accuracy: 90,
    status: 'par',
    type: 'electric',
    immune: ['electric', 'ground'],
  },
  glare: {
    name: 'Regard Médusant',
    family: 'paralysis',
    moves: ['glare'],
    accuracy: 100,
    status: 'par',
    immune: ['electric'],
  },
  stunspore: {
    name: 'Para-Spore',
    family: 'paralysis',
    moves: ['stun-spore'],
    accuracy: 75,
    status: 'par',
    type: 'grass',
    immune: ['electric', 'grass'],
  },
  willowisp: {
    name: 'Feu Follet',
    family: 'burn',
    moves: ['will-o-wisp'],
    accuracy: 85,
    status: 'brn',
    type: 'fire',
    immune: ['fire'],
  },
  spore: {
    name: 'Spore',
    family: 'sleep',
    moves: ['spore'],
    accuracy: 100,
    sleep: true,
    type: 'grass',
    immune: ['grass'],
  },
  sleeppowder: {
    name: 'Poudre Dodo',
    family: 'sleep',
    moves: ['sleep-powder'],
    accuracy: 75,
    sleep: true,
    type: 'grass',
    immune: ['grass'],
  },
  lovelykiss: { name: 'Grobisou', family: 'sleep', moves: ['lovely-kiss'], accuracy: 75, sleep: true },
  hypnosis: { name: 'Hypnose', family: 'sleep', moves: ['hypnosis'], accuracy: 60, sleep: true },
  sing: { name: 'Berceuse', family: 'sleep', moves: ['sing', 'grass-whistle'], accuracy: 55, sleep: true },
  leechseed: {
    name: 'Vampigraine',
    family: 'seed',
    moves: ['leech-seed'],
    accuracy: 90,
    seed: true,
    type: 'grass',
    immune: ['grass'],
  },
  stealthrock: { name: 'Piège de Roc', family: 'rocks', moves: ['stealth-rock'], rocks: true },
  recover: {
    name: 'Soin',
    family: 'heal',
    moves: [
      'recover',
      'roost',
      'soft-boiled',
      'slack-off',
      'synthesis',
      'moonlight',
      'morning-sun',
      'milk-drink',
      'shore-up',
      'heal-order',
    ],
    heal: 0.5,
  },
  swordsdance: { name: 'Danse-Lames', family: 'swordsdance', moves: ['swords-dance'], boost: { atk: 2 } },
  nastyplot: { name: 'Machination', family: 'nastyplot', moves: ['nasty-plot'], boost: { spa: 2 } },
  calmmind: { name: 'Plénitude', family: 'calmmind', moves: ['calm-mind'], boost: { spa: 1.5, spd: 1.5 } },
  quiverdance: {
    name: 'Papillodanse',
    family: 'quiverdance',
    moves: ['quiver-dance'],
    boost: { spa: 1.5, spd: 1.5, spe: 1.5 },
  },
  dragondance: {
    name: 'Danse Draco',
    family: 'dragondance',
    moves: ['dragon-dance'],
    boost: { atk: 1.5, spe: 1.5 },
  },
  irondefense: {
    name: 'Mur de Fer',
    family: 'defense',
    moves: ['iron-defense', 'acid-armor', 'barrier'],
    boost: { def: 2 },
  },
  agility: {
    name: 'Hâte',
    family: 'agility',
    moves: ['agility', 'rock-polish', 'autotomize'],
    boost: { spe: 2 },
  },
  charm: { name: 'Charme', family: 'charm', moves: ['charm', 'feather-dance'], lower: { atk: 0.5 } },
  reflect: { name: 'Protection', family: 'reflect', moves: ['reflect'], screen: 'physical' },
  lightscreen: { name: 'Mur Lumière', family: 'lightscreen', moves: ['light-screen'], screen: 'special' },
} satisfies Record<string, SupportDef>;

export type SupportId = keyof typeof defs;
export const SUPPORT_IDS = Object.keys(defs) as SupportId[];

const STAT: Record<keyof BaseStats, string> = {
  hp: 'PV',
  atk: 'Attaque',
  def: 'Défense',
  spa: 'Attaque Spéciale',
  spd: 'Défense Spéciale',
  spe: 'Vitesse',
};
const times = (x: number) => `×${String(x).replace('.', ',')}`;
const stats = (by: Partial<BaseStats>) =>
  (Object.entries(by) as [keyof BaseStats, number][]).map(([k, v]) => `${STAT[k]} ${times(v)}`).join(', ');

/** What a technique does, with its numbers */
function describe(d: SupportDef): string {
  const odds = d.accuracy ? ` (précision ${d.accuracy})` : '';
  if (d.status === 'psn') return `Poison grave : 1/16 des PV, puis 1/16 de plus à chaque tour${odds}`;
  if (d.status === 'par') return `Paralyse : Vitesse ×0,5, 1 chance sur 4 de ne pas agir${odds}`;
  if (d.status === 'brn') return `Brûle : 1/16 des PV par tour, attaques physiques ×0,5${odds}`;
  if (d.sleep) return `Endort pendant 1 à 3 tours${odds}`;
  if (d.seed) return `Vole 1/8 des PV de la cible à chaque tour${odds}`;
  if (d.rocks) return 'Chaque adversaire qui entre ensuite perd 1/8 de ses PV × sa faiblesse à la Roche';
  if (d.heal) return 'Rend la moitié des PV (utilisé sous la moitié)';
  if (d.screen)
    return `Pendant ${SCREEN.turns} tours, dégâts ${d.screen === 'physical' ? 'physiques' : 'spéciaux'} subis par l’équipe ${times(SCREEN.factor)}`;
  if (d.lower) return `Adversaire : ${stats(d.lower)}`;
  return stats(d.boost ?? {});
}

export const SUPPORTS = Object.fromEntries(
  SUPPORT_IDS.map((id) => [id, { ...(defs[id] as SupportDef), description: describe(defs[id]) }]),
) as Record<SupportId, SupportDef & { description: string }>;
