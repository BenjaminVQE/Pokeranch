import { ARENA_TIERS, AWAKENING, BATTLE, FUSION, PVP, getSpecies, type CinematicId } from '@pokeranch/shared';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { startMusic, stopMusic, syncMusicMute } from '../../audio/music';
import { isMuted, playCry, setMuted, sfx } from '../../audio/sfx';
import { artworkUrl } from '../../lib/assets';
import { AwakeningPips } from './Awakening';
import { PokeSprite } from './common';
import { StarChip } from './StarChip';
import { ExtremeIcon, HardIcon } from './TitleEmblem';
import { useTypewriter } from './useTypewriter';

const CINEMATIC_MUSIC = '/assets/cinematics/i-did-it.mp3';

/** What is shown next to the Professor while a line is said */
type Stage =
  | 'none'
  | 'trio'
  | 'merge'
  | 'stars'
  | 'peak'
  | 'gauge'
  | 'pips'
  | 'badges'
  | 'versus'
  | 'attacks'
  | 'leagues';
interface Line {
  text: string;
  stage: Stage;
}

/** The Pokémon the cinematic is about, and the numbers it quotes */
export interface CinematicSubject {
  speciesId: number;
  stars: number;
  /** The Arena's: three of the player's Pokémon */
  team?: number[];
}

function scriptOf(id: CinematicId, s: CinematicSubject): { lines: Line[]; cta: string } {
  const name = getSpecies(s.speciesId).name;
  if (id === 'arena')
    return {
      cta: 'Voir l’Arène PvP',
      lines: [
        {
          text: 'Toutes les arènes vaincues ! Tu n’as plus rien à prouver aux Champions… mais les autres dresseurs, eux, t’attendent.',
          stage: 'versus',
        },
        {
          text: `Voici l’Arène PvP : du 3 contre 3, et c’est toi qui commandes chaque tour. Choisis bien la place de tes Pokémon, ceux des côtés n’atteignent pas tout le monde !`,
          stage: 'versus',
        },
        {
          text: `Tout le monde combat au niveau ${PVP.level}, sans étoiles ni éveil : ce qui compte, c’est ta stratégie. Et ${PVP.maxLegendary} seul Légendaire ou Fabuleux par équipe.`,
          stage: 'versus',
        },
        {
          text: 'Compose une équipe pour attaquer et une pour te défendre. Chaque Pokémon a 2 attaques, classées C, B, A ou S, que tu peux relancer.',
          stage: 'attacks',
        },
        {
          text: `Gagne des points pour grimper de ligue en ligue. À la fin de la saison, ta ligue te donne ses titres pour la suivante, le premier devient Champion de l’Arène, et les points repartent à zéro !`,
          stage: 'leagues',
        },
        {
          text: 'Alors, prêt à défier les meilleurs dresseurs ? Je veux voir ça !',
          stage: 'versus',
        },
      ],
    };
  if (id === 'fusion')
    return {
      cta: 'Aller à la Collection',
      lines: [
        {
          text: `Tiens, tiens… Que vois-je dans ta Collection ? ${FUSION.copiesRequired} ${name} identiques !`,
          stage: 'trio',
        },
        {
          text: 'Voilà le moment de te parler de la fusion, une technique que j’étudie depuis des années.',
          stage: 'trio',
        },
        {
          text: `Quand tu as ${FUSION.copiesRequired} exemplaires du même Pokémon, avec le même nombre d’étoiles, tu peux les fusionner en un seul…`,
          stage: 'merge',
        },
        {
          text: `…qui gagne une étoile ! Chaque étoile ajoute ${Math.round(FUSION.statBonusPerStar * 100)} % à toutes ses stats et renforce son talent. Et ça va jusqu’à ${FUSION.maxStars} étoiles !`,
          stage: 'stars',
        },
        {
          text: 'Le Pokémon obtenu garde le meilleur niveau des trois. Rien n’est perdu, à part des doublons !',
          stage: 'stars',
        },
        {
          text: 'Alors n’attends pas : va dans ta Collection et lance ta première fusion ! Le bouton « Fusion auto » fait tout d’un coup pour toi.',
          stage: 'none',
        },
      ],
    };
  return {
    cta: 'Voir ma Collection',
    lines: [
      {
        text: `Incroyable ! Ton ${name} est niveau ${BATTLE.maxLevel} et a ${s.stars} étoiles… Il a atteint le sommet !`,
        stage: 'peak',
      },
      {
        text: 'Mais ce n’est pas la fin. Mes instruments ont détecté une étrange énergie, loin au nord de la planète…',
        stage: 'peak',
      },
      {
        text: 'Elle permet à un Pokémon de dépasser son potentiel. À une condition : que son dresseur et lui soient en parfaite synergie.',
        stage: 'peak',
      },
      {
        text: 'Je l’appelle l’Éveil ! Désormais, l’XP que ton Pokémon gagne ne se perd plus : elle remplit une jauge d’éveil, le signe de votre synergie.',
        stage: 'gauge',
      },
      {
        text: `Quand la jauge est pleine, tu peux l’éveiller contre des Baies. Chaque rang multiplie toutes ses stats, et ça va jusqu’au rang ${AWAKENING.maxRank} !`,
        stage: 'pips',
      },
      {
        text: 'C’est pour ça que chaque rang demande des badges : vaincre les Champions prouve ta synergie avec ton Pokémon. D’abord, battre Alisma, la dernière dresseuse de Paldea, en mode Hard. Ensuite, les Arènes du mode Extrême, région après région : leurs Champions ont ressenti l’énergie du nord, et leurs Pokémon sont plus puissants que jamais !',
        stage: 'badges',
      },
      {
        text: 'Ça se passe dans la fiche du Pokémon, dans ta Collection. Je compte sur toi pour en faire une légende !',
        stage: 'none',
      },
    ],
  };
}

