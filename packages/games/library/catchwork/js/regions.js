// The regions of a puzzle: their tints, their rounded outlines, the figure its stars make, and small pictures of it.
(() => {
  const HUES = [
    { name: 'blue', c: '#6b8cff' }, { name: 'purple', c: '#ab78ee' }, { name: 'turquoise', c: '#3db9dc' }, { name: 'green', c: '#4cc79a' }, { name: 'pink', c: '#e0739f' },
  ];
  const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const seed = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h | 0; };

  // A tint for each region. Two that share a side never match, and two that meet at a corner match only when they must.
  function dress(q, key) {
    const { n, reg } = q, R = rng(seed(key)), side = Array.from({ length: n }, () => new Set()), tip = Array.from({ length: n }, () => new Set()), join = (m, a, b) => { if (a !== b) { m[a].add(b); m[b].add(a); } };
    for (let c = 0; c < n * n; c++) { const r = c % n < n - 1, d = c < n * n - n; if (r) join(side, reg[c], reg[c + 1]); if (d) join(side, reg[c], reg[c + n]); if (r && d) { join(tip, reg[c], reg[c + n + 1]); join(tip, reg[c + 1], reg[c + n]); } }
    const order = [...Array(n).keys()].sort((a, b) => side[b].size - side[a].size); let best = null, low = 1e9;
    for (let t = 0; t < 40 && low; t++) {
      const f = Array(n).fill(-1); let bad = 0;
      const fill = (i) => {
        if (i === n) return true; const r = order[i], used = Array(5).fill(0); for (const x of side[r]) if (f[x] >= 0) used[f[x]] = 99; for (const x of tip[r]) if (f[x] >= 0) used[f[x]]++;
        // pink is the odd one out, for when the four cool tints run short
        const tries = [0, 1, 2, 3, 4].map((h) => [used[h] * 2 + (h === 4 ? 1.2 : 0) + R(), h]).sort((a, b) => a[0] - b[0]);
        for (const [, h] of tries) if (used[h] < 99) { f[r] = h; bad += used[h]; if (fill(i + 1)) return true; bad -= used[h]; f[r] = -1; } return false;
      };
      if (fill(0) && bad < low) { low = bad; best = f; }
    }
    return best;
  }

  // The outline of a region as an SVG path, one unit to a square, drawn in by `inset` with corners of radius `rad`.
  function outline({ n, reg }, r, inset, rad) {
    const has = (x, y) => x >= 0 && y >= 0 && x < n && y < n && reg[y * n + x] === r, from = new Map(), put = (x, y, u, v) => { const k = y * 99 + x; if (!from.has(k)) from.set(k, []); from.get(k).push([u, v]); };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (has(x, y)) { if (!has(x, y - 1)) put(x, y, x + 1, y); if (!has(x + 1, y)) put(x + 1, y, x + 1, y + 1); if (!has(x, y + 1)) put(x + 1, y + 1, x, y + 1); if (!has(x - 1, y)) put(x, y + 1, x, y); }
    let d = '';
    for (const [k0, l0] of from) while (l0.length) {
      const pts = []; let x = k0 % 99, y = (k0 / 99) | 0, dir = null;
      do { const l = from.get(y * 99 + x); let i = dir && l.length > 1 ? l.findIndex(([u, v]) => dir[0] * (v - y) - dir[1] * (u - x) > 0) : 0; if (i < 0) i = 0; const [[u, v]] = l.splice(i, 1), e = [u - x, v - y]; if (!dir || e[0] !== dir[0] || e[1] !== dir[1]) pts.push([x, y, e]); dir = e; x = u; y = v; } while (y * 99 + x !== k0);
      if (pts[0][2].join() === dir.join()) pts.shift();
      const P = pts.map(([a, b, e], i) => { const p = pts.at(i - 1)[2]; return [a + (-p[1] - e[1]) * inset, b + (p[0] + e[0]) * inset]; });
      P.forEach((v, i) => { const to = (f) => { const l = Math.hypot(f[0] - v[0], f[1] - v[1]), t = Math.min(rad, l / 2) / l; return `${(v[0] + (f[0] - v[0]) * t).toFixed(3)} ${(v[1] + (f[1] - v[1]) * t).toFixed(3)}`; }; d += `${i ? 'L' : 'M'}${to(P.at(i - 1))}Q${v[0].toFixed(3)} ${v[1].toFixed(3)} ${to(P[(i + 1) % P.length])}`; }); d += 'Z';
    }
    return d;
  }
  // The hairlines between squares of one region.
  function grid({ n, reg }, gap = .13) { let d = ''; for (let c = 0; c < n * n; c++) { const x = c % n, y = (c / n) | 0; if (x < n - 1 && reg[c + 1] === reg[c]) d += `M${x + 1} ${y + gap}V${y + 1 - gap}`; if (y < n - 1 && reg[c + n] === reg[c]) d += `M${x + gap} ${y + 1}H${x + 1 - gap}`; } return d; }

  // The figure a finished puzzle makes: every star joined to the rest by the shortest lines that will do it.
  function figure(n, stars) {
    const at = (c) => [c % n, (c / n) | 0], far = (a, b) => Math.hypot(at(a)[0] - at(b)[0], at(a)[1] - at(b)[1]), inn = [stars[0]], out = stars.slice(1), lines = [];
    while (out.length) { let b = [1e9]; for (const a of inn) for (const c of out) { const d = far(a, c) + (a * 7 + c) % 5 * .001; if (d < b[0]) b = [d, a, c]; } lines.push([b[1], b[2]]); inn.push(b[2]); out.splice(out.indexOf(b[2]), 1); }
    return lines;
  }

  // A small picture. stars: which squares have one; join: draw the figure; dots, faint: as they say.
  function picture(cv, q, hues, px, { stars = [], join, dots = [], faint } = {}) {
    const { n } = q, g = cv.getContext('2d'), m = px * .03, s = (px - 2 * m) / n; cv.width = cv.height = px; g.translate(m, m); g.scale(s, s);
    for (let r = 0; r < Math.max(...q.reg) + 1; r++) { const p = new Path2D(outline(q, r, .06, .24)), c = HUES[hues[r]].c; g.fillStyle = g.strokeStyle = c; g.globalAlpha = faint ? .1 : join ? .16 : .34; g.fill(p); g.globalAlpha = faint ? .3 : join ? .34 : 1; g.lineWidth = 1.6 / s * px / 200; g.stroke(p); }
    const xy = (c) => [c % n + .5, ((c / n) | 0) + .5]; g.globalAlpha = .6; g.fillStyle = '#dbe5ff'; for (const c of dots) { g.beginPath(); g.arc(...xy(c), .06, 0, 7); g.fill(); }
    if (join) { g.strokeStyle = '#ffe6b0'; g.globalAlpha = .75; g.lineWidth = 1.5 / s * px / 200; g.beginPath(); for (const [a, b] of figure(n, stars)) { g.moveTo(...xy(a)); g.lineTo(...xy(b)); } g.stroke(); }
    g.globalAlpha = 1; for (const c of stars) { const [x, y] = xy(c), k = join ? 1.15 : 1, w = g.createRadialGradient(x, y, 0, x, y, .55 * k); w.addColorStop(0, '#ffd98acc'); w.addColorStop(.45, '#ffc46a33'); w.addColorStop(1, '#ffc46a00'); g.fillStyle = w; g.fillRect(x - 1, y - 1, 2, 2); g.fillStyle = '#fff1cf'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 - Math.PI / 2, r = (i % 2 ? .075 : .4) * k; g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } g.fill(); g.beginPath(); g.arc(x, y, .12 * k, 0, 7); g.fill(); }
  }
  globalThis.Regions = { HUES, dress, outline, grid, figure, picture, rng, seed };
})();
