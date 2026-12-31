// Someone in the world: a puppet with a place to stand, a way of standing, and somewhere to go.
import { T } from './render.js';
import { MOVES } from './people.js';
import { ease } from './rig.js';
const V = T.Vector3, turn = (a, b, k) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; };

export class Actor {
  constructor(g, id, rig, x, z, yaw = 0, o = {}) {
    this.g = g; this.id = id; this.rig = rig; this.moves = rig.moves || MOVES; this.pos = rig.pos; this.pos.set(x, g.place.y(x, z), z); rig.yaw = this.yaw = yaw; this.home = [x, z, yaw]; this.base = o.mv || 'idle'; this.t = Math.random() * 5; this.once = null; this.lift = 0; this.speed = 0; this.o = o; this.sink = o.sink || 0;
    this.tall = (rig.kind === 'person' ? 1.75 : { blob: 1.1, beast: 1.35, wisp: 1.7, wing: 1.9, scarab: 1, bloom: 1.5, golem: 2, wyrm: 3.6, engine: 3.4, still: 4 }[rig.kind] || 1.6) * rig.scale; g.P.scene.add(rig.mesh);
  }
  put(x, z, yaw = this.yaw) { this.pos.set(x, this.g.place.y(x, z) + this.lift, z); this.rig.yaw = this.yaw = yaw; this.trip = null; return this; }
  // Stand a certain way until told otherwise.
  stand(mv) { if (this.base !== mv) { this.base = mv; this.t = 0; } return this; }
  // Do something once; resolves when it is over.
  play(mv, rate = 1) { const m = this.moves[mv]; if (!m) return Promise.resolve(); if (!m.len) { this.stand(mv); return Promise.resolve(); } this.once?.done(); return new Promise((done) => { this.once = { m, t: 0, rate, done }; if (this.g.skipping) { this.once = null; done(); } }); }
  look(x, z) { if (x && x.pos) { z = x.pos.z; x = x.pos.x; } this.yaw = z === undefined ? x : Math.atan2(x - this.pos.x, z - this.pos.z); return this; }
  // Walk there around whatever is in the way.
  go(x, z, o = {}) {
    if (this.g.skipping) { this.put(x, z, o.yaw ?? this.yaw); return Promise.resolve(); } this.trip?.done?.(); const pts = o.straight ? [[x, z]] : this.g.place.land.path(this.pos.x, this.pos.z, x, z); return new Promise((done) => { this.trip = { pts, i: 0, v: o.v || 2.6, yaw: o.yaw, done, t: 0 }; });
  }
  // Glide in a set time, for fights: arc lifts off the ground.
  fly(x, z, time, o = {}) { const a = [this.pos.x, this.pos.z], y0 = this.pos.y - this.lift; if (o.face !== false && Math.hypot(x - a[0], z - a[1]) > .2) this.look(x, z); if (o.back) this.yaw += Math.PI; if (o.mv) this.stand(o.mv); return this.g.tween(time, (t) => { const k = (o.ease || ease)(t); this.pos.x = a[0] + (x - a[0]) * k; this.pos.z = a[1] + (z - a[1]) * k; this.lift = Math.sin(t * Math.PI) * (o.arc || 0) + (o.lift || 0) * t; this.pos.y = y0 + (this.g.place.y(x, z) - y0) * k + this.lift; }); }
  top(k = 1, out = new V()) { return out.set(this.pos.x, this.pos.y + this.tall * k, this.pos.z); }
  update(dt, wind) {
    const L = this.g.place.land; this.speed = 0; if (this.o.frozen) { this.ft ??= Math.random() * 3; this.trip = this.once = null; this.pos.y = L.y(this.pos.x, this.pos.z) - this.sink; this.rig.yaw = this.yaw; const m = this.moves[this.base] || this.moves.idle; this.rig.rate = 60; this.rig.set((this.base === 'run' || this.base === 'walk' ? this.moves[this.base] : m).f(m.len ? m.len * .5 : this.ft, this.rig)); this.rig.update(.016, 0); this.rig.mat.uniforms.uTint.value.set(.8, .86, .96); return; }
    if (this.trip) {
      const T0 = this.trip, p = T0.pts[T0.i]; T0.t += dt; if (!p) { this.trip = null; if (T0.yaw !== undefined) this.yaw = T0.yaw; T0.done(); }
      else { const dx = p[0] - this.pos.x, dz = p[1] - this.pos.z, d = Math.hypot(dx, dz), s = T0.v * dt; this.yaw = Math.atan2(dx, dz); this.speed = T0.v; if (d <= s) { this.pos.x = p[0]; this.pos.z = p[1]; T0.i++; } else { this.pos.x += dx / d * s; this.pos.z += dz / d * s; } }
    }
    if (this.moved) { this.speed = this.moved / Math.max(dt, .001); this.moved = 0; }
    if (!this.free) { const y = L.y(this.pos.x, this.pos.z) + this.lift - this.sink, d = y - this.pos.y; this.pos.y = Math.abs(d) > 1.2 ? y : this.pos.y + d * Math.min(1, dt * 14); }
    this.rig.yaw = turn(this.rig.yaw, this.yaw, Math.min(1, dt * (this.turn || 12))); this.t += dt; let m, t;
    if (this.once) { this.once.t += dt * this.once.rate; const o = this.once; if (o.t >= o.m.len) { this.once = null; o.done(); } else { m = o.m; t = o.t; } }
    if (!m) { const run = this.speed > 3.4, k = this.speed > .3 ? run ? 'run' : 'walk' : this.base; m = this.moves[k] || this.moves.idle; if (m.len && !this.once) { t = Math.min(this.t, m.len * .99); } else if (this.speed > .3) { this.st = (this.st || 0) + dt * (run ? this.speed / 5.2 : this.speed / 2.6) / Math.sqrt(this.rig.scale); t = this.st; const beat = Math.floor(t * (run ? 11.5 : 7.6) / Math.PI); if (beat !== this.beat) { this.beat = beat; if (this.loud) this.g.footfall(this, run); } } else t = this.t; }
    this.rig.rate = m.rate || 14; this.rig.set(m.f(t, this.rig)); this.rig.update(dt, wind);
    const u = this.rig.mat.uniforms; if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 6); u.uFlash.value = this.flash > .3 ? .85 : 0; } if (this.fadeTo !== undefined) { const f = u.uFade.value; u.uFade.value = this.fadeTo > f ? Math.min(this.fadeTo, f + dt * 2.4) : Math.max(this.fadeTo, f - dt * 1.8); }
  }
  tint(c) { this.rig.mat.uniforms.uTint.value.set(...c); return this; }
  blink(c = [1, 1, 1]) { this.flash = 1; this.rig.mat.uniforms.uFlashCol.value.set(...c, 1); }
  gone() { this.g.P.scene.remove(this.rig.mesh); this.rig.dispose(); this.trip?.done?.(); this.once?.done(); }
}
