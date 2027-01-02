// The six who keep the bells. Each fights on a round world of its own and has one way to be
// reached; the page only hears about them through `say`.
import { V, Q, facing, clamp, lerp, ss } from './solid.js';
const { abs, max, min, sin, cos, PI, exp, sqrt, floor } = Math, A = new V(), B = new V(), C = new V(), D = new V(), N = new V(), q = new Q();

class Boss {
  constructor(w, P, where, o) { Object.assign(this, { w, P, c: P.s.pos.clone(), R: P.s.R, h: 0, t: 0, st: 'sleep', hp: 3, r: 1.3, tall: 2.4, safe: 0, turnV: 0, speed: 0, n: 0, shots: 0, ...o }); this.max = this.hp; const f = P.at(where, { yaw: o.yaw || 0 }); this.p = f.p.clone(); this.up = f.up.clone(); this.fwd = f.fwd.clone(); this.home = f; w.count('boss'); }
  get mad() { return this.max - this.hp; } // 0, then more with each hit
  go(st) { this.st = st; this.t = 0; }
  say(n, o) { this.w.say(n, { p: this.p, up: this.up, ...o }); }
  // Keep to the ground (plus h), however it got there.
  settle() { A.copy(this.p).sub(this.c).normalize(); q.setFromUnitVectors(this.up, A); this.fwd.applyQuaternion(q).addScaledVector(A, -this.fwd.dot(A)).normalize(); this.up.copy(A); this.p.copy(this.c).addScaledVector(A, this.R + this.h); }
  walk(v, dt) { this.p.addScaledVector(v, dt); this.settle(); }
  to(out = B) { const h = this.w.h; out.copy(h.p).sub(this.p).addScaledVector(this.up, 0); out.addScaledVector(this.up, -out.dot(this.up)); return out.lengthSq() < 1e-4 ? out.copy(this.fwd) : out.normalize(); }
  get far() { A.copy(this.w.h.p).sub(this.c).normalize(); return Math.acos(clamp(A.dot(this.up), -1, 1)) * this.R; }
  turn(want, rate, dt) { const a = Math.atan2(C.crossVectors(this.fwd, want).dot(this.up), this.fwd.dot(want)), k = clamp(a, -rate * dt, rate * dt); this.fwd.applyAxisAngle(this.up, k); this.turnV = k / dt; return abs(a); }
  step(dt) {
    this.t += dt; const h = this.w.h; if (this.dead) { this.gone(dt); return; } if (this.st === 'sleep') { if (h.g && h.g === this.P.s) { this.awake = true; this.say('bossin', { boss: this }); this.go('roar'); } return; } if (this.st === 'roar') { if (this.t > 2) this.go(this.first); return; }
    if (this.st === 'hurt') { this.hurtStep?.(dt); if (this.t > 1.5) { this.n = 0; this.go(this.first); this.after?.(); } return; } this.act(dt); this.meet();
  }
  hit() { if (this.w.t < this.safe || this.dead || this.st === 'hurt') return false; this.hp--; this.safe = this.w.t + 2.4; this.say('bosshit', { p: A.copy(this.p).addScaledVector(this.up, this.tall * .6).clone(), hp: this.hp, boss: this }); this.w.spill(this.p, this.up, 5); this.w.shots.length = 0; if (this.hp <= 0) { this.dead = this.w.t; this.go('dead'); this.w.waves.length = 0; for (const f of this.w.foes) if (f.called && !f.dead) { f.dead = this.w.t; f.how = 'stomp'; } return true; } this.go('hurt'); return true; }
  gone(dt) { if (!this.done && this.t > 2.4) { this.done = true; this.say('bossdown', { boss: this }); this.w.did('boss', this.p); } this.h = lerp(this.h, 0, 1 - exp(-dt * 4)); this.settle(); }
  again() { if (this.dead) return; this.hp = min(this.max, this.hp + 1); this.h = 0; this.p.copy(this.home.p); this.up.copy(this.home.up); this.fwd.copy(this.home.fwd); this.w.shots.length = this.w.waves.length = 0; this.go(this.first); this.n = 0; this.reset?.(); }
  // How she touches it: null, 'above', 'dash' or 'side'.
  near(c, r, tall) { const h = this.w.h; if (['dead', 'win', 'fly', 'ride'].includes(h.st)) return null; A.copy(h.p).sub(c); const y = A.dot(h.up), g = A.addScaledVector(h.up, -y).length(); if (g > r + .4 || y > tall + .2 || y < -1.1) return null; if (y > tall - .7 && h.v.dot(h.up) < 1 && !h.g) return 'above'; return h.dash > 0 ? 'dash' : 'side'; }
  bounce(n = 12) { const h = this.w.h; h.v.copy(h.p).sub(this.p).addScaledVector(h.up, -A.copy(h.p).sub(this.p).dot(h.up)).normalize().multiplyScalar(7).addScaledVector(h.up, n); h.st = 'air2'; h.air = 1; h.cut = false; h.flut = false; h.dash = 0; h.g = null; h.inv = max(h.inv, .7); }
  meet() { const k = this.near(this.p, this.r, this.tall); if (k && !this.meek) this.w.hurt(this.p); }
  call(kind, n) { const w = this.w, live = w.foes.filter((f) => f.called && !f.dead && !f.off).length; for (let i = live; i < n; i++) { const a = (i / n) * 2 * PI + w.t; A.copy(this.up).addScaledVector(C.crossVectors(this.up, this.fwd).normalize(), sin(a) * .9).addScaledVector(this.fwd, cos(a) * .9).normalize(); const f = w.foe(kind, this.P, { p: A.clone().multiplyScalar(this.R).add(this.c), up: A.clone(), fwd: this.fwd.clone() }, { leash: 30, called: 1 }); this.say('puffs', { p: f.p, n: 8 }); } }
  aim(from, T, g, lead = .4) { const h = this.w.h; return h.p.clone().addScaledVector(h.v, T * lead).addScaledVector(h.up, .3).sub(from).divideScalar(T).addScaledVector(D.copy(from).sub(this.c).normalize(), g * T / 2); }
}

