// The shape of a region, worked out from its description and seed and never saved. Only plain
// arithmetic, so every browser gets the same hills. Heights are in levels (a track may climb one a
// tile); water stands at 0.
import { N, KINDS } from './data.js';

export const PAD = 26, FINE = 2, W = (N + PAD * 2) * FINE + 1; // ground is drawn past the map's edge
export const LEVEL = .23; // tiles
const { floor, min, max, sqrt, abs, round } = Math;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const hash = (x, y, s = 0) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 15; h = Math.imul(h, 1540483477); return ((h ^ (h >>> 14)) >>> 0) / 4294967296; };
const noise = (x, y, s) => { const i = floor(x), j = floor(y), a = x - i, b = y - j, f = a * a * (3 - 2 * a), g = b * b * (3 - 2 * b); return (hash(i, j, s) * (1 - f) + hash(i + 1, j, s) * f) * (1 - g) + (hash(i, j + 1, s) * (1 - f) + hash(i + 1, j + 1, s) * f) * g; };
export const fbm = (x, y, s) => noise(x, y, s) * .54 + noise(x * 2.03 + 7, y * 2.03, s + 1) * .27 + noise(x * 4.1, y * 4.1 + 3, s + 2) * .13 + noise(x * 8.3, y * 8.3, s + 3) * .06;
const ridge = (x, y, s) => { let t = 0, a = .6, w = 1; for (let i = 0; i < 3; i++) { const n = 1 - abs(noise(x, y, s + i) * 2 - 1); t += n * n * a * w; w = min(1, n * 1.5); a *= .45; x = x * 2.1 + 5; y *= 2.1; } return t; };
// Distance to a polyline softened into bends by the noise.
const along = (p, x, y) => { let d = 1e9; for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], bx = p[i][0] - ax, by = p[i][1] - ay, t = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by), 0, 1), q = ax + bx * t - x, r = ay + by * t - y; d = min(d, q * q + r * r); } return sqrt(d); };