/**
 * A short cinematic of Professor Chen, in the style of the introduction: a few lines typed one letter at a time with something
 * to look at next to him. A click (or Enter) goes on; it can be skipped. `onDone(go)` is called at the end (go: the player
 * took the button of the last line, which takes them where the cinematic is about).
 */
export function ProfessorCinematic({
  id,
  subject,
  onDone,
}: {
  id: CinematicId;
  subject: CinematicSubject;
  onDone: (go: boolean) => void;
}) {
  const { lines, cta } = scriptOf(id, subject);
  const [i, setI] = useState(0);
  const line = lines[Math.min(i, lines.length - 1)]!;
  const last = i >= lines.length - 1;
  // (French typography: no line break before ! ? : ; », so that a mark never stands alone on a line)
  // The sound switch of the whole game, repeated here for the player who had cut the sound
  const [muted, setMutedState] = useState(isMuted());
  const { out, done, finish } = useTypewriter(line.text.replace(/ ([!?:;»])/g, '\u00a0$1'));

  useEffect(() => {
    if (i === 0) playCry(subject.speciesId, 0.25);
  }, [i, subject.speciesId]);

  // The music of the cinematic ("I did it"), like the introduction has its own: it fades in, and out when the cinematic ends.
  // (Its level is set so that it is as loud as the introduction's, the file being mastered louder.)
  useEffect(() => {
    startMusic({ url: CINEMATIC_MUSIC, level: 0.02 });
    return () => stopMusic(0.8);
  }, []);

  const next = useCallback(() => {
    if (!done) return finish();
    if (last) return; // the last line waits for its button
    sfx.click();
    setI((n) => n + 1);
  }, [done, finish, last]);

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

  return (
    <div className="intro cine" onClick={next} role="dialog" aria-label="Professeur Chen">
      <button
        className={`btn small cine-sound ${muted ? 'btn-red' : 'btn-ghost'}`}
        title={muted ? 'Remettre le son' : 'Couper le son'}
        onClick={(e) => {
          e.stopPropagation();
          setMuted(!muted);
          setMutedState(!muted);
          syncMusicMute();
          if (muted) sfx.click();
        }}
      >
        {muted ? '🔇 Son coupé : l’activer' : '🔊 Son'}
      </button>
      <button
        className="btn btn-ghost small intro-skip"
        onClick={(e) => {
          e.stopPropagation();
          onDone(false);
        }}
      >
        Passer »
      </button>
      <div className="intro-stage">
        <div className="intro-props">
          <CineStage key={line.stage} stage={line.stage} subject={subject} id={id} />
        </div>
        <img className="intro-chen" src="/assets/intro/chen.png" alt="Professeur Chen" />
      </div>
      <div className="intro-box">
        <b className="intro-name">Prof. Chen</b>
        <p>{out}</p>
        {done && !last && <span className="intro-more">▼</span>}
        {done && last && (
          <div className="cine-actions">
            <button
              className="btn btn-gold"
              onClick={(e) => {
                e.stopPropagation();
                sfx.click();
                onDone(true);
              }}
            >
              {cta}
            </button>
            <button
              className="btn btn-ghost"
              onClick={(e) => {
                e.stopPropagation();
                onDone(false);
              }}
            >
              Plus tard
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function CineStage({ stage, subject, id }: { stage: Stage; subject: CinematicSubject; id: CinematicId }) {
  const { speciesId, stars } = subject;
  // The rank lights up one by one while the Professor talks about the ranks
  const [rank, setRank] = useState(0);
  useEffect(() => {
    if (stage !== 'pips') return;
    const t = window.setInterval(() => setRank((r) => (r >= AWAKENING.maxRank ? r : r + 1)), 420);
    return () => window.clearInterval(t);
  }, [stage]);
  if (stage === 'versus')
    return (
      <div className="cine-versus">
        {(subject.team ?? [speciesId]).map((s, k) => (
          <div key={k} className="cine-card" style={{ animationDelay: `${k * 0.15}s` }}>
            <PokeSprite id={s} size={84} />
          </div>
        ))}
        <b>VS</b>
        {[0, 1, 2].map((k) => (
          <div
            key={`foe-${k}`}
            className="cine-card mystery"
            style={{ animationDelay: `${0.5 + k * 0.15}s` }}
          >
            ?
          </div>
        ))}
      </div>
    );
  if (stage === 'attacks')
    return (
      <div className="cine-versus">
        {ARENA_TIERS.map((t, k) => (
          <span
            key={t}
            className={`arena-tier tier-${t} cine-card`}
            style={{ animationDelay: `${k * 0.25}s` }}
          >
            {t}
          </span>
        ))}
      </div>
    );
  if (stage === 'leagues')
    return (
      <div className="cine-versus">
        {PVP.leagues.map((l, k) => (
          <span
            key={l.id}
            className="league-badge cine-card"
            style={{ '--lc': l.color, animationDelay: `${k * 0.3}s` } as CSSProperties}
          >
            ⚔ {l.name}
          </span>
        ))}
      </div>
    );
  if (stage === 'trio')
    return (
      <div className="cine-trio">
        {[0, 1, 2].map((k) => (
          <div key={k} className="cine-card" style={{ animationDelay: `${k * 0.15}s` }}>
            <PokeSprite id={speciesId} size={84} />
            <StarChip n={stars} />
          </div>
        ))}
      </div>
    );
  if (stage === 'merge')
    return (
      <div className="cine-merge">
        {[-1, 0, 1].map((k) => (
          <img
            key={k}
            className="cine-in"
            style={{ ['--dx' as string]: `${k * 110}px` }}
            src={artworkUrl(speciesId)}
            alt=""
          />
        ))}
        <div className="cine-out">
          <img src={artworkUrl(speciesId)} alt="" />
          <StarChip n={Math.min(FUSION.maxStars, stars + 1)} />
        </div>
      </div>
    );
  if (stage === 'stars')
    return (
      <div className="cine-single">
        <img src={artworkUrl(speciesId)} alt="" />
        <span className="cine-stars">
          <StarChip n={stars} />
          <span aria-hidden>→</span>
          <StarChip n={Math.min(FUSION.maxStars, stars + 1)} />
        </span>
        <small>+{Math.round(FUSION.statBonusPerStar * 100)} % de stats par étoile</small>
      </div>
    );
  if (stage === 'peak')
    return (
      <div className="cine-single">
        <img src={artworkUrl(speciesId)} alt="" />
        <span className="cine-stars">
          <StarChip n={stars} />
          <b>Niv. {BATTLE.maxLevel}</b>
        </span>
      </div>
    );
  if (stage === 'gauge')
    return (
      <div className="cine-single">
        <img src={artworkUrl(speciesId)} alt="" />
        <div className="awaken-gauge cine-gauge" aria-hidden>
          <div />
          <span>Jauge d’éveil</span>
        </div>
      </div>
    );
  if (stage === 'pips')
    return (
      <div className="cine-single">
        <img src={artworkUrl(speciesId)} alt="" />
        <AwakeningPips rank={rank} size={22} />
        <small>
          Rang {rank} sur {AWAKENING.maxRank}
        </small>
      </div>
    );
  if (stage === 'badges' && id === 'awakening')
    return (
      <div className="cine-badges">
        <span>
          <HardIcon size={44} />
          <b>Hard</b>
          <small>rang 1</small>
        </span>
        <span>
          <ExtremeIcon size={44} />
          <b>Extrême</b>
          <small>rangs 2 à {AWAKENING.maxRank}</small>
        </span>
      </div>
    );
  return null;
}