// Charges, and is worn out after: the bulb on his tail is then within reach.
class Thornback extends Boss {
  first = 'stalk'; r = 1.5; tall = 2.3;
  tail(o = new V()) { return o.copy(this.p).addScaledVector(this.fwd, -2.1).addScaledVector(this.up, 1.1); }
  act(dt) {
    const w = this.w, m = this.mad; this.meek = this.st === 'tired' || this.st === 'dizzy';
    switch (this.st) {
      case 'stalk': this.turn(this.to(), 2.4, dt); this.speed = 2.4; this.walk(A.copy(this.fwd).multiplyScalar(this.far > 6 ? 2.6 : .8).clone(), dt); if (this.t > 1.5 - m * .3) { if (m > 0 && this.n % 2 === 1) this.go('crouch'); else this.go('paw'); this.n++; } break;
      case 'paw': this.speed = 0; this.turn(this.to(), 3.2, dt); if (this.t > .95 - m * .12) { this.go('charge'); this.say('roar2'); } break;
      case 'charge': { this.speed = 10.5 + m * 1.6; this.turn(this.to(), this.t < .5 ? 1.5 : .55, dt); this.walk(A.copy(this.fwd).multiplyScalar(this.speed).clone(), dt); this.dust = (this.dust || 0) + dt; if (this.dust > .07) { this.dust = 0; this.say('puffs', { n: 2, sp: 2, size: .22 }); } C.copy(this.p).addScaledVector(this.fwd, 1.9).addScaledVector(this.up, 1); for (const s of w.near(C, 1, [])) if (s !== this.P.s && s.pillar && s.sd(C) < .7) { s.hitT = w.t; this.say('bossland'); this.go('dizzy'); this.speed = 0; return; } if (this.t > 1.9) { this.go('tired'); this.say('snort'); } break; }
      case 'crouch': this.speed = 0; this.turn(this.to(), 3, dt); if (this.t > .6) { this.go('leap'); this.leapV = min(7, this.far / .95); } break;
      case 'leap': { const k = this.t / .95; this.h = max(0, sin(min(1, k) * PI) * 4.4); this.walk(A.copy(this.fwd).multiplyScalar(this.leapV).clone(), dt); if (k >= 1) { this.h = 0; this.settle(); this.say('bossland'); w.wave(this.p, this.c, this.R, { speed: 6.5 + m }); if (m > 1 && !this.twice) { this.twice = 1; this.go('crouch'); } else { this.twice = 0; this.go('tired'); } } break; }
      case 'tired': case 'dizzy': { this.speed = 0; const long = this.st === 'dizzy' ? 4.4 : 3 - m * .25; const k = this.near(this.tail(), 1, 1.5), s = k || this.near(this.p, this.r, this.tall); if (k === 'above' || k === 'dash' || (s === 'dash' && A.copy(w.h.p).sub(this.p).dot(this.fwd) < .2)) { if (this.hit()) this.bounce(); return; } if (s === 'side' && !k) { /* she may lean on him */ } if (this.t > long) this.go('stalk'); break; }
    }
  }
  shock(p, r) { if (this.meek && p.distanceTo(this.tail(C)) < r - .6) this.hit(); }
  after() { if (this.mad > 1) this.call('puddock', 2); }
}

