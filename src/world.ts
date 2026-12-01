// Le rendu three.js : l'étage, les lumières, les ennemis. Tout est dessiné en code.
import * as THREE from 'three';
import { DX, DY, type Game } from './sim.ts';
import { TILE } from './rules.ts';

const H = 3; // hauteur sous plafond
const EYE = 1.6;

interface Theme {
  wallLow: string;
  wallHigh: string;
  stripe: string;
  floorA: string;
  floorB: string;
  ceiling: string;
  fog: number;
  pattern: 'paint' | 'tiles' | 'bricks' | 'concrete';
}

const THEMES: Theme[] = [
  { wallLow: '#4f6b5c', wallHigh: '#b9b8a6', stripe: '#7a2f22', floorA: '#6d7469', floorB: '#585e55', ceiling: '#8e8d83', fog: 0x06080a, pattern: 'paint' },
  { wallLow: '#7d6a3a', wallHigh: '#c3b78c', stripe: '#2f5d7c', floorA: '#3f5f78', floorB: '#33506a', ceiling: '#9a967f', fog: 0x07080c, pattern: 'paint' },
  { wallLow: '#4b4d4f', wallHigh: '#6e7073', stripe: '#1d1f21', floorA: '#3b3c3a', floorB: '#323331', ceiling: '#5b5c5c', fog: 0x040506, pattern: 'concrete' },
  { wallLow: '#9fa8a6', wallHigh: '#c6ccc8', stripe: '#5b7f86', floorA: '#4d5452', floorB: '#424846', ceiling: '#7f8581', fog: 0x05090a, pattern: 'tiles' },
  { wallLow: '#5d3125', wallHigh: '#7a4433', stripe: '#2a1610', floorA: '#3d3a35', floorB: '#35322e', ceiling: '#3b3631', fog: 0x0a0503, pattern: 'bricks' },
];

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat = 1) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

function grime(c: CanvasRenderingContext2D, w: number, h: number, n: number, alpha: number) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const r = 4 + Math.random() * 40;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(20,16,10,${alpha * Math.random()})`);
    g.addColorStop(1, 'rgba(20,16,10,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function wallTexture(t: Theme) {
  return canvasTex(256, 512, (c) => {
    if (t.pattern === 'paint') {
      c.fillStyle = t.wallHigh;
      c.fillRect(0, 0, 256, 512);
      c.fillStyle = t.wallLow;
      c.fillRect(0, 300, 256, 212);
      c.fillStyle = t.stripe;
      c.fillRect(0, 292, 256, 10);
      c.fillStyle = '#c9c4b5'; // main courante
      c.fillRect(0, 250, 256, 12);
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.fillRect(0, 262, 256, 4);
    } else if (t.pattern === 'tiles') {
      c.fillStyle = t.wallHigh;
      c.fillRect(0, 0, 256, 512);
      c.strokeStyle = 'rgba(60,70,70,0.6)';
      for (let y = 0; y <= 512; y += 32) for (let x = 0; x <= 256; x += 32) c.strokeRect(x, y, 32, 32);
      c.fillStyle = t.stripe;
      c.fillRect(0, 320, 256, 32);
    } else if (t.pattern === 'bricks') {
      c.fillStyle = '#2a1a14';
      c.fillRect(0, 0, 256, 512);
      for (let y = 0; y < 512; y += 32)
        for (let x = (y / 32) % 2 ? -32 : 0; x < 256; x += 64) {
          const k = 0.8 + Math.random() * 0.3;
          c.fillStyle = `rgb(${120 * k},${62 * k},${45 * k})`;
          c.fillRect(x + 2, y + 2, 60, 28);
        }
    } else {
      c.fillStyle = t.wallHigh;
      c.fillRect(0, 0, 256, 512);
      for (let i = 0; i < 4000; i++) {
        c.fillStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},255,0.04)`;
        c.fillRect(Math.random() * 256, Math.random() * 512, 2, 2);
      }
      c.fillStyle = t.wallLow;
      c.fillRect(0, 0, 256, 6);
      c.fillRect(0, 256, 256, 6);
    }
    grime(c, 256, 512, 60, 0.35);
    // coulures
    for (let i = 0; i < 6; i++) {
      const x = Math.random() * 256;
      const g = c.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0, 'rgba(40,30,15,0.35)');
      g.addColorStop(1, 'rgba(40,30,15,0)');
      c.fillStyle = g;
      c.fillRect(x, 0, 2 + Math.random() * 4, 200 + Math.random() * 300);
    }
  });
}

