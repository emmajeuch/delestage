// Le rendu three.js : l'étage, les lumières, les ennemis. Tout est dessiné en code.
import * as THREE from 'three';
import { DX, DY, type Game, type Enemy } from './sim.ts';
import type { Kind } from './rules.ts';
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
// textures photo d'ambientCG (CC0), préparées par tools/blender/pbr.py
const TEX_URLS = import.meta.glob('./assets/pbr/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const H = 3; // hauteur sous plafond
const EYE = 1.6;

// L'allure de chaque étage : matériaux photo teintés, lambris et main courante d'hôpital.
interface Look {
  wall: string;
  wallTint: number;
  wallRep: [number, number];
  wallRough?: number;
  panel?: number; // lambris bas
  rail?: boolean; // main courante
  floor: string;
  floorTint: number;
  floorRep: number;
  floorRough?: number;
  ceil: string;
  ceilTint: number;
  fog: number;
  sheets?: boolean;
  lightboxes?: boolean;
}
const LOOKS: Look[] = [
  { wall: 'PaintedPlaster017', wallTint: 0xd4d8c8, wallRep: [1.2, 1.4], panel: 0x4d6b5b, rail: true, floor: 'Terrazzo005', floorTint: 0xb4b4ac, floorRep: 1, floorRough: 0.35, ceil: 'OfficeCeiling001', ceilTint: 0xb8b6ac, fog: 0x06080a },
  { wall: 'PaintedPlaster017', wallTint: 0xe2d4a8, wallRep: [1.2, 1.4], panel: 0x3b5d7d, rail: true, floor: 'Tiles139', floorTint: 0xc2b8a6, floorRep: 1, floorRough: 0.45, ceil: 'OfficeCeiling001', ceilTint: 0xb8b2a0, fog: 0x07080c },
  { wall: 'Concrete031', wallTint: 0x9aa198, wallRep: [1, 1.2], rail: true, floor: 'Concrete049', floorTint: 0x84847e, floorRep: 1, ceil: 'Concrete049', ceilTint: 0x5e5e5a, fog: 0x040506, lightboxes: true },
  { wall: 'Tiles107', wallTint: 0xc4cbc7, wallRep: [1.25, 1.5], wallRough: 0.6, floor: 'Tiles040', floorTint: 0x96a09c, floorRep: 1.25, floorRough: 0.25, ceil: 'OfficeCeiling001', ceilTint: 0x8e908c, fog: 0x05090a, sheets: true },
  { wall: 'Bricks105', wallTint: 0x93604a, wallRep: [1.25, 1.5], floor: 'Tiles140', floorTint: 0x8c8780, floorRep: 1, ceil: 'Concrete049', ceilTint: 0x45413c, fog: 0x0a0503 },
];

// Taches (eau, crasse, traînée sombre) et masque de flaque : dessinées en code, bords irréguliers.
function stainTexture(kind: number) {
  return canvasTex(256, 256, (c) => {
    c.clearRect(0, 0, 256, 256);
    const col = ['60,45,25', '30,26,22', '40,10,8', '255,255,255'][kind];
    for (let i = 0; i < 26; i++) {
      const x = 128 + (Math.random() - 0.5) * (kind === 2 ? 180 : 110);
      const y = 128 + (Math.random() - 0.5) * (kind === 2 ? 40 : 110);
      const r = 18 + Math.random() * 50;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${col},${kind === 3 ? 0.9 : 0.35})`);
      g.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
}

// Motif d'une vraie lampe torche : un point chaud, un anneau plus sombre, un halo.
function flashlightCookie() {
  return canvasTex(256, 256, (c) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, 256, 256);
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.18, '#f4f0e8');
    g.addColorStop(0.34, '#cfcac0');
    g.addColorStop(0.42, '#d6d1c7');
    g.addColorStop(0.62, '#55524c');
    g.addColorStop(0.86, '#1c1b19');
    g.addColorStop(1, '#000000');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    // poussière sur la vitre
    for (let i = 0; i < 90; i++) {
      c.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`;
      c.beginPath();
      c.arc(128 + (Math.random() - 0.5) * 140, 128 + (Math.random() - 0.5) * 140, Math.random() * 4, 0, Math.PI * 2);
      c.fill();
    }
  });
}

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

export interface Creature {
  kind: Kind | 'fantome';
  group: THREE.Group;
  body: THREE.Object3D;
  mats: { m: THREE.MeshStandardMaterial; color: THREE.Color; emissive: THREE.Color; opacity: number; transparent: boolean }[];
  eyes: THREE.Object3D[];
  eyeMat: THREE.MeshBasicMaterial;
  eyeColor: THREE.Color;
  screen?: THREE.MeshStandardMaterial;
  baseScale: number;
  phase: number;
  mixer: THREE.AnimationMixer;
  walk?: THREE.AnimationAction | null;
  idle?: THREE.AnimationAction | null;
  last: THREE.Vector3;
  flashT: number;
  heap?: THREE.Object3D; // les Draps : le tas de linge, quand ils dorment (ou sont faux)
}

