import { RARITY_LABEL, RAID, WEEKLY } from './config/balance';
import { RARITIES } from './types/pokemon';

const nf = (n: number) => n.toLocaleString('fr-FR');
const balls = (n: number, name: string) => `${n} ${name}${n > 1 ? 's' : ''}`;
/** What the weekly ranking pays, written from the real rewards (so the text cannot drift from them) */
const lot = (r: { master?: number; ultra?: number }) =>
  [r.master ? balls(r.master, 'Master Ball') : '', r.ultra ? balls(r.ultra, 'Hyper Ball') : '']
    .filter(Boolean)
    .join(' + ');
const weeklyRewardText = () => {
  // Places with the same lot are written together (« 2e et 3e : … »)
  const places: { from: number; to: number; text: string }[] = [];
  WEEKLY.rewards.forEach((r, i) => {
    const text = lot(r);
    const last = places[places.length - 1];
    if (last && last.text === text && last.to === i) last.to = i + 1;
    else places.push({ from: i + 1, to: i + 1, text });
  });
  const range = (p: { from: number; to: number }) =>
    p.from === p.to ? `${p.from}${p.from === 1 ? 'er' : 'e'}` : `${p.from}e-${p.to}e`;
  const top = places.map(
    (p) => `${range(p)} : ${p.text}${p.from === 1 ? ` + ${nf(WEEKLY.firstPlacePokedollars)} ₽` : ''}`,
  );
  return `tous les joueurs ayant des points reçoivent ${balls(WEEKLY.participationReward.great ?? 0, 'Super Ball')}, et en plus ${top.join(' ; ')}.`;
};

export interface PointsSection {
  title: string;
  /** What gives the points, and how many (written from the real values) */
  rows: { label: string; pts: string }[];
  /** A weekly ceiling that applies to the whole section */
  note?: string;
}

/**
 * How the weekly ranking points are earned, from the real values (so it cannot drift from what the server pays).
 * Shown in the info of the « Hebdo » board.
 */
export function weeklyPointsTable(): PointsSection[] {
  const w = WEEKLY;
  return [
    {
      title: 'Ouvrir des Balls (par Pokémon obtenu)',
      rows: [
        ...[...RARITIES].map((r) => ({ label: RARITY_LABEL[r], pts: `+${nf(w.pointsPerPull[r])}` })),
        { label: 'Chromatique en plus', pts: `+${nf(w.pointsPerShiny)}` },
        { label: 'Nouvelle espèce en plus', pts: `+${nf(w.pointsPerNewSpecies)}` },
      ],
      note: `Plafonné à ${nf(w.caps.pulls)} points par semaine.`,
    },
    {
      title: 'Fusion et éveil',
      rows: [
        ...w.pointsPerFusion.map((p, i) => ({ label: `Fusion vers ${i + 2} ★`, pts: `+${nf(p)}` })),
        ...w.pointsPerAwakening.map((p, i) => ({ label: `Éveil : rang ${i + 1} atteint`, pts: `+${nf(p)}` })),
      ],
    },
    {
      title: 'Combats (par victoire)',
      rows: [
        { label: 'Hautes herbes', pts: `+${nf(w.pointsPerWin.grass)}` },
        { label: 'Arène', pts: `+${nf(w.pointsPerWin.gym)}` },
        { label: 'Tour de Combat', pts: `+${nf(w.pointsPerWin.tower)}` },
      ],
      note: `Les Hautes herbes sont plafonnées à ${nf(w.caps.grass)} points par semaine.`,
    },
    {
      title: 'Monde',
      rows: [
        {
          label: 'Récolte rapportée',
          pts: `+${w.world.gather.base} + ${w.world.gather.perLevel} par niveau du site`,
        },
        {
          label: 'Camp sauvage battu',
          pts: `+${w.world.camp.base} + ${w.world.camp.perLevel} par niveau du camp`,
        },
        { label: 'Ville attaquée et prise', pts: `+${nf(w.world.cityWin)}` },
        { label: 'Ville défendue', pts: `+${nf(w.world.cityDefend)}` },
        { label: 'Armée adverse battue', pts: `+${nf(w.world.fieldWin)}` },
      ],
      note: `Récoltes et camps sont plafonnés à ${nf(w.world.farmCap)} points par semaine ; les combats entre joueurs ne le sont pas.`,
    },
    {
      title: 'Raid (selon le palier de dégâts atteint)',
      rows: RAID.tiers.map((t, i) => ({ label: t.label, pts: `+${nf(RAID.weeklyPoints[i] ?? 0)}` })),
    },
  ];
}

export const LEADERBOARDS = {
  pokedex: {
    label: 'Pokédex',
    icon: 'star-piece',
    unit: 'espèces',
    desc: 'Nombre d’espèces différentes attrapées. Chaque espèce compte une seule fois, chromatique ou non.',
  },
  shiny: {
    label: 'Chromatiques',
    icon: 'shiny-stone',
    unit: '✦',
    desc: 'Nombre d’espèces attrapées en version chromatique.',
  },
  power: {
    label: 'Puissance',
    icon: 'rare-candy',
    unit: 'pts',
    desc: 'Somme de la puissance de tous tes Pokémon, niveau compris : elle récompense la taille et la force de ta collection.',
  },
  weekly: {
    label: 'Hebdo',
    icon: 'amulet-coin',
    unit: 'pts',
    desc: `Points gagnés cette semaine dans tous les modes (tirages, combats, Tour de Combat, Monde, éveils). Remise à zéro chaque lundi à minuit : ${weeklyRewardText()}`,
  },
  trophies: {
    label: 'Trophées',
    icon: 'nugget',
    unit: '🏆',
    desc: 'Trophées gagnés en attaquant et en défendant des villes dans le Monde.',
  },
  tower: {
    label: 'Tour de Combat',
    icon: 'big-nugget',
    unit: 'étage',
    desc: 'Étage le plus haut atteint dans la Tour de Combat.',
  },
  worldPower: {
    label: 'Puissance du Monde',
    icon: 'thunder-stone',
    unit: 'pts',
    desc: 'Mode Monde : la puissance des meilleurs Pokémon que tes armées peuvent contenir. Ici l’espèce et les étoiles comptent bien plus que le niveau.',
  },
  kills: {
    label: 'Éliminations',
    icon: 'fire-stone',
    unit: 'pts',
    desc: 'Mode Monde : niveaux des Pokémon ennemis mis K.O. en combat (×1 contre un joueur, ×0,5 contre un boss, ×0,25 contre un camp). Des récompenses uniques aux paliers 300, 1 000, 3 000 et 8 000.',
  },
} as const;
export type LeaderboardId = keyof typeof LEADERBOARDS;

export interface ChatMessage {
  id: number;
  type: 'message' | 'announce' | 'system';
  /** The guild whose channel this message belongs to (null: the global chat) */
  guildId?: string | null;
  content: string;
  createdAt: string;
  user: {
    id: string;
    pseudo: string;
    avatar: string | null;
    title?: {
      text: string;
      tier: string;
      ornament: string | null;
      elite?: boolean;
      ball?: string | null;
    } | null;
  } | null;
  payload?: {
    speciesId?: number;
    shiny?: boolean;
    kind?: string;
    /** Announcement split for the ticker: «who» «before» «hl» «after» (hl is drawn in `hlColor`) */
    parts?: { before: string; hl: string; after: string; hlColor: string };
  } | null;
}
