export type PatchNoteKind = 'new' | 'improved' | 'fix' | 'balance';

export interface PatchNote {
  /** Unique, in order (the date of the release is a good id): the player sees the notes newer than the last one they read */
  id: string;
  /** Shown as is (« 22 novembre 2026 ») */
  date: string;
  title: string;
  items: { kind: PatchNoteKind; text: string }[];
}

/**
 * The patch notes shown to players (a pop-up once per release, and the « Nouveautés » history).
 * To announce a release: add an entry at the TOP of the list, then deploy.
 */
export const PATCH_NOTES: PatchNote[] = [
  {
    id: '2026-12-11a',
    date: '11 décembre 2026',
    title: 'Classements, chat et un titre de légende',
    items: [
      {
        kind: 'fix',
        text: 'Certains dresseurs ne bougeaient plus dans les classements (Tour de Combat, Puissance…) malgré leurs progrès. C’est réparé : chaque étage gravi compte de nouveau tout de suite !',
      },
      {
        kind: 'improved',
        text: 'Le titre « Maître du Pokédex » se refait une beauté : pages qui se déploient, anneau des 18 types et reflets holographiques. Il est dur à décrocher, il le mérite !',
      },
      {
        kind: 'improved',
        text: 'Le chat est bien plus fluide, même avec plein de titres animés à l’écran.',
      },
    ],
  },
  {
    id: '2026-12-05c',
    date: '5 décembre 2026',
    title: 'Des Balls par centaines',
    items: [
      {
        kind: 'new',
        text: 'Fini les clics à répétition : ouvre ou achète jusqu’à 500 Balls d’un coup ! Le bouton « Max » prend directement toutes tes Balls (jusqu’à 500).',
      },
      {
        kind: 'improved',
        text: 'Après une grosse ouverture, tes Pokémon sont rangés : les doublons sont regroupés (×2, ×3…) et tes plus belles prises s’affichent en premier.',
      },
      {
        kind: 'improved',
        text: 'Les ouvertures démarrent plus vite, même quand tu ouvres des centaines de Balls.',
      },
      {
        kind: 'improved',
        text: 'Arène PvP : chaque attaque montre maintenant si elle est physique ou spéciale, sur ta carte comme pendant la relance. Pratique pour savoir quelle stat compte !',
      },
      {
        kind: 'fix',
        text: 'Classement du Pokédex : à égalité, c’est maintenant le premier à avoir atteint son total qui passe devant. Fini l’ordre alphabétique !',
      },
    ],
  },
  {
    id: '2026-12-05b',
    date: '5 décembre 2026',
    title: 'Titres de la Tour, plus de Baies',
    items: [
      {
        kind: 'balance',
        text: 'Mine : cinq fois plus d’objets de forme dans les murs (environ un tous les deux jours). Les plus courants (Orbes, Masques, Catalogue…) sortent bien plus souvent, les plus puissants (Plaques) restent rares.',
      },
      {
        kind: 'new',
        text: 'Motisma : ses 5 formes (Chaleur, Lavage, Froid, Hélice, Tonte) arrivent avec le Catalogue Motisma, à trouver au Raid ou au marché de l’Arène.',
      },
      {
        kind: 'new',
        text: 'Tour de Combat : nouveaux titres animés aux étages 150, 400, 500, 600 et 700, avec de grosses récompenses.',
      },
      {
        kind: 'balance',
        text: 'Champ de Baies : la production grimpe bien plus vite avec le niveau (plus de deux fois plus au niveau 8, quatre fois plus au niveau 14).',
      },
      {
        kind: 'balance',
        text: 'Marché : tu peux échanger 30 000 Baies par jour et par niveau du Marché (au lieu de 1 000).',
      },
      {
        kind: 'balance',
        text: 'Académie, Marché, Dojo et Arène de ville : les derniers niveaux se construisent bien plus vite (environ 21 h pour le niveau 10, au lieu de 48 h).',
      },
      {
        kind: 'new',
        text: 'Animations des Balls : nouveau choix « Seulement les shiny », pour ne voir s’ouvrir que les Balls qui en contiennent un.',
      },
    ],
  },
  {
    id: '2026-12-05',
    date: '5 décembre 2026',
    title: 'Correctif du Raid Cauchemar',
    items: [
      {
        kind: 'fix',
        text: 'Raid Cauchemar : une même équipe n’apparaît plus plusieurs fois au classement du jour, seul son meilleur score compte.',
      },
    ],
  },
  {
    id: '2026-12-04d',
    date: '4 décembre 2026',
    title: 'Arène PvP : le marché',
    items: [
      {
        kind: 'new',
        text: 'Arène PvP : un marché où dépenser tes jetons d’arène. Chaque jour, un nouvel étal d’objets de forme (Méga-Gemmes, Plaques, Orbes…), qu’on ne trouvait jusqu’ici qu’au Raid. Les plus rares coûtent plus cher.',
      },
      {
        kind: 'new',
        text: 'Arène PvP : la page a maintenant deux onglets, Combats et Marché. Le marchand y attend tes jetons, avec le temps restant avant le prochain étal.',
      },
      {
        kind: 'new',
        text: 'Arène PvP : les récompenses de fin de saison peuvent aussi donner des jetons d’arène.',
      },
    ],
  },
  {
    id: '2026-12-04c',
    date: '4 décembre 2026',
    title: 'Raid Cauchemar',
    items: [
      {
        kind: 'new',
        text: 'Raid Cauchemar : un nouvel onglet sur la page Raid. Chaque jour, un Légendaire déchaîné, bien plus solide que le Raid du jour, attend les équipes éveillées (éveil 3 ou plus conseillé). 3 tentatives par jour, à part de celles du Raid du jour, avec ses propres paliers, récompenses (Master Balls, objets rares plus fréquents) et classement.',
      },
      {
        kind: 'new',
        text: 'Raid Cauchemar : sans tentative restante, tu peux venir en soutien, comme au Raid du jour.',
      },
    ],
  },
  {
    id: '2026-12-04b',
    date: '4 décembre 2026',
    title: 'La Tour se durcit après l’étage 500',
    items: [
      {
        kind: 'balance',
        text: 'Tour de Combat : à partir de l’étage 500, les adversaires se renforcent beaucoup plus vite à chaque étage. Les équipes éveillées au maximum vont enfin trouver un mur.',
      },
      {
        kind: 'improved',
        text: 'Mobile : tes Baies s’affichent en haut de l’écran, à côté des Pokédollars.',
      },
    ],
  },
  {
    id: '2026-12-04a',
    date: '4 décembre 2026',
    title: 'Raid : venir en soutien',
    items: [
      {
        kind: 'new',
        text: 'Raid : sans tentative restante, tu peux encore rejoindre (ou créer) un groupe en soutien. Ton Pokémon combat pour aider les autres, sans récompense ni classement pour toi et sans utiliser de tentative. Il faut au moins un joueur qui a encore une tentative pour lancer.',
      },
    ],
  },
  {
    id: '2026-12-01c',
    date: '1 décembre 2026',
    title: 'Arène PvP',
    items: [
      {
        kind: 'new',
        text: 'Le Professeur Chen te présente l’Arène PvP dès que tu as toutes les arènes. Arène PvP (ouverte après toutes les arènes normales, comme le Monde) : tes Pokémon combattent ceux des autres joueurs, en 3 contre 3, tous au niveau 50, sans étoiles ni éveil. En attaque, tu joues chaque tour (attaque et cible de chaque Pokémon) ; la défense est jouée par l’ordinateur. La place compte : sur les côtés, un Pokémon n’atteint que l’adversaire d’en face et celui du milieu. Chacun compose une équipe d’attaque et une équipe de défense de 3 Pokémon (un Légendaire ou Fabuleux au maximum par équipe), un partenaire dont le talent compte à sa puissance de base, et 2 attaques par Pokémon, parmi celles que son espèce apprend dans les jeux, classées C, B, A ou S. Au départ ils n’ont que des attaques modestes (B et C) : tu peux les relancer contre des Pokédollars, en gardant l’une des deux si tu veux. 5 attaques par jour ; Selon tes points de la saison (une semaine) tu montes en ligue (Bronze, Argent, Or, Maître) : la ligue où tu finis la saison te donne son titre pendant la saison suivante, et le 1er devient « Champion de l’Arène ». Les succès de l’arène ont leur onglet PvP ; plus ton rang est haut, plus son titre s’anime, et chaque rang peut rapporter une récompense de fin de saison. Enfin, chaque combat joué jusqu’au bout rapporte des jetons qui paient des rerolls.',
      },
      {
        kind: 'improved',
        text: 'Titres des modes Hard et Extrême refaits : chaque région a ses couleurs, son emblème et ses propres ornements, avec le crâne de son mode au-dessus ; les Extrême ont en plus un cadre de lumière.',
      },
    ],
  },
  {
    id: '2026-12-01b',
    date: '1 décembre 2026',
    title: 'Raid : bouton « Prêt »',
    items: [
      {
        kind: 'improved',
        text: 'Raid : chaque membre du salon doit appuyer sur « Je suis prêt » avant que le chef puisse lancer le combat. Plus personne n’est embarqué sans l’avoir voulu.',
      },
    ],
  },
  {
    id: '2026-12-01a',
    date: '1 décembre 2026',
    title: 'Collection : recherche',
    items: [
      {
        kind: 'improved',
        text: 'Collection : chercher un Pokémon montre aussi ses évolutions et pré-évolutions (« Reptincel » trouve Salamèche et Dracaufeu), et le plus proche de ce que tu tapes en premier.',
      },
    ],
  },
  {
    id: '2026-11-29c',
    date: '29 novembre 2026',
    title: 'Collection : filtres',
    items: [
      {
        kind: 'new',
        text: 'Collection : une case « Évolutions en attente » montre les Pokémon qui n’attendent que ton choix pour évoluer.',
      },
      {
        kind: 'improved',
        text: 'Collection : le filtre par type est celui du Pokédex ; avec deux types, tu trouves les Pokémon qui ont les deux.',
      },
    ],
  },
  {
    id: '2026-11-29a',
    date: '29 novembre 2026',
    title: 'Sanctuaires à bonne distance',
    items: [
      {
        kind: 'fix',
        text: 'Monde : les sanctuaires de guilde ne sont plus collés aux villes. Ceux qui étaient trop près ont été déplacés ; la guilde qui en tenait un le garde.',
      },
    ],
  },
  {
    id: '2026-11-27a',
    date: '27 novembre 2026',
    title: 'Hôtel de ville jusqu’au niveau 10',
    items: [
      {
        kind: 'new',
        text: 'Hautes herbes : pendant l’auto, tu peux masquer la fenêtre de combat. Les combats continuent au même rythme et tu peux consulter ta Collection, le Pokédex, ton Sac, les Classements et la Guilde. L’équipe et le partenaire ne changent pas tant que l’auto tourne.',
      },
      {
        kind: 'new',
        text: 'Monde : l’hôtel de ville monte maintenant jusqu’au niveau 10, avec plus de mines, de champs, de labos, de pensions et d’entrepôts, jusqu’à 5 ouvriers et une 6ᵉ armée (Caserne niveau 8).',
      },
      {
        kind: 'new',
        text: 'Monde : à partir de l’hôtel de ville niveau 6, les bâtiments gagnent de nouveaux niveaux. Aucun chantier de bâtiment ne dure plus de 48 h.',
      },
      {
        kind: 'new',
        text: 'Monde : l’Académie (à partir de l’hôtel de ville niveau 6) permet d’étudier 7 recherches sur 10 niveaux : récolte, charge et vitesse des armées, production, durée des travaux, ressources à l’abri et récompenses des camps.',
      },
      {
        kind: 'new',
        text: 'Monde : 3 quêtes du jour (récoltes, camps, K.O., collecte, aide de guilde), payées dès qu’elles sont faites, avec un coffre bonus quand les 3 sont terminées.',
      },
      {
        kind: 'new',
        text: 'Monde : 4 nouveaux bâtiments. Marché (échanger Pokédollars et Baies), Dojo (renforce un type quand tu attaques), Atelier de fossiles (fouilles en plus à la Mine) et Arène de ville (des Pokémon qui défendent toujours ta ville).',
      },
      {
        kind: 'improved',
        text: 'Monde : la milice qui défend les villes sans armée est un peu plus forte.',
      },
      {
        kind: 'new',
        text: 'Monde : des sanctuaires de guilde sur la carte. Bats leurs gardiens pour les tenir 24 h : chacun ajoute +4 % à tout ce que les membres de ta guilde collectent dans le Monde (3 au maximum).',
      },
      {
        kind: 'fix',
        text: 'Monde : une ville ne peut plus être posée sur un boss ou un cristal de Raid, et les cristaux apparaissent plus loin des murailles.',
      },
      {
        kind: 'improved',
        text: 'Monde : les bâtiments ne mordent plus sur les murailles (un chemin de ronde les sépare, et les murs de devant sont plus bas).',
      },
      {
        kind: 'improved',
        text: 'Monde : les Remparts ne sont plus un bâtiment dans la ville. Ce sont tes murs : touche-les pour les améliorer, et ils changent de matière à chaque niveau (bois, pierre, brique, fer, or, cristal…), visible par tous.',
      },
      {
        kind: 'improved',
        text: 'Monde : les Remparts coûtent nettement plus cher à améliorer.',
      },
    ],
  },
  {
    id: '2026-11-26c',
    date: '26 novembre 2026',
    title: 'Recherche de partenaire et stats de la Collection',
    items: [
      {
        kind: 'balance',
        text: 'Les Pokémon dont l’Attaque et l’Atq. Spé. sont presque égales (Cancrelove, Mew, Rayquaza…) ont maintenant une attaque physique et une attaque spéciale.',
      },
      {
        kind: 'improved',
        text: 'Choix du partenaire : la recherche trouve aussi un talent ou un effet (« Intimidation », « vitesse », « Pokédollars »…), et chaque carte affiche le nom du talent, aussi sur mobile.',
      },
      {
        kind: 'improved',
        text: 'Collection : la fiche affiche les vraies stats de ton Pokémon (étoiles, niveau, éveil), avec la stat de base à côté, et un bouton pour revoir les stats de base comme au Pokédex. La valeur triée ou filtrée est écrite sur les cartes.',
      },
    ],
  },
  {
    id: '2026-11-26b',
    date: '26 novembre 2026',
    title: 'Des objets rares à la Mine et classement du Raid',
    items: [
      {
        kind: 'balance',
        text: 'Talents « dégâts par équipier K.O. » (Boost Chimère, Impassible, Acharné…) renforcés en partenaire, ainsi que la statistique qui les accompagne : +40 % pour les Pokémon rares, doublés pour les épiques.',
      },
      {
        kind: 'improved',
        text: 'Raid : le classement du jour montre maintenant le Pokémon utilisé par chaque joueur (pour les combats lancés à partir de cette mise à jour).',
      },
      {
        kind: 'new',
        text: 'Mine : les objets de forme (Méga-Gemmes, Plaques, Orbes) peuvent maintenant être déterrés. C’est rare : environ une paroi sur cinquante en cache un.',
      },
      {
        kind: 'improved',
        text: 'Choix du partenaire : survole un Pokémon avec la souris pour voir son talent, à son nombre d’étoiles.',
      },
    ],
  },
  {
    id: '2026-11-26a',
    date: '26 novembre 2026',
    title: 'Groupes de Raid ouverts et combat auto',
    items: [
      {
        kind: 'balance',
        text: 'Mine : les minerais rapportent beaucoup plus (Écaille Cœur 4 000 ₽, Tessons 8 000 à 10 000 ₽, Morceau d’Étoile 50 000 ₽).',
      },
      {
        kind: 'fix',
        text: 'Petits écrans : la fenêtre de choix de l’équipe (et du partenaire ou du Raid) est plus compacte, pour que la liste des Pokémon reste visible et le bouton « Valider » accessible.',
      },
      {
        kind: 'improved',
        text: 'Raid : une pastille sur l’icône du menu indique le nombre de groupes du Raid du jour qui ont encore une place.',
      },
      {
        kind: 'improved',
        text: 'Combat automatique : la question « Toujours là ? » arrive maintenant au bout d’1 h 30 (au lieu de 30 minutes). Une session reste limitée à 2 heures.',
      },
    ],
  },
  {
    id: '2026-11-25b',
    date: '25 novembre 2026',
    title: 'L’Éveil, historique du chat et filtre Shiny',
    items: [
      {
        kind: 'balance',
        text: 'Mine : les minerais sont revendus 10 fois plus cher (Écaille Cœur 600 ₽, Tessons 1 000 à 1 600 ₽, Morceau d’Étoile 4 000 ₽). Avec les 5 fouilles par jour, une journée de Mine peut rapporter jusqu’à environ 20 000 ₽ si tous les minerais sont trouvés.',
      },
      {
        kind: 'balance',
        text: 'Talent Mauvais Rêve (Darkrai et Méga-Darkrai) affaibli : l’équipe récupère 15 % des dégâts infligés à 1 ★, +3 points par étoile, jusqu’à 30 % à 6 ★.',
      },
      {
        kind: 'balance',
        text: 'Classement hebdomadaire : une fusion rapporte maintenant plus de points selon les étoiles qu’elle donne (+3 vers 2 ★, +15 vers 3 ★, +75 vers 4 ★, +150 vers 5 ★, +300 vers 6 ★), et le plafond de points des Hautes herbes passe de 2 000 à 25 000 par semaine.',
      },
      {
        kind: 'new',
        text: '18 nouveaux succès avec leur titre et leur ornement : « Éveil » (du rang 1 au rang 5, puis 3 Pokémon éveillés et 9 au rang 5) et le mode Extrême (première Arène, la Ligue de chaque région, puis tout le mode : « Maître de l’Extrême »).',
      },
      {
        kind: 'new',
        text: 'Puissance des adversaires : les Arènes, la Tour et les Raids affichent la puissance moyenne des adversaires (l’éclair), pour te donner un repère avant de combattre. Compare-la à la puissance de tes Pokémon : les types, les talents et l’ordre du combat comptent aussi.',
      },
      {
        kind: 'new',
        text: 'Cadeau du Professeur : la page Balls affiche maintenant ce que le cadeau quotidien donne (Pokédollars et Balls), et le délai avant le suivant suit toujours la valeur réglée par l’équipe.',
      },
      {
        kind: 'new',
        text: 'Mode Extrême : quand tu as battu Alisma en mode Hard, les 112 combats d’Arènes reviennent une troisième fois, avec des ennemis niveau 100 et 6 ★, complètement évolués (en Méga-Évolution quand leur espèce en a une), de plus en plus puissants jusqu’à la Ligue de Paldea. Les premiers combats se battent avec des Pokémon 6 ★ ; ensuite, il faut s’éveiller. Onglet « Extrême » dans les Arènes, avec ses propres badges (visibles dans ton profil) et des récompenses plus grosses que le Hard : de 50 000 ₽ pour le premier combat à plus de 500 000 ₽ pour le dernier, avec ×3 de Balls.',
      },
      {
        kind: 'balance',
        text: 'Éveil : en plus de la jauge et des Baies, chaque rang demande des badges. Rang 1 : battre Alisma, la dernière dresseuse de Paldea, en mode Hard. Rang 2 : finir Kanto et Johto en mode Extrême. Rang 3 : Hoenn et Sinnoh en Extrême. Rang 4 : Unys et Kalos en Extrême. Rang 5 : battre Alisma en mode Extrême. La condition est indiquée sous la jauge dans la fiche du Pokémon.',
      },
      {
        kind: 'new',
        text: 'Éveil : un Pokémon à 6 ★ et niveau 100 ne perd plus son XP, elle remplit une jauge. Quand la jauge est pleine, tu peux l’éveiller contre des Baies : chaque rang (jusqu’à 5) multiplie toutes ses stats par 1,32, et les rangs se cumulent : ×4 au rang 5, de quoi tenir tête aux ennemis de l’étage 200 de la Tour. Ça se passe dans la fiche du Pokémon, dans ta Collection. Seuls les Pokémon à 6 ★ peuvent s’éveiller. Dans le Monde (combats contre les joueurs, camps, boss, classement), l’éveil ne compte que pour moitié, pour que les armées éveillées n’écrasent pas les autres.',
      },
      {
        kind: 'fix',
        text: 'Chat : tes anciens messages ne disparaissent plus (les annonces les repoussaient hors de la liste). Un bouton « Voir les messages précédents » remonte aussi loin que tu veux, et les anciens messages affichent leur date.',
      },
      {
        kind: 'new',
        text: 'Collection : un filtre « ✦ Shiny » ne garde que les Pokémon chromatiques.',
      },
      {
        kind: 'fix',
        text: 'Collection : la puissance d’un groupe de Pokémon identiques suit maintenant son meilleur exemplaire, pour qu’un Pokémon niveau 100 ne soit plus classé comme son double de niveau 5.',
      },
      {
        kind: 'improved',
        text: 'Mobile : meilleure lisibilité (connexion, Monde, classement avec titres, notifications, combat) et le champ du chat n’est plus caché par la barre du bas.',
      },
      {
        kind: 'new',
        text: 'Classement Hebdo : chaque rang d’éveil atteint rapporte des points (100, 200, 350, 550, puis 800 au rang 5). Et une nouvelle fiche « Comment gagner des points cette semaine ? » dans le classement Hebdo détaille ce que rapporte chaque action (tirages, fusions, éveils, combats, Monde, Raid).',
      },
      {
        kind: 'improved',
        text: 'Choix de Pokémon (équipe, Raid, armées du Monde, partenaire) et Collection : les étoiles s’affichent en pastille chiffrée (6 ★) avec le rang d’éveil en dessous, pour distinguer d’un coup d’œil des Pokémon identiques. Dans le choix du Raid et des armées, les exemplaires identiques sont regroupés en une carte « ×N ». Dans la Collection, les Pokémon à 6 ★ ne se regroupent que s’ils ont le même rang d’éveil, et le bloc Fusion disparaît pour eux. La carte est mieux rangée : étoiles et niveau sur une ligne, éveil dessous, FUSION en bandeau, et une icône en haut à gauche indique si le Pokémon attaque surtout en physique ou en spécial. Le profil du Monde (meilleurs Pokémon d’une ville) et le profil d’un joueur montrent aussi les étoiles et l’éveil. Dans la Tour et les arènes, les étoiles des ennemis s’affichent en pastille, et au-delà du Sommet la Tour indique de combien leurs stats sont multipliées (par exemple ×1,63 à l’étage 121).',
      },
      {
        kind: 'balance',
        text: 'Tour de Combat : au-delà du Sommet, les ennemis ne gagnent plus que +0,5 % de stats par étage au lieu de +3 % (étage 300 : ×2 au lieu de ×7), pour que la Tour ne soit plus plus dure que les derniers dresseurs du mode Hard (×1,7). Il faut environ un éveil de rang 1 vers l’étage 150, de rang 2 vers l’étage 250 et de rang 3 pour les derniers étages. Les gains en Pokédollars sont calés sur les dernières arènes du mode Hard : l’étage 300 rapporte environ 126 000 ₽ (au lieu de 160 000), comme une des dernières arènes Hard.',
      },
      {
        kind: 'new',
        text: 'Succès : deux nouveaux succès de la Tour, « Aux portes du ciel » (étage 250, titre Seigneur du Pilier) et « Le dernier étage » (étage 300, titre Souverain de la Tour), avec leur ornement animé et des récompenses.',
      },
    ],
  },
  {
    id: '2026-11-24h',
    date: '24 novembre 2026',
    title: 'Tokopisco rééquilibré, succès après le combat',
    items: [
      {
        kind: 'balance',
        text: 'Talent de Tokopisco (Brume) : la réduction des dégâts Dragon subis plafonne maintenant à −70 % (elle montait jusqu’à −90 % avec 6 ★). Elle ne change pas à bas niveau d’étoiles : −60 % à 1 ★.',
      },
      {
        kind: 'balance',
        text: 'Combats : quand aucune attaque d’un Pokémon ne peut toucher la cible (une attaque Normal contre un Spectre, Poison contre Acier…), il utilise toujours Lutte, mais elle est désormais bien plus faible (puissance 25 au lieu de 50) et lui coûte un quart de ses PV max à chaque utilisation, sans jamais le mettre K.O. Les types comptent donc beaucoup plus.',
      },
      {
        kind: 'improved',
        text: 'Combats : les succès débloqués, et les Pokédollars et Balls gagnés (en haut de l’écran), n’apparaissent plus qu’une fois le combat terminé, au lieu de dévoiler le résultat pendant l’animation.',
      },
    ],
  },
  {
    id: '2026-11-24f',
    date: '24 novembre 2026',
    title: 'Statistiques du profil plus claires',
    items: [
      {
        kind: 'improved',
        text: 'Profil : les statistiques sont maintenant rangées par mode de jeu (Collection, Pokédex, Balls, Hautes herbes, Arènes, Tour de Combat, Combats), avec l’icône de chaque mode. Chaque chiffre a une petite explication (exemplaires ou espèces, record d’un seul Pokémon…), et ceux qui ont un total l’affichent avec une barre : espèces capturées, chromatiques, Légendaires, Fabuleux, badges Normal et Hard. Le nombre de Balls ouvertes est détaillé par sorte de Ball, et une carte Pokédollars affiche le total de Pokédollars gagnés depuis le début : il ne baisse jamais quand tu dépenses (pour le passé, c’est une estimation à partir de tes combats et de ton solde ; à partir de cette mise à jour, chaque gain est compté). Les combats gagnés et perdus sont aussi détaillés par mode : Hautes herbes, Arènes, Tour de Combat, et dans le Monde contre des joueurs, des camps sauvages et le Boss du Monde.',
      },
    ],
  },
  {
    id: '2026-11-24e',
    date: '24 novembre 2026',
    title: 'Panthéon : 19 nouveaux groupes de Légendaires',
    items: [
      {
        kind: 'new',
        text: 'Succès : 19 nouveaux groupes de Pokémon Légendaires et Fabuleux à compléter, chacun avec son titre et son ornement animé : Forces de la Nature (Boréas, Fulguris, Démétéros, Amovénus), Gardiens de Sinnoh, Rêves et Cauchemars (Darkrai, Cresselia), Prince des Mers (Phione, Manaphy), Messagers des Étoiles (Celebi, Jirachi, Deoxys), Élu d’Arceus (Arceus, Dialga, Palkia, Giratina), les Mousquetaires (avec Keldeo), les Mythes d’Unys, de Kalos et d’Alola, la Lignée Cosmique (Cosmog à Necrozma), la Chimère de Synthèse, Meltan et Melmetal, les Sauveurs de Galar, les Régis (avec Regieleki et Regidrago), les Cavaliers de la Couronne, les Fléaux de Ruine, le trio Fidèle et les Secrets de Paldea. Chacun a sa propre icône dessinée. Ils sont dans la catégorie Légendes des succès.',
      },
    ],
  },
  {
    id: '2026-11-24d',
    date: '24 novembre 2026',
    title: 'Évolutions régionales',
    items: [
      {
        kind: 'fix',
        text: 'Évolutions : ce sont maintenant les formes régionales qui évoluent en leur évolution régionale, comme dans les jeux. Linéon de Galar évolue en Ixon (et plus Linéon d’Hoenn), M. Mime de Galar en M. Glaquette (et plus M. Mime), et de même Miaouss de Galar en Berserkatt, Corayon de Galar en Corayôme, Canarticho de Galar en Palarticho, Tutafeh de Galar en Tutétékri, Farfuret de Hisui en Farfurex, Qwilfish de Hisui en Qwilpik et Axoloto de Paldea en Terraiste. Roigada de Galar évolue lui aussi de Ramoloss de Galar. Les Pokémon déjà évolués ne changent pas.',
      },
      {
        kind: 'new',
        text: 'Évolutions au choix : Feurisson, Mateloutre, Efflèche, Chlorobule, Furaiglon et Grelaçon peuvent désormais évoluer en leur forme de Hisui (Typhlosion, Clamiral, Archéduc, Fragilady, Gueriaigle, Séracrawl de Hisui), et Pikachu, Noeunoeuf et Osselait en leur forme d’Alola (Raichu, Noadkoko, Ossatueur d’Alola), à côté de leur évolution habituelle. Tu choisis au moment d’évoluer, comme pour Évoli ; ces Pokémon n’évoluent donc plus tout seuls au niveau voulu.',
      },
    ],
  },
  {
    id: '2026-11-24c',
    date: '24 novembre 2026',
    title: 'Un jeu plus fluide',
    items: [
      {
        kind: 'improved',
        text: 'Performances : la liste de ton équipe, les sélecteurs de Pokémon et la Collection n’affichent plus tout d’un coup : les Pokémon se chargent au fil du défilement, ce qui évite les ralentissements (et les blocages du PC) avec une grosse collection. Le défilement de la Collection, les barres du haut et du bas et le chat consomment aussi beaucoup moins.',
      },
      {
        kind: 'improved',
        text: 'Combats : l’affichage est plus léger (les animations sont limitées à 45 images par seconde). Les Pokémon ont maintenant une taille qui suit leur taille réelle : Rayquaza ou Wailord dominent le terrain, Pikachu reste petit.',
      },
      {
        kind: 'new',
        text: 'Paramètres : une option « Lissage des sprites (antialiasing) » permet de choisir entre des sprites lissés ou nets et pixelisés (et un rendu un peu plus léger), à ton goût.',
      },
      {
        kind: 'fix',
        text: 'Hautes herbes en mode auto : les combats ne laissent plus de mémoire derrière eux quand la fenêtre est en arrière-plan (fini les écrans noirs), et le mode auto réessaie après un raté réseau passager au lieu de s’arrêter tout de suite.',
      },
      {
        kind: 'fix',
        text: 'Monde : sur un écran de largeur moyenne, la carte ne recouvre plus le panneau de sélection, et la barre de vie du Boss du Monde s’affiche correctement.',
      },
      {
        kind: 'new',
        text: 'Balls : un bouton 100 pour ouvrir ou acheter 100 Balls d’un coup.',
      },
      {
        kind: 'fix',
        text: 'Combats : dans le récapitulatif, tes Pokémon chromatiques s’affichent maintenant chromatiques (avec une étoile ✦ à côté du nom), et la sélection d’équipe marque d’une étoile les Pokémon chromatiques.',
      },
    ],
  },
  {
    id: '2026-11-24',
    date: '24 novembre 2026',
    title: 'Raids un peu plus abordables',
    items: [
      {
        kind: 'balance',
        text: 'Raids : les paliers de dégâts les plus hauts sont un peu moins exigeants (Choc, Fracas, Cataclysme et Apocalypse), tout en restant plus difficiles qu’avant les derniers relèvements. Le boss est aussi un peu moins solide (et frappe un peu moins fort), pour que les dégâts d’une équipe de 4 Pokémon montent davantage. Les récompenses ne changent pas.',
      },
      {
        kind: 'improved',
        text: 'Chaque Raid a maintenant ses propres paliers de dégâts, ajustés à la difficulté du boss du jour (et de chaque faille du Monde) : un boss redoutable demande moins de dégâts pour chaque palier, un boss plus facile en demande plus. Les seuils exacts sont affichés sur la page Raid.',
      },
    ],
  },
  {
    id: '2026-11-23',
    date: '23 novembre 2026',
    title: 'Raids, formes et Pokédex élargi',
    items: [
      {
        kind: 'new',
        text: 'Chat : un canal Guilde apparaît dans le chat quand tu as une guilde (visible par ses membres seulement), et chaque onglet affiche ses nouveaux messages, la pastille disparaissant quand tu l’ouvres.',
      },
      {
        kind: 'new',
        text: 'Parrainage : dans les Paramètres, copie ton lien (il contient ton pseudo) et donne-le à tes amis. Quand un filleul a terminé Kanto et Johto (arènes et Ligues), tu gagnes des Baies, des Pokédollars et des Balls, avec des bonus à 3, 10 et 25 filleuls. Lui reçoit un cadeau de bienvenue.',
      },
      {
        kind: 'balance',
        text: 'Points hebdo : une victoire à la Tour rapporte maintenant 25 points (au lieu de 8). En revanche, l’ouverture de Balls et les Hautes herbes sont plafonnées chaque semaine (25 000 et 2 000 points), pour que le classement récompense aussi le reste du jeu.',
      },
      {
        kind: 'new',
        text: 'Les Raids : chaque jour une faille s’ouvre sur un Pokémon Dynamax géant. À 4 dresseurs (un Pokémon chacun), infligez-lui un maximum de dégâts en 10 tours : plus le score est haut, meilleures sont les récompenses. 3 tentatives par jour, un classement du jour, et des salons où chaque groupe se retrouve.',
      },
      {
        kind: 'new',
        text: 'Failles du Monde : des cristaux apparaissent sur la carte. Envoie une armée dessus, choisis un de ses Pokémon, et gagne des Baies et des Pokédollars selon les dégâts (et la solidité du Pokémon de la faille).',
      },
      {
        kind: 'new',
        text: 'Objets de forme (Plaques, Orbes, Méga-Gemmes…) : très rares, uniquement dans les Raids du jour. Ils donnent des Méga-Évolutions et des formes spéciales (Arceus, Kyurem, Necrozma, Ogerpon…) à tes Pokémon.',
      },
      {
        kind: 'new',
        text: '57 formes régionales (Alola, Galar, Hisui, Paldea), comme Darumacho de Galar : elles sortent des Balls et ont leur place dans le Pokédex, dans l’onglet de leur région. Le Pokédex compte maintenant 1082 Pokémon.',
      },
      {
        kind: 'balance',
        text: 'Monde : les camps sauvages fatiguent les armées. Les premiers combats rapportent normalement, puis les gains (argent, Balls, XP) baissent si on enchaîne trop de camps ; la fatigue disparaît avec le temps (environ 4 combats par heure sont payés en entier).',
      },
      {
        kind: 'balance',
        text: 'Raids : paliers de score du haut relevés et nouveau palier « Apocalypse » pour les très gros scores (des équipes bien montées étaient trop vite au maximum).',
      },
      {
        kind: 'improved',
        text: 'Fusion : un chromatique est maintenant pris dans la fusion avec deux exemplaires normaux (le résultat est chromatique avec une étoile de plus), au lieu d’être toujours laissé de côté. Jamais deux chromatiques ensemble.',
      },
      {
        kind: 'improved',
        text: 'Collection : un bouton « Voir dans le Pokédex » dans la fenêtre d’un Pokémon ouvre sa fiche dans le Pokédex, et les fenêtres de Pokémon (Collection et Pokédex) sont mieux mises en page.',
      },
      {
        kind: 'improved',
        text: 'Fiches Pokémon : chaque attaque indique maintenant si elle est physique ou spéciale (et la fiche du Pokédex montre les attaques).',
      },
      {
        kind: 'balance',
        text: 'Talent Absentéisme (Parecool, Monaflèmit) : le bonus de la première attaque passe de +35 % à +21 %.',
      },
      {
        kind: 'new',
        text: 'Pokédex chromatique : une coche « Pokédex Shiny » dans le Pokédex bascule la même liste sur les versions chromatiques, en couleur quand tu les as obtenues, en silhouette sinon.',
      },
      {
        kind: 'new',
        text: 'Le Sac (menu Pokémon) : tes objets au même endroit — objets de forme et Charme Chroma.',
      },
      {
        kind: 'improved',
        text: 'Raid : une petite fenêtre en bas à droite rappelle ton groupe (et ses Pokémon) sur toutes les pages, avec un accès direct pour l’ouvrir.',
      },
      {
        kind: 'improved',
        text: 'Pokédex : la recherche (nom, numéro, type) trouve n’importe quel Pokémon dans tous les Pokédex, sans avoir à choisir une région.',
      },
      {
        kind: 'improved',
        text: 'Pokédex : un bouton « Retour » dans la fiche d’un Pokémon ouvert depuis une évolution.',
      },
    ],
  },
  {
    id: '2026-11-22',
    date: '22 novembre 2026',
    title: 'Boss, guildes et mises à jour',
    items: [
      {
        kind: 'balance',
        text: 'Classement Hebdo : tous les joueurs classés reçoivent 3 Super Balls, et le top 5 gagne en plus (1er : 5 Master Balls, 3 Hyper Balls et 50 000 ₽ ; 2e et 3e : 1 Master Ball et 2 Hyper Balls ; 4e : 2 Hyper Balls ; 5e : 1 Hyper Ball).',
      },
      {
        kind: 'improved',
        text: 'Profil : les titres (par rareté) et les succès (par catégorie) sont dans des menus accordéon, pour une page moins longue.',
      },
      {
        kind: 'new',
        text: 'Si un mode a un bug, il peut être fermé temporairement : il affiche « en maintenance » le temps de la correction, le reste du jeu continue.',
      },
      {
        kind: 'new',
        text: 'Pokédex : une recherche par nom ou par numéro, et un filtre par type, dans toutes les régions à la fois.',
      },
      {
        kind: 'balance',
        text: 'Tour de Combat : les gains en Pokédollars sont bien meilleurs au-dessus de l’étage 100, et augmentent à chaque étage.',
      },
      {
        kind: 'balance',
        text: 'Boss du Monde : récompenses nettement plus généreuses (participation 15 000 ₽ et 2 000 Baies, pool de victoire de 200 000 ₽, 20 000 Baies et des Master Balls).',
      },
      {
        kind: 'improved',
        text: 'Ralliement : une armée en position libre sur la carte peut rejoindre sans rentrer à la maison.',
      },
      {
        kind: 'balance',
        text: 'Guilde : le nombre d’aides par chantier dépend maintenant aussi du nombre de membres.',
      },
      {
        kind: 'fix',
        text: 'Mises à jour : un simple rechargement de la page suffit pour avoir la dernière version (plus de Ctrl+F5).',
      },
      {
        kind: 'new',
        text: 'Les notes de mise à jour : tu les lis ici, et dans « Nouveautés » en bas de page.',
      },
    ],
  },
];
