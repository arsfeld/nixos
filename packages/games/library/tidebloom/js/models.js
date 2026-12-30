// Every living thing, built from arithmetic. Each builder returns one BufferGeometry carrying,
// besides the usual attributes, `flex` (how far the current moves a vertex) and `glow` (how much
// of its own light it gives).
import * as THREE from './three.module.min.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;

class Shape {
  constructor() { this.p = []; this.c = []; this.f = []; this.g = []; this.uv = []; this.i = []; }
  v(x, y, z, col, flex = 0, glow = 0, u = 0, w = 0) { this.p.push(x, y, z); this.c.push(...col); this.f.push(flex); this.g.push(glow); this.uv.push(u, w); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  // A grid of (nu+1) x (nv+1) points; `at(u, v)` gives [x, y, z, colour, flex, glow, s, t].
  sheet(nu, nv, at, flip) {
    const o = this.p.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) this.v(...at(i / nu, j / nv));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = o + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      flip ? this.i.push(a, c, b, b, c, d) : this.i.push(a, b, c, b, d, c);
    }
  }
  // A tube along points, closed with a dome. The caller styles it by t, 0 at the root to 1 at the tip.
  tube(pts, rad, col, { sides = 6, flex = () => 0, glow = () => 0, dome = true, wob = 0 } = {}) {
    const n = pts.length, o = this.p.length / 3, T = V(), N = V(), B = V(), up = V();
    T.subVectors(pts[1], pts[0]).normalize();
    up.set(Math.abs(T.y) > 0.9 ? 1 : 0, Math.abs(T.y) > 0.9 ? 0 : 1, 0);
    N.crossVectors(T, up).normalize();
    const rows = [];
    for (let k = 0; k < n; k++) rows.push([pts[k], rad(k / (n - 1)), k / (n - 1)]);
    if (dome) { const e = pts[n - 1], r = rad(1), d = V().subVectors(e, pts[n - 2]).normalize(); rows.push([e.clone().addScaledVector(d, r * 0.62), r * 0.78, 1], [e.clone().addScaledVector(d, r), 0.0001, 1]); }
    rows.forEach(([q, r, t], k) => {
      const nx = rows[Math.min(k + 1, rows.length - 1)][0], pv = rows[Math.max(0, k - 1)][0];
      T.subVectors(nx, pv).normalize(); N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N);
      const c = col(t), f = flex(t), g = glow(t);
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * TAU, w = r * (1 + (wob ? Math.sin(a * 3 + t * 19) * wob : 0)), x = Math.cos(a) * w, y = Math.sin(a) * w;
        this.v(q.x + N.x * x + B.x * y, q.y + N.y * x + B.y * y, q.z + N.z * x + B.z * y, c, f, g);
      }
    });
    for (let k = 0; k < rows.length - 1; k++) for (let s = 0; s < sides; s++) {
      const a = o + k * sides + s, b = o + k * sides + ((s + 1) % sides), c = a + sides, d = b + sides;
      this.i.push(a, b, c, b, d, c);
    }
  }
  ball(x, y, z, r, col, { ns = 10, nt = 7, flex = 0, glow = 0, sy = 1, sz = 1 } = {}) {
    this.sheet(ns, nt, (u, v) => { const a = u * TAU, b = v * Math.PI, s = Math.sin(b); return [x + r * s * Math.cos(a), y - r * sy * Math.cos(b), z - r * sz * s * Math.sin(a), typeof col === 'function' ? col(v, u) : col, flex, glow]; });
  }
  done({ flat = false } = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('flex', new THREE.Float32BufferAttribute(this.f, 1));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(this.g, 1));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i); g.computeVertexNormals();
    // Close the lighting seam where a sheet wraps onto itself.
    const seen = new Map(), P = this.p, N = g.attributes.normal.array;
    if (!flat) {
      for (let k = 0; k < P.length; k += 3) { const id = `${Math.round(P[k] * 4e3)},${Math.round(P[k + 1] * 4e3)},${Math.round(P[k + 2] * 4e3)}`; (seen.get(id) || seen.set(id, []).get(id)).push(k); }
      for (const ks of seen.values()) if (ks.length > 1) {
        let x = 0, y = 0, z = 0; for (const k of ks) { x += N[k]; y += N[k + 1]; z += N[k + 2]; }
        const l = Math.hypot(x, y, z); if (l > 0.3) for (const k of ks) { N[k] = x / l; N[k + 1] = y / l; N[k + 2] = z / l; }
      }
    }
    g.computeBoundingSphere();
    return g;
  }
}
const arc = (n, at) => Array.from({ length: n + 1 }, (_, k) => at(k / n));

