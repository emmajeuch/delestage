import { Game, DX, DY, type GameEvent } from './sim.ts';
import { World } from './world.ts';
import { Sound } from './audio.ts';
import { TILE, LAST_LEVEL, GHOSTS } from './rules.ts';
import { FLOORS } from './mazes.ts';

// --- réglages et records, gardés dans le navigateur ---
interface Settings {
  volume: number;
  sens: number;
  bright: number;
  fov: number;
  difficulty: 'douce' | 'normale' | 'cruelle';
  scares: 'normal' | 'reduced';
  map: boolean;
  controls: 'simple' | 'libres';
  quality: 'ultra' | 'haute' | 'normale';
}
const DEFAULTS: Settings = { volume: 0.8, sens: 1, bright: 1, fov: 75, difficulty: 'normale', scares: 'normal', map: true, controls: 'libres', quality: 'haute' };
const stored = JSON.parse(localStorage.getItem('delestage.settings') || '{}');
// version 3 : retour aux commandes souris + ZQSD par défaut (choix d'Emma du 2/12)
if ((stored.v ?? 0) < 3) delete stored.controls;
const settings: Settings & { v: number } = { ...DEFAULTS, ...stored, v: 3 };
const saveSettings = () => localStorage.setItem('delestage.settings', JSON.stringify(settings));
interface Rec {
  score: number;
  level: number;
  date: string;
}
const records: Rec[] = JSON.parse(localStorage.getItem('delestage.records') || '[]');
const best = () => records[0]?.score ?? 0;

const DIFF = { douce: { ghostSpeed: 0.88, fright: 1.5 }, normale: { ghostSpeed: 1, fright: 1 }, cruelle: { ghostSpeed: 1.08, fright: 0.7 } };

// --- éléments ---
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const world = new World(canvas);
const sound = new Sound();
await world.load();
let game = new Game({ seed: Date.now() % 100000 });
world.build(game);

type State = 'menu' | 'playing' | 'paused' | 'card' | 'over';
let state: State = 'menu';
let screenStack: string[] = ['menu'];
let yaw = Math.PI / 2;
let targetYaw = yaw; // commandes simples : le cap visé, au quart de tour
let turnReq = 0; // +1 gauche, -1 droite, en attente du prochain croisement
let turnReqT = 0;
let pitch = 0;
const keys = new Set<string>();
let cardAction: (() => void) | null = null;

// état de la peur
let flickerTime = 0;
let powerTarget = 1;
let lightningAt = 8;
let flashT = 0;
let sirenAt = 4;
let apparitionAt = 40;
let phantomT = 0;
let dyingT = 0;
let clearT = 0;
let stepDist = 0;
let bob = 0;
let msgT = 0;
let lastWon = false;

function show(id: string | null) {
  for (const s of document.querySelectorAll<HTMLElement>('.screen')) s.hidden = s.id !== id;
}

function message(text: string) {
  $('msg').textContent = text;
  $('msg').style.opacity = '1';
  msgT = 2.6;
}

function applySettings() {
  sound.setVolume(settings.volume);
  world.renderer.toneMappingExposure = settings.bright * 1.3;
  if (world.quality !== settings.quality) world.setQuality(settings.quality);
  $<HTMLSelectElement>('s-quality').value = settings.quality;
  world.camera.fov = settings.fov;
  world.camera.updateProjectionMatrix();
  $<HTMLInputElement>('s-volume').value = String(settings.volume);
  $<HTMLInputElement>('s-sens').value = String(settings.sens);
  $<HTMLInputElement>('s-bright').value = String(settings.bright);
  $<HTMLInputElement>('s-fov').value = String(settings.fov);
  $<HTMLSelectElement>('s-difficulty').value = settings.difficulty;
  $<HTMLSelectElement>('s-scares').value = settings.scares;
  $<HTMLInputElement>('s-map').checked = settings.map;
  $<HTMLSelectElement>('s-controls').value = settings.controls;
  $('card-keys').textContent =
    settings.controls === 'simple'
      ? '↑ avancer · ← → tourner au prochain croisement · ↓ demi-tour · Espace courir · M carte · Échap pause'
      : 'Clique pour viser à la souris · ZQSD marcher · Espace courir · M carte · Échap pause';
}

