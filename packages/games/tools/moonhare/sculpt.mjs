// Turns shapes described as blended solids (a signed distance field) into the small meshes
// Moonhare draws. Everything a model has is made here: its surface, colours, soft shading in the
// creases, and how each part follows its bones. models.mjs describes the models; bake.mjs runs it.
const { min, max, abs, sqrt, hypot, exp, PI, sin, cos, round, floor, ceil } = Math;
const D = PI / 180, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rgb = (c) => (Array.isArray(c) ? c : [(c >> 16) & 255, (c >> 8) & 255, c & 255].map((v) => v / 255));
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
// Row-major rotation, turned x then y then z, in degrees; points go in through its transpose.
const rot = ([x = 0, y = 0, z = 0]) => {
  const [a, b, c] = [x * D, y * D, z * D], [sx, cx, sy, cy, sz, cz] = [sin(a), cos(a), sin(b), cos(b), sin(c), cos(c)];
  return [cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz, cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz, -sy, sx * cy, cx * cy];
};

export class Sculpt {
  constructor() { this.prims = []; this.bones = []; this.b = 0; this.k = .05; this.o = {}; this.at = null; }
  // A bone at a point, and everything after it belongs to it until the next.
  bone(name, pos, parent) { let i = this.bones.findIndex((q) => q.name === name); if (i < 0) { i = this.bones.length; this.bones.push({ name, pos, parent: parent ? this.bones.findIndex((q) => q.name === parent) : i ? 0 : -1 }); } this.b = i; return this; }
  // All shapes drawn in f are also moved (and mirrored) by place.
  within(pos, r, s, f) { const was = this.at, m = rot(r || []); this.at = { pos, m, s, was }; f(this); this.at = was; return this; }
  put(type, pos, r, size, col, o = {}) { this.prims.push({ type, pos, m: r ? rot(r) : null, size, col: rgb(col), b: this.b, k: this.k, glow: 0, gloss: 0, ...this.o, ...o, at: this.at }); return this; }
  ball(p, r, c, o) { return this.put('ell', p, null, [r, r, r], c, o); }
  ell(p, s, c, r, o) { return this.put('ell', p, r, s, c, o); }
  box(p, s, c, r, o) { return this.put('box', p, r, s, c, o); } // size: half x, y, z and corner radius
  tor(p, R, r, c, rt, o) { return this.put('tor', p, rt, [R, r], c, o); } // around y
  cyl(p, r, h, c, rt, o) { return this.put('cyl', p, rt, [r, h, o?.r ?? .02], c, o); }
  cone(p, r1, r2, h, c, rt, o) { return this.put('cone', p, rt, [r1, r2, h, o?.r ?? .015], c, o); } // bottom and top radius, half height
  seg(a, b, ra, rb, c, o) { return this.put('seg', a, null, [b, ra, rb], c, o); }
  path(pts, ra, rb, c, o) { const n = pts.length - 1; for (let i = 0; i < n; i++) this.seg(pts[i], pts[i + 1], ra + (rb - ra) * i / n, ra + (rb - ra) * (i + 1) / n, c, o); return this; }
  both(f) { for (const s of [1, -1]) f(s, s > 0 ? 'L' : 'R'); return this; }
  around(n, f) { for (let i = 0; i < n; i++) f(i / n * 2 * PI, i); return this; }
}
const place = (q, at) => { let p = q; for (let a = at; a; a = a.was) { const d = sub(p, a.pos), m = a.m, s = a.s || 1; p = [(m[0] * d[0] + m[3] * d[1] + m[6] * d[2]) / s, (m[1] * d[0] + m[4] * d[1] + m[7] * d[2]) / s, (m[2] * d[0] + m[5] * d[1] + m[8] * d[2]) / s]; } return p; };
const scaleOf = (at) => { let s = 1; for (let a = at; a; a = a.was) s *= a.s || 1; return s; };
// `within` nests, so the outermost placement is undone first.
function sd(p, P) {
  if (p.at) { const chain = []; for (let a = p.at; a; a = a.was) chain.unshift(a); for (const a of chain) P = place(P, { ...a, was: null }); }
  let q = sub(P, p.pos); if (p.m) { const m = p.m; q = [m[0] * q[0] + m[3] * q[1] + m[6] * q[2], m[1] * q[0] + m[4] * q[1] + m[7] * q[2], m[2] * q[0] + m[5] * q[1] + m[8] * q[2]]; }
  const s = p.size; let d;
  switch (p.type) {
    case 'ell': if (s[0] === s[1] && s[1] === s[2]) d = hypot(...q) - s[0]; else { const a = hypot(q[0] / s[0], q[1] / s[1], q[2] / s[2]), b = hypot(q[0] / s[0] ** 2, q[1] / s[1] ** 2, q[2] / s[2] ** 2); d = b < 1e-9 ? -min(...s) : a * (a - 1) / b; } break;
    case 'box': { const r = s[3] ?? .03, x = abs(q[0]) - s[0] + r, y = abs(q[1]) - s[1] + r, z = abs(q[2]) - s[2] + r; d = hypot(max(x, 0), max(y, 0), max(z, 0)) + min(max(x, y, z), 0) - r; break; }
    case 'tor': d = hypot(hypot(q[0], q[2]) - s[0], q[1]) - s[1]; break;
    case 'cyl': { const x = hypot(q[0], q[2]) - s[0] + s[2], y = abs(q[1]) - s[1] + s[2]; d = min(max(x, y), 0) + hypot(max(x, 0), max(y, 0)) - s[2]; break; }
    case 'cone': { const [r1, r2, h, rr] = s, a = hypot(q[0], q[2]) + rr, y = q[1], k2 = [r2 - r1, 2 * h], ca = [a - min(a, y < 0 ? r1 : r2), abs(y) - h], t = clamp(((r2 - a) * k2[0] + (h - y) * k2[1]) / dot([...k2, 0], [...k2, 0])), cb = [a - r2 + k2[0] * t, y - h + k2[1] * t]; d = (cb[0] < 0 && ca[1] < 0 ? -1 : 1) * sqrt(min(ca[0] ** 2 + ca[1] ** 2, cb[0] ** 2 + cb[1] ** 2)) - rr; break; }
    case 'seg': { const b = sub(s[0], p.pos), l = dot(b, b), t = l ? clamp(dot(q, b) / l) : 0; d = hypot(q[0] - b[0] * t, q[1] - b[1] * t, q[2] - b[2] * t) - (s[1] + (s[2] - s[1]) * t); break; }
  }
  return d * (p.at ? scaleOf(p.at) : 1);
}
const smin = (a, b, k) => { if (k <= 0) return min(a, b); const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
const field = (S, P) => { let d = 1e9; for (const p of S.solid) { const e = sd(p, P); d = p.cut ? -smin(-d, e, p.k) : smin(d, e, p.k); } return d; };
const grad = (S, P, e = .004) => { const g = [0, 0, 0], k = [[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]]; for (const v of k) { const f = field(S, [P[0] + v[0] * e, P[1] + v[1] * e, P[2] + v[2] * e]); g[0] += v[0] * f; g[1] += v[1] * f; g[2] += v[2] * f; } const l = hypot(...g) || 1; return g.map((x) => x / l); };

// Surface nets over a grid, skipping blocks the surface cannot reach.
function mesh(S, cell) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; // find the box by walking in from a big coarse grid
  for (let R = S.reach || 3, n = 48, i = 0; i <= n; i++) for (let j = 0; j <= n; j++) for (let k = 0; k <= n; k++) { const P = [i, j, k].map((v) => (v / n * 2 - 1) * R); P[1] += R * .6; const h = R * 2 / n; if (field(S, P) < h * .9) for (let a = 0; a < 3; a++) { lo[a] = min(lo[a], P[a] - h); hi[a] = max(hi[a], P[a] + h); } }
  const n = [0, 1, 2].map((a) => ceil((hi[a] - lo[a]) / cell) + 1), [nx, ny, nz] = n, at = (i, j, k) => i + nx * (j + ny * k), F = new Float32Array(nx * ny * nz).fill(9), B = 6, pos = (i, j, k) => [lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell];
  for (let i = 0; i < nx; i += B) for (let j = 0; j < ny; j += B) for (let k = 0; k < nz; k += B) {
    const d = field(S, pos(i + B / 2, j + B / 2, k + B / 2)), far = abs(d) > B * cell * 1.25; for (let c = k; c < min(nz, k + B); c++) for (let b = j; b < min(ny, j + B); b++) for (let a = i; a < min(nx, i + B); a++) F[at(a, b, c)] = far ? d : field(S, pos(a, b, c));
  }
  const V = [], I = [], id = new Int32Array(F.length).fill(-1), E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = []; let m = 0; for (let q = 0; q < 8; q++) { const v = F[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; c.push(v); if (v < 0) m |= 1 << q; } if (!m || m === 255) continue;
    let s = [0, 0, 0], t = 0; for (const [a, b] of E) if ((c[a] < 0) !== (c[b] < 0)) { const u = c[a] / (c[a] - c[b]); for (let x = 0; x < 3; x++) { const p = (a >> x) & 1, q = (b >> x) & 1; s[x] += p + (q - p) * u; } t++; }
    let P = [lo[0] + (i + s[0] / t) * cell, lo[1] + (j + s[1] / t) * cell, lo[2] + (k + s[2] / t) * cell]; for (let r = 0; r < 2; r++) { const d = field(S, P), g = grad(S, P); P = P.map((v, x) => v - g[x] * clamp(d, -cell * .4, cell * .4) * .9); }
    id[at(i, j, k)] = V.length; V.push(P);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[at(i, j, k)] < 0, q = (p, r, s, t, f) => { const v = [p, r, s, t].map((w) => id[w]); if (v.some((w) => w < 0)) return; f ? I.push(v[0], v[1], v[2], v[0], v[2], v[3]) : I.push(v[0], v[2], v[1], v[0], v[3], v[2]); };
    if (a !== F[at(i + 1, j, k)] < 0) q(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k), a);
    if (a !== F[at(i, j + 1, k)] < 0) q(at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1), a);
    if (a !== F[at(i, j, k + 1)] < 0) q(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k), a);
  }
  return { V, I };
}

