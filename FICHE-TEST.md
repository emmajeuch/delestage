# Délestage : fiche de test

Ton idée : « un pac-man d'horreur à la première personne ». Tu es dans un petit hôpital du Kansas, une nuit d'alerte tornade. Le groupe électrogène coupe le courant par moments, et quatre choses rôdent dans les couloirs. Tu ramasses les gélules orange tombées du chariot de la pharmacie, étage par étage.

## Lancer le jeu

Dans un terminal ouvert dans le dossier du jeu :

```powershell
npm.cmd run dev
```

Puis ouvre http://localhost:5191 dans Chrome. Mets un casque : on repère les ennemis à l'oreille.

## Ce qui vient de Pac-Man, et ce qui est à nous

Le fonctionnement est celui de Pac-Man, étudié avec Replica (`replica/recon.md`) :

- les gélules (10 points), les quatre fusées de détresse qui retournent la chasse (50 points) ;
- les ennemis à manger pendant la fusée : 200, 400, 800, 1600 ;
- l'alternance dispersion / poursuite, avec les durées d'origine ;
- les quatre façons de viser, la sortie de la morgue (la maison des fantômes), l'accélération du premier ennemi en fin d'étage ;
- deux objets bonus par étage, trois vies, une vie de plus à 10 000 points.

Le reste est à nous : le nom, l'hôpital, les cinq plans, les sons, les ennemis. L'alternance dispersion / poursuite se voit : quand les néons s'allument, les ennemis repartent chacun vers son coin ; quand le courant saute, ils te cherchent. Chaque ennemi porte le nom de ce qu'on entend de lui : la Roue (grincement de brancard, fonce sur toi), le Bip (moniteur, t'attend devant), l'Écho (répète la Roue en retard, te prend en tenaille), la Toux (approche, puis recule de près).

## Ce que j'ai vérifié

- 6 tests automatiques (`npm.cmd test`) : les plans n'ont aucun cul-de-sac, chaque ennemi vise sa propre case, un pilote automatique finit les cinq étages (75 à 90 s chacun quand les ennemis restent à la morgue), mort et fin de partie, fusée et points, trois minutes de poursuite sans qu'aucun ennemi traverse un mur.
- Dans le navigateur intégré : menu, réglages, aide, les cinq étages, coupure de courant, fusée, mort avec apparition, carte « il te reste 2 vies », fin de partie gagnée et perdue, records, plan (Tab), pause. Aucune erreur dans la console, y compris dans la version compilée (`npm.cmd run build`).
- Le son produit un signal (ambiance, ennemi proche, cri), mais personne ne l'a encore écouté.

## Ce que je n'ai pas pu tester

- Jouer pour de vrai, souris capturée : le navigateur intégré était masqué et tournait au ralenti. J'ai fait avancer le jeu pas à pas.
- Les images par seconde sur ton PC. Le rendu prend moins d'une milliseconde par image ; ça devrait suffire.
- La difficulté ressentie. Si c'est trop dur, Réglages → Difficulté → Douce.

## À tester par toi

- [ ] Le menu s'ouvre ; « Commencer » lance l'étage 1 ; clic dans le jeu, la souris tourne la vue.
- [ ] ZQSD pour marcher (ou les flèches) ; on tourne sans accrocher les angles.
- [ ] Le courant saute : noir, bruit sourd, message. Puis les néons reviennent.
- [ ] On entend chaque ennemi de son côté : grincement, bip, écho, toux. Le cœur s'accélère quand l'un d'eux approche.
- [ ] Une fusée rouge : lumière rouge, les ennemis pâlissent et fuient ; en toucher un le renvoie à la morgue.
- [ ] Se faire attraper : le visage, le cri, puis « Il te reste 2 vies ».
- [ ] Silhouettes au bout des couloirs pendant le noir, éclairs aux fenêtres, sirène au loin.
- [ ] Tab maintenu : le plan de l'étage avec les gélules restantes.
- [ ] Échap : pause ; Réglages : volume, sensibilité, luminosité, champ de vision, difficulté, apparitions réduites.
- [ ] Finir un étage : carte de l'étage suivant. Fin du cinquième : écran « Fin de l'alerte ».
- [ ] Perdre les trois vies : écran « Garde terminée », le score dans les records.

Note ce qui ne va pas, même un détail comme la vitesse ou le volume d'un son.
