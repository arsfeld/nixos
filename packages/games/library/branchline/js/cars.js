// Everything on the roads: carts, cars, vans and buses, and the gates where a road crosses the
// rails. Only to look at: trains never wait for a car, and nothing here is saved.
import * as T from './three.module.min.js';
import { N } from './data.js';
import { DX, DY, LEN, opp } from './rail.js';
import { LEVEL, hash } from './land.js';
import { YEAR } from './sim.js';
import { VEHICLES, gateModel, boomModel } from './models.js';

const { min, max, abs, hypot, atan2, sin, cos, sqrt, round, random, PI } = Math, SIDE = .062, MOST = 110;
const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(1, 1, 1), E = new T.Euler(0, 0, 0, 'YZX'), C = new T.Color();
const PAINT = ['#b8402f', '#2f5d7a', '#3d6b4a', '#d9a441', '#e9dfc8', '#3a3f4b', '#7a3e5d', '#8fb0b5', '#c97b3a'];
// What is on the roads in a given year, and how often.
const TRAFFIC = [[1905, { cart: 9, wagon: 4, motor: 1 }], [1915, { cart: 5, wagon: 3, motor: 4, van: 1 }], [1928, { cart: 1, wagon: 1, motor: 7, van: 3, bus: 1 }], [1946, { motor: 4, car: 4, van: 3, bus: 1, lorry: 1 }], [9999, { car: 8, van: 2, bus: 1, lorry: 2 }]];

