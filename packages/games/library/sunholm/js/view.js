// Draws a town: the island, the sea, buildings, traffic, weather of light, and the camera.
import * as T from './three.module.min.js';
import { B, HOMES } from './data.js';
import { TREE, ROCK, SOIL, VENT, SHOAL, hash, noise } from './world.js';
import { Geo, MODELS, WALLS, ROOFS, SHIRTS, SKINS } from './models.js';
import { D4 } from './sim.js';

const { min, max, floor, hypot, PI, sin, cos, abs, sign } = Math, TAU = PI * 2;
const clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const LV = [-0.5, 0.2, 0.72, 1.24, 1.76, 2.28];
const LOOK = {
  sun: { grass: ['#96c45e', '#acd070', '#7fb558'], sand: '#f3dfac', cliff: '#d8b283', cliff2: '#b98e66', soil: ['#a88152', '#ba9560'], leaf: ['#5fa845', '#78bb4c', '#4f9a44', '#93c456'], rock: ['#c9bfb2', '#b7aca0'], pine: 0.35, palm: 1 },
  ash: { grass: ['#8bb458', '#9fc064', '#769f4e'], sand: '#6a605c', cliff: '#7c6c66', cliff2: '#5b4d4b', soil: ['#4a3c38', '#5a4942'], leaf: ['#6ba045', '#88b14c', '#5b8f42', '#a3bb54'], rock: ['#6f6461', '#5d5250'], pine: 0.5, palm: 0.5 },
  snow: { grass: ['#dbe9f5', '#e9f2fa', '#c9ddee'], sand: '#c9d6dc', cliff: '#a9b9c4', cliff2: '#8798a6', soil: ['#a98f73', '#b99d7e'], leaf: ['#4d8a72', '#5b9a7c', '#417a68', '#6ba788'], rock: ['#aebcc8', '#97a7b5'], pine: 1, palm: 0 },
};
// Light through the day: [hour 0..1, sun colour, strength, sky, ground, ambient, shallow sea tint, night]
const DAY = [
  [0.00, '#ffb27a', 1.9, '#ffd9b8', '#c99a78', 1.0, '#ffe2c8', 0.45], [0.07, '#ffd6a0', 2.7, '#fff0da', '#c8b48c', 1.15, '#fff6e6', 0.0], [0.3, '#fff3dc', 3.1, '#eaf6ff', '#c6c394', 1.25, '#ffffff', 0], [0.52, '#ffe6bd', 3.0, '#fff2e0', '#c8b48c', 1.2, '#fff8ea', 0],
  [0.65, '#ffab74', 2.4, '#ffd4bc', '#b98a94', 1.1, '#ffd2b8', 0.4], [0.72, '#b77fc0', 0.9, '#a58cd0', '#6a5a8c', 0.85, '#a892cf', 0.85], [0.78, '#8fa9ff', 1.15, '#7088d8', '#4a5088', 1.0, '#6485c4', 1], [0.93, '#8fa9ff', 1.15, '#7088d8', '#4a5088', 1.0, '#6485c4', 1], [1.0, '#ffb27a', 1.9, '#ffd9b8', '#c99a78', 1.0, '#ffe2c8', 0.45],
];
const U = { time: { value: 0 }, night: { value: 0 }, grid: { value: 0 }, tint: { value: new T.Color(1, 1, 1) }, cloud: { value: 0.16 } };
const NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float cloud(vec2 p,float t){float n=vn(p*.11+t*.022)*.62+vn(p*.27+t*.03+7.)*.38;return smoothstep(.52,.78,n);}`;

function material(o = {}) {
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, ...o });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = U.time; s.uniforms.uNight = U.night; s.uniforms.uCloud = U.cloud;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float kind; attribute vec3 iA; attribute vec3 iB; attribute vec4 iS; varying float vK; varying vec4 vS; varying vec3 vL; varying vec3 vW; uniform float uTime;`)
      .replace('#include <color_vertex>', `vColor=color; vK=kind; vS=iS; if(kind>.5&&kind<1.5)vColor*=iA; if(kind>1.5&&kind<2.5||kind>6.5)vColor*=iB;`)
      .replace('#include <begin_vertex>', `vec3 transformed=position; vL=position;
        if(kind>3.5&&kind<4.5||kind>6.5){ float k=max(0.,position.y)*.05; vec2 w=vec2(instanceMatrix[3].x,instanceMatrix[3].z); transformed.x+=sin(uTime*1.7+w.x*1.3+w.y+position.y*3.)*k; transformed.z+=cos(uTime*1.3+w.y*1.7+position.x*4.)*k; }`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vK; varying vec4 vS; varying vec3 vL; varying vec3 vW; uniform float uTime,uNight,uCloud; ${NOISE}`)
      .replace('#include <color_fragment>', `diffuseColor.rgb*=vColor; diffuseColor.rgb*=mix(.74,1.,smoothstep(-.03,.2,vL.y));
        diffuseColor.rgb*=1.-uCloud*(1.-uNight)*cloud(vW.xz,uTime);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.09,.08),clamp(vS.z,0.,1.)*.75);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness; if(vK>2.5&&vK<3.5)roughnessFactor=.28; if(vK>4.5&&vK<5.5)roughnessFactor=.12;`)
      .replace('#include <emissivemap_fragment>', `
        if(vK>2.5&&vK<3.5){ float r=fract(floor((vK-3.)*400.+.5)*.6180+vS.x*13.7); totalEmissiveRadiance+=vec3(1.,.66,.28)*uNight*vS.y*step(.36,r)*(.6+.6*r); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.08,.13),uNight*.5); }
        if(vK>5.5&&vK<6.5) totalEmissiveRadiance+=diffuseColor.rgb*(.12+uNight*1.1);
        if(vK>4.5&&vK<5.5) diffuseColor.rgb*=.94+.12*vn(vW.xz*14.+uTime*1.4);
        if(vS.w>0.) totalEmissiveRadiance+=vec3(1.,.93,.75)*vS.w;`);
  };
  return m;
}

// Many copies of one model, each with its own place, colours and state.
const ZERO = new T.Matrix4().makeScale(0, 0, 0), _m = new T.Matrix4(), _q = new T.Quaternion(), _p = new T.Vector3(), _s = new T.Vector3(), _e = new T.Euler(), _c = new T.Color();
class Batch {
  constructor(geo, mat, parent, shadow = true) { this.src = geo; this.mat = mat; this.parent = parent; this.shadow = shadow; this.cap = 0; this.n = 0; }
  room(k) {
    if (k <= this.cap) return; const was = this.mesh; this.cap = max(8, floor(k * 1.6)); const g = this.src.clone();
    for (const [a, w] of [['iA', 3], ['iB', 3], ['iS', 4]]) g.setAttribute(a, new T.InstancedBufferAttribute(new Float32Array(this.cap * w).fill(a === 'iS' ? 0 : 1), w));
    this.mesh = new T.InstancedMesh(g, this.mat, this.cap); this.mesh.frustumCulled = false; this.mesh.castShadow = this.shadow; this.mesh.receiveShadow = true;
    if (was) { this.mesh.instanceMatrix.array.set(was.instanceMatrix.array); for (const a of ['iA', 'iB', 'iS']) g.attributes[a].array.set(was.geometry.attributes[a].array); this.parent.remove(was); was.geometry.dispose(); was.dispose(); }
    this.parent.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(x, y, z, ry = 0, s = 1, sy = s, A, Bc, seed = 0, lit = 1, burn = 0, glow = 0, rx = 0, rz = 0) {
    const i = this.n++; this.room(this.n); const g = this.mesh.geometry.attributes;
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(s, sy, s)).toArray(this.mesh.instanceMatrix.array, i * 16);
    if (A) { _c.set(A); g.iA.setXYZ(i, _c.r, _c.g, _c.b); } if (Bc) { _c.set(Bc); g.iB.setXYZ(i, _c.r, _c.g, _c.b); } g.iS.setXYZW(i, seed, lit, burn, glow);
  }
  end(all = true) { if (!this.mesh) return; this.mesh.count = this.n; this.mesh.visible = this.n > 0; this.mesh.instanceMatrix.needsUpdate = true; if (all) for (const a of ['iA', 'iB', 'iS']) this.mesh.geometry.attributes[a].needsUpdate = true; }
  drop() { if (this.mesh) { this.parent.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose(); this.mesh = null; this.cap = this.n = 0; } }
}

// ---- icons in the world ------------------------------------------------------------------
export const ICON = ['road', 'water', 'market', 'food', 'school', 'beauty3', 'power', 'goods', 'clinic', 'theatre', 'beauty7', 'fire', 'up', 'coin', 'smoke', 'sad'];
export const GLYPH = { // 24 x 24 paths, shared with the interface
  water: 'M12 3c3.6 4.6 6 7.6 6 10.8a6 6 0 0 1-12 0C6 10.600 8.400 7.600 12 3z', food: 'M3 12c3-4.500 6.500-6 10-6 3 0 5 1.500 6.500 3.500L22 7.500v9L19.500 14.500C18 16.500 16 18 13 18c-3.500 0-7-1.500-10-6zM8 11.200a1 1 0 1 0 .01 0z',
  power: 'M13.500 2 5 13.500h5.500L9.500 22 19 9.500h-6z', goods: 'M12 2.500 20.500 7v10L12 21.500 3.500 17V7zM12 12l8.500-5M12 12v9.500M12 12 3.500 7',
  road: 'M8.500 3 4 21h16L15.500 3zM12 5v3M12 11v3M12 17v3', market: 'M4 4h16l1.500 6c0 1.500-1.200 2.500-2.400 2.500S17 11.500 17 10.500c0 1-1.200 2-2.500 2S12 11.500 12 10.500c0 1-1.200 2-2.500 2S7 11.500 7 10.500c0 1-1 2-2.200 2S2.500 11.500 2.500 10zM5 13v7.500h14V13',
  school: 'M12 4 1.500 9.500 12 15l10.500-5.500zM6 12.500V17c2 2 10 2 12 0v-4.500M21 10.500V17', clinic: 'M9 3.500h6V9h5.500v6H15v5.500H9V15H3.500V9H9z', theatre: 'M4 5c3 1.200 6 1.200 8 0 2 1.200 5 1.200 8 0v7c0 5-4 8-8 8.500C8 20 4 17 4 12zM8 10.500h2M14 10.500h2M8.500 14.500c2 1.800 5 1.800 7 0',
  beauty3: 'M12 21.500V13M12 13c-5 0-7-3-7-6 3 0 7 1 7 6zM12 14c0-5 3-8 7.500-8.500 0 5-2.500 8.500-7.500 8.500z', fire: 'M12 2.500c1 4 5.500 6 5.500 11.500a5.500 5.500 0 0 1-11 0c0-2.500 1.500-3.500 2-5.500 1.500 1 2 2 2 3.500 1.500-2.500 2-5.500 1.500-9.500z',
  up: 'M12 4 4.500 12H9v8h6v-8h4.500z', coin: 'M12 3a9 9 0 1 0 .01 0zM12 7a5 5 0 1 0 .01 0z', smoke: 'M7 19a4 4 0 0 1-.5-8A5.500 5.500 0 0 1 17 9.500 4.500 4.500 0 0 1 17 19z', sad: 'M12 3a9 9 0 1 0 .01 0zM8.500 9.500v1M15.500 9.500v1M8 16.500c2-2.500 6-2.500 8 0', people: 'M9 11.500a4 4 0 1 0-.01 0zM2 20.500c0-4 3-6.500 7-6.500s7 2.500 7 6.500zM16 11a3.300 3.300 0 1 0-1-6.400M17.500 14c2.700.400 4.500 2.500 4.500 6',
};
GLYPH.beauty7 = GLYPH.beauty3;
const TINT = { water: '#2aa7d6', food: '#ef8a2b', power: '#f4b91f', goods: '#a9713f', road: '#5b6f78', market: '#ef5b3f', school: '#1f8f94', clinic: '#e8472f', theatre: '#8a5bb0', beauty3: '#4f9f3f', beauty7: '#4f9f3f', fire: '#f2562b', up: '#3ba35c', coin: '#e9a51d', smoke: '#7c7a80', sad: '#d0523f' };
export const iconTint = (k) => TINT[k];
function iconAtlas() {
  const c = document.createElement('canvas'), S = 128; c.width = c.height = S * 4; const x = c.getContext('2d');
  ICON.forEach((k, i) => { const X = (i % 4) * S, Y = floor(i / 4) * S; x.save(); x.translate(X, Y); x.fillStyle = 'rgba(20,50,60,.28)'; x.beginPath(); x.arc(64, 68, 50, 0, TAU); x.fill(); x.fillStyle = '#fffaf0'; x.beginPath(); x.arc(64, 60, 50, 0, TAU); x.fill(); x.fillStyle = TINT[k]; x.beginPath(); x.arc(64, 60, 43, 0, TAU); x.fill(); x.translate(64 - 30, 60 - 30); x.scale(2.5, 2.5); x.lineJoin = x.lineCap = 'round'; const p = new Path2D(GLYPH[k]); x.fillStyle = '#fff'; x.strokeStyle = ['road', 'goods', 'theatre', 'school', 'coin', 'sad'].includes(k) ? TINT[k] : '#fff'; x.lineWidth = 1.6; x.fill(p); if (k !== 'market') x.stroke(p); x.restore(); });
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.flipY = false; return t;
}

// ---- soft round particles ----------------------------------------------------------------
class Puffs {
  constructor(parent, cap, add) {
    this.cap = cap; this.i = 0; this.live = []; const g = (this.g = new T.BufferGeometry()); for (const [n, w] of [['position', 3], ['col', 4], ['size', 1]]) g.setAttribute(n, new T.BufferAttribute(new Float32Array(cap * w), w).setUsage(T.DynamicDrawUsage));
    this.m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending, uniforms: { uS: { value: 1 } }, vertexShader: 'attribute vec4 col;attribute float size;varying vec4 c;uniform float uS;void main(){c=col;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(400.,size*uS/-p.z);}', fragmentShader: `varying vec4 c;void main(){vec2 q=gl_PointCoord*2.-1.;float d=dot(q,q);if(d>1.)discard;float a=${add ? 'pow(1.-d,2.)' : 'smoothstep(1.,.35,d)'};vec3 k=c.rgb${add ? '' : '*(.86+.2*(-q.y+.3)*(1.-d))'};gl_FragColor=vec4(k,c.a*a);\n#include <colorspace_fragment>\n}` });
    this.o = new T.Points(g, this.m); this.o.frustumCulled = false; this.o.renderOrder = add ? 8 : 7; parent.add(this.o);
  }
  put(o) { if (this.live.length < this.cap) { _c.set(o.c || '#fff'); this.live.push({ vx: 0, vy: 0, vz: 0, g: 0, drag: 0, grow: 0, a: 1, fade: 1, ...o, r: _c.r, gg: _c.g, b: _c.b, t: 0 }); } }
  step(dt) {
    const P = this.g.attributes.position.array, C = this.g.attributes.col.array, S = this.g.attributes.size.array; let n = 0;
    this.live = this.live.filter((p) => (p.t += dt) < p.life);
    for (const p of this.live) { if (p.t < 0) continue; const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const u = p.t / p.life; P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z; C[n * 4] = p.r; C[n * 4 + 1] = p.gg; C[n * 4 + 2] = p.b; C[n * 4 + 3] = p.life > 1e8 ? p.a : p.a * min(1, u * 8) * (1 - u) ** p.fade; S[n++] = p.s + p.grow * p.t; }
    this.g.setDrawRange(0, n); for (const a of ['position', 'col', 'size']) this.g.attributes[a].needsUpdate = true;
  }
}

