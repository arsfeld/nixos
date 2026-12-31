// The rules of Cloverleaf, with no page or picture in sight, so a whole city can be played from Node.
//
// A tile is a number, z * cols + x. Roads are links between neighbouring tiles; every building
// hangs off the net by one driveway. A car's way through town is a chain of pieces: the straight
// lane between two tiles, then the turn through the next tile, and so on. Pieces keep their cars in
// order, which is all that following, queueing and giving way need.
import { LONG, SHORT } from './cities.js';

export const STEP = 1 / 30, DAY = 10, WEEK = 7 * DAY;
export const LANE = .135, CAR = .3, GAP = .1, TOP = 1.75, WAYTOP = 4.2;
const ACC = 4, DEC = 6, LIFT = .92, OVER = 38;
export const CAPS = [6, 8, 10];
const DX = [1, 1, 0, -1, -1, -1, 0, 1], DZ = [0, 1, 1, 1, 0, -1, -1, -1];
const SIZES = [[15, 9], [18, 10], [21, 12], [24, 14], [26, 15], [28, 16]], GROW = [0, 1, 2.4, 4, 5.6, 7.4];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), hyp = Math.hypot;

export class Sim {
  constructor(city, { seed = 1, upright = false, relaxed = false, lesson = false } = {}) {
    this.city = city; this.seed = seed; this.upright = upright; this.relaxed = relaxed; this.lesson = lesson;
    this.cols = upright ? SHORT : LONG; this.rows = upright ? LONG : SHORT; this.n = this.cols * this.rows;
    this.rand = (seed * 2654435761) >>> 0;
    this.kind = new Uint8Array(this.n);
    for (let t = 0; t < this.n; t++) { const p = this.mid(t); this.kind[t] = this.water(p.x, p.z) < 0 ? 1 : this.hill(p.x, p.z) < 0 ? 2 : 0; }
    this.isle = this.isles();
    this.t = 0; this.score = 0; this.week = 0; this.over = null; this.offer = null; this.size = 0; this.version = 0;
    this.own = { roads: 24, bridge: 0, tunnel: 0, light: 0, ring: 0, way: 0, ...city.start };
    this.houses = []; this.shops = []; this.at = new Map(); // tile -> building
    this.links = new Map(); this.arms = Array.from({ length: this.n }, () => []);
    this.lights = new Map(); this.rings = []; this.ringOf = new Map(); this.ways = [];
    this.pieces = new Map(); this.cars = []; this.holds = new Map(); this.waits = new Map(); this.dying = new Set();
    this.nextShop = 0; this.nextHouse = 0; this.lastOffer = []; this.ids = 1;
    this.events = []; this.log = []; this.drained = 0;
  }
  water(x, z) { return this.upright ? this.city.water(z, x) : this.city.water(x, z); }
  hill(x, z) { return this.upright ? this.city.hill(z, x) : this.city.hill(x, z); }
  rnd() { this.rand = (this.rand + 0x6d2b79f5) | 0; let t = Math.imul(this.rand ^ (this.rand >>> 15), 1 | this.rand); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  mid(t) { return { x: (t % this.cols) + .5, z: Math.floor(t / this.cols) + .5 }; }
  tile(x, z) { x = Math.floor(x); z = Math.floor(z); return x < 0 || z < 0 || x >= this.cols || z >= this.rows ? -1 : z * this.cols + x; }
  step(t, d) { const x = (t % this.cols) + DX[d], z = Math.floor(t / this.cols) + DZ[d]; return x < 0 || z < 0 || x >= this.cols || z >= this.rows ? -1 : z * this.cols + x; }
  dir(a, b) { for (let d = 0; d < 8; d++) if (this.step(a, d) === b) return d; return -1; }
  gap(a, b) { return hyp((a % this.cols) - (b % this.cols), Math.floor(a / this.cols) - Math.floor(b / this.cols)); }
  say(type, data) { this.events.push({ type, ...data }); }
  note(...e) { this.log.push([Math.round(this.t * 10) / 10, ...e]); }
  region() { let [w, h] = SIZES[this.size]; if (this.upright) [w, h] = [h, w]; const x = (this.cols - w) >> 1, z = (this.rows - h) >> 1; return { x, z, w, h }; }

  // Land that can be walked without crossing water or a hill, so nobody is put out of reach.
  isles() {
    const id = new Int16Array(this.n).fill(-1); let k = 0;
    for (let s = 0; s < this.n; s++) if (!this.kind[s] && id[s] < 0) {
      const q = [s]; id[s] = k;
      while (q.length) { const t = q.pop(); for (let d = 0; d < 8; d++) { const u = this.step(t, d); if (u >= 0 && !this.kind[u] && id[u] < 0) { id[u] = k; q.push(u); } } }
      k++;
    }
    return id;
  }

  // ------------------------------------------------------------------ roads

  key(a, b) { return a < b ? a * 1000 + b : b * 1000 + a; }
  link(a, b) { return this.links.get(this.key(a, b)); }
  deg(t) { let n = 0; for (const l of this.arms[t]) if (!l.dying) n++; return n; }
  other(l, t) { return l.a === t ? l.b : l.a; }
  paved(t) { return this.arms[t].length > 0; }
  // A building's own driveway costs nothing; the tile it comes out on is only paid for once a road joins it.
  costs(t) { return !this.at.has(t) && !this.ringOf.has(t) && this.arms[t].some((l) => l.kind === 'road' && !l.fixed); }
  usedRoads() { let n = 0; for (let t = 0; t < this.n; t++) if (this.costs(t)) n++; return n; }
  // One bridge (or tunnel) covers one stretch of road over water (or through a hill), however long.
  spans(kind) {
    const seen = new Map(); let n = 0;
    for (let s = 0; s < this.n; s++) if (this.kind[s] === kind && !seen.has(s) && this.arms[s].some((l) => l.kind === 'road')) {
      const q = [s]; seen.set(s, n);
      while (q.length) { const t = q.pop(); for (const l of this.arms[t]) { const u = this.other(l, t); if (l.kind === 'road' && this.kind[u] === kind && !seen.has(u)) { seen.set(u, n); q.push(u); } } }
      n++;
    }
    return { n, seen };
  }
  left(what) {
    if (what === 'roads') return this.own.roads - this.usedRoads();
    if (what === 'bridge') return this.own.bridge - this.spans(1).n;
    if (what === 'tunnel') return this.own.tunnel - this.spans(2).n;
    return this.own[what] - { light: this.lights.size, ring: this.rings.length, way: this.ways.length }[what];
  }

  // Why a road from a to its neighbour b cannot be laid, or '' if it can.
  cannot(a, b) {
    const d = this.dir(a, b); if (d < 0) return 'far';
    const had = this.link(a, b); if (had && !had.dying) return 'there';
    if (this.at.has(a) && this.at.has(b)) return 'building';
    for (const t of [a, b]) {
      const s = this.at.get(t); if (s && s.big && (s.gate || !s.lot.includes(t))) return 'building';
      const r = this.ringOf.get(t); if (r && (r.mid === t || r.dying)) return 'ring';
      if (this.ringOf.has(t) && this.kind[t]) return 'ring';
    }
    if (this.ringOf.has(a) && this.ringOf.get(a) === this.ringOf.get(b)) return 'ring';
    if (d & 1) { const p = this.step(a, (d + 7) & 7), q = this.step(a, (d + 1) & 7); if (p >= 0 && q >= 0 && this.link(p, q)) return 'cross'; }
    for (const [t, u] of [[a, b], [b, a]]) if (this.kind[t]) {
      if (this.at.has(u)) return 'span'; // a building cannot open straight onto a bridge
      if (this.arms[t].filter((l) => !l.dying).length >= 2) return 'span';
    }
    let need = 0; for (const t of [a, b]) if (!this.at.has(t) && !this.ringOf.has(t) && !this.costs(t)) need++;
    if (need > this.left('roads')) return 'roads';
    for (const k of [1, 2]) if (this.kind[a] === k || this.kind[b] === k) {
      const { n, seen } = this.spans(k), A = seen.get(a), B = seen.get(b);
      let after = n; if (this.kind[a] === k && this.kind[b] === k) after = A === undefined && B === undefined ? n + 1 : A !== undefined && B !== undefined && A !== B ? n - 1 : n; else if ((this.kind[a] === k ? A : B) === undefined) after = n + 1;
      if (after > n && after > this.own[k === 1 ? 'bridge' : 'tunnel']) return k === 1 ? 'bridge' : 'tunnel';
    }
    return '';
  }
  // A house's driveway moves instead of multiplying: joining it again lets go of the old one.
  lay(a, b) {
    const why = this.cannot(a, b); if (why) return why;
    for (const [t, u] of [[a, b], [b, a]]) { const s = this.at.get(t); if (!s) continue; if (s.door >= 0) this.cut(s.node, s.door); s.node = t; s.door = u; }
    const had = this.link(a, b);
    if (had) { had.dying = false; this.dying.delete(had); } else this.put({ a: Math.min(a, b), b: Math.max(a, b), kind: 'road' });
    this.note('+', a, b); this.changed(); return '';
  }
  put(l) { l.born = this.t; this.links.set(this.key(l.a, l.b), l); this.arms[l.a].push(l); this.arms[l.b].push(l); return l; }
  drop(l) {
    this.links.delete(this.key(l.a, l.b)); this.dying.delete(l);
    for (const t of [l.a, l.b]) { this.arms[t].splice(this.arms[t].indexOf(l), 1); const s = this.at.get(t); if (s && s.node === t && s.door === this.other(l, t)) s.door = -1; }
  }
  cut(a, b) { const l = this.link(a, b); if (!l || l.dying || l.fixed) return; l.dying = true; this.dying.add(l); for (const t of [a, b]) { const s = this.at.get(t); if (s && s.node === t) s.door = -1; } this.note('-', a, b); }

  // Rub out whatever is on a tile. Answers what came up, or '' if there was nothing.
  erase(t) {
    if (t < 0) return '';
    const ring = this.ringOf.get(t); let what = '';
    const s = this.at.get(t);
    if (s) { if (s.door < 0 || s.gate || (s.big && !s.lot.includes(t))) return ''; this.cut(s.node, s.door); this.changed(); return 'road'; }
    if (ring) { if (ring.dying) return ''; this.unring(ring); this.changed(); return 'ring'; }
    const way = this.ways.find((w) => (w.a === t || w.b === t) && !w.dying);
    if (way) { this.cut(way.a, way.b); way.dying = true; this.changed(); return 'way'; }
    if (this.kind[t]) { const { seen } = this.spans(this.kind[t]), k = seen.get(t); if (k !== undefined) for (const [u, j] of seen) if (j === k) for (const l of this.arms[u]) if (!l.dying && !l.fixed) { this.cut(l.a, l.b); what = 'road'; } }
    else for (const l of [...this.arms[t]]) if (!l.dying && l.kind === 'road' && !l.fixed) { this.cut(l.a, l.b); what = 'road'; }
    if (what) this.changed();
    return what;
  }

  canLight(t) { return t >= 0 && !this.at.has(t) && !this.ringOf.has(t) && !this.lights.has(t) && this.deg(t) >= 3; }
  putLight(t) { if (!this.canLight(t) || this.left('light') < 1) return false; this.lights.set(t, { t, on: 0, since: 0, groups: [] }); this.note('l', t); this.changed(); return true; }

  // A roundabout is a ring of the eight tiles round its middle, one way only.
  ringTiles(m) { const q = []; for (let d = 0; d < 8; d++) q.push(this.step(m, d)); return q; }
  canRing(m) {
    if (m < 0) return false; const q = this.ringTiles(m); if (q.includes(-1)) return false;
    return [m, ...q].every((t) => !this.at.has(t) && !this.kind[t] && !this.ringOf.has(t) && !this.ways.some((w) => w.a === t || w.b === t));
  }
  putRing(m) {
    if (!this.canRing(m) || this.left('ring') < 1) return false;
    const tiles = this.ringTiles(m), all = [m, ...tiles], ring = { mid: m, tiles };
    // Two roads may not cross the ring's corners.
    const inner = [...this.links.values()].filter((l) => all.includes(l.a) && all.includes(l.b));
    const caught = this.cars.filter((c) => c.piece && inner.some((l) => this.touches(c.piece, l)));
    for (const t of all) this.lights.delete(t);
    for (const l of inner) this.drop(l);
    for (const t of all) this.ringOf.set(t, ring);
    this.rings.push(ring);
    for (let i = 0; i < 8; i++) this.put({ a: Math.min(tiles[i], tiles[(i + 7) & 7]), b: Math.max(tiles[i], tiles[(i + 7) & 7]), kind: 'ring', from: tiles[i], ring });
    for (const c of caught) this.rescue(c, tiles);
    this.note('o', m); this.changed(); return true;
  }
  unring(r) { r.dying = true; for (const l of this.links.values()) if (l.ring === r) { l.dying = true; this.dying.add(l); } for (const t of r.tiles) for (const l of this.arms[t]) if (l.kind === 'road' && !l.dying) this.cut(l.a, l.b); this.note('x', r.mid); }

  canWay(a, b) {
    if (a < 0 || b < 0 || a === b || this.gap(a, b) < 3) return false;
    for (const t of [a, b]) if (this.at.has(t) || this.kind[t] || this.ringOf.has(t) || this.ways.some((w) => w.a === t || w.b === t)) return false;
    return !this.link(a, b);
  }
  putWay(a, b) { if (!this.canWay(a, b) || this.left('way') < 1) return false; const l = this.put({ a: Math.min(a, b), b: Math.max(a, b), kind: 'way' }); this.ways.push(l); this.note('w', a, b); this.changed(); return true; }

  // ------------------------------------------------------------------ the lanes

  pos(t) { const r = this.ringOf.get(t); const p = this.mid(t); if (r && r.mid !== t) { const m = this.mid(r.mid), d = hyp(p.x - m.x, p.z - m.z); p.x = m.x + (p.x - m.x) / d * 1.06; p.z = m.z + (p.z - m.z) / d * 1.06; } return p; }
  busy(t) { return !this.at.has(t) && (this.arms[t].length > 2 || (this.ringOf.has(t) && this.arms[t].length > 2)); }
  // How far a tile's turn reaches out from its middle.
  reach(t) { if (this.at.has(t)) return .34; if (this.ringOf.has(t)) return .26; return this.arms[t].length === 2 ? .48 : .36; }
  shape(p) {
    const P = this.pos(p.from), Q = this.pos(p.to), pts = [];
    if (p.type === 'lane') {
      const d = hyp(Q.x - P.x, Q.z - P.z), ux = (Q.x - P.x) / d, uz = (Q.z - P.z) / d, r0 = this.reach(p.from), r1 = this.reach(p.to), ox = -uz * LANE, oz = ux * LANE;
      if (p.way) { const n = Math.ceil(d * 3); for (let i = 0; i <= n; i++) { const s = r0 + (d - r0 - r1) * i / n; pts.push([P.x + ux * s + ox, wayHeight(s, d), P.z + uz * s + oz]); } }
      else if (p.ring) { const m = this.mid(p.ring.mid), a0 = Math.atan2(P.z - m.z, P.x - m.x), n = 5; let da = Math.atan2(Q.z - m.z, Q.x - m.x) - a0; da = Math.atan2(Math.sin(da), Math.cos(da)); const f = .24; for (let i = 0; i <= n; i++) { const a = a0 + da * (f + (1 - 2 * f) * i / n); pts.push([m.x + Math.cos(a) * 1.06, 0, m.z + Math.sin(a) * 1.06]); } }
      else for (const s of [r0, d - r1]) pts.push([P.x + ux * s + ox, 0, P.z + uz * s + oz]);
      p.top = p.way ? WAYTOP : p.ring ? TOP * .84 : TOP;
    } else {
      const C = this.pos(p.via), r = this.reach(p.via), lane = (T, out) => {
        const l = this.link(T === P ? p.from : p.to, p.via);
        if (l?.kind === 'ring') { const m = this.mid(l.ring.mid), a = Math.atan2(C.z - m.z, C.x - m.x); let b = Math.atan2(T.z - m.z, T.x - m.x) - a; b = Math.atan2(Math.sin(b), Math.cos(b)); const e = a + b * .24, s = Math.sign(b) * (out ? 1 : -1); return { x: m.x + Math.cos(e) * 1.06, z: m.z + Math.sin(e) * 1.06, ux: -Math.sin(e) * s, uz: Math.cos(e) * s }; }
        const d = hyp(T.x - C.x, T.z - C.z), ux = (T.x - C.x) / d, uz = (T.z - C.z) / d, k = out ? 1 : -1;
        return { x: C.x + ux * r - uz * k * LANE, z: C.z + uz * r + ux * k * LANE, ux: ux * k, uz: uz * k };
      };
      const A = lane(P, 0), B = lane(Q, 1), turn = Math.acos(clamp(A.ux * B.ux + A.uz * B.uz, -1, 1)), h = hyp(B.x - A.x, B.z - A.z), k = turn > 2.8 ? .62 : h * (.34 + .1 * turn);
      for (let i = 0; i <= 8; i++) {
        const t = i / 8, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
        pts.push([a * A.x + b * (A.x + A.ux * k) + c * (B.x - B.ux * k) + d * B.x, 0, a * A.z + b * (A.z + A.uz * k) + c * (B.z - B.uz * k) + d * B.z]);
      }
      const base = turn < .1 ? 1 : turn < .9 ? .88 : turn < 1.7 ? .62 : turn < 2.8 ? .45 : .35;
      p.busy = this.busy(p.via); p.ringy = this.ringOf.has(p.via);
      p.top = TOP * (p.ringy ? .84 : p.busy ? (this.lights.has(p.via) ? Math.min(base * 1.05, .95) : Math.min(base, .55)) : base);
    }
    p.pts = pts; p.cum = [0]; for (let i = 1; i < pts.length; i++) p.cum.push(p.cum[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    p.len = Math.max(.02, p.cum[p.cum.length - 1]); p.foes = new Map(); return p;
  }
  lane(a, b) { const k = a * 1000 + b; let p = this.pieces.get(k); if (!p) { const l = this.link(a, b); p = this.shape({ key: k, type: 'lane', from: a, to: b, way: l?.kind === 'way', ring: l?.ring, cars: [] }); this.pieces.set(k, p); } return p; }
  turn(a, v, b) { const k = (a * 1000 + v) * 1000 + b; let p = this.pieces.get(k); if (!p) { p = this.shape({ key: k, type: 'turn', from: a, via: v, to: b, cars: [] }); this.pieces.set(k, p); } return p; }
  touches(p, l) { const on = (a, b) => (l.a === a && l.b === b) || (l.a === b && l.b === a); return p.type === 'lane' ? on(p.from, p.to) : p.type === 'turn' ? on(p.from, p.via) || on(p.via, p.to) : false; }
  foes(p, q) { // do two ways through a junction get in each other's way?
    if (p === q || p.from === q.from) return false; let f = p.foes.get(q.key); if (f !== undefined) return f; f = p.to === q.to;
    if (!f) for (const a of p.pts) for (const b of q.pts) if (hyp(a[0] - b[0], a[2] - b[2]) < .19) { f = true; break; }
    p.foes.set(q.key, f); return f;
  }
  where(p, s, out = {}) {
    s = clamp(s, 0, p.len); const c = p.cum; let i = 1; while (i < c.length - 1 && c[i] < s) i++;
    const f = (s - c[i - 1]) / Math.max(1e-6, c[i] - c[i - 1]), a = p.pts[i - 1], b = p.pts[i];
    out.x = a[0] + (b[0] - a[0]) * f; out.y = a[1] + (b[1] - a[1]) * f; out.z = a[2] + (b[2] - a[2]) * f; out.a = Math.atan2(b[2] - a[2], b[0] - a[0]); out.tilt = Math.atan2(b[1] - a[1], hyp(b[0] - a[0], b[2] - a[2])); return out;
  }

  // The net changed: fresh lanes, everyone on the road keeps their place and thinks again.
  changed() {
    this.version++;
    for (const [t] of this.lights) if (this.arms[t].length < 3) this.lights.delete(t);
    for (const [k, p] of this.pieces) if (!p.cars.length) this.pieces.delete(k);
    for (const p of this.pieces.values()) { const was = p.len; if (p.type === 'pull') continue; this.shape(p); if (was !== p.len) for (const c of p.cars) c.s *= p.len / was; }
    for (const c of this.cars) if (c.route) this.rethink(c);
    for (const L of this.lights.values()) this.phases(L);
  }
  phases(L) {
    const q = this.arms[L.t].map((l) => { const u = this.other(l, L.t), A = this.pos(L.t), B = this.pos(u); return { u, a: Math.atan2(B.z - A.z, B.x - A.x) }; }), groups = [];
    while (q.length) { const p = q.shift(); let best = -1, off = .7; q.forEach((r, i) => { const o = Math.abs(Math.PI - Math.abs(p.a - r.a)); if (o < off) { off = o; best = i; } }); groups.push(best < 0 ? [p.u] : [p.u, q.splice(best, 1)[0].u]); }
    L.groups = groups; L.on %= groups.length;
  }

  // Quickest way by the clock from tile s to g. `from` is the tile just left, which cannot be gone back to
  // unless there is nothing else.
  cost(l, a) { return this.lane(a, this.other(l, a)).len / (l.kind === 'way' ? WAYTOP * .9 : TOP) + (l.dying ? 60 : 0); }
  route(s, g, from = -1) {
    if (s === g) return [s];
    const best = new Map([[s, 0]]), prev = new Map(), heap = [[0, s]];
    const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (;;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [c, t] = pop(); if (c > best.get(t)) continue; if (t === g) break;
      if (t !== s && this.at.has(t)) continue;
      for (const l of this.arms[t]) {
        if (l.from !== undefined && l.from !== t) continue;
        const u = this.other(l, t); if (this.at.has(u) && u !== g) continue;
        const n = c + this.cost(l, t) + (this.reach(t) * 2) / TOP + (this.busy(t) && !this.at.has(t) ? (this.lights.has(t) || this.ringOf.has(t) ? .3 : .6) : 0) + (t === s && u === from ? 6 : 0);
        if (n < (best.get(u) ?? Infinity)) { best.set(u, n); prev.set(u, t); push([n, u]); }
      }
    }
    if (!prev.has(g)) return null;
    const out = [g]; let t = g; while (t !== s) { t = prev.get(t); out.push(t); } return out.reverse();
  }

  // ------------------------------------------------------------------ cars

  // A car on the road re-plans from the end of what it is already on.
  rethink(c) {
    const p = c.piece; let from, at;
    if (p.type === 'pull') { if (p.out) { from = -1; at = p.node; } else return; }
    else if (p.type === 'lane') { from = p.from; at = p.to; } else { from = p.via; at = p.to; }
    const go = (b) => { if (!b || !this.arms[b.node].length) return null; if (at === b.node) return [at]; return this.route(at, b.node, from); };
    let r = null; const head = p.type === 'turn' ? 1 : 0;
    if (c.state === 'go') { r = go(c.shop); if (!r || this.dear(r)) { const h = go(c.house); if (h && !(r && this.dear(h))) { c.shop.claimed--; c.shop = null; c.state = 'back'; r = h; } } }
    else r = go(c.house);
    if (!r) {
      if (p.type === 'pull' && c.state === 'go') { this.home(c); return; }
      r = this.lost(c, at, from);
    }
    c.route = head ? [p.via, ...r] : p.type === 'pull' ? r : [p.from, ...r]; c.i = 0;
    this.unhold(c);
    if (p.type === 'turn') this.hold(c, p.via);
  }
  dear(r) { for (let i = 1; i < r.length; i++) if (this.link(r[i - 1], r[i])?.dying) return true; return false; }
  // Nowhere to go: the car leaves by the nearest edge of what is left and is towed home.
  lost(c, at, from) { const l = this.arms[at].find((q) => this.other(q, at) !== from && !this.at.has(this.other(q, at)) && (q.from === undefined || q.from === at) && !q.dying); c.tow = (c.tow || 0) + 1; return l ? [at, this.other(l, at)] : [at]; }
  home(c) { this.leave(c); this.unhold(c); if (c.state === 'go' && c.shop) c.shop.claimed--; if (c.bay) { c.bay.car = null; c.bay = null; } c.state = 'idle'; c.route = null; c.piece = null; c.shop = null; c.pin = false; c.wait = 1; c.v = 0; c.tow = 0; c.jump = this.t; }
  rescue(c, tiles) {
    const at = {}; this.where(c.piece, c.s, at); let best = tiles[0], d = 9; for (const t of tiles) { const p = this.pos(t), e = hyp(p.x - at.x, p.z - at.z); if (e < d) { d = e; best = t; } }
    this.leave(c); this.unhold(c); const i = tiles.indexOf(best), p = this.lane(best, tiles[(i + 7) & 7]); c.s = p.len * this.rnd(); this.enter(c, p); c.v = Math.min(c.v, .5);
  }
  enter(c, p) { c.piece = p; let i = p.cars.length; while (i && p.cars[i - 1].s < c.s) i--; p.cars.splice(i, 0, c); }
  leave(c) { const q = c.piece?.cars; if (q) { const i = q.indexOf(c); if (i >= 0) q.splice(i, 1); } }
  hold(c, t) { let q = this.holds.get(t); if (!q) this.holds.set(t, q = []); if (!q.includes(c)) q.push(c); c.holds.push(t); }
  unhold(c, t) { for (const h of c.holds) if (t === undefined || h === t) { const q = this.holds.get(h); const i = q.indexOf(c); if (i >= 0) q.splice(i, 1); } c.holds = t === undefined ? [] : c.holds.filter((h) => h !== t); c.asked = 0; }

  // The k-th piece after the one a car is on.
  ahead(c, k) {
    const r = c.route, p = c.piece; let j = c.i, turn = p.type === 'turn';
    if (p.type === 'pull') { if (!p.out) return null; if (k === 1) return r.length > 1 ? this.lane(r[0], r[1]) : null; k--; turn = false; }
    // Lane i runs from r[i] to r[i + 1]; the turn after it is through r[i + 1].
    const n = 2 * j + (turn ? 0 : 1) + k; // odd: lane (n - 1) / 2, even: the turn through r[n / 2]
    const m = n >> 1;
    if (n & 1) return m + 1 < r.length ? this.lane(r[m], r[m + 1]) : null;
    return m > 0 && m + 1 < r.length ? this.turn(r[m - 1], r[m], r[m + 1]) : null;
  }

  drive(c) {
    const p = c.piece; let top = p.top, room = Infinity, light = false;
    // Whoever is in front.
    const i = p.cars.indexOf(c); if (i > 0) room = p.cars[i - 1].s - c.s - CAR - GAP;
    let far = p.len - c.s;
    const slow = (v, d) => { top = Math.min(top, Math.sqrt(v * v + 2 * DEC * .55 * Math.max(0, d))); };
    if (i <= 0) for (let k = 1; far < 1.9; k++) {
      const q = this.ahead(c, k);
      if (!q) { // the end of the way: a bay, a garage, or nowhere
        if (p.type === 'pull' && !p.out) { slow(.25, far - .02); break; }
        const b = this.at.get(c.route[c.route.length - 1]);
        if (!b || (b.bays && !c.bay && !this.takeBay(c, b))) { room = Math.min(room, far - CAR / 2 + (b ? .1 : 0)); if (!b) c.dead = true; } else slow(.7, far); break;
      }
      if (q.type === 'turn') {
        if (q.busy && !c.holds.includes(q.via) && !c.ghost) { const d = far - CAR / 2 - .01; if (d < 1 && !this.ask(c, q, d, k)) { room = Math.min(room, d); light = this.lights.has(q.via); break; } }
        slow(q.top, far);
        // Someone else out of the same lane who has not cleared it yet.
        if (!c.ghost) for (const o of q.cars) room = Math.min(room, far + o.s - CAR - GAP);
        if (!c.ghost && q.busy) for (const o of this.holds.get(q.via) || []) if (o !== c && o.piece.type === 'turn' && o.piece.via === q.via && o.piece.from === q.from && o.piece !== q && o.s < CAR + .06) room = Math.min(room, far + o.s - CAR - GAP);
      } else { slow(q.top, far); if (q.cars.length && !c.ghost) { room = Math.min(room, far + q.cars[q.cars.length - 1].s - CAR - GAP); break; } }
      far += q.len;
    }
    if (c.ghost) { c.ghost -= STEP; if (c.ghost <= 0) c.ghost = 0; room = Math.max(room, .3); }
    const want = Math.min(top, room <= 0 ? 0 : Math.sqrt(2 * DEC * .55 * room), room / .28 + .02);
    c.v += clamp(want - c.v, -DEC * STEP * 1.6, ACC * STEP); if (c.v < 0 || room < -.02) c.v = 0;
    c.s += c.v * STEP;
    c.still = c.v < .06 ? c.still + STEP : 0;
    // Four queues can each wait for the next. Nobody sits there forever: the first in line squeezes by.
    if (c.still > 9 && i <= 0 && !light && !(c.state === 'go' && far < .6 && !this.ahead(c, 1))) { c.ghost = 1.6; c.still = 0; }
    if (c.dead) { c.tow = (c.tow || 0) + STEP; if (c.still > .6 || p.type === 'pull') { this.say('towed', { car: c }); this.home(c); return; } c.dead = false; }
    while (c.s >= c.piece.len) if (!this.next(c)) return;
    if (c.holds.length && c.piece.type !== 'turn') for (const h of [...c.holds]) if (c.piece.from === h && c.s > CAR / 2 + .02) this.unhold(c, h);
  }

  next(c) {
    const p = c.piece, over = c.s - p.len;
    if (p.type === 'pull') {
      if (p.out) { this.leave(c); if (c.bay) { c.bay.car = null; c.bay = null; } c.i = 0; c.s = over; this.enter(c, this.lane(c.route[0], c.route[1])); return true; }
      this.leave(c); c.s = p.len; c.v = 0;
      if (c.state === 'go') { c.state = 'park'; c.wait = .7; }
      else { c.state = 'idle'; c.pin = false; c.piece = null; c.route = null; c.wait = .5; c.still = 0; }
      return false;
    }
    const q = this.ahead(c, 1);
    if (!q) {
      const b = this.at.get(c.route[c.route.length - 1]);
      if (!b || (b.bays && !c.bay)) { c.s = p.len; c.v = 0; return false; }
      this.unhold(c); this.leave(c); c.s = over; this.enter(c, this.pull(b, c, false)); return true;
    }
    this.leave(c); if (p.type === 'lane') c.i++; c.s = over; this.enter(c, q);
    return true;
  }

  takeBay(c, b) { const y = b.bays.find((q) => !q.car); if (!y) return false; y.car = c; c.bay = y; return true; }
  // The little manoeuvre between a building's lane and where the car stands.
  spot(b, c) {
    if (b.bays) { const y = c.bay; return { x: y.x, z: y.z, a: y.a }; }
    const m = this.mid(b.t), k = c.slot ? 1 : -1; return { x: m.x + Math.cos(b.face) * .22 - Math.sin(b.face) * .115 * k, z: m.z + Math.sin(b.face) * .22 + Math.cos(b.face) * .115 * k, a: b.face };
  }
  pull(b, c, out) {
    const lane = out ? this.lane(b.node, b.door) : c.piece, s = this.spot(b, c), e = out ? lane.pts[0] : lane.pts[lane.pts.length - 1], f = out ? lane.pts[1] : lane.pts[lane.pts.length - 2], d = hyp(e[0] - f[0], e[2] - f[2]);
    const ux = (f[0] - e[0]) / d, uz = (f[2] - e[2]) / d, sx = Math.cos(s.a), sz = Math.sin(s.a), h = hyp(e[0] - s.x, e[2] - s.z), pts = [], m = Math.max(.05, h * .42);
    // Facing out of the building at both ends: (sx, sz) is the way a parked car drives off.
    for (let i = 0; i <= 8; i++) { const t = i / 8, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; pts.push([w[0] * s.x + w[1] * (s.x + sx * m) + w[2] * (e[0] - ux * m) + w[3] * e[0], 0, w[0] * s.z + w[1] * (s.z + sz * m) + w[2] * (e[2] - uz * m) + w[3] * e[2]]); }
    if (!out) pts.reverse();
    const p = { key: 'pull', type: 'pull', out, node: b.node, pts, cum: [0], cars: [], top: .95 };
    for (let i = 1; i < pts.length; i++) p.cum.push(p.cum[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2])); p.len = Math.max(.02, p.cum[8]); return p;
  }

  // May this car go into the junction? First come, first served among those in each other's way.
  ask(c, q, d, k) {
    const t = q.via; if (!c.asked) { c.asked = this.t; c.askTurn = q; } c.askTurn = q; c.askD = d;
    let w = this.waits.get(t); if (!w) this.waits.set(t, w = new Set()); w.add(c);
    const L = this.lights.get(t); if (L && (L.wait > 0 || !L.groups[L.on]?.includes(q.from))) return false;
    if (d > .55) return true; // close enough to look, too far to matter: roll on
    for (const o of this.holds.get(t) || []) if (o !== c && this.foes(q, this.inTurn(o, t) || q)) return false;
    const out = this.ahead(c, k + 1); if (out && out.cars.length) { const r = out.cars[out.cars.length - 1]; if (r.s - CAR / 2 < CAR + GAP * .5 && r.v < .5) { c.blocked = true; return false; } } c.blocked = false;
    // Anyone already heading for the same small gap counts as being in it.
    if (out) { let n = 0; for (const o of this.holds.get(t) || []) if (o !== c && this.inTurn(o, t)?.to === q.to) n++; if (n && out.len < (n + 1) * (CAR + GAP)) return false; }
    const ring = this.ringOf.get(t);
    if (ring) {
      const j = ring.tiles.indexOf(t), before = ring.tiles[(j + 1) & 7];
      if (q.from !== before) { const lane = this.pieces.get(before * 1000 + t); if (lane) for (const o of lane.cars) if (o.route[o.i + 2] !== undefined && this.ringOf.get(o.route[o.i + 2]) === ring && lane.len - o.s < .5 && o.v > .05) return false; }
    } else for (const o of w) if (o !== c && o.asked < c.asked && !o.blocked && !o.ghost && o.piece && o.askTurn.via === t && o.askD < .3 && (!L || L.groups[L.on].includes(o.askTurn.from)) && this.foes(q, o.askTurn)) return false;
    w.delete(c); this.hold(c, t); c.asked = 0; return true;
  }
  inTurn(o, t) { if (o.piece.type === 'turn' && o.piece.via === t) return o.piece; if (o.askTurn?.via === t) return o.askTurn; return null; }

  // ------------------------------------------------------------------ the city

  tick() {
    if (this.over || this.offer) return;
    if (!this.held) this.t += STEP; // the lesson holds the calendar, never the traffic
    for (const c of this.cars) { c.px = c.piece; c.ps = c.s; }
    for (const w of this.waits.values()) for (const c of w) if (!c.asked) w.delete(c);
    for (const L of this.lights.values()) {
      if (L.wait > 0) { L.wait -= STEP; continue; }
      L.since += STEP; const w = this.waits.get(L.t); let mine = 0, theirs = 0; if (w) for (const c of w) { if (!c.piece || c.askTurn.via !== L.t) continue; if (L.groups[L.on]?.includes(c.askTurn.from)) mine++; else theirs++; }
      for (const u of L.groups[L.on] || []) { const p = this.pieces.get(u * 1000 + L.t); if (p?.cars.some((c) => c.v > .3)) mine++; }
      if (theirs && (L.since > 5.5 || (L.since > 1.6 && !mine))) {
        // Next green goes to the first group with someone waiting.
        for (let k = 1; k <= L.groups.length; k++) { const g = (L.on + k) % L.groups.length; if ([...w].some((c) => c.piece && L.groups[g].includes(c.askTurn.from))) { L.on = g; break; } }
        L.since = 0; L.wait = .45;
      }
    }
    for (const c of this.cars) if (c.piece && c.state !== 'park') this.drive(c);
    for (const c of this.cars) if (c.state === 'park' || c.state === 'idle') { c.wait -= STEP; if (c.state === 'park' && c.wait <= 0) this.collect(c); }
    if (this.dying.size) this.clear();
    if ((this.beat = (this.beat || 0) + 1) % 6 === 0) this.dispatch();
    this.demand(); if (!this.held) this.settle();
    const day = Math.floor(this.t / DAY); if (day !== this.day) { this.day = day; this.say('day', { day }); }
    if (Math.floor(this.t / WEEK) > this.week) { this.week++; this.offer = this.gifts(); this.say('week', { week: this.week }); }
  }

  collect(c) {
    const b = c.shop;
    if (!c.pin) { c.pin = true; b.pins--; b.claimed--; this.score++; b.served++; this.say('trip', { shop: b, car: c }); c.wait = .25; return; }
    // Off home, once the lane outside has room.
    if (b.door < 0) { if ((c.lostFor = (c.lostFor || 0) + STEP) > 5) { c.lostFor = 0; this.say('towed', { car: c }); this.home(c); } return; } const lane = this.lane(b.node, b.door); if (lane.cars.length && lane.cars[lane.cars.length - 1].s < CAR + GAP) return;
    if (b.leaving && b.leaving.piece?.type === 'pull' && b.leaving.piece.out && b.leaving.state === 'back') return;
    const r = c.house.door >= 0 ? this.route(b.node, c.house.node) : null;
    if (!r || r.length < 2) { c.wait = 1; c.lostFor = (c.lostFor || 0) + 1; if (c.lostFor > 4) { c.lostFor = 0; this.say('towed', { car: c }); this.home(c); } return; }
    c.lostFor = 0; c.state = 'back'; c.shop = null; c.route = r; c.i = 0; c.s = 0; c.v = 0; c.still = 0; b.leaving = c; this.enter(c, this.pull(b, c, true));
  }

  // Roads that were rubbed out go once the last car is off them.
  clear() {
    const want = new Set();
    for (const c of this.cars) { if (!c.piece) continue; if (c.piece.type === 'lane') want.add(this.key(c.piece.from, c.piece.to)); else if (c.piece.type === 'turn') { want.add(this.key(c.piece.from, c.piece.via)); want.add(this.key(c.piece.via, c.piece.to)); } if (c.route) for (let i = c.i + 1; i < c.route.length; i++) want.add(this.key(c.route[i - 1], c.route[i])); }
    let gone = false;
    for (const r of this.rings) if (r.dying) { const mine = [...this.links.values()].filter((l) => l.ring === r); if (!mine.some((l) => want.has(this.key(l.a, l.b))) && !r.tiles.some((t) => this.arms[t].some((l) => l.kind !== 'ring' && want.has(this.key(l.a, l.b))))) { for (const l of mine) this.drop(l); for (const t of r.tiles) for (const l of [...this.arms[t]]) this.drop(l); for (const t of [r.mid, ...r.tiles]) this.ringOf.delete(t); r.gone = true; gone = true; } }
    if (gone) this.rings = this.rings.filter((r) => !r.gone);
    for (const l of [...this.dying]) if (!l.ring && !want.has(this.key(l.a, l.b))) { this.drop(l); if (l.kind === 'way') this.ways.splice(this.ways.indexOf(l), 1); gone = true; }
    if (gone) this.changed();
  }

  dispatch() {
    for (const s of this.shops) {
      if (s.door < 0) { s.reach = false; continue; }
      const open = s.pins - s.claimed, idle = open > 0 && this.houses.filter((h) => h.color === s.color && h.door >= 0 && h.cars.some((c) => c.state === 'idle' && c.wait <= 0));
      if (!idle || !idle.length) continue;
      // Nearest house by road: one search per house is cheap enough, and houses are few.
      let best = null, cost = Infinity;
      for (const h of idle) { let r = h.way?.get(s.id); if (!r || r.v !== this.version) { const q = this.route(h.node, s.node); let n = 0; if (q) for (let i = 1; i < q.length; i++) n += this.lane(q[i - 1], q[i]).len / (this.lane(q[i - 1], q[i]).way ? 2.4 : 1) + .7; r = { v: this.version, q: q && !this.dear(q) ? q : null, n }; (h.way ||= new Map()).set(s.id, r); } if (r.q && r.n < cost) { cost = r.n; best = h; } }
      s.reach = !!best || s.reach; if (!best) continue;
      const lane = this.lane(best.node, best.door); if (lane.cars.length && lane.cars[lane.cars.length - 1].s < CAR + GAP) continue;
      const c = best.cars.find((q) => q.state === 'idle' && q.wait <= 0); if (best.cars.some((q) => q !== c && q.piece?.type === 'pull')) continue;
      c.state = 'go'; c.shop = s; s.claimed++; c.route = best.way.get(s.id).q.slice(); c.i = 0; c.s = 0; c.v = 0; c.still = 0; this.enter(c, this.pull(best, c, true));
    }
  }

  demand() {
    let worst = 0;
    for (const s of this.shops) {
      const age = this.t - s.born; if (age < 5) continue;
      const w = age / WEEK, W = this.t / WEEK; s.rate = Math.min(.6, (.072 + .0165 * Math.min(w, 9) + .0085 * W + .012 * Math.max(0, W - 11)) * (this.lesson && this.t < 50 ? .7 : 1));
      const level = w > 6 ? 2 : w > 2.6 ? 1 : 0; if (level > s.level) { s.level = level; this.say('grew', { shop: s }); }
      s.acc += s.rate * STEP * (.6 + this.rnd() * .8);
      if (s.acc >= 1) { s.acc -= 1; if (!(this.held && s.pins > 1) && !(this.relaxed && s.pins >= CAPS[s.level] + 1)) { s.pins++; this.say('pin', { shop: s }); } }
      if (s.pins > CAPS[s.level] && !this.relaxed) { if (!s.full) this.say('full', { shop: s }); s.full += STEP / OVER; if (s.full >= 1) { this.over = s; this.say('over', { shop: s }); return; } }
      else if (s.full) s.full = Math.max(0, s.full - STEP / 14);
      worst = Math.max(worst, s.full);
    }
    this.worst = worst;
  }

  // ------------------------------------------------------------------ who moves in, and when

  settle() {
    const W = this.t / WEEK;
    if (this.size < SIZES.length - 1 && W >= GROW[this.size + 1]) this.grow();
    if (this.lesson && this.t < 40) return this.first();
    if (this.t >= this.nextShop) {
      const used = [...new Set(this.shops.map((s) => s.color))], load = (c) => this.shops.filter((s) => s.color === c).reduce((n, s) => n + 1 + s.rate, 0);
      let color; const fresh = used.length < this.city.colors && (this.shops.length < 2 || used.length <= this.shops.length * .62 + .4);
      if (fresh) { const free = this.palette().filter((c) => !used.includes(c)); color = free[0]; } else color = used.sort((a, b) => load(a) - load(b))[Math.floor(this.rnd() * Math.min(2, used.length))];
      if (this.addShop(color)) { this.nextShop = this.t + WEEK * clamp(1.02 - .035 * W, .62, 1.02) * (.88 + this.rnd() * .24); this.nextHouse = Math.min(this.nextHouse, this.t + 1.2); }
      else if (this.size < SIZES.length - 1 && W > 1) { this.grow(); this.nextShop = this.t + 3; } else this.nextShop = this.t + 9;
    }
    if (this.t >= this.nextHouse) {
      this.nextHouse = this.t + 2.6 + this.rnd() * 1.6; let pick = null, most = .001;
      for (const c of new Set(this.shops.map((s) => s.color))) { const lack = this.wanted(c) - this.houses.filter((h) => h.color === c).length; if (lack > most) { most = lack; pick = c; } }
      if (pick !== null) this.addHouse(pick);
    }
  }
  grow() { this.size++; this.say('grow'); this.note('g', this.size); }
  palette() { if (!this.order) { const save = this.rand; this.rand = (this.seed * 7919) >>> 0; this.order = [0, 1, 2, 3, 4, 5]; for (let i = 5; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [this.order[i], this.order[j]] = [this.order[j], this.order[i]]; } if (this.lesson) { this.order.splice(this.order.indexOf(0), 1); this.order.splice(this.order.indexOf(1), 1); this.order.unshift(0, 1); } this.rand = save; } return this.order; }
  // Enough cars for what the colour will be asking for shortly, with less to spare as time goes by.
  wanted(c) {
    const W = this.t / WEEK; let n = 0;
    for (const s of this.shops) if (s.color === c) { const mine = this.houses.filter((h) => h.color === c), d = mine.length ? mine.reduce((q, h) => q + this.gap(h.t, s.lot[0]), 0) / mine.length : 6; n += Math.max(.1, s.rate + .03) * (d * 1.3 * 2 / TOP * 1.35 + 3) / 2; }
    return Math.max(2, Math.ceil(n * clamp(1.75 - .035 * W, 1.3, 1.75)));
  }
  linked(a, b) { // can someone get from island a to island b, or could the player make it so?
    if (a === b) return true; if (this.left('bridge') > 0 || this.left('tunnel') > 0 || this.left('way') > 0) return true;
    const seen = new Set([a]); let more = true;
    while (more) { more = false; for (const l of this.ways) for (const [p, q] of [[l.a, l.b], [l.b, l.a]]) if (seen.has(this.isle[p]) && !seen.has(this.isle[q])) { seen.add(this.isle[q]); more = true; }
      for (const k of [1, 2]) { const g = new Map(); for (const [t, j] of this.spans(k).seen) for (const l of this.arms[t]) { const u = this.other(l, t); if (!this.kind[u]) { if (!g.has(j)) g.set(j, new Set()); g.get(j).add(this.isle[u]); } } for (const s of g.values()) if ([...s].some((i) => seen.has(i))) for (const i of s) if (!seen.has(i)) { seen.add(i); more = true; } } }
    return seen.has(b);
  }
  bare(t) { return t >= 0 && !this.kind[t] && !this.at.has(t) && !this.arms[t].length && !this.ringOf.has(t); }

  addHouse(color, want) {
    const R = this.region(), mine = this.shops.filter((s) => s.color === color); let best = -1, top = -Infinity;
    for (let i = 0; i < 90; i++) {
      const t = want ?? this.tile(R.x + this.rnd() * R.w, R.z + this.rnd() * R.h); if (!this.bare(t)) { if (want !== undefined) return null; continue; }
      let free = 0, near = 0, foes = 0, side = 0, by = false;
      for (let d = 0; d < 8; d++) { const u = this.step(t, d); if (u < 0) continue; if (!this.at.has(u) && !this.kind[u]) free++; const b = this.at.get(u); if (b?.big || this.arms[u].some((l) => l.fixed)) by = true; else if (b) { if (b.color === color) near += d & 1 ? .4 : 1; else foes++; } if (!(d & 1) && this.arms[u].length) side++; }
      if (want === undefined && (by || free < 3)) continue;
      const D = Math.min(...mine.map((s) => this.gap(t, s.lot[0]) + (this.linked(this.isle[t], this.isle[s.lot[0]]) ? 0 : 99) + (this.isle[t] !== this.isle[s.lot[0]] ? 3 : 0)));
      if (D > 60 && want === undefined) continue;
      const score = Math.min(near, 2) * 1.7 - (near > 2.5 ? 3 : 0) - foes * 1.4 - Math.abs(D - 6) * .42 - (D < 3 ? 5 : 0) - side * .5 + this.rnd() * 4.2;
      if (score > top) { top = score; best = t; } if (want !== undefined) break;
    }
    if (best < 0) return null;
    // It faces open ground, towards where its people want to go.
    let face = 0, f = -Infinity; const m = this.mid(best), s = mine[0] && this.mid(mine[0].lot[0]);
    for (let d = 0; d < 8; d += 2) { const u = this.step(best, d); if (u < 0 || this.kind[u] || this.at.has(u)) continue; const q = s ? ((s.x - m.x) * DX[d] + (s.z - m.z) * DZ[d]) / hyp(s.x - m.x, s.z - m.z) : 0; if (q + this.rnd() * .5 > f) { f = q + this.rnd() * .5; face = d; } }
    return this.moveIn(color, best, face);
  }
  moveIn(color, t, face) {
    const h = { id: this.ids++, color, t, node: t, door: -1, face: face * Math.PI / 4, born: this.t, look: Math.floor(this.rnd() * 3), cars: [] };
    for (let i = 0; i < 2; i++) { const c = { id: this.ids++, house: h, color, slot: i, state: 'idle', wait: 1, piece: null, route: null, i: 0, s: 0, v: 0, holds: [], asked: 0, still: 0, ghost: 0 }; h.cars.push(c); this.cars.push(c); }
    this.houses.push(h); this.at.set(t, h); this.say('house', { house: h }); this.note('h', color, t, face, h.look); return h;
  }

  addShop(color, want) {
    const R = this.region(), homes = this.houses.filter((h) => h.color === color); let best = null, top = -Infinity;
    for (let i = 0; i < 160; i++) {
      const wide = want ? want.wide : this.rnd() < .5, flip = want ? want.flip : this.rnd() < .5, w = wide ? 3 : 2, h = wide ? 2 : 3, x = want ? want.x : R.x + Math.floor(this.rnd() * (R.w - w + 1)), z = want ? want.z : R.z + Math.floor(this.rnd() * (R.h - h + 1));
      let ok = true, roads = 0;
      for (let j = -1; j <= h && ok; j++) for (let k = -1; k <= w && ok; k++) { const t = this.tile(x + k, z + j), inside = j >= 0 && j < h && k >= 0 && k < w; if (inside ? !this.bare(t) : t >= 0 && this.at.has(t)) ok = false; else if (!inside && t >= 0 && this.paved(t)) roads++; }
      if (!ok) { if (want) return null; continue; }
      const p = this.plan(x, z, wide, flip); p.gate = this.gateFor(color, p, want ? 1 : 3); if (!p.gate) { if (want) return null; continue; }
      const m = p.lot[0], D = homes.length ? homes.reduce((q, o) => q + this.gap(o.t, m), 0) / homes.length : 6.5, other = this.shops.length ? Math.min(...this.shops.map((s) => this.gap(s.lot[0], m))) : 6;
      if (!want && homes.length && !homes.some((o) => this.linked(this.isle[o.t], this.isle[m]))) continue;
      if (!want && !homes.length && this.houses.length && this.t < WEEK * 1.5 && this.isle[m] !== this.isle[this.houses[0].t]) continue;
      const cx = Math.abs(x + w / 2 - R.x - R.w / 2) / R.w, cz = Math.abs(z + h / 2 - R.z - R.h / 2) / R.h;
      const score = -Math.abs(D - 7) * .4 + Math.min(other, 7) * .55 - roads * .25 - (cx + cz < .25 ? 1.4 : 0) + this.rnd() * 3;
      if (score > top) { top = score; best = { x, z, wide, flip, ...p }; } if (want) break;
    }
    return best && this.open(color, best);
  }
  plan(x, z, wide, flip) { // six tiles: a building of four, and a car park of two on one side
    const tiles = [], lot = [], w = wide ? 3 : 2, h = wide ? 2 : 3; for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) { const t = this.tile(x + k, z + j); tiles.push(t); if ((wide ? k : j) === (flip ? 0 : 2)) lot.push(t); } return { tiles, lot, wide, flip };
  }
  // Where cars get in and out: one tile of the car park and the open tile outside it. It is chosen
  // when the building goes up, with room in front and facing its people, and it never moves.
  gateFor(color, p, room = 1) {
    const R = this.region(), homes = this.houses.filter((h) => h.color === color), inside = (t) => { const m = this.mid(t); return m.x > R.x && m.z > R.z && m.x < R.x + R.w && m.z < R.z + R.h; };
    const c = this.mid(p.lot[0]), g = { x: R.x + R.w / 2, z: R.z + R.h / 2 }; if (homes.length) { g.x = g.z = 0; for (const h of homes) { const m = this.mid(h.t); g.x += m.x / homes.length; g.z += m.z / homes.length; } }
    const far = hyp(g.x - c.x, g.z - c.z) || 1; let best = null, top = -Infinity;
    for (const t of p.lot) for (let d = 0; d < 8; d += 2) {
      const u = this.step(t, d); if (u < 0 || p.tiles.includes(u) || !this.bare(u) || !inside(u)) continue;
      let free = 0; for (let e = 0; e < 8; e++) { const v = this.step(u, e); if (v >= 0 && !p.tiles.includes(v) && !this.at.has(v) && !this.kind[v] && inside(v)) free++; }
      const front = p.wide === !(d & 2); if (free < room) continue;
      const score = Math.min(free, 5) * .4 + (front ? homes.length ? .7 : 2 : 0) + ((g.x - c.x) * DX[d] + (g.z - c.z) * DZ[d]) / far * 1.5; if (score > top) { top = score; best = [t, u]; }
    }
    return best;
  }
  open(color, p) {
    const s = { id: this.ids++, color, x: p.x, z: p.z, wide: p.wide, flip: p.flip, big: true, tiles: p.tiles, lot: p.lot, node: p.lot[0], door: -1, born: this.t, pins: 0, claimed: 0, served: 0, acc: .5, rate: .08, full: 0, level: 0, bays: [], look: Math.floor(this.rnd() * 3) };
    // Four bays along the wall of the building, noses in.
    const a = this.mid(p.lot[0]), b = this.mid(p.lot[1]), away = p.flip ? -1 : 1;
    for (let i = 0; i < 4; i++) { const f = -.2 + 1.4 * i / 3; s.bays.push({ x: a.x + (b.x - a.x) * f - (p.wide ? away * .27 : 0), z: a.z + (b.z - a.z) * f - (p.wide ? 0 : away * .27), a: p.wide ? (away > 0 ? 0 : Math.PI) : away * Math.PI / 2, car: null }); }
    this.shops.push(s); for (const t of p.tiles) this.at.set(t, s); this.say('shop', { shop: s });
    if (p.gate) { s.gate = p.gate; [s.node, s.door] = p.gate; this.put({ a: Math.min(...p.gate), b: Math.max(...p.gate), kind: 'road', fixed: true }); this.changed(); }
    this.note('s', color, p.x, p.z, +p.wide, +p.flip, s.look, ...(p.gate || [])); return s;
  }

  // The first minute of the very first city is the same for everyone, so the lesson can point at it.
  first() {
    const R = this.region(), U = this.upright, at = (u, v) => (U ? this.tile(R.x + v, R.z + u) : this.tile(R.x + u, R.z + v)), step = this.lessonStep || 0;
    if (step === 0) { this.addShop(0, U ? { x: R.x, z: R.z + 9, wide: false, flip: true } : { x: R.x + 9, z: R.z, wide: true, flip: true }); this.moveIn(0, at(3, 3), U ? 2 : 0); this.lessonStep = 1; }
    if (step === 1 && this.t > 13) { this.moveIn(0, at(4, 1), U ? 2 : 0); this.lessonStep = 2; }
    if (step === 2 && this.t > 25) { this.addShop(1, U ? { x: R.x + 4, z: R.z + 11, wide: false, flip: true } : { x: R.x + 11, z: R.z + 4, wide: true, flip: true }) || this.addShop(1); this.lessonStep = 3; }
    if (step === 3 && this.t > 27) { this.moveIn(1, at(2, 6), 0); this.lessonStep = 4; }
    if (step === 4 && this.t > 30) { this.moveIn(1, at(1, 6), 0); this.lessonStep = 5; }
    this.nextShop = WEEK * 1.6; this.nextHouse = 41;
  }

  // ------------------------------------------------------------------ Sundays

  gifts() {
    const W = this.week, g = { ...this.city.gifts }; if (W < 2) g.way = 0; if (W === 1) { g.roads = 0; }
    if (g.bridge && this.left('bridge') > 1) g.bridge *= .4; if (g.tunnel && this.left('tunnel') > 1) g.tunnel *= .4;
    for (const k of this.lastOffer) if (g[k]) g[k] *= .45;
    const pick = () => { let s = 0; for (const k in g) s += g[k]; let r = this.rnd() * s; for (const k in g) { r -= g[k]; if (r <= 0 && g[k] > 0) { delete g[k]; return k; } } const k = Object.keys(g)[0]; delete g[k]; return k; };
    const a = pick(), b = pick(), base = W < 3 ? 14 : 15; this.lastOffer = [a, b];
    return { roads: base, picks: [a, b].map((k) => ({ kind: k, n: k === 'roads' ? 12 : k === 'way' ? 1 : k === 'light' || k === 'bridge' ? 2 : 1, roads: k === 'way' ? base - 6 : base })) };
  }
  choose(i) { const p = this.offer?.picks[i]; if (!p) return; this.own.roads += p.roads; this.own[p.kind] += p.n; this.offer = null; this.changed(); return p; }
  keepOn() { if (!this.over) return; this.relaxed = true; this.over = null; for (const s of this.shops) { s.full = 0; s.pins = Math.min(s.pins, CAPS[s.level]); } }

  // ------------------------------------------------------------------ keeping a city for later

  save() {
    const b = (s) => [s.color, s.node, s.door, Math.round(s.born * 10) / 10, s.look];
    return {
      v: 1, id: this.city.id, seed: this.seed, up: +this.upright, relaxed: +this.relaxed, lesson: +this.lesson, ls: this.lessonStep, t: Math.round(this.t * 100) / 100, score: this.score, week: this.week, size: this.size, rand: this.rand, own: this.own, ns: this.nextShop, nh: this.nextHouse, last: this.lastOffer, offer: this.offer,
      houses: this.houses.map((h) => [...b(h), h.t, Math.round(h.face * 4 / Math.PI)]), shops: this.shops.map((s) => [...b(s), s.x, s.z, +s.wide, +s.flip, s.pins, Math.round(s.full * 1000) / 1000, s.level, s.served, Math.round(s.acc * 100) / 100, ...(s.gate || [])]),
      links: [...this.links.values()].filter((l) => l.kind === 'road' && !l.dying && !l.fixed).map((l) => [l.a, l.b]), rings: this.rings.filter((r) => !r.dying).map((r) => r.mid), ways: this.ways.filter((w) => !w.dying).map((w) => [w.a, w.b]), lights: [...this.lights.keys()], log: this.log,
    };
  }
  static load(city, d) {
    const s = new Sim(city, { seed: d.seed, upright: !!d.up, relaxed: !!d.relaxed, lesson: !!d.lesson }), log = d.log || [];
    s.t = d.t; s.lessonStep = d.ls;
    for (const h of d.houses) { const o = s.moveIn(h[0], h[5], h[6]); Object.assign(o, { born: h[3], look: h[4] }); }
    s.size = d.size;
    for (const q of d.shops) {
      const p = { x: q[5], z: q[6], wide: !!q[7], flip: !!q[8], ...s.plan(q[5], q[6], !!q[7], !!q[8]) };
      // Cities kept before entrances were fixed: the one in use stays, and the others are given one.
      if (q.length > 15) p.gate = [q[14], q[15]]; else if (q[2] >= 0) p.gate = [q[1], q[2]]; else { p.gate = s.gateFor(q[0], p, 0); if (p.gate) log.push([Math.round(d.t * 10) / 10, '+', ...p.gate]); }
      const o = s.open(q[0], p); Object.assign(o, { born: q[3], look: q[4], pins: q[9], full: q[10], level: q[11], served: q[12], acc: q[13] }); }
    s.own = { ...s.own, ...d.own }; for (const m of d.rings) { s.own.ring++; s.putRing(m); s.own.ring--; }
    for (const [a, b] of d.links) if (!s.link(a, b)) s.put({ a, b, kind: 'road' });
    for (const [i, q] of [...d.houses, ...d.shops].entries()) { const o = i < d.houses.length ? s.houses[i] : s.shops[i - d.houses.length]; if (!o.gate && q[2] >= 0 && s.link(q[1], q[2])) o.door = q[2]; }
    for (const [a, b] of d.ways) s.ways.push(s.put({ a, b, kind: 'way' }));
    for (const t of d.lights) s.lights.set(t, { t, on: 0, since: 0, groups: [] });
    for (const l of s.links.values()) l.born = -9;
    Object.assign(s, { score: d.score, week: d.week, size: d.size, rand: d.rand, nextShop: d.ns, nextHouse: d.nh, lastOffer: d.last || [], offer: d.offer || null, log, events: [] });
    s.day = Math.floor(s.t / DAY); s.changed(); return s;
  }
}

export function wayHeight(s, d) { const r = Math.min(1.7, d * .42), f = clamp(Math.min(s, d - s) / r, 0, 1); return LIFT * f * f * (3 - 2 * f); }
