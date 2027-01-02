// What a partner can wear.
import { standMat } from './look.js'; import { THREE } from './look.js'; import { Geo } from './geo.js'; import { TAU, sin, cos, PI } from './util.js';
let mat; const made = {};
const MAKE = {
  ribbon: (g) => { for (const s of [-1, 1]) g.in(s * .055, .02, 0, 0, [1, .8, .5], 0, s * .25, (q) => q.blob([.055, .045, .04], '#e0433c', { d: 2, n: .1 })); g.in(0, .02, .01, 0, 1, 0, 0, (q) => q.blob([.022, .024, .024], '#b32c2c', { d: 1, n: 0 })); },
  cap: (g) => { g.in(0, .0, -.005, 0, [1, .55, 1.06], 0, 0, (q) => q.blob([.13, .11, .13], '#6b7f8f', { d: 2, n: .06 })); g.in(0, .0, .11, 0, [1, .3, .8], .2, 0, (q) => q.blob([.09, .04, .06], '#55677a', { d: 1, n: 0 })); },
  flower: (g) => { for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; g.in(sin(a) * .105, .0, cos(a) * .105, a, 1, .5, 0, (q) => { for (let k = 0; k < 6; k++) { const b = k / 6 * TAU; q.in(cos(b) * .019, sin(b) * .019, .01, 0, 1, 0, 0, (w) => w.blob([.014, .014, .006], i % 3 ? '#ffffff' : '#ffc4d4', { d: 1, n: 0 })); } q.in(0, 0, .014, 0, 1, 0, 0, (w) => w.blob([.012, .012, .009], '#ffc83d', { d: 1, n: 0 })); }); } },
  tophat: (g) => { g.in(0, -.01, 0, .2, 1, -.1, .12, (q) => { q.cyl(.115, .115, .012, '#2d2635', { s: 20 }); q.in(0, .01, 0, 0, 1, 0, 0, (w) => w.cyl(.07, .08, .12, '#2d2635', { s: 20 })); q.in(0, .014, 0, 0, 1, 0, 0, (w) => w.cyl(.0725, .0745, .026, '#c8433c', { s: 20, cap: false })); }); },
  crown: (g) => { g.cyl(.08, .09, .035, '#e6ac33', { s: 18, cap: false }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.in(sin(a) * .086, .03, cos(a) * .086, a, 1, 0, 0, (q) => { q.cone(.018, .05, '#f2c14e', { s: 6 }); q.in(0, .055, 0, 0, 1, 0, 0, (w) => w.blob(.011, i % 2 ? '#e0433c' : '#4f9fe0', { d: 1, n: 0 })); }); } },
  scarf: (g) => { for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; g.in(sin(a) * .115, 0, cos(a) * .115, a, 1, 0, 0, (q) => q.blob([.034, .03, .03], i % 2 ? '#d8553f' : '#f2dfb8', { d: 1, n: 0 })); } g.in(.05, -.06, .12, .2, [1, 1, .5], 0, .15, (q) => q.blob([.03, .07, .03], '#d8553f', { d: 1, n: 0 })); },
  bow: (g) => { for (const s of [-1, 1]) g.in(s * .034, 0, 0, 0, [1, .8, .5], 0, s * .1, (q) => q.blob([.034, .032, .03], '#3f78c0', { d: 1, n: 0 })); g.blob([.014, .016, .018], '#2b588f', { d: 1, n: 0 }); },
  glasses: (g) => { for (const s of [-1, 1]) for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; g.in(s * .062 + cos(a) * .046, sin(a) * .046, 0, 0, 1, 0, 0, (q) => q.blob(.0075, '#3a2c34', { d: 1, n: 0 })); } g.in(0, .01, .004, 0, [1.4, .6, .6], 0, 0, (q) => q.blob(.012, '#3a2c34', { d: 1, n: 0 })); },
};
export function hat(k, d) { mat ||= standMat({ rough: .1 }); const geo = made[k] ||= (() => { const g = new Geo(); MAKE[k](g); return g.geometry(); })(), m = new THREE.Mesh(geo, mat);
  if (d.model) {
    const h = d.head || [0, .78, 0], s = .82;
    if (k === 'scarf' || k === 'bow') m.position.set(0, Math.max(.25, h[1] - .28), k === 'bow' ? h[2] * .55 : 0);
    else if (k === 'glasses') m.position.set(0, h[1], h[2] + .1);
    else m.position.set(k === 'ribbon' ? -.04 : 0, h[1] + .04, h[2] || 0);
    m.scale.setScalar(s); if (k !== 'glasses') m.rotation.x = .05;
    return m;
  }
  const b = d.bones.find((q) => q.n === 'head') || d.bones[0], top = d.face?.top; m.castShadow = true;
  // where the top, the neck and the eyes are, in the head's own space
  let hi = 0, zf = 0, wide = 0, ey = 0, en = 0; const P = d.pos, S = d.si, W = d.sw, hb = d.bones.indexOf(b); for (let i = 0; i < P.length / 3; i++) { if (S[i * 4] !== hb || W[i * 4] < 200) continue; const x = P[i * 3] - b.at[0], y = P[i * 3 + 1] - b.at[1], z = P[i * 3 + 2] - b.at[2]; if (Math.abs(x) < .05 && y > hi) hi = y; if (y > 0 && y < .2) { wide = Math.max(wide, Math.abs(x)); } if (Math.abs(x) < .09 && z > zf) zf = z; } if (d.face) for (let i = 0; i < d.face.pos.length / 3; i++) { if (d.face.uv[i * 4 + 1] < 2) { ey += d.face.pos[i * 3 + 1] - b.at[1]; en++; } } const eye = en ? ey / en : hi * .4, s = Math.max(.7, Math.min(2.2, (wide || .12) / .13));
  if (k === 'scarf' || k === 'bow') m.position.set(0, Math.min(-.02, eye - .17 * s), k === 'bow' ? zf * .72 : .0); else if (k === 'glasses') m.position.set(0, eye, zf * 1.0 + .01); else m.position.set(k === 'ribbon' ? -.05 * s : 0, hi - .015, -.01); if (k === 'glasses') m.scale.set(s, s, 1); else m.scale.setScalar(k === 'bow' || k === 'ribbon' ? s : s * .9); return m; }
