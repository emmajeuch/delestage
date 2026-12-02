// Effets : post-traitement (halo, grain, vignette, aberration), faisceau de la lampe,
// poussière dans la lumière, étincelles.
import * as THREE from 'three';

export const HorrorShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    time: { value: 0 },
    aberration: { value: 0.004 },
    grain: { value: 0.06 },
    vignette: { value: 1 },
    warp: { value: 0 },
    tint: { value: new THREE.Color(0.6, 0, 0) },
    tintAmount: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time, aberration, grain, vignette, warp, tintAmount;
    uniform vec3 tint;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      float d = length(c);
      // l'image se tord un peu quand l'un d'eux est tout près
      vec2 uv = vUv + c * d * d * warp + vec2(sin(vUv.y * 40.0 + time * 7.0), 0.0) * warp * 0.004;
      vec2 off = c * aberration * (0.5 + d * 2.0);
      vec3 col = vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b);
      col *= smoothstep(0.95, 0.2, d * vignette);
      float n = hash(vUv * 731.0 + fract(time * 13.7));
      col += (n - 0.5) * grain;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, tint * l * 2.2, tintAmount);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

// Faisceau de la lampe : un cône additif, coupé par les murs (test de profondeur).
export function makeBeam(length = 11, radius = 2.3) {
  const geo = new THREE.ConeGeometry(radius, length, 32, 8, true);
  geo.translate(0, -length / 2, 0);
  geo.rotateX(Math.PI / 2); // pointe à l'origine, base vers -Z
  const mat = new THREE.ShaderMaterial({
    uniforms: { intensity: { value: 1 }, len: { value: length }, color: { value: new THREE.Color(1, 0.93, 0.8) } },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      uniform float len;
      void main() {
        vAlong = -position.z / len;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = normalize(-mv.xyz);
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float intensity;
      uniform vec3 color;
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float edge = pow(abs(dot(vNormal, vView)), 1.5);
        float fade = smoothstep(0.0, 0.08, vAlong) * pow(1.0 - vAlong, 2.0);
        gl_FragColor = vec4(color * 0.03 * intensity * fade * edge, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

// Poussière : des grains fixes dans le monde, visibles seulement dans le cône de la lampe.
export function makeDust(count = 700, box = 12) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) pos[i] = Math.random() * box;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { cam: { value: new THREE.Vector3() }, time: { value: 0 }, box: { value: box }, intensity: { value: 1 }, px: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform vec3 cam;
      uniform float time, box, px;
      varying float vLight;
      void main() {
        vec3 p = position + vec3(sin(time * 0.21 + position.y) * 0.4, -time * 0.06, cos(time * 0.17 + position.x) * 0.4);
        p = mod(p - cam + box * 0.5, box) - box * 0.5 + cam;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = length(mv.xyz);
        // cône de la lampe : le long de -Z de la caméra, un peu plus bas
        vec3 dir = normalize(mv.xyz - vec3(0.18, -0.15, 0.0));
        float cone = smoothstep(0.86, 0.97, dot(dir, normalize(vec3(0.03, -0.02, -1.0))));
        vLight = cone * smoothstep(9.0, 1.0, d) * smoothstep(0.3, 0.8, d);
        gl_PointSize = px * 2.2 * (3.0 / max(d, 0.5));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float intensity;
      varying float vLight;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        if (r > 0.5) discard;
        gl_FragColor = vec4(vec3(1.0, 0.92, 0.78) * vLight * intensity * (1.0 - r * 2.0) * 0.9, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

// Étincelles et cendres : un seul paquet de particules réutilisé.
export class Sparks {
  points: THREE.Points;
  private n: number;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private grav: Float32Array;
  private next = 0;

  constructor(n = 1200) {
    this.n = n;
    this.pos = new Float32Array(n * 3).fill(-1000);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    this.grav = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    // une tache ronde et douce, pas un carré
    const cv = document.createElement('canvas');
    cv.width = cv.height = 32;
    const c = cv.getContext('2d')!;
    const grad = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.6)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, 32, 32);
    const mat = new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(cv),
      size: 0.05,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  burst(at: THREE.Vector3, count: number, color: THREE.Color, o: { speed?: number; up?: number; life?: number; gravity?: number; spread?: number } = {}) {
    const speed = o.speed ?? 2;
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      const s = o.spread ?? 0.1;
      this.pos[i * 3] = at.x + (Math.random() - 0.5) * s;
      this.pos[i * 3 + 1] = at.y + (Math.random() - 0.5) * s;
      this.pos[i * 3 + 2] = at.z + (Math.random() - 0.5) * s;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * speed;
      this.vel[i * 3] = Math.cos(a) * r;
      this.vel[i * 3 + 1] = (o.up ?? 1) * (0.3 + Math.random()) * speed * 0.8;
      this.vel[i * 3 + 2] = Math.sin(a) * r;
      this.life[i] = this.max[i] = (o.life ?? 0.8) * (0.6 + Math.random() * 0.6);
      this.grav[i] = o.gravity ?? 6;
      this.col[i * 3] = color.r;
      this.col[i * 3 + 1] = color.g;
      this.col[i * 3 + 2] = color.b;
    }
  }

  update(dt: number) {
    const geo = this.points.geometry;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.pos[i * 3 + 1] = -1000;
        continue;
      }
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      const drag = 1 - dt * 1.5;
      this.vel[i * 3] *= drag;
      this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] = Math.max(0.02, this.pos[i * 3 + 1] + this.vel[i * 3 + 1] * dt);
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      // la couleur s'éteint avec la vie
      const f = this.life[i] / this.max[i];
      const k = f < 0.3 ? 0.85 : 1;
      this.col[i * 3] *= k;
      this.col[i * 3 + 1] *= k;
      this.col[i * 3 + 2] *= k;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }
}
