import type { ReactNode } from 'react';
import { LEGAL } from '@pokeranch/shared';

export type LegalKind = 'mentions' | 'confidentialite' | 'conditions';

const TITLES: Record<LegalKind, string> = {
  mentions: 'Mentions légales',
  confidentialite: 'Politique de confidentialité',
  conditions: 'Conditions d’utilisation',
};

/** A value the owner has not filled in yet (see packages/shared/src/config/legal.ts) shows up clearly */
const filled = (v: string) => v || <span className="legal-todo">[à renseigner]</span>;
const Contact = () => <b>{filled(LEGAL.contactEmail)}</b>;

function Mentions() {
  return (
    <>
      <p className="legal-lead">
        {LEGAL.siteName} est un jeu de collection de Pokémon gratuit et non officiel, créé par et pour des
        fans.
      </p>
      <h3>1. Éditeur du site</h3>
      <p>
        {LEGAL.siteName} est un site gratuit, édité à titre non professionnel par un particulier. Conformément
        à l’article 6-III-2 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l’économie numérique,
        l’éditeur a choisi de rester anonyme et a communiqué son identité à l’hébergeur.
      </p>
      <p>Directeur de la publication : l’éditeur du site.</p>
      <p>
        Contact : <Contact />
      </p>
      <h3>2. Hébergement</h3>
      <p>
        {filled(LEGAL.host.name)}
        {LEGAL.host.address ? `, ${LEGAL.host.address}` : ''}
      </p>
      {LEGAL.host.website && (
        <p>
          Site web :{' '}
          <a href={LEGAL.host.website} target="_blank" rel="noreferrer">
            {LEGAL.host.website}
          </a>
        </p>
      )}
      <h3>3. Nature du service</h3>
      <p>
        Le jeu est gratuit et sans publicité. Les Pokédollars, les Baies, les Balls, les Pokémon et tous les
        autres objets sont des objets virtuels sans valeur monétaire : ils ne peuvent être ni achetés avec de
        l’argent réel, ni revendus, ni échangés contre de l’argent.
      </p>
      <h3>4. Propriété intellectuelle</h3>
      <p>
        Pokémon et ses noms, personnages, images et sons appartiennent à Nintendo, Creatures Inc., GAME FREAK
        inc. et The Pokémon Company. {LEGAL.siteName} est un projet de fan : il n’est ni affilié, ni approuvé,
        ni sponsorisé par ces ayants droit. Les données du jeu proviennent de l’API publique PokéAPI, les
        images de PokéAPI et de Pokémon Showdown, les textes de Poképédia (CC BY-NC-SA) et de PokéAPI ; les
        crédits détaillés sont dans le dépôt du projet. Si vous êtes titulaire de droits et souhaitez le
        retrait d’un contenu, écrivez à <Contact /> : il sera retiré rapidement.
      </p>
      <p>
        Le code, le graphisme de l’interface et les textes originaux du site sont protégés par le droit
        d’auteur.
      </p>
      <h3>5. Signalement d’un contenu</h3>
      <p>
        Pour signaler un contenu illicite (message du chat, pseudo, profil) ou une erreur, écrivez à{' '}
        <Contact />.
      </p>
    </>
  );
}

