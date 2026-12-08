# CLAUDE.md — Règles d'équilibrage (PokéRanch)

Ce fichier est la **référence des valeurs d'équilibrage** du jeu : économie, gacha, combats, Arènes, Tour, Raids, Monde,
constructions. Il sert de garde-fou : avant de toucher à un chiffre, lis la section concernée et respecte les règles.
Le brief général du projet reste le [README.md](README.md).

> Valeurs relevées dans le code le 2026-12-05. **Le code fait foi** : si un chiffre ici diverge du code, c'est ce
> fichier qu'il faut mettre à jour (dans le même commit que le changement).

---

## 0. Règles d'or (non négociables)

1. **Un seul endroit pour les chiffres.** Toute valeur d'équilibrage vit dans
   [packages/shared/src/config/balance.ts](packages/shared/src/config/balance.ts) (ou, pour un sous-système, dans la
   constante dédiée listée au §11). **Jamais** de nombre magique dans `apps/server` ou `apps/client`.
2. **Le serveur fait foi.** Aléatoire (`cryptoRandom`), récompenses, combats : calculés côté serveur. Le client affiche.
   Le moteur de combat ([battle/engine.ts](packages/shared/src/battle/engine.ts)) est **pur et déterministe** : pas de
   `Math.random()`, pas de `Date.now()`.
3. **Valeurs réglables en direct.** Certaines valeurs ont un `*_DEFAULT` dans le code mais sont **surchargées par
   l'admin** (table de settings, [apps/server/src/lib/settings.ts](apps/server/src/lib/settings.ts)) : prix des Balls,
   cadeau quotidien, présence, Éveil, Tour, Raid, Raid Cauchemar, récompenses et marché de l'Arène PvP, saison.
   → Modifier le défaut dans le code **ne change pas** la valeur en prod si un admin l'a déjà réglée. Le dire à
   l'utilisateur à chaque fois.
   → Pour connaître les valeurs réellement en prod : bouton **« 📋 Exporter tous les réglages »** (Admin › Réglages),
   qui donne le JSON de tous les réglages admin (valeur actuelle + défaut) ; demander à l'utilisateur de le coller.
4. **Toujours respecter les bornes admin** (`*_LIMITS`) : une nouvelle valeur par défaut doit rester dans les limites.
5. **Chaque changement d'équilibrage = une entrée de patch notes**
   ([packages/shared/src/patchNotes.ts](packages/shared/src/patchNotes.ts)) + mise à jour de ce fichier.
   **Les patch notes s'adressent au joueur, pas au dev** : tutoiement, ce que ça change pour lui et pourquoi c'est
   bien, un peu d'enthousiasme (« Fini les clics à répétition : ouvre jusqu'à 500 Balls d'un coup ! »). Jamais de
   détails techniques (requêtes, serveur, paquets, noms de constantes, « plafonné »…) : une optimisation devient au
   plus « ça va plus vite ». Une nouvelle entrée va **en haut** de la liste, avec un `id` unique (date + lettre).
6. **Tester** : `pnpm test` (tests de `packages/shared` : `gacha`, `gyms`, `buildings`, `world`, `raid`, `raid-scale`,
   `raid-difficulty`, `awakening`, `weekly-points`, `fatigue`, `arena`, `intro`…). Un test qui casse après un
   changement de chiffre signale presque toujours un invariant du §12 : corriger l'équilibrage, pas le test, sauf
   décision explicite.
7. **Ne jamais réduire rétroactivement** une récompense déjà gagnée ni modifier la progression d'un joueur sans
   migration/décision explicite.

---

## Inventaire des modes de jeu

Liste des modes disponibles, leur condition d'accès et leurs niveaux de difficulté. Les détails chiffrés sont dans les
sections indiquées. Chaque mode marqué 🔧 peut être **coupé par l'admin** sans release
(« en maintenance », [config/modes.ts](packages/shared/src/config/modes.ts) `GAME_MODES`).

### Vue d'ensemble

| Mode                              | Accès                                 | Difficultés                                     | Limite                          | Détails |
| --------------------------------- | ------------------------------------- | ----------------------------------------------- | ------------------------------- | ------- |
| **Gacha (Balls)**                 | dès le départ                         | 4 Balls : Poké → Super → Hyper → Master         | 500 Balls par ouverture         | §3      |
| **Hautes herbes** 🔧              | zones débloquées par les badges       | 37 zones de difficulté croissante sur 9 régions | mode auto : 120 min max         | §7      |
| **Arènes : Normal** 🔧            | dès le départ                         | 112 combats en rampe continue                   | revanches : 2/jour/dresseur     | §6.1    |
| **Arènes : Hard** 🔧              | les 112 Arènes Normal battues         | 112 combats, boost ×1,15 → ×1,70                | revanches : 2/jour/dresseur     | §6.2    |
| **Arènes : Extrême** 🔧           | les 112 Arènes Hard battues           | 112 combats, niv. 100 ★6, Méga                  | revanches : 2/jour/dresseur     | §6.3    |
| **Tour de Combat** 🔧             | dès le départ                         | 3 paliers (voir ci-dessous), sans fin           | aucune                          | §8      |
| **Raid quotidien** 🔧             | dès le départ                         | 6 paliers de dégâts                             | 3 tentatives/jour               | §10.1   |
| **Raid Cauchemar** 🔧 (sous Raid) | dès le départ (Éveil 3 conseillé)     | 6 paliers de dégâts, boss ×2,5                  | 3 tentatives/jour               | §10.2   |
| **Arène PvP** 🔧                  | 112 badges (comme le Monde)           | 4 ligues : Bronze → Maître                      | 5 attaques/jour                 | §9      |
| **Monde** 🔧                      | 112 badges (toutes les Arènes Normal) | camps niv. 1–10, boss, villes, sanctuaires      | fatigue des camps               | §11     |
| **Mine** 🔧                       | dès le départ                         | pas de difficulté (hasard du mur)               | 5 fouilles/jour                 | §10.4   |
| **Guilde** 🔧                     | dès le départ (création 5 000 ₽)      | Maison niv. 1–5                                 | dons 2 000 ₽ + 100 Baies / 24 h | §12.8   |

> « Dès le départ » = aucune condition de badges trouvée côté serveur. Seuls le Monde et l'Arène PvP sont verrouillés
> (`WORLD.unlock.badges` = 112).

### Progression type d'un joueur

```
Gacha + Hautes herbes ─► Arènes Normal (112) ─► Monde + Arène PvP débloqués
                                    │
                                    ▼
                         Arènes Hard (112) ─► Éveil rang 1
                                    │
                                    ▼
                       Arènes Extrême (112) ─► Éveil rangs 2 → 5
                                    │
                                    ▼
          Tour au-delà de 300 · Raid Cauchemar · boss du Monde
```

La Tour, le Raid quotidien, la Mine et la Guilde sont accessibles en parallèle à tout moment.

### Hautes herbes — 37 zones par région

Chaque zone s'ouvre à un point de la progression des Arènes. Ses niveaux suivent ceux des Arènes autour (environ 70–92 %
du niveau des Arènes) et ne baissent jamais d'une zone à la suivante (niveau max 98).

