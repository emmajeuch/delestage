# Délestage

Jeu d'horreur à la première personne dans un labyrinthe, sur le fonctionnement de Pac-Man. Web, three.js.

```powershell
npm.cmd install
npm.cmd run dev
```

Ouvrir http://localhost:5191. Tests : `npm.cmd test`. Version à mettre en ligne : `npm.cmd run build` (dossier `dist`).

- `src/sim.ts` : la partie sans rendu (règles, ennemis, score), testée par `tests/game.test.ts`.
- `src/rules.ts` : les tables de niveaux ; `src/mazes.ts` : les cinq plans.
- `src/world.ts` : le rendu ; `src/audio.ts` : les sons ; `src/main.ts` : menus, commandes, peur.
- `replica/` : l'étude du fonctionnement de Pac-Man (règles seulement, rien de son code, de ses images ni de ses sons).

## Licences

- three.js : MIT. Vite, TypeScript : MIT / Apache-2.0 (outils de construction).
- Images, textures, modèles et sons : faits en code dans ce dépôt, aucun fichier extérieur.
