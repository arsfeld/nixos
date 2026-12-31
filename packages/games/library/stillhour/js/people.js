// People: how they are built and how they move. Everyone shares one skeleton.
import { Geo, shade, hex, rng } from './geo.js';
import { Rig, keys, mix, ease, out, inn } from './rig.js';

const S = Math.sin, C = Math.cos;
const BONES = [['hip', null, 0, .8, 0], ['chest', 'hip', 0, .1, 0], ['head', 'chest', 0, .5, 0], ['armL', 'chest', .27, .4, 0], ['handL', 'armL', 0, -.28, 0], ['armR', 'chest', -.27, .4, 0], ['handR', 'armR', 0, -.28, 0], ['legL', 'hip', .12, 0, 0], ['footL', 'legL', 0, -.38, 0], ['legR', 'hip', -.12, 0, 0], ['footR', 'legR', 0, -.38, 0], ['held', 'handR', 0, -.27, .02], ['off', 'handL', 0, -.27, .02], ['eyes', 'head', 0, 0, 0],
  ['c0', null, 0, 0, 0], ['c1', null, 0, 0, 0], ['c2', null, 0, 0, 0], ['c3', null, 0, 0, 0], ['h0', null, 0, 0, 0], ['h1', null, 0, 0, 0], ['h2', null, 0, 0, 0]];
const ix = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
const on = (g, b, f) => { g.bone = ix[b]; f(g); };