function floorTexture(t: Theme) {
  return canvasTex(256, 256, (c) => {
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        c.fillStyle = (x + y) % 2 ? t.floorA : t.floorB;
        c.fillRect(x * 32, y * 32, 32, 32);
      }
    grime(c, 256, 256, 30, 0.5);
  }, 1);
}

function ceilingTexture(t: Theme) {
  return canvasTex(128, 128, (c) => {
    c.fillStyle = t.ceiling;
    c.fillRect(0, 0, 128, 128);
    c.strokeStyle = 'rgba(0,0,0,0.5)';
    c.lineWidth = 3;
    c.strokeRect(0, 0, 128, 128);
    for (let i = 0; i < 300; i++) {
      c.fillStyle = 'rgba(0,0,0,0.15)';
      c.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5);
    }
    grime(c, 128, 128, 6, 0.6);
  });
}

const windowTex = () =>
  canvasTex(256, 512, (c) => {
    c.fillStyle = '#1a1c1f';
    c.fillRect(0, 0, 256, 512);
    c.fillStyle = '#0b1820';
    c.fillRect(28, 90, 200, 250);
    c.strokeStyle = 'rgba(160,190,210,0.25)';
    for (let i = 0; i < 70; i++) {
      const x = 30 + Math.random() * 196;
      const y = 92 + Math.random() * 230;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.random() * 3, y + 8 + Math.random() * 18);
      c.stroke();
    }
    c.fillStyle = '#3a3c3e';
    c.fillRect(124, 90, 8, 250);
    c.fillRect(28, 210, 200, 8);
    c.lineWidth = 10;
    c.strokeStyle = '#3a3c3e';
    c.strokeRect(28, 90, 200, 250);
  });

function textSign(text: string, color: string, bg: string) {
  return canvasTex(256, 64, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, 256, 64);
    c.fillStyle = color;
    c.font = 'bold 40px Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 128, 34);
  });
}

// Visage de l'apparition à la mort.
export function faceTexture() {
  return canvasTex(512, 512, (c) => {
    c.clearRect(0, 0, 512, 512);
    // peau : grise, éclairée d'en bas par la lampe
    const g = c.createRadialGradient(256, 330, 30, 256, 250, 260);
    g.addColorStop(0, '#b8b1a3');
    g.addColorStop(0.45, '#6e675c');
    g.addColorStop(0.8, '#2a2622');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(256, 270, 150, 240, 0, 0, Math.PI * 2);
    c.fill();
    const hole = (x: number, y: number, rx: number, ry: number) => {
      c.save();
      c.translate(x, y);
      c.scale(rx / 100, ry / 100);
      const h = c.createRadialGradient(0, 0, 10, 0, 0, 100);
      h.addColorStop(0, 'rgba(0,0,0,1)');
      h.addColorStop(0.6, 'rgba(0,0,0,0.92)');
      h.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = h;
      c.beginPath();
      c.arc(0, 0, 100, 0, Math.PI * 2);
      c.fill();
      c.restore();
    };
    hole(196, 205, 52, 66); // orbites, pas tout à fait au même niveau
    hole(318, 214, 48, 60);
    hole(256, 300, 14, 22); // nez
    hole(262, 410, 46, 92); // bouche ouverte, trop longue
    c.fillStyle = '#ff7a2a';
    c.shadowColor = '#ff5a10';
    c.shadowBlur = 14;
    c.beginPath();
    c.arc(201, 214, 4, 0, Math.PI * 2);
    c.arc(314, 220, 3, 0, Math.PI * 2);
    c.fill();
    c.shadowBlur = 0;
    // grain
    const img = c.getImageData(0, 0, 512, 512);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 40;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    c.putImageData(img, 0, 0);
  });
}

