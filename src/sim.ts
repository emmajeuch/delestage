// La partie, sans rendu : labyrinthe, joueur, ennemis, score. Testable avec node.
import { FLOORS, parse, type Grid } from './mazes.ts';
import * as R from './rules.ts';

// Ordre des directions = ordre de priorité en cas d'égalité : haut, gauche, bas, droite.
export const DX = [0, -1, 0, 1];
export const DY = [-1, 0, 1, 0];
const opp = (d: number) => (d + 2) % 4;

export type GhostMode = 'house' | 'leaving' | 'active' | 'eyes';
export interface Ghost {
  id: number;
  tx: number;
  ty: number;
  dir: number;
  prog: number; // 0..1 entre le centre de (tx, ty) et la case suivante
  mode: GhostMode;
  frightened: boolean;
  dots: number;
  corner: { x: number; y: number };
}

export type GameEvent =
  | { type: 'crumb'; i: number }
  | { type: 'flare'; seconds: number; i: number }
  | { type: 'eat'; id: number; points: number }
  | { type: 'death'; id: number }
  | { type: 'clear' }
  | { type: 'bonusSpawn' }
  | { type: 'bonusEat'; name: string; value: number }
  | { type: 'bonusGone' }
  | { type: 'extraLife' }
  | { type: 'mode'; chase: boolean }
  | { type: 'frightEnd' }
  | { type: 'release'; id: number }
  | { type: 'revive'; id: number }
  | { type: 'radarSpawn' }
  | { type: 'radarTake' }
  | { type: 'radarGone' };

export type Phase = 'ready' | 'play' | 'dying' | 'clear' | 'over' | 'won';

export interface Options {
  ghostSpeed: number; // multiplicateur de difficulté
  fright: number; // multiplicateur de la durée de la fusée
  seed: number;
}

export interface Input {
  mx: number; // déplacement voulu, en cases (repère du plan), longueur <= 1
  my: number;
  face: number; // direction regardée (0..3), sert quand on ne bouge pas
  sprint?: boolean;
}

export const READY_TIME = 2.5;
const RADIUS = 0.3;

export class Game {
  level = 1;
  score = 0;
  lives = R.START_LIVES;
  extraGiven = false;
  grid!: Grid;
  crumbs!: Uint8Array; // 1 gélule, 2 fusée
  crumbTotal = 0;
  crumbsLeft = 0;
  eaten = 0;
  ratio = 1;
  phase: Phase = 'ready';
  phaseTime = 0;
  player = { x: 0, y: 0, dir: 1, stamina: R.STAMINA, running: false };
  ghosts: Ghost[] = [];
  modeIndex = 0;
  modeTime = 0;
  fright = 0;
  frightLen = 0;
  combo = 0;
  globalRelease = false;
  globalDots = 0;
  idle = 0;
  elroySuspended = false;
  bonus = { active: false, time: 0 };
  radar = { active: false, time: 0, x: 0, y: 0 };
  reveal = 0;
  killer = -1;
  events: GameEvent[] = [];
  opts: Options;
  private seed: number;

  constructor(opts: Partial<Options> = {}) {
    this.opts = { ghostSpeed: 1, fright: 1, seed: 1, ...opts };
    this.seed = this.opts.seed >>> 0;
    this.loadLevel(1);
  }

