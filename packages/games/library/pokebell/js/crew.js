// Bodies, ready to use: asks the worker for each one once and keeps the latest.
import { THREE, U, INK } from './look.js';
import { meshOf, geoOf } from './kithmesh.js';
import { Anim } from './anim.js';
import { BY } from './data.js';
import { loadModel } from './models.js';
const kcache = new Map();
function getKith(id) { let q = kcache.get(id); if (!q) { q = { p: loadModel(id), uses: 0 }; q.p.then((d) => { q.d = d; }, () => kcache.delete(id)); kcache.set(id, q); } return q; }
import { clamp, damp, turn, wrap, hypot, sin, cos, atan2, PI, abs, min, max } from './util.js';
const have = new Map(), wait = new Map(); let w = null, n = 0;
function ask(kind, a) { if (!w) { w = new Worker(new URL('./shaper.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { const f = wait.get(data.n); wait.delete(data.n); data.e ? f[1](new Error(data.e)) : f[0](data.m); }; w.onerror = (e) => { for (const f of wait.values()) f[1](e); wait.clear(); }; } return new Promise((y, z) => { wait.set(++n, [y, z]); w.postMessage({ n, kind, a }); }); }
function get(kind, a) { const key = kind + ':' + (kind === 'kith' ? a : JSON.stringify(a)); let q = have.get(key); if (q) { have.delete(key); have.set(key, q); return q; } q = { p: ask(kind, a), uses: 0 }; q.p.then((d) => { q.d = d; }, () => have.delete(key)); have.set(key, q);
  if (have.size > 46) for (const [k, v] of have) { if (v.uses || !v.d) continue; const g = geoOf(v.d); g.m.dispose(); g.f?.dispose(); g.tex?.dispose(); have.delete(k); if (have.size <= 40) break; } return q; }
export const kith = (id) => getKith(id).p; export const folk = (o) => get('folk', o).p; export const busy = () => wait.size;
export const LUS = (id) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 997; return [1.1 + h % 5 * .75, 1.12, 1.1]; };

// Anyone who stands in the world. Ready at once; the body appears when it has been sculpted.
export class Actor {
  constructor(scene, o) {
    Object.assign(this, { x: 0, y: 0, z: 0, yaw: 0, want: 0, sp: 0, size: 1, fade: 0, show: 1, h: 1, r: .35, lift: 0, hop: 0, vy: 0, kind: o.kith ? 'kith' : 'folk', o }); this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group); this.scene = scene; this.dead = false; this.q = this.kind === 'kith' ? getKith(o.kith) : get(this.kind, o.folk); this.q.uses++; this.ready = this.q.p.then((d) => this.dress(d)).catch((e) => console.warn('body', o.kith || 'folk', e));
  }
  dress(d) { if (this.dead) return this; const m = this.m = meshOf(d); this.size = d.size * (this.o.scale || 1); m.group.scale.setScalar(this.size); this.in = new THREE.Group(); this.in.add(m.group); this.group.add(this.in); this.an = new Anim(m, { size: this.size }); this.h = (d.hi[1] - min(0, d.lo[1])) * this.size; this.r = clamp(max(d.hi[0] - d.lo[0], (d.hi[2] - d.lo[2]) * .7) * .42 * this.size, .25, 1.9); this.float = d.fly || /fish|ray|float|bug|sea/.test(d.kind); this.base = /fish|ray/.test(d.kind) ? .32 * this.size + .15 : this.float ? .2 : 0; m.body.castShadow = true; m.body.receiveShadow = true; m.body.frustumCulled = true; if (this.o.lus) this.lustre(); if (this.o.hat) this.hat(this.o.hat); this.pend?.forEach((f) => f()); this.pend = null; return this; }
  lustre() { const [a, b, c] = LUS(this.o.kith); this.m.mat.uniforms.uShift.value.set(a, b, c); this.m.mat.uniforms.uSheen.value = .3; }
  then(f) { this.m ? f() : (this.pend ||= []).push(f); }
  play(n, o) { this.then(() => this.an.play(n, o)); return this; }
  flash(c, a = 1) { this.fc = new THREE.Color(c); this.fa = a; }
  // place and move the body for this frame; g gives the ground
  update(dt, g) {
    this.fade = damp(this.fade, this.show, 7, dt); this.group.visible = this.fade > .02 && !!this.m && !this.hide; if (!this.m) return; const t = this.an.t; this.yaw = turn(this.yaw, this.want, this.sp > 3 ? 11 : 8, dt); if (this.hop > 0 || this.vy) { this.hop += this.vy * dt; this.vy -= 15 * dt; if (this.hop <= 0) { this.hop = 0; this.vy = 0; this.an.play('land'); } }
    const y = this.y = g ? damp(this.y, g(this.x, this.z), abs(this.y - g(this.x, this.z)) > 3 ? 99 : 16, dt) : this.y; this.group.position.set(this.x, y + this.lift + this.hop + (this.base || 0), this.z); this.group.rotation.y = this.yaw; if (this.group.visible) this.an.update(dt, this.still ? 0 : this.sp);
    const u = this.m.mat.uniforms; u.uFade.value = this.fade; if (this.fa > .01) { this.fa = damp(this.fa, 0, 7, dt); u.uFlash.value.set(this.fc.r, this.fc.g, this.fc.b, this.fa); } else if (u.uFlash.value.w) u.uFlash.value.w = 0; if (this.m.ink) { const e = U.uEye.value; this.m.ink.visible = this.fade > .99 && hypot(e.x - this.x, e.y - this.y, e.z - this.z) < INK.far; } if (this.m.fm) { this.m.fm.uniforms.uFade.value = this.fade; this.m.fm.uniforms.uFlash.value.copy(u.uFlash.value); }
    if (this.hatm) this.hatm.visible = this.fade > .5;
  }
  face(x, z) { this.want = atan2(x - this.x, z - this.z); return this; }
  lookAt(x, z, y) { if (!this.an) return; const a = wrap(atan2(x - this.x, z - this.z) - this.yaw); this.an.look[0] = abs(a) < 1.9 ? a : 0; this.an.look[1] = y === undefined ? 0 : clamp(atan2(y - this.y - this.h * .8, hypot(x - this.x, z - this.z)), -.5, .5); }
  head(v = new THREE.Vector3()) { const b = this.m?.bones.head || this.m?.bones.hips; if (b && this.group.visible) { b.getWorldPosition(v); } else v.set(this.x, this.y + this.h * .7, this.z); return v; }
  mid(v = new THREE.Vector3()) { return v.set(this.x, this.y + this.lift + (this.base || 0) + this.h * .5, this.z); }
  // something worn on the head
  hat(k) { if (this.hatm) { this.hatm.removeFromParent(); this.hatm = null; } if (!k || k === 'none' || !this.m) return; import('./hats.js').then((h) => { if (this.dead) return; const b = this.m.bones.head || this.m.bones.hips; this.hatm = h.hat(k, this.m.data); b.add(this.hatm); }); }
  dispose() { if (this.dead) return; this.dead = true; this.q.uses--; this.group.removeFromParent(); if (this.m) { this.m.mat.dispose(); this.m.fm?.dispose(); this.m.ink?.material.dispose(); this.m.body.skeleton?.dispose(); } }
}
