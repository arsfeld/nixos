// The track itself: which tiles have rails, at what height, and the cheapest way to lay more.
import { N } from './data.js';
import { LEVEL, clamp } from './land.js';

export const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1], LEN = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2];
export const key = (x, y, z) => ((y * N + x) << 4) | z, opp = (d) => (d + 4) & 7;
export const TOP = 15; // the highest a track may go
const { abs, max, min } = Math;
// Above the ground by more than BANK it is a bridge; below by more than CUT, a tunnel.
export const BANK = 1.7, CUT = 2.3;
// A single track costs this much of a double one, and making it double later a little over the rest.
export const SINGLE = .55, WIDEN = .55;
export const kindAt = (z, g) => (g < .15 || z - g > BANK ? 'b' : g - z > CUT ? 't' : 'g');

export class Rail {
  constructor(land) { this.land = land; this.g = land.g; this.nodes = new Map(); this.at = new Map(); this.block = new Uint8Array(N * N); this.keep = new Uint8Array(N * N); }
  // Rails through a tile: a list of heights.
  tile(x, y) { return this.at.get(y * N + x); }
  add(x, y, z) {
    const k = key(x, y, z); let n = this.nodes.get(k);
    if (!n) { n = { k, x, y, z, kind: kindAt(z, this.g[y * N + x]), out: new Uint8Array(8), two: new Uint8Array(8), use: new Uint8Array(8), n: 0, st: null }; this.nodes.set(k, n); const c = y * N + x; (this.at.get(c) || this.at.set(c, []).get(c)).push(n); }
    return n;
  }
  drop(n) { this.nodes.delete(n.k); const c = n.y * N + n.x, a = this.at.get(c).filter((q) => q !== n); a.length ? this.at.set(c, a) : this.at.delete(c); }
  way(a, b) { return DX.findIndex((_, i) => a.x + DX[i] === b.x && a.y + DY[i] === b.y); }
  // Rails between two neighbouring tiles, double (`two`) or single. Says what was done: 1 laid, 2 made double.
  link(a, b, wide = 1) { const d = this.way(a, b), e = opp(d); if (a.out[d]) { if (!wide || a.two[d]) return 0; a.two[d] = b.two[e] = 1; return 2; } a.out[d] = b.out[e] = 1; a.two[d] = b.two[e] = wide ? 1 : 0; a.n++; b.n++; return 1; }
  narrow(a, b) { const d = this.way(a, b); if (d < 0 || !a.out[d]) return; a.two[d] = b.two[opp(d)] = 0; }
  // Where a line goes from single to double. Trains treat it as they do a junction.
  mixed(n) { let k = 0; for (let i = 0; i < 8; i++) if (n.out[i]) k |= n.two[i] ? 2 : 1; return k === 3; }
  cut(a, b) { const d = this.way(a, b); if (d < 0 || !a.out[d]) return false; a.out[d] = b.out[opp(d)] = a.two[d] = b.two[opp(d)] = a.use[d] = b.use[opp(d)] = 0; a.n--; b.n--; return true; }
  // The tile the rails lead to from n in direction d.
  next(n, d) { if (!n.out[d]) return null; const X = n.x + DX[d], Y = n.y + DY[d]; for (let z = -1; z <= 1; z++) { const q = this.nodes.get(key(X, Y, n.z + z)); if (q?.out[opp(d)]) return q; } return null; }
  // Whether lower track passes aslant under the corner (x, y) of n's tile, where a pier would stand on it.
  under(n, x, y) { const i = x > n.x + .4 ? 1 : x < n.x - .4 ? -1 : 0, j = y > n.y + .4 ? 1 : y < n.y - .4 ? -1 : 0; return !!(i && j) && !!this.tile(n.x + i, n.y)?.some((m) => m.z < n.z && m.out[this.way(m, { x: n.x, y: n.y + j })]); }
  // Whether other track passes over n, or over the edge it is left by in direction d.
  roof(n, d) { const X = n.x + DX[d], Y = n.y + DY[d]; return [[n.x, n.y], [X, Y], ...(d & 1 ? [[X, n.y], [n.x, Y]] : [])].some(([x, y]) => this.tile(x, y)?.some((m) => m.z > n.z + 2)); }
  arms(n) { let k = 0; for (let i = 0; i < 8; i++) if (n.out[i]) k++; return k; }
  // `dig` (1 to 3, ways of weighing it up) is for a way that would sooner go through a hill than over it.
  // Cheapest way from any of `starts` to any of `goals`: [{x, y, z, d, c}], where d is the way the
  // track leaves a start or enters a goal and c what choosing it costs. Money in thousands.
  find(starts, goals, { fast = false, bridge = 1, tunnel = 1, track = 1, reach = 400000, lane = null, level = false, wide = 1, bar = null, over = false, dig = false } = {}) {
    const S = find.S ||= { cost: new Float32Array(N * N * 128), from: new Int32Array(N * N * 128), mark: new Uint32Array(N * N * 128), gen: 0, heap: new Heap() };
    const gen = ++S.gen, { cost, from, mark, heap } = S, goal = new Map(), { g, block } = this; heap.clear();
    let gx = 0, gy = 0; for (const q of goals) { goal.set((key(q.x, q.y, q.z) << 3) | q.d, q.c); gx += q.x / goals.length; gy += q.y / goals.length; }
    const spread = max(...goals.map((q) => abs(q.x - gx) + abs(q.y - gy))), climb = level ? 5 : dig ? [2.2, 1.2, 3][dig - 1] : fast ? 1.5 : .4, bend = fast ? .6 : .32, W = wide ? 1 : SINGLE, k = .72 * track * W;
    const guess = (x, y) => { const a = abs(x - gx), b = abs(y - gy); return max(0, max(a, b) + min(a, b) * .414 - spread) * k; };
    for (const q of starts) { const s = (key(q.x, q.y, q.z) << 3) | q.d; if (mark[s] === gen && cost[s] <= q.c) continue; mark[s] = gen; cost[s] = q.c; from[s] = -1; heap.push(q.c + guess(q.x, q.y), s); }
    let best = 1e9, end = -1, seen = 0;
    while (heap.size) {
      const f = heap.top(), s = heap.pop(); if (f >= best) break; if (++seen > reach) break; const d = s & 7, kk = s >> 3, z = kk & 15, c = kk >> 4, x = c % N, y = (c / N) | 0, was = cost[s];
      if (f > was + guess(x, y) + 1e-3) continue;
      if (goal.has(s) && from[s] >= 0) { const t = was + goal.get(s); if (t < best) { best = t; end = s; } }
      const here = this.nodes.get(kk);
      for (let t = -1; t <= 1; t++) {
        const e = (d + t + 8) & 7, X = x + DX[e], Y = y + DY[e]; if (X < 2 || Y < 2 || X > N - 3 || Y > N - 3) continue; const u = Y * N + X, stray = lane ? lane[u] : 0; if (stray > 90) continue; const G = g[u], len = LEN[e], rails = this.at.get(u);
        if (here?.st && !here.out[e] && (!here.end || here.face !== d)) continue; // a station is joined only at its ends
        for (let dz = -1; dz <= 1; dz++) {
          const Z = z + dz; if (Z < 1 || Z > TOP) continue; const K = (u << 4) | Z, there = rails?.find((n) => n.z === Z), S2 = (K << 3) | e; if (bar && there?.st === bar) continue;
          let add;
          if (here && there && here.out[e]) add = lane ? len * .9 : len * ((fast ? .9 : .3) + .6 * here.use[e]); // rails already here
          else {
            if (here && there && rails.length > 1) continue;
            if (there?.st && !goal.has(S2)) continue;
            if (rails && rails.some((n) => n.z !== Z && abs(n.z - Z) < 4)) continue;
            const up = Z - G, tun = -up > CUT; if (!tun && block[u] && !there) continue;
            if (G < .15 && Z < 2) continue;
            if (e & 1) { const a = this.at.get(y * N + X), b = this.at.get(Y * N + x); if (!tun && block[y * N + X] === 1 && block[Y * N + x] === 1) continue; if (a && b && a.some((n) => abs(n.z - z) < 4 && n.out[DX[e] > 0 ? (DY[e] > 0 ? 3 : 5) : DY[e] > 0 ? 1 : 7])) continue; }
            add = 0; if (tun) add += len * (dig ? [.2, .8, .6][dig - 1] : 2.9) * tunnel; else if (G < .15 || up > BANK) add += len * (1.9 + .12 * up) * bridge; else add += max(0, abs(up) - .5) * .5; add = (fast ? len * 1.5 + add * .3 : len * track + add) * W;
            if (here && !there) add += .3; else if (there) add += over && !goal.has(S2) ? 45 : .2; if (this.keep[u] || ((dz || t) && here?.st?.size === 0) || (there?.st?.size === 0 && (dz || e !== opp(there.face)))) add += 4; // room a small station may want
          }
          const w = was + add + stray + (dz ? climb : 0) + (t ? bend * (here && there && here.out[e] ? .4 : 1) : 0);
          if (mark[S2] === gen && cost[S2] <= w + 1e-5) continue; mark[S2] = gen; cost[S2] = w; from[S2] = s; heap.push(w + guess(X, Y), S2);
        }
      }
    }
    if (end < 0) return null; const nodes = []; let first = end; for (let s = end; s >= 0; s = from[s]) { const q = s >> 3, c = q >> 4; nodes.push([c % N, (c / N) | 0, q & 15]); first = s; }
    nodes.reverse(); const at = new Set(); for (const [x, y] of nodes) { const c = y * N + x; if (at.has(c)) return null; at.add(c); } // never over itself
    return { nodes, cost: best, start: first, end, seen };
  }
  // Where a way would run into other track and out again on the same level (`flat`), and where it
  // would pass over or under some.
  meets(nodes) {
    let flat = 0, over = 0, under = 0, run = false; const pass = (L, z) => { if (L?.length) L.some((m) => m.z > z) ? under++ : over++; };
    for (let i = 1; i < nodes.length; i++) {
      const [x, y, z] = nodes[i], n = this.nodes.get(key(x, y, z)), was = this.nodes.get(key(...nodes[i - 1])), had = n && was && was.out[DX.findIndex((_, q) => nodes[i - 1][0] + DX[q] === x && nodes[i - 1][1] + DY[q] === y)];
      if (!had) { if (run) flat++; run = !!n && !n.st; } if (!n && this.at.has(y * N + x)) pass(this.at.get(y * N + x), z); else if (!had) { const [u, v] = nodes[i - 1]; if (u !== x && v !== y) pass(this.at.get(v * N + x)?.filter((m) => m.out[this.way(m, { x: u, y })]), z); }
    }
    return { flat, over, under };
  }
  // How far each tile lies from a line drawn by hand, as a cost: nothing under the line, and out
  // of bounds well away from it.
  lane(stroke, wide = 3.2, pull = 1.5) {
    const out = (this.far ||= new Float32Array(N * N)).fill(99), R = Math.ceil(wide);
    for (let i = 0; i < stroke.length; i++) {
      const [ax, ay] = stroke[max(0, i - 1)], [bx, by] = stroke[i], ux = bx - ax, uy = by - ay, l = ux * ux + uy * uy || 1;
      for (let y = max(0, Math.floor(min(ay, by)) - R); y <= min(N - 1, max(ay, by) + R); y++) for (let x = max(0, Math.floor(min(ax, bx)) - R); x <= min(N - 1, max(ax, bx) + R); x++) {
        const t = clamp(((x - ax) * ux + (y - ay) * uy) / l, 0, 1), d = Math.hypot(ax + ux * t - x, ay + uy * t - y); if (d <= wide) out[y * N + x] = min(out[y * N + x], max(0, d - .45) * pull);
      }
    }
    return out;
  }
  // Every station a train can reach from this one without turning sharply or backing up, with the
  // quickest way there: Map(station, {nodes, cost}). A way begins and ends with the three tiles a
  // train stands on, whatever the size of the station.
  // Given a tile and a heading instead (`seed`), the way on from there to one station (`to`).
  reach(from, seed = null, to = null) {
    const cost = new Map(), back = new Map(), out = new Map(), heap = (this.small ||= new Heap(1 << 15)), d0 = from?.o ? 2 : 0; heap.clear();
    const push = (n, d, c, p) => { const s = (n.k << 3) | d; if (cost.has(s) && cost.get(s) <= c + 1e-6) return; cost.set(s, c); back.set(s, p); heap.push(c, s); };
    if (seed) push(seed.n, seed.d, 0, -1); else for (const d of [d0, d0 + 4]) { const n = this.nodes.get(key(from.x + DX[d] * from.h, from.y + DY[d] * from.h, from.z)); if (n) push(n, d, 0, -1); }
    while (heap.size) {
      const f = heap.top(), s = heap.pop(); if (f > cost.get(s) + 1e-5) continue; const d = s & 7, n = this.nodes.get(s >> 3);
      if (n.st && n.end && n.st !== from && (!to || n.st === to) && !out.has(n.st) && [0, 1, 7].includes((opp(n.face) - d + 8) & 7)) { const D = opp(n.face); const nodes = []; for (let q = s; q >= 0; q = back.get(q)) { const k = q >> 7, z = (q >> 3) & 15; nodes.push([k % N, (k / N) | 0, z]); } nodes.reverse(); const a = nodes[0], b = [n.x, n.y, n.z], way = []; if (!seed) { const da = this.way({ x: from.x, y: from.y }, { x: from.x + Math.sign(a[0] - from.x), y: from.y + Math.sign(a[1] - from.y) }); for (let i = -1; i < from.h; i++) way.push([from.x + DX[da] * i, from.y + DY[da] * i, from.z]); } way.push(...nodes); for (let i = 1 - n.st.h; i <= 1; i++) way.push([n.st.x + DX[D] * i, n.st.y + DY[D] * i, b[2]]); if (way.length > 6 || seed) out.set(n.st, { nodes: way, cost: f }); if (to) break; }
      for (let t = -1; t <= 1; t++) { const e = (d + t + 8) & 7, q = this.next(n, e); if (!q || (from && q.st === from)) continue; push(q, e, f + LEN[e] * (q.st ? 1.15 : 1) + (t ? .18 : 0) + (q.z > n.z ? .35 : 0) + .4 * max(0, n.use[e] - 1) + (n.two[e] ? 0 : .3), s); }
    }
    return out;
  }
  toll(nodes) { let c = 0, was = null, h = -1; for (const q of nodes) { const n = this.nodes.get(key(...q)); if (was && !(was.st && was.st === n.st && (h < 0 || q === nodes[nodes.length - 1] || q === nodes[nodes.length - 2]))) { const d = this.way(was, n); c += LEN[d] * (n.st ? 1.15 : 1) + (h >= 0 && d !== h ? .18 : 0) + (n.z > was.z ? .35 : 0) + .4 * max(0, was.use[d] - 1) + (was.two[d] ? 0 : .3); } if (was) h = this.way(was, n); was = n; } return c; }
  // Track that runs from one station to another but bends too sharply for a train: the tiles of it,
  // and which of them (`at`) is the bend.
  bent(from, to) {
    const seen = new Map(), q = [this.nodes.get(key(from.x, from.y, from.z))]; seen.set(q[0], null);
    for (const n of q) { if (n.st === to) { const path = []; for (let b = n; b; b = seen.get(b)) path.push(b); path.reverse(); for (let i = 1; i < path.length - 1; i++) { const t = (this.way(path[i], path[i + 1]) - this.way(path[i - 1], path[i]) + 8) & 7; if (t > 1 && t < 7) return { path, at: i, n: path[i] }; } return { path, at: -1, n }; } for (let d = 0; d < 8; d++) { const m = this.next(n, d); if (m && !seen.has(m)) { seen.set(m, n); q.push(m); } } }
    return null;
  }
  // The curve that would let a train round such a bend, leaving the line a little before it and
  // coming back a little after.
  round({ path, at }, perk) {
    if (at < 0) return null; const S = [], G = []; for (let i = at - 1, k = 0; i > 0 && k < 7; i--, k++) { const n = path[i]; if (n.st && !n.end) break; S.push({ x: n.x, y: n.y, z: n.z, d: this.way(path[i - 1], n), c: k * .35 }); if (n.st) break; }
    for (let i = at + 1, k = 0; i < path.length - 1 && k < 7; i++, k++) { const n = path[i], h = this.way(n, path[i + 1]); if (n.st && !n.end) break; for (let t = -1; t <= 1; t++) G.push({ x: n.x, y: n.y, z: n.z, d: (h + t + 8) & 7, c: k * .35 + (t ? .1 : 0) }); if (n.st) break; }
    if (!S.length || !G.length) return null; const f = this.find(S, G, { ...perk, reach: 30000 }); return f && f.nodes.length < 20 ? f.nodes : null;
  }
  // What laying these tiles costs: thousands, with what is already there free.
  price(nodes, { bridge = 1, tunnel = 1, track = 1, wide = 1 } = {}) {
    let sum = 0, fresh = 0, b = 0, t = 0, more = 0;
    for (let i = 1; i < nodes.length; i++) {
      const [x, y, z] = nodes[i], [u, v, w] = nodes[i - 1], d = DX.findIndex((_, q) => u + DX[q] === x && v + DY[q] === y), a = this.nodes.get(key(u, v, w)), n = this.nodes.get(key(x, y, z)); const had = a && n && a.out[d]; if (had && (a.two[d] || !wide || a.st && a.st === n.st)) continue;
      const len = LEN[d], G = this.g[y * N + x], up = z - G, k = kindAt(z, G); let c = len * track; fresh += len; if (had) more += len; if (k === 't') { t += len; c += len * 2.9 * tunnel; } else if (k === 'b') { b += len; c += len * (1.9 + .12 * up) * bridge; } else c += max(0, abs(up) - .5) * .5; sum += c * (had ? WIDEN : wide ? 1 : SINGLE);
    }
    return { cost: sum, fresh, more, bridge: b, tunnel: t };
  }
}
const find = {};
export class Heap {
  constructor(n = 1 << 20) { this.k = new Float32Array(n); this.v = new Int32Array(n); this.size = 0; } clear() { this.size = 0; } top() { return this.k[0]; }
  push(k, v) { if (this.size >= this.k.length) return; let i = this.size++; const { k: K, v: V } = this; while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop() { const { k: K, v: V } = this, out = V[0], k = K[--this.size], v = V[this.size], n = this.size; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; return out; }
}

// A way along the rails for a train: each tile is a piece that runs from the edge it comes in by
// to the edge it goes out by, bending if those do not face each other.
export class Way {
  constructor(nodes) { // [[x, y, z]…]
    const n = nodes.length; this.n = n; this.p = nodes; this.in = new Uint8Array(n); this.out = new Uint8Array(n); this.k = nodes.map((q) => key(...q)); this.len = new Float32Array(n); this.cum = new Float32Array(n + 1);
    for (let i = 1; i < n; i++) { const d = DX.findIndex((_, q) => nodes[i - 1][0] + DX[q] === nodes[i][0] && nodes[i - 1][1] + DY[q] === nodes[i][1]); this.in[i] = d; this.out[i - 1] = d; }
    this.in[0] = this.out[0]; this.out[n - 1] = this.in[n - 1];
    for (let i = 0; i < n; i++) { this.len[i] = (LEN[this.in[i]] + LEN[this.out[i]]) / 2 * (this.in[i] === this.out[i] ? 1 : .955); this.cum[i + 1] = this.cum[i] + this.len[i]; }
    this.L = this.cum[n];
  }
  seg(s, i = 0) { while (i < this.n - 1 && s >= this.cum[i + 1]) i++; while (i > 0 && s < this.cum[i]) i--; return i; }
  turn(i) { return this.in[i] !== this.out[i]; }
  // Where the line is at s, in tiles and levels, with its heading; `o` is filled in.
  pos(s, i, o) {
    if (s < 0 || s > this.L) { const e = s < 0 ? 0 : this.L; this.pos(e, i, o); o.x += o.dx * (s - e); o.y += o.dy * (s - e); return o; }
    i = this.seg(s, i); const t = clamp((s - this.cum[i]) / this.len[i], 0, 1), [x, y, z] = this.p[i], a = this.in[i], b = this.out[i], ax = x - DX[a] / 2, ay = y - DY[a] / 2, bx = x + DX[b] / 2, by = y + DY[b] / 2, u = 1 - t, az = (z + (i ? this.p[i - 1][2] : z)) / 2, bz = (z + (i < this.n - 1 ? this.p[i + 1][2] : z)) / 2;
    o.i = i; o.x = u * u * ax + 2 * u * t * x + t * t * bx; o.y = u * u * ay + 2 * u * t * y + t * t * by; o.z = u * u * az + 2 * u * t * z + t * t * bz;
    const dx = u * (x - ax) + t * (bx - x), dy = u * (y - ay) + t * (by - y), dz = u * (z - az) + t * (bz - z), l = Math.hypot(dx, dy); o.dx = dx / l; o.dy = dy / l; o.dz = dz * LEVEL / l; return o;
  }
  height(s, i) { i = this.seg(s, i); const t = clamp((s - this.cum[i]) / this.len[i], 0, 1), z = this.p[i][2], a = (z + (i ? this.p[i - 1][2] : z)) / 2, b = (z + (i < this.n - 1 ? this.p[i + 1][2] : z)) / 2, u = 1 - t; return u * u * a + 2 * u * t * z + t * t * b; }
}
// A line as it is saved: the first tile, then a letter for each step (way and climb).
export const pack = (nodes) => { let s = `${nodes[0].join()};`; for (let i = 1; i < nodes.length; i++) { const d = DX.findIndex((_, q) => nodes[i - 1][0] + DX[q] === nodes[i][0] && nodes[i - 1][1] + DY[q] === nodes[i][1]); s += String.fromCharCode(97 + d * 3 + nodes[i][2] - nodes[i - 1][2] + 1); } return s; };
export const unpack = (s) => { const [a, b] = s.split(';'), out = [a.split(',').map(Number)]; for (const ch of b) { const c = ch.charCodeAt(0) - 97, [x, y, z] = out[out.length - 1], d = (c / 3) | 0; out.push([x + DX[d], y + DY[d], z + (c % 3) - 1]); } return out; };
