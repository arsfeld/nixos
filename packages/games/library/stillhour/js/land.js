// The ground of a place: heights, what covers it, and where feet may go. Places are painted with
// shapes (signed distances, metres), so an edge is always smooth however it is drawn.
import { T, U, material, waterMaterial } from './render.js';
import { rng, hex } from './geo.js';

const fr = (x) => x - Math.floor(x); const h2 = (x, y) => { let a = fr(x * 123.34), b = fr(y * 456.21); const d = a * (a + 45.32) + b * (b + 45.32); return fr((a + d) * (b + d)); };
export const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const a = h2(i, j), b = h2(i + 1, j), c = h2(i, j + 1), d = h2(i + 1, j + 1); return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g; };
export const fbm = (x, y) => noise(x, y) * .55 + noise(x * 2.1 + 5, y * 2.1) * .3 + noise(x * 4.3, y * 4.3 + 9) * .15;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ss = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };

// Shapes: negative inside.
export const circle = (x, z, r) => (p, q) => Math.hypot(p - x, q - z) - r;
export const oval = (x, z, rx, rz, a = 0) => { const c = Math.cos(a), s = Math.sin(a); return (p, q) => { const u = (p - x) * c + (q - z) * s, v = -(p - x) * s + (q - z) * c; const k = Math.hypot(u / rx, v / rz); return (k - 1) * Math.min(rx, rz); }; };
export const rect = (x, z, w, d, a = 0, r = 0) => { const c = Math.cos(a), s = Math.sin(a); return (p, q) => { const u = Math.abs((p - x) * c + (q - z) * s) - w / 2 + r, v = Math.abs(-(p - x) * s + (q - z) * c) - d / 2 + r; return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - r; }; };
export const line = (pts, w) => { // smoothed through the points
  const P = []; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)]; for (let k = 0; k < 8; k++) { const t = k / 8, t2 = t * t, t3 = t2 * t; P.push([0, 1].map((n) => .5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t2 + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t3))); } } P.push(pts.at(-1).slice(0, 2));
  const n = P.length - 1, Q = new Float64Array(n * 5); for (let i = 0; i < n; i++) { const dx = P[i + 1][0] - P[i][0], dz = P[i + 1][1] - P[i][1]; Q.set([P[i][0], P[i][1], dx, dz, 1 / (dx * dx + dz * dz || 1)], i * 5); }
  const f = (x, z) => { let m = 1e9; for (let i = 0; i < n * 5; i += 5) { const px = x - Q[i], pz = z - Q[i + 1], dx = Q[i + 2], dz = Q[i + 3]; let t = (px * dx + pz * dz) * Q[i + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t; const u = px - dx * t, v = pz - dz * t, d = u * u + v * v; if (d < m) m = d; } return Math.sqrt(m) - w / 2; }; f.pts = P; return f;
};
export const poly = (pts) => (x, z) => { let d = 1e9, s = 1; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [ax, az] = pts[i], [bx, bz] = pts[j], ex = bx - ax, ez = bz - az, wx = x - ax, wz = z - az, t = clamp((wx * ex + wz * ez) / (ex * ex + ez * ez)); d = Math.min(d, (wx - ex * t) ** 2 + (wz - ez * t) ** 2); if (((az > z) !== (bz > z)) && x < (bx - ax) * (z - az) / (bz - az) + ax) s = -s; } return s * Math.sqrt(d); };
export const any = (...f) => (x, z) => Math.min(...f.map((g) => g(x, z)));
export const both = (...f) => (x, z) => Math.max(...f.map((g) => g(x, z)));
export const not = (f) => (x, z) => -f(x, z);
export const grow = (f, r) => (x, z) => f(x, z) - r;
export const rough = (f, amp = .5, freq = .5, s = 0) => (x, z) => f(x, z) + (fbm(x * freq + s, z * freq + s * 1.7) - .5) * 2 * amp;

