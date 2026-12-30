// The cars. Each is a few lofted hulls (cross-sections joined along its length) plus details,
// built nose towards +x, wheels on the ground at y = 0.
import { THREE, Kit, xf, mix, mat } from './look.js';

export const PAINTS = [['#ee5a44', 'Chilli'], ['#2c9c9a', 'Lagoon'], ['#ffc234', 'Yolk'], ['#fff2dc', 'Vanilla'], ['#3f5fb8', 'Cobalt'], ['#f07fa4', 'Peony'], ['#7bb661', 'Fennel'], ['#4a3f6b', 'Aubergine']];
const DARK = '#2c2438', GLASS = '#33506e', CREAM = '#fff2dc', CHROME = '#dfe3e6';

// join cross-sections [x, half width low, half width high, y low, y high, corner, crown]
function hull(k, st, col, { cap = true } = {}) {
  const ring = ([x, w0, w1, y0, y1, r = .1, cr = .03]) => { const m = (y0 + y1) / 2, wm = Math.max(w0, w1) * 1.0 + .03; return [[x, y0, -w0 + .06], [x, y0 + .06, -w0], [x, m, -wm], [x, y1 - r, -w1], [x, y1 - r * .3, -w1 + r * .3], [x, y1, -w1 + r], [x, y1 + cr, 0], [x, y1, w1 - r], [x, y1 - r * .3, w1 - r * .3], [x, y1 - r, w1], [x, m, wm], [x, y0 + .06, w0], [x, y0, w0 - .06]]; };
  const R = st.map(ring), P = [], tri = (a, b, c) => P.push(a, b, c);
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < 12; j++) { const a = R[i][j], b = R[i][j + 1], c = R[i + 1][j + 1], d = R[i + 1][j]; tri(a, b, c); tri(a, c, d); }
  if (cap) for (const [r, f] of [[R[0], 1], [R[R.length - 1], 0]]) for (let j = 1; j < 12; j++) f ? tri(r[0], r[j + 1], r[j]) : tri(r[0], r[j], r[j + 1]);
  soft(k, P, col);
}
// triangles whose normals are shared across gentle edges and kept hard across sharp ones
function soft(k, P, col) {
  const n = P.length / 3, F = [], at = new Map(), key = (p) => p.map((v) => Math.round(v * 500)).join();
  for (let i = 0; i < n; i++) { const [a, b, c] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], u = b.map((v, q) => v - a[q]), v = c.map((w, q) => w - a[q]), f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...f) || 1; F.push([...f.map((q) => q / l), l]); for (const p of [a, b, c]) { const q = key(p); (at.get(q) || at.set(q, []).get(q)).push(i); } }
  const C = new THREE.Color();
  P.forEach((p, i) => { const f = F[i / 3 | 0], s = [0, 0, 0]; for (const j of at.get(key(p))) { const g = F[j]; if (g[0] * f[0] + g[1] * f[1] + g[2] * f[2] > .68) for (let q = 0; q < 3; q++) s[q] += g[q] * g[3]; } const l = Math.hypot(...s) || 1; k.p.push(...p); k.n.push(s[0] / l, s[1] / l, s[2] / l); C.set(typeof col === 'function' ? col(p, f) : col); k.c.push(C.r, C.g, C.b); k.l.push(k.lit); });
}
const disc = (k, r, x, y, z, col, axis = 'x', t = .06, n = 14) => k.cyl(r, r, t, n, x, y - t / 2, z, col, axis === 'z' ? Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0);
const both = (f) => { f(1); f(-1); };

