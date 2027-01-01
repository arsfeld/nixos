// Shared by everything that is drawn: the light and haze of a place, and a way of putting solid
// shapes together into one mesh. Haze is measured from the bridge, not from the camera, so the
// bridge stays crisp however far the view is pulled back.
import * as T from './three.module.min.js';
export { T };

export const air = {
  uTime: { value: 0 }, uFar: { value: 120 }, uFogA: { value: new T.Color() }, uFogB: { value: new T.Color() }, uFogSun: { value: new T.Color() }, uSunDir: { value: new T.Vector3(0, 1, 0) },
  uMist: { value: 0 }, uWater: { value: -7 }, uLamp: { value: 0 }, uWind: { value: 1 },
};
export const NOISE = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
uniform sampler2D uNoise;
float vn(vec2 p){ return texture2D(uNoise, p / 64.).r; }
float fbm(vec2 p){ return texture2D(uNoise, p / 32.).g; }
float vn3(vec3 p){ return clamp((vn(vec2(p.x + p.z, p.y)) + vn(vec2(p.x - p.z + 17., p.y + p.z * .3))) * .7 - .2, 0., 1.); }`;
// Noise is worked out once, as a picture that repeats: red has one octave, green has four.
function noisePicture() {
  const n = 512, d = new Uint8Array(n * n * 4), R = random(5), lat = (k) => Float32Array.from({ length: k * k }, R), at = (g, k, x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, f = a * a * (3 - 2 * a), h = b * b * (3 - 2 * b), I = i % k, J = j % k, I1 = (i + 1) % k, J1 = (j + 1) % k; return (g[J * k + I] * (1 - f) + g[J * k + I1] * f) * (1 - h) + (g[J1 * k + I] * (1 - f) + g[J1 * k + I1] * f) * h; };
  const one = lat(64), oct = [32, 64, 128, 256].map((k) => [k, lat(k)]), amp = [.5, .27, .15, .08];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 4; let f = 0; oct.forEach(([k, g], q) => { f += at(g, k, i / n * k, j / n * k) * amp[q]; }); d[o] = at(one, 64, i / 8, j / 8) * 255; d[o + 1] = f * 255; d[o + 3] = 255; }
  const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = Pace.weak ? 1 : 4; t.needsUpdate = true; return t;
}
export const HAZE = `uniform vec3 uFogA, uFogB, uFogSun, uSunDir; uniform float uFar, uTime, uMist, uWater, uLamp;
vec3 hazeAt(vec3 dir, float y){ float s = max(dot(dir, normalize(vec3(uSunDir.x, uSunDir.y * .5, uSunDir.z))), 0.); return mix(mix(uFogA, uFogB, smoothstep(-6., 46., y)), uFogSun, pow(s, 5.) * .75); }
vec3 haze(vec3 c, vec3 w){ float d = max(0., -w.z - 3.) + max(0., abs(w.x - 8.) - 50.) * .35; float f = 1. - exp(-pow(d / uFar, 1.25)); float low = uMist * exp(-max(w.y - uWater, 0.) * .17) * (1. - exp(-d * .035)); f = clamp(f + low * (1. - f), 0., 1.); return mix(c, hazeAt(normalize(w - cameraPosition), w.y), f); }`;

air.uNoise = { value: noisePicture() };
// The face of broken rock, worked out once by the graphics card as a picture that repeats: slope
// in red and green, how open it is to the light in blue, and a shade for each block in alpha.
air.uRock = { value: null };
export function carve(r) {
  if (air.uRock.value) return; const n = 1024, t = new T.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, anisotropy: Pace.weak ? 1 : Math.min(8, r.capabilities.getMaxAnisotropy()) });
  const m = new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `varying vec2 u;
    vec3 h3(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
    // x: height, y: distance to the nearest crack, z: a number for the block
    vec3 blocks(vec2 p, vec2 n, float s){ p *= n; vec2 i = floor(p), f = p - i, br, bg; float d = 9.; vec3 bh; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec3 h = h3(mod(i + g, n) + s); vec2 q = g + .15 + h.xy * .7 - f; float e = dot(q, q); if (e < d) { d = e; br = q; bg = g; bh = h; } }
      float c = 9.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 g = bg + vec2(x, y); vec2 q = g + .15 + h3(mod(i + g, n) + s).xy * .7 - f; if (dot(q - br, q - br) > 1e-4) c = min(c, dot(.5 * (q + br), normalize(q - br))); }
      return vec3(bh.z * .6 + dot(br, bh.yx * 2. - 1.) * .75, c, fract(bh.x * 7.3)); }
    float grit(vec2 p, vec2 n){ p *= n; vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(h3(mod(i, n)).x, h3(mod(i + vec2(1, 0), n)).x, f.x), mix(h3(mod(i + vec2(0, 1), n)).x, h3(mod(i + 1., n)).x, f.x), f.y); }
    vec4 at(vec2 p){ vec2 w = p + (vec2(grit(p, vec2(9)), grit(p.yx + .3, vec2(9))) - .5) * .05 + (vec2(grit(p + .7, vec2(23)), grit(p.yx + .1, vec2(23))) - .5) * .016; vec3 a = blocks(w, vec2(6, 8), 0.), b = blocks(w, vec2(17, 23), 40.); float g = grit(p, vec2(60)) * .5 + grit(p, vec2(131)) * .3; float ca = smoothstep(0., .07, a.y), cb = smoothstep(0., .09, b.y);
      ca = mix(1., ca, smoothstep(.32, .68, grit(p, vec2(7)))); cb = mix(1., cb, smoothstep(.4, .75, grit(p + .5, vec2(7)))); return vec4(a.x * .060 * ca + b.x * .013 * cb + g * .0035 - (1. - ca) * .02, ca * .5 + .5, cb * .24 + .76, a.z * .6 + b.z * .4); }
    void main(){ float e = .0012; vec4 c = at(u); vec2 g = vec2(at(u + vec2(e, 0)).x, at(u + vec2(0, e)).x) - c.x; g /= e; gl_FragColor = vec4(clamp(g * .22 + .5, 0., 1.), c.y * c.z, c.w); }` });
  const q = new T.Mesh(new T.PlaneGeometry(2, 2), m), s = new T.Scene(); q.frustumCulled = false; s.add(q); r.setRenderTarget(t); r.render(s, new T.Camera()); r.setRenderTarget(null); m.dispose(); q.geometry.dispose(); air.uRock.value = t.texture;
}

// A standard or Lambert material that knows about the haze. `pars` and `body` are GLSL that may
// change diffuseColor; `glow` adds light of its own. `bump` returns a height for a surface normal.
export function mat(kind, { pars = '', vpars = '', vbody = '', vmain = '', body = '', after = '', grad = '', bump = '', bumpBy = '0.', key = '', ...o } = {}) {
  const m = new T[kind]({ vertexColors: true, ...o });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, air, m.userData.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uTime, uWind; ${vpars}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${vbody}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvec4 w4 = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nw4 = instanceMatrix * w4;\n#endif\nvW = (modelMatrix * w4).xyz; ${vmain}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; ${HAZE} ${NOISE} ${pars}\n${bump ? `float bumpAt(vec3 p){ ${bump} }` : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 glow = vec3(0.); vec3 upN = inverseTransformDirection(normalize(vNormal), viewMatrix); ${body}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${grad ? `{ vec3 wn = inverseTransformDirection(normal, viewMatrix); vec3 g = ${grad}; g -= wn * dot(g, wn); normal = normalize((viewMatrix * vec4(normalize(wn - g), 0.)).xyz); }` : bump ? `{ float e = .06, by = ${bumpBy}; float b0 = bumpAt(vW); vec3 g = vec3(bumpAt(vW + vec3(e,0,0)) - b0, bumpAt(vW + vec3(0,e,0)) - b0, bumpAt(vW + vec3(0,0,e)) - b0) / e; vec3 wn = inverseTransformDirection(normal, viewMatrix); g -= wn * dot(g, wn); normal = normalize((viewMatrix * vec4(normalize(wn - g * by), 0.)).xyz); }` : ''}`)
      .replace('#include <opaque_fragment>', `outgoingLight += glow; ${after}\noutgoingLight = haze(outgoingLight, vW);\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => kind + key + body.length + vmain.length + vbody.length + pars.length; return m;
}

const V = new T.Vector3(), N3 = new T.Matrix3(), I = new T.Matrix4(), C = new T.Color();
export const xf = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(sx, sy, sz));

// Collects coloured shapes into one geometry. `lit` marks lamps, `gloss` how shiny a surface is.
export class Kit {
  p = []; n = []; c = []; l = []; g = []; lit = 0; gloss = 0;
  put(x, y, z, a, b, c, col) { this.p.push(x, y, z); this.n.push(a, b, c); C.set(col); this.c.push(C.r, C.g, C.b); this.l.push(this.lit); this.g.push(this.gloss); }
  geo(g, m, col) {
    const q = g.index ? g.toNonIndexed() : g, pos = q.attributes.position, nor = q.attributes.normal; N3.getNormalMatrix(m || I); const flip = m && m.determinant() < 0;
    for (let t = 0; t < pos.count; t += 3) for (const k of flip ? [0, 2, 1] : [0, 1, 2]) { V.fromBufferAttribute(pos, t + k); const c = typeof col === 'function' ? col(V.x, V.y, V.z) : col; if (m) V.applyMatrix4(m); const { x, y, z } = V; V.fromBufferAttribute(nor, t + k).applyMatrix3(N3).normalize(); this.put(x, y, z, V.x, V.y, V.z, c); }
    return this;
  }
  // A box with its edges taken off, so that they catch the light.
  box(w, h, d, x, y, z, col, { b = Math.min(w, h, d) * .12, ry = 0, rx = 0, rz = 0 } = {}) { return this.geo(b ? soft(w, h, d, b) : new T.BoxGeometry(w, h, d), xf(x, y, z, ry, 1, 1, 1, rx, rz), col); }
  // along: 'y' (upright), 'x' or 'z'
  cyl(r0, r1, h, x, y, z, col, { n = 12, along = 'y', open = false } = {}) { return this.geo(new T.CylinderGeometry(r1, r0, h, n, 1, open), xf(x, y, z, 0, 1, 1, 1, along === 'z' ? Math.PI / 2 : 0, along === 'x' ? -Math.PI / 2 : 0), col); }
  ball(r, x, y, z, col, sx = 1, sy = 1, sz = 1, d = 2) { return this.geo(new T.IcosahedronGeometry(r, d), xf(x, y, z, 0, sx, sy, sz), col); }
  bar(a, b, w, col, n = 0) { const d = new T.Vector3(...b).sub(new T.Vector3(...a)), l = d.length(), m = new T.Matrix4().compose(new T.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()), new T.Vector3(1, 1, 1)); return this.geo(n ? new T.CylinderGeometry(w, w, l, n) : new T.BoxGeometry(w, l, w), m, col); }
  // A side view, [x, y] in order, given width across z with rounded edges.
  side(pts, w, z, col, { b = .06, seg = 3, holes = [] } = {}) {
    const s = new T.Shape(pts.map((p) => new T.Vector2(p[0], p[1]))); for (const h of holes) s.holes.push(new T.Path(h.map((p) => new T.Vector2(p[0], p[1]))));
    const g = new T.ExtrudeGeometry(s, { depth: w - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: seg, curveSegments: 6 }); g.translate(0, 0, z - w / 2 + b); smooth(g, .8); return this.geo(g, null, col);
  }
  build() { const g = new T.BufferGeometry(), f = (a, n) => new T.Float32BufferAttribute(a, n); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('lit', f(this.l, 1)); g.setAttribute('gloss', f(this.g, 1)); return g; }
}
function soft(w, h, d, b) { const x = w / 2 - b, y = h / 2 - b, s = new T.Shape(); s.moveTo(-x - b, -y); s.lineTo(-x - b, y); s.lineTo(-x, y + b); s.lineTo(x, y + b); s.lineTo(x + b, y); s.lineTo(x + b, -y); s.lineTo(x, -y - b); s.lineTo(-x, -y - b); const g = new T.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * .8, bevelOffset: -b * .8, bevelSegments: 1 }); g.translate(0, 0, -d / 2 + b); return g; }
// Share normals across gentle edges, keep them apart across sharp ones.
export function smooth(g, limit = .7) {
  const p = g.attributes.position, n = p.count, F = [], at = new Map(), k = (i) => Math.round(p.getX(i) * 400) + ',' + Math.round(p.getY(i) * 400) + ',' + Math.round(p.getZ(i) * 400), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  for (let i = 0; i < n; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c); F.push(b.clone()); for (let j = 0; j < 3; j++) { const q = k(i + j); (at.get(q) || at.set(q, []).get(q)).push(i / 3); } }
  const N = F.map((f) => f.clone().normalize()), out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const f = (i / 3) | 0; a.set(0, 0, 0); for (const j of at.get(k(i))) if (N[j].dot(N[f]) > limit) a.add(F[j]); a.normalize(); out.set([a.x, a.y, a.z], i * 3); }
  g.setAttribute('normal', new T.BufferAttribute(out, 3)); return g;
}
export const mix = (a, b, t) => '#' + new T.Color(a).lerp(new T.Color(b), t).getHexString();
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
export function random(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hsh = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, f = a * a * (3 - 2 * a), g = b * b * (3 - 2 * b); return (hsh(i, j) * (1 - f) + hsh(i + 1, j) * f) * (1 - g) + (hsh(i, j + 1) * (1 - f) + hsh(i + 1, j + 1) * f) * g; };
export const fbm = (x, y) => noise(x, y) * .53 + noise(x * 2.1 + 5, y * 2.1) * .27 + noise(x * 4.3, y * 4.3 + 9) * .13 + noise(x * 8.7, y * 8.7) * .07;
export const ridge = (x, y) => { let s = 0, a = .55, f = 1, w = 1; for (let i = 0; i < 4; i++) { const n = 1 - Math.abs(noise(x * f + i * 17, y * f - i * 9) * 2 - 1); s += n * n * a * w; w = clamp(n * 1.6, 0, 1); a *= .48; f *= 2.07; } return s; };
