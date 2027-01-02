// A sculpted body as a three.js mesh with its bones.
import { THREE, skinMat, inkMat, faceMat, faceTex } from './look.js';
import { Anim } from './anim.js';
import { modelMesh } from './models.js';
const made = new WeakMap();
export function geoOf(d) { let g = made.get(d); if (g) return g; const B = (a, n, norm) => new THREE.BufferAttribute(a, n, norm), m = new THREE.BufferGeometry(); m.setIndex(B(d.idx, 1)); m.setAttribute('position', B(d.pos, 3)); m.setAttribute('normal', B(d.nor, 4, true)); m.setAttribute('tint', B(d.col, 4, true)); m.setAttribute('mark1', B(d.m1, 4, true)); m.setAttribute('mark2', B(d.m2, 4, true)); m.setAttribute('skinIndex', B(d.si, 4)); m.setAttribute('skinWeight', B(d.sw, 4, true)); m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (d.lo[1] + d.hi[1]) / 2, 0), d.big * 1.1);
  let f = null; if (d.face) { f = new THREE.BufferGeometry(); const n = d.face.si.length, si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = d.face.si[i]; sw[i * 4] = 255; } f.setIndex(B(d.face.idx, 1)); f.setAttribute('position', B(d.face.pos, 3)); f.setAttribute('normal', B(d.face.nor, 3)); f.setAttribute('cell', B(d.face.uv, 4)); f.setAttribute('skinIndex', B(si, 4)); f.setAttribute('skinWeight', B(sw, 4, true)); f.boundingSphere = m.boundingSphere; }
  g = { m, f, tex: d.face ? faceTex(d.look || {}) : null }; made.set(d, g); return g; }
export function meshOf(d) {
  if (d.model) return modelMesh(d);
  const { m, f, tex } = geoOf(d), group = new THREE.Group(), bones = d.bones.map((b) => { const o = new THREE.Bone(); o.name = b.n; return o; }), by = {};
  d.bones.forEach((b, i) => { const p = b.p >= 0 ? d.bones[b.p].at : [0, 0, 0]; bones[i].position.set(b.at[0] - p[0], b.at[1] - p[1], b.at[2] - p[2]); b.p >= 0 ? bones[b.p].add(bones[i]) : group.add(bones[i]); by[b.n] = bones[i]; bones[i].userData.rest = bones[i].position.clone(); });
  const skel = new THREE.Skeleton(bones, d.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.at[0], -b.at[1], -b.at[2]))), mat = skinMat(d.folk), body = new THREE.SkinnedMesh(m, mat); body.bind(skel, new THREE.Matrix4()); group.add(body); let face = null, fm = null, ink = null;
  if (d.folk) { ink = new THREE.SkinnedMesh(m, inkMat()); ink.bind(skel, new THREE.Matrix4()); ink.userData.face = true; group.add(ink); }
  if (f) { fm = faceMat(tex); face = new THREE.SkinnedMesh(f, fm); face.bind(skel, new THREE.Matrix4()); face.userData.face = true; face.renderOrder = 2; group.add(face); }
  const m2 = { group, bones: by, body, face, ink, mat, fm, data: d }; m2.test = (name, t, sp = 0) => { const a = new Anim(m2); a.t = 3; a.ph = 0; a.blink = 9; if (name === 'fly') a.up = 1; if (name === 'sleep') a.sleep = 1; if (name === 'walk') sp = 1.4; if (name === 'run') sp = 7; for (let i = 0; i < 40; i++) a.update(.02, sp); if (!/^(walk|run|idle|fly|sleep)$/.test(name)) a.play(name); for (let i = 0; i < t * 50; i++) a.update(.02, sp); }; return m2;
}
