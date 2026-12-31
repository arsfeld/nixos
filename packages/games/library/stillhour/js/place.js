// A place: its ground, everything standing on it, its light, and the people and things in it.
import { T, U, material, skyMesh } from './render.js';
import { Geo, Leaves } from './geo.js';
import { Land, circle, rect } from './land.js';
import { PROPS } from './props.js';

export class Place {
  constructor(id, def) {
    this.id = id; this.def = def; const [w, d] = def.size; this.w = w; this.d = d; this.group = new T.Group(); this.lights = []; this.emits = []; this.movers = []; this.marks = {}; this.seed = def.seed || [...id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) >>> 0;
    this.land = new Land(w, d, { seed: this.seed % 997 + 1, ...def.land }); this.geo = new Geo(this.seed); this.leaves = new Leaves(this.seed + 1);
    this.todo = []; def.build?.(this, this.land); for (const t of this.todo) t();
    const L = this.land; L.nav(); this.ground = L.mesh(); this.group.add(this.ground);
    if (this.geo.p.length) { const m = new T.Mesh(this.geo.build(), material()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); }
    if (this.leaves.p.length) { const m = new T.Mesh(this.leaves.build(), material({ crown: true })); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); }
    if (def.grass !== null) { const g = L.grass(def.grass || {}); if (g) this.group.add(g); }
    if (L.water !== null) { this.water = L.waterMesh(def.water || {}); this.group.add(this.water); } else U.uWater.value = -90;
    this.sky = skyMesh(); this.group.add(this.sky); const e = def.edge ?? 0; this.edge = [e, e, w - e, d - e];
    this.geo = this.leaves = null;
  }
  y(x, z) { return this.land.y(x, z); }
  // Set a prop down. `o.y` lifts it off the ground, `o.pass` lets people walk through.
  put(name, x, z, ry = 0, o = {}) {
    this.todo.push(() => {
      const g = this.geo, y = o.at ?? this.land.y(x, z) + (o.y || 0); g.push(x, y, z, ry, 0, 0, o.k || 1); const b = PROPS[name](g, o, this), k = o.k || 1; g.pop();
      if (!b || o.pass) return; if (b.box) this.land.block(rect(x, z, b.box[0] * k, b.box[1] * k, -ry)); else if (b.posts) for (const [px, pz, r] of b.posts) this.land.block(circle(x + px * Math.cos(ry) + pz * Math.sin(ry), z - px * Math.sin(ry) + pz * Math.cos(ry), r)); else this.land.block(circle(x, z, b[0] * k));
    }); return this;
  }
  // Something that moves: built once, then changed each frame by f(mesh, time, dt).
  mover(x, y, z, build, f, o = {}) { this.todo.push(() => { const g = new Geo(this.seed + this.movers.length); build(g, this); const m = new T.Mesh(g.build(), material({ transparent: o.clear })); if (o.clear) m.material.uniforms.uOpacity.value = o.clear; m.castShadow = m.receiveShadow = !o.clear; m.position.set(x, y === null ? this.land.y(x, z) : y, z); m.frustumCulled = false; this.group.add(m); this.movers.push({ m, f, t: Math.random() * 9 }); if (o.id) this.marks[o.id] = m; }); return this; }
  // Many of a kind scattered where `ok(x,z)` allows, no closer than `gap`.
  scatter(names, n, ok, o = {}) {
    names = [].concat(names); this.todo.push(() => { const R = this.geo.r, done = []; const T0 = this.todo; const tall = names.some((q) => /tree|oak|pine|birch|palm/.test(q)), clear = (x, z) => [1.4, 2.7].every((d) => x - d < 1.5 || z - d < 1.5 || ok(x - d, z - d)); /* a crown hides the ground behind it: leave paths open to the camera */ let tries = n * 24, k = 0; while (k < n && tries--) { const x = 1 + R() * (this.w - 2), z = 1 + R() * (this.d - 2); if (!ok(x, z) || (tall && !clear(x, z))) continue; const y = this.land.raw(x, z); if (this.land.water !== null && y < this.land.water + .15 && !o.wet) continue; if (Math.abs(this.land.raw(x + .5, z) - y) > .3 || Math.abs(this.land.raw(x, z + .5) - y) > .3) continue; if (done.some(([a, b]) => Math.hypot(a - x, b - z) < (o.gap || 2))) continue; done.push([x, z]); k++; const len = T0.length; this.put(names[R() * names.length | 0], x, z, R() * 6.28, typeof o.o === 'function' ? o.o(R) : { ...o.o }); T0.pop()(); T0.length = len; } }); return this;
  }
  light(p, r, c, k = 1, flick = 0) { this.lights.push({ p: p.isVector3 ? p : new T.Vector3(...p), r, c, k, flick, s: Math.random() * 9 }); }
  emit(kind, p, rate = 1, o = {}) { this.emits.push({ kind, p: p.isVector3 ? p : new T.Vector3(...p), rate, a: Math.random(), ...o }); }
  update(dt, time) { for (const m of this.movers) m.f(m.m, (m.t += dt), dt); }
  dispose() { this.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); const u = o.material.uniforms; for (const k of ['uMap', 'uLand']) u?.[k]?.value?.dispose?.(); o.material.dispose(); } }); this.group.removeFromParent(); }
}
// The nearest lights to where we look, fading in and out as the choice changes.
export function shine(lights, at, dt, power, time) {
  const near = lights.map((l) => ({ l, d: l.p.distanceToSquared(at) })).filter((e) => e.d < 900).sort((a, b) => a.d - b.d).slice(0, 10).map((e) => e.l);
  const P = U.uPL.value, C = U.uPC.value; for (let i = 0; i < 10; i++) { const l = near[i]; if (!l) { P[i].set(0, -999, 0, 1); C[i].set(0, 0, 0); continue; } l.on = Math.min(1, (l.on || 0) + dt * 3); const f = l.flick ? 1 + Math.sin(time * 11 + l.s) * l.flick + Math.sin(time * 23 + l.s * 3) * l.flick * .6 : 1; P[i].set(l.p.x, l.p.y, l.p.z, l.r * (.94 + f * .06)); C[i].set(...l.c).multiplyScalar(l.k * power * f * l.on * (l.abs ? 1 / power : 1)); }
  for (const l of lights) if (!near.includes(l)) l.on = 0;
}
