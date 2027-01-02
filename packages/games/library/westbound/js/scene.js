// Draws it all, with WebGL and nothing else. The road is straight in memory: every point is held as
// (along the road, across it, height), and the vertex shader bends the world as it is drawn, looking
// up how far the road has swung and risen at that distance in a small texture made each frame. So a
// whole lap is a few meshes that never change, and nothing is lit or shadowed by pixel.
import { Mesh, mix, rgb } from './mesh.js';
import { PROPS, SHADE } from './props.js';
import { LOOKS } from './places.js';
import { carMesh, MODELS } from './cars.js';
import { SEG, HALF, BENT, rng, bendAt } from './track.js';
const { floor, min, max, abs, sin, cos, PI, round, tan, exp } = Math, clamp = (v, a, b) => max(a, min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
export const FAR = 780; const NODES = 232, BACK = 5; // pieces of road drawn, and how many of them behind the eye

const PLACE = `
uniform highp sampler2D uRoad; uniform highp float uBase, uAdd, uCamS, uTime, uFlip; uniform vec3 uCam; uniform mat4 uVP; uniform vec3 uLit, uShade, uHaze; uniform vec4 uMood; uniform vec3 uBeam;
out vec3 vC; out vec2 vB;
vec4 road(float s){ float u = clamp((s - uBase) / ${SEG}.0, 0.0, ${NODES - 2}.0); int i = int(u); return mix(texelFetch(uRoad, ivec2(i, 0), 0), texelFetch(uRoad, ivec2(i + 1, 0), 0), u - float(i)); }
vec4 put(float s, float x, float h){ vec4 r = road(s); return vec4(x + r.x - uCam.x, h * uFlip + r.y - uCam.y, -(s - uCamS), 1.0); }
// uMood: night, flies or wet, unused, full-bright lamps
vec3 light(vec3 c, vec3 n, float mat, vec3 P, float flick){
  float k = clamp(dot(n, vec3(-0.42, 0.76, -0.5)) * 0.66 + 0.36, 0.0, 1.0); vec3 lit = c * mix(uShade, uLit, k);
  float glow = mat > 0.95 ? 1.0 : (mat > 0.58 && mat < 0.68 ? uMood.x : 0.0);
  if (mat > 0.14 && mat < 0.18) lit = mix(lit, uHaze, 0.25) * (1.0 + 0.16 * step(0.55, sin(P.z * 0.9 + uTime * 1.3 + P.x * 0.35) * sin(P.x * 0.21 - uTime * 0.7)));
  // the player's own headlights, at night
  float d = -P.z - uBeam.x; vB = vec2(P.x - uBeam.y, d); float beam = uMood.x * exp(-max(d, 0.0) * 0.022) * smoothstep(-1.0, 9.0, d) * smoothstep(4.0 + d * 0.2, 1.0, abs(P.x - uBeam.y));
  if (uBeam.z < 0.5) lit += c * vec3(1.0, 0.9, 0.66) * beam * 0.85;
  lit = mix(lit, c * 1.06, glow); return mix(lit, uHaze, smoothstep(0.0, 1.0, (-P.z - 120.0) / ${FAR - 140}.0) * (glow > 0.5 ? 0.45 : 0.88)); }`;
const FLAT_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 c; ${PLACE}
void main(){ vec4 P = put(p.x + uAdd, p.y, p.z); gl_Position = uVP * P; vC = light(c.rgb, n, c.a, P.xyz, 0.0); }`;
const PROP_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 c; layout(location=3) in vec3 at; layout(location=4) in vec4 rot; layout(location=5) in vec4 tint; ${PLACE}
void main(){
  vec3 q = p * rot.y, m = n; float a = rot.w, e = rot.z, y = rot.x; // turn, size, pitch, roll
  q.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xy; m.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * m.xy;
  q.yz = mat2(cos(e), sin(e), -sin(e), cos(e)) * q.yz; m.yz = mat2(cos(e), sin(e), -sin(e), cos(e)) * m.yz;
  q.xz = mat2(cos(y), -sin(y), sin(y), cos(y)) * q.xz; m.xz = mat2(cos(y), -sin(y), sin(y), cos(y)) * m.xz;
  float mat = c.a; vec3 col = c.rgb; if (mat > 0.45 && mat < 0.5) col *= tint.rgb; 
  if (mat > 0.3 && mat < 0.33) q.x += sin(uTime * 3.0 + at.x + p.x) * 0.12;
  if (mat > 0.76 && mat < 0.8) { mat = tint.a > 0.6 || uMood.x > 0.4 ? 1.0 : 0.0; col = tint.a > 0.6 ? vec3(1.0, 0.24, 0.16) : col * 0.72; }
  vec4 P = put(at.x + uAdd + q.z, at.y + q.x, at.z + q.y); gl_Position = uVP * P; m.y *= uFlip; vC = light(col, m, mat, P.xyz, 0.0); }`;
const FS = `#version 300 es
precision mediump float; in vec3 vC; uniform vec4 uOut; out vec4 o; void main(){ o = vec4(mix(vC, uOut.rgb, uOut.a), 1.0); }`;
const FADE_FS = `#version 300 es
precision mediump float; in vec3 vC; uniform float uAlpha; out vec4 o; void main(){ o = vec4(vC, uAlpha); }`;
// The ground, with the player's headlights on it.
const ROAD_FS = `#version 300 es
precision mediump float; in vec3 vC; in vec2 vB; uniform float uNight, uAlpha; out vec4 o; void main(){ vec3 c = vC; if (uNight > 0.01 && vB.y < 130.0) { float d = vB.y; c *= 1.0 + vec3(1.5, 1.3, 0.9) * (uNight * exp(-max(d, 0.0) * 0.024) * smoothstep(-1.0, 8.0, d) * smoothstep(4.4 + d * 0.2, 1.4 + d * 0.06, abs(vB.x))); } o = vec4(c, uAlpha); }`;
// The sky is printed in flat bands that bend round the sun.
const SKY_VS = `#version 300 es
precision highp float; uniform vec4 uView; out vec2 a; void main(){ vec2 v = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); a = vec2(v.x / uView.x, (v.y - uView.z) / uView.y); gl_Position = vec4(v, 0.9999, 1.0); }`;
const SKY_FS = `#version 300 es
precision highp float; in vec2 a; uniform vec3 uS0, uS1, uS2, uS3, uSunC; uniform vec3 uSun; uniform vec4 uMore; uniform float uTime, uMirror; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 at(float t){ return t < 0.16 ? mix(uS3, uS2, t / 0.16) : t < 0.5 ? mix(uS2, uS1, (t - 0.16) / 0.34) : mix(uS1, uS0, min((t - 0.5) / 0.5, 1.0)); }
void main(){
  vec2 p = a; if (p.y < 0.0) { if (uMirror < 0.5) { o = vec4(uS3, 1.0); return; } p.y = -p.y; }
  float d = distance(p, uSun.xy), t = clamp(mix(p.y / 0.62, d / 0.95, 0.46), 0.0, 1.0) * 11.0, w = fwidth(t); float f = fract(t); t = (floor(t) + smoothstep(1.0 - w * 1.5, 1.0, f)) / 11.0;
  vec3 c = at(t); w = fwidth(d);
  if (uMore.x > 0.0) { vec2 g = floor(p * 46.0), q = fract(p * 46.0) - 0.5; float r = h(g); c += vec3(0.9) * step(0.93, r) * smoothstep(0.14 + w * 20.0, 0.06, length(q - (vec2(h(g + 3.1), h(g + 7.7)) - 0.5) * 0.6)) * uMore.x * smoothstep(0.06, 0.3, p.y); }
  if (uMore.y > 0.0) { float e = 0.0; for (int i = 0; i < 3; i++) { float k = float(i), y = 0.2 + k * 0.085 + sin(p.x * (3.0 + k) + uTime * (0.12 + k * 0.05) + k * 2.0) * 0.05, v = (p.y - y) / (0.16 + k * 0.03); if (v > 0.0 && v < 1.0) e += floor((1.0 - v) * 5.0) / 5.0 * (0.55 + 0.45 * sin(p.x * 23.0 + sin(p.x * 7.0 + uTime * 0.3) * 3.0)); } c = mix(c, mix(vec3(0.25, 1.0, 0.62), vec3(0.62, 0.4, 1.0), clamp(p.y * 1.5 - 0.2, 0.0, 1.0)), clamp(e, 0.0, 1.0) * 0.55 * uMore.y); }
  if (uMore.z > 0.5) { c = mix(c, uSunC, smoothstep(uSun.z * 0.62 + w, uSun.z * 0.62 - w, d)); float k = distance(p, uSun.xy + vec2(0.35, 0.22) * uSun.z * 0.6); c = mix(c, uSunC * 0.9, 0.0 * k); }
  else if (uMore.w < 0.5) { c = mix(c, mix(c, uSunC, 0.4), smoothstep(uSun.z * 1.42 + w, uSun.z * 1.42 - w, d)); c = mix(c, uSunC, smoothstep(uSun.z + w, uSun.z - w, d)); }
  o = vec4(c, 1.0); }`;
const HILL_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 p; layout(location=1) in vec4 c; uniform vec4 uView; uniform float uPan, uFlip, uRise; uniform vec3 uLit, uShade, uHaze; out vec3 vC;
void main(){ gl_Position = vec4((p.x - uPan) * uView.x, (p.y * uRise * uFlip) * uView.y + uView.z, 0.9998, 1.0); vC = mix(c.rgb * mix(uShade, uLit, 0.55), uHaze, c.a); }`;
// Rain, snow and the streaks of a boost: points worked out from their number.
const DROP_VS = `#version 300 es
precision highp float; uniform float uTime, uKind, uAmt; uniform vec2 uMove; uniform vec4 uView; out float k; float h(float n){ return fract(sin(n * 91.3458) * 47453.5453); }
void main(){ float n = float(gl_VertexID / 2), e = float(gl_VertexID % 2), r = h(n + 1.0), q = h(n + 9.7), z = 0.25 + h(n + 4.4) * 0.75; vec2 v; k = z;
  if (uKind > 1.5) { float a = r * 6.283, t = fract(q + uTime * (1.4 + z)), l = 0.45 + t * 1.3; v = vec2(cos(a), sin(a)) * (l + e * 0.34 * (0.3 + t)); k = smoothstep(0.0, 0.3, t) * uAmt; }
  else if (uKind > 0.5) { float t = fract(q + uTime * 0.16 / z + uMove.x * 0.0); v = vec2(fract(r + sin(uTime + n) * 0.01 + uMove.y * 0.3 / z) * 2.4 - 1.2, 1.1 - t * 2.3); v = mix(v, v * (1.0 + uMove.x * 0.5), t); gl_PointSize = uView.w * 0.0055 / z; }
  else { float t = fract(q + uTime * 1.1 / z); v = vec2(fract(r + uMove.y * 0.3 / z) * 2.6 - 1.3, 1.2 - t * 2.5 + e * 0.11 / z); v.x += (v.y) * 0.08; }
  gl_Position = vec4(v, 0.0, 1.0); }`;
const DROP_FS = `#version 300 es
precision mediump float; in float k; uniform vec4 uOut; uniform float uDot; out vec4 o; void main(){ if (uDot > 0.5 && length(gl_PointCoord - 0.5) > 0.5) discard; o = vec4(uOut.rgb, uOut.a * k); }`;

const hash = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const noise = (x, y) => { const i = floor(x), j = floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v); };

// What lies beside the road in one stretch of it: its ground, its water, and what stands there.
const EDGE = [10.2, 13.5, 20, 33, 58, 110, 210, 430];
class Zone {
  constructor(T, from, to, place, prop) {
    const k = LOOKS[place], r = rng(T.seed * 101 + from), sd = T.seed * 13 % 997; this.from = from; this.to = to; this.look = k; this.place = place;
    const wet = [-1, 1].map(() => r() < k.water.chance), turn = k.water.both ? 0 : 60 + r() * 50, N = to - from;
    // Water comes and goes along the road; a place with water on both sides keeps to one at a time now and then.
    const w = (i, side) => { const a = wet[side > 0 ? 1 : 0]; if (!a || k.amp === 0) return 0; const t = noise(i / (turn || 44) + 7, sd + (side > 0 ? 31 : 0)); return clamp((t - (k.water.both ? .3 : .42)) * 7, 0, 1) * min(1, min(i - from, to - i) / 12); };
    const high = (i, side, d) => { const a = w(i, side), q = d < 13 ? 0 : clamp((d - 13) / 90, 0, 1), n = noise(i * SEG / 46, side * d / 46 + sd) * .6 + noise(i * SEG / 150, side * d / 130 + sd * 2) * .9, land = q * k.amp * n * 1.5 + (d > 13 && k.amp ? (noise(i * SEG / 15, side * d / 14 + sd) - .4) * 1.3 * min(1, (d - 13) / 20) : 0) - .12; return d > k.water.from - 8 ? lerp(land, -2.2, a) : lerp(land, -.3, a); };
    this.high = high; this.w = w;
    this.build(T, k, from, to, high, w, sd); this.stand(T, k, from, to, high, w, r, prop);
  }
  build(T, k, from, to, high, w, sd) {
    const N = to - from, kerb = k.kerb.map(rgb), bands = ([a, b], t) => [rgb(a), rgb(mix(b, '#000000', t))], road = bands(k.road, .13), line = rgb(k.line), G = bands(k.ground, .17), F = k.far.map(rgb), WC = rgb(k.water.col);
    const nRoad = 11, per = nRoad * 6, size = 20; const buf = new ArrayBuffer(N * per * size), f = new Float32Array(buf), u = new Uint8Array(buf), b = new Int8Array(buf); let o = 0;
    const X = [-10.2, -HALF, -4.62, -4.34, -.14, .14, 4.34, 4.62, HALF, 10.2], put = (s, x, h, c, mat) => { const p = o * 5, q = o * 20; f[p] = s; f[p + 1] = x; f[p + 2] = h; b[q + 13] = 127; u[q + 16] = c[0]; u[q + 17] = c[1]; u[q + 18] = c[2]; u[q + 19] = mat; o++; };
    for (let i = from; i < to; i++) { const s0 = i * SEG, s1 = s0 + SEG, band = floor(i / 3) % 2, dash = i % 4 < 2, start = T.loop && i < 1;
      for (let j = 0; j < 9; j++) { const edge = j === 0 || j === 8, mid = j === 2 || j === 4 || j === 6; const c = edge ? kerb[floor(i / 2) % 2] : mid && dash ? line : road[band], h = edge ? .03 : 0; put(s0, X[j], h, c, 0); put(s1, X[j], h, c, 0); put(s1, X[j + 1], h, c, 0); put(s0, X[j], h, c, 0); put(s1, X[j + 1], h, c, 0); put(s0, X[j + 1], h, c, 0); }
      for (const sd of [-1, 1]) { const a = sd * 8.5, z = sd * 8.75; put(s0, a, .015, line, 0); put(s1, a, .015, line, 0); put(s1, z, .015, line, 0); put(s0, a, .015, line, 0); put(s1, z, .015, line, 0); put(s0, z, .015, line, 0); } }
    this.road = { data: u, per, step: 1 };
    const STEP = 2, M = ceil(N / STEP), col = EDGE.length - 1, perG = col * 2 * 6, gb = new ArrayBuffer(M * perG * size); { const f = new Float32Array(gb), u = new Uint8Array(gb), b = new Int8Array(gb); let o = 0;
      const P = []; for (let i = 0; i <= M; i++) { const row = []; for (const side of [-1, 1]) for (const d of EDGE) { const at = min(to, from + i * STEP), jog = d > 15 && d < 400 ? (hash(at, side * d) - .5) * d * .18 : 0, x = side * (d + jog); row.push([at * SEG, x, d < 11 ? -.02 : high(at, side, d + jog)]); } P.push(row); }
      const tri = (a, b2, c, q, mat) => { let ux = b2[1] - a[1], uy = b2[2] - a[2], uz = b2[0] - a[0], vx = c[1] - a[1], vy = c[2] - a[2], vz = c[0] - a[0], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1, g = y < 0 ? -127 / l : 127 / l; for (const v of [a, b2, c]) { const p = o * 5, w = o * 20; f[p] = v[0]; f[p + 1] = v[1]; f[p + 2] = v[2]; b[w + 12] = x * g; b[w + 13] = y * g; b[w + 14] = z * g; u[w + 16] = q[0]; u[w + 17] = q[1]; u[w + 18] = q[2]; u[w + 19] = mat; o++; } };
      for (let i = 0; i < M; i++) { const at = from + i * STEP, band = floor(at / 4) % 2; for (let s = 0; s < 2; s++) { const side = s ? 1 : -1; for (let j = 0; j < col; j++) { const J = s * EDGE.length + j, a = P[i][J], b1 = P[i][J + 1], c = P[i + 1][J + 1], d = P[i + 1][J], low = a[2] < -1.9 && b1[2] < -1.9 && c[2] < -1.9 && d[2] < -1.9; let q = low ? WC : j < 2 ? G[band] : F[floor(noise(at * SEG / 70 + 3, side * EDGE[j] / 40 + 9) * 2.99 * 1.0) % F.length]; if (j === 2 && !low) q = mix(G[band], q, .5); const v = low ? 1 : 1 + (hash(at, J) - .5) * .07; q = [min(255, q[0] * v), min(255, q[1] * v), min(255, q[2] * v)]; if ((i + j) % 2) { tri(a, b1, c, q, low ? 40 : 0); tri(a, c, d, q, low ? 40 : 0); } else { tri(a, b1, d, q, low ? 40 : 0); tri(b1, c, d, q, low ? 40 : 0); } } } }
      this.ground = { data: u, per: perG, step: STEP }; }
  }
  stand(T, k, from, to, high, w, r, prop) {
    const by = new Map(), shade = [], add = (name, i, x, h, yaw = 0, size = 1, tint = '#ffffff') => { prop(name); if (!by.has(name)) by.set(name, []); by.get(name).push([i * SEG, x, h, yaw, size, 0, 0, tint]); if (SHADE[name]) shade.push([i * SEG - .25 * size, x + SHADE[name] * size * .45, h + .07, 0, SHADE[name] * size, 0, 0, '#000000']); };
    const pick = (l) => { let t = 0; for (const [, n] of l) t += n; t *= r(); for (const e of l) if ((t -= e[1]) < 0) return e; return l[0]; }, tone = (e) => (e[2] ? e[2][floor(r() * e[2].length)] : '#ffffff'), faceRoad = (side) => side * -.0;
    const big = { cabin: 8, casa: 9, lodge: 10, shack: 8, shop: 8, hut: 7, mudhouse: 9, monte: 12, arches: 7, rorbu: 8, board: 6, windmill: 6, yurt: 6, camel: 3, wiphala: 7, rack: 5, menhir: 6, dome: 46, minaret: 30, pyramid: 60, karst: 46, peak: 80, castle: 130, light: 34, poppies: 4, flock: 14, palm: 4, hay: 3, lamp: 2.2 };
    const spans = []; if (T.loop) { add('gantry', from, 0, 0); for (const s of [-1, 1]) for (let j = 0; j < 4; j++) add('crowd', from + 4 + j * 4, s * 17.5, 0, s * 1.35, 1, ['#ff5a36', '#2fb5a8', '#ffc23a', '#3b6fd6'][j]); }
    for (let i = from + 46 + floor(r() * 40); i < to - 24; i += floor(k.every * (.7 + r() * .6))) { if (abs(T.bend[i]) > BENT) { i -= k.every - 12; i = max(i, from + 1); let g = 0; while (i < to - 24 && abs(T.bend[i]) > BENT && g++ < 90) i++; if (i >= to - 24) break; } add(k.over, i, 0, 0); spans.push(i); }
    const clear = (i, n) => spans.some((q) => abs(q - i) < n);
    for (let i = from; i < to; i++) {
      if (i % 4 === 0 && !clear(i, 6)) for (const s of [-1, 1]) add('post', i, s * 10.9, 0, 0, 1);
      const c = T.bend[i]; if (abs(c) > BENT && i % 4 === 2 && !clear(i, 6)) add(c > 0 ? 'chevron' : 'chevron2', i, c > 0 ? -12.6 : 12.6, 0, 0, 1); // on the outside
      for (const s of [-1, 1]) {
        if (T.loop && i < from + 24) continue; const water = w(i, s);
        if (r() < .4 && !clear(i, 6)) { const e = pick(k.near), d = (big[e[0]] || 2.6), x = 13.6 + d * .55 + (water > .2 ? 0 : r() * r() * 13); if (!(water > .2 && x > k.water.from - 8)) { const turn = ['board', 'lamp', 'chevron', 'wiphala'].includes(e[0]) ? (e[0] === 'lamp' ? (s > 0 ? PI : 0) : 0) : big[e[0]] ? (r() - .5) * .25 : r() * 6.28; add(e[0], i, s * (e[0] === 'lamp' ? 12.2 : x), high(i, s, x) - .05, turn, big[e[0]] ? 1 : .85 + r() * .5, tone(e)); } }
        if (water > .9 && k.wet.length && r() < .2) { const e = pick(k.wet), x = k.water.from + 8 + (big[e[0]] || 3) * .6 + r() * r() * 70; if (w(i - 4, s) > .9 && w(i + 4, s) > .9) add(e[0], i, s * x, -1.9 + (['rorbu', 'hut', 'shack', 'pier'].includes(e[0]) ? .8 : 0), e[0] === 'pier' ? PI / 2 : ['cypress', 'reeds'].includes(e[0]) ? r() * 6 : (r() - .5) * 1.6, .9 + r() * .35, tone(e)); }
        else if (water < .1 && k.far2.length && r() < .25) { const e = pick(k.far2), d = big[e[0]] || 3, x = 34 + d * .6 + r() * 95; add(e[0], i, s * x, high(i, s, x) - .3, big[e[0]] > 5 ? (r() - .5) * .5 : r() * 6.28, e[0] === 'castle' || e[0] === 'peak' ? 1 : 1 + r() * .7, tone(e)); }
      }
    }
    this.props = new Map(); for (const [n, l] of by) this.props.set(n, pack(l)); this.shade = pack(shade);
  }
}
const ceil = Math.ceil, STRIDE = 32;
function pack(l, into) { l.sort((a, b) => a[0] - b[0]); const b = into || new ArrayBuffer(l.length * STRIDE), f = new Float32Array(b), u = new Uint8Array(b); l.forEach((v, i) => { const o = i * 8; f[o] = v[0]; f[o + 1] = v[1]; f[o + 2] = v[2]; f[o + 3] = v[3]; f[o + 4] = v[4]; f[o + 5] = v[5]; f[o + 6] = v[6]; const c = rgb(v[7]); u[i * 32 + 28] = c[0]; u[i * 32 + 29] = c[1]; u[i * 32 + 30] = c[2]; u[i * 32 + 31] = v[8] || 0; }); return { data: u, n: l.length, s: l.map((v) => v[0]) }; }

// The line of the horizon, all the way round, as flat shapes at an angle and a height.
function horizon(look, seed) {
  const r = rng(seed * 77 + 3), v = [], put = (p, c, h) => { const q = rgb(c); for (const [a, y] of p) v.push(a, y, q[0], q[1], q[2], h * 255); }, tri = (a, b, c, col, h) => put([a, b, c], col, h), base = -.02;
  for (const [kind, n, col, haze, lo, hi] of look.horizon) {
    const H = () => lo + (hi - lo) * r(), W = 2 * PI / n;
    for (let i = 0; i < n; i++) {
      const a = (i + r() * .7) * W - PI, h = H(), w = W * (.8 + r() * .5), dark = mix(col, '#20244a', .16), light = mix(col, '#ffffff', .14);
      if (kind === 'round' || kind === 'dune') { const m = 12, top = kind === 'dune' ? .35 : .5; for (let j = 0; j < m; j++) { const f = (t) => { const u = t < top ? t / top : (1 - t) / (1 - top); return [a + (t - .5) * w * 1.7, h * (kind === 'dune' ? u : sin(u * PI / 2) ** 1.3)]; }, p = f(j / m), q = f((j + 1) / m); tri([p[0], base], p, q, j / m < top ? col : dark, haze); tri([p[0], base], q, [q[0], base], j / m < top ? col : dark, haze); } }
      else if (kind === 'peak') { const t = [a, h], b = w * .62, k = .42 + r() * .16; tri([a - b, base], t, [a + b * .1, base], col, haze); tri([a + b * .1, base], t, [a + b, base], dark, haze); const e = h * (1 - k), L = [a - b * k * .96, e], R = [a + b * k * .96, e]; if (look.accent[0] !== '#1f9fb0') { tri(t, L, [a - b * k * .3, e + h * .07], '#f4f8ff', haze * .8); tri(t, [a - b * k * .3, e + h * .07], [a, e - h * .1], '#f4f8ff', haze * .8); tri(t, [a, e - h * .1], [a + b * k * .45, e + h * .06], '#c8d6ee', haze * .8); tri(t, [a + b * k * .45, e + h * .06], R, '#c8d6ee', haze * .8); } }
      else if (kind === 'cone') { const b = w * .4, t = b * .09, e = h * .3; tri([a - b, base], [a - t, h], [a, base], col, haze); tri([a, base], [a - t, h], [a + t, h], col, haze); tri([a, base], [a + t, h], [a + b, base], dark, haze); const s = (k) => b * (1 - k) + t * k, y = h - e, q = y / h; tri([a - t, h], [a + t, h], [a, y - e * .3], '#fff6f4', haze * .75); tri([a - t, h], [a - s(q), y], [a, y - e * .3], '#fff6f4', haze * .75); tri([a + t, h], [a + s(q), y], [a, y - e * .3], '#d8c8dc', haze * .75); }
      else if (kind === 'karst') { const b = w * .34, top = h; const P = [[-1, base], [-.86, top * .55], [-.52, top * .92], [-.05, top], [.45, top * .86], [.8, top * .5], [1, base]].map(([x, y]) => [a + x * b, y]); for (let j = 1; j < P.length - 1; j++) tri(P[0], P[j], P[j + 1], j < 3 ? light : j < 4 ? col : dark, haze); }
      else if (kind === 'trees') { const b = w * .8; for (let j = 0; j < 5; j++) { const t0 = j / 5 * PI, t1 = (j + 1) / 5 * PI; tri([a, h * .3], [a - cos(t0) * b, h * (.3 + sin(t0) * .7)], [a - cos(t1) * b, h * (.3 + sin(t1) * .7)], j < 3 ? col : dark, haze); } tri([a - b * 1.1, base], [a - b * 1.1, h * .5], [a + b * 1.1, base], col, haze); tri([a - b * 1.1, h * .5], [a + b * 1.1, h * .5], [a + b * 1.1, base], col, haze); }
      else if (kind === 'city') { const b = w * .2; tri([a - b, base], [a - b, h * .5], [a + b, h * .5], col, haze); tri([a - b, base], [a + b, h * .5], [a + b, base], col, haze); for (let j = 0; j < 6; j++) { const t0 = j / 6 * PI, t1 = (j + 1) / 6 * PI; tri([a, h * .5], [a - cos(t0) * b * .8, h * (.5 + sin(t0) * .5)], [a - cos(t1) * b * .8, h * (.5 + sin(t1) * .5)], j < 3 ? '#3fb8b4' : '#2c9a9c', haze); } const x = a + b * 1.7; tri([x - .004, base], [x - .003, h * 1.5], [x + .004, base], dark, haze); tri([x - .003, h * 1.5], [x + .003, h * 1.5], [x + .004, base], dark, haze); }
    }
  }
  const hills = v.length / 6, cloud = look.clouds || 0; for (let i = 0; i < cloud; i++) { const a = (i + r() * .6) / cloud * 2 * PI - PI, y = .13 + r() * .24, w = .1 + r() * .12, h = .012 + r() * .008; for (const [dx, dy, k, c] of [[0, 0, 1, .5], [w * .25, h * 1.7, .6, .34], [-w * .3, -h * 1.6, .55, .66]]) { const m = 6, W = w * k, x = a + dx, Y = y + dy, P = []; for (let j = 0; j <= m; j++) { const t = j / m * PI; P.push([x + W - h + sin(t) * h, Y + cos(t) * h]); } for (let j = 0; j <= m; j++) { const t = j / m * PI; P.push([x - W + h - sin(t) * h, Y - cos(t) * h]); } for (let j = 1; j < P.length - 1; j++) tri(P[0], P[j], P[j + 1], '#ffffff', c); } }
  const n = v.length / 6, b = new ArrayBuffer(n * 16), f = new Float32Array(b), u = new Uint8Array(b); for (let i = 0; i < n; i++) { f[i * 4] = v[i * 6]; f[i * 4 + 1] = v[i * 6 + 1]; for (let k = 0; k < 4; k++) u[i * 16 + 12 + k] = v[i * 6 + 2 + k]; } return { data: u, n, hills };
}

// Between two of a place's lights.
const KEYS = ['lit', 'shade', 'sun', 'haze'], f3 = (c) => rgb(c).map((v) => v / 255), blend = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
function light(look, name) { const l = look.lights[name] || look.lights.day; return l.ready ||= { sky: l.sky.map(f3), lit: f3(l.lit), shade: f3(l.shade), sun: f3(l.sun), haze: f3(l.haze), high: l.high, night: l.night, moon: l.moon || 0, stars: l.stars || (l.night > .9 ? .8 : 0), aurora: l.aurora || 0, dull: l.dull || 0 }; }
export function mood(a, b, t) { return { sky: a.sky.map((c, i) => blend(c, b.sky[i], t)), lit: blend(a.lit, b.lit, t), shade: blend(a.shade, b.shade, t), sun: blend(a.sun, b.sun, t), haze: blend(a.haze, b.haze, t), high: a.moon !== b.moon ? (t < .5 ? lerp(a.high, -.12, t * 2) : lerp(-.12, b.high, t * 2 - 1)) : lerp(a.high, b.high, t), night: lerp(a.night, b.night, t), moon: t < .5 ? a.moon : b.moon, stars: lerp(a.stars, b.stars, t), aurora: lerp(a.aurora, b.aurora, t), dull: lerp(a.dull, b.dull, t) }; }

export class Scene {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('no WebGL 2'); this.canvas = canvas; this.w = this.h = 0;
    const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
    this.pFlat = prog(FLAT_VS, ROAD_FS); this.pProp = prog(PROP_VS, FS); this.pFade = prog(PROP_VS, FADE_FS); this.pFloor = prog(FLAT_VS, ROAD_FS); this.pSky = prog(SKY_VS, SKY_FS); this.pHill = prog(HILL_VS, FS); this.pDrop = prog(DROP_VS, DROP_FS);
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, NODES, 1, 0, gl.RGBA, gl.FLOAT, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.nodes = new Float32Array(NODES * 4); this.meshes = new Map(); this.live = gl.createBuffer(); this.liveData = new ArrayBuffer(STRIDE * 400); this.none = gl.createVertexArray();
    this.pan = 0; this.pitch = 0; this.turn = 0; this.puffs = []; this.cam = { s: 0, x: 0, y: 0, lean: 0, shake: 0, far: 0 }; this.time = 0; for (const id of MODELS) this.mesh(id, () => carMesh(id)); for (const n of ['sun', 'puff', 'flame', 'shade', 'gate']) this.prop(n);
  }
  buffer(data) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }
  // A mesh ready to be drawn many times over: one vertex array, whose per-instance part is pointed anew for each draw.
  mesh(name, make) { if (this.meshes.has(name)) return this.meshes.get(name); const gl = this.gl, m = make(), vao = gl.createVertexArray(); gl.bindVertexArray(vao); this.buffer(m.data()); this.layout(); for (const l of [3, 4, 5]) { gl.enableVertexAttribArray(l); gl.vertexAttribDivisor(l, 1); } const e = { vao, n: m.count }; gl.bindVertexArray(null); this.meshes.set(name, e); return e; }
  prop(name) { return this.mesh(name, () => { const m = new Mesh(name.length * 7 + 1); PROPS[name](m, m.r); return m; }); }
  layout() { const gl = this.gl; for (const [l, n, t, norm, o] of [[0, 3, gl.FLOAT, false, 0], [1, 3, gl.BYTE, true, 12], [2, 4, gl.UNSIGNED_BYTE, true, 16]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, t, norm, 20, o); } }

  // The road of a race. Its stretches are made when they come near, so an endless one costs no more.
  load(T, ev, wanted) { for (const z of this.zones || []) this.drop(z); this.T = T; this.ev = ev; this.zones = []; this.hills?.forEach((h) => this.gl.deleteBuffer(h.b)); this.hills = new Map(); this.pan = 0; this.cam.lean = 0; this.puffs = []; this.fadeFrom = null; this.need(0); }
  drop(z) { const gl = this.gl; for (const k of [z.road, z.ground]) { gl.deleteBuffer(k.b); gl.deleteVertexArray(k.vao); } for (const p of z.props.values()) gl.deleteBuffer(p.b); gl.deleteBuffer(z.shade.b); }
  need(s) {
    const T = this.T, Z = T.zones, at = T.loop ? 0 : s / SEG; let now = 0; for (let i = 0; i < Z.length; i++) { const from = Z[i].from, to = Z[i + 1]?.from ?? T.N; if (from <= at) now = i; if (to < at - 20 || from > at + (this.zones.length ? 330 : 420) || this.zones.some((z) => z.from === from)) continue;
      const gl = this.gl, z = new Zone(T, from, to, idOf(Z[i].place), (n) => this.prop(n)); for (const k of [z.road, z.ground]) { k.vao = gl.createVertexArray(); gl.bindVertexArray(k.vao); k.b = this.buffer(k.data); this.layout(); gl.bindVertexArray(null); k.data = null; } for (const p of [...z.props.values(), z.shade]) { p.b = this.buffer(p.data); p.data = null; } this.zones.push(z); if (this.zones.length > 2) break; }
    for (const z of [...this.zones]) if (!T.loop && z.to < at - 20) { this.drop(z); this.zones.splice(this.zones.indexOf(z), 1); } return now;
  }
  horizonOf(place) { let h = this.hills.get(place); if (!h) { const gl = this.gl; h = horizon(LOOKS[place], this.T.seed + place.length); h.vao = gl.createVertexArray(); gl.bindVertexArray(h.vao); h.b = this.buffer(h.data); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 16, 12); gl.bindVertexArray(null); this.hills.set(place, h); } return h; }

  resize(dpr) { const c = this.canvas, w = round(c.clientWidth * dpr), h = round(c.clientHeight * dpr); if (w !== c.width || h !== c.height) { c.width = w; c.height = h; } this.w = w; this.h = h; }
  puff(s, x, h, vs, vx, vh, size, life, tint, kind = 'puff') { if (this.puffs.length < 90) this.puffs.push({ s, x, h, vs, vx, vh, size, life, t: 0, tint, kind }); }

  // view: { s, x, v, look: how far along the light is (0..1), cars, tokens, gates, boost, off, calm }
  draw(view, dt) {
    const gl = this.gl, T = this.T, cam = this.cam; this.time += dt; const now = this.need(view.s), place = idOf(T.zones[now].place), L = LOOKS[place]; if (this.w < 2) return;
    // Light, blending over a border when the road crosses one.
    const [a, b] = this.ev.light, want = mood(light(L, a), light(L, b), clamp(view.look, 0, 1)); if (this.at && this.at !== place) { this.fadeFrom = { m: this.now, place: this.at, t: 0 }; } this.at = place; let M = want; if (this.fadeFrom) { const f = this.fadeFrom; f.t += dt / 2.2; if (f.t >= 1) this.fadeFrom = null; else M = mood(f.m, want, f.t * f.t * (3 - 2 * f.t)); } if (!this.fadeFrom) this.now = M;
    // The eye sits behind the car, lower and further back as it goes faster.
    const portrait = this.h > this.w * 1.05, boost = cam.far += ((view.boost ? 1 : 0) - cam.far) * min(1, dt * 4), back = (portrait ? 9.6 : 7.6) + boost * 2.6 + (view.back || 0), fast = clamp((view.v - 60) / 90, 0, 1), s = view.s - back; cam.x += (view.x * .82 - cam.x) * min(1, dt * 9 + (view.snap ? 1 : 0));
    const base = floor(s / SEG) - BACK, Y = (i) => { if (T.loop) { const k = floor(i / T.N); return T.y[i - k * T.N]; } return T.y[clamp(i, 0, T.N)]; }, u = s / SEG, i0 = floor(u), yr = lerp(Y(i0), Y(i0 + 1), u - i0), car = view.s / SEG, j0 = floor(car), yc = lerp(Y(j0), Y(j0 + 1), car - j0);
    // How far the road has swung at each piece, from the eye outwards and a little way back.
    // The eye turns a little into the bend, so the way out of it comes into view.
    this.turn = view.snap ? 0 : this.turn + (bendAt(T, view.s + 45) * 11 - this.turn) * min(1, dt * 4); const N = this.nodes, set = (i, x) => { N[i * 4] = x - this.turn * ((base + i) * SEG - view.s); N[i * 4 + 1] = Y(base + i) - yc; }; { let k = i0 - base, x = 0, d = 0, c = bendAt(T, i0 * SEG), t = s - i0 * SEG; set(k, c * t * t / 2); d = c * (SEG - t); x = c * (SEG - t) ** 2 / 2; for (let i = k + 1; i < NODES; i++) { set(i, x); const q = bendAt(T, (base + i) * SEG); x += d * SEG + q * SEG * SEG / 2; d += q * SEG; } d = -c * t; x = c * t * t / 2; for (let i = k - 1; i >= 0; i--) { const q = bendAt(T, (base + i) * SEG); x += -d * SEG + q * SEG * SEG / 2; d -= q * SEG; set(i, x); } }
    gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NODES, 1, gl.RGBA, gl.FLOAT, N);
    this.pan += bendAt(T, view.s) * view.v * dt * .4; const slope = (Y(j0 + 4) - Y(j0 - 1)) / (5 * SEG); this.pitch += (slope - this.pitch) * min(1, dt * 5);
    cam.shake = max(0, cam.shake - dt * 2.2); const sh = view.calm ? 0 : cam.shake ** 2, t = this.time, high = (portrait ? 3.3 : 2.45) + (view.up || 0) * .5 + sin(t * 47) * sh * .5 + (view.calm ? 0 : sin(t * 71) * .012 * (fast + boost * 2)) + (view.off && !view.calm ? sin(t * 61) * .07 * min(1, view.v / 30) : 0) + (view.high || 0);
    const asp = this.w / this.h, fy = portrait ? max(1.14, 2 * asp) * (1 - fast * .08 - boost * .12) : 1.72 * (1 - fast * .14 - boost * .16), fx = fy / asp, pitch = -.045 + this.pitch * .5 - (portrait ? .07 : 0) + (view.pitch || 0), roll = view.calm ? 0 : cam.lean += ((view.lean || 0) * .07 - cam.lean) * min(1, dt * 5);
    const P = persp(fx, fy, .6, FAR + 160), VP = mul(P, mul(rotZ(roll), rotX(pitch))), hor = -tan(pitch) * fy, V = [fx, fy, hor, this.h];
    const mirror = L.mirror && !this.fadeFrom ? 1 : 0, sunX = clamp(-.3 * sin(this.pan * .5) + (portrait ? .0 : .16), -.5, .5), sunH = view.sunH ?? M.high, E = { M, V, VP, base: base * SEG, s, x: cam.x + sin(t * 39) * sh * .3, y: high, mirror, beam: [back + 1.5, view.x - cam.x, 0] };
    gl.viewport(0, 0, this.w, this.h); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT); gl.depthFunc(gl.LEQUAL);

    // Cars, tokens and smoke change every frame, so they share one buffer written anew.
    const live = this.moving(view, M, t);
    const all = (flip) => { this.use(this.pProp, E, flip); this.standing(E, s); this.things(live); };
    const floorOf = (p, alpha) => { this.use(p, E, 1); if (alpha) gl.uniform1f(p.u.uAlpha, alpha); this.strips('ground', p, s); };
    if (mirror) { this.hillsOf(E, place, -1); all(-1); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); this.skyOf(E, sunX, sunH, 1); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND); floorOf(this.pFloor, .66); gl.disable(gl.BLEND); }
    this.use(this.pFlat, E, 1); this.strips('road', this.pFlat, s); all(1); if (!mirror) { this.use(this.pFlat, E, 1); this.strips('ground', this.pFlat, s); }
    // Shadows lie on the ground, and the sky is painted last, only where it shows.
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); this.use(this.pFade, E, 1); gl.uniform1f(this.pFade.u.uAlpha, .3 - M.night * .12); gl.uniform3f(this.pFade.u.uHaze, ...M.haze); for (const z of this.zones) this.batch('shade', z.shade, s); this.things(live, true); gl.disable(gl.BLEND); gl.depthMask(true);
    this.hillsOf(E, place, 1); if (!mirror) this.skyOf(E, sunX, sunH, 0);
    this.drops(view, V, M, t); gl.depthMask(true); gl.bindVertexArray(null); this.view = { fx, fy, VP };
  }
  use(p, E, flip) { const gl = this.gl, u = p.u; gl.useProgram(p.p); gl.uniformMatrix4fv(u.uVP, false, E.VP); gl.uniform1f(u.uBase, E.base); gl.uniform1f(u.uCamS, E.s); gl.uniform3f(u.uCam, E.x, E.y, 0); gl.uniform1f(u.uTime, this.time % 1000); gl.uniform1f(u.uFlip, flip); gl.uniform3fv(u.uLit, E.M.lit); gl.uniform3fv(u.uShade, E.M.shade); gl.uniform3fv(u.uHaze, E.M.haze); gl.uniform4f(u.uMood, E.M.night, 0, 0, 0); const floor = p === this.pFlat || p === this.pFloor; gl.uniform3f(u.uBeam, E.beam[0], E.beam[1], floor ? 1 : 0); if (floor) { gl.uniform1f(u.uNight, E.M.night); gl.uniform1f(u.uAlpha, 1); } if (u.uOut) gl.uniform4f(u.uOut, 0, 0, 0, 0); gl.uniform1f(u.uAdd, 0); this.cur = p; }
  // Each lap is the same lap further on: draw whichever copies of it can be seen.
  laps(s, f) { const T = this.T; if (!T.loop) return f(0, s - 14, s + FAR); for (let k = floor((s - 14) / T.L); k <= floor((s + FAR) / T.L); k++) f(k * T.L, s - 14 - k * T.L, s + FAR - k * T.L); }
  strips(what, p, s) { const gl = this.gl; for (const z of this.zones) { const q = z[what]; gl.bindVertexArray(q.vao); this.laps(s, (add, a, b) => { const M = ceil((z.to - z.from) / q.step), i = clamp(floor((a / SEG - z.from) / q.step), 0, M), j = clamp(ceil((b / SEG - z.from) / q.step), 0, M); if (j <= i) return; gl.uniform1f(p.u.uAdd, add); gl.drawArrays(gl.TRIANGLES, i * q.per, (j - i) * q.per); }); } }
  batch(name, q, s) { const S = q.s; if (!S.length) return; this.laps(s, (add, a, b) => { let i = find(S, a - 12), j = find(S, b); if (j > i) this.inst(name, q.b, i, j - i, add); }); }
  inst(name, b, first, n, add) { const gl = this.gl, m = this.meshes.get(name), o = first * STRIDE; gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, STRIDE, o); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, STRIDE, o + 12); gl.vertexAttribPointer(5, 4, gl.UNSIGNED_BYTE, true, STRIDE, o + 28); gl.uniform1f(this.cur.u.uAdd, add); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, n); }
  standing(E, s) { for (const z of this.zones) for (const [n, q] of z.props) this.batch(n, q, s); }
  moving(view, M, t) {
    const by = new Map(), add = (n, v) => { if (!by.has(n)) by.set(n, []); by.get(n).push(v); }, shade = [];
    for (const c of view.cars) { const d = c.s - view.s; if (d < -16 || d > FAR - 40) continue; add(c.model, [c.s, c.x, c.h || 0, c.yaw || 0, 1, c.pitch || 0, c.roll || 0, c.paint, c.brake ? 255 : 60]); shade.push([c.s, c.x + .35, .05, 0, 1.55, 0, 0, '#000000']); if (c.boost) add('flame', [c.s - 2.2 * Math.cos(c.yaw || 0), c.x - 2.2 * Math.sin(c.yaw || 0), .42 + (c.h || 0), c.yaw || 0, 1 + sin(t * 70 + c.x) * .25, 0, 0, '#ffffff']); }
    for (const k of view.tokens || []) add('sun', [k.s, k.x, sin(t * 3 + k.s) * .1, t * 2.6 + k.s, 1, 0, 0, '#ffffff']); for (const g of view.gates || []) add('gate', [g, 0, 0, 0, 1, 0, 0, '#ffffff']);
    for (const p of this.puffs) { p.t += view.dt; const k = p.t / p.life; if (k >= 1) continue; p.s += p.vs * view.dt; p.x += p.vx * view.dt; p.h = max(.1, p.h + p.vh * view.dt); add(p.kind, [p.s, p.x, p.h, p.t * 3, p.size * (p.kind === 'puff' ? .5 + k : 1) * (1 - k * k), 0, 0, p.tint]); } this.puffs = this.puffs.filter((p) => p.t < p.life);
    if (view.flies) for (let i = 0; i < 26; i++) { const q = hash(i, 3), s0 = view.s + ((q * 120 - view.s * .0 + i * 4.3) % 110), side = i % 2 ? 1 : -1; add('puff', [s0, side * (11 + hash(i, 5) * 14) + sin(t * .9 + i) * 1.5, 1.6 + sin(t * 1.3 + i * 2) * 1.1, 0, .12 + .1 * max(0, sin(t * 2.4 + i * 3)), 0, 0, '#fff3a0']); }
    if (shade.length) by.set('shade', shade); const out = [], all = new Uint8Array(this.liveData); let o = 0; for (const [n, l] of by) { const take = l.slice(0, 400 - o); if (!take.length) break; all.set(pack(take).data, o * STRIDE); out.push([n, o, take.length]); o += take.length; }
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.live); gl.bufferData(gl.ARRAY_BUFFER, all.subarray(0, o * STRIDE), gl.DYNAMIC_DRAW); return out;
  }
  things(l, shade) { for (const [n, o, c] of l) if ((n === 'shade') === !!shade) this.inst(n, this.live, o, c, 0); }
  hillsOf(E, place, flip) { const gl = this.gl, p = this.pHill, f = this.fadeFrom; gl.useProgram(p.p); gl.uniform4fv(p.u.uView, E.V); gl.uniform1f(p.u.uFlip, flip); gl.uniform4f(p.u.uOut, 0, 0, 0, 0); gl.uniform3fv(p.u.uLit, E.M.lit); gl.uniform3fv(p.u.uShade, E.M.shade); gl.uniform3fv(p.u.uHaze, E.M.haze); const one = (place, rise) => { const h = this.horizonOf(place); gl.bindVertexArray(h.vao); gl.uniform1f(p.u.uRise, rise); const a = ((this.pan * .42 % (2 * PI)) + 2 * PI) % (2 * PI); gl.depthFunc(gl.ALWAYS); gl.depthFunc(gl.LEQUAL); for (const k of a > PI ? [0, -2 * PI] : a < 2 ? [0, 2 * PI] : [0]) { gl.uniform1f(p.u.uPan, a + k); gl.drawArrays(gl.TRIANGLES, 0, h.hills); if (!E.M.dull) gl.drawArrays(gl.TRIANGLES, h.hills, h.n - h.hills); } }; if (f) { const k = f.t; one(k < .5 ? f.place : place, k < .5 ? 1 - k * 2 : k * 2 - 1); } else one(place, 1); }
  skyOf(E, x, h, mirror) { const gl = this.gl, p = this.pSky, u = p.u, M = E.M; gl.useProgram(p.p); gl.bindVertexArray(this.none); gl.uniform4fv(u.uView, E.V); M.sky.forEach((c, i) => gl.uniform3fv(u['uS' + i], c)); gl.uniform3fv(u.uSunC, M.sun); gl.uniform3f(u.uSun, x, h, .085); gl.uniform4f(u.uMore, M.stars, M.aurora, M.moon, M.dull > .5 ? 1 : 0); gl.uniform1f(u.uTime, this.time % 1000); gl.uniform1f(u.uMirror, mirror); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  drops(view, V, M, t) { const gl = this.gl, p = this.pDrop, ev = this.ev, go = (kind, n, mode, col, amt = 1) => { gl.useProgram(p.p); gl.bindVertexArray(this.none); gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.uniform1f(p.u.uTime, t % 100); gl.uniform1f(p.u.uKind, kind); gl.uniform1f(p.u.uAmt, amt); gl.uniform1f(p.u.uDot, mode === gl.POINTS ? 1 : 0); gl.uniform2f(p.u.uMove, view.v / 90, this.pan); gl.uniform4f(p.u.uView, V[0], V[1], V[2], this.h); gl.uniform4f(p.u.uOut, ...col); gl.drawArrays(mode, 0, n); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); }; if (ev.wet) go(0, 420, gl.LINES, [.86, .93, .95, .42]); if (ev.snow) go(1, 480, gl.POINTS, [1, 1, 1, .85]); const rush = max(this.cam.far, clamp((view.v - 105) / 90, 0, .4)); if (rush > .05 && !view.calm) go(2, this.cam.far > .05 ? 130 : 60, gl.LINES, [1, .97, .88, .4], rush); }
}
const find = (S, v) => { let a = 0, b = S.length; while (a < b) { const m = a + b >> 1; if (S[m] < v) a = m + 1; else b = m; } return a; };
const IDS = Object.keys(LOOKS), idOf = (p) => (typeof p === 'number' ? IDS[p] : p);
const persp = (fx, fy, n, f) => [fx, 0, 0, 0, 0, fy, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0];
const mul = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[i * 4 + j] += b[i * 4 + k] * a[k * 4 + j]; return o; };
const rotX = (t) => { const c = cos(t), s = sin(t); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1]; }, rotZ = (t) => { const c = cos(t), s = sin(t); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