export class Traffic {
  constructor(view) { this.view = view; this.sim = view.sim; this.cars = []; this.mesh = new Map(); this.group = new T.Group(); view.world.add(this.group); this.changed(); }
  // The roads are not what they were.
  changed() {
    const { roads, places } = this.sim; this.roads = roads; const A = roads.arms; this.cars = this.cars.filter((c) => A[c.c] >> c.out & 1 && (A[c.c] >> opp(c.in) & 1));
    this.tiles = []; for (const p of places) if (p.kind === 'town' && p.arms) for (const c of p.arms.keys()) if (!roads.flat[c]) this.tiles.push(c); this.far = []; for (let c = 0; c < N * N; c++) if (roads.lanes[c] && !roads.flat[c]) this.far.push(c);
    this.want = min(MOST, round(places.reduce((n, p) => n + (p.kind === 'town' && p.homes.length ? 2 + sqrt(p.pop) / 5 : 0), 0) + this.far.length / 26));
    // Rails side by side are crossed in one go, between one pair of gates.
    const by = this.at = new Map(roads.cross.map((q) => [q.c, { ...q, group: null }])), gates = []; for (const q of by.values()) { if (q.group) continue; const step = DX[q.e] + DY[q.e] * N, G = { tiles: [q], shut: false, a: 0 }; q.group = G; for (const s of [step, -step]) for (let u = q.c + s; by.get(u)?.e === q.e && !by.get(u).group; u += s) { by.get(u).group = G; s > 0 ? G.tiles.push(by.get(u)) : G.tiles.unshift(by.get(u)); } for (const [t, s] of [[G.tiles[0], -1], [G.tiles[G.tiles.length - 1], 1]]) gates.push({ t, s, G }); }
    this.groups = [...new Set([...by.values()].map((q) => q.group))]; this.gates = gates; for (const k of ['post', 'boom', 'lamp']) if (this[k]) { this.group.remove(this[k]); this[k].dispose(); this[k] = null; } if (!gates.length) return;
    const make = (m, mat, n) => { const q = new T.InstancedMesh(m, mat, n); q.frustumCulled = false; this.group.add(q); return q; }, v = this.view; this.post = make(v.model('gatepost', gateModel), v.solid, gates.length); this.boom = make(v.model('gateboom', boomModel), v.solid, gates.length); this.lamp = make(v.model('siglamp', () => new T.IcosahedronGeometry(1, 1)), (v.lampMat ||= new T.MeshBasicMaterial()), gates.length); this.post.castShadow = this.boom.castShadow = true;
    gates.forEach((g, i) => { const { t, s } = g, d = t.e, l = LEN[d], ux = DX[d] / l * s, uz = DY[d] / l * s, two = t.n.two[t.d], slant = (d - t.d) & 1, u = min(l / 2 - .02, (two ? .36 : .2) * (slant ? 1.41 : 1) + .1 + (slant ? .1 : 0)), x = t.x + ux * u - uz * .19, z = t.y + uz * u + ux * .19; Object.assign(g, { x, z, y: v.y(x, z) - .01, r: atan2(ux, uz), u }); E.set(0, g.r, 0); M.compose(P.set(x, g.y, z), Q.setFromEuler(E), S.setScalar(1)); this.post.setMatrixAt(i, M); this.lamp.setColorAt(i, C.set('#5a2018')); }); this.still = false;
  }
  // Gates shut for a train on its way, and open behind it.
  watch(dt) {
    if (!this.groups?.length) return; const now = new Set(); for (const l of this.sim.lines) for (const t of l.trains) { if (t.state !== 'run') continue; const w = t.w, to = min(t.hi, w.seg(t.s + 1 + t.v * 2.8, t.i || 0)); for (let i = t.lo; i <= to; i++) { const q = this.at.get((w.k[i] >> 4)); if (q && q.n.k === w.k[i]) now.add(q.group); } }
    let any = !this.still; for (const g of this.groups) { g.shut = now.has(g); const a = g.a; g.a = g.shut ? min(1, a + dt * 1.5) : max(0, a - dt * 1.1); if (a !== g.a) any = true; if (g.a) g.red = true; } const blink = (this.blink = ((this.blink || 0) + dt * 2.2) % 2) | 0;
    if (any || blink !== this.was) { this.gates.forEach((g, i) => { const { a, shut } = g.G, k = a * a * (3 - 2 * a); E.set(0, g.r, (1 - k) * 1.35); M.compose(P.set(g.x, g.y + .13, g.z), Q.setFromEuler(E), S.setScalar(1)); this.boom.setMatrixAt(i, M); M.compose(P.set(g.x, g.y + .235, g.z), Q.identity(), S.setScalar(.024)); this.lamp.setMatrixAt(i, M); this.lamp.setColorAt(i, C.set(shut && (blink + (g.s > 0 ? 1 : 0)) & 1 ? '#ff3b25' : '#5a2018')); }); this.boom.instanceMatrix.needsUpdate = this.lamp.instanceMatrix.needsUpdate = this.lamp.instanceColor.needsUpdate = true; this.was = blink; this.still = true; } S.setScalar(1);
  }
  pick(A, c, from) { const m = A[c], out = []; let sum = 0; for (let e = 0; e < 8; e++) { if (!(m >> e & 1) || e === opp(from)) continue; const t = min((e - from + 8) & 7, (from - e + 8) & 7), w = t === 0 ? 3 : t < 3 ? 1.2 : .05; out.push([e, w]); sum += w; } let r = random() * sum; for (const [e, w] of out) if ((r -= w) <= 0) return e; return out.length ? out[out.length - 1][0] : opp(from); }
  add() {
    const A = this.roads.arms, L = random() < .74 && this.tiles.length ? this.tiles : this.far, c = L[(random() * L.length) | 0]; if (c === undefined || !A[c]) return false; const arms = []; for (let e = 0; e < 8; e++) if (A[c] >> e & 1) arms.push(e); const from = opp(arms[(random() * arms.length) | 0]); if (this.cars.some((q) => q.c === c)) return false;
    const y = this.sim.year, set = TRAFFIC.find((q) => y < q[0])[1], keys = Object.keys(set); let r = random() * keys.reduce((n, k) => n + set[k], 0), kind = keys[0]; for (const k of keys) if ((r -= set[k]) <= 0) { kind = k; break; } const K = VEHICLES[kind];
    this.cars.push({ kind, c, in: from, out: this.pick(A, c, from), s: random() * .8, v: 0, top: K.v * (.88 + random() * .24), len: K.len, hue: PAINT[(random() * PAINT.length) | 0], size: 0 }); return true;
  }
  len(c) { return c.out === opp(c.in) ? 1.15 : (LEN[c.in] + LEN[c.out]) / 2 * (c.in === c.out ? 1 : .9); }
  drive(dt) {
    const A = this.roads.arms, cars = this.cars; if (cars.length < this.want) for (let i = cars.length ? 2 : this.want * 3; i > 0 && cars.length < this.want; i--) this.add(); if (!dt) return;
    const on = new Map(), key = (c, d) => c * 8 + d; for (const q of cars) { const k = key(q.c, q.in); (on.get(k) || on.set(k, []).get(k)).push(q); } const busy = new Map(); for (const q of cars) { const b = busy.get(q.c); b ? b.push(q) : busy.set(q.c, [q]); }
    for (const q of cars) {
      const L = this.len(q); let room = 9; for (const o of on.get(key(q.c, q.in))) if (o !== q && (o.s > q.s || (o.s === q.s && o.id < q.id))) room = min(room, o.s - q.s - (o.len + q.len) / 2 - .05);
      const u = q.c + DX[q.out] + DY[q.out] * N, left = L - q.s; if (left < 1.2) {
        for (const o of on.get(key(u, q.out)) || []) room = min(room, left + o.s - (o.len + q.len) / 2 - .05); const G = this.at.get(u)?.group; if (G && !this.at.has(q.c) && (G.shut || G.a > .3)) room = min(room, left - .07 - q.len / 2);
        let arms = 0; for (let e = 0; e < 8; e++) arms += A[u] >> e & 1; if (arms > 2 && left < .5 && (q.wait || 0) < 2.5 && busy.get(u)?.some((o) => o.in !== q.out && o.in !== opp(q.out))) room = min(room, left + .12 - q.len / 2);
      }
      const bend = q.in === q.out ? 1 : q.out === opp(q.in) ? .45 : .68, want = min(q.top * bend, sqrt(max(0, 2 * 1.3 * room))); q.v += max(-3 * dt, min(.9 * dt, want - q.v)); if (q.v < .02) q.wait = (q.wait || 0) + dt; else q.wait = 0; q.s += max(0, min(q.v * dt, max(0, room)));
      if (q.s >= L) { const k = on.get(key(q.c, q.in)); k.splice(k.indexOf(q), 1); q.s -= L; q.c = u; q.in = q.out; q.out = this.pick(A, u, q.in); const n = key(u, q.in); (on.get(n) || on.set(n, []).get(n)).push(q); }
      if (q.size < 1) q.size = min(1, q.size + dt * 2);
    }
    if (cars.length && random() < dt * .05) { const i = (random() * cars.length) | 0; if (cars[i].out === opp(cars[i].in)) cars.splice(i, 1); } // home for the day
  }
  // Where a car is: on the left of the road, and round in a loop where the road ends.
  place(q, s, o) {
    const x = q.c % N, y = (q.c / N) | 0, a = q.in, b = q.out, t = max(0, min(1, s / this.len(q))); let X, Y, dx, dy;
    if (b === opp(a)) { const ux = DX[a] / LEN[a], uy = DY[a] / LEN[a], r = LEN[a] / 2, f = sin(t * PI) * r * .98, g = -cos(t * PI) * SIDE, df = cos(t * PI) * r, dg = sin(t * PI) * SIDE; X = x - ux * (r - f) + uy * -g; Y = y - uy * (r - f) + ux * g; dx = ux * df - uy * dg; dy = uy * df + ux * dg; } else {
      const v = 1 - t, ax = x - DX[a] / 2, ay = y - DY[a] / 2, bx = x + DX[b] / 2, by = y + DY[b] / 2; X = v * v * ax + 2 * v * t * x + t * t * bx; Y = v * v * ay + 2 * v * t * y + t * t * by; dx = v * (x - ax) + t * (bx - x); dy = v * (y - ay) + t * (by - y); const l = hypot(dx, dy) || 1; X += dy / l * SIDE; Y -= dx / l * SIDE; }
    const l = hypot(dx, dy) || 1; o.x = X; o.y = Y; o.dx = dx / l; o.dy = dy / l; o.h = this.high(X, Y, q.c); return o;
  }
  high(x, y, c) { const q = this.at.get(c), g = this.view.y(x, y); if (!q) return g; const l = LEN[q.d], off = abs((x - q.x) * DY[q.d] - (y - q.y) * DX[q.d]) / l, w = q.n.two[q.d] ? .32 : .17; return max(g, g + (q.n.z * LEVEL + .052 - g) * max(0, min(1, (w + .16 - off) / .14))); }
  draw(dt) {
    this.watch(dt); if (dt) for (let k = Math.ceil(dt / .05), i = 0; i < k; i++) this.drive(dt / k); else this.drive(0); for (const m of this.mesh.values()) m.n = 0; const a = {}, near = this.view.at, R = near.d * 1.5 + 6;
    for (const q of this.cars) {
      this.place(q, q.s, a); if (hypot(a.x - near.x, a.y - near.y) > R) continue; let m = this.mesh.get(q.kind); if (!m) { m = new T.InstancedMesh(this.view.model('car-' + q.kind, VEHICLES[q.kind].make), this.view.painted, MOST); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.setColorAt(0, C.set('#fff')); m.n = 0; this.mesh.set(q.kind, m); this.group.add(m); }
      const k = q.len / 2, f = this.high(a.x + a.dx * k, a.y + a.dy * k, q.c), b = this.high(a.x - a.dx * k, a.y - a.dy * k, q.c); E.set(0, atan2(-a.dy, a.dx), atan2(f - b, q.len)); M.compose(P.set(a.x, (f + b) / 2 + .004, a.y), Q.setFromEuler(E), S.setScalar(max(.01, q.size))); m.setMatrixAt(m.n, M); m.setColorAt(m.n++, C.set(q.hue));
    }
    S.setScalar(1); for (const m of this.mesh.values()) { m.count = m.n; m.visible = m.n > 0; if (m.n) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
  }
}
void hash; void YEAR;
