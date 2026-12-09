import { Game, DX, DY, type GameEvent } from './sim.ts';
import { World } from './world.ts';
import { Sound } from './audio.ts';
import * as R from './rules.ts';
import type { PowerId } from './rules.ts';
import { FLOORS } from './mazes.ts';

const { TILE, LAST_LEVEL, MONSTERS, POWERS, POWER_IDS } = R;

// --- réglages, gardés dans le navigateur ---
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
if ((stored.v ?? 0) < 3) delete stored.controls;
const settings: Settings & { v: number } = { ...DEFAULTS, ...stored, v: 3 };
const saveSettings = () => localStorage.setItem('delestage.settings', JSON.stringify(settings));
const DIFF = { douce: 0.8, normale: 0.92, cruelle: 1.05 };

// --- la progression (salle de garde) ---
interface Profile {
  unlocked: number;
  best: Record<number, { rank: string; time: number }>;
  points: number;
  upgrades: Partial<Record<PowerId, number>>;
  equipped: (PowerId | null)[];
}
const NEW_PROFILE: Profile = { unlocked: 1, best: {}, points: 0, upgrades: {}, equipped: [null, null] };
let profile: Profile = { ...structuredClone(NEW_PROFILE), ...JSON.parse(localStorage.getItem('delestage.profil') || '{}') };
const saveProfile = () => localStorage.setItem('delestage.profil', JSON.stringify(profile));
const unlockedPowers = () => POWER_IDS.filter((p) => POWERS[p].unlock <= profile.unlocked);
// un pouvoir qui vient de s'ouvrir s'équipe tout seul s'il reste une place
let autoSeen = new Set<PowerId>(JSON.parse(localStorage.getItem('delestage.vus') || '[]'));
function autoEquip() {
  for (const p of unlockedPowers()) {
    if (autoSeen.has(p)) continue;
    autoSeen.add(p);
    if (profile.equipped.includes(p)) continue;
    const free = profile.equipped.indexOf(null);
    if (free >= 0) profile.equipped[free] = p;
  }
  localStorage.setItem('delestage.vus', JSON.stringify([...autoSeen]));
}

// --- éléments ---
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const world = new World(canvas);
const sound = new Sound();
await world.load();
let game = new Game({ level: 1, seed: 3 });
world.build(game);

type State = 'menu' | 'playing' | 'paused' | 'card' | 'over' | 'result';
let state: State = 'menu';
let screenStack: string[] = ['menu'];
let yaw = Math.PI / 2;
let targetYaw = yaw; // commandes simples : le cap visé, au quart de tour
let turnReq = 0;
let turnReqT = 0;
let pitch = 0;
const keys = new Set<string>();
let cardAction: (() => void) | null = null;
let pendingPower: number | undefined;

// ambiance
let flickerTime = 0;
let powerTarget = 1;
let powerTimer = 35;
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
let radioT = 0;
let orbT = 0;
let warned10 = false;
let time = 0;

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function show(id: string | null) {
  for (const s of document.querySelectorAll<HTMLElement>('.screen')) s.hidden = s.id !== id;
}
function message(text: string) {
  $('msg').textContent = text;
  $('msg').style.opacity = '1';
  msgT = 2.6;
}
// le poste de sécurité, au talkie
function radio(text: string) {
  $('radio').textContent = `Sécurité : « ${text} »`;
  $('radio').style.opacity = '1';
  radioT = 5;
}