// Keeps his distance and lobs buoys. One sent back knocks him off his feet.
class Brinker extends Boss {
  first = 'sidle'; r = 1.7; tall = 2.6; side = 1;
  act(dt) {
    const w = this.w, m = this.mad; this.meek = this.st === 'flat';
    switch (this.st) {
      case 'sidle': { this.turn(this.to(), 3, dt); const f = this.far; this.speed = 3.6 + m * .8; A.crossVectors(this.up, this.fwd).multiplyScalar(this.side * this.speed).addScaledVector(this.fwd, f < 5.5 ? -2.2 : f > 8.5 ? 3 : 0); this.walk(A.clone(), dt); if (this.t > 1.7 - m * .25) { this.n++; if (this.n % 3 === 0) { this.side *= -1; this.go('raise'); } else this.go('lob'); this.shots = 0; } break; }
      case 'lob': { this.turn(this.to(), 4, dt); this.speed = 0; const every = .62 - m * .08, n = 2 + m; if (this.t > .45 + this.shots * every) { const good = this.shots === n - 1 || this.shots === 0, from = this.p.clone().addScaledVector(this.up, 2.6).addScaledVector(this.fwd, 1.4), T = clamp(this.far / 9, .8, 1.35); this.shots++; w.shoot({ ...(good ? { low: this, pace: 8 + m, life: 4.5, v: this.fwd.clone().multiplyScalar(8).addScaledVector(this.up, 4) } : { v: this.aim(from, T, 14, .25), g: 14 }), p: from, r: good ? .55 : .45, model: good ? 'buoy' : 'urchin', soft: 0, back: good ? () => C.copy(this.p).addScaledVector(this.up, 1.6) : null, glow: good ? 0xffe070 : 0 }); this.say('lob'); } if (this.t > .45 + n * every + .4) this.go('sidle'); break; }
      case 'raise': this.turn(this.to(), 2.5, dt); this.speed = 0; if (this.t > .75) { this.go('slam'); w.wave(C.copy(this.p).addScaledVector(this.fwd, 1.8).clone(), this.c, this.R, { speed: 6.5 + m }); this.say('bossland', { p: C.clone() }); this.slams = (this.slams || 0) + 1; } break;
      case 'slam': if (this.t > .7) { if (this.slams < 1 + m) this.go('raise'); else { this.slams = 0; this.go('sidle'); } } break;
      case 'flat': { this.speed = 0; const k = this.near(this.p, this.r, this.tall); if (k === 'above' || k === 'dash') { if (this.hit()) this.bounce(); return; } if (this.t > 4.2) this.go('sidle'); break; }
    }
  }
  struck(s) { if (this.st === 'hurt' || this.dead || s.p.distanceTo(C.copy(this.p).addScaledVector(this.up, 1.5)) > 2.3) return false; this.go('flat'); this.say('glints', { p: s.p, n: 20 }); this.say('bonk2'); return true; }
  shock(p, r) { if (this.st === 'flat' && p.distanceTo(this.p) < r + 1) this.hit(); }
  after() { if (this.mad > 1) this.call('thistle', 1); }
}