| Région | Zones                                                                                                  |
| ------ | ------------------------------------------------------------------------------------------------------ |
| Kanto  | Route 1, Forêt de Jade, Mont Sélénite, Centrale, Tour Pokémon, Parc Safari, Îles Écume, Route Victoire |
| Johto  | Route 30, Forêt d'Ilex, Lac Colère, Mont Argenté                                                       |
| Hoenn  | Route 101, Grotte Granite, Route 119, Abysse Marin                                                     |
| Sinnoh | Route 201, Forêt Vestigion, Mont Couronné, Lac Courage                                                 |
| Unys   | Forêt Blanche, Désert de la Résolution, Mont Foré, Pont Haubans                                        |
| Kalos  | Route 5, Grotte Reflet, Voie Victoire                                                                  |
| Alola  | Île Mele-Mele, Jungle d'Akala, Mont Lanakila                                                           |
| Galar  | Prairie Sauvage, Mine de Galar, Neiges Couronnées                                                      |
| Paldea | Prairie du Sud, Désert Asado, Mont Glaseado, Zone Zéro                                                 |

Difficulté : plus la zone est tardive, plus les Rares et Épiques remplacent les Communs (§7).

### Arènes — 3 difficultés × 112 combats

|                     | Normal                            | Hard                       | Extrême                          |
| ------------------- | --------------------------------- | -------------------------- | -------------------------------- |
| Accès               | dès le départ                     | 112 badges Normal          | 112 badges Hard                  |
| Niveau ennemi       | 6 → 98 (cap 100)                  | 92 → 100                   | 100 fixe                         |
| Étoiles ennemies    | ★1 → ★4                           | ★4 → ★6                    | ★6                               |
| Boost de stats      | ≤ +10 % (milieu), ≤ ×1,06 (fin)   | ×1,15 → ×1,70              | puissance cible 2 950 → 6 200    |
| Particularités      | équipes fidèles aux jeux          | mêmes équipes, plus fortes | formes finales + Méga/Primo      |
| Argent 1re victoire | 1 500 → ~25 000 ₽ (Champion ×2,5) | ×4                         | ×8 (plancher 50 000 → 170 000 ₽) |
| Balls 1re victoire  | ×1                                | ×2                         | ×3                               |
| Revanches           | 2/jour, 4 ₽ × niveaux             | ×2                         | ×3                               |
| Débloque            | Monde + Arène PvP                 | Éveil rang 1               | Éveil rangs 2 à 5                |
| Équipe visée        | ★6 en fin de Normal               | ★6                         | ★6 + Éveil (~70 % de victoires)  |

Structure par région : Arènes → Conseil 4 → Champion. Styles d'équipe : _trio_ (niveaux proches), _ace_ (deux
échauffements puis un as plus fort, +1 ★), _duo_ (2 Pokémon plus forts, +5 % de stats).
Une région doit être finie pour ouvrir la suivante.

### Tour de Combat — 3 paliers

| Palier                                                                                                               | Étages              | Ennemis                                                                     | Difficulté                                        |
| -------------------------------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------- | ------------------------------------------------- |
| Ascension                                                                                                            | 1 → 100 (le Sommet) | 1 à 3, niv. 4 → 94, ★1 → ★4                                                 | sans boost ; boss tous les 10 (Légendaire dès 30) |
| Au-delà du Sommet                                                                                                    | 101 → 500           | 3, niv. 100, ★4 → ★6, formes évoluées, Légendaires de plus en plus nombreux | +0,5 % de stats par étage (×3 à 500)              |
| Le Mur                                                                                                               | 501 et +            | idem                                                                        | +1 % composé par étage en plus (×9,5 à 600)       |
| Repères donnés par le code : Éveil 1 vers l'étage 150, Éveil 2 vers 250, Éveil 3 pour les derniers étages avant 500. |

### Raids

|                                                                                                          | Raid quotidien                    | Raid Cauchemar               | Cristaux du Monde              |
| -------------------------------------------------------------------------------------------------------- | --------------------------------- | ---------------------------- | ------------------------------ |
| Boss                                                                                                     | rotation de 16 Pokémon Dynamax    | rotation de 21 Légendaires   | Pokémon du cristal             |
| Force du boss                                                                                            | niv. 100 ★6 ×0,7                  | ×2,5                         | adaptée au BST                 |
| Groupe                                                                                                   | 4 joueurs, 10 tours               | 4 joueurs                    | armée à ≤ 1,5 case             |
| Tentatives                                                                                               | 3/jour                            | 3/jour                       | 1 par cristal (hors quota)     |
| Paliers                                                                                                  | Égratignure → Apocalypse (0–72 %) | Frisson → Cauchemar (0–52 %) | mêmes paliers que le quotidien |
| Objets de forme                                                                                          | 0 → 5 %                           | 1 → 15 %                     | aucun                          |
| Le boss n'est pas fait pour tomber : seul le % de PV retiré compte. Les seuils s'adaptent à chaque boss. |

### Arène PvP — 4 ligues hebdomadaires

| Ligue                                                                                                              | Points | Perte par défaite |
| ------------------------------------------------------------------------------------------------------------------ | ------ | ----------------- |
| Bronze                                                                                                             | 1      | −10               |
| Argent                                                                                                             | 100    | −15               |
| Or                                                                                                                 | 250    | −20               |
| Maître                                                                                                             | 450    | −25               |
| Difficulté égalisée : niveau 50, sans étoiles ni Éveil, 1 Légendaire/Fabuleux max. Seuls les attaques (rerolls) et |
| le choix de l'équipe font la différence.                                                                           |

### Monde — contenus et difficultés

| Contenu                                                                                     | Difficulté                                                             |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Sites de récolte (mines, baies, labos)                                                      | niveaux 1–5 (plus de stock et de valeur)                               |
| Camps sauvages                                                                              | niveaux 1–10 (Pokémon niv. 4 → 71,5), fatigue après 6 combats          |
| Villes des autres joueurs                                                                   | selon leurs armées, Remparts (+6 %/niv.), Arène de ville, milice ×1,15 |
| Boss du Monde                                                                               | niv. 70 ★4 ×2,2, PV ×12, au moins 4 joueurs nécessaires                |
| Sanctuaires de guilde                                                                       | gardiens niv. 70 ×1,2, puis l'équipe gagnante qui les défend           |
| Ralliements de guilde                                                                       | jusqu'à 6 armées / 9 Pokémon                                           |
| Cristaux de Raid                                                                            | voir Raids                                                             |
| Quêtes quotidiennes                                                                         | 3 par jour + coffre                                                    |
| Dans le Monde, le niveau compte à 25 % et l'Éveil à 50 % : l'espèce et les étoiles priment. |

---

## 1. Monnaies et ressources

| Ressource                                          | Rôle                                                     | Source principale                                     |
| -------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------- |
| **Pokédollars (₽)**                                | Monnaie principale                                       | Combats, cadeau quotidien, mines de la ville, pillage |
| **Baies**                                          | Ressource rare du Monde (constructions, Éveil, portails) | Champs de Baies, sites de baies, Raids cristaux       |
| **Balls** (Poké / Super / Hyper / Master)          | La vraie monnaie du gacha                                | Boutique (Poké, Super), récompenses (Hyper, Master)   |
| **Jetons d'Arène**                                 | Monnaie de l'Arène PvP (rerolls, marché)                 | Combats PvP                                           |
| **Objets de forme** (Méga-Gemmes, Plaques, Orbes…) | Formes alternatives                                      | Raids, Mine, marché de l'Arène                        |

