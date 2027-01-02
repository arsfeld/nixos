// Moves a creature or a person. Nothing is recorded: each kind of body has a way of breathing, walking
// and flying written as sums of waves over its bones, and short acts (a pounce, a song, a fall) laid on top.
import { sin, cos, PI, TAU, abs, max, min, clamp, mix, ss, damp, exp } from './util.js';
const DUR = { attack: .62, cast: .95, hurt: .5, happy: 1.5, hop: .5, faint: 1.1, eat: 1.3, shake: .7, wave: 1.6, toss: .62, nod: .7, no: .8, ring: 1.3, pet: 1.8, land: .35, grow: 1 };
export class Anim {
  constructor(m, o = {}) {
    this.m = m; this.b = m.bones; this.kind = o.kind || m.data.kind; this.fly = !!m.data.fly; this.size = o.size || 1; this.t = Math.random() * 20; this.ph = Math.random() * TAU; this.sp = 0; this.air = 0; this.look = [0, 0]; this.lk = [0, 0]; this.act = null; this.mood = 0; this.mouth = 0; this.blink = 1 + Math.random() * 4; this.still = 0; this.talk = 0; this.sleep = 0; this.zz = 0; this.down = 0; this.lean = 0; this.swim = 0;
    this.all = Object.values(this.b); this.rest = this.all.map((q) => q.position.clone()); const n = (re) => Object.keys(this.b).filter((k) => re.test(k)).sort((a, b) => parseInt(a.replace(/\D/g, '')) - parseInt(b.replace(/\D/g, ''))).map((k) => this.b[k]);
    this.seg = n(/^seg\d/); this.tent = n(/^tent\d/); this.tend = n(/^tend\d/); this.fire = n(/^fire\d/); this.mote = n(/^mote\d/); this.charm = n(/^charm\d/); this.plume = n(/^plume/); this.cl = n(/^legL\d/); this.cr = n(/^legR\d/); this.h = m.data.hi[1];
  }
  play(name, o = {}) { this.act = { name, t: 0, d: o.d || DUR[name] || .6, f: o.f }; return this; }
  face(mood, mouth = mood === 2 ? 1 : mood === 3 ? 2 : 0, t = 1) { this.fm = [mood, mouth, t]; }
  r(n, x, y = 0, z = 0) { const q = this.b[n]; if (q) { q.rotation.x += x; q.rotation.y += y; q.rotation.z += z; } }
  p(n, x, y, z = 0) { const q = this.b[n]; if (q) { q.position.x += x; q.position.y += y; q.position.z += z; } }
  // speed in metres a second; the body is `size` metres to one unit
  update(dt, speed = 0) {
    const b = this.b, S = this.size, k = this.kind; this.t += dt; const t = this.t; this.sp = damp(this.sp, speed / S, 12, dt); const v = this.sp, go = min(1, v / .5), run = ss(2.6, 5.5, v);
    for (let i = 0; i < this.all.length; i++) { const q = this.all[i]; q.rotation.set(0, 0, 0); q.position.copy(this.rest[i]); q.scale.set(1, 1, 1); }
    const stride = k === 'biped' ? 1.15 + run * .9 : k === 'quad' ? 1.05 + run * 1.3 : k === 'bird' ? .8 : .9; this.ph += v / stride * TAU * dt; const P = this.ph, s1 = sin(P), c1 = cos(P), br = sin(t * 1.9), air = this.air = damp(this.air, this.swim || this.up ? 1 : 0, 6, dt), slp = this.zz = damp(this.zz, this.sleep, 3, dt), idle = 1 - go;
    this.lk[0] = damp(this.lk[0], clamp(this.look[0], -1.1, 1.1), 7, dt); this.lk[1] = damp(this.lk[1], clamp(this.look[1], -.5, .6), 7, dt); const lx = this.lk[0] * (1 - slp), ly = this.lk[1] * (1 - slp);
    if (b.chest) { b.chest.scale.setScalar(1 + br * .012 * (1 + slp)); } else if (b.hips) b.hips.scale.set(1 - br * .008, 1 + br * .014, 1 - br * .008);
    const headed = k !== 'fish' && k !== 'float' && k !== 'bug' && k !== 'ray'; if (headed) { this.r('head', -ly + sin(t * .9) * .02 * idle + slp * .35, lx * .8 + sin(t * .53) * .06 * idle, sin(t * .7) * .025 * idle + lx * .12); } else { this.r('hips', -ly * .5, lx * .5, 0); }

    if (k === 'model') {
      const root = b.hips, go = min(1, v / .5), run = ss(2.6, 5.5, v);
      if (root) {
        root.position.y += abs(sin(P * 1.15)) * .035 * go * (1 + run) + sin(t * 2.2 + this.ph) * .012 * idle + (this.fly ? .05 + sin(t * 1.7 + this.ph) * .035 : 0);
        root.position.x += sin(P * .65) * .02 * go;
        root.rotation.x += run * .08 + sin(P * 2) * .025 * go;
        root.rotation.z += sin(P * .9) * .045 * go * (1 - run * .4) + sin(t * 1.3 + this.ph) * .014 * idle + slp * .26 + air * .05;
        root.rotation.y += this.lk[0] * .28 + sin(P) * .03 * go;
      }
    } else if (k === 'biped') {
      const A = mix(.55, .95, run) * go; this.r('legL', s1 * A - .1 * run); this.r('legR', -s1 * A - .1 * run); this.r('footL', max(0, -c1) * 1.0 * go * mix(.7, 1.5, run)); this.r('footR', max(0, c1) * 1.0 * go * mix(.7, 1.5, run)); this.p('hips', 0, (abs(c1) * .05 - .015) * go * (1 + run) + br * .004 * idle); this.r('hips', run * .16, s1 * -.1 * go, c1 * .05 * go); this.r('chest', .02 + run * .06, s1 * .16 * go, -c1 * .05 * go); this.r('head', -run * .14, -s1 * .08 * go, 0);
      if (!b.wingL || !this.fly) { const hold = this.hold ? 1 : 0; this.r('armL', -s1 * .75 * go - run * .1, 0, br * .03 * idle - .04 * run); this.r('armR', (s1 * .75 * go - run * .1) * (1 - hold) - hold * .5, 0, -br * .03 * idle + .04 * run); this.r('handL', -run * 1.1 - go * .15); this.r('handR', (-run * 1.1 - go * .15) * (1 - hold) - hold * .9); }
      if (slp > .01) { this.p('hips', 0, -.05 * slp); this.r('chest', .18 * slp); }
      if (b.wingL) { const f = air; this.r('wingL', 0, (.95 - .8 * f), -.25 * (1 - f) + sin(t * 16) * .7 * f); this.r('wingR', 0, -(.95 - .8 * f), .25 * (1 - f) - sin(t * 16) * .7 * f); }
      if (this.swim) { const w = air; this.r('hips', .9 * w); this.r('head', -.8 * w); this.r('armL', -1.9 * w + sin(t * 4) * .6 * w, 0, .6 * w * cos(t * 4)); this.r('armR', -1.9 * w - sin(t * 4) * .6 * w, 0, .6 * w * cos(t * 4)); this.r('legL', sin(t * 7) * .4 * w); this.r('legR', -sin(t * 7) * .4 * w); }
    } else if (k === 'quad') {
      const A = mix(.5, .85, run) * go, g = run * .5, fl = sin(P), fr = sin(P + PI * (1 - g * 1.5)), bl = sin(P + PI * (1 - g * .2)), bR = sin(P + g * .9);
      const leg = (n, s, ph) => { this.r('leg' + n, s * A * (n[0] === 'B' ? 1 : 1)); this.r('foot' + n, max(0, cos(ph)) * -.9 * go * mix(.7, 1.3, run) * (n[0] === 'F' ? -1 : -1) * -1); };
      leg('FL', fl, P); leg('FR', fr, P + PI * (1 - g * 1.5)); leg('BL', bl, P + PI * (1 - g * .2)); leg('BR', bR, P + g * .9);
      this.p('hips', 0, (abs(s1) * .03 * (1 - run) + (sin(P + .8) * .5 + .5) * .13 * run) * go + br * .004 * idle); this.r('hips', sin(P) * .14 * run * go, 0, c1 * .03 * go * (1 - run)); this.r('chest', -sin(P) * .18 * run, 0, -c1 * .03 * go); this.r('head', sin(P + .7) * .06 * go + .06 * run, 0, 0);
      if (slp > .01) { this.p('hips', 0, -this.rest0('legFL') * .45 * slp); for (const n of ['FL', 'FR']) this.r('leg' + n, -1.25 * slp); for (const n of ['BL', 'BR']) this.r('leg' + n, 1.1 * slp); this.r('head', .1 * slp, .4 * slp); }
      if (this.swim) { const w = air; for (const [n, q] of [['FL', 0], ['FR', PI], ['BL', PI], ['BR', 0]]) this.r('leg' + n, sin(t * 6 + q) * .6 * w); this.r('hips', -.12 * w); }
      if (b.trunk) { this.r('trunk', sin(t * 1.3) * .12 - go * .1, sin(t * .8) * .15); }
    } else if (k === 'bird') {
      const f = this.fly ? 1 : air, glide = .5 + .5 * sin(t * .7), fl = sin(t * (9 / (S ** .5))) * (this.fly && go > .5 ? .35 + .45 * (1 - glide) : .75); this.r('legL', s1 * .8 * go * (1 - f) + .9 * f); this.r('legR', -s1 * .8 * go * (1 - f) + .9 * f); this.p('hips', 0, abs(c1) * .035 * go * (1 - f) + f * (.1 - fl * .05)); this.r('hips', .05 * go + f * .25, 0, s1 * .07 * go * (1 - f)); this.r('head', -f * .25 + max(0, sin(P * 2)) * .1 * go, 0, 0); this.p('head', 0, 0, sin(P * 2) * .03 * go * (1 - f));
      const fold = 1 - f, fid = max(0, sin(t * .37 + 1) - .93) * 7 * idle; this.r('wingL', .1 * fold, 1.18 * fold, -.95 * fold * .55 + fl * f + fid * sin(t * 24) * .25); this.r('wingR', .1 * fold, -1.18 * fold, .95 * fold * .55 - fl * f - fid * sin(t * 24) * .25); if (slp > .01) { this.p('hips', 0, -.05 * slp); this.r('head', .15 * slp, .9 * slp); }
    } else if (k === 'fish') {
      const w = t * 3 + P * .6, a = .16 + .2 * go; this.p('hips', 0, sin(t * 1.6) * .03); this.r('hips', 0, sin(w) * a * .4, sin(t * 1.1) * .04); this.r('tail', 0, sin(w - .9) * a * 1.3); this.r('tail2', 0, sin(w - 1.7) * a * 1.7); this.r('head', 0, -sin(w) * a * .3); this.r('finL', 0, sin(t * 3.4) * .2, sin(t * 3.4) * .35); this.r('finR', 0, -sin(t * 3.4) * .2, -sin(t * 3.4) * .35); this.r('lure', sin(t * 2) * .15 - go * .3, 0, sin(t * 1.4) * .2);
    } else if (k === 'ray') {
      const w = t * 2.2 + P * .3; this.p('hips', 0, sin(w) * .035); this.r('wingL', 0, 0, sin(w - .6) * .38); this.r('wingR', 0, 0, -sin(w - .6) * .38); this.r('hips', -sin(w) * .06, 0, sin(t * .7) * .06); this.r('tail', sin(t * 1.7) * .15, sin(t * 1.3) * .25); this.r('tail2', sin(t * 1.7 - 1) * .2, sin(t * 1.3 - 1) * .35);
    } else if (k === 'bug') {
      const w = /gauze/.test(this.m.id || '') || !b.legL ? 1 : 1, hz = this.m.data.slowWing ? 9 : 30; this.p('hips', 0, sin(t * 2.1) * .05); this.r('hips', go * .22 + sin(t * 1.7) * .03, 0, sin(t * 1.3) * .06); const f = sin(t * hz) * .6 * w; this.r('wingL', 0, 0, f); this.r('wingR', 0, 0, -f); this.r('tail', sin(t * 2.4) * .12); this.r('tail2', sin(t * 2.4 - .8) * .14); for (const n of ['legL', 'legR', 'armL', 'armR']) this.r(n, sin(t * 2.6 + (n[3] === 'L' ? 0 : 1)) * .1 + go * .3);
    } else if (k === 'float') {
      this.p('hips', 0, sin(t * 1.5) * .045); this.r('hips', go * .2 + sin(t * 1.1) * .03, 0, sin(t * .9) * .05); const pu = sin(t * 2.4); if (this.tent.length) { b.hips.scale.set(1 + pu * .025, 1 - pu * .03, 1 + pu * .025); } this.tent.forEach((q, i) => { const a = i / this.tent.length * TAU; q.rotation.x += sin(t * 2 + i * 1.3) * .16 - go * .35; q.rotation.z += cos(t * 1.7 + i) * .16; }); this.tend.forEach((q, i) => { q.rotation.x += sin(t * 2 + i * 1.3 - 1.1) * .28 - go * .3; q.rotation.z += cos(t * 1.7 + i - 1.1) * .24; });
      if (b.wingL) { const f = sin(t * 13 / max(.8, S ** .4)); this.r('wingL', 0, 0, f * .75); this.r('wingR', 0, 0, -f * .75); this.p('hips', 0, -f * .03); } this.r('armL', sin(t * 1.4) * .15, 0, .12 + sin(t * 1.2) * .12); this.r('armR', sin(t * 1.4 + 1) * .15, 0, -.12 - sin(t * 1.2 + 1) * .12); this.r('clap', sin(t * 2.2) * .3, 0, cos(t * 1.8) * .3); this.r('lid', -max(0, sin(t * .8)) * .25); this.r('stem', sin(t * 1.2) * .1);
    } else if (k === 'snake') {
      const n = this.seg.length; for (let i = 0; i < n; i++) { const u = i / n; this.seg[i].rotation.y += sin(t * 1.4 - i * .75 + P * 2) * (.05 + .12 * go) * (1 - u * .2); } this.r('head', sin(t * 1.5) * .05, -sin(t * 1.4 + P * 2) * .1);
    } else if (k === 'sea') { const n = this.seg.length; this.p('hips', 0, sin(t * 1.3) * .035); for (let i = 1; i < n; i++) this.seg[i].rotation.x += sin(t * 1.7 - i * .6) * .05 * (n > 8 ? 1 : .8); this.r('finL', 0, sin(t * 2) * .1, sin(t * 2) * .3); this.r('finR', 0, -sin(t * 2) * .1, -sin(t * 2) * .3); this.r('hips', go * .15);
    } else if (k === 'crawl') { const n = this.seg.length, w = P * 2.2 + t * .8; for (let i = 0; i < n; i++) { this.seg[i].position.y += max(0, sin(w - i * 1.1)) * (.008 + .05 * go); this.seg[i].rotation.x += sin(w - i * 1.1) * (.02 + .1 * go); }
    } else if (k === 'crab') { const W = P * 2.6; const leg = (l, s) => l.forEach((q, i) => { const a = W + i * 2.1 + (s > 0 ? 0 : PI); q.rotation.y += sin(a) * .35 * go; q.rotation.z += s * max(0, cos(a)) * .3 * go; }); leg(this.cl, 1); leg(this.cr, -1); this.p('hips', 0, br * .012 + abs(sin(W)) * .015 * go); this.r('hips', 0, 0, sin(W * .5) * .04 * go); this.r('armL', sin(t * 1.5) * .07, 0, sin(t * 1.1) * .06); this.r('armR', sin(t * 1.5 + 2) * .07, 0, -sin(t * 1.1 + 2) * .06); if (b.gear) b.gear.rotation.z += Math.floor(t) * TAU / 8 + ss(0, .12, t % 1) * TAU / 8;
    } else { // pods, stones, snails, seals: they hop, shuffle or slide
      const hop = k === 'stack' || k === 'pod', j = hop ? abs(sin(P * 1.3)) * go : 0, q = hop ? (1 - j) * go * .14 : 0; this.p('hips', 0, j * .2 + br * .005); if (b.hips) b.hips.scale.set(1 + q * .6, 1 - q, 1 + q * .6); if (!hop) { const w = sin(P * 1.6); this.r('hips', w * .07 * go, 0, w * .05 * go); this.r('chest', -w * .1 * go); this.r('shell', 0, 0, sin(t * 1.2) * .03 + w * .05 * go); this.r('finL', 0, w * .5 * go, -.1 * go); this.r('finR', 0, w * .5 * go, .1 * go); this.r('armL', 0, w * .5 * go); this.r('armR', 0, w * .5 * go); } this.r('head', 0, 0, sin(t * 1.1) * .04 + (hop ? sin(P * 1.3) * .08 * go : 0)); }
    // tails, ears, fires, charms: always a little alive
    if (k !== 'fish' && k !== 'ray' && k !== 'bug') { const w = this.wag ? 9 : 2.1, a = this.wag ? .5 : .14; this.r('tail', (k === 'bird' ? 0 : sin(t * 1.3) * .06 - run * .2), sin(t * w) * a * (k === 'bird' ? .5 : 1)); this.r('tail2', sin(t * 1.3 - .7) * .08, sin(t * w - .8) * a * 1.3); }
    const ea = max(0, sin(t * .83 + this.m.data.big) - .94) * 10, eb = max(0, sin(t * .61 + 2) - .95) * 12; this.r('earL', s1 * .05 * go - run * .3 - slp * .3, 0, sin(t * 30) * .12 * ea - slp * .2); this.r('earR', s1 * .05 * go - run * .3 - slp * .3, 0, sin(t * 30) * .12 * eb + slp * .2);
    this.fire.forEach((q, i) => { const f = sin(t * 11 + i * 2) * .5 + sin(t * 17 + i) * .5; q.scale.set(1 - f * .07, 1 + f * .16, 1 - f * .07); q.rotation.z += sin(t * 5 + i) * .12; q.rotation.x += -run * .5 - go * .15; }); this.charm.forEach((q, i) => { q.rotation.z += sin(t * 2.6 + i * .8) * (.12 + go * .2); }); this.plume.forEach((q, i) => { q.rotation.x += sin(t * 1.6 + i) * .09; q.rotation.y += sin(t * 1.2 + i * 1.4) * .14; }); if (this.mote.length) for (const q of this.mote) q.rotation.z += t * .35; this.r('bud', sin(t * 2.3) * .2, 0, sin(t * 1.9) * .2);

    this.acts(dt); const sh = this.h;
    if (this.down) { const d = ss(0, 1, this.down); this.m.group.rotation.z = d * 1.35 * (this.fly || k === 'fish' ? .8 : 1); this.m.group.position.y = (this.y0 || 0) + d * sh * .16 * S; } else if (this.m.group.rotation.z) { this.m.group.rotation.z = 0; }
    // eyes: blink now and then
    if (this.m.fm) { this.blink -= dt; if (this.blink < -.12) this.blink = 1.6 + Math.random() * 4; let e = this.blink < 0 ? 1 : 0, mo = 0; if (this.mood) { e = this.mood; mo = this.mouth; } if (this.fm) { e = this.fm[0]; mo = this.fm[1]; if ((this.fm[2] -= dt) <= 0) this.fm = null; } if (slp > .5 || this.down > .4) { e = this.down > .4 ? 3 : 1; mo = 0; } if (this.talk > 0) { this.talk -= dt; mo = sin(t * 19) + sin(t * 31) > 0 ? 1 : 0; } const u = this.m.fm.uniforms.uMood.value; u.x = e; u.y = mo; }
  }
  rest0(n) { return this.b[n] ? this.m.data.bones.find((q) => q.n === n).at[1] : .2; }
  acts(dt) {
    const a = this.act, b = this.b; if (!a) return; a.t += dt; const u = min(1, a.t / a.d), e = sin(u * PI), n = a.name, k = this.kind, t = this.t, root = b.hips || this.all[0]; const up = (y, z = 0) => { root.position.y += y; root.position.z += z; }, sq = (q) => { root.scale.x *= 1 + q * .5; root.scale.y *= 1 - q; root.scale.z *= 1 + q * .5; };
    if (n === 'attack') { const w = ss(0, .3, u) * (1 - ss(.3, .42, u)), h = ss(.3, .46, u) * (1 - ss(.6, 1, u)); up(h * .12 - w * .06, -w * .16 + h * .55); root.rotation.x += -w * .3 + h * .35; sq(w * .14 - h * .08); this.r('armL', -w * .6 - h * 1.5); this.r('armR', -w * .6 - h * 1.5); this.r('head', -w * .2 + h * .1); this.r('wingL', 0, -h * .8, h * .8); this.r('wingR', 0, h * .8, -h * .8); this.r('tail', h * .5); if (u > .3 && u < .7) this.fm = [3, 1, .05]; else if (u < .3) this.fm = [3, 2, .05]; }
    else if (n === 'cast') { const w = ss(0, .35, u) * (1 - ss(.45, .6, u)), h = ss(.45, .62, u) * (1 - ss(.75, 1, u)), q = u > .45 && u < .85 ? sin(t * 40) * .012 : 0; up(w * .04 + h * .07 + q); sq(w * .1 - h * .12); this.r('chest', w * .15 - h * .25); this.r('head', w * .25 - h * .45); this.r('armL', -h * .5, 0, h * 1.1); this.r('armR', -h * .5, 0, -h * 1.1); this.r('wingL', 0, -h * 1, h * .6); this.r('wingR', 0, h * 1, -h * .6); this.r('tail', h * .5); for (const s of this.seg) s.rotation.x -= h * .03; this.fm = [u > .45 && u < .9 ? 2 : 1, u > .45 && u < .9 ? 1 : 0, .05]; }
    else if (n === 'hurt') { up(e * .04, -e * .18); root.rotation.x -= e * .3; root.rotation.z += sin(u * 26) * .1 * (1 - u); this.r('head', -e * .25); this.fm = [3, 2, .1]; }
    else if (n === 'happy') { const h = abs(sin(u * PI * 3)) * (1 - u * .3); up(h * .17); sq((1 - h) * .1 * (1 - u)); root.rotation.y += sin(u * TAU) * .3; this.r('armL', 0, 0, h * 1.6); this.r('armR', 0, 0, -h * 1.6); this.r('wingL', 0, -h, sin(t * 26) * .5 * h); this.r('wingR', 0, h, -sin(t * 26) * .5 * h); this.r('tail', .2, sin(t * 16) * .5); this.r('head', -.15 * e); this.fm = [2, 1, .1]; }
    else if (n === 'hop') { up(e * .28); sq(-e * .07); this.r('armL', 0, 0, e * .9); this.r('armR', 0, 0, -e * .9); this.r('wingL', 0, -e, e * .6); this.r('wingR', 0, e, -e * .6); }
    else if (n === 'land') sq(e * .2);
    else if (n === 'faint') this.down = u;
    else if (n === 'eat') { const q = ss(0, .2, u) * (1 - ss(.85, 1, u)); this.r('head', q * .4 + sin(t * 16) * .08 * q); this.r('chest', q * .2); this.fm = [u > .7 ? 2 : 1, sin(t * 16) > 0 ? 1 : 0, .1]; }
    else if (n === 'shake') { root.rotation.y += sin(u * 30) * .14 * (1 - u); this.r('head', 0, sin(u * 30 + 1) * .2 * (1 - u)); }
    else if (n === 'pet') { const q = ss(0, .15, u) * (1 - ss(.85, 1, u)); this.r('head', .1 * q, sin(t * 5) * .15 * q, .22 * q); root.rotation.z += sin(t * 5) * .05 * q; sq(.05 * q); this.r('tail', 0, sin(t * 15) * .6 * q); this.fm = [2, 3, .1]; }
    else if (n === 'wave') { const q = ss(0, .15, u) * (1 - ss(.85, 1, u)); this.r('armR', -.2 * q, 0, -2.5 * q); this.r('handR', 0, 0, sin(t * 11) * .45 * q); this.fm = [2, 1, .1]; }
    else if (n === 'toss') { const w = ss(0, .4, u) * (1 - ss(.4, .58, u)), h = ss(.4, .6, u) * (1 - ss(.7, 1, u)); this.r('armR', w * 1.9 - h * 2.1, 0, -w * .5); this.r('handR', -w * 1.1 - h * .2); this.r('chest', -w * .15 + h * .25, -w * .5 + h * .45); this.r('hips', 0, -w * .2 + h * .2); this.r('legL', -w * .2 - h * .35); this.r('legR', h * .35); }
    else if (n === 'nod') this.r('head', e * .18 + sin(u * PI * 4) * .12);
    else if (n === 'no') this.r('head', 0, sin(u * PI * 5) * .4 * (1 - u * .5));
    else if (n === 'ring') { const q = ss(0, .2, u) * (1 - ss(.8, 1, u)); this.r('armR', -2.4 * q, 0, sin(t * 14) * .3 * q); this.r('armL', -2.0 * q, 0, .2 * q); }
    else if (n === 'grow') { root.scale.multiplyScalar(1 + sin(u * 40) * .05); }
    if (u >= 1) { this.act = null; if (n !== 'faint') this.down = 0; a.f?.(); }
  }
}
export const wake = (an) => { an.down = 0; an.act = null; an.m.group.rotation.z = 0; };
