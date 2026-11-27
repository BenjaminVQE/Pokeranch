import { RESEARCH, type ResearchTech } from '../config/balance';

export const RESEARCH_TECHS = Object.keys(RESEARCH.techs) as ResearchTech[];

export type ResearchLevels = Record<ResearchTech, number>;

/** What a city has studied: the finished levels, plus the research in progress once its time is over */
export function researchLevels(
  city: {
    research: Partial<Record<string, number>>;
    researchTech: string | null;
    researchEndsAt: Date | null;
  },
  at: Date,
): ResearchLevels {
  const done =
    city.researchEndsAt && city.researchEndsAt.getTime() <= at.getTime() ? city.researchTech : null;
  return Object.fromEntries(
    RESEARCH_TECHS.map((t) => [
      t,
      Math.min(RESEARCH.maxLevel, (city.research[t] ?? 0) + (done === t ? 1 : 0)),
    ]),
  ) as ResearchLevels;
}

/** The share a research gives at `level` (0.06 = 6 %) */
export const researchShare = (tech: ResearchTech, level: number) => RESEARCH.techs[tech].perLevel * level;

/** Price of reaching `level`, and its duration (divided by the world speed) */
export function researchCost(level: number, speed = 1) {
  const c = RESEARCH.levels[level - 1]!;
  return {
    pokedollars: c.pokedollars,
    baies: c.baies,
    seconds: Math.max(1, Math.round((c.hours * 3600) / speed)),
  };
}
