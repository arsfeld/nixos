// Turns a description of a creature or a person into one skinned mesh. Bodies are blobs that melt
// into each other, like clay (a distance field, meshed with surface nets); leaves, wings, horns and
// crystals are added as thin shapes; eyes and mouths are laid over the surface. No page needed: this
// runs in a worker (shaper.js).
import { rgb, clamp, min, max, abs, sqrt, sin, cos, exp, floor, ceil, round, hypot, PI, TAU, mix } from './util.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const V = { sub, add, mul, dot, cross, norm, lerp: lerp3 };
function euler([x, y, z]) { const a = cos(x), b = sin(x), c = cos(y), d = sin(y), e = cos(z), f = sin(z); return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c]; }

export class Sculpt {
  constructor() { this.bones = []; this.names = {}; this.blobs = []; this.marks = [[], []]; this.thin = []; this.decals = []; this.res = 36; this.soft = .016; this.k = .08; }
  bone(name, parent, p) { const i = this.bones.length; this.names[name] = i; this.bones.push({ n: name, p: parent ? this.names[parent] : -1, at: p }); return p; }
  B(n) { const i = this.names[n]; if (i === undefined) throw new Error('no bone ' + n); return i; }
  at(n) { return this.bones[this.B(n)].at; }
  ball(bone, c, r, col, o = {}) { if (typeof r === 'number') r = [r, r, r]; this.blobs.push({ t: 0, b: this.B(bone), c, r, inv: [1 / r[0], 1 / r[1], 1 / r[2]], col: rgb(col), m: o.rot ? euler(o.rot) : null, k: o.k ?? this.k, glow: o.glow || 0, R: max(...r) }); return this; }
  cap(bone, a, b, ra, rb, col, o = {}) { const ba = sub(b, a), l2 = dot(ba, ba) || 1e-6, rr = ra - rb, a2 = l2 - rr * rr; this.blobs.push({ t: 1, b: this.B(bone), a, e: b, ba, l2, rr, a2, il2: 1 / l2, ra, rb, col: rgb(col), k: o.k ?? this.k, glow: o.glow || 0, c: lerp3(a, b, .5), R: sqrt(l2) / 2 + max(ra, rb) }); return this; }
  both(f) { f(1, 'L'); f(-1, 'R'); return this; }
  // crisp markings: f says how far inside the marking a point is
  mark(ch, f, col) { this.marks[ch].push({ f, col: rgb(col) }); return this; }
  patch(ch, c, r, col, rot) { if (typeof r === 'number') r = [r, r, r]; const m = rot ? euler(rot) : null, R = min(...r); return this.mark(ch, (x, y, z) => { let a = x - c[0], b = y - c[1], d = z - c[2]; if (m) [a, b, d] = [m[0] * a + m[3] * b + m[6] * d, m[1] * a + m[4] * b + m[7] * d, m[2] * a + m[5] * b + m[8] * d]; return (1 - sqrt((a / r[0]) ** 2 + (b / r[1]) ** 2 + (d / r[2]) ** 2)) * R; }, col); }
  plate(o) { this.thin.push({ t: 'plate', ...o }); return this; }
  tube(o) { this.thin.push({ t: 'tube', ...o }); return this; }
  gem(o) { this.thin.push({ t: 'gem', ...o }); return this; }
  decal(o) { this.decals.push(o); return this; }