// Eyes, brows and such are not blended into anything, so they are laid in as little balls and
// capsules of their own: their edges stay crisp however coarse the body's mesh is.
const ICO = (() => { const t = (1 + sqrt(5)) / 2, v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => p.map((x) => x / hypot(1, t))); let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]; const out = [{ v: v.slice(), f }]; for (let l = 0; l < 2; l++) { const id = new Map(), mid = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (!id.has(k)) { const q = v[a].map((x, i) => x + v[b][i]), h = hypot(...q); id.set(k, v.length); v.push(q.map((x) => x / h)); } return id.get(k); }; f = f.flatMap(([a, b, c]) => { const x = mid(a, b), y = mid(b, c), z = mid(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }); out.push({ v: v.slice(), f }); } return out; })();
function bead(p, level) {
  const { v, f } = ICO[level], V = [], N = []; for (const d of v) { let q, n; if (p.type === 'seg') { const b = sub(p.size[0], p.pos), l = hypot(...b) || 1, t = dot(d, b) / l > 0 ? 1 : 0; q = p.pos.map((x, i) => x + b[i] * t + d[i] * p.size[1 + t]); n = d; } else { const a = d.map((x, i) => x * p.size[i]), w = d.map((x, i) => x / p.size[i]), l = hypot(...w), m = p.m || [1, 0, 0, 0, 1, 0, 0, 0, 1], r = (u) => [0, 1, 2].map((i) => m[i * 3] * u[0] + m[i * 3 + 1] * u[1] + m[i * 3 + 2] * u[2]); q = r(a).map((x, i) => x + p.pos[i]); n = r(w.map((x) => x / l)); } V.push(q); N.push(n); } return { V, N, f };
}