function applySettings() {
  sound.setVolume(settings.volume);
  world.renderer.toneMappingExposure = settings.bright * 1.3;
  if (world.quality !== settings.quality) world.setQuality(settings.quality);
  world.camera.fov = settings.fov;
  world.camera.updateProjectionMatrix();
  $<HTMLSelectElement>('s-quality').value = settings.quality;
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
      ? '↑ avancer · ← → tourner au prochain croisement · ↓ demi-tour · Espace courir · A / E pouvoirs · M carte · Échap pause'
      : 'Clique pour viser · ZQSD marcher · Espace courir · clic gauche / A et clic droit / E : pouvoirs · R demi-tour · M carte · Échap pause';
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

$('creatures').innerHTML = (Object.keys(MONSTERS) as R.Kind[]).map((k) => `<li><b>${cap(MONSTERS[k].name)}</b> : ${MONSTERS[k].hint}</li>`).join('');

// --- salle de garde ---
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function renderHub() {
  autoEquip();
  saveProfile();
  $('hub-points').textContent = `Points d'amélioration : ${profile.points}`;
  $('hub-floors').innerHTML = FLOORS.slice(0, LAST_LEVEL)
    .map((f, i) => {
      const n = i + 1;
      const b = profile.best[n];
      if (n > profile.unlocked) return `<li class="locked"><span class="rank">·</span>Étage ${n} — fermé</li>`;
      return `<li><span class="rank">${b?.rank ?? '–'}</span><span>Étage ${n} — ${f.name}${b ? ` <small>(${fmt(b.time)})</small>` : ''}</span><button class="small" data-floor="${n}">Jouer</button></li>`;
    })
    .join('');
  const pw = unlockedPowers();
  $('hub-powers').innerHTML = pw.length
    ? pw
        .map((id) => {
          const lv = profile.upgrades[id] ?? 0;
          const on = profile.equipped.includes(id);
          return `<li><span class="pw-name">${POWERS[id].name}</span><span class="pw-level">niveau ${lv + 2}</span>
            <button class="small ${on ? 'on' : ''}" data-equip="${id}">${on ? 'Équipé' : 'Équiper'}</button>
            ${lv < R.MAX_UPGRADE ? `<button class="small" data-up="${id}" ${profile.points < 1 ? 'disabled' : ''}>Améliorer (1 point)</button>` : '<small>au maximum</small>'}</li>
            <li><small>${POWERS[id].desc}</small></li>`;
        })
        .join('')
    : '<li><small>Ton premier pouvoir s’ouvre avant l’étage 2.</small></li>';
}
$('hub').addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest('button');
  if (!b) return;
  if (b.dataset.floor) return startFloor(+b.dataset.floor);
  const eq = b.dataset.equip as PowerId | undefined;
  if (eq) {
    const at = profile.equipped.indexOf(eq);
    if (at >= 0) profile.equipped[at] = null;
    else {
      const free = profile.equipped.indexOf(null);
      profile.equipped[free >= 0 ? free : 1] = eq;
    }
    return renderHub();
  }
  const up = b.dataset.up as PowerId | undefined;
  if (up && profile.points >= 1) {
    profile.points--;
    profile.upgrades[up] = (profile.upgrades[up] ?? 0) + 1;
    renderHub();
  }
});

