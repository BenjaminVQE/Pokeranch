import { BALL_TYPES, INTRO_DEMO, getSpecies, simulateBattle, type BallType } from '@pokeranch/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BattleResponse } from '../../api/types';
import { startMusic, stopMusic } from '../../audio/music';
import { playCry, sfx } from '../../audio/sfx';
import { BattleScene } from '../../game/BattleScene';
import { PhaserOverlay } from '../../game/PhaserOverlay';
import { artworkUrl, badgeUrl } from '../../lib/assets';
import { ItemIcon } from '../components/common';

/** What is shown on the stage next to the Professor while a line is said */
type Stage = 'none' | 'balls' | 'draw' | 'collection' | 'badges' | 'starters';
interface Line {
  text: string;
  stage?: Stage;
  /** The line waits for the player to do something on the stage (open the Ball, pick a starter) */
  wait?: 'open' | 'pick';
}

const LINES_BEFORE: Line[] = [
  { text: 'Bienvenue dans le monde merveilleux des Pokémon !' },
  { text: 'Je m’appelle Chen. Les gens m’appellent le Professeur Pokémon !' },
  {
    text: 'Ce monde est peuplé de créatures extraordinaires : les Pokémon. Ici, tu vas les attraper, les entraîner et les collectionner… avec tes amis !',
    stage: 'balls',
  },
  {
    text: 'Tout commence par les Balls. Chaque Ball s’ouvre sur un Pokémon ! Allez, essaie : ouvre celle-ci !',
    stage: 'draw',
    wait: 'open',
  },
  {
    text: 'Voilà ! Plus la Ball est rare, plus le Pokémon peut l’être : Chromatiques, Légendaires… Et les étoiles de la carte disent sa force.',
    stage: 'draw',
  },
  {
    text: 'Chaque Pokémon trouvé rejoint ta Collection et remplit ton Pokédex. Tes doublons ne sont pas perdus : on peut les fusionner pour gagner des étoiles !',
    stage: 'collection',
  },
  {
    text: 'Ensuite, il faut les entraîner ! Défie les Champions des Arènes de toutes les régions et gagne leurs badges. Et ce n’est que le début : Tour de Combat, hautes herbes, guildes, et tout un Monde à conquérir !',
    stage: 'badges',
  },
  {
    text: 'Mais assez parlé ! Voyons si tu as l’étoffe d’un dresseur. Je te prête un de mes Pokémon pour un petit combat d’entraînement. Choisis-le !',
    stage: 'starters',
    wait: 'pick',
  },
];
const LINES_AFTER: Line[] = [
  { text: 'Bravo ! Tu m’as battu ! Quel talent !' },
  {
    text: 'Tu vois, avec un bon Pokémon à tes côtés, tout est possible. Celui-ci n’était qu’un prêt pour la démonstration : ton vrai partenaire, tu le choisiras une fois ton compte créé.',
  },
  { text: 'Alors, dis-moi : qui es-tu, jeune dresseur ?' },
];

const ZERO_BALLS = Object.fromEntries(BALL_TYPES.map((b) => [b, 0])) as Record<BallType, number>;

/** The demo fight, played with the real engine: always won (a test checks it for every starter and many seeds). */
function demoBattle(starter: number): BattleResponse {
  const player = [{ speciesId: starter, level: INTRO_DEMO.starterLevel, stars: 1 }];
  const enemy = [{ speciesId: INTRO_DEMO.taurosId, level: INTRO_DEMO.taurosLevel, stars: 1 }];
  const result = simulateBattle(player, enemy, INTRO_DEMO.seed);
  return {
    battleId: 0,
    mode: 'gym',
    ref: '0',
    player,
    enemy,
    result,
    rewards: { won: result.winner === 0, xp: [] },
    pokedollars: 0,
    balls: ZERO_BALLS,
    partner: null,
  };
}

/** Types the text one letter at a time; a click finishes it first, then moves on */
function useTypewriter(text: string) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    const id = window.setInterval(() => setShown((n) => (n >= text.length ? n : n + 1)), 24);
    return () => window.clearInterval(id);
  }, [text]);
  return { out: text.slice(0, shown), done: shown >= text.length, finish: () => setShown(text.length) };
}

