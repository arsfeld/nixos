// How everything looks: one family of materials that share their light, the baked models, and the
// final pass with its glow. Colours are kept squared-ish (linear enough) and come out through tone().
import * as T from './three.module.min.js';
export { T };
const V3 = T.Vector3, C = (h) => { const c = new T.Color(h); return new V3(c.r, c.g, c.b); }; // three turns hex into linear
export const U = {
  uSun: { value: new V3(.5, .8, .4).normalize() }, uSunC: { value: new V3(1.5, 1.32, 1.04) }, uSky: { value: new V3(.66, .78, .95) }, uLow: { value: new V3(.36, .3, .5) }, uRim: { value: new V3(.4, .48, .62) },
  uFog: { value: new V3(.6, .7, .9) }, uFogK: { value: .006 }, uT: { value: 0 }, uHero: { value: new V3() }, uUp: { value: new V3(0, 1, 0) }, uBlob: { value: 1 }, uEye: { value: new V3() }, uWind: { value: 1 },
  uNoise: { value: null }, uKA: { value: [...Array(14)].map(() => new V3(1, 1, 1)) }, uKB: { value: [...Array(14)].map(() => new V3(1, 1, 1)) }, uKC: { value: [...Array(14)].map(() => new V3(1, 1, 1)) }, uBeat: { value: new T.Vector2(1, 0) }, uEcho: { value: new T.Vector4(0, 0, 0, -1) }, uPost: { value: 0 }, // 1 when alpha carries the glow to Post
};

// Tiling noise: r soft clouds, g distance to cell edges, b fine grain, a brushed strokes.
function noiseTexture(n = 256) {
  let s = 7; const R = () => ((s = Math.imul(s ^ (s >>> 15), 1 | s) + 0x6D2B79F5 | 0), ((s ^ (s >>> 14)) >>> 0) / 4294967296);
  const layer = (g) => { const L = Float32Array.from({ length: g * g }, R), f = (t) => t * t * (3 - 2 * t); return (x, y) => { x = x / n * g; y = y / n * g; const i = x | 0, j = y | 0, u = f(x - i), v = f(y - j), at = (a, b) => L[(a % g) + (b % g) * g]; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; }; };
  const a = [4, 8, 16, 32, 64].map(layer), b = layer(128), st = layer(64), q = 9, pts = [...Array(q * q)].map(() => [R(), R()]), d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0, w = .5; for (const f of a) { v += f(x, y) * w; w *= .5; } const cx = x / n * q, cy = y / n * q, i = cx | 0, j = cy | 0; let f1 = 9, f2 = 9; for (let m = -1; m < 2; m++) for (let k = -1; k < 2; k++) { const p = pts[((i + k + q) % q) + ((j + m + q) % q) * q], e = Math.hypot(i + k + p[0] - cx, j + m + p[1] - cy); if (e < f1) { f2 = f1; f1 = e; } else if (e < f2) f2 = e; }
    const o = (x + y * n) * 4; d[o] = Math.min(255, Math.max(0, (v / .97 - .5) * 1.7 + .5) * 255); d[o + 1] = Math.min(1, (f2 - f1) * 1.6) * 255; d[o + 2] = (b(x, y) * .5 + R() * .5) * 255; d[o + 3] = (st(x, (y * .125) % n) * .65 + st((x + 77) % n, (y * .25) % n) * .35) * 255;
  }
  const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = Pace.weak ? 1 : 4; t.needsUpdate = true; return t;
}

