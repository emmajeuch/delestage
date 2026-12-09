// La partie, sans rendu : étage, joueur, monstres, pouvoirs, actes. Testable avec node.
import { FLOORS, parse, type Grid } from './mazes.ts';
import * as R from './rules.ts';
import type { Kind, PowerId } from './rules.ts';

// Ordre des directions : haut, gauche, bas, droite.
export const DX = [0, -1, 0, 1];
export const DY = [-1, 0, 1, 0];

export type Phase = 'ready' | 'play' | 'dying' | 'clear' | 'over';
export type EnemyState = 'wander' | 'chase' | 'dormant' | 'warn';

export interface Enemy {
  id: number;
  kind: Kind;
  tx: number; // case de départ du pas en cours
  ty: number;
  nx: number; // case visée
  ny: number;
  t: number; // 0..1 entre les deux
  spawn: { x: number; y: number };
  state: EnemyState;
  fake: boolean;
  stun: number;
  timer: number; // usage propre à chaque genre (téléportation, réveil...)
  lost: number; // secondes sans te voir
  throwT: number;
  goal: { x: number; y: number } | null;
  seen: boolean; // dans ton champ de vision (l'Écho se fige)
  visible: boolean; // le Bip est invisible en ronde
  guard: boolean;
  calm: number; // secondes de répit : il erre sans te chercher
  hold: number; // secondes immobile (la Toux juste après sa téléportation)
}

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  kind: 'pilule' | 'linge';
}

export type GameEvent =
  | { type: 'crumb'; i: number }
  | { type: 'orb'; i: number }
  | { type: 'red'; i: number }
  | { type: 'secret'; name: string }
  | { type: 'streakLife' }
  | { type: 'frenzy' }
  | { type: 'key' }
  | { type: 'disj' }
  | { type: 'death'; id: number }
  | { type: 'clear' }
  | { type: 'wake'; id: number }
  | { type: 'cough'; id: number }
  | { type: 'teleport'; id: number }
  | { type: 'throw'; id: number }
  | { type: 'hit' }
  | { type: 'power'; id: PowerId }
  | { type: 'magnet'; i: number[] }
  | { type: 'noise' };

export interface Options {
  level: number;
  equipped: (PowerId | null)[];
  upgrades: Partial<Record<PowerId, number>>;
  enemySpeed: number; // difficulté
  seed: number;
  lives?: number;
}

export interface Input {
  mx: number; // déplacement voulu, en cases (repère du plan), longueur <= 1
  my: number;
  yaw: number; // regard (radians), 0 = vers le haut du plan
  hfov?: number; // champ de vision horizontal (radians)
  sprint?: boolean;
  power?: number; // 0 ou 1 : pouvoir déclenché à ce pas
}

const RADIUS = 0.3;
export const READY_TIME = 1.5;

export class Game {
  opts: Options;
  level: number;
  grid!: Grid;
  crumbs!: Uint8Array; // 1 gélule, 2 fusée, 3 gélule rouge
  crumbTotal = 0;
  crumbsLeft = 0;
  collected = 0; // compteur affiché (bonus de la rouge compris)
  act: 1 | 2 | 3 = 1;
  phase: Phase = 'ready';
  phaseTime = 0;
  time = 0; // temps passé sur l'étage
  lives: number;
  livesLost = 0;
  streak = 0;
  bestStreak = 0;
  red = false;
  secrets: { x: number; y: number; name: string; found: boolean }[] = [];
  checkpoint = { x: 0, y: 0 };
  player = { x: 0, y: 0, stamina: R.STAMINA, running: false, stun: 0, invuln: 0 };
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  reveal = 0; // monstres visibles (gélule rouge, caméras)
  powers: { id: PowerId; cd: number; active: number }[] = [];
  killer = -1;
  events: GameEvent[] = [];
  private seed: number;
  private field: Int16Array = new Int16Array(0); // distances (en cases) depuis le joueur
  private fieldAt = -1;
  private fieldT = 0;
  private yaw = 0;
  private hfov = 1.7;

  constructor(opts: Partial<Options> = {}) {
    this.opts = { level: 1, equipped: [null, null], upgrades: {}, enemySpeed: 1, seed: 1, ...opts };
    this.seed = this.opts.seed >>> 0;
    this.level = this.opts.level;
    this.lives = this.opts.lives ?? R.START_LIVES;
    this.powers = this.opts.equipped.filter((p): p is PowerId => !!p).map((id) => ({ id, cd: 0, active: 0 }));
    this.load();
  }