const EYE_COLORS = [0xff4d1a, 0x56ff7a, 0xbfe3ff, 0xffd23a];

export interface Creature {
  group: THREE.Group;
  body: THREE.Group;
  skin: THREE.MeshStandardMaterial;
  eyes: THREE.Mesh[];
  baseScale: number;
  lean: number;
  phase: number;
}

export function makeCreature(id: number, eyeColor?: number): Creature {
  const skin = new THREE.MeshStandardMaterial({ color: 0x0c0b0c, roughness: 0.95, transparent: id === 2, opacity: id === 2 ? 0.75 : 1 });
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 1.1, 4, 10), skin);
  torso.scale.set(0.9, 1, 0.65);
  torso.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), skin);
  head.scale.set(0.9, 1.15, 1);
  head.position.set(0, 1.98, 0.1);
  body.add(torso, head);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.45, 6), skin);
    arm.position.set(s * 0.33, 1.05, 0.08);
    arm.rotation.z = s * 0.08;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), skin);
    hand.scale.set(0.7, 2.2, 0.7);
    hand.position.set(s * 0.39, 0.25, 0.1);
    body.add(arm, hand);
  }
  const eyeMat = new THREE.MeshBasicMaterial({ color: eyeColor ?? EYE_COLORS[id] });
  const eyes: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), eyeMat);
    e.position.set(s * 0.07, 2.0, 0.27);
    group.add(e);
    eyes.push(e);
  }
  if (id === 0) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.03, 6, 14), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.6, roughness: 0.5 }));
    wheel.position.set(0, 0.15, 0);
    wheel.rotation.y = Math.PI / 2;
    body.add(wheel);
  }
  if (id === 1) {
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), new THREE.MeshBasicMaterial({ color: 0x56ff7a }));
    led.position.set(0.08, 1.45, 0.2);
    led.name = 'led';
    body.add(led);
  }
  const baseScale = [1, 1.12, 1, 0.78][id] ?? 1;
  const lean = [0.32, 0.05, 0.25, 0.45][id] ?? 0.1;
  group.scale.setScalar(baseScale);
  body.rotation.x = lean;
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return { group, body, skin, eyes, baseScale, lean, phase: Math.random() * 10 };
}

function makeBonus(level: number): THREE.Group {
  const g = new THREE.Group();
  const m = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, emissive: c, emissiveIntensity: 0.25 });
  switch (level) {
    case 1: {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m(0x2d6a3a));
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.16), m(0x2d6a3a));
      brim.position.set(0, 0, 0.18);
      g.add(cap, brim);
      break;
    }
    case 2: {
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.1), m(0xb33a22)));
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3), m(0xcccccc));
      ant.position.set(0.1, 0.22, 0);
      g.add(ant);
      break;
    }
    case 3:
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.34, 12), m(0x9aa2a6)));
      break;
    case 4: {
      g.add(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 16), m(0xc8b26a)));
      const key = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.01), m(0xc8c8c8));
      key.position.y = -0.12;
      g.add(key);
      break;
    }
    default:
      g.add(new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.015, 6, 20), m(0xffb3c8)));
  }
  return g;
}

