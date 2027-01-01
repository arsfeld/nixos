/* Painted creatures, the moon cradle and the star-slinger, drawn once to canvases. */
const TONES = [
  { body: ['#7fe0e0', '#3f9fc4'], light: ['#fffaf0', '#f7dcc4'], deep: ['#2d6f9e', '#1d4478'], accent: ['#ffcf7a', '#ff9d5c'], line: '#1d4478', eye: '#14223f', glow: [.55, .95, 1] },
  { body: ['#ffb57d', '#f07a55'], light: ['#fffaf0', '#ffe1c6'], deep: ['#b5484c', '#7a2c4a'], accent: ['#ffe08c', '#ffb052'], line: '#7a2c4a', eye: '#2b1230', glow: [1, .78, .5] },
  { body: ['#b4f0dc', '#5cc0c0'], light: ['#fffef4', '#e2f3dc'], deep: ['#3d8ca6', '#27568a'], accent: ['#ffd98a', '#ffa463'], line: '#27568a', eye: '#1a1c4a', glow: [.72, 1, .9] },
  { body: ['#a9b8ff', '#6f7fe0'], light: ['#fffaff', '#e3ddff'], deep: ['#4d5abf', '#343a8c'], accent: ['#ffbfa0', '#ff8478'], line: '#343a8c', eye: '#161a45', glow: [.78, .82, 1] },
  { body: ['#ffc98a', '#e8925a'], light: ['#fffaf0', '#ffe8c8'], deep: ['#a35a4e', '#6a3148'], accent: ['#8fe6da', '#3fa9ae'], line: '#6a3148', eye: '#2b1430', glow: [1, .84, .58] },
  { body: ['#ff9fb0', '#e0607f'], light: ['#fffaf6', '#ffdfe0'], deep: ['#8a3f7c', '#542a66'], accent: ['#ffe08c', '#ffae5c'], line: '#6d2f66', eye: '#241036', glow: [1, .7, .8] },
  { body: ['#8fb8d8', '#5680b0'], light: ['#fffcf0', '#f3e2c0'], deep: ['#3c4a78', '#262c54'], accent: ['#ffce72', '#e8944a'], line: '#262c54', eye: '#14163a', glow: [1, .86, .56] },
  { body: ['#b79ae8', '#7a5cc0'], light: ['#fff8f0', '#f6dcd8'], deep: ['#54357f', '#351f58'], accent: ['#ffc25c', '#ff7a3c'], line: '#351f58', eye: '#1b0d33', glow: [1, .66, .42] },
  { body: ['#fb9a68', '#cf4c42'], light: ['#fffaf4', '#ffe3dc'], deep: ['#6a3550', '#3a1d38'], accent: ['#ffc2d2', '#f5809f'], line: '#4f2338', eye: '#26122a', glow: [1, .74, .82] },
  { body: ['#f2b96e', '#c47840'], light: ['#fffaf0', '#ffe6d2'], deep: ['#6f3f8c', '#43235f'], accent: ['#ff8296', '#dc3f66'], line: '#4a2358', eye: '#241036', glow: [1, .76, .9] },
  { body: ['#7fb0e6', '#3f6cb4'], light: ['#ffffff', '#dcebf8'], deep: ['#33568f', '#1b3262'], accent: ['#ffcb78', '#ff8f52'], line: '#1f3a6e', eye: '#101c40', glow: [.72, .92, 1] },
  { body: ['#c6cfe6', '#8492bd'], light: ['#fffef8', '#e5e7f6'], deep: ['#5b6596', '#343b69'], accent: ['#ffeab0', '#f2bd5c'], line: '#3a416e', eye: '#171a3c', glow: [.84, .9, 1] },
];
const HOME = { whale: 0, fox: 1, moth: 2, heron: 3, jerboa: 4, octopus: 5, spider: 6, bat: 7, panda: 8, bear: 9, penguin: 10, wolf: 11 };
function paintFigure(id, sky, size = 512, pad = .1) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d'), F = FIGURES[id], T = TONES[sky], s = size / 100 / (1 + pad * 2);
  c.translate(size * pad / (1 + pad * 2), size * pad / (1 + pad * 2)); c.scale(s, s); c.lineJoin = c.lineCap = 'round';
  const grad = k => { const g = c.createLinearGradient(20, 0, 70, 100); g.addColorStop(0, k[0]); g.addColorStop(1, k[1]); return g; };
  const keys = ['body', 'light', 'deep', 'accent'];
  for (const [d, t] of F.a) {
    if (d[0] === 'E') {
      const [x, y, r] = d.slice(1).split(' ').map(Number); c.beginPath(); c.arc(x, y, r, 0, 7);
      if (t === 4) { c.fillStyle = T.eye; c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x + r * .32, y - r * .36, r * .36, 0, 7); c.fill(); c.globalAlpha = .55; c.beginPath(); c.arc(x - r * .35, y + r * .4, r * .16, 0, 7); c.fill(); c.globalAlpha = 1; }
      else { c.fillStyle = grad(T[keys[t]]); c.fill(); }
      continue;
    }
    const p = new Path2D(d);
    if (t >= 5) { c.lineWidth = { 5: 1.1, 6: 3, 7: 7.5, 8: 9 }[t]; c.strokeStyle = t === 5 ? T.line : grad(t === 6 ? T.light : T.body); c.stroke(p); continue; }
    c.fillStyle = t === 4 ? T.eye : grad(T[keys[t]]); c.fill(p, 'evenodd');
    // light from the upper left, shade gathering at the lower right, clipped to each form
    c.save(); c.clip(p, 'evenodd'); c.globalCompositeOperation = 'source-atop';
    c.lineWidth = 3.4; c.strokeStyle = 'rgba(255,255,255,.34)'; c.translate(1.3, 1.6); c.stroke(p); c.translate(-2.8, -3.4); c.strokeStyle = 'rgba(30,14,70,.2)'; c.stroke(p); c.restore();
  }
  return cv;
}
/* the sleeping version: only stars and threads */
function sketchFigure(id, size, col = '#fff', awake = false) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d'), F = FIGURES[id], s = size / 120; c.translate(size / 12, size / 12); c.scale(s, s);
  c.strokeStyle = col; c.globalAlpha = .34; c.lineWidth = .9; for (const L of F.l) { c.beginPath(); L.forEach((i, j) => c[j ? 'lineTo' : 'moveTo'](...F.s[i])); c.stroke(); }
  c.fillStyle = col; c.globalAlpha = .9; for (const [x, y] of F.s) { c.beginPath(); c.arc(x, y, 1.9, 0, 7); c.fill(); } return cv;
}
function paintMoon() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d');
  const p = new Path2D('M26 34 C44 150 146 214 256 214 C366 214 468 150 486 34 C440 104 356 138 256 138 C156 138 72 104 26 34 Z');
  const g = c.createLinearGradient(0, 40, 0, 220); g.addColorStop(0, '#fffdf2'); g.addColorStop(.6, '#ffeec4'); g.addColorStop(1, '#eebf92'); c.fillStyle = g; c.fill(p);
  c.save(); c.clip(p); c.fillStyle = 'rgba(214,150,120,.32)'; for (const [x, y, r] of [[120, 132, 15], [160, 172, 9], [372, 160, 17], [418, 112, 9], [330, 194, 8]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
  c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 9; c.translate(0, 4); c.stroke(new Path2D('M26 34 C72 104 156 138 256 138 C356 138 440 104 486 34')); c.restore();
  c.strokeStyle = '#8a4a5c'; c.lineCap = 'round'; c.lineWidth = 6; c.stroke(new Path2D('M212 164 q13 12 26 0 M274 164 q13 12 26 0')); c.lineWidth = 5; c.stroke(new Path2D('M247 184 q9 8 18 0'));
  c.fillStyle = 'rgba(255,120,120,.4)'; for (const x of [206, 306]) { c.beginPath(); c.ellipse(x, 183, 13, 7, 0, 0, 7); c.fill(); } return cv;
}
const BRASS = (c, x0, y0, x1, y1) => { const g = c.createLinearGradient(x0, y0, x1, y1); [[0, '#5d3550'], [.18, '#c98a5e'], [.38, '#ffe9bd'], [.55, '#e9b071'], [.8, '#8f5252'], [1, '#472a4c']].forEach(s => g.addColorStop(...s)); return g; };
function paintBarrel() { // points down; the pivot is the centre of the canvas
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d'); c.translate(256, 256);
  c.fillStyle = BRASS(c, -40, 0, 40, 0); c.fill(new Path2D('M-34 -92 L34 -92 L40 60 L-40 60 Z')); c.fill(new Path2D('M-30 60 L30 60 L38 188 L-38 188 Z'));
  c.fillStyle = '#23153b'; c.beginPath(); c.ellipse(0, 196, 40, 10, 0, 0, 7); c.fill();
  c.fillStyle = BRASS(c, -52, 0, 52, 0); for (const [y, w, h] of [[-100, 44, 20], [50, 50, 18], [176, 50, 22]]) { c.beginPath(); c.roundRect(-w, y, w * 2, h, 8); c.fill(); }
  c.fillStyle = 'rgba(35,18,60,.55)'; for (let i = 0; i < 5; i++) c.fillRect(-26 + i * 11, 92 + (i % 2) * 14, 5, 34);
  c.fillStyle = BRASS(c, -44, -44, 44, 44); c.beginPath(); c.arc(0, 0, 50, 0, 7); c.fill(); c.fillStyle = '#2a1846'; c.beginPath(); c.arc(0, 0, 36, 0, 7); c.fill();
  c.fillStyle = '#ffe9bd'; c.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 11 : 27; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); return cv;
}
function paintRing() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d'); c.translate(256, 256);
  c.lineWidth = 20; c.strokeStyle = BRASS(c, -170, -170, 170, 170); c.beginPath(); c.arc(0, 0, 190, .12, Math.PI - .12); c.stroke();
  c.lineWidth = 4; c.strokeStyle = '#ffe9bd'; c.beginPath(); c.arc(0, 0, 172, .12, Math.PI - .12); c.stroke();
  for (let i = 0; i <= 24; i++) { const a = .2 + (Math.PI - .4) * i / 24, r = i % 6 ? 184 : 176; c.lineWidth = i % 6 ? 3 : 6; c.strokeStyle = '#3a2148'; c.beginPath(); c.moveTo(Math.cos(a) * r, Math.sin(a) * r); c.lineTo(Math.cos(a) * 199, Math.sin(a) * 199); c.stroke(); }
  c.fillStyle = BRASS(c, -20, -20, 20, 20); for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 189, 20, 17, 0, 7); c.fill(); } return cv;
}
