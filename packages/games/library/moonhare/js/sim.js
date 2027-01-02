// The world's rules: how Tansy moves and what everything does to her. Runs without a page, so a
// level can be played from Node (see bot.js). A level describes itself through the builder in
// build.js; what the page should show or sound comes out as `say(name, …)` events.
import { V, Q, Solid, Field, facing, clamp, lerp, ss, rng } from './solid.js';
import { foe, stepFoe, hitFoe, FOES } from './foes.js';
const { abs, max, min, hypot, sqrt, sin, cos, PI, floor, random, exp } = Math;
const A = new V(), B = new V(), C = new V(), D = new V(), E = new V(), G = new V(), N = new V(), R1 = new Q(), R2 = new Q();

// Every number that decides how she feels to move.
export const FEEL = {
  run: 7.4, accel: 46, turn: 78, stop: 44, air: 24, iceAccel: 11, iceStop: 2.5,
  jump: 11, rise: 25, cut: 52, fall: 31, drop: 23, coyote: .11, buffer: .14,
  flutter: 7.2, glideFall: 2.4, glide: .95, dash: 14.5, dashFor: .3, dashRest: .18, leapUp: 8.8, leap: 13.6, thump: 32, hang: .13, super: 16.2, superIn: .24, wallOut: 8.2, wallUp: 10.8,
  r: .36, tall: 1.05, magnet: 1.9,
};
const F = FEEL;

export class World {
  constructor() {
    this.t = 0; this.solids = []; this.fields = []; this.things = []; this.foes = []; this.decor = []; this.tags = {}; this.events = []; this.shots = []; this.waves = []; this.boss = null; this.berries = 0; this.total = 0; this.time = 0; this.running = false; this.hits = 0; this.falls = 0; this.got = { bell: false, hidden: false };
    this.h = { p: new V(), v: new V(), up: new V(0, 1, 0), see: new V(0, 1, 0), face: new V(0, 0, 1), st: 'air', t: 0, g: null, gn: new V(0, 1, 0), f: null, hp: 4, inv: 0, air: 0, buf: 0, dbuf: 0, flut: false, glide: 0, gliding: false, dash: 0, rest: 0, land: 0, lock: 0, wall: 0, wn: new V(), wasWall: null, power: null, powerT: 0, fuel: 1, lost: 0, drift: new V(), speed: 0, high: 0, stun: 0, leap: false, chain: 0, chainT: 0, near: null };
    this.spot = null; this.R = rng(5);
  }
  say(name, o) { this.events.push({ name, ...o }); }

  // ——— tags: a thing can wait (`need`) until everything carrying a tag has been done ———
  count(tag) { if (tag) (this.tags[tag] ||= { need: 0, got: 0 }).need++; }
  did(tag, p) { if (!tag) return; const k = this.tags[tag]; if (!k || k.done) return; k.got++; this.say('progress', { tag, got: k.got, need: k.need, p }); if (k.got >= k.need) { k.done = true; this.say('done', { tag, p }); for (const o of [...this.solids, ...this.things, ...this.foes]) { if (o.need === tag) { o.off = false; o.born = this.t; this.say('appear', { o, p: o.pos || o.p }); } if (o.until === tag) { o.off = true; o.born = this.t; } } } }
  undo(tag) { const k = this.tags[tag]; if (k && !k.done) k.got = max(0, k.got - 1); }