// ---------- corals ----------
const CORAL = {
  anemone(r) {
    const s = new Shape(), foot = hex('#7c2f63'), lo = hex('#c23a86'), hi = hex('#ff8fc0'), tip = hex('#ffd9b8');
    s.sheet(18, 5, (u, v) => { const a = u * TAU, w = 0.27 + 0.1 * v * v + 0.03 * Math.sin(a * 6); return [Math.cos(a) * w, v * 0.24, -Math.sin(a) * w, mix(foot, lo, v), 0.03 * v]; });
    s.sheet(18, 2, (u, v) => { const a = u * TAU, w = 0.37 * (1 - v); return [Math.cos(a) * w, 0.24 - 0.05 * v, -Math.sin(a) * w, mix(lo, foot, v), 0.03]; });
    const N = 46;
    for (let k = 0; k < N; k++) {
      const q = Math.sqrt((k + 0.6) / N), a = k * 2.39996 + r() * 0.3, len = 0.42 + 0.2 * r() + (1 - q) * 0.16, lean = 0.12 + q * 0.95, bend = (r() - 0.5) * 0.7;
      const x0 = Math.cos(a) * q * 0.33, z0 = Math.sin(a) * q * 0.33;
      s.tube(arc(5, (t) => { const o = lean * len * Math.pow(t, 1.35), b = bend * t * t * 0.3; return V(x0 + Math.cos(a) * o - Math.sin(a) * b, 0.2 + len * (t - 0.3 * q * t * t), z0 + Math.sin(a) * o + Math.cos(a) * b); }),
        (t) => 0.045 - 0.018 * t + 0.03 * sm(0.72, 0.95, t), (t) => (t < 0.7 ? mix(lo, hi, t / 0.7) : mix(hi, tip, sm(0.7, 0.92, t))), { sides: 6, flex: (t) => t * t * 0.9, glow: (t) => 0.22 * sm(0.75, 1, t) });
    }
    return s.done();
  },
  sponge(r) {
    const s = new Shape(), lo = hex('#5a3fb0'), hi = hex('#a98bff'), lip = hex('#efe2ff'), inn = hex('#2a1660'), n = 5 + ((r() * 2) | 0);
    for (let k = 0; k < n; k++) {
      const a = k * 2.4 + r() * 0.5, d = k ? 0.17 + 0.09 * r() : 0, h = (k ? 0.45 + 0.4 * r() : 0.98), w = 0.115 + 0.035 * r(), lx = Math.cos(a) * d, lz = Math.sin(a) * d, ph = r() * 9;
      const mid = (t) => [lx * (1 + t * 0.95), h * t, lz * (1 + t * 0.95)];
      const ring = (u, t, rad, c, g = 0) => { const [x, y, z] = mid(t), b = u * TAU, rr = rad * (1 + 0.05 * Math.sin(b * 4 + t * 7 + ph) + 0.035 * Math.sin(t * 34 + ph)); return [x + Math.cos(b) * rr, y, z - Math.sin(b) * rr, c, t * t * 0.12, g]; };
      s.sheet(13, 9, (u, t) => ring(u, t, w * (0.72 + 0.42 * Math.sqrt(t)), mix(lo, hi, t)));
      s.sheet(13, 3, (u, t) => { const b = t * Math.PI, o = ring(u, 1, w * (1.14 - 0.17 * (1 - Math.cos(b)) / 2), mix(lip, hi, t * 0.6), 0.1); o[1] += Math.sin(b) * 0.03; return o; });
      s.sheet(13, 3, (u, t) => ring(u, 1 - t * 0.5, w * (0.97 - 0.1 * t), mix(hi, inn, Math.min(1, t * 2.4))));
    }
    return s.done();
  },
  staghorn(r) {
    const s = new Shape(), lo = hex('#b2542c'), mid = hex('#ff9350'), tip = hex('#fff3d2');
    const grow = (p, d, len, rad, lev) => {
      const b = V((r() - 0.5) * 0.35, 0.28, (r() - 0.5) * 0.35), end = V();
      const pts = arc(4, (t) => { const q = p.clone().addScaledVector(d, len * t).addScaledVector(b, len * t * t * 0.6); end.copy(q); return q; });
      const last = lev === 0;
      s.tube(pts, (t) => rad * (1 - 0.32 * t), (t) => { const hgt = Math.min(1, (p.y + (end.y - p.y) * t) / 0.85), c = mix(lo, mid, Math.min(1, hgt * 1.5)); return last ? mix(c, tip, sm(0.35, 0.95, t)) : c; }, { sides: 7, wob: 0.1, flex: () => 0, glow: (t) => (last ? 0.16 * sm(0.5, 1, t) : 0) });
      if (last) return;
      const nd = V().subVectors(pts[4], pts[3]).normalize(), m = 2 + (r() < 0.45 ? 1 : 0), a0 = r() * TAU;
      for (let k = 0; k < m; k++) {
        const a = a0 + (k / m) * TAU + r() * 0.5, sp = 0.5 + r() * 0.35, side = V(Math.cos(a), 0.1, Math.sin(a));
        grow(pts[k ? 3 : 4].clone(), nd.clone().addScaledVector(side, sp).normalize(), len * (0.62 + r() * 0.22), rad * 0.72, lev - 1);
      }
    };
    s.ball(0, 0.02, 0, 0.2, lo, { sy: 0.6 });
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + r() * 0.5, o = k === 0 ? 0.1 : 0.55 + r() * 0.35; grow(V(Math.cos(a) * 0.06, 0.04, Math.sin(a) * 0.06), V(Math.cos(a) * o, 0.85, Math.sin(a) * o).normalize(), 0.3 + r() * 0.08, 0.062, 2); }
    return s.done();
  },
  brain(r) {
    const s = new Shape(), a0 = r() * 9;
    const lump = (cx, cy, cz, R) => s.sheet(40, 22, (u, v) => {
      const a = u * TAU, b = v * Math.PI * 0.66, w = R * (1 + 0.05 * Math.sin(a * 3 + a0) * Math.sin(b) + 0.03 * Math.sin(a * 5 - a0)), under = sm(0.75, 1, v);
      return [cx + Math.cos(a) * Math.sin(b) * w, cy + Math.cos(b) * w * 0.8, cz + Math.sin(a) * Math.sin(b) * w, mix([1, 1, 1], [0.32, 0.3, 0.3], under), 0, 0, (Math.cos(a) * b * R + cx) * 0.92 + 0.5, (Math.sin(a) * b * R + cz) * 0.92 + a0];
    });
    lump(0, 0.24, 0, 0.5);
    if (r() < 0.6) lump(0.42, 0.08, 0.2, 0.27);
    return s.done();
  },
  fan(r) {
    // Veins that grow toward open water: each step reaches for the food nearest to it.
    const s = new Shape(), lo = hex('#6d1238'), hi = hex('#ff4d7c'), tip = hex('#ffb199');
    const food = []; while (food.length < 1500) { const x = (r() - 0.5) * 1.7, y = 0.16 + r() * 1.15; if ((x / 0.84) ** 2 + ((y - 0.62) / 0.62) ** 2 < 1 && (x * x) / 0.5 < y) food.push([x, y]); }
    const nodes = [{ x: 0, y: 0, up: -1 }]; for (let k = 1; k < 5; k++) nodes.push({ x: 0.012 * Math.sin(k), y: k * 0.045, up: k - 1 });
    const step = 0.036;
    for (let it = 0; it < 80 && food.length; it++) {
      const pull = new Map();
      for (const f of food) { let b = -1, bd = 0.17 * 0.17; for (let k = 0; k < nodes.length; k++) { const dx = f[0] - nodes[k].x, dy = f[1] - nodes[k].y, d = dx * dx + dy * dy; if (d < bd) { bd = d; b = k; } } if (b >= 0) { const m = pull.get(b) || [0, 0], l = Math.sqrt(bd) || 1; m[0] += (f[0] - nodes[b].x) / l; m[1] += (f[1] - nodes[b].y) / l; pull.set(b, m); } }
      if (!pull.size) break;
      for (const [k, [px, py]] of pull) { const l = Math.hypot(px, py) || 1; if (l < 0.05) continue; nodes.push({ x: nodes[k].x + (px / l) * step, y: nodes[k].y + (py / l) * step, up: k }); }
      for (let k = food.length - 1; k >= 0; k--) if (nodes.some((n) => (n.x - food[k][0]) ** 2 + (n.y - food[k][1]) ** 2 < 0.034 * 0.034)) food.splice(k, 1);
      if (nodes.length > 1100) break;
    }
    const w = new Float32Array(nodes.length); for (let k = nodes.length - 1; k > 0; k--) { if (!w[k]) w[k] = 1; w[nodes[k].up] += w[k]; }
    const bow = (x, y) => 0.16 * x * x - 0.1 * Math.sin(y * 2) + 0.03 * Math.sin(x * 7), at = (n) => V(n.x, n.y, bow(n.x, n.y));
    nodes.forEach((n, k) => {
      if (n.up < 0) return;
      const m = nodes[n.up], R = (q) => 0.0068 + 0.0026 * Math.sqrt(q), h = (y) => Math.min(1, y / 1.2), ca = mix(mix(lo, hi, h(m.y) * 1.6 > 1 ? 1 : h(m.y) * 1.6), tip, sm(0.7, 1.1, h(m.y))), cb = mix(mix(lo, hi, Math.min(1, h(n.y) * 1.6)), tip, sm(0.7, 1.1, h(n.y)));
      const ra = R(w[n.up] > w[k] * 3 ? w[k] * 1.4 : w[n.up]), rb = R(w[k]);
      s.tube([at(m), at(n)], (t) => ra + (rb - ra) * t, (t) => mix(ca, cb, t), { sides: 3, dome: false, flex: (t) => 0.42 * h(m.y + (n.y - m.y) * t) ** 2, glow: () => 0.06 });
    });
    s.ball(0, 0, 0, 0.09, lo, { sy: 0.6 });
    return s.done();
  },
  clam(r) {
    const s = new Shape(), shell = hex('#f2e3c6'), band = hex('#a98f78'), blue = hex('#1f5bff'), teal = hex('#19e0c8'), ink = hex('#1a1760'), folds = 6.4, ph = r();
    const lip = (a) => 1 + 0.07 * Math.cos(a * folds + ph), wave = (a) => 0.11 * Math.cos(a * folds + ph);
    const valve = (sd, inn) => s.sheet(48, 12, (u, v) => {
      const a = (u - 0.5) * 2.5, L = 0.12 + 0.88 * v, rad = L * lip(a), X = Math.sin(a) * lip(a) * (0.5 + 0.5 * v) * 0.6, Y = Math.cos(a) * lip(a) * 0.62 * v * v ** 0.15 + 0.1 * v * Math.abs(Math.sin(a)), bulge = Math.sin(Math.min(1, v * 1.02) * 2.0) * 0.3 + v * v * 0.06;
      const Z = sd * (bulge - (inn ? 0.03 : 0)) + wave(a) * v * v * (1.4), rings = 0.5 + 0.5 * Math.sin(v * 34);
      return [X, Y, Z, inn ? mix(shell, blue, 0.45) : mix(mix(mix(shell, band, rings * 0.3 * v), band, sm(0.4, 0, v) * 0.7), hex('#6f5a4e'), sm(0.1, -0.9, Math.cos(a * folds + ph) * sd) * 0.6 * v), 0, 0];
    }, inn ? sd < 0 : sd > 0);
    valve(1); valve(-1); valve(1, true); valve(-1, true);
    s.sheet(56, 12, (u, v) => {
      const a = (u - 0.5) * 2.44, w = v * 2 - 1, rad = lip(a) * (0.985 - 0.17 * (1 - w * w)), ed = Math.abs(w), ruff = Math.sin(a * 23) * 0.016 * ed;
      const spot = 0.5 + 0.5 * Math.sin(a * 31 + Math.sin(w * 9) * 1.4) * Math.sin(w * 13 + a * 4), c = mix(mix(blue, ink, sm(0.35, 0, ed) * 0.85), teal, spot > 0.72 ? 0.95 : 0.12 + 0.55 * sm(0.75, 1, ed));
      return [Math.sin(a) * rad * 0.6, 0.1 * Math.abs(Math.sin(a)) + Math.cos(a) * rad * 0.62 + ruff + 0.02 * ed, w * 0.325 + wave(a) * 1.38, c, 0.05 * (1 - ed), 0.32 + 0.4 * (spot > 0.72)];
    }, true);
    return s.done();
  },
  table(r) {
    const s = new Shape(), under = hex('#4c2a4d'), top = hex('#c9688f'), rim = hex('#ffe6dd'), a0 = r() * 9, H = 0.46;
    const R = (a) => 0.74 * (1 + 0.09 * Math.sin(a * 2 + a0) + 0.05 * Math.sin(a * 5 + a0 * 2));
    s.sheet(16, 6, (u, v) => { const a = u * TAU, w = 0.12 + 0.05 * (1 - v) + 0.32 * v * v * v; return [Math.cos(a) * w, v * H * 0.93, -Math.sin(a) * w, under]; });
    const lift = (q, a) => 0.09 * q * q + 0.02 * Math.sin(a * 3 + a0) * q;
    s.sheet(44, 4, (u, v) => { const a = u * TAU, q = 0.3 + 0.7 * v; return [Math.cos(a) * R(a) * q, H - 0.05 * (1 - v * v) + lift(q, a), -Math.sin(a) * R(a) * q, mix(under, top, v * 0.5)]; });
    s.sheet(44, 6, (u, v) => { const a = u * TAU, q = 1 - v; return [Math.cos(a) * R(a) * q, H + 0.045 * Math.sqrt(Math.min(1, v * 4)) + lift(q, a), -Math.sin(a) * R(a) * q, mix(rim, top, sm(0, 0.3, v)), 0, 0.1 * sm(0.2, 0, v)]; });
    for (let k = 0; k < 210; k++) {
      const q = Math.sqrt((k + 0.5) / 210) * 0.97, a = k * 2.39996, rr = R(a) * q, h = 0.05 + 0.05 * r() + 0.02 * q, x = Math.cos(a) * rr, z = -Math.sin(a) * rr, y = H + 0.03 + lift(q, a), ox = Math.cos(a) * q * 0.035;
      s.tube([V(x, y, z), V(x + ox, y + h, z - Math.sin(a) * q * 0.035)], (t) => 0.026 - 0.008 * t, (t) => mix(mix(top, rim, sm(0.75, 1, q) * 0.6), rim, t * 0.75), { sides: 4, glow: (t) => t * 0.12 });
    }
    return s.done();
  },
  star(r) {
    const s = new Shape(), root = hex('#8c1f1a'), mid = hex('#ff6a1f'), tip = hex('#ffe066'), arms = 15;
    s.ball(0, 0.1, 0, 0.09, root);
    for (let k = 0; k < arms; k++) {
      const a = (k / arms) * TAU + r() * 0.2, len = 0.72 + 0.28 * r(), out = 0.28 + 0.62 * r(), curl = 1.7 + r() * 1.3, pts = [], p = V(Math.cos(a) * 0.05, 0.13, Math.sin(a) * 0.05); let el = Math.PI / 2 - out * 0.75; const n = 14;
      for (let j = 0; j <= n; j++) { pts.push(p.clone()); const t = j / n; el += (curl * t * t * 3.6) / n - (0.5 * out) / n; p.x += (Math.cos(a) * Math.cos(el) * len) / n; p.z += (Math.sin(a) * Math.cos(el) * len) / n; p.y += (Math.sin(el) * len) / n; }
      const col = (t) => (t < 0.5 ? mix(root, mid, t * 2) : mix(mid, tip, (t - 0.5) * 2)), flex = (t) => 0.75 * t * t;
      s.tube(pts, (t) => 0.017 * (1 - 0.7 * t), col, { sides: 4, flex });
      const side = V(-Math.sin(a), 0, Math.cos(a));
      for (let j = 1; j < n; j++) for (let h = 0; h < 2; h++) for (const sg of [-1, 1]) {
        const t = (j + h * 0.5) / n, A = pts[j].clone().lerp(pts[j + 1], h * 0.5), T = V().subVectors(pts[j + 1], pts[j - 1]).normalize(), L = 0.135 * Math.sin(Math.min(1, t * 1.25 + 0.16) * Math.PI * 0.86) + 0.012, c = col(t), e = mix(c, tip, 0.55);
        const q = A.clone().addScaledVector(side, sg * L).addScaledVector(T, L * 0.55), b1 = A.clone().addScaledVector(T, -0.013), b2 = A.clone().addScaledVector(T, 0.013);
        const i0 = s.v(b1.x, b1.y, b1.z, c, flex(t)), i1 = s.v(b2.x, b2.y, b2.z, c, flex(t)), i2 = s.v(q.x, q.y, q.z, e, flex(t) * 1.1, 0.2);
        s.tri(i0, i1, i2);
      }
    }
    return s.done({ flat: true });
  },
  lantern(r) {
    const s = new Shape(), wood = hex('#28405e'), neck = hex('#3f86a0'), a = hex('#ff9d2e'), b = hex('#fff0a8');
    s.ball(0, 0, 0, 0.17, wood, { sy: 0.55 });
    for (let k = 0; k < 13; k++) {
      const q = Math.sqrt(k / 13), an = k * 2.39996 + r() * 0.4, h = 0.86 - 0.5 * q + 0.14 * r(), o = 0.5 * q, R = 0.078 + 0.035 * r();
      const pts = arc(5, (t) => V(Math.cos(an) * o * Math.pow(t, 0.8), h * t, Math.sin(an) * o * Math.pow(t, 0.8))), e = pts[5];
      s.tube(pts, (t) => 0.032 - 0.013 * t, (t) => mix(wood, neck, t), { sides: 6, dome: false, flex: (t) => 0.22 * t * t });
      s.ball(e.x, e.y + R * 0.7, e.z, R, (v) => mix(a, b, sm(0.2, 0.95, v)), { flex: 0.22, glow: 0.75, ns: 12, nt: 9 });
    }
    return s.done();
  },
  jelly(r) {
    const s = new Shape(), rim = hex('#ffd9f0'), body = hex('#a7c8ff'), heart = hex('#ff7fc4');
    s.sheet(32, 12, (u, v) => { const a = u * TAU, b = v * 1.72, w = 0.44 * Math.sin(b) * (1 + 0.035 * Math.cos(a * 8) * v * v), y = 0.3 * Math.cos(b) + 0.02 * Math.cos(a * 8) * v; return [Math.cos(a) * w, y, Math.sin(a) * w, mix(body, rim, sm(0.6, 1, v)), v * v, 0.12 + 0.5 * sm(0.86, 1, v)]; });
    for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU; s.sheet(12, 5, (u, v) => { const b = 0.7 + u * (TAU - 1.4), t = v * TAU, w = 0.075 + 0.02 * Math.cos(t), x = Math.cos(b) * w + 0.125, z = Math.sin(b) * w; return [Math.cos(a) * x - Math.sin(a) * z, 0.17 + 0.02 * Math.sin(t), Math.sin(a) * x + Math.cos(a) * z, heart, 0.2, 0.9]; }); }
    for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4; s.sheet(4, 14, (u, v) => { const w = (u - 0.5) * 0.15 * (1 - v * 0.75), y = 0.1 - v * 0.85, x = 0.07 + 0.07 * Math.sin(v * 5) + Math.abs(u - 0.5) * 0.05 * Math.sin(v * 38); return [Math.cos(a) * x - Math.sin(a) * w, y, Math.sin(a) * x + Math.cos(a) * w, mix(heart, rim, v), 0.35 + v, 0.35]; }); }
    for (let k = 0; k < 24; k++) { const a = (k / 24) * TAU, L = 0.35 + 0.3 * r(); s.sheet(1, 6, (u, v) => { const x = 0.43 - 0.06 * v, w = (u - 0.5) * 0.011; return [Math.cos(a) * x - Math.sin(a) * w, -0.05 - v * L, Math.sin(a) * x + Math.cos(a) * w, rim, 1 + v * 0.8, 0.3]; }); }
    return s.done();
  },
};
export const coral = (id, seed) => CORAL[id](rng(seed * 7919 + id.charCodeAt(0) * 31 + id.length));

