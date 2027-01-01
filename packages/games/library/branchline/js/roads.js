// The roads, which nobody has to lay: lanes from place to place and to every station, and the streets
// of the towns. They follow from the land and the track alone. A road goes over the rails only where
// they run straight, and as square to them as it can, or under a bridge, or over a tunnel; when the
// track changes, the roads change with it. Towns fill in along them.
import { N } from './data.js';
import { hash } from './land.js';
import { DX, DY, LEN, Heap, opp, kindAt } from './rail.js';

const { abs, max, min, hypot, sqrt, round } = Math, ZONE = 11, OVER = 16; // OVER: under a bridge
const four = [0, 2, 4, 6];
const turn = (a, b) => { const t = abs(a - b) % 4; return min(t, 4 - t); }; // between a road and a track: 2 is square, 0 along it

export class Roads {
  constructor(sim) {
    this.sim = sim; const { land, places } = sim, g = land.g; this.own = new Int16Array(N * N).fill(-1); this.base = new Uint8Array(N * N); this.works = new Int16Array(N * N).fill(-1); this.arms = new Uint8Array(N * N); this.lanes = new Uint8Array(N * N); this.flat = new Int8Array(N * N); this.street = new Uint8Array(N * N); this.cross = []; this.links = [];
    for (let c = 0; c < N * N; c++) { const x = c % N, y = (c / N) | 0; let f = ZONE; for (const p of places) if (p.kind === 'town') { const d = max(abs(x - p.x), abs(y - p.y)); if (d < f) { f = d; this.own[c] = p.id; } } if (this.own[c] >= 0 && g[c] >= .3 && x > 1 && y > 1 && x < N - 2 && y < N - 2) { const p = places[this.own[c]]; this.base[c] = ((x - p.x + 99) % 3 === 0 ? 1 : 0) | ((y - p.y + 99) % 4 === 0 ? 2 : 0); } }
    for (const p of places) if (p.kind !== 'town') for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) this.works[(p.y + y) * N + p.x + x] = p.id;
    const done = new Set(); for (const a of places) for (const b of places.filter((q) => q !== a).sort((p, q) => hypot(p.x - a.x, p.y - a.y) - hypot(q.x - a.x, q.y - a.y)).slice(0, 2)) { const k = min(a.id, b.id) * 99 + max(a.id, b.id); if (!done.has(k)) { done.add(k); this.links.push([a, b]); } }
  }
  // What the track leaves of each tile for a road: 0 open ground, 1 + d rails that run straight that
  // way, OVER more if they are on a bridge, and -1 where no road can go.
  survey() {
    const { rail, land } = this.sim, F = this.flat.fill(0);
    for (const [c, L] of rail.at) for (const n of L) {
      if (n.kind === 't') continue; if (n.st) { F[c] = -1; continue; } const a = n.out.indexOf(1), straight = n.n === 2 && n.out[opp(a)], mouth = straight && [a, opp(a)].some((d) => rail.next(n, d)?.kind === 't');
      if (n.kind === 'b') { if (!F[c]) F[c] = OVER + 1 + (straight ? a & 3 : 4); } else F[c] = straight && !mouth && F[c] !== -1 ? 1 + (a & 3) : -1;
    }
    for (let c = 0; c < N * N; c++) if (rail.block[c] === 2) F[c] = -1;
    // Streets of a town, moved to either side of any track that has taken their place.
    const S = this.street.fill(0), B = this.base, lies = (c, d) => { const f = F[c] % OVER; return F[c] > 0 && F[c] < OVER && f - 1 === d; };
    for (let c = 0; c < N * N; c++) { if (F[c] || this.own[c] < 0 || land.g[c] < .3) continue; if (B[c]) S[c] = 1; else for (const s of [1, -1]) { if (B[c + s] & 1 && [0, N, -N].some((k) => lies(c + s + k, 2) && B[c + s + k] & 1)) S[c] = 1; if (B[c + s * N] & 2 && [0, 1, -1].some((k) => lies(c + s * N + k, 0) && B[c + s * N + k] & 2)) S[c] = 1; } }
  }
  // May a road heading e enter tile c?
  way(c, e) { const f = this.flat[c]; if (!f) return 0; if (f < 0) return 99; if (f >= OVER) { const d = f - OVER - 1; return d < 4 && turn(d, e) === 0 ? 99 : .6; } const t = turn(f - 1, e); return t === 2 ? 3.5 : t === 1 ? 7 : 99; }
  // The best road between two sets of tiles.
  route(from, to, mine) {
    const S = (route.S ||= { cost: new Float32Array(N * N * 8), back: new Int32Array(N * N * 8), mark: new Uint32Array(N * N * 8), gen: 0, heap: new Heap(1 << 17) }), gen = ++S.gen, { cost, back, mark, heap } = S, { land: { g }, rail } = this.sim, { lanes, own, street, works, flat } = this, goal = new Set(to), tx = to[0] % N, ty = (to[0] / N) | 0; heap.clear();
    const guess = (c) => { const a = abs(c % N - tx), b = abs(((c / N) | 0) - ty); return max(0, max(a, b) + min(a, b) * .414 - 3) * .5; };
    for (const c of from) for (let d = 0; d < 8; d++) { const s = c * 8 + d; mark[s] = gen; cost[s] = 0; back[s] = -1; heap.push(guess(c), s); }
    while (heap.size) {
      const f = heap.top(), s = heap.pop(), c = s >> 3, d = s & 7, was = cost[s]; if (f > was + guess(c) + 1e-3) continue; if (was > 110) break;
      if (goal.has(c)) { const out = []; for (let q = s; q >= 0; q = back[q]) out.push(q >> 3); return out.reverse(); }
      const x = c % N, y = (c / N) | 0, held = flat[c] !== 0;
      for (let t = -2; t <= 2; t++) {
        const e = (d + t + 8) & 7; if (held && t) continue; const X = x + DX[e], Y = y + DY[e]; if (X < 1 || Y < 1 || X > N - 2 || Y > N - 2) continue; const u = Y * N + X; if (g[u] < .35 || (works[u] >= 0 && !mine.includes(works[u]))) continue;
        const w = this.way(u, e); if (w > 90) continue; const town = own[u] >= 0;
        if (e & 1) { const a = y * N + X, b = Y * N + x; if (town || own[c] >= 0 || (flat[a] && flat[b]) || flat[a] < 0 || flat[b] < 0 || works[a] >= 0 || works[b] >= 0) continue; }
        const old = (lanes[c] >> e) & 1, f = flat[u], along = f > 0 && f < OVER ? DX[f - 1] + DY[f - 1] * N : 0, v = was + (old ? w * .15 : w + (along && [1, -1, 2, -2].some((k) => lanes[u + k * along] && flat[u + k * along] > 0) ? 5 : 0)) + (t ? .12 * abs(t) : 0) + (rail.keep[u] ? 2 : 0) + LEN[e] * (old ? .5 : (town ? (street[u] ? .75 : flat[u] ? 1 : 3.2) : 1 + hash(X, Y, 77) * .7) + abs(g[u] - g[c]) * 3), q = u * 8 + e;
        if (mark[q] === gen && cost[q] <= v + 1e-5) continue; mark[q] = gen; cost[q] = v; back[q] = s; heap.push(v + guess(u), q);
      }
    }
    return null;
  }
  lay(p) { for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], d = dir(b % N - a % N, ((b / N) | 0) - ((a / N) | 0)); this.lanes[a] |= 1 << d; this.lanes[b] |= 1 << opp(d); } }
  middle(p) { const c = (p.y + 1) * N + p.x; return p.kind === 'town' ? (this.street[c] ? c : near(c, (k) => this.street[k], 5) ?? c) : p.y * N + p.x; }
  build() {
    this.survey(); this.lanes.fill(0); const { stations } = this.sim;
    for (const [a, b] of this.links) { let p = this.route([this.middle(a)], [this.middle(b)], [a.id, b.id]); if (!p) continue; const out = (c) => this.works[c] < 0 && this.flat[c] === 0; const i = p.findIndex(out), j = p.findLastIndex(out); if (i >= 0 && j > i) this.lay(p.slice(i, j + 1)); }
    // A lane to the door of every station.
    for (const s of stations) { const k = s.size ? 2 : 1, side = s.o ? (s.p.x < s.x ? -1 : 1) : s.p.y > s.y ? 1 : -1; for (const v of [side, -side]) { const c = (s.y + (s.o ? 0 : v * k)) * N + s.x + (s.o ? v * k : 0); if (this.flat[c] || this.works[c] >= 0 || this.sim.land.g[c] < .35) continue; let p = this.route([c], [this.middle(s.p)], [s.p.id]); if (!p) continue; const j = p.findLastIndex((q) => this.works[q] < 0 && this.flat[q] === 0); if (j > 0) this.lay(p.slice(0, j + 1)); s.door = v; break; } }
  }
  // The streets of a town and where its people live, `want` buildings of them. Buildings stay where
  // they are for as long as they can; new ones go up nearest the middle, or a station.
  settle(p, want) {
    const { land, rail } = this.sim, { street, lanes, own, flat, works } = this, g = land.g, id = p.id, mid = this.middle(p), on = new Map(), list = []; if (street[mid]) { on.set(mid, -1); list.push(mid); }
    const spread = (i = 0) => { for (; i < list.length; i++) for (const e of four) { const u = list[i] + DX[e] + DY[e] * N; if (street[u] && own[u] === id && !on.has(u)) { on.set(u, list[i]); list.push(u); } } };
    for (let y = p.y - ZONE; y <= p.y + ZONE; y++) for (let x = p.x - ZONE; x <= p.x + ZONE; x++) { const c = y * N + x; if (x > 0 && y > 0 && x < N && y < N && lanes[c] && !flat[c] && own[c] === id && !on.has(c)) { on.set(c, -1); list.push(c); } } spread();
    // Where a street could go over the rails: taken one by one while there is anyone beyond to reach.
    const gates = []; for (let y = p.y - ZONE; y <= p.y + ZONE; y++) for (let x = p.x - ZONE; x <= p.x + ZONE; x++) { const c = y * N + x; if (x < 2 || y < 2 || x > N - 3 || y > N - 3 || !street[c] || own[c] !== id) continue; for (const e of [0, 2]) { const s = DX[e] + DY[e] * N, over = []; let u = c + s, w = 0; while (over.length < 3 && flat[u] > 0 && this.way(u, e) < 90) { w += this.way(u, e); over.push(u); u += s; } if (over.length && street[u] && own[u] === id) gates.push({ a: c, b: u, over, e, w: w + hypot(x - p.x, y - p.y) * .35 }); } }
    gates.sort((a, b) => a.w - b.w); const took = []; for (let q; (q = gates.find((t) => on.has(t.a) !== on.has(t.b)));) { const [a, b] = on.has(q.a) ? [q.a, q.b] : [q.b, q.a]; on.set(b, a); list.push(b); took.push(q); spread(list.length - 1); }
    const home = this.home = new Set(), yard = (x, y) => this.sim.yard(x, y), high = g[p.y * N + p.x]; const fits = (x, y) => {
      const c = y * N + x; if (x < 1 || y < 1 || x > N - 2 || y > N - 2 || own[c] !== id || street[c] || lanes[c] || flat[c] || works[c] >= 0 || rail.block[c] || g[c] < .5 || abs(g[c] - high) > 2.5 || yard(x, y)) return false; let by = false; for (const e of four) if (on.has(c + DX[e] + DY[e] * N)) by = true; if (!by) return false;
      for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const a = rail.at.get(c + i); if (a && rail.at.has(c + j * N)) for (const n of a) if (n.kind !== 't' && n.out[dir(-i, j)]) return false; } return true; // the corner of a track that runs aslant
    };
    for (const [x, y] of p.homes) if (home.size < want && fits(x, y)) home.add(y * N + x);
    if (home.size < want) { const to = []; for (let y = p.y - ZONE; y <= p.y + ZONE; y++) for (let x = p.x - ZONE; x <= p.x + ZONE; x++) { if (home.has(y * N + x) || !fits(x, y)) continue; let f = hypot(x - p.x, y - p.y); for (const s of p.stations) f = min(f, 1.6 + hypot(x - s.x, y - s.y) * 1.1); to.push([f + hash(x, y, 5) * 2.2, y * N + x]); } to.sort((a, b) => a[0] - b[0]); for (const [, c] of to) { if (home.size >= want) break; home.add(c); } }
    // Of the streets, only those with something on them, and the way to them.
    const used = new Set(); for (const c of home) { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const u = c + i + j * N; if (on.has(u)) { let q = u; while (q >= 0 && !used.has(q)) { used.add(q); q = on.get(q); } } } } used.add(mid);
    const arms = p.arms = new Map(), put = (c, e) => { const u = c + DX[e] + DY[e] * N; arms.set(c, (arms.get(c) || 0) | (1 << e)); arms.set(u, (arms.get(u) || 0) | (1 << opp(e))); };
    for (const c of used) if (street[c]) for (const e of [0, 2]) { const u = c + DX[e] + DY[e] * N; if (used.has(u) && street[u]) put(c, e); }
    const twin = (q) => { const c = q.over[0], f = flat[c], s = f < OVER ? DX[f - 1] + DY[f - 1] * N : 0; return s && [1, -1, 2, -2].some((k) => lanes[c + k * s] && flat[c + k * s] > 0); }, bridged = took.filter((q) => used.has(q.a) && used.has(q.b) && (on.get(q.a) === q.b || on.get(q.b) === q.a)), at = (q) => [q.over[0] % N, (q.over[0] / N) | 0]; for (const q of gates) { if (bridged.includes(q) || !used.has(q.a) || !used.has(q.b) || bridged.length > 5 || twin(q) || this.way(q.over[0], q.e) > 4) continue; const [x, y] = at(q); if (bridged.every((z) => { const [a, b] = at(z); return hypot(a - x, b - y) >= 5.5; })) bridged.push(q); }
    for (const q of bridged) { let c = q.a; for (let i = 0; i <= q.over.length; i++) { put(c, q.e); c += DX[q.e] + DY[q.e] * N; } }
    // No street runs on past the last house.
    for (const todo of [[...arms.keys()]]) while (todo.length) { const c = todo.pop(), m = arms.get(c); if (!m || m & (m - 1) || c === mid || lanes[c] || (!flat[c] && four.some((e) => home.has(c + DX[e] + DY[e] * N)))) continue; const e = Math.log2(m), u = c + DX[e] + DY[e] * N; arms.delete(c); arms.set(u, arms.get(u) & ~(1 << opp(e))); if (!arms.get(u)) arms.delete(u); todo.push(u); }
    return [...home].map((c) => [c % N, (c / N) | 0]);
  }
  // All of it together, and where it crosses rails on the level.
  merge() {
    const A = this.arms; A.set(this.lanes); for (const p of this.sim.places) if (p.arms) for (const [c, m] of p.arms) A[c] |= m;
    this.cross = []; for (const [c, L] of this.sim.rail.at) if (A[c] && this.flat[c] > 0 && this.flat[c] < OVER) { const n = L.find((q) => q.kind === 'g'); if (n) this.cross.push({ c, n, x: n.x, y: n.y, d: this.flat[c] - 1, e: A[c] & 1 ? 0 : A[c] & 2 ? 1 : A[c] & 4 ? 2 : 3 }); }
  }
}
const route = {};
const dir = (x, y) => DX.findIndex((_, i) => DX[i] === x && DY[i] === y);
const near = (c, ok, r) => { let b, f = 1e9; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const u = c + i + j * N, d = i * i + j * j; if (d < f && ok(u)) { f = d; b = u; } } return b; };
void sqrt; void round; void kindAt;
