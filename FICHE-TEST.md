# Délestage : fiche de test

Ton idée : « un pac-man d'horreur à la première personne ». Tu es dans un petit hôpital du Kansas, une nuit d'alerte tornade. Le groupe électrogène coupe le courant par moments, et quatre choses rôdent dans les couloirs. Tu ramasses les gélules orange tombées du chariot de la pharmacie, étage par étage.

## Lancer le jeu

En ligne : https://emmajeuch.github.io/delestage/ (ordinateur avec clavier).

Ou en local, dans un terminal ouvert dans le dossier du jeu :

```powershell
npm.cmd run dev
```

Puis ouvre http://localhost:5191 dans Chrome. Mets un casque : on repère les ennemis à l'oreille.

## Version 5 (9/12) : ton retour, puis les graphismes

- « Impossible à finir, les monstres arrivent toujours des mêmes endroits » : ils partent maintenant d'endroits tirés au hasard à chaque partie ; après une mort, ils réapparaissent loin de toi et te laissent quelques secondes de répit. La Roue te perd si elle ne te voit plus pendant 5 s. 5 vies au lieu de 3, monstres un peu plus lents en difficulté normale, la Toux s'arrête un instant après chaque téléportation.
- Graphismes faits dans Blender : un vrai drap simulé en tissu sur une silhouette (les Draps), un tas de draps simulé lui aussi pour les Draps endormis et les faux, le rideau métallique de la pharmacie qui remonte à la frénésie, l'ascenseur dont les portes s'ouvrent pour la fuite, des gyrophares qui tournent en rouge pendant l'alarme, une cage de baladeuse pour la tête du Disjoncteur. Modèles passés au contrôle qualité (blender-asset-qa) : faces superposées et tissus enfoncés dans le sol corrigés.
- Taches au sol et sur les murs, flaques à la buanderie. La lampe ne t'éblouit plus face à un mur tout proche.

À tester : que l'étage 1 se finit maintenant, et la frénésie (rideau qui remonte, alarme rouge), puis la fuite (portes de l'ascenseur ouvertes).

## Version 4 (8/12) : le gameplay façon Dark Deception

Étude dans `replica/dark-deception.md`, règles dans `design/cahier-v4.md`.

- Chaque étage se joue en trois temps : ramasser toutes les gélules ; la grille de la pharmacie s'ouvre et les monstres deviennent fous ; prendre la clé, puis courir à l'ascenseur (colonne verte). À partir de l'étage 2, la clé réveille le Disjoncteur, qui flotte vers toi sans jamais s'arrêter.
- Un genre de monstre par étage : la Roue (3, chemin le plus court), la Toux (tousse puis réapparaît devant toi), l'Écho (bouge seulement quand tu ne le regardes pas), les Draps (tas de linge, certains faux, crachent du linge qui fige), le Bip (invisible, attiré par ta course, lance des pilules).
- Pouvoirs, deux équipés (clic gauche / A, clic droit / E) : Adrénaline (étage 2), Flash (3), Caméras (4), Aimant (5). Demi-tour : R ou clic du milieu.
- Fusées : tous les monstres aveuglés 15 s. Gélule rouge : monstres visibles une minute. Deux objets perdus par étage. 100 gélules sans mourir : une vie.
- Mort : retour au dernier point de passage, les gélules prises le restent. Rang S à D en fin d'étage, points pour améliorer les pouvoirs dans la salle de garde (menu → Jouer). La progression est gardée dans le navigateur.

À tester :

- [ ] Menu → Jouer → salle de garde → Étage 1. La grille s'ouvre à la dernière gélule, la clé brille dans la pharmacie, l'ascenseur s'allume en vert.
- [ ] Les monstres de chaque étage se comportent comme décrit sur la carte d'entrée.
- [ ] Les pouvoirs se déclenchent, la jauge de recharge se vide puis se remplit.
- [ ] L'écran du rang, puis l'étage suivant ; amélioration d'un pouvoir dans la salle de garde.
- [ ] La difficulté : trop dur ou trop facile, étage par étage ?

## Version 3 (2/12), plus réaliste

- Les commandes d'avant reviennent par défaut : la souris pour regarder (clique d'abord dans le jeu), ZQSD ou les flèches pour marcher, Espace pour courir. Les commandes simples restent dans Réglages → Commandes.
- Murs, sols et plafonds en textures photo (ambientCG, licence CC0) : plâtre peint, terrazzo, carrelage, béton, briques, dalles de plafond, avec leur relief et leur brillance.
- Un vrai couloir d'hôpital : lambris, main courante, plinthes, portes de chambres numérotées, extincteurs, horloges, radiateurs, distributeurs de gel, panneaux, poubelles, grilles d'aération (tout fait dans Blender).
- Éclairage : chaque néon proche éclaire vraiment, certains grésillent, d'autres sont morts ; la lampe torche a un motif de vraie lampe ; rendu plus doux (AgX) ; grain réduit.
- Les quatre ennemis marchent : squelettes et animations faits dans Blender (la Roue boite, le Bip a de grands pas raides, la Toux traîne les pieds) ; peau plus pâle.
- Réglages → Graphismes : Haute par défaut, Ultra (ombres de contact dans les coins, PC puissant), Normale si ça rame.

## Version 2 (2/12), d'après tes retours

