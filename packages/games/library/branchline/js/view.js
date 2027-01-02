// Draws the region: land, water, towns, works, rails and everything that runs on them. It reads the
// Sim and never changes it. A tile is one unit, x to the east, z to the south, y up.
import * as T from './three.module.min.js';
import { N, CARGO } from './data.js';
import { PAD, FINE, W, LEVEL, fbm, hash, clamp, step } from './land.js';
import { Way, DX, DY, LEN, key, opp, kindAt } from './rail.js';
import { MAIN, CAR, LOCO, YEAR } from './sim.js';
import { Traffic } from './cars.js';
import { Geo, ENGINE, SMOKE, WAGONS, LOADS, LOADY, HOUSES, WORKS, TREES, SAPLINGS, stationModel, signalModel, armModel, wheelModel, pumpModel } from './models.js';

const { min, max, floor, hypot, PI, sin, cos, abs, atan2, exp, sqrt, round } = Math;
export const HUES = ['#c8402f', '#22577a', '#d98e1f', '#2f7d5b', '#7a3e6d', '#1f8a94', '#8c4a2f', '#4a5a9c', '#a8324e', '#5f7a2c'];
const RAIL = .055, PLAT = [MAIN, -MAIN, .64, -.64], SLIM = .62, slim = (h) => lerp(SLIM, 1, h / MAIN), ease = (t) => t * t * (3 - 2 * t); // SLIM: how wide the bed of a single track is, beside a double one
const LOOK = {
  vale: { g: ['#a9bd68', '#8fae58', '#6d9a50'], dry: '#cfc274', rock: '#b3a48d', top: '#9c8f7e', sand: '#e6d3a1', deep: '#1f6f80', shallow: '#5fb0a4', fir: ['#2f6650', '#3b7453'], oak: ['#5d8f42', '#749f45', '#87a84b'], mix: .35, haze: '#f3e2bd', sky: '#dfeadf', shade: '#7f9bb0', sun: '#fff0cf', fields: ['#dcc15c', '#b7c565', '#8fb257', '#c99f4c', '#a98a5b'], houses: 'plain', fall: .55 },
  coast: { g: ['#b7c57c', '#9dba6a', '#7ba463'], dry: '#dccb8a', rock: '#c9b99c', top: '#b6a78f', sand: '#f0deae', deep: '#1b6b8c', shallow: '#66bdb9', fir: ['#35705b', '#417d5f'], oak: ['#6a9a4f', '#82a953', '#93b25b'], mix: .25, haze: '#f6e6c6', sky: '#dcebee', shade: '#7fa2b8', sun: '#fff1d2', fields: ['#e2cb6d', '#c0ca72', '#98b964', '#d1ab5b', '#b49a69'], houses: 'plain', fall: .4 },
  autumn: { g: ['#c2ab58', '#ad9f50', '#84884a'], dry: '#d9b65a', rock: '#a3907f', top: '#8f8077', sand: '#dcc18f', deep: '#24586b', shallow: '#5f9a93', fir: ['#3b5f4a', '#4a6b48'], oak: ['#d0782f', '#dd9a35', '#b9552d', '#e0b040'], mix: .45, haze: '#f5d9ae', sky: '#eddcc4', shade: '#8a90a6', sun: '#ffe2b4', fields: ['#d8b24e', '#b79b4d', '#98944a', '#c58a43', '#8f6f4b'], houses: 'plain', fall: 0 },
  mesa: { g: ['#e2b577', '#d9a467', '#c98f58'], dry: '#ecc78b', rock: '#c0623a', top: '#a84e30', sand: '#f0d09a', deep: '#2c7c86', shallow: '#6fb7a2', fir: ['#6f8752', '#7f9157'], oak: ['#8b9a56', '#9aa35c'], mix: .5, haze: '#fbdcb0', sky: '#f4e3c8', shade: '#a98aa0', sun: '#ffe6bd', fields: ['#d9b96a', '#b9a65c', '#a3a25a', '#cf9a55', '#b98556'], houses: 'dry', fall: 0, strata: 1 },
  snow: { g: ['#eef0ea', '#e2e9e9', '#d3dfe3'], dry: '#f4f1e4', rock: '#8d95a0', top: '#f6f6f1', sand: '#d5d9d2', deep: '#1d4f6e', shallow: '#4f93a6', fir: ['#2c5650', '#3a6459'], oak: ['#7f9a94', '#91a59c'], mix: .92, haze: '#e9e6df', sky: '#dfe8ee', shade: '#7f9cc0', sun: '#fff0d8', fields: ['#e9e6d6', '#dfe5df', '#d5dfdc', '#e6dcc6', '#d8d6ca'], houses: 'nord', fall: 0, snow: 1 },
  lakes: { g: ['#a3bf6e', '#83ae5f', '#5f9659'], dry: '#c9c57a', rock: '#a59f92', top: '#91908a', sand: '#dfd2a4', deep: '#1c5f86', shallow: '#58aab4', fir: ['#2a6155', '#36705a'], oak: ['#588f4c', '#6f9f4e', '#85aa52'], mix: .55, haze: '#eee5cb', sky: '#d9e8ec', shade: '#7c9bb5', sun: '#fff1d3', fields: ['#dcc667', '#b5c66c', '#8cb35d', '#cba653', '#a58f62'], houses: 'plain', fall: .6 },
};
const col = (c) => new T.Color(c), lerp = (a, b, t) => a + (b - a) * t;

// Loose triangles sorted into squares of the map, so that those out of sight are not drawn.
function parts(g, size = 15) {
  const p = g.attributes.position.array, C = new Map(), at = g.attributes; for (let i = 0; i < p.length; i += 9) { const k = floor((p[i] + PAD) / size) * 99 + floor((p[i + 2] + PAD) / size); (C.get(k) || C.set(k, []).get(k)).push(i / 9); }
  return [...C.values()].map((list) => { const q = new T.BufferGeometry(); for (const k in at) { const { array: a, itemSize: n } = at[k], m = n * 3, b = new Float32Array(list.length * m); list.forEach((t, i) => b.set(a.subarray(t * m, t * m + m), i * m)); q.setAttribute(k, new T.BufferAttribute(b, n)); } q.computeBoundingSphere(); return q; });
}

