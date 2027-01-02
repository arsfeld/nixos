// The eye: follows over the shoulder, sits still for a scene, circles a fight.
import { THREE, U } from './look.js'; import { damp, clamp, turn, wrap, sin, cos, mix, min, max, hypot, atan2, PI, rand } from './util.js';
export class Cam {
  constructor() { this.c = new THREE.PerspectiveCamera(46, 1, .15, 1500); this.yaw = 0; this.pitch = .3; this.dist = 6.6; this.pos = new THREE.Vector3(0, 3, 6); this.at = new THREE.Vector3(); this.tp = new THREE.Vector3(); this.ta = new THREE.Vector3(); this.k = 6; this.shot = null; this.room = null; this.shake = 0; this.off = [0, 0]; this.of = [0, 0]; this.fov = 46; this.idle = 0; this.d = 6.6; }
  size(w, h) { this.w = w; this.h = h; const p = w / h; this.wide = p; this.c.aspect = p; }
  set(from, at, t = 1, o = {}) { this.shot = { from, at, k: o.cut ? 999 : 2.6 / max(.25, t), off: o.off || [0, 0], fov: o.fov, turn: o.turn || 0, t: 0 }; if (o.cut) { this.pos.set(...from); this.at.set(...at); } }
  free() { this.shot = null; this.k = 3; this.soft = .9; }
  look(dx, dy) { this.yaw = wrap(this.yaw - dx); this.pitch = clamp(this.pitch + dy, -.12, 1.15); this.idle = 1.4; }
  snap() { this.now = 1; }
  update(dt, h, place, sp = 0, steer = 0) {
    const P = this.pos, A = this.at, s = this.shot; let k = this.k, fov = (this.wide < 1 ? 58 : 46); this.soft = max(0, (this.soft || 0) - dt); let off = s ? s.off : [0, 0];
    if (s) { s.t += dt; k = s.k; let [x, y, z] = s.from; if (s.turn) { const a = s.turn * sin(s.t * .22), dx = x - s.at[0], dz = z - s.at[2]; x = s.at[0] + dx * cos(a) - dz * sin(a); z = s.at[2] + dx * sin(a) + dz * cos(a); } this.tp.set(x, y, z); this.ta.set(...s.at); if (s.fov) fov = s.fov * (this.wide < 1 ? 1.25 : 1); const gy = place?.G && !place.room ? place.G.y(x, z) + .5 : -9; if (this.tp.y < gy) this.tp.y = gy; }
    else if (place?.room) { const R = place.room, big = R.W > 18, d = (big ? 10.5 : 9.4) * (this.wide < .8 ? 1.28 : 1), p = .66, cx = clamp(h.x, -R.W / 2 + 3, R.W / 2 - 3) * (this.wide < 1 ? .9 : .55), cz = big ? h.z : clamp(h.z * .7 - .5, -2.4, 2); this.ta.set(cx, 1, cz - .3); this.tp.set(cx, 1 + sin(p) * d, cz - .3 + cos(p) * d); this.yaw = 0; k = 5; }
    else {
      if (this.idle > 0) this.idle -= dt; else if (sp > 1) { this.yaw = turn(this.yaw, this.yaw + steer * .9, 1.1 * min(1, sp / 5), dt); this.pitch = damp(this.pitch, .3, .8, dt); } const d0 = this.dist * (this.wide < 1 ? 1.16 : 1) * (place?.kind === 'cave' ? .84 : 1), up = 1.25, G = place?.G, Y = h.y + up; let pi = this.pitch, d = d0;
      if (G) { for (let n = 0; n < 15; n++) { let bad = 0; const cx = sin(this.yaw) * cos(pi), cz = cos(this.yaw) * cos(pi), sy = sin(pi); for (let q = .25; q <= 1; q += .25) { const gx = h.x + cx * d * q, gz = h.z + cz * d * q; if (max(G.y(gx, gz), place.water?.length ? 0 : -9) + .45 > Y + sy * d * q) { bad = 1; break; } } if (!bad) break; if (pi < (place.kind === 'cave' ? .7 : .85)) pi += .1; else if (d > 1.5) d *= .84; else break; } } this.d = damp(this.d, d, d < this.d ? 12 : 3, dt); this.pi = damp(this.pi ?? pi, pi, pi > (this.pi ?? pi) ? 9 : 3, dt); const e = max(this.pi, this.pitch);
      this.ta.set(h.x, Y + .12, h.z); this.tp.set(h.x + sin(this.yaw) * cos(e) * this.d, Y + sin(e) * this.d, h.z + cos(this.yaw) * cos(e) * this.d); k = this.soft > 0 ? 4 + 26 * (1 - this.soft / .9) : 40;
    }
    if (this.now || k > 900) { P.copy(this.tp); A.copy(this.ta); this.now = 0; } else { const f = 1 - Math.exp(-k * dt); P.lerp(this.tp, f); A.lerp(this.ta, s || place?.room ? f : 1 - Math.exp(-(this.soft > 0 ? k : 16) * dt)); } this.fov = damp(this.fov, fov, 4, dt); for (const i of [0, 1]) this.of[i] = damp(this.of[i], off[i], 4, dt);
    const c = this.c; c.position.copy(P); if (this.shake > .001) { const q = this.shake; c.position.x += rand(-q, q); c.position.y += rand(-q, q); this.shake = damp(q, 0, 6, dt); } c.lookAt(A); c.fov = this.fov; if (Math.abs(this.of[0]) + Math.abs(this.of[1]) > .002) c.setViewOffset(this.w, this.h, this.of[0] * this.w, this.of[1] * this.h, this.w, this.h); else c.clearViewOffset(); c.updateProjectionMatrix(); c.updateMatrixWorld(true); U.uEye.value.copy(c.position);
  }
  // where a point in the world is on the screen
  flat(v, out = {}) { const q = this.tv ||= new THREE.Vector3(); q.copy(v).project(this.c); out.x = (q.x + 1) / 2 * this.w; out.y = (1 - q.y) / 2 * this.h; out.in = q.z < 1; return out; }
}