export function IntroPage({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<'before' | 'battle' | 'after'>('before');
  const [i, setI] = useState(0);
  const [opened, setOpened] = useState(false);
  const [starter, setStarter] = useState<number | null>(null);
  const speed = useRef({ value: 1 });
  const lines = phase === 'after' ? LINES_AFTER : LINES_BEFORE;
  const line = lines[Math.min(i, lines.length - 1)]!;
  const { out, done, finish } = useTypewriter(phase === 'battle' ? '' : line.text);
  // Music: browsers only allow sound after a first click / key press, so it starts then; it plays on through the
  // fight and stops when the cinematic ends
  useEffect(() => {
    const start = () => startMusic();
    window.addEventListener('pointerdown', start, { once: true });
    window.addEventListener('keydown', start, { once: true });
    return () => {
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
      stopMusic(0.8);
    };
  }, []);
  const blocked = (line.wait === 'open' && !opened) || (line.wait === 'pick' && starter === null);

  const next = useCallback(() => {
    if (phase === 'battle') return;
    if (!done) return finish();
    if (blocked) return;
    sfx.click();
    if (i + 1 < lines.length) return setI(i + 1);
    if (phase === 'before') {
      setPhase('battle');
      return;
    }
    onDone();
  }, [phase, done, finish, blocked, i, lines.length, onDone]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [next]);

  const battle = useMemo(() => (starter !== null ? demoBattle(starter) : null), [starter]);
  const stage = phase === 'before' ? (line.stage ?? 'none') : 'none';

  return (
    <div className="intro" onClick={next}>
      <button
        className="btn btn-ghost small intro-skip"
        onClick={(e) => {
          e.stopPropagation();
          onDone();
        }}
      >
        Passer l’intro »
      </button>

      <div className="intro-stage">
        <div className="intro-props">
          {stage === 'balls' && (
            <div className="intro-balls">
              {BALL_TYPES.map((b, k) => (
                <span key={b} style={{ animationDelay: `${k * 0.15}s` }}>
                  <ItemIcon slug={`${b}-ball`} size={56} />
                </span>
              ))}
            </div>
          )}
          {stage === 'draw' && <DrawDemo opened={opened} onOpen={() => setOpened(true)} />}
          {stage === 'collection' && (
            <div className="intro-dex">
              {[1, 4, 7, 25, 39, 52, 94, 133].map((id, k) => (
                <img key={id} src={artworkUrl(id)} alt="" style={{ animationDelay: `${k * 0.08}s` }} />
              ))}
            </div>
          )}
          {stage === 'badges' && (
            <div className="intro-badges">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((id, k) => (
                <img key={id} src={badgeUrl(id)} alt="" style={{ animationDelay: `${k * 0.1}s` }} />
              ))}
            </div>
          )}
          {stage === 'starters' && (
            <div className="intro-starters">
              {INTRO_DEMO.starters.map((id) => (
                <button
                  key={id}
                  className={`intro-starter ${starter === id ? 'on' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setStarter(id);
                    sfx.reveal(1);
                    playCry(id, 0.25);
                  }}
                >
                  <img src={artworkUrl(id)} alt="" />
                  <span>{getSpecies(id).name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <img className="intro-chen" src="/assets/intro/chen.png" alt="Professeur Chen" />
      </div>

      {phase !== 'battle' && (
        <div className="intro-box">
          <b className="intro-name">Prof. Chen</b>
          <p>{out}</p>
          {done && !blocked && <span className="intro-more">▼</span>}
          {done && blocked && (
            <small className="intro-hint">
              {line.wait === 'open' ? 'Clique sur la Ball !' : 'Touche un Pokémon pour le choisir.'}
            </small>
          )}
        </div>
      )}

      {phase === 'battle' && battle && (
        <div className="overlay battle-overlay" onClick={(e) => e.stopPropagation()}>
          <div className="battle-window">
            <PhaserOverlay
              scene={BattleScene}
              data={{
                battle,
                intro: 'Le Professeur Chen te défie !',
                enemyName: 'Prof. Chen',
                speed: speed.current,
                onDone: () => {
                  setI(0);
                  setPhase('after');
                },
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/** A Ball that shakes and opens on a click, revealing a card: a small taste of the real draw */
function DrawDemo({ opened, onOpen }: { opened: boolean; onOpen: () => void }) {
  const [shaking, setShaking] = useState(false);
  const click = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (opened || shaking) return;
    setShaking(true);
    sfx.shake(0);
    window.setTimeout(() => sfx.shake(1), 280);
    window.setTimeout(() => {
      sfx.pop();
      sfx.reveal(2);
      playCry(133, 0.25);
      setShaking(false);
      onOpen();
    }, 760);
  };
  if (opened)
    return (
      <div className="intro-card">
        <div className="intro-card-stars">★★★</div>
        <img src={artworkUrl(133)} alt="" />
        <b>{getSpecies(133).name}</b>
      </div>
    );
  return (
    <button className={`intro-ball ${shaking ? 'shake' : ''}`} onClick={click} aria-label="Ouvrir la Ball">
      <ItemIcon slug="ultra-ball" size={96} />
    </button>
  );
}