// Dives from the air; the beak sticks, and the key in his back is there to be jumped on.
class Cuckoo extends Boss {
  first = 'rise'; r = 1.2; tall = 2.4;
  act(dt) {
    const w = this.w, m = this.mad; this.meek = this.st === 'stuck';
    switch (this.st) {
      case 'rise': this.h += (6 - this.h) * (1 - exp(-dt * 2.6)); this.settle(); if (this.t > .9) { this.go('circle'); this.dives = 0; } break;
      case 'circle': { this.h += (6 + sin(w.t * 2) * .4 - this.h) * (1 - exp(-dt * 3)); const t = this.to().clone(), far = this.far; this.turn(t, 5, dt); A.copy(t).multiplyScalar(far > 3 ? 7 : 2).addScaledVector(C.crossVectors(this.up, t), 3.5 * sin(w.t * .9)); this.walk(A.clone(), dt); if (this.t > .8 && this.shots < 2 + m * 2 && floor((this.t - .8) / .42) > this.shots - 1 && this.n % 2 === 1) { this.shots++; const from = this.p.clone(), T = .9; w.shoot({ p: from, v: this.aim(from, T, 10, .5), g: 10, r: .45, model: 'gear', life: 2.4 }); this.say('lob'); } if (this.t > (this.n % 2 ? 3 : 1.6) - m * .2) { this.go('mark'); this.shots = 0; } break; }
      case 'mark': { const T = .62 - m * .06; if (this.t < T * .6) { const t = this.to().clone(), f = this.far; this.walk(t.multiplyScalar(min(14, f / .12)).clone(), dt); this.turn(this.to(), 6, dt); } this.h += dt * 2.2; this.settle(); this.mark = 1; if (this.t > T) { this.go('dive'); this.say('cuckoo'); } break; }
      case 'dive': this.h = max(0, this.h - 26 * dt); this.settle(); if (this.h <= 0) { this.mark = 0; this.dives++; this.say('bossland'); if (m > 0 || this.dives > 0) w.wave(this.p, this.c, this.R, { speed: 6.3 + m * .8, far: 1.7 }); if (this.dives <= m) this.go('hop'); else { this.go('stuck'); this.say('twang'); } } break;
      case 'hop': this.h += dt * 12; this.settle(); if (this.h > 5.5) this.go('mark'); break;
      case 'stuck': { const k = this.near(this.p, this.r, this.tall); if (k === 'above' || k === 'dash') { if (this.hit()) this.bounce(13); return; } if (this.t > 3.2 - m * .3) { this.n++; this.go('rise'); } break; }
    }
  }
  shock(p, r) { if (this.st === 'stuck' && p.distanceTo(this.p) < r + .6) this.hit(); }
  hurtStep() { this.h = max(0, this.h); } after() { this.n++; if (this.mad > 1) this.call('clanker', 1); }
}

