# PokéRanch (nom provisoire)

> **À lire en entier avant toute modification du code.**
> Ce document est le brief de référence du projet pour Claude Code (VS Code).
> Il décrit la vision, les règles techniques non négociables, l'organisation du code et la roadmap.

---

## 0. TL;DR pour Claude

- C'est un **jeu web dans l'univers Pokémon**, fait **entre potes**, privé, gratuit et non commercial.
- **Le thème Pokémon est central et assumé** : on utilise les **vrais Pokémon, vrais noms (en français), vrais sprites, vraies Balls, vrais types, vrais cris**. Ne jamais remplacer par des créatures génériques, des placeholders gris ou des emojis quand un asset Pokémon existe.
- Inspirations : **RpgMasters** (ouverture de coffres, collection, fusion des doublons, PvE/PvP, chat) + **Clash of Clans / Rise of Kingdoms** (base à développer et à défendre, attaques asynchrones).
- Objectif de design n°1 : **un maximum de dopamine**. Chaque action doit être récompensée vite, visuellement et avec du son.
- Règle technique n°1 : **le serveur fait foi sur tout** (aléatoire, économie, combats). Le client n'affiche que.
- Stack : **TypeScript monorepo**, Phaser 3 + React côté client, Fastify + Socket.IO + PostgreSQL + Redis côté serveur, Docker Compose sur VPS derrière Nginx Proxy Manager.

---

## 1. Vision du jeu

Un jeu de collection Pokémon compétitif entre amis :

1. On **ouvre des Balls** (gacha) pour obtenir des Pokémon.
2. On **fusionne les doublons** pour les faire monter en étoiles et **évoluer**.
3. On **complète son Pokédex** et on chasse les **shinies**.
4. On **développe sa ville** sur la carte du monde et on forme des **armées** de Pokémon qui récoltent et combattent en temps réel.
5. Ses armées restées en ville (et les renforts de guilde) **défendent** la ville.
6. On **attaque les villes** des autres joueurs pour piller leurs ressources et gagner des trophées.
7. On se compare sur des **classements**, et chaque exploit est **annoncé à tout le monde** (chat + Discord).

### Boucle principale

```
Ouvrir des Balls ──► Nouveaux Pokémon / doublons
        ▲                     │
        │                     ▼
  Ressources ◄──── Fusion ★ / Évolution / Pokédex
        ▲                     │
        │                     ▼
 Récolte des armées    Armées d'attaque + défense
 + pillages + PvE  ◄──── Combats (PvE, camps, attaques de ville)
```

---

## 2. Thème Pokémon et assets (TRÈS IMPORTANT)

### 2.1 Principe

Tout ce qui est visible doit **respirer Pokémon**. Le joueur doit reconnaître l'univers instantanément :

- Pokémon : **vrais sprites officiels** (normal + shiny), **noms français** (Bulbizarre, Salamèche, Carapuce, Pikachu…).
- Gacha : **Poké Ball, Super Ball, Hyper Ball, Master Ball** (sprites officiels des objets).
- Types : **icônes officielles des 18 types** et **couleurs officielles** des types.
- Sons : **cris officiels** des Pokémon à l'obtention et en combat.
- Vocabulaire : Pokédex, Centre Pokémon, Pension, Baies, Pokédollars (₽), Champions d'Arène, Ligue, Shiny/Chromatique, etc.
- UI : inspirée des jeux (boîtes de dialogue, barres de PV vert → jaune → rouge, fiches Pokédex).

**Interdit :** créatures inventées, noms anglais visibles en jeu (sauf absence de traduction), sprites placeholder génériques, emojis à la place des sprites.

### 2.2 Sources d'assets

