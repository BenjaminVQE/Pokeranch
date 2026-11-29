import { useQueryClient } from '@tanstack/react-query';
import {
  AWAKENING,
  BALLS,
  BATTLE,
  evolutionChoices,
  getSpecies,
  xpToNext,
  type BallType,
} from '@pokeranch/shared';
import { useEffect, useRef, useState } from 'react';
import type { BattleResponse } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { BattleScene } from '../../game/BattleScene';
import { SCENE_OVERHEAD_MAX_MS, SCENE_OVERHEAD_MS, battleDurationMs } from '../../game/battleTiming';
import { PhaserOverlay } from '../../game/PhaserOverlay';
import { useAwakeningTuning, usePatchPlayer } from '../../api/hooks';
import { useUi } from '../../stores/ui';
import { badgeUrl } from '../../lib/assets';
import { setBgTimeout } from '../../lib/bgTimer';
import { AwakeningPips } from './Awakening';
import { ItemIcon, PokeSprite } from './common';

const nf = (n: number) => n.toLocaleString('fr-FR');

/** In auto mode the result stays on screen this long (so the loot can be read) before the next fight starts */
const AUTO_RESULT_MS = 700;

export function BattleOverlay() {
  const { battle, setBattle, autoFarm, autoHidden, stopAutoFarm, autoFarmAdd } = useUi();
  const qc = useQueryClient();
  const patch = usePatchPlayer();
  // When this fight started on screen (a hidden one lasts as long from there)
  // (`timed`: watched from start to end at one speed, so its length tells what this machine adds around a replay)
  const startedAt = useRef({ battle: null as unknown, at: 0, timed: true });
  if (battle && startedAt.current.battle !== battle)
    startedAt.current = { battle, at: Date.now(), timed: !document.hidden };
  const overhead = useRef(SCENE_OVERHEAD_MS);
  // The player put the fight window away: this fight stays away until its end (even if they ask for the window back: its
  // animation would start over), the next ones show again
  const putAway = useRef<unknown>(null);
  if (battle && autoFarm && autoHidden) putAway.current = battle;
  const masked = !!battle && putAway.current === battle;
  const counted = useRef<unknown>(null);
  const [phase, setPhase] = useState<'scene' | 'result'>('scene');
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef({ value: 1 });
  useEffect(() => setPhase('scene'), [battle]);
  // The player is on another tab or window: the auto mode goes on, without the animation (nobody is watching it, and a
  // hidden page does not draw anyway): the fight shows its result at once
  const [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => {
    const on = () => {
      startedAt.current.timed = false;
      setHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  const inBackground = !!autoFarm && hidden;
  const showResult = phase === 'result' || inBackground;
  const running = autoFarm !== null;
  // A fight nobody sees: it takes the time its animation would have taken, then its gains reach the top bar
  useEffect(() => {
    if (!masked || !battle) return;
    const { data } = battle;
    const settle = () => {
      patch({ pokedollars: data.pokedollars, balls: data.balls });
      ['pve', 'player', 'collection', 'pokedex'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
      setBattle(null);
    };
    const finish = () => {
      if (counted.current !== battle) {
        counted.current = battle;
        if (data.rewards.won) autoFarmAdd({ wins: 1, pokedollars: data.rewards.pokedollars ?? 0 });
      }
      if (!data.rewards.won) stopAutoFarm('Défaite : la zone est trop dure pour ton équipe.');
      settle();
    };
    if (!running) {
      finish(); // the player stopped the auto mode: the fight (already played by the server) is closed
      return;
    }
    const lasts =
      battleDurationMs(data.result.events, !!data.partner) / speedRef.current.value +
      overhead.current +
      AUTO_RESULT_MS;
    return setBgTimeout(finish, Math.max(0, startedAt.current.at + lasts - Date.now()));
  }, [masked, battle, running, patch, qc, setBattle, stopAutoFarm, autoFarmAdd]);
  // Auto mode: a won fight closes by itself after a moment (the next one follows); a defeat stops the auto mode
  useEffect(() => {
    if (!autoFarm || !battle || !showResult || masked) return;
    // The gains of this fight go to the running total (once per fight)
    if (counted.current !== battle) {
      counted.current = battle;
      if (battle.data.rewards.won)
        autoFarmAdd({ wins: 1, pokedollars: battle.data.rewards.pokedollars ?? 0 });
    }
    if (!battle.data.rewards.won) {
      stopAutoFarm('Défaite : la zone est trop dure pour ton équipe.');
      return;
    }
    // (a worker timer: it keeps its pace when the tab is hidden)
    // In a hidden tab the fight lasts as long as its animation would have (at the chosen speed): not faster than by hand
    const wait = inBackground
      ? battleDurationMs(battle.data.result.events, !!battle.data.partner) / speedRef.current.value +
        overhead.current +
        AUTO_RESULT_MS
      : AUTO_RESULT_MS;
    return setBgTimeout(() => setBattle(null), wait);
  }, [autoFarm, battle, showResult, masked, inBackground, setBattle, stopAutoFarm, autoFarmAdd]);
  if (!battle || masked) return null;
  const done = () => {
    if (startedAt.current.timed) {
      const replay =
        battleDurationMs(battle.data.result.events, !!battle.data.partner) / speedRef.current.value;
      overhead.current = Math.min(
        SCENE_OVERHEAD_MAX_MS,
        Math.max(0, Date.now() - startedAt.current.at - replay),
      );
    }
    setPhase('result');
  };
  const changeSpeed = (v: number) => {
    speedRef.current.value = v;
    startedAt.current.timed = false;
    setSpeed(v);
  };
  return (
    <div className="overlay battle-overlay">
      <div className="battle-window">
        {!showResult ? (
          <>
            <PhaserOverlay
              scene={BattleScene}
              data={{
                battle: battle.data,
                intro: battle.intro,
                enemyName: battle.enemyName,
                speed: speedRef.current,
                onDone: done,
              }}
            />
            <div className="battle-controls">
              {[1, 2, 4].map((v) => (
                <button
                  key={v}
                  className={`btn btn-ghost small ${speed === v ? 'active' : ''}`}
                  onClick={() => changeSpeed(v)}
                >
                  ×{v}
                </button>
              ))}
            </div>
          </>
        ) : (
          <BattleResult
            battle={battle.data}
            onClose={() => setBattle(null)}
            auto={
              autoFarm
                ? { fights: autoFarm.fights, onStop: () => stopAutoFarm('Tu as arrêté l’auto.') }
                : null
            }
          />
        )}
      </div>
    </div>
  );
}

function XpRow({
  g,
  stars,
  shiny = false,
}: {
  g: BattleResponse['rewards']['xp'][number];
  stars: number;
  shiny?: boolean;
}) {
  const s = getSpecies(g.speciesId);
  const up = g.levelAfter > g.levelBefore;
  const tuning = useAwakeningTuning();
  useEffect(() => {
    if (up) setTimeout(() => sfx.reveal(3), 400);
  }, [up]);
  const atMax = g.levelAfter >= BATTLE.maxLevel;
  const rank = g.awakening ?? 0;
  const eligible = stars >= tuning.minStars;
  // At the maximum level, a 6-star Pokémon (the stars the admins ask for) puts its XP in its awakening gauge
  const gauge = atMax && eligible && rank < AWAKENING.maxRank;
  const need = tuning.xp[rank] ?? 0;
  const full = gauge && g.xp >= need;
  const pct = gauge
    ? need > 0
      ? Math.min(100, (g.xp / need) * 100)
      : 0
    : atMax
      ? 100
      : (g.xp / xpToNext(g.levelAfter)) * 100;
  return (
    <div className="xp-row">
      <PokeSprite id={g.speciesId} shiny={shiny} size={48} />
      <div className="xp-info">
        <b>{s.name}</b>
        {shiny && (
          <span className="shiny-mark" title="Chromatique">
            {' '}
            ✦
          </span>
        )}{' '}
        <span>Niv. {g.levelAfter}</span>
        {atMax && eligible && rank > 0 && <AwakeningPips rank={rank} size={10} />}
        {up && <span className="level-up">Niveau {g.levelAfter} !</span>}
        {!g.evolvedTo && evolutionChoices(g.speciesId, g.levelAfter).length > 0 && (
          <span className="level-up">✨ Peut évoluer : choisis sa forme dans la Collection</span>
        )}
        {g.evolvedTo && <span className="level-up">✨ Évolue en {getSpecies(g.evolvedTo).name} !</span>}
        <div className={`xp-bar ${gauge ? 'awaken' : ''}`}>
          <div style={{ width: `${pct}%` }} />
        </div>
        {gauge && (
          <small className={`awaken-line ${full ? 'full' : ''}`}>
            {full
              ? `✺ Jauge d’éveil pleine : éveille-le dans la Collection (rang ${rank + 1}) !`
              : `✺ Éveil rang ${rank + 1} : ${nf(g.xp)} / ${nf(need)} XP`}
          </small>
        )}
        {atMax && !eligible && (
          <small className="awaken-line dim">
            Éveil : à {tuning.minStars} ★ et niveau {BATTLE.maxLevel}
          </small>
        )}
        {atMax && eligible && rank >= AWAKENING.maxRank && (
          <small className="awaken-line">✺ Éveil au rang maximum</small>
        )}
      </div>
      <span className="xp-gain">
        {!atMax || g.levelBefore < BATTLE.maxLevel
          ? `+${g.gained} XP`
          : gauge
            ? full
              ? 'Prêt !'
              : `+${nf(g.gained)} XP`
            : 'Niv. max'}
      </span>
    </div>
  );
}

function BattleResult({
  battle,
  onClose,
  auto,
}: {
  battle: BattleResponse;
  onClose: () => void;
  auto: { fights: number; onStop: () => void } | null;
}) {
  const qc = useQueryClient();
  const patch = usePatchPlayer();
  const won = battle.rewards.won;
  useEffect(() => {
    // The fight is over: only now do the winnings show in the top bar
    patch({ pokedollars: battle.pokedollars, balls: battle.balls });
    ['pve', 'arena', 'player', 'collection', 'pokedex'].forEach(
      (k) => void qc.invalidateQueries({ queryKey: [k] }),
    );
    if (won && !document.hidden)
      [0, 4, 7, 12].forEach((s, i) => setTimeout(() => sfx.coin(s), 200 + i * 110));
  }, [qc, won, patch, battle]);
  // A Pokémon that evolved by level during the fight gets its evolution scene (one at a time, the first one)
  const setEvolution = useUi((u) => u.setEvolution);
  useEffect(() => {
    const ev = battle.rewards.xp.find((x) => x.evolvedTo);
    if (!ev || document.hidden) return; // nobody to watch the evolution scene in a hidden tab (the Pokémon evolved anyway)
    const mon = battle.player.find((p) => p.instanceId === ev.instanceId);
    const id = setTimeout(
      () =>
        setEvolution({ from: ev.speciesId, to: ev.evolvedTo!, shiny: !!mon?.shiny, stars: mon?.stars ?? 1 }),
      1600,
    );
    return () => clearTimeout(id);
  }, [battle, setEvolution]);
  const balls = Object.entries(battle.rewards.balls ?? {}).filter(([, q]) => q) as [BallType, number][];

  return (
    <div className="battle-result">
      <h2 className={won ? 'win' : 'lose'}>{won ? 'VICTOIRE !' : 'Défaite…'}</h2>
      {battle.rewards.badge && (
        <div className="badge-won">
          {battle.rewards.badgeSprite ? (
            <img className="won-badge-sprite" src={badgeUrl(battle.rewards.badgeSprite)} alt="" />
          ) : (
            <ItemIcon slug="star-piece" size={40} />
          )}
          <span>
            {battle.rewards.badge?.startsWith('Badge')
              ? `Tu obtiens le ${battle.rewards.badge} !`
              : `${battle.rewards.badge} !`}
          </span>
        </div>
      )}
      {battle.rewards.floor && <div className="badge-won">🗼 Étage {battle.rewards.floor} conquis !</div>}
      {won && (
        <div className="loot">
          {battle.rewards.pokedollars ? (
            <span className="pokedollars">+{battle.rewards.pokedollars.toLocaleString('fr-FR')} ₽</span>
          ) : null}
          {balls.map(([b, q]) => (
            <span key={b} className="loot-ball">
              +{q} <ItemIcon slug={BALLS[b].itemSlug} size={28} />
            </span>
          ))}
        </div>
      )}
      {battle.rewards.foundBall && (
        <div className="talent-find">
          <ItemIcon slug="poke-ball" size={28} /> Ton partenaire a trouvé une Poké Ball grâce à Ramassage !
        </div>
      )}
      <div className="xp-list">
        {battle.rewards.xp.map((g) => (
          <XpRow
            key={g.instanceId}
            g={g}
            shiny={!!battle.player.find((p) => p.instanceId === g.instanceId)?.shiny}
            stars={battle.player.find((p) => p.instanceId === g.instanceId)?.stars ?? 1}
          />
        ))}
      </div>
      {battle.mode === 'arena' && battle.rewards.arenaPoints !== undefined && (
        <div className="badge-won">
          ⚔ {battle.rewards.arenaPoints > 0 ? '+' : ''}
          {battle.rewards.arenaPoints} points d’arène
        </div>
      )}
      {!won && battle.mode !== 'arena' && (
        <p className="hint">
          Entraîne tes Pokémon dans les hautes herbes ou fusionne-les pour les rendre plus forts !
        </p>
      )}
      {auto && won && (
        <div className="auto-strip">
          <span>▶ Auto · combat {auto.fights} · le suivant démarre…</span>
          <button className="btn btn-ghost small" onClick={auto.onStop}>
            ⏹ Arrêter
          </button>
        </div>
      )}
      <button className="btn btn-red big" onClick={onClose}>
        Continuer
      </button>
    </div>
  );
}