export class World {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  flashlight: THREE.SpotLight;
  near: THREE.PointLight;
  flareLight: THREE.PointLight;
  hemi: THREE.HemisphereLight;
  level = new THREE.Group();
  creatures: Creature[] = [];
  phantom: Creature;
  crumbMesh?: THREE.InstancedMesh;
  crumbIndex = new Map<number, number>();
  flares = new Map<number, { mesh: THREE.Object3D; light: THREE.PointLight }>();
  lamps?: THREE.InstancedMesh;
  lampMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xdff2ff, emissiveIntensity: 1 });
  windowMat?: THREE.MeshStandardMaterial;
  bonus?: THREE.Group;
  sheets: THREE.Mesh[] = [];
  faceMat: THREE.MeshBasicMaterial;
  face: THREE.Mesh;
  fog = new THREE.FogExp2(0x000000, 0.1);
  power = 1;
  lightning = 0;
  private dummy = new THREE.Object3D();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 80);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera, this.level);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x000000);

    this.flashlight = new THREE.SpotLight(0xfff0d0, 60, 22, 0.42, 0.55, 2);
    this.flashlight.position.set(0.18, -0.15, 0);
    this.flashlight.castShadow = true;
    this.flashlight.shadow.mapSize.set(1024, 1024);
    this.flashlight.shadow.camera.near = 0.2;
    this.flashlight.shadow.bias = -0.0005;
    const target = new THREE.Object3D();
    target.position.set(0.1, -0.2, -3);
    this.camera.add(this.flashlight, target);
    this.flashlight.target = target;
    this.near = new THREE.PointLight(0xc8d0ff, 0.8, 5, 2);
    this.camera.add(this.near);
    this.flareLight = new THREE.PointLight(0xff4a14, 0, 16, 1.6);
    this.flareLight.position.set(-0.3, -0.3, -0.3);
    this.camera.add(this.flareLight);
    this.hemi = new THREE.HemisphereLight(0xcfe0ff, 0x8a8172, 0.1);
    this.scene.add(this.hemi);

    for (let i = 0; i < 4; i++) {
      const c = makeCreature(i);
      this.creatures.push(c);
      this.scene.add(c.group);
    }
    this.phantom = makeCreature(-1, 0xf2f2f2);
    this.phantom.group.visible = false;
    this.scene.add(this.phantom.group);

    this.faceMat = new THREE.MeshBasicMaterial({ map: faceTexture(), transparent: true, depthTest: false, fog: false });
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.faceMat);
    this.face.position.set(0, 0, -0.5);
    this.face.renderOrder = 10;
    this.face.visible = false;
    this.camera.add(this.face);
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  build(game: Game) {
    for (const o of [...this.level.children]) {
      this.level.remove(o);
      o.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mt of mats) {
            const map = (mt as THREE.MeshStandardMaterial).map;
            if (map && mt !== this.faceMat) map.dispose();
            if (mt !== this.lampMat) mt.dispose();
          }
        }
      });
    }
    this.crumbIndex.clear();
    this.flares.clear();
    this.sheets = [];
    const g = game.grid;
    const theme = THEMES[(game.level - 1) % THEMES.length];
    this.fog.color.setHex(theme.fog);
    this.scene.background = new THREE.Color(theme.fog);

    const isWall = (x: number, y: number) => x < 0 || y < 0 || x >= g.w || y >= g.h || g.cells[y * g.w + x] === '#';
    const visible = (x: number, y: number) => {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!isWall(x + dx, y + dy)) return true;
      return false;
    };
    const walls: { x: number; y: number }[] = [];
    const windows: { x: number; y: number }[] = [];
    for (let y = 0; y < g.h; y++)
      for (let x = 0; x < g.w; x++) {
        const c = g.cells[y * g.w + x];
        if (c !== '#' && c !== 'h') continue;
        if (c === '#' && !visible(x, y)) continue;
        const border = x === 0 || y === 0 || x === g.w - 1 || y === g.h - 1;
        if (c === '#' && border && (x + y) % 3 === 0) windows.push({ x, y });
        else walls.push({ x, y });
      }
    const box = new THREE.BoxGeometry(TILE, H, TILE);
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTexture(theme), roughness: 0.85 });
    const wallMesh = new THREE.InstancedMesh(box, wallMat, walls.length);
    walls.forEach((p, i) => {
      this.dummy.position.set((p.x + 0.5) * TILE, H / 2, (p.y + 0.5) * TILE);
      this.dummy.updateMatrix();
      wallMesh.setMatrixAt(i, this.dummy.matrix);
    });
    wallMesh.castShadow = wallMesh.receiveShadow = true;
    this.level.add(wallMesh);

    const wt = windowTex();
    this.windowMat = new THREE.MeshStandardMaterial({ map: wt, emissiveMap: wt, emissive: 0xbfd8ff, emissiveIntensity: 0, roughness: 0.3 });
    const winMesh = new THREE.InstancedMesh(box.clone(), this.windowMat, windows.length);
    windows.forEach((p, i) => {
      this.dummy.position.set((p.x + 0.5) * TILE, H / 2, (p.y + 0.5) * TILE);
      this.dummy.updateMatrix();
      winMesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.level.add(winMesh);

    // tunnel : le couloir continue dans le noir de l'autre côté
    const W = g.w * TILE;
    const D = g.h * TILE;
    const ft = floorTexture(theme);
    ft.repeat.set(g.w / 2, g.h / 2);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 8 * TILE, D),
      new THREE.MeshStandardMaterial({ map: ft, roughness: theme.pattern === 'tiles' ? 0.25 : 0.7, metalness: 0.05 }),
    );
    (floor.material as THREE.MeshStandardMaterial).map!.repeat.set((g.w + 8) / 2, g.h / 2);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, D / 2);
    floor.receiveShadow = true;
    this.level.add(floor);
    const ct = ceilingTexture(theme);
    ct.repeat.set(g.w + 8, g.h);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W + 8 * TILE, D), new THREE.MeshStandardMaterial({ map: ct, roughness: 0.95 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(W / 2, H, D / 2);
    this.level.add(ceil);
    // murs du tunnel hors du plan
    const tunnelWalls = new THREE.InstancedMesh(box.clone(), wallMat, 4 * 4);
    let k = 0;
    for (const side of [-1, 1])
      for (let i = 1; i <= 4; i++)
        for (const dy of [-1, 1]) {
          const x = side < 0 ? -i : g.w - 1 + i;
          this.dummy.position.set((x + 0.5) * TILE, H / 2, (g.tunnelRow + dy + 0.5) * TILE);
          this.dummy.updateMatrix();
          tunnelWalls.setMatrixAt(k++, this.dummy.matrix);
        }
    this.level.add(tunnelWalls);

    // néons au plafond
    const lampsAt: { x: number; y: number }[] = [];
    for (let y = 0; y < g.h; y++)
      for (let x = 0; x < g.w; x++) if (game.open(x, y) && (x * 7 + y * 3) % 5 === 0) lampsAt.push({ x, y });
    this.lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.05, 0.25), this.lampMat, lampsAt.length);
    lampsAt.forEach((p, i) => {
      this.dummy.position.set((p.x + 0.5) * TILE, H - 0.03, (p.y + 0.5) * TILE);
      this.dummy.rotation.y = (p.x + p.y) % 2 ? Math.PI / 2 : 0;
      this.dummy.updateMatrix();
      this.lamps!.setMatrixAt(i, this.dummy.matrix);
    });
    this.dummy.rotation.set(0, 0, 0);
    this.level.add(this.lamps);

    // gélules
    const crumbs: number[] = [];
    game.crumbs.forEach((c, i) => c === 1 && crumbs.push(i));
    const pill = new THREE.CapsuleGeometry(0.07, 0.18, 3, 8);
    pill.rotateZ(Math.PI / 2);
    this.crumbMesh = new THREE.InstancedMesh(
      pill,
      new THREE.MeshStandardMaterial({ color: 0xff8a2a, emissive: 0xff6a10, emissiveIntensity: 0.55, roughness: 0.35 }),
      crumbs.length,
    );
    crumbs.forEach((ci, i) => {
      const x = ci % g.w;
      const y = (ci - x) / g.w;
      this.dummy.position.set((x + 0.5) * TILE, 0.09, (y + 0.5) * TILE);
      this.dummy.rotation.y = ((x * 13 + y * 7) % 10) / 3;
      this.dummy.updateMatrix();
      this.crumbMesh!.setMatrixAt(i, this.dummy.matrix);
      this.crumbIndex.set(ci, i);
    });
    this.dummy.rotation.set(0, 0, 0);
    this.level.add(this.crumbMesh);

    // fusées de détresse
    game.crumbs.forEach((c, i) => {
      if (c !== 2) return;
      const x = i % g.w;
      const y = (i - x) / g.w;
      const grp = new THREE.Group();
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.4, 8), new THREE.MeshStandardMaterial({ color: 0xc81e12, roughness: 0.6 }));
      stick.rotation.z = Math.PI / 2;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb070 }));
      tip.position.x = 0.22;
      grp.add(stick, tip);
      grp.position.set((x + 0.5) * TILE, 0.06, (y + 0.5) * TILE);
      grp.rotation.y = x < g.w / 2 ? 0.6 : 2.5;
      const light = new THREE.PointLight(0xff3a10, 3, 7, 2);
      light.position.set((x + 0.5) * TILE, 0.4, (y + 0.5) * TILE);
      this.level.add(grp, light);
      this.flares.set(i, { mesh: grp, light });
    });

    // porte de la morgue et panneaux
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(TILE * 0.98, H * 0.8, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x6f7476, metalness: 0.5, roughness: 0.5 }),
    );
    door.position.set((g.door.x + 0.5) * TILE, H * 0.4, (g.door.y + 0.5) * TILE);
    const morgue = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.32), new THREE.MeshBasicMaterial({ map: textSign('MORGUE', '#d8d2c4', '#1b1b1b') }));
    morgue.position.set((g.door.x + 0.5) * TILE, H * 0.88, (g.door.y + 0.5) * TILE - 0.08);
    morgue.rotation.y = Math.PI;
    this.level.add(door, morgue);
    for (const x of [0.5, g.w - 0.5]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.08), [
        ...Array(4).fill(new THREE.MeshBasicMaterial({ color: 0x441108 })),
        new THREE.MeshBasicMaterial({ map: textSign('SORTIE', '#ff5a1e', '#1a0603') }),
        new THREE.MeshBasicMaterial({ map: textSign('SORTIE', '#ff5a1e', '#1a0603') }),
      ]);
      s.position.set(x * TILE, H - 0.3, (g.tunnelRow + 0.5) * TILE);
      s.rotation.y = Math.PI / 2;
      this.level.add(s);
    }

    // draps de la buanderie, panneaux lumineux de radiologie
    if (theme.pattern === 'tiles' || theme.pattern === 'concrete') {
      for (let y = 0; y < g.h; y++)
        for (let x = 0; x < g.w; x++) {
          if (!game.open(x, y) || (x * 11 + y * 5) % 9 !== 0) continue;
          if (theme.pattern === 'tiles') {
            const sheet = new THREE.Mesh(
              new THREE.PlaneGeometry(1.4, 1.8, 4, 6),
              new THREE.MeshStandardMaterial({ color: 0xd9d6cc, side: THREE.DoubleSide, roughness: 1, transparent: true, opacity: 0.92 }),
            );
            sheet.position.set((x + 0.5) * TILE, H - 0.95, (y + 0.5) * TILE);
            sheet.rotation.y = (x + y) % 2 ? Math.PI / 2 : 0;
            sheet.castShadow = true;
            this.sheets.push(sheet);
            this.level.add(sheet);
          }
        }
    }
    if (theme.pattern === 'concrete') {
      const boxes = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xcfe6ff, emissiveIntensity: 0.6 });
      for (let y = 1; y < g.h - 1; y++)
        for (let x = 1; x < g.w - 1; x++) {
          if (!game.open(x, y) || (x * 3 + y * 7) % 11 !== 0) continue;
          for (let d = 0; d < 4; d++) {
            if (game.open(x + DX[d], y + DY[d])) continue;
            const lb = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.55, 0.04), boxes);
            lb.position.set((x + 0.5 + DX[d] * 0.48) * TILE, 1.7, (y + 0.5 + DY[d] * 0.48) * TILE);
            lb.rotation.y = DX[d] !== 0 ? Math.PI / 2 : 0;
            lb.name = 'lightbox';
            this.level.add(lb);
            break;
          }
        }
    }

    this.bonus = makeBonus(game.level);
    this.bonus.position.set((g.player.x + 0.5) * TILE, 0.7, (g.player.y + 0.5) * TILE);
    this.bonus.visible = false;
    this.level.add(this.bonus);
  }

  eatCrumb(index: number) {
    const i = this.crumbIndex.get(index);
    if (i !== undefined && this.crumbMesh) {
      this.dummy.position.set(0, -10, 0);
      this.dummy.updateMatrix();
      this.crumbMesh.setMatrixAt(i, this.dummy.matrix);
      this.crumbMesh.instanceMatrix.needsUpdate = true;
    }
    const f = this.flares.get(index);
    if (f) {
      f.mesh.visible = false;
      f.light.visible = false;
    }
  }

  // Met tout à jour d'après la partie. power : 1 lumière, 0 noir.
  update(game: Game, dt: number, time: number, opts: { flicker: number; frightLeft: number }) {
    const g = game.grid;
    const p = game.player;
    // lumières
    const lamp = this.power * (opts.flicker > 0 && Math.random() < opts.flicker ? 0.15 : 1);
    this.lampMat.emissiveIntensity = lamp * 1.4;
    this.hemi.intensity = 0.04 + lamp * 1.1 + this.lightning * 1.5;
    this.fog.density = 0.11 - this.power * 0.045;
    if (this.windowMat) this.windowMat.emissiveIntensity = 0.03 + this.lightning * 2.5;
    const flick = opts.flicker > 0 && Math.random() < opts.flicker * 0.7 ? 0.1 : 1;
    this.flashlight.intensity = 60 * flick;
    const fr = opts.frightLeft;
    this.flareLight.intensity = fr > 0 ? (fr < 3 ? (Math.random() < 0.4 ? 1.5 : 7) : 6 + Math.random() * 3) : 0;
    for (const f of this.flares.values()) f.light.intensity = 2 + Math.random() * 2.5;

    if (this.crumbMesh) {
      const m = this.crumbMesh.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = 0.45 + Math.sin(time * 2) * 0.12;
    }
    for (const s of this.sheets) s.rotation.z = Math.sin(time * 0.7 + s.position.x) * 0.06;
    for (const o of this.level.children)
      if (o.name === 'lightbox') ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = Math.random() < 0.03 ? 0.05 : 0.6;

    if (this.bonus) {
      this.bonus.visible = game.bonus.active;
      this.bonus.rotation.y += dt;
      this.bonus.position.y = 0.7 + Math.sin(time * 2) * 0.05;
    }

    // ennemis
    game.ghosts.forEach((gh, i) => {
      const c = this.creatures[i];
      const pos = game.ghostPos(gh);
            c.group.position.set(pos.x * TILE, 0, pos.y * TILE);
      // tunnel : on montre l'ennemi du côté le plus proche du joueur
      if (pos.x - p.x > g.w / 2) c.group.position.x -= g.w * TILE;
      if (p.x - pos.x > g.w / 2) c.group.position.x += g.w * TILE;
      const yaw = Math.atan2(DX[gh.dir], DY[gh.dir]);
      let dy = yaw - c.group.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      c.group.rotation.y += dy * Math.min(1, dt * 10);
      const eyesOnly = gh.mode === 'eyes';
      c.body.visible = !eyesOnly;
      const t = time + c.phase;
      if (gh.frightened) {
        const blink = fr < 3 && Math.floor(time * 6) % 2 === 0;
        c.skin.color.setHex(blink ? 0x0c0b0c : 0xd6d0c2);
        c.skin.emissive.setHex(blink ? 0x000000 : 0x2a2620);
        c.group.scale.setScalar(c.baseScale * 0.82);
        c.body.position.x = (Math.random() - 0.5) * 0.06;
        c.body.rotation.x = 0.7;
      } else {
        c.skin.color.setHex(0x0c0b0c);
        c.skin.emissive.setHex(0x000000);
        c.group.scale.setScalar(c.baseScale);
        c.body.position.x = 0;
        c.body.rotation.x = c.lean + Math.sin(t * 3) * 0.05;
        c.body.rotation.z = Math.sin(t * 1.7) * 0.06;
      }
      if (gh.mode === 'house') {
        c.group.position.y = Math.sin(t * 2) * 0.05;
        c.group.rotation.y = 0;
      } else c.group.position.y = eyesOnly ? 0.2 * Math.sin(t * 8) : 0;
      const led = c.body.getObjectByName('led');
      if (led) led.visible = Math.floor(time * (game.chase ? 2.2 : 1.1)) % 2 === 0;
    });

    // caméra
    this.camera.position.set(p.x * TILE, EYE, p.y * TILE);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