const LIGHT = `
uniform vec3 uSun, uSunC, uSky, uLow, uRim, uFog, uHero, uUp, uEye; uniform float uFogK, uT, uBlob, uPost;
vec3 tone(vec3 c){ c = 1. - exp(-c * 1.02); c = mix(c, c * c * (3. - 2. * c), .38); float l = dot(c, vec3(.3, .55, .15)); return sqrt(max(vec3(0.), mix(vec3(l), c, 1.12))); }
// alb: colour; ao: crease shade; sh: sunlight that arrives
vec3 lit(vec3 alb, vec3 n, vec3 v, float ao, float sh, float gloss){
  float nl = dot(n, uSun), s = smoothstep(-.12, .55, nl) * sh, up = dot(n, uUp) * .5 + .5, nv = max(dot(n, v), 0.);
  vec3 amb = mix(uLow, uSky, up * up * .6 + up * .4);
  vec3 c = alb * (amb * ao * (.55 + .45 * ao) + uSunC * s * (.45 + .55 * ao));
  c += alb * alb * uSunC * .35 * smoothstep(-.35, .1, nl) * (1. - smoothstep(.1, .5, nl)) * ao * sh; // light let through at the edge of shade
  float f = 1. - nv; c += uRim * f * f * f * (.25 + .75 * up) * ao * (.35 + .65 * sh) * .55;
  if (gloss > .01) { vec3 r = reflect(-v, n); float ru = dot(r, uUp); vec3 env = mix(uLow * .6, uSky * 1.25, smoothstep(-.35, .5, ru)) + uSunC * .5 * smoothstep(.1, .55, ru) * (1. - smoothstep(.55, .8, ru)) * .5; float h = max(dot(r, uSun), 0.); c = mix(c, c * .55 + env * mix(vec3(.5), alb * 1.5, .6) * ao, gloss * (.3 + .5 * f)); c += uSunC * pow(h, 42.) * gloss * sh * .9; }
  return c;
}
vec3 haze(vec3 c, float d){ return mix(c, uFog, 1. - exp(-d * uFogK)); }
`;
const SHADOW_V = `#include <common>\n#include <shadowmap_pars_vertex>\n`, SHADOW_F = `#include <common>\n#include <packing>\n#include <lights_pars_begin>\n#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>\n`;

// Options: skin, inst, sway (plants), fade (steps out of the camera's way), own (a colour of its own)
export function clay({ skin, inst, sway, fade, own, flat } = {}) {
  const uniforms = { ...T.UniformsUtils.clone(T.UniformsLib.lights), ...U, uTint: { value: new V3(1, 1, 1) }, uFlash: { value: 0 }, uAlpha: { value: 1 }, uGlowK: { value: 1 } };
  const m = new T.ShaderMaterial({
    uniforms, lights: true, defines: { ...(sway && { SWAY: '' }), ...(fade && { FADE: '' }), ...(own && { OWN: '' }), ...(flat && { FLATTEN: '' }) },
    vertexShader: `${SHADOW_V}
#include <skinning_pars_vertex>
attribute vec4 aCol; attribute vec2 aMat; varying vec3 vC, vN, vW; varying vec3 vM; uniform float uT, uWind; uniform vec3 uHero;
#ifdef OWN
attribute vec3 aOwn;
#endif
void main(){
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  mat4 M = modelMatrix;
  #ifdef USE_INSTANCING
  M = modelMatrix * instanceMatrix;
  #endif
  vec4 worldPosition = M * vec4(transformed, 1.);
  #ifdef SWAY
  { vec3 up = normalize(M[1].xyz), o = M[3].xyz; float h = position.y; float w = sin(uT * 1.7 + dot(o, vec3(.7, .5, .9))) * .5 + sin(uT * 2.9 + dot(o, vec3(1.9, 1.1, .4))) * .3; vec3 side = normalize(M[0].xyz); worldPosition.xyz += side * w * h * h * .035 * uWind; }
  #endif
  #ifdef FLATTEN
  { vec3 up = normalize(M[1].xyz), d = M[3].xyz - uHero; d -= up * dot(d, up); float q = length(d); worldPosition.xyz += d / max(q, .01) * smoothstep(.95, .25, q) * position.y * .8; }
  #endif
  vec3 transformedNormal = normalize(mat3(M) * objectNormal);
  #ifdef FLATTEN
  transformedNormal = normalize(mix(transformedNormal, normalize(M[1].xyz), .72));
  #endif
  vN = transformedNormal; vW = worldPosition.xyz; vC = aCol.rgb * aCol.rgb; vM = vec3(aCol.a, aMat);
  #ifdef FLATTEN
  vC *= 1.25; vM.x = mix(1., vM.x, .5);
  #endif
  #ifdef OWN
  vC *= aOwn;
  #endif
  { vec3 keep = transformedNormal; transformedNormal = normalize((viewMatrix * vec4(keep, 0.)).xyz);
  #include <shadowmap_vertex>
  }
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}`,
    fragmentShader: `${SHADOW_F}${LIGHT}
varying vec3 vC, vN, vW, vM; uniform vec3 uTint; uniform float uFlash, uAlpha, uGlowK;
float dith(vec2 p){ return fract(52.9829189 * fract(dot(floor(p), vec2(.06711056, .00583715)))); }
void main(){
  vec3 e = uEye - vW; float d = length(e); vec3 v = e / d;
  #ifdef FADE
  { vec3 a = uHero + uUp * .7 - uEye; float l = length(a), t = dot(vW - uEye, a / l); float off = length(vW - uEye - a / l * t); float k = max(smoothstep(1.9, .7, off) * step(t, l - .8), smoothstep(3., 1.2, d)); if (k * .96 > dith(gl_FragCoord.xy)) discard; }
  #endif
  if (uAlpha < .99 && uAlpha < dith(gl_FragCoord.xy)) discard;
  float sh = getShadowMask(); vec3 alb = vC * uTint; float glow = vM.y * uGlowK;
  vec3 c = lit(alb, normalize(vN), v, vM.x, sh, vM.z); c = mix(c, alb * 1.5 + .03, min(glow, 1.) * .85); c = mix(c, vec3(1.3, 1.15, 1.), uFlash);
  c = haze(c, d); gl_FragColor = vec4(tone(c), mix(1., max(glow * .7, uFlash * .5), uPost));
}` });
  return m;
}