  blobAt(q, x, y, z) {
    if (q.t === 0) {
      let a = x - q.c[0], b = y - q.c[1], c = z - q.c[2]; const m = q.m;
      if (m) { const A = m[0] * a + m[3] * b + m[6] * c, B = m[1] * a + m[4] * b + m[7] * c; c = m[2] * a + m[5] * b + m[8] * c; a = A; b = B; }
      a *= q.inv[0]; b *= q.inv[1]; c *= q.inv[2]; const k0 = sqrt(a * a + b * b + c * c); a *= q.inv[0]; b *= q.inv[1]; c *= q.inv[2]; const k1 = sqrt(a * a + b * b + c * c); return k1 < 1e-9 ? -min(...q.r) : k0 * (k0 - 1) / k1;
    }
    const px = x - q.a[0], py = y - q.a[1], pz = z - q.a[2], ba = q.ba, Y = px * ba[0] + py * ba[1] + pz * ba[2], Z = Y - q.l2, ux = px * q.l2 - ba[0] * Y, uy = py * q.l2 - ba[1] * Y, uz = pz * q.l2 - ba[2] * Y, x2 = ux * ux + uy * uy + uz * uz, y2 = Y * Y * q.l2, z2 = Z * Z * q.l2, k = (q.rr < 0 ? -1 : q.rr > 0 ? 1 : 0) * q.rr * q.rr * x2;
    if ((Z < 0 ? -1 : 1) * q.a2 * z2 > k) return sqrt(x2 + z2) * q.il2 - q.rb; if ((Y < 0 ? -1 : 1) * q.a2 * y2 < k) return sqrt(x2 + y2) * q.il2 - q.ra; return (sqrt(x2 * q.a2 * q.il2) + Y * q.rr) * q.il2 - q.ra;
  }
  field(x, y, z) { let d = 1e9; for (const q of this.blobs) { const e = this.blobAt(q, x, y, z), k = q.k; if (d > 1e8) d = e; else { const h = k - abs(d - e); d = min(d, e) - (h > 0 ? h * h * .25 / k : 0); } } return d; }
  grad(x, y, z, e) { const a = this.field(x + e, y - e, z - e), b = this.field(x - e, y - e, z + e), c = this.field(x - e, y + e, z - e), d = this.field(x + e, y + e, z + e); return [(a - b - c + d) / (4 * e), (-a - b + c + d) / (4 * e), (-a + b - c + d) / (4 * e)]; }