  // ——— one step ———
  step(dt, inp) {
    this.t += dt; const h = this.h; if (this.running && h.st !== 'win') this.time += dt;
    this.moveSolids(dt); this.hero(dt, inp); for (const o of this.things) if (!o.off && !o.gone) this.thing(o, dt, inp); for (const f of this.foes) if (!f.off) stepFoe(this, f, dt);
    this.each?.(dt); this.stepShots(dt); this.stepWaves(dt); this.boss?.step(dt);
  }
  moveSolids(dt) {
    const t = this.t; for (const s of this.solids) {
      if (s.beat !== undefined) { const k = (t / BEAT) % 2; s.on = (k < 1) === (s.beat === 0) ? 1 : 0; }
      if (s.echo) { const h = this.h; s.on = h.power === 'echo' && s.pos.distanceTo(h.p) < 15 ? 1 : 0; }
      if (s.off !== undefined) s.on = s.off ? 0 : 1;
      if (!s.moves) continue; s.was.copy(s.pos); s.wasQ.copy(s.q);
      if (s.move) { const m = s.move, n = m.path.length, hold = m.hold ?? .15, loop = m.loop ? n : n - 1, span = m.loop ? n : (n - 1) * 2; let k = m.need && !this.tags[m.need]?.done ? 0 : ((t / m.time + (m.ph || 0)) % span + span) % span; if (!m.loop && k > n - 1) k = span - k; const i = min(floor(k), loop - 1 < 0 ? 0 : loop - 1), u = m.even ? k - i : ss(hold, 1 - hold, k - i); s.pos.copy(m.path[i % n]).lerp(m.path[(i + 1) % n], u); }
      if (s.orbit) { const o = s.orbit; R1.setFromAxisAngle(o.axis, (t * o.speed + (o.ph || 0)) % (2 * PI)); s.pos.copy(s.home).sub(o.c).applyQuaternion(R1).add(o.c); if (o.face) s.q.copy(R1).multiply(s.q0); }
      if (s.spin) { const o = s.spin; let a = t * o.speed + (o.ph || 0); if (o.step) { const k = t / o.every; a = (floor(k) + ss(.72, 1, k % 1)) * o.step; } R1.setFromAxisAngle(o.axis, a % (2 * PI)); s.q.copy(s.q0).premultiply(R1); }
      if (s.fall) { const f = s.fall; if (f.t > 0) { f.t += dt; const k = f.t - f.wait; if (k > 0) { s.pos.copy(s.home).addScaledVector(f.up, -9 * k * k); if (k > 1.6) s.on = 0; if (k > 3.6) { f.t = 0; s.on = 1; s.pos.copy(s.home); s.was.copy(s.pos); s.grow = this.t; this.say('return', { s }); } } else s.pos.copy(s.home).addScaledVector(f.up, sin(f.t * 60) * .03); } else if (this.h.g === s && this.h.st !== 'air') { f.t = .001; this.say('crumble', { p: s.pos }); } }
      s.iq.copy(s.q).invert(); s.v.copy(s.pos).sub(s.was).divideScalar(dt || 1); if (s.v.lengthSq() > 3600) s.v.set(0, 0, 0);
      if (s.spin || s.orbit?.face) { R1.copy(s.wasQ).invert().premultiply(s.q); if (R1.w < 0) R1.set(-R1.x, -R1.y, -R1.z, -R1.w); s.spinV.set(R1.x, R1.y, R1.z).multiplyScalar(2 / (dt || 1)); }
    }
  }
  // The field that holds a point, leaning towards the one that already did.
  pull(p, was) { let best = null, bd = 1.0001, br = -1; for (const f of this.fields) { let d = f.depth(p); if (d > 1) continue; if (f === was) d = d * .8 - .02; if (f.rank > br || (f.rank === br && d < bd)) { best = f; bd = d; br = f.rank; } } return best; }
  near(p, r, out = []) { out.length = 0; for (const s of this.solids) { if (!s.on || s.ghost) continue; const k = s.reach + r; if (s.pos.distanceToSquared(p) < k * k) out.push(s); } return out; }
  sd(p, skip) { let d = 1e9; for (const s of this.solids) { if (!s.on || s.ghost || s === skip) continue; if (s.reach < 1e8 && s.pos.distanceTo(p) - s.reach > d) continue; d = min(d, s.sd(p)); } return d; }