// ---------- fish ----------
// Nose at +z. `h` and `w` are half height and half width along the body; the coat is a function of
// t (0 nose, 1 tail root) and y (-1 belly, 1 back).
const curve = (ks, t) => { const x = t * (ks.length - 1), i = Math.min(ks.length - 2, x | 0), f = x - i, a = ks[Math.max(0, i - 1)], b = ks[i], c = ks[i + 1], d = ks[Math.min(ks.length - 1, i + 2)]; return Math.max(0.0001, b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))); };
const BODY = {
  oval: { h: [0.02, 0.17, 0.25, 0.27, 0.235, 0.15, 0.065], w: 0.44 }, disc: { h: [0.015, 0.13, 0.31, 0.39, 0.36, 0.22, 0.06], w: 0.27 },
  dart: { h: [0.015, 0.09, 0.13, 0.14, 0.125, 0.09, 0.04], w: 0.68 }, plump: { h: [0.05, 0.19, 0.26, 0.27, 0.22, 0.13, 0.06], w: 0.8 },
  long: { h: [0.02, 0.09, 0.115, 0.115, 0.105, 0.085, 0.05], w: 0.75 },
};
const W = hex('#ffffff'), K = hex('#12121c');
const bars = (t, at) => at.some(([a, b]) => t > a && t < b);
const COATS = (() => {
  const c = (h) => hex(h), or = c('#ff7a1a'), ye = c('#ffd21f'), bl = c('#1c62ff'), na = c('#14205e'), pk = c('#ff6fae'), vi = c('#8a2be2'), te = c('#46e0d0'), re = c('#ff3b30'), cr = c('#fff1d6'), gr = c('#2fbf6b');
  return {
    clown: { b: 'oval', tail: 'fan', fin: or, edge: K, k: (t) => { const at = [[0.24, 0.36], [0.55, 0.67], [0.9, 1]]; if (bars(t, at)) return W; if (bars(t, at.map(([a, b]) => [a - 0.035, b + 0.035]))) return K; return or; } },
    damsel: { b: 'oval', tail: 'fork', fin: ye, k: (t, y) => mix(ye, cr, sm(-0.2, -1, y) * 0.5) },
    cardinal: { b: 'disc', tail: 'swallow', fin: K, edge: W, tall: 1.7, k: (t, y) => (bars(t, [[0.13, 0.2], [0.38, 0.46], [0.72, 0.8]]) ? K : mix(c('#e9e4f2'), W, sm(0, 1, y))) },
    goby: { b: 'long', tail: 'fan', fin: c('#cfe9ff'), low: 1, k: (t, y) => (Math.abs(y - 0.25) < 0.22 ? c('#27b8ff') : y > 0.4 ? K : mix(W, K, sm(-0.4, 0, y))) },
    chromis: { b: 'oval', tail: 'fork', fin: te, k: (t, y) => mix(c('#9affc8'), c('#1fb6d8'), sm(-0.7, 0.8, y)) },
    butterfly: { b: 'disc', tail: 'fan', fin: ye, snout: 1, k: (t, y) => (t > 0.1 && t < 0.18 ? K : t > 0.86 ? K : mix(W, ye, sm(0.35, 0.75, t + y * 0.15)) .map((q, i) => q * (Math.sin((t * 2 + y * 0.5) * 34) > 0.86 ? 0.55 : 1))) },
    wrasse: { b: 'dart', tail: 'fan', fin: c('#ff5fa2'), edge: bl, tall: 1.3, k: (t, y) => mix(mix(re, vi, sm(0.2, 0.8, t)), y < -0.3 ? cr : re, sm(-0.2, -0.8, y)) },
    puffer: { fine: 1, b: 'plump', tail: 'fan', fin: c('#f7c66b'), low: 1, k: (t, y) => { const d = Math.sin(t * 27) * Math.sin(y * 7 + ((t * 8.6) | 0)); return y < -0.25 ? cr : d > 0.45 ? c('#6b3d1e') : c('#eeb04e'); } },
    anthias: { b: 'oval', tail: 'swallow', fin: vi, edge: ye, k: (t, y) => mix(c('#ff7a5c'), c('#ff4fa0'), sm(-0.5, 0.8, y)) },
    gramma: { b: 'oval', tail: 'fork', fin: vi, k: (t) => mix(c('#8f1fe0'), ye, sm(0.42, 0.58, t)), finBack: ye },
    tang: { b: 'disc', tail: 'fork', fin: bl, edge: K, tailCol: ye, k: (t, y) => { const ring = Math.abs(Math.hypot((t - 0.52) * 2.4, (y - 0.15) * 0.95) - 0.62) < 0.15 && t > 0.24; return ring || (y > 0.72 && t > 0.2) ? K : c('#1553ff'); } },
    mandarin: { fine: 1, b: 'plump', tail: 'fan', fin: c('#ff7a1a'), edge: bl, tall: 1.4, k: (t, y) => { const q = Math.sin(t * 24 + Math.sin(y * 5) * 2.2); return q > 0.25 ? or : q > -0.1 ? gr : c('#0f4dff'); } },
    angel: { fine: 1, b: 'disc', tail: 'fan', fin: na, tailCol: ye, k: (t, y) => (t < 0.1 ? cr : t < 0.24 && y > -0.2 ? K : t < 0.3 ? bl : Math.sin((y + t * 0.5) * 17) > 0.1 ? ye : c('#1b3fc0')) },
    sweetlips: { fine: 1, b: 'oval', tail: 'fan', fin: ye, snout: 0, edge: K, k: (t, y) => (t < 0.09 ? ye : Math.sin(y * 13 + t * 2) > 0.1 ? K : W) },
    idol: { b: 'disc', tail: 'fan', fin: W, crest: 1, snout: 1, tailCol: K, k: (t) => (bars(t, [[0.16, 0.36], [0.76, 0.93]]) ? K : bars(t, [[0.06, 0.1], [0.66, 0.76]]) ? ye : t > 0.45 && t < 0.66 ? mix(W, ye, 0.5) : W) },
    hawk: { b: 'plump', tail: 'fan', fin: re, edge: K, k: (t, y) => (y > 0.62 ? K : mix(re, c('#ff7a50'), sm(0, -1, y))) },
    fusilier: { b: 'dart', tail: 'fork', fin: c('#5aa8ff'), k: (t, y) => (y > 0.45 ? ye : y > -0.1 ? c('#2a7dff') : c('#d7ecff')), tailCol: ye },
    trigger: { fine: 1, b: 'disc', tail: 'fan', fin: ye, k: (t, y) => { if (t < 0.09) return ye; const q = Math.hypot(((t * 6.5) % 1) - 0.5, (((y + 1) * 2.1 + ((t * 6.5) | 0) * 0.5) % 1) - 0.5); return y < 0 && q < 0.36 ? W : y > 0.45 && t > 0.3 && t < 0.65 ? (Math.sin(t * 90) * Math.sin(y * 40) > 0 ? ye : K) : K; } },
    flash: { b: 'oval', tail: 'fork', fin: c('#3b4a6e'), lamp: 1, k: (t, y) => mix(c('#1b2036'), c('#46587f'), sm(-0.6, 0.8, y)) },
    dragon: { fine: 1, b: 'oval', tail: 'swallow', fin: vi, edge: ye, k: (t, y) => (Math.sin((y - t * 0.7) * 11) > 0.3 ? c('#ff9a1f') : c('#ffe15c')) },
  };
})();

