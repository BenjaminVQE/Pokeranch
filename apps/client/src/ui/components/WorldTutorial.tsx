import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import type { WorldState } from '../../api/types';
import { confirmDialog } from '../../stores/confirm';

interface Step {
  key: string;
  title: string;
  text: string;
  /** Done when the player did it (read from the game state, so the tutorial resumes where they left off) */
  done: (s: WorldState) => boolean;
  /** Which button of the page glows while this step is on */
  glow?: 'build' | 'army';
}

const has = (s: WorldState, type: string) => s.buildings.some((b) => b.type === type);

/** The first steps of the World, in order. The first Mine, Berry field and Barracks are free and ready at once. */
export const TUTORIAL_STEPS: Step[] = [
  {
    key: 'mine',
    title: 'Construis une Mine de Pokédollars',
    text: 'Ta ville est vide : à toi de la bâtir ! Clique sur « Construire », choisis la Mine, puis pose-la sur une case libre dans les murs. Elle produit des Pokédollars même quand tu es parti.',
    done: (s) => has(s, 'mine'),
    glow: 'build',
  },
  {
    key: 'berry',
    title: 'Ajoute un Champ de Baies',
    text: 'Les Baies servent à améliorer tes bâtiments et ta ville. Même chose : « Construire », puis le Champ de Baies, sur une case libre.',
    done: (s) => has(s, 'berry'),
    glow: 'build',
  },
  {
    key: 'barracks',
    title: 'Construis une Caserne',
    text: 'La Caserne décide combien tes armées peuvent porter de butin, et débloque plus d’armées en montant de niveau.',
    done: (s) => has(s, 'barracks'),
    glow: 'build',
  },
  {
    key: 'army',
    title: 'Compose ta première armée',
    text: 'Dans « Mes armées », clique sur « Créer » et choisis jusqu’à 3 Pokémon. Ce sont eux qui partent sur la carte : plus ils sont forts (espèce et étoiles comptent plus que le niveau), plus ils portent et gagnent.',
    done: (s) => s.armies.length > 0,
    glow: 'army',
  },
  {
    key: 'send',
    title: 'Envoie-la récolter',
    text: 'Clique sur un site de la carte (mine, champ de baies, labo), puis « Envoyer récolter ». L’armée marche, récolte, puis rentre avec le butin. Un camp sauvage, lui, se combat.',
    done: (s) => s.armies.some((a) => a.status !== 'home'),
  },
];

/** The key of the step the player is on (null when everything is done), used to make the right button glow */
export function currentTutorialStep(s: WorldState): Step | null {
  return TUTORIAL_STEPS.find((st) => !st.done(s)) ?? null;
}

/** The guide card shown over the map the first time the player comes to the World */
export function WorldTutorial({ state }: { state: WorldState }) {
  const qc = useQueryClient();
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const cur = currentTutorialStep(state);
  const total = TUTORIAL_STEPS.length;
  const index = cur ? TUTORIAL_STEPS.indexOf(cur) : total;
  // Someone who already did something does not get the welcome again after a reload
  const welcome = !started && index === 0 && state.buildings.length === 0;

  const finish = async () => {
    setBusy(true);
    try {
      await api.post('/api/world/tutorial', {});
      await qc.invalidateQueries({ queryKey: ['world'] });
    } finally {
      setBusy(false);
    }
  };
  const skip = async () => {
    if (
      await confirmDialog('Tu pourras tout découvrir par toi-même. Passer le tutoriel ?', {
        title: 'Passer le tutoriel',
        confirmLabel: 'Passer',
      })
    )
      void finish();
  };

  return (
    <aside className="tuto" role="dialog" aria-label="Tutoriel du Monde">
      {welcome ? (
        <>
          <h4>Bienvenue dans le Monde !</h4>
          <p>
            Voici ta ville, au milieu d’une grande carte partagée avec les autres dresseurs. Elle est encore
            vide : tu vas la construire toi-même, puis envoyer tes premiers Pokémon récolter des ressources.
            Ça prend deux minutes.
          </p>
          <div className="tuto-actions">
            <button className="btn btn-ghost small" disabled={busy} onClick={() => void skip()}>
              Passer
            </button>
            <button className="btn btn-gold small" onClick={() => setStarted(true)}>
              C’est parti !
            </button>
          </div>
        </>
      ) : cur ? (
        <>
          <div className="tuto-dots" aria-hidden>
            {TUTORIAL_STEPS.map((st, i) => (
              <i key={st.key} className={i < index ? 'done' : i === index ? 'on' : ''} />
            ))}
          </div>
          <small className="tuto-count">
            Étape {index + 1} sur {total}
          </small>
          <h4>{cur.title}</h4>
          <p>{cur.text}</p>
          <div className="tuto-actions">
            <button className="btn btn-ghost small" disabled={busy} onClick={() => void skip()}>
              Passer le tutoriel
            </button>
          </div>
        </>
      ) : (
        <>
          <h4>Bien joué, ta ville est lancée !</h4>
          <ul>
            <li>
              « Tout collecter » récupère la production de tes bâtiments : ne la laisse pas s’accumuler, elle
              peut être pillée.
            </li>
            <li>
              Améliore l’hôtel de ville pour débloquer d’autres bâtiments, une tour de guet, des remparts…
            </li>
            <li>
              Un bouclier te protège un moment ; rejoins une guilde pour être aidé et lancer des ralliements.
            </li>
            <li>Des boss géants apparaissent : il faut être plusieurs pour en venir à bout.</li>
            <li>Tu peux changer de royaume (cher !) avec le bouton en haut de la page.</li>
          </ul>
          <div className="tuto-actions">
            <button className="btn btn-gold small" disabled={busy} onClick={() => void finish()}>
              Terminer le tutoriel
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