// Les modèles viennent de Blender (tools/blender/modeles.py) : un par genre de monstre.
const MODEL: Record<Kind | 'fantome', { model: string; clips?: string; eye: number; scale: number; ghost?: boolean }> = {
  roue: { model: 'Creature_Roue', clips: 'Roue', eye: 0xff4d1a, scale: 1 },
  toux: { model: 'Creature_Toux', clips: 'Toux', eye: 0xffd23a, scale: 1 },
  echo: { model: 'Creature_Echo', clips: 'Echo', eye: 0xbfe3ff, scale: 1.05, ghost: true },
  bip: { model: 'Creature_Bip', clips: 'Bip', eye: 0x56ff7a, scale: 1.05 },
  drap: { model: 'Drap', eye: 0xd8d0ff, scale: 1.1 },
  disj: { model: 'Disjoncteur', eye: 0xff8a1a, scale: 1.15 },
  fantome: { model: 'Creature_Echo', clips: 'Echo', eye: 0xf2f2f2, scale: 1, ghost: true },
};
const PALE = new THREE.Color(0xd6d0c2);
const PALE_GLOW = new THREE.Color(0x2a2620);
const FRENZY_EYE = new THREE.Color(0xff1a0a).multiplyScalar(6);
const REVEAL = new THREE.Color(0x7a0a04);

