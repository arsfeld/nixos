// The creatures in the way. Each walks its own little world: it keeps to the surface of `s`, goes
// no further than `leash` from home, and says how it can be beaten.
//   stomp: what landing on it does; dash: what a dash does; both 'kill', 'hurt' (her) or 'bounce'
import { V, Q, facing, clamp, ss } from './solid.js';
const { abs, max, min, sin, cos, PI, exp } = Math, A = new V(), B = new V(), C = new V(), N = new V(), q = new Q();
export const FOES = {
  puddock: { r: .5, tall: .75, stomp: 'kill', dash: 'kill' },
  thistle: { r: .5, tall: .85, stomp: 'hurt', dash: 'hurt' },
  buzzwick: { r: .4, tall: .5, stomp: 'kill', dash: 'kill', flies: 1.7 },
  clanker: { r: .6, tall: .75, stomp: 'bounce', dash: 'front' },
  gourd: { r: .5, tall: 1.15, stomp: 'kill', dash: 'kill' },
  jackdaw: { r: .5, tall: .9, stomp: 'kill', dash: 'kill', shy: 1 },
  wisp: { r: .42, tall: .6, stomp: 'kill', dash: 'kill', flies: .9 },
  smoulder: { r: .42, tall: .65, stomp: 'hot', dash: 'hot' },
};
export function foe(kind, at, s, o = {}) { const k = FOES[kind]; return { kind, ...k, p: at.p.clone(), up: at.up.clone(), fwd: at.fwd.clone(), home: at.p.clone(), s, leash: 7, t: (at.p.x * 7.3 + at.p.z * 3.1 + 50) % 2, st: 'idle', h: k.flies || 0, hop: 0, v: new V(), q: new Q(), dead: 0, ...o }; }
const turn = (f, want, rate, dt) => { const a = Math.atan2(C.crossVectors(f.fwd, want).dot(f.up), f.fwd.dot(want)); f.fwd.applyAxisAngle(f.up, clamp(a, -rate * dt, rate * dt)); return abs(a); };
// Move over the surface, staying near home and off walls and edges.
function walk(w, f, v, dt) {
  A.copy(f.p); f.p.addScaledVector(v, dt); settle(w, f); if (f.p.distanceTo(f.home) > f.leash) { B.copy(f.home).sub(f.p); B.addScaledVector(f.up, -B.dot(f.up)).normalize(); if (v.dot(B) < 0) { f.p.copy(A); settle(w, f); f.edge = true; return; } } f.edge = false;
}
function settle(w, f) { const F = f.field || (f.field = w.fields.find((x) => x.solid === f.s) || w.pull(f.p)); if (F) { F.up(f.p, N); q.setFromUnitVectors(f.up, N); f.fwd.applyQuaternion(q); f.up.copy(N); } for (let i = 0; i < 2; i++) { const d = f.s.sd(f.p); if (abs(d) > .002) f.p.addScaledVector(f.s.normal(f.p, N), -d); } f.fwd.addScaledVector(f.up, -f.fwd.dot(f.up)).normalize(); }

export function hitFoe(w, f, how) {
  if (f.dead || f.safe > w.t) return false; const h = w.h;
  if (how === 'thump') { if ((f.kind === 'thistle' || f.kind === 'clanker') && f.st !== 'flipped') { f.st = 'flipped'; f.t = 0; f.safe = w.t + .25; w.say('flipped', { p: f.p }); return true; } if (f.kind === 'smoulder' && f.hot) { f.hot = false; f.t = 0; w.say('fizz', { p: f.p }); return true; } }
  if (f.lives > 1) { f.lives--; f.safe = w.t + .8; f.st = 'flee'; w.say('knock', { p: f.p }); w.spill(f.p, f.up, 3); return true; }
  f.dead = w.t || .001; f.v.copy(f.p).sub(h.p).addScaledVector(f.up, -A.copy(f.p).sub(h.p).dot(f.up)).normalize().multiplyScalar(how === 'dash' ? 13 : 2).addScaledVector(f.up, how === 'dash' ? 8 : 0); f.how = how; w.say('beat', { p: f.p, up: f.up, kind: f.kind, how }); w.spill(f.p, f.up, f.n ?? 3); w.did(f.tag, f.p); if (f.gives) f.gives(w, f); return true;
}