  // ——— Tansy ———
  hero(dt, inp) {
    const h = this.h; h.t += dt; h.inv = max(0, h.inv - dt); h.chainT = max(0, h.chainT - dt); if (!h.chainT) h.chain = 0;
    if (h.power && (h.powerT -= dt) <= 0) { h.power = null; this.say('powerout'); }
    h.buf = inp.jumpP ? F.buffer : max(0, h.buf - dt); h.dbuf = inp.dashP ? F.buffer : max(0, h.dbuf - dt); inp.jumpP = inp.dashP = false;
    if (h.st === 'fly') return this.fly(dt); if (h.st === 'ride') return this.ride(dt, inp); if (h.st === 'win') return this.rest(dt); if (h.st === 'dead') { if (h.t > 1.5) this.back(); else this.rest(dt); return; } if (h.st === 'held') { h.v.set(0, 0, 0); return; }
    // which way is down
    const f = this.pull(h.p, h.f), old = B.copy(h.up); if (f) { f.up(h.p, A); if (f === h.f) { R1.setFromUnitVectors(old, A); h.v.applyQuaternion(R1); h.face.applyQuaternion(R1); } h.up.copy(A); h.f = f; h.lost = 0; } else { h.lost += dt; if (h.lost > 1.1) return this.lose(); }
    const up = h.up; h.face.addScaledVector(up, -h.face.dot(up)); if (h.face.lengthSq() < 1e-6) h.face.copy(C.set(.31, .5, .8).addScaledVector(up, -C.dot(up))); h.face.normalize();
    // what she stands on carries her
    const ground = h.g; if (ground && ground.on) { if (ground.moves || ground.belt) { ground.drift(h.p, h.drift); if (ground.belt) h.drift.add(C.copy(ground.belt).applyQuaternion(ground.q)); h.p.addScaledVector(h.drift, dt); const w = ground.spinV.dot(up); if (w) h.face.applyAxisAngle(up, w * dt); } else h.drift.set(0, 0, 0); }
    let vu = h.v.dot(up); const vt = D.copy(h.v).addScaledVector(up, -vu), want = E.copy(inp.move); want.addScaledVector(up, -want.dot(up)); let wl = want.length(); if (wl > 1e-3) want.multiplyScalar(1 / wl); wl = min(1, wl); if (wl < .12) wl = 0; if (h.stun > 0) { h.stun -= dt; wl = 0; } if (h.lock > 0) { h.lock -= dt; wl *= .15; }
    const on = !!ground, slick = on && ground.slick, wet = on && (ground.wet || ground.tide && h.p.distanceTo(ground.pos) < ground.tide - .12); if (wet !== h.wet) { h.wet = wet; if (wet) this.say('splash', { p: h.p }); } if (on) { h.air = 0; h.flut = false; h.fuel = 1; h.leap = false; h.wasWall = null; } else h.air += dt; h.rest = max(0, h.rest - dt); h.land += dt; h.wall = max(0, h.wall - dt);

    // a jump, a leap out of a dash, a kick off a wall, or a flutter
    if (h.buf > 0 && h.stun <= 0 && h.st !== 'thump') {
      if (on || h.air < F.coyote && h.st !== 'air2') {
        h.buf = 0; const moving = ground ? ground.drift(h.p, C) : C.set(0, 0, 0); const sup = h.pound && h.land < F.superIn;
        if (sup) { vu = F.super; this.say('super', { p: h.p }); h.pound = false; } else if (h.dash > 0 || vt.length() > F.run * 1.28) { vu = F.leapUp; vt.copy(h.face).multiplyScalar(F.leap); h.leap = true; this.say('leap', { p: h.p }); } else { vu = F.jump; this.say('jump', { p: h.p }); }
        const mu = moving.dot(up); vt.add(moving.addScaledVector(up, -mu)); vu += max(0, mu); h.st = 'air2'; h.g = null; h.dash = 0; h.cut = !sup; h.air = F.coyote; h.hop = this.t;
      } else if (h.wall > 0 && h.wasWall !== h.wallS) { h.buf = 0; vu = F.wallUp; vt.copy(h.wn).addScaledVector(up, -h.wn.dot(up)).normalize().multiplyScalar(F.wallOut); h.face.copy(vt).normalize(); h.wasWall = h.wallS; h.flut = false; h.leap = false; h.cut = true; h.lock = .12; this.say('kick', { p: h.p, n: h.wn }); h.hop = this.t; } else if (!h.flut && h.power !== 'puff') { h.buf = 0; h.flut = true; h.glide = F.glide; vu = max(F.flutter, min(vu * .4 + F.flutter, 9.5)); h.leap = false; h.cut = false; this.say('flutter', { p: h.p }); }
    }
    // a dash on the ground, a thump in the air
    if (h.dbuf > 0 && h.stun <= 0) {
      if (on && h.rest <= 0 && h.dash <= 0) { h.dbuf = 0; h.dash = F.dashFor; if (wl) h.face.copy(want); this.say('dash', { p: h.p }); } else if (!on && h.st !== 'thump' && h.air > .05) { h.dbuf = 0; h.st = 'thump'; h.t = 0; h.glide = 0; vt.set(0, 0, 0); vu = 0; this.say('windup', { p: h.p }); }
    }
    if (h.dash > 0 && on) { h.dash -= dt; if (wl) { const a = clamp(C.crossVectors(h.face, want).dot(up) * 7, -3.4, 3.4); h.face.applyAxisAngle(up, a * dt); } vt.copy(h.face).multiplyScalar(F.dash); if (h.dash <= 0) h.rest = F.dashRest; }
    else {
      const top = (wet ? .72 : 1) * F.run * wl, sp = vt.length(); let k;
      if (on) { const fast = sp > F.run * 1.05; k = slick ? (wl ? F.iceAccel : F.iceStop) : fast ? 26 : wl ? (vt.dot(want) < sp * .3 ? F.turn : F.accel) : F.stop; C.copy(want).multiplyScalar(top); } else { k = F.air * (h.leap ? .62 : 1) * (wl ? 1 : h.leap ? .25 : .55); C.copy(want).multiplyScalar(wl ? max(top, h.leap ? min(sp, F.leap) * max(.4, vt.dot(want) / (sp || 1)) : top) : 0); }
      const d = C.sub(vt), l = d.length(), q = k * dt; vt.addScaledVector(d, l > q ? q / l : 1);
      if (wl && (on || !h.leap)) { const a = Math.atan2(C.crossVectors(h.face, want).dot(up), h.face.dot(want)), m = (on ? 16 : 9) * dt; h.face.applyAxisAngle(up, clamp(a, -m * max(1, abs(a)), m * max(1, abs(a)))); }
    }
    // rise and fall
    if (!h.g) {
      h.gliding = false; if (h.st === 'thump') { if (h.t < F.hang) vu = 0; else vu = -F.thump; }
      else {
        const hold = inp.jump; let g = vu > 0 ? (hold || !h.cut ? F.rise : F.cut) : F.fall, cap = F.drop;
        if (h.power === 'puff' && hold && h.fuel > 0) { vu = min(5.4, vu + 46 * dt); g = 0; h.fuel -= dt / 2.6; h.gliding = true; } else if (h.flut && hold && vu < 0 && h.glide > 0) { h.glide -= dt; cap = F.glideFall; g = 14; h.gliding = true; } else if (h.power === 'puff' && hold) { cap = 3; h.gliding = true; }
        if (h.wall > .05 && vu < 0 && wl && want.dot(h.wn) < -.3) { cap = min(cap, 5.5); h.slide = true; } else h.slide = false;
        if (h.draft) { vu = min(h.draft, vu + (g + 34) * dt); h.draft = 0; h.flut = false; } vu = max(-cap, vu - g * dt);
      }
    } else { vu = 0; h.slide = h.gliding = false; }
    h.v.copy(vt).addScaledVector(up, vu); h.speed = vt.length(); h.want = wl;
    // go, in pieces no longer than she is thick
    const dist = h.v.length() * dt, n = max(1, Math.ceil(dist / .25)); const was = on; h.g = null; h.squash = 0; const fallv = vu; const list = this.near(h.p, 3 + dist, this._near ||= []);
    for (let i = 0; i < n; i++) { h.p.addScaledVector(h.v, dt / n); this.touch(h, list, was, vu); }
    if (was && !h.g && h.st !== 'air2') { // keep to the ground over bumps and round small worlds
      const c = A.copy(h.p).addScaledVector(up, F.r); let bs = null, bd = .42; for (const s of list) { if (s.thru && s.sd(c) < 0) continue; const d = s.sd(c) - F.r; if (d < bd && d > -.2) { s.normal(c, N); if (N.dot(up) > .6) { bs = s; bd = d; h.gn.copy(N); } } }
      if (bs) { h.p.addScaledVector(up, -bd / max(.6, h.gn.dot(up))); h.g = bs; }
    }
    if (h.g) this.grounded(h, was, fallv); else if (h.st !== 'thump' && h.st !== 'air2') h.st = 'air'; if (h.st === 'air2' && h.air > F.coyote + .05) h.st = 'air';
    h.v.addScaledVector(up, 0); h.see.lerp(up, 1 - exp(-dt * 14)).normalize(); if (h.see.dot(up) < -.9) h.see.addScaledVector(h.face, .2).normalize(); if (h.near && h.near.p.distanceTo(h.p) > 3.4) { h.near = null; this.say('hush'); }
  }
  touch(h, list, was, vu0) {
    const up = h.up, c = A; let floor = false, ceil = false;
    for (let it = 0; it < 3; it++) { let any = false;
      for (const s of list) { if (!s.on) continue; c.copy(h.p).addScaledVector(up, F.r); let d = s.sd(c) - F.r; if (s.thru) { s.drift(h.p, C); if (h.v.dot(up) - C.dot(up) > .4 || d < -F.r - .12) continue; }
        if (d < 0) { s.normal(c, N); const nu = N.dot(up); any = true; h.p.addScaledVector(N, -d); if (nu > .6) { if (h.v.dot(up) > 2 && h.v.dot(N) > .8 && !s.moves) continue; h.g = s; h.gn.copy(N); floor = true; const q = h.v.dot(up); if (q < 0) h.v.addScaledVector(up, -q); } else { const q = h.v.dot(N); if (q < 0) h.v.addScaledVector(N, -q); if (nu > -.35 && nu < .45 && !s.slip) { h.wall = .13; h.wn.copy(N); h.wallS = s; if (h.dash > .05 && h.face.dot(N) < -.75) { h.dash = 0; h.rest = .3; h.v.copy(N).multiplyScalar(4); this.say('bonk', { p: h.p }); } } } this.contact(h, s, N); }
        c.copy(h.p).addScaledVector(up, F.tall - .3); d = s.sd(c) - .3; if (d < 0 && !s.thru) { s.normal(c, N); const nu = N.dot(up); if (nu < -.5) { ceil = true; h.p.addScaledVector(N, -d); const q = h.v.dot(N); if (q < 0) h.v.addScaledVector(N, -q * (h.st === 'thump' ? 0 : 1)); if (h.v.dot(up) > 0) h.v.addScaledVector(up, -h.v.dot(up)); this.contact(h, s, N); } else { h.p.addScaledVector(N, -d); const q = h.v.dot(N); if (q < 0) h.v.addScaledVector(N, -q); } any = true; if (floor && ceil && (s.moves || h.g?.moves)) h.squash++; } }
      if (!any) break; }
    if (h.squash > 2) { h.squash = 0; this.hurt(null, 1); this.lose(true); }
  }
  contact(h, s, n) { // what the thing itself does to her
    if (s.hot && h.power !== 'cinder') { if (h.st === 'dead') return; h.g = null; const k = h.v.dot(h.up); h.v.addScaledVector(h.up, 14 - k); h.st = 'air2'; h.air = 1; h.cut = false; h.flut = false; h.inv = h.inv > 1.2 ? h.inv : 0; if (!h.inv) { this.hurt(null, 1, true); this.say('burn', { p: h.p }); } return; }
    if (s.sharp) { this.hurt(s.pos, 1); return; } if (s.onTouch) s.onTouch(this, h, n);
  }
  grounded(h, was, vu) {
    const s = h.g; if (!was) { h.land = 0; h.pound = false; h.high = -vu;
      if (s.drum && vu < -.5) { const big = h.st === 'thump'; h.g = null; h.v.addScaledVector(h.up, s.drum * (big ? 1.3 : 1) - h.v.dot(h.up)); h.st = 'air2'; h.air = 1; h.cut = false; h.flut = false; h.leap = false; s.beatT = this.t; this.say('drum', { p: h.p, s, big }); return; }
      if (h.st === 'thump') { h.pound = true; h.lock = .2; h.v.set(0, 0, 0); this.shock(h.p, 3.3); this.say('thump', { p: h.p, up: h.up }); } else this.say('land', { p: h.p, hard: clamp(-vu / 20), s });
      h.st = 'ground'; }
    else if (h.st !== 'ground') h.st = 'ground';
    if (s.flip && h.onS !== s) { h.onS = s; this.flip(s); return; } h.onS = s;
    if (h.st === 'ground' && !s.moves && !s.fall && s.beat === undefined && !s.echo && !s.hot && !s.slick) { h.safeT = (h.safeT || 0) + 1; }
  }
  flip(s) { if (s.flipT > this.t - .5) return; s.flipT = this.t; for (const f of this.fields) if (f.grp === s.flip) { f.down.negate(); } for (const q of this.solids) if (q.flip === s.flip) q.flipT = this.t; this.h.p.addScaledVector(this.h.up, F.tall + .15); this.h.v.copy(this.h.up).multiplyScalar(3); this.h.g = null; this.h.st = 'air2'; this.h.air = 1; this.h.f = null; this.say('flip', { p: this.h.p }); }
  // Her thump, felt by all nearby.
  shock(p, r) { for (const f of this.foes) if (!f.off && !f.dead && f.p.distanceTo(p) < r + f.r) hitFoe(this, f, 'thump'); for (const o of this.things) if (!o.off && !o.gone && o.p.distanceTo(p) < r) { if (o.kind === 'orb') this.light(o); if (o.kind === 'crate') this.smash(o); if (o.kind === 'peg' && !o.down && hypot(...C.copy(o.p).sub(p).addScaledVector(o.up, -C.dot(o.up)).toArray()) < .75) { o.down = true; o.s.home.addScaledVector(o.up, -.62); o.s.pos.copy(o.s.home); this.say('peg', { p: o.p, o }); this.did(o.tag, o.p); } } this.boss?.shock?.(p, r); }
  hurt(from, n = 1, kept) { const h = this.h; if (h.inv > 0 || h.st === 'dead' || h.st === 'win' || h.st === 'fly' || this.calm) return false; h.hp -= n; this.hits++; h.inv = 1.7; h.dash = 0; this.say('hurt', { p: h.p, hp: h.hp }); if (!kept) { C.copy(h.p); if (from) C.sub(from); else C.copy(h.face).negate(); C.addScaledVector(h.up, -C.dot(h.up)); if (C.lengthSq() < .01) C.copy(h.face).negate(); C.normalize(); h.v.copy(C).multiplyScalar(6.5).addScaledVector(h.up, 7.5); h.g = null; h.st = 'air2'; h.air = 1; h.stun = .34; h.cut = false; h.face.copy(C).negate(); } if (h.hp <= 0) { h.st = 'dead'; h.t = 0; h.power = null; this.say('faint', { p: h.p }); } return true; }
  lose(quiet) { const h = this.h; if (h.st === 'dead' || h.st === 'win') return; this.falls++; if (!quiet) { h.hp--; this.hits++; } this.say('lost', { p: h.p, hp: h.hp }); if (h.hp <= 0) { h.st = 'dead'; h.t = .2; h.v.multiplyScalar(.3); } else { h.st = 'dead'; h.t = .75; } h.power = null; }
  back() { const h = this.h, s = this.spot; if (h.hp <= 0) { h.hp = 4; this.say('again'); this.boss?.again?.(); } h.p.copy(s.p).addScaledVector(s.up, .1); h.v.set(0, 0, 0); h.up.copy(s.up); h.see.copy(s.up); h.face.copy(s.fwd); h.f = null; h.g = null; h.st = 'air'; h.t = 0; h.inv = 1.5; h.lost = 0; h.stun = 0; h.dash = 0; h.lock = 0; h.draft = 0; for (const f of this.fields) if (f.grp) f.down.copy(f.down0); for (const o of this.solids) if (o.fall) { o.fall.t = 0; o.pos.copy(o.home); o.on = 1; } this.say('back', { p: h.p }); }
  rest(dt) { const h = this.h; if (h.st === 'win') { h.v.multiplyScalar(exp(-dt * 6)); } else { h.v.addScaledVector(h.up, -F.fall * dt * (h.hp > 0 ? .4 : 1)); h.p.addScaledVector(h.v, dt); const c = A.copy(h.p).addScaledVector(h.up, F.r); for (const s of this.near(h.p, 2, this._near ||= [])) { const d = s.sd(c) - F.r; if (d < 0) { s.normal(c, N); h.p.addScaledVector(N, -d); const q = h.v.dot(N); if (q < 0) h.v.addScaledVector(N, -q); h.v.multiplyScalar(.9); } } } }