export function fish(id) {
  const q = COATS[id], B = BODY[q.b], s = new Shape(), ns = q.fine ? 30 : 16, nt = q.fine ? 72 : 44, L = 1, H = (t) => curve(B.h, t) * (q.snout ? 0.35 + 0.65 * sm(0.06, 0.26, t) : 1), Z = (t) => L * (0.5 - t);
  s.sheet(ns, nt, (u, t) => { const a = u * TAU, h = H(t), y = Math.sin(a), sq = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.85); return [sq * h * B.w * (0.75 + 0.25 * sm(1, 0.3, t)), y * h, Z(t), q.k(t, y), 0, 0.05]; }, true);
  const ed = q.edge || mix(q.fin, W, 0.35);
  const fin = (pts, col) => { const o = pts.map(([x, y, z, e]) => s.v(x, y, z, e ? ed : col, 0, 0.08)); for (let k = 1; k < o.length - 1; k++) s.tri(o[0], o[k], o[k + 1]); };
  // tail: rays from the root to a shaped edge
  const tc = q.tailCol || q.fin, N = 12, shape = { fan: (v) => 0.26 - 0.05 * v * v, fork: (v) => 0.16 + 0.17 * v * v, swallow: (v) => 0.13 + 0.3 * Math.abs(v) ** 2.4 }[q.tail], span = { fan: 0.2, fork: 0.25, swallow: 0.27 }[q.tail];
  for (let k = 0; k < N; k++) { const a = (k / N) * 2 - 1, b = ((k + 1) / N) * 2 - 1, r = H(1), P = (v, e) => s.v(0, v * (e ? span : r), Z(1) - (e ? shape(v) : -0.02), e ? (Math.abs(v) > 0.8 || q.tail === 'fan' ? mix(tc, ed, 0.6) : tc) : tc, 0, 0.08); const x = P(a, 0), y = P(b, 0), z = P(b, 1), w = P(a, 1); s.tri(x, y, z); s.tri(x, z, w); }
  // back and belly fins
  const strip = (t0, t1, sg, hgt, back) => { const M = 12; for (let k = 0; k < M; k++) { const f = (j) => { const e = j / M, t = t0 + (t1 - t0) * e, y = sg * H(t) * 0.96, top = y + sg * hgt * Math.pow(Math.sin(Math.min(1, e * 1.25 + 0.12) * Math.PI * 0.8), 0.7); return [t, y, top]; }, A = f(k), C = f(k + 1), cc = back && A[0] > 0.5 ? back : q.fin; const a = s.v(0, A[1], Z(A[0]), cc, 0, 0.06), b = s.v(0, C[1], Z(C[0]), cc, 0, 0.06), c = s.v(0, C[2], Z(C[0]) - 0.05, ed, 0, 0.1), d = s.v(0, A[2], Z(A[0]) - 0.05, ed, 0, 0.1); s.tri(a, b, c); s.tri(a, c, d); } };
  strip(q.low ? 0.62 : 0.26, 0.9, 1, (q.low ? 0.07 : 0.1) * (q.tall || 1), q.finBack);
  strip(0.56, 0.9, -1, 0.085 * (q.tall || 1), q.finBack);
  if (q.crest) { const y = H(0.42) * 0.95; for (let k = 0; k < 9; k++) { const f = (e) => [y + 0.62 * Math.sin(e * 1.5), Z(0.42) - 0.75 * e * e, 0.05 * (1 - e)]; const [y0, z0, w0] = f(k / 9), [y1, z1, w1] = f((k + 1) / 9); const a = s.v(0, y0, z0 + w0, W, 0.2, 0.15), b = s.v(0, y0, z0 - w0, W, 0.2, 0.15), c = s.v(0, y1, z1 + w1, W, 0.2, 0.15), d = s.v(0, y1, z1 - w1, W, 0.2, 0.15); s.tri(a, b, c); s.tri(b, d, c); } }
  for (const sg of [-1, 1]) {
    const x = sg * H(0.34) * B.w * 0.95; fin([[x, -0.02, Z(0.34)], ...Array.from({ length: 7 }, (_, k) => { const a = -1.15 + (k / 6) * 2.1; return [x + sg * (0.05 + 0.07 * Math.cos(a)), -0.02 + 0.115 * Math.sin(a), Z(0.36) - 0.15 * Math.cos(a * 0.8), 1]; })], mix(q.fin, ed, 0.1));
    fin([[sg * 0.01, -H(0.38) * 0.95, Z(0.36)], [sg * 0.04, -H(0.4) - 0.12 * (q.tall || 1), Z(0.5), 1], [sg * 0.01, -H(0.46) * 0.95, Z(0.47)]], q.fin);
    // the eye
    const te = q.snout ? 0.2 : 0.15, ex = H(te) * B.w * 0.86, ey = H(te) * 0.3, r = q.b === 'long' || q.b === 'dart' ? 0.03 : 0.043;
    s.ball(sg * ex, ey, Z(te), r, W, { ns: 9, nt: 6, glow: 0.15 }); s.ball(sg * (ex + r * 0.48), ey, Z(te) + r * 0.18, r * 0.7, K, { ns: 9, nt: 6 }); s.ball(sg * (ex + r * 0.98), ey + r * 0.32, Z(te) + r * 0.4, r * 0.2, W, { ns: 6, nt: 4, glow: 1 });
    if (q.lamp) s.ball(sg * (ex * 1.02), ey - 0.055, Z(te + 0.01), 0.032, hex('#8dfff0'), { ns: 8, nt: 5, sz: 1.7, glow: 3 });
  }
  return s.done();
}

