// How everyone but Tansy moves their bones. Each takes what the rules say (where, how fast, doing
// what) and poses the model; joints ease, so a change of mind never snaps.
import { rigged } from './render.js';
import { V, Q, facing, clamp, ss, lerp } from './solid.js';
const { sin, cos, PI, abs, max, min, exp } = Math, q = new Q(), A = new V(), B = new V();
export class Actor {
  constructor(scene, model) { this.r = rigged(model); this.b = this.r.b; this.m = this.r.mesh; this.model = model; this.scene = scene; scene.add(this.m); this.q = new Q(); this.fresh = true; this.sq = [1, 1]; this.ph = Math.random() * 6; }
  free() { this.scene.remove(this.m); this.r.mat.dispose(); this.m.skeleton?.dispose(); }
  put(p, up, fwd, lift, dt, rate = 14) { facing(up, fwd, q); if (this.fresh) { this.q.copy(q); this.fresh = false; } else this.q.slerp(q, 1 - exp(-dt * rate)); this.m.position.copy(p).addScaledVector(up, lift); this.m.quaternion.copy(this.q); }
  // Ease joint j towards a turn.
  to(j, x = 0, y = 0, z = 0, k = 1) { const r = this.b[j]?.rotation; if (!r) return; r.x += (x - r.x) * k; r.y += (y - r.y) * k; r.z += (z - r.z) * k; }
  squash(y, k = 1) { const s = (this.sy = lerp(this.sy ?? 1, y, k)); this.m.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s)).multiplyScalar(this.size || 1); }
}
const both = (a, j, x, y, z, k) => { a.to(j + 'L', x, y, z, k); a.to(j + 'R', x, -y, -z, k); };

