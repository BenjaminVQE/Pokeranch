import { BATTLE, FUSION, computePower, type CinematicId } from '@pokeranch/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useAwakeningTuning, useCollection, useMe, useModeDisabled, usePve } from '../../api/hooks';
import { useUi } from '../../stores/ui';
import { ProfessorCinematic, type CinematicSubject } from './ProfessorCinematic';

/**
 * Shows the Professor Chen cinematics, once each, at the right moment:
 *  - fusion: the first time the player has three identical Pokémon (same species and stars) to fuse;
 *  - awakening: the first time a Pokémon is at the maximum level with enough stars to awaken;
 *  - arena: the PvP Arena, once every Arena of the Normal mode is beaten.
 * It waits for the Ball opening, any fight (normal, Raid, auto mode of the tall grass) or evolution to be over, and for the
 * player to be in the game proper.
 */
export function CinematicHost() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: list } = useCollection();
  const tuning = useAwakeningTuning();
  const { data: pve } = usePve();
  const arenaOff = useModeDisabled('arena');
  const opening = useUi((s) => s.opening);
  const battle = useUi((s) => s.battle);
  const evolution = useUi((s) => s.evolution);
  const raidReplay = useUi((s) => s.raidReplay);
  const autoFarm = useUi((s) => s.autoFarm);
  const arenaBusy = useUi((s) => s.arenaBusy);
  const setTab = useUi((s) => s.setTab);
  // The one being shown (kept until it ends, even if the player's collection changes meanwhile)
  const [shown, setShown] = useState<{ id: CinematicId; subject: CinematicSubject } | null>(null);
  // Dismissed in this session, while the server answer is on its way
  const [dismissed, setDismissed] = useState<CinematicId[]>([]);

  const seen = me?.user?.seenCinematics;
  const candidate = useMemo(() => {
    if (!seen || !list || !me?.user?.starterSpeciesId) return null;
    if (!seen.includes('fusion') && !dismissed.includes('fusion')) {
      const groups = new Map<string, { speciesId: number; stars: number; n: number }>();
      for (const m of list) {
        if (m.stars >= FUSION.maxStars) continue;
        const k = `${m.speciesId}-${m.stars}`;
        const g = groups.get(k) ?? { speciesId: m.speciesId, stars: m.stars, n: 0 };
        g.n += 1;
        groups.set(k, g);
      }
      const g = [...groups.values()].find((x) => x.n >= FUSION.copiesRequired);
      if (g) return { id: 'fusion' as const, subject: { speciesId: g.speciesId, stars: g.stars } };
    }
    // (a player who already has an awakened Pokémon knows about the awakening: no cinematic for them)
    if (
      !seen.includes('awakening') &&
      !dismissed.includes('awakening') &&
      !list.some((m) => m.awakening > 0)
    ) {
      const best = list
        .filter((m) => m.level >= BATTLE.maxLevel && m.stars >= tuning.minStars)
        .sort(
          (a, b) =>
            computePower(b.speciesId, b.stars, b.level, b.awakening) -
            computePower(a.speciesId, a.stars, a.level, a.awakening),
        )[0];
      if (best)
        return {
          id: 'awakening' as const,
          subject: { speciesId: best.speciesId, stars: best.stars },
        };
    }
    // The PvP Arena opens when every Arena of the Normal mode is beaten
    if (
      !seen.includes('arena') &&
      !dismissed.includes('arena') &&
      !arenaOff &&
      pve &&
      pve.gyms.length > 0 &&
      pve.badges >= pve.gyms.length
    ) {
      const best = [...list].sort(
        (a, b) =>
          computePower(b.speciesId, b.stars, b.level, b.awakening) -
          computePower(a.speciesId, a.stars, a.level, a.awakening),
      );
      const team = [...new Set(best.map((m) => m.speciesId))].slice(0, 3);
      if (team.length) return { id: 'arena' as const, subject: { speciesId: team[0]!, stars: 1, team } };
    }
    return null;
  }, [seen, list, me?.user?.starterSpeciesId, tuning, dismissed, pve, arenaOff]);

  // Recorded on the account as soon as it is shown (not at the end): a reload, a closed tab or a skipped line never brings it back
  const markSeen = (id: CinematicId) => {
    setDismissed((d) => (d.includes(id) ? d : [...d, id]));
    void api
      .post<{ seenCinematics: string[] }>('/api/auth/cinematic', { id })
      .then((r) =>
        qc.setQueryData<{ user: NonNullable<typeof me>['user'] }>(['me'], (old) =>
          old?.user ? { user: { ...old.user, seenCinematics: r.seenCinematics } } : old,
        ),
      )
      .catch(() => {
        /* not recorded: the session still does not show it twice (see `dismissed`) */
      });
  };

  // A short pause once the moment is there, so that it does not land on top of what the player was looking at
  // (every kind of fight, the auto mode between two fights too: a cinematic never cuts one, it comes after the last one)
  const busy = !!opening || !!battle || !!evolution || raidReplay || !!autoFarm || arenaBusy;
  useEffect(() => {
    if (shown || busy || !candidate) return;
    const t = window.setTimeout(() => {
      setShown(candidate);
      markSeen(candidate.id);
    }, 1800);
    return () => window.clearTimeout(t);
  }, [shown, busy, candidate]);

  if (!shown) return null;
  const finish = (go: boolean) => {
    setShown(null);
    if (go) setTab(shown.id === 'arena' ? 'arena' : 'collection');
  };
  return <ProfessorCinematic id={shown.id} subject={shown.subject} onDone={finish} />;
}