// Swims through the ground and bursts out over her. Beached, the head lies where she can reach it.
class Cindermaw extends Boss {
  first = 'under'; r = 1.15; tall = 1.6; links = 11; hist = [];
  constructor(...a) { super(...a); for (let i = 0; i < 90; i++) this.hist.push(this.p.clone().addScaledVector(this.up, -3)); this.body = [...Array(this.links)].map(() => ({ p: new V(), d: new V(0, 1, 0) })); this.dir = new V(0, 1, 0); this.h = -3; }
  act(dt) {
    const w = this.w, m = this.mad; this.meek = this.st === 'beached';
    switch (this.st) {
      case 'under': { this.h = -3; const t = this.to().clone(); this.walk(t.multiplyScalar(min(16, this.far * 3)).clone(), dt); this.turn(this.to(), 5, dt); this.rumble = (this.rumble || 0) + dt; if (this.rumble > .12) { this.rumble = 0; this.say('puffs', { p: C.copy(this.p).addScaledVector(this.up, 3).clone(), n: 3, sp: 2.5, col: 0xff8a40, size: .25 }); } if (this.t > 1.5 - m * .2) { this.go('warn'); this.walk(this.fwd.clone().multiplyScalar(-4.5), 1); this.mark = 1; this.turn(this.to(), 99, 1); this.say('rumble'); } break; }
      case 'warn': this.rumble = (this.rumble || 0) + dt; if (this.rumble > .05) { this.rumble = 0; this.say('puffs', { p: C.copy(this.c).addScaledVector(this.up, this.R).clone(), n: 3, sp: 4, col: 0xff9a50, size: .3 }); } if (this.t > .7 - m * .08) { this.mark = 0; this.go('arc'); this.n++; this.say('burst', { p: C.copy(this.c).addScaledVector(this.up, this.R).clone() }); this.spat = 0; } break;
      case 'arc': { const T = 1.5 - m * .1, k = this.t / T; D.copy(this.p); this.h = -3 * (1 - ss(0, .12, k)) + sin(clamp(k) * PI) * 5.6 - (k > .9 ? (k - .9) * 12 : 0); this.walk(this.fwd.clone().multiplyScalar(9.5), dt); this.dir.copy(this.p).sub(D).normalize(); if (m > 0 && k > .42 && !this.spat) { this.spat = 1; for (let i = -1; i < 2; i++) { const from = this.p.clone(), v = this.aim(from, 1, 12, .3).addScaledVector(C.crossVectors(this.up, this.fwd), i * 3.4); w.shoot({ p: from, v, g: 12, r: .42, model: 'boulder', glow: 0xff8030 }); } this.say('spit'); } if (k >= 1) { const tired = this.n >= 2 + (m > 1 ? 1 : 0); this.say('bossland', { p: C.copy(this.c).addScaledVector(this.up, this.R).clone() }); if (tired) { this.n = 0; this.go('beached'); } else this.go('under'); if (m > 0) w.wave(C.copy(this.c).addScaledVector(this.up, this.R).clone(), this.c, this.R, { far: 1.5, col: [1, .5, .2] }); } break; }
      case 'beached': { this.h = lerp(this.h, .55, 1 - exp(-dt * 12)); this.settle(); this.dir.lerp(this.fwd, 1 - exp(-dt * 10)).normalize(); const k = this.near(C.copy(this.p).addScaledVector(this.up, -.5), 1.5, this.tall + .3); if (k === 'above' || k === 'dash') { if (this.hit()) this.bounce(); return; } if (this.t > 3.6 - m * .2) this.go('under'); break; }
    }
  }
  step(dt) { super.step(dt); if (this.st === 'hurt' && this.t > .5) this.h = lerp(this.h, -3, 1 - exp(-dt * 5)), this.settle(); const H = this.hist; H.unshift(this.p.clone()); H.length = 90; let acc = 0, j = 0; for (let i = 0; i < this.links; i++) { const want = 1.25 * (i + 1); while (j < 88 && acc + H[j].distanceTo(H[j + 1]) < want) acc += H[j].distanceTo(H[++j - 1]); const a = H[j], b = H[min(89, j + 1)], l = a.distanceTo(b) || 1, o = this.body[i]; o.p.copy(a).lerp(b, clamp((want - acc) / l)); o.d.copy(a).sub(b); if (o.d.lengthSq() > 1e-6) o.d.normalize(); } if (this.awake && !this.dead && this.st !== 'hurt' && this.st !== 'beached') for (const o of this.body) { if (o.p.distanceTo(this.c) < this.R - .3) continue; if (this.w.h.p.distanceTo(o.p) < 1.25) this.w.hurt(o.p); } }
  gone(dt) { super.gone(dt); this.h = .5; this.settle(); }
  reset() { this.h = -3; this.settle(); } meet() { if (this.st === 'arc' && this.near(C.copy(this.p).addScaledVector(this.up, -.6), this.r, this.tall)) this.w.hurt(this.p); }
  shock(p, r) { if (this.meek && p.distanceTo(this.p) < r + .8) this.hit(); }
}

