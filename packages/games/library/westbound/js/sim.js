// The race itself. No page needed, so a race can be run from Node (see bot.js and test_westbound.mjs).
import { HALF, LANES, SEG, rng, bendAt, slopeAt, highAt } from './track.js';
import { LAPS, FIELD } from './data.js';
const { abs, max, min, sign, sqrt, floor, round } = Math, clamp = (v, a, b) => max(a, min(b, v));

export const PUSH = .0933;         // how hard a bend throws a car outwards, times bend and speed squared
export const WALL = HALF + 6.2;   // as far off the road as anyone gets
const LONG = 4.5, WIDE = 2;       // a car
export const BOOST = 2, FASTER = 1.3, FULL = 3; // seconds of a boost, its speed, boosts held
const FALL = 72, LEAP = 10;       // how fast a car comes down, and the most a hump throws it up
const PACE = (k) => .964 + k * .003; // the quickest rival against the car this place expects, by place

// opts: kind, place (its number), car (from CARS), par (the top speed this place expects), laps
export class Race {
  constructor(T, o) {
    Object.assign(this, { T, kind: o.kind, place: o.place, t: 0, go: -3.2, over: false, fx: [], got: 0, top: o.car.top });
    this.laps = o.laps ?? (o.kind === 'race' ? LAPS : o.kind === 'duel' ? 2 : 1); this.total = T.L * this.laps - (T.loop ? 0 : 200 * SEG);
    this.r = rng(T.seed * 31 + 5); this.tokens = T.tokens.filter((k) => k.s < this.total - 60).map((k) => ({ ...k, on: true })); this.par = o.par;
    const you = this.you = this.car({ you: true, model: o.car, top: o.car.top, acc: o.car.acc, grip: o.car.grip, tow: o.car.tow, charge: 1, s: o.kind === 'sun' ? 48 : 0 });
    const r = this.r, pace = PACE(o.place) + (o.hard || 0);
    if (o.kind === 'race') {
      for (let i = 0; i < FIELD - 1; i++) this.car({ top: o.par * (pace - i * .0068 - r() * .004), acc: 44 - i * .6, n: i, s: (FIELD - 1 - i) * 6.5, x: LANES[i % 2 ? 1 : 2] + (r() - .5) });
      you.x = LANES[1];
    } else if (o.kind === 'duel') {
      you.x = LANES[1]; this.ace = this.car({ ace: true, top: o.par * (pace + .004), acc: 50, x: LANES[2], s: 0, n: 0 });
      this.traffic(18, 320, T.L * 1.9);
    } else {
      this.traffic(o.endless ? 30 : round(this.total / 210), 260, o.endless ? 3400 : this.total - 300); this.endless = o.endless;
      // The sun: seconds of daylight. Every gate lifts it again.
      this.gateAt = o.gates || Array.from({ length: 5 }, (_, i) => this.total * (i + 1) / 5); this.gate = 0; this.sun = this.full = 0; this.lift(0);
    }
    for (const c of this.cars) c.s0 = c.s; this.place0 = this.rank();
  }
  car(o) { const c = { s: 0, x: 0, v: 0, steer: 0, aim: o.x ?? 0, boost: 0, charge: 0, grip: 13, wob: this.r() * 9, tint: this.r(), kind: this.r(), slip: 0, bump: 0, lx: 0, h: 0, vy: 0, ...o }; c.aim = c.x; (this.cars ||= []).push(c); return c; }
  traffic(n, from, to) { for (let i = 0; i < n; i++) this.car({ traffic: true, top: 62 + this.r() * 26, acc: 25, s: from + (to - from) * (i + this.r() * .7) / n, x: LANES[floor(this.r() * 4)], v: 64, n: 99 }); }
  // Daylight for the stretch up to the next gate, by how fast this place's car could do it.
  lift(k) { if (k >= this.gateAt.length) return 0; const d = this.gateAt[k] - (k ? this.gateAt[k - 1] : 0), ease = this.endless ? max(.5, 1.06 - k * .024) : 1.0 - this.place * .004; const add = d / (this.par * .9) * ease + (k ? 0 : 5); this.sun += add; this.full = max(18, this.sun); return add; }

  rank() { let n = 1; for (const c of this.cars) if (c !== this.you && !c.traffic && (c.done ? !this.you.done || c.done < this.you.done : c.s > this.you.s)) n++; return n; }