  // ——— blown from one world to the next ———
  launch(o) { const h = this.h; h.st = 'fly'; h.t = 0; h.fly = o; h.g = null; h.from = h.p.clone(); h.dash = 0; h.power = o.keep ? h.power : null; h.inv = 0; h.face.copy(o.fwd || h.face); this.say('inhale', { p: o.p }); }
  fly(dt) {
    const h = this.h, o = h.fly, T0 = .5; if (h.t < T0) { const k = ss(0, 1, h.t / T0); h.p.copy(h.from).lerp(C.copy(o.p).addScaledVector(o.up, .55), k); h.v.set(0, 0, 0); h.sink = k; h.see.lerp(o.up, 1 - exp(-dt * 10)).normalize(); return; } if (h.sink) { h.sink = 0; this.say('toot', { p: o.p, up: o.up, n: o.n }); this.did(o.tag); }
    const k = min(1, (h.t - T0) / o.time), u = k < .15 ? k * k / .15 * .55 + k * .0 : 0, e = flight(k), a = o.a, b = o.b, c = o.c, d = o.d, w = 1 - e; void u; D.copy(h.p); h.p.copy(a).multiplyScalar(w * w * w).addScaledVector(b, 3 * w * w * e).addScaledVector(c, 3 * w * e * e).addScaledVector(d, e * e * e); h.v.copy(h.p).sub(D).divideScalar(dt || 1);
    h.up.copy(o.up).lerp(o.to.up, ss(.25, .85, k)); if (h.up.lengthSq() < .05) h.up.addScaledVector(h.face, .3); h.up.normalize(); h.see.copy(h.up); C.copy(h.v).addScaledVector(h.up, -h.v.dot(h.up)); if (C.lengthSq() > 4) h.face.copy(C).normalize(); if (k > .8) h.face.lerp(o.to.fwd, .1).addScaledVector(h.up, -h.face.dot(h.up)).normalize(); this.gather(); for (const q of this.things) if (q.kind === 'berry' && !q.gone && q.p.distanceTo(h.p) < 2.4) this.take(q);
    if (k >= 1) { h.st = 'air'; h.t = 0; h.up.copy(o.to.up); h.face.copy(o.to.fwd); h.v.copy(h.up).multiplyScalar(-9); h.f = null; h.air = 1; h.flut = false; this.spot = o.to; this.section = o.to.s; this.say('arrive', { p: h.p, to: o.to, fwd: o.to.fwd }); }
  }
  // ——— carried along a ribbon of wind, steering side to side ———
  board(o) { const h = this.h; h.st = 'ride'; h.t = 0; h.ride = o; h.s = 0; h.ox = h.oy = 0; h.g = null; this.say('ride', { o }); }
  along(o, s, out) { const L = o.L, i = clamp(Math.floor(s * (L.length - 1)), 0, L.length - 2), u = s * (L.length - 1) - i, a = L[i], b = L[i + 1]; out.p = (out.p || new V()).copy(a.p).lerp(b.p, u); out.t = (out.t || new V()).copy(a.t).lerp(b.t, u).normalize(); out.u = (out.u || new V()).copy(a.u).lerp(b.u, u); out.u.addScaledVector(out.t, -out.u.dot(out.t)).normalize(); out.x = (out.x || new V()).crossVectors(out.u, out.t); return out; }
  ride(dt, inp) {
    const h = this.h, o = h.ride; h.s += dt * o.speed / o.len; const s = h.s; if (s >= 1) { const to = o.to; h.st = 'air'; h.up.copy(to.up); h.v.copy(h.rideT.t).multiplyScalar(8).addScaledVector(to.up, 5); h.f = null; h.air = 1; h.flut = false; this.spot = to; this.say('arrive', { p: h.p, to, fwd: to.fwd }); this.did(o.tag); return; }
    const f = h.rideT = this.along(o, s, h.rideT || {}), W = 3, x = clamp(inp.raw?.x ?? 0, -1, 1), y = clamp(inp.raw?.y ?? 0, -1, 1), k = 1 - exp(-dt * 5.5); h.lean = lerp(h.lean || 0, x, 1 - exp(-dt * 8)); h.ox += (x * W - h.ox) * k; h.oy += (y * W * .75 - h.oy) * k; D.copy(h.p); if (h.t < .4) h.from = h.from?.copy(h.p) || h.p.clone(); C.copy(f.p).addScaledVector(f.x, -h.ox).addScaledVector(f.u, h.oy); h.p.lerp(C, h.t < .5 ? 1 - exp(-dt * 9) : 1); h.v.copy(f.t).multiplyScalar(o.speed); h.up.copy(f.u); h.see.copy(f.u); h.face.copy(f.t); this.gather();
  }