// ---------- visitors ----------
// `flex` here is how far along a wing or tail a vertex is; the scene flaps by it.
const VISITOR = {
  turtle() {
    const s = new Shape(), sh = hex('#7a5a2c'), li = hex('#d9b25f'), sk = hex('#5f8f5a'), pale = hex('#f3e6b8'), dk = hex('#35543a');
    s.sheet(36, 16, (u, v) => { const a = u * TAU, b = (v * Math.PI) / 2, X = Math.cos(a) * Math.sin(b), Zz = Math.sin(a) * Math.sin(b), hx = X * 3.2, hz = Zz * 2.6; let d1 = 9, d2 = 9; for (let i = -4; i < 5; i++) for (let j = -4; j < 5; j++) { const cx = i + (j & 1) * 0.5, cz = j * 0.87, d = Math.hypot(hx - cx, hz - cz); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; } return [X * 0.62, 0.05 + Math.cos(b) * 0.3, Zz * 0.78 * (1 - 0.1 * (Zz < 0 ? -Zz : 0)), mix(li, sh, sm(0.04, 0.3, d2 - d1) * (0.65 + 0.35 * Math.sin(d1 * 14)))]; }, true);
    s.sheet(24, 6, (u, v) => { const a = u * TAU, b = (v * Math.PI) / 2; return [Math.cos(a) * Math.sin(b) * 0.6, 0.06 - Math.cos(b) * 0.13, Math.sin(a) * Math.sin(b) * 0.76, pale]; });
    s.sheet(14, 10, (u, v) => { const a = u * TAU, t = v, w = 0.17 * Math.pow(Math.sin(Math.min(1, t * 1.02 + 0.02) * Math.PI), 0.55) * (1 - 0.25 * t); const sc = Math.sin(a * 5) * Math.sin(t * 22) > 0.25; return [Math.cos(a) * w * 0.9, 0.1 + Math.sin(a) * w * 0.85, 1.16 - t * 0.5, Math.sin(a) < -0.4 ? pale : sc ? dk : sk]; }, true);
    for (const g of [-1, 1]) {
      s.ball(g * 0.13, 0.15, 0.99, 0.038, K, { ns: 8, nt: 6 }); s.ball(g * 0.158, 0.165, 1.0, 0.011, W, { ns: 5, nt: 4, glow: 1 });
      const flip = (z0, len, wid, sweep, fl) => { for (const top of [0, 1]) s.sheet(6, 12, (u, v) => { const c = (u - 0.5) * wid * Math.pow(Math.sin(Math.min(1, v * 0.86 + 0.16) * Math.PI), 0.6), th = (top ? 1 : -1) * 0.028 * (1 - v) * Math.sin(u * Math.PI), sc = Math.sin(u * 13) * Math.sin(v * 24) > 0.1; return [g * (0.42 + len * v * 0.9), 0.05 + th, z0 + c - sweep * v * v, top ? (sc ? dk : sk) : pale, v * fl]; }, (g > 0) !== !!top); };
      flip(0.46, 0.95, 0.34, 0.62, 1); flip(-0.55, 0.42, 0.28, 0.32, 0.35);
    }
    return s.done();
  },
  manta() {
    const s = new Shape(), top = hex('#20304f'), pat = hex('#e9f2ff'), bel = hex('#f4f8ff');
    for (const side of [1, -1]) s.sheet(56, 18, (u, v) => {
      const x = (u * 2 - 1), ax = Math.abs(x), front = 0.5 - 0.62 * Math.pow(ax, 1.6), back = -0.42 + 0.02 * ax - 0.2 * Math.pow(ax, 3) - 0.0 , z = front + (back - front) * v, th = 0.15 * Math.pow(1 - ax, 1.4) * Math.pow(Math.sin(Math.min(1, v * 0.9 + 0.06) * Math.PI), 0.6);
      const mark = Math.abs(z - 0.18 + ax * 0.25) < 0.06 + 0.07 * ax && ax > 0.1 && ax < 0.45, gill = side < 0 && ax > 0.09 && ax < 0.26 && Math.sin(z * 60) > 0.55 && z > -0.02 && z < 0.26;
      return [x * 1.45, side * th, z * 1.25, side > 0 ? (mark ? pat : mix(top, hex('#3a5480'), sm(0.5, 1, ax))) : gill ? top : mix(bel, top, sm(0.75, 1, ax)), Math.pow(ax, 1.5)];
    }, side < 0);
    for (const g of [-1, 1]) { s.tube(arc(6, (t) => V(g * (0.25 - 0.05 * t), 0, 0.55 + 0.42 * t)), (t) => 0.055 * (1 - 0.35 * t), (t) => mix(top, pat, t * 0.35), { sides: 8 }); s.ball(g * 0.33, 0.03, 0.56, 0.035, K); s.ball(g * 0.358, 0.045, 0.572, 0.01, W, { glow: 1 }); }
    s.tube(arc(8, (t) => V(0, 0.01, -0.5 - 1.25 * t)), (t) => 0.026 * (1 - 0.8 * t), () => top, { sides: 6 });
    return s.done();
  },
  sunfish() {
    const s = new Shape(), a0 = hex('#9fb6c9'), b0 = hex('#eef6fb'), d0 = hex('#5c7690'), H = (t) => curve([0.05, 0.36, 0.58, 0.66, 0.65, 0.58, 0.5], t);
    s.sheet(26, 40, (u, t) => { const a = u * TAU, h = H(t), y = Math.sin(a), sp = Math.sin(t * 31 + y * 5) * Math.sin(y * 17 - t * 9) > 0.55; return [Math.cos(a) * h * 0.3 * (1 - 0.55 * t), y * h, 0.75 - 1.3 * t, sp ? b0 : mix(b0, a0, sm(-0.7, 0.5, y)), 0]; }, true);
    s.sheet(20, 3, (u, v) => { const y = (u * 2 - 1); return [0, y * (0.5 - 0.05 * v), -0.55 - (0.17 + 0.025 * Math.cos(y * 19)) * v, mix(a0, d0, v), 0]; });
    for (const g of [1, -1]) { s.sheet(6, 10, (u, v) => { const w = 0.32 * (1 - 0.62 * v); return [0, g * (0.56 + 0.72 * v), -0.18 + (0.5 - u) * w - 0.28 * v * v, mix(a0, d0, v), 0.9 * v]; }); s.ball(g * 0.115, 0.16, 0.52, 0.062, W, { ns: 10, nt: 8 }); s.ball(g * 0.15, 0.16, 0.535, 0.04, K); s.ball(g * 0.183, 0.18, 0.55, 0.012, W, { glow: 1 }); s.sheet(5, 5, (u, v) => { const b = (u - 0.5) * 2.2; return [g * (0.19 + 0.09 * v), 0.0 + Math.sin(b) * 0.13 * v, 0.2 - Math.cos(b) * 0.2 * v, d0, 0]; }); }
    s.ball(0, 0.06, 0.755, 0.05, d0, { sy: 0.8, sz: 0.5 });
    return s.done();
  },
  whale() {
    const s = new Shape(), back = hex('#2c4a6b'), bel = hex('#eef4f7'), sp = hex('#dff0ff'), H = (t) => curve([0.17, 0.3, 0.35, 0.35, 0.29, 0.19, 0.075], t);
    s.sheet(48, 96, (u, t) => {
      const a = u * TAU, h = H(t), y = Math.sin(a), n = 15, col = u * n, row = t * 17, q = Math.hypot((((col + ((row | 0) & 1) * 0.5) % 1) - 0.5) * 1.05, (row % 1) - 0.5), spot = y > -0.25 && q < 0.2 && t > 0.03, line = y > 0 && Math.abs(Math.sin(t * 27)) > 0.992;
      return [Math.cos(a) * h * (1.2 - 0.62 * t), y * h * (t < 0.1 ? 0.75 + 2.5 * t : 1), 1.7 - 3.2 * t, spot || line ? sp : mix(bel, back, sm(-0.55, -0.1, y)), 0, spot ? 0.25 : 0];
    }, true);
    s.sheet(16, 4, (u, v) => { const a = u * TAU; return [Math.cos(a) * 0.2 * (1 - v), Math.sin(a) * 0.125 * (1 - v), 1.7 - 0.05 * v, v > 0.25 ? hex('#12202f') : back]; });
    const blade = (at, col) => s.sheet(5, 10, at(col)), F = (x0, y0, z0, dx, dy, dz, w) => (c) => (u, v) => [x0 + dx * v, y0 + dy * v, z0 + dz * v + (0.5 - u) * w * (1 - 0.72 * v), mix(c, sp, Math.sin(u * 14 + v * 21) > 0.75 ? 0.7 : 0), 0];
    blade(F(0, 0.24, -0.25, 0, 0.42, -0.3, 0.46), back); blade(F(0, 0.05, -1.45, 0, 0.72, -0.62, 0.42), back); blade(F(0, -0.02, -1.45, 0, -0.42, -0.34, 0.34), back);
    for (const g of [-1, 1]) { blade(F(g * 0.28, -0.14, 0.72, g * 0.78, -0.24, -0.45, 0.5), back); s.ball(g * 0.3, 0.02, 1.42, 0.035, K); s.ball(g * 0.33, 0.035, 1.435, 0.01, W, { glow: 1 }); }
    return s.done();
  },
};
export const visitor = (id) => VISITOR[id]();

