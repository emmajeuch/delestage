# Délestage

Jeu d'horreur à la première personne dans un labyrinthe, sur le fonctionnement de Pac-Man. Web, three.js.

Jouer : https://emmajeuch.github.io/delestage/ (branche `gh-pages`, faite à partir de `npm.cmd run build`).

```powershell
npm.cmd install
npm.cmd run dev
```

Ouvrir http://localhost:5191. Tests : `npm.cmd test`. Version à mettre en ligne : `npm.cmd run build` (dossier `dist`).

- `src/sim.ts` : la partie sans rendu (règles, ennemis, score), testée par `tests/game.test.ts`.
- `src/rules.ts` : les tables de niveaux ; `src/mazes.ts` : les cinq plans.
- `src/world.ts` : le rendu ; `src/audio.ts` : les sons ; `src/main.ts` : menus, commandes, peur.
- `replica/` : l'étude du fonctionnement de Pac-Man (règles seulement, rien de son code, de ses images ni de ses sons).
- `src/fx.ts` : halo, grain, faisceau de la lampe, poussière, étincelles.
- `tools/blender/` : les modèles (`modeles.py` → `src/assets/modeles.glb`) et les textures (`textures.py` → `src/assets/tex/`), faits par script. Pour les refaire :

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup -P tools/blender/modeles.py -- src/assets/modeles.glb
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup -P tools/blender/textures.py -- src/assets/tex
```

## Licences

- three.js : MIT. Vite, TypeScript : MIT / Apache-2.0 (outils de construction).
- Modèles et textures : faits par les scripts Blender de ce dépôt. Sons et effets : faits en code. Aucun fichier extérieur.