// → { bones, pos, nor, col, mat, skin, lods }
export function bake(make, { cell = .04, err = .004, far = .03, ground = true, reach, soft = .07 } = {}, simplify) {
  const S = new Sculpt(); make(S); S.reach = reach; if (!S.bones.length) S.bone('root', [0, 0, 0]); const lone = (p) => !p.paint && !p.cut && !p.at && p.k === 0 && (p.type === 'seg' || (p.type === 'ell' && max(...p.size) < .2)); S.solid = S.prims.filter((p) => !p.paint && !lone(p)); const paint = S.prims.filter((p) => p.paint);
  const { V, I } = mesh(S, cell), N = [], C = [], M = [], J = [], W = [];
  for (const P of V) {
    const n = grad(S, P); N.push(n); let t = 0, c = [0, 0, 0], gl = 0, gs = 0; const w = new Map(), ds = S.solid.map((p) => (p.cut ? 1e9 : sd(p, P))), near = min(...ds);
    ds.forEach((d, i) => { const p = S.solid[i]; if (p.cut) return; const s = exp(-(((d - near) / max(.004, p.k * .22)) ** 2)); t += s; for (let x = 0; x < 3; x++) c[x] += p.col[x] * s; gl += p.glow * s; gs += p.gloss * s; const v = exp(-(((d - near) / soft) ** 2)); w.set(p.b, (w.get(p.b) || 0) + v); });
    c = c.map((v) => v / t); gl /= t; gs /= t;
    for (const p of paint) { const a = clamp(.5 - sd(p, P) / (p.edge ?? .03)) * (p.mix ?? 1); c = c.map((v, x) => v + (p.col[x] - v) * a); gl += (p.glow - gl) * a; }
    let ao = 1; for (const [h, k] of [[.05, .5], [.13, .6], [.3, .55]]) { const Q = [P[0] + n[0] * h * S_(S), P[1] + n[1] * h * S_(S), P[2] + n[2] * h * S_(S)]; let d = field(S, Q); if (ground) d = min(d, Q[1] + .02); ao *= 1 - k * (1 - clamp(d / (h * S_(S)))); }
    C.push([...c, ao]); M.push([clamp(gl), clamp(gs)]);
    const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, b) => a + b[1], 0); while (top.length < 4) top.push([0, 0]); J.push(top.map((q) => q[0])); W.push(top.map((q) => q[1] / sum));
  }
  const nv = V.length, pf = new Float32Array(V.flat()), af = new Float32Array(nv * 7); for (let i = 0; i < nv; i++) { af.set(N[i], i * 7); af.set(C[i], i * 7 + 3); }
  const thin = (e) => simplify.simplifyWithAttributes(new Uint32Array(I), pf, 3, af, 7, [.35, .35, .35, 1.2, 1.2, 1.2, .5], null, 3, e, ['ErrorAbsolute'])[0];
  const A = thin(err), B = thin(far), use = new Map(), take = (L) => Array.from(L, (i) => { if (!use.has(i)) use.set(i, use.size); return use.get(i); }), lods = [take(A), take(B)], pick = (L) => [...use.keys()].map((i) => L[i]), out = { bones: S.bones, pos: pick(V), nor: pick(N), col: pick(C), mat: pick(M), skin: S.bones.length > 1 ? [pick(J), pick(W)] : null, lods };
  for (const p of S.prims.filter(lone)) for (const l of [0, 1]) { const b = bead(p, l ? (max(...p.size.flat()) > .05 ? 1 : 0) : max(...p.size.slice(p.type === 'seg' ? 1 : 0)) < .02 ? 1 : 2), at = out.pos.length, low = b.V.map((q) => field(S, q) < -.012); b.V.forEach((q, i) => { out.pos.push(q); out.nor.push(b.N[i]); out.col.push([...p.col, .92]); out.mat.push([p.glow, p.gloss]); out.skin?.[0].push([p.b, 0, 0, 0]); out.skin?.[1].push([1, 0, 0, 0]); }); for (const t of b.f) if (!t.every((i) => low[i])) lods[l].push(...t.map((i) => i + at)); }
  return out;
}
const S_ = (S) => S.ao || 1;
