// A bag of triangles, and the few solids everything here is made from. x is across the road, y up
// and z along it. Colours are '#rrggbb'; `mat` says how a face behaves:
export const PLAIN = 0, WATER = 40, SWAY = 80, TINT = 120, LAMP = 160, BRAKE = 200, GLOW = 255; // TINT takes the instance's colour, LAMP glows at night
import { rng } from './track.js';
const { cos, sin, PI, hypot, max, min } = Math;
const HEX = new Map(); export const rgb = (c) => { if (typeof c !== 'string') return c; let v = HEX.get(c); if (!v) { const n = parseInt(c.slice(1), 16); HEX.set(c, v = [n >> 16, n >> 8 & 255, n & 255]); } return v; };
export const mix = (a, b, t) => { a = rgb(a); b = rgb(b); return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t); };

export class Mesh {
  constructor(seed = 1) { this.p = []; this.n = []; this.c = []; this.r = rng(seed); this.speck = .05; }
  get count() { return this.p.length / 3; }
  // `from`: a point inside the solid, so its faces look outwards.
  tri(a, b, c, col, mat = 0, from) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    if (from ? x * (a[0] + b[0] + c[0] - 3 * from[0]) + y * (a[1] + b[1] + c[1] - 3 * from[1]) + z * (a[2] + b[2] + c[2] - 3 * from[2]) < 0 : y < 0) { x = -x; y = -y; z = -z; }
    const k = 1 + (this.r() - .5) * 2 * this.speck, q = rgb(col); for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.n.push(x, y, z); this.c.push(min(255, q[0] * k), min(255, q[1] * k), min(255, q[2] * k), mat); } return this;
  }
  quad(a, b, c, d, col, mat, from) { const s = this.speck, k = 1 + (this.r() - .5) * 2 * s, q = rgb(col).map((v) => min(255, v * k)); this.speck = 0; this.tri(a, b, c, q, mat, from).tri(a, c, d, q, mat, from); this.speck = s; return this; }
  // Centred on x and z, standing on y.
  box(x, y, z, w, h, d, col, mat, top = 1) {
    const a = w / 2, b = d / 2, t = a * top, u = b * top, f = [x, y + h / 2, z], P = [[x - a, y, z - b], [x + a, y, z - b], [x + a, y, z + b], [x - a, y, z + b], [x - t, y + h, z - u], [x + t, y + h, z - u], [x + t, y + h, z + u], [x - t, y + h, z + u]];
    for (const [i, j, k, l] of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]) this.quad(P[i], P[j], P[k], P[l], col, mat, f); return this;
  }
  // r1 at the foot, r2 on top; `lean` shifts the top.
  cone(x, y, z, r1, r2, h, n, col, mat, lean = [0, 0]) {
    const f = [x + lean[0] / 2, y + h / 2, z + lean[1] / 2], a = [], b = []; for (let i = 0; i < n; i++) { const t = (i + .5) / n * 2 * PI; a.push([x + cos(t) * r1, y, z + sin(t) * r1]); b.push([x + lean[0] + cos(t) * r2, y + h, z + lean[1] + sin(t) * r2]); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (r2) this.quad(a[i], a[j], b[j], b[i], col, mat, f); else this.tri(a[i], a[j], b[i], col, mat, f); if (r2 && i > 1) this.tri(b[0], b[i - 1], b[i], col, mat, f); } return this;
  }
  // A lump: a ball of few faces, knocked about.
  blob(x, y, z, rx, ry, rz, col, mat, rough = .18, rows = 3, cols = 6) {
    const f = [x, y, z], g = []; for (let i = 0; i <= rows; i++) { const row = [], t = i / rows * PI; for (let j = 0; j < cols; j++) { const u = (j + i % 2 * .5) / cols * 2 * PI, k = 1 + (this.r() - .5) * 2 * rough; row.push(i % rows ? [x + cos(u) * sin(t) * rx * k, y + cos(t) * ry * k, z + sin(u) * sin(t) * rz * k] : [x, y + cos(t) * ry, z]); } g.push(row); }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const k = (j + 1) % cols, [a, b, c, d] = [g[i][j], g[i][k], g[i + 1][k], g[i + 1][j]]; if (i === 0) this.tri(a, c, d, col, mat, f); else if (i === rows - 1) this.tri(a, b, d, col, mat, f); else { if (i % 2) this.tri(a, b, d, col, mat, f).tri(b, c, d, col, mat, f); else this.tri(a, b, c, col, mat, f).tri(a, c, d, col, mat, f); } } return this;
  }
  // A gabled house: walls and a pitched roof whose ridge runs along z (or x with turn).
  house(x, y, z, w, h, d, rise, wall, roof, mat, turn) {
    this.box(x, y, z, w, h, d, wall, mat); const o = .5, f = [x, y + h, z], P = turn ? [[-w / 2 - o, -d / 2 - o], [w / 2 + o, -d / 2 - o], [w / 2 + o, d / 2 + o], [-w / 2 - o, d / 2 + o]] : [[-d / 2 - o, -w / 2 - o], [d / 2 + o, -w / 2 - o], [d / 2 + o, w / 2 + o], [-d / 2 - o, w / 2 + o]];
    const at = (u, yy, v) => (turn ? [x + u, yy, z + v] : [x + v, yy, z + u]), [u0, u1, v0, v1] = [P[0][0], P[1][0], P[0][1], P[2][1]], Y = y + h - .15;
    this.quad(at(u0, Y, v0), at(u1, Y, v0), at(u1, Y + rise, 0), at(u0, Y + rise, 0), roof, 0, f).quad(at(u0, Y, v1), at(u1, Y, v1), at(u1, Y + rise, 0), at(u0, Y + rise, 0), roof, 0, f);
    this.tri(at(u0 + o, Y, v0 + o), at(u0 + o, Y, v1 - o), at(u0 + o, Y + rise * .9, 0), wall, mat, f).tri(at(u1 - o, Y, v0 + o), at(u1 - o, Y, v1 - o), at(u1 - o, Y + rise * .9, 0), wall, mat, f); return this;
  }
  // Windows that light up at night, on the side that faces the traffic (-z) and the road side.
  lit(x, y, z, w, h, side = 'z', col = '#ffd27a') { const e = .06; side === 'z' ? this.quad([x - w / 2, y, z - e], [x + w / 2, y, z - e], [x + w / 2, y + h, z - e], [x - w / 2, y + h, z - e], col, LAMP, [x, y, z + 9]) : this.quad([x - e * side, y, z - w / 2], [x - e * side, y, z + w / 2], [x - e * side, y + h, z + w / 2], [x - e * side, y + h, z - w / 2], col, LAMP, [x + 9 * side, y, z]); return this; }
  // A plank between two points.
  bar(a, b, t, col, mat) { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = hypot(dx, dy, dz); let ux = Math.abs(dy) > l * .8 ? 1 : 0, uy = ux ? 0 : 1; const s = [uy * dz, -ux * dz, ux * dy - uy * dx].map((v, i, q) => v / (hypot(...q) || 1) * t / 2), w = [(s[1] * dz - s[2] * dy) / l, (s[2] * dx - s[0] * dz) / l, (s[0] * dy - s[1] * dx) / l]; const c = (p, i, j) => [0, 1, 2].map((k) => p[k] + s[k] * i + w[k] * j), f = [0, 1, 2].map((k) => (a[k] + b[k]) / 2); const R = [[1, 1], [1, -1], [-1, -1], [-1, 1]]; for (let i = 0; i < 4; i++) { const [p, q] = [R[i], R[(i + 1) % 4]]; this.quad(c(a, ...p), c(a, ...q), c(b, ...q), c(b, ...p), col, mat, f); } return this; }
  data() { const n = this.count, b = new ArrayBuffer(n * 20), f = new Float32Array(b), u = new Uint8Array(b), i8 = new Int8Array(b); for (let i = 0; i < n; i++) { f[i * 5] = this.p[i * 3]; f[i * 5 + 1] = this.p[i * 3 + 1]; f[i * 5 + 2] = this.p[i * 3 + 2]; for (let k = 0; k < 3; k++) i8[i * 20 + 12 + k] = this.n[i * 3 + k] * 127; for (let k = 0; k < 4; k++) u[i * 20 + 16 + k] = this.c[i * 4 + k]; } return u; }
}