  build() {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const q of this.blobs) { const P = q.t ? [[q.a, q.ra], [q.e, q.rb]] : [[q.c, q.m ? q.R : 0, q.r]]; for (const [c, r, e] of P) for (let i = 0; i < 3; i++) { const R = r || e[i]; lo[i] = min(lo[i], c[i] - R); hi[i] = max(hi[i], c[i] + R); } }
    const big = max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), cell = big / this.res; this.big = big; for (let i = 0; i < 3; i++) { lo[i] -= cell * 1.6; hi[i] += cell * 1.6; }
    const n = [0, 1, 2].map((i) => ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = n, sx = 1, sy = nx, sz = nx * ny, F = new Float32Array(nx * ny * nz), BL = 5, half = cell * (BL) * .5 * 1.74;
    for (let k = 0; k < nz; k += BL) for (let j = 0; j < ny; j += BL) for (let i = 0; i < nx; i += BL) {
      const d = this.field(lo[0] + (i + (BL - 1) / 2) * cell, lo[1] + (j + (BL - 1) / 2) * cell, lo[2] + (k + (BL - 1) / 2) * cell), skip = abs(d) > half * 1.5 + this.k * .4;
      for (let c = k; c < min(nz, k + BL); c++) for (let b = j; b < min(ny, j + BL); b++) for (let a = i; a < min(nx, i + BL); a++) F[a + b * sy + c * sz] = skip ? d : this.field(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c * cell);
    }
    const P = [], N = [], id = new Int32Array(F.length).fill(-1), idx = [];
    const E = [[0, sx], [0, sy], [0, sz], [sx, sx + sy], [sx, sx + sz], [sy, sx + sy], [sy, sy + sz], [sz, sx + sz], [sz, sy + sz], [sx + sy, sx + sy + sz], [sx + sz, sx + sy + sz], [sy + sz, sx + sy + sz]], off = (o) => [o % nx, floor((o % sz) / nx), floor(o / sz)], EO = E.map(([a, b]) => [a, b, off(a), off(b)]);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const o = i + j * sy + k * sz, s = F[o] < 0; if (F[o + sx] < 0 === s && F[o + sy] < 0 === s && F[o + sz] < 0 === s && F[o + sx + sy] < 0 === s && F[o + sx + sz] < 0 === s && F[o + sy + sz] < 0 === s && F[o + sx + sy + sz] < 0 === s) continue;
      let x = 0, y = 0, z = 0, c = 0; for (const [a, b, A, B] of EO) { const u = F[o + a], v = F[o + b]; if (u < 0 === v < 0) continue; const t = u / (u - v); x += A[0] + (B[0] - A[0]) * t; y += A[1] + (B[1] - A[1]) * t; z += A[2] + (B[2] - A[2]) * t; c++; }
      let p = [lo[0] + (i + x / c) * cell, lo[1] + (j + y / c) * cell, lo[2] + (k + z / c) * cell], g; for (let r = 0; r < 2; r++) { g = this.grad(...p, cell * .35); const d = this.field(...p), l = dot(g, g) || 1, m = clamp(d / max(l, .25), -cell * .6, cell * .6); p = [p[0] - g[0] * m, p[1] - g[1] * m, p[2] - g[2] * m]; }
      id[o] = P.length; P.push(p); N.push(norm(g));
    }
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = i + j * sy + k * sz, s = F[o] < 0; for (const [e, u, v] of [[sx, sy, sz], [sy, sz, sx], [sz, sx, sy]]) { if (F[o + e] < 0 === s) continue; const a = id[o - u - v], b = id[o - v], c = id[o], d = id[o - u]; if (a < 0 || b < 0 || c < 0 || d < 0) continue; s ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c); } }
    // what each point is: its colour, its markings and the bones that move it
    const out = { p: [], n: [], c: [], m1: [], m2: [], si: [], sw: [], i: [] }, ws = this.skin ?? big * .05, cs = this.soft * big, mk = 127 / (cell * 1.6), D = new Float32Array(this.blobs.length);
    const push = (p, nn, c, g, m1, m2, w) => { const t = out.p.length / 3; out.p.push(...p); out.n.push(round(nn[0] * 127), round(nn[1] * 127), round(nn[2] * 127), 0); out.c.push(...c.map(round), round(clamp(g) * 255)); out.m1.push(...(m1 || [0, 0, 0, 0])); out.m2.push(...(m2 || [0, 0, 0, 0])); const s = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4); while (s.length < 4) s.push([0, 0]); const sum = s.reduce((a, b) => a + b[1], 0) || 1, q = s.map((b) => round(b[1] / sum * 255)); q[0] += 255 - q[0] - q[1] - q[2] - q[3]; out.si.push(...s.map((b) => b[0])); out.sw.push(...q); return t; }; this.push = push;
    P.forEach((p, v) => {
      let m = 1e9; this.blobs.forEach((q, i) => { D[i] = this.blobAt(q, ...p); if (D[i] < m) m = D[i]; }); const c = [0, 0, 0], W = new Map(); let cw = 0, g = 0;
      this.blobs.forEach((q, i) => { const e = D[i] - m, a = exp(-e / cs * 2), b = exp(-e / ws * 2); if (a > .004) { c[0] += q.col[0] * a; c[1] += q.col[1] * a; c[2] += q.col[2] * a; g += q.glow * a; cw += a; } if (b > .01) W.set(q.b, (W.get(q.b) || 0) + b); });
      const M = this.marks.map((L) => { let bd = -1e9, bc = null; for (const k of L) { const d = k.f(...p); if (d > bd) { bd = d; bc = k.col; } } return bc ? [...bc, clamp(round(128 + bd * mk), 0, 255)] : null; }); push(p, N[v], c.map((x) => x / cw), g / cw, M[0], M[1], W);
    });
    for (const i of idx) out.i.push(i); this.body = P.length;
    for (const t of this.thin) this[t.t + 'Mesh'](t, out);
    // eyes and mouth
    const dc = { p: [], n: [], uv: [], si: [], i: [] };
    for (const d of this.decals) this.decalMesh(d, dc, big);
    const A = (T, a) => new T(a); return { bones: this.bones, big, lo, hi, tris: out.i.length / 3, pos: A(Float32Array, out.p), nor: A(Int8Array, out.n), col: A(Uint8Array, out.c), m1: A(Uint8Array, out.m1), m2: A(Uint8Array, out.m2), si: A(Uint8Array, out.si), sw: A(Uint8Array, out.sw), idx: A(Uint16Array, out.i), face: dc.i.length ? { pos: A(Float32Array, dc.p), nor: A(Float32Array, dc.n), uv: A(Float32Array, dc.uv), si: A(Uint8Array, dc.si), idx: A(Uint16Array, dc.i) } : null };
  }

  // A leaf, feather, ear, fin or wing: {bone, at, dir, face, len, w, prof, col, tip, inner, bend, thick, skew, glow}
  plateMesh(o, out) {
    const U = o.seg || 6, VN = U < 5 ? 2 : 4, d = norm(o.dir), f = norm(sub(o.face || [0, 0, 1], mul(d, dot(o.face || [0, 0, 1], d)))), s = cross(d, f), b = this.B(o.bone), prof = PROF[o.prof || 'leaf'], col = rgb(o.col), tip = rgb(o.tip || o.col), inn = o.inner ? rgb(o.inner) : null, th = (o.thick ?? .06) * o.w, W = new Map([[b, 1]]);
    const pt = (u, v, side) => { const [a, c] = prof(u), hw = o.w / 2, y = (v < 0 ? a : c) * v * hw + (o.skew || 0) * u * u * o.len, x = u * o.len * (1 - (o.notch || 0) * (1 - abs(v)) * u * u), bend = (o.bend || 0) * u * u * o.len + (o.cup || 0) * v * v * hw * max(a, c), puff = th * sqrt(max(0, 1 - v * v)) * sqrt(max(0, sin(PI * clamp(u * .94 + .03)))); return add(o.at, add(add(mul(d, x), mul(s, y)), mul(f, bend + puff * side))); };
    for (const side of [1, -1]) {
      const rows = []; for (let i = 0; i <= U; i++) { const u = i / U, row = []; for (let j = 0; j <= VN; j++) { const v = j / VN * 2 - 1, p = pt(u, v, side), e = .02, a = sub(pt(min(1, u + e), v, side), pt(max(0, u - e), v, side)), c = sub(pt(u, min(1, v + e), side), pt(u, max(-1, v - e), side)); let n = cross(a, c); if (hypot(...n) < 1e-9) n = f; n = norm(n); if (dot(n, f) * side < 0) n = mul(n, -1); n = norm(add(n, mul(s, v * .5))); const k = u ** (o.fade || 1.3); let C = lerp3(col, tip, k), m = null; if (inn && side > 0) m = [...inn, clamp(round(128 + (.66 - max(abs(v), abs(u - .48) * 1.7)) * 230), 0, 255)]; row.push(this.push(p, n, C, o.glow || 0, m, null, W)); } rows.push(row); }
      for (let i = 0; i < U; i++) for (let j = 0; j < VN; j++) { const a = rows[i][j], c = rows[i + 1][j], e = rows[i + 1][j + 1], g = rows[i][j + 1]; side < 0 ? out.i.push(a, c, e, a, e, g) : out.i.push(a, e, c, a, g, e); }
    }
  }
  // A horn, tail, antenna or vine: {bone|bones, pts, r:[...], col, tip, ring}
  tubeMesh(o, out) {
    const pts = o.smooth === false ? o.pts : spline(o.pts, o.n || 4), M = pts.length, S = o.sides || 7, col = rgb(o.col), tip = rgb(o.tip || o.col), bs = (o.bones || [o.bone]).map((n) => this.B(n)), rows = []; let up = [.123, .97, .21];
    for (let i = 0; i < M; i++) {
      const u = i / (M - 1), t = norm(sub(pts[min(M - 1, i + 1)], pts[max(0, i - 1)])); let a = norm(cross(t, up)); const c = cross(a, t); up = c; const R = o.r, q = u * (R.length - 1), k = min(R.length - 2, floor(q)), rad = mix(R[k], R[k + 1], q - k), row = [], bq = u * (bs.length - 1), bk = min(bs.length - 1, floor(bq)), W = new Map([[bs[bk], 1 - (bq - bk)]]); if (bs[bk + 1] !== undefined && bq > bk) W.set(bs[bk + 1], bq - bk);
      let C = lerp3(col, tip, u ** (o.fade || 1)); if (o.ring && floor(u * o.ring[0]) % 2) C = rgb(o.ring[1]); const gl = mix(o.glow || 0, o.tipGlow ?? o.glow ?? 0, u);
      for (let j = 0; j < S; j++) { const g = j / S * TAU, n = add(mul(a, cos(g)), mul(c, sin(g) * (o.flat || 1))); row.push(this.push(add(pts[i], mul(n, rad)), norm(n), C, gl, null, null, W)); } rows.push(row);
    }
    for (let i = 0; i < M - 1; i++) for (let j = 0; j < S; j++) { const q = (j + 1) % S; out.i.push(rows[i][j], rows[i + 1][j], rows[i + 1][q], rows[i][j], rows[i + 1][q], rows[i][q]); }
    for (const [i, s] of [[0, -1], [M - 1, 1]]) { const t = norm(sub(pts[min(M - 1, i + 1)], pts[max(0, i - 1)])), R = s < 0 ? o.r[0] : o.r[o.r.length - 1], W = new Map([[s < 0 ? bs[0] : bs[bs.length - 1], 1]]), c = this.push(add(pts[i], mul(t, s * R * .6)), mul(t, s), s < 0 ? col : tip, s < 0 ? o.glow || 0 : o.tipGlow ?? o.glow ?? 0, null, null, W); for (let j = 0; j < S; j++) { const q = (j + 1) % S; s < 0 ? out.i.push(c, rows[i][j], rows[i][q]) : out.i.push(c, rows[i][q], rows[i][j]); } }
  }
  // A crystal or a cut block: {bone, at, dir, len, r, sides, col, tip, glow, taper, base}
  gemMesh(o, out) {
    const d = norm(o.dir || [0, 1, 0]), a = norm(cross(d, abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), b = cross(d, a), S = o.sides || 6, col = rgb(o.col), tip = rgb(o.tip || o.col), W = new Map([[this.B(o.bone), 1]]), R = o.r, L = o.len, tp = o.taper ?? .62;
    const ring = (u, r) => { const l = []; for (let j = 0; j < S; j++) { const g = (j + (o.spin || 0)) / S * TAU; l.push(add(o.at, add(mul(d, u * L), add(mul(a, cos(g) * r), mul(b, sin(g) * r * (o.flat || 1)))))); } return l; };
    const rings = (o.rings || [[0, .55], [.14, 1], [tp, .92], [1, 0]]).map(([u, r]) => [u, ring(u, r * R)]), tri = (p, q, r, u) => { const n = norm(cross(sub(q, p), sub(r, p))), c = [[p, u[0]], [q, u[1]], [r, u[2]]].map(([x, t]) => this.push(x, n, lerp3(col, tip, t), (o.glow || 0) * (.6 + .4 * t), null, null, W)); out.i.push(...c); };
    for (let i = 0; i < rings.length - 1; i++) { const [u, A] = rings[i], [v, B] = rings[i + 1]; for (let j = 0; j < S; j++) { const q = (j + 1) % S; tri(A[j], A[q], B[q], [u, u, v]); tri(A[j], B[q], B[j], [u, v, v]); } }
    for (const [k, s] of [[0, 1], [rings.length - 1, -1]]) { const [u, A] = rings[k], c = add(o.at, mul(d, u * L)); for (let j = 0; j < S; j++) { const q = (j + 1) % S; s > 0 ? tri(c, A[q], A[j], [u, u, u]) : tri(c, A[j], A[q], [u, u, u]); } }
  }
  // {bone, at, dir (into the surface), up, w, h, cell}
  decalMesh(o, out, big) {
    const d = norm(o.dir), up0 = o.up || [0, 1, 0], r = norm(cross(up0, d)), u = cross(d, r), GX = 8, GY = 8, base = out.p.length / 3, eps = big * (o.lift ?? .004), b = this.B(o.bone), [c, rw] = o.cell, hit = [], R = o.roll || 0, cr = cos(R), sr = sin(R); let zb = -1;
    for (let j = 0; j <= GY; j++) for (let i = 0; i <= GX; i++) {
      let x = (i / GX - .5) * o.w, y = (j / GY - .5) * o.h; [x, y] = [x * cr - y * sr, x * sr + y * cr]; const s = add(o.at, add(add(mul(r, -x), mul(u, y)), mul(d, -big * .3))); let t = 0, ok = false; for (let q = 0; q < 40; q++) { const e = this.field(...add(s, mul(d, t))); if (e < big * .0006) { ok = true; break; } t += max(e * .85, big * .0004); if (t > big * .9) break; }
      hit.push([s, t, ok]); if (ok) zb = max(zb, t);
    }
    hit.forEach(([s, t, ok], q) => { const p = add(s, mul(d, ok ? t : zb)), n = ok ? norm(this.grad(...p, big * .006)) : mul(d, -1), e = add(p, mul(n, eps)); out.p.push(...e); out.n.push(...n); const i = q % (GX + 1), j = floor(q / (GX + 1)); out.uv.push(c, rw, i / GX, j / GY); out.si.push(b); });
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) { const q = base + j * (GX + 1) + i, f = [q, q + 1, q + GX + 2, q + GX + 1]; if (f.some((v) => !hit[v - base][2])) continue; out.i.push(f[0], f[1], f[2], f[0], f[2], f[3]); }
  }
}