// Sits in her own winter. The three fire-bowls thaw it, and then she has to come down.
class Hoarowl extends Boss {
  first = 'perch'; r = 1.5; tall = 2.8;
  act(dt) {
    const w = this.w, m = this.mad; this.meek = this.st === 'thawed'; const lit = this.bowls.filter((o) => o.lit).length; if (lit === this.bowls.length && !['thawed', 'hurt', 'drop'].includes(this.st)) { this.go('drop'); this.say('glints', { n: 24, col: 0xffb060 }); this.say('screech'); }
    switch (this.st) {
      case 'perch': { this.h += (4.6 + sin(w.t * 1.7) * .5 - this.h) * (1 - exp(-dt * 2)); const f = this.far, t = this.to().clone(); this.turn(t, 3, dt); A.copy(t).multiplyScalar(f > 9 ? 4 : f < 5 ? -3 : 0).addScaledVector(C.crossVectors(this.up, t), 2.2); this.walk(A.clone(), dt); if (this.t > 1.7 - m * .2) { this.n++; this.shots = 0; this.go(this.n % 3 === 0 ? 'gust' : 'hail'); } break; }
      case 'hail': { const n = 3 + m * 2, e = .42 - m * .05; this.turn(this.to(), 3, dt); this.settle(); if (this.shots < n && this.t > .5 + this.shots * e) { const h = w.h, a = this.shots * 2.4, p = h.p.clone().addScaledVector(h.v, .55); if (this.shots % 2) p.addScaledVector(C.crossVectors(h.up, h.face), sin(a) * 2.6); A.copy(p).sub(this.c).normalize(); const at = A.clone(); this.shots++; w.shoot({ p: this.c.clone().addScaledVector(at, this.R + 9), v: at.clone().multiplyScalar(-9), r: .6, model: 'shard', life: 2, warn: { p: this.c.clone().addScaledVector(at, this.R + .06), up: at }, land: (s) => { this.say('puffs', { p: s.p.clone(), n: 9, col: 0xe8f6ff }); this.say('crack'); } }); } if (this.t > .5 + n * e + .5) this.go('perch'); break; }
      case 'gust': { this.turn(this.to(), 2, dt); this.settle(); if (this.t > .7 && this.t < 2.4) { const h = w.h; if (!['dead', 'win', 'fly'].includes(h.st)) { const t = this.to(C).clone(); t.addScaledVector(h.up, -t.dot(h.up)).normalize(); h.p.addScaledVector(t, (4.2 + m) * dt * ss(14, 5, this.far)); } this.wind = 1; if (w.R() < dt * 30) this.say('wind'); } else this.wind = 0; if (this.t > 2.7) { this.wind = 0; this.go('perch'); if (m > 0) this.call('wisp', m); } break; }
      case 'drop': this.h = max(0, this.h - 15 * dt); this.settle(); if (this.h <= 0) { this.say('bossland'); this.go('thawed'); } break;
      case 'thawed': { const k = this.near(this.p, this.r, this.tall); if (k === 'above' || k === 'dash') { if (this.hit()) this.bounce(13); return; } if (this.t > 5) { this.douse(); this.go('perch'); } break; }
    }
  }
  douse() { for (const o of this.bowls) { o.lit = false; } this.say('douse'); this.w.tags[this.bowls[0].tag].got = 0; this.w.tags[this.bowls[0].tag].done = false; } after() { this.douse(); } reset() { this.douse(); }
  shock(p, r) { if (this.meek && p.distanceTo(this.p) < r + 1) this.hit(); }
}