  // ——— things lying about ———
  take(o) { if (o.gone) return; o.gone = true; const h = this.h; h.chain = min(h.chain + 1, 24); h.chainT = 1.1; if (o.kind === 'berry') { this.berries++; if (this.berries % 15 === 0 && h.hp < 4) { h.hp++; this.say('heal', { hp: h.hp }); } this.say('berry', { p: o.p, n: h.chain }); this.did(o.tag, o.p); } }
  gather() { const h = this.h, c = G.copy(h.p).addScaledVector(h.up, .5); for (const o of this.things) if (o.kind === 'berry' && !o.gone && !o.off) { const d = o.p.distanceTo(c); if (d < .75) this.take(o); else if (d < F.magnet) { o.pull = min(1, (o.pull || 0) + .1); o.p.lerp(c, .16 * o.pull + .02); } } }
  light(o) { if (o.lit) return; o.lit = true; o.litAt = this.t; this.say('orb', { p: o.p, o }); this.did(o.tag, o.p); }
  smash(o) { if (o.gone) return; o.gone = true; if (o.s) o.s.on = 0; this.say('smash', { p: o.p, up: o.up }); this.spill(o.p, o.up, o.n ?? 3); this.did(o.tag, o.p); }
  spill(p, up, n) { for (let i = 0; i < n; i++) { const a = i / n * 2 * PI + this.R() * 1.5, x = new V(sin(a), .1, cos(a)); x.addScaledVector(up, -x.dot(up)).normalize(); this.things.push({ kind: 'berry', p: p.clone().addScaledVector(up, .6).addScaledVector(x, .5 + this.R() * .6), up: up.clone(), loose: this.t, from: p.clone() }); } this.say('spill'); }
  thing(o, dt, inp) {
    const h = this.h, c = C.copy(h.p).addScaledVector(h.up, .5), d = o.p.distanceTo(c), alive = h.st !== 'dead' && h.st !== 'win' && h.st !== 'fly';
    switch (o.kind) {
      case 'berry': if (alive && h.st !== 'ride') { if (d < .8) this.take(o); else if (d < F.magnet) { o.pull = min(1, (o.pull || 0) + dt * 6); o.p.lerp(c, 1 - exp(-dt * (4 + 16 * o.pull))); } } break;
      case 'dew': if (alive && d < 1) { o.gone = true; h.hp = min(4, h.hp + 2); this.say('dew', { p: o.p, hp: h.hp }); } break;
      case 'chime': if (alive && d < 1.15) { o.gone = true; this.say('chime', { p: o.p, got: (this.tags[o.tag]?.got || 0) + 1 }); this.did(o.tag, o.p); } break;
      case 'bell': if (alive && d < 1.35 && !(o.born > this.t - .8)) { o.gone = true; if (o.hidden) { this.got.hidden = true; this.say('hidden', { p: o.p }); } else { this.got.bell = true; h.st = 'win'; h.t = 0; h.power = null; this.say('bell', { p: o.p, up: o.up }); } } break;
      case 'horn': if (alive && h.st !== 'ride' && !(o.born > this.t - .9) && C.copy(h.p).sub(o.p).length() < 1.45) this.launch(o); break;
      case 'ride': if (alive && h.st !== 'ride' && h.p.distanceTo(o.p) < 1.9) this.board(o); break;
      case 'lantern': if (alive && !o.lit && d < 3.6) { o.lit = true; this.spot = o.spot; if (h.hp < 4) { h.hp = 4; } this.say('lantern', { p: o.p }); } break;
      case 'pad': { const was = o.under; o.under = alive && h.g && C.copy(h.p).sub(o.p).length() < .95; if (o.under && !was) { if (o.toggle) { o.lit = !o.lit; this.say('pad', { p: o.p, o }); if (o.lit) this.did(o.tag, o.p); else this.undo(o.tag); } else if (!o.lit) { o.lit = true; this.say('pad', { p: o.p, o }); this.did(o.tag, o.p); } } break; }
      case 'orb': if (alive && h.dash > 0 && d < 1.4) this.light(o); if (o.lit && o.fade && !this.tags[o.tag]?.done && this.t - o.litAt > o.fade) { o.lit = false; this.undo(o.tag); this.say('dim', { p: o.p }); } break;
      case 'crate': if (alive && h.dash > 0 && d < 1.35) this.smash(o); break;
      case 'power': if (o.taken) { if (this.t - o.taken > (o.power === 'puff' ? 5 : 8)) { o.taken = 0; this.say('appear', { o, p: o.p }); } } else if (alive && d < 1.15) { o.taken = this.t; h.power = o.power; h.powerT = o.time; h.powerMax = o.time; h.fuel = 1; this.say('power', { p: o.p, power: o.power }); } break;
      case 'draft': if (alive) { C.copy(h.p).sub(o.p); const y = C.dot(o.up); C.addScaledVector(o.up, -y); if (y > -.5 && y < o.high && C.length() < o.wide) { if (!h.g || y < 1) { h.draft = o.power * ss(o.high, o.high - 2.5, y) + .01; if (h.g) { h.g = null; h.st = 'air2'; h.air = 1; h.v.addScaledVector(h.up, 3); } } } } break;
      case 'beam': if (alive) { o.a = (o.a ?? (o.ph || 0)) + o.speed * dt; for (let i = 0; i < o.arms; i++) { A.copy(o.x).applyAxisAngle(o.up, o.a + i * 2 * PI / o.arms); B.copy(h.p).addScaledVector(h.up, .4).sub(o.p).addScaledVector(o.up, -o.lift); const k = clamp(B.dot(A), .6, o.len); if (B.addScaledVector(A, -k).length() < .28 + .34) { if (this.hurt(E.copy(o.p).addScaledVector(A, k).addScaledVector(D.crossVectors(A, o.up), Math.sign(o.speed)).clone())) break; } } } break;
      case 'boulder': { const k = o.loop ? (this.t * o.speed + o.ph) : 0; o.p0 = (o.p0 || new V()).copy(o.p); if (o.axis) { R1.setFromAxisAngle(o.axis, k / o.R); o.p.copy(o.from).applyQuaternion(R1).add(o.c); } else { const n = o.path.length, w = ((this.t * o.speed / o.step + o.ph) % n + n) % n, i = floor(w); o.p.copy(o.path[i]).lerp(o.path[(i + 1) % n], w - i); if (o.once && i === n - 1) break; } o.roll = (o.roll || new V()).copy(o.p).sub(o.p0); if (alive && C.copy(h.p).addScaledVector(h.up, .5).distanceTo(o.p) < o.r + .32) this.hurt(o.p); break; }
      case 'jet': { const k = ((this.t + o.ph) % (o.rest + o.fire)); o.k = k > o.rest ? ss(o.rest, o.rest + .15, k) * ss(o.rest + o.fire, o.rest + o.fire - .2, k) : 0; o.warn = k > o.rest - .7 && k < o.rest; if (k > o.rest && !o.blew) { o.blew = true; if (d < 16) this.say('jet', { p: o.p }); } if (k < o.rest) o.blew = false; if (alive && o.k > .4 && h.power !== 'cinder') { C.copy(h.p).addScaledVector(h.up, .4).sub(o.p); const y = clamp(C.dot(o.up), 0, o.high * o.k); if (C.addScaledVector(o.up, -y).length() < .85) this.hurt(o.p); } break; }
      case 'spike': if (alive && h.p.distanceTo(o.p) < o.r + .3) this.hurt(o.p); break;
      case 'npc': if (alive && h.st !== 'ride') { const r = .62 * (o.scale || 1) * (o.scale ? 1.6 : 1), q = E.copy(h.p).sub(o.p), y = q.dot(h.up); q.addScaledVector(h.up, -y); const l = q.length(); if (l < r + .3 && abs(y) < 1.1) { h.p.addScaledVector(l > .01 ? q.divideScalar(l) : q.copy(h.face).negate(), r + .3 - l); } } // falls through: she is near enough to talk to
      case 'hint': if (alive && d < (o.r || 3) && h.near !== o && h.st !== 'ride') { h.near = o; this.say('talk', { o }); } break;
      case 'wait': if (alive && o.test(this)) { o.gone = true; this.did(o.tag, o.p); } break;
      case 'door': if (alive && h.g && d < 1.7) { if (!o.inside) { o.inside = true; this.say('door', { o }); } } else if (d > 2.6 && o.inside) { o.inside = false; this.say('undoor', { o }); } break;
    }
  }