for (const id of ['s-volume', 's-sens', 's-bright', 's-fov', 's-difficulty', 's-scares', 's-map', 's-controls', 's-quality']) {
  $(id).addEventListener('input', () => {
    settings.volume = +$<HTMLInputElement>('s-volume').value;
    settings.sens = +$<HTMLInputElement>('s-sens').value;
    settings.bright = +$<HTMLInputElement>('s-bright').value;
    settings.fov = +$<HTMLInputElement>('s-fov').value;
    settings.difficulty = $<HTMLSelectElement>('s-difficulty').value as Settings['difficulty'];
    settings.scares = $<HTMLSelectElement>('s-scares').value as Settings['scares'];
    settings.map = $<HTMLInputElement>('s-map').checked;
    settings.controls = $<HTMLSelectElement>('s-controls').value as Settings['controls'];
    settings.quality = $<HTMLSelectElement>('s-quality').value as Settings['quality'];
    saveSettings();
    applySettings();
  });
}

$('creatures').innerHTML = GHOSTS.map((g) => `<li><b>${g.name[0].toUpperCase() + g.name.slice(1)}</b> : ${g.hint}</li>`).join('');

function renderRecords() {
  $('records-list').innerHTML = records.length
    ? records.map((r) => `<li>${r.score} points, étage ${r.level} (${r.date})</li>`).join('')
    : '<li>Personne n’est encore ressorti.</li>';
}

function go(where: string) {
  sound.start();
  switch (where) {
    case 'play':
      return newGame();
    case 'back':
      screenStack.pop();
      return show(screenStack[screenStack.length - 1]);
    case 'resume':
      return resume();
    case 'quit':
    case 'menu':
      return toMenu();
    case 'records':
      renderRecords();
    // fallthrough
    default:
      screenStack.push(where);
      show(where);
  }
}
document.querySelectorAll<HTMLButtonElement>('button[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go!)));

function lock() {
  if (settings.controls === 'simple') return;
  canvas.requestPointerLock?.()?.catch?.(() => {});
}

function newGame() {
  game = new Game({ ...DIFF[settings.difficulty], seed: Date.now() % 100000 });
  world.build(game);
  startFloor(true);
}

function startFloor(first: boolean) {
  const f = FLOORS[(game.level - 1) % FLOORS.length];
  state = 'card';
  msgT = 0.01;
  $('hud').hidden = true;
  $('card-title').textContent = `Étage ${game.level} sur ${LAST_LEVEL} — ${f.name}`;
  $('card-text').textContent = f.line;
  show('card');
  cardAction = () => {
    yaw = targetYaw = Math.PI / 2;
    turnReq = 0;
    pitch = 0;
    powerTarget = 1;
    world.power = 1;
    sound.setPower(1);
    sirenAt = first ? 3 : 6;
    apparitionAt = 35 + Math.random() * 25;
    play();
  };
}

function play() {
  state = 'playing';
  screenStack = [];
  show(null);
  $('hud').hidden = false;
  sound.resume();
  lock();
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  screenStack = ['pause'];
  show('pause');
  sound.suspend();
}

function resume() {
  sound.resume();
  play();
}

function toMenu() {
  state = 'menu';
  screenStack = ['menu'];
  $('hud').hidden = true;
  world.face.visible = false;
  $('fade').style.opacity = '0';
  document.exitPointerLock?.();
  game = new Game({ seed: 3 });
  world.build(game);
  sound.resume();
  show('menu');
}

function endGame(won: boolean) {
  state = 'over';
  $('hud').hidden = true;
  document.exitPointerLock?.();
  lastWon = won;
  const rec: Rec = { score: game.score, level: game.level, date: new Date().toLocaleDateString('fr-FR') };
  if (rec.score > 0) records.push(rec);
  records.sort((a, b) => b.score - a.score);
  records.length = Math.min(records.length, 5);
  localStorage.setItem('delestage.records', JSON.stringify(records));
  const rank = records.indexOf(rec);
  $('over-title').textContent = won ? 'Fin de l’alerte' : 'Garde terminée';
  $('over-text').textContent = won
    ? 'Le vent tombe. Les néons se rallument et ne s’éteignent plus. Quelqu’un descend l’escalier avec une lampe : l’équipe du matin.'
    : `On t’a retrouvé à l’étage ${game.level} (${FLOORS[(game.level - 1) % FLOORS.length].name}), la lampe encore allumée.`;
  $('over-score').textContent = `${game.score} points${rank === 0 ? ' : nouveau record' : rank > 0 ? ` : ${rank + 1}e record` : ''}.`;
  screenStack = ['over'];
  show('over');
}

// --- commandes ---
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Tab') e.preventDefault();
  if (state === 'card' && (e.code === 'Space' || e.code === 'Enter')) return continueCard();
  if (e.code === 'Space') e.preventDefault();
  if (state === 'playing' && !e.repeat && settings.controls === 'simple') {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') (turnReq = 1), (turnReqT = 3);
    if (e.code === 'ArrowRight' || e.code === 'KeyD') (turnReq = -1), (turnReqT = 3);
    if (e.code === 'ArrowDown' || e.code === 'KeyS') (targetYaw += Math.PI), (turnReq = 0);
  }
  if (state === 'playing' && e.code === 'KeyM') bigMap = !bigMap;
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (state === 'playing') pause();
    else if (state === 'paused' && e.code === 'KeyP') resume();
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => {
  keys.clear();
  pause();
});
$('card').addEventListener('click', () => continueCard());
function continueCard() {
  if (state !== 'card' || !cardAction) return;
  const a = cardAction;
  cardAction = null;
  sound.start();
  a();
}
canvas.addEventListener('click', () => {
  if (state === 'playing' && document.pointerLockElement !== canvas) lock();
});
document.addEventListener('pointerlockchange', () => {
  // Échap libère la souris : on met en pause
  if (document.pointerLockElement !== canvas && state === 'playing') pause();
});
addEventListener('mousemove', (e) => {
  if (state !== 'playing' || document.pointerLockElement !== canvas) return;
  if (settings.controls === 'libres') yaw -= e.movementX * 0.0022 * settings.sens;
  pitch = Math.max(-1.2, Math.min(1.2, pitch - e.movementY * 0.0022 * settings.sens));
});