// Ground covers: colour of one texel. x,z in texels; n is a slow noise 0..1; e the distance to the edge.
const pick = (pal, t) => pal[clamp(Math.floor(t * pal.length), 0, pal.length - 1)];
const P = (...c) => c.map(hex);
const cell = (x, y, j = .8) => { const i = Math.floor(x), k = Math.floor(y); let a = 9, b = 9, id = 0; for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) { const cx = i + p + .5 + (h2(i + p, k + q) - .5) * j, cy = k + q + .5 + (h2(k + q, i + p + 7) - .5) * j, d = Math.hypot(x - cx, y - cy); if (d < a) { b = a; a = d; id = h2(i + p + 3, k + q + 5); } else if (d < b) b = d; } return [b - a, id]; };
const grassy = (pal, fl, dens = .012) => (x, z, w) => { const n = fbm(w[0] * .22, w[1] * .22) * .75 + noise(w[0] * 1.3, w[1] * 1.3) * .25; const r = h2(x, z); let t = n + (r - .5) * .09; if (fl && r < dens && noise(w[0] * .35 + 40, w[1] * .35) > .55) return pick(fl, h2(z, x)); return pick(pal, (t - .22) * 1.8); };
export const COVERS = {
  grass: grassy(P(0x4b8a4a, 0x5a9b4c, 0x6cad50, 0x7dba56, 0x8fc65f), P(0xf6f1d8, 0xf2c94e, 0xe88fae)),
  dusk: grassy(P(0x2f4a48, 0x3a594c, 0x486a50, 0x587a52, 0x6a8a55), P(0xd9a4e8, 0xf3b562)),
  gold: grassy(P(0x8d9340, 0xa3a347, 0xb9b24f, 0xccc05a, 0xdccd6a), P(0xfff0c8, 0xe86f4e, 0xf4f0e4), .02),
  ash: grassy(P(0x6f7a80, 0x7c878c, 0x89949a, 0x96a1a6, 0xa4aeb2)),
  moss: grassy(P(0x37603f, 0x437046, 0x52824c, 0x639352)),
  snow: (x, z, w) => { const n = fbm(w[0] * .2, w[1] * .2) + (h2(x, z) - .5) * .05; if (h2(z, x) < .003) return [1.25, 1.3, 1.4]; return pick(P(0xb7c9e6, 0xc9d8ee, 0xdbe6f5, 0xe9f0fa), (n - .2) * 1.7); },
  salt: (x, z, w) => { const [d, id] = cell(w[0] * .62, w[1] * .62); if (d < .045) return hex(0xefe4d2); if (d < .1) return hex(0xb9a48e); return pick(P(0xc4b098, 0xccb9a1, 0xd3c2ab, 0xdaccb7), id * .5 + fbm(w[0] * .5, w[1] * .5) * .6); },
  sand: (x, z, w) => { const n = Math.sin((w[0] * .8 + w[1] * 1.9 + fbm(w[0] * .4, w[1] * .4) * 6)) * .5 + .5; return pick(P(0xd9a566, 0xe2b374, 0xebc083, 0xf1cc92), n * .5 + fbm(w[0] * .25, w[1] * .25) * .6 + (h2(x, z) - .5) * .1); },
  dirt: (x, z, w, e) => { const r = h2(x, z), n = fbm(w[0] * .7, w[1] * .7) + (r - .5) * .12; if (e > -.14) return hex(0x8e6b45); if (r < .012) return hex(0xd9c39a); if (r > .99) return hex(0x86623f); return pick(P(0xa88155, 0xb68e5f, 0xc29b6a, 0xccA877), (n - .2) * 1.6); },
  duskdirt: (x, z, w, e) => { const r = h2(x, z), n = fbm(w[0] * .7, w[1] * .7) + (r - .5) * .12; if (e > -.14) return hex(0x4a3b45); if (r < .012) return hex(0x9a8478); return pick(P(0x5d4a4e, 0x6b5655, 0x78625c, 0x866f64), (n - .2) * 1.6); },
  flags: (x, z, w, e) => { const [d, id] = cell(w[0] * 1.5, w[1] * 1.5); if (d < .1) return hex(0x7d7566); const n = id * .7 + h2(x, z) * .12 + noise(w[0] * 3, w[1] * 3) * .25; const c = pick(P(0xa89f8d, 0xb5ac99, 0xc2b9a5, 0xccc4b1), n); return d < .17 ? c.map((v) => v * 1.08) : c; },
  coldflags: (x, z, w, e) => { const [d, id] = cell(w[0] * 1.3, w[1] * 1.3); if (d < .1) return hex(0x434a63); const n = id * .7 + noise(w[0] * 3, w[1] * 3) * .35; return pick(P(0x626b88, 0x6e7896, 0x7b86a3, 0x8a95b0), n); },
  tiles: (x, z, w) => { const u = w[0] / 1.5, v = w[1] / 1.5, a = fr(u), b = fr(v), i = Math.floor(u) + Math.floor(v); if (a < .06 || b < .06) return hex(0x8a6a46); const c = (i & 1) ? hex(0xd2b88c) : hex(0xc2a377); const k = .94 + .1 * h2(Math.floor(u), Math.floor(v)) + (h2(x, z) < .02 ? -.08 : 0); return c.map((q) => q * k * (a < .1 || b < .1 ? 1.08 : 1)); },
  marble: (x, z, w) => { const u = w[0] / 2, v = w[1] / 2, a = fr(u), b = fr(v), i = Math.floor(u) + Math.floor(v); const dia = Math.abs(a - .5) + Math.abs(b - .5); if (a < .045 || b < .045) return hex(0x5d6478); if (dia < .13) return hex(0xc9a45a); const vein = Math.abs(fbm(w[0] * .9 + (i & 1) * 9, w[1] * .9) - .5) < .02; const c = (i & 1) ? hex(0xb9c0cf) : hex(0x8f98ad); return vein ? c.map((q) => q * .86) : c.map((q) => q * (.97 + .05 * h2(x, z))); },
  boards: (x, z, w) => { const v = w[1] * 2.6, j = Math.floor(v), u = w[0] * .45 + h2(j, 4) * 9, b = fr(v); if (b < .1) return hex(0x5a3a24); if (fr(u) < .03) return hex(0x5a3a24); const g = noise(w[0] * 1.2 + j * 7, w[1] * 14); return pick(P(0x8a5d38, 0x976840, 0xa5744a, 0xb08054), h2(j, Math.floor(u)) * .6 + g * .45); },
  brass: (x, z, w) => { const u = w[0] / 1.25, v = w[1] / 1.25, a = fr(u), b = fr(v), r = h2(Math.floor(u), Math.floor(v)); if (a < .06 || b < .06) return hex(0x6b4a2c); if ((a < .2 || a > .88) && (b < .2 || b > .88) && Math.hypot((a < .5 ? a - .14 : a - .92), (b < .5 ? b - .14 : b - .92)) < .05) return hex(0xf0d08a); const c = r < .3 ? hex(0xa87a46) : r < .75 ? hex(0xb88850) : hex(0xc6975c); return c.map((q) => q * (.95 + noise(w[0] * 5, w[1] * 1.5) * .12)); },
  rug: (x, z, w, e) => { if (e > -.12) return hex(0x6d1f2c); if (e > -.3) return hex(0xd9a84a); if (e > -.4) return hex(0x6d1f2c); const p = Math.abs(fr(w[0] * .9) - .5) + Math.abs(fr(w[1] * .9) - .5); return p < .14 ? hex(0xd9a84a) : p < .22 ? hex(0x7c2433) : hex(0x9c3140); },
  bluerug: (x, z, w, e) => { if (e > -.12) return hex(0x1d2450); if (e > -.3) return hex(0xcfd6ea); if (e > -.4) return hex(0x1d2450); const p = Math.abs(fr(w[0] * .9) - .5) + Math.abs(fr(w[1] * .9) - .5); return p < .1 ? hex(0xcfd6ea) : hex(0x2f3a78); },
  rockfloor: (x, z, w) => { const n = fbm(w[0] * .5, w[1] * .5) + (h2(x, z) - .5) * .12, [d] = cell(w[0] * .8, w[1] * .8, 1); if (d < .035) return hex(0x4c4a58); return pick(P(0x5e5b69, 0x6b6876, 0x797583, 0x878391), (n - .2) * 1.6); },
  ice: (x, z, w) => { const [d, id] = cell(w[0] * .4, w[1] * .4, 1); if (d < .02) return hex(0xf4fbff); return pick(P(0x86b3dc, 0x97c2e6, 0xa9d0ee, 0xbcdcf4), id * .4 + fbm(w[0] * .6 + w[1] * .3, w[1] * .2) * .7); },
  field: (x, z, w) => { const a = fr(w[0] * .8); return a < .5 ? pick(P(0x7a5636, 0x86603d), h2(x, z)) : pick(P(0x93693f, 0x9d7348), h2(x, z)); },
  void: () => [.05, .05, .09],
  glass: (x, z, w) => { const [d, id] = cell(w[0] * .55, w[1] * .55, 1); if (d < .05) return hex(0xdfeaf2); return pick(P(0x5b6779, 0x66738a, 0x74839b), id); },
};
const RES = 4, TX = 12; // height samples and texels per metre

