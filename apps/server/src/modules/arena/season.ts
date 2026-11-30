/**
 * The season of the PvP Arena: its ranking starts again when it ends. A week long, Monday midnight (Europe/Paris), until an
 * admin sets another end or length.
 */
import { readSetting, writeSetting } from '../../lib/settings';
import { weekKey } from '../leaderboard/service';
import { nextDigReset, parisDay } from '../mining/service';

export interface ArenaSeason {
  /** Key of the scores of the running season (they sort by date) */
  season: string;
  endsAt: string;
  days: number;
}
const KEY = 'arena-season';
const DAY = 86_400_000;

function firstEnd() {
  const weekday = (new Date(`${parisDay(new Date())}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday
  return new Date(nextDigReset().getTime() + (6 - weekday) * DAY).toISOString();
}

/** The running season; one that is over gives way to the next */
export async function currentSeason(now = new Date()): Promise<ArenaSeason> {
  const saved = await readSetting<Partial<ArenaSeason>>(KEY, {});
  let s: ArenaSeason = {
    season: saved.season ?? weekKey(),
    endsAt: saved.endsAt ?? firstEnd(),
    days: saved.days ?? 7,
  };
  if (now.getTime() >= new Date(s.endsAt).getTime()) {
    let end = new Date(s.endsAt).getTime();
    while (end <= now.getTime()) end += s.days * DAY;
    s = { season: s.endsAt, endsAt: new Date(end).toISOString(), days: s.days };
    await writeSetting(KEY, s, null);
  } else if (!saved.season) await writeSetting(KEY, s, null);
  return s;
}

/** An admin moves the end of the running season, and sets how long the next ones last */
export async function setSeasonEnd(endsAt: Date, days: number, by: string) {
  const { season } = await currentSeason();
  const next = { season, endsAt: endsAt.toISOString(), days };
  await writeSetting(KEY, next, by);
  return next;
}
