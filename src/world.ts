// Le rendu three.js : l'étage, les lumières, les ennemis. Tout est dessiné en code.
import * as THREE from 'three';
import { DX, DY, type Game } from './sim.ts';
import { TILE } from './rules.ts';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { HorrorShader, makeBeam, makeDust, Sparks } from './fx.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import modelsUrl from './assets/modeles.glb?url';
// textures cuites dans Blender (tools/blender/textures.py)
const TEX_URLS = import.meta.glob('./assets/tex/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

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
  body: THREE.Object3D;
  mats: { m: THREE.MeshStandardMaterial; color: THREE.Color; emissive: THREE.Color }[];
  eyes: THREE.Object3D[];
  screen?: THREE.MeshStandardMaterial;
  baseScale: number;
  phase: number;
}

// Les modèles viennent de Blender (tools/blender/modeles.py).
const CREATURE_MODELS = ['Creature_Roue', 'Creature_Bip', 'Creature_Echo', 'Creature_Toux'];
const PALE = new THREE.Color(0xd6d0c2);
const PALE_GLOW = new THREE.Color(0x2a2620);

function makeCreature(lib: Map<string, THREE.Object3D>, id: number, eyeColor?: number): Creature {
  const body = lib.get(CREATURE_MODELS[id < 0 ? 2 : id])!.clone(true);
  body.position.set(0, 0, 0);
  const group = new THREE.Group();
  group.add(body);
  const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(eyeColor ?? EYE_COLORS[id]).multiplyScalar(5) });
  const mats: Creature['mats'] = [];
  const eyes: THREE.Object3D[] = [];
  let screen: THREE.MeshStandardMaterial | undefined;
  body.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    if (o.name.startsWith('Oeil')) {
      mesh.material = eyeMat;
      eyes.push(o);
      return;
    }
    const m = (mesh.material as THREE.MeshStandardMaterial).clone();
    mesh.material = m;
    if (o.name === 'Bip_ecran') screen = m;
    if (id === 2 || id < 0) {
      m.transparent = true;
      m.opacity = 0.72;
    }
    mats.push({ m, color: m.color.clone(), emissive: m.emissive.clone() });
  });
  const baseScale = id === 1 ? 1.05 : 1;
  group.scale.setScalar(baseScale);
  return { group, body, mats, eyes, screen, baseScale, phase: Math.random() * 10 };
}

// Copie un modèle en autant d'exemplaires que de matrices, une InstancedMesh par pièce.
function instanced(proto: THREE.Object3D, mats: THREE.Matrix4[]): THREE.InstancedMesh[] {
  const root = proto.clone(true);
  root.position.set(0, 0, 0);
  root.updateMatrixWorld(true);
  const out: THREE.InstancedMesh[] = [];
  const m = new THREE.Matrix4();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, mats.length);
    im.name = o.name;
    im.userData.shared = true;
    mats.forEach((M, i) => im.setMatrixAt(i, m.multiplyMatrices(M, mesh.matrixWorld)));
    im.castShadow = true;
    out.push(im);
  });
  return out;
}