export class Land {
  static kept = new Map(); // the last few painted grounds, for coming back
  constructor(w, d, o = {}) {
    this.w = w; this.d = d; this.seed = o.seed || 1; this.cliff = o.cliff || [0x8b7a68, 0x9c8a75, 0x6d9450]; this.base = o.base ?? 0; this.water = o.water ?? null;
    this.hw = w * RES + 1; this.hd = d * RES + 1; this.H = new Float32Array(this.hw * this.hd).fill(o.h ?? 0);
    this.tw = w * TX; this.td = d * TX; this.layers = []; this.cover = o.cover || 'grass';
    this.nw = w * 2; this.nd = d * 2; this.solid = new Uint8Array(this.nw * this.nd); this.decks = []; this.blocks = []; this.r = rng(this.seed * 97);
  }
  each(f) { for (let j = 0, i = 0; j < this.hd; j++) for (let k = 0; k < this.hw; k++, i++) this.H[i] = f(k / RES, j / RES, this.H[i]); return this; }
  // Set the height inside a shape; `edge` is how wide the slope around it is.
  level(s, h, edge = .3) { return this.each((x, z, y) => { const d = s(x, z); return d > edge / 2 ? y : y + ((typeof h === 'function' ? h(x, z) : h) - y) * (1 - ss(-edge / 2, edge / 2, d)); }); }
  add(s, dh, edge = 2) { return this.each((x, z, y) => { const d = s(x, z); return d > 0 ? y : y + dh * ss(0, -edge, d); }); }
  // A walkable slope between two points.
  ramp(ax, az, bx, bz, w, h0, h1) { const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L; return this.each((x, z, y) => { const t = ((x - ax) * ux + (z - az) * uz) / L, s = Math.abs(-(x - ax) * uz + (z - az) * ux) - w / 2; if (t < -.02 || t > 1.02 || s > .25) return y; return y + (h0 + (h1 - h0) * clamp(t) - y) * (1 - ss(-.05, .25, s)); }); }
  bumps(a = .25, f = .25) { return this.each((x, z, y) => y + (fbm(x * f, z * f) - .5) * a * 2); }
  paint(s, kind, wob = .35) { this.layers.push({ s: wob ? rough(s, wob, .9, this.layers.length * 3.1) : s, kind }); return this; }
  deck(s, h) { this.decks.push({ s, h: typeof h === 'function' ? h : () => h }); return this; }
  block(s) { this.blocks.push(s); return this; }
  open(s) { this.blocks.push(Object.assign((x, z) => s(x, z), { open: true })); return this; }
  raw(x, z) { x = clamp(x * RES, 0, this.hw - 1.001); z = clamp(z * RES, 0, this.hd - 1.001); const i = x | 0, j = z | 0, f = x - i, g = z - j, a = j * this.hw + i, H = this.H; return (H[a] * (1 - f) + H[a + 1] * f) * (1 - g) + (H[a + this.hw] * (1 - f) + H[a + this.hw + 1] * f) * g; }
  y(x, z) { for (const d of this.decks) if (d.s(x, z) < .1) return d.h(x, z); return this.raw(x, z); }
  kindAt(x, z) { let k = this.cover; for (const l of this.layers) if (l.s(x, z) < 0) k = l.kind; return k; }
  texture() {
    const { tw, td } = this, key = `${this.seed},${tw},${td}`, old = Land.kept.get(key), D = old || new Uint8Array(tw * td * 4), Ls = this.layers, B = 6, near = [];
    // Shapes are only looked at closely in squares an edge might cross; elsewhere one look at the middle will do.
    if (!old) for (let bj = 0; bj < td; bj += B) for (let bi = 0; bi < tw; bi += B) {
      const mx = (bi + B / 2) / TX, mz = (bj + B / 2) / TX; let base = this.cover, be = -9; near.length = 0;
      for (let q = Ls.length - 1; q >= 0; q--) { const d = Ls[q].s(mx, mz); if (d > .85) continue; if (d < -1.3) { base = Ls[q].kind; break; } near.push(Ls[q]); }
      for (let j = bj; j < Math.min(td, bj + B); j++) for (let i = bi; i < Math.min(tw, bi + B); i++) {
        const x = (i + .5) / TX, z = (j + .5) / TX; let k = base, e = be; for (let q = 0; q < near.length; q++) { const d = near[q].s(x, z); if (d < 0) { k = near[q].kind; e = d; break; } }
        const c = COVERS[k](i, j, [x, z], e), o = (j * tw + i) * 4; D[o] = clamp(c[0]) * 255; D[o + 1] = clamp(c[1]) * 255; D[o + 2] = clamp(c[2]) * 255; D[o + 3] = c[3] ?? 255;
      }
    }
    Land.kept.delete(key); Land.kept.set(key, D); if (Land.kept.size > 5) Land.kept.delete(Land.kept.keys().next().value);
    this.D = D; const t = new T.DataTexture(D, tw, td, T.RGBAFormat); t.minFilter = t.magFilter = T.NearestFilter; t.needsUpdate = true; return t;
  }
  colour(x, z) { const i = clamp(x * TX | 0, 0, this.tw - 1), j = clamp(z * TX | 0, 0, this.td - 1), o = (j * this.tw + i) * 4, D = this.D; return [D[o] / 255, D[o + 1] / 255, D[o + 2] / 255]; }
  mesh() {
    const { hw, hd, H } = this, n = hw * hd, P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3).fill(1), F = new Float32Array(n * 4), I = new Uint32Array((hw - 1) * (hd - 1) * 6), Uv = new Float32Array(n * 2);
    let q = 0; const st = 1 / RES;
    for (let j = 0; j < hd; j++) for (let i = 0; i < hw; i++) {
      const a = j * hw + i, l = H[a - (i > 0)], r = H[a + (i < hw - 1)], u = H[a - (j > 0 ? hw : 0)], d = H[a + (j < hd - 1 ? hw : 0)];
      P[a * 3] = i * st; P[a * 3 + 1] = H[a]; P[a * 3 + 2] = j * st; const nx = (l - r) / (2 * st), nz = (u - d) / (2 * st), L = Math.hypot(nx, 1, nz); N[a * 3] = nx / L; N[a * 3 + 1] = 1 / L; N[a * 3 + 2] = nz / L;
      if (i < hw - 1 && j < hd - 1) { const b = a + 1, c = a + hw, e = c + 1; if (Math.abs(H[a] - H[e]) < Math.abs(H[b] - H[c])) { I[q++] = a; I[q++] = c; I[q++] = e; I[q++] = a; I[q++] = e; I[q++] = b; } else { I[q++] = a; I[q++] = c; I[q++] = b; I[q++] = b; I[q++] = c; I[q++] = e; } }
    }
    const g = new T.BufferGeometry(), A = (k, v, s) => g.setAttribute(k, new T.BufferAttribute(v, s)); A('position', P, 3); A('normal', N, 3); A('color', C, 3); A('fx', F, 4); A('uv', Uv, 2); g.setIndex(new T.BufferAttribute(I, 1));
    const m = material({ land: true, uniforms: { uMap: { value: this.texture() }, uSize: { value: new T.Vector2(this.w, this.d) }, uCliffA: { value: new T.Color(this.cliff[0]) }, uCliffB: { value: new T.Color(this.cliff[1]) }, uCliffC: { value: new T.Color(this.cliff[2]) }, uBase: { value: this.base } } });
    const mesh = new T.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; return mesh;
  }
  waterMesh(o = {}) {
    U.uWater.value = this.water; const t = new T.DataTexture(this.H, this.hw, this.hd, T.RedFormat, T.FloatType); t.minFilter = t.magFilter = T.NearestFilter; t.needsUpdate = true;
    // Float textures cannot be filtered everywhere, so blend by hand into bytes-free halves.
    const h = new Uint16Array(this.H.length); for (let i = 0; i < h.length; i++) h[i] = T.DataUtils.toHalfFloat(clamp(this.H[i], -60, 60)); const ht = new T.DataTexture(h, this.hw, this.hd, T.RedFormat, T.HalfFloatType); ht.minFilter = ht.magFilter = T.LinearFilter; ht.needsUpdate = true; t.dispose();
    const c = (v) => ({ value: new T.Color(v) }), m = waterMaterial({ uLand: { value: ht }, uSize: { value: new T.Vector2(this.w, this.d) }, uDeep: c(o.deep ?? 0x1f6f8f), uShal: c(o.shallow ?? 0x4fb8b4), uFoam: c(o.foam ?? 0xf3fbf5), uFlow: { value: o.flow || 0 }, uGlow: { value: o.glow || 0 } });
    const e = o.out ?? 40, mesh = new T.Mesh(new T.PlaneGeometry(this.w + e * 2, this.d + e * 2).rotateX(-Math.PI / 2), m); mesh.position.set(this.w / 2, this.water, this.d / 2); return mesh;
  }
  // Grass blades wherever a cover grows, in the colour of the ground beneath, so only their tips show.
  grass(o = {}) {
    const kinds = o.kinds || ['grass', 'dusk', 'gold', 'ash', 'moss'], per = o.per || 9, pos = [], col = [], R = rng(this.seed + 5), step = 1 / Math.sqrt(per);
    for (let z = 0; z < this.d; z += step) for (let x = 0; x < this.w; x += step) {
      const px = x + R() * step, pz = z + R() * step, n = fbm(px * .3 + 20, pz * .3); if (n + (R() - .5) * .3 < (o.thin ?? .42)) continue;
      if (!kinds.includes(this.kindAt(px, pz))) continue; const y = this.raw(px, pz); if (this.water !== null && y < this.water + .12) continue;
      if (Math.abs(this.raw(px + .2, pz) - y) > .12 || Math.abs(this.raw(px, pz + .2) - y) > .12) continue; if (this.blocks.some((b) => !b.open && b(px, pz) < .1) || this.decks.some((b) => b.s(px, pz) < .2)) continue;
      pos.push(px, y, pz, .8 + R() * .5); const c = this.colour(px, pz); col.push(c[0], c[1], c[2], (o.tall || 1) * (.55 + n * .8));
    }
    if (!pos.length) return null;
    const b = [], add = (dx, w, h, lean) => b.push([dx - w, 0], [dx + w, 0], [dx + lean, h]); add(-.12, .045, .3, -.08); add(0, .05, .42, .03); add(.11, .045, .32, .1); add(.2, .04, .2, .06);
    const g = new T.InstancedBufferGeometry(), n = b.length, F = []; for (const [, y] of b) F.push(y * 1.6, 0, 0, 0);
    g.setAttribute('position', new T.Float32BufferAttribute(b.flatMap(([x, y]) => [x, y, 0]), 3)); g.setAttribute('normal', new T.Float32BufferAttribute(new Array(n).fill([0, 1, 0]).flat(), 3)); g.setAttribute('color', new T.Float32BufferAttribute(new Array(n * 3).fill(1), 3)); g.setAttribute('fx', new T.Float32BufferAttribute(F, 4)); g.setAttribute('uv', new T.Float32BufferAttribute(new Array(n * 2).fill(.5), 2));
    g.setAttribute('iPos', new T.InstancedBufferAttribute(new Float32Array(pos), 4)); g.setAttribute('iCol', new T.InstancedBufferAttribute(new Float32Array(col), 4)); g.instanceCount = pos.length / 4;
    const m = new T.Mesh(g, material({ grass: true })); m.frustumCulled = false; m.receiveShadow = true; return m;
  }
  // ——— where feet may go: half-metre squares
  nav() {
    const { nw, nd } = this, W = this.water;
    for (let j = 0; j < nd; j++) for (let i = 0; i < nw; i++) {
      const x = (i + .5) / 2, z = (j + .5) / 2; let s = 0; const dk = this.decks.some((d) => d.s(x, z) < -.05);
      if (!dk) { const y = this.raw(x, z); if (y < this.base - 1.2 || (W !== null && y < W - .22)) s = 1; for (const [a, b] of [[.3, 0], [-.3, 0], [0, .3], [0, -.3]]) if (Math.abs(this.raw(x + a, z + b) - y) > .3) s = 1; if (i < 1 || j < 1 || i > nw - 2 || j > nd - 2) s = 1; }
      for (const b of this.blocks) { const d = b(x, z); if (b.open) { if (d < 0) s = 0; } else if (d < .22) s = 1; }
      this.solid[j * nw + i] = s;
    }
    return this;
  }
  free(x, z) { const i = Math.floor(x * 2), j = Math.floor(z * 2); return i >= 0 && j >= 0 && i < this.nw && j < this.nd && !this.solid[j * this.nw + i]; }
  // Slide a step along whatever is in the way. r: body radius.
  move(p, dx, dz) {
    const M = [[.16, 0], [-.16, 0], [0, .16], [0, -.16]], tight = M.map(([a, b]) => !this.free(p.x + a, p.z + b)); // already squeezed on a side? then that side does not hold us
    const ok = (x, z) => this.free(x, z) && M.every(([a, b], i) => tight[i] || this.free(x + a, z + b)) && Math.abs(this.y(x, z) - this.y(p.x, p.z)) < .55;
    if (ok(p.x + dx, p.z + dz)) { p.x += dx; p.z += dz; return true; }
    const l = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
    for (const t of [.5, -.5, 1, -1, 1.35, -1.35]) { const k = l * Math.cos(t), nx = p.x + Math.cos(a + t) * k, nz = p.z + Math.sin(a + t) * k; if (ok(nx, nz)) { p.x = nx; p.z = nz; return true; } }
    if (!this.free(p.x, p.z)) { const q = this.near(p.x, p.z); p.x += (q[0] - p.x) * .2; p.z += (q[1] - p.z) * .2; }
    return false;
  }
  near(x, z, max = 12) { if (this.free(x, z)) return [x, z]; let b = null, bd = 1e9; const ci = Math.floor(x * 2), cj = Math.floor(z * 2); for (let r = 1; r < max * 2 && !b; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const px = (ci + i + .5) / 2, pz = (cj + j + .5) / 2; if (this.free(px, pz)) { const d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; b = [px, pz]; } } } return b || [x, z]; }
  path(ax, az, bx, bz, limit = 9000) {
    [bx, bz] = this.near(bx, bz); [ax, az] = this.near(ax, az); const W = this.nw, id = (x, z) => Math.floor(z * 2) * W + Math.floor(x * 2), s = id(ax, az), e = id(bx, bz); if (s === e) return [[bx, bz]];
    const G = new Map([[s, 0]]), F = new Map(), heap = [[0, s]], ex = e % W, ez = e / W | 0; let best = s, bh = 1e9, steps = 0;
    const up = (n) => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= n[0]) break; heap[i] = heap[p]; i = p; } heap[i] = n; };
    const down = () => { const top = heap[0], l = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= l[0]) break; heap[i] = heap[c]; i = c; } heap[i] = l; } return top; };
    const hy = (k) => this.y((k % W + .5) / 2, ((k / W | 0) + .5) / 2);
    while (heap.length && steps++ < limit) {
      const [, c] = down(); if (c === e) { best = e; break; } const cx = c % W, cz = c / W | 0, g = G.get(c), h = Math.hypot(cx - ex, cz - ez); if (h < bh) { bh = h; best = c; }
      for (let dz = -1; dz < 2; dz++) for (let dx = -1; dx < 2; dx++) { if (!dx && !dz) continue; const x = cx + dx, z = cz + dz, k = z * W + x; if (x < 0 || z < 0 || x >= W || z >= this.nd || this.solid[k]) continue; if (dx && dz && (this.solid[cz * W + x] || this.solid[z * W + cx])) continue; if (Math.abs(hy(k) - hy(c)) > .5) continue; const n = g + Math.hypot(dx, dz) + (this.tight(x, z) ? .6 : 0); if (n < (G.get(k) ?? 1e9)) { G.set(k, n); F.set(k, c); up([n + Math.hypot(x - ex, z - ez), k]); } }
    }
    const out = []; for (let c = best; c !== undefined; c = F.get(c)) out.push([(c % W + .5) / 2, ((c / W | 0) + .5) / 2]); out.reverse(); if (best === e) out[out.length - 1] = [bx, bz];
    // Straighten: skip points that can be seen past.
    const r = [out[0]]; let i = 0; while (i < out.length - 1) { let j = Math.min(out.length - 1, i + 24); while (j > i + 1 && !this.sees(out[i], out[j])) j--; r.push(out[j]); i = j; } r.shift(); return r;
  }
  tight(x, z) { const W = this.nw, s = this.solid, k = z * W + x; return s[k - 1] || s[k + 1] || s[k - W] || s[k + W]; }
  sees([ax, az], [bx, bz]) { const l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l * 5); let y = this.y(ax, az); for (let i = 1; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n, h = this.y(x, z); if (!this.free(x, z) || !this.free(x + .18, z) || !this.free(x - .18, z) || !this.free(x, z + .18) || !this.free(x, z - .18) || Math.abs(h - y) > .45) return false; y = h; } return true; }
}
