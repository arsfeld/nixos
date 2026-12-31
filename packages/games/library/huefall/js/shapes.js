// Bottle geometry. Each shape is a half-width profile r(y); from it we build a distance-field texture for the shader
// and volume tables, so liquid keeps its exact volume at any tilt.
{
  const HF = globalThis.HF;
  const WALL = 0.058;
  const smooth = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const roundBottom = (y, q, k = 2) => (y >= q ? 1 : Math.pow(1 - Math.pow((q - y) / q, k), 1 / k));
  const lip = (y, H, amt = 0.045) => amt * smooth(H - 0.17, H - 0.09, y);

  // A bottle for three layers loses one layer's height. Shapes with a straight body lose a slice of it (cut), so
  // their neck and base stay as they are; the others are squeezed a little.
  const DEFS = {
    tube: { name: 'Test tube', cut: 1, H: 3.35, fill: 2.86, r: (y, H) => 0.5 * roundBottom(y, 0.5) + lip(y, H) },
    flask: { name: 'Apothecary', cut: 1, H: 3.45, fill: 2.72, r: (y, H) => (0.5 - 0.2 * smooth(2.42, 2.98, y)) * roundBottom(y, 0.24, 2.4) + lip(y, H, 0.06) },
    gourd: { name: 'Twin moon', H: 3.4, fill: 2.88, r: (y, H) => (0.425 + 0.085 * Math.cos(((y - 0.72) * Math.PI * 2) / 1.42)) * roundBottom(y, 0.5) + lip(y, H, 0.05) },
    ribbed: { name: 'Honeycomb', H: 3.35, fill: 2.84, r: (y, H) => (0.478 + 0.026 * Math.cos((y * Math.PI * 2) / 0.46)) * roundBottom(y, 0.3, 2.6) + lip(y, H) },
    crystal: { name: 'Cut crystal', cut: 1, H: 3.4, fill: 2.78, facet: 1, r: (y, H) => Math.min(0.5, 0.34 + y * 0.8, 0.5 - (y - 2.5) * 0.28) * roundBottom(y, 0.05) + lip(y, H, 0.03) },
    vase: { name: 'Lily vase', H: 3.35, fill: 2.82, r: (y, H) => (0.4 + 0.1 * smooth(0.2, 1.5, y) - 0.07 * smooth(1.8, 2.8, y) + 0.09 * smooth(2.8, H, y)) * roundBottom(y, 0.42) + lip(y, H, 0.02) },
  };

  const TW = 48, TH = 256, XMAX = 0.75, YMIN = -0.2;
  const ANGLES = 71, ANGMAX = 2.45, VOLS = 81;

  function segDist(px, py, pts) {
    let best = 1e9;
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2] - ax, by = pts[i + 3] - ay;
      const qx = px - ax, qy = py - ay;
      const l = bx * bx + by * by;
      const h = l ? Math.max(0, Math.min(1, (qx * bx + qy * by) / l)) : 0;
      const dx = qx - bx * h, dy = qy - by * h, d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  function build(id, size) {
    const def = DEFS[id], less = (def.fill / 4) * (4 - size), H = def.H - less, fill = def.fill - less;
    const r = (y) => { y = Math.max(0, Math.min(H, y)); return def.r(!less ? y : def.cut ? (y < 1 ? y : y + less) : (y * def.H) / H, def.H); };
    const dr = (y) => (r(y + 0.01) - r(y - 0.01)) / 0.02;
    const base = WALL * 1.7;
    const outer = [0, 0], inner = [0, base];
    for (let i = 0; i <= 150; i++) {
      const y = H * Math.pow(i / 150, 1.35);
      outer.push(r(y), y);
    }
    outer.push(0, H);
    const ri = (y) => {
      if (y < base) return -1;
      if (y >= H) return r(H) - WALL;
      const k = Math.max(0, r(y) - WALL * Math.min(3, Math.hypot(1, dr(y))));
      return Math.min(k, r(H * 0.5) * roundBottom(y - base, 0.42, 2.2));
    };
    for (let i = 0; i <= 150; i++) {
      const y = base + (H - base) * Math.pow(i / 150, 1.35);
      inner.push(ri(y), y);
    }
    inner.push(ri(H), H + 0.6);
    const ySpan = H + 0.5;
    const tex = new Float32Array(TW * TH * 4);
    for (let j = 0; j < TH; j++) {
      const y = YMIN + (ySpan * (j + 0.5)) / TH;
      const ro = y > 0 && y < H ? r(y) : 0, rin = y > base ? ri(y) : -1;
      for (let i = 0; i < TW; i++) {
        const x = (XMAX * (i + 0.5)) / TW, k = (j * TW + i) * 4;
        tex[k] = segDist(x, y, outer) * (y > 0 && y < H && x < ro ? -1 : 1);
        tex[k + 1] = segDist(x, y, inner) * (x < rin ? -1 : 1);
        tex[k + 2] = r(y);
        tex[k + 3] = dr(y);
      }
    }
    const inside = (x, y) => {
      x = Math.abs(x);
      if (x >= XMAX || y >= H) return 1;
      const fx = Math.max(0, Math.min(TW - 1.001, (x / XMAX) * TW - 0.5)), fy = Math.max(0, Math.min(TH - 1.001, ((y - YMIN) / ySpan) * TH - 0.5));
      const i = fx | 0, j = fy | 0, a = fx - i, b = fy - j, at = (ii, jj) => tex[(jj * TW + ii) * 4 + 1];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
    // Volume tables from a grid of interior points.
    const pts = [], STEP = 0.032;
    for (let y = base; y < H; y += STEP) for (let x = STEP / 2; x < 0.6; x += STEP) if (x < ri(y)) pts.push(x, y, -x, y);
    const n = pts.length / 2;
    let full = 0;
    for (let i = 0; i < n; i++) if (pts[2 * i + 1] < fill) full++;
    const mouth = ri(H);
    const lipPt = [mouth + WALL * 0.5, H];
    const level = new Float32Array(ANGLES * VOLS), hold = new Float32Array(ANGLES);
    const proj = new Float32Array(n);
    for (let a = 0; a < ANGLES; a++) {
      const g = (ANGMAX * a) / (ANGLES - 1), ux = -Math.sin(g), uy = Math.cos(g);
      const lp = ux * mouth + uy * H;
      let c = 0;
      for (let i = 0; i < n; i++) { proj[i] = ux * pts[2 * i] + uy * pts[2 * i + 1]; if (proj[i] < lp) c++; }
      hold[a] = (size * c) / full;
      proj.sort();
      for (let v = 0; v < VOLS; v++) {
        const q = Math.min(n - 1, (full * v) / (VOLS - 1)), i = q | 0, f = q - i;
        level[a * VOLS + v] = proj[i] * (1 - f) + proj[Math.min(n - 1, i + 1)] * f;
      }
    }
    for (let a = 1; a < ANGLES; a++) hold[a] = Math.min(hold[a], hold[a - 1]);
    const levelAt = (g, vol) => {
      g = Math.min(ANGMAX - 1e-4, Math.abs(g));
      const fa = (g / ANGMAX) * (ANGLES - 1), fv = Math.max(0, Math.min(VOLS - 1.001, (vol / size) * (VOLS - 1)));
      const a = fa | 0, v = fv | 0, p = fa - a, q = fv - v, L = level;
      return (L[a * VOLS + v] * (1 - q) + L[a * VOLS + v + 1] * q) * (1 - p) + (L[(a + 1) * VOLS + v] * (1 - q) + L[(a + 1) * VOLS + v + 1] * q) * p;
    };
    // Smallest tilt at which this much liquid touches the lip.
    const pourAngle = (vol) => {
      for (let a = 1; a < ANGLES; a++)
        if (hold[a] <= vol) {
          const d = hold[a - 1] - hold[a], f = d > 1e-6 ? (hold[a - 1] - vol) / d : 1;
          return (ANGMAX * (a - 1 + Math.max(0, Math.min(1, f)))) / (ANGLES - 1);
        }
      return ANGMAX;
    };
    // Centre and half-length of the liquid surface line at a given tilt and level.
    const chord = (g, L, out) => {
      const ux = -Math.sin(g), uy = Math.cos(g), tx = Math.cos(g), ty = Math.sin(g);
      let s0 = 0, e0 = 0, bestS = 0, bestE = -1, on = false;
      const N = 72, T = 3.5;
      let prev = 1;
      for (let i = 0; i <= N; i++) {
        const t = -T + (2 * T * i) / N, d = inside(ux * L + tx * t, uy * L + ty * t);
        const dt = (2 * T) / N;
        if (d < 0 && !on) { on = true; s0 = t - dt * (prev > 0.9 ? 0.5 : d / (d - prev)); }
        if ((d >= 0 || i === N) && on) {
          on = false; e0 = t - dt * (d > 0.9 ? 0.5 : d / (d - prev));
          if (e0 - s0 > bestE - bestS) { bestS = s0; bestE = e0; }
        }
        prev = d;
      }
      if (bestE < bestS) { out[0] = 0; out[1] = 0.02; } else { out[0] = (bestS + bestE) / 2; out[1] = Math.max(0.02, (bestE - bestS) / 2); }
    };
    return { id: id + size, name: def.name, H, facet: def.facet || 0, tex, TW, TH, XMAX, YMIN, ySpan, lipPt, mouth, levelAt, pourAngle, chord, r };
  }
  const cache = {};
  HF.shape = (id, size = 4) => cache[id + size] || (cache[id + size] = build(DEFS[id] ? id : 'tube', size));
  HF.SHAPES = DEFS;
}