// The ground itself. Each vertex says what it is (aKind.x), how steep (aKind.y), and its tint and shade.
export const KIND = { ground: 0, stone: 1, plank: 2, panel: 3, lava: 4, ice: 5, cloud: 6, plate: 7, weave: 8, water: 9, trim: 10, echo: 11, belt: 12, flip: 13 };
export function terrain({ see } = {}) {
  const uniforms = { ...T.UniformsUtils.clone(T.UniformsLib.lights), ...U, uGhost: { value: 1 } };
  return new T.ShaderMaterial({
    uniforms, lights: true, transparent: !!see, defines: { ...(Pace.weak ? { WEAK: '' } : {}), ...(see && { SEE: '' }) },
    vertexShader: `${SHADOW_V}
attribute vec4 aCol; attribute vec3 aKind; varying vec4 vC; varying vec3 vN, vW, vP, vO; varying vec3 vK; varying vec2 vUv;
void main(){
  vec3 transformedNormal = normalize(mat3(modelMatrix) * normal); vec4 worldPosition = modelMatrix * vec4(position, 1.);
  vN = transformedNormal; vO = normal; vW = worldPosition.xyz; vP = position; vC = vec4(aCol.rgb * aCol.rgb, aCol.a); vK = aKind; vUv = uv;
  transformedNormal = normalize((viewMatrix * vec4(transformedNormal, 0.)).xyz);
  #include <shadowmap_vertex>
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}`,
    fragmentShader: `${SHADOW_F}${LIGHT}
varying vec4 vC; varying vec3 vN, vW, vP, vO, vK; varying vec2 vUv; uniform sampler2D uNoise; uniform vec3 uKA[14], uKB[14], uKC[14]; uniform vec2 uBeat; uniform vec4 uEcho; uniform float uGhost;
vec4 tri(vec3 p, vec3 w){ return texture2D(uNoise, p.yz) * w.x + texture2D(uNoise, p.zx) * w.y + texture2D(uNoise, p.xy) * w.z; }
void main(){
  vec3 e = uEye - vW; float d = length(e); vec3 v = e / d, n = normalize(vN), o = normalize(vO); int k = int(vK.x + .5); float slope = vK.y, gloss = 0., glow = 0., ao = vC.a, alpha = 1.;
  vec3 A = uKA[k], B = uKB[k], K = uKC[k], w = pow(abs(o), vec3(4.)); w /= w.x + w.y + w.z; float sh = getShadowMask(); vec3 c;
  if (k == 0) {
    vec4 N = tri(vP * .11, w);
    #ifdef WEAK
    vec4 F = N.gbar;
    #else
    vec4 F = tri(vP * .43, w);
    #endif
    float m = smoothstep(.38, .62, N.r + (F.a - .5) * .25); c = mix(A, B, m); c *= .86 + .3 * F.a; c = mix(c, K, smoothstep(.66, .74, N.r + (F.b - .5) * .12) * .5);
    float cl = smoothstep(.86, .7, slope + (F.r - .5) * .16); vec3 rock = mix(uKA[1], uKB[1], F.r) * (.7 + .45 * smoothstep(.0, .35, F.g)); c = mix(c, rock, cl); ao *= mix(1., .9, cl);
    n = normalize(n + (F.rba - .5) * .16);
  } else if (k == 1) {
    vec4 N = tri(vP * .16, w), F = tri(vP * .5, w); float cr = smoothstep(.0, .22, N.g); c = mix(A, B, N.r * .6 + F.r * .4) * (.66 + .34 * cr) * (.85 + .3 * F.b); c = mix(c, K, smoothstep(.75, .95, slope) * smoothstep(.45, .62, N.r) * .85); n = normalize(n + (F.rba - .5) * .2);
  } else if (k == 2) {
    vec2 q = vec2(vUv.x * 1.7, vUv.y * .5); float r = floor(q.x), off = fract(r * .37) ; vec2 f = vec2(fract(q.x), fract(q.y + off)); vec4 N = texture2D(uNoise, vec2(vUv.x * .5 + r * .13, vUv.y * .06 + off)); c = mix(A, B, fract(r * .618 + floor(q.y + off) * .37) * .7 + N.a * .45); float gap = smoothstep(.0, .07, f.x) * smoothstep(1., .93, f.x) * smoothstep(0., .025, f.y) * smoothstep(1., .975, f.y); c *= .45 + .55 * gap; c *= .85 + N.r * .3;
  } else if (k == 3) {
    vec2 q = fract(vUv * .5), f = min(q, 1. - q); float e1 = smoothstep(.0, .03, min(f.x, f.y)), riv = smoothstep(.045, .03, length(f - .11)); vec4 N = texture2D(uNoise, vUv * .11); vec2 id = floor(vUv * .5); c = mix(A, B, fract(dot(id, vec2(.618, .38))) * .5 + N.r * .5) * (.5 + .5 * e1); c = mix(c, K, riv); c *= .85 + .3 * N.a; gloss = .55 * e1; n = normalize(n + (N.rba - .5) * .06);
  } else if (k == 4) {
    vec3 q = vP * .13; float t = uT * .03; vec4 N = tri(q + vec3(t, -t * .6, t * .4), w), F = tri(q * 2.3 - vec3(t * 1.3), w); float h = N.r * .6 + F.r * .4; float crust = smoothstep(.5, .66, h); c = mix(mix(K, A, smoothstep(.2, .5, h)), B, crust); glow = 1. - crust * .8;
  } else if (k == 5) {
    vec4 N = tri(vP * .09, w), F = tri(vP * .33, w); c = mix(A, B, smoothstep(.3, .7, N.r)); float cr = smoothstep(.06, .0, N.g); c = mix(c, K, cr * .7 + smoothstep(.62, .8, F.r) * .35); gloss = .95; n = normalize(n + (F.rba - .5) * .07);
    float cl = smoothstep(.75, .6, slope); c = mix(c, uKA[1] * 1.1, cl * .5);
  } else if (k == 6) {
    vec4 N = tri(vP * .14, w); c = mix(A, B, N.r); float f = 1. - max(dot(n, v), 0.); glow = .16 + f * .2; n = normalize(n + (N.rba - .5) * .3);
  } else if (k == 7 || k == 11) {
    vec2 q = abs(vUv); float on = k == 11 ? 1. : mix(uBeat.x, uBeat.y, step(.5, vK.z)); float e1 = smoothstep(.16, .1, vK.y); float ring = smoothstep(.08, .0, abs(fract(length(vUv) * .5 - uT * .5) - .5)); c = mix(A, B, k == 11 ? 0. : step(.5, vK.z)) ; glow = .25 + .55 * e1 + ring * .25; gloss = .5;
    if (k == 11) { float r = distance(vW, uEcho.xyz); float a = uEcho.w < 0. ? 0. : smoothstep(uEcho.w, uEcho.w - 1.5, r); alpha = mix(.05, .92, a * uGhost); } else alpha = mix(.16, .95, on);
  } else if (k == 8) {
    vec3 q = vP * vec3(.34); vec4 N = tri(q, w), F = tri(q.yzx * 1.7 + .3, w); float s = max(smoothstep(.45, .75, N.a), smoothstep(.5, .8, F.a) * .8); c = mix(A, B, s) * (.55 + .6 * s); c = mix(c, K, smoothstep(.7, .8, F.r) * .6); n = normalize(n + (F.arb - .5) * .5); ao *= .6 + .4 * s;
  } else if (k == 9) {
    vec3 q = vP * .1; vec4 N = tri(q + uT * vec3(.02, .013, -.017), w), F = tri(q * 2.1 - uT * vec3(.025, -.02, .015), w); float ca = smoothstep(.1, .0, abs(N.r - F.r)); float f = 1. - max(dot(n, v), 0.); c = mix(A, B, f * .8 + N.r * .2) + K * ca * .2; n = normalize(n + (N.rba + F.bra - 1.) * .22); gloss = .75; float foam = smoothstep(.93, .7, vC.a); c = mix(c, vec3(1.), foam * step(.35, N.r + foam * .3) * .8); c *= .9; ao = 1.; alpha = .92;
  } else if (k == 12) {
    float side = step(.55, abs(slope)); vec2 q = vec2(vUv.x, vUv.y - uT * vK.z); float f = fract(q.y * .55 + abs(q.x) * .45 * sign(vK.z)); c = mix(B, A, side * smoothstep(.42, .5, f) * smoothstep(.98, .9, f)); glow = side * .25 * smoothstep(.42, .5, f); gloss = .3;
  } else if (k == 13) {
    float r = length(vUv), f = fract(r * 1.3 - uT * .8); c = mix(A, B, smoothstep(.35, .5, f) * smoothstep(1., .85, f)); glow = .35 + .5 * smoothstep(.35, .5, f) * smoothstep(1., .85, f);
  } else {
    vec4 N = tri(vP * .3, w); float side = step(slope, .55) * step(-.55, slope); c = mix(A, B, N.r) * (.9 + .2 * N.a); c = mix(c, B * .78, side); c = mix(K, c, smoothstep(.15, .5, vK.z)); c = mix(c, B * .5, step(slope, -.55)); gloss = .45;
  }
  c *= vC.rgb;
  vec3 q = vW - uHero; float h = -dot(q, uUp), r = length(q + uUp * h), bl = smoothstep(.62 + max(h, 0.) * .02, .2, r) * step(-.35, h) * smoothstep(16., .5, h) * uBlob; // the hero's own shade, straight below: where they will land
  vec3 col = lit(c, n, v, ao, sh, gloss); col *= 1. - .62 * bl * (1. - glow * .6); col = mix(col, c * 1.35, min(glow, 1.));
  col = haze(col, d); gl_FragColor = vec4(tone(col), alpha < 1. ? alpha : mix(1., glow * .55, uPost));
}` });
}
export const depthFor = {}; // three's own depth materials already handle skinning and instancing

