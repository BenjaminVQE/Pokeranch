import { useQueryClient } from '@tanstack/react-query';
import { BALLS, getSpecies, xpToNext, type BallType } from '@pokeranch/shared';
import { useEffect, useRef, useState } from 'react';
import type { BattleResponse } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { BattleScene } from '../../game/BattleScene';
import { PhaserOverlay } from '../../game/PhaserOverlay';
import { useUi } from '../../stores/ui';
import { badgeUrl } from '../../lib/assets';
import { ItemIcon, PokeSprite } from './common';

/** In auto mode the result stays on screen this long (so the loot can be read) before the next fight starts */
const AUTO_RESULT_MS = 1000;

export function BattleOverlay() {
  const { battle, setBattle, autoFarm, stopAutoFarm, autoFarmAdd } = useUi();
  const counted = useRef<unknown>(null);
  const [phase, setPhase] = useState<'scene' | 'result'>('scene');
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef({ value: 1 });
  useEffect(() => setPhase('scene'), [battle]);
  // The auto mode runs at ×8: still readable, and faster than doing it by hand (no pause between fights). The speed the
  // player had picked comes back when the auto mode ends, so that their own fights are not left at ×8.
  const autoRunning = !!autoFarm;
  const speedBeforeAuto = useRef(1);
  const wasAuto = useRef(false);
  useEffect(() => {
    if (autoRunning && !wasAuto.current) {
      speedBeforeAuto.current = speedRef.current.value;
      speedRef.current.value = 8;
      setSpeed(8);
    } else if (!autoRunning && wasAuto.current) {
      speedRef.current.value = speedBeforeAuto.current;
      setSpeed(speedBeforeAuto.current);
    }
    wasAuto.current = autoRunning;
  }, [autoRunning]);
  // Auto mode: a won fight closes by itself after a moment (the next one follows); a defeat stops the auto mode
  useEffect(() => {
    if (!autoFarm || !battle || phase !== 'result') return;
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
    const t = setTimeout(() => setBattle(null), AUTO_RESULT_MS);
    return () => clearTimeout(t);
  }, [autoFarm, battle, phase, setBattle, stopAutoFarm, autoFarmAdd]);
  if (!battle) return null;
  const done = () => setPhase('result');
  const changeSpeed = (v: number) => {
    speedRef.current.value = v;
    setSpeed(v);
  };
  return (
    <div className="overlay battle-overlay">
      <div className="battle-window">
        {phase === 'scene' ? (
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
              {[1, 2, 4, 8].map((v) => (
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

function XpRow({ g }: { g: BattleResponse['rewards']['xp'][number] }) {
  const s = getSpecies(g.speciesId);
  const up = g.levelAfter > g.levelBefore;
  useEffect(() => {
    if (up) setTimeout(() => sfx.reveal(3), 400);
  }, [up]);
  const pct = g.levelAfter >= 100 ? 100 : (g.xp / xpToNext(g.levelAfter)) * 100;
  return (
    <div className="xp-row">
      <PokeSprite id={g.speciesId} size={48} />
      <div className="xp-info">
        <b>{s.name}</b> <span>Niv. {g.levelAfter}</span>
        {up && <span className="level-up">Niveau {g.levelAfter} !</span>}
        {g.evolvedTo && <span className="level-up">✨ Évolue en {getSpecies(g.evolvedTo).name} !</span>}
        <div className="xp-bar">
          <div style={{ width: `${pct}%` }} />
        </div>
      </div>
      <span className="xp-gain">+{g.gained} XP</span>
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
  const won = battle.rewards.won;
  useEffect(() => {
    ['pve', 'player', 'collection', 'pokedex'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
    if (won) [0, 4, 7, 12].forEach((s, i) => setTimeout(() => sfx.coin(s), 200 + i * 110));
  }, [qc, won]);
  // A Pokémon that evolved by level during the fight gets its evolution scene (one at a time, the first one)
  const setEvolution = useUi((u) => u.setEvolution);
  useEffect(() => {
    const ev = battle.rewards.xp.find((x) => x.evolvedTo);
    if (!ev) return;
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
          <XpRow key={g.instanceId} g={g} />
        ))}
      </div>
      {!won && (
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
