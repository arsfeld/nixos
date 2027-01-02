// From solids to something to look at: meshes for every shape, with the shade that things near each
// other throw into corners worked out once for each point.
import { T, KIND } from './render.js';
import { V, clamp } from './solid.js';
const { ceil, max, min, PI, sin, cos, hypot, sqrt, abs, round } = Math;
const ICO = { v: [], f: [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]] }; { const t = (1 + sqrt(5)) / 2, l = hypot(1, t); for (const p of [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]) ICO.v.push(p.map((x) => x / l)); }
const spheres = {};
function sphere(n) { // an even ball, each edge cut in n
  if (spheres[n]) return spheres[n]; const P = [], I = [], id = new Map(), at = (x, y, z) => { const l = hypot(x, y, z), k = `${round(x / l * 1e4)},${round(y / l * 1e4)},${round(z / l * 1e4)}`; let i = id.get(k); if (i === undefined) { id.set(k, (i = P.length)); P.push([x / l, y / l, z / l]); } return i; };
  for (const [a, b, c] of ICO.f) { const A = ICO.v[a], B = ICO.v[b], C = ICO.v[c], R = []; for (let i = 0; i <= n; i++) { R.push([]); for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v; R[i].push(at(A[0] * w + B[0] * u + C[0] * v, A[1] * w + B[1] * u + C[1] * v, A[2] * w + B[2] * u + C[2] * v)); } } for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) { I.push(R[i][j], R[i + 1][j], R[i][j + 1]); if (j < n - i - 1) I.push(R[i + 1][j], R[i + 1][j + 1], R[i][j + 1]); } }
  return (spheres[n] = { P, I });
}
const cuts = (h, r, step) => { const n = max(1, ceil((2 * (h - r)) / step)), a = [-h, -h + r * .3, ...Array.from({ length: n + 1 }, (_, i) => -(h - r) + i / n * 2 * (h - r)), h - r * .3, h]; return a; };
// Points, normals, uv and triangles in the solid's own space. `edge` is 0 on rounded rims.
function shape(s, step) {
  const P = [], N = [], UV = [], E = [], I = [], add = (p, n, u, v, e = 1) => { P.push(p); N.push(n); UV.push([u, v]); E.push(e); return P.length - 1; };
  const grid = (rows, cols, f, flip) => { const at = []; for (let i = 0; i < rows; i++) { at.push([]); for (let j = 0; j < cols; j++) at[i].push(f(i, j)); } for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { const [a, b, c, d] = [at[i][j], at[i][j + 1], at[i + 1][j + 1], at[i + 1][j]]; flip ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d); } };
  const lathe = (prof, seg, flip) => grid(prof.length, seg + 1, (i, j) => { const a = j / seg * 2 * PI, [r, y, nr, ny, e = 1] = prof[i], flat = abs(ny) > .8; return add([sin(a) * r, y, cos(a) * r], [sin(a) * nr, ny, cos(a) * nr], flat ? sin(a) * r : a * (s.R || r), flat ? cos(a) * r : y, e); }, flip);
  switch (s.type) {
    case 'ball': { const n = clamp(round(s.R * 1.05 / (s.hills ? step * .62 : step)), 4, 34), g = sphere(n), p = new V(), o = new V(); for (const d of g.P) { let r = s.R; if (s.hills) { r = s.R; for (let i = 0; i < 6; i++) r -= s.sd_(s, d[0] * r, d[1] * r, d[2] * r) * 1.1; } p.set(d[0] * r, d[1] * r, d[2] * r); if (s.hills) { const q = p.clone().applyQuaternion(s.q).add(s.pos); s.normal(q, o).applyQuaternion(s.iq); } else o.set(...d); add(p.toArray(), o.toArray(), d[0] * r, d[2] * r); } I.push(...g.I); break; }
    case 'box': { const [hx, hy, hz] = s.h, r = min(s.round, hx, hy, hz); for (const [a, b, c, sg] of [[0, 2, 1, 1], [0, 2, 1, -1], [0, 1, 2, 1], [0, 1, 2, -1], [2, 1, 0, 1], [2, 1, 0, -1]]) { const A = cuts(s.h[a], r, step), B = cuts(s.h[b], r, step), even = (a === 0 && b === 1) || (a === 2 && b === 1 ? false : false); grid(A.length, B.length, (i, j) => { const q = [0, 0, 0]; q[a] = A[i]; q[b] = B[j]; q[c] = s.h[c] * sg; const k = q.map((x, t) => clamp(x, -(s.h[t] - r), s.h[t] - r)), n = q.map((x, t) => x - k[t]), l = hypot(...n) || 1; for (let t = 0; t < 3; t++) { n[t] /= l; q[t] = k[t] + n[t] * r; } const e = i > 1 && j > 1 && i < A.length - 2 && j < B.length - 2 ? 1 : 0; return add(q, n, c === 1 ? q[0] : q[a], c === 1 ? q[2] : q[b], e); }, (sg > 0) === (c === 1 ? false : c === 2 ? true : false)); void even; } break; }
    case 'cyl': { const r = s.round, R = s.R, H = s.H, m = max(1, ceil((R - r) / step)), h = max(1, ceil(2 * (H - r) / step)), pr = []; for (let i = 0; i <= m; i++) pr.push([(R - r) * i / m, H, 0, 1, i < m ? 1 : .6]); for (const a of [.35, .7, 1.05]) pr.push([R - r + sin(a) * r, H - r + cos(a) * r, sin(a), cos(a), 0]); for (let i = 0; i <= h; i++) pr.push([R, H - r - i / h * 2 * (H - r), 1, 0]); for (const a of [1.05, .7, .35]) pr.push([R - r + sin(a) * r, -H + r - cos(a) * r, sin(a), -cos(a), 0]); for (let i = m; i >= 0; i--) pr.push([(R - r) * i / m, -H, 0, -1]); lathe(pr, clamp(ceil(R * 6.3 / step), 14, 64), true); break; }
    case 'cap': { const R = s.R, H = s.H, k = max(3, ceil(R * 1.57 / step)), h = max(1, ceil(2 * H / step)), pr = []; for (let i = 0; i <= k; i++) { const a = i / k * PI / 2; pr.push([sin(a) * R, H + cos(a) * R, sin(a), cos(a)]); } for (let i = 1; i < h; i++) pr.push([R, H - i / h * 2 * H, 1, 0]); for (let i = k; i >= 0; i--) { const a = i / k * PI / 2; pr.push([sin(a) * R, -H - cos(a) * R, sin(a), -cos(a)]); } lathe(pr, clamp(ceil(R * 6.3 / step), 10, 64), true); break; }
    case 'ring': { const a = clamp(ceil(s.R * 6.3 / step), 20, 96), b = clamp(ceil(s.r * 6.3 / step), 10, 40); grid(a + 1, b + 1, (i, j) => { const u = i / a * 2 * PI, w = j / b * 2 * PI, q = s.R + cos(w) * s.r; return add([sin(u) * q, sin(w) * s.r, cos(u) * q], [sin(u) * cos(w), sin(w), cos(u) * cos(w)], u * s.R, w * s.r); }, true); break; }
    case 'tube': { const { R, H, thick } = s, n = clamp(ceil(R * 6.3 / step), 20, 72), h = max(2, ceil(2 * H / step)), a = [], b = []; for (let i = 0; i <= h; i++) a.push([R, H - i / h * 2 * H, -1, 0]); for (let i = 0; i <= h; i += 2) b.push([R + thick, H - i / h * 2 * H, 1, 0]); lathe(a, n, false); lathe(b, n, true); lathe([[R, H, 0, 1, 0], [R + thick, H, 0, 1, 0]], n, true); lathe([[R + thick, -H, 0, -1, 0], [R, -H, 0, -1, 0]], n, true); break; }
  }
  return { P, N, UV, E, I };
}
const hex = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
// One geometry from several solids. `world`: in the world's space, or else the (single) solid's own.
export function landGeometry(w, list, { world = true, step = 1 } = {}) {
  const pos = [], nor = [], uv = [], kind = [], col = [], idx = []; const p = new V(), n = new V(), q = new V(), up = new V();
  for (const s of list) {
    const g = shape(s, s.type === 'box' && max(...s.h) < 3 ? step * .8 : step), base = pos.length / 3, k = KIND[s.mat] ?? 1, tint = s.tint ? hex(s.tint) : [255, 255, 255], F = w.fields.find((f) => f.solid === s), plate = k === KIND.plate || k === KIND.echo;
    const near = w.solids.filter((o) => o !== s && !o.moves && o.on && o.type !== 'cave' && o.beat === undefined && !o.echo && o.pos.distanceTo(s.pos) < s.reach + o.reach + 2);
    for (let i = 0; i < g.P.length; i++) {
      p.set(...g.P[i]); n.set(...g.N[i]); const wp = p.clone().applyQuaternion(s.q).add(s.pos), wn = n.clone().applyQuaternion(s.q); if (world) { pos.push(wp.x, wp.y, wp.z); nor.push(wn.x, wn.y, wn.z); } else { pos.push(...g.P[i]); nor.push(...g.N[i]); } uv.push(...g.UV[i]);
      if (F) F.up(wp, up); else { const f = w.pull(wp); f ? f.up(wp, up) : up.set(0, 1, 0).applyQuaternion(s.q); } let ao = 1; if (near.length) for (const [h, a] of [[.35, .42], [1, .36]]) { q.copy(wp).addScaledVector(wn, h); let d = h; for (const o of near) { if (q.distanceTo(o.pos) - o.reach > h) continue; d = min(d, o.sd(q)); } ao *= 1 - a * (1 - clamp(d / h)); } if (s.type === 'tube') ao *= .92;
      kind.push(k, plate ? (g.E[i] ? .3 : 0) : wn.dot(up), s.belt ? s.belt.z : s.beat ?? g.E[i]); col.push(...tint, round(ao * 255));
    }
    for (const i of g.I) idx.push(base + i);
  }
  const G = new T.BufferGeometry(), A = (k, a, m) => G.setAttribute(k, new T.Float32BufferAttribute(a, m)); A('position', pos, 3); A('normal', nor, 3); A('uv', uv, 2); A('aKind', kind, 3); G.setAttribute('aCol', new T.Uint8BufferAttribute(col, 4, true)); G.setIndex(pos.length / 3 > 65535 ? new T.Uint32BufferAttribute(idx, 1) : new T.Uint16BufferAttribute(idx, 1)); G.computeBoundingSphere(); return G;
}