// ——— the models made by tools/moonhare ———
export const models = {};
export async function loadModels(url = 'models.bin') {
  const buf = await (await fetch(url)).arrayBuffer(), n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n;
  for (const [name, h] of Object.entries(head)) {
    const q = new Uint16Array(buf, base + h.pos, h.n * 3), p = new Float32Array(h.n * 3); for (let i = 0; i < p.length; i++) { const a = i % 3; p[i] = h.lo[a] + q[i] / 65535 * (h.hi[a] - h.lo[a]); }
    const at = { position: new T.BufferAttribute(p, 3), normal: new T.BufferAttribute(new Int8Array(buf, base + h.nor, h.n * 3), 3, true), aCol: new T.BufferAttribute(new Uint8Array(buf, base + h.col, h.n * 4), 4, true), aMat: new T.BufferAttribute(new Uint8Array(buf, base + h.mat, h.n * 2), 2, true) };
    if (h.si !== undefined) { at.skinIndex = new T.BufferAttribute(new Uint8Array(buf, base + h.si, h.n * 4), 4); at.skinWeight = new T.BufferAttribute(new Uint8Array(buf, base + h.sw, h.n * 4), 4, true); }
    let o = base + h.idx; const geo = h.tri.map((c) => { const g = new T.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new T.BufferAttribute(new Uint16Array(buf, o, c), 1)); o += c * 2; g.boundingBox = new T.Box3(new V3(...h.lo), new V3(...h.hi)); g.boundingSphere = g.boundingBox.getBoundingSphere(new T.Sphere()); return g; });
    models[name] = { geo, bones: h.bones, lo: h.lo, hi: h.hi };
  }
  U.uNoise.value = noiseTexture(Pace.weak ? 128 : 256); return models;
}
const shared = {}; export const mat = (k, o) => shared[k] || (shared[k] = clay(o));
// A model that moves by its bones: { mesh, b: bones by name, rest: where each began }
export function rigged(name, lod = 0) {
  const m = models[name], own = clay({ skin: 1 }), bones = (m.bones || [['root', [0, 0, 0], -1]]).map(([n]) => { const b = new T.Bone(); b.name = n; return b; }), b = {}, rest = {}; let mesh;
  if (!m.bones) { mesh = new T.Mesh(m.geo[lod], own); } else {
    m.bones.forEach(([n, p, up], i) => { const q = up < 0 ? [0, 0, 0] : m.bones[up][1]; bones[i].position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (up >= 0) bones[up].add(bones[i]); b[n] = bones[i]; rest[n] = bones[i].position.clone(); });
    mesh = new T.SkinnedMesh(m.geo[lod], own); mesh.add(bones[0]); mesh.updateMatrixWorld(true); mesh.bind(new T.Skeleton(bones)); mesh.frustumCulled = false;
  }
  mesh.castShadow = mesh.receiveShadow = true; return { mesh, b, rest, mat: own, u: own.uniforms };
}

