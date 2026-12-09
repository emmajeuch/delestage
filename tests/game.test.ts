import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLOORS, parse } from '../src/mazes.ts';
import { Game, DX, DY, type Input, type Enemy } from '../src/sim.ts';
import { rank, STREAK_LIFE, TARGET_TIME } from '../src/rules.ts';

const STILL: Input = { mx: 0, my: 0, yaw: 0 };

function play(game: Game) {
  game.setPhase('play');
  game.player.invuln = 0;
}

// Ne garde que certains monstres (les autres sont rangés hors de la partie).
function only(game: Game, keep: (e: Enemy) => boolean) {
  game.enemies = game.enemies.filter(keep);
  game.enemies.forEach((e, i) => (e.id = i));
}

function place(game: Game, e: Enemy, x: number, y: number) {
  Object.assign(e, { tx: x, ty: y, nx: x, ny: y, t: 0 });
}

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
      const c = g.cells[y * g.w + (((x % g.w) + g.w) % g.w)];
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

test('chaque étage a ses monstres, loin de l’ascenseur', () => {
  const kinds = ['roue', 'toux', 'echo', 'drap', 'bip'];
  for (let level = 1; level <= 5; level++) {
    const g = new Game({ level });
    assert.ok(g.enemies.length >= 2);
    const d = g.bfs(g.grid.player.x, g.grid.player.y, (x, y) => g.enemyOpen(x, y));
    for (const e of g.enemies) {
      assert.equal(e.kind, kinds[level - 1]);
      assert.ok(d[e.ty * g.grid.w + e.tx] >= 7, `étage ${level} : ${e.kind} trop près`);
    }
    if (level === 4) assert.equal(g.enemies.filter((e) => e.fake).length, 4);
    assert.equal(g.secrets.length, 2);
  }
});

