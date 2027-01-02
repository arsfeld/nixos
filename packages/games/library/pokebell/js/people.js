// The people of Kanto, sculpted in the same clay as the Pokémon. A look is a short list of choices;
// the townsfolk in cast.js name one, and the player picks theirs in the looking glass at home.
import { Body, lit, dim, blend } from './bodies.js';
import { V } from './sculpt.js';
import { sin, cos, PI, TAU, rng, hash } from './util.js';
const { add, mul, norm } = V;
export const SKIN = ['#ffe0c8', '#f6c9a4', '#dba377', '#b87a4f', '#8a5536', '#5f3a28'];
export const HAIR = ['#3b2620', '#6b4128', '#a8632f', '#e0b15c', '#f3ead8', '#22222e', '#c2503a', '#5a8fb0', '#b56aa6', '#9a9aa6'];
export const STYLES = ['short', 'bob', 'pony', 'curly', 'bun', 'spiky', 'long', 'braids'];
export const TOPS = ['#d8553f', '#3f7fb0', '#e7a83a', '#4f9a63', '#8a63b0', '#f0e6d4', '#37465f', '#e889a0'];
// o: skin hair style top coat legs shoes hat scarf bag skirt beard glasses apron stout tall iris
export function person(o = {}) {
  const b = new Body(); b.res = 44; b.skin = .022; b.soft = .0045;
  const sk = o.skin || SKIN[1], hr = o.hair || HAIR[1], top = o.top || TOPS[0], legs = o.legs || '#4b5570', shoe = o.shoes || '#5b3a2a', socks = o.socks || '#f7f1e6', w = o.stout ? 1.24 : 1, y = o.kid ? -.055 : 0, hr2 = lit(hr, .16);
  const hR = o.kid ? .118 : .11, sc = hR / .168, handC = o.gloves ? '#f4f0e8' : sk;
  b.kind = 'biped'; b.bone('hips', null, [0, .44 + y, 0]); b.bone('chest', 'hips', [0, .56 + y, 0]); b.bone('head', 'chest', [0, .69 + y, 0]);
  const H = [0, .805 + y, .006];
  // slimmer torso with a waist, shoulders and a proper neck
  b.ball('hips', [0, .445 + y, -.002], [.074 * w, .06, .056 * w], o.skirt ? o.skirt : legs, { k: .045 });
  b.cap('hips', [0, .465 + y, 0], [0, .535 + y, .002], .06 * w, .067 * w, top, { k: .04 });
  b.cap('chest', [0, .53 + y, 0], [0, .642 + y, -.003], .067 * w, .086 * w, top, { k: .04 });
  b.ball('chest', [0, .642 + y, 0], [.084 * w, .038, .054], top, { k: .035 });
  b.cap('chest', [0, .65 + y, .001], [0, .70 + y, .006], .027, .024, sk, { k: .018 });
  // anime head: lightly shaped face and chin
  b.head(H, hR, sk, [1, .97, .92]);
  b.ball('head', [0, H[1] - .052, .03], [hR * .68, hR * .46, hR * .64], sk, { k: .04 });
  b.both((s, S) => {
    const x = s * .043 * (1 + (w - 1) * .5), hip = [x, .445 + y, 0], knee = [x, .265 + y, .004], ankle = [x, .075 + y * .3, -.004];
    b.bone('leg' + S, 'hips', hip); b.bone('foot' + S, 'leg' + S, ankle);
    b.cap('leg' + S, hip, knee, .045 * w, .033 * w, legs, { k: .025 });
    b.ball('leg' + S, knee, .032 * w, legs, { k: .018 });
    b.cap('leg' + S, knee, [x, .17 + y * .3, .001], .032 * w, .026 * w, legs, { k: .02 });
    b.cap('foot' + S, [x, .165 + y * .3, 0], [x, .08 + y * .3, 0], .026 * w, .023 * w, socks, { k: .015 });
    b.cap('foot' + S, [x, .075 + y * .3, -.004], [x, .042, .012], .029, .032, shoe, { k: .01 });
    b.ball('foot' + S, [x, .03, .032], [.036, .026, .064], shoe, { k: .012 });
    b.ball('foot' + S, [x, .012, .035], [.038, .011, .067], lit(shoe, .72), { k: .008 });
    const a = [s * .083 * w, .642 + y, 0], e = [s * .127 * w, .532 + y, .012], wri = [s * .153 * w, .436 + y, .03], pp = [s * .165 * w, .404 + y, .038], sleeve = o.bare ? sk : (o.coat || top);
    b.bone('arm' + S, 'chest', a); b.bone('hand' + S, 'arm' + S, wri);
    b.ball('arm' + S, a, [.035 * w, .034, .032], sleeve, { k: .025 });
    b.cap('arm' + S, a, e, .03 * w, .024 * w, sleeve, { k: .02 });
    b.cap('hand' + S, e, wri, .023 * w, .018 * w, sleeve, { k: .015 });
    if (o.coat && !o.bare) b.cap('hand' + S, [s * .149 * w, .448 + y, .027], wri, .021, .019, dim(o.coat, .18), { k: .01 });
    b.ball('hand' + S, pp, [.021, .027, .016], handC, { k: .008 });
    for (let k = 0; k < 3; k++) { const fx = s * (.159 + (k - 1) * .0105) * w, fy = .386 + y - Math.abs(k - 1) * .007, fz = .042; b.cap('hand' + S, [s * .162 * w, .404 + y, .038], [fx, fy, fz], .0075, .0055, handC, { k: .004 }); }
    b.cap('hand' + S, [s * .157 * w, .414 + y, .026], [s * .146 * w, .404 + y, .036], .0075, .0058, handC, { k: .004 });
    b['hand' + S + 'At'] = pp;
    b.ball('head', b.on(s * 92, -5, .98), [.022 * sc, .036 * sc, .028 * sc], sk, { k: .008 });
  });
  if (o.skirt) { b.gem({ bone: 'hips', at: [0, .49 + y, 0], dir: [0, -1, 0], len: .17, r: 1, sides: 18, rings: [[0, .068 * w], [.35, .082 * w], [.75, .098 * w], [1, .104 * w]], col: o.skirt, tip: o.skirt }); if (o.hem) b.gem({ bone: 'hips', at: [0, .335 + y, 0], dir: [0, -1, 0], len: .018, r: 1, sides: 18, rings: [[0, .102 * w], [1, .106 * w]], col: o.hem, tip: o.hem }); }
  if (o.coat) {
    b.cap('chest', [0, .65 + y, -.003], [0, .52 + y, -.003], .094 * w, .099 * w, o.coat, { k: .022 });
    const cb = o.long ? .22 : .135, cr = o.long ? .108 * w : .098 * w;
    b.gem({ bone: 'chest', at: [0, .56 + y, -.006], dir: [0, -1, 0], len: cb, r: 1, sides: 18, rings: [[0, .085 * w], [.3, .092 * w], [.75, .099 * w], [1, cr]], col: o.coat, tip: o.coat });
    b.gem({ bone: 'chest', at: [0, .655 + y, .082], dir: [0, -1, .085], len: o.long ? .3 : .185, r: 1, flat: .14, sides: 10, rings: [[0, .04], [.25, .052], [.7, .056], [1, .058]], col: o.front || top, tip: o.front || top });
    b.both((s) => b.plate({ bone: 'chest', at: [s * .042, .648 + y, .075], dir: [s * .35, -1, .18], face: [s * .35, .25, 1], len: .115, w: .048, prof: 'strap', col: dim(o.coat, .08), tip: o.coat, bend: .1, thick: .22 }));
  }
  if (o.apron) b.mark(0, (x, yy, z) => (z > .02 && yy < .56 + y && yy > .24 + y ? .06 * w - Math.abs(x) : -1), o.apron);
  if (o.belt) { b.mark(0, (x, yy, z) => Math.min(.013 - Math.abs(yy - (.492 + y)), .12 - Math.abs(x)), o.belt); b.ball('hips', [0, .492 + y, .059], [.014, .014, .008], '#e9b53c', { k: .004 }); }
  if (o.stripe) b.mark(0, (x, yy, z) => Math.min(.015 - Math.abs(((yy - y) * 1) % .065 - .0325), .64 + y - yy, yy - .5 - y, .12 - Math.abs(x)), o.stripe);
  if (o.scarf) { for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; b.ball('chest', [sin(a) * .058, .665 + y + sin(a * 2) * .003, cos(a) * .052], [.023, .021, .023], o.scarf, { k: .012 }); } b.plate({ bone: 'chest', at: [.03, .64 + y, .058], dir: [.1, -1, .16], face: [0, .2, 1], len: .17, w: .06, prof: 'strap', col: o.scarf, tip: dim(o.scarf, .12), bend: -.1, thick: .2 }); b.plate({ bone: 'chest', at: [.045, .64 + y, -.045], dir: [.3, -.8, -.5], face: [0, .5, -1], len: .18, w: .06, prof: 'strap', col: o.scarf, tip: dim(o.scarf, .12), bend: .1, thick: .2 }); }
  if (o.bag) { b.ball('chest', [0, .55 + y, -.085], [.064, .072, .042], o.bag, { k: .01 }); b.ball('chest', [0, .525 + y, -.118], [.043, .036, .02], dim(o.bag, .18), { k: .01 }); b.both((s) => b.tube({ bone: 'chest', pts: [[s * .044, .63 + y, -.055], [s * .05, .66 + y, 0], [s * .047, .59 + y, .06], [s * .054, .51 + y, .04]], r: [.01, .01, .009, .008], col: dim(o.bag, .18), sides: 5, n: 3 })); }

  // hair
  const st = o.hat && o.hat !== 'gogg' && /curly|spiky|bun/.test(o.style || '') ? 'short' : o.style || 'short';
  const cap = (k = 1, back = 0) => b.ball('head', [0, H[1] + .032, H[2] - .022 - back], [hR * 1.06 * k, hR * .99 * k, hR * 1.03 * k], hr, { k: .008 });
  const lock = (yaw, pitch, dir, len, wd, c = hr, tip) => b.plate({ bone: 'head', at: b.on(yaw, pitch, 1.0), dir, face: norm(V.sub(b.on(yaw, pitch, 1), H)), len: len * sc, w: wd * sc, prof: 'leaf', col: c, tip: tip || hr2, bend: -.14, thick: .28, seg: 5 });
  const fringe = (k = 1) => { for (const [q, l] of [[-48, .16], [-27, .13], [-7, .11], [12, .13], [31, .15], [52, .16]]) lock(q, 52, [sin(q * .0175) * .9 + .22 * k, -.9, .32], l, .105); };
  if (st !== 'none') {
    if (st === 'bald') { b.both((s) => b.ball('head', b.on(s * 100, 2, 1), [.032 * sc, .046 * sc, .055 * sc], hr, { k: .02 })); } else cap(1);
    if (st === 'short') { fringe(); for (const q of [110, 150, 180, 210, 250]) lock(q, 5, [sin(q * .0175) * .4, -1, cos(q * .0175) * .4], .11, .105); b.both((s) => lock(s * 66, 14, [s * .4, -.8, .15], .15, .095)); }
    if (st === 'spiky') { const spike = (q, p, len, wd, c, tip) => b.plate({ bone: 'head', at: b.on(q, p, 1.0), dir: norm([sin(q * .0175) * .58 + .14, .4 - p * .0022, cos(q * .0175) * .44 - .34]), face: norm(V.sub(b.on(q, p, 1), H)), len: len * sc, w: wd * sc, prof: 'point', col: c, tip: tip || hr2, bend: .08, thick: .32, seg: 4 }); for (let i = 0; i < 19; i++) { const q = i * 137.5, p = 84 - i * 4.1; spike(q, p, i < 7 ? .18 : .13, .125, i % 2 ? hr : hr2, hr2); } fringe(1.4); }
    if (st === 'bob' || st === 'long') { const l = st === 'long' ? .42 : .2; fringe(.35); for (let q = 72; q <= 288; q += 18) lock(q, 7, [sin(q * .0175) * .3, -1, cos(q * .0175) * .28], l * (Math.abs(q - 180) < 45 && st === 'long' ? 1.08 : 1), .12); b.cap('head', [0, H[1] - .006, -.045], [0, H[1] - (st === 'long' ? .27 : .12), -.058], hR * 1.05, hR * .42, hr, { k: .03 }); if (st === 'long') for (const s of [-1, 1]) lock(s * 78, 2, [s * .22, -1, -.06], .38, .11, hr2, hr); }
    if (st === 'pony') { fringe(); b.bone('tail', 'head', [0, H[1] + .045, -hR * .78]); b.ball('tail', [0, H[1] + .045, -hR * .84], [.024, .024, .024], o.tie || '#e7574a', { k: .006 }); b.cap('tail', [0, H[1] + .04, -hR * .95], [0, H[1] - .16, -hR * 1.55], .036, .022, hr, { k: .01 }); b.cap('tail', [0, H[1] - .15, -hR * 1.5], [0, H[1] - .3, -hR * 1.72], .022, .006, hr, { k: .01 }); }
    if (st === 'bun') { fringe(.65); b.ball('head', [0, H[1] + hR * .74, -hR * .32], hR * .42, hr, { k: .012 }); b.ball('head', [0, H[1] + hR * .59, -hR * .27], [hR * .32, .012, hR * .32], o.tie || '#e7574a', { k: .006 }); b.both((s) => lock(s * 72, 12, [s * .4, -.75, .1], .2, .1)); }
    if (st === 'curly') { b.wool('head', [0, H[1] + .03, -.018], [hR * .99, hR * .96, hR * .96], 34, .045 * sc, [hr, hr2], { low: 1.36, k: .014, keep: (d) => !(d[2] > .45 && d[1] < .34) }); fringe(.7); }
    if (st === 'braids') { fringe(.5); b.both((s, S) => { b.bone('ear' + S, 'head', b.on(s * 96, 0, 1)); for (let i = 0; i < 6; i++) b.ball('ear' + S, [s * (hR * 1.02 + i * .0025), H[1] - .02 - i * .034, -.015 + i * .002], .022 - i * .0018, i % 2 ? hr2 : hr, { k: .01 }); b.ball('ear' + S, [s * (hR * 1.06), H[1] - .225, -.005], .014, o.tie || '#e7574a', { k: .006 }); }); }
  }
  if (o.beard) { const by = o.beard; b.ball('head', [0, H[1] - hR * .75, hR * .42], [hR * .62, hR * .47 * by, hR * .45], hr, { k: .012 }); b.both((s) => b.ball('head', [s * hR * .25, H[1] - hR * .37, hR * .79], [hR * .3, hR * .1, hR * .11], hr, { k: .01 })); if (by > 1.2) b.cap('head', [0, H[1] - hR * .78, hR * .44], [0, H[1] - hR * 1.55, hR * .42], hR * .36, hR * .08, hr, { k: .02 }); }
  // hats
  const hat = o.hat, hc = o.hatCol || '#c8503c';
  if (hat === 'cap') { b.ball('head', [0, H[1] + .052, -.015], [hR * 1.09, hR * .85, hR * 1.09], hc, { k: .006 }); b.plate({ bone: 'head', at: [0, H[1] + .056, hR * .86], dir: [0, -.16, 1], face: [0, 1, .1], len: .11, w: .19, prof: 'round', col: o.brim || dim(hc, .14), cup: -.15, thick: .12 }); b.ball('head', [0, H[1] + .16 * sc, -.015], .014, o.brim || dim(hc, .14), { k: .004 }); if (o.badge) b.ball('head', [0, H[1] + .09, hR * 1.2], [.021, .021, .009], o.badge, { k: .004 }); }
  if (hat === 'brim' || hat === 'straw') { const r = o.wide ? .25 : .21; b.ball('head', [0, H[1] + .08, -.012], [hR * 1.0, hR * .78, hR * 1.0], hc, { k: .008 }); b.ball('head', [0, H[1] + .055, -.008], [r, .014, r * .97], o.brim || hc, { k: .012 }); b.mark(1, (x, yy, z) => (yy > H[1] + .07 && Math.hypot(x, z) < hR * 1.1 ? .015 - Math.abs(yy - H[1] - .088) : -1), o.band || dim(hc, .35)); }
  if (hat === 'tall') { b.ball('head', [0, H[1] + .06, -.01], [hR * 1.32, .012, hR * 1.28], hc, { k: .01 }); b.cap('head', [0, H[1] + .075, -.01], [0, H[1] + .19, -.015], hR * .76, hR * .72, hc, { k: .01 }); b.mark(1, (x, yy, z) => (Math.hypot(x, z) < hR * .95 ? .016 - Math.abs(yy - H[1] - .105) : -1), o.band || '#e7c35a'); }
  if (hat === 'beanie') { b.ball('head', [0, H[1] + .05, -.015], [hR * 1.1, hR * .98, hR * 1.1], hc, { k: .006 }); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; b.ball('head', [sin(a) * hR * 1.03, H[1] + .05, -.015 + cos(a) * hR * 1.03], [.026 * sc, .021 * sc, .026 * sc], lit(hc, .2), { k: .016 }); } b.ball('head', [0, H[1] + .19 * sc, -.025], .03 * sc, '#fff6e6', { k: .01 }); }
  if (hat === 'hood') { b.ball('head', [0, H[1] + .018, -.035], [hR * 1.22, hR * 1.14, hR * 1.1], hc, { k: .03 }); b.ball('chest', [0, .675 + y, -.014], [.09, .036, .075], hc, { k: .03 }); }
  if (hat === 'helm') { b.ball('head', [0, H[1] + .055, -.015], [hR * 1.12, hR * .9, hR * 1.14], hc, { k: .006 }); b.ball('head', [0, H[1] + .09, hR * .96], [.026, .026, .016], '#fff3b8', { k: .006, glow: .7 }); }
  if (hat === 'crown') for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.plate({ bone: 'head', at: [sin(a) * hR * .88, H[1] + hR * .9, -.012 + cos(a) * hR * .88], dir: [sin(a) * .2, 1, cos(a) * .2], face: [sin(a), 0, cos(a)], len: .065, w: .052, prof: 'point', col: '#e9b53c', tip: '#fff0a8', thick: .2 }); }
  if (hat === 'flower') for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, p = [sin(a) * hR * 1.02, H[1] + hR * .8 + .015 * cos(a), -.015 + cos(a) * hR * 1.0]; b.flower('head', p, [sin(a) * .6, .8, cos(a) * .6], { n: 5, len: .034, w: .026, col: ['#fff', '#ffc2cf', '#ffe38a'][i % 3], mr: .014 }); }
  if (hat === 'gogg') { b.both((s) => { b.ball('head', b.on(s * 22, 42, 1.04), [.042 * sc, .038 * sc, .025 * sc], '#5a4636', { k: .01 }); b.ball('head', b.on(s * 22, 42, 1.15), [.029 * sc, .026 * sc, .016 * sc], '#9fe0e8', { k: .004 }); }); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; if (cos(a) > .6) continue; b.ball('head', [sin(a) * hR * 1.03, H[1] + .05, -.015 + cos(a) * hR * 1.03], [.023 * sc, .014 * sc, .023 * sc], '#5a4636', { k: .01 }); } }
  // faces: large expressive anime eyes and small mouths
  const lash = o.lash ?? /^(bob|pony|long|braids|bun)$/.test(st);
  b.eyes({ yaw: 28, pitch: -4, w: .135, h: .175, iris: o.iris || '#4a2c22', style: o.eyes || 'round', dark: o.dark || '#33222c', lash, lift: .0022, wrap: .9 });
  b.mouth({ pitch: -36, kind: o.mouth || 'smile', w: .07, h: .048, col: '#7a3a3a', lift: .0022 });
  b.ball('head', b.on(0, -18, 1.0), [.008, .007, .008], blend(sk, '#c0503a', .18), { k: .01 });
  b.blush(blend(sk, '#ee6a5a', .45), { yaw: 48, pitch: -22, r: .026 });
  b.both((s) => b.plate({ bone: 'head', at: b.on(s * (o.brow === 'cross' ? 13 : 17), o.brow === 'cross' ? 12 : 16, 1.0), dir: [s * 1, o.brow === 'cross' ? .5 : o.brow === 'sad' ? -.5 : .05, -.5], face: [s * .4, .2, 1], len: .038, w: .011, col: dim(hr, .1), prof: 'strap', thick: .5, seg: 3 }));
  if (o.glasses) b.both((s) => { const c = b.on(s * 27, -5, 1.07), n = norm(V.sub(c, H)), a = norm(V.cross([0, 1, 0], n)), u = V.cross(n, a), P = []; for (let i = 0; i <= 12; i++) { const q = i / 12 * TAU; P.push(add(c, add(mul(a, cos(q) * .04), mul(u, sin(q) * .04)))); } b.tube({ bone: 'head', pts: P, r: [.005, .005], col: '#3a2c2c', sides: 5, smooth: false }); b.tube({ bone: 'head', pts: [b.on(s * 10, -3, 1.08), b.on(0, -2, 1.09)], r: [.0045, .0045], col: '#3a2c2c', sides: 4, smooth: false }); });
  if (o.staff) { const h = b.handRAt; b.tube({ bone: 'handR', pts: [add(h, [0, -.4, .01]), add(h, [0, .43, .01])], r: [.012, .01], col: '#7a5334', smooth: false, sides: 6 }); b.tube({ bone: 'handR', pts: [add(h, [0, .38, .01]), add(h, [0, .35, .01]), add(h, [0, .31, .01]), add(h, [0, .29, .01])], r: [.017, .034, .038, .05], col: '#e0a83a', tip: '#ffe79a', sides: 9 }); }
  if (o.baton) { const h = b.handRAt; b.tube({ bone: 'handR', pts: [add(h, [0, -.02, 0]), add(h, [0, .05, .17])], r: [.007, .003], col: '#f4ead8', smooth: false, sides: 5 }); }
  const m = b.build(); m.kind = 'biped'; m.size = (o.kid ? 1.28 : 1.62) * (o.tall || 1); m.look = b.face; return m;
}
// Passers-by with nothing special about them: made up from a number, always the same.
export function passer(seed, o = {}) { const r = rng(hash(String(seed))); const g = { skin: r.pick(SKIN), hair: r.pick(HAIR.slice(0, 7).concat(HAIR[9])), style: r.pick(STYLES), top: r.pick(['#c9624a', '#4f86a8', '#d9a441', '#5f9a68', '#8d6fb0', '#efe2c8', '#4a5d78', '#d98aa0', '#7a8f4a']), legs: r.pick(['#4b5570', '#6a5442', '#3d4a44', '#7a6a8a', '#54463c']), shoes: r.pick(['#5b3a2a', '#3a3440', '#7a4a36']), iris: '#4a3326' }; if (r() < .35) g.skirt = r.pick(['#b5504a', '#4a6a8a', '#5a8a62', '#8a5a88', '#c99a4a']); if (r() < .25) g.coat = r.pick(['#6a7f5a', '#7a5a4a', '#4f5f7f', '#a0644a']); if (r() < .22) g.glasses = 1; if (r() < .3) { g.hat = r.pick(['cap', 'brim', 'beanie', 'straw']); g.hatCol = r.pick(['#c8503c', '#3f6f8f', '#e0c080', '#5a7a4a']); } if (r() < .15) g.stout = 1; if (r() < .18) g.scarf = r.pick(['#e7574a', '#f2c14e', '#5aa0b8']); return { ...g, ...o }; }