/** The gardener: a hermit crab in a whelk shell. */
export function crab() {
  const s = new Shape(), re = hex('#ff6a45'), dk = hex('#b0341f'), sh = hex('#ffe3bd'), st = hex('#c9855a');
  s.ball(0, 0.14, 0.14, 0.13, re, { sy: 0.8 });
  s.sheet(16, 34, (u, v) => { const a = u * TAU, t = v * 3.1 * TAU, R = 0.19 * (1 - v) ** 1.15, w = 0.155 * (1 - v) ** 1.05 + 0.004, x = Math.cos(t) * R, y = Math.sin(t) * R; return [v * 0.24 + Math.cos(a) * w * 0.3 - 0.02, 0.24 + y + Math.sin(a) * w * 0.9, -0.1 + x + Math.cos(a) * w * 0.9, mix(sh, st, 0.5 + 0.5 * Math.sin(v * 60)), 0]; });
  for (const g of [-1, 1]) {
    s.tube([V(g * 0.045, 0.2, 0.2), V(g * 0.06, 0.33, 0.25)], () => 0.014, () => re, { sides: 5 }); s.ball(g * 0.06, 0.345, 0.255, 0.034, W); s.ball(g * 0.062, 0.348, 0.28, 0.02, K);
    s.tube([V(g * 0.1, 0.13, 0.2), V(g * 0.21, 0.13, 0.27), V(g * 0.2, 0.15, 0.36)], () => 0.03, () => re, { sides: 6 }); s.ball(g * 0.18, 0.16, 0.41, g > 0 ? 0.072 : 0.055, re, { sz: 1.25, sy: 0.8 }); s.tube([V(g * 0.18, 0.18, 0.46), V(g * 0.145, 0.2, 0.53)], (t) => 0.022 * (1 - 0.6 * t), () => dk, { sides: 5 }); s.tube([V(g * 0.2, 0.15, 0.46), V(g * 0.205, 0.15, 0.545)], (t) => 0.026 * (1 - 0.6 * t), () => dk, { sides: 5 });
    for (let k = 0; k < 3; k++) { const z = 0.15 - k * 0.07; s.tube([V(g * 0.09, 0.12, z), V(g * 0.21, 0.17, z - 0.01), V(g * 0.27, 0.0, z - 0.03 + k * -0.01)], (t) => 0.02 * (1 - 0.5 * t), (t) => mix(re, dk, t), { sides: 5, flex: (t) => t }); }
  }
  return s.done();
}