function Privacy() {
  return (
    <>
      <p className="legal-lead">
        Ce que {LEGAL.siteName} fait de tes données personnelles, en clair et conformément au Règlement
        général sur la protection des données (RGPD) et à la loi Informatique et Libertés.
      </p>
      <h3>1. Qui est responsable ?</h3>
      <p>
        L’éditeur du site (voir les mentions légales), à titre non professionnel. Pour toute question ou
        demande : <Contact />.
      </p>
      <h3>2. Les données que nous traitons</h3>
      <ul>
        <li>
          <b>Ton compte.</b> Selon la connexion choisie : avec Discord, ton identifiant Discord, ton pseudo et
          ton avatar ; avec Google, ton identifiant Google et ton nom (jamais ton adresse e-mail) ; avec un
          e-mail, ton adresse e-mail, ton pseudo et ton mot de passe (conservé uniquement sous forme chiffrée,
          jamais en clair).
        </li>
        <li>
          <b>Ta partie.</b> Ta collection de Pokémon, tes Balls et ta monnaie, ta progression (arènes, Tour de
          Combat, mine, succès), ta ville, tes armées et tes rapports de combat du mode Monde, ta guilde, tes
          classements.
        </li>
        <li>
          <b>Tes messages</b> dans le chat, visibles par tous les joueurs connectés, et ton profil (pseudo,
          avatar, titre, statistiques), visible par les autres joueurs.
        </li>
        <li>
          <b>Données techniques.</b> Ton adresse IP, utilisée pour faire fonctionner le site, limiter les abus
          (nombre de requêtes) et enregistrée dans les journaux techniques du serveur.
        </li>
      </ul>
      <p>
        Avec Discord, nous lisons la liste de tes serveurs uniquement pour vérifier que tu es membre du
        serveur du jeu : cette liste n’est ni conservée ni utilisée autrement. Nous n’utilisons ni publicité,
        ni outil de mesure d’audience, ni traceur, et nous ne vendons aucune donnée.
      </p>
      <h3>3. Pourquoi, et sur quelle base légale ?</h3>
      <ul>
        <li>
          Créer et gérer ton compte, faire fonctionner le jeu : exécution du service que tu demandes
          (conditions d’utilisation).
        </li>
        <li>Envoyer un lien de récupération de mot de passe, si tu le demandes : exécution du service.</li>
        <li>
          Sécurité, lutte contre la triche et les abus, modération du chat : intérêt légitime de l’éditeur et
          des joueurs.
        </li>
      </ul>
      <h3>4. Combien de temps ?</h3>
      <ul>
        <li>
          Ton compte et ta partie : tant que ton compte existe. Tu peux le supprimer à tout moment (voir plus
          bas) : tout est alors effacé.
        </li>
        <li>
          Session de connexion : 30 jours. Lien de récupération de mot de passe : 1 heure, à usage unique.
        </li>
        <li>
          Journaux techniques (adresses IP) : durée limitée, rotation automatique de l’ordre de quelques
          semaines.
        </li>
        <li>
          Sauvegardes : une sauvegarde de la base est faite chaque nuit et conservée 7 jours, puis une par
          semaine pendant 4 semaines et une par mois pendant 6 mois. Un compte supprimé disparaît donc de ces
          copies au plus tard 6 mois plus tard.
        </li>
      </ul>
      <h3>5. Qui reçoit tes données ?</h3>
      <ul>
        <li>
          L’hébergeur des serveurs ({filled(LEGAL.host.name)}), qui stocke les données pour notre compte.
        </li>
        <li>
          Discord et Google, si tu t’en sers pour te connecter : ils reçoivent les informations de connexion
          habituelles. Ces sociétés sont établies aux États-Unis ; elles encadrent les transferts de données
          par les clauses contractuelles types de la Commission européenne et/ou le Data Privacy Framework.
        </li>
        <li>
          Le fournisseur d’envoi d’e-mails, uniquement si tu demandes la récupération d’un mot de passe.
        </li>
        <li>
          Certains événements (un Pokémon chromatique, un succès rare…) sont annoncés avec ton pseudo dans le
          chat du jeu et dans un salon Discord public du serveur du jeu.
        </li>
      </ul>
      <h3>6. Cookies et stockage dans ton navigateur</h3>
      <p>
        Le site n’utilise que ce qui est indispensable à son fonctionnement : un cookie de session (il te
        garde connecté, 30 jours), un cookie temporaire de 10 minutes pendant la connexion par Discord ou
        Google, et le stockage local du navigateur pour mémoriser tes préférences (son, notifications déjà
        vues…). Ces éléments ne servent ni au suivi ni à la publicité : ils sont exemptés de consentement, il
        n’y a donc pas de bandeau à valider.
      </p>
      <h3>7. Tes droits</h3>
      <p>
        Tu peux à tout moment accéder à tes données, les faire rectifier, les effacer, limiter leur
        traitement, t’y opposer et demander leur portabilité. Tu peux aussi définir des directives sur leur
        sort après ton décès.
      </p>
      <ul>
        <li>
          <b>Supprimer ton compte et toutes tes données</b> : onglet « Paramètres », bouton « Supprimer
          définitivement mon compte ». Ta partie, ton profil et tes messages du chat sont effacés
          immédiatement.
        </li>
        <li>
          <b>Toute autre demande</b> (accès, copie de tes données, rectification…) : écris à <Contact />. Nous
          répondons dans un délai d’un mois. Pour ta sécurité, nous pouvons te demander de prouver que le
          compte est le tien.
        </li>
        <li>
          Si tu estimes que tes droits ne sont pas respectés, tu peux adresser une réclamation à la CNIL (
          <a href="https://www.cnil.fr/fr/plaintes" target="_blank" rel="noreferrer">
            cnil.fr
          </a>
          ).
        </li>
      </ul>
      <h3>8. Mineurs</h3>
      <p>
        Le jeu s’adresse aux personnes de {LEGAL.minAge} ans et plus. En dessous, l’accord d’un parent ou du
        responsable légal est nécessaire pour créer un compte.
      </p>
      <h3>9. Sécurité</h3>
      <p>
        Les échanges avec le site sont chiffrés (HTTPS), les mots de passe sont chiffrés de façon
        irréversible, les accès aux serveurs sont restreints et la base est sauvegardée chaque nuit. Aucun
        système n’étant infaillible, en cas de violation de données qui te concerne nous te préviendrons ainsi
        que la CNIL, comme la loi l’exige.
      </p>
      <h3>10. Modifications</h3>
      <p>
        Cette politique peut évoluer ; la date de dernière mise à jour figure en haut de la page. En cas de
        changement important, les joueurs en seront informés dans le jeu.
      </p>
    </>
  );
}

