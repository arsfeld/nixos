// The ground: which tiles are land and how high, what grows on them, and where the harbour goes.
// The same island always comes out the same, so a save only holds what was built on it.
export const NONE = 0, TREE = 1, ROCK = 2, SOIL = 3, VENT = 4, SHOAL = 5;

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hash = (x, y, s = 0) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y, s) {
  const X = Math.floor(x), Y = Math.floor(y), f = (t) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y);
  const a = hash(X, Y, s), b = hash(X + 1, Y, s), c = hash(X, Y + 1, s), d = hash(X + 1, Y + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y, s) => (noise(x, y, s) * 4 + noise(x * 2.1, y * 2.1, s + 1) * 2 + noise(x * 4.3, y * 4.3, s + 2)) / 7 - 0.5;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Each form returns [shore, height]: land where shore > 0, height in levels above the beach.
const blob = (x, y, cx, cy, rx, ry) => 1 - Math.hypot((x - cx) / rx, (y - cy) / ry);
const FORM = {
  round: (x, y, w) => [blob(x, y, 0, 0, 0.8, 0.74) + w * 0.9, blob(x, y, -0.25, -0.35, 0.36, 0.3) * 2.2 + w],
  twins: (x, y, w) => [Math.max(blob(x, y, -0.42, 0.1, 0.44, 0.64), blob(x, y, 0.46, -0.12, 0.34, 0.56)) + w * 0.8, Math.max(blob(x, y, -0.5, -0.25, 0.3, 0.3), blob(x, y, 0.5, -0.4, 0.22, 0.2) * 0.8) * 2.4 + w],
  hill: (x, y, w) => [blob(x, y, 0, 0, 0.76, 0.72) + w * 0.95, blob(x, y, -0.14, -0.12, 0.72, 0.68) * 4.6 + w * 1.6],
  river: (x, y, w) => { const r = Math.abs(x - 0.34 * Math.sin(y * 2.6 + 0.6) - 0.04); return [Math.min(blob(x, y, 0, 0, 0.82, 0.78) + w * 0.9, (r - 0.075) * 6), (blob(x, y, 0.62, -0.5, 0.4, 0.4) * 3 + w) * ss(0.1, 0.3, r)]; },
  cone: (x, y, w) => { const d = Math.hypot(x - 0.12, y + 0.16); return [blob(x, y, 0, 0, 0.75, 0.73) + w * 1.0, d < 0.1 ? 3.1 : (0.62 - d) * 9 + w * 1.2]; },
  atoll: (x, y, w) => { const d = Math.hypot(x, y * 1.08), a = Math.atan2(y, x); const ring = 0.2 + 0.05 * Math.sin(a * 3 + 1) - Math.abs(d - 0.64); const gap = ss(0.1, 0.24, Math.abs(((a + 0.5 + Math.PI * 2) % (Math.PI * 2 / 3)) - Math.PI / 3)); return [Math.max(ring * 3 * gap - 0.12 * (1 - gap), blob(x, y, 0.05, -0.02, 0.25, 0.22)) + w * 0.5, (blob(x, y, -0.5, -0.4, 0.3, 0.3) * 2 + w)]; },
  fjord: (x, y, w) => { const cut = Math.min(Math.abs(x + 0.28 + y * 0.22) * 5 + ss(0.1, -0.35, y) * 2, Math.abs(x - 0.36 + y * 0.12) * 5 + ss(0.3, -0.1, y) * 2); return [Math.min(blob(x, y, 0, 0, 0.8, 0.76) + w * 0.9, cut - 0.32), (blob(x, y, 0, -0.55, 1, 0.55) * 4 + w * 1.4)]; },
  grand: (x, y, w) => [Math.max(blob(x, y, -0.2, 0.04, 0.68, 0.78), blob(x, y, 0.6, 0.36, 0.28, 0.32), blob(x, y, 0.55, -0.48, 0.3, 0.28)) + w * 0.85, Math.max(blob(x, y, -0.36, -0.4, 0.42, 0.4) * 3.6, blob(x, y, 0.6, -0.55, 0.2, 0.2) * 3) + w],
};