  // ——— thrown things, and waves running over the ground ———
  shoot(o) { this.shots.push({ life: 5, r: .3, model: 'burr', ...o }); }
  stepShots(dt) {
    const h = this.h, alive = h.st !== 'dead' && h.st !== 'win' && h.st !== 'fly'; for (const s of this.shots) { s.life -= dt; if (s.g) { const f = this.pull(s.p, s.f); if (f) { s.f = f; f.up(s.p, A); s.v.addScaledVector(A, -s.g * dt); } } if (s.seek) { C.copy(h.p).addScaledVector(h.up, .5).sub(s.p).normalize().multiplyScalar(s.v.length()); s.v.lerp(C, 1 - exp(-dt * s.seek)); } if (s.low) { const L = s.low, sp = s.mine ? 21 : s.pace; A.copy(s.p).sub(L.c).normalize(); C.copy(s.mine ? s.goal() : h.p).sub(s.p); C.addScaledVector(A, -C.dot(A)).normalize().multiplyScalar(sp); s.v.lerp(C, 1 - exp(-dt * (s.mine ? 12 : 1.5))); s.p.addScaledVector(s.v, dt); A.copy(s.p).sub(L.c).normalize(); s.p.lerp(C.copy(L.c).addScaledVector(A, L.R + .75), 1 - exp(-dt * 6)); } else s.p.addScaledVector(s.v, dt);
      if (alive && !s.mine && s.p.distanceTo(C.copy(h.p).addScaledVector(h.up, .5)) < s.r + (s.back && h.dash > 0 ? .85 : .42)) { if (s.back && h.dash > 0) { s.goal = s.back; s.g = s.seek = 0; s.mine = true; s.back = null; s.life = 3; if (!s.low) s.v.copy(s.goal()).sub(s.p).normalize().multiplyScalar(22); this.say('return-shot', { p: s.p }); } else if (!s.mine) { this.hurt(s.p); s.life = 0; } } if (s.mine && this.boss?.struck?.(s)) s.life = 0; if (!s.soft && !s.low && this.sd(s.p) < s.r * .6) { s.life = 0; s.land?.(s); } if (s.life <= 0) this.say('pop', { p: s.p, model: s.model }); } this.shots = this.shots.filter((s) => s.life > 0);
  }
  // A ring spreading from p over a round world of radius R: to be jumped.
  wave(p, c, R, o = {}) { this.waves.push({ n: p.clone().sub(c).normalize(), c, R, a: .25, speed: 7, far: 2.9, high: .75, ...o }); this.say('wave', { p }); }
  stepWaves(dt) { const h = this.h; for (const w of this.waves) { w.a += w.speed / w.R * dt; C.copy(h.p).sub(w.c); const l = C.length(), a = Math.acos(clamp(C.dot(w.n) / l, -1, 1)); if (abs(a - w.a) * w.R < .42 && l - w.R < w.high && h.st !== 'fly' && h.st !== 'win') this.hurt(D.copy(w.c).addScaledVector(w.n, w.R).clone()); } this.waves = this.waves.filter((w) => w.a < w.far); }
}
export const BEAT = 1.7;
// How far along a flight is at k: off fast, a float in the middle, down at speed.
export const flight = (k) => { const a = k + .09 * sin(2 * PI * k); return clamp(a); };
export { FOES, foe };
