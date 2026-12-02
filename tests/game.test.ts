import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLOORS, parse } from '../src/mazes.ts';
import { Game, DX, DY, type Input } from '../src/sim.ts';
import { LAST_LEVEL } from '../src/rules.ts';

const STILL: Input = { mx: 0, my: 0, face: 1 };

test('les plans sont valides : symétriques, reliés, sans cul-de-sac', () => {
  for (const f of FLOORS) {
    const g = parse(f.rows);
    assert.equal(g.w, 21, f.name);
    for (const r of f.rows) assert.equal(r, [...r].reverse().join(''), `${f.name} symétrie`);
    const all = f.rows.join('');
    for (const [c, n] of [['o', 4], ['P', 1], ['G', 1], ['-', 1], ['h', 3], ['T', 2]] as const)
      assert.equal(all.split(c).length - 1, n, `${f.name} : ${c}`);
    const walk = (x: number, y: number) => {
      if (y < 0 || y >= g.h) return false;
      const c = g.cells[y * g.w + ((x % g.w) + g.w) % g.w];
      return c !== '#' && c !== '-' && c !== 'h';
    };
    let floor = 0;
    for (let y = 0; y < g.h; y++)
      for (let x = 0; x < g.w; x++) {
        if (!walk(x, y)) continue;
        floor++;
        let n = 0;
        for (let d = 0; d < 4; d++) if (walk(x + DX[d], y + DY[d])) n++;
        assert.ok(n >= 2, `${f.name} : cul-de-sac en ${x},${y}`);
      }
    const seen = new Set([`${g.player.x},${g.player.y}`]);
    const st = [g.player];
    while (st.length) {
      const p = st.pop()!;
      for (let d = 0; d < 4; d++) {
        const q = { x: (p.x + DX[d] + g.w) % g.w, y: p.y + DY[d] };
        if (walk(q.x, q.y) && !seen.has(`${q.x},${q.y}`)) {
          seen.add(`${q.x},${q.y}`);
          st.push(q);
        }
      }
    }
    assert.equal(seen.size, floor, `${f.name} : tout est relié`);
  }
});

test('chaque ennemi vise sa propre case', () => {
  const game = new Game();
  game.modeIndex = 1; // noir = poursuite
  game.player.x = 10.5;
  game.player.y = 17.5;
  game.player.dir = 0; // regarde vers le haut
  const [roue, bip, echo, toux] = game.ghosts;
  roue.tx = 4;
  roue.ty = 17;
  assert.deepEqual(game.target(roue), { x: 10, y: 17 });
  assert.deepEqual(game.target(bip), { x: 10, y: 13 });
  // deux cases devant : (10,15) ; depuis la Roue (4,17) doublé : (16,13)
  assert.deepEqual(game.target(echo), { x: 16, y: 13 });
  toux.tx = 10;
  toux.ty = 14; // à 3 cases : elle recule vers son coin
  assert.deepEqual(game.target(toux), toux.corner);
  toux.ty = 1; // à 16 cases : elle vient
  assert.deepEqual(game.target(toux), { x: 10, y: 17 });
  game.modeIndex = 0; // lumière = dispersion
  assert.deepEqual(game.target(bip), bip.corner);
});

// Pilote automatique : va vers la gélule la plus proche. Les ennemis restent dans la morgue.
function autopilot(game: Game): Input {
  const g = game.grid;
  const t = game.playerTile();
  const prev = new Map<number, number>();
  const start = t.y * g.w + t.x;
  prev.set(start, start);
  const q = [start];
  let goal = -1;
  for (let i = 0; i < q.length; i++) {
    const cur = q[i];
    if (game.crumbs[cur]) {
      goal = cur;
      break;
    }
    const cx = cur % g.w;
    const cy = (cur - cx) / g.w;
    for (let d = 0; d < 4; d++) {
      const nx = (cx + DX[d] + g.w) % g.w;
      const ny = cy + DY[d];
      if (!game.open(nx, ny)) continue;
      const ni = ny * g.w + nx;
      if (!prev.has(ni)) {
        prev.set(ni, cur);
        q.push(ni);
      }
    }
  }
  if (goal < 0) return STILL;
  let next = goal;
  while (prev.get(next) !== start && next !== start) next = prev.get(next)!;
  const nx = next % g.w;
  const ny = (next - nx) / g.w;
  let dx = nx + 0.5 - game.player.x;
  if (Math.abs(dx) > g.w / 2) dx -= Math.sign(dx) * g.w;
  const dy = ny + 0.5 - game.player.y;
  const l = Math.hypot(dx, dy) || 1;
  return { mx: dx / l, my: dy / l, face: 1 };
}