function facing(a = yaw): number {
  const fx = -Math.sin(a);
  const fy = -Math.cos(a);
  return Math.abs(fx) > Math.abs(fy) ? (fx < 0 ? 1 : 3) : fy < 0 ? 0 : 2;
}

// --- cartes : la petite en bas à droite, la grande avec M (ou Tab maintenu) ---
let bigMap = false;
const EYES = ['#ff4d1a', '#56ff7a', '#bfe3ff', '#ffd23a'];
function paintMap(cv: HTMLCanvasElement, s: number) {
  const c = cv.getContext('2d')!;
  const g = game.grid;
  c.clearRect(0, 0, cv.width, cv.height);
  c.save();
  for (let y = 0; y < g.h; y++)
    for (let x = 0; x < g.w; x++) {
      const ch = g.cells[y * g.w + x];
      if (ch === '#') {
        c.fillStyle = '#3d362e';
        c.fillRect(x * s, y * s, s, s);
      } else if (ch === '-') {
        c.fillStyle = '#7b7f80';
        c.fillRect(x * s, y * s + s / 2 - 1, s, 2);
      }
      const k = game.crumbs[y * g.w + x];
      if (k === 1) {
        c.fillStyle = '#ff8a2a';
        const r = Math.max(1, s / 6);
        c.fillRect(x * s + s / 2 - r, y * s + s / 2 - r, r * 2, r * 2);
      } else if (k === 2) {
        c.fillStyle = '#ff2a10';
        c.beginPath();
        c.arc(x * s + s / 2, y * s + s / 2, s / 3.5, 0, Math.PI * 2);
        c.fill();
      }
    }
  if (game.bonus.active) {
    c.strokeStyle = '#fff';
    c.lineWidth = 1.5;
    c.strokeRect(g.player.x * s + 2, g.player.y * s + 2, s - 4, s - 4);
  }
  if (game.radar.active && Math.floor(time * 3) % 2 === 0) {
    c.fillStyle = '#4fb0ff';
    c.fillRect(game.radar.x * s + 1, game.radar.y * s + 1, s - 2, s - 2);
  }
  // les ennemis, seulement grâce au talkie
  if (game.reveal > 0 && (game.reveal > 2 || Math.floor(time * 6) % 2 === 0)) {
    game.ghosts.forEach((gh, i) => {
      if (gh.mode === 'house') return;
      const q = game.ghostPos(gh);
      c.fillStyle = gh.frightened ? '#e8e2d4' : gh.mode === 'eyes' ? '#666' : EYES[i];
      c.beginPath();
      c.arc(q.x * s, q.y * s, Math.max(2.5, s / 3), 0, Math.PI * 2);
      c.fill();
    });
  }
  c.translate(game.player.x * s, game.player.y * s);
  c.rotate(-yaw);
  c.fillStyle = '#e4dccb';
  const k = Math.max(0.5, s / 20);
  c.beginPath();
  c.moveTo(0, -9 * k);
  c.lineTo(6 * k, 7 * k);
  c.lineTo(-6 * k, 7 * k);
  c.fill();
  c.restore();
}
function drawMap() {
  const big = $<HTMLCanvasElement>('map');
  const small = $<HTMLCanvasElement>('minimap');
  const showBig = (bigMap || keys.has('Tab')) && state === 'playing';
  big.hidden = !showBig;
  small.hidden = !settings.map || showBig;
  if (showBig) paintMap(big, 20);
  else if (settings.map) paintMap(small, 9);
  const note = $('radar-note');
  note.hidden = game.reveal <= 0 || showBig || !settings.map;
  note.textContent = `Talkie : ${Math.ceil(game.reveal)} s`;
}

