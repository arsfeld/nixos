// What a level is described with. Places are given on a world: [lat, lon] in degrees on a ball
// (90 is the top, lon 0 faces +z), or [x, y, z] near any other shape, which snaps to its surface.
// A place has a point, an up, and a way it faces: north on a ball, +z elsewhere, turned by `yaw`.
import { World, FEEL } from './sim.js';
import { V, Q, Solid, Field, facing, dir, v, rng, RAD, clamp, ss } from './solid.js';
import { foe } from './foes.js';
import { THEMES } from './themes.js';
import { BOSS } from './bosses.js';
const { abs, max, min, hypot, sin, cos, PI, sqrt } = Math, Y = new V(0, 1, 0);

class Planet {
  constructor(w, s, f) { this.w = w; this.s = s; this.f = f; }
  at(where, { lift = 0, yaw = 0, into } = {}) {
    const s = this.s, p = new V(), up = new V(), n = new V(); let fwd;
    if (where.length === 2) { p.copy(dir(...where)).multiplyScalar(s.type === 'cave' ? s.R * .5 : s.reach + 2).applyQuaternion(s.q).add(s.pos); } else p.set(...where).applyQuaternion(s.q).add(s.pos);
    for (let i = 0; i < 24; i++) { const d = s.sd(p); if (abs(d) < .002) break; p.addScaledVector(s.type === 'ball' ? n.copy(p).sub(s.pos).normalize() : s.normal(p, n), -d); }
    if (this.f) this.f.up(p, up); else s.normal(p, up); fwd = s.type === 'ball' || s.type === 'cave' ? new V(0, 1, 0).applyQuaternion(s.q) : new V(0, 0, 1).applyQuaternion(s.q); fwd.addScaledVector(up, -fwd.dot(up)); if (fwd.lengthSq() < .02) { fwd.copy(s.type === 'ball' ? new V(0, 0, -1) : new V(0, 1, 0)).applyQuaternion(s.q).addScaledVector(up, 0); fwd.addScaledVector(up, -fwd.dot(up)); } fwd.normalize().applyAxisAngle(up, yaw * RAD);
    const o = { p: p.addScaledVector(up, lift), up, fwd, s, P: this }; if (into) { const [x, y, z] = into, r = new V().crossVectors(up, fwd); o.p.addScaledVector(r, x).addScaledVector(up, y).addScaledVector(fwd, z); } return o;
  }
  // Points along the ground from place to place, n of them for each leg.
  path(list, n, o) { const out = [], F = list.map((q) => (q.p ? q : this.at(q))); for (let i = 0; i < F.length - 1; i++) for (let k = 0; k < n; k++) { const a = F[i].p.clone().lerp(F[i + 1].p, k / n).sub(this.s.pos).applyQuaternion(this.s.iq); if (this.s.type === 'ball') a.setLength(this.s.R + 3); out.push(this.at(a.toArray(), o)); } out.push(this.at(F.at(-1).p.clone().sub(this.s.pos).applyQuaternion(this.s.iq).toArray(), o)); return out; }
}

export class Build extends World {
  constructor(theme) { super(); this.theme = THEMES[theme]; this.themeName = theme; this.planets = []; this.keep = []; this.stars = 0; this.way = []; }
  go(...a) { this.way.push(...a.map((q) => (q instanceof Planet ? q.s : q))); } // the way through, for the bot