const HAIR = {
  tousle: (g, c) => { g.ball(.265, c, 0, .29, -.03, 1, .92, 1.02, 1); for (const [x, y, z, rx, rz] of [[0, .5, .1, .5, 0], [.13, .47, .08, .5, -.5], [-.13, .48, .06, .4, .5], [.05, .52, -.08, -.4, -.2], [-.08, .5, -.13, -.7, .3], [.2, .38, -.1, -.5, -1], [-.2, .38, -.1, -.5, 1], [.12, .27, -.24, -1.9, -.4], [-.1, .25, -.25, -1.9, .4], [0, .4, -.24, -1.4, 0]]) g.cone(.1, .24, shade(c, 1.08), x, y - .1, z, 5, rx, 0, rz); for (const [x, r] of [[-.13, .35], [0, -.1], [.12, -.4]]) g.cone(.085, .2, c, x, .3, .2, 4, 2.7, 0, r); for (const s of [-1, 1]) g.cbox(.07, .2, .14, c, s * .235, .2, .06); },
  braid: (g, c) => { g.ball(.268, c, 0, .29, -.035, 1, .95, 1.02, 1); g.cbox(.36, .1, .1, c, .02, .4, .19, 0, .3, -.14); g.cbox(.1, .22, .12, c, .22, .22, .12, 0, 0, -.1); g.cbox(.08, .26, .12, c, -.23, .2, .1); },
  long: (g, c) => { g.ball(.272, c, 0, .29, -.03, 1, .95, 1.02, 1); g.cbox(.42, .42, .2, c, 0, .08, -.16); g.cbox(.17, .12, .1, c, .11, .4, .19, 0, .35, -.35); g.cbox(.17, .12, .1, c, -.11, .4, .19, 0, .35, .35); for (const s of [-1, 1]) g.cbox(.08, .44, .13, c, s * .225, .12, .07, 0, 0, s * .04); },
  bun: (g, c) => { g.ball(.265, c, 0, .29, -.03, 1, .92, 1, 1); g.ball(.13, shade(c, 1.1), 0, .52, -.12, 1, 1, 1, 1); g.cbox(.3, .08, .08, c, 0, .42, .19, 0, .3); for (const s of [-1, 1]) g.cbox(.06, .18, .12, c, s * .235, .24, .06); },
  short: (g, c) => { g.ball(.262, c, 0, .3, -.04, 1, .9, 1, 1); g.cbox(.34, .09, .1, c, 0, .42, .17, 0, .3); for (const s of [-1, 1]) g.cbox(.05, .13, .13, c, s * .235, .26, .04); },
  bald: (g, c) => { for (const s of [-1, 1]) g.cbox(.07, .13, .2, c, s * .22, .2, -.05); g.cbox(.36, .14, .08, c, 0, .18, -.21); },
  bob: (g, c) => { g.ball(.275, c, 0, .29, -.03, 1.02, .92, 1.02, 1); g.cbox(.46, .22, .3, c, 0, .15, -.09); g.cbox(.38, .1, .09, c, 0, .39, .2, 0, .25); for (const s of [-1, 1]) g.cbox(.07, .3, .16, c, s * .235, .17, .08); },
  hood: (g, c) => { g.ball(.31, c, 0, .27, -.05, 1, 1, 1.02, 1); g.cone(.17, .3, c, 0, .38, -.22, 6, -1.2); g.torus(.24, .055, shade(c, 1.15), 0, .24, .14, 0, 0, 0, 10); },
  helm: (g, c) => { g.ball(.285, c, 0, .28, -.01, 1, 1, 1.04, 1); g.cbox(.1, .18, .62, shade(c, 1.2), 0, .5, -.03); g.cbox(.4, .07, .1, 0x14141f, 0, .27, .24); },
  crown: (g, c) => { HAIR.long(g, c); for (let i = 0; i < 9; i++) { const a = i * .698; g.cbox(.05, .2 + (i % 2) * .09, .04, 0xd9dfee, S(a) * .26, .5, C(a) * .26, a); } g.torus(.26, .03, 0xd9dfee, 0, .42, 0, Math.PI / 2); },
};
const HELD = {
  tongue: (g) => { // the bell's iron tongue, ground to an edge
    g.cyl(.035, .035, .34, 0x5a3a2c, 0, -.12, 0, 6, Math.PI / 2); g.cbox(.24, .07, .09, 0xc48a45, 0, 0, .2); g.cbox(.05, .13, .95, 0xaab4c8, 0, 0, .68); g.cbox(.055, .05, .95, 0xe8eef8, 0, .055, .68); g.with([undefined, .5], () => g.cbox(.06, .03, .7, 0xffd98a, 0, 0, .62)); g.ball(.13, 0x8d97ab, 0, 0, 1.2, 1, 1, 1.2, 1); },
  bow: (g) => { g.torus(.62, .035, 0x6d4668, 0, 0, -.28, 0, Math.PI / 2, .9, 14, 1.35 * 1, 5); g.torus(.62, .035, 0x6d4668, 0, 0, -.28, 0, Math.PI / 2, -.45 + -1, 14, 1.35, 5); },
  staff: (g) => { g.cyl(.03, .035, 1.55, 0x5b6a94, 0, -.7, 0, 6, .25); g.torus(.16, .025, 0xdfe6f6, 0, .92, .24, .25, 0, 0, 12); g.with([undefined, 1.3], () => g.ball(.08, 0x9fe0ff, 0, .92, .24)); },
  hammer: (g) => { g.cyl(.035, .035, 1, 0x6a4a34, 0, -.5, .1, 6, Math.PI / 2); g.cbox(.3, .3, .42, 0x8a8f9e, 0, 0, .55, 0, 0, 0); },
  sword: (g) => { g.cbox(.05, .05, .2, 0x3a2a2a, 0, 0, 0); g.cbox(.26, .06, .06, 0x8b93a8, 0, 0, .12); g.cbox(.04, .1, .85, 0xc4cee0, 0, 0, .56); },
  spear: (g) => { g.cyl(.028, .028, 2, 0x4a4a5e, 0, 0, -.7, 6, Math.PI / 2); g.cone(.08, .34, 0xcfe0f2, 0, 0, 1.3, 4, Math.PI / 2); },
  scythe: (g) => { g.cyl(.03, .03, 1.9, 0x34384e, 0, 0, -.6, 6, Math.PI / 2); g.slab([[0, 0], [.9, -.3], [1.05, -.62], [.7, -.25], [0, -.16]], .04, 0xdfe8fa, 0, 0, 1.25, 0, Math.PI / 2 * 0, 0); },
  broom: (g) => { g.cyl(.025, .025, 1.3, 0x9a7550, 0, -.6, .05, 5); g.cone(.16, .4, 0xd9b45a, 0, -.95, .05, 6); },
  lute: (g) => { g.ball(.2, 0xb0703c, 0, 0, .1, .8, 1.2, .5, 1); g.cbox(.06, .6, .05, 0x6d4228, 0, .4, .1); },
  basket: (g) => { g.cyl(.2, .15, .2, 0xb98a50, 0, -.25, .05, 8); for (let i = 0; i < 4; i++) g.ball(.07, [0xd9483b, 0xf0a83c][i % 2], C(i * 1.57) * .08, -.03, .05 + S(i * 1.57) * .08, 1, 1, 1, 0); },
};
// o: skin hair hairCol top trim legs boots coat scarf cloak apron belt held robe size
export function person(o = {}) {
  const g = new Geo(3), skin = o.skin ?? 0xeabf98, top = o.top ?? 0x4c7fa0, trim = o.trim ?? shade(top, 1.3), legs = o.legs ?? 0x5a4a44, boots = o.boots ?? 0x4a3226, sl = o.sleeve ?? top, b = o.broad ?? 1, hc = o.hairCol ?? 0x5b3a26, old = o.old;
  g.fx = [0, 0, 1, 0];
  on(g, 'hip', () => { g.cbox(.37 * b, .18, .25, o.robe ? top : legs, 0, .02, 0); g.cbox(.39 * b, .08, .27, o.belt ?? 0x6b4630, 0, .1, 0); g.cbox(.09, .09, .05, 0xe0b04c, 0, .1, .14); if (o.robe) { g.taper(.56 * b, .62, .46, [.68, .62], top, 0, -.62, 0); g.box(.58 * b, .06, .48, trim, 0, -.62, 0); } else if (o.coat) { g.taper(.5 * b, .42, .36, [.78, .75], o.coat, 0, -.36, -.02); g.box(.2, .43, .08, legs, 0, -.36, .15); g.box(.51 * b, .05, .37, trim, 0, -.36, -.02); } else if (o.skirt) g.taper(.52, .36, .42, [.72, .64], o.skirt, 0, -.28, 0); else g.taper(.42 * b, .16, .3, .92, top, 0, -.1, 0); });
  on(g, 'chest', () => { g.taper(.37 * b, .44, .24, [1.18, 1.05], top, 0, 0, 0); if (o.vest) { g.taper(.39 * b, .4, .265, [1.17, 1.04], o.vest, 0, .03, 0); g.cbox(.13, .4, .275, top, 0, .24, .003); } if (o.coat) { g.taper(.4 * b, .42, .27, [1.17, 1.04], o.coat, 0, .02, 0); g.cbox(.12, .4, .28, top, 0, .24, .003); g.cbox(.03, .4, .29, trim, .08, .24, .002); g.cbox(.03, .4, .29, trim, -.08, .24, .002); } if (o.apron) { g.cbox(.28, .3, .27, o.apron, 0, .2, .005); } g.cyl(.075, .085, .12, skin, 0, .4, 0, 7); if (o.scarf) { g.cyl(.17, .2, .13, o.scarf, 0, .37, .01, 9); g.cyl(.15, .17, .07, shade(o.scarf, 1.18), 0, .47, .01, 9); } else if (o.collar) g.cyl(.14, .19, .1, o.collar, 0, .38, 0, 8); if (o.strap) g.cbox(.07, .62, .29, o.strap, 0, .22, 0, 0, 0, .75); if (o.plate) { g.taper(.42 * b, .32, .3, [1.15, 1], o.plate, 0, .12, 0); g.cbox(.05, .3, .31, shade(o.plate, 1.3), 0, .28, .003); } if (o.pack) { g.box(.34, .36, .18, o.pack, 0, .04, -.22); g.cyl(.08, .08, .42, shade(o.pack, 1.2), -.21, .44, -.22, 7, 0, 0, -1.57); } if (o.quiver) { g.cyl(.08, .06, .5, 0x6b4630, -.06, .05, -.2, 7, 0, 0, .4); for (let i = 0; i < 3; i++) g.cbox(.03, .16, .03, 0xf0e6d0, -.2 + i * .04, .56, -.2, 0, 0, .4); } });
  on(g, 'head', () => { g.cbox(.37, .37, .35, skin, 0, .22, .015); g.cbox(.29, .1, .27, skin, 0, .05, .04); g.cbox(.05, .06, .04, shade(skin, .92), 0, .16, .2); if (old) g.cbox(.3, .16, .1, o.beard ?? 0xd8d2c8, 0, .02, .17); if (o.beard && !old) { g.cbox(.32, .15, .2, o.beard, 0, .02, .12); } if (o.stache) g.cbox(.2, .05, .06, o.stache, 0, .1, .21); if (o.brow !== 0) for (const s of [-1, 1]) g.cbox(.085, .025, .02, shade(hc, .8), s * .09, .305, .2, 0, 0, s * .1); (HAIR[o.hair ?? 'short'] || HAIR.short)(g, hc); if (o.band) g.cyl(.272, .272, .065, o.band, 0, .34, -.01, 12); if (o.hat) { g.cyl(.42, .42, .05, o.hat, 0, .42, 0, 12); g.cyl(.25, .22, .24, o.hat, 0, .45, 0, 10); g.cyl(.255, .25, .06, shade(o.hat, .7), 0, .47, 0, 10); } if (o.ears) for (const s of [-1, 1]) g.cone(.07, .26, skin, s * .22, .15, 0, 4, -.5, 0, -s * 1.1); if (o.mark) g.with([undefined, .8], () => g.cbox(.05, .05, .02, o.mark, 0, .36, .2)); if (o.flower) g.ball(.07, o.flower, .22, .36, .1, 1, 1, 1, 0); });
  on(g, 'eyes', () => { for (const s of [-1, 1]) { if (o.eyeWhite !== 0) g.with([undefined, undefined, .4], () => g.cbox(.075, .1, .02, 0xfdf6ee, s * .09, .215, .186)); g.with([undefined, o.eyeGlow || 0, .4], () => g.cbox(.05, .105, .03, o.eyes ?? 0x2a2433, s * .083, .21, .186)); } });
  for (const [s, L] of [[1, 'L'], [-1, 'R']]) {
    on(g, 'arm' + L, () => { g.cbox(.13, .3, .14, sl, 0, -.13, 0); g.cbox(.17, .12, .18, o.pad ?? sl, s * .01, .02, 0); });
    on(g, 'hand' + L, () => { g.cbox(.115, .2, .12, o.bare ? skin : o.cuff ?? sl, 0, -.08, 0); g.cbox(.13, .06, .14, trim, 0, -.16, 0); g.cbox(.1, .11, .11, o.glove ?? skin, 0, -.24, 0); });
    on(g, 'leg' + L, () => g.cbox(.165, .38, .18, legs, 0, -.18, 0));
    on(g, 'foot' + L, () => { g.cbox(.15, .2, .16, legs, 0, -.08, 0); g.cbox(.165, .22, .175, boots, 0, -.26, 0); g.cbox(.155, .1, .28, shade(boots, .9), 0, -.36, .05); });
  }
  if (o.held && HELD[o.held]) on(g, o.held === 'bow' ? 'off' : 'held', () => HELD[o.held](g));
  const chains = [];
  const cloth = o.cloak || o.scarf;
  if (cloth) { const w = o.cloak ? .46 : .15, n = 4, L = o.cloak ? (o.cloakLen ?? .27) : .24; for (let i = 0; i < n; i++) on(g, 'c' + i, () => { if (o.cloak) { g.cbox(w + i * .06 + .06, L * 1.12, .05, i === n - 1 ? shade(cloth, .82) : shade(cloth, 1 + (i % 2) * .05), 0, -L / 2, 0); if (i === n - 1) g.cbox(w + i * .06 + .08, .05, .06, trim, 0, -L + .04, 0); } else { g.cbox(w + i * .02, L * 1.1, .045, shade(cloth, 1 + (i % 2) * .1), 0, -L / 2, 0); if (i === n - 1) g.cbox(w + .08, .05, .05, shade(cloth, 1.5), 0, -L, 0); } }); chains.push({ bones: ['c0', 'c1', 'c2', 'c3'], from: 'chest', at: [0, .42, -.15], len: L, back: o.cloak ? .9 : 3.4, grav: o.cloak ? 9 : 5, drag: o.cloak ? 6 : 3.4, front: -.05 }); }
  if (o.hair === 'braid' || o.hair === 'long' || o.hair === 'crown' || o.tail) { const L = o.hair === 'braid' ? .2 : .17, w = o.hair === 'braid' ? .11 : .34; for (let i = 0; i < 3; i++) on(g, 'h' + i, () => { if (w < .2) { g.ball(.085 - i * .012, i % 2 ? shade(hc, 1.12) : hc, 0, -L / 2, 0, 1, 1.25, 1, 1); if (i === 2) g.cbox(.09, .04, .09, o.tie ?? 0xe0b04c, 0, -L + .05, 0); } else g.cbox(w - i * .06, L * 1.15, .1 - i * .02, shade(hc, 1 - i * .05), 0, -L / 2, 0); }); chains.push({ bones: ['h0', 'h1', 'h2'], from: 'head', at: [0, w < .2 ? .12 : -.02, -.23], len: L, back: 1.2, drag: 5, front: -.12 }); }
  const r = new Rig(BONES, g.build(true), { chains }); r.scale = o.size ?? 1; r.kind = 'person'; r.stoop = o.stoop || 0; return r;
}

