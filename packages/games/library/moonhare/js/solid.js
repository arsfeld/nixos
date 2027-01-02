// Solids and gravity. Every solid is a distance function, so touching, standing and falling towards
// one all come from the same few lines, whatever its shape. No page needed.
import { Vector3 as V, Quaternion as Q, Matrix3 as M3 } from './three.core.min.js';
export { V, Q };
const { abs, max, min, hypot, sqrt, sin, cos, PI, atan2, acos } = Math;
export const RAD = PI / 180, clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const v = (a) => (Array.isArray(a) ? new V(a[0], a[1], a[2]) : a.clone());
export const dir = (lat, lon) => new V(cos(lat * RAD) * sin(lon * RAD), sin(lat * RAD), cos(lat * RAD) * cos(lon * RAD)); // lat 90 is the top, lon 0 faces +z
export const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// The turn whose y is `up` and whose z is as near `fwd` as can be.
const _x = new V(), _y = new V(), _z = new V(); import { Matrix4 as M4 } from './three.core.min.js'; const _m = new M4();
export function facing(up, fwd, out = new Q()) { _y.copy(up).normalize(); _z.copy(fwd).addScaledVector(_y, -fwd.dot(_y)); if (_z.lengthSq() < 1e-8) { _z.set(0, 0, 1).addScaledVector(_y, -_y.z); if (_z.lengthSq() < 1e-4) _z.set(1, 0, 0).addScaledVector(_y, -_y.x); } _z.normalize(); _x.crossVectors(_y, _z); return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); }

// Shapes, in their own space. `a` holds the sizes.
const box = (x, y, z, h, r) => { const a = abs(x) - h[0] + r, b = abs(y) - h[1] + r, c = abs(z) - h[2] + r; return hypot(max(a, 0), max(b, 0), max(c, 0)) + min(max(a, b, c), 0) - r; };
const SHAPE = {
  // hills: [direction, how wide (degrees), how high, how flat on top 0…1]
  ball: (s, x, y, z) => { const l = hypot(x, y, z); return s.hills ? (l - s.R - relief(s, x / l, y / l, z / l)) * .8 : l - s.R; },
  box: (s, x, y, z) => box(x, y, z, s.h, s.round),
  cyl: (s, x, y, z) => { const a = hypot(x, z) - s.R + s.round, b = abs(y) - s.H + s.round; return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - s.round; },
  cap: (s, x, y, z) => hypot(x, y - clamp(y, -s.H, s.H), z) - s.R,
  ring: (s, x, y, z) => hypot(hypot(x, z) - s.R, y) - s.r,
  tube: (s, x, y, z) => { const q = hypot(x, z); return max(s.R - q, q - s.R - s.thick, abs(y) - s.H); }, // walked on from inside
  cave: (s, x, y, z) => s.R - hypot(x, y, z), // the inside of a ball
};
export function relief(s, x, y, z) { let h = 0; for (const [d, w, up, flat] of s.hills) { const c = d.x * x + d.y * y + d.z * z, cw = s.cw.get(d); if (c < cw) continue; const t = 1 - acos(min(1, c)) / w; h += up * ss(0, 1 - flat * .85, t); } return h; }

