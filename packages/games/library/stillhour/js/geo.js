// Building shapes: small coloured solids gathered into one mesh. Every vertex carries its colour
// and `fx` (sway in wind, glow, outline kind, hides the hero).
import { T } from './render.js';
export const rng = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const hex = (c) => typeof c === 'number' ? [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255] : c;
export const shade = (c, k) => hex(c).map((v) => v * k);
export const mixc = (a, b, t) => { a = hex(a); b = hex(b); return a.map((v, i) => v + (b[i] - v) * t); };
const V = T.Vector3, tmp = new V(), nm = new T.Matrix3();
const cache = {};
const shape = (k, f) => cache[k] || (cache[k] = f());

export class Geo {
  constructor(seed = 1) { this.p = []; this.n = []; this.c = []; this.f = []; this.b = []; this.u = []; this.m = new T.Matrix4(); this.stack = []; this.bone = 0; this.fx = [0, 0, 1, 0]; this.r = rng(seed); }
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    this.stack.push(this.m.clone());
    this.m.multiply(new T.Matrix4().compose(new V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), Array.isArray(s) ? new V(...s) : new V(s, s, s)));
    return this;
  }
  pop() { this.m = this.stack.pop(); return this; }
  at(x, y, z, ry, rx, rz, s, f) { this.push(x, y, z, ry, rx, rz, s); f(this); return this.pop(); }
  with(fx, f) { const o = this.fx; this.fx = o.map((v, i) => fx[i] ?? v); f(this); this.fx = o; return this; }
  glow(k, f) { return this.with([undefined, k, .3], f); }
  // col: hex, or (y01, normal) => rgb
  add(g, col, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    const P = g.attributes.position, N = g.attributes.normal, idx = g.index, uv = g.attributes.uv;
    const m = new T.Matrix4().compose(new V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new V(sx, sy, sz)).premultiply(this.m);
    nm.getNormalMatrix(m); const fn = typeof col === 'function' ? col : null, base = fn ? null : hex(col);
    const put = (i) => {
      tmp.fromBufferAttribute(P, i); const h = tmp.y + .5; tmp.applyMatrix4(m); this.p.push(tmp.x, tmp.y, tmp.z);
      tmp.fromBufferAttribute(N, i); const ny = tmp.y; tmp.applyMatrix3(nm).normalize(); this.n.push(tmp.x, tmp.y, tmp.z);
      const c = fn ? hex(fn(h, ny)) : base; this.c.push(c[0], c[1], c[2]); this.f.push(...this.fx); this.b.push(this.bone); this.u.push(uv ? uv.getX(i) : .5, uv ? uv.getY(i) : .5);
    };
    if (idx) for (let i = 0; i < idx.count; i++) put(idx.getX(i)); else for (let i = 0; i < P.count; i++) put(i);
    return this;
  }
  box(w, h, d, col, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) { return this.add(shape('box', () => new T.BoxGeometry(1, 1, 1)), col, x, y + h / 2, z, w, h, d, rx, ry, rz); }
  cbox(w, h, d, col, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) { return this.add(shape('box', () => new T.BoxGeometry(1, 1, 1)), col, x, y, z, w, h, d, rx, ry, rz); }
  // tapered box: top scaled by t (or [tx,tz])
  taper(w, h, d, t, col, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    const [a, b] = Array.isArray(t) ? t : [t, t], g = shape('tp' + a + ',' + b, () => { const q = new T.BoxGeometry(1, 1, 1).toNonIndexed(), P = q.attributes.position; for (let i = 0; i < P.count; i++) if (P.getY(i) > 0) P.setXYZ(i, P.getX(i) * a, P.getY(i), P.getZ(i) * b); q.computeVertexNormals(); return q; });
    return this.add(g, col, x, y + h / 2, z, w, h, d, rx, ry, rz);
  }
  cyl(r1, r2, h, col, x = 0, y = 0, z = 0, seg = 10, rx = 0, ry = 0, rz = 0) { const k = r2 / (r1 || 1e-6), g = shape(`cy${k.toFixed(2)},${seg}`, () => { const q = new T.CylinderGeometry(r1 ? k : 1, r1 ? 1 : 0, 1, seg, 1); return q; }); const s = r1 || r2; return this.add(g, col, x, y + h / 2, z, s, h, s, rx, ry, rz); }
  cone(r, h, col, x = 0, y = 0, z = 0, seg = 8, rx = 0, ry = 0, rz = 0) { return this.add(shape('co' + seg, () => new T.ConeGeometry(1, 1, seg, 1)), col, x, y + h / 2, z, r, h, r, rx, ry, rz); }
  ball(r, col, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, d = 1, rx = 0, ry = 0, rz = 0) { return this.add(shape('ic' + d, () => { const q = new T.IcosahedronGeometry(.5, d), P = q.attributes.position, N = q.attributes.normal; for (let i = 0; i < P.count; i++) { tmp.fromBufferAttribute(P, i).normalize(); N.setXYZ(i, tmp.x, tmp.y, tmp.z); } return q; }), col, x, y, z, r * 2 * sx, r * 2 * sy, r * 2 * sz, rx, ry, rz); }
  rock(r, col, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ry = 0) { const k = 'rk' + (this.r() * 6 | 0); return this.add(shape(k, () => { const q = new T.IcosahedronGeometry(.5, 1), P = q.attributes.position, R = rng(k.charCodeAt(2) * 77), M = new Map(); for (let i = 0; i < P.count; i++) { const id = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => v.toFixed(3)).join(); if (!M.has(id)) M.set(id, .72 + R() * .5); const s = M.get(id); P.setXYZ(i, P.getX(i) * s, P.getY(i) * s, P.getZ(i) * s); } q.computeVertexNormals(); return q; }), col, x, y, z, r * 2 * sx, r * 2 * sy, r * 2 * sz, 0, ry || this.r() * 6.28, 0); }
  torus(r, t, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 18, arc = 6.2832, tube = 6) { return this.add(shape(`to${(t / r).toFixed(3)},${seg},${arc},${tube}`, () => new T.TorusGeometry(1, t / r, tube, seg, arc)), col, x, y, z, r, r, r, rx, ry, rz); }
  // gable roof: ridge along x
  roof(w, h, d, col, x = 0, y = 0, z = 0, ry = 0) { return this.add(shape('roof', () => { const q = new T.BufferGeometry(), a = [[-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5], [-.5, -.5, .5], [-.5, .5, 0], [.5, .5, 0]], f = [[3, 2, 5], [3, 5, 4], [1, 0, 4], [1, 4, 5], [0, 3, 4], [2, 1, 5], [0, 1, 2], [0, 2, 3]]; q.setAttribute('position', new T.Float32BufferAttribute(f.flatMap((t) => t.flatMap((i) => a[i])), 3)); q.computeVertexNormals(); return q; }), col, x, y + h / 2, z, w, h, d, 0, ry, 0); }
  // flat polygon pushed out along z, for blades, wings, signs. pts [[x,y]…]
  slab(pts, t, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    const sh = new T.Shape(pts.map((p) => new T.Vector2(p[0], p[1]))), g = new T.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); g.translate(0, 0, -t / 2); const h = g.attributes.uv; if (!h) g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(.5), 2));
    return this.add(g, col, x, y, z, s, s, s, rx, ry, rz);
  }
  tube(pts, r, col, seg = 5, r2 = r) { // straight pieces through points
    const a = new V(), b = new V(), q = new T.Quaternion(), e = new T.Euler();
    for (let i = 0; i + 1 < pts.length; i++) { a.set(...pts[i]); b.set(...pts[i + 1]); const d = b.clone().sub(a), l = d.length(); q.setFromUnitVectors(new V(0, 1, 0), d.normalize()); e.setFromQuaternion(q, 'YXZ'); const k0 = r + (r2 - r) * i / (pts.length - 1), k1 = r + (r2 - r) * (i + 1) / (pts.length - 1); const mid = a.add(b).multiplyScalar(.5); this.add(shape(`tu${(k1 / k0).toFixed(1)},${seg}`, () => new T.CylinderGeometry(k1 / k0, 1, 1, seg, 1)), col, mid.x, mid.y, mid.z, k0, l * 1.04, k0, e.x, e.y, e.z); }
    return this;
  }
  build(bones) {
    const g = new T.BufferGeometry(), A = (k, a, n) => g.setAttribute(k, new T.Float32BufferAttribute(a, n));
    A('position', this.p, 3); A('normal', this.n, 3); A('color', this.c, 3); A('fx', this.f, 4); A('uv', this.u, 2); if (bones) A('bone', this.b, 1);
    g.computeBoundingSphere(); return g;
  }
}
// Leaves: many small round cards facing the eye, shaded as the ball they lie on.
export class Leaves {
  constructor(seed = 1) { this.p = []; this.n = []; this.c = []; this.f = []; this.u = []; this.r = rng(seed); }
  // a clump of n cards of size s over an ellipsoid; pal: dark to light
  clump(x, y, z, rx, ry, rz, n, s, pal, sway = .6, hide = 1, glow = 0) {
    const R = this.r, Q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]; pal = pal.map(hex);
    const rt = [Math.SQRT1_2, 0, -Math.SQRT1_2], up = [-.4056, .8192, -.4056];
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + R() * .5, v = 1 - 2 * (i + .5) / n, q = Math.sqrt(1 - v * v), k = .82 + R() * .25;
      const nx = Math.cos(a) * q, ny = v, nz = Math.sin(a) * q; if (ny < -.75) continue;
      const cx = x + nx * rx * k, cy = y + ny * ry * k, cz = z + nz * rz * k, sz = s * (.75 + R() * .5);
      const t = Math.min(pal.length - 1, Math.max(0, Math.floor((ny * .35 + .5 + (R() - .5) * .55) * pal.length))), c = pal[t];
      for (const [a1, b1] of Q) { this.p.push(cx + (rt[0] * a1 + up[0] * b1) * sz, cy + (rt[1] * a1 + up[1] * b1) * sz, cz + (rt[2] * a1 + up[2] * b1) * sz); this.n.push(nx * .85, ny * .85 + .25, nz * .85); this.c.push(...c); this.f.push(sway, glow, .5, hide); this.u.push((a1 + 1) / 2, (b1 + 1) / 2); }
    }
    return this;
  }
  // m: matrix placing a finished tree
  append(o, m) { const v = new V(), nmx = new T.Matrix3().getNormalMatrix(m); const base = new V(), s = m.getMaxScaleOnAxis(); for (let i = 0; i < o.p.length; i += 18) { // move whole cards so they stay facing the eye
    base.set(0, 0, 0); for (const k of [0, 6]) base.add(v.set(o.p[i + k], o.p[i + k + 1], o.p[i + k + 2])); base.multiplyScalar(.5); const w = base.clone().applyMatrix4(m);
    for (let j = 0; j < 6; j++) { const q = i + j * 3; this.p.push(w.x + (o.p[q] - base.x) * s, w.y + (o.p[q + 1] - base.y) * s, w.z + (o.p[q + 2] - base.z) * s); v.set(o.n[q], o.n[q + 1], o.n[q + 2]).applyMatrix3(nmx).normalize(); this.n.push(v.x, v.y, v.z); } } for (const k of ['c', 'f', 'u']) for (const e of o[k]) this[k].push(e); return this; }
  build() { const g = new T.BufferGeometry(), A = (k, a, n) => g.setAttribute(k, new T.Float32BufferAttribute(a, n)); A('position', this.p, 3); A('normal', this.n, 3); A('color', this.c, 3); A('fx', this.f, 4); A('uv', this.u, 2); g.computeBoundingSphere(); return g; }
}