// The last pass: what glows spreads, the corners darken a touch.
export class Post {
  constructor(r) { this.r = r; this.on = false; const tri = new T.BufferGeometry(); tri.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.cam = new T.Camera(); this.scene = new T.Scene(); this.q = new T.Mesh(tri, null); this.q.frustumCulled = false; this.scene.add(this.q);
    const mk = (f, u) => new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: 'varying vec2 vU; void main(){ vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `varying vec2 vU; uniform sampler2D t; uniform vec2 px; ${f}` });
    this.pick = mk('void main(){ vec4 s = vec4(0.); for (int i = 0; i < 4; i++) { vec4 c = texture2D(t, vU + px * (vec2(float(i & 1), float(i >> 1)) * 2. - 1.)); s += vec4(c.rgb * c.rgb * c.a, 1.); } gl_FragColor = vec4(s.rgb * .25, 1.); }', { t: { value: null }, px: { value: new T.Vector2() } });
    this.blur = mk('void main(){ vec3 c = texture2D(t, vU).rgb * .227; c += (texture2D(t, vU + px * 1.385).rgb + texture2D(t, vU - px * 1.385).rgb) * .316; c += (texture2D(t, vU + px * 3.23).rgb + texture2D(t, vU - px * 3.23).rgb) * .0703; gl_FragColor = vec4(c, 1.); }', { t: { value: null }, px: { value: new T.Vector2() } });
    this.mix = mk('uniform sampler2D a, b; void main(){ vec3 c = texture2D(t, vU).rgb; c *= c; c += texture2D(a, vU).rgb * .5 + texture2D(b, vU).rgb * .75; vec2 q = vU - .5; c *= 1. - dot(q, q) * .28; gl_FragColor = vec4(sqrt(c), 1.); }', { t: { value: null }, a: { value: null }, b: { value: null }, px: { value: null } });
  }
  size(w, h) { this.free(); if (!this.on) return; const o = { depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }; this.full = new T.WebGLRenderTarget(w, h, { samples: 4, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); this.half = [0, 1].map(() => new T.WebGLRenderTarget(w >> 2, h >> 2, o)); this.low = [0, 1].map(() => new T.WebGLRenderTarget(w >> 4, h >> 4, o)); this.w = w; this.h = h; }
  free() { for (const t of [this.full, ...(this.half || []), ...(this.low || [])]) t?.dispose(); this.full = this.half = this.low = null; }
  pass(m, from, to, x, y) { m.uniforms.t.value = from; if (m.uniforms.px.value) m.uniforms.px.value.set(x, y); this.q.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  render(scene, cam) {
    if (!this.on || !this.full) { this.r.setRenderTarget(null); this.r.render(scene, cam); return; } const { r, full, half, low, w, h } = this; r.setRenderTarget(full); r.render(scene, cam); const s = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    this.pass(this.pick, full.texture, half[0], 1 / w, 1 / h); this.pass(this.blur, half[0].texture, half[1], 4 / w, 0); this.pass(this.blur, half[1].texture, half[0], 0, 4 / h);
    this.pass(this.pick, half[0].texture, low[0], 0, 0); low[0].texture; this.pass(this.blur, half[0].texture, low[0], 8 / w, 0); this.pass(this.blur, low[0].texture, low[1], 16 / w, 0); this.pass(this.blur, low[1].texture, low[0], 0, 16 / h); this.pass(this.blur, low[0].texture, low[1], 24 / w, 0); this.pass(this.blur, low[1].texture, low[0], 0, 24 / h);
    this.mix.uniforms.a.value = half[0].texture; this.mix.uniforms.b.value = low[0].texture; this.pass(this.mix, full.texture, null, 0, 0); r.shadowMap.autoUpdate = s;
  }
}