export function stepFoe(w, f, dt) {
  f.t += dt; const h = w.h; if (f.dead) { if (f.how === 'dash') { f.p.addScaledVector(f.v, dt); f.v.addScaledVector(f.up, -26 * dt); } if (w.t - f.dead > 1.1) { if (f.again) { if (w.t - f.dead > f.again) { f.dead = 0; f.st = 'idle'; f.p.copy(f.home); f.t = 0; } else f.off2 = true; } else f.off = true; } return; } f.off2 = false;
  A.copy(h.p).sub(f.p); const far = A.length(), see = far < (f.sight || 8.5) && h.st !== 'dead' && h.st !== 'win' && h.st !== 'fly'; const to = B.copy(A).addScaledVector(f.up, -A.dot(f.up)).normalize().clone(); if (far > 30) return;
  switch (f.kind) {
    case 'puddock': {
      if (f.st === 'idle') { f.hop = 0; if (see) turn(f, to, 5, dt); if (see && f.t > .75) { f.st = 'crouch'; f.t = 0; } } else if (f.st === 'crouch') { turn(f, to, 3, dt); f.hop = 0; if (f.t > .38) { f.st = 'hop'; f.t = 0; w.say('croak', { p: f.p }); } } else { const k = f.t / .62; f.hop = sin(min(1, k) * PI) * 1.15; walk(w, f, C.copy(f.fwd).multiplyScalar(5).clone(), dt); if (k >= 1) { f.st = 'idle'; f.t = .1; f.hop = 0; w.say('plop', { p: f.p }); } } break;
    }
    case 'thistle': {
      if (f.st === 'flipped') { f.stomp = f.dash = 'kill'; if (f.t > 4) { f.st = 'idle'; f.stomp = f.dash = 'hurt'; f.t = 0; } break; } f.stomp = f.dash = 'hurt'; if (see) turn(f, to, 2.1, dt); else if (f.edge || f.t > 3) { f.fwd.applyAxisAngle(f.up, 1.9 * dt); if (f.t > 4) f.t = 0; } f.speed = see ? 3.3 : 1.5; walk(w, f, C.copy(f.fwd).multiplyScalar(f.speed).clone(), dt); if (f.edge) f.fwd.applyAxisAngle(f.up, 3 * dt); break;
    }
    case 'buzzwick': {
      if (f.st === 'idle') { f.h += (1.9 + sin(w.t * 2.2) * .18 - f.h) * min(1, dt * 3); f.fwd.applyAxisAngle(f.up, (see ? 0 : .9) * dt); if (see) turn(f, to, 4, dt); walk(w, f, C.copy(f.fwd).multiplyScalar(see && far > 4 ? 2.4 : 1.1).clone(), dt); if (see && far < 6.5 && f.t > 1.6) { f.st = 'aim'; f.t = 0; w.say('buzz', { p: f.p }); } } else if (f.st === 'aim') { turn(f, to, 6, dt); f.h += dt * .8; if (f.t > .5) { f.st = 'dive'; f.t = 0; f.v.copy(to).multiplyScalar(min(7.5, max(3, far * 1.7))); } } else if (f.st === 'dive') { walk(w, f, f.v, dt); f.h = max(.15, f.h - 5 * dt); if (f.h <= .15) { f.st = 'stuck'; f.t = 0; w.say('plop', { p: f.p }); } } else if (f.t > 1.3) { f.st = 'idle'; f.t = 0; } break;
    }
    case 'clanker': {
      if (f.st === 'flipped') { f.stomp = 'kill'; f.dash = 'kill'; if (f.t > 5) { f.st = 'idle'; f.stomp = 'bounce'; f.dash = 'front'; f.t = 0; } break; } f.stomp = 'bounce'; f.dash = 'front'; if (see) turn(f, to, 1.7, dt); else if (f.edge) f.fwd.applyAxisAngle(f.up, 2.2 * dt); f.speed = see ? 2.7 : 1.2; walk(w, f, C.copy(f.fwd).multiplyScalar(f.speed).clone(), dt); break;
    }
    case 'gourd': {
      if (see || far < 13) turn(f, to, 3, dt); if (f.st === 'idle' && far < 13 && f.t > 1.9) { f.st = 'spit'; f.t = 0; } else if (f.st === 'spit' && f.t > .55) { f.st = 'idle'; f.t = 0; const from = f.p.clone().addScaledVector(f.up, 1.1).addScaledVector(f.fwd, .45), T = clamp(far / 9, .55, 1.15), g = 15, aim = h.p.clone().addScaledVector(h.v, T * .45).addScaledVector(h.up, .3), v = aim.sub(from).divideScalar(T).addScaledVector(f.up, g * T / 2); w.shoot({ p: from, v, g, r: .24, model: 'burr' }); w.say('spit', { p: from }); } break;
    }
    case 'jackdaw': { // keeps away, tires, and can be caught
      const k = clamp((far - 2) / 7); f.tired = (f.tired || 0) + (far < 7 ? dt : -dt * .5); f.tired = clamp(f.tired, 0, 7); if (far < 9) { C.copy(to).negate(); const around = .9 * sin(w.t * .9 + f.home.x); C.applyAxisAngle(f.up, around + (f.edge ? 1.5 : 0)); turn(f, C.clone(), 7, dt); const sp = (f.quick || 6.4) * (1.06 - k * .45) * (f.tired > 5 ? .68 : 1); f.speed = sp; walk(w, f, C.copy(f.fwd).multiplyScalar(sp).clone(), dt); if (f.edge) f.fwd.applyAxisAngle(f.up, 5 * dt); f.hop = abs(sin(w.t * 11)) * .22; } else { f.speed = 0; f.hop = 0; turn(f, to, 3, dt); } break;
    }
    case 'wisp': { f.h = .9 + sin(w.t * 1.7 + f.home.y) * .25; if (see || (f.keen && far < 16)) { turn(f, to, 3, dt); walk(w, f, C.copy(f.fwd).multiplyScalar(f.quick || 2.7).clone(), dt); } else { f.fwd.applyAxisAngle(f.up, .6 * dt); walk(w, f, C.copy(f.fwd).multiplyScalar(.8).clone(), dt); } break; }
    case 'smoulder': {
      if (f.hot === undefined) f.hot = true; if (f.hot) { f.stomp = f.dash = 'hurt'; if (f.t > 4.2) { f.hot = false; f.t = 0; w.say('fizz', { p: f.p }); } if (see) turn(f, to, 2.6, dt); const k = (f.t * 1.9) % 1; f.hop = sin(k * PI) * .5; walk(w, f, C.copy(f.fwd).multiplyScalar(see ? 3.2 : 1.4).clone(), dt); if (f.edge) f.fwd.applyAxisAngle(f.up, 2.5 * dt); } else { f.stomp = f.dash = 'kill'; f.hop = 0; if (f.t > 3) { f.hot = true; f.t = 0; w.say('flare', { p: f.p }); } } break;
    }
  }
  // meeting her
  if (h.st === 'dead' || h.st === 'win' || h.st === 'fly' || h.st === 'ride') return; const lift = (f.h || 0) + (f.hop || 0), c = C.copy(f.p).addScaledVector(f.up, lift + f.tall * .5), y = A.copy(h.p).sub(c).dot(h.up), side = B.copy(h.p).addScaledVector(h.up, .5).sub(c); side.addScaledVector(h.up, -side.dot(h.up)); const gap = side.length(); if (gap > f.r + .42 || y > f.tall * .5 + .25 || y < -f.tall * .5 - F_TALL) return;
  const down = h.v.dot(h.up), above = y > f.tall * .5 - .45 && down < 1 && !h.g, hop = (n, big) => { h.v.addScaledVector(h.up, n - down); h.st = 'air2'; h.air = 1; h.cut = false; h.flut = false; h.leap = false; h.g = null; void big; };
  if (above && h.st === 'thump' && f.stomp !== 'hurt') { hitFoe(w, f, 'stomp'); return; }
  if (above && f.stomp === 'kill') { hitFoe(w, f, 'stomp'); hop(11.5); return; } if (above && f.stomp === 'bounce') { hop(14.5); w.say('boing', { p: f.p }); f.squash = w.t; return; }
  if (h.dash > 0) { if (f.dash === 'kill') { hitFoe(w, f, 'dash'); return; } if (f.dash === 'front') { if (f.fwd.dot(h.face) > .15) { hitFoe(w, f, 'dash'); return; } h.dash = 0; h.v.copy(h.face).multiplyScalar(-9).addScaledVector(h.up, 5); h.g = null; h.st = 'air2'; h.air = 1; h.stun = .2; f.safe = w.t + .2; w.say('clang', { p: f.p }); return; } }
  if (f.shy) { if (h.st !== 'dead' && gap < f.r + .3) hitFoe(w, f, 'dash'); return; } if (f.st === 'flipped') return; if (f.kind === 'smoulder' && !f.hot) return; if (f.safe > w.t) return; w.hurt(f.p);
}
const F_TALL = .85;