// --- apparitions ---
function tryApparition() {
  const d = facing();
  const t = game.playerTile();
  let n = 0;
  let x = t.x;
  let y = t.y;
  while (n < 8 && game.open(x + DX[d], y + DY[d])) {
    x += DX[d];
    y += DY[d];
    n++;
  }
  if (n < 4) return false;
  const ph = world.phantom.group;
  ph.position.set((x + 0.5) * TILE, 0, (y + 0.5) * TILE);
  ph.rotation.y = Math.atan2(-DX[d], -DY[d]);
  ph.visible = true;
  phantomT = 0.45;
  flickerTime = 0.6;
  sound.stinger();
  sound.whisper(Math.random() * 2 - 1);
  return true;
}

// --- évènements de la partie ---
const tileX = (i: number) => ((i % game.grid.w) + 0.5) * TILE;
const tileZ = (i: number) => (Math.floor(i / game.grid.w) + 0.5) * TILE;
function handle(e: GameEvent) {
  switch (e.type) {
    case 'crumb':
      world.eatCrumb(e.i);
      world.burstAt(tileX(e.i), 0.12, tileZ(e.i), 10, 0xff8a2a, { speed: 0.9, up: 1.2, life: 0.5, gravity: 4 });
      sound.crumb();
      break;
    case 'flare':
      world.eatCrumb(e.i);
      world.burstAt(tileX(e.i), 0.3, tileZ(e.i), 70, 0xff4a14, { speed: 2.5, up: 1.4, life: 0.9, gravity: 5 });
      sound.flare();
      if (e.seconds > 0) message('La fusée crache sa lumière rouge. Ils reculent.');
      break;
    case 'frightEnd':
      sound.frightEnd();
      break;
    case 'eat': {
      const q = game.ghostPos(game.ghosts[e.id]);
      world.burstAt(q.x * TILE, 1.2, q.y * TILE, 90, 0xe8dcc8, { speed: 1.6, up: 0.9, life: 1.6, gravity: -0.6, spread: 0.8 });
      world.burstAt(q.x * TILE, 1.0, q.y * TILE, 50, 0xff5a1a, { speed: 2.2, up: 1, life: 0.7, gravity: 5, spread: 0.5 });
      sound.eat();
      message(`${GHOSTS[e.id].name[0].toUpperCase() + GHOSTS[e.id].name.slice(1)} retourne à la morgue. +${e.points}`);
      break;
    }
    case 'mode':
      powerTarget = e.chase ? 0 : 1;
      flickerTime = e.chase ? 0.9 : 1.2;
      if (e.chase) {
        sound.powerCut();
        world.sparkLamps(game.player.x * TILE, game.player.y * TILE);
        message('Le courant saute.');
      } else {
        sound.powerOn();
        message('Le groupe électrogène repart.');
      }
      break;
    case 'bonusSpawn':
      sound.bonusSpawn();
      message('Quelque chose grésille là où tu es entré.');
      break;
    case 'bonusEat':
      sound.bonusEat();
      message(`Tu ramasses ${e.name}. +${e.value}`);
      break;
    case 'extraLife':
      sound.extraLife();
      message('Une vie de plus.');
      break;
    case 'death':
      dyingT = 0;
      sound.death();
      if (settings.scares === 'normal') {
        world.face.visible = true;
        world.face.scale.setScalar(0.4);
      }
      break;
    case 'radarSpawn':
      sound.bonusSpawn();
      message('Un talkie grésille quelque part sur l\u2019étage. Il clignote en bleu sur la carte.');
      break;
    case 'radarTake':
      sound.radio();
      message('La sécurité te lit les caméras : les quatre sont sur ta carte.');
      break;
    case 'radarGone':
      message('Le talkie s\u2019est tu.');
      break;
    case 'clear':
      clearT = 0;
      sound.levelClear();
      message('Plus une gélule par terre. L’ascenseur de service se remet à ronronner.');
      break;
  }
}