  step(dt, input) {
    this.t += dt; if (this.go < 0) { this.go += dt; if (this.go >= 0) this.fx.push({ k: 'go' }); else return; }
    else this.go += dt;
    const you = this.you, last = this.cars.map((c) => c.s);
    for (const c of this.cars) c === you && !you.done ? this.drive(c, input, dt) : this.rival(c, dt);
    this.touch(dt);
    // A close pass fills some of the boost.
    if (!you.done) this.cars.forEach((c, i) => {
      if (c === you) return; const was = last[i] - last[0], now = c.s - you.s;
      if (was > 0 && now <= 0) { this.passed = (this.passed || 0) + 1; const shave = abs(c.x - you.x) < WIDE + 1.15; if (shave) you.charge = min(FULL, you.charge + .13 * you.tow); this.fx.push({ k: 'pass', shave, side: sign(c.x - you.x), c }); }
    });
    for (const k of this.tokens) if (k.on) { const d = this.T.loop ? ((you.s - k.s) % this.T.L + this.T.L) % this.T.L : you.s - k.s; if (d >= 0 && d < you.v * dt + 1.6 && abs(k.x - you.x) < 2.15 && !you.done) { k.on = false; this.got++; you.charge = min(FULL, you.charge + .05); if (this.gateAt) this.sun += .2; this.fx.push({ k: 'token', n: this.got }); } }
    for (const c of this.cars) if (!c.done && !c.traffic && c.s >= this.total && !this.endless) { c.done = this.go - (c.s - this.total) / max(20, c.v); if (c === you) this.finish(); }
    const lap = floor(you.s / this.T.L); if (lap > (this.lap || 0) && !you.done) { this.lap = lap; if (lap < this.laps) this.fx.push({ k: 'lap', n: lap + 1 }); }
    if (this.gateAt && !you.done) {
      this.sun -= dt;
      if (this.gate < this.gateAt.length && you.s >= this.gateAt[this.gate]) { this.gate++; if (this.gate < this.gateAt.length || this.endless) { const add = this.lift(this.gate); this.fx.push({ k: 'gate', add, n: this.gate }); } }
      if (this.sun <= 0) { this.sun = 0; you.done = this.go; this.lost = true; this.over = true; this.fx.push({ k: 'sunset' }); }
    }
    if (this.endless) for (const c of this.cars) if (c.traffic && c.s < you.s - 60) { c.s = you.s + 1700 + this.r() * 1500; c.x = c.aim = LANES[floor(this.r() * 4)]; }
  }
  finish() { this.over = true; this.pos = this.rank(); this.fx.push({ k: 'finish', pos: this.pos }); }
  // 3 gold, 2 silver, 1 bronze, 0 nothing
  medal() {
    if (this.kind === 'race') return this.pos === 1 ? 3 : this.pos <= 3 ? 2 : this.pos <= 6 ? 1 : 0;
    if (this.kind === 'sun') return this.lost ? 0 : this.sun > 7 ? 3 : this.sun > 3.5 ? 2 : 1;
    const gap = this.pos === 1 ? 0 : (this.ace.s - this.you.s) / this.par; return gap === 0 ? 3 : gap < 1 ? 2 : gap < 3 ? 1 : 0;
  }