export function makeWorld(isle) {
  const n = isle.n, S = isle.seed, N = n * n, h = new Int8Array(N), f = new Uint8Array(N);
  const at = (x, y) => (x < 0 || y < 0 || x >= n || y >= n ? 0 : h[y * n + x]);
  const D4 = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = ((x + 0.5) / n) * 2 - 1, v = ((y + 0.5) / n) * 2 - 1;
    const [sh, e] = FORM[isle.form](u, v, fbm(x / 6, y / 6, S)), edge = Math.min(x, y, n - 1 - x, n - 1 - y);
    if (sh > 0 && edge >= 3) h[y * n + x] = 1 + Math.max(0, Math.min(4, Math.floor(e * Math.min(1, sh * 5))));
  }
  // Smooth away spikes, one-tile spits and pits, then specks of land.
  for (let k = 0; k < 3; k++) {
    const c = h.slice();
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
      const m = c[y * n + x], q = D4.map(([a, b]) => c[(y + b) * n + x + a]).sort((a, b) => a - b);
      if (q[2] < m) h[y * n + x] = q[2]; else if (q[1] > m) h[y * n + x] = q[1];
    }
  }
  const seen = new Uint8Array(N);
  const flood = (i, ok) => { const out = [i]; seen[i] = 1; for (let k = 0; k < out.length; k++) { const x = out[k] % n, y = (out[k] / n) | 0; for (const [a, b] of D4) { const X = x + a, Y = y + b, j = Y * n + X; if (X >= 0 && Y >= 0 && X < n && Y < n && !seen[j] && ok(j)) { seen[j] = 1; out.push(j); } } } return out; };
  for (let i = 0; i < N; i++) if (!seen[i]) { const land = h[i] > 0, g = flood(i, (j) => h[j] > 0 === land); if (g.length < (land ? 9 : 5)) for (const j of g) h[j] = land ? 0 : 1; }
  // Distance to land, for how deep the sea is and where bridges reach.
  const sea = new Int16Array(N).fill(99), q = [];
  for (let i = 0; i < N; i++) if (h[i]) { sea[i] = 0; q.push(i); }
  for (let k = 0; k < q.length; k++) { const x = q[k] % n, y = (q[k] / n) | 0; for (const [a, b] of D4) { const X = x + a, Y = y + b, j = Y * n + X; if (X >= 0 && Y >= 0 && X < n && Y < n && sea[j] > sea[q[k]] + 1) { sea[j] = sea[q[k]] + 1; q.push(j); } } }

  const r = rng(S * 7 + 3), snow = isle.look === 'snow', ash = isle.look === 'ash';
  const soilAt = { twins: 0.46, river: 0.44, cone: 0.5, atoll: 0.68 }[isle.form] || (snow ? 0.72 : 0.67);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, coast = D4.some(([a, b]) => !at(x + a, y + b)), cliff = D4.some(([a, b]) => Math.abs(at(x + a, y + b) - h[i]) > 1);
    if (!h[i]) { if (sea[i] >= 2 && sea[i] < 5 && noise(x / 2.4, y / 2.4, S + 50) > (isle.form === 'atoll' ? 0.66 : 0.76)) f[i] = SHOAL; continue; }
    const wood = noise(x / 3.6, y / 3.6, S + 20) + r() * 0.16, soil = noise(x / 4, y / 4, S + 30) + (isle.form === 'twins' && x > n / 2 ? 0.16 : 0), rock = noise(x / 2.2, y / 2.2, S + 40) + h[i] * 0.05;
    if (rock > 0.87 && !coast) f[i] = ROCK;
    else if (soil > soilAt && h[i] < 3 && !coast) f[i] = SOIL;
    else if (wood > (ash ? 0.68 : 0.58) && !(coast && r() < 0.7)) f[i] = TREE;
    if (cliff && f[i] === SOIL) f[i] = NONE;
  }
  if (ash) for (let k = 0, m = 0; m < 6 && k < 900; k++) { const x = (r() * n) | 0, y = (r() * n) | 0, i = y * n + x; if ((h[i] === 2 || h[i] === 1 && sea[i] === 0) && D4.every(([a, b]) => at(x + a, y + b) && f[(y + b) * n + x + a] !== VENT)) { f[i] = VENT; m++; } }

  // Harbour: a flat 2x2 on the beach with open water on one side, as near as possible to where the island wants it.
  const px = (isle.port[0] * 0.5 + 0.5) * n, py = (isle.port[1] * 0.5 + 0.5) * n;
  let best = null;
  for (let y = 2; y < n - 4; y++) for (let x = 2; x < n - 4; x++) {
    if (at(x, y) !== 1 || at(x + 1, y) !== 1 || at(x, y + 1) !== 1 || at(x + 1, y + 1) !== 1) continue;
    for (let d = 0; d < 4; d++) {
      const [a, b] = D4[d], sx = a > 0 ? 2 : a < 0 ? -1 : 0, sy = b > 0 ? 2 : b < 0 ? -1 : 0;
      let open = true;
      for (let k = 0; k < 4 && open; k++) for (let m = 0; m < 2; m++) if (at(x + sx + a * k + (b ? m : 0), y + sy + b * k + (a ? m : 0))) open = false;
      // and room for a road behind it
      const bx = x + (a > 0 ? -1 : a < 0 ? 2 : 0), by = y + (b > 0 ? -1 : b < 0 ? 2 : 0);
      if (!open || at(bx, by) !== 1) continue;
      let land = 0; for (let Y = -5; Y < 7; Y++) for (let X = -5; X < 7; X++) land += at(x + X, y + Y) > 0;
      const s = Math.hypot(x + 0.5 - px, y + 0.5 - py) - land * 0.09;
      if (!best || s < best.s) best = { s, x, y, d, road: [bx, by] };
    }
  }
  const clear = (x, y) => { const i = y * n + x; if (f[i] !== VENT) f[i] = NONE; };
  for (let Y = -1; Y < 3; Y++) for (let X = -1; X < 3; X++) clear(best.x + X, best.y + Y);
  return { n, h, f, sea, port: best, isle };
}