function wheel(r, w, style) {
  const k = new Kit(); k.geo(new THREE.CylinderGeometry(r, r, w, 18), xf(0, 0, 0, 0, 1, 1, 1, Math.PI / 2), (x, y, z) => (Math.abs(y) > w * .49 ? '#3a3046' : DARK));
  both((s) => { disc(k, r * .64, 0, 0, s * w / 2, style.rim || CREAM, 'z', .05); if (style.spoke) for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; k.geo(new THREE.BoxGeometry(r * .5, r * .16, .03), xf(Math.cos(a) * r * .34, Math.sin(a) * r * .34, s * (w / 2 + .03), 0, 1, 1, 1, 0, a), DARK); } else for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .4; disc(k, r * .1, Math.cos(a) * r * .38, Math.sin(a) * r * .38, s * (w / 2 + .03), DARK, 'z', .02, 6); } disc(k, r * .2, 0, 0, s * (w / 2 + .03), style.hub || CHROME, 'z', .05, 8); });
  return k.build();
}
const lamps = (k, x, y, z, r, tail) => both((s) => { if (tail) { k.lit = .9; k.box(.06, r, r * 1.7, x, y - r / 2, s * z, '#ff3b30'); k.lit = 0; } else { disc(k, r * 1.22, x - .03, y, s * z, CHROME); k.lit = .8; disc(k, r, x, y, s * z, '#fff3c4'); k.lit = 0; } });
const arches = (k, xs, r, z) => { for (const x of xs) both((s) => disc(k, r * 1.2, x, r * 1.02, s * (z - .02), DARK, 'z', .1, 16)); };
function digit(k, n, x, y, z, s, h, col) { // a seven-segment number, for the doors
  const on = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'][n], w = h * .52, t = h * .17, S = { a: [0, h / 2, w, t], d: [0, -h / 2, w, t], g: [0, 0, w, t], b: [w / 2, h / 4, t, h / 2 + t], c: [w / 2, -h / 4, t, h / 2 + t], f: [-w / 2, h / 4, t, h / 2 + t], e: [-w / 2, -h / 4, t, h / 2 + t] };
  for (const q of on) { const [a, b, c, d] = S[q]; k.box(c, d, .02, x + a * s, y + b - d / 2, z, col); }
}
const roundel = (k, n, x, y, z, r) => both((s) => { disc(k, r, x, y, s * z, CREAM, 'z', .03, 20); digit(k, n, x, y, s * (z + .02), s, r * .95, DARK); });
function driver(k, x, y, z, col = '#ffc234') { k.ball(.25, x, y + .34, z, col, 1, 2); k.ball(.255, x + .035, y + .35, z, DARK, .42, 2); k.cyl(.27, .2, .4, 8, x, y - .16, z, '#3f4a7a'); }
const cab = (k, st, roof, col, pillars) => { hull(k, st, (p, f) => (f[1] > .2 && f[1] < .8 && f[0] !== 0 ? mix(GLASS, '#9fd0dc', .3) : GLASS)); hull(k, roof, col); for (const [x0, y0, z0, x1, y1, z1, t] of pillars) both((s) => { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy); k.geo(new THREE.BoxGeometry(l + .05, t, .07), xf((x0 + x1) / 2, (y0 + y1) / 2, s * ((z0 + z1) / 2 + .015), 0, 1, 1, 1, s * Math.atan2(z0 - z1, l) * 0 + 0, Math.atan2(dy, dx)), col); }); };