function makeCreature(lib: Map<string, THREE.Object3D>, clips: THREE.AnimationClip[], kind: Kind | 'fantome'): Creature {
  const def = MODEL[kind];
  // un clone qui garde son propre squelette (SkeletonUtils), sinon il resterait figé sur l'original
  const body = cloneSkinned(lib.get(def.model)!);
  body.position.set(0, 0, 0);
  const group = new THREE.Group();
  group.add(body);
  const eyeColor = new THREE.Color(def.eye).multiplyScalar(5);
  const eyeMat = new THREE.MeshBasicMaterial({ color: eyeColor.clone() });
  const mats: Creature['mats'] = [];
  const eyes: THREE.Object3D[] = [];
  let screen: THREE.MeshStandardMaterial | undefined;
  body.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    if (o.name.startsWith('Oeil')) {
      mesh.material = eyeMat;
      eyes.push(o);
      return;
    }
    const m = (mesh.material as THREE.MeshStandardMaterial).clone();
    mesh.material = m;
    if (o.name === 'Bip_ecran') screen = m;
    if (def.ghost) {
      m.transparent = true;
      m.opacity = 0.72;
    }
    mats.push({ m, color: m.color.clone(), emissive: m.emissive.clone(), opacity: m.opacity, transparent: m.transparent });
  });
  group.scale.setScalar(def.scale);
  const mixer = new THREE.AnimationMixer(body);
  const clip = (n: string) => def.clips && clips.find((c) => c.name === `${def.clips}_${n}`);
  const walk = clip('Marche') ? mixer.clipAction(clip('Marche')!) : undefined;
  const idle = clip('Attente') ? mixer.clipAction(clip('Attente')!) : undefined;
  walk?.play();
  idle?.play();
  if (idle) idle.weight = 0;
  mixer.update(Math.random() * 3);
  let heap: THREE.Object3D | undefined;
  if (kind === 'drap') {
    heap = lib.get('TasLinge')!.clone(true);
    heap.position.set(0, 0, 0);
    heap.scale.setScalar(1 / def.scale);
    heap.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      const m = (mesh.material as THREE.MeshStandardMaterial).clone();
      mesh.material = m;
      mats.push({ m, color: m.color.clone(), emissive: m.emissive.clone(), opacity: m.opacity, transparent: m.transparent });
    });
    group.add(heap);
  }
  return { kind, group, body, mats, eyes, eyeMat, eyeColor, screen, baseScale: def.scale, phase: Math.random() * 10, mixer, walk, idle, last: new THREE.Vector3(), flashT: 0, heap };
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
  tubeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.96, 1).multiplyScalar(4), toneMapped: true });
  tubes: THREE.InstancedMesh[] = [];
  lampState: { kind: number; phase: number; b: number }[] = [];
  lampRot: number[] = [];
  areas: THREE.RectAreaLight[] = [];
  gtao!: GTAOPass;
  quality: 'ultra' | 'haute' | 'normale' = 'ultra';
  lib = new Map<string, THREE.Object3D>();
  tex = new Map<string, THREE.Texture>();
  crumbMeshes: THREE.InstancedMesh[] = [];
  pillMat?: THREE.MeshStandardMaterial;
  windowMat?: THREE.MeshStandardMaterial;
  gyroMat = new THREE.MeshStandardMaterial({ color: 0x6a0805, emissive: 0xff1a0a, emissiveIntensity: 0.2, roughness: 0.25 });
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
  clips: THREE.AnimationClip[] = [];
  keyObj = new THREE.Group();
  beacon = new THREE.Group();
  door?: THREE.Object3D;
  lift?: THREE.Object3D;
  gyros: THREE.Vector3[] = [];
  gyroMeshes: THREE.Object3D[] = [];
  redLights: THREE.PointLight[] = [];
  secretObjs: THREE.Object3D[] = [];
  redObj?: THREE.Object3D;
  shots: THREE.Mesh[] = [];
  lampPos: THREE.Vector3[] = [];
  private dummy = new THREE.Object3D();
  private tmp = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.toneMapping = THREE.AgXToneMapping;
    RectAreaLightUniformsLib.init();
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 80);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera, this.level);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x000000);

    this.flashlight = new THREE.SpotLight(0xfff0d0, 45, 24, 0.5, 0.35, 2);
    this.flashlight.map = flashlightCookie();
    this.flashlight.position.set(0.18, -0.15, 0);
    this.flashlight.castShadow = true;
    this.flashlight.shadow.mapSize.set(2048, 2048);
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
    // les néons les plus proches éclairent pour de vrai (lumières de surface, comme un tube)
    for (let i = 0; i < 6; i++) {
      const a = new THREE.RectAreaLight(0xe6f0ff, 0, 1.15, 0.22);
      a.rotation.x = -Math.PI / 2;
      this.areas.push(a);
      this.scene.add(a);
    }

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
    this.camera.add(this.heldFlare);

    // la clé du local électrique, dans la réserve
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.016, 8, 20), new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: 0.3, emissive: 0x3a2a08 }));
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.2, 0.012), ring.material);
    shaft.position.y = -0.17;
    const bit = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.012), ring.material);
    bit.position.set(0.03, -0.24, 0);
    const tag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.005), new THREE.MeshStandardMaterial({ color: 0xd8302a, roughness: 0.6 }));
    tag.position.set(-0.07, 0.06, 0);
    const kl = new THREE.PointLight(0xffd27a, 4, 5, 2);
    this.keyObj.add(ring, shaft, bit, tag, kl);
    this.keyObj.visible = false;
    this.scene.add(this.keyObj);
    // balise de l'ascenseur pendant la fuite
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 3, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1, 0.5).multiplyScalar(0.6), transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    );
    col.position.y = 1.5;
    const bl = new THREE.PointLight(0x5cff8a, 6, 8, 2);
    bl.position.y = 2.2;
    this.beacon.add(col, bl);
    this.beacon.visible = false;
    this.scene.add(this.beacon);
    // lumières d'alarme (frénésie) : les gyrophares les plus proches tournent
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xff1a0a, 0, 9, 2);
      this.redLights.push(l);
      this.scene.add(l);
    }
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.4 }));
      m.visible = false;
      this.shots.push(m);
      this.scene.add(m);
    }

    // post-traitement
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.gtao = new GTAOPass(this.scene, this.camera, 512, 512);
    this.gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.2, scale: 1.2, samples: 8 });
    this.gtao.updatePdMaterial({ samples: 8, rings: 2, radius: 4 });
    this.gtao.blendIntensity = 1;
    this.composer.addPass(this.gtao);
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
    this.clips = gltf.animations;
    this.phantom = makeCreature(this.lib, gltf.animations, 'fantome');
    if (this.phantom.walk) this.phantom.walk.weight = 0;
    if (this.phantom.idle) this.phantom.idle.weight = 1;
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

  // ultra : ombres de contact (coûteuses, la scène est rendue deux fois) ; haute : sans ; normale : image plus petite
  setQuality(q: 'ultra' | 'haute' | 'normale') {
    this.quality = q;
    this.gtao.enabled = q === 'ultra';
    this.renderer.setPixelRatio(q === 'ultra' ? Math.min(devicePixelRatio, 1.5) : q === 'haute' ? 1 : 0.8);
    const s = q === 'normale' ? 1024 : 2048;
    if (this.flashlight.shadow.mapSize.x !== s) {
      this.flashlight.shadow.mapSize.set(s, s);
      this.flashlight.shadow.map?.dispose();
      this.flashlight.shadow.map = null;
    }
    this.resize(innerWidth, innerHeight);
  }

  // Un matériau photo (couleur, relief, rugosité et occlusion) répété rx × ry fois.
  private pbr(name: string, rx: number, ry: number, tint: number, extra: THREE.MeshStandardMaterialParameters = {}) {
    const t = (suffix: string) => {
      const x = this.tex.get(`${name}_${suffix}`)!.clone();
      x.repeat.set(rx, ry);
      x.needsUpdate = true;
      return x;
    };
    const orm = t('orm');
    return new THREE.MeshStandardMaterial({ map: t('c'), normalMap: t('n'), roughnessMap: orm, aoMap: orm, color: tint, roughness: 1, metalness: 0, ...extra });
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
    this.gtao?.setSize(w * this.renderer.getPixelRatio() * 0.5, h * this.renderer.getPixelRatio() * 0.5);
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
    const look = LOOKS[(game.level - 1) % LOOKS.length];
    this.fog.color.setHex(look.fog);
    this.scene.background = new THREE.Color(look.fog);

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
    const wallMat = this.pbr(look.wall, look.wallRep[0], look.wallRep[1], look.wallTint, { roughness: look.wallRough ?? 1 });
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
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 8 * TILE, D),
      this.pbr(look.floor, (g.w + 8) * look.floorRep, g.h * look.floorRep, look.floorTint, { roughness: look.floorRough ?? 1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, D / 2);
    floor.receiveShadow = true;
    this.level.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W + 8 * TILE, D), this.pbr(look.ceil, g.w + 8, g.h, look.ceilTint));
    ceil.receiveShadow = true;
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

    // lambris, main courante, plinthe : sur chaque face de mur qui donne sur un couloir
    const faces: THREE.Matrix4[] = [];
    const faceInfo: { x: number; y: number; d: number; wall: string }[] = [];
    for (let y = 0; y < g.h; y++)
      for (let x = 0; x < g.w; x++) {
        if (!game.open(x, y)) continue;
        for (let d = 0; d < 4; d++) {
          const nx = x + DX[d];
          const ny = y + DY[d];
          if (nx < 0 || nx >= g.w) continue; // issue de secours
          const c = g.cells[ny * g.w + nx];
          if (c !== '#' && c !== 'h') continue;
          this.dummy.position.set((x + 0.5 + DX[d] * 0.5) * TILE, 0, (y + 0.5 + DY[d] * 0.5) * TILE);
          this.dummy.rotation.set(0, Math.atan2(-DX[d], -DY[d]), 0); // +Z local vers le couloir
          this.dummy.updateMatrix();
          faces.push(this.dummy.matrix.clone());
          faceInfo.push({ x, y, d, wall: `${nx},${ny}` });
        }
      }
    this.dummy.rotation.set(0, 0, 0);
    const trim = (geo: THREE.BufferGeometry, mat: THREE.Material, shadows = true) => {
      const im = new THREE.InstancedMesh(geo, mat, faces.length);
      faces.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = shadows;
      im.receiveShadow = true;
      this.level.add(im);
    };
    if (look.panel !== undefined) {
      const geo = new THREE.BoxGeometry(TILE + 0.02, 1.1, 0.025);
      geo.translate(0, 0.55, 0.013);
      trim(geo, this.pbr('PaintedPlaster017', 1.2, 0.5, look.panel, { roughness: 0.45 }), false);
      const base = new THREE.BoxGeometry(TILE + 0.02, 0.12, 0.035);
      base.translate(0, 0.06, 0.018);
      trim(base, new THREE.MeshStandardMaterial({ color: 0x2b2b29, roughness: 0.6 }), false);
    }
    if (look.rail) {
      const rail = new THREE.BoxGeometry(TILE + 0.02, 0.07, 0.05);
      rail.translate(0, look.panel !== undefined ? 1.12 : 0.95, 0.06);
      trim(rail, new THREE.MeshStandardMaterial({ color: 0xb9ad94, roughness: 0.35 }));
      for (const sx of [-0.8, 0.8]) {
        const bracket = new THREE.BoxGeometry(0.03, 0.04, 0.06);
        bracket.translate(sx, look.panel !== undefined ? 1.1 : 0.93, 0.03);
        trim(bracket, new THREE.MeshStandardMaterial({ color: 0x8c8c88, metalness: 0.8, roughness: 0.35 }), false);
      }
    }

    // décor : portes de chambres, extincteurs, horloges... un objet au plus par pan de mur
    const winSet = new Set(windows.map((p) => `${p.x},${p.y}`));
    const lvl = game.level;
    const decor: [string, number, number[]][] = [
      ['PorteChambre', 10, [1, 2, 3]],
      ['Extincteur', 3, [1, 2, 3, 4, 5]],
      ['Radiateur', 3, [1, 2, 4]],
      ['Distributeur', 3, [1, 2, 3]],
      ['Panneau', 3, [1, 2, 3, 4, 5]],
      ['Horloge', 2, [1, 2, 3]],
      ['Poubelle', 2, [1, 2, 3, 4]],
    ];
    const SIGNS = ['SILENCE', 'SORTIE DE SECOURS', 'ACCÈS RÉSERVÉ', 'NE PAS ENCOMBRER', 'BLOC B', 'LINGERIE', 'SALLE D’ATTENTE'];
    let room = 100 + lvl * 100;
    faceInfo.forEach((f, i) => {
      if (winSet.has(f.wall) || f.y === g.tunnelRow) return;
      if (f.x >= 7 && f.x <= 13 && f.y >= 6 && f.y <= 11) return; // autour de la morgue
      const h = ((f.x * 2654435761) ^ (f.y * 40503) ^ (f.d * 9176) ^ (lvl * 7919)) >>> 0;
      let roll = h % 100;
      for (const [name, pct, levels] of decor) {
        if (roll >= pct) {
          roll -= pct;
          continue;
        }
        if (!levels.includes(lvl)) break;
        const o = this.lib.get(name)!.clone(true);
        o.matrix.copy(faces[i]);
        o.matrix.decompose(o.position, o.quaternion, o.scale);
        o.position.add(new THREE.Vector3(((h >>> 8) % 7 - 3) * 0.1, 0, 0).applyQuaternion(o.quaternion));
        o.traverse((m) => {
          m.castShadow = (m as THREE.Mesh).isMesh;
          m.receiveShadow = true;
          m.userData.shared = true;
        });
        if (name === 'PorteChambre' || name === 'Panneau') {
          const text = name === 'PorteChambre' ? String(room++) : SIGNS[(h >>> 4) % SIGNS.length];
          const plate = new THREE.Mesh(
            new THREE.PlaneGeometry(name === 'PorteChambre' ? 0.17 : 0.66, name === 'PorteChambre' ? 0.09 : 0.17),
            new THREE.MeshStandardMaterial({ map: textSign(text, '#1d2a3a', '#e9e6dc'), roughness: 0.6 }),
          );
          plate.position.set(0, name === 'PorteChambre' ? 2.28 : 1.85, name === 'PorteChambre' ? 0.027 : 0.021);
          o.add(plate);
        }
        this.level.add(o);
        break;
      }
    });
    // grilles d'aération au plafond
    for (let y = 0; y < g.h; y++)
      for (let x = 0; x < g.w; x++) {
        if (!game.open(x, y) || (x * 5 + y * 11) % 13 !== 0) continue;
        const o = this.lib.get('Grille')!.clone(true);
        o.position.set((x + 0.5) * TILE + 0.6, H - 0.01, (y + 0.5) * TILE);
        o.rotation.x = -Math.PI / 2;
        o.traverse((m) => (m.userData.shared = true));
        this.level.add(o);
      }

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
    this.lampRot = lampsAt.map((p) => ((p.x + p.y) % 2 ? Math.PI / 2 : 0));
    // chaque néon a son caractère : la plupart tiennent, certains grésillent, quelques-uns sont morts
    this.lampState = lampsAt.map((p) => {
      const h = ((p.x * 92821) ^ (p.y * 68917) ^ (game.level * 1237)) >>> 0;
      return { kind: h % 100 < 12 ? 2 : h % 100 < 28 ? 1 : 0, phase: (h % 1000) / 100, b: 1 };
    });
    this.tubes = [];
    for (const im of instanced(this.lib.get('Neon')!, lampMs)) {
      im.castShadow = false;
      if (im.name.startsWith('Neon_tube')) {
        im.material = this.tubeMat;
        im.userData.shared = true;
        lampsAt.forEach((_, i) => im.setColorAt(i, new THREE.Color(1, 1, 1)));
        this.tubes.push(im);
      }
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

    // gélule rouge
    this.redObj = undefined;
    game.crumbs.forEach((c, i) => {
      if (c !== 3) return;
      const x = i % g.w;
      const y = (i - x) / g.w;
      const o = this.lib.get('Gelule')!.clone(true);
      o.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (mesh.isMesh) mesh.material = new THREE.MeshStandardMaterial({ color: 0xc01010, emissive: 0xff1a0a, emissiveIntensity: 1.6, roughness: 0.3 });
      });
      o.scale.setScalar(2.2);
      o.position.set((x + 0.5) * TILE, 0.5, (y + 0.5) * TILE);
      const l = new THREE.PointLight(0xff2a1a, 3, 6, 2);
      l.position.y = 0.2;
      o.add(l);
      this.level.add(o);
      this.redObj = o;
      this.flares.set(i, { mesh: o, light: l });
    });

    // objets perdus (pour le rang)
    this.secretObjs = game.secrets.map((sc, k) => {
      const o = this.lib.get('Bonus' + (((game.level - 1 + k * 2) % 5) + 1))!.clone(true);
      o.scale.setScalar(2.2);
      o.position.set((sc.x + 0.5) * TILE, 0.45, (sc.y + 0.5) * TILE);
      const l = new THREE.PointLight(0xfff0d0, 1, 2.5, 2);
      l.position.y = 0.2;
      o.add(l);
      o.traverse((m) => (m.userData.shared = true));
      this.level.add(o);
      return o;
    });

    // les monstres de l'étage
    for (const c of this.creatures) this.scene.remove(c.group);
    this.creatures = [];
    this.syncCreatures(game);
    this.keyObj.position.set((game.key.x + 0.5) * TILE, 1.0, (game.key.y + 0.5) * TILE);
    this.beacon.position.set((g.player.x + 0.5) * TILE, 0, (g.player.y + 0.5) * TILE);

    // porte de la réserve et panneaux
    this.door = this.place('Rideau', (g.door.x + 0.5) * TILE, 0, (g.door.y + 0.5) * TILE, 0);
    // l'ascenseur, sur un mur qui touche la case de départ
    for (let d = 0; d < 4; d++) {
      if (game.open(g.player.x + DX[d], g.player.y + DY[d])) continue;
      this.lift = this.place('Ascenseur', (g.player.x + 0.5 + DX[d] * 0.5) * TILE, 0, (g.player.y + 0.5 + DY[d] * 0.5) * TILE, Math.atan2(-DX[d], -DY[d]));
      const inside = new THREE.PointLight(0x9cffb8, 0, 4, 2);
      inside.position.set(0, 1.4, -0.5);
      inside.name = 'cabine';
      this.lift.add(inside);
      break;
    }
    // gyrophares : un tous les quelques pans de mur
    this.gyros = [];
    this.gyroMeshes = [];
    faceInfo.forEach((f, i) => {
      if (winSet.has(f.wall) || (f.x * 7 + f.y * 13 + f.d * 5) % 11 !== 0) return;
      const o = this.lib.get('Gyrophare')!.clone(true);
      faces[i].decompose(o.position, o.quaternion, o.scale);
      o.traverse((m) => (m.userData.shared = true));
      const dome = o.getObjectByName('Gy_dome') as THREE.Mesh | undefined;
      if (dome) dome.material = this.gyroMat;
      this.level.add(o);
      this.gyroMeshes.push(o);
      this.gyros.push(o.position.clone().add(new THREE.Vector3(0, 2.6, 0)));
    });
    // saletés : taches au sol et sur les murs, flaques à la buanderie
    const stainMats = [0, 1, 2].map((k) => new THREE.MeshStandardMaterial({ map: stainTexture(k), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.9 }));
    const puddle = new THREE.MeshStandardMaterial({ color: 0x0a0c0c, transparent: true, opacity: 0.55, roughness: 0.04, metalness: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, alphaMap: stainTexture(3) });
    for (let y = 0; y < g.h; y++)
      for (let x = 0; x < g.w; x++) {
        if (!game.open(x, y)) continue;
        const hh = ((x * 2246822519) ^ (y * 3266489917) ^ (game.level * 668265263)) >>> 0;
        if (hh % 100 < 22) {
          const wet = look.sheets && hh % 3 === 0;
          const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wet ? puddle : stainMats[hh % 3]);
          const sc = 0.8 + ((hh >>> 8) % 100) / 60;
          m.scale.set(sc * 1.6, sc, 1);
          m.rotation.set(-Math.PI / 2, 0, (hh % 628) / 100);
          m.position.set((x + 0.5 + (((hh >>> 4) % 50) - 25) / 80) * TILE, 0.005, (y + 0.5 + (((hh >>> 12) % 50) - 25) / 80) * TILE);
          m.receiveShadow = true;
          this.level.add(m);
        }
      }
    faces.forEach((mat, i) => {
      const hh = ((i * 2654435761) ^ (game.level * 97)) >>> 0;
      if (hh % 100 >= 18) return;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), stainMats[(hh >>> 3) % 3]);
      mat.decompose(m.position, m.quaternion, m.scale);
      m.scale.set(0.6 + ((hh >>> 6) % 100) / 80, 0.8 + ((hh >>> 10) % 100) / 60, 1);
      m.translateZ(0.03);
      m.translateY(0.4 + ((hh >>> 14) % 100) / 70);
      this.level.add(m);
    });
    const morgue = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.32), new THREE.MeshBasicMaterial({ map: textSign('PHARMACIE', '#d8d2c4', '#1b1b1b') }));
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
    if (look.sheets || look.lightboxes) {
      for (let y = 0; y < g.h; y++)
        for (let x = 0; x < g.w; x++) {
          if (!game.open(x, y) || (x * 11 + y * 5) % 9 !== 0) continue;
          if (look.sheets) {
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
    if (look.lightboxes) {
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

  }

  // Un modèle par monstre de la partie (le jeu en ajoute en cours d'étage : gardiens, Disjoncteur).
  syncCreatures(game: Game) {
    while (this.creatures.length < game.enemies.length) {
      const e = game.enemies[this.creatures.length];
      const c = makeCreature(this.lib, this.clips, e.kind);
      this.creatures.push(c);
      this.scene.add(c.group);
    }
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
    // néons un par un
    const lampFlick = opts.flicker > 0 && Math.random() < opts.flicker;
    this.lampState.forEach((st, i) => {
      let b = this.power;
      if (st.kind === 2) b *= 0.03;
      else if (st.kind === 1) b *= Math.sin(time * 23 + st.phase) > 0.7 || Math.random() < 0.08 ? 0.08 : 1;
      if (lampFlick) b *= 0.15;
      st.b = b;
      for (const t of this.tubes) t.setColorAt(i, new THREE.Color(0.04 + b, 0.04 + b, 0.04 + b));
    });
    for (const t of this.tubes) if (t.instanceColor) t.instanceColor.needsUpdate = true;
    // les six néons allumés les plus proches éclairent la scène
    const cam = this.camera.position;
    const near = this.lampPos
      .map((p, i) => ({ i, d: (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 }))
      .sort((a, b) => a.d - b.d)
      .slice(0, this.areas.length);
    this.areas.forEach((a, k) => {
      const n = near[k];
      if (!n) return void (a.intensity = 0);
      a.position.copy(this.lampPos[n.i]).setY(H - 0.06);
      a.rotation.set(-Math.PI / 2, 0, this.lampRot[n.i]);
      a.intensity = this.lampState[n.i].b * 16;
    });
    this.hemi.intensity = 0.03 + lamp * 0.35 + this.lightning * 1.5;
    this.fog.density = 0.11 - this.power * 0.045;
    if (this.windowMat) this.windowMat.emissiveIntensity = 0.03 + this.lightning * 2.5;
    const flick = opts.flicker > 0 && Math.random() < opts.flicker * 0.7 ? 0.1 : 1;
    // la lampe s'adoucit face à un mur tout proche (sinon tout l'écran est blanc)
    let wall = 0;
    const fx = -Math.sin(this.camera.rotation.y);
    const fz = -Math.cos(this.camera.rotation.y);
    while (wall < 6 && game.open(Math.floor(p.x + fx * (wall + 0.3)), Math.floor(p.y + fz * (wall + 0.3)))) wall += 0.25;
    const proche = Math.min(1, Math.max(0.18, Math.pow((wall * TILE) / 5, 1.4)));
    this.flashlight.intensity = 45 * flick * proche;
    const fr = opts.frightLeft;
    this.flareLight.intensity = fr > 0 ? (fr < 3 ? (Math.random() < 0.4 ? 1.5 : 7) : 6 + Math.random() * 3) : 0;
    for (const f of this.flares.values()) f.light.intensity = 2 + Math.random() * 2.5;

    if (this.pillMat) this.pillMat.emissiveIntensity = 0.9 + Math.sin(time * 2) * 0.25;
    for (const s of this.sheets) s.rotation.z = Math.sin(time * 0.7 + s.position.x) * 0.06;
    for (const o of this.level.children)
      if (o.name === 'lightbox') ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = Math.random() < 0.03 ? 0.05 : 0.6;

    // réserve, clé, ascenseur, objets perdus
    // le rideau remonte quand la grille s'ouvre ; les portes de l'ascenseur s'ouvrent pour la fuite
    if (this.door) {
      const up = game.act >= 2 ? 2.35 : 0;
      this.door.position.y += (up - this.door.position.y) * Math.min(1, dt * 1.5);
    }
    if (this.lift) {
      const open = game.act === 3 ? 1 : 0;
      for (const [n, s] of [['Asc_porteG', -1], ['Asc_porteD', 1]] as const) {
        const d = this.lift.getObjectByName(n);
        if (d) d.position.x += (s * (0.325 + open * 0.6) - d.position.x) * Math.min(1, dt * 2);
      }
      const cab = this.lift.getObjectByName('cabine') as THREE.PointLight | undefined;
      if (cab) cab.intensity = open * 5;
    }
    // alarme : gyrophares rouges qui tournent pendant la frénésie et la fuite
    const alarm = game.act >= 2;
    this.gyroMat.emissiveIntensity = alarm ? (Math.sin(time * 9) > 0 ? 6 : 0.4) : 0.2;
    const camP = this.camera.position;
    const close = this.gyros.map((p, i) => ({ i, d: p.distanceToSquared(camP) })).sort((a, b) => a.d - b.d);
    this.redLights.forEach((l, k) => {
      const c2 = close[k];
      if (!alarm || !c2) return void (l.intensity = 0);
      l.position.copy(this.gyros[c2.i]).add(new THREE.Vector3(0, -0.2, 0));
      l.intensity = Math.max(0, Math.sin(time * 9 + k)) * 9;
    });
    this.keyObj.visible = game.act === 2;
    this.keyObj.rotation.y = time * 1.5;
    this.keyObj.position.y = 1 + Math.sin(time * 2) * 0.06;
    this.beacon.visible = game.act === 3;
    (this.beacon.children[0] as THREE.Mesh).scale.setScalar(1 + Math.sin(time * 4) * 0.05);
    game.secrets.forEach((sc, k) => {
      const o = this.secretObjs[k];
      if (!o) return;
      o.visible = !sc.found;
      o.rotation.y = time * 0.8 + k;
    });
    if (this.redObj) this.redObj.rotation.y = time * 1.2;
    this.shots.forEach((m, k) => {
      const b = game.projectiles[k];
      m.visible = !!b;
      if (b) m.position.set(b.x * TILE, 1.2, b.y * TILE);
    });

    // monstres
    this.syncCreatures(game);
    game.enemies.forEach((e, i) => this.updateCreature(this.creatures[i], e, game, dt, time));

    if (this.phantom.group.visible) this.phantom.mixer.update(dt);

    // caméra
    this.camera.position.set(p.x * TILE, EYE, p.y * TILE);

    // faisceau et poussière : bien visibles dans le noir, presque rien sous les néons
    const beamI = (this.flashlight.intensity / 45) * (1 - this.power * 0.7);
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

  }

  private updateCreature(c: Creature, e: Enemy, game: Game, dt: number, time: number) {
    const g = game.grid;
    const p = game.player;
    const pos = game.enemyPos(e);
    c.group.position.set(pos.x * TILE, 0, pos.y * TILE);
    // issue de secours : on montre le monstre du côté le plus proche du joueur
    if (pos.x - p.x > g.w / 2) c.group.position.x -= g.w * TILE;
    if (p.x - pos.x > g.w / 2) c.group.position.x += g.w * TILE;
    // il regarde là où il va, ou vers toi s'il est arrêté
    let ddx = e.nx - e.tx;
    if (ddx > 1) ddx -= g.w;
    if (ddx < -1) ddx += g.w;
    const ddy = e.ny - e.ty;
    const yaw = ddx || ddy ? Math.atan2(ddx, ddy) : Math.atan2(p.x - pos.x, p.y - pos.y);
    let dy = yaw - c.group.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    c.group.rotation.y += dy * Math.min(1, dt * 10);
    const moved = c.group.position.distanceTo(c.last) / Math.max(dt, 1e-3);
    c.last.copy(c.group.position);
    if (c.walk && c.idle) {
      const walking = game.phase === 'play' && moved > 0.2 && moved < 30 && e.stun <= 0;
      c.walk.weight += ((walking ? 1 : 0) - c.walk.weight) * Math.min(1, dt * 6);
      c.idle.weight = 1 - c.walk.weight;
      c.walk.timeScale = walking ? Math.min(2.5, moved / 2.6) : 1;
    }
    c.mixer.update(dt);
    const t = time + c.phase;
    const revealed = game.reveal > 0 && !e.fake;
    // le Bip en ronde est presque invisible, un éclair rouge à chaque pas
    const ghostly = e.kind === 'bip' && !e.visible && !revealed;
    for (const k of c.mats) {
      if (e.stun > 0) {
        const blink = e.stun < 2 && Math.floor(time * 6) % 2 === 0;
        k.m.color.copy(blink ? k.color : PALE);
        k.m.emissive.copy(blink ? k.emissive : PALE_GLOW);
      } else {
        k.m.color.copy(k.color);
        k.m.emissive.copy(revealed ? REVEAL : k.emissive);
      }
      k.m.transparent = ghostly || k.transparent;
      k.m.opacity = ghostly ? 0.05 : k.opacity;
      // révélés : vus à travers les murs
      k.m.depthTest = !revealed;
    }
    c.eyeMat.depthTest = !revealed;
    c.group.renderOrder = revealed ? 6 : 0;
    c.eyeMat.color.copy(game.act >= 2 && e.kind !== 'disj' ? FRENZY_EYE : c.eyeColor);
    if (ghostly && moved > 0.3 && (c.flashT -= dt) <= 0) {
      c.flashT = 0.45;
      this.burstAt(c.group.position.x, 0.15, c.group.position.z, 14, 0xff2010, { speed: 0.6, up: 0.4, life: 0.35, gravity: 1, spread: 0.3 });
    }
    // drap endormi (ou faux) : un tas de linge par terre
    const heap = e.kind === 'drap' && e.state === 'dormant';
    for (const eye of c.eyes) eye.visible = !heap && !ghostly && e.state !== 'warn';
    c.body.visible = !heap;
    if (c.heap) c.heap.visible = heap;
    // la Toux tousse avant de disparaître : elle tremble
    const shake = e.state === 'warn' ? 0.08 : e.stun > 0 ? 0.04 : 0;
    c.body.position.x = (Math.random() - 0.5) * shake;
    c.body.rotation.x = e.stun > 0 ? 0.35 : Math.sin(t * 3) * 0.04;
    c.body.rotation.z = Math.sin(t * 1.7) * 0.05;
    c.group.position.y = e.kind === 'disj' ? 0.25 + Math.sin(t * 1.4) * 0.12 : 0;
    c.group.scale.setScalar(c.baseScale * (e.stun > 0 ? 0.9 : 1));
    if (c.screen) c.screen.emissiveIntensity = Math.floor(time * (e.state === 'chase' ? 3 : 1.1)) % 2 === 0 ? 3 : 1;
  }

  render() {
    this.composer.render();
  }
}