// Mobilier par étage : le premier sert le plus souvent.
const PROPS = [
  ['Brancard', 'Fauteuil', 'Chaises', 'Brancard'],
  ['Lit', 'Chaises', 'Fauteuil'],
  ['Brancard', 'Fauteuil', 'Lit'],
  ['Chariot', 'Lit', 'Fauteuil'],
  ['Chariot', 'Fauteuil', 'Brancard'],
];
const LONG = new Set(['Brancard', 'Lit']);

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
  phantom!: Creature;
  crumbIndex = new Map<number, number>();
  flares = new Map<number, { mesh: THREE.Object3D; light: THREE.PointLight }>();
  lamps?: THREE.InstancedMesh;
  lampMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xdff2ff, emissiveIntensity: 1 });
  lib = new Map<string, THREE.Object3D>();
  tex = new Map<string, THREE.Texture>();
  crumbMeshes: THREE.InstancedMesh[] = [];
  pillMat?: THREE.MeshStandardMaterial;
  windowMat?: THREE.MeshStandardMaterial;
  bonus?: THREE.Group;
  sheets: THREE.Mesh[] = [];
  faceMat: THREE.MeshBasicMaterial;
  face: THREE.Mesh;
  fog = new THREE.FogExp2(0x000000, 0.1);
  power = 1;
  lightning = 0;
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  horror: ShaderPass;
  beam: THREE.Mesh;
  dust: THREE.Points;
  sparks = new Sparks();
  heldFlare = new THREE.Group();
  radarObj = new THREE.Group();
  lampPos: THREE.Vector3[] = [];
  private dummy = new THREE.Object3D();
  private tmp = new THREE.Vector3();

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

    this.flashlight = new THREE.SpotLight(0xfff0d0, 30, 22, 0.42, 0.55, 2);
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
    this.flareLight.position.set(-0.2, 0.1, -1.0);
    this.camera.add(this.flareLight);
    this.hemi = new THREE.HemisphereLight(0xcfe0ff, 0x8a8172, 0.1);
    this.scene.add(this.hemi);

    this.faceMat = new THREE.MeshBasicMaterial({ map: faceTexture(), transparent: true, depthTest: false, fog: false });
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.faceMat);
    this.face.position.set(0, 0, -0.5);
    this.face.renderOrder = 10;
    this.face.visible = false;
    this.camera.add(this.face);

    // faisceau, poussière, étincelles
    this.beam = makeBeam();
    this.beam.position.set(0.18, -0.15, 0);
    this.beam.rotation.set(0.02, 0.03, 0);
    this.camera.add(this.beam);
    this.dust = makeDust();
    this.scene.add(this.dust, this.sparks.points);

    this.heldFlare.visible = false;
    this.radarObj.visible = false;
    this.camera.add(this.heldFlare);
    this.scene.add(this.radarObj);

    // post-traitement
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.4, 0.85);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.horror = new ShaderPass(HorrorShader);
    this.composer.addPass(this.horror);
  }

  // Charge les modèles faits dans Blender, puis crée les ennemis, la fusée en main et le talkie.
  async load() {
    const loader = new THREE.TextureLoader();
    await Promise.all(
      Object.entries(TEX_URLS).map(async ([path, url]) => {
        const t = await loader.loadAsync(url);
        const name = path.split('/').pop()!.replace('.jpg', '');
        t.colorSpace = name.endsWith('_c') ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        this.tex.set(name, t);
      }),
    );
    const gltf = await new GLTFLoader().loadAsync(modelsUrl);
    for (const o of [...gltf.scene.children]) this.lib.set(o.name, o);
    // les émissions de Blender sont fortes pour son rendu ; ici le halo s'en charge
    gltf.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.name === 'Flamme') m.emissiveIntensity = 2.2;
      if (m?.name === 'Neon') m.emissiveIntensity = 3;
    });
    for (let i = 0; i < 4; i++) {
      const c = makeCreature(this.lib, i);
      this.creatures.push(c);
      this.scene.add(c.group);
    }
    this.phantom = makeCreature(this.lib, -1, 0xf2f2f2);
    this.phantom.group.visible = false;
    this.scene.add(this.phantom.group);

    const held = this.lib.get('Fusee')!.clone(true);
    held.position.set(0, 0, 0);
    held.rotation.set(0, 0, Math.PI / 2 - 0.3);
    held.scale.setScalar(0.75);
    this.heldFlare.add(held);
    this.heldFlare.position.set(-0.24, -0.26, -0.45);
    this.heldFlare.rotation.set(-0.45, 0.2, 0.2);
    const fire = held.getObjectByName('Fu_bout')!;
    fire.name = 'fire';
    // la fusée en main : matériaux à elle, assez sombres pour ne pas éblouir de si près
    held.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = (mesh.material as THREE.MeshStandardMaterial).clone();
      if (o === fire) m.emissiveIntensity = 1.2;
      else m.color.multiplyScalar(0.35);
      mesh.material = m;
    });

    const tk = this.lib.get('Talkie')!.clone(true);
    tk.position.set(0, 0, 0);
    tk.scale.setScalar(1.6);
    this.radarObj.add(tk);
    const led = tk.getObjectByName('Talkie_led')!;
    led.name = 'led';
    const glow = new THREE.PointLight(0x4fb0ff, 2, 4, 2);
    glow.position.y = 0.45;
    glow.name = 'glow';
    this.radarObj.add(glow);
    this.radarObj.traverse((o) => (o.castShadow = true));
  }

  private place(name: string, x: number, y: number, z: number, rotY: number, scale = 1) {
    const o = this.lib.get(name)!.clone(true);
    o.position.set(x, y, z);
    o.rotation.set(0, rotY, 0);
    o.scale.setScalar(scale);
    o.traverse((m) => {
      m.castShadow = (m as THREE.Mesh).isMesh;
      m.userData.shared = true;
    });
    this.level.add(o);
    return o;
  }

  // Réglages du post-traitement, pilotés par la peur.
  setFx(o: { aberration: number; grain: number; warp: number; tintAmount: number; tint?: THREE.ColorRepresentation; time: number }) {
    const u = this.horror.uniforms;
    u.aberration.value = o.aberration;
    u.grain.value = o.grain;
    u.warp.value = o.warp;
    u.tintAmount.value = o.tintAmount;
    if (o.tint !== undefined) (u.tint.value as THREE.Color).set(o.tint);
    u.time.value = o.time;
  }

  // Le courant saute : des étincelles tombent des néons proches.
  sparkLamps(x: number, z: number) {
    const near = this.lampPos.filter((p) => Math.hypot(p.x - x, p.z - z) < 9);
    for (const p of near.slice(0, 4)) this.sparks.burst(p, 18, new THREE.Color(2.5, 2.8, 3.5), { speed: 1.2, up: -0.2, life: 1.1, gravity: 9 });
  }

  burstAt(x: number, y: number, z: number, count: number, color: THREE.ColorRepresentation, o?: Parameters<Sparks['burst']>[3]) {
    this.sparks.burst(this.tmp.set(x, y, z), count, new THREE.Color(color).multiplyScalar(1.6), o);
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    (this.dust.material as THREE.ShaderMaterial).uniforms.px.value = this.renderer.getPixelRatio() * (h / 700);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  build(game: Game) {
    for (const o of [...this.level.children]) {
      this.level.remove(o);
      o.traverse((m) => {
        const mesh = m as THREE.Mesh;
        // les modèles et les textures de Blender servent d'un étage à l'autre : on ne libère que le reste
        if (mesh.isMesh && !mesh.userData.shared) {
          mesh.geometry.dispose();
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mt of mats) mt.dispose();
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
    const tn = ((game.level - 1) % THEMES.length) + 1;
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.tex.get(`mur${tn}_c`),
      normalMap: this.tex.get(`mur${tn}_n`),
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: theme.pattern === 'tiles' ? 0.35 : 0.85,
    });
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
    const fc = this.tex.get(`sol${tn}_c`)!;
    const fn = this.tex.get(`sol${tn}_n`)!;
    for (const t of [fc, fn]) t.repeat.set(g.w + 8, g.h);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 8 * TILE, D),
      new THREE.MeshStandardMaterial({ map: fc, normalMap: fn, roughness: theme.pattern === 'tiles' ? 0.2 : 0.55, metalness: 0.05 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, D / 2);
    floor.receiveShadow = true;
    this.level.add(floor);
    const cc = this.tex.get('plafond_c')!;
    const cn = this.tex.get('plafond_n')!;
    for (const t of [cc, cn]) t.repeat.set(g.w + 8, g.h);
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 8 * TILE, D),
      new THREE.MeshStandardMaterial({ map: cc, normalMap: cn, color: new THREE.Color(theme.ceiling).multiplyScalar(1.6), roughness: 0.95 }),
    );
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
    const lampMs = lampsAt.map((p) => {
      this.dummy.position.set((p.x + 0.5) * TILE, H - 0.03, (p.y + 0.5) * TILE);
      this.dummy.rotation.y = (p.x + p.y) % 2 ? Math.PI / 2 : 0;
      this.dummy.updateMatrix();
      return this.dummy.matrix.clone();
    });
    this.dummy.rotation.set(0, 0, 0);
    this.lampPos = lampsAt.map((p) => new THREE.Vector3((p.x + 0.5) * TILE, H - 0.1, (p.y + 0.5) * TILE));
    for (const im of instanced(this.lib.get('Neon')!, lampMs)) {
      im.castShadow = false;
      if (im.name.startsWith('Neon_tube')) this.lampMat = im.material as THREE.MeshStandardMaterial;
      this.level.add(im);
    }

    // gélules
    const crumbs: number[] = [];
    game.crumbs.forEach((c, i) => c === 1 && crumbs.push(i));
    const pillMs = crumbs.map((ci, i) => {
      const x = ci % g.w;
      const y = (ci - x) / g.w;
      this.dummy.position.set((x + 0.5) * TILE, 0.07, (y + 0.5) * TILE);
      this.dummy.rotation.set(0, ((x * 13 + y * 7) % 10) / 3, 0);
      this.dummy.updateMatrix();
      this.crumbIndex.set(ci, i);
      return this.dummy.matrix.clone();
    });
    this.dummy.rotation.set(0, 0, 0);
    this.crumbMeshes = instanced(this.lib.get('Gelule')!, pillMs);
    for (const im of this.crumbMeshes) {
      im.castShadow = false;
      const mt = im.material as THREE.MeshStandardMaterial;
      if (mt.emissiveIntensity > 0 && mt.emissive.r > 0) this.pillMat = mt;
      this.level.add(im);
    }

    // fusées de détresse
    game.crumbs.forEach((c, i) => {
      if (c !== 2) return;
      const x = i % g.w;
      const y = (i - x) / g.w;
      const grp = this.place('Fusee', (x + 0.5) * TILE, 0.04, (y + 0.5) * TILE, x < g.w / 2 ? 0.6 : 2.5, 1.2);
      const light = new THREE.PointLight(0xff3a10, 3, 7, 2);
      light.position.set((x + 0.5) * TILE, 0.4, (y + 0.5) * TILE);
      this.level.add(light);
      this.flares.set(i, { mesh: grp, light });
    });

    // porte de la morgue et panneaux
    this.place('PorteMorgue', (g.door.x + 0.5) * TILE, 0, (g.door.y + 0.5) * TILE, 0);
    const morgue = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.32), new THREE.MeshBasicMaterial({ map: textSign('MORGUE', '#d8d2c4', '#1b1b1b') }));
    morgue.position.set((g.door.x + 0.5) * TILE, H * 0.88, (g.door.y + 0.5) * TILE - 0.08);
    morgue.rotation.y = Math.PI;
    this.level.add(morgue);
    for (const x of [0.5, g.w - 0.5]) {
      const s = this.place('Sortie', x * TILE, H - 0.3, (g.tunnelRow + 0.5) * TILE, Math.PI / 2, 1.3);
      for (const side of [-1, 1]) {
        const t = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.17), new THREE.MeshBasicMaterial({ map: textSign('SORTIE', '#ff7a3e', '#2a0603'), color: new THREE.Color(2.2, 2.2, 2.2) }));
        t.position.set(0, 0, side * 0.056);
        t.rotation.y = side < 0 ? Math.PI : 0;
        s.add(t);
      }
    }

    // mobilier, contre les murs des couloirs droits
    const kinds = PROPS[(game.level - 1) % PROPS.length];
    const free = (x: number, y: number) => game.open(x, y) && '. o'.includes(game.cell(x, y)) && y !== g.tunnelRow;
    let n = 0;
    for (let y = 1; y < g.h - 1; y++)
      for (let x = 1; x < g.w - 1; x++) {
        if (!free(x, y)) continue;
        if (Math.abs(x - g.player.x) + Math.abs(y - g.player.y) < 2) continue;
        if (x >= 7 && x <= 13 && y >= 7 && y <= 11) continue; // autour de la morgue
        const horiz = game.open(x - 1, y) && game.open(x + 1, y) && !game.open(x, y - 1) && !game.open(x, y + 1);
        const vert = game.open(x, y - 1) && game.open(x, y + 1) && !game.open(x - 1, y) && !game.open(x + 1, y);
        if (!horiz && !vert) continue;
        const hsh = ((x * 73856093) ^ (y * 19349663) ^ (game.level * 83492791)) >>> 0;
        if (hsh % 100 >= 16) continue;
        const kind = kinds[n++ % kinds.length];
        const side = hsh & 1 ? 1 : -1;
        const off = LONG.has(kind) ? 0.3 : 0.33;
        const wx = horiz ? 0 : side;
        const wz = horiz ? side : 0;
        const rot = Math.atan2(-wx, -wz) + (LONG.has(kind) ? Math.PI / 2 : 0) + (((hsh >> 4) % 20) - 10) / 60;
        this.place(kind, (x + 0.5 + wx * off) * TILE, 0, (y + 0.5 + wz * off) * TILE, rot);
      }
    if (game.level === 1) this.place('Chariot', (g.player.x + 0.5 + 1.6) * TILE, 0, (g.player.y + 0.5 + 0.25) * TILE, 0.4);

    // draps de la buanderie    // draps de la buanderie, panneaux lumineux de radiologie
    if (theme.pattern === 'tiles' || theme.pattern === 'concrete') {
      for (let y = 0; y < g.h; y++)
        for (let x = 0; x < g.w; x++) {
          if (!game.open(x, y) || (x * 11 + y * 5) % 9 !== 0) continue;
          if (theme.pattern === 'tiles') {
            const geo = new THREE.PlaneGeometry(1.4, 1.8, 8, 10);
            const pa = geo.attributes.position;
            for (let k = 0; k < pa.count; k++) pa.setZ(k, Math.sin(pa.getX(k) * 5 + pa.getY(k) * 1.3) * 0.06 * (0.9 - pa.getY(k) / 1.8));
            geo.computeVertexNormals();
            const sheet = new THREE.Mesh(
              geo,
              new THREE.MeshStandardMaterial({ color: 0x8c887c, side: THREE.DoubleSide, roughness: 1, transparent: true, opacity: 0.9 }),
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

    this.bonus = new THREE.Group();
    const bo = this.lib.get('Bonus' + Math.min(game.level, 5))!.clone(true);
    bo.position.set(0, 0, 0);
    bo.scale.setScalar(2.2);
    this.bonus.add(bo);
    const bl = new THREE.PointLight(0xfff0d0, 1.5, 3, 2);
    bl.position.y = 0.4;
    this.bonus.add(bl);
    this.bonus.position.set((g.player.x + 0.5) * TILE, 0.7, (g.player.y + 0.5) * TILE);
    this.bonus.visible = false;
    this.level.add(this.bonus);
  }

  eatCrumb(index: number) {
    const i = this.crumbIndex.get(index);
    if (i !== undefined) {
      this.dummy.position.set(0, -10, 0);
      this.dummy.updateMatrix();
      for (const im of this.crumbMeshes) {
        im.setMatrixAt(i, this.dummy.matrix);
        im.instanceMatrix.needsUpdate = true;
      }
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
    this.lampMat.emissiveIntensity = lamp * 3;
    this.hemi.intensity = 0.04 + lamp * 1.1 + this.lightning * 1.5;
    this.fog.density = 0.11 - this.power * 0.045;
    if (this.windowMat) this.windowMat.emissiveIntensity = 0.03 + this.lightning * 2.5;
    const flick = opts.flicker > 0 && Math.random() < opts.flicker * 0.7 ? 0.1 : 1;
    this.flashlight.intensity = 30 * flick;
    const fr = opts.frightLeft;
    this.flareLight.intensity = fr > 0 ? (fr < 3 ? (Math.random() < 0.4 ? 1.5 : 7) : 6 + Math.random() * 3) : 0;
    for (const f of this.flares.values()) f.light.intensity = 2 + Math.random() * 2.5;

    if (this.pillMat) this.pillMat.emissiveIntensity = 0.9 + Math.sin(time * 2) * 0.25;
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
      // en yeux seuls : on cache tout le reste du corps
      c.body.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.visible = !eyesOnly || o.name.startsWith('Oeil');
      });
      const t = time + c.phase;
      if (gh.frightened) {
        const blink = fr < 3 && Math.floor(time * 6) % 2 === 0;
        for (const k of c.mats) {
          k.m.color.copy(blink ? k.color : PALE);
          k.m.emissive.copy(blink ? k.emissive : PALE_GLOW);
        }
        c.group.scale.setScalar(c.baseScale * 0.85);
        c.body.position.x = (Math.random() - 0.5) * 0.06;
        c.body.rotation.x = 0.35;
      } else {
        for (const k of c.mats) {
          k.m.color.copy(k.color);
          k.m.emissive.copy(k.emissive);
        }
        c.group.scale.setScalar(c.baseScale);
        c.body.position.x = 0;
        c.body.rotation.x = Math.sin(t * 3) * 0.04;
        c.body.rotation.z = Math.sin(t * 1.7) * 0.05;
      }
      if (gh.mode === 'house') {
        c.group.position.y = Math.sin(t * 2) * 0.05;
        c.group.rotation.y = 0;
      } else c.group.position.y = eyesOnly ? 0.2 * Math.sin(t * 8) : 0;
      if (c.screen) c.screen.emissiveIntensity = Math.floor(time * (game.chase ? 2.2 : 1.1)) % 2 === 0 ? 3 : 1;
    });

    // caméra
    this.camera.position.set(p.x * TILE, EYE, p.y * TILE);

    // faisceau et poussière : bien visibles dans le noir, presque rien sous les néons
    const beamI = (this.flashlight.intensity / 30) * (1 - this.power * 0.7);
    (this.beam.material as THREE.ShaderMaterial).uniforms.intensity.value = beamI;
    const du = (this.dust.material as THREE.ShaderMaterial).uniforms;
    du.cam.value.copy(this.camera.position);
    du.time.value = time;
    du.intensity.value = beamI;

    // fusée en main, braises
    this.heldFlare.visible = fr > 0;
    if (fr > 0) {
      const fire = this.heldFlare.getObjectByName('fire')!;
      fire.scale.setScalar(0.9 + Math.random() * 0.5);
      if (Math.random() < 0.35) {
        fire.getWorldPosition(this.tmp);
        this.sparks.burst(this.tmp, 1, new THREE.Color(1.2, 0.4, 0.1), { speed: 0.5, up: 0.3, life: 0.6, gravity: 4, spread: 0.02 });
      }
    }
    this.sparks.update(dt);

    // talkie
    this.radarObj.visible = game.radar.active;
    if (game.radar.active) {
      this.radarObj.position.set((game.radar.x + 0.5) * TILE, 0.55 + Math.sin(time * 2) * 0.04, (game.radar.y + 0.5) * TILE);
      this.radarObj.rotation.y = time * 0.8;
      const on = Math.floor(time * 3) % 2 === 0;
      this.radarObj.getObjectByName('led')!.visible = on;
      (this.radarObj.getObjectByName('glow') as THREE.PointLight).intensity = on ? 3 : 0.8;
    }
  }

  render() {
    this.composer.render();
  }
}
