// Body plans and the parts creatures are put together from. looks.js says which creature uses what.
// Everything faces +z, feet on y = 0, about one unit tall.
import { Sculpt, V } from './sculpt.js';
import { sin, cos, PI, TAU, blend, rng, max, min, abs, sqrt } from './util.js';
const { add, mul, sub, norm, lerp, cross } = V, D = PI / 180;
// A direction from the front: yaw to the left (+x), pitch up.
export const aim = (yaw, pitch = 0) => [sin(yaw * D) * cos(pitch * D), sin(pitch * D), cos(yaw * D) * cos(pitch * D)];
const lit = (c, t = .25) => blend(c, '#ffffff', t), dim = (c, t = .25) => blend(c, '#1d1230', t);
export { lit, dim, blend };

export class Body extends Sculpt {
  constructor() { super(); this.face = { iris: '#3a2a2a', style: 'round' }; this.H = null; }
  // ---- plans. Each leaves b.H (the head: centre and radius) and b.T (its trunk) for the parts below.
  quad(o) {
    const { L = .62, r = .25, h = .42, col, belly, legR = .075, leg = h * .9, legCol = col, foot = legCol, splay = .6, chestR = r, hipR = r * .96, headR = .25, neck = [0, .2, .2], squash = 1 } = o, zf = L * .5, zb = -L * .5;
    this.kind = 'quad'; this.bone('hips', null, [0, h, zb]); this.bone('chest', 'hips', [0, h + (o.slope || 0), zf]); const hc = [0, h + (o.slope || 0) + neck[1], zf + neck[2]]; this.bone('head', 'chest', [0, hc[1] - headR * .3, hc[2] - headR * .5]);
    this.ball('hips', [0, h, zb * .8], [hipR, hipR * squash, hipR * 1.1], col, { k: .14 }); this.ball('chest', [0, h + (o.slope || 0), zf * .75], [chestR, chestR * squash, chestR * 1.05], col, { k: .16 }); this.cap('hips', [0, h, zb * .7], [0, h + (o.slope || 0), zf * .7], min(hipR, r) * .96, min(chestR, r) * .96, col, { k: .16 });
    if (o.neckR !== 0) this.cap('chest', [0, h + (o.slope || 0) + r * .25, zf * .9], [0, hc[1] - headR * .2, hc[2] - headR * .35], o.neckR || headR * .62, (o.neckR || headR * .62) * .92, col, { k: .1 });
    this.both((s, S) => { for (const [n, z, R, y] of [['F', zf * .82, chestR, h + (o.slope || 0)], ['B', zb * .88, hipR, h]]) { const x = s * R * splay, fx = s * (R * splay + .015), fz = z + (o.stance || 0) * (n === 'F' ? 1 : -1); this.bone('leg' + n + S, n === 'F' ? 'chest' : 'hips', [x, y - R * .25, z]); this.bone('foot' + n + S, 'leg' + n + S, [fx, leg * .42, fz]); this.cap('leg' + n + S, [x, y - R * .3, z], [fx, leg * .42, fz], legR * (n === 'B' ? 1.45 : 1.2), legR * 1.02, col, { k: .07 }); this.cap('foot' + n + S, [fx, leg * .42, fz], [fx, legR * .9, fz + legR * .1], legR, legR * .96, legCol, { k: .03 }); this.ball('foot' + n + S, [fx, legR * .72, fz + legR * .55], [legR * 1.16, legR * .74, legR * 1.4], foot, { k: .03 }); } });
    this.T = { c: [0, h, 0], r, zf, zb, h, L }; this.head(hc, headR, o.headCol || col, o.headS);
    if (belly) this.patch(0, [0, h - r * .75, .02], [r * .78, r * .72, L * .78], belly); return this;
  }
  biped(o) {
    const { col, belly, r = .27, h = .36, chestR = r * .72, tall = .3, headR = .3, headY = h + tall + headR * .72, legR = .085, armR = .062, armL = .2, legCol = col, foot = legCol, hand = o.armCol || col, leanZ = 0 } = o, top = h + tall;
    this.kind = 'biped'; this.bone('hips', null, [0, h, 0]); this.bone('chest', 'hips', [0, h + tall * .5, leanZ * .5]); this.bone('head', 'chest', [0, headY - headR * .75, leanZ]);
    this.ball('hips', [0, h, 0], [r, r * (o.tub || 1), r * (o.deep || .94)], col, { k: .14 }); this.ball('chest', [0, top - chestR * .5, leanZ * .7], [chestR, chestR * .95, chestR * .9], col, { k: .16 }); this.head([0, headY, leanZ + (o.headZ || .02)], headR, o.headCol || col, o.headS);
    this.both((s, S) => {
      const x = s * r * (o.stance || .52), ly = h - r * .55; this.bone('leg' + S, 'hips', [x, ly, 0]); this.bone('foot' + S, 'leg' + S, [x, legR, .01]); this.cap('leg' + S, [x, ly, 0], [x, legR * 1.1, .01], legR * 1.2, legR, legCol, { k: .06 }); this.ball('foot' + S, [x * 1.04, legR * .62, legR * .7], [legR * 1.15, legR * .66, legR * (o.footL || 1.65)], foot, { k: .03 });
      if (armL) { const a = [s * chestR * .84, top - chestR * .42, leanZ * .7], e = add(a, mul(norm(o.armDir ? [s * o.armDir[0], o.armDir[1], o.armDir[2]] : [s * .55, -.8, .25]), armL)); this.bone('arm' + S, 'chest', a); this.bone('hand' + S, 'arm' + S, lerp(a, e, .55)); this.cap('arm' + S, a, lerp(a, e, .55), armR * 1.15, armR, o.armCol || col, { k: .045 }); this.cap('hand' + S, lerp(a, e, .55), e, armR, armR * (o.fist || 1.12), hand, { k: .025 }); this['hand' + S + 'At'] = e; }
    });
    this.T = { c: [0, h, 0], r, h, top, chestR }; if (belly) this.patch(0, [0, h + tall * .12, r * .8], [r * .7, (r + tall) * .62, r * .62], belly); return this;
  }
  bird(o) {
    const { col, belly, r = .27, h = .36, headR = .2, neck = [0, .26, .12], tilt = .25, legR = .026, legCol = '#e59a3c', long = 1.25 } = o, hc = [0, h + neck[1], neck[2]];
    this.kind = 'bird'; this.bone('hips', null, [0, h, 0]); this.bone('chest', 'hips', [0, h + .04, .04]); this.bone('head', 'chest', [0, hc[1] - headR * .6, hc[2] - headR * .2]);
    this.ball('hips', [0, h, 0], [r, r * .94, r * long], col, { rot: [-tilt, 0, 0], k: .1 }); if (o.neckR !== 0) this.cap('chest', [0, h + r * .3, r * .35], [0, hc[1] - headR * .2, hc[2] - headR * .1], o.neckR || headR * .9, (o.neckR || headR) * .84, o.neckCol || col, { k: .1 }); this.head(hc, headR, o.headCol || col, o.headS);
    this.both((s, S) => { const x = s * r * .42, lz = o.legZ || .02, top = h - r * .7; this.bone('leg' + S, 'hips', [x, top, lz]); this.bone('foot' + S, 'leg' + S, [x, legR, lz]); this.cap('leg' + S, [x, h - r * .55, lz], [x, top * .72, lz], legR * 2.6, legR * 1.5, o.thigh || col, { k: .05 }); if (!o.noLeg) { this.tube({ bone: 'leg' + S, pts: [[x, top * .8, lz], [x, legR * 1.2, lz]], r: [legR, legR * .9], col: legCol, smooth: false, sides: 6 }); for (const a of [-28, 0, 28, 180]) this.tube({ bone: 'foot' + S, pts: [[x, legR * .8, lz], add([x, legR * .6, lz], mul(aim(a + s * 8), legR * (a === 180 ? 2.2 : o.toe || 4)))], r: [legR * .95, legR * .5], col: legCol, smooth: false, sides: 5 }); } });
    this.T = { c: [0, h, 0], r, h, back: [0, h + r * .35, -r * long * .8] }; if (belly) this.patch(0, [0, h - r * .25, r * .85], [r * .78, r * .95, r * .8], belly); return this;
  }
  fish(o) {
    const { col, belly, r = .24, h = .45, L = .95, wide = .74, tall = 1 } = o; this.kind = 'fish'; this.bone('hips', null, [0, h, 0]); this.bone('tail', 'hips', [0, h, -L * .22]); this.bone('tail2', 'tail', [0, h, -L * .42]); this.bone('head', 'hips', [0, h, L * .12]);
    this.ball('head', [0, h, L * .16], [r * wide, r * tall, L * .32], col, { k: .14 }); this.ball('hips', [0, h, -L * .06], [r * wide * .92, r * tall * .96, L * .32], col, { k: .14 }); this.cap('tail', [0, h, -L * .16], [0, h, -L * .44], r * wide * .72, r * .2, col, { k: .12 });
    this.H = { c: [0, h, L * .2], r: r * .96, s: [wide, tall, L * .28 / r] }; this.T = { c: [0, h, 0], r, h, L, tail: [0, h, -L * .46] }; if (belly) this.patch(0, [0, h - r * .8, L * .08], [r * wide * .9, r * .78, L * .5], belly); return this;
  }
  float(o) { const { col, r = .3, h = .62, s = [1, 1, 1], belly } = o; this.kind = 'float'; this.bone('hips', null, [0, h, 0]); this.bone('head', 'hips', [0, h, 0]); this.ball('head', [0, h, 0], [r * s[0], r * s[1], r * s[2]], col, { k: o.k || .1, glow: o.glow }); this.H = { c: [0, h, 0], r, s }; this.T = { c: [0, h, 0], r, h }; if (belly) this.patch(0, [0, h - r * .6, r * .5], [r * .8, r * .7, r * .8], belly); return this; }
  // a row of balls on bones: caterpillars, snakes, dragons
  chain(pts, radii, col, o = {}) { const n = pts.length, N = o.name || 'seg'; pts.forEach((p, i) => { this.bone(N + i, i ? N + (i - 1) : o.parent || null, p); }); for (let i = 0; i < n - 1; i++) this.cap(N + i, pts[i], pts[i + 1], radii[i], radii[i + 1], Array.isArray(col) ? col[i % col.length] : col, { k: o.k ?? .06 }); return this; }
  head(c, r, col, s = [1, .94, .96]) { this.ball('head', c, [r * s[0], r * s[1], r * s[2]], col, { k: .07 }); this.H = { c, r, s }; return this; }
  // a point on the head, and the way out from it
  on(yaw, pitch, out = 1) { const d = aim(yaw, pitch), { c, r, s = [1, 1, 1] } = this.H, p = [d[0] * r * s[0], d[1] * r * s[1], d[2] * r * s[2]]; return add(c, mul(p, out)); }
  // ---- faces
  eyes(o = {}) {
    const { yaw = 27, pitch = 4, w = .15, h = .17, roll = 0 } = o; const { r } = this.H, W = w * r / .25, Ht = h * r / .25; Object.assign(this.face, { iris: '#4a2c22', style: 'round', ...o });
    this.both((s, S) => { const p = this.on(yaw * s, pitch), d = aim(yaw * s * (o.wrap || .92), pitch); this.decal({ bone: 'head', at: p, dir: mul(d, -1), w: W, h: Ht, roll: roll * s, cell: [0, s > 0 ? 0 : 1], lift: o.lift }); }); return this;
  }
  mouth(o = {}) { const { pitch = -24, w = .13, h = .1, yaw = 0 } = o, { r } = this.H; this.face.mouth = o.kind || 'smile'; this.face.lip = o.col; const p = o.at || this.on(yaw, pitch), d = o.dir ? norm(o.dir) : aim(yaw, pitch * .7); this.decal({ bone: o.bone || 'head', at: p, dir: mul(d, -1), w: w * r / .25, h: h * r / .25, cell: [0, 2], lift: o.lift }); return this; }
  blush(col = '#f58f86', o = {}) { const { yaw = 46, pitch = -14, r = .045 } = o, k = this.H.r / .25; this.both((s) => this.patch(1, this.on(yaw * s, pitch), [r * k * 1.15, r * k * .8, r * k * 1.15], col)); return this; }
  snout(o) { const { len = .1, r = .1, pitch = -14, col, nose = '#3b2430', nr = .03, wide = 1.1, k = .07, tip = .8 } = o, d = aim(0, pitch), a = this.on(0, pitch, .74), R = this.H.r, e = add(a, mul(d, len + R * .2)); this.ball('head', lerp(a, e, .5), [r * wide, r * .84, len * .5 + R * .2], col, { k }); this.ball('head', e, [r * wide * tip, r * tip * .8, r * tip * .8], col, { k: .04 }); const tp = add(e, [0, r * tip * .32, r * tip * .72]); if (nose) this.ball('head', tp, [nr * 1.25, nr * .85, nr * .8], nose, { k: .008 }); this.M = e; this.MR = r * tip; return this; }
  // a mouth under the snout just made
  lips(o = {}) { const p = add(this.M, [0, -this.MR * .25, this.MR * .6]); return this.mouth({ at: p, dir: [0, -.25, 1], w: .11, h: .08, ...o }); }
  beak(o = {}) { const { len = .11, r = .05, pitch = -6, col = '#f2a93b', hook = 0, wide = 1.1, low } = o, a = this.on(0, pitch, .86), d = aim(0, pitch); this.tube({ bone: 'head', pts: [a, add(a, mul(d, len * .55 + r * .3)), add(add(a, mul(d, len + r * .3)), [0, -hook * len, 0])], r: [r * wide, r * .78, r * .12], col, tip: o.tip || col, n: 3, sides: 8 }); if (low !== 0) this.tube({ bone: 'head', pts: [add(a, [0, -r * .7, -.005]), add(add(a, mul(d, len * .62)), [0, -r * .8, 0])], r: [r * .62, r * .18], col: low || dim(col, .2), smooth: false, sides: 6 }); return this; }
  // ---- ears, horns, tails
  ears(type, o = {}) {
    const { col, inner, tip, len = .2, w = .15, yaw = 48, pitch = 48, r = .07, fwd = .35, k = .03 } = o;
    this.both((s, S) => {
      const at = this.on(yaw * s, pitch, .84), out = norm(sub(at, this.H.c)); this.bone('ear' + S, 'head', at);
      if (type === 'ball') { this.ball('ear' + S, add(at, mul(out, r * .55)), [r, r, r * .55], col, { k }); if (inner) this.patch(0, add(add(at, mul(out, r * .6)), [0, 0, r * .62]), [r * .6, r * .6, r * .4], inner); return; }
      const dir = o.dir ? norm([o.dir[0] * s, o.dir[1], o.dir[2]]) : norm([out[0] * .8, out[1] + .25, -.12]), P = { cat: ['point', .1], long: ['long', .05], flop: ['long', -.22], round: ['ear', .03], leaf: ['leaf', .1], fin: ['fin', .05], bat: ['point', .05], petal: ['petal', .12], maple: ['maple', .1] }[type] || [type, 0];
      if (type === 'cat') this.cap('ear' + S, at, add(at, mul(dir, len * .25)), w * .36, w * .2, col, { k: .05 });
      this.plate({ bone: 'ear' + S, at: add(at, mul(dir, -len * .06)), dir, face: [s * (o.turn || .25), .1, 1], len, w, prof: P[0], col, tip: tip || col, inner, bend: o.bend ?? P[1], thick: o.thick ?? .13, cup: o.cup ?? .28, glow: o.glow });
    }); return this;
  }
  horns(o = {}) { const { col = '#f4e6c8', tip = col, len = .18, r = .035, yaw = 30, pitch = 55, curl = 0, out = .5, back = 0, ring } = o; this.both((s, S) => { const a = this.on(yaw * s, pitch, .9), P = [a]; let d = norm([s * out, 1, -back]); let p = a; for (let i = 0; i < 4; i++) { p = add(p, mul(d, len / 4)); P.push(p); const c = curl * .55; d = norm(o.plane === 'side' ? [d[0], d[1] * cos(c) - d[2] * -sin(c) * -1, d[2] * cos(c) + d[1] * -sin(c)] : [d[0] * cos(c) - d[1] * sin(c) * -s * (o.inward ? -1 : 1), d[1] * cos(c) + d[0] * sin(c) * -s * (o.inward ? -1 : 1), d[2]]); } this.tube({ bone: 'head', pts: P, r: [r, r * .9, r * .68, r * .4, r * .08], col, tip, ring, sides: 7, glow: o.glow, tipGlow: o.tipGlow }); }); return this; }
  horn(at, dir, len, r, col, o = {}) { const d = norm(dir), m = add(at, mul(d, len * .5)), e = add(add(at, mul(d, len)), o.bend || [0, 0, 0]); return this.tube({ bone: o.bone || 'head', pts: [at, m, e], r: [r, r * .7, r * .1], col, tip: o.tip || col, sides: o.sides || 7, glow: o.glow, tipGlow: o.tipGlow, ring: o.ring, n: 3 }); }
  tail(type, o = {}) {
    const T = this.T, { col, tip = col, len = .35, r = .06, up = .6 } = o, a = o.at || [0, T.h + T.r * .25, (T.zb ?? -T.r * .75) - T.r * .55], back = norm([0, up, -1]), m = add(a, mul(back, len * .5)), host = o.parent || 'hips'; this.bone('tail', host, a); this.bone('tail2', 'tail', m); this.tailAt = add(a, mul(back, len));
    if (type === 'fluff') { this.cap('tail', a, m, r * .6, r * 1.35, col, { k: .06 }); this.ball('tail2', add(m, mul(back, len * .2)), [r * 1.6, r * 1.6, r * 2.1], col, { rot: [-up * .7, 0, 0], k: .07 }); this.cap('tail2', add(m, mul(back, len * .3)), add(a, mul(back, len * .92)), r * 1.1, r * .3, tip, { k: .06 }); }
    else if (type === 'ball') this.ball('tail', add(a, mul(back, r * .6)), r, col, { k: .02 });
    else if (type === 'whip') this.tube({ bones: ['tail', 'tail2'], pts: [add(a, mul(back, -.06)), m, add(add(a, mul(back, len)), [0, o.rise ?? len * .3, 0])], r: [r, r * .8, r * (o.end || .5)], col, tip, sides: 8, ring: o.ring });
    else if (type === 'thick') { this.cap('tail', add(a, [0, 0, .05]), m, r * 1.5, r, col, { k: .08 }); this.cap('tail2', m, add(a, mul(back, len)), r, r * .28, tip, { k: .05 }); }
    else if (type === 'leaf') { this.tube({ bone: 'tail', pts: [a, m], r: [r * .5, r * .35], col, smooth: false }); this.plate({ bone: 'tail2', at: m, dir: back, face: [0, 1, up], len: len * .8, w: o.w || r * 4, prof: o.prof || 'leaf', col: tip, tip: o.tip2 || lit(tip), bend: .15 }); }
    else if (type === 'fan') for (const g of o.fan || [-50, -25, 0, 25, 50]) this.plate({ bone: 'tail', at: a, dir: norm([sin(g * D), up + cos(g * D) * .3, -cos(g * D)]), face: [0, 1, .4], len, w: o.w || len * .36, prof: o.prof || 'feather', col, tip, thick: .05, bend: o.bend });
    return this;
  }
  fluke(o) { const { col, tip = col, len = .22, w = .16, tilt = 50, flat } = o, a = o.at || this.T.tail; for (const s of [1, -1]) this.plate({ bone: o.bone || 'tail2', at: a, dir: flat ? norm([s * sin(tilt * D), 0, -cos(tilt * D)]) : norm([0, s * sin(tilt * D), -cos(tilt * D)]), face: flat ? [0, 1, 0] : [1, 0, 0], len: len * (s < 0 && !flat ? o.low || .85 : 1), w, prof: o.prof || 'leaf', col, tip, thick: .07 }); return this; }
  fins(o) { const { col, tip = col, len = .22, w = .14, at = [.2, .4, .1], dir = [.8, -.35, -.4], prof = 'leaf', name = 'fin', bone = 'hips' } = o; return this.both((s, S) => { const p = [at[0] * s, at[1], at[2]]; this.bone(name + S, bone, p); this.plate({ bone: name + S, at: p, dir: norm([dir[0] * s, dir[1], dir[2]]), face: o.face ? [o.face[0] * s, o.face[1], o.face[2]] : [0, 1, .2], len, w, prof, col, tip, thick: .08, bend: o.bend, inner: o.inner }); }); }
  // ---- wings: made spread, folded by the animation
  wings(type, o = {}) {
    const T = this.T, { col, tip = col, under = col, len = .5, w = .3, at = [T.r * .72, T.h + T.r * .35, 0], n = 5, bone = 'chest', lift = .12 } = o;
    return this.both((s, S) => {
      const p = [at[0] * s, at[1], at[2]]; this.bone('wing' + S, this.names[bone] !== undefined ? bone : 'hips', p); const B = 'wing' + S;
      if (type === 'feather') {
        this.cap(B, p, add(p, [s * len * .42, lift * .3, .01]), w * .17, w * .08, col, { k: .05 });
        for (let i = 0; i < n; i++) { const u = i / (n - 1), g = (8 + 72 * (1 - u)) * D, rt = add(p, [s * len * .44 * u, lift * .3 * u, 0]); this.plate({ bone: B, at: rt, dir: norm([s * cos(g), lift, -sin(g)]), face: [0, 1, 0], len: len * (.5 + .34 * u), w: w * (.5 - .12 * u), prof: 'feather', col: i % 2 ? col : blend(col, tip, .18), tip, thick: .05, fade: 2 }); }
        this.plate({ bone: B, at: add(p, [0, .015, .03]), dir: norm([s, lift, -.35]), face: [0, 1, 0], len: len * .62, w: w * .62, prof: 'petal', col: o.cover || lit(col, .1), tip: o.cover || lit(col, .1), thick: .1 });
      } else if (type === 'bat') { this.tube({ bone: B, pts: [p, add(p, [s * len * .4, len * .3, .02]), add(p, [s * len, len * .12, -.06])], r: [.03, .024, .008], col: o.arm || dim(col, .1), n: 4, sides: 6 }); for (const [a, l, q] of [[6, 1, .5], [38, .82, .5], [72, .6, .5]]) { const g = a * D; this.plate({ bone: B, at: add(p, [s * len * .06, len * .06, 0]), dir: norm([s * cos(g), .2 - a * .003, -sin(g)]), face: [0, 1, .1], len: len * l, w: w * q * 1.5, prof: 'feather', col, tip, thick: .03, glow: o.glow }); } }
      else if (type === 'moth') { this.plate({ bone: B, at: p, dir: norm([s, .42, .1]), face: [0, .15, 1], len, w, prof: 'moth', col, tip, inner: o.inner, thick: .04, glow: o.glow }); this.plate({ bone: B, at: add(p, [0, -.03, -.01]), dir: norm([s * .8, -.65, -.1]), face: [0, .15, 1], len: len * .68, w: w * .78, prof: 'moth', col: o.low || col, tip: o.lowTip || tip, inner: o.inner, thick: .04, glow: o.glow }); }
      else if (type === 'clear') for (const [y, l, q] of [[.28, 1, 1], [-.18, .72, .8]]) this.plate({ bone: B, at: add(p, [0, y * .05, 0]), dir: norm([s, y, -.3]), face: [0, 1, .3], len: len * l, w: w * q, prof: 'petal', col, tip, thick: .02, glow: o.glow ?? .15 });
      else this.plate({ bone: B, at: p, dir: norm([s, lift, -.25]), face: [0, 1, 0], len, w, prof: type, col, tip, thick: .07, inner: o.inner });
    });
  }
  // ---- growing things and extras
  flower(bone, at, dir, o) { const d = norm(dir), a = norm(cross(d, abs(d[1]) > .9 ? [0, 0, 1] : [0, 1, 0])), b = cross(d, a), { n = 6, len = .12, w = .08, col, tip, mid = '#ffd75e', open = .5 } = o; for (let i = 0; i < n; i++) { const g = (i + (o.spin || 0)) / n * TAU, o2 = add(mul(a, cos(g)), mul(b, sin(g))); this.plate({ bone, at: add(at, mul(o2, len * .1)), dir: norm(add(mul(o2, open + .2), mul(d, 1 - open))), face: d, len, w, prof: o.prof || 'petal', col, tip: tip || col, bend: o.bend ?? -.1, thick: .08, glow: o.glow, seg: 5 }); } if (mid) this.ball(bone, add(at, mul(d, len * .08)), o.mr || len * .24, mid, { k: .01, glow: o.midGlow }); return this; }
  leaves(bone, list, o = {}) { for (const [at, dir, len, w, col, tip] of list) this.plate({ bone, at, dir: norm(dir), face: o.face || [0, .5, 1], len, w: w || len * .5, prof: o.prof || 'leaf', col: col || o.col, tip: tip || o.tip || col || o.col, bend: o.bend ?? .12, cup: .15, thick: .07, glow: o.glow }); return this; }
  // a row of plates or spikes down the back: pts as [y, z, len]
  ridge(list, o) { for (const [y, z, l, bone] of list) o.spike ? this.horn([0, y, z], o.dir || [0, 1, -.35], l, o.r || l * .28, o.col, { bone: bone || o.bone || 'hips', tip: o.tip, glow: o.glow, tipGlow: o.tipGlow }) : this.plate({ bone: bone || o.bone || 'hips', at: [0, y, z], dir: norm(o.dir || [0, 1, -.45]), face: [1, 0, 0], len: l, w: o.w || l * .7, prof: o.prof || 'leaf', col: o.col, tip: o.tip || o.col, thick: .14, glow: o.glow }); return this; }
  // many spines over the back: a hedgehog's coat
  quills(o) { const R = rng(o.seed || 7), { c, r, n = 46, len = .14, w = .06, col, tip, bone = 'hips', from = -.1 } = o, done = []; for (let i = 0; i < n; i++) { const u = (i + .5) / n, y = 1 - u * (1 - from), q = sqrt(1 - y * y), g = i * 2.39996, d = [cos(g) * q, y, sin(g) * q]; if (o.keep && !o.keep(d)) continue; const p = add(c, [d[0] * r[0] * .92, d[1] * r[1] * .92, d[2] * r[2] * .92]), dir = norm(add(d, o.lean || [0, .15, -.7])), L = len * (.85 + R() * .3); o.spike ? this.tube({ bone: d[2] * r[2] > r[2] * .3 && o.front ? o.front : bone, pts: [p, add(p, mul(dir, L))], r: [w * .5, w * .05], col, tip, smooth: false, sides: 5, n: 2 }) : this.plate({ bone: d[2] * r[2] > r[2] * .3 && o.front ? o.front : bone, at: p, dir, face: d, len: L, w, prof: o.prof || 'leaf', col: R() < .5 ? col : blend(col, tip, .25), tip, seg: 3, thick: .12, bend: -.05 }); } return this; }
  // wool, clouds, blossom: balls over a shape
  wool(bone, c, r, n, br, col, o = {}) { const R = rng(o.seed || 3); for (let i = 0; i < n; i++) { const y = 1 - (i + .5) / n * (o.low ?? 1.7), q = sqrt(max(0, 1 - y * y)), g = i * 2.39996, d = [cos(g) * q, y, sin(g) * q]; if (o.keep && !o.keep(d)) continue; this.ball(typeof bone === 'function' ? bone(d) : bone, add(c, [d[0] * r[0], d[1] * r[1], d[2] * r[2]]), br * (.85 + R() * .35), Array.isArray(col) ? col[i % col.length] : col, { k: o.k ?? .035, glow: o.glow }); } return this; }
  flame(bone, at, s, o = {}) { const { col = '#ff8a2b', tip = '#ffd75e' } = o; this.bone('fire' + (this.fires = (this.fires || 0) + 1), bone, at); const b = 'fire' + this.fires; this.cap(b, at, add(at, [0, s * .55, 0]), s * .36, s * .2, col, { glow: .9, k: .03 }); this.tube({ bone: b, pts: [add(at, [0, s * .4, 0]), add(at, [s * .1, s * .85, 0]), add(at, [-s * .04, s * 1.25, 0])], r: [s * .25, s * .16, s * .01], col, tip, glow: 1, tipGlow: 1, sides: 8 }); this.both((q) => this.tube({ bone: b, pts: [add(at, [q * s * .18, s * .1, 0]), add(at, [q * s * .38, s * .42, 0]), add(at, [q * s * .28, s * .74, 0])], r: [s * .17, s * .11, s * .01], col, tip, glow: 1, tipGlow: 1, sides: 6 })); return this; }
  spots(ch, list, col) { for (const [c, r] of list) this.patch(ch, c, r, col); return this; }
  // crisp bands along z (or y): at each position, half-width w
  bands(ch, axis, list, w, col, where) { for (const q of list) this.mark(ch, (x, y, z) => { const v = axis === 'z' ? z : axis === 'y' ? y : x, d = w - abs(v - q - (where?.wave ? sin((axis === 'z' ? y : x) * where.wave[0]) * where.wave[1] : 0)); return where?.in ? min(d, where.in(x, y, z)) : d; }, col); return this; }
}
