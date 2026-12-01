# Recon map : Pac-Man (arcade, 1980)

Portée : le fonctionnement seulement (labyrinthe, pastilles, super-pastilles, fantômes et leurs IA, niveaux, score, vies), pour un jeu d'horreur à la première personne à nous. Rien du code, des images, des sons, des textes ni du nom d'origine.
Pour : Emma, tâche 49 (essai (b) des générateurs).
Date : 2026-12-01

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | The Pac-Man Dossier (J. Pittman) | https://www.gamedeveloper.com/design/the-pac-man-dossier | référence publique des règles et des IA |
| 2 | Wikipédia, Pac-Man | https://fr.wikipedia.org/wiki/Pac-Man | règles générales, score |
| 3 | Wikipédia (en), Pac-Man gameplay | https://en.wikipedia.org/wiki/Pac-Man#Gameplay | comportements des fantômes |

Relues le 1/12 (sources 1 et la version de l'auteur, https://pacman.holenet.info/). Corrections intégrées ci-dessous.

## Boucle de jeu

Parcourir un labyrinthe fermé pour tout ramasser pendant que quatre poursuivants aux comportements différents chassent le joueur ; une super-pastille renverse la chasse quelques secondes.

## Écrans

| ID | écran | accès | rôle | composants | états |
| --- | --- | --- | --- | --- | --- |
| S01 | attract / titre | lancement | présenter, démarrer | titre, meilleur score | idle |
| S02 | jeu | démarrer | jouer | labyrinthe, score, vies, niveau, fruit | prêt, en jeu, mort, niveau fini |
| S03 | intermède | après certains niveaux | respiration | courte scène | — |
| S04 | fin de partie | 0 vie | finir | score, meilleur score | — |

À nous en plus (demandé) : menu, pause, réglages (son, sensibilité souris, luminosité), fiche des contrôles.

## Flux

```
F01 Partie
    S01 -> S02 (niveau 1..n) -> S04 -> S01
    edge : mort en pleine fuite, dernière pastille mangée au contact d'un fantôme, vie bonus à 10 000 pts
```

## Règles relevées

- Labyrinthe en grille 28x31 tuiles, couloirs de 1 tuile, tunnel latéral qui ramène de l'autre côté (les fantômes y ralentissent). Maison des fantômes au centre, porte franchissable par eux seuls.
- 244 en tout : 240 pastilles (10 pts), 4 super-pastilles (50 pts) aux coins. Niveau fini quand tout est mangé.
- Super-pastille : fantômes effrayés (bleus, ralentis, demi-tour immédiat, déplacements au hasard) pendant une durée qui dépend du niveau : 6, 5, 4, 3, 2, 5, 2, 2, 1, 5, 2, 1, 1, 3, 1, 1, 0, 1, 0 s (niveaux 1 à 19), clignotent avant la fin. Manger les fantômes à la suite : 200, 400, 800, 1600. Un fantôme mangé ne laisse que ses yeux qui rentrent à la maison puis ressortent.
- Fruit bonus deux fois par niveau (après 70 et 170 pastilles), 9 à 10 s, 100, 300, 500, 500, 700, 700, 1000, 1000, 2000, 2000, 3000, 3000, puis 5000.
- 3 vies, vie bonus à 10 000 pts. Contact avec un fantôme non effrayé = vie perdue, positions réinitialisées, pastilles gardées.
- Modes des fantômes en alternance : dispersion (chacun vers son coin) / poursuite, niveau 1 : D7 P20 D7 P20 D5 P20 D5 puis P ; niveaux 2-4 : D7 P20 D7 P20 D5 P1033 D1/60 puis P ; 5+ : D5 P20 D5 P20 D5 P1037 D1/60 puis P. Minuterie suspendue pendant l'effroi. Demi-tour forcé à chaque changement de mode.
- Choix aux croisements : jamais de demi-tour volontaire ; prendre la case voisine la plus proche (distance en ligne droite) de la case cible ; égalité : haut, gauche, bas, droite. Effrayés : direction au hasard.
- Cibles en poursuite (quatre IA) :
  1. le chasseur : la case du joueur ; accélère quand il reste peu de pastilles ;
  2. l'embusqué : 4 cases devant le joueur ;
  3. l'imprévisible : vecteur (chasseur -> 2 cases devant le joueur) doublé ;
  4. le timide : le joueur s'il est à 8 cases ou plus, sinon son coin de dispersion.
- Sortie de la maison : compteurs de pastilles par fantôme (2e : 0 ; 3e : 30 au niveau 1 puis 0 ; 4e : 60 au niveau 1, 50 au niveau 2, puis 0) ; après une vie perdue, compteur commun (sorties à 7, 17, 32) ; minuterie 4 s sans pastille (3 s dès le niveau 5) qui force la sortie.
- Accélération du chasseur (« Elroy ») quand il reste peu de pastilles : niveau 1 à 20 restantes (80 %) puis 10 (85 %), seuils plus hauts ensuite ; il poursuit alors même en dispersion.
- Vitesses (% d'un maximum) joueur / fantômes / effrayés / tunnel : niveau 1 80/75/50/40 ; 2-4 90/85/55/45 ; 5-20 100/95/60/50. Joueur plus lent en mangeant (71, 79, 87).
- Vie bonus : pas dans les sources relues (réglage de la borne) ; on garde 10 000.
- Score affiché, meilleur score gardé.

## Modèle de données (déduit)

```
Niveau     numéro, durée effroi, vitesses, table des modes, fruit
Fantôme    rôle (chasseur|embusqué|imprévisible|timide), mode (maison|dispersion|poursuite|effrayé|yeux), case, direction, coin
Partie     score, meilleur score, vies, niveau, pastilles restantes, combo effroi
confidence : high (règles publiques)
```

## Out of scope

- Le nom, les personnages, les sprites, les sons, la musique, les intermèdes et le look d'origine : tout est refait (horreur à la première personne, nom à nous).
- La disposition exacte du labyrinthe d'origine : nos propres labyrinthes, un par niveau.
- Les bugs historiques (écran 256, bug de visée vers le haut) : non repris.

## Taille

Écrans 4 (+ menu, pause, réglages), flux 1, entités 3. Parties dures : déplacement à la première personne sur grille (fluide mais cohérent avec l'IA en cases), lisibilité sans vue de dessus (son spatial, lumière, mini-carte ?), peur sans images payantes (sons synthétisés en Web Audio, brouillard, lampe torche). Taille : S/M.
