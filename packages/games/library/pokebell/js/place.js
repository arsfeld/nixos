// One place you can be in: a stretch of country, a cave or a room, with everything that stands in it.
import { THREE, U } from './look.js'; import { loadMap } from './world.js'; import { Terrain, Grass } from './terrain.js'; import { water } from './water.js'; import { Flora } from './flora.js'; import { raise } from './build.js'; import { Room } from './room.js'; import { TARN, TOWNS, HOUSES, CAVES, GATES, rad, areaAt } from './region.js'; import { SIZE } from './sizes.js'; import { hypot, sin, cos, min, damp } from './util.js';
export class Place {
  static async load(name, scene, weak) {
    const p = new Place(); p.name = name; p.scene = scene; const [a, b] = name.split('/'); if (b) { p.kind = 'room'; p.G = p.room = new Room(b, a, TOWNS[a].el, scene); p.solids = p.room.solids; p.lamps = p.room.lamps; p.doors = [{ x: p.room.door[0], z: p.room.door[1], r: .75, to: p.out(a, b) }]; p.town = a; p.grid(); return p; }
    const G = p.G = await loadMap(name); p.kind = name === 'over' ? 'over' : 'cave'; p.before = new Set(scene.children); p.T = new Terrain(G, scene); p.grass = name === 'over' ? new Grass(p.T, scene, weak) : null; p.flora = new Flora(G, scene, weak); p.water = []; if (name === 'over') { p.water.push(water(p.T, scene), water(p.T, scene, { x: TARN.x, z: TARN.z, y: TARN.y, r: TARN.r + 5, tarn: 1 })); } else p.water.push(water(p.T, scene, { lava: name === 'kettle', y: name === 'kettle' ? .4 : 0 }));
    p.B = raise(G, scene); p.solids = p.B.solids.slice(); p.lamps = p.B.lamps.concat(p.flora.glows); p.mine = scene.children.filter((c) => !p.before.has(c)); p.doors = []; for (const q of GATES) for (const [s, t, h] of [[q.a, q.b, q.hb], [q.b, q.a, q.ha]]) if (s[0] === name) p.doors.push({ x: s[1], z: s[2], r: 1.7, gate: q, to: [t[0], t[1] - sin(h) * 3.4, t[2] - cos(h) * 3.4, h + Math.PI] });
    if (name === 'over') for (const k in HOUSES) for (const [kind, dx, dz, deg, o = {}] of HOUSES[k]) { if (!o.in) continue; const t = TOWNS[k], a = rad(deg), d = SIZE[kind][1] * (o.s || 1) / 2 + .55; p.doors.push({ x: t.x + dx + sin(a) * d, z: t.z + dz + cos(a) * d, r: .8, a, into: k + '/' + o.in, to: [k + '/' + o.in] }); }
    p.grid(); return p;
  }
  out(town, room) { const t = TOWNS[town], [kind, dx, dz, deg, o] = HOUSES[town].find((h) => h[4]?.in === room), a = rad(deg), d = SIZE[kind][1] * (o.s || 1) / 2 + 1.9; return ['over', t.x + dx + sin(a) * d, t.z + dz + cos(a) * d, a]; }
  grid() { this.cells = new Map(); for (const s of this.solids) this.add(s); this.near = []; this.nl = 0; }
  add(s) { const k = Math.floor(s[0] / 8) + ',' + Math.floor(s[1] / 8); (this.cells.get(k) || this.cells.set(k, []).get(k)).push(s); return s; }
  // move a body: where it may stand, pushed off walls and posts
  move(x, z, r, water = 0) {
    const G = this.G, f = water === 2 ? (a, b) => G.swim(a, b) : water ? (a, b) => Math.max(G.walk(a, b), G.swim(a, b)) : this.extra ? (a, b) => Math.max(G.walk(a, b), this.extra(a, b)) : (a, b) => G.walk(a, b); const i = Math.floor(x / 8), j = Math.floor(z / 8); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const c = this.cells.get(a + ',' + b); if (c) for (const s of c) { if (s.off) continue; const dx = x - s[0], dz = z - s[1], d = hypot(dx, dz), m = s[2] + r; if (d < m) { const q = d || .001; x = s[0] + dx / q * m; z = s[1] + dz / q * m; } } } return G.slide(x, z, r, f);
  }
  free(x, z, r) { const i = Math.floor(x / 8), j = Math.floor(z / 8); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const s of this.cells.get(a + ',' + b) || []) if (!s.off && hypot(x - s[0], z - s[1]) < s[2] + r) return false; return this.G.walk(x, z) > r; }
  show(on) { if (this.room) return this.room.show(on); for (const m of this.mine) m.visible = on; if (on && this.grass) this.bio = null; }
  update(dt, h, yaw, t) {
    if (!this.room) { this.T.update(h.x, h.z); this.flora.update(h.x, h.z, yaw); this.B.update(h.x, h.z, t); if (this.grass) { const a = areaAt('over', h.x, h.z); if (a.bio !== this.bio) { this.bio = a.bio; this.grass.biome(a.bio); } } }
    // the four lamps that matter most here
    if ((this.nl -= dt) <= 0) { this.nl = .25; const L = []; for (const l of this.lamps) { const d = hypot(l[0] - h.x, l[2] - h.z); if (d < l[3] + 16) L.push([d - l[3] * .6, l]); } L.sort((a, b) => a[0] - b[0]); this.near = L.slice(0, 4).map((q) => q[1]); }
    const day = this.kind === 'over' ? .15 + .85 * U.uNight.value : 1, slots = this.slots ||= [null, null, null, null]; for (let i = 0; i < 4; i++) if (slots[i] && !this.near.includes(slots[i].l)) { slots[i].k = damp(slots[i].k, 0, 9, dt); if (slots[i].k < .03) slots[i] = null; } for (const l of this.near) if (!slots.some((s) => s?.l === l)) { const i = slots.indexOf(null); if (i >= 0) slots[i] = { l, k: 0 }; }
    for (let i = 0; i < 4; i++) { const s = slots[i], a = U.uLamp.value[i], c = U.uLampCol.value[i]; if (!s) { a.set(0, -999, 0, 1); continue; } if (this.near.includes(s.l)) s.k = damp(s.k, 1, 5, dt); const l = s.l, C = l.c ||= new THREE.Color(l[4]), fl = 1 + .05 * sin(t * 9 + l[0]) + .03 * sin(t * 23 + l[2]); a.set(l[0], l[1], l[2], l[3]); c.set(C.r, C.g, C.b).multiplyScalar(l[5] * s.k * day * fl); }
  }
  dispose() { if (this.room) return this.room.dispose(); this.T.dispose(); this.grass?.dispose(); this.flora.dispose(); this.B.dispose(); for (const w of this.water) { w.geometry.dispose(); w.material.dispose(); w.removeFromParent(); } }
}
