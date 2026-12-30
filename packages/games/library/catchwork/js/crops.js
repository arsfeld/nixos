// What grows: twelve crops, which field of a farm gets which, and flat little pictures of farms.
(() => {
  // t is how it grows, drawn by scene.js; a the crop, b what shows between the plants, c the finer detail.
  const CROPS = [
    { name: 'red', t: 1, a: '#dc3f33', b: '#5a7f3c', c: '#ffb3a0' },
    { name: 'yellow', t: 5, a: '#f6c544', b: '#d08f26', c: '#fff1c4' },
    { name: 'cream', t: 7, a: '#fbf3e0', b: '#93a86a', c: '#f2b63c' },
    { name: 'green', t: 3, a: '#8cc055', b: '#6da541', c: '#fff8e6' },
    { name: 'teal', t: 4, a: '#3c9a92', b: '#5b4632', c: '#a5dccb' },
    { name: 'dark blue', t: 1, a: '#34479c', b: '#486b46', c: '#8fa0e8' },
    { name: 'light blue', t: 7, a: '#86c1ec', b: '#6d9a68', c: '#fff6d8' },
    { name: 'purple', t: 6, a: '#7d3576', b: '#5c7340', c: '#b76bb0' },
    { name: 'pink', t: 1, a: '#f59db1', b: '#76994f', c: '#fff0f2' },
    { name: 'brown', t: 2, a: '#94603d', b: '#65402a', c: '#94603d' },
    { name: 'lilac', t: 6, a: '#ab8fdc', b: '#7b9561', c: '#dccbff' },
    { name: 'orange', t: 8, a: '#ee7f22', b: '#5f8a3f', c: '#4d6b2c' },
  ];
  const rgb = (h) => (h.length === 4 ? [1, 2, 3].map((i) => parseInt(h[i] + h[i], 16)) : [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  // Distance between two colours as an eye sees it, near enough (OKLab).
  const lab = (h) => {
    const [r, g, b] = rgb(h).map((v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
    const l = Math.cbrt(.4122 * r + .5363 * g + .0515 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
    return [.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s];
  };
  const LAB = CROPS.map((f) => lab(f.a)), far = (i, j) => Math.hypot((LAB[i][0] - LAB[j][0]) * .9, (LAB[i][1] - LAB[j][1]) * 1.3, (LAB[i][2] - LAB[j][2]) * 1.3);
  const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const seed = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h | 0; };

  // A crop for each field, so that fields sharing a hedge look as unlike as they can.
  function dress(q, key) {
    const { n, reg } = q, R = rng(seed(key)), pairs = new Set();
    for (let c = 0; c < n * n; c++) { if (c % n < n - 1 && reg[c] !== reg[c + 1]) pairs.add(reg[c] * 16 + reg[c + 1]); if (c < n * n - n && reg[c] !== reg[c + n]) pairs.add(reg[c] * 16 + reg[c + n]); }
    let best = null, top = -1;
    for (let t = 0; t < 260; t++) {
      const f = CROPS.map((_, i) => i); for (let i = f.length; i > 1;) { const j = (R() * i--) | 0; [f[i], f[j]] = [f[j], f[i]]; }
      let low = 9, sum = 0; for (const p of pairs) { const d = far(f[p >> 4], f[p & 15]); low = Math.min(low, d); sum += d; }
      const v = low * 4 + sum / pairs.size; if (v > top) { top = v; best = f; }
    }
    return best.slice(0, n);
  }

  // A small flat picture of a farm, for lists and for browsers without WebGL.
  function thumb(cv, q, crops, px, faint) {
    const { n, reg } = q, g = cv.getContext('2d'), b = px * .045, s = (px - 2 * b) / n; cv.width = cv.height = px;
    g.fillStyle = faint ? '#fff6e61f' : '#4b7d35'; g.beginPath(); g.roundRect(0, 0, px, px, px * .07); g.fill();
    for (let c = 0; c < n * n; c++) {
      const f = CROPS[crops[reg[c]]], x = b + (c % n) * s, y = b + ((c / n) | 0) * s;
      g.globalAlpha = faint ? .34 : 1; g.fillStyle = f.a; g.fillRect(x, y, s + .6, s + .6);
      if (!faint) { g.fillStyle = f.b; g.globalAlpha = .6; for (let i = 0; i < 3; i++) { const d = (i + .38) / 3 * s; f.t === 4 || f.t > 6 ? g.fillRect(x + d, y + d, s * .1, s * .1) : f.t % 2 ? g.fillRect(x + d, y, s * .08, s) : g.fillRect(x, y + d, s, s * .08); } }
    }
    g.globalAlpha = faint ? .5 : .9; g.strokeStyle = faint ? '#fff6e6' : '#2f5a22'; g.lineWidth = Math.max(1, px * .022); g.beginPath();
    for (let c = 0; c < n * n; c++) { const x = b + (c % n) * s, y = b + ((c / n) | 0) * s; if (c % n < n - 1 && reg[c] !== reg[c + 1]) { g.moveTo(x + s, y); g.lineTo(x + s, y + s); } if (c < n * n - n && reg[c] !== reg[c + n]) { g.moveTo(x, y + s); g.lineTo(x + s, y + s); } }
    g.stroke(); g.globalAlpha = 1;
  }
  globalThis.Crops = { CROPS, dress, thumb, rng, seed, rgb, light: (i) => LAB[i][0] > .74 };
})();