  drive(c, input, dt) {
    const T = this.T, b = bendAt(T, c.s), off = abs(c.x) > HALF + .4; c.steer += clamp(input.steer - c.steer, -12 * dt, 12 * dt); c.brake = input.brake;
    if (input.boost && !c.held && c.boost <= 0 && c.charge >= 1 && c.v > 8) { c.charge -= 1; c.boost = BOOST; c.v += 9; this.fx.push({ k: 'boost' }); } c.held = input.boost;
    // In another car's wake.
    c.slip = 0; for (const o of this.cars) { const d = o.s - c.s; if (o !== c && d > LONG && d < 52 && abs(o.x - c.x) < 1.6 && o.v > 30) c.slip = max(c.slip, 1 - (d - LONG) / 60); }
    if (c.slip) c.charge = min(FULL, c.charge + c.slip * .42 * c.tow * dt);
    c.boost = max(0, c.boost - dt); let top = c.top * (1 - slopeAt(T, c.s) * .22) * (c.boost > 0 ? FASTER : 1 + c.slip * .035) * (1 - abs(c.steer) * .012);
    if (input.brake) c.v = max(0, c.v - 105 * dt); else if (c.v < top) c.v += c.acc * (c.boost > 0 ? 2.4 : 1) * (1 - (c.v / top) ** 2 * .93) * dt; else c.v -= (c.v - top) * 1.1 * dt;
    if (off && c.v > 62 && !c.air) c.v -= (c.v - 62) * 2.1 * dt; c.off = off;
    const throwOut = c.air ? 0 : b * c.v * c.v * PUSH; c.lx = c.steer * c.grip * min(1, c.v / 40) * (c.air ? .6 : 1) - throwOut; c.x += (c.lx + c.bump) * dt; c.bump *= 1 - min(1, 5 * dt); c.hard = abs(throwOut) / c.grip; this.roll(c, dt);
    if (abs(c.x) > WALL) { c.x = sign(c.x) * WALL; if (c.v > 40) { this.fx.push({ k: 'wall', v: c.v }); c.v *= .55; c.boost = 0; c.bump = -sign(c.x) * 9; } }
  }
  // On along the road, and over its crests: a car that the road drops away from flies until it meets it again.
  roll(c, dt) {
    const T = this.T, z = highAt(T, c.s) + c.h; c.s += max(0, c.v) * dt; const road = highAt(T, c.s); c.vy -= FALL * dt; const at = z + c.vy * dt;
    if (at <= road) { if (c.air) { if (c === this.you) this.fx.push({ k: 'land', v: c.air }); c.air = 0; } c.h = 0; c.vy = min(LEAP, slopeAt(T, c.s) * c.v); }
    else { c.h = at - road; if (c.air || c.h > .22) { if (!c.air && c === this.you) this.fx.push({ k: 'air' }); c.air = (c.air || 0) + dt; } }
  }
  // Rivals fight for it: the one you are about to pass moves across, the one beside you leans on you, and
  // the one you have just passed comes back. They look for a gap when stuck, and lift for the hardest bends.
  rival(c, dt) {
    const b = bendAt(this.T, c.s + 30), hold = b ? sqrt(20.4 / (PUSH * abs(b))) : 999, y = this.you, gap = c.s - y.s; let top = min(c.done ? 90 : c.top * (c === this.you ? .8 : 1) * (1 - slopeAt(this.T, c.s) * .14), hold * 1.03);
    if (c.ace && !c.done) { c.charge += dt * (.085 + this.place * .004); if (c.charge > 1 && !b) { c.charge = 0; c.boost = BOOST; } c.boost = max(0, c.boost - dt); if (c.boost > 0) top *= 1.16; top *= clamp(1 - gap / 14000, .965, 1.025); }
    else if (!c.traffic && c !== y && !c.done) { if (c.boost > 0) { c.boost -= dt; top *= 1.13; } top *= clamp(1 - gap / 9000, .96, 1.03); }
    let stuck = null, near = 1e9; for (const o of this.cars) { if (o === c) continue; const d = o.s - c.s; if (d > 0 && d < 80 && d < near && abs(o.x - c.aim) < WIDE + .7 && o.v < c.v + 3) { near = d; stuck = o; } }
    c.think = (c.think || 0) - dt;
    if (stuck && c.think <= 0) { c.think = .6 + this.r() * .8; let best = null, room = near; for (const x of LANES) { if (abs(x - c.x) > 6) continue; let free = 130; for (const o of this.cars) { const d = o.s - c.s; if (o !== c && abs(o.x - x) < WIDE + .8 && d > -LONG - 3 && d < free) free = d < LONG ? -1 : d + (o.v - c.v) * .6; } if (free > room + 4) { room = free; best = x; } } if (best !== null) c.aim = best; }
    if (!c.traffic && c !== y && !c.done && !y.done && this.go > 2) {
      c.mean = (c.mean ?? 1 + this.r() * 3) - dt; const side = c.x - y.x, close = y.v - c.v;
      if (c.mean <= 0) {
        if (gap > 9 && gap < 60 && close > 2 && abs(side) < 4.6 && abs(side) > .8) { c.aim = y.x; c.think = .9; c.mean = 3.5 + this.r() * 4; } // in your way
        else if (abs(gap) < 5 && abs(side) < 4.9) { c.aim = y.x - sign(side) * .4; c.think = .5; c.mean = 3 + this.r() * 4; }                     // into your door
        else if (gap < -6 && gap > -34 && close > 0) { c.boost = 1.5; c.mean = 6 + this.r() * 5; }                                                // and back past you
      }
      c.aim = clamp(c.aim, -7.2, 7.2);
    }
    if (near < 16 && stuck && abs(stuck.x - c.x) < WIDE + .3) top = min(top, stuck.v * .985);
    const want = clamp((c.aim + Math.sin(this.t * .7 + c.wob) * .4 - c.x) * 2.6, -10, 10); c.steer += (want / 11 - c.steer) * min(1, 5 * dt); c.x += (want + c.bump) * dt; c.bump *= 1 - min(1, 5 * dt); c.x = clamp(c.x, -HALF + .9, HALF - .9);
    c.v += c.v < top ? c.acc * (1 - (c.v / top) ** 2 * .9) * dt : -min((c.v - top) * 2.5, 85) * dt; this.roll(c, dt);
  }
  // Bumps. Run into someone and you lose your speed to them; lean on someone and you both slide off.
  touch() {
    const a = this.cars, hit = (o) => { if (this.t - (this.hitAt ?? -1) > .22) { this.hitAt = this.t; this.fx.push({ k: 'bump', ...o }); } }; for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
      const p = a[i], q = a[j], ds = q.s - p.s, dx = q.x - p.x; if (abs(ds) >= LONG || abs(dx) >= WIDE || abs(p.h - q.h) > 1.1) continue;
      const mine = p === this.you || q === this.you, [back, front] = ds > 0 ? [p, q] : [q, p], ox = WIDE - abs(dx), os = LONG - abs(ds);
      if (ox > .55 && os < 2.4) { // from behind
        const dv = back.v - front.v; if (dv > 0) { back.v = front.v - min(dv, 40) * (back === this.you ? .3 : .1); front.v += min(dv * .35, 9); if (back === this.you) { back.boost = 0; back.bump += sign(back.x - front.x || 1) * 4; } if (mine && dv > 3) hit({ v: dv, rear: true }); }
        back.s -= os * (back === this.you ? 1 : .5); if (back !== this.you) front.s += os * .2;
      } else { const d = sign(dx) || 1; p.x -= d * ox / 2; q.x += d * ox / 2; p.bump = -d * 7; q.bump = d * 7; if (mine) { this.you.v *= .985; hit({ v: 4 }); } }
    }
  }
}