| Asset                                                         | Source                                                                                                                                                                                                     | Remarques                                                                              |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Données (stats, types, évolutions, noms FR, taux de capture…) | PokéAPI (`https://pokeapi.co/api/v2/`)                                                                                                                                                                     | Importées **une seule fois** par script, jamais appelées au runtime                    |
| Sprites Pokémon statiques (normal + shiny)                    | Dépôt `PokeAPI/sprites` : `sprites/pokemon/other/home/` et `sprites/pokemon/other/official-artwork/`                                                                                                       | `home` pour le jeu, `official-artwork` pour les grandes fiches / animation d'obtention |
| Sprites Pokémon animés (combat, carte du monde)               | Dépôt `PokeAPI/sprites` : `sprites/pokemon/other/showdown/` (+ `shiny/`)                                                                                                                                   | GIF → à convertir en spritesheets pour Phaser (voir 2.4)                               |
| Sprites de Balls et objets                                    | Dépôt `PokeAPI/sprites` : `sprites/items/` (`poke-ball.png`, `great-ball.png`, `ultra-ball.png`, `master-ball.png`, baies…)                                                                                |                                                                                        |
| Icônes de types                                               | Dépôt `PokeAPI/sprites` : `sprites/types/`                                                                                                                                                                 | Prendre une génération récente pour le style                                           |
| Décors de combat                                              | Pokémon Showdown : `play.pokemonshowdown.com/fx/bg-*.png` (pixel art, **CC0** d'après la licence du client Showdown) et `sprites/gen6bgs/bg-*.jpg` (décors officiels X/Y – ROSA, pour la Ligue et la Tour) | Convertis en WebP dans `assets/backgrounds/`                                           |
| Cris                                                          | Dépôt `PokeAPI/cries` (`cries/pokemon/latest/{id}.ogg`)                                                                                                                                                    | Format OGG, compresser si besoin                                                       |
| Police                                                        | Police libre au style rétro (ex. _Press Start 2P_ pour les titres) + une police lisible pour le texte                                                                                                      | Vérifier la licence                                                                    |

### 2.3 Règles de gestion des assets

- **Jamais de hotlink au runtime** vers GitHub ou PokéAPI. Tout est téléchargé par script et **auto-hébergé** dans `apps/client/public/assets/`.
- Le script d'import est **idempotent** (relançable sans tout retélécharger), avec un délai entre requêtes pour respecter PokéAPI.
- Les assets binaires lourds ne sont **pas commités** : ils sont générés par `pnpm assets:fetch` (ajoutés au `.gitignore`), sauf le JSON de données qui, lui, est commité.
- Nommage : `assets/pokemon/{id}.webp`, `assets/pokemon/shiny/{id}.webp`, `assets/pokemon/anim/{id}.png` + `{id}.json` (atlas), `assets/items/{slug}.png`, `assets/types/{type}.png`, `assets/cries/{id}.ogg`, `assets/backgrounds/{terrain}.webp`.
- Conversion en **WebP** pour les images statiques.

### 2.4 Sprites animés et Phaser

Phaser ne lit pas les GIF animés. Le script `scripts/build-spritesheets.ts` doit :

1. lire les GIF Showdown,
2. extraire les frames (`sharp` / `gifuct-js` ou équivalent),
3. produire une spritesheet PNG + un atlas JSON par Pokémon.

En attendant (phases 1 à 3), utiliser les sprites statiques `home` avec des tweens Phaser (rebond, flash, secousse).

### 2.5 Cadre légal

Pokémon et ses assets appartiennent à Nintendo / Creatures Inc. / GAME FREAK / The Pokémon Company. Ce projet est **un fan game privé entre amis, non officiel, gratuit et sans aucune monétisation**. En conséquence :

- **Cinématique d'accueil** (avant la connexion, jouée à chaque arrivée d'un visiteur non connecté ; « Passer l'intro » disponible ; sautée au retour d'une tentative Google/Discord ou d'un lien de récupération) : le Professeur Chen explique le jeu (tirage de Balls avec une vraie Ball à ouvrir, Collection/Pokédex et fusion, Arènes et badges), prête un starter de Kanto au choix et l'affronte avec son Tauros. Une petite mélodie chiptune originale (synthétisée, `apps/client/src/audio/music.ts`) accompagne l'intro, démarre au premier clic ou à la première touche (règle des navigateurs) et continue pendant le combat (elle s'arrête à la fin de l'intro) ; un fichier `apps/client/public/assets/intro/music.mp3` (ou `.ogg`, `.m4a`) la remplace s'il existe (c'est le cas : « Pokémon Rouge/Bleu - Bourg Palette », fourni par toi ; `public/assets/` est ignoré par git, donc ce fichier est à resauvegarder à part). Le combat est joué en local avec le vrai moteur (`INTRO_DEMO` dans `balance.ts` : starter niveau 26 contre Tauros niveau 12, graine fixe) ; il est gagné quel que soit le starter (test `packages/shared/test/intro.test.ts`), rien n'est enregistré, et le vrai starter se choisit après la création du compte.
- **Accès** : page d'accueil avec « Continuer avec Google » ou « Continuer avec Discord » (la première connexion crée le compte et donne le kit de départ). Discord est **limité aux membres de notre serveur Discord** (whitelist par guild ID) ; Google n'a pas cette restriction (n'importe quel compte Google peut créer un joueur) et ne demande que `openid profile` : aucune adresse e-mail n'est reçue ni stockée, le compte est identifié par `google:<sub>` et le pseudo est le prénom.
- **Codes cadeaux** : le joueur saisit un code dans Paramètres › Code ; l'admin crée les codes (nom libre ou généré `PKR-XXXX-XXXX`, récompenses Pokédollars / Baies / Balls, durée de validité au choix de 1 heure à 1 an ou illimitée), un code ne s'utilise qu'une fois par joueur, il peut être désactivé ou supprimé et l'on voit qui l'a utilisé. Un code inconnu, expiré ou désactivé donne le même message, et 15 mauvais codes par heure mettent le joueur en pause.
- **Panneau d'administration** (menu du compte › Administration, visible seulement pour les comptes listés dans `ADMIN_IDS` : id joueur, identifiant de connexion `dev:test` / `google:…` / id Discord, ou e-mail ; toutes les routes `/api/admin/*` répondent « Not found » aux autres) : codes cadeaux ; **joueurs** (recherche, donner ou reprendre des Pokédollars / Baies / Balls, donner des Pokémon avec niveau, étoiles et chromatique, retirer un Pokémon, **suspendre** (déconnecte et bloque la reconnexion) ou **supprimer** un joueur après avoir recopié son pseudo ; on ne touche pas aux autres admins ni à soi-même) ; **journal de modération** (table `admin_log`, conservée même après la suppression du joueur).
- **Connexion e-mail + mot de passe** (en plus de Google/Discord, sous « ou avec ton e-mail ») : inscription (e-mail, mot de passe 8+ caractères, pseudo), connexion, **mot de passe oublié** (e-mail avec un lien `/?reset=…` valable 1 h, à usage unique, seul le dernier lien fonctionne) et changement du mot de passe dans les réglages. Sécurité : mots de passe hachés en scrypt (jamais stockés en clair), jetons de récupération stockés sous forme de SHA-256, même réponse que l'adresse existe ou non (pas de fuite des comptes), 3 e-mails de récupération par adresse et par heure, compte mis en pause 15 min après 8 mauvais mots de passe, toutes les sessions sont fermées après un changement de mot de passe. L'adresse e-mail n'est conservée que pour ces comptes (table `auth_credentials`). Pas de vérification de l'adresse à l'inscription : seule la récupération prouve qu'on la possède. Envoi via SMTP (`SMTP_*`, `MAIL_FROM`) ; en dev, **Mailpit** (`docker compose up -d`) capte les e-mails sur http://localhost:8025 (preview : http://localhost:8026).
- Pas d'indexation (`robots.txt` en `Disallow: /`, `noindex`), pas de publication sur un store, pas de dons ni de pubs.
- Mention dans le pied de page : « Fan game non officiel, non affilié à Nintendo / The Pokémon Company. »

---

## 3. Game design détaillé

> Les chiffres ci-dessous sont des **valeurs de départ**, centralisées dans `packages/shared/src/config/balance.ts` pour pouvoir les équilibrer facilement. Ne jamais les coder en dur ailleurs.

### 3.1 Raretés des Pokémon

Calculées automatiquement à l'import à partir des **stats propres** de chaque espèce (total des stats de base, BST). Seuils dans `balance.ts`.

| Rareté (de la plus courante à la plus rare) | Critère                                                                                                      | Couleur UI  |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------- |
| Commun                                      | BST ≤ 350                                                                                                    | gris        |
| Peu commun                                  | BST 351 – 479                                                                                                | vert        |
| Rare                                        | BST 480 – 569                                                                                                | bleu        |
| Épique                                      | BST ≥ 570 (Tyranocif, Drattak, Dracolosse, Ultra-Chimères, Paradoxes…) **et toutes les lignées de starters** | violet      |
| Fabuleux                                    | `is_mythical` (tous les fabuleux)                                                                            | arc-en-ciel |
| Légendaire                                  | `is_legendary` (tous les légendaires) — rareté maximale                                                      | or          |

**Tous les Pokémon (1025) peuvent sortir des Balls**, formes évoluées comprises. La fusion fait toujours monter en étoiles et évoluer (voir 3.3).

### 3.2 Balls (gacha)

| Ball        | Coût                                | Taux indicatifs                                 |
| ----------- | ----------------------------------- | ----------------------------------------------- |
| Poké Ball   | ₽                                   | surtout Commun / Peu commun                     |
| Super Ball  | ₽ ou récompense                     | + de Rare                                       |
| Hyper Ball  | récompense                          | Rare garanti minimum, chance d'Épique           |
| Master Ball | très rare (classements, événements) | Épique minimum, chance de Fabuleux / Légendaire |

- **Shiny** : 1/512 sur toute ouverture (configurable).
- **Pity system** : compteur par joueur garantissant un Épique au bout de N ouvertures sans Épique.
- **Ouverture en quantité libre** : on choisit n'importe quel nombre de Balls à ouvrir (1 à 50, `GACHA.maxPerOpen`) ou à acheter (1 à 100, `GACHA.maxPerBuy`) ; plus de garantie « au moins un Rare » sur les lots, seul le pity garantit un Épique. À l'achat, 10 % de remise à partir de 10 Balls (`GACHA.bulkDiscountFrom`, `ballsPrice`).
- **Animation obligatoire** : la Ball tombe, tremble 1 à 3 fois (plus de secousses = plus rare), se fait éclater par un flash à la couleur de la rareté, puis l'artwork officiel apparaît avec le cri. Effet spécial à part pour les shinies (étoiles scintillantes + son dédié). Bouton « passer » pour les ouvertures multiples.

### 3.3 Fusion, étoiles et évolution

- Chaque exemplaire d'un Pokémon possède un niveau d'étoiles ★1 à ★6.
- **3 exemplaires identiques de même ★ = 1 exemplaire ★+1**.
- **La fusion n'a plus d'effet sur l'évolution** : elle ajoute seulement une étoile (donc des stats). Un Pokémon évolue **uniquement par niveau** (voir plus bas) : les évolutions qui n'ont pas de niveau dans les jeux (pierre, échange, bonheur) en reçoivent un ici (`EVOLUTION_LEVELS`, `data/index.ts` : selon la force de l'évolution (total de stats : 22 jusqu'à 400, 26 jusqu'à 470, 30 jusqu'à 520, 34 jusqu'à 560, 38 au-delà : Raichu 30, Arcanin 34), et toujours au moins 6 niveaux après la forme dont elle vient). Une forme qui n'a qu'une évolution la prend toute seule ; une forme qui en a plusieurs (Évoli, Ortide, Chenipotte…) attend que le joueur choisisse, avec le bouton « Évoluer » de la fiche de la collection une fois le niveau de l'évolution atteint (`POST /api/collection/evolve`, `evolutionChoices`).
- Un shiny fusionné reste shiny. Fusionner un shiny avec des non-shiny est autorisé (confirmation demandée).
- L'animation d'évolution classique (silhouette blanche clignotante) se joue quand un Pokémon évolue par niveau ou par le bouton « Évoluer ».
- Bonus de stats par ★.

### 3.4 Pokédex

- Les 1025 Pokémon, avec vues vu / capturé / shiny capturé.
- Fiche : artwork, numéro, nom FR, types, stats, description FR (PokéAPI `flavor_text`), chaîne d'évolution.
- Récompenses de paliers (10 %, 25 %, 50 %… et par génération complète).

### 3.5 Combat (automatique)

- Combat **automatique et déterministe**, simulé par un moteur partagé (`packages/shared/src/battle/`).
- Entrée : deux équipes, un terrain, une **seed**. Sortie : un **journal d'événements** (déplacements, attaques, dégâts, KO) + le résultat.
- Le serveur calcule le résultat ; le client **rejoue le même journal** pour l'animer. Les replays sont donc gratuits.
- Stats issues des stats de base officielles + bonus ★ + niveau.
- **Table des types officielle** (efficacités x2, x0,5, x0) appliquée.
- Chaque Pokémon a 1 à 2 attaques signature cohérentes avec ses types (sous-ensemble simple des attaques officielles, noms FR).
- PRNG seedé (ex. mulberry32). **Interdit** : `Math.random()` dans le moteur de combat.

### 3.5 bis Arène PvP

- Ouverte comme le Monde : après toutes les arènes normales.
- **Combat en 3 contre 3, joué tour par tour** par l'attaquant (attaque et cible de chacun) ; la défense est jouée par l'ordinateur. Pas de mode auto. Le combat est gardé sur le serveur : on peut le reprendre, et il compte comme une défaite s'il est abandonné ou non terminé en 15 minutes. **Portée selon la place** (comme les combats triples) : au milieu on atteint les 3 adversaires, sur les côtés celui d'en face et celui du milieu (sinon le plus proche encore debout). Les attaques « de zone » touchent tous ceux à portée (dégâts ×0,75). Moteur : `packages/shared/src/battle/arena3.ts`.
- Combats entre joueurs sans être connectés en même temps : chacun compose une **équipe d'attaque** et une **équipe de défense** (les deux sont demandées pour attaquer).
- **Contenu normalisé** : niveau 50, sans étoiles ni éveil, stats de base de l'espèce ; talent du partenaire à sa puissance de base (ni étoiles, ni bonus de rareté).
- Équipe de 3 espèces différentes, **1 Légendaire ou Fabuleux au maximum**.
- **2 attaques par Pokémon**, propres à l'espèce pour chaque joueur, tirées de ce qu'elle apprend dans les jeux (attaques de dégâts et de statut), classées **C / B / A / S**. Au départ : une attaque B et une C au plus (`defaultAttacks`). **Reroll payant** en ₽ : les deux (8 000), ou une seule en gardant l'autre (plus cher selon son tier). Chances 60 / 31 / 8 / 1 %. Réglages : `REROLL` dans `packages/shared/src/game/arena-attacks.ts` ; données : `scripts/build-arena-attacks.ts`.
- 5 attaques par jour (un même adversaire une fois par jour), classement remis à zéro à la fin de la saison (une semaine, le lundi à minuit, tant qu'un admin ne règle pas autre chose : Admin > Réglages, avec « redonner les attaques »).
- **Points** : victoire +20 ; défaite −10 en Bronze, −15 en Argent, −20 en Or, −25 en Maître (jamais sous 0) ; défense réussie +8, perdue −8.
- **Ligues de la semaine** (Bronze 1, Argent 100, Or 250, Maître 450 points) : un classement par ligue, la ligue affichée sur le profil.
- **Jetons d'arène** : 3 par victoire, 1 par défaite (rien en cas d'abandon) ; ils paient les rerolls (10 les deux attaques, plus selon le tier gardé).
- **Titres** : un par ligue atteinte (permanent) ; le 1er de la semaine porte en plus « Champion de l'Arène » jusqu'au classement suivant (l'ancien champion le perd).
- Réglages : `PVP` et `SUPPORTS` dans `packages/shared/src/game/arena.ts`.

### 3.6 PvE

- **Arènes** : 8 Champions par région, chacun spécialisé dans un type, puis Conseil 4 et Maître de la Ligue.
- **Tour de Combat / étages** infinis à difficulté croissante pour le classement PvE.
- Récompenses : ₽, Balls, ressources.

### 3.7 Monde (carte partagée façon Rise of Kingdoms)

Une seule carte de 160 × 160 cases pour tous les joueurs, vue en **3D isométrique**, avec un **zoom continu** : de loin on voit les armées traverser le monde, de près on entre dans sa ville. Chaque joueur a une **ville** entourée de murailles et des **armées de 3 Pokémon** qui se déplacent **en temps réel**.

- **Ville** : un hôtel de ville (niveau 1 à 10, coût en ₽ et Baies ; les niveaux 6 à 10 sont fixés un par un dans `WORLD.city.late`, de 150 000 ₽ et 18 h à 1 500 000 ₽ et 72 h) au centre d'une enceinte de 8 × 8 cases découpée en 16 × 16 emplacements. Bouclier de 12 h à la création, 8 h après un pillage subi.
- **Bâtiments** (construits et améliorés avec des ouvriers, déplaçables) : **Mine**, **Champ de Baies** et **Labo** produisent même hors connexion (stock plafonné, à collecter) ; **Pension** donne de l'XP passive aux Pokémon qui y vivent ; **Entrepôt** protège des ressources du pillage ; **Caserne** débloque des armées et augmente ce qu'elles transportent. Jusqu’à la ville 5, un bâtiment monte au plus à 2 × le niveau de la ville ; ensuite ses paliers sont dans `CITY.buildings.*.lateMax`. Les niveaux au-delà de l’ancien maximum produisent moins vite (`lateGrowth`), les Remparts ajoutent 3 % au lieu de 6 %, et aucun chantier ne dépasse 48 h.
- **Armée** : composée depuis la collection (un Pokémon n'est que dans une armée **ou** à la Pension ; ni fusion ni relâche pendant ce temps). Sa « charge » grandit avec les niveaux, les étoiles et la Caserne.
- **Sites de récolte** (mines de ₽, champs de Baies, labos de Balls) : une armée y va, récolte puis rentre avec le butin. Un seul récolteur à la fois par site ; un site épuisé revient après un délai. Plus riches vers le centre.
- **Camps de Pokémon sauvages** (niveaux 1 à 10, plus forts vers le centre) : combat simulé, XP pour l'armée, ₽ et Balls. Un camp vaincu revient avec une autre équipe.
- **Combat d'armées en pleine carte** : une armée peut attaquer une armée adverse qui marche, récolte ou campe (pas celles à l'abri en ville, ni celles d'une guilde, ni d'un joueur sous bouclier). Si la cible a bougé, l'attaquant la poursuit (8 étapes max). Le vainqueur reste sur place, le vaincu rentre et perd ce qu'il transportait au profit du vainqueur ; l'attaquant perd son propre bouclier. Rapports rejouables des deux côtés.
- **Accès** : le Monde s'ouvre quand toutes les arènes de toutes les régions sont vaincues (112 victoires — `WORLD.unlock.badges`). Avant, pas de ville, donc pas d'attaque possible. Le serveur refuse toutes les routes `/api/world/*` (sauf `/api/world/access`).
- **Équilibrage** : le Monde est un mode de fin de partie (ouvert après toutes les arènes), il doit payer plus que l'herbe (≈ 12 k ₽/h en actif). Une armée en récolte vise 1 à 5 k ₽/h selon le site (plafonné par la vitesse de récolte, pas par la force de l'armée), 5 armées donc jusqu'à ~25 k ₽/h. Les camps de niveau 9-10 rapportent ≈ 1,8 k ₽ et des Super / Ultra Balls (les Ultra ne se vendent nulle part). Les bâtiments donnent un revenu hors ligne (mine niveau 8 : ~430 ₽/h chacune).
- **Puissance dans le Monde** : ce que _est_ un Pokémon (espèce, étoiles) compte bien plus que son niveau. Dans tous les combats du Monde (camps, villes, armées), les statistiques sont calculées sur un niveau compressé vers un niveau de référence (`WORLD.power` : `statLevel = 50 + (niveau − 50) × 0,25`, `worldStatLevel` / `worldTeam` / `worldPower` dans `packages/shared`) pour les deux camps ; le niveau réel reste affiché, gagné et utilisé pour l'XP, et les autres modes ne changent pas. La puissance ⚡ des Pokémon du sélecteur d'armée et de l'armée à la maison est la puissance du Monde. Le niveau effectif est enregistré avec chaque combat, donc les rediffusions restent fidèles.
- **Profil du Monde** : en survolant une base de la carte (ou en la sélectionnant), on voit le profil Monde de son propriétaire : pseudo, titre, guilde, niveau de ville, trophées, bouclier, nombre d'armées, ses trois meilleurs Pokémon et sa **puissance** (somme de la puissance du Monde de ses meilleurs Pokémon, autant que ses armées peuvent en contenir ; `GET /api/world/profile/:userId`). Ses armées exactes restent privées.
- **Rendu de la carte** : tuiles nettes avec un ombrage léger, une variation de ton douce et de vraies **textures de sol** générées par le code (brins d'herbe et fleurs, feuillages, grains et rides de sable, fissures et lichen de la roche) posées sur le plan du sol et limitées à leur terrain par des masques ; les **montagnes** (zones grises) sont un vrai relief (`terrainArt.ts`) : le bruit du terrain sert de carte de hauteurs, chaque tuile est faite de deux triangles éclairés et texturés, avec des contreforts qui se fondent dans la plaine et des sommets enneigés ; l'eau a des reflets animés (texture Animal Crossing) qui couvrent la mer et l'eau, jamais la terre. **Performance** : le sol est découpé en morceaux de 12 × 12 tuiles, dessinés chacun une fois (tuiles, textures, montagnes) dans leur propre image à un niveau de zoom proche, puis gardés en mémoire ; déplacer la vue ne fait que redessiner ces images, un aperçu lisse s'affiche en attendant les morceaux manquants, qui sont préparés quelques millisecondes par image (les plus proches du centre d'abord, puis une couronne autour). Quand la vue ne bouge pas, l'image du sol est réutilisée telle quelle. Seuls les reflets de l'eau (sur un canevas de demi-taille) et les éléments du jeu sont redessinés à chaque image.
- **Menu contextuel sur la carte** (comme Rise of Kingdoms) : au clic sur un bâtiment, une ville, un site, un camp ou une armée, un bandeau bleu (nom + niveau) apparaît au-dessus et des boutons hexagonaux en dessous (Infos, Améliorer, Récolter, Déplacer, Construire, Récolter un site, Attaquer, Éclaireur, Renforts, Ordre, Rappeler). Il suit l'objet pendant qu'on déplace la carte (position écrite directement dans le DOM, sans re-rendu) et le bouton principal brille. Les actions utilisent la première armée disponible à la maison ; le panneau de droite garde le détail et le choix de l'armée (« Infos » le fait clignoter).
- **Académie** (hôtel de ville 6, niveaux max 2/4/6/8/10) : une recherche à la fois, sans ouvrier, payée en ₽ et Baies ; son niveau plafonne celui des recherches (`RESEARCH` dans `balance.ts`) : récolte, charge, marche (hors ralliements), production (mines, champs, labos), durée des travaux, ressources à l’abri, ₽ et XP des camps.
- **Quêtes du jour** (`WORLD_QUESTS`) : 3 tirées chaque jour (heure de France), payées dès qu’elles sont faites, coffre quand les 3 le sont ; ₽ et Baies multipliés par le niveau de l’hôtel de ville. « Aider la guilde » n’est tirée que pour un membre d’une guilde.
- **Marché** (HDV 6, `MARKET`) : Baies ↔ ₽ avec une taxe qui baisse avec son niveau et un plafond par jour. **Atelier de fossiles** (HDV 6) : une fouille de plus par jour et par niveau. **Dojo** (HDV 7, `DOJO`) : +2 % de stats par niveau aux Pokémon d’un type quand l’armée attaque (pas les boss ni les ralliements). **Arène de ville** (HDV 8, `ARENA`) : jusqu’à 3 Pokémon qui défendent toujours, avec un bonus. La milice a +15 % de stats (`WORLD.city.militiaBoost`).
- **Sanctuaires de guilde** (`SANCTUARY`) : 3 par royaume, placés loin des villes. Une armée d’un membre de guilde qui bat les gardiens le prend pour 24 h (1 h de protection) et son équipe monte la garde (+20 % de stats). Chaque sanctuaire tenu ajoute +4 % au bonus de guilde du Monde (3 au maximum). Reprendre un sanctuaire à une autre guilde fait perdre le bouclier.
- **Défense et attaque (inspirées de Rise of Kingdoms)** : _Tour de guet_ (annonce les attaques en route : quand, par qui au niveau 3, avec quels Pokémon au niveau 5, et signale les éclaireurs dès le niveau 2) ; _Remparts_ (ce sont les murs de la ville, sans case dans la grille : on les touche pour les améliorer, leur matière change à chaque niveau — `WALL_STYLES`, visible par tous ; +6 % de toutes les stats par niveau aux Pokémon qui défendent la ville, enregistré dans le combat pour que la rediffusion reste fidèle) ; _Éclaireurs_ (150 ₽, 1 minute de délai par ville : défenseurs, remparts, tour de guet, pillage possible, rapport conservé) ; _Points d'éliminations_ (niveaux des Pokémon ennemis mis K.O., ×1 en combat entre joueurs, ×0,25 contre un camp, avec classements « Éliminations » et « Puissance du Monde » et récompenses uniques aux paliers 300 / 1000 / 3000 / 8000).
- **Tutoriel du Monde** : une ville créée aujourd'hui **démarre vide** (`WORLD_GUIDED_START`, `cities.tutorial_done`, désactivé dans les tests) ; une carte-guide sur la carte accompagne le joueur étape par étape, chaque étape se validant d'après l'état du jeu (donc elle reprend où le joueur s'est arrêté) : construire une Mine, un Champ de Baies et une Caserne (les **premiers de chaque sorte sont gratuits et prêts tout de suite** pour ne bloquer personne ; le bouton à presser clignote), composer une première armée, l'envoyer récolter un site, puis quelques conseils (collecter, améliorer, bouclier, guilde, boss, royaumes). On peut le passer à tout moment (`POST /api/world/tutorial`). Les villes qui existent déjà n'y sont pas soumises.
- **Déplacements, portails et espacement** : les armées marchent à `WORLD.speed` = 0,3 tuile par seconde (une traversée complète de la carte, 160 tuiles, prend environ 9 minutes à pied, une ville voisine à environ une minute) ; les villes sont espacées d'au moins `WORLD.spacing` = 22 tuiles (environ 30 villes par royaume ; une nouvelle ville prend la première place libre du premier royaume qui en a, loin des villes, des sites et des camps déjà posés). Chaque royaume a **deux paires de portails** (nord-ouest ↔ sud-est et nord-est ↔ sud-ouest, `portalsOf`) : une armée dont le trajet est plus court de 10 % au moins en passant par une paire la prend toute seule (`findRoute`), la traversée comptant pour 4 tuiles (`PORTAL_TILES`) ; la carte dessine les portails et coupe la ligne du trajet au saut. **Un portail se paie** (`WORLD.portal` : 400 ₽ et 12 Baies par saut et par armée, prélevés au départ ; le retour par le même chemin est inclus) : qui ne peut pas payer marche à pied, et l'aperçu du trajet indique le prix. Les poursuites et les ralliements n'utilisent pas les portails. Le panneau des armées indique ce qu'une armée peut rapporter (charge convertie en ₽, Baies et Balls pour un site de niveau 1, +50 % par niveau).
- **Royaumes** (`REALMS` dans `balance.ts`) : le Monde compte 4 royaumes aux cartes très différentes (Émeraude : plaines et lacs ; Archipel d'Azur : mer et îles, riche en baies ; Pics de Basalte : montagnes, riche en mines ; Dunes d'Ambre : désert, riche en laboratoires), chacun avec son relief, sa palette, ses villes, ses sites, ses camps et **son propre boss** (colonne `realm` sur `cities`, `world_nodes`, `world_camps`, `boss_events` ; `terrainAt(x, y, realm)`, `generateWorld(realm)`). Une ville ne voit, n'attaque, n'éclaire et ne ralliera que les joueurs de son royaume. **Déménager coûte cher** (`WORLD.realms` : 200 000 ₽ + 50 000 ₽ par niveau de ville au-dessus du 1er + 5 000 Baies), exige toutes les armées à la maison et aucune attaque en route, puis impose 72 h d'attente ; la ville suit avec son niveau, ses bâtiments et ses stocks, reçoit une nouvelle place et 12 h de bouclier, et remet ses trophées à zéro. Le **premier déménagement dans les 24 h** suivant la création de la ville est gratuit (pour choisir où commencer). Menu : bouton du royaume dans l'en-tête du Monde (`GET /api/world/realms`, `POST /api/world/realm`) ; l'admin peut faire apparaître ou retirer le boss de chaque royaume (onglet « Monde »).
- **Ralliements de guilde et boss du Monde** : le chef ou un officier lance un ralliement sur une ville ennemie ou un **camp de boss** (menu hexagonal « Ralliement ») en engageant une de ses armées à la maison ; les membres de la guilde ont 5 minutes (`WORLD.rally.gatherMinutes`) pour engager chacun une armée (6 au plus, panneau « Ralliements de ta guilde »), puis toutes les armées marchent ensemble depuis la ville de l'hôte (un Pokémon Vol du groupe suffit pour passer les montagnes). À l'arrivée, un seul combat oppose les 9 meilleurs Pokémon engagés à la ville (défenseurs, remparts compris) ou au boss ; les dégâts de chaque joueur sont comptés pour **partager le butin** (pillage de la ville, ou récompense du boss dont les Balls vont aux meilleurs combattants d'abord), l'expérience va à tous, chacun reçoit ses points d'éliminations et un rapport avec sa part et son rang. Le **boss** est un **événement** : il n'est pas fixe. Un boss surgit sur une tuile de terre au milieu de la carte (loin des villes, `WORLD.bosses.minCityDistance`), reste 90 minutes (`durationMinutes`) puis repart ; le suivant arrive 2 à 5 heures après son départ (`gapHours`) ; le premier d'une carte apparaît tout de suite. À son apparition, **une fenêtre s'ouvre** chez les joueurs qui ont débloqué le mode Monde (par le socket `world:boss`, ou à leur retour tant qu'il est là ; `GET /api/world/event` ; « Voir sur la carte » amène la carte sur lui) ; une seule fois par boss. C'est un **boss de raid** : **un seul Pokémon géant** (espèce de dernier stade avec un total ≥ 500, niveau 70, ★4, stats ×2,2, `WORLD.bosses`) avec une **réserve de PV partagée** (12 fois la vie du combat). Chaque armée (seule ou en ralliement) lui retire ce qu'elle inflige, pour tout le monde ; **un joueur ne peut pas infliger plus de 30 % de sa vie** (`maxShare`), il faut donc au moins 4 joueurs. Mesure : une armée niveau 80 ★3 lui retire environ 20 % de sa vie de combat, une armée niveau 100 ★5 environ 75 % ; contre le boss, être immunisé à son type ne change presque rien (24 % → 33 %), et de toute façon les talents (dont les immunités) ne servent que dans les combats PvE, pas dans le Monde. À sa chute : récompense de participation pour tous ceux qui l'ont frappé + butin partagé selon les dégâts (Balls rares aux meilleurs d'abord) ; s'il repart vaincu, 40 % de la participation. Le panneau du boss montre sa vie, le classement des dégâts, ta part, les récompenses, et un bouton « Appeler la guilde » (une fois par minute) ; l'heure du prochain boss est affichée dans « Ma ville » ; une cloche 🔔 garde les notifications manquées (`boss_events`, `boss_damage`, géré par la boucle du Monde, `bossEvents.ts`).
- **Les admins ne sont dans aucun classement** (comptes de `ADMIN_IDS`) : leurs scores ne sont pas enregistrés, ils sont retirés des tableaux déjà stockés à la lecture, leur rang est vide et ils sont ignorés au paiement des récompenses hebdomadaires, pour que leurs cadeaux et leurs badges de test ne faussent rien (`isAdminCached`, `modules/leaderboard/service.ts`).
- **Classements regroupés** : la page Classements range les tableaux par mode (Collection : Pokédex, Chromatiques, Puissance ; Combat : Tour de Combat ; **Mode Monde** : Puissance du Monde, Éliminations ; Semaine : Hebdo) et chaque onglet porte un petit « i » bleu dont l'infobulle (au survol, au focus clavier ou au toucher) donne la description du classement (`desc` dans `LEADERBOARDS`, `packages/shared/src/social.ts`).
- **Évolution par niveau** : un Pokémon évolue au **niveau où il évolue dans les jeux** (Salamèche 16, Reptincel 36 ; Bulbizarre 16 puis 32 ; Chenipan 7 puis 10 ; Roucool 18 puis 36 ; Rattata 20…), pas à un seuil commun. Les niveaux viennent de PokéAPI (`pnpm evolution:fetch` → `packages/shared/src/data/evolution-levels.json`, 344 évolutions par niveau simple) ; celles qui demandent une pierre, un échange, le bonheur, une attaque ou un lieu ne comptent pas (elles restent par fusion), et quand plusieurs évolutions existent dont une seule par niveau (Kirlia → Gardevoir, Têtarte → Tartard par pierre), c'est celle-là. Voir `levelEvolution` / `evolutionLevelOf` dans `packages/shared/src/game/fusion.ts`. C'est le même Pokémon (identifiant, niveau, étoiles et chromatique conservés), la nouvelle espèce est enregistrée dans le Pokédex, et un combat de la Tour, des Arènes, des Hautes herbes ou du Monde, ou la Pension, peuvent le déclencher (scène d'évolution à la fin d'un combat). Au démarrage, le serveur fait évoluer ceux qui dépassaient déjà leur niveau (`evolveAllDue`). Effet mesuré : un stade 2 a ≈ +17 % de statistiques de base, un stade 3 ≈ +15 % de plus ; trois starters niveau 40 gagnent 0 % contre un camp de niveau 5 sans évolution et 100 % avec (niveau 6 : 94 %), la Tour (étage 25 à niveau 35) et les Arènes s'ouvrent environ 10 à 15 niveaux plus tôt.
- **Économie : cadeau quotidien et Arènes** : un nouveau joueur arrive avec 10 Poké Balls et 500 ₽ (`STARTING`) : avec le premier cadeau du Professeur (3 000 ₽) cela fait 3 500 ₽, soit 5 Super Balls à 700 ₽ ; le cadeau du Professeur donne 3 000 ₽ (30 Poké Balls ou un peu plus de 4 Super Balls aux prix de la boutique) et 3 Poké Balls + 1 Super Ball ; la première victoire d'une Arène rapporte de 1 500 ₽ (premières Arènes, ≈ 15 Poké Balls) à environ 25 000 ₽ (dernières), ×1,25 pour le Conseil 4 / la Ligue et ×2,5 pour le Maître, avec plus de Balls (5 Poké Balls dans la première région, des Super Balls ensuite, des Hyper Balls plus tard, une Master Ball par Maître) ; une victoire déjà obtenue rapporte 4 ₽ par niveau de l'équipe ennemie.
- **Montagnes** : un site, un camp ou une ville situé dans une zone montagneuse (grise) n'est accessible qu'avec un Pokémon de type **Vol** dans l'armée (en plus de la règle générale : l'eau demande un type Eau) ; le serveur refuse l'ordre (« il faut un Pokémon de type Vol ») et le panneau de cible grise le bouton avec un avertissement.
- **Même direction artistique partout** : murs, tours et bâtiments (mine, labo, pension, entrepôt, caserne, et les mines / labos de la carte) sont en briques grises avec toits orange, dessinés en grande taille puis réduits pour rester lisses (`worldArt.ts`) ; le champ de baies garde l'arbre Oran de Poképédia et l'hôtel de ville le modèle 3D du Centre Pokémon.
- **Molette et défilement** : sur la carte du Monde, la **molette zoome** (plus besoin de Ctrl) et la page ne défile pas ; sur grand écran (≥ 1281 px) toute la page du Monde tient dans la fenêtre sans défilement, et les colonnes « Ma ville » et « Sélection » défilent à l'intérieur si besoin. Sur petit écran la page empilée défile normalement.
- **Tours des remparts** : briques grises et chapeau orange comme les murs, avec une bannière à la couleur du propriétaire (`towerArt`, `worldArt.ts`).
- **Performance de la carte** : les libellés sont dessinés une fois puis copiés, les reflets de l'eau ne redessinent que la partie visible de leur masque et sont recalculés 20 fois par seconde quand la vue est immobile, et le sol est mis en cache par morceaux.
- **Zoom stratégique** (comme Rise of Kingdoms) : on peut dézoomer jusqu'à voir toute la carte d'un coup (le zoom minimal est celui où elle tient à l'écran ; `GET /api/world/area` accepte donc toute la carte). Sous un certain zoom (`STRATEGIC_BELOW`), le jeu passe en vue stratégique : villes en marqueurs de la couleur de leur propriétaire avec leur niveau (liseré jaune si protégées, pseudo pour les siennes et celles des alliés), sites en losanges colorés par ressource, camps en pastilles rouges, armées en points ; les murs, bâtiments et Pokémon ne sont plus dessinés, ce qui garde la carte fluide. Les morceaux de sol existent aussi à de petits zooms (sans textures de détail, qui ne feraient que scintiller).
- **Rareté (enjeu de la carte)** : peu de sites et de camps pour le nombre de villes (`WORLD.nodes.count` : 110 mines, 90 champs de baies, 50 laboratoires ; `WORLD.camps.count` : 130 camps, soit environ 1,2 site par emplacement de ville), pour que les tenir vaille la peine de se battre. Quand ces nombres baissent, une carte déjà créée perd ses derniers sites et camps au prochain démarrage du serveur (`trimWorld`), sauf ceux où une armée est en route ou au travail, retirés plus tard.
- **Terrain** : une armée ne traverse l'eau que si elle compte un Pokémon de type Eau, et les montagnes (zones rocheuses) que si elle compte un type Vol. Une armée **contourne** ce qu'elle ne peut pas franchir : le trajet est une ligne droite quand la voie est libre, sinon un chemin calculé (A* sur les tuiles puis redressé, `findRoute` dans `packages/shared/src/game/world.ts`) mémorisé dans `armies.route` (liste de points) ; la position se calcule le long de cette ligne brisée (`positionAlong`), le trajet est plus long et la carte le dessine avec ses virages. L'ordre n'est refusé que si aucun chemin n'existe (but enclavé, ou camper dans l'eau sans type Eau) ; une poursuite est alors abandonnée.
- **Vie en ville** : les armées au repos se promènent dans l'enceinte en évitant les bâtiments.
- **Attaquer une ville** : marche en temps réel, combat simulé par le serveur contre les 3 meilleurs Pokémon des armées restées en ville et des renforts (ou une milice). Victoire = pillage d'une part des ₽ et Baies au-dessus d'un montant protégé (niveau de ville + Entrepôts), trophées, bouclier pour la victime. Pas d'attaque entre membres d'une guilde.
- **Renforts** : envoyer une armée dans la ville d'un guildien (3 max par ville) ; elle défend avec la ville et rentre si le lien de guilde est rompu.
- **Temps réel sans tick** : une armée n'a qu'un départ, une arrivée et un prochain événement ; le client interpole. Un résolveur serveur traite chaque événement échu **à sa date**, une transaction par armée (`SKIP LOCKED`). Les clients sont prévenus par Socket.IO.
- **Visuels** : terrain partagé (la génération évite l'eau), bâtiments en pixel art dessinés dans le code, Pokémon animés à partir des sprites Showdown (marche en formation, ombres, poussière).
- **Rapports** : chaque combat laisse un rapport rejouable (re-simulé depuis sa graine).

### 3.7 bis Mine et fossiles (première version)

- Onglet **Mine** : on creuse une paroi de 13×10 cases (couches de roche de 1 à 3) à la **pioche** (1 case, −2 de solidité) ou au **marteau** (5 cases en croix, −7). La paroi a 140 de solidité (`MINING.wall`, courte pour demander de la précision : pas de coups au hasard) et s'effondre à 0 ; ce qui est déjà trouvé est gardé. Aucun indice chiffré : seuls les morceaux d'objets dégagés guident le joueur.
- Chaque paroi cache 3 ou 4 **minerais** (carrés pleins : 1×1 l’Écaille Cœur, 2×2 les tessons et le Morceau d’Étoile ; un fossile fait 3×3, pour que l’image se dévoile en tranches nettes) (revendus tout de suite en ₽ : 60 à 400) et, une fois sur deux, un **fossile**. Un fossile donne un Pokémon (niveau 5, ★1, 1 chance sur 512 d'être chromatique) d'une des 11 lignées fossiles (Amonita, Kabuto, Ptéra, Lilia, Anorith, Kranidos, Dinoclier, Carapagos, Arkéapti, Ptyranidur, Amagara).
- Les lignées fossiles **ne sortent plus des Balls** (`FOSSIL_LINE_SPECIES`, exclues de `PULL_POOL`) ; elles évoluent ensuite par niveau comme les autres. Les fossiles de Galar (à deux moitiés) restent dans les Balls pour l'instant.
- 5 fouilles par jour (`MINING.dailyDigs`, compteur Redis, remis à zéro à minuit heure de Paris ; un compte à rebours indique quand elles reviennent) ; reprendre une fouille en cours est gratuit. Tout est généré et jugé côté serveur (la paroi vient d'une graine, le client ne reçoit que les cases dégagées) : `game/mining.ts`, `modules/mining/`, table `mining_sessions`, tests `test/mining.test.ts`.
- Idées pour la suite : fossiles à ressusciter (objet + laboratoire), minerais utiles (pierres d'évolution), outils améliorables, murs plus grands/rares, mine partagée en guilde.

### Nginx Proxy Manager (production)

La production tourne derrière **Nginx Proxy Manager** (NPM), qui gère le nom de domaine et le HTTPS ; il n'y a plus de Traefik. La pile expose **une seule porte**, le conteneur `pokeranch-web` (port 80), qui sert le site et renvoie `/api` et `/socket.io` vers le serveur (`docker/nginx.conf`) : NPM n'a donc qu'un hôte à configurer, sans emplacements personnalisés.

1. NPM et l'application partagent un réseau Docker (`PROXY_NETWORK` dans `.env`, `nginx-proxy_default` par défaut : le réseau créé par le `docker-compose` de NPM ; `scripts/deploy.sh` le crée s'il n'existe pas). Pour vérifier que c'est le bon : `docker ps --filter network=nginx-proxy_default` doit lister le conteneur NPM. Sinon, mets le bon nom dans `PROXY_NETWORK`.
2. Dans NPM, **Proxy Hosts > Add Proxy Host** : _Domain Names_ = ton domaine, _Scheme_ http, _Forward Hostname_ `pokeranch-web`, _Forward Port_ 80, **Websockets Support activé** (le chat et les notifications en dépendent), _Block Common Exploits_ activé.
3. Onglet **SSL** : _Request a new SSL Certificate_ (Let's Encrypt), **Force SSL**, HTTP/2. Le serveur est en `NODE_ENV=production` : les cookies de session sont `secure`, le site ne marche donc qu'en HTTPS.
4. Variante sans réseau partagé (NPM installé directement sur l'hôte) : transfère vers `127.0.0.1` port `WEB_PORT` (8081 par défaut).
5. Pour la connexion Discord / Google, l'URI de redirection est `https://TON_DOMAINE/api/auth/<discord|google>/callback`.

### Déploiement (automatique)

- **À chaque push sur `main`** (GitHub Actions, `.github/workflows/ci.yml`) : lint, typecheck et tests, puis **construction des trois images Docker (serveur, site, assets) sur GitHub et envoi dans ton registre privé** `docker.benjamin-vaique.fr` (étiquettes `<commit>` et `latest`), puis la CI copie sur le VPS le fichier de la pile et les scripts (**le VPS n'a pas le code source, pas de `git clone`**) et lance `scripts/deploy.sh <commit>` : le VPS **télécharge** les images (il ne compile rien), complète les assets (sprites, artworks, cris, objets, types, décors, badges, feuilles de sprites : seul ce qui manque est téléchargé, long la première fois seulement, dans le volume Docker `assets`), redémarre, fait un **contrôle de santé** (`/api/health`) et **revient automatiquement aux images précédentes** si les nouvelles ne répondent pas (le commit déployé est noté dans `.deployed-tag`). Les migrations de base de données s'appliquent au démarrage du serveur. Pour revenir à une version précise à la main : `./scripts/deploy.sh <commit>`.
- **Registre privé** : secrets GitHub `REGISTRY_USER` et `REGISTRY_PASSWORD` (pour que la CI envoie les images) ; sur le VPS, `docker login docker.benjamin-vaique.fr` une seule fois avec l'utilisateur qui déploie. Le registre doit accepter de gros envois via Nginx Proxy Manager (dans l'hôte du registre, onglet _Advanced_ : `client_max_body_size 0;`).
- **Ce qui est dans le dépôt** : le code, et les quelques images faites ou fournies pour le projet (`assets/ui`, `assets/intro` avec la musique, badges d'Alola 100-103). Tout le reste des assets est régénéré par `pnpm assets:fetch` (aussi utilisé en production par la tâche `assets` de `docker-compose.prod.yml`).
- **Version publiée** : `git tag v1.0.0 && git push --tags` crée une release GitHub avec les notes générées depuis les commits (`.github/workflows/release.yml`).
- **Première installation du VPS** : crée le dossier (`mkdir -p /home/debian/pokeranch`), ajoute les 6 secrets GitHub (`VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, `VPS_APP_DIR`, `REGISTRY_USER`, `REGISTRY_PASSWORD`), pousse sur `main` : la CI envoie les images au registre et copie les fichiers dans le dossier (son dernier pas, le déploiement, échoue la toute première fois faute de `.env` : c'est normal). Puis, sur le VPS : `cd /home/debian/pokeranch && ./scripts/bootstrap-vps.sh` (crée le `.env` avec des secrets générés, connecte Docker au registre, premier déploiement). Les suivants sont automatiques.

### Pages légales et RGPD

Trois pages publiques, lisibles sans compte (liens en bas de chaque page, y compris celle de connexion) : **Mentions légales** (`#/mentions`), **Politique de confidentialité** (`#/confidentialite`, RGPD : données traitées, finalités et bases légales, durées, destinataires, cookies, droits, CNIL, mineurs) et **Conditions d'utilisation** (`#/conditions`) ; code dans `apps/client/src/ui/pages/LegalPage.tsx`. **À renseigner dans `packages/shared/src/config/legal.ts`** : l'adresse de contact et l'hébergeur (tant qu'ils sont vides, les pages affichent « [à renseigner] »). Le droit à l'effacement est le bouton « Supprimer définitivement mon compte » des Paramètres ; les journaux des conteneurs tournent tout seuls (5 × 10 Mo), les sauvegardes sont gardées 7 jours / 4 semaines / 6 mois.

### Formes alternatives (Arceus, Méga-évolutions, Lougaroc…)

Une forme est une espèce à part entière (`packages/shared/src/data/forms.json`) qui **ne compte pas** dans le Pokédex : l'entrée du
Pokédex est l'espèce de base. Deux façons de l'obtenir :

- par **évolution** (Rocabot → Lougaroc Jour / Nuit / Crépuscule), au choix du joueur ;
- avec un **objet de forme** (Plaques d'Arceus, Orbes, Méga-Gemmes…), qu'on s'attache à un Pokémon dans la Collection (et qu'on
  récupère en le retirant). Ces objets ne tombent **que des Raids** (les boss du Monde) : chance de base 6 %, 40 / 25 / 15 % pour
  les trois meilleurs (`WORLD.bosses.formItem`).

La liste des formes est dans `packages/shared/src/config/forms.ts`. Pour en ajouter une : l'ajouter à `FORM_DEFS` (et son objet à
`HAND_FORM_ITEMS`), puis `pnpm forms:fetch` (données PokéAPI) et `pnpm assets:fetch && pnpm assets:spritesheets` (images, cris,
objets : tout est téléchargé automatiquement, aussi par le job `assets` en production).

### Tests de charge

`apps/server/scripts/load/` : de faux joueurs (comptes de dev) jouent comme de vrais joueurs (tirages, combats, Tour, carte du Monde, armées, chat, classements) sur un serveur **à part** (port 3200, base `pokeranch_load`, Redis base 5), jamais sur le serveur de dev. Trois commandes, depuis `apps/server` :

```bash
pnpm load:db       # crée / remet à zéro la base pokeranch_load et applique les migrations
pnpm load:server   # lance l'API de test sur le port 3200 (dans un autre terminal)
LOAD_USERS=100 LOAD_SECONDS=120 LOAD_SERVER_PID=<pid> pnpm load:run
```

Le rapport donne, par type de requête, le nombre, le débit, les erreurs (4xx attendues, 5xx, réseau) et les latences p50 / p95 / p99 / max, puis la charge du serveur (CPU, mémoire). Réglages : `LOAD_USERS`, `LOAD_SECONDS`, `LOAD_THINK_MIN` / `LOAD_THINK_MAX` (pause entre deux actions, en ms). Le script refuse de tourner contre le port 3100 ou la base `pokeranch`. Premiers résultats (machine de dev, tout sur le même ordinateur) : 100 joueurs → 64 requêtes/s, p99 < 70 ms, 0 erreur ; 300 joueurs → ~190 requêtes/s, un seul processus Node à 85-90 % de CPU, p99 de 0,6 à 1,5 s. Le calcul du terrain (`terrainAt`, mis en cache par royaume) faisait geler le serveur plus d'une seconde à chaque long trajet ; les classements et les succès ne sont plus recalculés qu'une fois toutes les 3 secondes par joueur.

### 3.8 Guildes

Création (5 000 ₽), entrée sur invitation ou demande acceptée, rôles chef / officier / membre. La **Maison de guilde** monte de niveau avec les dons des membres : plus de membres (20 à 60), plus d'aides par chantier et un **bonus de récolte** (0 à +16 %) sur tout ce que rapportent les armées. Les membres s'**aident** pour leurs constructions, bâtiments ou hôtel de ville (chaque aide raccourcit les travaux), peuvent s'**offrir** des ressources (limite quotidienne) et se **renforcer** sur la carte.

### 3.9 Classements

Stockés dans des sorted sets Redis, reconstructibles à partir de PostgreSQL.

- 📖 Complétion du Pokédex
- ✨ Nombre de shinies
- 🏆 Trophées (attaque/défense de ville)
- 🗼 Étage PvE max
- 💪 Puissance totale de la collection
- 📅 **Hebdomadaire** (reset le lundi, récompenses en Hyper / Master Ball)
  - Un seul total, tous modes : tirages, chromatiques, nouvelles espèces, fusions, victoires en combat **et le Monde** (récolte rapportée : 6 + 4 × niveau du site ; camp vaincu : 15 + 5 × niveau ; ville pillée : 60 ; défense réussie : 30 ; armée battue : 25). Les points de récolte et de camps (revenu en partie passif) sont plafonnés à 3 000 par semaine ; les combats contre des joueurs ne le sont pas. Valeurs dans `WEEKLY` (`balance.ts`).
  - À venir : un classement de guilde hebdo alimenté par les raids.

### 3.10 Social

- **Chat global** en temps réel (Socket.IO), avec historique limité.
- **Annonces automatiques** dans le chat : shiny, légendaire, Pokédex de génération complété, attaque 3 étoiles, record battu.
- **Webhook Discord** pour les mêmes annonces (avec le sprite du Pokémon dans l'embed).
- **Profils publics** : Pokédex, vitrine de 6 Pokémon favoris, statistiques.
- **Échanges** de Pokémon entre joueurs (phase tardive), avec double confirmation et transaction atomique.

### 3.11 Rendre la dopamine visible (« juice »)

À appliquer partout, ce n'est pas optionnel :

- Tweens sur tout ce qui apparaît (scale, rebond, easing).
- Particules, screen shake léger sur les gros impacts et les ouvertures rares.
- Compteurs qui défilent (₽ qui montent, pas de saut instantané).
- Sons qui montent en pitch sur les enchaînements (ouvertures x10, combos).
- Code couleur de rareté cohérent dans toute l'UI.
- Notifications « Nouveau ! » sur le Pokédex et l'inventaire.

---

## 4. Stack technique

| Couche                                  | Choix                                                                                   |
| --------------------------------------- | --------------------------------------------------------------------------------------- |
| Langage                                 | TypeScript (`strict: true`) partout                                                     |
| Monorepo                                | pnpm workspaces (+ Turborepo pour les tâches)                                           |
| Client — jeu                            | Phaser 3 (combats, animations d'ouverture) · Canvas 2D (carte du monde)                 |
| Client — UI                             | React + Vite (menus, Pokédex, inventaire, classements, chat) en overlay du canvas       |
| Client — état                           | Zustand ; TanStack Query pour l'API                                                     |
| PWA                                     | Installable sur mobile (vite-plugin-pwa)                                                |
| Serveur — API                           | Node LTS + Fastify                                                                      |
| Serveur — temps réel                    | Socket.IO                                                                               |
| Base de données                         | PostgreSQL + Drizzle ORM (migrations versionnées)                                       |
| Cache / classements / verrous / pub-sub | Redis                                                                                   |
| Tâches de fond                          | BullMQ (webhooks Discord, fins de bouclier, resets hebdo)                               |
| Validation                              | Zod, schémas partagés client/serveur                                                    |
| Auth                                    | Google et Discord OAuth2 (whitelist de guild pour Discord), sessions en cookie httpOnly |
| Tests                                   | Vitest (moteur de combat et économie en priorité), Playwright pour quelques parcours    |
| Qualité                                 | ESLint + Prettier, Husky + lint-staged                                                  |
| Déploiement                             | Docker Compose sur le VPS derrière Nginx Proxy Manager (HTTPS), CI/CD GitHub Actions    |

---

## 5. Architecture du repo

```
.
├── apps/
│   ├── client/                 # Vite + React + Phaser
│   │   ├── public/assets/      # généré par pnpm assets:fetch (gitignored)
│   │   └── src/
│   │       ├── game/           # scènes Phaser (Battle, BallOpening…)
│   │       ├── ui/             # composants React
│   │       ├── stores/
│   │       └── api/
│   └── server/                 # Fastify + Socket.IO
│       └── src/
│           ├── modules/        # auth, gacha, collection, ranch, battle, raid, leaderboard, chat, trade
│           ├── db/             # schéma Drizzle + migrations
│           ├── jobs/           # workers BullMQ
│           └── lib/            # redis, rng serveur, discord webhook
├── packages/
│   └── shared/
│       └── src/
│           ├── data/           # pokemon.json, moves.json, types.json (générés puis commités)
│           ├── battle/         # moteur de combat déterministe
│           ├── config/         # balance.ts (taux, coûts, timers)
│           ├── schemas/        # schémas Zod
│           └── types/
├── scripts/
│   ├── fetch-pokeapi-data.ts
│   ├── fetch-assets.ts
│   └── build-spritesheets.ts
├── docker/
├── docker-compose.yml
├── docker-compose.prod.yml
└── .github/workflows/
```

---

## 6. Règles techniques non négociables

1. **Serveur autoritaire.** Le client n'envoie que des intentions (« ouvrir une Super Ball », « fusionner ces 3 IDs », « attaquer X avec cette équipe »). Le serveur valide, calcule et renvoie le résultat.
2. **Tout l'aléatoire est côté serveur** (crypto RNG pour le gacha, PRNG seedé pour les combats). Le client ne tire jamais de hasard qui compte.
3. **Chaque opération économique dans une transaction SQL**, avec `SELECT … FOR UPDATE` sur les lignes concernées : ouverture, fusion, achat, collecte, pillage, échange. Objectif : zéro duplication possible, même avec des requêtes concurrentes.
4. **Idempotence** des actions sensibles (clé d'idempotence envoyée par le client) pour encaisser les doubles clics et les retries réseau.
5. **Validation Zod** de toutes les entrées HTTP et Socket.IO.
6. **Rate limiting** sur l'auth, le gacha, les attaques et le chat.
7. **Temps calculé, pas planifié** : les positions des armées et les travaux de ville sont des dates ; seul un résolveur traite les événements échus, à leur date.
8. **Moteur de combat pur** : aucune I/O, aucun `Date.now()`, aucun `Math.random()`. Mêmes entrées = même sortie, couvert par des tests.
9. **Équilibrage centralisé** dans `balance.ts`.
10. **Pas d'appel à PokéAPI au runtime.**
11. **Aucun secret dans le repo** : `.env` (gitignored) + `.env.example` documenté.
12. Toute modification du schéma passe par une **migration Drizzle**.

---

## 7. Modèle de données (esquisse)

- `users` (id, discord_id, pseudo, avatar, created_at)
- `wallets` (user_id, pokedollars, baies, …)
- `balls_inventory` (user_id, ball_type, quantity)
- `pokemon_instances` (id, user_id, species_id, stars, is_shiny, level, xp, nickname, obtained_at, locked)
- `pokedex_entries` (user_id, species_id, seen, caught, caught_shiny, first_caught_at)
- `gacha_pity` (user_id, counter)
- `gacha_logs` (id, user_id, ball_type, result_instance_id, rng_audit, created_at)
- `cities` (user_id, x, y, level, upgrade_target, upgrade_ends_at, shield_until, trophies)
- `buildings` (id, user_id, type, level, cx, cy, upgrade_target, upgrade_ends_at, stored, accrued_at) · `building_pokemon` (résidents de la Pension)
- `armies` (id, user_id, slot, status, from/to x y, depart_at, arrive_at, target_kind, target_id, next_event, next_event_at, carried_type, carried_amount, gather_started_at, gather_ends_at)
- `army_pokemon` (instance_id, army_id, position)
- `world_nodes` / `world_camps` (sites de récolte et camps générés d'une graine) · `world_reports` (rapports)
- `guilds`, `guild_members`, `guild_requests`, `guild_helps`, `guild_gifts`
- `pve_progress` (user_id, gym_badges, tower_max_floor)
- `chat_messages` (id, user_id, content, type, created_at)
- `trades` (id, from_user, to_user, offered, requested, status)
- `idempotency_keys` (key, user_id, response, created_at)

---

## 8. Roadmap

Chaque phase doit aboutir à quelque chose de **jouable et déployé**.

### Phase 0 — Fondations

- Monorepo, TypeScript strict, ESLint/Prettier, Vitest.
- Docker Compose dev (Postgres, Redis).
- Scripts `fetch-pokeapi-data` (1025 espèces, noms et descriptions FR, types, stats, chaînes d'évolution, flags légendaire/fabuleux, calcul de rareté) et `fetch-assets` (sprites normal + shiny, artworks, Balls, types, cris).
- ✅ Critère : `pnpm assets:fetch` remplit les assets, et une page de test affiche Bulbizarre et son shiny avec leur cri.

### Phase 1 — Le cœur dopamine (Balls, fusion, Pokédex)

- Auth Discord + whitelist de guild.
- Portefeuille, inventaire de Balls, ouverture (quantité libre) transactionnelle, pity, shiny.
- Scène Phaser d'ouverture avec l'animation complète.
- Collection, fusion ★, évolution avec son animation.
- Pokédex complet.
- ✅ Critère : on peut ouvrir 100 Balls d'affilée sans aucun bug de duplication (test de concurrence), et c'est fun.

### Phase 2 — Social et classements

- Classements Redis (toutes catégories + hebdo).
- Chat Socket.IO + annonces automatiques.
- Webhook Discord.
- Profils publics.
- Déploiement prod (Nginx Proxy Manager, CI/CD, sauvegardes Postgres nocturnes).
- ✅ Critère : les potes jouent en prod, et un shiny poste un message sur Discord.

### Phase 3 — Combat et PvE

- Moteur de combat déterministe + tests.
- Scène de combat (rejoue le journal).
- Arènes et tour PvE, récompenses.

### Phase 4 — Monde et guildes

- Carte partagée générée d'une graine, villes, armées, marches en temps réel, récolte, camps sauvages.
- Attaques de villes, pillage, bouclier, renforts de guilde, rapports rejouables.
- Guildes : création, rôles, Maison de guilde, dons, aide aux améliorations.

### Phase 5 — Classements et raids de guilde

- Classement des trophées, raids de guilde, notifications Discord des grandes batailles.

### Phase 6 — Bonus

- Échanges, événements temporaires (semaine d'un type, taux shiny boostés), succès, saisons.

---

## 9. Commandes

```bash
pnpm install
cp .env.example .env            # renseigner DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_WEBHOOK_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (URI de redirection Google : `${PUBLIC_URL}/api/auth/google/callback`)…
docker compose up -d            # Postgres + Redis
pnpm data:fetch                 # données PokéAPI → packages/shared/src/data
pnpm assets:fetch               # sprites, artworks, Balls, types, cris → apps/client/public/assets
pnpm assets:spritesheets        # GIF Showdown → spritesheets Phaser
pnpm db:migrate
pnpm dev                        # client + serveur
pnpm test
pnpm lint
```

### Tester la version de production en local

```bash
docker compose -f docker-compose.preview.yml up -d --build    # http://localhost:8080
docker compose -f docker-compose.preview.yml down -v           # tout arrêter et effacer la base du preview
```

C'est le vrai build (client compilé servi par nginx, image serveur de production) avec **sa propre base**, indépendante de celle de dev (projet Docker `pokeranch-preview`). Différences avec la prod : pas de Traefik/HTTPS/sauvegardes, et le serveur tourne en `NODE_ENV=development` car les cookies de session sont `secure` (HTTPS uniquement) en production. Les e-mails de récupération arrivent dans Mailpit (http://localhost:8026). Google/Discord fonctionnent si leurs clés sont dans `.env` (URI de redirection `http://localhost:8080/api/auth/<google|discord>/callback`) ; sinon le formulaire de connexion par pseudo (`PREVIEW_DEV_LOGIN`, par défaut `true`) permet d'entrer quand même. Pour repartir de zéro (nouveau joueur, intro, starter), `down -v` puis `up`.

---

## 10. Conventions

- Code, noms de variables et commits en **anglais** ; **textes affichés en jeu en français**.
- Identifiants Pokémon = **numéro national** PokéAPI.
- Commits conventionnels (`feat:`, `fix:`, `chore:`…).
- Un module serveur = routes + service + schémas Zod + tests.
- Pas de logique métier dans les composants React ni dans les scènes Phaser : elle va dans `shared` ou sur le serveur.

---

## 11. Façon de travailler attendue de Claude

- Avancer **phase par phase**, dans l'ordre de la roadmap. Ne pas attaquer une phase sans que la précédente fonctionne.
- Avant une grosse fonctionnalité, proposer un **plan court** (fichiers touchés, schéma de données, risques).
- Écrire les **tests** du moteur de combat et des opérations économiques en même temps que le code.
- Toujours utiliser les **vrais assets Pokémon** décrits en section 2. Si un asset manque, le signaler plutôt que d'inventer un placeholder.
- Mettre tous les chiffres d'équilibrage dans `balance.ts`.
- Signaler toute action qui pourrait permettre de la triche ou de la duplication.

## Crédits des assets

- (retiré) « Arbre Oran » de Poképédia : les champs et sites de baies sont maintenant dessinés dans le code, dans le même style que les autres bâtiments.
- `apps/client/public/world/hall.png` : Centre Pokémon gelé (Pokémon Noir 2 / Blanc 2), modèle 3D fourni (`DS _ DSi - Pokemon Black 2 _ White 2 - Buildings - Frozen Pokemon Center.zip`), rendu en vue isométrique pour servir d'hôtel de ville (fondé sur le niveau de la ville : fanion + étoiles dessinés par-dessus).
- `apps/client/public/world/wall_down.png`, `wall_up.png` : segment de mur en briques du jeu Hover! (2013), modèle 3D fourni (zip « Items - Wall »), rendu avec three.js dans les deux directions isométriques (hauteur réduite de moitié) ; posés bout à bout le long des remparts des villes, les tours d'angle restent dessinées par le code.
- `apps/client/public/world/water.png` : motif de reflets d'eau d'Animal Crossing: New Horizons (`mWater_Alb.png`, zip « Miscellaneous - Water » fourni), converti en calque clair transparent qui se répète ; il dérive lentement (deux couches de tailles et de directions différentes) sur la mer et l'eau de la carte du Monde.
- `apps/client/public/assets/intro/chen.png` : sprite du Professeur Chen (intro de Pokémon Rouge Feu / Vert Feuille), Poképédia (CC BY-NC-SA 3.0).
- `apps/client/public/assets/ui/guild.png`, `ranking.png` : bannière et trophée modélisés en 3D pour le projet (three.js, même rendu que les autres icônes du menu).
- `apps/client/public/assets/ui/gym.png` : logo 3D d’arène (modèle Pokémon GO, équipe Valor, zip « Gym Logos » fourni), rendu avec three.js, utilisé dans le menu « Arènes ».
- `apps/client/public/assets/ui/tower.png` : Arène de Volucité (Pokémon Noir 2 / Blanc 2), modèle 3D fourni (zip « Castelia City Gym »), rendu isométrique avec three.js, utilisé dans le menu « Tour de Combat ».
- `apps/client/public/assets/ui/collection.png` : Pokédex (Pokémon Quest), modèle 3D fourni (zip « Objects - Pokedex »), rendu isométrique avec three.js, utilisé dans le menu « Collection ».
- `apps/client/public/assets/ui/pokedex.png` : Pokédex 4G (Pokemon Customs), modèle 3D fourni (zip « Pokedex (4th Generation) »), rendu avec three.js, utilisé dans le menu « Pokédex ».