export class View {
  constructor(canvas) {
    this.canvas = canvas; const r = (this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1.12;
    this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(26, 1, 0.5, 260); this.sun = new T.DirectionalLight('#fff', 3); this.sky = new T.HemisphereLight('#fff', '#ccc', 1.2);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.025; this.sun.shadow.radius = 3.5; this.scene.add(this.sun, this.sun.target, this.sky);
    this.mat = material(); this.root = new T.Group(); this.scene.add(this.root); this.geo = {}; this.batches = {}; this.quality = 1; this.dpr = min(devicePixelRatio || 1, 2);
    this.at = { x: 0, z: 0, d: 24, yaw: PI / 4, tilt: 0 }; this.to = { ...this.at }; this.hour = 0.16; this.dayLength = 260; this.frozen = null; this.shake = 0;
    this.smokeP = new Puffs(this.scene, 420, false); this.glowP = new Puffs(this.scene, 420, true); this.water = this.makeWater(); this.icons = this.makeIcons();
    this.v = new T.Vector3(); this.ray = new T.Raycaster(); this.frames = 0; this.slow = 0; this.anim = new Map(); this.marks = []; this.resize();
  }
  geometry(k, i = 0) { return (this.geo[k + i] ||= MODELS[k][i]().done()); }
  batch(k, i = 0, shadow = true) { return (this.batches[k + i] ||= new Batch(this.geometry(k, i), this.mat, this.root, shadow)); }
  resize() { const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight; this.w = w; this.hh = h; this.r.setPixelRatio(this.dpr * this.quality); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w < h ? 34 : 26; this.cam.updateProjectionMatrix(); this.smokeP.m.uniforms.uS.value = this.glowP.m.uniforms.uS.value = (h * this.dpr * this.quality) / (2 * Math.tan((this.cam.fov * PI) / 360)); this.shadowDue = 1; }

  // ---- the island --------------------------------------------------------------------------
  // Land above level k at a point, 0..1, blended between tile centres so that corners come out round.
  field(x, z, k) { const n = this.n, u = x + n / 2 - 0.5, v = z + n / 2 - 0.5, X = floor(u), Z = floor(v), a = u - X, b = v - Z, h = (i, j) => (i < 0 || j < 0 || i >= n || j >= n ? 0 : this.town.w.h[j * n + i] >= k ? 1 : 0); return (h(X, Z) * (1 - a) + h(X + 1, Z) * a) * (1 - b) + (h(X, Z + 1) * (1 - a) + h(X + 1, Z + 1) * a) * b; }
  height(x, z) { let y = LV[0]; for (let k = 1; k <= this.top; k++) { const f = this.field(x, z, k); if (f <= 0.3) { if (k === 1) y = LV[0] - (1 - f / 0.3) * 0.9 * 1; break; } const w = k === 1 ? ss(0.3, 0.72, f) : ss(0.38, 0.62, f); y += (LV[k] - LV[k - 1]) * w; } return y; }
  tileY(i) { return LV[this.town.w.h[i] || 1]; }
  wx(x) { return x + 0.5 - this.n / 2; }
  load(town, o = {}) {
    this.town = town; this.n = town.n; this.top = max(...town.w.h); this.look = LOOK[town.isle.look || 'sun']; const n = this.n;
    for (const k in this.batches) this.batches[k].drop(); this.batches = {}; for (const c of [...this.root.children]) { this.root.remove(c); c.geometry?.dispose(); if (c.isInstancedMesh) c.dispose(); } this.paintTex?.dispose(); this.overTex?.dispose(); this.bridge = null; this.anim.clear(); this.smokeP.live = []; this.glowP.live = []; this.walkers = []; this.cars = [];
    const q = o.fine || (this.w < 700 ? 6 : 7), ext = 3, N = (n + ext * 2) * q, P = new Float32Array((N + 1) ** 2 * 3), C = new Float32Array(P.length), M = new Float32Array(P.length), H = new Float32Array((N + 1) ** 2), I = [];
    for (let j = 0, a = 0; j <= N; j++) for (let i = 0; i <= N; i++, a++) H[a] = this.height(i / q - n / 2 - ext, j / q - n / 2 - ext);
    const col = (c) => { _c.set(c); return [_c.r, _c.g, _c.b]; }, L = this.look, grass = L.grass.map(col), sand = col(L.sand), cl = col(L.cliff), cl2 = col(L.cliff2), soil = L.soil.map(col), W = N + 1, wet = sand.map((v) => v * 0.8);
    for (let j = 0, a = 0; j <= N; j++) for (let i = 0; i <= N; i++, a++) {
      const x = i / q - n / 2 - ext, z = j / q - n / 2 - ext, y = H[a]; P[a * 3] = x; P[a * 3 + 1] = y; P[a * 3 + 2] = z;
      const dx = (H[j * W + min(N, i + 1)] - H[j * W + max(0, i - 1)]) * q * 0.5, dz = (H[min(N, j + 1) * W + i] - H[max(0, j - 1) * W + i]) * q * 0.5, l = hypot(dx, 1, dz); M[a * 3] = -dx / l; M[a * 3 + 1] = 1 / l; M[a * 3 + 2] = -dz / l;
      const n1 = noise(x * 0.55 + 40, z * 0.55 + 40, 3), n2 = noise(x * 2.3 + 90, z * 2.3 + 90, 4), g = grass[0].map((v, k) => mix(mix(v, grass[1][k], ss(0.45, 0.8, n1)), grass[2][k], ss(0.62, 0.2, n1) * 0.7) * (0.95 + n2 * 0.1));
      const near = this.field(x, z, 1), steep = ss(0.86, 0.68, 1 / l), beach = ss(0.99, 0.8, near + (n2 - 0.5) * 0.22) * ss(0.5, 0.3, y); let c = g.map((v, k) => mix(v, y < 0.03 ? wet[k] : sand[k], beach));
      if (y > 0.24) c = c.map((v, k) => mix(v, mix(cl[k], cl2[k], ss(0.3, 0.7, noise(x * 1.5 + y * 6, z * 1.5 + y * 7, 9))), steep)); if (y < 0) c = c.map((v, k) => mix(sand[k], v * 0.8, 0.2) * mix(1, 0.72, clamp(-y, 0, 1)));
      const tx = floor(x + n / 2), tz = floor(z + n / 2), f = (X, Z) => (X < 0 || Z < 0 || X >= n || Z >= n ? 0 : town.w.f[Z * n + X] === SOIL ? 1 : 0), sb = (() => { const u = x + n / 2 - 0.5, v = z + n / 2 - 0.5, X = floor(u), Z = floor(v), p = u - X, r = v - Z; return (f(X, Z) * (1 - p) + f(X + 1, Z) * p) * (1 - r) + (f(X, Z + 1) * (1 - p) + f(X + 1, Z + 1) * p) * r; })();
      if (sb > 0) c = c.map((v, k) => mix(v, mix(soil[0][k], soil[1][k], ss(-0.2, 0.2, sin((z + noise(x, z, 5) * 0.3) * 19))), ss(0.35, 0.65, sb + (n2 - 0.5) * 0.3) * 0.5 * (1 - steep)));
      C[a * 3] = c[0]; C[a * 3 + 1] = c[1]; C[a * 3 + 2] = c[2];
      if (i < N && j < N && (max(H[a], H[a + 1], H[a + W], H[a + W + 1]) > LV[0] - 0.8 || town.w.sea[min(n - 1, max(0, floor(z + n / 2))) * n + min(n - 1, max(0, floor(x + n / 2)))] < 8)) { abs(H[a] - H[a + W + 1]) < abs(H[a + 1] - H[a + W]) ? I.push(a, a + W, a + W + 1, a, a + W + 1, a + 1) : I.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(M, 3)); g.setAttribute('color', new T.BufferAttribute(C, 3)); g.setIndex(I);
    this.K = o.K || (this.w < 700 || n > 38 ? 40 : 56); const cv = (this.paintC = document.createElement('canvas')); cv.width = cv.height = n * this.K; this.px = cv.getContext('2d'); const pt = (this.paintTex = new T.CanvasTexture(cv)); pt.flipY = false; pt.premultiplyAlpha = true; pt.anisotropy = 4; pt.colorSpace = T.SRGBColorSpace;
    this.over = new Uint8Array(n * n * 4); const ot = (this.overTex = new T.DataTexture(this.over, n, n)); ot.magFilter = ot.minFilter = T.NearestFilter; ot.needsUpdate = true;
    const mt = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 });
    mt.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uPaint: { value: pt }, uOver: { value: ot }, uN: { value: n }, uGrid: U.grid, uTime: U.time, uNight: U.night, uCloud: U.cloud });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform sampler2D uPaint,uOver; uniform float uN,uGrid,uTime,uNight,uCloud; ${NOISE}`)
        .replace('#include <color_fragment>', `vec2 t=vW.xz+uN*.5, uv=t/uN; diffuseColor.rgb*=vColor; float speck=vn(vW.xz*9.)*.6+vn(vW.xz*23.)*.4; diffuseColor.rgb*=.93+.14*speck;
          vec4 p=texture2D(uPaint,uv); diffuseColor.rgb=diffuseColor.rgb*(1.-p.a)+p.rgb*(.95+.1*speck);
          diffuseColor.rgb*=1.-uCloud*(1.-uNight)*cloud(vW.xz,uTime);
          if(uGrid>.01&&uv==clamp(uv,0.,1.)){ vec2 q=abs(fract(t)-.5); float m=max(q.x,q.y); vec4 o=texture2D(uOver,(floor(t)+.5)/uN); float e=smoothstep(.47,.44,m); vec2 r=max(q-.3,0.); float inn=1.-smoothstep(.13,.16,length(r)); 
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.),(1.-smoothstep(.0,.02,.5-m))*.3*uGrid*step(.05,vW.y)); diffuseColor.rgb=mix(diffuseColor.rgb,o.rgb,o.a*inn*uGrid*step(-.02,vW.y)); }`); };
    this.land = new T.Mesh(g, mt); this.land.receiveShadow = this.land.castShadow = true; this.root.add(this.land); this.seaMap(); this.lampSpots = [];
    this.scenery(); this.refresh(true); this.far(); const p = town.w.port; Object.assign(this.to, { x: this.wx(p.x + 0.5) * 0.45, z: this.wx(p.y + 0.5) * 0.45, d: this.fit() * 0.72 }); Object.assign(this.at, this.to); this.shipT = 8; this.shadowDue = 1;
  }
  fit() { return ((this.n * 0.62) / Math.tan((this.cam.fov * PI) / 360)) / min(1, this.cam.aspect * 1.15); }

  // ---- the sea -----------------------------------------------------------------------------
  makeWater() {
    const g = new T.PlaneGeometry(520, 520).rotateX(-PI / 2), m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uD: { value: null }, uN: { value: 30 }, uTime: U.time, uNight: U.night, uTint: U.tint, uCloud: U.cloud, uSun: { value: new T.Vector3(0, 1, 0) }, uEye: { value: new T.Vector3() }, uBridge: { value: 0 }, uCold: { value: 0 } },
      vertexShader: 'varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 w;uniform sampler2D uD;uniform float uN,uTime,uNight,uCloud,uCold;uniform vec3 uTint,uSun,uEye;${NOISE}
        void main(){vec2 uv=w.xz/uN+.5;vec2 cu=clamp(uv,.004,.996);float over=length((uv-cu)*uN);vec4 dt=texture2D(uD,cu);float d=dt.r*8.+over;
        float n1=vn(w.xz*1.1+uTime*vec2(.13,.09)),n2=vn(w.xz*2.7-uTime*vec2(.16,.11)),r=(n1+n2)*.5;
        vec3 sh=mix(vec3(.50,.90,.80),vec3(.62,.84,.88),uCold),mi=mix(vec3(.10,.70,.75),vec3(.22,.55,.68),uCold),de=mix(vec3(.028,.42,.58),vec3(.06,.30,.47),uCold);
        vec3 c=mix(sh,mi,smoothstep(.1,1.9,d+(r-.5)*.4));c=mix(c,de,smoothstep(1.2,5.5,d+(n1-.5)*1.6));c=mix(c,c*vec3(.72,.86,.9),smoothstep(10.,60.,d));
        c*=1.+(vn(w.xz*.16+uTime*.02)-.5)*.07; c=mix(c,vec3(.08,.45,.5),dt.g*.35*smoothstep(.25,.7,n2));
        float ca=pow(1.-abs(vn(w.xz*2.1+uTime*.22)-vn(w.xz*2.3-uTime*.2+9.)),9.);c+=ca*.13*smoothstep(3.4,.2,d);
        float wob=(vn(w.xz*1.7+3.)-.5)*.4;float f=0.;for(int i=0;i<3;i++){float k=fract(uTime*.085+float(i)/3.);float e=(1.-k)*1.25;f+=smoothstep(.075,.0,abs(d+wob-.28-e))*sin(k*3.1416)*step(.42,vn(w.xz*3.4+float(i)*7.+uTime*.1))*.75;}
        f+=smoothstep(.2,.07,d+(n2-.5)*.17+sin(uTime*.9+w.x*.6+w.z*.4)*.03)*.8; 
        vec3 N=normalize(vec3((n1-.5)*.34+(vn(w.xz*6.+uTime*.7)-.5)*.32,1.,(n2-.5)*.34+(vn(w.xz*6.7-uTime*.6)-.5)*.32));vec3 V=normalize(uEye-w);vec3 Hh=normalize(V+uSun);float sp=pow(max(dot(N,Hh),0.),190.)*smoothstep(9.,3.,d);
        c*=1.-uCloud*.5*(1.-uNight)*cloud(w.xz,uTime)*smoothstep(7.,3.,d);c*=uTint;c=mix(c,mix(vec3(.72,.92,.95)*uTint,vec3(.13,.19,.36),uNight),pow(1.-max(V.y,0.),4.)*.5);
        c=mix(c,vec3(1.)*mix(vec3(1.),vec3(.42,.5,.78),uNight),clamp(f,0.,1.)*.86);c+=sp*mix(vec3(1.,.95,.8),vec3(.55,.65,1.)*.6,uNight)*.8;
        float a=mix(.4,.985,smoothstep(.0,.95,d));a=max(a,clamp(f,0.,1.)*.95);gl_FragColor=vec4(c,a);
        #include <colorspace_fragment>
        }` });
    const o = new T.Mesh(g, m); o.renderOrder = 1; o.frustumCulled = false; this.scene.add(o); return m;
  }
  seaMap() {
    // Distance to the shore at four points a tile, from where the ground really meets the water.
    const n = this.n, q = 4, N = n * q, a = new Uint8Array(N * N * 4), w = this.town.w, D = new Float32Array(N * N), big = 1e6;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const h = this.height((x + 0.5) / q - n / 2, (y + 0.5) / q - n / 2); D[y * N + x] = h > 0 ? 0 : h > LV[0] ? (h / LV[0]) ** 2 * 0.05 : big; }
    const run = (get, set) => { const f = new Float32Array(N), v = new Int32Array(N), z = new Float32Array(N + 1); for (let i = 0; i < N; i++) f[i] = get(i); let k = 0; v[0] = 0; z[0] = -big; z[1] = big; for (let i = 1; i < N; i++) { let s; do { const r = v[k]; s = (f[i] + (i * i) / (q * q) - f[r] - (r * r) / (q * q)) / ((2 * (i - r)) / (q * q)); } while (s <= z[k] && --k > -1); k++; v[k] = i; z[k] = s; z[k + 1] = big; } k = 0; for (let i = 0; i < N; i++) { while (z[k + 1] < i) k++; const d = (i - v[k]) / q; set(i, d * d + f[v[k]]); } };
    for (let x = 0; x < N; x++) run((i) => D[i * N + x], (i, d) => { D[i * N + x] = d; }); for (let y = 0; y < N; y++) run((i) => D[y * N + i], (i, d) => { D[y * N + i] = d; });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4, i = floor(y / q) * n + floor(x / q); a[o] = min(255, (Math.sqrt(D[y * N + x]) / 8) * 255); a[o + 1] = w.f[i] === SHOAL ? 255 : 0; a[o + 3] = 255; }
    this.water.uniforms.uD.value?.dispose(); const t = new T.DataTexture(a, N, N); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; this.water.uniforms.uD.value = t; this.water.uniforms.uN.value = n; this.water.uniforms.uCold.value = this.town.isle.look === 'snow' ? 1 : 0;
  }
  far() { // small islets on the horizon, so the sea is not empty
    const g = new Geo(), L = this.look, S = this.town.isle.seed; for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + hash(i, S) * 0.5, r = this.n * (0.95 + hash(i, S, 2) * 0.75), s = 1.4 + hash(i, S, 3) * 2.4, x = cos(a) * r, z = sin(a) * r; g.ball(x, -0.25, z, s, L.sand, 0, { half: 1, u: 14, v: 6, sy: 0.2, bump: 0.1, seed: i }); g.ball(x, -0.12, z, s * 0.8, L.grass[0], 0, { half: 1, u: 12, v: 8, sy: 0.32 + hash(i, S, 4) * 0.4, bump: 0.12, seed: i * 2 }); for (let k = 0; k < 6; k++) { const b = hash(i, k, 7) * TAU, q = s * 0.5 * hash(i, k, 8); g.ball(x + cos(b) * q, s * 0.26, z + sin(b) * q, 0.3, L.leaf[k % 4], 0, { u: 7, v: 5, bump: 0.1 }); } }
    const b = (this.batches.far = new Batch(g.done(), this.mat, this.root, false)); b.begin(); b.add(0, 0, 0); b.end();
  }

  // ---- what stands on it -------------------------------------------------------------------
  scenery() {
    const t = this.town, n = this.n, L = this.look, bs = ['tree0', 'tree1', 'tree2', 'rock0', 'rock1', 'crater0', 'snowpine0'].map((k) => this.batch(k.slice(0, -1), +k.slice(-1))); for (const b of bs) b.begin();
    const [round, pine, palm, r0, r1, cr, sp] = bs; this.vents = [];
    for (let i = 0; i < n * n; i++) { const x = i % n, y = floor(i / n), f = t.feat(x, y); if (!f || f === SOIL || f === SHOAL) continue; const X = this.wx(x), Z = this.wx(y), Y = this.tileY(i), h = (k) => hash(x, y, k + 100);
      if (f === TREE) { const c = 2 + floor(h(1) * 2.4), coast = t.w.h[i] === 1 && D4.some(([a, b]) => !t.h(x + a, y + b)); for (let k = 0; k < c; k++) { const a = h(2) * TAU + (k * TAU) / c, r = c === 1 ? 0 : 0.24 + h(3 + k) * 0.1, col = L.leaf[floor(h(10 + k) * 4)], s = 0.85 + h(20 + k) * 0.5, px = X + cos(a) * r, pz = Z + sin(a) * r, py = min(Y, this.height(px, pz)); const kind = coast && h(5) < L.palm ? palm : noise(x / 5 + 9, y / 5, 77) < L.pine * 0.9 ? (L === LOOK.snow ? sp : pine) : round; kind.add(px, py, pz, h(30 + k) * TAU, s, s, null, kind === palm ? '#ffffff' : col); } }
      else if (f === ROCK) (h(1) < 0.6 ? r0 : r1).add(X, Y - 0.03, Z, h(2) * TAU, 1 + h(3) * 0.35, 1 + h(4) * 0.5, L.rock[floor(h(5) * 2)]);
      else if (f === VENT && !t.on[i]) { cr.add(X, Y, Z, h(2) * TAU); this.vents.push([X, Y + 0.1, Z]); } }
    for (const b of bs) b.end(); this.shadowDue = 1;
  }
  variant(b) { return MODELS[this.model(b)].length > 1 ? floor(hash(b.x, b.y, 9) * MODELS[this.model(b)].length) : 0; }
  model(b) { return b.t === 'home' ? 'home' + b.lv : b.t === 'wonder' ? 'wonder_' + this.town.isle.wonder[0] : b.t; }
  place(b) { return { x: this.wx(b.x) + (b.s - 1) / 2, z: this.wx(b.y) + (b.s - 1) / 2, y: this.tileY(b.y * this.n + b.x), ry: [PI / 2, 0, -PI / 2, PI][b.face ?? 1] }; }
  tall(b) { return b.t === 'home' ? [0.2, 0.55, 0.75, 0.95, 1.3, 1.95][b.lv] : { wonder: 2.6, tower: 1.3, wind: 1.6, steam: 1.4, factory: 1.4, theatre: 1.4, harbour: 1.1, firehouse: 1, guest: 1, clinic: 0.85, school: 1 }[b.t] || 0.55; }
  // Put every building in its batch. Cheap enough to do each frame while something is moving.
  stand() {
    const used = new Set(); for (const k in this.batches) if (this.batches[k].town) { this.batches[k].begin(); used.add(k); }
    const get = (k, i) => { const b = this.batch(k, i); if (!b.town) { b.town = 1; b.begin(); } return b; }, now = this.now || 0;
    this.spin = []; this.stacks = []; this.lights = [];
    for (const b of this.town.list) {
      const p = this.place(b), k = this.model(b), v = this.variant(b); let s = 1, sy = 1, dy = 0; const an = this.anim.get(b.id);
      if (an) { const t = (now - an.t0) / an.len; if (t >= 1) this.anim.delete(b.id); else if (t < 0) s = sy = 0.0001; else if (an.kind === 'rise') { s = mix(0.8, 1, ss(0, 0.2, t)); sy = max(0.02, ss(0, 0.85, t) + sin(t * PI) * 0.03); } else { const e = 1 - Math.pow(2, -9 * t) * cos(t * 13); s = mix(an.kind === 'up' ? 0.86 : 0.5, 1, e); sy = mix(an.kind === 'up' ? 0.55 : 0.2, 1, e); dy = 0; } }
      const h0 = floor(hash(b.x, b.y, 3) * WALLS.length), h1 = floor(hash(b.x, b.y, 4) * ROOFS.length), glow = this.glow?.get(b.id) || 0;
      get(k, v).add(p.x, p.y + dy, p.z, p.ry, s, sy, WALLS[h0], ROOFS[h1], hash(b.x, b.y, 5), b.t === 'home' ? (b.pop ? 1 : 0) : b.on === false ? 0 : 1, b.fire > 0 ? b.fire * 0.8 : 0, glow);
      const c = cos(p.ry), q = sin(p.ry), spot = (x, y, z) => [p.x + x * c + z * q, p.y + y, p.z - x * q + z * c];
      if (b.t === 'wind') this.spin.push({ b, k: 'blades', at: [p.x, p.y + 1.385, p.z], ry: 0.6, off: 0.13, s }); if (k === 'wonder_Big Wheel') this.spin.push({ b, k: 'wheel', at: [p.x, p.y + 1.55, p.z], ry: p.ry, s });
      if (b.on !== false && !an) { if (b.t === 'factory') this.stacks.push([spot(0.58, 1.45, -0.66), 1, '#a7a2a4']); if (b.t === 'steam') this.stacks.push([spot(0.62, 1.42, -0.5), 1.2, '#9c9698'], [spot(0.62, 1.42, 0.06), 1.2, '#9c9698']); if (b.t === 'vent') this.stacks.push([spot(-0.08, 0.6, -0.08), 0.9, '#ffffff']); if (b.t === 'home' && b.lv > 0 && b.lv < 4 && hash(b.x, b.y, 6) < 0.3) this.stacks.push([spot(0.18, 0.75 + b.lv * 0.1, -0.08), 0.22, '#f1ece6']); if (k === 'wonder_Hot Springs') this.stacks.push([spot(0, 0.5, 0.2), 0.8, '#ffffff'], [spot(0.4, 0.9, -0.4), 0.6, '#ffffff']); }
      if (k === 'wonder_Lighthouse') this.beam = spot(0, 2.9, 0);
    }
    if (!this.town.list.some((b) => b.t === 'wonder')) this.beam = null;
    for (const k in this.batches) if (this.batches[k].town) this.batches[k].end(); this.shadowDue = max(this.shadowDue, 1);
  }
  refresh(all) { // after building, razing or paving
    if (all) this.scenery(); this.stand(); this.paint(); this.bridges(); this.lamps(); this.net = null; }
  paint() { // roads, yards and soft shadows, drawn onto the ground
    const t = this.town, n = this.n, K = this.K, x = this.px, S = t.road, w = t.w, on = (a, b) => a >= 0 && b >= 0 && a < n && b < n && S[b * n + a] && w.h[b * n + a], snow = this.look === LOOK.snow; x.clearRect(0, 0, n * K, n * K); x.save(); x.scale(K, K);
    if (!this.blur) { const c = (this.blur = document.createElement('canvas')); c.width = c.height = 64; const q = c.getContext('2d'); for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { const a = ss(1, 0.55, max(abs(i - 31.5), abs(j - 31.5)) / 32 * 0.75 + hypot(i - 31.5, j - 31.5) / 32 * 0.25); if (a > 0) { q.fillStyle = `rgba(30,48,40,${(a * 0.4).toFixed(3)})`; q.fillRect(i, j, 1, 1); } } }
    const rr = (X, Y, W2, H2, r, c) => { x.fillStyle = c; x.beginPath(); x.roundRect(X, Y, W2, H2, r); x.fill(); };
    for (const b of t.list) { const s = b.s, X = b.x, Y = b.y; if (b.t === 'farm') { rr(X + 0.05, Y + 0.05, 1.9, 1.9, 0.12, '#a5764a'); x.strokeStyle = '#8a5f3a'; x.lineWidth = 0.05; for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(X + 0.12, Y + 0.18 + i * 0.205); x.lineTo(X + 1.88, Y + 0.18 + i * 0.205); x.stroke(); } }
      else if (b.t === 'park' || b.t === 'garden') { rr(X + 0.04, Y + 0.04, s - 0.08, s - 0.08, 0.14, '#7fc04a'); x.strokeStyle = '#f2e2b8'; x.lineCap = 'round'; x.lineWidth = b.t === 'garden' ? 0.16 : 0.13; x.beginPath(); x.moveTo(X + s / 2, Y + 0.04); x.lineTo(X + s / 2, Y + s - 0.04); x.moveTo(X + 0.04, Y + s / 2); x.lineTo(X + s - 0.04, Y + s / 2); x.stroke(); if (b.t === 'garden') { x.fillStyle = '#f2e2b8'; x.beginPath(); x.arc(X + 1, Y + 1, 0.42, 0, TAU); x.fill(); } }
      else if (b.t === 'home' && b.lv < 4) { rr(X + 0.03, Y + 0.03, 0.94, 0.94, 0.12, b.lv ? (snow ? '#e8eef0' : '#93c95a') : '#d2b988'); x.drawImage(this.blur, X - 0.02, Y - 0.02, 1.04, 1.04); }
      else { rr(X + 0.02, Y + 0.02, s - 0.04, s - 0.04, 0.1, b.t === 'sawmill' || b.t === 'quarry' ? '#cbb084' : '#e6d6b2'); x.drawImage(this.blur, X - 0.02, Y - 0.02, s + 0.04, s + 0.04); }
      if (b.t !== 'harbour' || 1) { // a path from the door to the road
        const r = t.roadside(b).find(([, d]) => d === b.face); if (r && b.t !== 'park' && b.t !== 'garden') { const [dx, dy] = D4[b.face], i = r[0], ex = (i % n) + 0.5, ey = floor(i / n) + 0.5; x.strokeStyle = '#efe0b8'; x.lineWidth = 0.2; x.lineCap = 'butt'; x.beginPath(); x.moveTo(ex - dx * 0.95, ey - dy * 0.95); x.lineTo(ex, ey); x.stroke(); } } }
    const seg = (width, colour) => { x.strokeStyle = x.fillStyle = colour; x.lineWidth = width; x.lineCap = x.lineJoin = 'round'; for (let i = 0; i < n * n; i++) if (S[i] && w.h[i]) { const X = i % n, Y = floor(i / n); let any = 0; for (const [a, b] of D4) { const j = (Y + b) * n + X + a, bridge = X + a >= 0 && Y + b >= 0 && X + a < n && Y + b < n && S[j]; if (bridge && abs(t.rh(i) - t.rh(j)) <= 1) { any = 1; x.beginPath(); x.moveTo(X + 0.5, Y + 0.5); x.lineTo(X + 0.5 + a * 0.54, Y + 0.5 + b * 0.54); x.stroke(); } }
      if (on(X + 1, Y) && on(X, Y + 1) && on(X + 1, Y + 1)) x.fillRect(X + 0.5, Y + 0.5, 1, 1); if (!any) { x.beginPath(); x.arc(X + 0.5, Y + 0.5, width / 2, 0, TAU); x.fill(); } } };
    seg(0.76, 'rgba(60,60,40,.12)'); seg(0.68, snow ? '#d6d2ca' : '#f6ecd2'); seg(0.49, snow ? '#a9a59e' : '#c4ae88'); seg(0.46, snow ? '#c9c5bd' : '#dcc9a2'); // kerb, then paving
    x.lineCap = 'round'; for (let i = 0; i < n * n; i++) if (S[i] && w.h[i]) { const X = i % n, Y = floor(i / n); for (let k = 0; k < 7; k++) { const a = hash(i, k, 1), b = hash(i, k, 2); x.fillStyle = k % 2 ? 'rgba(170,142,98,.3)' : 'rgba(255,246,220,.45)'; x.beginPath(); x.roundRect(X + 0.29 + a * 0.33, Y + 0.29 + b * 0.35, 0.085, 0.055, 0.02); x.fill(); } }
    if (this.ghostRoad) { for (const [i, ok] of this.ghostRoad) { const X = i % n, Y = floor(i / n); if (!w.h[i]) continue; rr(X + 0.14, Y + 0.14, 0.72, 0.72, 0.2, ok ? 'rgba(255,250,232,.85)' : 'rgba(226,70,50,.75)'); } }
    x.restore(); this.paintTex.needsUpdate = true;
  }
  bridges() {
    this.bridge?.drop(); this.bridge = null; const t = this.town, n = this.n, g = new Geo(); let any = 0; const gh = new Map(this.ghostRoad || []);
    for (let i = 0; i < n * n; i++) if (!t.w.h[i] && (t.road[i] || gh.has(i))) { any = 1; const x = i % n, y = floor(i / n), X = this.wx(x), Z = this.wx(y), c = gh.has(i) && !t.road[i] ? '#fff3cf' : '#d8a86a', ok = (a, b) => { const j = (y + b) * n + x + a; return t.inside(x + a, y + b) && (t.road[j] || gh.has(j)) && t.rh(j) <= 2; };
      const [e, s, w2, no] = D4.map(([a, b]) => ok(a, b)), Y = 0.13; g.box(X, Y, Z, 0.62, 0.06, 0.62, c); for (const [q, dx, dz] of [[e, 1, 0], [s, 0, 1], [w2, -1, 0], [no, 0, -1]]) { if (q) g.box(X + dx * 0.41, Y, Z + dz * 0.41, dx ? 0.22 : 0.62, 0.06, dz ? 0.22 : 0.62, c); else { g.box(X + dx * 0.29, Y + 0.06, Z + dz * 0.29, dx ? 0.025 : 0.62, 0.085, dz ? 0.025 : 0.62, '#fffaf0'); } }
      const lng = e || w2 || !(s || no); for (let k = -2; k <= 2; k++) lng ? g.box(X + k * 0.2, Y + 0.0605, Z, 0.014, 0.002, 0.6, '#b98850') : g.box(X, Y + 0.0605, Z + k * 0.2, 0.6, 0.002, 0.014, '#b98850'); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.cyl(X + a * 0.27, -1, Z + b * 0.27, 0.035, 0.035, 1.2, 6, '#a8743f'); }
    if (any) { const b = (this.bridge = new Batch(g.done(), this.mat, this.root)); b.begin(); b.add(0, 0, 0); b.end(); } this.shadowDue = 1;
  }
  lamps() { const t = this.town, n = this.n, b = this.batch('lamp', 0, false); b.begin(); this.lampSpots = []; for (let i = 0; i < n * n; i++) if (t.road[i] && t.w.h[i]) { const x = i % n, y = floor(i / n); if ((x * 2 + y * 3) % 5) continue; const free = [[1, 1], [-1, 1], [-1, -1], [1, -1]][hash(x, y) * 4 | 0], X = this.wx(x) + free[0] * 0.38, Z = this.wx(y) + free[1] * 0.38, Y = this.height(X, Z); b.add(X, Y, Z); this.lampSpots.push([X, Y + 0.32, Z]); } b.end(); }
  makeIcons() {
    const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.ip = new T.InstancedBufferAttribute(new Float32Array(400 * 4), 4); this.ii = new T.InstancedBufferAttribute(new Float32Array(400 * 2), 2); g.setAttribute('ip', this.ip); g.setAttribute('ii', this.ii); g.instanceCount = 0;
    const m = new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { t: { value: iconAtlas() } }, vertexShader: 'attribute vec4 ip;attribute vec2 ii;varying vec2 u;varying float a;void main(){vec4 p=modelViewMatrix*vec4(ip.xyz,1.);p.xy+=position.xy*ip.w;gl_Position=projectionMatrix*p;u=(vec2(mod(ii.x,4.),floor(ii.x/4.))+vec2(position.x*.5+.5,.5-position.y*.5))/4.;a=ii.y;}', fragmentShader: 'uniform sampler2D t;varying vec2 u;varying float a;void main(){vec4 c=texture2D(t,u);gl_FragColor=vec4(c.rgb,c.a*a);if(c.a<.02)discard;\n#include <colorspace_fragment>\n}' });
    const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 20; this.scene.add(o); return g;
  }
  drawIcons(t) { let n = 0; const s = clamp(this.at.d / 60, 0.17, 0.5); const put = (x, y, z, k, a = 1, q = 1) => { if (n >= 400) return; this.ip.setXYZW(n, x, y, z, s * q); this.ii.setXY(n++, ICON.indexOf(k), a); };
    if (!this.quiet) for (const b of this.town.list) { const p = this.place(b), y = p.y + this.tall(b) + s * 1.1 + sin(t * 2.4 + b.id) * 0.035; if (b.fire > 0) put(p.x, y, p.z, 'fire', 1, 1.25 + sin(t * 9) * 0.12); else if (b.t === 'home') { if (b.lack.length && (b.bad > 5 || b.lack[0] === 'road')) put(p.x, y, p.z, b.lack[0]); } else if (b.t !== 'harbour' && b.t !== 'park' && b.t !== 'garden' && b.t !== 'statue' && b.t !== 'wonder' && !b.link) put(p.x, y, p.z, 'road'); else if (b.dark) put(p.x, y, p.z, 'power'); }
    for (const m of this.marks) put(m.x, m.y + sin(t * 4) * 0.04, m.z, m.icon, m.a ?? 1, m.s || 1);
    this.icons.instanceCount = n; this.ip.needsUpdate = this.ii.needsUpdate = true; }

  // ---- people, carts, boats, birds -----------------------------------------------------------
  traffic(dt, t, run) {
    const T2 = this.town, n = this.n; if (!this.net) { this.net = []; for (let i = 0; i < n * n; i++) if (T2.linked[i]) this.net.push(i); this.carts = this.net.filter((i) => D4.some(([a, b]) => { const x = (i % n) + a, y = floor(i / n) + b; return T2.inside(x, y) && T2.linked[y * n + x]; })); }
    const want = this.net.length > 2 ? min(this.w < 700 ? 60 : 110, floor(T2.pop / 3), this.net.length * 2) : 0, vans = this.net.length > 6 ? min(28, floor(T2.pop / 14)) : 0, spawn = (v) => { const a = this.carts[(Math.random() * this.carts.length) | 0]; if (a === undefined) return null; return { a, b: a, u: 1, dir: (Math.random() * 4) | 0, sp: v ? 0.75 + Math.random() * 0.3 : 0.2 + Math.random() * 0.12, seed: Math.random(), v, ry: 0 }; };
    const fill = (l, k, v) => { while (l.length < k) { const s = spawn(v); if (!s) break; l.push(s); } while (l.length > k) l.pop(); }; fill(this.walkers, floor(want * (1 - U.night.value * 0.7)), 0); fill(this.cars, vans, 1);
    const P = this.batch('person', 0, false), V = this.batch('van', 0, true); P.begin(); V.begin();
    for (const l of [this.walkers, this.cars]) for (const w of l) {
      w.u += dt * w.sp * run; if (w.u >= 1) { w.u %= 1; w.a = w.b; const x = w.a % n, y = floor(w.a / n), o = []; for (let d = 0; d < 4; d++) { const X = x + D4[d][0], Y = y + D4[d][1]; if (T2.inside(X, Y) && T2.linked[Y * n + X] && abs(T2.rh(w.a) - T2.rh(Y * n + X)) <= 1) o.push(d); } if (!o.length || !T2.linked[w.a]) { Object.assign(w, spawn(w.v) || {}); continue; } const fwd = o.filter((d) => d !== (w.dir + 2) % 4), d = fwd.length ? (fwd.includes(w.dir) && Math.random() < 0.65 ? w.dir : fwd[(Math.random() * fwd.length) | 0]) : o[0]; w.was = w.dir; w.dir = d; w.b = (y + D4[d][1]) * n + x + D4[d][0]; }
      const ax = this.wx(w.a % n), az = this.wx(floor(w.a / n)), bx = this.wx(w.b % n), bz = this.wx(floor(w.b / n)), [dx, dz] = D4[w.dir], side = w.v ? 0.11 : w.seed < 0.5 ? 0.285 : -0.285, x = mix(ax, bx, w.u) - dz * side, z = mix(az, bz, w.u) + dx * side; w.ox = w.ox === undefined ? x : mix(w.ox, x, min(1, dt * 9 * max(1, run))); w.oz = w.oz === undefined ? z : mix(w.oz, z, min(1, dt * 9 * max(1, run))); if (hypot(w.ox - x, w.oz - z) > 0.9) { w.ox = x; w.oz = z; }
      const i = w.u < 0.5 ? w.a : w.b, y = T2.w.h[i] ? this.height(w.ox, w.oz) : 0.19, want2 = Math.atan2(dx, dz); let dr = ((want2 - w.ry + PI * 3) % TAU) - PI; w.ry += dr * min(1, dt * 8 * max(1, run));
      if (w.v) V.add(w.ox, y + 0.005, w.oz, w.ry, 1.15, 1.15, SHIRTS[floor(w.seed * SHIRTS.length)], null, w.seed); else P.add(w.ox, y + abs(sin(t * 9 * w.sp * 3 + w.seed * 9)) * 0.012 * min(1, run), w.oz, w.ry, 1.1, 1.1, SHIRTS[floor(w.seed * SHIRTS.length)], SKINS[floor(w.seed * 97) % SKINS.length], w.seed);
    } P.end(); V.end();
    const S = this.batch('sail', 0, true); S.begin(); for (let k = 0; k < 5; k++) { const r = n * (0.56 + k * 0.045), a = t * (0.012 + k * 0.002) * (k % 2 ? 1 : -1) + k * 1.9, x = cos(a) * r * 1.03, z = sin(a) * r, h = Math.atan2(-sin(a), cos(a)) * 1; S.add(x, 0.0 + sin(t * 1.3 + k) * 0.02, z, k % 2 ? Math.atan2(-sin(a), cos(a)) : Math.atan2(sin(a), -cos(a)), 1.25, 1.25, SHIRTS[(k * 3) % 5], ['#fffaf0', '#ffd98a', '#f6b7a0'][k % 3], 0, 1, 0, 0, 0, sin(t * 0.9 + k) * 0.06); } S.end();
    const p = T2.w.port, [dx, dz] = D4[p.d], sh = this.batch('ship', 0, true), side = [-dz, dx], bx = this.wx(p.x) + 0.5 + dx * 2.6 + side[0] * -0.95 * (p.d % 2 ? 1 : 1), bz = this.wx(p.y) + 0.5 + dz * 2.6 + side[1] * -0.95; sh.begin(); this.shipT += dt * min(run, 2); const c = this.shipT % 70; if (T2.pop > 12) { const inn = 1 - ss(0, 1, clamp(c / 14, 0, 1)), out = ss(0, 1, clamp((c - 42) / 16, 0, 1)), far = n * 0.75; if (c < 58) sh.add(bx + dx * (inn + out) * far + side[0] * -(inn * 4 - 0), sin(t) * 0.012, bz + dz * (inn + out) * far + side[1] * -(inn * 4), Math.atan2(dx, dz) + PI * (1 - out > 0.5 ? 1 : 0) + (out > 0 && out < 0.02 ? 0 : 0), 1, 1, null, null, 0, 1); if (c > 14 && this.was <= 14) this.onShip?.(); } this.was = c; sh.end();
    const G = this.batch('gull', 0, false); G.begin(); if (U.night.value < 0.6) for (let k = 0; k < 7; k++) { const a = t * (0.16 + k * 0.012) + k * 2.2, r = 3 + (k % 3) * 1.8, gx = bx * 0.8 + cos(k) * 4 + cos(a) * r, gz = bz * 0.8 + sin(k * 2) * 4 + sin(a) * r; G.add(gx, 2.6 + (k % 4) * 0.45 + sin(t * 0.7 + k) * 0.25, gz, -a, 1.1, 1.1 * (0.3 + sin(t * 7 + k * 2) * 1.1), null, null, 0, 1, 0, 0, 0, -0.3); } G.end();
    if (this.spin?.length) { const seen = new Set(this.spin.map((s) => s.k)); for (const k of seen) { const b = this.batch(k); b.begin(); let cab; if (k === 'wheel') { cab = this.batch('cabin'); cab.begin(); } for (const s of this.spin) if (s.k === k) { const sp = k === 'wheel' ? t * 0.16 : t * 1.7 * clamp(s.b.eff, 0.4, 1.7) * (s.b.link ? 1 : 0) + s.b.id; if (k === 'wheel') { b.add(...s.at, s.ry, s.s, s.s, null, null, 0, 1, 0, 0, 0, -sp); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + sp; const lx = sin(a) * 1.32, ly = cos(a) * 1.32; cab.add(s.at[0] + lx * cos(s.ry), s.at[1] + ly, s.at[2] - lx * sin(s.ry), s.ry, s.s, s.s, SHIRTS[i % 4 === 3 ? 6 : i % 4], null, i); } } else b.add(s.at[0] + sin(s.ry) * s.off, s.at[1], s.at[2] + cos(s.ry) * s.off, s.ry, s.s, s.s, null, null, 0, 1, 0, 0, 0, sp); } b.end(); cab?.end(); } }
    for (const k of ['blades', 'wheel', 'cabin']) if (this.batches[k + 0] && !this.spin?.some((s) => s.k === k || (k === 'cabin' && s.k === 'wheel'))) { this.batches[k + 0].begin(); this.batches[k + 0].end(); }
  }
  puff(dt, run) {
    const R = Math.random; for (const [p, k, c] of this.stacks || []) if (R() < dt * 2.6 * k * min(2, run)) this.smokeP.put({ x: p[0] + (R() - 0.5) * 0.06, y: p[1], z: p[2] + (R() - 0.5) * 0.06, vx: 0.13 + R() * 0.06, vy: 0.26 + R() * 0.12, vz: 0.05, c, s: 0.13 * (0.6 + k * 0.5), grow: 0.16 * (0.5 + k * 0.5), a: 0.5, life: 3 + R() * 1.4, drag: 0.25 });
    for (const p of this.vents || []) if (R() < dt * 1.6) this.smokeP.put({ x: p[0], y: p[1], z: p[2], vx: 0.08, vy: 0.3, vz: 0.02, c: '#fff', s: 0.12, grow: 0.17, a: 0.4, life: 2.6, drag: 0.3 });
    for (const b of this.town.list) if (b.fire > 0) { const p = this.place(b), h = this.tall(b) * 0.7, r = b.s * 0.32; if (R() < dt * 26) this.glowP.put({ x: p.x + (R() - 0.5) * r * 2, y: p.y + h * (0.4 + R() * 0.7), z: p.z + (R() - 0.5) * r * 2, vy: 0.55 + R() * 0.5, c: R() < 0.4 ? '#ffd257' : '#ff6a22', s: 0.3 * (0.6 + b.fire), grow: -0.3, a: 0.95, life: 0.5 + R() * 0.35 }); if (R() < dt * 7) this.smokeP.put({ x: p.x, y: p.y + h, z: p.z, vx: 0.15, vy: 0.55, c: '#4a4446', s: 0.24, grow: 0.3, a: 0.6, life: 2.4 }); }
    const N = U.night.value; if (N > 0.05) { this.lampG ||= new Puffs(this.scene, 700, true); const L = this.lampG; L.live = this.lampSpots.map(([x, y, z]) => ({ x, y, z, r: 1, gg: 0.62, b: 0.25, a: 0.34 * N, s: 0.85, grow: 0, t: 0.5, life: 1e9, fade: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0 })); for (const v of this.cars) L.live.push({ x: v.ox + sin(v.ry) * 0.2, y: this.height(v.ox, v.oz) + 0.07, z: v.oz + cos(v.ry) * 0.2, r: 1, gg: 0.8, b: 0.45, a: 0.4 * N, s: 0.34, grow: 0, t: 0.5, life: 1e9, fade: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0 }); if (this.beam) { const a = this.t * 0.7; for (let i = 0; i < 26; i++) { const r = 0.2 + i * 0.36; for (const s of [0, PI]) L.live.push({ x: this.beam[0] + cos(a + s) * r, y: this.beam[1] - i * 0.02, z: this.beam[2] + sin(a + s) * r, r: 1, gg: 0.86, b: 0.55, a: 0.32 * N * (1 - i / 26), s: 0.5 + i * 0.1, grow: 0, t: 0.5, life: 1e9, fade: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0 }); } } L.m.uniforms.uS.value = this.glowP.m.uniforms.uS.value; L.o.visible = true; L.step(0); } else if (this.lampG) this.lampG.o.visible = false;
    this.smokeP.step(dt); this.glowP.step(dt);
  }
  dust(b, k = 1) { const p = this.place(b), R = Math.random; for (let i = 0; i < 10 * b.s * k; i++) { const a = R() * TAU, r = b.s * 0.45; this.smokeP.put({ x: p.x + cos(a) * r, y: p.y + 0.05, z: p.z + sin(a) * r, vx: cos(a) * 0.7, vy: 0.25 + R() * 0.25, vz: sin(a) * 0.7, c: '#f0e2c0', s: 0.18, grow: 0.25, a: 0.7, life: 0.55 + R() * 0.4, drag: 3 }); } }
  confetti(x, y, z, k = 40, cs = ['#ef5b3f', '#ffc53a', '#1f8f94', '#fffaf0', '#f7a0b4']) { const R = Math.random; for (let i = 0; i < k; i++) { const a = R() * TAU, v = 0.5 + R() * 1.3; this.smokeP.put({ x, y, z, vx: cos(a) * v, vy: 1.8 + R() * 1.6, vz: sin(a) * v, g: 3, drag: 0.7, c: cs[i % cs.length], s: 0.085, a: 1, life: 1.3 + R() * 0.8, fade: 0.4 }); } }
  firework(x, z, y = 4.5) { const R = Math.random, c = ['#ff7a59', '#ffd257', '#6fe0d8', '#ff9fc0', '#fff4d8'][(R() * 5) | 0]; for (let i = 0; i < 64; i++) { const a = R() * TAU, b = Math.acos(2 * R() - 1), v = 1.5 + R() * 0.5; this.glowP.put({ x, y, z, vx: sin(b) * cos(a) * v, vy: cos(b) * v, vz: sin(b) * sin(a) * v, g: 0.7, drag: 1.1, c: R() < 0.2 ? '#fff' : c, s: 0.28, a: 1, life: 1.2 + R() * 0.7, fade: 1.3 }); } }
  splash(b) { const p = this.place(b), R = Math.random; for (let i = 0; i < 16; i++) { const a = R() * TAU; this.smokeP.put({ x: p.x + cos(a) * 0.25, y: p.y + this.tall(b) + 0.5, z: p.z + sin(a) * 0.25, vx: cos(a) * 0.4, vy: 0.4, vz: sin(a) * 0.4, g: 5, c: '#8fdcf0', s: 0.12, a: 0.95, life: 0.6 }); } }
  pop(b, kind, delay = 0) { this.anim.set(b.id, { kind, t0: this.now + delay, len: kind === 'rise' ? 18 : 0.75 }); }

  // The building in hand, before it is put down.
  ghostBatch(k, v, p, bad, t) {
    this.ghostMat ||= [0, 1].map((b) => { const m = material({ transparent: true, opacity: b ? 0.6 : 0.9, depthWrite: true }); if (b) { m.emissive = new T.Color('#d8351a'); m.emissiveIntensity = 0.75; } return m; });
    const out = [], mk = (g, f) => { const b = new Batch(g, this.ghostMat[bad], this.scene, false); b.begin(); f(b); b.end(); out.push(b); };
    mk(this.geometry(k, v), (b) => b.add(p.x, p.y + 0.05, p.z, p.ry, 1.02, 1.02, WALLS[0], ROOFS[0], 0.3, 1, 0, bad ? 0 : 0.07));
    if (t === 'wind') mk(this.geometry('blades'), (b) => b.add(p.x, p.y + 1.43, p.z + 0.13, 0, 1, 1)); if (k === 'wonder_Big Wheel') mk(this.geometry('wheel'), (b) => b.add(p.x, p.y + 1.6, p.z, p.ry)); return { drop() { for (const b of out) b.drop(); } };
  }

  // ---- overlay ---------------------------------------------------------------------------------
  shade(fn) { const O = this.over, n = this.n; O.fill(0); fn?.((i, r, g, b, a) => { const o = i * 4; O[o] = r; O[o + 1] = g; O[o + 2] = b; O[o + 3] = a; }); this.overTex.needsUpdate = true; }

  // ---- frame ---------------------------------------------------------------------------------
  light() {
    const h = this.frozen ?? this.hour; let i = 0; while (i < DAY.length - 2 && DAY[i + 1][0] < h) i++; const a = DAY[i], b = DAY[i + 1], t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1), L = (k, o) => o.set(a[k]).lerp(_c.set(b[k]), t); this.c2 ||= new T.Color();
    L(1, this.sun.color); this.sun.intensity = mix(a[2], b[2], t); L(3, this.sky.color); L(4, this.sky.groundColor); this.sky.intensity = mix(a[5], b[5], t); L(6, U.tint.value); U.night.value = mix(a[7], b[7], t);
    // The sun crosses in front of the default view; at night the moon stands still.
    const day = clamp(h / 0.7, 0, 1), el = h < 0.7 ? 0.42 + sin(day * PI) * 0.62 : 0.95, az = h < 0.7 ? mix(-0.2, 2.5, day) : 2.5 - 1.6 * ss(0.7, 0.78, h) - 1.1 * ss(0.93, 1, h); this.dir = new T.Vector3(cos(az) * cos(el), sin(el), -sin(az) * cos(el) * 0.75 + 0.18).normalize(); this.water.uniforms.uSun.value.copy(this.dir);
    if (!this.bg) this.scene.background = this.bg = new T.Color(); this.bg.set('#0f7f9d').multiply(U.tint.value);
  }
  aim() { const A = this.at, tilt = clamp(mix(0.72, 0.98, ss(8, 55, A.d)) + A.tilt, 0.35, 1.4), ty = 0.3; this.cam.position.set(A.x + sin(A.yaw) * cos(tilt) * A.d, ty + sin(tilt) * A.d, A.z + cos(A.yaw) * cos(tilt) * A.d); this.cam.lookAt(A.x, ty, A.z); if (this.offset) { this.cam.setViewOffset(this.w, this.hh, this.offset[0], this.offset[1], this.w, this.hh); } else this.cam.clearViewOffset(); this.cam.updateMatrixWorld(); }
  limit() { const m = this.n * 0.55, o = this.to; o.x = clamp(o.x, -m, m); o.z = clamp(o.z, -m, m); o.d = clamp(o.d, 7, this.fit() * 1.05); }
  frame(dt, run = 1) {
    this.now = (this.now || 0) + dt; this.t = this.now; U.time.value = this.now; if (this.frozen === null) this.hour = (this.hour + dt / this.dayLength) % 1;
    // Too slow for this screen: draw fewer pixels.
    if (dt > 0.03 && dt < 0.2) this.slow++; else this.slow = max(0, this.slow - 0.5); if (this.slow > 70 && this.quality > 0.55 && !this.keep) { this.quality -= 0.15; this.slow = 0; this.resize(); }
    const k = 1 - Math.exp(-dt * 11); for (const q of ['x', 'z', 'd', 'yaw', 'tilt']) this.at[q] += (this.to[q] - this.at[q]) * k; this.light(); this.aim(); U.grid.value += ((this.gridOn ? 1 : 0) - U.grid.value) * min(1, dt * 9);
    if (this.anim.size || this.glow) this.stand(); this.traffic(dt, this.now, run); this.puff(dt, run); this.drawIcons(this.now);
    const s = this.sun, R = clamp(this.at.d * 0.62, 7, this.n * 0.8); s.target.position.set(this.at.x, 0, this.at.z); s.position.copy(s.target.position).addScaledVector(this.dir, 40); s.target.updateMatrixWorld(); const c = s.shadow.camera; if (abs(c.right - R) > 0.5) { c.left = c.bottom = -R; c.right = c.top = R; c.near = 5; c.far = 90; c.updateProjectionMatrix(); this.shadowDue = 1; }
    this.frames++; const moved = hypot(this.at.x - (this.sx ?? 99), this.at.z - (this.sz ?? 99)) > 0.02; if (this.shadowDue || moved || this.frames % 3 === 0) { this.r.shadowMap.needsUpdate = true; this.shadowDue = 0; this.sx = this.at.x; this.sz = this.at.z; }
    this.water.uniforms.uEye.value.copy(this.cam.position); this.r.render(this.scene, this.cam);
  }

  // ---- looking up what is under a finger --------------------------------------------------------
  struck(b, o, d) { // does this ray meet the building's own shape, and not just the air above its tile
    const m = (this.probe ||= new T.Mesh(undefined, new T.MeshBasicMaterial({ side: T.DoubleSide }))), p = this.place(b), g = this.geometry(this.model(b), this.variant(b)); if (!g.boundingSphere) g.computeBoundingSphere();
    m.geometry = g; m.position.set(p.x, p.y, p.z); m.rotation.y = p.ry; m.updateMatrixWorld(true); this.caster ||= new T.Raycaster(); this.caster.set(o, d); return this.caster.intersectObject(m, false).length > 0; }
  ground(px, py, solid) { // walks the ray down to the ground, or to a building if asked
    this.v.set((px / this.w) * 2 - 1, 1 - (py / this.hh) * 2, 0.5).unproject(this.cam); const seen = new Map(); const o = this.cam.position, d = this.v.sub(o).normalize(), n = this.n; if (d.y > -0.02) return null;
    let t = (3 - o.y) / d.y; for (let k = 0; k < 900; k++, t += 0.035) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, i = floor(x + n / 2), j = floor(z + n / 2), inn = i >= 0 && j >= 0 && i < n && j < n;
      if (solid && inn) { const b = this.town.on[j * n + i]; if (b && y < this.tileY(b.y * n + b.x) + this.tall(b) * 1.05) { if (!seen.has(b)) seen.set(b, this.struck(b, o, d)); if (seen.get(b)) return { x: i, y: j, b, wx: x, wz: z }; } if (!b && this.town.feat(i, j) === 1 && !this.town.road[j * n + i] && y < this.tileY(j * n + i) + 0.55 && hypot(x - this.wx(i), z - this.wx(j)) < 0.34) return { x: i, y: j, wx: x, wz: z }; }
      if (y <= max(0, inn ? this.height(x, z) : 0)) return { x: i, y: j, wx: x, wz: z, inside: inn }; } return null; }
  screen(x, y, z) { this.v.set(x, y, z).project(this.cam); return [(this.v.x * 0.5 + 0.5) * this.w, (0.5 - this.v.y * 0.5) * this.hh]; }

  // ---- small pictures of buildings for the menus ---------------------------------------------------
  thumbs(list, size = 132) {
    const r = this.r, sc = new T.Scene(), cam = new T.PerspectiveCamera(20, 1, 0.1, 50), sun = new T.DirectionalLight('#fff0d8', 2.3), out = {}, rt = new T.WebGLRenderTarget(size, size, { samples: 4, colorSpace: T.SRGBColorSpace }); sun.position.set(-3, 5, 4); sc.add(sun, new T.HemisphereLight('#f4fbff', '#d8c8a0', 1.0));
    const px = new Uint8Array(size * size * 4), cv = document.createElement('canvas'); cv.width = cv.height = size; const x = cv.getContext('2d'), night = U.night.value; U.night.value = 0; const tone = r.toneMapping; const cl = U.cloud.value; U.cloud.value = 0;
    for (const [id, k, v] of list) { const g = this.geometry(k, v || 0), b = new Batch(g, this.mat, sc, false); b.begin(); b.add(0, 0, 0, 0.0, 1, 1, WALLS[0], ROOFS[0], 0.3, 1); if (k === 'wind') { const q = new Batch(this.geometry('blades'), this.mat, sc, false); q.begin(); q.add(0, 1.385, 0.13, 0.2, 1, 1, null, null, 0, 1, 0, 0, 0, 0.3); q.end(); b.also = q; } if (k === 'wonder_Big Wheel') { const q = new Batch(this.geometry('wheel'), this.mat, sc, false); q.begin(); q.add(0, 1.55, 0); q.end(); b.also = q; } b.end();
      g.computeBoundingBox(); const bb = g.boundingBox.clone(); bb.min.y = 0; if (k === 'wind') bb.max.y = 1.95; const c = bb.getCenter(new T.Vector3()), s = bb.getSize(new T.Vector3()), rad = max(s.y * 0.56, hypot(s.x, s.z) * 0.44, 0.34); cam.position.set(c.x - rad * 2.4, c.y + rad * 3.0, c.z + rad * 5.2); cam.lookAt(c.x, c.y, c.z); cam.updateMatrixWorld();
      r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); const sb = sc.background; r.render(sc, cam); r.readRenderTargetPixels(rt, 0, 0, size, size, px); const im = x.createImageData(size, size); for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const a = ((size - 1 - j) * size + i) * 4, e = (j * size + i) * 4; for (let q = 0; q < 3; q++) { const l = px[a + q] / 255; im.data[e + q] = l <= 0.0031308 ? l * 12.92 * 255 : (1.055 * l ** (1 / 2.4) - 0.055) * 255; } im.data[e + 3] = px[a + 3]; } x.putImageData(im, 0, 0); out[id] = cv.toDataURL('image/png'); b.also?.drop(); b.drop(); }
    r.setRenderTarget(null); rt.dispose(); U.night.value = night; U.cloud.value = cl; r.toneMapping = tone; return out;
  }
}