  // ——— worlds to stand on ———
  world(type, pos, size, o = {}) { const s = new Solid(type, pos, { mat: 'ground', ...size, ...o }); this.solids.push(s); const f = new Field({ solid: s, range: o.range ?? 13, rank: o.rank ?? 0, cam: o.cam }); this.fields.push(f); const P = new Planet(this, s, f); this.planets.push(P); P.flora = o.flora ?? 1; return P; }
  ball(pos, R, o) { return this.world('ball', pos, { R }, o); }
  slab(pos, h, o) { return this.world('box', pos, { h, round: min(.5, ...h) }, o); }
  // A ball of sand under shallow water; its hills are the islands.
  pool(pos, R, o = {}) { const P = this.ball(pos, R, { tide: R + .5, ...o }); this.solids.push(new Solid('ball', pos, { R: R + .5, mat: 'water', ghost: 1 })); return P; }
  // A ball of fire with what stands out of it.
  blaze(pos, R, o = {}) { return this.ball(pos, R, { mat: 'lava', hot: 1, flora: 0, ...o }); }
  // Something flat to stand on, its top `h` above the ground.
  isle(P, where, R, h = .5, o = {}) { const f = P.at(where, { yaw: o.yaw || 0 }); return this.solid('cyl', { ...f, p: f.p.clone().addScaledVector(f.up, h - .55) }, { R, H: .55, round: .2 }, { mat: 'stone', ...o }); }
  // Landing here turns the gravity of every space named `grp` over.
  flipper(at, grp, R = 1.1, o = {}) { const f = this.spotOf(at); return this.solid('cyl', { ...f, p: f.p.clone().addScaledVector(f.up, .02) }, { R, H: .12, round: .06 }, { mat: 'flip', flip: grp, ...o }); }
  gear(at, R, o = {}) { return this.solid('cyl', at, { R, H: .28, round: .1 }, { mat: null, model: 'gear', mscale: [R, 1.65, R], ...o }); }
  disc(pos, R, H, o) { return this.world('cyl', pos, { R, H, round: min(.4, H) }, o); }
  pill(pos, R, H, o) { return this.world('cap', pos, { R, H }, o); }
  donut(pos, R, r, o) { return this.world('ring', pos, { R, r }, o); }
  tube(pos, R, H, o) { return this.world('tube', pos, { R, H, thick: .8 }, { range: R * .98, rank: 1, ...o }); }
  // A stretch of space with one way down. down: [x, y, z]; grp names fields a flip pad turns over.
  sky(pos, h, o = {}) { const f = new Field({ pos, h, down: o.down || [0, -1, 0], rank: 2, cam: o.cam, grp: o.grp }); f.down0 = f.down.clone(); this.fields.push(f); return f; }
  // ——— platforms: `at` is a place, or a point with y up ———
  spotOf(at) { return at.p ? at : { p: v(at), up: new V(0, 1, 0), fwd: new V(0, 0, 1) }; }
  solid(type, at, size, o = {}) {
    const f = this.spotOf(at), q = facing(f.up, f.fwd); if (o.yaw) q.multiply(new Q().setFromAxisAngle(Y, o.yaw * RAD)); if (o.pitch) q.multiply(new Q().setFromAxisAngle(new V(1, 0, 0), o.pitch * RAD)); if (o.roll) q.multiply(new Q().setFromAxisAngle(new V(0, 0, 1), o.roll * RAD));
    const L = (a) => v(a).applyQuaternion(q), k = { mat: 'trim', ...size, ...o, turn: q }; if (o.need) { k.off = true; }
    if (o.move) { const m = Array.isArray(o.move) ? { to: o.move } : o.move; k.move = { ...m, time: m.time ?? o.time ?? 2.4, ph: m.ph ?? o.ph ?? 0, path: [f.p.clone(), ...(Array.isArray(m.to[0]) ? m.to : [m.to]).map((d) => f.p.clone().add(L(d)))] }; }
    if (o.spin) k.spin = { axis: o.spin.axis ? L(o.spin.axis).normalize() : f.up.clone(), ...(typeof o.spin === 'number' ? { speed: o.spin } : { ...o.spin, axis: o.spin.axis ? L(o.spin.axis).normalize() : f.up.clone() }) };
    if (o.orbit) k.orbit = { c: o.orbit.c?.s ? o.orbit.c.s.pos.clone() : v(o.orbit.c), axis: v(o.orbit.axis || [0, 1, 0]).normalize(), speed: o.orbit.speed ?? .4, ph: o.orbit.ph, face: o.orbit.face ?? true };
    if (o.fall) k.fall = { t: 0, wait: o.fall === true ? .75 : o.fall, up: f.up.clone() }; if (o.belt) k.belt = v(o.belt);
    const s = new Solid(type, f.p, k); s.place(f.p, q); s.q0.copy(q); s.frame = f; this.solids.push(s); this.keep.push([f.p, max(1.6, (size.R || hypot(size.h?.[0] || 1, size.h?.[2] || 1)) + .8)]); return s;
  }
  plat(at, h, o) { return this.solid('box', at, { h, round: min(.18, ...h) }, o); }
  round(at, R, o = {}) { return this.solid('cyl', at, { R, H: o.H ?? .25, round: min(.18, o.H ?? .25) }, o); }
  // A platform whose top is `lift` above the ground at a place.
  on(P, where, lift = 0, o = {}) { return P.at(where, { lift, ...o }); }
  top(s, x = 0, z = 0, lift = 0) { const h = s.type === 'box' ? s.h[1] : s.H, q = s.q; return { p: new V(x, h + lift, z).applyQuaternion(q).add(s.pos), up: new V(0, 1, 0).applyQuaternion(q), fwd: new V(0, 0, 1).applyQuaternion(q), s }; }
  // ——— things ———
  put(kind, at, o = {}) { const f = this.spotOf(at), t = { kind, p: f.p.clone(), up: f.up.clone(), fwd: f.fwd.clone(), q: facing(f.up, f.fwd), s: f.s, ...o }; if (o.lift) t.p.addScaledVector(t.up, o.lift); if (o.need) t.off = true; if (o.tag) this.count(o.tag); this.things.push(t); if (['chime', 'pad', 'peg', 'orb', 'horn', 'ride', 'bell'].includes(kind) && !o.hidden && !o.extra) this.way.push(t); if (!['berry', 'hint', 'wait', 'draft'].includes(kind)) this.keep.push([f.p, kind === 'horn' || kind === 'npc' ? 2.6 : 1.5]); return t; }
  start(at) { const h = this.h; h.p.copy(at.p).addScaledVector(at.up, .05); h.up.copy(at.up); h.see.copy(at.up); h.face.copy(at.fwd); this.spot = { p: at.p.clone(), up: at.up.clone(), fwd: at.fwd.clone(), s: at.s }; this.first = this.spot; this.keep.push([at.p, 2.6]); }
  berry(at, lift = .7, o) { this.stars++; return this.put('berry', at, { lift, ...o }); }
  line(P, list, n = 4, lift = .7) { for (const f of P.path(list, n)) this.berry(f, lift); }
  row(a, b, n, arc = 0) { const A = v(a), B = v(b); for (let i = 0; i < n; i++) { const k = n > 1 ? i / (n - 1) : 0, p = A.clone().lerp(B, k); p.y += sin(k * PI) * arc; this.berry({ p, up: new V(0, 1, 0), fwd: new V(0, 0, 1) }, 0); } }
  hoop(at, r = 1.6, n = 8, lift = .8) { const f = this.spotOf(at), x = new V().crossVectors(f.up, f.fwd); for (let i = 0; i < n; i++) { const a = i / n * 2 * PI; this.berry({ ...f, p: f.p.clone().addScaledVector(x, sin(a) * r).addScaledVector(f.fwd, cos(a) * r) }, lift); } }
  over(at, high = 3, n = 4) { for (let i = 0; i < n; i++) this.berry(at, 1 + i * high / n); } // a stack, to be jumped through
  chime(at, tag, o = {}) { return this.put('chime', at, { lift: .9, tag, ...o }); }
  dew(at, o) { return this.put('dew', at, { lift: .8, ...o }); }
  bell(at, o = {}) { this.keep.push([this.spotOf(at).p, 3]); return this.put('bell', at, { lift: .55, ...o }); }
  hidden(at, o = {}) { return this.bell(at, { ...o, hidden: true }); }
  crate(at, n = 3, o = {}) { const t = this.put('crate', at, { n, ...o }), f = this.spotOf(at); t.s = new Solid('cyl', f.p.clone().addScaledVector(f.up, .36), { R: .36, H: .36, round: .1, turn: facing(f.up, f.fwd), mat: null, carried: t }); if (o.need) t.s.off = true, t.s.need = o.need; this.solids.push(t.s); return t; }
  lantern(at, o) { const f = this.spotOf(at); return this.put('lantern', at, { spot: { p: f.p.clone(), up: f.up.clone(), fwd: f.fwd.clone(), s: f.s }, ...o }); }
  pad(at, tag, o) { return this.put('pad', at, { tag, ...o }); }
  orb(at, tag, o) { const t = this.put('orb', at, { tag, ...o }); this.solids.push(new Solid('cap', t.p.clone().addScaledVector(t.up, .5), { R: .25, H: .4, turn: t.q, mat: null })); return t; }
  peg(at, tag, o) { const t = this.put('peg', at, { tag, ...o }); t.s = new Solid('cyl', t.p.clone().addScaledVector(t.up, .45), { R: .33, H: .45, round: .06, turn: t.q, mat: null, press: 1 }); this.solids.push(t.s); return t; }
  drum(at, power = 17, o = {}) { const t = this.put('drum', at, { power, ...o }); const s = new Solid('cyl', t.p.clone().addScaledVector(t.up, .3), { R: .8, H: .3, round: .1, turn: t.q, mat: null, drum: power, slip: 1 }); if (o.need) { s.off = true; s.need = o.need; } t.s = s; this.solids.push(s); return t; }
  power(at, power, time = 20, o) { return this.put('power', at, { lift: .9, power, time, ...o }); }
  beam(at, len, o = {}) { const t = this.put('beam', at, { len, arms: 2, speed: 1.1, lift: 0, ...o }); t.lift = o.lift ?? .45; t.p = this.spotOf(at).p.clone(); t.x = t.fwd.clone(); this.solids.push(new Solid('cyl', t.p.clone().addScaledVector(t.up, .35), { R: .42, H: .4, turn: t.q, mat: null })); this.keep.push([t.p, len + .8]); return t; }
  jet(at, o = {}) { return this.put('jet', at, { high: 3.4, fire: 1.5, rest: 1.7, ph: 0, ...o }); }
  spike(at, o = {}) { return this.put('spike', at, { r: .5, model: this.theme.spike || 'urchin', ...o }); }
  draft(at, high = 8, wide = 1.5, power = 9) { return this.put('draft', at, { high, wide, power }); }
  // A boulder rolling for ever round a ball: starts at `where`, goes the way that place faces.
  boulder(P, where, o = {}) { const f = P.at(where, { yaw: o.yaw || 0 }), r = o.r ?? .95, c = P.s.pos.clone(), from = f.p.clone().addScaledVector(f.up, r * .96).sub(c), axis = new V().crossVectors(from, f.fwd).normalize(); const t = this.put('boulder', f, { r, c, from, axis, R: from.length(), speed: o.speed ?? 4, loop: 1, ph: o.ph ?? 0 }); for (let i = 0; i < 24; i++) this.keep.push([from.clone().applyAxisAngle(axis, i / 24 * 2 * PI).add(c), r + 1.1]); return t; }
  rolling(list, o = {}) { const path = []; let step = .4; for (let i = 0; i < list.length - 1; i++) { const a = v(list[i]), b = v(list[i + 1]), n = Math.ceil(a.distanceTo(b) / step); for (let k = 0; k < n; k++) path.push(a.clone().lerp(b, k / n)); } const t = this.put('boulder', { p: path[0].clone(), up: new V(0, 1, 0), fwd: new V(0, 0, 1) }, { r: .95, speed: 6, step, once: 1, ph: 0, path, ...o }); t.ph = (o.ph || 0) * path.length; return t; }
  foe(kind, P, where, o = {}) { const f = where.p ? where : P.at(where, { yaw: o.yaw || 0 }), t = foe(kind, f, P.s || P, o); if (o.tag) this.count(o.tag); if (o.need) t.off = true; this.foes.push(t); if (o.tag) this.way.push(t); return t; }
  // Who waits at the end. What needs 'boss' appears once it is beaten.
  fight(kind, P, where, o = {}) { this.boss = new BOSS[kind](this, P, where, { kind, ...o }); this.keep.push([this.boss.p, 4]); return this.boss; }
  pillar(P, where, o = {}) { const f = P.at(where), s = this.solid('cyl', { ...f, p: f.p.clone().addScaledVector(f.up, 1) }, { R: .75, H: 1.5, round: .3 }, { mat: 'stone', pillar: 1, ...o }); return s; }
  npc(model, at, lines, o = {}) { this.keep.push([this.spotOf(at).p, 2.5]); return this.put('npc', at, { model, lines: [].concat(lines), r: 3.2, ...o }); }
  hint(at, text, o = {}) { return this.put('hint', at, { lines: [text], r: 3.6, ...o }); }
  wait(tag, test) { return this.put('wait', [0, 0, 0], { tag, test }); }
  // Something that only stands there. r: how wide it is to bump into (0: walk through).
  prop(model, at, { scale = 1, r = 0, h = 1.2, yaw = 0, fade = 1 } = {}) { const f = this.spotOf(at), q = facing(f.up, f.fwd); q.multiply(new Q().setFromAxisAngle(Y, yaw * RAD)); this.decor.push({ model, p: f.p.clone(), q, scale, fade, s: f.s }); if (r) { this.solids.push(new Solid('cap', f.p.clone().addScaledVector(f.up, h * .5), { R: r, H: h * .5, turn: q, mat: null })); } this.keep.push([f.p, max(.8, r + .9)]); }
  // ——— ways on ———
  horn(at, to, o = {}) {
    const f = this.spotOf(at), t = this.put('horn', at, { ...o }); t.to = { p: to.p.clone(), up: to.up.clone(), fwd: to.fwd.clone(), s: to.s }; this.keep.push([to.p, 2.6]); const gap = f.p.distanceTo(to.p), k = o.arc ?? clamp(gap * .5, 7, 34);
    t.a = f.p.clone().addScaledVector(f.up, .6); t.b = f.p.clone().addScaledVector(f.up, k); t.c = to.p.clone().addScaledVector(to.up, k * .9); if (o.via) { const m = v(o.via).sub(f.p.clone().add(to.p).multiplyScalar(.5)).multiplyScalar(.66); t.b.add(m); t.c.add(m); } t.d = to.p.clone().addScaledVector(to.up, 1.3); t.time = o.time ?? clamp(gap / 19, 1.5, 3.4); t.n = o.n ?? this.things.filter((q) => q.kind === 'horn').length; const m = o.berries ?? 6;
    for (let i = 0; i < m; i++) { const e = .28 + i / m * .5, w = 1 - e, p = t.a.clone().multiplyScalar(w * w * w).addScaledVector(t.b, 3 * w * w * e).addScaledVector(t.c, 3 * w * e * e).addScaledVector(t.d, e * e * e); this.berry({ p, up: to.up.clone(), fwd: to.fwd.clone(), s: null }, 0, o.need ? { need: o.need } : {}); } return t;
  }
  // A ribbon of wind through points, to a landing place. What floats in it is given as
  // [how far along 0…1, across, up] in `berries` and `thorns`.
  ribbon(at, pts, to, o = {}) {
    const f = this.spotOf(at), P = [f.p.clone().addScaledVector(f.up, 1), ...pts.map(v), to.p.clone().addScaledVector(to.up, 2.5)], n = P.length - 1, N = n * 24, L = []; const cr = (i, u) => { const a = P[max(0, i - 1)], b = P[i], c = P[min(n, i + 1)], d = P[min(n, i + 2)], u2 = u * u, u3 = u2 * u; return new V().addScaledVector(a, -.5 * u3 + u2 - .5 * u).addScaledVector(b, 1.5 * u3 - 2.5 * u2 + 1).addScaledVector(c, -1.5 * u3 + 2 * u2 + .5 * u).addScaledVector(d, .5 * u3 - .5 * u2); };
    const raw = []; for (let i = 0; i <= N; i++) { const k = i / N * n, j = min(n - 1, Math.floor(k)); raw.push(cr(j, k - j)); } let len = 0; const acc = [0]; for (let i = 1; i <= N; i++) acc.push((len += raw[i].distanceTo(raw[i - 1]))); const M = Math.ceil(len / 1.2); let j = 0; for (let i = 0; i <= M; i++) { const d = i / M * len; while (j < N - 1 && acc[j + 1] < d) j++; L.push({ p: raw[j].clone().lerp(raw[j + 1], (d - acc[j]) / (acc[j + 1] - acc[j] || 1)) }); }
    const q = new Q(); let u = f.up.clone(); L.forEach((l, i) => { l.t = L[min(M, i + 1)].p.clone().sub(L[max(0, i - 1)].p).normalize(); if (i) { q.setFromUnitVectors(L[i - 1].t, l.t); u.applyQuaternion(q); } l.u = u.addScaledVector(l.t, -u.dot(l.t)).normalize().clone(); }); const end = to.up; L.forEach((l, i) => { l.u.lerp(end, ss(.75, 1, i / M)); l.u.addScaledVector(l.t, -l.u.dot(l.t)).normalize(); });
    const t = this.put('ride', at, { L, len, speed: o.speed ?? 17, to: { p: to.p.clone(), up: to.up.clone(), fwd: to.fwd.clone(), s: to.s }, ...(o.need && { need: o.need }), tag: o.tag }); this.keep.push([to.p, 2.6]); const g = {}; const place = ([s, x, y]) => { this.along(t, s, g); return { p: g.p.clone().addScaledVector(g.x, -x).addScaledVector(g.u, y), up: g.u.clone(), fwd: g.t.clone() }; };
    for (const b of o.berries || []) this.berry(place(b), .5); for (const b of o.thorns || []) { const c = place(b); this.put('spike', c, { r: b[3] ?? .8, model: 'boulder', float: 1, lift: .3 }); } t.place = place; return t;
  }
  // Called once the level is described: plants the worlds and counts what there is.
  finish() {
    const th = this.theme, R = rng(this.themeName.length * 77 + this.solids.length); const free = (p, r) => { for (const [q, k] of this.keep) if (q.distanceToSquared(p) < (k + r) * (k + r)) return false; return true; };
    for (const P of this.planets) { const s = P.s; if (s.mat !== 'ground' || !P.flora || s.type === 'tube' && P.flora === 1 && false) continue; const area = s.type === 'ball' ? 12.6 * s.R * s.R : s.type === 'box' ? 8 * (s.h[0] * s.h[1] + s.h[1] * s.h[2] + s.h[0] * s.h[2]) : s.type === 'cyl' ? 6.3 * s.R * (s.R + 2 * s.H) : s.type === 'cap' ? 12.6 * s.R * (s.R + s.H) : s.type === 'ring' ? 39 * s.R * s.r : 12.6 * s.R * s.H;
      for (const [model, per, lo, hi, r, o = {}] of th.flora) { const n = Math.min(o.max ?? 60, Math.round(area / 100 * per * P.flora * (.8 + R() * .4))); for (let i = 0, tries = 0; i < n && tries < n * 4; tries++) {
        const a = R() * 2 * PI, u = R() * 2 - 1, q = sqrt(1 - u * u); let w; if (s.type === 'ball') w = [q * cos(a) * 99, u * 99, q * sin(a) * 99]; else if (s.type === 'box') { const k = [0, 1, 2].map((j) => (R() * 2 - 1) * s.h[j]), j = [s.h[1] * s.h[2], s.h[0] * s.h[2], s.h[0] * s.h[1]]; let z = R() * (j[0] + j[1] + j[2]), e = 0; while (z > j[e]) z -= j[e++]; k[e] = (R() < .5 ? -1 : 1) * (s.h[e] + .5); w = k; } else if (s.type === 'ring') { const b = R() * 2 * PI; w = [(s.R + cos(b) * s.r * 1.2) * cos(a), sin(b) * s.r * 1.2, (s.R + cos(b) * s.r * 1.2) * sin(a)]; } else if (s.type === 'tube') w = [cos(a) * s.R * .8, (R() * 2 - 1) * s.H * .95, sin(a) * s.R * .8]; else if (s.type === 'cyl') { const top = R() < s.R / (s.R + 2 * s.H), d = sqrt(R()) * s.R; w = top ? [cos(a) * d, (R() < .5 ? 1 : -1) * (s.H + .5), sin(a) * d] : [cos(a) * (s.R + .5), (R() * 2 - 1) * s.H, sin(a) * (s.R + .5)]; } else w = [cos(a) * q * (s.R + 1), u * (s.R + s.H), sin(a) * q * (s.R + 1)];
        const f = P.at(w), k = lo + R() * (hi - lo); if (!free(f.p, r * k + (o.clear || 0))) continue; if (s.normal(f.p, new V()).dot(f.up) < .86) continue; if (r > .2 && this.solids.some((z) => z !== s && z.on && z.sd(f.p) < 1.1)) continue; f.fwd.applyAxisAngle(f.up, R() * 6.3); i++;
        if (o.tiny) { this.decor.push({ model, p: f.p, q: facing(f.up, f.fwd), scale: k, tiny: 1, s }); } else { this.prop(model, f, { scale: k, r: o.solid ? o.solid * k : 0, h: o.tall ?? 1.4 }); } } } }
    this.total = this.things.filter((t) => t.kind === 'berry').length + this.things.filter((t) => t.kind === 'crate').reduce((a, c) => a + c.n, 0); this.moveSolids(1e-6); for (const s of this.solids) { s.v.set(0, 0, 0); s.spinV.set(0, 0, 0); } for (const f of this.fields) if (f.grp) f.down0 = f.down.clone(); return this;
  }
}