const S = (a, b, t) => { t = clamp((t - a) / (b - a)); return t * t * (3 - 2 * t); };
// How wide each side of a plate is along its length.
export const PROF = {
  leaf: (u) => { const w = sin(PI * u ** .8) ** .9; return [w, w]; },
  petal: (u) => { const w = sin(PI * clamp(u ** 1.5 * .93 + .02)) ** .62; return [w, w]; },
  round: (u) => { const w = sqrt(max(0, 1 - (u * 2 - 1) ** 2)); return [w, w]; },
  ear: (u) => { const w = (S(0, .28, u) * .45 + .55) * sqrt(max(0, 1 - u ** 2.6)); return [w, w]; },
  long: (u) => { const w = (.5 + .5 * S(0, .5, u)) * sqrt(max(0, 1 - ((u - .55) / .45) ** 2 * (u > .55 ? 1 : 0))); return [w, w]; },
  point: (u) => { const w = (1 - u) ** .75 * (.75 + .25 * S(0, .2, u)); return [w, w]; },
  feather: (u) => { const w = S(-.25, .2, u) * sqrt(max(0, 1 - u ** 3)); return [w * .8, w]; },
  wing: (u) => [.34 + .1 * sin(u * PI), (1 - u ** 2.2) * (.8 + .2 * abs(cos(u * PI * 3.2))) + .02],
  bat: (u) => [.1 * (1 - u) + .02, (1 - u ** 1.6) * (.62 + .38 * abs(cos(u * PI * 3)) ** .6) + .02],
  moth: (u) => { const w = S(-.2, .55, u) * sqrt(max(0, 1 - ((u - .62) / .38) ** 2 * (u > .62 ? 1 : 0))); return [w * .8, w * 1.15]; },
  fin: (u) => [.12 * (1 - u), (1 - u) ** .6 * (.86 + .14 * cos(u * 22))],
  tail: (u) => { const w = .12 + .88 * S(.1, 1, u) * (u > .9 ? 1 - (u - .9) * 2 : 1); return [w, w]; },
  drop: (u) => { const w = sin(PI * clamp(u * .9 + .05)) * (1 - u) ** .35 * 1.3; return [w, w]; },
  maple: (u) => { const w = sin(PI * u ** .8) * (.68 + .32 * abs(sin(u * PI * 3.5))); return [w, w]; },
  bolt: (u) => { const z = [.55, .5, .15, .62, .4, .12, .34, 0], q = u * 7, k = min(6, floor(q)), a = mix(z[k], z[k + 1], q - k); const y = [.1, .36, .62, .1, .3, .42, .05, 0], c = mix(y[k], y[k + 1], q - k); return [a, c]; },
  heart: (u) => { const w = u < .7 ? S(-.05, .72, u) ** .9 : sqrt(max(0, 1 - ((u - .7) / .3) ** 2)); return [w, w]; },
  strap: (u) => { const w = 1 - S(.86, 1, u) * .7; return [w, w]; },
};
function spline(p, n) { if (p.length < 3) { const o = []; for (let i = 0; i <= n; i++) o.push(lerp3(p[0], p[1], i / n)); return o; } const o = []; for (let i = 0; i < p.length - 1; i++) { const a = p[max(0, i - 1)], b = p[i], c = p[i + 1], d = p[min(p.length - 1, i + 2)]; for (let j = 0; j < n; j++) { const t = j / n, t2 = t * t, t3 = t2 * t; o.push([0, 1, 2].map((k) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3))); } } o.push(p[p.length - 1]); return o; }
