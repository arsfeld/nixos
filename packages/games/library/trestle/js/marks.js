// What is drawn over the bridge while building (grid, joints, the piece in hand, the boats' way),
// and what flies off it when it breaks (splinters, dust, spray).
import { T, air, clamp } from './kit.js';
import { HALF } from './world.js';

const M = new T.Matrix4(), C = new T.Color(), V = new T.Vector3(), Q = new T.Quaternion(), S = new T.Vector3(), E = new T.Euler();
export const DOT = 0, RING = 1, DISC = 2, LINE = 3, DASH = 4, CROSS = 5;

export class Marks {
  constructor() {
    const n = this.cap = 1600, g = new T.PlaneGeometry(2, 2); this.tint = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.kind = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3); g.setAttribute('tint', this.tint); g.setAttribute('kind', this.kind);
    const m = new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uTime: air.uTime }, vertexShader: 'attribute vec4 tint; attribute vec3 kind; varying vec2 u; varying vec4 c; varying vec3 k; void main(){ u = position.xy; c = tint; k = kind; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 u; varying vec4 c; varying vec3 k; uniform float uTime; void main(){ float a, r = length(u), w = fwidth(r) * 1.2; vec3 col = c.rgb;
        if (k.x < .5) a = smoothstep(1., 1. - w * 1.5, r); else if (k.x < 1.5) { a = smoothstep(1., 1. - w, r); col = mix(col, vec3(.09, .13, .15), smoothstep(.62 + w, .62, r) * .85); }
        else if (k.x < 2.5) { a = smoothstep(1., 1. - w, r) * (.16 + .84 * smoothstep(1. - w * 3., 1. - w * 2., r)); }
        else if (k.x < 4.5) { float x = u.x * k.y, e = max(abs(u.y) - 0., 0.), d = abs(x) > k.y - k.z ? length(vec2(abs(x) - k.y + k.z, u.y * k.z)) / k.z : abs(u.y); float f = fwidth(u.y) * 1.2; a = smoothstep(1., 1. - f, d); if (k.x > 3.5) a *= smoothstep(.42, .5, abs(fract(x * 1.6 - uTime * .5) - .5) + .24); }
        else { vec2 q = abs(vec2(u.x + u.y, u.x - u.y)); float d = min(q.x, q.y), f = fwidth(d) * 1.2; a = smoothstep(.3, .3 - f, d) * step(r, 1.); }
        gl_FragColor = vec4(col, a * c.a);\n#include <colorspace_fragment>\n}` });
    this.mesh = new T.InstancedMesh(g, m, n); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.n = 0; this.root = new T.Group(); this.root.add(this.mesh);
  }
  begin() { this.n = 0; }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = this.tint.needsUpdate = this.kind.needsUpdate = true; }
  put(kind, x, y, sx, sy, a, col, al, k1 = 0, k2 = 0) { const i = this.n; if (i >= this.cap) return; this.n++; const c = Math.cos(a), s = Math.sin(a); M.set(c * sx, -s * sy, 0, x, s * sx, c * sy, 0, y, 0, 0, 1, HALF + .12, 0, 0, 0, 1); this.mesh.setMatrixAt(i, M); C.set(col); this.tint.setXYZW(i, C.r, C.g, C.b, al); this.kind.setXYZ(i, kind, k1, k2); }
  dot(kind, x, y, r, col, al = 1) { this.put(kind, x, y, r, r, 0, col, al); }
  line(x0, y0, x1, y1, w, col, al = 1, dash = false) { const l = Math.hypot(x1 - x0, y1 - y0) / 2 + w; this.put(dash ? DASH : LINE, (x0 + x1) / 2, (y0 + y1) / 2, l, w, Math.atan2(y1 - y0, x1 - x0), col, al, l, w); }

  // The way the boats must be left: hatched, from the water up.
  channels(level) {
    if (this.zones) { for (const z of this.zones) { z.geometry.dispose(); z.material.dispose(); this.root.remove(z); } } this.zones = level.boats.map((b) => { const h = b.h - level.water, m = new T.Mesh(new T.PlaneGeometry(b.w, h), new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uTime: air.uTime, size: { value: new T.Vector2(b.w, h) }, hot: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 u; uniform vec2 size; uniform float uTime, hot; void main(){ vec2 p = u * size; float e = min(min(p.x, size.x - p.x), size.y - p.y); float f = fwidth(p.x) * 1.4; float edge = smoothstep(.055 + f, .055, e); float h = smoothstep(.42, .5, abs(fract((p.x + p.y) * .8) - .5) + .16); float a = max(edge * .9, h * .2 * smoothstep(0., 1.4, p.y) + .05); gl_FragColor = vec4(mix(vec3(1., .96, .88), vec3(1., .35, .2), hot), a * (.75 + .25 * hot));\n#include <colorspace_fragment>\n}' })); m.position.set(b.x, level.water + h / 2, HALF + .1); m.renderOrder = 18; this.root.add(m); return m; });
  }
  dispose() { this.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
}

export class Bits {
  constructor() {
    this.root = new T.Group(); const n = this.n = 220; this.chips = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshLambertMaterial(), n); this.chips.castShadow = true; this.chips.frustumCulled = false; this.a = []; this.b = [];
    const g = new T.PlaneGeometry(2, 2); this.tint = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); g.setAttribute('tint', this.tint); this.puffs = new T.InstancedMesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute vec4 tint; varying vec2 u; varying vec4 c; void main(){ u = position.xy; c = tint; vec4 v = viewMatrix * vec4(instanceMatrix[3].xyz, 1.); v.xy += position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)); gl_Position = projectionMatrix * v; }', fragmentShader: 'varying vec2 u; varying vec4 c; void main(){ float a = smoothstep(1., .15, length(u)); gl_FragColor = vec4(c.rgb, a * c.a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }), n); this.puffs.frustumCulled = false; this.puffs.renderOrder = 7; this.root.add(this.chips, this.puffs); this.chips.setColorAt(0, C.set('#fff')); this.tick(0, -99);
  }
  chip(x, y, z, o) { if (this.a.length < this.n) this.a.push({ x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 2.4, r: Math.random() * 6, w: (Math.random() - .5) * 16, s: [.2, .05, .05], col: '#c08a4e', ...o }); }
  puff(x, y, z, o) { if (this.b.length < this.n) this.b.push({ x, y, z, vx: 0, vy: 0, vz: 0, g: 0, t: 0, life: 1, s: .3, grow: 1, a: .5, col: '#ffffff', ...o }); }
  snap(e, cols) { const r = () => Math.random() - .5, wood = e.m === 't' || e.m === 'd'; for (let i = 0; i < (wood ? 16 : 7); i++) this.chip(e.x + r() * .5, e.y + r() * .3, (Math.random() < .5 ? -1 : 1) * HALF + r() * .3, { vx: r() * 6, vy: 1 + Math.random() * 5, vz: r() * 5, s: wood ? [.1 + Math.random() * .3, .035, .05] : [.07, .07, .05], col: cols[e.m] }); for (let i = 0; i < 5; i++) this.puff(e.x + r() * .4, e.y + r() * .3, r() * 2, { vx: r(), vy: .4, s: .25, grow: 2.2, life: .7, a: wood ? .4 : .25, col: wood ? '#e6cfa8' : '#d9dde2' }); }
  splash(x, y, big, col) { const r = () => Math.random() - .5, n = Math.min(46, 10 + big * 12 | 0); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, q = Math.random(); this.puff(x + Math.cos(a) * .3 * big, y + .1, Math.sin(a) * .5 * big, { vx: Math.cos(a) * (.6 + q) * big * .8, vz: Math.sin(a) * (.6 + q) * big * .6, vy: (2.4 + Math.random() * 3.4) * Math.sqrt(big), g: 10, s: .05 + Math.random() * .1 * Math.sqrt(big), grow: .5, life: 1.3, a: .9, col, floor: y }); } for (let i = 0; i < 5 * big; i++) this.puff(x + r() * big, y + .3, r() * big, { vy: 1 + Math.random() * big, s: .3 * big, grow: 1.6, life: .9, a: .35, col }); }
  tick(dt, water) {
    const step = (l) => { let k = 0; for (const p of l) { p.t += dt; if (p.t < p.life && !(p.floor !== undefined && p.y < p.floor)) l[k++] = p; } l.length = k; }; step(this.a); step(this.b);
    this.a.forEach((p, i) => { p.vy -= 10 * dt; if (p.y < water) { p.vy = Math.max(p.vy, -.4); p.vx *= .94; p.w *= .9; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += p.w * dt; const s = clamp((p.life - p.t) * 3, 0, 1); this.chips.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.setFromEuler(E.set(p.r, p.r * .7, p.r * 1.3)), S.set(p.s[0] * s, p.s[1] * s, p.s[2] * s))); this.chips.setColorAt(i, C.set(p.col)); });
    this.b.forEach((p, i) => { p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const k = p.t / p.life, s = p.s * (1 + p.grow * k); this.puffs.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.identity(), S.set(s, s, 1))); C.set(p.col); this.tint.setXYZW(i, C.r, C.g, C.b, p.a * (1 - k) * Math.min(1, k * 8)); });
    this.chips.count = this.a.length; this.puffs.count = this.b.length; this.chips.instanceMatrix.needsUpdate = this.puffs.instanceMatrix.needsUpdate = this.tint.needsUpdate = true; if (this.chips.instanceColor) this.chips.instanceColor.needsUpdate = true;
  }
  clear() { this.a.length = this.b.length = 0; }
  dispose() { this.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
}