// ---------- ground ----------
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
export const fbm = (x, y) => noise(x, y) * 0.5 + noise(x * 2.1 + 5, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3 + 9) * 0.15 + noise(x * 8.7 + 3, y * 8.7) * 0.08;
const mound = (d, R, H) => H * Math.pow(sm(R, R * 0.12, d), 0.85);
/** Height of the sea floor. The reef is a stepped mound of old rock standing in sand. */
export function floor(x, z) {
  const wob = (fbm(x * 0.55 + 7, z * 0.55 + 3) - 0.5) * 1.5, d = Math.hypot(x, z * 1.12) + wob;
  let h = mound(d, 4.5, 2.05);
  h = Math.max(h, mound(Math.hypot(x + 3.0, z - 1.3) + wob * 0.7, 2.3, 1.05), mound(Math.hypot(x - 3.2, z + 0.5) + wob * 0.8, 2.6, 1.3), mound(Math.hypot(x - 1.5, z - 2.9) + wob * 0.6, 1.8, 0.75));
  const st = 0.42, k = h / st, f = k - Math.floor(k); h = h * 0.45 + (Math.floor(k) + sm(0.28, 0.85, f)) * st * 0.55; // ledges
  const rock = sm(0.03, 0.3, h);
  return h + rock * (fbm(x * 1.9, z * 1.9) - 0.5) * 0.5 + (1 - rock) * (0.05 * Math.sin(x * 2.2 + z * 3.4 + fbm(x, z) * 5) + (fbm(x * 0.25, z * 0.25) - 0.5) * 0.7);
}
export const steep = (x, z, e = 0.12) => new THREE.Vector3((floor(x - e, z) - floor(x + e, z)) / (2 * e), 1, (floor(x, z - e) - floor(x, z + e)) / (2 * e)).normalize();
export function ground() {
  const s = new Shape(), rings = 104, segs = 132, sand = hex('#e9d9b0'), rockA = hex('#6a5566'), rockB = hex('#a07684'), pink = hex('#c86f95'), moss = hex('#6f8a4c');
  s.sheet(segs, rings, (u, v) => {
    const a = u * TAU, d = 8.2 * v + 34 * v ** 5, x = Math.cos(a) * d, z = Math.sin(a) * d, y = floor(x, z), flat = d > 7.5 ? 1 : steep(x, z).y, n = fbm(x * 2.6 + 20, z * 2.6), m = fbm(x * 1.1 - 9, z * 1.1 + 4), rock = sm(0.07, 0.3, y - 0.1 + (n - 0.5) * 0.35) * (d < 8 ? 1 : 0);
    let c = mix(rockA, rockB, n); c = mix(c, pink, sm(0.5, 0.66, m) * 0.85); c = mix(c, moss, sm(0.48, 0.32, m) * 0.75 * flat); c = c.map((q) => q * (0.55 + 0.45 * sm(0.45, 0.95, flat)));
    return [x, y, z, mix(sand.map((q) => q * (0.86 + 0.2 * n)), c, rock), rock];
  });
  return s.done();
}
export function boulder(seed, fine = 1) {
  const r = rng(seed), s = new Shape(), a = hex('#5d5064'), b = hex('#94808c'), o = r() * 50;
  s.sheet(18 * fine, 12 * fine, (u, v) => { const t = u * TAU, p = v * Math.PI, x = Math.sin(p) * Math.cos(t), y = Math.cos(p), z = Math.sin(p) * Math.sin(t), k = (fine > 1 ? 0.16 * noise(x * 9 + o, y * 11 + z * 7) : 0) + 0.72 + 0.6 * (noise(x * 1.7 + o, y * 1.7 + z * 1.3 + 9) - 0.2) + 0.2 * (noise(x * 4 + o, z * 4 + y * 3) - 0.5); return [x * k, y * k * 0.8, z * k, mix(a, b, noise(x * 5 + o, z * 5 + y * 2) * 0.6 + 0.4 * sm(-0.2, 1, y)), 1]; });
  return s.done();
}
/** A tuft of seagrass, or with `tall` a kelp stalk with its blades. */
export function weed(tall) {
  const r = rng(tall ? 5 : 3), s = new Shape();
  if (!tall) {
    const a = hex('#2c6b3f'), b = hex('#9bd86a');
    for (let k = 0; k < 11; k++) { const an = r() * TAU, d = r() * 0.14, h = 0.3 + r() * 0.45, l = 0.12 + r() * 0.2, tw = r() * 3; s.sheet(1, 5, (u, v) => { const w = (u - 0.5) * 0.045 * (1 - v * 0.85), o = d + l * v * v; return [Math.cos(an) * o + Math.cos(tw) * w, h * v, Math.sin(an) * o + Math.sin(tw) * w, mix(a, b, v), v * v * 0.8, 0.05 * v]; }); }
    return s.done();
  }
  const a = hex('#5c5a1e'), b = hex('#c9a83a'), H = 9, at = (t) => V(0.16 * Math.sin(t * 7), H * t, 0.16 * Math.cos(t * 5));
  s.tube(arc(16, at), (t) => 0.045 * (1 - 0.5 * t), () => a, { sides: 5, flex: (t) => t * 2.4 });
  for (let k = 0; k < 34; k++) { const t = 0.05 + (k / 34) * 0.95, p = at(t), an = k * 2.4, L = 0.75 + r() * 0.4, y0 = p.y; s.ball(p.x + Math.cos(an) * 0.07, y0 + 0.03, p.z + Math.sin(an) * 0.07, 0.05, b, { ns: 6, nt: 4, flex: t * 2.4, glow: 0.2 }); s.sheet(2, 6, (u, v) => { const w = (u - 0.5) * 0.2 * Math.sin(Math.min(1, v + 0.12) * Math.PI * 0.95); return [p.x + Math.cos(an) * (0.08 + L * v) - Math.sin(an) * w, y0 + 0.03 + 0.3 * v - 0.5 * v * v + 0.03 * Math.sin(v * 12 + u * 3), p.z + Math.sin(an) * (0.08 + L * v) + Math.cos(an) * w, mix(a, b, 0.3 + 0.7 * v), t * 2.4 + v * 0.4, 0.12]; }); }
  return s.done();
}