function Terms() {
  return (
    <>
      <p className="legal-lead">Les règles du jeu, pour que tout le monde s’amuse.</p>
      <h3>1. Objet</h3>
      <p>
        Ces conditions encadrent l’utilisation de {LEGAL.siteName}, un jeu gratuit de collection de Pokémon
        (tirages de Balls, combats, mine, guildes, mode Monde). En créant un compte ou en jouant, tu les
        acceptes.
      </p>
      <h3>2. Ton compte</h3>
      <ul>
        <li>
          Le jeu est réservé aux personnes de {LEGAL.minAge} ans et plus, ou aux plus jeunes avec l’accord
          d’un parent.
        </li>
        <li>Tu es responsable de ton compte et de ton mot de passe. Ne les partage pas.</li>
        <li>
          Tu peux supprimer ton compte à tout moment dans les Paramètres ; cela efface ta partie
          définitivement.
        </li>
      </ul>
      <h3>3. Un jeu gratuit, sans valeur réelle</h3>
      <p>
        Tout est gratuit. Les Pokédollars, Baies, Balls, Pokémon, titres et autres objets sont virtuels : ils
        n’ont aucune valeur monétaire, ne peuvent pas être achetés avec de l’argent réel ni revendus ou
        échangés contre de l’argent, et tu ne possèdes aucun droit de propriété dessus. Ta collection
        t’appartient seulement dans le jeu.
      </p>
      <h3>4. Règles de conduite</h3>
      <p>Pour que le jeu reste agréable, il est interdit de :</p>
      <ul>
        <li>
          tricher : utiliser des programmes automatiques, exploiter volontairement une faille ou un bug, ou
          créer plusieurs comptes pour se donner un avantage ;
        </li>
        <li>
          perturber le service (attaques, surcharge) ou tenter d’accéder aux données des autres joueurs ;
        </li>
        <li>
          écrire des messages, pseudos ou descriptions injurieux, haineux, discriminatoires, harcelants, à
          caractère sexuel, ou publier les données personnelles d’autrui ;
        </li>
        <li>faire de la publicité ou du démarchage dans le chat ;</li>
        <li>usurper l’identité d’une autre personne.</li>
      </ul>
      <p>
        Si tu découvres une faille ou un bug, signale-le à <Contact /> plutôt que de t’en servir.
      </p>
      <h3>5. Modération</h3>
      <p>
        En cas de manquement, les administrateurs peuvent retirer un message, modifier un pseudo, retirer des
        avantages obtenus de façon déloyale, suspendre ou supprimer un compte, selon la gravité et sans
        préavis pour les cas graves.
      </p>
      <h3>6. Disponibilité et évolution du jeu</h3>
      <p>
        {LEGAL.siteName} est un projet personnel, fourni « en l’état », sans garantie de disponibilité
        continue. Le jeu peut être interrompu pour maintenance. Les règles, les récompenses et l’équilibrage
        peuvent changer, et des remises à zéro (comme le classement de la semaine) font partie du jeu. Nous
        faisons de notre mieux pour éviter la perte de données mais nous ne pouvons pas la garantir. Le
        service pourra être arrêté ; les joueurs seront alors prévenus.
      </p>
      <h3>7. Contenus des joueurs</h3>
      <p>
        Tu restes responsable de ce que tu écris dans le jeu (chat, pseudo, description de guilde). Tu nous
        autorises à l’afficher aux autres joueurs dans le cadre du jeu. Tout contenu illicite peut être
        signalé à <Contact />.
      </p>
      <h3>8. Propriété intellectuelle</h3>
      <p>
        Pokémon et ses personnages appartiennent à leurs propriétaires (voir les mentions légales) ;{' '}
        {LEGAL.siteName} n’est pas affilié à ces ayants droit. Le code, le graphisme de l’interface et les
        textes originaux du site sont protégés. Ils ne peuvent pas être copiés ou réutilisés sans
        autorisation.
      </p>
      <h3>9. Responsabilité</h3>
      <p>
        Dans la limite permise par la loi, l’éditeur n’est pas responsable des dommages indirects liés à
        l’utilisation ou à l’indisponibilité du jeu, ni du comportement des autres joueurs.
      </p>
      <h3>10. Données personnelles</h3>
      <p>
        Le traitement de tes données est décrit dans la{' '}
        <a href="#/confidentialite">politique de confidentialité</a>.
      </p>
      <h3>11. Modification des conditions, droit applicable</h3>
      <p>
        Ces conditions peuvent évoluer : la date de dernière mise à jour est indiquée en haut de la page, et
        continuer à jouer après un changement vaut acceptation. Elles sont régies par le droit français ; en
        cas de litige, les tribunaux français sont compétents, sous réserve des droits que la loi te reconnaît
        en tant que consommateur.
      </p>
    </>
  );
}

const BODY: Record<LegalKind, () => ReactNode> = {
  mentions: Mentions,
  confidentialite: Privacy,
  conditions: Terms,
};

/** The three legal pages: reachable without being signed in (the sign-in page and every footer link to them) */
export function LegalPage({ kind }: { kind: LegalKind }) {
  const Body = BODY[kind];
  return (
    <div className="legal-page">
      <a className="legal-back" href="#/">
        ← Retour au jeu
      </a>
      <h1>{TITLES[kind]}</h1>
      <p className="legal-updated">Dernière mise à jour : {LEGAL.lastUpdated}</p>
      <Body />
      <nav className="legal-links">
        {(Object.keys(TITLES) as LegalKind[])
          .filter((k) => k !== kind)
          .map((k) => (
            <a key={k} href={`#/${k}`}>
              {TITLES[k]}
            </a>
          ))}
      </nav>
    </div>
  );
}

/** The links under every page */
export function LegalLinks() {
  return (
    <nav className="footer-links" aria-label="Informations légales">
      <a href="#/mentions">Mentions légales</a>
      <a href="#/confidentialite">Confidentialité</a>
      <a href="#/conditions">Conditions d’utilisation</a>
    </nav>
  );
}
