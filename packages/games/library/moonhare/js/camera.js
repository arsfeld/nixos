// The camera follows from behind and above, turns with the ground as she runs round a world, and
// eases round to where she is heading, so most of the time nobody has to steer it.
import { V, Q, clamp, lerp, ss } from './solid.js';
const { exp, max, min, sin, cos, PI, abs } = Math, A = new V(), B = new V(), C = new V(), q = new Q();
const q0 = new Q();
export class Eye {
  constructor() { this.up = new V(0, 1, 0); this.fwd = new V(0, 0, 1); this.look = new V(); this.p = new V(0, 5, 10); this.dist = 9; this.pitch = .5; this.clear = 9; this.yaw = 0; this.pit = 0; this.shake = 0; this.rest = 0; this.shot = null; this.q = new Q(); this.fov = 52; this.tall = false; }
  snap(h, fwd) { this.up.copy(h.up); this.fwd.copy(fwd || h.face).addScaledVector(h.up, -(fwd || h.face).dot(h.up)).normalize(); this.look.copy(h.p).addScaledVector(h.up, 1); this.yaw = this.pit = 0; this.clear = this.dist; this.snapped = true; }
  // Turned by hand: a drag, a stick or the mouse.
  steer(x, y) { this.fwd.applyAxisAngle(this.up, -x); this.pit = clamp(this.pit + y, -.55, .75); this.rest = 1.6; }
  behind(h) { this.goal = h.face.clone(); this.pit = 0; }
  // Where a push of the stick points, on the ground she stands on.
  aim(x, y, up, out) { A.copy(this.fwd).addScaledVector(up, -this.fwd.dot(up)); if (A.lengthSq() < .05) A.copy(this.up).addScaledVector(up, -this.up.dot(up)); A.normalize(); B.crossVectors(A, up).normalize(); return out.copy(B).multiplyScalar(x).addScaledVector(A, y); }
  update(w, dt, inp, cam) {
    const h = w.h, fly = h.st === 'fly' && !h.sink, ride = h.st === 'ride'; this.rest = max(0, this.rest - dt); const zone = h.f?.cam || {};
    // tilt with the ground
    const gap = this.up.angleTo(h.up), k = 1 - exp(-dt * (fly ? 2.6 : ride ? 5 : h.g ? 7 + gap * 3 : 4.2 + gap * 1.4)); // turned right over, she keeps her heading and the view rolls round it
    if (gap > 3) q.setFromAxisAngle(B.copy(this.fwd), .16); else q.setFromUnitVectors(this.up, h.up); q.slerp(q0, 1 - (gap > 3 ? 1 : min(k, dt * 5.5 / max(gap, .01)))); A.copy(this.up).applyQuaternion(q).normalize(); this.fwd.applyQuaternion(q); this.up.copy(A); this.fwd.addScaledVector(A, -this.fwd.dot(A)).normalize();
    // drift round to face the way she goes
    if (this.goal) { B.copy(this.goal).addScaledVector(this.up, -this.goal.dot(this.up)).normalize(); const a = Math.atan2(C.crossVectors(this.fwd, B).dot(this.up), this.fwd.dot(B)); this.fwd.applyAxisAngle(this.up, a * (1 - exp(-dt * 9))); if (abs(a) < .04) this.goal = null; }
    else if (zone.face) { B.set(...zone.face).addScaledVector(this.up, -A.set(...zone.face).dot(this.up)); if (B.lengthSq() > .05 && !this.rest) { B.normalize(); const a = Math.atan2(C.crossVectors(this.fwd, B).dot(this.up), this.fwd.dot(B)); this.fwd.applyAxisAngle(this.up, a * (1 - exp(-dt * 2.6))); } }
    else if (w.boss && w.boss.awake && !w.boss.dead && !fly && !this.rest) { B.copy(w.boss.p).sub(h.p).addScaledVector(this.up, -B.dot(this.up)); const l = B.length(); if (l > 2.5) { B.normalize(); const a = Math.atan2(C.crossVectors(this.fwd, B).dot(this.up), this.fwd.dot(B)); this.fwd.applyAxisAngle(this.up, clamp(a, -1, 1) * ss(2.5, 6, l) * dt * 2.3); } }
    else if (fly || ride) { B.copy(h.v).addScaledVector(this.up, -h.v.dot(this.up)); if (B.length() > 2) { B.normalize(); const a = Math.atan2(C.crossVectors(this.fwd, B).dot(this.up), this.fwd.dot(B)); this.fwd.applyAxisAngle(this.up, a * (1 - exp(-dt * (ride ? 6 : 2.4)))); } }
    else if (!this.rest && h.speed > 1.5) { B.copy(h.face).addScaledVector(this.up, -h.face.dot(this.up)).normalize(); const s = C.crossVectors(this.fwd, B).dot(this.up), c = this.fwd.dot(B), push = c < -.55 ? .25 : 1; this.fwd.applyAxisAngle(this.up, clamp(s, -.8, .8) * push * min(1.3, h.speed / 7.4) * dt * (this.auto ?? 1.35)); }
    if (!this.rest) this.pit *= exp(-dt * .7);
    const small = h.f?.solid?.type === 'ball' ? ss(9, 2.5, h.f.solid.R) : 0, tall = this.tall ? 1.22 : 1; const wantD = (fly ? 13 : ride ? 8.5 : zone.dist ?? 8.4 + small * 2) * tall * (this.near || 1) * (w.boss && !w.boss.dead ? 1.28 : 1), wantP = ride ? .22 : zone.pitch ?? (fly ? .35 : .48 + small * .2 + (w.boss && !w.boss.dead ? .06 : 0)); this.dist = lerp(this.dist, wantD, 1 - exp(-dt * 2.2)); this.pitch = lerp(this.pitch, wantP, 1 - exp(-dt * 2.4)); const pitch = clamp(this.pitch + this.pit, -.1, 1.35);
    // look a little above her, slower to follow a hop than a run
    A.copy(h.p).addScaledVector(h.up, 1.6 + (zone.lift || 0)); if (ride) A.addScaledVector(h.face, 3.5); B.copy(A).sub(this.look); const v = B.dot(this.up); B.addScaledVector(this.up, -v); const ky = gap > .5 ? 14 : fly ? 9 : h.g ? 9 : abs(v) > 2.2 ? 9 : 3.4; this.look.addScaledVector(B, 1 - exp(-dt * (fly ? 9 : 14))).addScaledVector(this.up, v * (1 - exp(-dt * ky))); if (this.look.distanceTo(A) > 9) this.look.copy(A); const r = B.copy(A).sub(this.look).dot(this.up), lim = clamp(r, -1.5, 2.1); if (r !== lim) this.look.addScaledVector(this.up, (r - lim) * (1 - exp(-dt * 22)));
    const off = A.copy(this.fwd).multiplyScalar(-cos(pitch)).addScaledVector(this.up, sin(pitch)); // from her to the camera
    if (fly) this.clear = this.dist; else if (gap > .7) this.clear = lerp(this.clear, this.dist, 1 - exp(-dt * 8)); else { let d = .6, hit = this.dist; for (let i = 0; i < 24 && d < this.dist; i++) { B.copy(this.look).addScaledVector(off, d); let m = 9; for (const s of w.near(B, 3, this._n ||= [])) { if (!s.mat || s.thru || s.beat !== undefined || s.echo) continue; m = min(m, s.sd(B)); } if (m < .32) { hit = max(1.6, d - .1); break; } d += max(.25, m * .8); } this.clear = hit < this.clear ? lerp(this.clear, hit, 1 - exp(-dt * 20)) : lerp(this.clear, hit, 1 - exp(-dt * 4.5)); }
    this.p.copy(this.look).addScaledVector(off, min(this.clear, this.dist)); if (this.shake > .001) { this.shake *= exp(-dt * 7); const t = w.t * 47; this.p.addScaledVector(this.up, sin(t) * this.shake).addScaledVector(C.crossVectors(this.fwd, this.up), sin(t * 1.31) * this.shake); }
    if (this.shot) { this.shot.t += dt; const s = this.shot, e = s.hold && s.t > s.hold ? 0 : 1; s.k = lerp(s.k ?? 0, e, 1 - exp(-dt * (s.ease ?? 3))); if (!e && s.k < .01) { this.shot = null; s.then?.(); } else { s.move?.(s, dt); this.p.lerp(s.p, s.k); B.copy(this.look).lerp(s.at, s.k); this.put(cam, B, s.up ? C.copy(this.up).lerp(s.up, s.k).normalize() : this.up, lerp(this.fov, s.fov ?? this.fov, s.k)); return; } }
    const f = h.dash > 0 ? 4 : ride ? 9 : fly ? 7 : 0; this.bump = lerp(this.bump || 0, f, 1 - exp(-dt * 6)); this.put(cam, B.copy(this.look).addScaledVector(this.up, -1.1 * ss(6, 2, min(this.clear, this.dist))), this.up, this.fov + this.bump);
  }
  put(cam, at, up, fov) { cam.position.copy(this.p); cam.up.copy(up); cam.lookAt(at); if (abs(cam.fov - fov) > .02) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); }
}