function updateHud() {
  $('hud-floor').textContent = `Étage ${game.level} — ${FLOORS[(game.level - 1) % FLOORS.length].name}`;
  $('hud-score').textContent = `${game.score}`;
  $('hud-best').textContent = `Record ${Math.max(best(), game.score)}`;
  $('hud-lives').textContent = '●'.repeat(Math.max(0, game.lives));
  $('hud-pills').textContent = `${game.crumbsLeft} gélules`;
  $('flare-bar').style.opacity = game.fright > 0 ? '1' : '0';
  $('flare-fill').style.width = `${game.frightLen ? (100 * game.fright) / game.frightLen : 0}%`;
  $('ready').textContent = game.phase === 'ready' ? 'Prêt' : '';
  $('lock-hint').hidden = settings.controls === 'simple' || document.pointerLockElement === canvas;
  const st = game.player.stamina / 3;
  $('run-bar').style.opacity = st < 0.99 ? '1' : '0';
  $('run-fill').style.width = `${st * 100}%`;
}

// --- boucle ---
let last = performance.now();
let time = 0;
world.renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  time += dt;
  if (canvas.width !== Math.floor(innerWidth * world.renderer.getPixelRatio())) world.resize(innerWidth, innerHeight);

  if (state === 'playing') frame(dt);
  else if (state === 'menu' || state === 'card' || state === 'over') {
    // le couloir derrière les menus
    yaw += dt * 0.05;
    world.power = state === 'over' && lastWon ? 1 : 0.15 + (Math.random() < 0.02 ? 0.5 : 0);
    world.update(game, dt, time, { flicker: 0, frightLeft: 0 });
    world.camera.rotation.set(0, yaw, 0);
    world.setFx({ aberration: 0.002, grain: 0.035, warp: 0, tintAmount: 0, time });
  }
  if (msgT > 0 && (msgT -= dt) <= 0) $('msg').style.opacity = '0';
  world.render();
});