// Movement. Each is (time, rig, speed) => pose; those with a length end by themselves.
const stand = { armL: [.05, 0, .12], handL: [-.18], armR: [.05, 0, -.12], handR: [-.18] };
const ready = { hip: [0, .5, 0, 0, -.09, 0], chest: [.12, -.2, 0], head: [-.06, -.3, 0], legL: [-.55, 0, .12], footL: [.55], legR: [.35, 0, -.14], footR: [.45], armL: [-.35, 0, .3], handL: [-1], armR: [-.2, 0, -.45], handR: [-.95], held: [-.5, 0, 0] };
const P = {
  wind: { hip: [0, -.5, 0, 0, -.12, -.1], chest: [-.1, -.75, 0], head: [0, .9, 0], armR: [-2.5, 0, -.7], handR: [-1.1], armL: [-.9, 0, .4], handL: [-.7], legL: [-.5, 0, .1], footL: [.6], legR: [.45, 0, -.1], footR: [.35], held: [-.6] },
  cut: { hip: [0, .75, 0, 0, -.2, .2], chest: [.4, .8, 0], head: [-.2, -.9, 0], armR: [-.75, 0, .55], handR: [-.15], armL: [.6, 0, .5], handL: [-.6], legL: [-1, 0, .05], footL: [.75], legR: [.75, 0, -.05], footR: [.3], held: [.4] },
  up: { hip: [-.1, 0, 0, 0, .05, 0], chest: [-.3, 0, 0], head: [.15], armR: [-3, 0, -.1], handR: [-.5], armL: [-2.8, 0, .1], handL: [-.6], legL: [-.7], footL: [1.1], legR: [.2], footR: [.6], held: [-.9] },
  slam: { hip: [.25, 0, 0, 0, -.32, .1], chest: [.65, 0, 0], head: [-.5], armR: [-1, 0, .25], handR: [-.1], armL: [-1, 0, -.25], handL: [-.1], legL: [-1.2, 0, .15], footL: [1.3], legR: [.4, 0, -.15], footR: [1], held: [.35] },
  draw: { hip: [0, 1.1, 0, 0, -.06, 0], chest: [0, .35, 0], head: [0, -1.45, 0], armL: [-1.55, 1.2, .15], handL: [0], armR: [-1.45, -1.05, -.35], handR: [-2.2], legL: [-.4, 0, .2], footL: [.35], legR: [.35, 0, -.2], footR: [.2], off: [1.5, 0, 0] },
  loose: { hip: [0, 1.1, 0, 0, -.06, 0], chest: [-.05, .4, 0], head: [0, -1.5, 0], armL: [-1.6, 1.2, .15], handL: [0], armR: [-1.1, -1.7, -.7], handR: [-1.2], legL: [-.4, 0, .2], footL: [.35], legR: [.35, 0, -.2], footR: [.2], off: [1.5, 0, 0] },
  gather: { hip: [0, 0, 0, 0, -.12, 0], chest: [.25], head: [.25], armL: [-1, 0, -.35], handL: [-1.25], armR: [-1, 0, .35], handR: [-1.25], legL: [-.35, 0, .12], footL: [.6], legR: [-.1, 0, -.12], footR: [.4] },
  cast: { hip: [0, 0, 0, 0, .02, 0], chest: [-.22], head: [-.25], armL: [-2.5, 0, .55], handL: [-.25], armR: [-2.5, 0, -.55], handR: [-.25], legL: [-.15, 0, .16], footL: [.15], legR: [.15, 0, -.16], footR: [.1], held: [.9] },
  point: { hip: [0, .3, 0], chest: [.1, .25, 0], head: [0, -.4, 0], armR: [-1.65, 0, -.05], handR: [-.05], armL: [.3, 0, .3], handL: [-.5], legL: [-.4, 0, .1], footL: [.3], legR: [.3, 0, -.1], held: [1.2] },
  hurt: { hip: [-.2, 0, 0, 0, -.08, -.12], chest: [-.3, .25, 0], head: [-.35, .2, .15], armL: [.4, 0, .8], handL: [-.7], armR: [.4, 0, -.8], handR: [-.7], legL: [-.5], footL: [.5], legR: [.1], footR: [.5] },
  down: { hip: [-1.45, 0, 0, 0, -.63, 0], chest: [-.05], head: [-.1, .4, 0], armL: [.1, 0, 1.3], handL: [-.3], armR: [.2, 0, -1.1], handR: [-.4], legL: [.05, 0, .25], footL: [.1], legR: [-.35, 0, -.1], footR: [.8] },
  kneel: { hip: [.1, 0, 0, 0, -.4, 0], chest: [.25], head: [.3], legL: [-1.5, 0, .1], footL: [1.55], legR: [.25, 0, -.05], footR: [1.5], armL: [-.7, 0, .1], handL: [-.8], armR: [-.3, 0, -.15], handR: [-.5], held: [-.4] },
  shock: { hip: [-.08, 0, 0, 0, .05, -.05], chest: [-.18], head: [-.1], armL: [-.7, 0, .9], handL: [-1.4], armR: [-.7, 0, -.9], handR: [-1.4], legL: [-.15, 0, .2], legR: [.05, 0, -.2] },
  sit: { hip: [0, 0, 0, 0, -.33, 0], chest: [.06], legL: [-1.45, 0, .08], footL: [1.4], legR: [-1.45, 0, -.08], footR: [1.4], armL: [-.55, 0, .1], handL: [-.7], armR: [-.55, 0, -.1], handR: [-.7] },
  fly: { hip: [.5, 0, 0, 0, .1, 0], chest: [.1], head: [-.5], armL: [.5, 0, .5], handL: [-.3], armR: [-2.6, 0, -.3], handR: [-.4], legL: [.5], footL: [.9], legR: [-.6], footR: [1.3], held: [-.6] },
  hail: { chest: [-.15], head: [-.15], armR: [-2.95, 0, -.15], handR: [-.1], armL: [.05, 0, .3], handL: [-.9], legL: [-.05, 0, .12], legR: [.05, 0, -.12], held: [.3] },
};
const run = (t, r, v = 1) => { const p = t * 11.5, s = S(p), c = C(p), b = Math.abs(S(p)); return { hip: [.16, s * .14, 0, 0, b * .09 - .05, 0], chest: [.1, -s * .3, 0], head: [-.16, s * .15, 0], legL: [-s * .95 - .15, 0, 0], footL: [Math.max(0, .5 + C(p) * .95)], legR: [s * .95 - .15, 0, 0], footR: [Math.max(0, .5 - C(p) * .95)], armL: [s * .95 + .1, 0, .16], handL: [-1.35], armR: [-s * .95 + .1, 0, -.16], handR: [-1.35], held: [-.4] }; };
const walk = (t, r) => { const p = t * 7.6, s = S(p), b = Math.abs(C(p)); return { hip: [.03, s * .08, 0, 0, b * .035 - .02, 0], chest: [.03 + (r.stoop || 0), -s * .14, 0], head: [-.02 - (r.stoop || 0), s * .07, 0], legL: [-s * .55, 0, 0], footL: [Math.max(0, .2 + C(p) * .6)], legR: [s * .55, 0, 0], footR: [Math.max(0, .2 - C(p) * .6)], armL: [s * .5, 0, .1], handL: [-.35], armR: [-s * .5, 0, -.1], handR: [-.35] }; };
const breathe = (p, t, k = 1) => mix(p, { ...p, chest: [(p.chest?.[0] || 0) + .04 * k, p.chest?.[1] || 0, p.chest?.[2] || 0, 0, .012 * k, 0], armL: p.armL && [p.armL[0], p.armL[1], (p.armL[2] || 0) + .05 * k], armR: p.armR && [p.armR[0], p.armR[1], (p.armR[2] || 0) - .05 * k] }, .5 + .5 * S(t * 2.1));
export const MOVES = {
  idle: { f: (t, r) => { const p = breathe(stand, t); p.chest[0] += r.stoop || 0; p.head = [-(r.stoop || 0) + S(t * .7) * .03, S(t * .43) * S(t * .31) * .35, 0]; return p; } },
  walk: { f: walk }, run: { f: run }, ready: { f: (t) => { const p = breathe(ready, t * 1.6, 1.4); p.hip[4] += S(t * 3.4) * .015; return p; } },
  slash: { len: .5, rate: 30, f: (t) => keys(t, [[0, ready], [.16, P.wind, out], [.24, P.cut, inn], [.42, P.cut], [.5, ready]]) },
  slash2: { len: .45, rate: 30, f: (t) => keys(t, [[0, P.cut], [.12, { ...P.cut, chest: [.2, 1.1, 0], armR: [-1.1, 0, 1.1], handR: [-1] }], [.2, { ...P.wind, chest: [0, -.9, 0], armR: [-1.5, 0, -1.2], handR: [-.1], held: [.4] }, inn], [.36, { ...P.wind, chest: [0, -.95, 0], armR: [-1.4, 0, -1.3], handR: [-.1], held: [.5] }], [.45, ready]]) },
  smash: { len: .8, rate: 28, f: (t) => keys(t, [[0, ready], [.3, P.up, out], [.4, P.slam, inn], [.65, P.slam], [.8, ready]]) },
  spin: { len: .6, rate: 40, f: (t) => { const a = ease(Math.min(1, t / .5)) * 12.566; return { ...P.cut, hip: [0, a % 6.283 > 3.1416 ? a % 6.283 - 6.283 : a % 6.283, 0, 0, -.12, 0], armR: [-1.5, 0, -1.2], handR: [-.05], armL: [-1.4, 0, 1.2], head: [0, 0, 0], held: [1.45] }; } },
  shoot: { len: .75, rate: 24, f: (t) => keys(t, [[0, ready], [.15, P.draw, out], [.48, P.draw], [.53, P.loose, inn], [.66, P.loose], [.75, ready]]) },
  gather: { f: (t) => breathe(P.gather, t * 3, 1.5), rate: 12 }, cast: { len: .9, rate: 20, f: (t) => keys(t, [[0, P.gather], [.14, P.cast, out], [.75, P.cast], [.9, ready]]) },
  point: { len: .8, rate: 22, f: (t) => keys(t, [[0, P.gather], [.12, P.point, out], [.65, P.point], [.8, ready]]) },
  hurt: { len: .42, rate: 34, f: (t) => keys(t, [[0, P.hurt], [.24, P.hurt], [.42, ready]]) }, down: { f: () => P.down, rate: 10 }, kneel: { f: (t) => breathe(P.kneel, t), rate: 10 },
  weak: { f: (t) => { const p = breathe(P.kneel, t * 2.2, 2); return p; }, rate: 10 },
  leap: { f: () => P.fly, rate: 18 }, dash: { f: (t) => ({ ...run(t * 1.3), chest: [.35, 0, 0], armR: [.7, 0, -.4], handR: [-.3], held: [-.2] }), rate: 22 },
  cheer: { f: (t) => { const p = { ...P.hail }; p.hip = [0, 0, 0, 0, Math.abs(S(t * 5)) * .05 * Math.max(0, 1 - t * .5), 0]; return breathe(p, t * 2); }, rate: 14 },
  shock: { f: () => P.shock, rate: 26 }, sit: { f: (t) => breathe(P.sit, t), rate: 9 }, hail: { f: (t) => breathe(P.hail, t), rate: 14 },
  lie: { f: () => P.down, rate: 9 }, guard: { f: (t) => breathe({ ...ready, armL: [-1.3, 0, -.3], handL: [-1.2], armR: [-1.3, 0, .35], handR: [-1.1], hip: [0, .3, 0, 0, -.16, 0], held: [-1] }, t), rate: 18 },
  talk: { f: (t) => { const p = breathe(stand, t * 1.4); p.head = [S(t * 5.2) * .05, S(t * 1.1) * .12, 0]; p.armR = [-.35 + S(t * 3.1) * .14, 0, -.18]; p.handR = [-1 + S(t * 4.1) * .22]; return p; } },
  nod: { len: .7, rate: 14, f: (t) => ({ ...stand, head: [Math.max(0, S(t * 9)) * .32] }) }, shake: { len: .9, rate: 14, f: (t) => ({ ...stand, head: [.1, S(t * 14) * .4] }) },
  sad: { f: (t) => { const p = breathe(stand, t * .7); p.head = [.42]; p.chest[0] += .14; return p; }, rate: 6 }, arms: { f: (t) => breathe({ ...stand, armL: [-.75, 0, -.35], handL: [-1.5], armR: [-.7, 0, .35], handR: [-1.6] }, t), rate: 9 },
  work: { f: (t) => { const k = (t * 1.1) % 1; return keys(k, [[0, { ...stand, armR: [-2.3, 0, -.1], handR: [-.9], chest: [-.05, -.2, 0], held: [-.7] }], [.18, { ...stand, armR: [-.8, 0, .1], handR: [-.25], chest: [.3, .15, 0], held: [.2] }, inn], [.4, { ...stand, armR: [-.8, 0, .1], handR: [-.25], chest: [.3, .15, 0], held: [.2] }], [1, { ...stand, armR: [-2.3, 0, -.1], handR: [-.9], chest: [-.05, -.2, 0], held: [-.7] }]]); }, rate: 24 },
  play: { f: (t) => ({ ...stand, hip: [0, S(t * 2) * .1, 0, 0, Math.abs(S(t * 4)) * .03, 0], armL: [-1, 0, .5], handL: [-1.4], armR: [-.6, 0, .2], handR: [-1.2 + S(t * 9) * .18], head: [.05, S(t * 2) * .2, S(t * 2) * .1] }) },
  dance: { f: (t) => { const s = S(t * 4); return { hip: [0, s * .5, s * .06, 0, Math.abs(S(t * 4)) * .08, 0], chest: [0, -s * .3, 0], armL: [-1.6 + s * .5, 0, .8], handL: [-.6], armR: [-1.6 - s * .5, 0, -.8], handR: [-.6], legL: [-Math.max(0, s) * .7], footL: [Math.max(0, s) * .9], legR: [-Math.max(0, -s) * .7], footR: [Math.max(0, -s) * .9] }; } },
  sweep: { f: (t) => ({ ...stand, chest: [.15, S(t * 2.4) * .3, 0], armR: [-.8 + S(t * 2.4) * .3, 0, .3], handR: [-.6], armL: [-.7, 0, -.3], handL: [-.8] }) },
  ring: { f: (t) => { const s = S(t * 2.6); return { hip: [0, 0, 0, 0, -.06 - s * .06, 0], chest: [.12 + s * .16], head: [-.4], armL: [-2.6 + s * .5, 0, -.1], handL: [-.4 - s * .4], armR: [-2.4 + s * .5, 0, .1], handR: [-.5 - s * .4], legL: [-.2, 0, .1], footL: [.3], legR: [0, 0, -.1], footR: [.2] }; }, rate: 12 },
};
export const LOOKS = {
  kes: { hair: 'tousle', hairCol: 0xb4532a, skin: 0xf0c49c, top: 0xf0e4c8, vest: 0x2f6f78, legs: 0x4a4152, boots: 0x6b4630, scarf: 0xd8483c, glove: 0x6b4630, trim: 0xd9a84a, held: 'tongue', eyes: 0x2c5a4a },
  maren: { hair: 'braid', hairCol: 0x4a2f63, skin: 0xc98f6a, top: 0x3d5a48, coat: 0x5b4a72, legs: 0x3a3548, boots: 0x3e2c36, cloak: 0x7a3f5e, trim: 0xe39a4c, held: 'bow', quiver: 1, eyes: 0xb5662c, ears: 1, tie: 0xe39a4c },
  ilse: { hair: 'long', hairCol: 0xdfe6f4, skin: 0xf6d8c4, top: 0xf5f1ea, coat: 0x32508c, skirt: 0x24396b, legs: 0x2a2f4a, boots: 0x7d5a44, trim: 0xe7c86a, held: 'staff', eyes: 0x3a6fc0, collar: 0xe7c86a },
};