export function poseFoe(a, f, w, dt) {
  const t = w.t + a.ph, k = 1 - exp(-dt * 14), K = 1 - exp(-dt * 28); let lift = (f.h || 0) + (f.hop || 0), sq = 1, tip = 0; a.r.u.uFlash.value = f.safe > w.t ? .3 + .3 * sin(w.t * 40) : 0;
  if (f.dead) { const d = w.t - f.dead; if (f.how === 'dash') { a.put(f.p, f.up, f.fwd, 0, dt); a.m.quaternion.multiply(q.setFromAxisAngle(A.set(1, 0, 0), -d * 13)); a.size = ss(1.1, .6, d); a.squash(1); } else { a.size = d > .55 ? ss(.8, .55, d) : 1; a.squash(max(.16, 1 - d * 9), 1); } a.m.visible = a.size > .02 && !(f.again && d > 1.1); return; }
  a.size = f.size || 1; a.m.visible = true;
  switch (f.kind) {
    case 'puddock': a.r.u.uTint.value.set(1.5, .92, 1.1); if (f.st === 'hop') { const u = f.t / .62; both(a, 'leg', .9 - u * 1.6, 0, 0, K); both(a, 'arm', -1.2 + u, 0, 0, K); sq = 1.12; } else if (f.st === 'crouch') { sq = .72; both(a, 'leg', -.2, 0, 0, K); both(a, 'arm', .1, 0, 0, K); } else { sq = 1 + sin(t * 3.4) * .035 - ss(.25, .1, f.t) * .2; both(a, 'leg', 0, 0, 0, k); both(a, 'arm', 0, 0, 0, k); } break;
    case 'thistle': { if (f.st === 'flipped') { tip = PI * ss(0, .18, f.t) + sin(t * 20) * .09; lift += .8 * ss(0, .18, f.t); both(a, 'foot', sin(t * 22) * .8, 0, 0, K); } else { const s = sin(t * (f.speed || 1) * 4.2); a.to('footL', s * .8, 0, 0, K); a.to('footR', -s * .8, 0, 0, K); a.to('hip', 0, 0, s * .1, k); lift += abs(s) * .05; } break; }
    case 'buzzwick': { const s = sin(t * 52) * .9; a.to('wingL', 0, 0, s, 1); a.to('wingR', 0, 0, -s, 1); a.to('tail', f.st === 'aim' ? -.9 : f.st === 'dive' ? .9 : sin(t * 3) * .15, 0, 0, k); a.to('hip', f.st === 'dive' ? .9 : f.st === 'aim' ? -.45 : f.st === 'stuck' ? .9 + sin(t * 30) * .08 : .1, 0, 0, k); if (f.st === 'stuck') both(a, 'wing', 0, 0, .7, 1); break; }
    case 'clanker': { if (f.st === 'flipped') { tip = PI * ss(0, .2, f.t); lift += .85 * ss(0, .2, f.t); } const s = t * (f.st === 'flipped' ? 12 : (f.speed || 1) * 5); for (let i = 0; i < 6; i++) a.to('leg' + i, sin(s + (i % 2) * PI) * .5, 0, 0, K); a.to('key', 0, 0, t * (f.st === 'flipped' ? 9 : 3), 1); sq = f.squash && w.t - f.squash < .25 ? .7 : 1; lift += abs(sin(s)) * .03; break; }
    case 'gourd': { const u = f.st === 'spit' ? f.t / .55 : -1; a.to('neck', u > 0 ? (u < .75 ? -.45 * u : .5) : sin(t * 1.8) * .07, 0, u > 0 ? 0 : cos(t * 1.3) * .07, K); a.to('head', u > 0 ? (u < .75 ? -.5 * u : .6) : sin(t * 1.8 + 1) * .08, 0, 0, K); sq = u > 0 ? (u < .75 ? 1 - .14 * u : 1.1) : 1 + sin(t * 2) * .02; break; }
    case 'jackdaw': { const sp = f.speed || 0, s = sin(t * 17); if (sp > .5) { a.to('legL', s, 0, 0, K); a.to('legR', -s, 0, 0, K); both(a, 'wing', 0, 0, .9 + s * .5, K); a.to('head', .25 + s * .12, 0, 0, K); } else { both(a, 'leg', 0, 0, 0, k); both(a, 'wing', 0, 0, 0, k); a.to('head', sin(t * 1.3) > .6 ? .7 : 0, sin(t * .7) * .6, 0, k); } break; }
    case 'wisp': sq = 1 + sin(t * 4) * .08; break;
    case 'smoulder': { const s = sin(t * 9); a.to('footL', s * .6, 0, 0, K); a.to('footR', -s * .6, 0, 0, K); sq = f.hot === false ? .86 + sin(t * 3) * .02 : 1 + f.hop * .2; a.glow = lerp(a.glow ?? 1, f.hot === false ? 0 : 1 + (f.t > 3.5 ? sin(t * 26) * .4 : 0), k); a.r.u.uGlowK.value = a.glow; a.r.u.uTint.value.setScalar(.45 + .55 * clamp(a.glow)); break; }
  }
  a.put(f.p, f.up, f.fwd, lift, dt); if (tip) a.m.quaternion.multiply(q.setFromAxisAngle(A.set(0, 0, 1), tip)); a.squash(sq, K);
}
// Those who stand about and talk.
export function poseNpc(a, o, w, dt) {
  const t = w.t + a.ph, k = 1 - exp(-dt * 7), h = w.h; if (!o.look) o.look = o.fwd.clone(); A.copy(h.p).sub(o.p); const far = A.length(); A.addScaledVector(o.up, -A.dot(o.up)); if (A.lengthSq() > .01 && !o.still) o.look.lerp(far < 9 ? A.normalize() : o.fwd, 1 - exp(-dt * 3)).addScaledVector(o.up, -o.look.dot(o.up)).normalize();
  const talk = o.talking ? 1 : 0, s = sin(t * 9); a.put(o.p, o.up, o.look, talk ? abs(s) * .05 : 0, dt, 8); a.squash(1 + sin(t * 2.2) * .018 + talk * s * .03, .5); a.to('head', sin(t * 1.1) * .05 - talk * .08 + talk * s * .07, sin(t * .6) * .12, sin(t * .8) * .05, k); both(a, 'arm', -.05 - talk * (.5 + s * .35), 0, .08 + talk * .3, k); if (a.b.shell) a.to('shell', 0, 0, sin(t * 1.7) * .04, k); if (a.b.jaw) a.to('jaw', talk * (.25 + .25 * s), 0, 0, .6); if (a.b.tail) a.to('tail', sin(t * 2) * .12, 0, 0, k);
}