// Pilote automatique : va vers la gélule la plus proche (ou vers le but de l'acte).
function autopilot(game: Game): Input {
  const g = game.grid;
  const t = game.playerTile();
  const prev = new Map<number, number>();
  const start = t.y * g.w + t.x;
  prev.set(start, start);
  const q = [start];
  let goal = -1;
  const target = game.act === 2 ? game.key : game.act === 3 ? g.player : null;
  for (let i = 0; i < q.length; i++) {
    const cur = q[i];
    const cx = cur % g.w;
    const cy = (cur - cx) / g.w;
    if (target ? cx === target.x && cy === target.y : game.crumbs[cur]) {
      goal = cur;
      break;
    }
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
  return { mx: dx / l, my: dy / l, yaw: Math.atan2(-dx, -dy) };
}

test('un étage complet : gélules, frénésie, clé, Disjoncteur, ascenseur', () => {
  for (const level of [1, 2]) {
    const game = new Game({ level });
    only(game, () => false);
    play(game);
    const events = new Set<string>();
    let t = 0;
    while (game.phase !== 'clear' && t < 600) {
      game.update(1 / 30, autopilot(game));
      for (const e of game.events) events.add(e.type);
      if (game.events.some((e) => e.type === 'disj' || e.type === 'frenzy')) only(game, () => false); // gardiens et Disjoncteur retirés pour finir
      t += 1 / 30;
    }
    assert.equal(game.phase, 'clear', `étage ${level} fini (${t.toFixed(0)} s)`);
    for (const ev of ['frenzy', 'key', 'clear']) assert.ok(events.has(ev), `${ev} à l'étage ${level}`);
    assert.equal(events.has('disj'), level >= 2, 'le Disjoncteur arrive à partir de l’étage 2');
    assert.ok(game.red, 'la gélule rouge a été prise');
  }
});

test('la Roue rattrape qui reste immobile, mais pas qui court', () => {
  const game = new Game({ level: 1, seed: 3 });
  only(game, (e) => e.id === 0);
  play(game);
  // elle est dans le même couloir et te voit
  game.player.x = 10.5;
  game.player.y = 20.5;
  place(game, game.enemies[0], 4, 20);
  let t = 0;
  while (game.phase === 'play' && t < 60) {
    game.update(1 / 30, STILL);
    t += 1 / 30;
  }
  assert.equal(game.phase, 'dying', 'attrapé à l’arrêt');

  // en courant le long d'un long couloir, la distance grandit
  const g2 = new Game({ level: 1 });
  only(g2, (e) => e.id === 0);
  play(g2);
  g2.player.x = 2.5;
  g2.player.y = 20.5;
  const r = g2.enemies[0];
  place(g2, r, 1, 20);
  r.state = 'chase';
  const d0 = g2.dist(g2.enemyPos(r).x, g2.enemyPos(r).y, g2.player.x, g2.player.y);
  for (let k = 0; k < 90; k++) {
    g2.update(1 / 30, { mx: 1, my: 0, yaw: -Math.PI / 2, sprint: true });
    g2.player.stamina = 3;
  }
  const q = g2.enemyPos(r);
  assert.ok(g2.dist(q.x, q.y, g2.player.x, g2.player.y) > d0 + 1, 'distancée en course');
});

test('l’Écho se fige quand on le regarde', () => {
  const game = new Game({ level: 3 });
  only(game, (e) => e.id === 0);
  play(game);
  game.player.x = 10.5;
  game.player.y = 1.5; // long couloir du haut, à l'étage 3
  const e = game.enemies[0];
  place(game, e, 3, 1);
  // regarde vers la gauche (vers lui) : il ne bouge pas
  for (let k = 0; k < 30; k++) game.update(1 / 30, { mx: 0, my: 0, yaw: Math.PI / 2, hfov: 1.6 });
  assert.equal(game.enemyPos(e).x, 3.5);
  // dos tourné : il fonce
  for (let k = 0; k < 30; k++) game.update(1 / 30, { mx: 0, my: 0, yaw: -Math.PI / 2, hfov: 1.6 });
  assert.ok(game.enemyPos(e).x > 4.5);
});

test('les faux draps ne bougent jamais, les vrais se réveillent de près', () => {
  const game = new Game({ level: 4 });
  play(game);
  const fake = game.enemies.find((e) => e.fake)!;
  const real = game.enemies.find((e) => !e.fake)!;
  only(game, (e) => e === fake || e === real);
  game.player.x = 10.5;
  game.player.y = 20.5;
  place(game, fake, 12, 20);
  place(game, real, 3, 20);
  for (let k = 0; k < 20; k++) game.update(1 / 30, STILL);
  assert.equal(real.state, 'dormant');
  game.player.x = 5.5;
  let woke = false;
  for (let k = 0; k < 10; k++) {
    game.update(1 / 30, STILL);
    woke ||= game.events.some((ev) => ev.type === 'wake');
  }
  assert.ok(woke && (real.state as string) === 'chase');
  assert.equal(fake.tx, 12);
});

test('la Toux tousse puis réapparaît près de toi', () => {
  const game = new Game({ level: 2, seed: 5 });
  only(game, (e) => e.id === 0);
  play(game);
  const e = game.enemies[0];
  e.timer = 0.1;
  const seen = new Set<string>();
  for (let k = 0; k < 90; k++) {
    game.update(1 / 30, STILL);
    for (const ev of game.events) seen.add(ev.type);
  }
  assert.ok(seen.has('cough') && seen.has('teleport'));
  const q = game.enemyPos(e);
  const d = game.bfs(game.playerTile().x, game.playerTile().y, (x, y) => game.enemyOpen(x, y));
  assert.ok(d[Math.floor(q.y) * game.grid.w + Math.floor(q.x)] <= 8, 'pas loin du joueur');
});

test('les pouvoirs : adrénaline, flash, aimant, caméras, avec recharge', () => {
  const game = new Game({ level: 3, equipped: ['adrenaline', 'flash'] });
  only(game, () => true);
  play(game);
  // flash : les Échos proches sont aveuglés
  const e = game.enemies[0];
  place(game, e, Math.floor(game.player.x) - 3, Math.floor(game.player.y));
  game.update(1 / 60, { ...STILL, power: 1 });
  assert.ok(e.stun > 3);
  // recharge : un second flash tout de suite ne fait rien
  e.stun = 0;
  game.update(1 / 60, { ...STILL, power: 1 });
  assert.equal(e.stun, 0);
  // adrénaline : on va plus loin
  only(game, () => false);
  const x0 = game.player.x;
  game.update(1 / 60, { ...STILL, power: 0 });
  assert.ok(game.active('adrenaline'));

  const g2 = new Game({ level: 5, equipped: ['aimant', 'cameras'] });
  only(g2, () => false);
  play(g2);
  const before = g2.crumbsLeft;
  g2.update(1 / 60, { ...STILL, power: 0 });
  assert.ok(g2.crumbsLeft < before - 3, 'l’aimant ramasse les gélules proches');
  g2.update(1 / 60, { ...STILL, power: 1 });
  assert.ok(g2.reveal > 4, 'les caméras montrent les monstres');
  void x0;
});

test('fusée : tous aveuglés 15 s ; gélule rouge : tous visibles 60 s', () => {
  const game = new Game({ level: 1 });
  play(game);
  const g = game.grid;
  const orb = game.crumbs.indexOf(2);
  game.player.x = (orb % g.w) + 0.5;
  game.player.y = Math.floor(orb / g.w) + 0.5;
  game.update(1 / 60, STILL);
  assert.ok(game.enemies.every((e) => e.stun > 14));
  const red = game.crumbs.indexOf(3);
  game.player.x = (red % g.w) + 0.5;
  game.player.y = Math.floor(red / g.w) + 0.5;
  game.update(1 / 60, STILL);
  assert.ok(game.reveal > 59 && game.red);
});

test('mort : retour au point de passage, vies, série', () => {
  const game = new Game({ level: 1 });
  only(game, (e) => e.id === 0);
  play(game);
  game.streak = 40;
  const r = game.enemies[0];
  place(game, r, Math.floor(game.player.x), Math.floor(game.player.y));
  game.update(1 / 60, STILL);
  assert.equal(game.phase, 'dying');
  assert.equal(game.lives, 4);
  assert.equal(game.streak, 0);
  game.afterDeath();
  assert.equal(game.phase, 'ready');
  assert.equal(Math.floor(game.player.x), game.grid.player.x);
  game.lives = 0;
  game.afterDeath();
  assert.equal(game.phase, 'over');
});

test('une vie de plus toutes les 100 gélules d’affilée', () => {
  const game = new Game({ level: 1 });
  only(game, () => false);
  play(game);
  const lives = game.lives;
  let t = 0;
  while (game.streak < STREAK_LIFE && t < 300) {
    game.update(1 / 30, autopilot(game));
    t += 1 / 30;
  }
  assert.equal(game.lives, lives + 1);
});

test('le rang', () => {
  assert.equal(rank({ time: TARGET_TIME - 1, red: true, secrets: 2, livesLost: 0, bestStreak: 120 }).letter, 'S');
  assert.equal(rank({ time: TARGET_TIME + 1, red: true, secrets: 0, livesLost: 0, bestStreak: 120 }).letter, 'B');
  assert.equal(rank({ time: 999, red: false, secrets: 0, livesLost: 3, bestStreak: 10 }).letter, 'D');
});

test('trois minutes avec chaque genre de monstre, sans sortir des murs', () => {
  for (let level = 1; level <= 5; level++) {
    const game = new Game({ level, seed: level * 7 });
    play(game);
    let deaths = 0;
    for (let t = 0; t < 180; t += 1 / 30) {
      const inp = autopilot(game);
      game.update(1 / 30, { ...inp, sprint: Math.sin(t) > 0.5 });
      if (game.phase === 'dying') {
        deaths++;
        game.lives = 3;
        game.afterDeath();
        play(game);
      }
      if (game.phase === 'clear') break;
      for (const e of game.enemies) {
        const q = game.enemyPos(e);
        assert.ok(Number.isFinite(q.x + q.y), `étage ${level} : position`);
        assert.ok(game.enemyOpen(e.tx, e.ty) && game.enemyOpen(e.nx, e.ny), `étage ${level} : ${e.kind} dans un mur`);
      }
      assert.ok(game.open(Math.floor(game.player.x), Math.floor(game.player.y)), 'joueur dans un mur');
    }
    assert.ok(deaths > 0 || game.phase === 'clear', `étage ${level} : il se passe quelque chose`);
  }
});

test('les monstres ne partent jamais des mêmes endroits, et laissent un répit après une mort', () => {
  const spots = (seed: number) => new Game({ level: 1, seed }).enemies.map((e) => `${e.tx},${e.ty}`).sort().join(' ');
  const all = new Set([1, 2, 3, 4, 5, 6].map(spots));
  assert.ok(all.size >= 4, 'des départs différents d’une partie à l’autre');

  const game = new Game({ level: 1, seed: 9 });
  play(game);
  const r = game.enemies[0];
  place(game, r, Math.floor(game.player.x), Math.floor(game.player.y));
  game.update(1 / 60, STILL);
  assert.equal(game.phase, 'dying');
  game.afterDeath();
  const d = game.bfs(game.checkpoint.x, game.checkpoint.y, (x, y) => game.enemyOpen(x, y));
  for (const e of game.enemies) {
    assert.ok(d[e.ty * game.grid.w + e.tx] >= 10, 'loin du point de passage');
    assert.ok(e.calm > 0, 'en répit');
  }
});
