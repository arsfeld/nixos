// How things are lit and coloured: three flat tones and a fog that warms towards the sun, like
// a printed travel poster. Every material comes from here so that all of them agree.
import * as THREE from './three.module.min.js';
export { THREE };

const grain = Pace.noise(THREE);
export const sky = { // shared by every material; a place fills it in
  ...(grain && { uVn: grain }),
  uFog: { value: new THREE.Color() }, uFogSun: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) },
  uFar: { value: 600 }, uTime: { value: 0 }, uGlow: { value: 0 },
};
const FOG_V = `vec3 vf = (modelMatrix * vec4(transformed, 1.0)).xyz;`;
const hash = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
${grain ? grain.glsl : 'float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }'}
float aa(float x){ return clamp(x / max(fwidth(x), 1e-5) + .5, 0., 1.); }`;
export const GLSL = { hash,
  fogPars: `uniform vec3 uFog, uFogSun, uSun; uniform float uFar, uTime, uGlow;
vec3 hazeAt(vec3 dir){ float s = max(dot(dir, normalize(vec3(uSun.x, uSun.y * .4, uSun.z))), 0.); return mix(uFog, uFogSun, s * s * (.35 + .65 * s * s * s)); }
vec3 haze(vec3 c, vec3 rel){ float d = length(rel); float f = 1. - exp(-pow(d / uFar, 1.7) * 1.9); return mix(c, hazeAt(rel / max(d, .001)), f); }` };

const ramp = (() => { const n = 64, d = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const x = i / (n - 1), s = (a, b) => Math.min(1, Math.max(0, (x - a) / (b - a))); const v = .58 * s(.5, .53) + .42 * s(.72, .76); d.set([v * 255, v * 255, v * 255, 255], i * 4); } const t = new THREE.DataTexture(d, n, 1); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })();

// `body` is GLSL that may change diffuseColor (and add to `glow`); `pars` declares what it needs.
export function mat({ pars = '', vpars = '', vmain = '', body = '', key = '', ...o } = {}) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, ...o });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sky, m.userData.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vRel; varying vec3 vW; ${vpars}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n vRel = (vec4(mvPosition.xyz, 0.) * viewMatrix).xyz; vW = vRel + cameraPosition; ${vmain}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRel; varying vec3 vW; ${GLSL.fogPars} ${hash} ${pars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n vec3 glow = vec3(0.); ${body}`)
      .replace('#include <opaque_fragment>', `outgoingLight += glow;\n outgoingLight = haze(outgoingLight, vRel);\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'hp' + key + body.length + vmain.length;
  return m;
}
// Windows, lamps and signs carry their own light: vertices marked with a `lit` attribute.
export const propMat = (o) => mat({ key: 'prop', vpars: 'attribute float lit; varying float vLit;', vmain: 'vLit = lit;', pars: 'varying float vLit;', body: 'glow = diffuseColor.rgb * vLit * uGlow; diffuseColor.rgb *= 1. - vLit * uGlow * .5;', ...o });

const C = new THREE.Color(), V = new THREE.Vector3(), N3 = new THREE.Matrix3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
export const xf = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));

// Collects flat-shaded coloured shapes into one geometry.
export class Kit {
  p = []; n = []; c = []; l = [];
  constructor() { this.lit = 0; this.base = null; }
  tri(a, b, c, col) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    C.set(col); for (const q of [a, b, c]) { this.p.push(q[0], q[1], q[2]); this.n.push(nx, ny, nz); this.c.push(C.r, C.g, C.b); this.l.push(this.lit); }
    return this;
  }
  quad(a, b, c, d, col) { return this.tri(a, b, c, col).tri(a, c, d, col); }
  // add a three geometry; `col` is a colour or a function of (x, y, z, ny) giving one
  geo(g, m, col, smooth = false) {
    const q = smooth ? g : g.index ? g.toNonIndexed() : g, pos = q.attributes.position; if (!smooth) q.computeVertexNormals();
    const nor = q.attributes.normal, ix = q.index; N3.getNormalMatrix(m || M.identity());
    const flip = m && m.determinant() < 0, count = ix ? ix.count : pos.count;
    for (let t = 0; t < count; t += 3) for (const k of flip ? [0, 2, 1] : [0, 1, 2]) {
      const i = ix ? ix.getX(t + k) : t + k; V.fromBufferAttribute(pos, i); const oy = V.y, ox = V.x, oz = V.z; if (m) V.applyMatrix4(m); this.p.push(V.x, V.y, V.z);
      V.fromBufferAttribute(nor, i).applyMatrix3(N3).normalize(); this.n.push(V.x, V.y, V.z);
      C.set(typeof col === 'function' ? col(ox, oy, oz, V.y) : col); this.c.push(C.r, C.g, C.b); this.l.push(this.lit);
    }
    return this;
  }
  box(w, h, d, x, y, z, col, ry = 0, rx = 0, rz = 0) { return this.geo(new THREE.BoxGeometry(w, h, d), xf(x, y + h / 2, z, ry, 1, 1, 1, rx, rz), col); }
  cyl(r0, r1, h, n, x, y, z, col, rx = 0, rz = 0, ry = 0) { return this.geo(new THREE.CylinderGeometry(r1, r0, h, n), xf(x, y + h / 2, z, ry, 1, 1, 1, rx, rz), col); }
  ball(r, x, y, z, col, sy = 1, det = 1, wob = 0, seed = 1, sz = 1) {
    const g = new THREE.IcosahedronGeometry(r, det); if (wob) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i); const h = Math.sin(V.x * 3.1 / r + seed * 7) * Math.sin(V.y * 2.7 / r + seed * 3) * Math.sin(V.z * 3.3 / r + seed); V.multiplyScalar(1 + h * wob); p.setXYZ(i, V.x, V.y, V.z); } }
    return this.geo(g, xf(x, y, z, seed, 1, sy, sz), col);
  }
  gable(w, h, d, x, y, z, col, end = col, over = .3) { // ridge along x
    const W = w / 2 + over, D = d / 2 + over, w2 = w / 2, a = [x - W, y - .06, z - D], b = [x + W, y - .06, z - D], c = [x + W, y - .06, z + D], e = [x - W, y - .06, z + D], r0 = [x - W, y + h, z], r1 = [x + W, y + h, z];
    this.quad(a, r0, r1, b, col).quad(c, r1, r0, e, col).quad(a, b, c, e, col); const q = h * (1 - .02);
    return this.tri([x - w2, y, z + d / 2], [x - w2, y + q, z], [x - w2, y, z - d / 2], end).tri([x + w2, y, z - d / 2], [x + w2, y + q, z], [x + w2, y, z + d / 2], end);
  }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('lit', new THREE.Float32BufferAttribute(this.l, 1)); return g;
  }
}
export const mix = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