export class Land {
  constructor(region) {
    this.region = region; const { land, seed } = region, h = this.h = new Float32Array(W * W);
    const raw = (x, y) => {
      const wx = x + (noise(x * .13, y * .13, seed + 40) - .5) * 5, wy = y + (noise(x * .13 + 9, y * .13, seed + 41) - .5) * 5;
      let v = 1.9 + (fbm(x * .085, y * .085, seed) - .4) * land.amp * 4.2, m = 0;
      for (const [mx, my, r] of land.mts || []) m = max(m, 1 - sqrt((wx - mx) ** 2 + (wy - my) ** 2) / (r * 1.15));
      // Past the edge of the map the land rises into hills, so that the region sits in a bowl.
      const out = max(0, -x, x - N, -y, y - N); m = max(m, min(.75, (out - 3) / 22 * (.5 + noise(x * .06, y * .06, seed + 9))));
      m = step(0, .85, m);
      if (land.step) { const t = m * 3.2, k = floor(t), f = t - k; m = (k + step(.55, .95, f)) / 3.2; v += m * land.mt * (.86 + .2 * noise(x * .2, y * .2, seed + 5)); } else v += m * land.mt * (.2 + .95 * ridge(x * .1, y * .1, seed + 20));
      for (const [lx, ly, r] of land.lakes || []) { const d = sqrt((wx - lx) ** 2 + (wy - ly) ** 2); v = min(v, -2.2 + (v + 2.2) * step(r * .75, r * 1.75, d)); }
      for (const { w, p } of land.rivers || []) { const d = along(p, wx, wy), deep = land.step ? 1.7 : 3.4; v = -1.8 + (v + 1.8) * step(w * .55, w + deep, d); }
      if (land.coast) { const [side, deep] = land.coast, d = { n: y, s: N - y, w: x, e: N - x }[side] + (fbm(x * .09, y * .09, seed + 60) - .5) * 9; v = -3 + (v + 3) * step(deep - 3.5, deep + 3, d); }
      return v;
    };
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) h[j * W + i] = raw(i / FINE - PAD, j / FINE - PAD);
    // Places stand on level ground. One set down in water moves to the nearest good land.
    const set = []; this.places = region.places.map(([kind, name, x, y, pop], id) => {
      const town = kind === 'town', r = town ? 4.6 : 2.6; let best = [x, y], far = 1e9;
      for (let q = -9; q <= 9; q++) for (let p = -9; p <= 9; p++) {
        const a = x + p, b = y + q; if (a < 5 || b < 5 || a > N - 6 || b > N - 6) continue; let low = 9, high = -9;
        for (const [u, v] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [2, 2], [-2, 2], [2, -2], [-2, -2]]) { const e = this.at(a + u, b + v); low = min(low, e); high = max(high, e); }
        if (low < .35) continue; const cost = p * p + q * q + (high - low) * 3 + set.reduce((c, [u, v]) => c + (sqrt((u - a) ** 2 + (v - b) ** 2) < 9 ? 200 : 0), 0); if (cost < far) { far = cost; best = [a, b]; }
      }
      const [cx, cy] = best; set.push(best); let s = 0, k = 0; for (let q = -3; q <= 3; q++) for (let p = -3; p <= 3; p++) { s += this.at(cx + p, cy + q); k++; }
      const flat = max(1.15, s / k), R = r + 3.5; for (let j = (cy + PAD - R) * FINE | 0; j <= (cy + PAD + R) * FINE; j++) for (let i = (cx + PAD - R) * FINE | 0; i <= (cx + PAD + R) * FINE; i++) { const d = sqrt((i / FINE - PAD - cx) ** 2 + (j / FINE - PAD - cy) ** 2), o = j * W + i; if (h[o] > .1 || d < 2.4) h[o] = flat + (h[o] - flat) * step(r - .6, R, d); }
      return { id, kind, name, x: cx, y: cy, pop: pop || 0, ...KINDS[kind] };
    });
    this.g = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let low = 99; for (const [a, b] of [[-.5, 0], [.5, 0], [0, -.5], [0, .5]]) low = min(low, this.at(x + a, y + b)); const c = this.at(x, y); this.g[y * N + x] = low < 0 ? min(c, low) : c; }
    this.lanes = this.roads();
  }
  at(x, y) { // between grid points, in straight lines
    const a = clamp((x + PAD) * FINE, 0, W - 1.001), b = clamp((y + PAD) * FINE, 0, W - 1.001), i = floor(a), j = floor(b), f = a - i, g = b - j, h = this.h, o = j * W + i;
    return (h[o] * (1 - f) + h[o + 1] * f) * (1 - g) + (h[o + W] * (1 - f) + h[o + W + 1] * f) * g;
  }
  // Country lanes from each place to its nearest neighbours. Only to look at.
  roads() {
    const out = [], P = this.places, done = new Set();
    for (const a of P) for (const b of P.filter((q) => q !== a).sort((p, q) => (p.x - a.x) ** 2 + (p.y - a.y) ** 2 - (q.x - a.x) ** 2 - (q.y - a.y) ** 2).slice(0, 2)) {
      const k = min(a.id, b.id) * 99 + max(a.id, b.id); if (done.has(k)) continue; done.add(k); const p = this.walk(a, b); if (p) out.push(p);
    }
    return out;
  }
  walk(a, b) {
    const g = this.g, cost = new Float32Array(N * N).fill(1e9), from = new Int32Array(N * N).fill(-1), s = a.y * N + a.x, t = b.y * N + b.x, q = [[0, s]]; cost[s] = 0;
    while (q.length) {
      let m = 0; for (let i = 1; i < q.length; i++) if (q[i][0] < q[m][0]) m = i; const [, u] = q[m]; q[m] = q[q.length - 1]; q.pop(); if (u === t) break; const x = u % N, y = (u / N) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, v = Y * N + X; if ((!dx && !dy) || X < 1 || Y < 1 || X >= N - 1 || Y >= N - 1 || g[v] < .35) continue;
        const c = cost[u] + (dx && dy ? 1.414 : 1) * (1 + abs(g[v] - g[u]) * 3 + hash(X, Y, 77) * .7); if (c < cost[v] && c < 60) { const fresh = cost[v] === 1e9; cost[v] = c; from[v] = u; if (fresh) q.push([c, v]); else { const o = q.find((e) => e[1] === v); if (o) o[0] = c; else q.push([c, v]); } }
      }
    }
    if (from[t] < 0) return null; const p = []; for (let v = t; v >= 0; v = from[v]) p.push([v % N, (v / N) | 0]); return p;
  }
}
export { clamp, step, round };