  rng(): number {
    // mulberry32
    let t = (this.seed = (this.seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  get floor() {
    return FLOORS[(this.level - 1) % FLOORS.length];
  }

  loadLevel(level: number) {
    this.level = level;
    this.grid = parse(this.floor.rows);
    const g = this.grid;
    this.crumbs = new Uint8Array(g.w * g.h);
    this.crumbTotal = 0;
    g.cells.forEach((c, i) => {
      if (c === '.' || c === 'o') {
        this.crumbs[i] = c === '.' ? 1 : 2;
        this.crumbTotal++;
      }
    });
    this.crumbsLeft = this.crumbTotal;
    this.eaten = 0;
    this.ratio = this.crumbTotal / R.ORIGINAL_DOTS;
    this.globalRelease = false;
    this.elroySuspended = false;
    this.resetPositions();
  }

  resetPositions() {
    const g = this.grid;
    this.player = { x: g.player.x + 0.5, y: g.player.y + 0.5, dir: 1, stamina: R.STAMINA, running: false };
    const mid = g.house[Math.floor(g.house.length / 2)];
    const homes = [g.ghostStart, mid, g.house[0], g.house[g.house.length - 1]];
    const corners = [
      { x: g.w - 2, y: -3 },
      { x: 1, y: -3 },
      { x: g.w, y: g.h + 1 },
      { x: -1, y: g.h + 1 },
    ];
    this.ghosts = homes.map((p, id) => ({
      id,
      tx: p.x,
      ty: p.y,
      dir: id === 0 ? 1 : 0,
      prog: 0,
      mode: id === 0 ? 'active' : 'house',
      frightened: false,
      dots: 0,
      corner: corners[id],
    }));
    this.modeIndex = 0;
    this.modeTime = 0;
    this.fright = 0;
    this.combo = 0;
    this.idle = 0;
    this.bonus = { active: false, time: 0 };
    this.radar = { active: false, time: 0, x: 0, y: 0 };
    this.reveal = 0;
    this.killer = -1;
    this.setPhase('ready');
  }

  setPhase(p: Phase) {
    this.phase = p;
    this.phaseTime = 0;
  }

  // Appelé par l'interface après l'animation de mort.
  afterDeath() {
    if (this.lives <= 0) return this.setPhase('over');
    this.resetPositions();
    this.globalRelease = true;
    this.globalDots = 0;
    this.elroySuspended = true;
  }

  // Appelé par l'interface après l'écran de fin d'étage.
  nextLevel() {
    if (this.level >= R.LAST_LEVEL) return this.setPhase('won');
    this.loadLevel(this.level + 1);
  }

  get chase(): boolean {
    return this.modeIndex % 2 === 1;
  }

  cell(x: number, y: number): string {
    if (y < 0 || y >= this.grid.h) return '#';
    const w = this.grid.w;
    x = ((x % w) + w) % w;
    return this.grid.cells[y * w + x];
  }

  open(x: number, y: number, ghostInside = false): boolean {
    const c = this.cell(x, y);
    if (c === '#') return false;
    if (c === '-' || c === 'h') return ghostInside;
    return true;
  }

  ghostPos(g: Ghost) {
    return { x: g.tx + 0.5 + DX[g.dir] * g.prog, y: g.ty + 0.5 + DY[g.dir] * g.prog };
  }

  playerTile() {
    const w = this.grid.w;
    return { x: ((Math.floor(this.player.x) % w) + w) % w, y: Math.floor(this.player.y) };
  }

  update(dt: number, input: Input) {
    this.events.length = 0;
    this.phaseTime += dt;
    if (this.phase === 'ready' && this.phaseTime >= READY_TIME) this.setPhase('play');
    if (this.phase !== 'play') return;
    let left = Math.min(dt, 0.1);
    while (left > 0 && this.phase === 'play') {
      const h = Math.min(left, 1 / 60);
      this.step(h, input);
      left -= h;
    }
  }

  private step(dt: number, input: Input) {
    const sp = R.speeds(this.level);
    // joueur
    const len = Math.hypot(input.mx, input.my);
    const pl = this.player;
    // ponytail: la course ne repart qu'au-dessus d'un quart de jauge, pour éviter le hoquet à vide
    pl.running = !!input.sprint && len > 0.1 && pl.stamina > (pl.running ? 0 : R.STAMINA / 4);
    pl.stamina = pl.running ? Math.max(0, pl.stamina - dt) : Math.min(R.STAMINA, pl.stamina + dt * R.STAMINA_REGEN);
    if (len > 0.1) {
      const run = pl.running ? R.SPRINT : 1;
      const k = (R.BASE_SPEED * run * (this.fright > 0 ? sp.playerFright : sp.player) * dt) / Math.max(1, len);
      this.movePlayer(input.mx * k, input.my * k);
      this.player.dir = Math.abs(input.mx) > Math.abs(input.my) ? (input.mx < 0 ? 1 : 3) : input.my < 0 ? 0 : 2;
    } else {
      this.player.dir = input.face;
    }
    this.eatAt();
    if (this.phase !== 'play') return;

    // lumière / noir, ou fusée
    if (this.fright > 0) {
      this.fright -= dt;
      if (this.fright <= 0) {
        this.fright = 0;
        for (const g of this.ghosts) g.frightened = false;
        this.events.push({ type: 'frightEnd' });
      }
    } else {
      const sched = R.modeSchedule(this.level);
      this.modeTime += dt;
      const limit = sched[this.modeIndex] * (sched[this.modeIndex] < 1 ? 1 : R.TIME_SCALE);
      if (this.modeTime >= limit) {
        this.modeTime = 0;
        this.modeIndex++;
        for (const g of this.ghosts) if (g.mode === 'active') this.reverseNow(g);
        this.events.push({ type: 'mode', chase: this.chase });
      }
    }

    // sortie de la morgue
    this.idle += dt;
    this.releaseCheck(false);

    // objet perdu
    if (this.bonus.active) {
      this.bonus.time -= dt;
      if (this.bonus.time <= 0) {
        this.bonus.active = false;
        this.events.push({ type: 'bonusGone' });
      }
    }

    if (this.radar.active && (this.radar.time -= dt) <= 0) {
      this.radar.active = false;
      this.events.push({ type: 'radarGone' });
    }
    if (this.reveal > 0) this.reveal = Math.max(0, this.reveal - dt);

    for (const g of this.ghosts) this.moveGhost(g, this.ghostSpeed(g) * R.BASE_SPEED * dt);
    this.collide();
  }

  private movePlayer(dx: number, dy: number) {
    const p = this.player;
    // ponytail: collision en carré sur la grille ; suffit pour des couloirs d'une case.
    if (dx !== 0) {
      let nx = p.x + dx;
      const edge = Math.floor(nx + Math.sign(dx) * RADIUS);
      if (!this.open(edge, Math.floor(p.y - RADIUS + 0.001)) || !this.open(edge, Math.floor(p.y + RADIUS - 0.001)))
        nx = dx > 0 ? edge - RADIUS - 1e-4 : edge + 1 + RADIUS + 1e-4;
      p.x = nx;
    }
    if (dy !== 0) {
      let ny = p.y + dy;
      const edge = Math.floor(ny + Math.sign(dy) * RADIUS);
      if (!this.open(Math.floor(p.x - RADIUS + 0.001), edge) || !this.open(Math.floor(p.x + RADIUS - 0.001), edge))
        ny = dy > 0 ? edge - RADIUS - 1e-4 : edge + 1 + RADIUS + 1e-4;
      p.y = ny;
    }
    // aide aux virages : on recentre doucement l'axe sur lequel on ne marche pas
    const pull = Math.min(Math.abs(dx) + Math.abs(dy), 1) * 0.9;
    if (Math.abs(dx) > Math.abs(dy)) p.y += clamp(Math.floor(p.y) + 0.5 - p.y, -pull, pull);
    else p.x += clamp(Math.floor(p.x) + 0.5 - p.x, -pull, pull);
    const w = this.grid.w;
    if (p.x < 0) p.x += w;
    if (p.x >= w) p.x -= w;
  }

  private eatAt() {
    const t = this.playerTile();
    const i = t.y * this.grid.w + t.x;
    const c = this.crumbs[i];
    if (c) {
      this.crumbs[i] = 0;
      this.crumbsLeft--;
      this.eaten++;
      if (c === 1) {
        this.addScore(10);
        this.events.push({ type: 'crumb', i });
      } else {
        this.addScore(50);
        this.startFright(i);
      }
      this.releaseCheck(true);
      if (this.eaten === Math.round(70 * this.ratio) || this.eaten === Math.round(170 * this.ratio)) {
        this.bonus = { active: true, time: (9 + this.rng()) * R.TIME_SCALE };
        this.events.push({ type: 'bonusSpawn' });
      }
      if (R.RADAR_AT.some((f) => this.eaten === Math.round(f * this.crumbTotal))) this.spawnRadar();
      if (this.crumbsLeft === 0) {
        this.events.push({ type: 'clear' });
        this.setPhase('clear');
        return;
      }
    }
    if (this.radar.active && t.x === this.radar.x && t.y === this.radar.y) {
      this.radar.active = false;
      this.reveal = R.RADAR_REVEAL;
      this.addScore(R.RADAR_POINTS);
      this.events.push({ type: 'radarTake' });
    }
    if (this.bonus.active && t.x === this.grid.player.x && t.y === this.grid.player.y) {
      const b = R.BONUS[Math.min(this.level, R.BONUS.length) - 1];
      this.bonus.active = false;
      this.addScore(b.value);
      this.events.push({ type: 'bonusEat', name: b.name, value: b.value });
    }
  }

  // Le talkie tombe dans un couloir loin du joueur.
  spawnRadar() {
    const { w, h } = this.grid;
    const p = this.playerTile();
    const spots: number[] = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = this.cell(x, y);
        if (c === '#' || c === '-' || c === 'h' || c === 'T') continue;
        if (Math.abs(x - p.x) + Math.abs(y - p.y) >= 8) spots.push(y * w + x);
      }
    const i = spots[Math.floor(this.rng() * spots.length)];
    if (i === undefined) return;
    this.radar = { active: true, time: R.RADAR_LIFE, x: i % w, y: Math.floor(i / w) };
    this.events.push({ type: 'radarSpawn' });
  }

  addScore(n: number) {
    this.score += n;
    if (!this.extraGiven && this.score >= R.EXTRA_LIFE) {
      this.extraGiven = true;
      this.lives++;
      this.events.push({ type: 'extraLife' });
    }
  }

  private startFright(i: number) {
    this.frightLen = R.frightSeconds(this.level) * R.TIME_SCALE * this.opts.fright;
    this.combo = 0;
    for (const g of this.ghosts) {
      if (g.mode !== 'active') continue;
      this.reverseNow(g);
      if (this.frightLen > 0) g.frightened = true;
    }
    this.fright = this.frightLen;
    this.events.push({ type: 'flare', seconds: this.frightLen, i });
  }

  private releaseCheck(onDot: boolean) {
    const waiting = [1, 2, 3].find((i) => this.ghosts[i].mode === 'house');
    if (waiting === undefined) return;
    if (onDot) {
      this.idle = 0;
      if (this.globalRelease) {
        this.globalDots++;
        for (const i of [1, 2, 3]) {
          if (this.ghosts[i].mode === 'house' && this.globalDots >= Math.round(R.GLOBAL_RELEASE[i] * this.ratio)) {
            this.release(i);
            if (i === 3) this.globalRelease = false;
          }
        }
        return;
      }
      this.ghosts[waiting].dots++;
    }
    if (!this.globalRelease && this.ghosts[waiting].dots >= Math.round(R.houseLimits(this.level)[waiting] * this.ratio))
      return this.release(waiting);
    if (this.idle >= R.idleRelease(this.level) * R.TIME_SCALE) {
      this.idle = 0;
      this.release(waiting);
    }
  }

  private release(i: number) {
    const g = this.ghosts[i];
    if (g.mode !== 'house') return;
    g.mode = 'leaving';
    g.dir = this.pathDir(g, this.grid.ghostStart);
    if (i === 3) this.elroySuspended = false;
    this.events.push({ type: 'release', id: i });
  }

  elroyLevel(): number {
    if (this.elroySuspended) return 0;
    const [n1, , n2] = R.elroy(this.level);
    if (this.crumbsLeft <= Math.round(n2 * this.ratio)) return 2;
    if (this.crumbsLeft <= Math.round(n1 * this.ratio)) return 1;
    return 0;
  }

  private ghostSpeed(g: Ghost): number {
    if (g.mode === 'house') return 0;
    if (g.mode === 'eyes') return 2;
    if (g.mode === 'leaving') return 0.5;
    const sp = R.speeds(this.level);
    let s = sp.ghost;
    if (g.frightened) s = sp.fright;
    else if (g.ty === this.grid.tunnelRow && (g.tx < 4 || g.tx > this.grid.w - 5)) s = sp.tunnel;
    else if (g.id === 0 && this.elroyLevel() > 0) {
      const e = R.elroy(this.level);
      s = this.elroyLevel() === 2 ? e[3] : e[1];
    }
    return s * this.opts.ghostSpeed;
  }

  private reverseNow(g: Ghost) {
    const w = this.grid.w;
    g.tx = (((g.tx + DX[g.dir]) % w) + w) % w;
    g.ty += DY[g.dir];
    g.dir = opp(g.dir);
    g.prog = 1 - g.prog;
  }

  private moveGhost(g: Ghost, dist: number) {
    let guard = 0;
    while (dist > 0 && guard++ < 8) {
      const remain = 1 - g.prog;
      if (dist < remain) {
        g.prog += dist;
        return;
      }
      dist -= remain;
      const w = this.grid.w;
      g.tx = (((g.tx + DX[g.dir]) % w) + w) % w;
      g.ty += DY[g.dir];
      g.prog = 0;
      this.arrive(g);
      if (g.mode === 'house') return;
    }
  }

  private arrive(g: Ghost) {
    const gs = this.grid.ghostStart;
    if (g.mode === 'leaving') {
      if (g.tx === gs.x && g.ty === gs.y) {
        g.mode = 'active';
        g.dir = 1;
        g.frightened = false;
        return this.chooseActive(g);
      }
      g.dir = this.pathDir(g, gs);
      return;
    }
    if (g.mode === 'eyes') {
      const home = this.grid.house[Math.floor(this.grid.house.length / 2)];
      if (g.tx === home.x && g.ty === home.y) {
        g.mode = 'leaving';
        g.frightened = false;
        this.events.push({ type: 'revive', id: g.id });
        g.dir = this.pathDir(g, gs);
        return;
      }
      g.dir = this.pathDir(g, home);
      return;
    }
    this.chooseActive(g);
  }

  private chooseActive(g: Ghost) {
    let options = [0, 1, 2, 3].filter((d) => d !== opp(g.dir) && this.open(g.tx + DX[d], g.ty + DY[d]));
    if (options.length === 0) options = [opp(g.dir)];
    if (g.frightened) {
      g.dir = options[Math.floor(this.rng() * options.length)];
      return;
    }
    const t = this.target(g);
    let best = options[0];
    let bestD = Infinity;
    for (const d of options) {
      const dd = (g.tx + DX[d] - t.x) ** 2 + (g.ty + DY[d] - t.y) ** 2;
      if (dd < bestD) {
        bestD = dd;
        best = d;
      }
    }
    g.dir = best;
  }

  // La case visée par chaque ennemi : c'est ce qui fait leurs caractères.
  target(g: Ghost): { x: number; y: number } {
    const p = this.playerTile();
    const d = this.player.dir;
    if (!this.chase && !(g.id === 0 && this.elroyLevel() > 0)) return g.corner;
    switch (g.id) {
      case 0: // la Roue : droit sur toi
        return p;
      case 1: // le Bip : quatre cases devant toi
        return { x: p.x + 4 * DX[d], y: p.y + 4 * DY[d] };
      case 2: {
        // l'Écho : deux cases devant toi, vecteur depuis la Roue doublé
        const q = { x: p.x + 2 * DX[d], y: p.y + 2 * DY[d] };
        const r = this.ghosts[0];
        return { x: 2 * q.x - r.tx, y: 2 * q.y - r.ty };
      }
      default: {
        // la Toux : te suit de loin, recule à moins de 8 cases
        const far = (g.tx - p.x) ** 2 + (g.ty - p.y) ** 2 >= 64;
        return far ? p : g.corner;
      }
    }
  }

  // Plus court chemin (morgue comprise) : pour sortir et pour rentrer.
  pathDir(g: Ghost, to: { x: number; y: number }): number {
    const { w, h } = this.grid;
    const prev = new Int16Array(w * h).fill(-1);
    const start = g.ty * w + g.tx;
    const goal = to.y * w + to.x;
    if (start === goal) return g.dir;
    prev[start] = start;
    const queue = [start];
    for (let qi = 0; qi < queue.length; qi++) {
      const cur = queue[qi];
      if (cur === goal) break;
      const cx = cur % w;
      const cy = (cur - cx) / w;
      for (let d = 0; d < 4; d++) {
        const nx = (((cx + DX[d]) % w) + w) % w;
        const ny = cy + DY[d];
        if (!this.open(nx, ny, true)) continue;
        const ni = ny * w + nx;
        if (prev[ni] !== -1) continue;
        prev[ni] = cur;
        queue.push(ni);
      }
    }
    if (prev[goal] === -1) return g.dir;
    let cur = goal;
    while (prev[cur] !== start) cur = prev[cur];
    const nx = cur % w;
    const ny = (cur - nx) / w;
    for (let d = 0; d < 4; d++) {
      if ((((g.tx + DX[d]) % w) + w) % w === nx && g.ty + DY[d] === ny) return d;
    }
    return g.dir;
  }

  private collide() {
    const p = this.player;
    for (const g of this.ghosts) {
      if (g.mode !== 'active') continue;
      const q = this.ghostPos(g);
      let dx = Math.abs(q.x - p.x);
      dx = Math.min(dx, this.grid.w - dx);
      if (dx * dx + (q.y - p.y) ** 2 > 0.36) continue;
      if (g.frightened) {
        const points = R.GHOST_POINTS[Math.min(this.combo, 3)];
        this.combo++;
        g.frightened = false;
        g.mode = 'eyes';
        if (g.prog >= 0.5) {
          g.tx = (((g.tx + DX[g.dir]) % this.grid.w) + this.grid.w) % this.grid.w;
          g.ty += DY[g.dir];
        }
        g.prog = 0;
        g.dir = this.pathDir(g, this.grid.house[Math.floor(this.grid.house.length / 2)]);
        this.addScore(points);
        this.events.push({ type: 'eat', id: g.id, points });
      } else {
        this.lives--;
        this.killer = g.id;
        this.events.push({ type: 'death', id: g.id });
        this.setPhase('dying');
        return;
      }
    }
  }
}

function clamp(v: number, a: number, b: number) {
  return v < a ? a : v > b ? b : v;
}