function frame(dt: number) {
  // marcher
  let mx = 0;
  let my = 0;
  const sprint = keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight');
  if (settings.controls === 'simple') {
    // comme dans Pac-Man : on avance dans le couloir, le virage demandé se prend au prochain croisement
    const fwd = keys.has('ArrowUp') || keys.has('KeyW');
    if (turnReq) {
      const want = facing(targetYaw + (turnReq * Math.PI) / 2);
      const t = game.playerTile();
      const d = facing(targetYaw);
      const along = DX[d] !== 0 ? game.player.x - t.x - 0.5 : game.player.y - t.y - 0.5;
      const ahead = along * (DX[d] + DY[d]); // > 0 : déjà passé le milieu de la case
      if (!fwd || (game.open(t.x + DX[want], t.y + DY[want]) && ahead > -0.4 && ahead < 0.25)) {
        targetYaw += (turnReq * Math.PI) / 2;
        turnReq = 0;
      } else if ((turnReqT -= dt) <= 0) turnReq = 0;
    }
    const diff = targetYaw - yaw;
    yaw += Math.sign(diff) * Math.min(Math.abs(diff), dt * 9);
    if (fwd) {
      const d = facing(targetYaw);
      mx = DX[d];
      my = DY[d];
    }
  } else {
    const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const side = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    yaw += ((keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0)) * dt * 2.2;
    targetYaw = yaw;
    const fx = -Math.sin(yaw);
    const fy = -Math.cos(yaw);
    mx = fwd * fx + side * -fy;
    my = fwd * fy + side * fx;
  }
  const before = { x: game.player.x, y: game.player.y };
  game.update(dt, { mx, my, face: facing(targetYaw), sprint });
  for (const e of game.events) handle(e);
  const moved = Math.hypot(game.player.x - before.x, game.player.y - before.y);
  if (moved < 1) {
    stepDist += moved;
    bob += moved * (game.player.running ? 8 : 7);
  }
  if (stepDist > (game.player.running ? 0.95 : 0.75)) {
    stepDist = 0;
    sound.step();
  }

  // menace : l'ennemi actif le plus proche
  let nearest = 99;
  for (const g of game.ghosts) {
    if (g.mode !== 'active' || g.frightened) continue;
    const q = game.ghostPos(g);
    let dx = Math.abs(q.x - game.player.x);
    dx = Math.min(dx, game.grid.w - dx);
    nearest = Math.min(nearest, Math.hypot(dx, q.y - game.player.y));
  }
  const threat = Math.max(0, Math.min(1, 1 - nearest / 9));

  // lumière
  if (game.phase === 'play' || game.phase === 'ready') {
    if (flickerTime > 0) {
      flickerTime -= dt;
      world.power = Math.random() < 0.5 ? powerTarget : 1 - powerTarget;
    } else world.power = powerTarget;
  }
  if ((lightningAt -= dt) <= 0) {
    flashT = 0.5;
    lightningAt = 14 + Math.random() * 22;
    sound.thunder(0.4 + Math.random() * 2);
  }
  if (flashT > 0) {
    flashT -= dt;
    world.lightning = flashT > 0.35 || (flashT > 0.1 && flashT < 0.2) ? 1 : 0;
  } else world.lightning = 0;
  if (game.phase === 'play' && (sirenAt -= dt) <= 0) {
    sound.siren();
    sirenAt = 80 + Math.random() * 60;
  }
  if (settings.scares === 'normal' && game.phase === 'play' && game.chase && (apparitionAt -= dt) <= 0)
    apparitionAt = tryApparition() ? 40 + Math.random() * 40 : 3;
  if (phantomT > 0 && (phantomT -= dt) <= 0) world.phantom.group.visible = false;

  const flicker = Math.max(flickerTime > 0 ? 0.5 : 0, threat > 0.55 ? (threat - 0.55) * 0.6 : 0);
  world.update(game, dt, time, { flicker, frightLeft: game.fright });
  // l'image elle-même a peur : aberration et torsion quand l'un d'eux approche, rouge à la mort
  const dying = game.phase === 'dying' ? Math.min(1, dyingT * 2) : 0;
  world.setFx({
    aberration: 0.0015 + threat * threat * 0.02 + (flickerTime > 0 ? 0.008 : 0) + dying * 0.03,
    grain: 0.03 + threat * 0.05 + (1 - world.power) * 0.02,
    warp: threat > 0.6 ? (threat - 0.6) * 1.2 : 0,
    tintAmount: dying * 0.6 + (game.fright > 0 ? 0.12 : 0),
    tint: game.phase === 'dying' ? 0x9a0a00 : 0xff5a20,
    time,
  });
  // course : le champ de vision s'ouvre un peu
  const fovTarget = settings.fov + (game.player.running ? 7 : 0);
  if (Math.abs(world.camera.fov - fovTarget) > 0.05) {
    world.camera.fov += (fovTarget - world.camera.fov) * Math.min(1, dt * 6);
    world.camera.updateProjectionMatrix();
  }

  // caméra
  const shake = game.phase === 'dying' ? 0.03 : threat > 0.8 ? 0.004 : 0;
  world.camera.position.y += Math.sin(bob) * 0.035;
  world.camera.rotation.set(pitch + (Math.random() - 0.5) * shake, yaw + (Math.random() - 0.5) * shake, 0);

  sound.update(
    { x: game.player.x * TILE, z: game.player.y * TILE, yaw },
    game.ghosts.map((g) => {
      const q = game.ghostPos(g);
      return { x: q.x * TILE, z: q.y * TILE, mode: g.mode, frightened: g.frightened };
    }),
    threat,
    game.fright,
  );

  // mort
  if (game.phase === 'dying') {
    dyingT += dt;
    const killer = world.creatures[game.killer];
    if (killer && dyingT < 1.4) {
      // l'ennemi se plante devant toi
      const ax = -Math.sin(yaw);
      const az = -Math.cos(yaw);
      killer.group.position.set(world.camera.position.x + ax * 0.9, -0.35, world.camera.position.z + az * 0.9);
      killer.group.rotation.y = yaw;
    }
    $('hud').hidden = true;
    if (settings.scares === 'normal') {
      world.face.visible = dyingT < 1.3 && Math.random() > 0.08;
      world.face.scale.set(0.5 + Math.min(dyingT, 0.2) * 4.5, (0.5 + Math.min(dyingT, 0.2) * 4.5) * 1.15, 1);
      world.face.position.set((Math.random() - 0.5) * 0.03, (Math.random() - 0.5) * 0.03, -0.5);
    }
    $('fade').style.background = dyingT < 1.2 ? '#300' : '#000';
    $('fade').style.opacity = String(Math.min(1, dyingT / 1.6));
    if (dyingT > 2.2) {
      world.face.visible = false;
      game.afterDeath();
      if ((game.phase as string) === 'over') {
        $('fade').style.opacity = '0';
        return endGame(false);
      }
      powerTarget = 1;
      world.power = 1;
      sound.setPower(1);
      yaw = targetYaw = Math.PI / 2;
      turnReq = 0;
      pitch = 0;
      state = 'card';
      $('hud').hidden = true;
      $('fade').style.opacity = '0';
      $('card-title').textContent = game.lives > 1 ? `Il te reste ${game.lives} vies` : 'Dernière vie';
      $('card-text').textContent = `${GHOSTS[game.killer >= 0 ? game.killer : 0].name[0].toUpperCase() + GHOSTS[game.killer >= 0 ? game.killer : 0].name.slice(1)} t’a eu. Les gélules ramassées le restent.`;
      show('card');
      cardAction = play;
    }
  }

  // étage fini
  if (game.phase === 'clear') {
    clearT += dt;
    world.power = 1;
    if (clearT > 2.5) {
      if (game.level >= LAST_LEVEL) {
        game.nextLevel();
        return endGame(true);
      }
      game.nextLevel();
      world.build(game);
      startFloor(false);
    }
  }

  drawMap();
  updateHud();
}

applySettings();
show('menu');
addEventListener('resize', () => world.resize(innerWidth, innerHeight));
world.resize(innerWidth, innerHeight);

// pour les essais depuis la console
(window as unknown as { __delestage: unknown }).__delestage = {
  get game() {
    return game;
  },
  world,
  sound,
  get state() {
    return state;
  },
  setView(y: number, p = 0) {
    yaw = targetYaw = y;
    pitch = p;
  },
  keys,
  // fait avancer le jeu pas à pas (essais sans fenêtre visible)
  advance(seconds: number) {
    for (let t = 0; t < seconds && state === 'playing'; t += 1 / 30) {
      time += 1 / 30;
      frame(1 / 30);
    }
    world.render();
  },
};