// Shared by every material: haze that thickens away from the middle of the view, and the year.
const GRAIN = Pace.noise(T), air = { ...(GRAIN && { uVn: GRAIN }), uHaze: { value: col('#fff') }, uMid: { value: new T.Vector3() }, uFar: { value: 40 }, uTime: { value: 0 }, uFall: { value: 0 }, uCold: { value: 0 }, uShade: { value: col('#88a') } };
const PARS = 'uniform vec3 uHaze, uMid, uShade; uniform float uFar, uTime, uFall, uCold; varying vec3 vW;\nfloat h21(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }\n' + (GRAIN ? GRAIN.glsl : 'float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.), f.x), f.y); }');
function mat({ pars = '', vpars = '', vmain = '', vcolor = '', body = '', after = '', key: k = '', u = {}, ...o } = {}) {
  const m = new T.MeshLambertMaterial({ vertexColors: true, ...o });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, air, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${PARS}\n${vpars}`).replace('#include <color_vertex>', vcolor || '#include <color_vertex>').replace('#include <begin_vertex>', `#include <begin_vertex>\n${vmain}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 w4 = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nw4 = instanceMatrix * w4;\n#endif\nvW = (modelMatrix * w4).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}\n${pars}`).replace('#include <color_fragment>', `#include <color_fragment>\n${body}`)
      .replace('#include <opaque_fragment>', `${after}\n{ float d = length(vW.xz - uMid.xz); float f = smoothstep(uFar * .55, uFar * 1.9, d); outgoingLight = mix(vec3(dot(outgoingLight, vec3(.3, .59, .11))), outgoingLight, 1.22); outgoingLight = mix(outgoingLight, uHaze, f * .97); }\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => k + body.length + after.length; return m;
}
// Instanced things: white parts take the instance's colour, or only `slot` parts on trains.
const SLOT = { vpars: 'attribute float slot;', vcolor: 'vColor = color;\n#ifdef USE_INSTANCING_COLOR\nif (slot > .5) vColor *= instanceColor;\n#endif' };

const M = new T.Matrix4(), Q = new T.Quaternion(), P3 = new T.Vector3(), S3 = new T.Vector3(1, 1, 1), E3 = new T.Euler(0, 0, 0, 'YZX'), CC = new T.Color();

export class View {
  constructor(canvas) {
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); Pace.three(T); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.NoToneMapping;
    this.cam = new T.PerspectiveCamera(30, 1, .5, 220); this.scene = new T.Scene(); this.at = { x: 30, y: 30, d: 24, yaw: -.42, h: 0 }; this.to = { ...this.at }; this.o = { a: {}, b: {} };
    this.hemi = new T.HemisphereLight('#fff', '#888', 1.5); this.sun = new T.DirectionalLight('#fff', 2.4); this.sun.castShadow = true; this.sun.shadow.mapSize.setScalar(Pace.map(2048)); this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .02; this.scene.add(this.hemi, this.sun, this.sun.target);
    this.solid = mat({ key: 'solid' }); this.painted = mat({ ...SLOT, key: 'painted' }); this.models = new Map(); this.fx = []; this.cull = 0;
  }
  resize(w, h) { this.r.setPixelRatio(Pace.dpr(2)); this.r.setSize(w, h, false); this.w = w; this.h = h; this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }

  // ---- a region
  show(sim) {
    if (this.world) { this.scene.remove(this.world); this.world.traverse((o) => { if (o.geometry && !o.geometry.keep) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); } this.world = new T.Group(); this.scene.add(this.world);
    this.sim = sim; const L = this.look = LOOK[sim.region.look]; air.uHaze.value.set(L.haze); air.uShade.value.set(L.shade); this.scene.background = col(L.haze); this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.shade).lerp(col('#c9a98a'), .45); this.hemi.intensity = L.snow ? 1.5 : 1.35; this.sun.color.set(L.sun); this.sun.intensity = L.snow ? 1.9 : 2.5;
    this.hv = new Float32Array(sim.land.h); this.makeGround(); this.makeWater(); this.makeTrees(); this.makeTrains(); this.makeWorks(); this.smoke = this.makeSmoke(); this.track = null; this.ghost = null; this.glowing = null; this.build = this.hints = null; this.rubbed = null; this.standing = null; this.traffic = null; this.refresh(); this.traffic = new Traffic(this);
    this.at.x = this.to.x = N / 2; this.at.y = this.to.y = N / 2;
  }
  // Everything that depends on what has been built.
  refresh() { this.level(); this.paint(); this.layTrack(); this.makeTowns(); this.placeTrees(); for (const w of this.works || []) w.m.position.y = this.y(w.p.x, w.p.y); }
  relaid() { this.level(); this.paint(); this.layTrack(); this.makeTowns(); this.placeTrees(); for (const w of this.works || []) w.m.position.y = this.y(w.p.x, w.p.y); this.traffic.changed(); if (this.build) this.building(this.build.tool); }
  grown() { this.paint(); this.makeTowns(); this.placeTrees(); this.traffic.changed(); }

  // The land as it is now, with cuttings and banks where the rails run.
  level() {
    const { land, rail } = this.sim, h = land.h, hv = this.hv, tw = new Float32Array(W * W), tz = new Float32Array(W * W); hv.set(h);
    const near = (cx, cy, R, f) => { const i0 = max(0, floor((cx - R + PAD) * FINE)), i1 = min(W - 1, (cx + R + PAD) * FINE + 1), j0 = max(0, floor((cy - R + PAD) * FINE)), j1 = min(W - 1, (cy + R + PAD) * FINE + 1); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(i / FINE - PAD - cx, j / FINE - PAD - cy, j * W + i); };
    const put = (o, w, z) => { if (w > tw[o] + .001) { tw[o] = w; tz[o] = z; } else if (w > tw[o] - .001) tz[o] = min(tz[o], z); };
    for (const n of rail.nodes.values()) {
      if (n.st) { if (n.x === n.st.x && n.y === n.st.y) { const A = n.st.h + .45, B = n.st.size ? 1.45 : .45, a = n.st.o ? B : A, b = n.st.o ? A : B; near(n.x, n.y, 4, (x, y, o) => put(o, 1 - step(.1, 1.3, hypot(max(0, abs(x) - a), max(0, abs(y) - b))), n.z - .12)); } continue; }
      if (n.kind !== 'g') continue; const walls = [];
      for (let d = 0; d < 8; d++) if (n.out[d] && this.next(n, d)?.kind === 't') walls.push(d);
      for (let d = 0; d < 8; d++) { if (!n.out[d]) continue; const q = this.next(n, d); if (!q) continue; const l = LEN[d] / 2, ux = DX[d] / LEN[d], uy = DY[d] / LEN[d], e = this.edge(n, d, q); near(n.x, n.y, 2, (x, y, o) => { for (const w of walls) if ((x * DX[w] + y * DY[w]) / LEN[w] > LEN[w] / 2 - .02) return; const t = clamp(x * ux + y * uy, 0, l), r = hypot(x - ux * t, y - uy * t); if (r < 1.4) put(o, 1 - step(.52, 1.35, r), lerp(n.z, e, t / l) - .12); }); }
    }
    for (let o = 0; o < W * W; o++) if (tw[o]) hv[o] = h[o] < 0 && tw[o] < .5 ? h[o] : lerp(h[o], tz[o], tw[o]);
    for (let k = 0; k < 4; k++) for (let j = 1; j < W - 1; j++) for (let i = 1; i < W - 1; i++) { const o = j * W + i, w = tw[o]; if (w > .02 && w < .8 && h[o] > 0) hv[o] = min(hv[o], lerp(hv[o], (hv[o - 1] + hv[o + 1] + hv[o - W] + hv[o + W]) / 4, .8)); } // no crags left between two cuttings
    // the hill stands over the mouth of a tunnel
    for (const n of rail.nodes.values()) if (n.kind === 'g' || n.kind === 'b') for (let d = 0; d < 8; d++) { if (!n.out[d] || this.next(n, d)?.kind !== 't') continue; const ux = DX[d] / LEN[d], uy = DY[d] / LEN[d], q = LEN[d] / 2, e = this.edge(n, d, this.next(n, d)), B = this.arm(n, d) ? .86 : .62; near(n.x, n.y, 3.2, (x, y, o) => { const u = x * ux + y * uy - q, v = abs(x * uy - y * ux); if (u < -.42) return; if (u < .1 ? v < B : u < .36 && v < .5) { hv[o] = min(n.z, e) - .2; return; } if (tw[o] > .9 && u < -.1) return; const f = (1 - step(1.05, 2.3, v)) * (1 - step(.9, 2.6, u)) * step(-.35, .2, u); if (f > 0) hv[o] = max(hv[o], lerp(hv[o], e + 3.7, f)); }); }
    const p = this.ground.geometry.attributes.position, nn = this.ground.geometry.attributes.normal; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const o = j * W + i; p.array[o * 3 + 1] = hv[o] * LEVEL; const a = hv[j * W + max(0, i - 1)], b = hv[j * W + min(W - 1, i + 1)], c = hv[max(0, j - 1) * W + i], d = hv[min(W - 1, j + 1) * W + i], x = (a - b) * LEVEL, z = (c - d) * LEVEL, y = 2 / FINE, l = sqrt(x * x + y * y + z * z); nn.array[o * 3] = x / l; nn.array[o * 3 + 1] = y / l; nn.array[o * 3 + 2] = z / l; }
    p.needsUpdate = nn.needsUpdate = true; for (const { geometry: { boundingSphere: s }, at: [a, b] } of this.fields) { let l = 1e9, h = -1e9; for (let j = b; j <= min(W - 1, b + 28); j++) for (let i = a; i <= min(W - 1, a + 28); i++) { const y = hv[j * W + i]; if (y < l) l = y; if (y > h) h = y; } s.center.set((a + 14) / FINE - PAD, (l + h) / 2 * LEVEL, (b + 14) / FINE - PAD); s.radius = hypot(14 / FINE * Math.SQRT2, (h - l) / 2 * LEVEL); }
  }
  next(n, d) { return this.sim.rail.next(n, d); }
  levels(x, y) { const a = clamp((x + PAD) * FINE, 0, W - 1.001), b = clamp((y + PAD) * FINE, 0, W - 1.001), i = floor(a), j = floor(b), f = a - i, g = b - j, h = this.hv, o = j * W + i; return (h[o] * (1 - f) + h[o + 1] * f) * (1 - g) + (h[o + W] * (1 - f) + h[o + W + 1] * f) * g; }
  y(x, y) { return this.levels(x, y) * LEVEL; }

  makeGround() {
    const L = this.look, g = new T.BufferGeometry(), pos = new Float32Array(W * W * 3), idx = new Uint32Array((W - 1) * (W - 1) * 6); let k = 0;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const o = (j * W + i) * 3; pos[o] = i / FINE - PAD; pos[o + 2] = j / FINE - PAD; if (i < W - 1 && j < W - 1) { const a = j * W + i; if ((i + j) & 1) { idx.set([a, a + W, a + 1, a + 1, a + W, a + W + 1], k); } else idx.set([a, a + W, a + W + 1, a, a + W + 1, a + 1], k); k += 6; } }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(W * W * 3), 3)); g.setIndex(new T.BufferAttribute(idx, 1)); g.boundingSphere = new T.Sphere(new T.Vector3(N / 2, 0, N / 2), 200);
    this.Q = 5; const w = this.pw = (N + PAD * 2) * this.Q; this.plot = new Uint8Array(w * w * 4); this.plotTex = new T.DataTexture(this.plot, w, w); this.plotTex.magFilter = this.plotTex.minFilter = T.LinearFilter;
    const c = (x) => ({ value: col(x) }), v = (a) => ({ value: a.map(col) });
    const m = mat({ vertexColors: false, key: 'ground' + (L.strata || 0) + (L.snow || 0), u: { uPlot: { value: this.plotTex }, uG: v(L.g), uDry: c(L.dry), uRock: c(L.rock), uTop: c(L.top), uSand: c(L.sand), uF: v(L.fields) },
      pars: `uniform sampler2D uPlot; uniform vec3 uG[3], uF[5], uDry, uRock, uTop, uSand;
        vec3 field(vec2 p, out float edge){ float k = floor(vn(p * .07 + 3.) * 3.); float a = .35 + k * .8; vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * (p + (vn(p * .3) - .5) * .5); float row = floor(q.y / 1.7); q.x += h21(vec2(row, k)) * 9.; vec2 s = vec2(2.1, 1.7), c = floor(q / s), f = (q / s - c) * s; float h = h21(c + k * 17.); vec2 e = min(f, s - f); edge = min(e.x, e.y);
          int i = int(h * 4.99); vec3 o = i == 0 ? uF[0] : i == 1 ? uF[1] : i == 2 ? uF[2] : i == 3 ? uF[3] : uF[4]; float w = fwidth(f.y) * 9.; float line = sin((h > .5 ? f.y : f.x) * 55.); return o * (1. + line * .05 * clamp(1.5 - w, 0., 1.)); }`,
      body: `vec2 p = vW.xz; vec4 t = texture2D(uPlot, (p + ${PAD}.) / ${N + PAD * 2}.); float lv = vW.y / ${LEVEL}; vec3 up = inverseTransformDirection(normalize(vNormal), viewMatrix); float n = vn(p * .35) * .6 + vn(p * 1.3) * .4, fine = vn(p * 7.);
        float band = floor(lv * .8 + n * 1.3) ; vec3 c = mix(uG[1], uG[0], smoothstep(.35, .75, n)); c = mix(c, uG[2], smoothstep(.35, .8, vn(p * .16 + 9.)) * .42); c = mix(c, uDry, smoothstep(.55, .9, vn(p * .21 + 31.)) * .35); c *= 1. + (mod(band, 2.) - .5) * .035; c *= .95 + fine * .1;
        float e; vec3 f = field(p, e); float fm = smoothstep(.42, .5, t.g + (n - .5) * .2); c = mix(c, f, fm); c = mix(c, uG[2] * .8, fm * (1. - smoothstep(.05, .09, e)));
        c = mix(c, uG[2] * .78, t.a * .6);
        float steep = 1. - up.y; float rock = smoothstep(.075, .15, steep + (n - .5) * .05) ; float high = smoothstep(6.8, 7.6, lv + n * 2.4);
        ${L.strata ? 'vec3 rk = mix(uRock, uTop, step(.5, fract(lv * .55 + n * .25))); rk = mix(rk, uDry, step(.82, fract(lv * .31 + n * .2)) * .6);' : 'vec3 rk = mix(uRock, uTop, step(.5, vn(vec2(p.x + p.y, lv * 1.4) * vec2(.8, 1.) + n))); rk *= 1. - step(.8, fract(lv * .7 + n * 1.2)) * .1;'} c = mix(c, rk * (.92 + fine * .14), rock);
        ${L.snow ? 'c = mix(c, uG[0], high * (1. - rock * .8));' : L.strata ? '' : 'c = mix(c, uRock * 1.08, high * .55 * (1. - rock)); c = mix(c, vec3(.97, .96, .94), smoothstep(12.2, 12.6, lv + n * 2.4 + fine * .6) * (1. - rock * .85));'}
        c = mix(c, uSand, 1. - smoothstep(.28, .75, lv + (n - .5) * .5)); c = mix(c, uSand * .7, 1. - smoothstep(-.6, .1, lv));
        c = mix(c, uSand * vec3(.93, .9, .86), smoothstep(.3, .75, t.b + (n - .5) * .5) * .42);
        float rd = t.r * 1.6, aa = fwidth(rd) + .01; c = mix(c, c * .74, (1. - smoothstep(.155, .2 + aa, rd)) * .6); c = mix(c, uSand * (1. + fine * .07), (1. - smoothstep(.14 - aa, .14 + aa, rd)) * .97); c *= 1. - .07 * (1. - smoothstep(.0, .025 + aa, abs(rd - .06)));
        c = mix(c, vec3(.94, .95, .96), uCold * ${L.snow ? '0.' : '.5'} * smoothstep(.35, .6, n + lv * .03)); diffuseColor.rgb = c;` });
    this.ground = new T.Mesh(g, m); this.fields = []; // in squares that share their corners, so that those out of sight cost nothing
    for (let b = 0; b < W - 1; b += 28) for (let a = 0; a < W - 1; a += 28) { const ix = [], q = new T.BufferGeometry(); for (let j = b; j < min(W - 1, b + 28); j++) for (let i = a; i < min(W - 1, a + 28); i++) { const o = (j * (W - 1) + i) * 6; for (let e = 0; e < 6; e++) ix.push(idx[o + e]); } q.setAttribute('position', g.attributes.position); q.setAttribute('normal', g.attributes.normal); q.setIndex(new T.BufferAttribute(new Uint16Array(ix), 1)); q.boundingSphere = new T.Sphere(); const o = new T.Mesh(q, m); o.receiveShadow = true; o.at = [a, b]; this.fields.push(o); this.world.add(o); }
  }
  // Lanes, fields and town ground, as a picture laid over the land.
  paint() {
    const { sim, plot: d, pw: w, Q: q } = this, { land } = sim, px = (v) => (v + PAD) * q, far = new Float32Array(w * w).fill(1.6), town = new Float32Array(w * w);
    const seg = (ax, ay, bx, by) => { const R = 1.6, i0 = max(0, floor(px(min(ax, bx) - R))), i1 = min(w - 1, px(max(ax, bx) + R)), j0 = max(0, floor(px(min(ay, by) - R))), j1 = min(w - 1, px(max(ay, by) + R)), ux = bx - ax, uy = by - ay, l = ux * ux + uy * uy || 1; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = (i + .5) / q - PAD, y = (j + .5) / q - PAD, t = clamp(((x - ax) * ux + (y - ay) * uy) / l, 0, 1), e = hypot(ax + ux * t - x, ay + uy * t - y); if (e < far[j * w + i]) far[j * w + i] = e; } };
    // Through each tile a road runs from edge to edge, in a curve if it turns.
    const A = sim.roads.arms, tame = new Float32Array(w * w); for (const p of sim.places) for (const c of p.arms?.keys() || []) { const x = c % N, y = (c / N) | 0; for (let j = px(y - 1.7) | 0; j < px(y + 1.7); j++) for (let i = px(x - 1.7) | 0; i < px(x + 1.7); i++) { const e = 1 - step(1, 1.7, hypot((i + .5) / q - PAD - x, (j + .5) / q - PAD - y)); if (e > tame[j * w + i]) tame[j * w + i] = e; } }
    for (let c = 0; c < N * N; c++) {
      if (!A[c]) continue; const x = c % N, y = (c / N) | 0, on = []; for (let e = 0; e < 8; e++) if (A[c] >> e & 1) on.push(e); if (on.length === 1) { const e = on[0]; seg(x, y, x + DX[e] / 2, y + DY[e] / 2); continue; } const done = new Set();
      for (const a of on) for (const b of on) { const t = (b - a + 8) & 7; if (a >= b || t < 2 || t > 6) continue; done.add(a).add(b); if (t === 4) { seg(x + DX[a] / 2, y + DY[a] / 2, x + DX[b] / 2, y + DY[b] / 2); continue; } let u = x + DX[a] / 2, v = y + DY[a] / 2; for (let i = 1; i <= 5; i++) { const t = i / 5, k = 1 - t, X = x + DX[a] / 2 * k * k + DX[b] / 2 * t * t, Y = y + DY[a] / 2 * k * k + DY[b] / 2 * t * t; seg(u, v, X, Y); u = X; v = Y; } } for (const a of on) if (!done.has(a)) seg(x, y, x + DX[a] / 2, y + DY[a] / 2);
    }
    for (const p of sim.places) if (p.kind === 'town') for (const [x, y] of p.homes) for (let j = px(y - 1) | 0; j < px(y + 1); j++) for (let i = px(x - 1) | 0; i < px(x + 1); i++) { const e = 1 - step(.45, 1, hypot((i + .5) / q - PAD - x, (j + .5) / q - PAD - y)); town[j * w + i] = max(town[j * w + i], e); }
    for (const p of sim.places) if (p.kind !== 'town') for (let j = px(p.y - 2) | 0; j < px(p.y + 2); j++) for (let i = px(p.x - 2) | 0; i < px(p.x + 2); i++) { const x = (i + .5) / q - PAD - p.x, y = (j + .5) / q - PAD - p.y; town[j * w + i] = max(town[j * w + i], 1 - step(1.15, 1.85, (x ** 4 + y ** 4) ** .25)); }
    const farms = sim.places.filter((p) => p.kind === 'farm' || p.kind === 'town' || p.kind === 'mill'), woods = this.woods ||= new Map();
    if (!this.still || this.stillFor !== sim.land) { this.stillFor = sim.land; this.still = new Uint8Array(w * w * 2); woods.clear(); for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const x = (i + .5) / q - PAD, y = (j + .5) / q - PAD, e = land.at(x, y); let f = 0; for (const p of farms) f = max(f, (p.kind === 'farm' ? 1.25 : .85) - hypot(x - p.x, y - p.y) / (p.kind === 'farm' ? 11 : 15)); f = max(f, this.look.strata ? 0 : .62 - abs(.5 - fbm(x * .05, y * .05, 88)) * 3); f *= step(.9, 1.5, e) * (1 - step(4, 5.5, e)); const s = abs(land.at(x + .6, y) - land.at(x - .6, y)) + abs(land.at(x, y + .6) - land.at(x, y - .6)); f *= 1 - step(1, 1.9, s); const wood = this.wood(x, y); f *= 1 - step(.35, .6, wood); this.still[(j * w + i) * 2] = clamp(f, 0, 1) * 255; this.still[(j * w + i) * 2 + 1] = step(.4, .75, wood) * 255; } }
    for (let o = 0; o < w * w; o++) { d[o * 4] = far[o] / 1.6 * 255; d[o * 4 + 1] = this.still[o * 2] * (1 - max(town[o], tame[o])); d[o * 4 + 2] = town[o] * 255; d[o * 4 + 3] = this.still[o * 2 + 1]; } this.plotTex.needsUpdate = true;
  }
  wood(x, y) { let f = fbm(x * .1, y * .1, 71) * 1.5 - .32; for (const p of this.sim.land.places) { const d = hypot(x - p.x, y - p.y); if (p.kind === 'camp') f = max(f, 1.25 - d / 7); else if (p.kind === 'town' || p.kind === 'farm') f -= max(0, 1 - d / 9); } return this.look.strata ? f * .6 : f; }

  makeWater() {
    const land = this.sim.land, d = new Uint8Array(W * W * 4); for (let o = 0; o < W * W; o++) d[o * 4] = clamp((land.h[o] + 4) / 6, 0, 1) * 255; const tx = new T.DataTexture(d, W, W); tx.magFilter = tx.minFilter = T.LinearFilter; tx.needsUpdate = true; const L = this.look;
    const m = mat({ vertexColors: false, key: 'water', u: { uBed: { value: tx }, uDeep: { value: col(L.deep) }, uShallow: { value: col(L.shallow) }, uSand: { value: col(L.sand) } }, pars: 'uniform sampler2D uBed; uniform vec3 uDeep, uShallow, uSand;',
      body: `vec2 p = vW.xz; float bed = texture2D(uBed, (p + ${PAD}. + .25) / ${(N + PAD * 2 + .5).toFixed(1)}).r * 6. - 4.; float n = vn(p * 1.1 + uTime * .12) * .6 + vn(p * 2.7 - uTime * .17) * .4; float dp = clamp(-bed / 2.2 + (n - .5) * .16, 0., 1.);
        vec3 c = mix(uShallow, uDeep, smoothstep(.1, .85, dp)); c = mix(c, c * 1.06, step(.5, fract(dp * 4.))); float wave = sin(-bed * 9. + uTime * 1.1 + n * 4.); float foam = (1. - smoothstep(.0, .55, -bed)) * smoothstep(.55, .8, wave * .5 + .5); foam = max(foam, 1. - smoothstep(.03, .13 + n * .06, -bed)); c = mix(c, vec3(.98, .97, .92), foam * .8);
        vec2 g = p * vec2(1.3, 3.4) + vec2(uTime * .15, 0.); float gl = smoothstep(.8, .86, vn(g) * .55 + vn(g * 2.3 + 7.) * .45 + .04); c = mix(c, vec3(1., .98, .9), gl * .35 * smoothstep(.2, .5, dp)); diffuseColor.rgb = c;` });
    const g = new T.PlaneGeometry(N + PAD * 2, N + PAD * 2); g.rotateX(-PI / 2); g.translate(N / 2, -.012, N / 2); const w = new T.Mesh(g, m); w.receiveShadow = true; this.world.add(w);
  }

  // ---- trees: scattered once, and hidden where something else stands
  makeTrees() {
    const L = this.look, sim = this.sim, kinds = L.strata ? ['cactus', 'rock', 'oak'] : ['fir', 'oak', 'tall', 'rock'], C = this.chunks = new Map(), G = Object.fromEntries(kinds.map((k) => [k, this.model('tree-' + k, () => TREES[k]().build())])), sway = mat({ vpars: 'attribute float slot;', key: 'tree', vmain: 'float sw = sin(uTime * 1.3 + instanceMatrix[3].x * 1.7 + instanceMatrix[3].z) * .035 * position.y; transformed.x += sw;', body: '' });
    const B = PAD - 6; for (let y = -B; y < N + B; y += .62) for (let x = -B; x < N + B; x += .62) {
      const i = round(x * 2), j = round(y * 2), a = hash(i, j, 81), b = hash(i, j, 82), c = hash(i, j, 83), X = x + (a - .5) * .6, Y = y + (b - .5) * .6, e = sim.land.at(X, Y); if (e < .55) continue; const s = abs(sim.land.at(X + .4, Y) - sim.land.at(X - .4, Y)) + abs(sim.land.at(X, Y + .4) - sim.land.at(X, Y - .4)), w = this.wood(X, Y), out = X < -3 || Y < -3 || X > N + 3 || Y > N + 3;
      let p = w > .55 ? .78 : w > .38 ? .28 : .035; if (L.strata) p = w > .4 ? .14 : .045; if (out) p *= .55; if (s > 1.7 || e > 10) p *= .15; if (c > p) continue;
      let k = L.strata ? (a < .45 ? 'cactus' : a < .75 ? 'rock' : 'oak') : s > 1.9 && a < .5 ? 'rock' : a < L.mix + (e - 3) * .08 ? 'fir' : b < .25 ? 'tall' : 'oak'; if (!G[k]) k = 'oak';
      const ck = `${k}${floor((X + PAD) / 23)}.${floor((Y + PAD) / 23)}`, size = (k === 'rock' ? .7 + c * 9 : .78 + hash(i, j, 84) * .55) * (w > .55 ? 1 : .9), set = k === 'rock' ? [L.rock, L.top] : k === 'cactus' ? ['#6f8f55', '#809a5c'] : k === 'fir' ? L.fir : L.oak;
      (C.get(ck) || C.set(ck, { k, t: [] }).get(ck)).t.push({ x: X, y: Y, s: min(size, 1.5), r: b * 7, c: set[floor(hash(i, j, 85) * set.length)], v: hash(i, j, 86) });
    }
    const plain = Pace.weak ? Object.fromEntries(kinds.map((k) => [k, SAPLINGS[k] ? this.model('tree-' + k + '-', () => SAPLINGS[k]().build()) : G[k]])) : G;
    for (const c of C.values()) { c.g = [G[c.k], plain[c.k]]; const m = c.m = new T.InstancedMesh(G[c.k], sway, c.t.length); m.castShadow = true; m.receiveShadow = true; m.setColorAt(0, CC.set('#fff')); this.world.add(m); }
  }
  placeTrees() {
    const { block, at } = this.sim.rail, busy = (x, y) => { const X = round(x), Y = round(y); if (X < 0 || Y < 0 || X >= N || Y >= N) return false; if (block[Y * N + X]) return true; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = at.get((Y + j) * N + X + i); if (a && a.some((n) => n.kind !== 't') && hypot(X + i - x, Y + j - y) < .95) return true; } return false; };
    const { plot, pw, Q: q } = this, lane = (x, y) => plot[(floor((y + PAD) * q) * pw + floor((x + PAD) * q)) * 4] < 46;
    for (const c of this.chunks.values()) { let n = 0; for (const t of c.t) { if (busy(t.x, t.y) || lane(t.x, t.y)) continue; E3.set(0, t.r, 0); M.compose(P3.set(t.x, this.y(t.x, t.y) - .02, t.y), Q.setFromEuler(E3), S3.setScalar(t.s)); c.m.setMatrixAt(n, M); CC.set(t.c); CC.offsetHSL(0, 0, (t.v - .5) * .05); c.m.setColorAt(n, CC); n++; } c.m.count = n; c.m.instanceMatrix.needsUpdate = true; c.m.instanceColor.needsUpdate = true; if (n) c.m.computeBoundingSphere(); c.m.visible = n > 0; } S3.setScalar(1);
  }

  // ---- towns and works
  model(k, f) { let g = this.models.get(k); if (!g) { g = f(); g.keep = true; this.models.set(k, g); } return g; }
  makeTowns() {
    if (this.towns) { this.world.remove(this.towns); this.towns.traverse((o) => o.isInstancedMesh && o.dispose()); } this.towns = new T.Group(); this.world.add(this.towns); const put = new Map(), set = HOUSES[this.look.houses], land = this.sim.land;
    for (const p of this.sim.places) {
      if (p.kind !== 'town') continue; const big = p.pop, R = p.r;
      p.homes.forEach(([x, y], i) => {
        const near = 1 - hypot(x - p.x, y - p.y) / (R + 1), h = hash(x, y, 7), g = hash(x, y, 8); let c = near * sqrt(big / 700) + h * .5 > 1.5 ? 2 : near * sqrt(big / 500) + h * .6 > .78 ? 1 : 0, list = set[c], m = list[floor(g * (c === 2 ? (big > 3500 ? 4 : 3) : list.length))], k = `${this.look.houses}${c}.${list.indexOf(m)}`; if (i === 0 && big > 900) { m = HOUSES.hall; k = 'hall'; } else if (i === 2) { m = HOUSES.church; k = 'church'; }
        const c0 = y * N + x, arms = this.sim.roads.arms, by = [0, 4, 2, 6].filter((e) => arms[c0 + DX[e] + DY[e] * N]), f = by.length ? by[floor(g * by.length)] : 2, face = [PI / 2, 0, 0, 0, -PI / 2, 0, PI][f]; (put.get(k) || put.set(k, { m, t: [] }).get(k)).t.push([x, y, face, c === 2 ? 1 : .98 + h * .12]);
      });
    }
    for (const [k, { m, t }] of put) { const g = this.model('house-' + k, () => m.build()), i = new T.InstancedMesh(g, this.solid, t.length); t.forEach(([x, y, r, s], n) => { E3.set(0, r, 0); M.compose(P3.set(x, min(this.y(x, y), this.y(x - .3, y), this.y(x + .3, y), this.y(x, y + .3), this.y(x, y - .3)) - .01, y), Q.setFromEuler(E3), S3.setScalar(s)); i.setMatrixAt(n, M); }); S3.setScalar(1); i.castShadow = i.receiveShadow = true; i.computeBoundingSphere(); this.towns.add(i); } void land;
  }
  makeWorks() {
    this.works = []; this.stacks = []; for (const p of this.sim.places) { const f = WORKS[p.kind]; if (!f) continue; const w = this.models.get('w-' + p.kind) || { ...f() }; if (!w.geo) { w.geo = w.g.build(); w.geo.keep = true; this.models.set('w-' + p.kind, w); } const m = new T.Mesh(w.geo, this.solid); m.position.set(p.x, this.y(p.x, p.y), p.y); m.castShadow = m.receiveShadow = true; this.world.add(m); const o = { p, m, w, spin: [] };
      if (w.wheel) { const q = new T.Mesh(this.model('wheel', wheelModel), this.solid); q.position.set(...w.wheel); q.rotation.y = PI / 2; q.castShadow = true; m.add(q); o.spin.push([q, 'z', 1.7]); } for (const a of w.pumps || []) { const q = new T.Mesh(this.model('pump', pumpModel), this.solid); q.position.set(...a); q.castShadow = true; m.add(q); o.spin.push([q, 'nod', 1 + a[0] * .2]); } this.works.push(o); }
  }

  // ---- rails
  layTrack() {
    if (this.track) { this.world.remove(this.track); this.track.traverse((o) => o.geometry?.dispose()); } const G = this.track = new T.Group(); this.world.add(G); const { rail, stations } = this.sim, bed = new Strip(), iron = new Geo(), work = new Geo(), soil = new Geo(), ways = new Map();
    for (const n of rail.nodes.values()) {
      const arms = [], set = new Set(); for (let d = 0; d < 8; d++) if (n.out[d]) arms.push(d); const lone = new Set(arms); for (const a of arms) for (const b of arms) { if (a >= b) continue; const t = (b - a + 8) & 7; if (t > 2 && t < 6) { set.add(a * 8 + b); lone.delete(a); lone.delete(b); } } if (n.st) { const d = n.st.o ? 2 : 0; set.add(d * 8 + d + 4); lone.delete(d); lone.delete(d + 4); }
      if (set.size || lone.size) ways.set(n, [set, lone]);
    }
    // Round a junction on a slope one track climbs away from another, whose ballast must not bury it.
    const near = new Map(), cell = (x, z) => round(z) * N + round(x), low = (c) => { for (const p of c) near.get(cell(p.x, p.z))?.push(p); };
    for (const n of ways.keys()) if (n.st || this.meets(n)) for (let d = 0; d < 8; d++) { const q = this.next(n, d); if (q && q.z !== n.z) for (const e of [n, q]) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const k = cell(e.x + i, e.y + j); if (!near.has(k)) near.set(k, []); } }
    for (const [n, [set, lone]] of ways) {
      if (n.st && !n.end) continue; // drawn with the station
      const meet = this.meets(n), count = (a) => [...set].filter((q) => q >> 3 === a || (q & 7) === a).length;
      for (const q of set) {
        let a = q >> 3, b = q & 7; if (n.st ? b === opp(n.face) : count(b) > count(a)) [a, b] = [b, a]; if (n.st && (a !== opp(n.face) || !n.out[b])) continue; const c = this.curve(n, a, b), ha = this.arm(n, a), hb = this.arm(n, b), one = !ha && !hb; if (n.kind !== 't') low(c);
        if (n.kind !== 't') { if (n.st?.size) this.throat(bed, iron, n, c, hb); else if (n.st) { this.pad(bed, c, 'g', () => SLIM); this.single(bed, iron, c, 0); } else if (meet || ha !== hb || near.has(cell(n.x, n.y))) { this.pad(bed, c, n.kind, (t) => slim(lerp(ha, hb, ease(t)))); for (const m of one ? [0] : [1, -1]) this.single(bed, iron, c, (t) => m * lerp(ha, hb, ease(t))); } else this.strip(bed, iron, c, n.kind, one); }
        if (n.kind === 'b' && !n.st) this.bridge(work, n, c.map((p) => { const k = slim(lerp(ha, hb, ease(p.t))); return { ...p, nx: p.nx * k, nz: p.nz * k }; }));
      }
      for (const a of lone) { const c = this.curve(n, a, opp(a)).slice(0, 6), one = !this.arm(n, a), k = one ? SLIM : 1; if (n.kind !== 't') { low(c); this.strip(bed, iron, c, n.kind, one); this.buffer(work, c[5], c[4], one); } if (n.kind === 'b' && !n.st) this.bridge(work, n, c.map((p) => ({ ...p, nx: p.nx * k, nz: p.nz * k }))); }
      if (n.kind !== 't' && !n.st) for (let d = 0; d < 8; d++) if (n.out[d]) { const q = this.next(n, d); if (q?.kind === 't') this.portal(work, soil, n, d, this.edge(n, d, q), this.arm(n, d) ? 1 : .7); }
    }
    for (const q of this.sim.roads.cross) this.crossing(work, q); for (const s of stations) this.throats(bed, iron, work, s); this.laid = (this.laid || 0) + 1; this.signals();
    const add = (whole, m, cast = true) => { for (const g of parts(whole)) { const o = new T.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; G.add(o); } }; this.bedMat ||= mat({ key: 'bed', side: T.DoubleSide, vpars: 'attribute vec3 uvk; varying vec3 vU;', vmain: 'vU = uvk;', pars: 'varying vec3 vU;', body: 'float a = vU.z > .5 ? abs(vU.x) : abs(abs(vU.x) - .17); float s = (1. - smoothstep(.082, .088, a)) * step(fract(vU.y / .088), .5); if (vU.z > 1.5 && s < .5) discard; float g = h21(floor(vW.xz * 38.)) * .16 + .9; diffuseColor.rgb = mix(diffuseColor.rgb * g, vec3(.17, .12, .1), s);' });
    if (near.size) bed.dip(near, cell, (x, z) => this.y(x, z) + .03);
    if (bed.p.length) { add(bed.build(), this.bedMat, false); add(iron.build(), this.solid, false); if (work.p.length) add(work.build(), this.solid); if (soil.p.length) add(soil.build(), this.ground.material, false); }
    for (const s of stations) { const g = this.model(`station${s.size}${this.sim.region.look}`, () => stationModel(s.size, this.sim.region.look)), m = new T.Mesh(g, this.solid); m.position.set(s.x, s.z * LEVEL + .01, s.y); if (s.o) m.rotation.y = s.p.x < s.x ? PI / 2 : -PI / 2; else if (s.p.y > s.y) m.rotation.y = PI; m.castShadow = m.receiveShadow = true; G.add(m); }
  }
  // Where a road goes over the rails: boards between them, and the road brought up to meet them.
  crossing(g, q) {
    const { n, e, d } = q, l = LEN[e], ux = DX[e] / l, uz = DY[e] / l, tx = DX[d] / LEN[d], tz = DY[d] / LEN[d], sin4 = abs(ux * tz - uz * tx), lean = (ux * tx + uz * tz) / (ux * tz - uz * tx), two = n.two[d], k = (two ? .3 : .13) / sin4, out = (two ? .5 : .33) / sin4, w = .15, top = n.z * LEVEL + RAIL - .004, sand = '#' + col(this.look.sand).multiplyScalar(.98).getHexString(), far = min(out, l / 2);
    const at = (u, v, y) => { const U = u + v * lean, x = n.x + ux * U - uz * v, z = n.y + uz * U + ux * v; return [x, y ?? max(top - .05, this.y(x, z) + .006), z]; }, face = (a, b, ya, yb, c, W = w) => g.quad(at(a, W, ya), at(b, W, yb), at(b, -W, yb), at(a, -W, ya), c);
    face(-k, k, top, top, '#8d6a4c'); const m = max(4, round(k * 2 / .075)); for (let i = 1; i < m; i++) { const u = -k + 2 * k * i / m; face(u - .004, u + .004, top + .001, top + .001, '#5f4534'); } for (const s of [1, -1]) { if (s > 0) { face(k, far, top, undefined, sand, w * 1.02); } else face(-far, -k, undefined, top, sand, w * 1.02); for (const v of [w, -w]) { const A = at(s * k, v, top), B = at(s * far, v), D = [A[0], A[1] - .06, A[2]]; g.tri(A, B, D, sand).tri(B, A, D, sand); } }
    for (const v of [w, -w]) { const A = at(-k, v, top), B = at(k, v, top), C2 = [B[0], top - .05, B[2]], D = [A[0], top - .05, A[2]]; g.quad(A, B, C2, D, '#6f5340').quad(D, C2, B, A, '#6f5340'); }
  }
  // The middle of the track through a tile, from one arm to another: points with a normal.
  curve(n, a, b, k = 8) {
    const z0 = this.edge(n, a), z2 = this.edge(n, b), x0 = n.x + DX[a] / 2, y0 = n.y + DY[a] / 2, x2 = n.x + DX[b] / 2, y2 = n.y + DY[b] / 2, out = []; let v = 0, px = x0, py = y0; const meet = this.meets(n);
    for (let i = 0; i <= k; i++) { const t = i / k, u = 1 - t, x = u * u * x0 + 2 * u * t * n.x + t * t * x2, y = u * u * y0 + 2 * u * t * n.y + t * t * y2, z = meet ? n.z + (z0 - n.z) * max(0, 1 - 2 * t) ** 2 + (z2 - n.z) * max(0, 2 * t - 1) ** 2 : u * u * z0 + 2 * u * t * n.z + t * t * z2, dx = u * (n.x - x0) + t * (x2 - n.x), dy = u * (n.y - y0) + t * (y2 - n.y), l = hypot(dx, dy); v += hypot(x - px, y - py); px = x; py = y; out.push({ x, y: z * LEVEL, z: y, nx: dy / l, nz: -dx / l, v, t }); }
    return out;
  }
  // The stop where track ends for now.
  buffer(g, e, b, one) { const ux = e.x - b.x, uz = e.z - b.z, l = hypot(ux, uz) || 1; g.at(e.x, e.y + .03, e.z, atan2(-uz / l, ux / l)); for (const o of one ? [0] : [MAIN, -MAIN]) { g.box(0, 0, o, .07, .12, .17, '#5a4a42').box(-.045, .065, o, .03, .05, .2, '#c8402f'); } g.up(); }
  strip(bed, iron, c, kind, one) {
    const deck = kind === 'b', k = one ? SLIM : 1, w = (deck ? .4 : .34) * k; bed.run(c, deck ? [[-w, .035], [w, .035]] : [[-.47 * k, -.05], [-w, .032], [w, .032], [.47 * k, -.05]], deck ? '#a59a88' : '#b5a78e', 0, one ? 1 : 0);
    for (const o of one ? [0] : [MAIN, -MAIN]) this.rails(iron, c, o);
  }
  rails(iron, c, off) { const h0 = .034, h1 = RAIL; for (const s of [-.045, .045]) for (let i = 1; i < c.length; i++) { const p = c[i - 1], q = c[i], P = (e, k, y) => { const o = (typeof off === 'function' ? off(e.t) : off) + s + k; return [e.x + e.nx * o, e.y + y, e.z + e.nz * o]; }, t = .007; iron.quad(P(p, t, h1), P(p, -t, h1), P(q, -t, h1), P(q, t, h1), '#d8d2c6'); iron.quad(P(p, -t, h0), P(q, -t, h0), P(q, -t, h1), P(p, -t, h1), '#6b5548'); iron.quad(P(q, t, h0), P(p, t, h0), P(p, t, h1), P(q, t, h1), '#6b5548'); } }
  // Where tracks meet: one level bed for all of them, then each track by itself on its own sleepers.
  pad(bed, c, kind, wide) { const deck = kind === 'b', w = deck ? .4 : .34; bed.run(c, deck ? [[-w, .035], [0, .035], [w, .035]] : [[-.47, -.05], [-w, .032], [-.17, .032], [0, .032], [.17, .032], [w, .032], [.47, -.05]], deck ? '#a59a88' : '#b5a78e', 0, 2, 0, wide); }
  single(bed, iron, c, off) { bed.run(c, [[-.1, .0345], [.1, .0345]], '#b5a78e', .002, 3, off); this.rails(iron, c, off); }
  // The end of a station, where its platforms come together and the line sets out.
  throat(bed, iron, n, c, h) { const s = n.st, to = .36 * slim(h), k = n.face === 0 || n.face === 2 ? 1 : -1, wide = s.size > 1 ? .8 : .36, w = (t) => lerp(wide, to, ease(t)); for (let i = 1; i < c.length; i++) { const a = c[i - 1], b = c[i], A = w(a.t), B = w(b.t); bed.face(a, b, A, B, .03, '#b5a78e', h ? .12 : lerp(.12, .07, a.t), h ? .12 : lerp(.12, .07, b.t)); } for (let i = 0; i < s.plat.length; i++) for (const m of h ? [h, -h] : [0]) this.single(bed, iron, c, (t) => lerp(PLAT[i] * k, m, ease(t))); }
  throats(bed, iron, work, s) {
    const d = s.o ? 2 : 0, dx = DX[d], dy = DY[d], nx = dy, nz = -dx, y = s.z * LEVEL, pt = (u, t) => ({ x: s.x + dx * u, z: s.y + dy * u, y, nx, nz, v: u + 9, t }), P = s.size ? PLAT.slice(0, s.plat.length) : [0], open = [1, -1].map((e) => { const n = this.sim.rail.nodes.get((((s.y + dy * e * s.h) * N + s.x + dx * e * s.h) << 4) | s.z); return !(n && (n.out[n.face] || n.n > 1)); }), end = (e, u) => e * (open[e > 0 ? 0 : 1] ? u + .12 : u);
    const U = s.size ? 1.5 : .5, far = (e) => end(e, open[e > 0 ? 0 : 1] ? 1.5 : U), flat = [pt(far(-1)), pt(far(1))], wide = s.size > 1 ? .8 : s.size ? .36 : .17; bed.run(flat, [[-wide - .12, -.05], [-wide - .02, .026], [wide + .02, .026], [wide + .12, -.05]], '#b5a78e', 0, 2);
    for (const o of P) { this.single(bed, iron, flat, o); for (const e of [1, -1]) if (open[e > 0 ? 0 : 1]) { const q = pt(end(e, 1.5)); work.at(q.x + nx * o, y + .03, q.z + nz * o, atan2(-dy * e, dx * e)); work.box(0, 0, 0, .07, .12, .17, '#5a4a42').box(-.045, .065, 0, .03, .05, .2, '#c8402f'); work.up(); } }
  }
  // ---- signals: posts beside the track, and arms that drop when the block beyond is clear
  signals() {
    const S = this.posts = []; if (this.masts) { this.world.remove(this.masts); this.masts.traverse((o) => o.isInstancedMesh && o.dispose()); } const list = [...this.sim.sig.values()].filter((q) => q.n.kind !== 't' && this.next(q.n, q.d)?.kind !== 't'), G = this.masts = new T.Group(); this.world.add(G); if (!list.length) return;
    const make = (k, f, m) => { const q = new T.InstancedMesh(this.model(k, f), m, list.length); q.frustumCulled = false; G.add(q); return q; }, post = make('sigpost', signalModel, this.solid), arm = make('sigarm', armModel, this.solid), lamp = make('siglamp', () => { const g = new T.IcosahedronGeometry(1, 1); return g; }, (this.lampMat ||= new T.MeshBasicMaterial())); post.castShadow = arm.castShadow = true; G.arm = arm; G.lamp = lamp;
    list.forEach((q, i) => { const { n, d } = q, l = LEN[d], ux = DX[d] / l, uz = DY[d] / l, z = this.edge(n, d) * LEVEL, off = q.start ? (n.st.size > 1 ? 1.03 : n.st.size ? .56 : .24) : n.kind === 'b' ? .37 : .4, back = q.start ? .04 : .1, x = n.x + ux * (l / 2 - back) + uz * off, Z = n.y + uz * (l / 2 - back) - ux * off, y = q.start ? n.z * LEVEL : z; const o = { q, i, x, y, z: Z, r: atan2(-uz, ux), side: 1, on: null, a: 0 }; E3.set(0, o.r, 0); o.k = this.sim.rail.roof(n, d) ? .62 : 1; M.compose(P3.set(x, y, Z), Q.setFromEuler(E3), S3.set(1, o.k, 1)); post.setMatrixAt(i, M); S3.setScalar(1); S.push(o); }); this.sigAt = 0; this.work(1, true);
  }
  work(dt, all) { // the arms, a few times a second, and smoothly while they move
    const S = this.posts; if (!S?.length) return; const { arm, lamp } = this.masts, look = all || (this.sigAt -= dt) < 0; if (look) this.sigAt = .2; const big = clamp(this.at.d / 15, .8, 2.3), grow = abs(big - (this.sigBig || 0)) > .04; if (grow) this.sigBig = big; let any = false;
    for (const o of S) { if (look) { const was = o.on; o.on = this.sim.stop4(o.q); if (was !== o.on || all) { lamp.setColorAt(o.i, CC.set(o.on ? '#ff3b25' : '#3ee07c')); lamp.instanceColor.needsUpdate = true; } } const to = o.on ? 0 : .95; if (all) o.a = to; else if (o.a === to && !grow) continue; o.a = abs(to - o.a) < .02 ? to : lerp(o.a, to, min(1, dt * 9)); any = true; E3.set(o.a, o.r, 0, 'YXZ'); M.compose(P3.set(o.x, o.y + .56 * o.k, o.z), Q.setFromEuler(E3), S3.setScalar(1)); arm.setMatrixAt(o.i, M); M.compose(P3.set(o.x, o.y + .5 * o.k + .04 * this.sigBig * o.k, o.z), Q.identity(), S3.setScalar(.042 * this.sigBig)); lamp.setMatrixAt(o.i, M); } E3.order = 'YZX'; S3.setScalar(1); if (any) arm.instanceMatrix.needsUpdate = lamp.instanceMatrix.needsUpdate = true;
  }
  bridge(g, n, c) {
    const look = this.sim.region.look, wet = this.sim.land.g[n.y * N + n.x] < .15, steel = wet ? look !== 'vale' || this.broad(n) : look === 'mesa', S = { stone: '#c9b898', edge: '#e0d2b3', dark: '#a39274' }, w = .4, at = (p, o, y) => [p.x + p.nx * o, y, p.z + p.nz * o], k = c.length - 1, free = (p) => !this.sim.rail.under(n, p.x, p.z), foot = (p) => min(this.levels(p.x, p.z), this.levels(p.x + p.nx * .3, p.z + p.nz * .3), this.levels(p.x - p.nx * .3, p.z - p.nz * .3)) * LEVEL - .12;
    if (look === 'snow') { S.stone = '#a9a59c'; S.edge = '#d8d6cd'; S.dark = '#87847c'; } const par = (h, t, q) => { for (const o of [w, -w]) for (let i = 1; i <= k; i++) { const p = c[i - 1], r = c[i], e = o > 0 ? 1 : -1; const A = at(p, o, p.y - .05), B = at(r, o, r.y - .05), C2 = at(r, o, r.y + h), D = at(p, o, p.y + h), I = at(p, o - e * t, p.y + h), J = at(r, o - e * t, r.y + h), K = at(p, o - e * t, p.y), L2 = at(r, o - e * t, r.y); if (e > 0) { g.quad(B, A, D, C2, q); g.quad(C2, D, I, J, S.edge); g.quad(K, L2, J, I, q); } else { g.quad(A, B, C2, D, q); g.quad(D, C2, J, I, S.edge); g.quad(L2, K, I, J, q); } } };
    if (!steel) {
      par(this.meets(n) ? -.01 : .085, .035, S.stone); const und = c.map((p, i) => { const t = i / k, f = foot(p), tall = p.y - f, rise = min(.34, max(.05, tall - .1)) * (free(c[t < .5 ? 0 : k]) ? 1 : .25), y = p.y - .1 - rise * (1 - sqrt(max(0, 1 - (2 * t - 1) ** 2 * .985))); return max(y, f); });
      for (let i = 1; i <= k; i++) { const p = c[i - 1], q = c[i]; for (const o of [w, -w]) { const A = at(p, o, und[i - 1]), B = at(q, o, und[i]), D = at(p, o, p.y - .05), E = at(q, o, q.y - .05); o > 0 ? g.quad(B, A, D, E, S.stone) : g.quad(A, B, E, D, S.stone); } g.quad(at(p, w, und[i - 1]), at(q, w, und[i]), at(q, -w, und[i]), at(p, -w, und[i - 1]), S.dark); }
      for (const p of [c[0], c[k]].filter(free)) { const f = foot(p); if (p.y - f > .2) this.pier(g, p, f, p.y - .12, .075, w + .01, S.stone); }
    } else {
      const R = look === 'mesa' ? '#a8452f' : look === 'snow' ? '#a63a30' : '#2f6b66', hi = wet && this.sim.rail.arms(n) < 3 ? .4 : 0; for (const o of [w, -w]) for (let i = 1; i <= k; i++) { const p = c[i - 1], q = c[i]; const e = o > 0; const A = at(p, o, p.y - .11), B = at(q, o, q.y - .11), D = at(p, o, p.y + .05), E = at(q, o, q.y + .05); e ? g.quad(B, A, D, E, R) : g.quad(A, B, E, D, R); e ? g.quad(A, B, E, D, R) : g.quad(B, A, D, E, R); }
      for (let i = 1; i <= k; i++) g.quad(at(c[i - 1], w, c[i - 1].y - .03), at(c[i], w, c[i].y - .03), at(c[i], -w, c[i].y - .03), at(c[i - 1], -w, c[i - 1].y - .03), '#5a4a42');
      if (hi) for (const o of [w, -w]) { const A = c[0], B = c[k >> 1], D = c[k]; g.bar(at(A, o, A.y), at(A, o, A.y + hi), .02, R).bar(at(B, o, B.y), at(B, o, B.y + hi), .016, R); g.bar(at(A, o, A.y + hi), at(B, o, B.y + hi), .02, R).bar(at(B, o, B.y + hi), at(D, o, D.y + hi), .02, R); g.bar(at(A, o, A.y), at(B, o, B.y + hi), .013, R).bar(at(B, o, B.y + hi), at(D, o, D.y), .013, R); }
      if (hi) g.bar(at(c[0], w, c[0].y + hi), at(c[0], -w, c[0].y + hi), .013, R);
      for (const p of (wet ? ((n.x + n.y) & 1 ? [c[0]] : [c[k]]) : [c[0], c[k]]).filter(free)) { const f = foot(p); if (p.y - f < .15) continue; if (wet) this.pier(g, p, f, p.y - .1, .1, w - .02, S.stone); else { const wide = .1 + (p.y - f) * .14; for (const o of [1, -1]) { g.bar(at(p, o * (.24 + wide), f), at(p, o * .28, p.y - .1), .025, R); } for (let y = f + .25; y < p.y - .1; y += .35) { const u = .28 + (wide - .04) * (1 - (y - f) / (p.y - f)); g.bar(at(p, u, y), at(p, -u, y), .014, R); g.bar(at(p, u, y), at(p, -.28, min(p.y - .1, y + .35)), .01, R); } } }
    }
  }
  broad(n) { let k = 0; for (let i = -3; i <= 3; i++) { if ((this.sim.land.g[n.y * N + clamp(n.x + i, 0, N - 1)]) < .15) k++; if ((this.sim.land.g[clamp(n.y + i, 0, N - 1) * N + n.x]) < .15) k++; } return k > 9; }
  pier(g, p, y0, y1, t, w, c) { const tx = -p.nz, tz = p.nx, at = (o, u, y) => [p.x + p.nx * o + tx * u, y, p.z + p.nz * o + tz * u], f = t * 1.35, W2 = w * 1.06; const B = [at(-W2, -f, y0), at(W2, -f, y0), at(W2, f, y0), at(-W2, f, y0)], U = [at(-w, -t, y1), at(w, -t, y1), at(w, t, y1), at(-w, t, y1)]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad(B[j], B[i], U[i], U[j], c); g.quad(B[i], B[j], U[j], U[i], c); } }
  portal(g, soil, n, d, z, K = 1) {
    const y = z * LEVEL, ux = DX[d] / LEN[d], uz = DY[d] / LEN[d], r = atan2(-uz, ux), q = LEN[d] / 2, c = this.look.snow ? '#a9a59c' : this.look.strata ? '#d8a878' : '#cbbb9b', e = this.look.snow ? '#dcdad1' : '#e6d9ba', c2 = this.look.snow ? '#8d8a84' : this.look.strata ? '#b98458' : '#a8977a';
    g.at(n.x + ux * (q - .32), y, n.y + uz * (q - .32), r); const H = .6, R = .4 * K, F = R + .15, O = R + .5, low = .1, arch = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * PI; arch.push([cos(a) * R, .18 + sin(a) * .26]); }
    // A wall round the arch with a wing falling away on each side, a coping along its top, and the earth it holds back.
    const top = [[O, low], [F, H], [-F, H], [-O, low]], L = [...top.slice(0, 2).reverse(), [O, -.6], [R, -.6], ...arch, [-R, -.6], [-O, -.6], top[3], top[2]];
    for (const t of T.ShapeUtils.triangulateShape(L.map((p) => new T.Vector2(...p)), [])) { const P = t.map((k) => [0, L[k][1], L[k][0]]); g.tri(P[0], P[1], P[2], c).tri(P[2], P[1], P[0], c); }
    const Y0 = .15, earth = (S, m) => soil.quad(...S, e, m).quad(...[...S].reverse(), e, [...m].reverse()); const two = (a, b, k, l, col) => g.quad(a, b, k, l, col).quad(l, k, b, a, col); soil.at(n.x + ux * (q - .32), y, n.y + uz * (q - .32), r);
    for (let i = 1; i < 4; i++) { const [a, b] = top[i - 1], [k, l] = top[i], up = .065, X = -.05, Y = .17; two([X, b, a], [X, l, k], [X, l + up, k], [X, b + up, a], e); two([X, b + up, a], [X, l + up, k], [Y, l + up, k], [Y, b + up, a], e); two([X, b, a], [X, l, k], [0, l, k], [0, b, a], e); 
      const S = [[Y - .02, b + .03, a], [Y - .02, l + .03, k], [.85, l + .16, k * 1.1], [.85, b + .16, a * 1.1]], m = S.map(([, , o]) => [-.1, .92, Math.sign(o) * (i === 2 ? .2 : .36)]); earth(S, m); const back = [S[3], S[2], [1.55, l - .5, k * 1.25], [1.55, b - .5, a * 1.25]]; earth(back, back.map(() => [.3, .9, 0])); } for (const o of [1, -1]) earth([[Y0, low + .03, o * O], [.85, low + .16, o * O * 1.1], [.85, -.5, o * O * 1.5], [Y0, -.5, o * O * 1.2]], [0, 0, 0, 0].map(() => [0, .92, o * .36])); soil.up();
    for (const o of [1, -1]) two([-.05, low + .065, o * O], [.17, low + .065, o * O], [.17, -.6, o * O], [-.05, -.6, o * O], c);
    const tube = [[R, 0], ...arch, [-R, 0]]; for (let i = 1; i < tube.length; i++) { const [a, b] = tube[i - 1], [k, l] = tube[i]; g.quad([0, b, a], [0, l, k], [.5, l, k], [.5, b, a], '#3a342f').quad([.5, b, a], [.5, l, k], [0, l, k], [0, b, a], '#3a342f'); const o = 1.17, v = i & 1 ? e : c2, m = (u, v) => [-.012, .18 + (v - .18) * o, u * o]; g.quad(m(a, b), m(k, l), [-.012, l, k], [-.012, b, a], v).quad([-.012, b, a], [-.012, l, k], m(k, l), m(a, b), v); } g.quad([.38, 0, R], [.38, .5, R], [.38, .5, -R], [.38, 0, -R], '#14110f').quad([.38, 0, -R], [.38, .5, -R], [.38, .5, R], [.38, 0, R], '#14110f'); g.box(.2, -.2, 0, .6, .232, R * 2, '#4a433b'); g.up();
  }

  // ---- trains
  makeTrains() { this.cars = new Map(); }
  put(k, make, cap = 90) { let m = this.cars.get(k); if (!m) { m = new T.InstancedMesh(this.model(k, make), this.painted, cap); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.setColorAt(0, CC.set('#fff')); this.cars.set(k, m); this.world.add(m); } return m; }
  // How far each track lies from the middle where it leaves a tile: nothing where there is only one.
  arm(n, d) { if (n.st && !n.st.size) return 0; const q = this.next(n, d); return !q || (n.two[d] && !(q.st && !q.st.size)) ? MAIN : 0; }
  // What each tile of a way is: 1 where tracks meet, and where its tracks lie as it is entered and left.
  know(w) { w.drawn = this.laid; w.about = Uint8Array.from(w.k, (k) => { const n = this.sim.rail.nodes.get(k); return n && this.meets(n) ? 1 : 0; }); const N2 = w.k.map((k) => this.sim.rail.nodes.get(k)); w.from = N2.map((n, i) => (n ? this.arm(n, opp(w.in[i])) : MAIN)); w.to = N2.map((n, i) => (n ? this.arm(n, w.out[i]) : MAIN)); w.slim = [0, w.n - 1].map((i) => N2[i]?.st && !N2[i].st.size); w.rim = w.p.map((p, i) => (i && N2[i] && N2[i - 1] ? this.edge(N2[i - 1], w.out[i - 1], N2[i]) : p[2])); w.rim.push(w.p[w.n - 1][2]); }
  meets(n) { return this.sim.rail.arms(n) > 2; }
  // How high the track is where it leaves a tile. Junctions and stations are level, and the slope
  // begins outside them.
  edge(n, d, q = this.next(n, d)) { if (!q || q.z === n.z) return n.z; const a = n.st || this.meets(n), b = q.st || this.meets(q); return a && !b ? n.z : b && !a ? q.z : (n.z + q.z) / 2; }
  // Where a point s along a train's way is, moved over to the track it uses there.
  spot(t, w, s, o) {
    w.pos(s, t.vi || 0, o); if (w.drawn !== this.laid) this.know(w); const n = w.n, sign = (d) => (d === 0 || d === 2 ? 1 : -1), i = o.i ?? 0, c = clamp((s - w.cum[i]) / w.len[i], 0, 1), K = w.about; let off = lerp(w.from[i], w.to[i], ease(c));
    if (!w.slim[0] && s < w.cum[4]) { const p = PLAT[t.plat] * sign(w.in[0]); off = s < w.cum[3] ? p : lerp(p, w.to[i], ease(c)); } else if (!w.slim[1] && s > w.cum[n - 4]) { const p = t.hi >= n - 1 && t.state === 'run' ? PLAT[t.plat2] * sign(w.out[n - 1]) : MAIN; off = s > w.cum[n - 3] ? p : lerp(w.from[i], p, ease(c)); }
    const z = w.p[i][2], a = w.rim[i] - z, b = w.rim[i + 1] - z; o.z = K[i] & 1 ? z + a * max(0, 1 - 2 * c) ** 2 + b * max(0, 2 * c - 1) ** 2 : z + a * (1 - c) ** 2 + b * c * c;
    o.X = o.x + o.dy * off; o.Z = o.y - o.dx * off; o.Y = o.z * LEVEL + RAIL; return o;
  }
  drawTrains(dt) {
    for (const m of this.cars.values()) m.n = 0; const { a, b } = this.o, rail = this.sim.rail, kindOf = (w, i) => rail.nodes.get(w.k[i])?.kind; this.heads = [];
    const car = (t, w, s, gap, model, color, flip, big = 1) => { this.spot(t, w, s + gap, a); this.spot(t, w, s - gap, b); const x = (a.X + b.X) / 2, y = (a.Y + b.Y) / 2, z = (a.Z + b.Z) / 2, dx = a.X - b.X, dz = a.Z - b.Z, dy = a.Y - b.Y, l = hypot(dx, dz); E3.set(0, atan2(-dz, dx) + (flip ? PI : 0), atan2(dy, l) * (flip ? -1 : 1)); Q.setFromEuler(E3); M.compose(P3.set(x, y, z), Q, S3.setScalar(big)); S3.setScalar(1); if (model.n < model.instanceMatrix.count) { model.setMatrixAt(model.n, M); model.setColorAt(model.n, CC.set(color)); model.n++; } return a.i; };
    for (const l of this.sim.lines) for (const t of l.trains) {
      if (t.state === 'due') continue; const w = t.w, hue = HUES[l.color]; let s = t.s; t.vi = t.i || 0; const e = t.e, swap = t.state === 'stop' && !t.paid && t.timer < .45, grow = t.state === 'stop' && t.timer < .8 && t.timer >= .45 ? .4 + (t.timer - .45) / .35 * .6 : 1, rake = t.wag.length * CAR;
      const at = swap ? s - LOCO - rake - LOCO / 2 : s - LOCO / 2; car(t, w, at, .2, this.put('e-' + e.id, ENGINE[e.id]), hue, swap, swap ? max(.4, 1 - t.timer) : grow);
      if (!swap) { const X = P3.x, Z = P3.z, Y = P3.y; t.px = X; t.py = Y; t.pz = Z; this.heads.push(t); const k = SMOKE[e.id]; t.puff = (t.puff || 0) - dt * (t.state === 'run' ? .5 + min(1.3, t.v * .55) + (t.up > .02 ? 1 : 0) : .25); if (t.puff < 0 && kindOf(w, t.i || 0) !== 't' && this.near) { t.puff = .17; const dx = (a.X - b.X), dz = (a.Z - b.Z), q = hypot(dx, dz); this.puff(X + dx / q * k[0], Y + k[1], Z + dz / q * k[0], .05 * k[2], t.e.id.match(/wren|badger|heron|ox|kestrel|arrow/) ? '#fbf3e2' : '#8b8d98', dx / q * t.v * .25, dz / q * t.v * .25); } }
      s -= LOCO; const full = this.sim.cap(); for (const q of t.wag) { const m = q.c === 'people' && e.from > 1945 ? 'express' : q.c; car(t, w, s - CAR / 2, .13, this.put('w-' + m, WAGONS[m]), hue, false); const f = q.n / full; if (f > .04 && LOADS[q.c]) { const o = this.put('l-' + q.c, () => LOADS[q.c]().build()); if (o.n < o.instanceMatrix.count) { M.multiply(new T.Matrix4().makeTranslation(0, LOADY - (1 - f) * (q.c === 'coal' || q.c === 'ore' || q.c === 'grain' ? .05 : 0), 0)); if (q.c === 'logs' || q.c === 'lumber' || q.c === 'steel') M.scale(S3.set(1, max(.45, f), 1)); S3.setScalar(1); o.setMatrixAt(o.n++, M); } } s -= CAR; }
    }
    for (const m of this.cars.values()) { m.count = m.n; m.visible = m.n > 0; if (m.n) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
  }
  // Smoke is solid: small faceted puffs that swell, drift and shrink away.
  makeSmoke() { const g = this.model('puff', () => { const q = new Geo(); q.ball(0, 0, 0, 1, '#fff', 1, 0); return q.build(); }), m = new T.InstancedMesh(g, mat({ key: 'smoke', after: 'outgoingLight = mix(outgoingLight, diffuseColor.rgb, .55);' }), 420); m.frustumCulled = false; m.castShadow = true; m.setColorAt(0, CC.set('#fff')); m.count = 0; this.world.add(m); return { m, a: [] }; }
  puff(x, y, z, s, c, vx = 0, vz = 0, life = 1.7) { const a = this.smoke.a; if (a.length > 410) a.shift(); a.push({ x, y, z, s, c, vx, vz, t: 0, life: life * (.8 + Math.random() * .4), r: Math.random() * 7 }); }
  drawSmoke(dt) { const { m, a } = this.smoke; let n = 0; this.smoke.a = a.filter((p) => (p.t += dt) < p.life); for (const p of this.smoke.a) { const k = p.t / p.life; p.vx += (.11 - p.vx) * dt * 1.4; p.vz += (-.05 - p.vz) * dt * 1.4; p.x += p.vx * dt; p.z += p.vz * dt; p.y += dt * (.34 - k * .2); const s = p.s * (.7 + k * 2.6) * (k > .55 ? 1 - (k - .55) / .45 : 1); E3.set(p.r, p.r * 2 + k, 0); M.compose(P3.set(p.x, p.y, p.z), Q.setFromEuler(E3), S3.setScalar(max(.001, s))); m.setMatrixAt(n, M); m.setColorAt(n++, CC.set(p.c)); } S3.setScalar(1); m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }

  // ---- what is being planned, and the line that is picked out
  ribbon(list, color, { plan = false, wide = plan ? .2 : .3, tint = plan } = {}) {
    const p = [], c = [], u = [], o = {}, land = this.sim.land, k0 = col(color), deep = col('#7fd0ff'), high = col('#ffd35c'); let n = 0;
    for (const way of Array.isArray(list) ? list : [list]) { const at = []; n = 0; for (let s = 0; s <= way.L; s += .12) { way.pos(s, n, o); n = o.i; const [x, y, z] = way.p[n], kind = tint ? kindAt(z, land.g[y * N + x]) : 'g'; at.push([o.x, o.z * LEVEL + .13, o.y, o.dy, -o.dx, s, kind === 't' ? deep : kind === 'b' ? high : k0]); }
    for (let i = 1; i < at.length; i++) { const A = at[i - 1], B = at[i], w = wide, q = (e, s) => { p.push(e[0] + e[3] * w * s, e[1], e[2] + e[4] * w * s); c.push(e[6].r, e[6].g, e[6].b); u.push(s, e[5]); }; q(A, 1); q(A, -1); q(B, 1); q(B, 1); q(A, -1); q(B, -1); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(u, 2));
    this.ribMat ||= new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide, uniforms: { uTime: air.uTime, uPlan: { value: 1 } }, vertexShader: 'attribute vec3 color; varying vec3 vC; varying vec2 vU; void main(){ vC = color; vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float uTime, uPlan; varying vec3 vC; varying vec2 vU; void main(){ float a = smoothstep(1., .8, abs(vU.x)); float ch = smoothstep(.42, .5, abs(fract(vU.y * .9 - uTime * .9 + abs(vU.x) * .25) - .5)); vec3 c = mix(vC, vec3(.1, .14, .24), ch * .55 * uPlan); gl_FragColor = vec4(c, a * mix(.62, .94, uPlan)); \n#include <colorspace_fragment>\n}' });
    const m = this.ribMat.clone(); m.uniforms.uTime = air.uTime; m.uniforms.uPlan = { value: plan ? 1 : 0 }; const mesh = new T.Mesh(g, m); mesh.renderOrder = 9; mesh.frustumCulled = false; return mesh;
  }
  away(k) { const m = this[k]; if (m) { this.world.remove(m); m.traverse((o) => { if (o.geometry && !o.geometry.keep) o.geometry.dispose(); }); this[k] = null; } }
  planned(plan, poor, one) { this.away('ghost'); if (plan?.ok && plan.way) { this.ghost = this.ribbon(plan.way, poor ? '#ff8a6b' : '#fffaf0', { plan: true, tint: !poor, wide: one ? .14 : .25 }); this.world.add(this.ghost); } }
  // ---- tools in hand: where track may be joined, where stations may stand, what is about to go
  flat(shape, color, alpha) { const m = new T.Mesh(shape, new T.MeshBasicMaterial({ color, transparent: true, opacity: alpha, depthTest: false, depthWrite: false, side: T.DoubleSide })); m.renderOrder = 8; m.frustumCulled = false; return m; }
  ring(x, y, r, w, lift = .08) { const p = [], n = 72; for (let i = 0; i < n; i++) { if (i % 2) continue; const q = (k, R) => { const a = k / n * 2 * PI, X = x + cos(a) * R, Z = y + sin(a) * R; return [X, max(0, this.y(X, Z)) + lift, Z]; }, A = q(i, r - w), B = q(i, r + w), C = q(i + 1, r + w), D = q(i + 1, r - w); p.push(...A, ...B, ...C, ...A, ...C, ...D); } return p; }
  building(tool) {
    this.away('hints'); this.build = tool ? { tool } : null; if (!tool) return; const G = this.hints = new T.Group(), { rail, places } = this.sim; this.world.add(G); const geo = (p) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); return g; };
    if (tool === 'station') { const p = []; for (const q of places) p.push(...this.ring(q.x, q.y, q.kind === 'town' ? q.r + 4 : 5.5, .07)); G.add(this.flat(geo(p), '#fffaf0', .8)); return; }
    const under = [], done = new Set(), dug = (n, q) => q && (n.kind === 't' || q.kind === 't'), id = (n, q) => [[n.x, n.y, n.z].join(), [q.x, q.y, q.z].join()].sort().join('/');
    const walk = (n, d) => { const w = []; for (;;) { const q = rail.next(n, d); if (!dug(n, q) || done.has(id(n, q))) return w; done.add(id(n, q)); w.push([q.x, q.y, q.z]); n = q; const e = [0, 1, -1].map((k) => (d + k + 8) % 8).find((k) => { const r = rail.next(q, k); return dug(q, r) && !done.has(id(q, r)); }); if (e === undefined) return w; d = e; } };
    for (const n of rail.nodes.values()) for (let d = 0; d < 8; d++) { const on = walk(n, d); if (!on.length) continue; const back = []; for (const k of [4, 3, 5]) if (!back.length) back.push(...walk(n, (d + k) % 8)); under.push(new Way([...back.reverse(), [n.x, n.y, n.z], ...on])); } if (under.length) G.add(this.ribbon(under, '#7fd0ff', { wide: .16 }));
    if (tool !== 'track') return;
    const ends = this.sim.knobs().map((q) => [q.x, q.y, q.z]);
    const disc = this.model('disc', () => { const g = new T.CircleGeometry(1, 20); g.rotateX(-PI / 2); return g; }), put = (r, c, o, lift) => { const m = new T.InstancedMesh(disc, new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, depthWrite: false }), max(1, ends.length)); m.size2 = () => { const k = r * clamp(this.at.d / 26, .45, 1.5); ends.forEach(([x, y, z], i) => { M.compose(P3.set(x, max(z * LEVEL, 0) + .1 + lift, y), Q.identity(), S3.setScalar(k)); m.setMatrixAt(i, M); }); S3.setScalar(1); m.instanceMatrix.needsUpdate = true; }; m.size2(); m.count = ends.length; m.renderOrder = 10; m.frustumCulled = false; G.add(m); return m; }; put(.34, '#fffaf0', 1, 0); put(.22, '#c8402f', 1, .004);
  }
  // A station held over the ground before it is built: green where it may stand, red where not.
  station(q, size = 0, joins = []) {
    this.away('standing'); if (!q) return; const G = this.standing = new T.Group(), look = this.sim.region.look, y = q.z * LEVEL + .03; this.world.add(G); this.heldMat ||= [mat({ key: 'held', transparent: true, emissive: '#1c1a12' }), mat({ key: 'held', transparent: true, emissive: '#8a2013' })];
    const m = new T.Mesh(this.model(`station${size}${look}`, () => stationModel(size, look)), this.heldMat[q.ok ? 0 : 1]); m.position.set(q.x, y, q.y); const p = q.p || { x: q.x, y: q.y }; if (q.o) m.rotation.y = p.x < q.x ? PI / 2 : -PI / 2; else if (p.y > q.y) m.rotation.y = PI; m.castShadow = true; G.add(m);
    const f = new T.PlaneGeometry(...[[3.3, 1.4], [5.3, 2.1], [5.3, 2.9]][size]); f.rotateX(-PI / 2); if (q.o) f.rotateY(PI / 2); const base = this.flat(f, q.ok ? '#fffaf0' : '#ff7a5c', .62); base.position.set(q.x, y + .02, q.y); base.renderOrder = -1; G.add(base);
    const s = new T.Shape([new T.Vector2(0, -.55), new T.Vector2(.62, 0), new T.Vector2(0, .55)]); for (const e of [0, 1]) { const a = new T.ShapeGeometry(s); a.rotateX(-PI / 2); a.translate(size ? 2.7 : 1.7, 0, 0); a.rotateY((q.o ? PI / 2 : 0) + e * PI); const t = this.flat(a, '#fffaf0', .95); t.position.set(q.x, y + .05, q.y); G.add(t); }
    for (const w of joins) G.add(this.ribbon(w.way, '#9be3b4', { plan: true, wide: .22 }));
  }
  rub(list) { // one smooth band along each run of marked track
    this.away('rubbed'); if (!list?.length) return; const { rail } = this.sim, on = new Set(list), done = new Set(), w = [], id = (n, d) => n.k * 8 + d, p = (n) => [n.x, n.y, n.z];
    const walk = (n, d) => { const out = []; for (;;) { const q = rail.next(n, d); if (!q || done.has(id(n, d)) || (!on.has(n) && !on.has(q)) || (n.st && q.st === n.st)) return out; done.add(id(n, d)); done.add(id(q, (d + 4) & 7)); out.push(p(q)); if (q.n !== 2 || q.st) return out; n = q; d = q.out.findIndex((v, i) => v && !done.has(id(q, i))); if (d < 0) return out; } };
    for (const n of list) for (let d = 0; d < 8; d++) { const go = walk(n, d); if (!go.length) continue; let back = []; if (n.n === 2) for (let e = 0; e < 8 && !back.length; e++) back = walk(n, e); w.push(new Way([...back.reverse(), p(n), ...go])); }
    if (w.length) { this.rubbed = this.ribbon(w, '#ff5a3c', { wide: .42 }); this.world.add(this.rubbed); }
  }
  pick(line) { if (this.glowing) { this.world.remove(this.glowing); this.glowing.geometry.dispose(); this.glowing = null; } if (line) { this.glowing = this.ribbon(line.path || line.ways[0], HUES[line.color]); this.world.add(this.glowing); } }

  // A picture of an engine by itself, for the card that announces it.
  portrait(id) {
    const w = 800, h = 340, t = new T.WebGLRenderTarget(w, h, { samples: 4 }), s = new T.Scene(), c = new T.PerspectiveCamera(20, w / h, .1, 20), m = new T.InstancedMesh(this.model('e-' + id, ENGINE[id]), this.painted, 1); m.setMatrixAt(0, M.identity()); m.setColorAt(0, CC.set(ENGINE[id] && { wren: HUES[3], badger: '#3d4a5c', heron: HUES[1], ox: '#3b3f4b', kestrel: HUES[3], arrow: HUES[1], bison: HUES[2], meteor: HUES[0], titan: HUES[1], comet: HUES[1] }[id])); s.add(m, new T.HemisphereLight('#fff', '#c9b79a', 2)); const l = new T.DirectionalLight('#fff3d8', 2.6); l.position.set(2, 3, 2.5); s.add(l);
    const iron = new Geo(); for (const z of [-.045, .045]) iron.box(0, -.022, z, 3, .02, .012, '#8a7a6c'); for (let x = -1.5; x < 1.5; x += .088) iron.box(x, -.045, 0, .04, .022, .17, '#4a3a30'); iron.box(0, -.1, 0, 3, .06, .5, '#b5a78e'); const rail = new T.Mesh(iron.build(), this.solid); s.add(rail); c.position.set(1.15, .62, 2.1); c.lookAt(-.01, .1, 0); const mid = air.uMid.value.clone(), far = air.uFar.value; air.uMid.value.set(0, 0, 0); air.uFar.value = 50;
    this.r.setRenderTarget(t); this.r.setClearColor('#000', 0); this.r.clear(); this.r.render(s, c); const d = new Uint8Array(w * h * 4); this.r.readRenderTargetPixels(t, 0, 0, w, h, d); this.r.setRenderTarget(null); air.uMid.value.copy(mid); air.uFar.value = far; t.dispose(); rail.geometry.dispose(); m.dispose();
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = ((h - 1 - y) * w + x) * 4, b = (y * w + x) * 4; for (let i = 0; i < 3; i++) { const v = d[a + i] / 255; im.data[b + i] = 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055); } im.data[b + 3] = d[a + 3]; } g.putImageData(im, 0, 0); return cv.toDataURL('image/png');
  }

  // ---- looking
  look2(x, y, d, yaw) { Object.assign(this.to, { x, y }); if (d) this.to.d = d; if (yaw !== undefined) this.to.yaw = yaw; }
  snap() { Object.assign(this.at, this.to); this.at.h = this.y(this.at.x, this.at.y); }
  high() { return this.h > this.w ? 100 : 66; }
  place() {
    const a = this.at;
    const z = clamp(Math.log(a.d / 7) / Math.log(62 / 7), 0, 1), tilt = this.tilt ?? lerp(.6, .98, z), c = this.cam, hx = -sin(a.yaw) * cos(tilt), hz = cos(a.yaw) * cos(tilt); c.position.set(a.x + hx * a.d, a.h + sin(tilt) * a.d, a.y + hz * a.d); const lift = this.lift || 0; c.lookAt(a.x, a.h + lift, a.y); c.near = a.d * .12; c.far = a.d * 2.5 + 70; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  // Turn towards these points so that they fill a part of the screen, signs included.
  fit(pts, box, yaw = this.to.yaw) {
    const a = this.at, keep = { ...a }, to = this.to; Object.assign(a, { x: pts.reduce((q, p) => q + p[0], 0) / pts.length, y: pts.reduce((q, p) => q + p[1], 0) / pts.length, d: 30, yaw }); a.h = 1;
    for (let i = 0; i < 14; i++) { this.place(); let l = 1e9, t = 1e9, r = -1e9, b = -1e9; for (const [x, y] of pts) { const [X, Y] = this.project(x, y, max(0, this.y(x, y))); l = min(l, X - 46); r = max(r, X + 46); t = min(t, Y - 62); b = max(b, Y + 26); } const k = max((r - l) / (box[2] - box[0]), (b - t) / (box[3] - box[1])); this.pan((l + r) / 2, (t + b) / 2, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2); a.d = clamp(a.d * k ** .8, 14, this.high()); }
    Object.assign(to, { x: a.x, y: a.y, d: a.d, yaw }); Object.assign(a, keep); this.glide = 1.2; this.place();
  }
  aim(dt) {
    const a = this.at, t = this.to, k = 1 - exp(-dt * (this.glide > 0 ? 4.5 : 11)); this.glide = max(0, (this.glide || 0) - dt); t.d = clamp(t.d, this.low || 7, this.high()); t.x = clamp(t.x, 2, N - 2); t.y = clamp(t.y, 2, N - 2); a.x += (t.x - a.x) * k; a.y += (t.y - a.y) * k; a.d += (t.d - a.d) * k; a.yaw += (t.yaw - a.yaw) * k; a.h += (max(0, this.y(a.x, a.y)) - a.h) * k * .4; this.place();
    air.uMid.value.set(a.x, 0, a.y); air.uFar.value = this.fog || a.d * .9 + 16; this.near = a.d < 42; if (Pace.weak) for (const { m, g } of this.chunks.values()) if (m.visible) m.geometry = g[+(m.boundingSphere.distanceToPoint(this.cam.position) > 13)]; const R = min(34, a.d * .62 + 3), s = this.sun, tex = R * 2 / 2048, X = round(a.x / tex / 8) * tex * 8, Y = round(a.y / tex / 8) * tex * 8; s.target.position.set(X, a.h, Y); s.position.set(X - 17, a.h + 18, Y + 7); s.target.updateMatrixWorld(); const q = s.shadow.camera; if (abs(this.R - R) > R * .04 || !this.R) { this.R = R; q.left = q.bottom = -R; q.right = q.top = R; q.near = 1; q.far = 70; q.updateProjectionMatrix(); }
  }
  project(x, y, h = 0) { P3.set(x, h, y).project(this.cam); return [(P3.x + 1) / 2 * this.w, (1 - P3.y) / 2 * this.h, P3.z]; }
  ray(px, py) { // the land under a point of the screen
    const o = this.cam.position, d = new T.Vector3(px / this.w * 2 - 1, 1 - py / this.h * 2, .5).unproject(this.cam).sub(o).normalize(); if (d.y > -.02) return null; let t = max(0, (o.y - 3.2) / -d.y); for (let i = 0; i < 160; i++) { const x = o.x + d.x * t, z = o.z + d.z * t, y = o.y + d.y * t - max(0, this.y(x, z)); if (y < .01) return [x, z]; t += max(.02, y * .55); } return [o.x + d.x * t, o.z + d.z * t];
  }
  pan(px, py, qx, qy) { // the land under the first point follows the finger to the second
    const o = this.cam.position, on = (x, y) => { const d = new T.Vector3(x / this.w * 2 - 1, 1 - y / this.h * 2, .5).unproject(this.cam).sub(o); const t = (o.y - this.at.h) / -min(-.0001, d.y); return [d.x * min(t, 400), d.z * min(t, 400)]; }, a = on(px, py), b = on(qx, qy), x = a[0] - b[0], y = a[1] - b[1], l = hypot(x, y), m = this.at.d * .5, k = l > m ? m / l : 1; this.to.x += x * k; this.to.y += y * k; this.at.x += x * k; this.at.y += y * k;
  }
  draw(dt, time, speed = 1) {
    air.uTime.value = time; const y = (this.sim.t / YEAR) % 1, L = this.look; air.uCold.value = L.snow || L.strata ? 0 : clamp(1 - abs(y < .5 ? y : y - 1) * 9, 0, 1) * .9; this.aim(dt); if (this.hints && abs(this.at.d - (this.hintD || 0)) > .4) { this.hintD = this.at.d; for (const m of this.hints.children) m.size2?.(); }
    for (const w of this.works) for (const [m, k, v] of w.spin) { if (k === 'nod') m.rotation.z = sin(time * 1.9 * v) * .28; else m.rotation.z = time * v; }
    this.chim = (this.chim || 0) - dt; if (this.chim < 0) { this.chim = .24; if (this.near) for (const w of this.works) for (const [x, h, z] of w.w.smoke) if (w.p.station && hypot(w.p.x - this.at.x, w.p.y - this.at.y) < this.at.d && Math.random() < .6) this.puff(w.p.x + x, w.m.position.y + h, w.p.y + z, .085, '#e9e2d6', 0, 0, 3.2); }
    this.traffic.draw(speed ? min(.12, dt * min(2.5, speed)) : 0); this.drawTrains(dt * min(3, speed)); this.work(dt); this.drawSmoke(dt * (speed ? min(2, speed) : 0)); Pace.shadows(this.r); this.r.render(this.scene, this.cam);
  }
}
// The ballast, with where each point lies across and along the track kept for its shader.
class Strip {
  p = []; n = []; c = []; u = [];
  run(c, prof, color, lift = 0, one = 0, off = 0, wide = null) {
    CC.set(color); const R = CC.r, G = CC.g, B = CC.b, O = (e) => (typeof off === 'function' ? off(e.t) : off), P = (e, [o, y]) => { const k = o * (wide ? wide(e.t) : 1) + O(e); return [e.x + e.nx * k, e.y + y + lift, e.z + e.nz * k]; };
    for (let i = 1; i < c.length; i++) for (let j = 1; j < prof.length; j++) { const a = c[i - 1], b = c[i], s = prof[j - 1], t = prof[j], q = [P(a, s), P(a, t), P(b, t), P(b, s)], flat = s[1] === t[1]; const nx = flat ? 0 : Math.sign(s[0] + t[0]) * a.nx * .6, nz = flat ? 0 : Math.sign(s[0] + t[0]) * a.nz * .6; for (const k of [0, 2, 1, 0, 3, 2]) { this.p.push(...q[k]); this.n.push(nx, 1, nz); this.c.push(R, G, B); const e = k === 0 || k === 1 ? a : b, w = k === 0 || k === 3 ? s : t; this.u.push(one === 2 ? 9 : w[0], e.v, one === 1 ? 1 : one === 3 ? 2 : 0); } }
  }
  // A piece of level ground between two points, as wide at each as asked.
  face(a, b, A, B, y, color, sa = .12, sb = .12) { CC.set(color); const P = (e, o, h) => [e.x + e.nx * o, e.y + h, e.z + e.nz * o], quad = (q) => { for (const k of [0, 2, 1, 0, 3, 2]) { this.p.push(...q[k]); this.n.push(0, 1, 0); this.c.push(CC.r, CC.g, CC.b); this.u.push(9, 0, 0); } }; for (let i = -2; i < 2; i++) quad([P(a, A * i / 2, y), P(a, A * (i + 1) / 2, y), P(b, B * (i + 1) / 2, y), P(b, B * i / 2, y)]); quad([P(a, A, y), P(a, A + sa, -.05), P(b, B + sb, -.05), P(b, B, y)]); quad([P(a, -A - sa, -.05), P(a, -A, y), P(b, -B, y), P(b, -B - sb, -.05)]); }
  // Ballast sinks to just under any track that runs a little lower through the same place.
  dip(near, cell, ground) { const { p, u } = this; for (let i = 0; i < p.length; i += 3) { if (u[i + 2] === 2) continue; const k = cell(p[i], p[i + 2]); let y = p[i + 1]; if (!near.has(k)) continue; for (const o of [-N - 1, -N, 1 - N, -1, 0, 1, N - 1, N, N + 1]) for (const q of near.get(k + o) || []) if (q.y + .024 < y && y - q.y < .34 && hypot(q.x - p[i], q.z - p[i + 2]) < .31) y = q.y + .024; if (y < p[i + 1]) p[i + 1] = min(p[i + 1], max(y, ground(p[i], p[i + 2]))); } }
  build() { const g = new T.BufferGeometry(), f = (a) => new T.Float32BufferAttribute(a, 3); g.setAttribute('position', f(this.p)); g.setAttribute('normal', f(this.n)); g.setAttribute('color', f(this.c)); g.setAttribute('uvk', f(this.u)); return g; }
}
export { CARGO };
