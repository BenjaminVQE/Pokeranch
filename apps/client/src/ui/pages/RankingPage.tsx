import { useQuery } from '@tanstack/react-query';
import { LEADERBOARDS, weeklyPointsTable, type LeaderboardId } from '@pokeranch/shared';
import { useState } from 'react';
import { api } from '../../api/client';
import { useMe } from '../../api/hooks';
import type { LeaderboardResult } from '../../api/types';
import { useUi } from '../../stores/ui';
import { ItemIcon } from '../components/common';
import { TrainerAvatar } from '../components/Cosmetics';
import { TitleBanner } from '../components/TitleBanner';

/** The boards, grouped so that the World ones are not mixed up with the collection ones */
const GROUPS: { label: string; boards: LeaderboardId[] }[] = [
  // The weekly ranking comes first, and is the one shown when the page opens
  { label: 'Semaine', boards: ['weekly'] },
  { label: 'Collection', boards: ['pokedex', 'shiny', 'power'] },
  { label: 'Combat', boards: ['tower'] },
  { label: '🌍 Mode Monde', boards: ['worldPower', 'kills'] },
];
const MEDALS = ['🥇', '🥈', '🥉'];

export function RankingPage() {
  const [board, setBoard] = useState<LeaderboardId>('weekly');
  /** The board whose description is shown (hover, focus or tap on its « i ») */
  const [info, setInfo] = useState<LeaderboardId | null>(null);
  const { data: me } = useMe();
  const setProfile = useUi((s) => s.setProfile);
  const { data } = useQuery({
    queryKey: ['leaderboard', board],
    queryFn: () => api.get<LeaderboardResult>(`/api/leaderboards/${board}`),
    refetchInterval: 15_000,
  });

  return (
    <div className="page ranking-page">
      <div className="rank-groups">
        {GROUPS.map((g) => (
          <div key={g.label} className={`rank-group ${g.boards.includes(board) ? 'on' : ''}`}>
            <span className="rank-group-label">{g.label}</span>
            <div className="gen-tabs">
              {g.boards.map((b) => (
                <div
                  key={b}
                  className={`rank-tab ${board === b ? 'on' : ''}`}
                  onMouseLeave={() => setInfo((i) => (i === b ? null : i))}
                >
                  <button className={board === b ? 'active' : ''} onClick={() => setBoard(b)}>
                    <ItemIcon slug={LEADERBOARDS[b].icon} size={24} />
                    {LEADERBOARDS[b].label}
                  </button>
                  <button
                    type="button"
                    className="rank-info"
                    aria-label={`À propos du classement ${LEADERBOARDS[b].label}`}
                    aria-expanded={info === b}
                    onMouseEnter={() => setInfo(b)}
                    onFocus={() => setInfo(b)}
                    onBlur={() => setInfo((i) => (i === b ? null : i))}
                    onClick={() => setInfo((i) => (i === b ? null : b))}
                  >
                    <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true" fill="currentColor">
                      <circle cx="5" cy="2" r="1" />
                      <rect x="4.1" y="3.7" width="1.8" height="4.6" rx="0.7" />
                    </svg>
                  </button>
                  {info === b && (
                    <div className="rank-pop" role="tooltip">
                      <b>{LEADERBOARDS[b].label}</b>
                      <span>{LEADERBOARDS[b].desc}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {board === 'weekly' && <WeeklyPoints />}
      {data && (
        <ol className="ranking">
          {data.entries.length === 0 && <li className="empty">Personne pour l’instant…</li>}
          {data.entries.map((e) => (
            <li
              key={e.user.id}
              className={`rank-row ${e.user.id === me?.user?.id ? 'me' : ''} ${e.rank <= 3 ? `top top-${e.rank}` : ''}`}
            >
              <span className="rank">{MEDALS[e.rank - 1] ?? `#${e.rank}`}</span>
              <button className="rank-user" onClick={() => setProfile(e.user.id)}>
                <TrainerAvatar avatar={e.user.avatar} size={34} />
                <span className="rank-name">
                  {e.user.pseudo}
                  <TitleBanner title={e.user.title} size="sm" />
                </span>
              </button>
              <span className="score">
                {e.score.toLocaleString('fr-FR')} <small>{data.meta.unit}</small>
              </span>
            </li>
          ))}
        </ol>
      )}
      {data?.me && data.me.rank > data.entries.length && (
        <div className="rank-row me">
          <span className="rank">#{data.me.rank}</span>
          <span className="rank-user">Toi</span>
          <span className="score">{data.me.score.toLocaleString('fr-FR')}</span>
        </div>
      )}
    </div>
  );
}

/** How the points of the weekly ranking are earned (from the real values of the game) */
function WeeklyPoints() {
  const sections = weeklyPointsTable();
  return (
    <details className="weekly-points" open>
      <summary>Comment gagner des points cette semaine ?</summary>
      <div className="weekly-points-grid">
        {sections.map((sec) => (
          <section key={sec.title}>
            <h4>{sec.title}</h4>
            <dl>
              {sec.rows.map((r) => (
                <div key={r.label}>
                  <dt>{r.label}</dt>
                  <dd>{r.pts}</dd>
                </div>
              ))}
            </dl>
            {sec.note && <small>{sec.note}</small>}
          </section>
        ))}
      </div>
    </details>
  );
}