// each returns { r: wheel radius, w: wheel width, ax: [front x, rear x], tz: half track, rim style }
const BUILD = {
  pip(k, c, n) { // round little hatch
    hull(k, [[-1.62, .62, .6, .42, .82, .14], [-1.5, .78, .74, .3, .98, .18], [-.9, .84, .8, .26, 1.0, .16], [.4, .84, .8, .26, .98, .16], [1.2, .82, .76, .28, .92, .2], [1.6, .74, .64, .34, .78, .2], [1.74, .6, .5, .42, .68, .14]], c);
    cab(k, [[-1.45, .72, .66, .9, 1.0, .06], [-1.2, .74, .6, .9, 1.46, .12], [-.2, .74, .6, .9, 1.56, .12], [.42, .74, .62, .9, 1.4, .1], [.86, .72, .7, .88, .97, .04]], [[-1.28, .6, .54, 1.4, 1.48, .06], [-1, .62, .57, 1.46, 1.6, .1], [-.2, .62, .57, 1.5, 1.65, .1], [.3, .6, .55, 1.44, 1.54, .08]], c, [[.86, .95, .7, .34, 1.48, .6, .09], [-.35, .95, .74, -.4, 1.52, .62, .1], [-1.42, .95, .68, -1.12, 1.48, .6, .16]]);
    k.box(.12, .12, 1.5, 1.72, .36, 0, CHROME); k.box(.12, .12, 1.5, -1.66, .38, 0, CHROME); lamps(k, 1.66, .66, .5, .15); lamps(k, -1.62, .74, .58, .14, true); k.box(.05, .1, .5, 1.76, .6, 0, CHROME); roundel(k, n, .06, .66, .86, .27); k.box(1.9, .02, .22, -.4, 1.665, 0, CREAM); arches(k, [1.06, -1.02], .33, .87); both((s) => k.ball(.09, .62, 1.08, s * .86, c, .8, 1)); return { r: .33, w: .24, ax: [1.06, -1.02], tz: .74 };
  },
  dora(k, c, n) { // open roadster
    hull(k, [[-1.95, .55, .5, .42, .72, .12], [-1.75, .76, .7, .3, .86, .2], [-1, .86, .82, .24, .92, .18], [-.6, .86, .8, .24, .86, .14], [.5, .86, .78, .24, .84, .16], [1.3, .84, .74, .26, .8, .2], [1.86, .7, .56, .34, .68, .2], [2.02, .5, .38, .4, .58, .1]], c);
    k.box(1.0, .1, 1.24, -.22, .82, 0, DARK); k.box(.2, .42, 1.2, -.78, .8, 0, '#a8543f'); k.quad([.42, .84, .62], [.14, 1.22, .54], [.14, 1.22, -.54], [.42, .84, -.62], '#9fd0dc').quad([.14, 1.22, .54], [.42, .84, .62], [.42, .84, -.62], [.14, 1.22, -.54], '#5f8fa8'); k.box(.05, .06, 1.12, .14, 1.2, 0, CHROME); driver(k, -.42, .9, -.32, '#fff2dc'); k.geo(new THREE.CapsuleGeometry(.16, .5, 2, 8), xf(-1.08, .96, -.32, 0, 1, 1, 1, 0, Math.PI / 2), c); k.box(1.4, .02, .3, 1.02, .845, 0, CREAM, 0, 0, -.05);
    k.box(.1, .1, 1.5, 1.98, .34, 0, CHROME); k.box(.1, .1, 1.4, -1.94, .38, 0, CHROME); lamps(k, 1.86, .62, .5, .13); lamps(k, -1.92, .62, .52, .12, true); k.geo(new THREE.CylinderGeometry(.2, .2, .1, 12), xf(2.02, .5, 0, 0, 1, .7, 1.7, 0, Math.PI / 2), DARK); roundel(k, n, -1.0, .64, .885, .25); arches(k, [1.18, -1.2], .34, .88); both((s) => k.cyl(.05, .05, .5, 6, -1.98, .26, s * .4, CHROME, 0, Math.PI / 2)); return { r: .35, w: .26, ax: [1.18, -1.2], tz: .75, spoke: 0 };
  },
  mule(k, c, n) { // pickup
    hull(k, [[-2.0, .84, .84, .52, 1.06, .06], [-.4, .86, .86, .5, 1.08, .06], [-.3, .86, .84, .5, 1.12, .1], [.7, .86, .82, .5, 1.12, .12], [1.5, .84, .78, .5, 1.06, .16], [1.78, .8, .72, .54, .98, .12]], c); k.box(1.42, .06, 1.36, -1.2, 1.06, 0, DARK); both((s) => k.box(1.6, .2, .1, -1.18, 1.06, s * .8, c)); k.box(.1, .2, 1.6, -1.96, 1.06, 0, c);
    cab(k, [[-.42, .76, .7, 1.08, 1.66, .08], [.1, .76, .7, 1.08, 1.7, .08], [.36, .76, .7, 1.08, 1.6, .08], [.72, .75, .72, 1.06, 1.12, .03]], [[-.46, .7, .67, 1.62, 1.72, .06], [.12, .7, .67, 1.66, 1.8, .08], [.4, .68, .63, 1.6, 1.68, .05]], c, [[.72, 1.1, .73, .34, 1.68, .68, .09], [-.4, 1.08, .75, -.42, 1.7, .7, .14]]);
    k.cyl(.36, .36, .24, 14, -1.05, 1.1, 0, DARK, .5); for (const z of [-.45, -.15, .15, .45]) { k.lit = .8; disc(k, .1, .34, 1.9, z, '#fff3c4'); k.lit = 0; } k.box(.06, .06, 1.2, .3, 1.8, 0, DARK); both((s) => k.box(.08, .7, .08, -.5, 1.08, s * .66, DARK)); k.box(.08, .08, 1.4, -.5, 1.76, 0, DARK); k.box(.16, .22, 1.7, 1.84, .5, 0, CHROME); k.box(.05, .22, .9, 1.8, .74, 0, DARK); lamps(k, 1.8, .84, .6, .14); lamps(k, -2.02, .86, .7, .14, true); roundel(k, n, .14, .82, .885, .26); k.box(2.3, .12, .02, -.2, .56, .895, CREAM); k.box(2.3, .12, .02, -.2, .56, -.895, CREAM); arches(k, [1.12, -1.16], .42, .88); return { r: .43, w: .32, ax: [1.12, -1.16], tz: .76 };
  },
  kite(k, c, n) { // wedge
    hull(k, [[-1.92, .84, .8, .3, .92, .06], [-1.2, .9, .84, .22, .98, .06], [-.3, .9, .82, .2, .86, .06], [.6, .9, .8, .2, .72, .06], [1.7, .86, .74, .22, .46, .05], [2.12, .74, .7, .26, .34, .03]], c);
    cab(k, [[-1.4, .7, .62, .9, .98, .03], [-.75, .74, .56, .86, 1.2, .05], [-.2, .74, .56, .8, 1.2, .05], [.85, .72, .68, .66, .7, .03]], [[-.95, .58, .54, 1.14, 1.2, .04], [-.7, .58, .53, 1.17, 1.24, .04], [-.12, .58, .53, 1.14, 1.22, .04]], c, [[.85, .7, .7, -.12, 1.2, .56, .06], [-.5, .84, .76, -.55, 1.2, .58, .16], [-1.4, .94, .68, -.8, 1.2, .56, .1]]);
    for (let i = 0; i < 4; i++) k.box(.1, .03, 1.1, -1.62 + i * .13, .965 - i * .0, 0, DARK); k.box(.34, .06, 1.75, -1.86, 1.22, 0, c); both((s) => k.box(.2, .3, .06, -1.8, .92, s * .7, DARK)); k.lit = .9; k.box(.05, .1, 1.5, -1.94, .68, 0, '#ff3b30'); k.lit = 0; k.box(.05, .16, 1.5, -1.93, .42, 0, DARK); both((s) => { k.lit = .8; k.box(.3, .05, .34, 1.36, .54, s * .52, '#fff3c4', 0, 0, -.18); k.lit = 0; k.box(.5, .2, .04, -.95, .5, s * .92, DARK); }); k.box(2.2, .02, .16, 1, .62, .3, CREAM, 0, 0, -.235); roundel(k, n, .1, .5, .915, .22); arches(k, [1.22, -1.22], .34, .92); return { r: .35, w: .32, ax: [1.22, -1.22], tz: .78, spoke: 1, rim: '#f4b23c' };
  },
  wasp(k, c, n) { // buggy
    hull(k, [[-1.2, .4, .44, .5, .86, .1], [-.7, .6, .62, .42, .92, .14], [.3, .62, .6, .42, .84, .14], [1.1, .46, .42, .46, .78, .14], [1.6, .3, .26, .5, .66, .1]], c); k.box(.9, .12, .92, -.2, .84, 0, DARK); driver(k, -.35, .96, 0, c === '#ffc234' ? '#ee5a44' : '#ffc234');
    const tube = (a, b, r = .045) => { const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), l = d.length(), m = new THREE.Matrix4().compose(new THREE.Vector3(...a).addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)); k.geo(new THREE.CylinderGeometry(r, r, l, 6), m, CREAM); };
    both((s) => { tube([.55, .8, s * .55], [.1, 1.66, s * .46]); tube([.1, 1.66, s * .46], [-.75, 1.62, s * .46]); tube([-.75, 1.62, s * .46], [-.8, .86, s * .52]); tube([-.75, 1.62, s * .46], [-1.5, .8, s * .36]); tube([1.2, .6, s * .3], [1.18, .46, s * .74], .05); tube([-1.05, .6, s * .3], [-1.1, .48, s * .76], .05); k.box(.62, .05, .3, 1.18, .96, s * .78, c); k.box(.7, .05, .36, -1.12, 1.06, s * .8, c); }); tube([.1, 1.66, -.46], [.1, 1.66, .46]); tube([-.75, 1.62, -.46], [-.75, 1.62, .46]); tube([-.8, .9, -.5], [-.75, 1.62, .46], .035);
    k.box(.6, .42, .62, -1.35, .56, 0, '#56506a'); both((s) => k.cyl(.07, .09, .9, 7, -1.75, .85, s * .2, CHROME, 0, 1.2)); for (const z of [-.24, .24]) { k.lit = .8; disc(k, .13, .34, 1.72, z, '#fff3c4'); k.lit = 0; } lamps(k, 1.42, .82, .22, .14); k.lit = .9; k.box(.05, .12, .5, -1.68, .72, 0, '#ff3b30'); k.lit = 0; roundel(k, n, .2, .64, .645, .2); return { r: .44, w: .38, ax: [1.18, -1.1], tz: .84, spoke: 1, rim: CREAM };
  },
  baron(k, c, n) { // long grand tourer
    hull(k, [[-2.12, .6, .56, .42, .8, .12], [-1.9, .8, .74, .3, .92, .18], [-1.2, .9, .84, .24, .98, .2], [-.2, .88, .8, .24, .92, .14], [.8, .88, .78, .24, .88, .18], [1.7, .86, .74, .26, .82, .22], [2.2, .74, .6, .32, .7, .2], [2.36, .56, .46, .38, .6, .1]], c);
    cab(k, [[-1.75, .66, .6, .86, .94, .04], [-1.05, .74, .58, .88, 1.24, .1], [-.4, .74, .58, .86, 1.34, .1], [.05, .73, .58, .86, 1.24, .1], [.56, .72, .68, .84, .9, .03]], [[-1.5, .6, .55, .98, 1.06, .05], [-1.0, .6, .55, 1.2, 1.3, .08], [-.4, .6, .55, 1.29, 1.4, .08], [0, .58, .53, 1.2, 1.29, .06]], c, [[.56, .88, .7, -.02, 1.26, .58, .07], [-.6, .9, .74, -.75, 1.3, .6, .1], [-1.7, .92, .64, -.98, 1.26, .58, .2]]);
    k.box(1.5, .07, .5, 1.32, .87, 0, c); for (const z of [-.12, .12]) { k.box(1.8, .02, .12, 1.36, .945, z, CREAM, 0, 0, -.04); } k.geo(new THREE.CylinderGeometry(.24, .24, .1, 14), xf(2.34, .52, 0, 0, 1, .75, 1.8, 0, Math.PI / 2), DARK); for (let i = -2; i < 3; i++) k.box(.04, .26, .03, 2.38, .39, i * .13, CHROME); k.box(.1, .1, 1.5, 2.34, .32, 0, CHROME); k.box(.1, .1, 1.5, -2.12, .36, 0, CHROME); lamps(k, 2.2, .66, .56, .14); both((s) => { k.lit = .9; for (const z of [.44, .62]) disc(k, .085, -2.12, .7, s * z, '#ff3b30'); k.lit = 0; k.box(.4, .14, .03, .98, .52, s * .905, DARK); k.cyl(.055, .055, .4, 7, -2.1, .24, s * .42, CHROME, 0, Math.PI / 2); }); roundel(k, n, -.2, .6, .91, .25); arches(k, [1.42, -1.32], .36, .91); return { r: .37, w: .28, ax: [1.42, -1.32], tz: .78, spoke: 1, rim: CHROME };
  },
  comet(k, c, n) { // cigar racer
    hull(k, [[-1.9, .1, .1, .5, .66, .06], [-1.5, .34, .32, .36, .82, .14], [-.8, .46, .42, .26, .92, .2], [0, .48, .42, .24, .86, .2], [1, .42, .36, .26, .78, .2], [1.8, .3, .24, .32, .66, .14], [2.16, .16, .13, .4, .56, .07]], (p) => (p[0] > 1.7 ? CREAM : c)); k.box(.66, .08, .52, -.32, .86, 0, DARK); driver(k, -.45, .84, 0, CREAM); k.geo(new THREE.CapsuleGeometry(.17, .7, 2, 8), xf(-1.1, .95, 0, 0, 1, 1, 1, 0, Math.PI / 2), c); k.quad([.12, .84, .28], [-.06, 1.04, .22], [-.06, 1.04, -.22], [.12, .84, -.28], '#9fd0dc').quad([-.06, 1.04, .22], [.12, .84, .28], [.12, .84, -.28], [-.06, 1.04, -.22], '#5f8fa8');
    disc(k, .13, 2.18, .48, 0, DARK); for (const x of [1.28, -1.2]) both((s) => { k.geo(new THREE.CylinderGeometry(.035, .035, .62, 5), xf(x - .1, .5, s * .56, 0, 1, 1, 1, Math.PI / 2 + s * .12), CHROME); k.geo(new THREE.CylinderGeometry(.035, .035, .62, 5), xf(x + .12, .36, s * .56, 0, 1, 1, 1, Math.PI / 2), CHROME); }); both((s) => { k.cyl(.06, .06, 1.7, 7, -.75, .42, s * .54, CHROME, 0, Math.PI / 2 - .03); for (let i = 0; i < 4; i++) k.cyl(.035, .035, .16, 5, -.2 - i * .17, .44, s * .48, CHROME, s * 1.2); disc(k, .23, -1.35, .62, s * .375, CREAM, 'z', .03, 18); digit(k, n, -1.35, .62, s * .4, s, .24, DARK); }); disc(k, .2, 1.3, .755, 0, CREAM, 'y', .06, 18); k.lit = .9; k.box(.05, .1, .1, -1.92, .54, 0, '#ff3b30'); k.lit = 0; return { r: .41, w: .3, ax: [1.28, -1.2], tz: .86, spoke: 1, rim: c };
  },
  // rush hour
  van(k, c) { hull(k, [[-1.9, .86, .84, .4, 1.9, .12], [1.0, .88, .84, .36, 1.94, .14], [1.5, .88, .8, .36, 1.5, .2], [1.8, .84, .74, .4, 1.0, .2]], (p) => (p[1] > 1.12 ? CREAM : c)); k.box(2.2, .5, .03, -.5, 1.2, .9, GLASS); k.box(2.2, .5, .03, -.5, 1.2, -.9, GLASS); k.quad([1.52, 1.5, .7], [1.8, 1.04, .74], [1.8, 1.04, -.74], [1.52, 1.5, -.7], GLASS); k.box(.06, .6, 1.4, -1.92, 1.1, 0, GLASS); k.box(1.8, .3, 1.1, -.6, 1.96, 0, '#a8744a'); lamps(k, 1.84, .74, .6, .15); lamps(k, -1.93, .8, .72, .16, true); k.box(.12, .14, 1.7, 1.84, .36, 0, CHROME); k.box(.12, .14, 1.7, -1.94, .36, 0, CHROME); arches(k, [1.1, -1.1], .36, .9); return { r: .37, w: .26, ax: [1.1, -1.1], tz: .78 }; },
  tractor(k, c) { hull(k, [[-.3, .34, .34, .7, 1.3, .08], [1.5, .3, .28, .7, 1.2, .1]], c); k.box(1.1, .3, 1, -.7, .7, 0, DARK); k.box(1.2, 1.1, 1.2, -.75, 1.1, 0, GLASS); k.box(1.4, .12, 1.4, -.75, 2.2, 0, c); for (const x of [-1.33, -.17]) both((s) => k.box(.09, 1.1, .09, x, 1.1, s * .58, c)); k.cyl(.06, .06, .9, 6, .8, 1.2, .2, DARK); both((s) => k.box(1.3, .08, .4, -.8, 1.56, s * .78, c)); k.lit = 1; k.ball(.14, -.75, 2.4, 0, '#ffb52e', 1, 1); k.lit = 0; lamps(k, 1.52, 1, .2, .1); lamps(k, -1.4, .95, .5, .12, true); k.box(1.9, .5, 1.9, -2.9, .7, 0, '#a8744a'); for (let i = 0; i < 6; i++) k.ball(.5, -3.4 + (i % 3) * .5, 1.3, (i % 2 - .5) * .9, '#ffd77a', .7, 1); return { r: .5, w: .34, ax: [1.1, -.8], tz: .8, rr: .8, extra: -2.9 }; },
  bus(k, c) { hull(k, [[-3.1, .98, .92, .45, 2.3, .22], [-2.8, 1.02, .96, .4, 2.44, .24], [2.4, 1.02, .96, .4, 2.44, .24], [2.95, .98, .9, .42, 2.2, .3]], (p) => (p[1] > 1.42 ? CREAM : c)); for (let i = 0; i < 6; i++) both((s) => k.box(.72, .62, .03, -2.35 + i * .86, 1.42, s * 1.03, GLASS)); k.box(.04, .8, 1.6, 2.98, 1.3, 0, GLASS, 0, 0, .06); k.box(.04, .6, 1.4, -3.12, 1.4, 0, GLASS); for (let i = 0; i < 4; i++) k.box(.8, .32, .6, -2 + i * 1.1, 2.46, (i % 2 - .5) * .7, ['#ee5a44', '#ffc234', '#3f5fb8', '#a8744a'][i]); k.box(.12, .16, 1.9, 3, .4, 0, CHROME); lamps(k, 2.98, .84, .7, .17); lamps(k, -3.12, .9, .82, .18, true); arches(k, [1.9, -1.8], .42, 1.04); return { r: .43, w: .3, ax: [1.9, -1.8], tz: .9 }; },
  milk(k, c) { hull(k, [[.5, .84, .8, .45, 1.8, .12], [1.2, .84, .78, .45, 1.8, .14], [1.6, .82, .74, .45, 1.1, .2], [1.8, .76, .66, .5, .9, .14]], c); k.quad([1.24, 1.72, .68], [1.62, 1.14, .7], [1.62, 1.14, -.7], [1.24, 1.72, -.68], GLASS); both((s) => k.box(.55, .5, .03, .92, 1.15, s * .845, GLASS)); k.box(2.6, .16, 1.75, -.85, .62, 0, DARK); k.geo(new THREE.CylinderGeometry(.72, .72, 2.4, 16), xf(-.85, 1.42, 0, 0, 1, 1, 1, 0, Math.PI / 2), (x, y) => (Math.abs(y) < .2 ? c : CREAM)); for (const x of [-1.7, 0]) k.geo(new THREE.CylinderGeometry(.75, .75, .1, 16), xf(x, 1.42, 0, 0, 1, 1, 1, 0, Math.PI / 2), CHROME); lamps(k, 1.8, .72, .54, .14); lamps(k, -2.16, .7, .7, .15, true); k.box(.12, .14, 1.6, 1.84, .44, 0, CHROME); arches(k, [1.1, -1.3], .38, .86); return { r: .39, w: .28, ax: [1.1, -1.3], tz: .77 }; },
};
BUILD.gilt = (k, c, n) => BUILD.pip(k, '#f5bd3a', n);

