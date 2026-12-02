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
- `tools/blender/` : les modèles (`modeles.py` → `src/assets/modeles.glb`) et la préparation des textures photo (`pbr.py` → `src/assets/pbr/`), faits par script. Pour les refaire :

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup -P tools/blender/modeles.py -- src/assets/modeles.glb
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup -P tools/blender/pbr.py -- <dossier des JPG ambientCG> src/assets/pbr
```

## Licences

- three.js : MIT. Vite, TypeScript : MIT / Apache-2.0 (outils de construction).
- Modèles, squelettes et animations : faits par les scripts Blender de ce dépôt. Sons et effets : faits en code.
- Textures photo (`src/assets/pbr/`) : ambientCG, licence CC0 (domaine public), https://ambientcg.com : OfficeCeiling001, PaintedPlaster017, Tiles107, Terrazzo005, Tiles139, Concrete031, Concrete049, Tiles040, Bricks105, Tiles140 (versions 1K, recompressées par `tools/blender/pbr.py`).