function go(where: string) {
  sound.start();
  switch (where) {
    case 'hub':
      document.exitPointerLock?.();
      state = 'menu';
      $('hud').hidden = true;
      screenStack = ['menu', 'hub'];
      renderHub();
      return show('hub');
    case 'back':
      screenStack.pop();
      return show(screenStack[screenStack.length - 1]);
    case 'resume':
      return resume();
    case 'restart':
      return startFloor(game.level);
    case 'next':
      return startFloor(Math.min(game.level + 1, LAST_LEVEL));
    case 'menu':
      return toMenu();
    case 'reset':
      if (!confirm('Effacer toute la progression (étages, rangs, pouvoirs) ?')) return;
      profile = structuredClone(NEW_PROFILE);
      autoSeen = new Set();
      renderHub();
      return;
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

function startFloor(n: number) {
  autoEquip();
  saveProfile();
  game = new Game({ level: n, equipped: profile.equipped, upgrades: profile.upgrades, enemySpeed: DIFF[settings.difficulty], seed: Date.now() % 100000 });
  world.build(game);
  const f = FLOORS[(n - 1) % FLOORS.length];
  const kind = R.FLOOR_ENEMIES[(n - 1) % R.FLOOR_ENEMIES.length][0].kind;
  const fresh = POWER_IDS.find((p) => POWERS[p].unlock === n);
  state = 'card';
  msgT = 0.01;
  warned10 = false;
  $('hud').hidden = true;
  $('card-title').textContent = `Étage ${n} sur ${LAST_LEVEL} — ${f.name}`;
  $('card-text').innerHTML = `${f.line}<br><br><b>${cap(MONSTERS[kind].name)}</b> : ${MONSTERS[kind].hint}${
    fresh ? `<br><br>Nouveau pouvoir : <b>${POWERS[fresh].name}</b>. ${POWERS[fresh].desc}` : ''
  }`;
  show('card');
  cardAction = () => {
    yaw = targetYaw = Math.PI / 2;
    turnReq = 0;
    pitch = 0;
    powerTarget = 1;
    powerTimer = 30 + Math.random() * 15;
    world.power = 1;
    sound.setPower(1);
    sirenAt = 4;
    apparitionAt = 35 + Math.random() * 25;
    orbT = 0;
    play();
    radio(n === 1 ? 'Ramasse les gélules, toutes. Après, on verra pour la pharmacie.' : 'Même chose. Toutes les gélules, puis la clé.');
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
  game = new Game({ level: 1, seed: 3 });
  world.build(game);
  sound.resume();
  show('menu');
}

function finishFloor() {
  state = 'result';
  $('hud').hidden = true;
  document.exitPointerLock?.();
  const st = game.stats();
  const r = R.rank(st);
  const n = game.level;
  const prev = profile.best[n];
  const order = 'SABCD';
  if (!prev || order.indexOf(r.letter) < order.indexOf(prev.rank) || (r.letter === prev.rank && st.time < prev.time)) profile.best[n] = { rank: r.letter, time: st.time };
  profile.points += r.skill;
  const before = profile.unlocked;
  profile.unlocked = Math.max(profile.unlocked, Math.min(n + 1, LAST_LEVEL));
  autoEquip();
  saveProfile();
  $('result-title').textContent = `Étage ${n} — ${FLOORS[(n - 1) % FLOORS.length].name}`;
  $('result-rank').textContent = r.letter;
  const line = (a: string, b: string, ok: boolean) => `<li><span>${a}</span><span style="color:${ok ? '#ff9a5c' : '#5c564d'}">${b}</span></li>`;
  $('result-lines').innerHTML = [
    line(`Temps ${fmt(st.time)} (objectif ${fmt(R.TARGET_TIME)})`, st.time <= R.TARGET_TIME ? '+40' : '0', st.time <= R.TARGET_TIME),
    line('Gélule rouge', st.red ? '+10' : '0', st.red),
    line(`Objets perdus : ${st.secrets} sur 2`, `+${Math.min(2, st.secrets) * 5}`, st.secrets > 0),
    line(`Vies perdues : ${st.livesLost}`, st.livesLost === 0 ? '+20' : '0', st.livesLost === 0),
    line(`Plus longue série : ${st.bestStreak}`, st.bestStreak >= R.STREAK_LIFE ? '+20' : '0', st.bestStreak >= R.STREAK_LIFE),
    line('Points d’amélioration gagnés', `+${r.skill}`, true),
  ].join('');
  const fresh = POWER_IDS.find((p) => POWERS[p].unlock === n + 1);
  $('result-text').textContent =
    n >= LAST_LEVEL
      ? 'Le groupe électrogène se tait. Les néons se rallument et ne s’éteignent plus. Quelqu’un descend l’escalier avec une lampe : l’équipe du matin.'
      : profile.unlocked > before && fresh
        ? `Nouveau pouvoir pour l’étage ${n + 1} : ${POWERS[fresh].name}.`
        : '';
  $('result-next').hidden = n >= LAST_LEVEL;
  screenStack = ['result'];
  show('result');
}

function gameOver() {
  state = 'over';
  $('hud').hidden = true;
  document.exitPointerLock?.();
  $('over-title').textContent = 'Garde terminée';
  $('over-text').textContent = `On t’a retrouvé à l’étage ${game.level} (${FLOORS[(game.level - 1) % FLOORS.length].name}), la lampe encore allumée.`;
  screenStack = ['over'];
  show('over');
}

// --- commandes ---
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
  if (state === 'card' && (e.code === 'Space' || e.code === 'Enter')) return continueCard();
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (state === 'playing') pause();
    else if (state === 'paused' && e.code === 'KeyP') resume();
  }
  if (state !== 'playing' || e.repeat) return;
  if (e.code === 'KeyQ') pendingPower = 0; // la touche A d'un clavier AZERTY
  if (e.code === 'KeyE') pendingPower = 1;
  if (e.code === 'KeyR') turnAround();
  if (e.code === 'KeyM') bigMap = !bigMap;
  if (settings.controls === 'simple') {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') (turnReq = 1), (turnReqT = 3);
    if (e.code === 'ArrowRight' || e.code === 'KeyD') (turnReq = -1), (turnReqT = 3);
    if (e.code === 'ArrowDown' || e.code === 'KeyS') (targetYaw += Math.PI), (turnReq = 0);
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => {
  keys.clear();
  pause();
});
function turnAround() {
  if (settings.controls === 'simple') targetYaw += Math.PI;
  else yaw += Math.PI;
}
canvas.addEventListener('mousedown', (e) => {
  if (state !== 'playing') return;
  if (settings.controls === 'libres' && document.pointerLockElement !== canvas) return lock();
  if (e.button === 0) pendingPower = 0;
  if (e.button === 2) pendingPower = 1;
  if (e.button === 1) {
    e.preventDefault();
    turnAround();
  }
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
$('card').addEventListener('click', () => continueCard());
function continueCard() {
  if (state !== 'card' || !cardAction) return;
  const a = cardAction;
  cardAction = null;
  sound.start();
  a();
}
document.addEventListener('pointerlockchange', () => {
  // Échap libère la souris : on met en pause
  if (document.pointerLockElement !== canvas && state === 'playing' && settings.controls === 'libres') pause();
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
      } else if (ch === '-' && game.act === 1) {
        c.fillStyle = '#ff6a1e';
        c.fillRect(x * s, y * s + s / 2 - 1, s, 2);
      }
      const k = game.crumbs[y * g.w + x];
      if (k === 1) {
        c.fillStyle = '#ff8a2a';
        const r = Math.max(1, s / 6);
        c.fillRect(x * s + s / 2 - r, y * s + s / 2 - r, r * 2, r * 2);
      } else if (k) {
        c.fillStyle = k === 3 ? '#ff2020' : '#ff6a1e';
        c.beginPath();
        c.arc(x * s + s / 2, y * s + s / 2, s / 3, 0, Math.PI * 2);
        c.fill();
      }
    }
  const blink = Math.floor(time * 3) % 2 === 0;
  if (game.act === 2 && blink) {
    c.fillStyle = '#ffd27a';
    c.fillRect(game.key.x * s + 2, game.key.y * s + 2, s - 4, s - 4);
  }
  if (game.act === 3 && blink) {
    c.fillStyle = '#5cff8a';
    c.fillRect(g.player.x * s + 1, g.player.y * s + 1, s - 2, s - 2);
  }
  // les monstres, seulement quand la sécurité les voit
  if (game.reveal > 0 && (game.reveal > 2 || blink))
    for (const e of game.enemies) {
      if (e.fake) continue;
      const q = game.enemyPos(e);
      c.fillStyle = e.kind === 'disj' ? '#ffb030' : e.stun > 0 ? '#e8e2d4' : '#ff3a2a';
      c.beginPath();
      c.arc(q.x * s, q.y * s, Math.max(2.5, s / 3), 0, Math.PI * 2);
      c.fill();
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
      if (!warned10 && game.crumbsLeft <= 10 && game.act === 1) {
        warned10 = true;
        radio('Plus que dix. La flèche en haut de l’écran te montre la plus proche.');
      }
      break;
    case 'orb':
      world.eatCrumb(e.i);
      world.burstAt(tileX(e.i), 0.3, tileZ(e.i), 70, 0xff4a14, { speed: 2.5, up: 1.4, life: 0.9, gravity: 5 });
      sound.flare();
      orbT = R.ORB_STUN;
      message('La fusée crache sa lumière rouge. Ils sont aveuglés quinze secondes.');
      break;
    case 'red':
      world.eatCrumb(e.i);
      sound.radio();
      radio('Je t’ai remis les caméras. Je te les montre, une minute. Profites-en.');
      break;
    case 'secret':
      sound.bonusEat();
      message(`Tu ramasses ${e.name}.`);
      break;
    case 'streakLife':
      sound.extraLife();
      message(`${R.STREAK_LIFE} gélules sans tomber : une vie de plus.`);
      break;
    case 'frenzy':
      sound.frenzy();
      powerTarget = 0;
      flickerTime = 1.2;
      sound.powerCut();
      world.sparkLamps(game.player.x * TILE, game.player.y * TILE);
      radio('La grille de la pharmacie est ouverte. Eux aussi ont entendu. Prends la clé, vite.');
      break;
    case 'key':
      sound.key();
      radio(game.level >= 2 ? 'Tu as la clé ? Alors cours. Le Disjoncteur est réveillé. Ascenseur, colonne verte.' : 'La clé. File à l’ascenseur, la colonne verte, là où tu es entré.');
      break;
    case 'disj':
      flickerTime = 1.5;
      break;
    case 'clear':
      clearT = 0;
      sound.elevator();
      message('Les portes de l’ascenseur se referment.');
      break;
    case 'wake':
      sound.shriek(e.id);
      break;
    case 'cough':
      sound.coughAt(e.id);
      break;
    case 'teleport':
      sound.whisper(Math.random() * 2 - 1);
      break;
    case 'throw':
      sound.throwAt(e.id);
      break;
    case 'hit':
      sound.hit();
      break;
    case 'power':
      sound.power(e.id);
      if (e.id === 'flash') {
        $('fade').style.background = '#fff';
        $('fade').style.opacity = '0.8';
        setTimeout(() => ($('fade').style.opacity = '0'), 120);
      }
      if (e.id === 'cameras') radio('Caméras. Ceux en rouge sont les vrais.');
      break;
    case 'magnet':
      for (const i of e.i) {
        world.eatCrumb(i);
        world.burstAt(tileX(i), 0.3, tileZ(i), 4, 0x7fb8ff, { speed: 0.6, up: 1.5, life: 0.5, gravity: 2 });
      }
      break;
    case 'death':
      dyingT = 0;
      sound.death();
      if (settings.scares === 'normal') {
        world.face.visible = true;
        world.face.scale.setScalar(0.4);
      }
      break;
  }
}

function updateHud() {
  $('hud-floor').textContent = `Étage ${game.level} — ${FLOORS[(game.level - 1) % FLOORS.length].name}`;
  $('hud-objective').textContent =
    game.act === 1 ? 'Ramasse toutes les gélules' : game.act === 2 ? 'Prends la clé dans la pharmacie' : 'Rejoins l’ascenseur (colonne verte)';
  $('hud-time').textContent = fmt(game.time);
  $('hud-lives').textContent = '●'.repeat(Math.max(0, game.lives));
  $('hud-pills').textContent = `${game.crumbsLeft} gélules`;
  $('hud-streak').textContent = game.streak >= 10 ? `série ${game.streak}` : '';
  for (const k of [0, 1]) {
    const pw = game.powers[k];
    const el = $(`slot${k}`);
    el.classList.toggle('empty', !pw);
    (el.querySelector('.name') as HTMLElement).textContent = pw ? POWERS[pw.id].name : '—';
    if (!pw) continue;
    const max = POWERS[pw.id].cd[profile.upgrades[pw.id] ?? 0];
    (el.querySelector('.cool') as HTMLElement).style.width = `${(100 * pw.cd) / max}%`;
    el.classList.toggle('ready', pw.cd <= 0);
    el.classList.toggle('active', pw.active > 0);
  }
  const st = game.player.stamina / R.STAMINA;
  $('run-bar').style.opacity = st < 0.99 ? '1' : '0';
  $('run-fill').style.width = `${st * 100}%`;
  $('reveal-note').hidden = game.reveal <= 0;
  $('reveal-note').textContent = `Caméras : ${Math.ceil(game.reveal)} s`;
  $('ready').textContent = game.phase === 'ready' ? 'Prêt' : '';
  $('lock-hint').hidden = settings.controls === 'simple' || document.pointerLockElement === canvas;
  $('stun-veil').style.opacity = game.player.stun > 0 ? '1' : '0';
  // flèche : la gélule la plus proche quand il en reste peu, la clé, puis l'ascenseur
  let goal: { x: number; y: number } | null = null;
  if (game.act === 2) goal = game.key;
  else if (game.act === 3) goal = game.grid.player;
  else if (game.crumbsLeft <= 10) {
    let best = Infinity;
    game.crumbs.forEach((c, i) => {
      if (!c) return;
      const x = i % game.grid.w;
      const y = Math.floor(i / game.grid.w);
      const d = game.dist(x + 0.5, y + 0.5, game.player.x, game.player.y);
      if (d < best) {
        best = d;
        goal = { x, y };
      }
    });
  }
  const arrow = $('arrow');
  arrow.hidden = !goal;
  if (goal) {
    const g2: { x: number; y: number } = goal;
    const ang = Math.atan2(-(g2.x + 0.5 - game.player.x), -(g2.y + 0.5 - game.player.y));
    arrow.style.transform = `rotate(${-(ang - yaw)}rad)`;
  }
}

// --- boucle ---
let last = performance.now();
world.renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  time += dt;
  if (canvas.width !== Math.floor(innerWidth * world.renderer.getPixelRatio())) world.resize(innerWidth, innerHeight);

  if (state === 'playing') frame(dt);
  else if (state === 'menu' || state === 'card' || state === 'over' || state === 'result') {
    // le couloir derrière les menus
    yaw += dt * 0.05;
    world.power = state === 'result' && game.level >= LAST_LEVEL ? 1 : 0.15 + (Math.random() < 0.02 ? 0.5 : 0);
    world.update(game, dt, time, { flicker: 0, frightLeft: 0 });
    world.camera.rotation.set(0, yaw, 0);
    world.setFx({ aberration: 0.002, grain: 0.035, warp: 0, tintAmount: 0, time });
  }
  if (msgT > 0 && (msgT -= dt) <= 0) $('msg').style.opacity = '0';
  if (radioT > 0 && (radioT -= dt) <= 0) $('radio').style.opacity = '0';
  world.render();
});

function frame(dt: number) {
  // marcher
  let mx = 0;
  let my = 0;
  const sprint = keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight');
  if (settings.controls === 'simple') {
    // le virage demandé se prend au prochain croisement
    const fwd = keys.has('ArrowUp') || keys.has('KeyW');
    if (turnReq) {
      const want = facing(targetYaw + (turnReq * Math.PI) / 2);
      const t = game.playerTile();
      const d = facing(targetYaw);
      const along = DX[d] !== 0 ? game.player.x - t.x - 0.5 : game.player.y - t.y - 0.5;
      const ahead = along * (DX[d] + DY[d]);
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
  const aspect = innerWidth / innerHeight;
  const hfov = 2 * Math.atan(Math.tan((world.camera.fov * Math.PI) / 360) * aspect);
  const before = { x: game.player.x, y: game.player.y };
  game.update(dt, { mx, my, yaw, hfov, sprint, power: pendingPower });
  pendingPower = undefined;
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

  // menace : le monstre éveillé le plus proche
  let nearest = 99;
  for (const e of game.enemies) {
    if (e.fake || e.stun > 0 || e.state === 'dormant') continue;
    const q = game.enemyPos(e);
    nearest = Math.min(nearest, game.dist(q.x, q.y, game.player.x, game.player.y));
  }
  const threat = Math.max(0, Math.min(1, 1 - nearest / 9));

  // lumière : délestages pendant l'acte 1, noir et alarme ensuite
  if (game.phase === 'play' && game.act === 1 && (powerTimer -= dt) <= 0) {
    powerTarget = powerTarget ? 0 : 1;
    powerTimer = powerTarget ? 30 + Math.random() * 15 : 12 + Math.random() * 8;
    flickerTime = powerTarget ? 1.2 : 0.9;
    if (powerTarget) {
      sound.powerOn();
      message('Le groupe électrogène repart.');
    } else {
      sound.powerCut();
      world.sparkLamps(game.player.x * TILE, game.player.y * TILE);
      message('Le courant saute.');
    }
  }
  if (game.act >= 2) powerTarget = 0;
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
    sirenAt = game.act === 3 ? 14 : 80 + Math.random() * 60;
  }
  if (settings.scares === 'normal' && game.phase === 'play' && powerTarget === 0 && (apparitionAt -= dt) <= 0)
    apparitionAt = tryApparition() ? 40 + Math.random() * 40 : 3;
  if (phantomT > 0 && (phantomT -= dt) <= 0) world.phantom.group.visible = false;
  if (orbT > 0) orbT = Math.max(0, orbT - dt);

  const flicker = Math.max(flickerTime > 0 ? 0.5 : 0, threat > 0.55 ? (threat - 0.55) * 0.6 : 0);
  world.update(game, dt, time, { flicker, frightLeft: orbT });
  const dying = game.phase === 'dying' ? Math.min(1, dyingT * 2) : 0;
  const alarm = game.act >= 2 ? 0.1 + 0.08 * Math.sin(time * (game.act === 3 ? 6 : 2.5)) : 0;
  world.setFx({
    aberration: 0.0015 + threat * threat * 0.02 + (flickerTime > 0 ? 0.008 : 0) + dying * 0.03 + (game.player.stun > 0 ? 0.02 : 0),
    grain: 0.03 + threat * 0.05 + (1 - world.power) * 0.02,
    warp: Math.max(threat > 0.6 ? (threat - 0.6) * 1.2 : 0, game.player.stun > 0 ? 0.6 : 0),
    tintAmount: dying * 0.6 + alarm + (orbT > 0 ? 0.1 : 0),
    tint: game.phase === 'dying' || game.act >= 2 ? 0x9a0a00 : 0xff5a20,
    time,
  });
  // course et adrénaline : le champ de vision s'ouvre
  const fovTarget = settings.fov + (game.player.running ? 7 : 0) + (game.active('adrenaline') ? 8 : 0);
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
    game.enemies.map((e) => {
      const q = game.enemyPos(e);
      return { x: q.x * TILE, z: q.y * TILE, kind: e.kind, state: e.state, stun: e.stun > 0, fake: e.fake, moving: e.state !== 'dormant' && !(e.kind === 'echo' && e.seen) };
    }),
    threat,
    orbT,
  );

  // mort
  if (game.phase === 'dying') {
    dyingT += dt;
    const killer = world.creatures[game.killer];
    if (killer && dyingT < 1.4) {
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
      const killerKind = game.enemies[game.killer]?.kind ?? 'roue';
      game.afterDeath();
      $('fade').style.opacity = '0';
      if ((game.phase as string) === 'over') return gameOver();
      yaw = targetYaw = Math.PI / 2;
      turnReq = 0;
      pitch = 0;
      orbT = 0;
      state = 'card';
      $('hud').hidden = true;
      $('card-title').textContent = game.lives > 1 ? `Il te reste ${game.lives} vies` : 'Dernière vie';
      $('card-text').textContent = `${cap(MONSTERS[killerKind].name)} t’a eu. Tu repars ${game.act === 1 ? 'de l’ascenseur' : 'de la porte de la pharmacie'} ; les gélules ramassées le restent.`;
      show('card');
      cardAction = play;
    }
  }

  // étage fini
  if (game.phase === 'clear') {
    clearT += dt;
    world.power = 1;
    $('fade').style.background = '#000';
    $('fade').style.opacity = String(Math.min(1, clearT / 2));
    if (clearT > 2.5) {
      $('fade').style.opacity = '0';
      return finishFloor();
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
  get profile() {
    return profile;
  },
  setView(y: number, p = 0) {
    yaw = targetYaw = y;
    pitch = p;
  },
  keys,
  startFloor,
  usePower(k: number) {
    pendingPower = k;
  },
  continueCard,
  // fait avancer le jeu pas à pas (essais sans fenêtre visible)
  advance(seconds: number) {
    for (let t = 0; t < seconds && state === 'playing'; t += 1 / 30) {
      time += 1 / 30;
      frame(1 / 30);
    }
    world.render();
  },
};