let ids = 0;
export class Solid {
  constructor(type, pos, o = {}) {
    Object.assign(this, { type, id: ids++, pos: v(pos), q: new Q(), mat: 'stone', round: .15, on: 1, v: new V(), spinV: new V(), ...o }); this.sd_ = SHAPE[type];
    if (o.hills) { this.cw = new Map(); this.hills = o.hills.map(([d, w, h, f = .5]) => { const n = (Array.isArray(d) ? (d.length === 2 ? dir(...d) : v(d)) : d).clone().normalize(), a = w * RAD; this.cw.set(n, cos(a)); return [n, a, h, f]; }); }
    if (o.turn) this.q.copy(o.turn.isQuaternion ? o.turn : new Q().setFromUnitVectors(new V(0, 1, 0), v(o.turn).normalize()));
    this.home = this.pos.clone(); this.q0 = this.q.clone(); this.iq = this.q.clone().invert(); this.pos0 = this.pos.clone(); this.was = this.pos.clone(); this.wasQ = this.q.clone(); this.moves = !!(o.move || o.spin || o.orbit || o.fall || o.tilt || o.press);
    const top = this.hills ? max(0, ...this.hills.map((h) => h[2])) : 0; this.reach = type === 'cave' ? 1e9 : type === 'ball' ? this.R + top : type === 'box' ? hypot(...this.h) : type === 'cyl' ? hypot(this.R, this.H) : type === 'cap' ? this.R + this.H : type === 'ring' ? this.R + this.r : hypot(this.R + this.thick, this.H);
  }
  local(p, out) { return out.copy(p).sub(this.pos).applyQuaternion(this.iq); }
  sd(p) { const q = this.local(p, T1); return this.sd_(this, q.x, q.y, q.z); }
  // The way out of it, at p.
  normal(p, out) {
    const q = this.local(p, T1), { x, y, z } = q; if (this.type === 'ball' && !this.hills) return out.copy(p).sub(this.pos).normalize(); if (this.type === 'cave') return out.copy(this.pos).sub(p).normalize();
    const e = .006, f = this.sd_, a = f(this, x + e, y - e, z - e), b = f(this, x - e, y - e, z + e), c = f(this, x - e, y + e, z - e), d = f(this, x + e, y + e, z + e);
    out.set(a - b - c + d, -a - b + c + d, -a + b - c + d); if (out.lengthSq() < 1e-16) out.set(0, 1, 0); return out.normalize().applyQuaternion(this.q);
  }
  // How a point carried by it moves in a second.
  drift(p, out) { out.copy(this.v); if (this.spinV.lengthSq()) out.add(T2.crossVectors(this.spinV, T3.copy(p).sub(this.pos))); return out; }
  place(pos, q) { if (pos) this.pos.copy(pos); if (q) { this.q.copy(q); this.iq.copy(q).invert(); } }
}
const T1 = new V(), T2 = new V(), T3 = new V(), T4 = new V();

// What pulls, and where to. A field belongs to a solid (fall towards its surface) or is a box of
// space with one down (`down`), which wins over planets while you are inside it.
export class Field {
  constructor(o) { Object.assign(this, { range: 14, rank: 0, on: 1, ...o }); if (this.pos) { this.pos = v(this.pos); this.q = this.q || new Q(); this.iq = this.q.clone().invert(); this.h = v(this.h); this.down = v(this.down).normalize(); } }
  depth(p) { // smaller is stronger; above 1 it does not reach
    if (!this.on) return 9; if (this.solid) { const d = this.solid.sd(p); return this.solid.on ? max(0, d) / this.range : 9; }
    const q = T1.copy(p).sub(this.pos).applyQuaternion(this.iq), d = max(abs(q.x) / this.h.x, abs(q.y) / this.h.y, abs(q.z) / this.h.z); return d <= 1 ? 0 : 9;
  }
  up(p, out) {
    if (this.down) return out.copy(this.down).negate(); const s = this.solid, k = s.type; if (k === 'ball' || k === 'cave') { out.copy(p).sub(s.pos).normalize(); return k === 'cave' ? out.negate() : out; }
    const q = s.local(p, T1);
    if (k === 'cap') return out.set(q.x, q.y - clamp(q.y, -s.H, s.H), q.z).normalize().applyQuaternion(s.q);
    if (k === 'ring') { const l = hypot(q.x, q.z) || 1e-6, m = s.R / l; return out.set(q.x - q.x * m, q.y, q.z - q.z * m).normalize().applyQuaternion(s.q); }
    if (k === 'tube') return out.set(-q.x, 0, -q.z).normalize().applyQuaternion(s.q);
    // Boxes and discs pull as if their corners were much rounder, so an edge is walked over smoothly.
    if (k === 'box') { const r = s.soft ?? min(1.6, min(...s.h) * .9), c = (x, h) => x - clamp(x, -max(0, h - r), max(0, h - r)); out.set(c(q.x, s.h[0]), c(q.y, s.h[1]), c(q.z, s.h[2])); }
    else { const r = s.soft ?? min(1.6, s.H * .9), l = hypot(q.x, q.z) || 1e-6, a = max(0, l - (s.R - r)) / l; out.set(q.x * a, q.y - clamp(q.y, -max(0, s.H - r), max(0, s.H - r)), q.z * a); }
    if (out.lengthSq() < 1e-8) return s.normal(p, out); return out.normalize().applyQuaternion(s.q);
  }
}