  rng(): number {
    let t = (this.seed = (this.seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  get floor() {
    return FLOORS[(this.level - 1) % FLOORS.length];
  }

  get key() {
    return this.grid.house[Math.floor(this.grid.house.length / 2)];
  }

  // ---------- grille ----------
  cell(x: number, y: number): string {
    if (y < 0 || y >= this.grid.h) return '#';
    const w = this.grid.w;
    return this.grid.cells[y * w + (((x % w) + w) % w)];
  }

  // La réserve (morgue) est fermée pendant l'acte 1, pour tout le monde.
  open(x: number, y: number): boolean {
    const c = this.cell(x, y);
    if (c === '#') return false;
    if (c === '-' || c === 'h') return this.act >= 2;
    return true;
  }

  // Les monstres n'entrent jamais dans la réserve.
  enemyOpen(x: number, y: number): boolean {
    const c = this.cell(x, y);
    return c !== '#' && c !== '-' && c !== 'h';
  }

  playerTile() {
    const w = this.grid.w;
    return { x: ((Math.floor(this.player.x) % w) + w) % w, y: Math.floor(this.player.y) };
  }

  enemyPos(e: Enemy) {
    let dx = e.nx - e.tx;
    if (dx > 1) dx -= this.grid.w;
    if (dx < -1) dx += this.grid.w;
    return { x: e.tx + 0.5 + dx * e.t, y: e.ty + 0.5 + (e.ny - e.ty) * e.t };
  }

  dist(ax: number, ay: number, bx: number, by: number) {
    let dx = Math.abs(ax - bx);
    dx = Math.min(dx, this.grid.w - dx);
    return Math.hypot(dx, ay - by);
  }

  // Ligne de vue sur la grille (pas de vue à travers l'issue de secours).
  los(ax: number, ay: number, bx: number, by: number): boolean {
    const d = Math.hypot(bx - ax, by - ay);
    const n = Math.ceil(d / 0.2);
    for (let i = 1; i < n; i++) {
      const x = ax + ((bx - ax) * i) / n;
      const y = ay + ((by - ay) * i) / n;
      if (!this.open(Math.floor(x), Math.floor(y))) return false;
    }
    return true;
  }

  // ---------- étage ----------
  load() {
    this.grid = parse(this.floor.rows);
    const g = this.grid;
    this.crumbs = new Uint8Array(g.w * g.h);
    this.crumbTotal = 0;
    const specials: number[] = [];
    g.cells.forEach((c, i) => {
      if (c === '.') this.crumbs[i] = 1;
      if (c === 'o') specials.push(i);
      if (c === '.' || c === 'o') this.crumbTotal++;
    });
    // les quatre « o » du plan : deux fusées, une gélule rouge, une gélule
    specials.forEach((i, k) => (this.crumbs[i] = [2, 3, 2, 1][k % 4]));
    this.crumbsLeft = this.crumbTotal;
    this.collected = 0;
    this.act = 1;
    this.time = 0;
    this.livesLost = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.red = false;
    this.reveal = 0;
    this.projectiles = [];
    this.checkpoint = { x: g.player.x, y: g.player.y };
    // deux objets perdus, loin de l'ascenseur
    const far = this.farTiles(g.player, 10).filter((p) => this.crumbs[p.y * g.w + p.x] === 1);
    const names = R.SECRETS[(this.level - 1) % R.SECRETS.length];
    this.secrets = [0, 1].map((k) => {
      const p = far[Math.floor(this.rng() * far.length)];
      return { x: p.x, y: p.y, name: names[k], found: false };
    });
    this.spawnEnemies();
    this.respawnPlayer();
  }

  // Cases ouvertes à au moins `min` pas d'un point, de la plus lointaine à la plus proche.
  farTiles(from: { x: number; y: number }, min: number) {
    const d = this.bfs(from.x, from.y, (x, y) => this.enemyOpen(x, y));
    const out: { x: number; y: number; d: number }[] = [];
    for (let i = 0; i < d.length; i++) if (d[i] >= min) out.push({ x: i % this.grid.w, y: Math.floor(i / this.grid.w), d: d[i] });
    return out.sort((a, b) => b.d - a.d);
  }

  private spawnEnemies() {
    this.enemies = [];
    const g = this.grid;
    const pick = this.scatter(g.player, 8);
    for (const group of R.FLOOR_ENEMIES[(this.level - 1) % R.FLOOR_ENEMIES.length]) {
      const total = group.n + (group.fakes ?? 0);
      for (let k = 0; k < total; k++) this.addEnemy(group.kind, pick(group.kind === 'drap' ? 4 : 6), k >= group.n);
    }
  }

  // Des cases tirées au hasard, loin d'un point et écartées les unes des autres :
  // les monstres ne partent jamais deux fois des mêmes endroits.
  scatter(from: { x: number; y: number }, min: number) {
    const spots = this.farTiles(from, min).filter((p) => this.cell(p.x, p.y) !== 'T');
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    const used: { x: number; y: number }[] = [];
    return (spread: number) => {
      for (const s of spots)
        if (used.every((u) => Math.abs(u.x - s.x) + Math.abs(u.y - s.y) >= spread)) {
          used.push(s);
          return s;
        }
      return spots[Math.floor(this.rng() * spots.length)] ?? this.grid.ghostStart;
    };
  }

  addEnemy(kind: Kind, at: { x: number; y: number }, fake = false, guard = false) {
    const e: Enemy = {
      id: this.enemies.length,
      kind,
      tx: at.x,
      ty: at.y,
      nx: at.x,
      ny: at.y,
      t: 0,
      spawn: { x: at.x, y: at.y },
      state: kind === 'drap' ? 'dormant' : 'wander',
      fake,
      stun: 0,
      timer: 8 + this.rng() * 6,
      lost: 0,
      throwT: 2,
      goal: null,
      seen: false,
      visible: kind !== 'bip',
      guard,
      calm: 0,
      hold: 0,
    };
    this.enemies.push(e);
    return e;
  }

  respawnPlayer() {
    const c = this.checkpoint;
    this.player = { x: c.x + 0.5, y: c.y + 0.5, stamina: R.STAMINA, running: false, stun: 0, invuln: 3 };
    this.setPhase('ready');
  }

  setPhase(p: Phase) {
    this.phase = p;
    this.phaseTime = 0;
  }

  // Appelé par l'interface après l'animation de mort.
  afterDeath() {
    if (this.lives <= 0) return this.setPhase('over');
    this.projectiles = [];
    // après une mort : chacun repart d'un endroit tiré au hasard, loin de toi, et te laisse un répit
    const pick = this.scatter(this.checkpoint, 10);
    for (const e of this.enemies) {
      if (e.fake) continue;
      if (e.kind === 'disj') {
        const far = this.farTiles(this.checkpoint, 10)[0] ?? e.spawn;
        Object.assign(e, { tx: far.x, ty: far.y, nx: far.x, ny: far.y, t: 0, calm: 3 });
        continue;
      }
      const at = e.kind === 'drap' && this.act === 1 ? e.spawn : pick(6);
      Object.assign(e, { tx: at.x, ty: at.y, nx: at.x, ny: at.y, t: 0, stun: 0, lost: 0, goal: null, calm: 6 });
      e.state = e.kind === 'drap' && this.act === 1 ? 'dormant' : 'wander';
    }
    this.respawnPlayer();
  }

  // ---------- boucle ----------
  update(dt: number, input: Input) {
    this.events.length = 0;
    this.phaseTime += dt;
    if (this.phase === 'ready' && this.phaseTime >= READY_TIME) this.setPhase('play');
    if (this.phase !== 'play') return;
    this.yaw = input.yaw;
    if (input.hfov) this.hfov = input.hfov;
    if (input.power !== undefined) this.usePower(input.power);
    let left = Math.min(dt, 0.1);
    while (left > 0 && this.phase === 'play') {
      const h = Math.min(left, 1 / 60);
      this.step(h, input);
      left -= h;
    }
  }

  private step(dt: number, input: Input) {
    this.time += dt;
    const p = this.player;
    p.invuln = Math.max(0, p.invuln - dt);
    if (this.reveal > 0) this.reveal = Math.max(0, this.reveal - dt);
    for (const pw of this.powers) {
      pw.cd = Math.max(0, pw.cd - dt);
      pw.active = Math.max(0, pw.active - dt);
    }

    // joueur
    const len = Math.hypot(input.mx, input.my);
    p.running = !!input.sprint && len > 0.1 && p.stamina > (p.running ? 0 : R.STAMINA / 4) && p.stun <= 0;
    p.stamina = p.running ? Math.max(0, p.stamina - dt) : Math.min(R.STAMINA, p.stamina + dt * R.STAMINA_REGEN);
    if (p.stun > 0) p.stun = Math.max(0, p.stun - dt);
    else if (len > 0.1) {
      const k = (R.WALK * (p.running ? R.SPRINT : 1) * (this.active('adrenaline') ? R.ADRENALINE : 1) * dt) / Math.max(1, len);
      this.movePlayer(input.mx * k, input.my * k);
    }
    if (p.running && this.rng() < dt * 2) this.noise();
    this.pickup();
    if (this.phase !== 'play') return;

    // monstres
    this.fieldT -= dt;
    const pt = this.playerTile();
    const at = pt.y * this.grid.w + pt.x;
    if (this.fieldT <= 0 || at !== this.fieldAt) this.refreshField();
    for (const e of this.enemies) this.think(e, dt);
    this.moveProjectiles(dt);
    this.collide();
  }

  active(id: PowerId) {
    return this.powers.some((p) => p.id === id && p.active > 0);
  }

  private usePower(slot: number) {
    const pw = this.powers[slot];
    if (!pw || pw.cd > 0) return;
    const lv = this.opts.upgrades[pw.id] ?? 0;
    const def = R.POWERS[pw.id];
    pw.cd = def.cd[lv];
    pw.active = def.dur[lv];
    this.events.push({ type: 'power', id: pw.id });
    if (pw.id === 'flash') {
      for (const e of this.enemies) {
        if (e.kind === 'disj' || e.fake) continue;
        const q = this.enemyPos(e);
        if (this.dist(q.x, q.y, this.player.x, this.player.y) <= def.radius![lv]) e.stun = Math.max(e.stun, def.dur[lv]);
      }
    }
    if (pw.id === 'cameras') this.reveal = Math.max(this.reveal, def.dur[lv]);
    if (pw.id === 'aimant') {
      const r = def.radius![lv];
      const got: number[] = [];
      this.crumbs.forEach((c, i) => {
        if (c !== 1) return;
        const x = (i % this.grid.w) + 0.5;
        const y = Math.floor(i / this.grid.w) + 0.5;
        if (this.dist(x, y, this.player.x, this.player.y) <= r) got.push(i);
      });
      for (const i of got) this.take(i);
      this.events.push({ type: 'magnet', i: got });
      this.checkAct();
    }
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

  private take(i: number) {
    const c = this.crumbs[i];
    if (!c) return;
    this.crumbs[i] = 0;
    this.crumbsLeft--;
    this.collected++;
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    if (this.streak % R.STREAK_LIFE === 0) {
      this.lives++;
      this.events.push({ type: 'streakLife' });
    }
    if (c === 1) this.events.push({ type: 'crumb', i });
    if (c === 2) {
      for (const e of this.enemies) if (e.kind !== 'disj' && !e.fake) e.stun = Math.max(e.stun, R.ORB_STUN);
      this.events.push({ type: 'orb', i });
    }
    if (c === 3) {
      this.red = true;
      this.collected += R.RED_BONUS;
      this.reveal = Math.max(this.reveal, R.RED_REVEAL);
      this.events.push({ type: 'red', i });
    }
  }

  private pickup() {
    const t = this.playerTile();
    this.take(t.y * this.grid.w + t.x);
    for (const s of this.secrets)
      if (!s.found && s.x === t.x && s.y === t.y) {
        s.found = true;
        this.events.push({ type: 'secret', name: s.name });
      }
    this.checkAct();
    if (this.act === 2 && t.x === this.key.x && t.y === this.key.y) {
      this.act = 3;
      this.events.push({ type: 'key' });
      if (this.level >= 2) {
        const far = this.farTiles(t, 10)[0] ?? this.grid.ghostStart;
        const d = this.addEnemy('disj', far);
        d.state = 'chase';
        this.events.push({ type: 'disj' });
      }
    }
    if (this.act === 3 && t.x === this.grid.player.x && t.y === this.grid.player.y) {
      this.events.push({ type: 'clear' });
      this.setPhase('clear');
    }
  }

  private checkAct() {
    if (this.act !== 1 || this.crumbsLeft > 0) return;
    this.act = 2;
    this.checkpoint = { ...this.grid.ghostStart };
    this.events.push({ type: 'frenzy' });
    for (const e of this.enemies) if (!e.fake && e.kind !== 'drap') e.state = 'chase';
    for (const e of this.enemies) if (e.kind === 'drap' && !e.fake) e.state = 'chase';
    // étage 1 : deux gardiens devant la réserve
    if (this.level === 1) {
      const gs = this.grid.ghostStart;
      for (const dx of [-3, 3]) {
        const g = this.addEnemy('roue', { x: gs.x + dx, y: gs.y }, false, true);
        g.state = 'chase';
      }
    }
  }

  private noise() {
    this.events.push({ type: 'noise' });
    const t = this.playerTile();
    for (const e of this.enemies) {
      if (e.kind !== 'bip' || e.state === 'chase') continue;
      const q = this.enemyPos(e);
      if (this.dist(q.x, q.y, this.player.x, this.player.y) < 9) e.goal = { ...t };
    }
  }

  // Carte des distances depuis le joueur : les poursuivants descendent la pente.
  private refreshField() {
    const t = this.playerTile();
    this.fieldAt = t.y * this.grid.w + t.x;
    this.fieldT = 0.25;
    // à travers la réserve aussi : si tu y es, ils viennent attendre à la porte
    this.field = this.bfs(t.x, t.y, (x, y) => this.enemyOpen(x, y) || this.open(x, y));
  }

  bfs(sx: number, sy: number, ok: (x: number, y: number) => boolean): Int16Array {
    const { w, h } = this.grid;
    const d = new Int16Array(w * h).fill(-1);
    const q = [sy * w + sx];
    d[q[0]] = 0;
    for (let i = 0; i < q.length; i++) {
      const cur = q[i];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      for (let k = 0; k < 4; k++) {
        const nx = (((cx + DX[k]) % w) + w) % w;
        const ny = cy + DY[k];
        if (ny < 0 || ny >= h || !ok(nx, ny)) continue;
        const ni = ny * w + nx;
        if (d[ni] !== -1) continue;
        d[ni] = d[cur] + 1;
        q.push(ni);
      }
    }
    return d;
  }

  private fieldAtTile(x: number, y: number) {
    return this.field[y * this.grid.w + x];
  }

  // Prochaine case vers le joueur (pente de la carte des distances).
  private stepToPlayer(e: Enemy) {
    let best = -1;
    let bd = Infinity;
    for (let k = 0; k < 4; k++) {
      const x = (((e.tx + DX[k]) % this.grid.w) + this.grid.w) % this.grid.w;
      const y = e.ty + DY[k];
      if (!this.enemyOpen(x, y)) continue;
      const d = this.fieldAtTile(x, y);
      if (d < 0) continue;
      // les poursuivants se gênent un peu : une case déjà visée compte plus cher (ils se séparent)
      const crowd = this.enemies.some((o) => o !== e && o.nx === x && o.ny === y) ? 1.5 : 0;
      if (d + crowd < bd) {
        bd = d + crowd;
        best = k;
      }
    }
    return best;
  }

  // Prochaine case vers un but quelconque.
  private stepToGoal(e: Enemy, goal: { x: number; y: number }) {
    const d = this.bfs(goal.x, goal.y, (x, y) => this.enemyOpen(x, y));
    let best = -1;
    let bd = d[e.ty * this.grid.w + e.tx];
    for (let k = 0; k < 4; k++) {
      const x = (((e.tx + DX[k]) % this.grid.w) + this.grid.w) % this.grid.w;
      const y = e.ty + DY[k];
      if (!this.enemyOpen(x, y)) continue;
      const v = d[y * this.grid.w + x];
      if (v >= 0 && v < bd) {
        bd = v;
        best = k;
      }
    }
    return best;
  }

  private randomGoal(): { x: number; y: number } {
    const g = this.grid;
    for (let n = 0; n < 50; n++) {
      const x = Math.floor(this.rng() * g.w);
      const y = Math.floor(this.rng() * g.h);
      if (this.enemyOpen(x, y) && this.cell(x, y) !== 'T') return { x, y };
    }
    return { ...g.ghostStart };
  }

  private think(e: Enemy, dt: number) {
    if (e.fake) return;
    const p = this.player;
    const q = this.enemyPos(e);
    const d = this.dist(q.x, q.y, p.x, p.y);
    const sees = d < 12 && this.los(q.x, q.y, p.x, p.y);
    const frenzy = this.act >= 2;
    e.visible = e.kind !== 'bip' || d < 3.5 || e.state === 'chase';
    // dans ton champ de vision ?
    const fx = -Math.sin(this.yaw);
    const fy = -Math.cos(this.yaw);
    const vx = q.x - p.x;
    const vy = q.y - p.y;
    const ang = Math.acos(clamp((vx * fx + vy * fy) / Math.max(1e-6, Math.hypot(vx, vy)), -1, 1));
    e.seen = d < 16 && ang < this.hfov / 2 + 0.12 && this.los(p.x, p.y, q.x, q.y);

    if (e.stun > 0) {
      e.stun = Math.max(0, e.stun - dt);
      return;
    }
    if (e.hold > 0) {
      e.hold = Math.max(0, e.hold - dt);
      return;
    }
    if (e.calm > 0) {
      e.calm = Math.max(0, e.calm - dt);
      if (e.kind !== 'disj') {
        if (e.state === 'chase') e.state = 'wander';
        if (e.state === 'wander') this.walk(e, dt, 'goal', R.ENEMY_SPEED[e.kind] * 0.8);
        return;
      }
      return; // le Disjoncteur attend un peu avant de repartir
    }
    if (e.kind === 'disj') return this.walk(e, dt, 'player', R.ENEMY_SPEED.disj);

    // genre par genre
    let speed = R.ENEMY_SPEED[e.kind] * (frenzy ? 1.15 : 1);
    switch (e.kind) {
      case 'roue':
        // elle te prend en chasse quand elle te voit ; elle te perd après 5 s sans te voir, si tu es à plus de 8 pas
        if (frenzy || (sees && d < 10)) (e.state = 'chase'), (e.lost = 0);
        else if (e.state === 'chase' && (e.lost += dt) > 5 && this.fieldAtTile(e.tx, e.ty) > 8) e.state = 'wander';
        if (sees) speed *= 1.2;
        break;
      case 'toux':
        if (sees && d < 8) (e.state = 'chase'), (e.lost = 0);
        else if (e.state === 'chase' && !frenzy && (e.lost += dt) > 5) e.state = 'wander';
        if (e.state === 'warn') {
          if ((e.timer -= dt) <= 0) this.teleport(e);
          return;
        }
        if (e.state === 'wander' && (e.timer -= dt) <= 0) {
          e.state = 'warn';
          e.timer = 1.4;
          this.events.push({ type: 'cough', id: e.id });
          return;
        }
        break;
      case 'echo':
        e.state = 'chase';
        if (e.seen) return; // figé tant que tu le regardes
        break;
      case 'drap':
        if (e.state === 'dormant') {
          if (d < 2 || (sees && d < 2.8)) {
            e.state = 'chase';
            this.events.push({ type: 'wake', id: e.id });
          }
          return;
        }
        // il te perd de vue : il se rendort là où il est (un nouveau tas de linge sur ton chemin)
        if (sees) e.lost = 0;
        else if (!frenzy && (e.lost += dt) > 6) {
          e.state = 'dormant';
          e.lost = 0;
          return;
        }
        this.tryThrow(e, d, sees, dt, 'linge');
        break;
      case 'bip':
        if (sees && d < 5) (e.state = 'chase'), (e.lost = 0);
        else if (e.state === 'chase' && !frenzy && (e.lost += dt) > 4) e.state = 'wander';
        if (e.state === 'chase') this.tryThrow(e, d, sees, dt, 'pilule');
        break;
    }
    this.walk(e, dt, e.state === 'chase' ? 'player' : 'goal', speed);
  }

  private tryThrow(e: Enemy, d: number, sees: boolean, dt: number, kind: Projectile['kind']) {
    e.throwT -= dt;
    if (!sees || d < 3 || d > 6 || e.throwT > 0) return;
    e.throwT = kind === 'linge' ? 5 : 4;
    const q = this.enemyPos(e);
    const vx = this.player.x - q.x;
    const vy = this.player.y - q.y;
    const l = Math.hypot(vx, vy);
    this.projectiles.push({ x: q.x, y: q.y, vx: (vx / l) * 6, vy: (vy / l) * 6, life: 2, kind });
    this.events.push({ type: 'throw', id: e.id });
  }

  private moveProjectiles(dt: number) {
    const p = this.player;
    this.projectiles = this.projectiles.filter((b) => {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || !this.open(Math.floor(b.x), Math.floor(b.y))) return false;
      if (Math.hypot(b.x - p.x, b.y - p.y) < 0.4) {
        if (p.invuln <= 0) {
          p.stun = b.kind === 'linge' ? 1 : 0.9;
          this.events.push({ type: 'hit' });
        }
        return false;
      }
      return true;
    });
  }

  // La Toux réapparaît quelques cases devant toi, hors de ta vue si possible.
  private teleport(e: Enemy) {
    const t = this.playerTile();
    const d = this.bfs(t.x, t.y, (x, y) => this.enemyOpen(x, y));
    const p = this.player;
    const fx = -Math.sin(this.yaw);
    const fy = -Math.cos(this.yaw);
    let best: { x: number; y: number } | null = null;
    let bs = -Infinity;
    for (let i = 0; i < d.length; i++) {
      if (d[i] < 5 || d[i] > 7) continue;
      const x = i % this.grid.w;
      const y = Math.floor(i / this.grid.w);
      if (this.cell(x, y) === 'T') continue;
      const ahead = (x + 0.5 - p.x) * fx + (y + 0.5 - p.y) * fy;
      const score = ahead - (this.los(p.x, p.y, x + 0.5, y + 0.5) ? 5 : 0) + this.rng();
      if (score > bs) {
        bs = score;
        best = { x, y };
      }
    }
    if (best) Object.assign(e, { tx: best.x, ty: best.y, nx: best.x, ny: best.y, t: 0 });
    e.state = 'wander';
    e.goal = { ...t };
    e.hold = 1.5; // elle se montre un instant avant de bouger : le temps de faire demi-tour
    e.timer = 10 + this.rng() * 4;
    this.events.push({ type: 'teleport', id: e.id });
  }

  // Avance le long de la grille, case par case.
  private walk(e: Enemy, dt: number, mode: 'player' | 'goal', speed: number) {
    let dist = speed * R.WALK * this.opts.enemySpeed * dt;
    let guard = 0;
    while (dist > 0 && guard++ < 6) {
      if (e.t >= 1 || (e.nx === e.tx && e.ny === e.ty)) {
        // arrivé au centre d'une case : choisir la suivante
        e.tx = e.nx;
        e.ty = e.ny;
        e.t = 0;
        let k: number;
        if (mode === 'player') k = this.stepToPlayer(e);
        else {
          if (!e.goal || (e.goal.x === e.tx && e.goal.y === e.ty)) e.goal = this.randomGoal();
          k = this.stepToGoal(e, e.goal);
          if (k < 0) e.goal = null;
        }
        if (k < 0) return;
        e.nx = (((e.tx + DX[k]) % this.grid.w) + this.grid.w) % this.grid.w;
        e.ny = e.ty + DY[k];
      }
      const step = Math.min(dist, 1 - e.t);
      e.t += step;
      dist -= step;
    }
  }

  private collide() {
    const p = this.player;
    if (p.invuln > 0) return;
    for (const e of this.enemies) {
      if (e.fake || e.stun > 0 || e.state === 'dormant' || e.state === 'warn') continue;
      const q = this.enemyPos(e);
      if (this.dist(q.x, q.y, p.x, p.y) > 0.55) continue;
      this.lives--;
      this.livesLost++;
      this.streak = 0;
      this.killer = e.id;
      this.events.push({ type: 'death', id: e.id });
      this.setPhase('dying');
      return;
    }
  }

  stats(): R.FloorStats {
    return { time: this.time, red: this.red, secrets: this.secrets.filter((s) => s.found).length, livesLost: this.livesLost, bestStreak: this.bestStreak };
  }
}

function clamp(v: number, a: number, b: number) {
  return v < a ? a : v > b ? b : v;
}
