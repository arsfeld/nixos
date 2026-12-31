// Puppets: a body in rigid parts, one mesh each, moved by bones worked out here. Poses are targets
// that the bones ease towards, so any movement flows into any other. Cloth and hair hang on chains.
import { T, material, depthMaterial } from './render.js';
const V = T.Vector3, Q = T.Quaternion, M = T.Matrix4, E = T.Euler;
const v1 = new V(), v2 = new V(), q1 = new Q(), e1 = new E(), m1 = new M(), one = new V(1, 1, 1), DOWN = new V(0, -1, 0);
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
export const ease = (t) => t * t * (3 - 2 * t), out = (t) => 1 - (1 - t) ** 3, inn = (t) => t * t * t;

export class Rig {
  // bones: [name, parent, x, y, z]; chains: [{ bones: [names], from, at: [x,y,z], len, back, stiff }]
  constructor(bones, geo, o = {}) {
    this.names = bones.map((b) => b[0]); this.ix = Object.fromEntries(this.names.map((n, i) => [n, i])); this.par = bones.map((b) => b[1] === null ? -1 : this.ix[b[1]]);
    this.rest = bones.map((b) => new V(b[2], b[3], b[4])); this.q = bones.map(() => new Q()); this.off = bones.map(() => new V()); this.toff = bones.map(() => new V()); this.sc = bones.map(() => new V(1, 1, 1)); this.tsc = bones.map(() => new V(1, 1, 1));
    this.tg = bones.map(() => [0, 0, 0]); this.W = bones.map(() => new M()); this.rate = 16;
    const m = this.mat = material({ bones: bones.length, uniforms: { uB: { value: this.W } } });
    this.mesh = new T.Mesh(geo, m); this.mesh.customDepthMaterial = depthMaterial(m); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    this.chains = (o.chains || []).map((c) => ({ ...c, ids: c.bones.map((n) => this.ix[n]), p: Array.from({ length: c.bones.length + 1 }, () => new V(0, -99, 0)), v: Array.from({ length: c.bones.length + 1 }, () => new V()) }));
    this.chained = new Set(this.chains.flatMap((c) => c.ids)); this.root = new M(); this.pos = new V(); this.yaw = 0; this.scale = 1; this.fresh = true; this.lean = 0;
  }
  // pose: { bone: [rx, ry, rz, dx, dy, dz, scale] }
  set(pose) { for (let i = 0; i < this.names.length; i++) { const p = pose[this.names[i]], t = this.tg[i], o = this.toff[i], s = this.tsc[i]; if (p) { t[0] = p[0] || 0; t[1] = p[1] || 0; t[2] = p[2] || 0; o.set(p[3] || 0, p[4] || 0, p[5] || 0); const k = p[6] ?? 1; Array.isArray(k) ? s.set(...k) : s.set(k, k, k); } else { t[0] = t[1] = t[2] = 0; o.set(0, 0, 0); s.set(1, 1, 1); } } }
  update(dt, wind = 0) {
    const k = this.fresh ? 1 : 1 - Math.exp(-this.rate * dt);
    this.root.compose(this.pos, q1.setFromEuler(e1.set(this.lean, this.yaw, 0, 'YXZ')), v1.setScalar(this.scale)); const W = this.W;
    for (let i = 0; i < W.length; i++) {
      if (this.chained.has(i)) continue; const t = this.tg[i]; this.q[i].slerp(q1.setFromEuler(e1.set(t[0], t[1], t[2], 'YXZ')), k); this.off[i].lerp(this.toff[i], k); this.sc[i].lerp(this.tsc[i], k);
      m1.compose(v1.copy(this.rest[i]).add(this.off[i]), this.q[i], this.sc[i]); W[i].multiplyMatrices(this.par[i] < 0 ? this.root : W[this.par[i]], m1);
    }
    for (const c of this.chains) this.hang(c, dt, wind); this.fresh = false;
  }
  hang(c, dt, wind) {
    const B = this.W[this.ix[c.from]], p = c.p, L = c.len * this.scale, a = v1.set(...c.at).applyMatrix4(B); const s = Math.sin(this.yaw), co = Math.cos(this.yaw); dt = Math.min(dt, .033);
    if (p[0].distanceToSquared(a) > 9) for (let i = 0; i < p.length; i++) { p[i].set(a.x - s * .1 * i, a.y - L * i, a.z - co * .1 * i); c.v[i].set(0, 0, 0); }
    p[0].copy(a); const t = performance.now() / 1000;
    for (let i = 1; i < p.length; i++) {
      const v = c.v[i]; v.y -= (c.grav ?? 9) * dt; v.x += (-s * (c.back ?? 2) + wind * (Math.sin(t * 3 + i + a.x) * 1.2 + .8)) * dt; v.z += (-co * (c.back ?? 2) + wind * Math.sin(t * 2.3 + i) * .8) * dt; v.multiplyScalar(Math.exp(-(c.drag ?? 5) * dt));
      const o = v2.copy(p[i]); const ox = o.x, oy = o.y, oz = o.z; p[i].addScaledVector(v, dt); 
      // keep out of the back: never forward of the shoulders
      const dx = p[i].x - a.x, dz = p[i].z - a.z, f = dx * s + dz * co, lim = c.front ?? -.02; if (f > lim) { p[i].x -= s * (f - lim); p[i].z -= co * (f - lim); }
      const d = v2.copy(p[i]).sub(p[i - 1]), l = d.length() || 1; p[i].copy(p[i - 1]).addScaledVector(d, L / l); if (p[i].y < this.pos.y + .05) p[i].y = this.pos.y + .05;
      if (dt > 0) v.set((p[i].x - ox) / dt, (p[i].y - oy) / dt, (p[i].z - oz) / dt).clampLength(0, 14);
    }
    for (let i = 0; i < c.ids.length; i++) { // -y along the chain, facing the way the body does
      const d = v2.copy(p[i + 1]).sub(p[i]).normalize(), y = d.clone().negate(), z = new V(s, 0, co); const x = new V().crossVectors(y, z).normalize(); z.crossVectors(x, y); const W = this.W[c.ids[i]]; W.makeBasis(x, y, z); W.scale(v1.setScalar(this.scale)); W.setPosition(p[i]);
    }
  }
  point(bone, x = 0, y = 0, z = 0, out = new V()) { return out.set(x, y, z).applyMatrix4(this.W[this.ix[bone]]); }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.mesh.customDepthMaterial.dispose(); }
}
// Between key poses: [[time, pose, easing]…]
export function keys(t, K) {
  if (t <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (t < K[i][0]) return mix(K[i - 1][1], K[i][1], (K[i][2] || ease)((t - K[i - 1][0]) / (K[i][0] - K[i - 1][0]))); return K[K.length - 1][1];
}
export function mix(a, b, t) { const o = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const p = a[k] || [], q = b[k] || [], r = o[k] = []; for (let i = 0; i < 6; i++) r[i] = lerp(p[i] || 0, q[i] || 0, t); const s = p[6] ?? 1, u = q[6] ?? 1; r[6] = Array.isArray(s) || Array.isArray(u) ? [0, 1, 2].map((i) => lerp(s[i] ?? s, u[i] ?? u, t)) : lerp(s, u, t); } return o; }