let shared; // lacquer: a stepped reflection of the sky, and a light rim
const paintMat = () => (shared ||= mat({ key: 'car', vpars: 'attribute float lit; varying float vLit;', vmain: 'vLit = lit;', pars: 'varying float vLit; uniform float uHemi;', body: `
  vec3 nn = normalize(cross(dFdx(vW), dFdy(vW))); vec3 vd = normalize(vRel); vec3 wn = normalize((vec4(vNormal, 0.) * viewMatrix).xyz); vec3 rf = reflect(vd, wn);
  float sk = aa(rf.y - .32)*.5 + aa(rf.y-.62)*.5; float fr = pow(1. - max(dot(-vd, wn), 0.), 3.);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), .13*sk*(1.-vLit)); glow = diffuseColor.rgb*.13 + diffuseColor.rgb*vLit*(.35+uGlow*.8) + hazeAt(rf)*fr*.22 + vec3(1.,.96,.86)*aa(dot(rf, normalize(uSun)) - .955)*.55;`.replace('vec3 nn = normalize(cross(dFdx(vW), dFdy(vW))); ', '') }));

export function carModel(id, paint, num = 7) {
  const k = new Kit(), o = BUILD[id](k, paint, num), g = new THREE.Group(), body = new THREE.Mesh(k.build(), paintMat()); body.castShadow = true; body.receiveShadow = true;
  const S = 1.16, tilt = new THREE.Group(); tilt.add(body); g.add(tilt); g.scale.setScalar(S); const wheels = [];
  const fr = wheel(o.r, o.w, o), rr = o.rr ? wheel(o.rr, o.w * 1.4, o) : fr;
  o.ax.concat(o.extra ? [o.extra] : []).forEach((x, i) => { for (const s of [-1, 1]) { const h = new THREE.Group(), r = i === 1 && o.rr ? o.rr : o.r, m = new THREE.Mesh(i === 1 ? rr : fr, paintMat()); m.castShadow = true; h.position.set(x, r, s * o.tz); h.add(m); g.add(h); wheels.push({ h, m, front: i === 0, r }); } });
  return { g, tilt, wheels, roll: 0, pitch: 0, lift: 0, o, dispose() { body.geometry.dispose(); fr.dispose(); rr.dispose(); } };
}
// Put a model where its car is: body leans in corners, dives under braking, squats on boost.
export function poseCar(m, c, dt, slope) {
  m.g.position.set(c.x, c.y, c.z); m.g.rotation.set(0, -c.psi, Math.atan(slope) * (c.air ? .3 : 1), 'YZX');
  const e = 1 - Math.exp(-dt * 9), lat = c.w * c.v; m.roll += (Math.max(-.11, Math.min(.11, lat * .0032)) - m.roll) * e; m.pitch += (Math.max(-.07, Math.min(.06, c.a * .0021)) - m.pitch) * e; m.lift += ((c.air ? .16 : 0) - m.lift) * e;
  m.tilt.rotation.set(m.roll, 0, m.pitch); m.tilt.position.y = m.lift + (c.offroad ? Math.sin(c.s * 2.3) * .035 : 0);
  for (const w of m.wheels) { w.m.rotation.z -= c.v * dt / (w.r * 1.16); if (w.front) w.h.rotation.y = -c.st * .38; w.h.position.y = w.r - (c.air ? .07 : 0); }
}
