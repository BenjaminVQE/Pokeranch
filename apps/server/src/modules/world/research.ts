import { eq } from 'drizzle-orm';
import { RESEARCH, researchLevels, researchShare, type ResearchTech } from '@pokeranch/shared';
import { db } from '../../db/client';
import { cities } from '../../db/schema';

type Reader = Pick<typeof db, 'select'>;
type CityResearch = Parameters<typeof researchLevels>[0];

/** The shares a city's researches give at `at` (0 for what it has not studied) */
export function researchBonus(city: CityResearch, at: Date): Record<ResearchTech, number> {
  const levels = researchLevels(city, at);
  return Object.fromEntries(
    (Object.keys(RESEARCH.techs) as ResearchTech[]).map((t) => [t, researchShare(t, levels[t])]),
  ) as Record<ResearchTech, number>;
}

export async function researchOfUser(tx: Reader, userId: string, at: Date) {
  const [city] = await tx.select().from(cities).where(eq(cities.userId, userId));
  return researchBonus(city ?? { research: {}, researchTech: null, researchEndsAt: null }, at);
}

/** Duration of a construction, shortened by the "Chantiers" research */
export const workSeconds = (seconds: number, bonus: Record<ResearchTech, number>) =>
  Math.max(1, Math.round(seconds * (1 - bonus.builders)));

/** Travel time of an army, shortened by the "Marche" research */
export const travelSeconds = (seconds: number, bonus: Record<ResearchTech, number>) =>
  Math.max(1, Math.round(seconds / (1 + bonus.march)));