// Everything the others could do, and she did it first.
class Pica extends Boss {
  first = 'strut'; r = 1.15; tall = 2.6;
  act(dt) {
    const w = this.w, m = this.mad; this.meek = this.st === 'flat' || this.st === 'stuck';
    switch (this.st) {
      case 'strut': { this.h += (0 - this.h) * (1 - exp(-dt * 4)); const f = this.far, t = this.to().clone(); this.turn(t, 4, dt); this.speed = 3.4; A.crossVectors(this.up, t).multiplyScalar((this.n % 2 ? 1 : -1) * 3.4).addScaledVector(t, f < 6 ? -4 : f > 10 ? 3 : 0); this.walk(A.clone(), dt); if (this.t > 1.5 - m * .12) { this.n++; this.shots = 0; this.dives = 0; this.speed = 0; const k = ['toss', 'up', 'toss', 'spin', 'up', 'rain'][(this.n - 1) % (m > 1 ? 6 : m ? 4 : 3)]; this.go(k); } break; }
      case 'toss': { this.turn(this.to(), 5, dt); const n = 3 + min(3, m), e = .5 - m * .04; if (this.t > .5 + this.shots * e && this.shots < n) { const good = this.shots === n - 1 || this.shots === 1, from = this.p.clone().addScaledVector(this.up, 2).addScaledVector(this.fwd, 1), T = clamp(this.far / 11, .7, 1.2); this.shots++; w.shoot({ ...(good ? { low: this, pace: 9 + m, life: 4.5, v: this.fwd.clone().multiplyScalar(9).addScaledVector(this.up, 4) } : { v: this.aim(from, T, 13, .35), g: 13 }), p: from, r: good ? .55 : .42, model: good ? 'bell' : 'trinkets', back: good ? () => C.copy(this.p).addScaledVector(this.up, 1.4) : null, glow: good ? 0xffd050 : 0 }); this.say('lob'); } if (this.t > .5 + n * e + .5) this.go('strut'); break; }
      case 'up': this.h += (7 - this.h) * (1 - exp(-dt * 4)); this.settle(); this.turn(this.to(), 5, dt); if (this.t > .8) this.go('mark'); break;
      case 'mark': { const T = .66 - m * .05; if (this.t < T * .65) { const t = this.to().clone(); this.walk(t.multiplyScalar(min(16, this.far / .12)).clone(), dt); this.turn(this.to(), 6, dt); } this.settle(); this.mark = 1; if (this.t > T) { this.go('dive'); this.say('caw'); } break; }
      case 'dive': this.h = max(0, this.h - 30 * dt); this.settle(); if (this.h <= 0) { this.mark = 0; this.dives++; this.say('bossland'); w.wave(this.p, this.c, this.R, { speed: 7 + m * .5, far: 1.9, col: [.8, .6, 1] }); if (this.dives < 1 + min(2, m)) this.go('hop'); else this.go('stuck'); } break;
      case 'hop': this.h += dt * 13; this.settle(); if (this.h > 6) this.go('mark'); break;
      case 'spin': { this.speed = 9 + m; this.turn(this.to(), this.t < .6 ? 6 : 1.3, dt); if (this.t > .6) this.walk(A.copy(this.fwd).multiplyScalar(this.speed).clone(), dt); if (w.R() < dt * 20) this.say('puffs', { n: 2, sp: 3, col: 0xc8b0ff, size: .25 }); if (this.t > 2.9) { this.speed = 0; this.go('stuck'); } break; }
      case 'rain': { const n = 7, e = .28; this.h += (5 - this.h) * (1 - exp(-dt * 3)); this.settle(); if (this.shots < n && this.t > .5 + this.shots * e) { const h = w.h, p = h.p.clone().addScaledVector(h.v, .5); if (this.shots % 2) p.addScaledVector(C.crossVectors(h.up, h.face), sin(this.shots * 2.4) * 3); const at = p.sub(this.c).normalize().clone(); this.shots++; w.shoot({ p: this.c.clone().addScaledVector(at, this.R + 9), v: at.clone().multiplyScalar(-10), r: .55, model: 'feather', life: 2, warn: { p: this.c.clone().addScaledVector(at, this.R + .06), up: at }, land: (s) => this.say('puffs', { p: s.p.clone(), n: 6, col: 0xb8a0ff }) }); } if (this.t > .5 + n * e + .6) { this.go('mark'); } break; }
      case 'stuck': case 'flat': { const k = this.near(this.p, this.r, this.tall); if (k === 'above' || k === 'dash') { if (this.hit()) this.bounce(13); return; } if (this.t > 3.1 - m * .18) this.go('strut'); break; }
    }
  }
  struck(s) { if (this.st === 'hurt' || this.dead || this.h > 1 || s.p.distanceTo(C.copy(this.p).addScaledVector(this.up, 1.4)) > 2.1) return false; this.go('flat'); this.say('glints', { p: s.p, n: 20 }); this.say('bonk2'); return true; }
  shock(p, r) { if (this.meek && p.distanceTo(this.p) < r + .6) this.hit(); } after() { if (this.mad === 2) this.call('jackdaw', 0); if (this.mad > 2) this.call('wisp', 2); }
}
export const BOSS = { thornback: Thornback, brinker: Brinker, cuckoo: Cuckoo, cindermaw: Cindermaw, hoarowl: Hoarowl, pica: Pica };
