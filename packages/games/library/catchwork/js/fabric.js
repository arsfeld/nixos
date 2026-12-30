// The cloth: twelve fabrics, which patch of a quilt gets which, and flat little pictures of quilts.
(() => {
  // t is the print, drawn by scene.js; a the ground, b and c the print's inks.
  const FABRICS = [
    { name: 'coral gingham', t: 1, a: '#e2604f', b: '#f29c88', c: '#ffe3d6' },
    { name: 'marigold dot', t: 2, a: '#eda531', b: '#fff1c4', c: '#fff1c4' },
    { name: 'cream floral', t: 4, a: '#f3e6cb', b: '#d9695e', c: '#7f9d62' },
    { name: 'leaf green', t: 9, a: '#83a866', b: '#587f4a', c: '#b5cf95' },
    { name: 'teal scallop', t: 6, a: '#21807f', b: '#6cbcb0', c: '#175f63' },
    { name: 'navy star', t: 10, a: '#2c4070', b: '#efdfae', c: '#2c4070' },
    { name: 'sky stripe', t: 3, a: '#93c3df', b: '#f3f8f4', c: '#5a92b8' },
    { name: 'plum plaid', t: 5, a: '#7c3a66', b: '#b8709a', c: '#4e2146' },
    { name: 'pink cross', t: 7, a: '#f3adb4', b: '#cf5674', c: '#fff' },
    { name: 'cocoa herringbone', t: 11, a: '#83543a', b: '#b58560', c: '#83543a' },
    { name: 'lilac sprig', t: 8, a: '#b49fd6', b: '#6e549c', c: '#f4ecff' },
    { name: 'charcoal pinstripe', t: 12, a: '#4b5160', b: '#a9b1bd', c: '#4b5160' },
  ];
  const rgb = (h) => (h.length === 4 ? [1, 2, 3].map((i) => parseInt(h[i] + h[i], 16)) : [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  // Distance between two colours as an eye sees it, near enough (OKLab).
  const lab = (h) => {
    const [r, g, b] = rgb(h).map((v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
    const l = Math.cbrt(.4122 * r + .5363 * g + .0515 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
    return [.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s];
  };
  const LAB = FABRICS.map((f) => lab(f.a)), far = (i, j) => Math.hypot((LAB[i][0] - LAB[j][0]) * .9, (LAB[i][1] - LAB[j][1]) * 1.3, (LAB[i][2] - LAB[j][2]) * 1.3);
  const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const seed = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h | 0; };

  // A fabric for each patch, so that patches sharing a seam look as unlike as they can.
  function dress(q, key) {
    const { n, reg } = q, R = rng(seed(key)), pairs = new Set();
    for (let c = 0; c < n * n; c++) { if (c % n < n - 1 && reg[c] !== reg[c + 1]) pairs.add(reg[c] * 16 + reg[c + 1]); if (c < n * n - n && reg[c] !== reg[c + n]) pairs.add(reg[c] * 16 + reg[c + n]); }
    let best = null, top = -1;
    for (let t = 0; t < 260; t++) {
      const f = FABRICS.map((_, i) => i); for (let i = f.length; i > 1;) { const j = (R() * i--) | 0; [f[i], f[j]] = [f[j], f[i]]; }
      let low = 9, sum = 0; for (const p of pairs) { const d = far(f[p >> 4], f[p & 15]); low = Math.min(low, d); sum += d; }
      const v = low * 4 + sum / pairs.size; if (v > top) { top = v; best = f; }
    }
    return best.slice(0, n);
  }

  // A small flat picture of a quilt, for lists and for browsers without WebGL.
  function thumb(cv, q, fab, px, faint) {
    const { n, reg } = q, g = cv.getContext('2d'), b = px * .045, s = (px - 2 * b) / n; cv.width = cv.height = px;
    g.fillStyle = faint ? '#fff6e61f' : '#fbeed6'; g.beginPath(); g.roundRect(0, 0, px, px, px * .07); g.fill();
    for (let c = 0; c < n * n; c++) {
      const f = FABRICS[fab[reg[c]]], x = b + (c % n) * s, y = b + ((c / n) | 0) * s;
      g.globalAlpha = faint ? .34 : 1; g.fillStyle = f.a; g.fillRect(x, y, s + .6, s + .6);
      if (!faint) { g.fillStyle = f.b; g.globalAlpha = .55; const d = s * .17; if (f.t % 3 === 0) g.fillRect(x + s * .2, y, d * .8, s); else if (f.t % 3 === 1) g.fillRect(x, y, s / 2, s / 2); else { g.beginPath(); g.arc(x + s / 2, y + s / 2, d, 0, 7); g.fill(); } }
    }
    g.globalAlpha = faint ? .5 : .9; g.strokeStyle = faint ? '#fff6e6' : '#3a2418'; g.lineWidth = Math.max(1, px * .012); g.beginPath();
    for (let c = 0; c < n * n; c++) { const x = b + (c % n) * s, y = b + ((c / n) | 0) * s; if (c % n < n - 1 && reg[c] !== reg[c + 1]) { g.moveTo(x + s, y); g.lineTo(x + s, y + s); } if (c < n * n - n && reg[c] !== reg[c + n]) { g.moveTo(x, y + s); g.lineTo(x + s, y + s); } }
    g.stroke(); g.globalAlpha = 1;
  }
  globalThis.Cloth = { FABRICS, dress, thumb, rng, seed, rgb, light: (i) => LAB[i][0] > .74 };
})();