- Plus rapide : la marche va environ 25 % plus vite, et Espace fait courir tant que la petite jauge blanche tient (3 s, elle se recharge en marchant).
- Commandes simples, réglées par défaut : ↑ pour avancer, ← ou → pour tourner au prochain croisement (le virage se prend tout seul, comme dans Pac-Man), ↓ pour faire demi-tour. Plus besoin de la souris. L'ancienne façon (souris et ZQSD) reste dans Réglages → Commandes → Libres.
- Une petite carte toujours affichée en bas à droite, avec les gélules qui restent ; M ouvre la grande. Deux fois par étage, un talkie bleu tombe dans un couloir loin de toi : si tu le ramasses, les quatre apparaissent sur la carte pendant 12 secondes.
- Graphismes faits dans Blender (scripts dans `tools/blender/`) : les quatre ennemis (la Roue pousse son pied à perfusion, le Bip a un moniteur à la place de la tête, la Toux porte une blouse et un masque, l'Écho est à moitié transparent), le mobilier (brancards, lits, fauteuils roulants, chaises, chariot renversé, porte de la morgue, néons), la fusée, les gélules, le talkie, les objets bonus et les textures des murs, des sols et des plafonds.
- Effets : halo autour des lumières, grain et vignette, image qui se tord et se dédouble quand l'un d'eux est tout près, faisceau de la lampe et poussière qui flotte dedans, fusée tenue en main avec ses braises, étincelles des néons quand le courant saute, cendres quand un ennemi brûle.

## Ce qui vient de Pac-Man, et ce qui est à nous

Le fonctionnement est celui de Pac-Man, étudié avec Replica (`replica/recon.md`) :

- les gélules (10 points), les quatre fusées de détresse qui retournent la chasse (50 points) ;
- les ennemis à manger pendant la fusée : 200, 400, 800, 1600 ;
- l'alternance dispersion / poursuite, avec les durées d'origine ;
- les quatre façons de viser, la sortie de la morgue (la maison des fantômes), l'accélération du premier ennemi en fin d'étage ;
- deux objets bonus par étage, trois vies, une vie de plus à 10 000 points.

Le reste est à nous : le nom, l'hôpital, les cinq plans, les sons, les ennemis. L'alternance dispersion / poursuite se voit : quand les néons s'allument, les ennemis repartent chacun vers son coin ; quand le courant saute, ils te cherchent. Chaque ennemi porte le nom de ce qu'on entend de lui : la Roue (grincement de brancard, fonce sur toi), le Bip (moniteur, t'attend devant), l'Écho (répète la Roue en retard, te prend en tenaille), la Toux (approche, puis recule de près).

## Ce que j'ai vérifié

- 8 tests automatiques (`npm.cmd test`) : les plans n'ont aucun cul-de-sac, chaque ennemi vise sa propre case, un pilote automatique finit les cinq étages, mort et fin de partie, fusée et points, trois minutes de poursuite sans qu'aucun ennemi traverse un mur, la course, le talkie.
- Version 2 dans le navigateur intégré : virages au prochain croisement, demi-tour, course, petite carte, les cinq étages avec leurs textures et leur mobilier, ennemis normaux et effrayés, fusée en main. Deux minutes et demie de partie au hasard (morts et fin de partie comprises) sans une erreur. Une image coûte environ 2 ms avec tous les effets.
- Dans le navigateur intégré : menu, réglages, aide, les cinq étages, coupure de courant, fusée, mort avec apparition, carte « il te reste 2 vies », fin de partie gagnée et perdue, records, plan (Tab), pause. Aucune erreur dans la console, y compris dans la version compilée (`npm.cmd run build`).
- Le son produit un signal (ambiance, ennemi proche, cri), mais personne ne l'a encore écouté.

## Ce que je n'ai pas pu tester

- Jouer pour de vrai au clavier : le navigateur intégré était masqué et tournait au ralenti. J'ai fait avancer le jeu pas à pas.
- Les images par seconde sur ton PC.
- La difficulté ressentie. Si c'est trop dur, Réglages → Difficulté → Douce.

## À tester par toi

- [ ] Le menu s'ouvre ; « Commencer » lance l'étage 1 ; clic dans le jeu, la souris tourne la vue, ZQSD fait marcher, Espace fait courir.
- [ ] Le jeu reste fluide en Graphismes Haute ; essaie Ultra pour voir si ton PC suit.
- [ ] La petite carte montre les gélules ; le talkie bleu clignote dessus, et une fois ramassé les quatre s'y affichent 12 s.
- [ ] Le courant saute : noir, bruit sourd, message. Puis les néons reviennent.
- [ ] On entend chaque ennemi de son côté : grincement, bip, écho, toux. Le cœur s'accélère quand l'un d'eux approche.
- [ ] Une fusée rouge : lumière rouge, les ennemis pâlissent et fuient ; en toucher un le renvoie à la morgue.
- [ ] Se faire attraper : le visage, le cri, puis « Il te reste 2 vies ».
- [ ] Silhouettes au bout des couloirs pendant le noir, éclairs aux fenêtres, sirène au loin.
- [ ] M : la grande carte, M encore pour la fermer.
- [ ] Échap : pause ; Réglages : commandes, volume, sensibilité, luminosité, champ de vision, difficulté, apparitions réduites, petite carte.
- [ ] Finir un étage : carte de l'étage suivant. Fin du cinquième : écran « Fin de l'alerte ».
- [ ] Perdre les trois vies : écran « Garde terminée », le score dans les records.

Note ce qui ne va pas, même un détail comme la vitesse ou le volume d'un son.