**Valeur de référence des Balls** (utilisée dans le code pour chiffrer succès et récompenses) :
Poké 100 ₽ · Super 700 ₽ · Hyper ≈ 5 000 ₽ · Master ≈ 30 000 ₽.
**En prod : Poké Ball à 300 ₽** (réglage admin, voir §2.2).
**1 jeton d'Arène ≈ 800 ₽** (reroll : 10 jetons ↔ 8 000 ₽).

---

## 2. Économie de base

### 2.1 Départ et cadeau quotidien

| Clé                             | Valeur              |
| ------------------------------- | ------------------- |
| `STARTING.pokedollars`          | 500 ₽               |
| `STARTING.balls`                | 10 Poké Balls       |
| `DAILY.cooldownHours` _(admin)_ | 20 h (bornes 1–168) |
| `DAILY.pokedollars` _(admin)_   | 3 000 ₽ (max 10 M)  |
| `DAILY.balls` _(admin)_         | 3 Poké + 1 Super    |

**Invariant :** 500 ₽ + 1er cadeau 3 000 ₽ = 3 500 ₽ = **exactement 5 Super Balls**.

### 2.2 Boutique de Balls (`BALLS`, `GACHA`)

| Ball        | Prix (défaut code) | **Prix en prod**              | Achetable |
| ----------- | ------------------ | ----------------------------- | --------- |
| Poké Ball   | 100 ₽              | **300 ₽** (réglé par l'admin) | oui       |
| Super Ball  | 700 ₽              | 700 ₽                         | oui       |
| Hyper Ball  | —                  | non (récompenses uniquement)  |
| Master Ball | —                  | non (récompenses uniquement)  |

- Prix réglables par l'admin (`BALL_PRICE_LIMITS` : 1 – 10 000 000 ₽).
- ⚠️ **En prod la Poké Ball coûte 300 ₽** (×3 par rapport au code). Les commentaires et estimations du code
  (succès, paliers, « 3 000 ₽ = 30 Poké Balls », « 1 500 ₽ = 15 Poké Balls à la 1re Arène »…) sont calculés sur 100 ₽ :
  en prod, diviser par 3 le nombre de Poké Balls correspondant. Toujours raisonner avec le prix de prod.
- Conséquence à 300 ₽ : la **Super Ball est plus rentable que la Poké Ball** sur toutes les raretés au-dessus de Commun
  (coût moyen d'un Rare+ : Poké ≈ 3 300 ₽ contre Super ≈ 2 100 ₽ ; d'un Épique+ : Poké ≈ 25 000 ₽ contre Super ≈ 12 700 ₽).
  La Poké Ball achetée ne sert plus qu'à remplir le Pokédex en Communs. La pitié (80 tirages) coûte 24 000 ₽ en Poké Balls.
- **Remise de gros** : ≥ 10 Balls achetées d'un coup → prix × **0,9** (`bulkDiscountFrom`, `bulkPriceFactor`).
- Max **500 Balls par achat et par ouverture** (`maxPerOpen`, `maxPerBuy`), une seule requête, **pas de découpage en
  paquets côté client** (le serveur ne doit pas recevoir de rafales). « Max » = les Balls possédées, plafonné à 500.
  Une ouverture enregistre le Pokédex en une passe (`registerCaughtMany`) et l'animation ne charge l'artwork que d'un
  tirage à la fois.

### 2.3 Revente des doublons (`RELEASE_REWARD`)

Commun 10 ₽ · Peu commun 25 · Rare 80 · Épique 300 · Fabuleux 1 500 · Légendaire 3 000.

### 2.4 Paliers du Pokédex (`POKEDEX_MILESTONES`)

| %   | ₽       | Balls    |
| --- | ------- | -------- |
| 1   | 1 000   | 2 Super  |
| 5   | 3 000   | 1 Hyper  |
| 10  | 5 000   | 2 Hyper  |
| 25  | 15 000  | 5 Hyper  |
| 50  | 40 000  | 1 Master |
| 75  | 80 000  | 2 Master |
| 100 | 200 000 | 5 Master |

### 2.5 Parrainage (`REFERRAL`)

- Filleul (à la réclamation, ≤ 7 j après inscription) : 5 000 ₽ + 2 Super.
- Parrain (filleul validé = Kanto + Johto finis) : 20 000 ₽ + 500 Baies + 1 Hyper. Max 50 filleuls.
- Paliers : 3 → 3 Hyper · 10 → 50 000 ₽ + 2 000 Baies + 1 Master · 25 → 150 000 ₽ + 5 000 Baies + 2 Master.

### 2.6 Codes cadeaux (`GIFT_CODE`) et dons admin

**Aucune limite de montant** sur les codes et les dons aux joueurs (seulement ce que la base peut stocker). Ne pas en
remettre. Validité d'un code ≤ 365 j (ou sans fin) · 15 essais faux/h par joueur.

---

## 3. Gacha — taux d'obtention

### 3.1 Raretés par Ball (`BALLS[*].weights`, poids relatifs → %)

| Ball   | Commun | Peu commun | Rare   | Épique | Fabuleux | Légendaire |
| ------ | ------ | ---------- | ------ | ------ | -------- | ---------- |
| Poké   | 61 %   | 30 %       | 7,8 %  | 1,2 %  | 0 %      | 0 %        |
| Super  | 25 %   | 41 %       | 28,5 % | 5 %    | 0,35 %   | 0,15 %     |
| Hyper  | 0 %    | 0 %        | 78 %   | 18 %   | 2,4 %    | 1,6 %      |
| Master | 0 %    | 0 %        | 0 %    | 70 %   | 18 %     | 12 %       |

### 3.2 Règles du gacha (`GACHA`)

| Clé                             | Valeur                                                             |
| ------------------------------- | ------------------------------------------------------------------ |
| Shiny                           | **1 / 512** par tirage (aussi en hautes herbes et pour le starter) |
| Charme Chroma (Pokédex complet) | shiny × **3** → 1 / 171                                            |
| Pitié                           | Épique ou mieux **garanti après 80 tirages** sans                  |
| Secousses de Ball               | 1 (C, PC) · 2 (Rare) · 3 (Épique+)                                 |

### 3.3 Rareté d'une espèce (`RARITY_THRESHOLDS`, calculée sur son BST)

Légendaire / Fabuleux = flags officiels · Épique = lignées de starters ou BST ≥ 570 · Rare = BST 480–569 ·
Peu commun = 351–479 · Commun ≤ 350.
Les lignées de **fossiles ne sortent pas des Balls** (uniquement la Mine).

---

## 4. Progression d'un Pokémon

### 4.1 Niveaux et XP (`BATTLE`, `xpToNext`)

- Niveau d'obtention : **5** · niveau max : **100**.
- XP pour passer L → L+1 : `round(10 × L^1.5)` (ex. L10 : 316 · L50 : 3 536 · L99 : 9 850 ; total 1→100 ≈ 395 000).
- XP gagnée par **chaque** membre : `9 × somme des niveaux ennemis K.O.` × **1,5** contre dresseurs (Arènes, Tour)
  × **0,3** en cas de défaite.

### 4.2 Fusion (`FUSION`)

- **3 copies** pour +1 ★ · max **★6** (★6 = 243 copies d'une espèce).
- Bonus de stats : **+12 % par ★** au-dessus de 1 (additif) → ★6 = ×1,60.

### 4.3 Éveil (`AWAKENING`, `AWAKENING_TUNING_DEFAULT` — _admin_)

- Accès : **★6 + niveau 100** (`minStars`), 5 rangs max.
- Bonus : **×1,32 par rang, composé** (rang 5 ≈ ×4,0) — s'ajoute aux étoiles.
- Coût par rang (1→5) : XP 1 M / 2 M / 4 M / 7 M / 12 M · Baies 1 000 / 2 500 / 5 000 / 9 000 / 15 000.
- Badges requis (`AWAKENING_BADGES`) : R1 toutes les Arènes Hard · R2 Kanto+Johto Extrême · R3 Hoenn+Sinnoh ·
  R4 Unys+Kalos · R5 tout l'Extrême.
- Bornes admin : bonus/rang ≤ 1 · XP ≤ 1 Md · Baies ≤ 100 M.

### 4.4 Formule des stats ([game/stats.ts](packages/shared/src/game/stats.ts))

```
PV   = floor(2·base·L/100) + L + 10
Stat = floor(2·base·L/100) + 5
× (1 + 0,12·(★−1)) × 1,32^rangÉveil      puis × boost éventuel (ennemis)
```

---

## 5. Combat — multiplicateurs

### 5.1 Moteur (`BATTLE`, [battle/engine.ts](packages/shared/src/battle/engine.ts))

| Élément              | Valeur                                               |
| -------------------- | ---------------------------------------------------- |
| Équipe               | 3 Pokémon                                            |
| Coup critique        | chance **1/24**, dégâts **×1,5**                     |
| STAB                 | **×1,5**                                             |
| Efficacité des types | table officielle (×0 / ×0,5 / ×1 / ×2 / ×4)          |
| Brûlure              | dégâts physiques **×0,5**                            |
| Soleil               | Feu ×1,5 · Eau ×0,5                                  |
| Pluie                | Eau ×1,5 · Feu ×0,5                                  |
| Lutte                | puissance 25, recul 25 % PV max (jamais létal)       |
| Sécurité             | 300 actions max → le camp avec le plus de % PV gagne |

### 5.2 Talents du partenaire (`TALENT_BONUS`)

| Effet                                        | Valeur                                                                           |
| -------------------------------------------- | -------------------------------------------------------------------------------- |
| Brasier/Torrent/Engrais/Essaim               | +10 % permanent, +40 % sous 1/3 PV                                               |
| Boost d'un type                              | +15 %                                                                            |
| Stat d'équipe / malus ennemi / esquive       | ±10 %                                                                            |
| Chanceux (crit)                              | +8 pts · Sniper : +50 % dégâts critiques                                         |
| Précision                                    | +10 %                                                                            |
| Statut au contact                            | 30 %                                                                             |
| Isograisse (résistance)                      | −40 % · Filtre (super efficace) −25 % · Multiécaille (PV pleins) −40 %           |
| Technicien (puissance ≤ 60) / Mâchoire Forte | +40 %                                                                            |
| Adaptabilité                                 | +12 %                                                                            |
| Récompenses                                  | XP +20 % · ₽ +25 % · **Ramassage : 15 % de chance d'une Poké Ball** par victoire |
| Vampirisme / Régénération                    | 25 % des dégâts / 6 % PV max par tour                                            |
| Coup de grâce                                | +35 % sous 35 % PV                                                               |
| Entrée fracassante / Rage de survivant       | +30 % 1re attaque / +15 % par allié K.O. (max 2)                                 |
| Bouclier d'entrée / Épines / Dernier souffle | −40 % 1er coup / 25 % renvoyés / soin 30 % à 25 % PV                             |
| Échelle                                      | × (1 + 0,1·(★−1)) ; rareté : Fabuleux ×1,5, Légendaire ×2                        |

---

## 6. Arènes (PvE, [pve/gyms.ts](packages/shared/src/pve/gyms.ts)) — 112 combats, 3 difficultés

### 6.1 Normal (`GYM_CURVE`)

- Niveau ennemi : rampe 6 → 98 (puissance 0,68), dents de scie par région (±24 %), Ligue +2, Champion +2, cap 100.
- Étoiles ennemies : ★1 jusqu'à 30 % de la progression, puis jusqu'à **★4** (l'as : +1 ★).
- Boosts de stats : jusqu'à +10 % au milieu de la rampe (5 %→70 %), duo +5 %, fin de jeu ≤ ×1,06.
- Ajustement BST de l'équipe : niveau × (BST attendu / BST réel), borné 0,5–1,3.
- **Argent 1re victoire** : `(1 500 + 24 000 × t^1.6) × rôle` (rôle : Arène ×1, Conseil 4 ×1,25, Champion ×2,5).
- **Balls 1re victoire** : Kanto 3–5 Poké (+1 Super) · régions 2–3 : Super+Poké · régions 4+ : 2–4 Super (+1 Hyper) ·
  dernière Arène : 3 Super (+1 Hyper dès la 3e région) · Conseil 4 : 3+ Super (+1 Hyper dès la 3e région) ·
  **Champion : 4 Super + 1–3 Hyper + 1 Master**.
- **Revanches** : 2 / jour / dresseur, `4 ₽ × somme des niveaux ennemis`.

### 6.2 Hard (`HARD_GYM`) — après les 112 Arènes Normal

Niveau 92 → 100 · ★4 → ★6 · boost **×1,15 → ×1,70** · argent **×4**, Balls **×2**, revanches **×2**.

### 6.3 Extrême (`EXTREME_GYM`) — après tout le Hard

Niveau 100 fixe · ★6 · formes finales + Méga · puissance moyenne cible (index → puissance) :
0 → 2 950 · 8 → 3 100 · 25 → 3 550 · 51 → 4 100 · 77 → 4 800 · 111 → 6 200.
Argent **×8** avec plancher 50 000 ₽ (idx 0) → 90 000 (25) → 170 000 (51) · Balls **×3** · revanches **×3**.
Calibrage : une équipe ★6 avec le bon rang d'Éveil gagne **7 fois sur 10**.

---

## 7. Hautes herbes (`PVE_REWARDS`, [pve/content.ts](packages/shared/src/pve/content.ts))

- Argent : `round(4 × niveau^0.75)` → ~13 ₽ (L5), 51 (L30), 86 (L60), 107 (L80), 126 (L100).
- Mix de rareté selon la progression t (0→1) : Commun 80−72t · Peu commun 18+17t · Rare 2+43t · Épique 25t (si t > 0,1).
  Pas de Légendaires/Fabuleux sauvages.
- Mode auto (`PRESENCE_TUNING_DEFAULT`, _admin_) : « Toujours là ? » toutes les 90 min, 2 min pour répondre, 120 min max.

---

## 8. Tour de Combat ([pve/content.ts](packages/shared/src/pve/content.ts), `TOWER_TUNING_DEFAULT` — _admin_)

### 8.1 Ennemis par étage f

- Nombre : 1 (f < 5) · 2 (f < 15) · 3 ensuite. Boss tous les 10 étages (dernier = Légendaire/Fabuleux dès f ≥ 30).
- Niveau `min(100, 4 + 0,9·f)` · étoiles `min(6, 1 + f/30)` (+1 boss dès f ≥ 20).
- **Boost au-delà du Sommet (100)** : `+0,5 % par étage` (`TOWER_BEYOND_GROWTH`) × `1,01^(f−500)` dès f > 500 (`steepFrom/steepGrowth`).

### 8.2 Récompenses

- Argent : `100 + 25·f` jusqu'à 100, puis `× 3 × (1 + 0,0225·(f−100))`.

| Étage | ₽       | Niveau | ★   | Boost |
| ----- | ------- | ------ | --- | ----- |
| 10    | 350     | 13     | 1   | ×1    |
| 50    | 1 350   | 49     | 2   | ×1    |
| 100   | 2 600   | 94     | 4   | ×1    |
| 150   | 24 544  | 100    | 6   | ×1,25 |
| 200   | 49 725  | 100    | 6   | ×1,5  |
| 300   | 125 400 | 100    | 6   | ×2,0  |
| 500   | 378 000 | 100    | 6   | ×3,0  |
| 600   | 554 925 | 100    | 6   | ×9,47 |

- Balls : tous les 5 → 2 Super · tous les 10 → 1 Hyper · tous les 50 → 1 Master · **au-delà de 100 : 1 Master tous les 10**.
- Admin peut placer un joueur jusqu'à l'étage 999.

---

## 9. Arène PvP ([game/arena.ts](packages/shared/src/game/arena.ts), [game/arena-attacks.ts](packages/shared/src/game/arena-attacks.ts))

| Clé                  | Valeur                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| Équipe               | 3, **niveau 50 fixe**, sans étoiles ni Éveil, espèces distinctes, **1 Légendaire/Fabuleux max** |
| Talent du partenaire | force de base (×1, ignore ★ et rareté)                                                          |
| Attaques / jour      | 5 · combat > 15 min = défaite · 3 adversaires proposés · 40 tours max                           |
| Points               | victoire +20 · défense réussie +8 · défaite subie en défense −8 · score ≥ 0                     |
| Jetons               | victoire 3 · défaite 1 (rien si abandon)                                                        |
| Saison               | 7 jours, fin lundi 00:00 Europe/Paris (_admin_)                                                 |

**Ligues** (points de la semaine → perte d'une attaque ratée) :
Bronze 1 pt (−10) · Argent 100 (−15) · Or 250 (−20) · Maître 450 (−25).

**Rerolls d'attaques (`REROLL`)** — tirages C / B / A / S = **60 / 31 / 8 / 1 %** :

|                                                                     | Les deux | Garder C | Garder B | Garder A | Garder S |
| ------------------------------------------------------------------- | -------- | -------- | -------- | -------- | -------- |
| ₽                                                                   | 8 000    | 10 000   | 14 000   | 25 000   | 60 000   |
| Jetons                                                              | 10       | 13       | 18       | 32       | 75       |
| Tier d'une attaque de dégâts : ≤ 60 C · ≤ 80 B · ≤ 100 A · > 100 S. |

**Marché (`ARENA_SHOP_DEFAULT`, _admin_)** : 6 objets de forme / jour, 1 achat par objet/jour.
Prix selon le poids de drop : poids 1 = 150 jetons · 2 = 90 · 3 = 70 · 4 = 50.
**Récompenses de ligue** (`ARENA_REWARDS_DEFAULT`) : 0 par défaut, fixées par l'admin.

---

## 10. Raids et objets de forme

### 10.1 Raid quotidien (`RAID`, `RAID_TUNING_DEFAULT` — _admin_)

3 tentatives/jour · 4 joueurs · 10 tours · boss niv. 100 ★6 **×0,7** · barre 30 000 PV (échelle de score).
Seuils multipliés par l'échelle du boss (0,5 – 1,35).

| Palier      | % PV | ₽       | Balls              | **Drop objet de forme** | Points hebdo | Cristal (₽ / Baies) |
| ----------- | ---- | ------- | ------------------ | ----------------------- | ------------ | ------------------- |
| Égratignure | 0    | 1 000   | 1 Super            | 0 %                     | 2            | 3 000 / 150         |
| Impact      | 8    | 3 000   | 2 Super            | 0,2 %                   | 5            | 8 000 / 400         |
| Choc        | 19   | 8 000   | 1 Hyper            | 0,5 %                   | 10           | 20 000 / 1 000      |
| Fracas      | 33   | 20 000  | 2 Hyper            | 1,2 %                   | 20           | 45 000 / 2 200      |
| Cataclysme  | 50   | 50 000  | 4 Hyper + 1 Master | 3 %                     | 40           | 100 000 / 5 000     |
| Apocalypse  | 72   | 120 000 | 6 Hyper + 2 Master | 5 %                     | 70           | 200 000 / 10 000    |

Cristaux de Raid (Monde) : 3 par royaume, 180 min de vie, 1 toutes les 25 min, récompense × `(BST/520)²` borné 0,5–1,5,
**₽ et Baies uniquement, pas de drop**.

### 10.2 Raid Cauchemar (`NIGHTMARE_TUNING_DEFAULT` — _admin_)

3 tentatives/jour · boss Légendaire **×2,5** · Éveil conseillé 3.

| Palier    | % PV | ₽       | Balls    | Drop | Points |
| --------- | ---- | ------- | -------- | ---- | ------ |
| Frisson   | 0    | 10 000  | 2 Hyper  | 1 %  | 5      |
| Effroi    | 8    | 30 000  | 4 Hyper  | 2 %  | 12     |
| Terreur   | 16   | 60 000  | 1 Master | 4 %  | 25     |
| Épouvante | 26   | 120 000 | 2 Master | 7 %  | 45     |
| Hantise   | 38   | 220 000 | 3 Master | 10 % | 75     |
| Cauchemar | 52   | 400 000 | 5 Master | 15 % | 120    |

### 10.3 Quel objet tombe (poids relatifs, [config/forms.ts](packages/shared/src/config/forms.ts))

Poids **1** (le plus rare) : les 17 Plaques d'Arceus · **2** : Méga-Gemmes et Orbes Primo, Ultranécrozium Z ·
**3** : Orbe Vert, Vase Scellé, Pointeau ADN, Soléizer/Lunaléizer, Rênes, Rouleau, Masques d'Ogerpon, Catalogue Motisma,
Météorite · **4** (le plus commun) : Orbes Platine/Adamant/Perlé, Gracidée, Miroir Révélateur, Épée/Bouclier Rouillés.
Raid : tirage proportionnel au poids. **Mine** : proportionnel à `poids^1,5` (favorise encore plus les communs).

### 10.4 Mine (`MINING`, [game/mining.ts](packages/shared/src/game/mining.ts))

5 fouilles/jour · mur 140 (pioche −2, marteau −7) · couches 1/2/3 : 45/35/20 % ·
**fossile 45 %** · 3–4 minéraux · **objet de forme 10 %** par mur.
Minéraux (poids → valeur) : Écaille Cœur 30 → 4 000 ₽ · Tesson Rouge/Bleu 20 → 8 000 · Tesson Jaune/Vert 12 → 10 000 ·
Morceau d'Étoile 6 → 50 000.

---

## 11. Monde et ville (`WORLD`, `CITY`)

### 11.1 Accès et règles générales

- Ouverture : **112 badges** (toutes les Arènes Normal).
- Puissance dans le Monde : niveau ramené vers 50 avec poids **0,25** ; Éveil compté à **50 %**.
- Carte 160×160 · vitesse 0,3 case/s (≈ 9 min pour traverser) · `timeSpeed` = 1 (**ne jamais livrer ≠ 1**).
- Armée : 3 Pokémon · armées par niveau de Caserne (0→10) : 2, 3, 3, 4, 5, 5, 5, 5, 6, 6, 6 · garnison 3.
- Portail : 400 ₽ + 12 Baies par saut · Espionnage : 150 ₽, 60 s de recharge.
- Changement de royaume : 200 000 ₽ + 50 000 ₽/niv. de ville + 5 000 Baies · recharge 72 h · gratuit dans les 24 h ·
  bouclier 12 h à l'arrivée.
- Royaumes (`nodeMult` mine/baies/labo) : Émeraude 1/1/1 · Azur 0,8/1,35/0,9 · Basalte 1,4/0,8/0,9 · Ambre 0,9/0,7/1,5.

### 11.2 Combat et pillage

| Clé                                    | Valeur                                                                |
| -------------------------------------- | --------------------------------------------------------------------- |
| Pillage du portefeuille                | **20 %** au-dessus du montant protégé                                 |
| Pillage de la production non collectée | **40 %**                                                              |
| Protégé par niveau de ville            | 6 000 ₽ + 400 Baies                                                   |
| Protégé par niveau d'Entrepôt          | +8 000 ₽ + 550 Baies (+5 %/niv. de recherche Coffres)                 |
| Bouclier                               | 12 h (nouvelle ville) · 8 h (après défense perdue)                    |
| Milice (ville sans armée)              | stats ×1,15                                                           |
| Remparts                               | +6 %/niv. jusqu'à 5, puis +3 %/niv.                                   |
| Trophées                               | attaque gagnée 20 · défense 10 · bataille de terrain 8                |
| Points de K.O.                         | PvP ×1 · camp ×0,25 · boss ×0,5 — paliers 300 / 1 000 / 3 000 / 8 000 |

### 11.3 Récolte (sites) et camps

- Sites : 110 mines · 90 baies · 50 labos ; réapparition 30 min ; récolte 60 unités de charge/min.
- Stock par niveau 1–5 : mine 1 200→19 200 · baies 120→1 920 · labo 12→192 ; valeur ×(1 + 0,5·(niv−1)).
- Charge/ressource : mine 2 · baie 6 · labo 35. Charge d'un Pokémon : 40 + 2·niveau, +10 %/★, +10 %/niv. de Caserne.
- Labos niv. 3+ : 20 % de Super Balls.
- **Camps** : 130, niveaux 1–10, réapparition 15 min, niveau sauvage `4 + 7,5·(C−1)`, XP ×1,2, argent ×6,
  **Ball 35 %** (Super dès niv. 5, **Hyper 40 %** des drops dès niv. 9).
- **Fatigue des camps** : 6 combats sans malus, puis récompenses → ×0,1 sur 8 combats ; récupère 4 points/h.

### 11.4 Boss du Monde (`WORLD.bosses`)

Toutes les 2–5 h, 90 min · 1 Pokémon (BST ≥ 500) niv. 70 ★4 **×2,2** · PV = 12× l'équipe ·
**un joueur ≤ 30 % des PV** (≥ 4 joueurs nécessaires).
Participation : 15 000 ₽ + 2 000 Baies + 4 Super + 2 Hyper · Pool de kill (au prorata) : 200 000 ₽ + 20 000 Baies +
12 Super + 8 Hyper + 2 Master · boss non vaincu : 50 % de la participation.

### 11.5 Sanctuaires de guilde (`SANCTUARY`)

+4 % par sanctuaire (max 3 comptés) · tenu 24 h · protégé 1 h après prise · gardiens niv. 70 ×1,2.

---

## 12. Constructions — coûts et durées

### 12.1 Règles générales (`CITY`)

- Bâtisseurs simultanés par niveau de ville (1→10) : 1, 1, 2, 2, 3, 3, 4, 4, 4, 5.
- Niveau d'un bâtiment ≤ `2 × niveau de ville` (jusqu'à ville 5), puis table `lateMax`.
- **Aucune construction > 48 h** (`maxBuildSeconds`).
- Coût : `base × growth^(L−1)` (sauf tables fixes) · Durée : `base × growth^(L−1)`, plafonnée à 48 h.
- Aide de guilde : −10 % de la durée totale par aide (min 10 s).
- Recherche Chantiers : −2 %/niv. de durée.

### 12.2 Hôtel de ville (niveau de ville)

| Niveau | ₽         | Baies  | Durée   |
| ------ | --------- | ------ | ------- |
| 2      | 1 500     | 100    | 10 min  |
| 3      | 5 250     | 350    | 40 min  |
| 4      | 18 375    | 1 225  | 2 h 40  |
| 5      | 64 312    | 4 288  | 10 h 40 |
| 6      | 150 000   | 10 000 | 18 h    |
| 7      | 300 000   | 18 000 | 24 h    |
| 8      | 550 000   | 30 000 | 36 h    |
| 9      | 900 000   | 45 000 | 48 h    |
| 10     | 1 500 000 | 70 000 | 72 h ⚠️ |

⚠️ Le plafond `CITY.maxBuildSeconds` (48 h) ne s'applique **qu'aux bâtiments** (`buildingSeconds`) : l'hôtel de ville
(`cityUpgrade` dans [game/world.ts](packages/shared/src/game/world.ts)) n'est pas plafonné, d'où les 72 h du niveau 10.

### 12.3 Paramètres par bâtiment

| Bâtiment                                  | Coût base (₽ / Baies) | Croiss. coût | Durée base | Croiss. durée | Niv. max (ville ≤5 → ville 6…10) | Nombre par niv. de ville (1→10) |
| ----------------------------------------- | --------------------- | ------------ | ---------- | ------------- | -------------------------------- | ------------------------------- |
| Mine de ₽                                 | 150 / 0               | ×1,55        | 30 s       | ×1,7          | 8 → 9, 10, 11, 12, 14            | 2,2,3,3,4,4,5,5,5,6             |
| Champ de Baies                            | 120 / 0               | ×1,5         | 30 s       | ×1,7          | 8 → 9, 10, 11, 12, 14            | 2,2,3,3,4,4,5,5,5,6             |
| Labo du Prof                              | 800 / 60              | ×1,8         | 10 min     | ×2            | 6 → 6, 7, 8, 9, 10               | 0,1,1,1,2,2,2,3,3,3             |
| Pension                                   | 600 / 40              | ×1,7         | 5 min      | ×1,9          | 6 → 6, 7, 8, 9, 10               | 0,1,1,1,2,2,2,2,2,3             |
| Entrepôt                                  | 400 / 30              | ×1,7         | 2 min      | ×2            | 5 → 6, 7, 8, 9, 10               | 1,1,2,2,3,3,3,4,4,4             |
| Caserne                                   | 500 / 40              | ×1,9         | 3 min      | ×2            | 5 → 6, 7, 8, 9, 10               | 1                               |
| Tour de guet                              | 500 / 40              | ×1,8         | 4 min      | ×1,9          | 5 → 5                            | 0 puis 1                        |
| Remparts                                  | table fixe            | —            | 5 min      | ×2            | 5 → 6, 6, 7, 7, 8                | 0 puis 1                        |
| Académie / Marché / Dojo / Arène de ville | table `CIVIC_COSTS`   | —            | 1 h        | ×1,4          | 2 → 2, 4, 6, 8, 10               | dès ville 6 / 6 / 7 / 8         |
| Atelier de fossiles                       | table fixe            | —            | 4 h        | ×3            | 1 → 1, 2, 2, 3, 3                | dès ville 6                     |

### 12.4 Tables calculées (₽ / Baies / durée)

**Mine de Pokédollars** — 1 : 150 / 30 s · 2 : 232 / 51 s · 3 : 360 / 1 min 27 · 4 : 559 / 2 min 27 · 5 : 866 / 4 min 11 ·
6 : 1 342 / 7 min · 7 : 2 080 / 12 min · 8 : 3 224 / 20 min · 9 : 4 997 / 35 min · 10 : 7 746 / 59 min ·
11 : 12 006 / 1 h 40 · 12 : 18 610 / 2 h 51 · 13 : 28 845 / 4 h 51 · 14 : 44 710 / 8 h 15.

**Champ de Baies** — 1 : 120 / 30 s · 2 : 180 · 3 : 270 · 4 : 405 · 5 : 608 · 6 : 911 · 7 : 1 367 · 8 : 2 050 ·
9 : 3 075 · 10 : 4 613 · 11 : 6 920 · 12 : 10 380 · 13 : 15 570 · 14 : 23 354 (durées identiques à la Mine).

**Labo du Prof** — 1 : 800/60 · 10 min · 2 : 1 440/108 · 20 min · 3 : 2 592/194 · 40 min · 4 : 4 666/350 · 1 h 20 ·
5 : 8 398/630 · 2 h 40 · 6 : 15 117/1 134 · 5 h 20 · 7 : 27 210/2 041 · 10 h 40 · 8 : 48 978/3 673 · 21 h 20 ·
9 : 88 160/6 612 · 42 h 40 · 10 : 158 687/11 902 · 48 h (plafond).

**Pension** — 1 : 600/40 · 5 min · 2 : 1 020/68 · 9 min 30 · 3 : 1 734/116 · 18 min · 4 : 2 948/197 · 34 min ·
5 : 5 011/334 · 1 h 05 · 6 : 8 519/568 · 2 h 03 · 7 : 14 483/966 · 3 h 55 · 8 : 24 620/1 641 · 7 h 26 ·
9 : 41 855/2 790 · 14 h 09 · 10 : 71 153/4 744 · 26 h 53.

**Entrepôt** — 1 : 400/30 · 2 min · 2 : 680/51 · 4 min · 3 : 1 156/87 · 8 min · 4 : 1 965/147 · 16 min ·
5 : 3 341/251 · 32 min · 6 : 5 679/426 · 1 h 04 · 7 : 9 655/724 · 2 h 08 · 8 : 16 414/1 231 · 4 h 16 ·
9 : 27 903/2 093 · 8 h 32 · 10 : 47 435/3 558 · 17 h 04.

**Caserne** — 1 : 500/40 · 3 min · 2 : 950/76 · 6 min · 3 : 1 805/144 · 12 min · 4 : 3 429/274 · 24 min ·
5 : 6 516/521 · 48 min · 6 : 12 380/990 · 1 h 36 · 7 : 23 523/1 882 · 3 h 12 · 8 : 44 694/3 575 · 6 h 24 ·
9 : 84 918/6 793 · 12 h 48 · 10 : 161 344/12 908 · 25 h 36.

**Tour de guet** — 1 : 500/40 · 4 min · 2 : 900/72 · 7 min 36 · 3 : 1 620/130 · 14 min · 4 : 2 916/233 · 27 min ·
5 : 5 249/420 · 52 min. Infos : niv. 1 arrivée d'une attaque · niv. 2 alerte d'espionnage · niv. 3 qui · niv. 5 quelle équipe.

**Remparts** — 1 : 2 000/100 · 5 min · 2 : 5 000/250 · 10 min · 3 : 10 000/600 · 20 min · 4 : 25 000/1 500 · 40 min ·
5 : 60 000/3 500 · 1 h 20 · 6 : 150 000/8 000 · 2 h 40 · 7 : 350 000/20 000 · 5 h 20 · 8 : 800 000/50 000 · 10 h 40.

**Académie / Marché / Dojo / Arène de ville** — 1 : 50 000/3 000 · 1 h · 2 : 80 000/5 000 · 1 h 24 ·
3 : 120 000/7 500 · 1 h 57 · 4 : 180 000/11 000 · 2 h 44 · 5 : 250 000/15 000 · 3 h 50 · 6 : 350 000/20 000 · 5 h 22 ·
7 : 480 000/28 000 · 7 h 31 · 8 : 650 000/36 000 · 10 h 32 · 9 : 850 000/45 000 · 14 h 45 · 10 : 1 100 000/60 000 · 20 h 39.

**Atelier de fossiles** — 1 : 100 000/6 000 · 4 h · 2 : 400 000/20 000 · 12 h · 3 : 1 000 000/50 000 · 36 h.

### 12.5 Production par heure (`output`, capacité avant plein)

Croissance `growth` jusqu'au `maxLevel` de base, puis `lateGrowth` (plus faible) au-delà.

| Niv. | Mine (₽/h) | Baies/h | Labo (Balls/h) | Pension (XP/h/Pokémon) |
| ---- | ---------- | ------- | -------------- | ---------------------- |
| 1    | 200        | 180     | 1              | 400                    |
| 2    | 260        | 243     | 1,3            | 520                    |
| 3    | 338        | 328     | 1,7            | 676                    |
| 4    | 439        | 443     | 2,2            | 879                    |
| 5    | 571        | 598     | 2,9            | 1 142                  |
| 6    | 743        | 807     | 3,7            | 1 485                  |
| 7    | 965        | 1 090   | 4,1            | 1 634                  |
| 8    | 1 255      | 1 471   | 4,5            | 1 797                  |
| 9    | 1 381      | 1 795   | 4,9            | 1 977                  |
| 10   | 1 519      | 2 189   | 5,4            | 2 174                  |
| 11   | 1 670      | 2 671   | —              | —                      |
| 12   | 1 837      | 3 259   | —              | —                      |
| 13   | 2 021      | 3 976   | —              | —                      |
| 14   | 2 223      | 4 850   | —              | —                      |

Capacité : Mine/Baies/Labo **8 h** de production · Pension **12 h**. Places en Pension (niv. 1→10) : 1,1,2,2,3,3,3,4,4,5.
Croissance (`growth` → `lateGrowth`) : Mine 1,3 → 1,1 · Baies 1,35 → 1,22 · Labo 1,3 → 1,1 · Pension 1,3 → 1,1.
Labo : 20 % de Super Balls dès le niveau 3.

### 12.6 Recherches de l'Académie (`RESEARCH`) — une à la fois, ≤ niveau de l'Académie

| Niv. | ₽       | Baies  | Durée |
| ---- | ------- | ------ | ----- |
| 1    | 20 000  | 1 500  | 1 h   |
| 2    | 35 000  | 2 500  | 2 h   |
| 3    | 60 000  | 4 000  | 4 h   |
| 4    | 90 000  | 6 000  | 6 h   |
| 5    | 130 000 | 8 500  | 8 h   |
| 6    | 180 000 | 12 000 | 12 h  |
| 7    | 250 000 | 16 000 | 18 h  |
| 8    | 350 000 | 22 000 | 24 h  |
| 9    | 500 000 | 30 000 | 36 h  |
| 10   | 700 000 | 40 000 | 48 h  |

Effet par niveau : Récolte +3 % · Logistique +2 % · Marche +2 % · Industrie +2 % · Chantiers −2 % durée ·
Coffres +5 % protégé · Chasse +3 % (₽ et XP des camps).

### 12.7 Bâtiments civiques

- **Marché** (`MARKET`) : Baie = 10 ₽, taxe 30 % − 2 %/niv. ; 30 000 Baies échangeables/jour/niveau.
- **Dojo** (`DOJO`) : +2 %/niv. aux stats d'un type en attaque (hors boss/ralliements) ; changement de type toutes les 12 h.
- **Arène de ville** (`ARENA`) : 3 défenseurs permanents, +1,5 %/niv. de stats.

### 12.8 Guilde (`GUILD`)

Création 5 000 ₽ · membres max par niveau de Maison (1→5) : 20, 30, 40, 50, 60.
Amélioration : 30 000 ₽/300 Baies → 75 000/750 → 160 000/1 600 → 300 000/3 000.
Bonus sur la récolte : 0 / 4 / 8 / 12 / 16 % · aides max par chantier : 3–7 (≤ 50 % des membres) ·
dons : 2 000 ₽ + 100 Baies / 24 h. Ralliements : 5 min de rassemblement, 6 armées, 9 Pokémon max.

### 12.9 Quêtes quotidiennes du Monde (`WORLD_QUESTS`)

3 quêtes/jour : 2 000 ₽ + 150 Baies chacune · coffre (les 3 faites) 5 000 ₽ + 400 Baies + 3 Super.
**₽ et Baies × niveau de ville.**

---

## 13. Classement hebdomadaire (`WEEKLY`) — reset lundi 00:00 Europe/Paris

- Tirages : C 1 · PC 2 · R 5 · É 20 · F 60 · L 100 · shiny 200 · nouvelle espèce 10.
- Fusion (★2→★6) : 3 / 15 / 75 / 150 / 300 · Éveil (R1→R5) : 100 / 200 / 350 / 550 / 800.
- Victoires : herbes 2 · Arène 40 · Tour 25.
- Monde : récolte 6 + 4×niv. site · camp 15 + 5×niv. · ville gagnée 60 · défendue 30 · terrain 25.
- **Plafonds** : tirages 25 000 · herbes 25 000 · récolte+camps 3 000 / semaine.
- Récompenses : 1er 5 Master + 3 Hyper + 50 000 ₽ · 2e–3e 1 Master + 2 Hyper · 4e 2 Hyper · 5e 1 Hyper ·
  participation 3 Super.

## 14. Succès (`ACHIEVEMENT_REWARDS`)

Récompense **proportionnelle à l'effort réel** chiffré en ₽ de Balls ou en heures de jeu, compressée en haut :
facile = 1 type de récompense · moyen = 2 · difficile = 3 (titre + ₽ + Balls).
Repères : Pokédex complet 300 000 ₽ + 6 Master + 24 Hyper · Tour 700 : 1,5 M ₽ + 12 Master + 20 Hyper ·
Extrême complet 1 M ₽ + 10 Master · équipe Éveil 5 : 2 M ₽ + 10 Master.

---

## 15. Invariants à préserver (checklist avant tout changement)

- [ ] **Départ** : `STARTING.pokedollars + DAILY.pokedollars` = 5 × prix de la Super Ball.
- [ ] **Hyper et Master ne sont jamais vendues** : elles restent des récompenses (`price: null`).
- [ ] **Prix de prod** : chiffrer tout changement avec la Poké Ball à **300 ₽** (prod), pas 100 ₽ (défaut du code).
- [ ] **Pitié** : un Épique+ garanti avant que le joueur n'ait dépensé l'équivalent d'environ 80 Poké Balls.
- [ ] **Hiérarchie des Balls** : chaque Ball supérieure a une espérance de rareté strictement meilleure.
- [ ] **Tour vs Arènes** : l'étage 300 paie ≈ la 1re victoire des dernières Arènes Hard (~125 000 ₽).
- [ ] **Normal < Hard < Extrême** : multiplicateurs ₽ 1 / 4 / 8 et Balls 1 / 2 / 3, revanches 1 / 2 / 3.
- [ ] **Extrême gagnable** : avec le rang d'Éveil de la section (pas celui débloqué par le combat lui-même), ~70 % de victoires.
- [ ] **Raid** : le palier max (72 %) reste atteignable avec l'échelle max : 72 × 1,35 ≤ 97 %.
- [ ] **Boss du Monde** : `maxShare` ≤ 0,3 → toujours plusieurs joueurs nécessaires.
- [ ] **Production tardive** : `lateGrowth` < `growth` (les villes tardives ne doivent pas « imprimer » de l'argent).
- [ ] **Durées** : aucun bâtiment > 48 h (vérifié par `buildings.test.ts`) ; recherche niveau 10 = 48 h ;
      seul l'hôtel de ville niveau 10 dépasse (72 h).
- [ ] **Pillage** : il reste toujours une part protégée (ville + Entrepôts + Coffres) ; collecter à temps = la défense.
- [ ] **Farm plafonné** : herbes, tirages, récolte et camps ont un plafond hebdo et/ou la fatigue ; le PvP n'est pas plafonné.
- [ ] **Arène PvP équitable** : niveau 50, sans ★ ni Éveil, talent à force de base, 1 Légendaire max.
- [ ] **Jeton ≈ 800 ₽** : les prix en jetons (`REROLL.tokens`, marché) restent cohérents avec les prix en ₽.
- [ ] **Monde** : le niveau compte à 25 %, l'Éveil à 50 % ; `WORLD.timeSpeed` = 1 en prod.
- [ ] **Succès** : la récompense suit l'effort estimé (commentaire `(≈ valeur)` à mettre à jour).

## 16. Comment proposer un changement d'équilibrage

1. Identifier la constante (§0–14) et vérifier si elle est **réglable par l'admin** : si oui, proposer d'abord le
   réglage en direct plutôt qu'une release.
2. Chiffrer l'impact : coût en ₽ de Balls, heures de jeu, effet sur les invariants du §15.
3. Modifier **uniquement** `balance.ts` (ou la constante dédiée), mettre à jour les commentaires de calcul à côté.
4. `pnpm test` + `pnpm typecheck`.
5. Ajouter l'entrée de patch notes et mettre à jour **ce fichier**.