test('on peut finir les cinq étages', () => {
  const game = new Game();
  let total = 0;
  for (let level = 1; level <= LAST_LEVEL; level++) {
    assert.equal(game.level, level);
    total += game.crumbTotal;
    let t = 0;
    while (game.phase !== 'clear' && t < 900) {
      // ennemis gardés dans la morgue
      game.ghosts.forEach((g, i) => {
        const h = game.grid.house[i % 3];
        Object.assign(g, { mode: 'house', tx: h.x, ty: h.y, prog: 0 });
      });
      game.update(1 / 30, autopilot(game));
      t += 1 / 30;
    }
    assert.equal(game.phase, 'clear', `étage ${level} fini en ${t.toFixed(0)} s`);
    game.nextLevel();
  }
  assert.equal(game.phase, 'won');
  assert.ok(game.score >= total * 10, 'score');
});

test('toucher un ennemi coûte une vie, la dernière finit la partie', () => {
  const game = new Game();
  game.setPhase('play');
  const roue = game.ghosts[0];
  roue.tx = Math.floor(game.player.x);
  roue.ty = Math.floor(game.player.y);
  game.update(1 / 60, STILL);
  assert.equal(game.phase, 'dying');
  assert.equal(game.lives, 2);
  game.afterDeath();
  assert.equal(game.phase, 'ready');
  game.lives = 0;
  game.afterDeath();
  assert.equal(game.phase, 'over');
});

test('la fusée : les ennemis fuient, se mangent 200 puis 400, et reviennent', () => {
  const game = new Game();
  game.setPhase('play');
  // le joueur sur une fusée
  const i = game.crumbs.indexOf(2);
  game.player.x = (i % game.grid.w) + 0.5;
  game.player.y = Math.floor(i / game.grid.w) + 0.5;
  game.ghosts[1].mode = 'active';
  game.ghosts[1].tx = game.grid.ghostStart.x;
  game.ghosts[1].ty = game.grid.ghostStart.y;
  game.update(1 / 60, STILL);
  assert.ok(game.fright > 0);
  assert.ok(game.ghosts[0].frightened && game.ghosts[1].frightened);
  const before = game.score;
  for (const id of [0, 1]) {
    const g = game.ghosts[id];
    g.tx = Math.floor(game.player.x);
    g.ty = Math.floor(game.player.y);
    g.prog = 0;
    game.update(1 / 60, STILL);
    assert.equal(g.mode, 'eyes');
  }
  assert.equal(game.score - before, 600);
  let revived = false;
  for (let t = 0; t < 60 && !revived; t += 1 / 30) {
    game.update(1 / 30, STILL);
    revived = game.events.some((e) => e.type === 'revive');
  }
  assert.ok(revived, 'les yeux rentrent à la morgue');
});

test('trois minutes de poursuite sans sortir des murs', () => {
  const game = new Game({ seed: 7 });
  let deaths = 0;
  let allOut = false;
  for (let t = 0; t < 180; t += 1 / 30) {
    allOut ||= game.ghosts.every((g) => g.mode !== 'house');
    game.update(1 / 30, autopilot(game));
    if (game.phase === 'dying') {
      deaths++;
      game.lives = 3;
      game.afterDeath();
    }
    if (game.phase === 'clear') game.nextLevel();
    for (const g of game.ghosts) {
      assert.ok(Number.isFinite(g.tx + g.ty + g.prog));
      assert.ok(game.open(g.tx, g.ty, g.mode !== 'active'), `ennemi ${g.id} (${g.mode}) dans un mur en ${g.tx},${g.ty}`);
    }
    assert.ok(game.open(Math.floor(game.player.x), Math.floor(game.player.y)), 'joueur dans un mur');
  }
  assert.ok(allOut, 'tous sont sortis de la morgue');
  assert.ok(deaths > 0, 'les ennemis attrapent un joueur qui ne les évite pas');
});

test('la course va plus vite et vide la jauge', () => {
  const walk = new Game();
  const run = new Game();
  for (const g of [walk, run]) g.setPhase('play');
  for (let t = 0; t < 1; t += 1 / 60) {
    for (const g of [walk, run]) for (const gh of g.ghosts) Object.assign(gh, { mode: 'house', tx: 9, ty: 9, prog: 0 });
    walk.update(1 / 60, { mx: -1, my: 0, face: 1 });
    run.update(1 / 60, { mx: -1, my: 0, face: 1, sprint: true });
  }
  const start = walk.grid.player.x + 0.5;
  assert.ok(start - run.player.x > (start - walk.player.x) * 1.3, 'plus loin en courant');
  assert.ok(run.player.stamina < 2.2 && walk.player.stamina === 3);
});

test('le talkie montre les ennemis un moment', () => {
  const game = new Game({ seed: 4 });
  game.setPhase('play');
  game.spawnRadar();
  assert.ok(game.radar.active);
  const p = game.playerTile();
  assert.ok(Math.abs(game.radar.x - p.x) + Math.abs(game.radar.y - p.y) >= 8, 'loin du joueur');
  assert.ok(game.open(game.radar.x, game.radar.y), 'dans un couloir');
  game.player.x = game.radar.x + 0.5;
  game.player.y = game.radar.y + 0.5;
  game.update(1 / 60, STILL);
  assert.ok(!game.radar.active && game.reveal > 11);
  for (let t = 0; t < 13; t += 1 / 30) game.update(1 / 30, STILL);
  assert.equal(game.reveal, 0);
});
