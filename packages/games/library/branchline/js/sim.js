// The railway as a business. No page needed: the bot and the tests play it from Node. The player
// lays the track, builds the stations and says which of them trains run between; the lines see to
// their own trains.
import { N, CARGO, ENGINES, PERKS, WAGON, WAS, REGIONS, openRegion } from './data.js';
import { Land, LEVEL, clamp, hash } from './land.js';
import { regrow, roomy } from './grow.js';
import { Roads } from './roads.js';
import { Rail, Way, DX, DY, LEN, key, opp, kindAt, pack, unpack } from './rail.js';

export const STEP = 1 / 20, YEAR = 150, MONTH = YEAR / 12;
export const CAR = .42, LOCO = .72, LIMIT = 300000;
// What a station can be. h: tiles each way from its middle. store: what will wait there for a train.
export const SIZES = [
  { name: 'Small', h: 1, plats: 1, wagons: 3, store: 200, price: 3000, keep: 600 },
  { name: 'Medium', h: 2, plats: 2, wagons: 5, store: 600, price: 8000, keep: 1200 },
  { name: 'Large', h: 2, plats: 4, wagons: 5, store: 1500, price: 48000, keep: 3600 },
];
const STATION = SIZES[1].price, BLOCK = 3;
const { floor, min, max, sqrt, round, hypot } = Math, MAIN = .17;
// Whether two ways through a tile get in each other's way. Each arm of a tile has a lane in and a
// lane out; two ways cross if their ends alternate around the tile's edge.
const CROSS = new Uint8Array(4096); for (let i = 0; i < 4096; i++) { const a = i >> 9, b = (i >> 6) & 7, c = (i >> 3) & 7, d = i & 7, turn = (q) => (q - (opp(a) * 4 + 1) + 64) % 32, out = turn(b * 4 - 1); CROSS[i] = a === c || b === d || (turn(opp(c) * 4 + 1) < out) !== (turn(d * 4 - 1) < out) ? 1 : 0; }

const leg = (nodes) => ({ nodes, ways: [new Way(nodes), new Way([...nodes].reverse())] });
// Whether a way still runs from the middle of one station to the middle of another.
const spans = (p, a, b) => (!a || (p[1][0] === a.x && p[1][1] === a.y)) && p[p.length - 2][0] === b.x && p[p.length - 2][1] === b.y;
export const LOAN = .05; // what the bank asks for in a year
export class Sim {
  constructor(region, { seed = 1, land } = {}) {
    this.region = region; this.land = land || new Land(region); this.rail = new Rail(this.land); this.seed = seed; this.rolls = 0;
    this.t = 0; this.cash = region.cash; this.loan = 100000; this.most = 300000; this.perks = {}; this.offer = null; this.nextOffer = 1;
    this.events = []; this.lines = []; this.stations = []; this.occ = new Map(); this.sig = new Map(); this.ids = 1; this.month = 0; this.auto = true; this.wide = 1; this.hop = false;
    this.books = []; this.now = this.page(); this.past = []; this.carried = {}; this.stars = [0, 0, 0]; this.contract = null; this.nextContract = 9; this.red = 0; this.over = false; this.best = region.year; this.track = 0;
    this.places = this.land.places.map((p) => ({ ...p, level: 1, stock: 0, in: 0, moved: 0, made: 0, share: 0, got: {}, homes: [], station: null, stations: [] })); this.log = [];
    for (const p of this.places) if (p.kind !== 'town') for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) this.rail.block[(p.y + y) * N + p.x + x] = 1; this.roads = new Roads(this); this.towns4();
    this.seen = {}; for (const e of ENGINES) if (e.from <= region.year) this.seen[e.id] = 1;
  }
  page() { return { inc: 0, run: 0, keep: 0, interest: 0, built: 0, units: {} }; }
  R() { return hash(this.rolls++, this.seed, 901); }
  get year() { return this.region.year + floor(this.t / YEAR); }
  has(p) { return this.perks[p] || 0; }
  say(type, o) { this.events.push({ type, ...o }); }

  // ---- towns
  // Ground kept clear beside a small station, so that it can grow.
  yard(x, y) { return this.stations.some((s) => !s.size && Math.abs(s.o ? y - s.y : x - s.x) < 3 && Math.abs(s.o ? x - s.x : y - s.y) < 2); }
  build4(p) { // buildings follow the people, and the streets follow the buildings
    const { block } = this.rail; for (const [x, y] of p.homes) block[y * N + x] = 0; p.homes = this.roads.settle(p, this.size4(p)); for (const [x, y] of p.homes) block[y * N + x] = 1;
    const far = p.homes.map(([x, y]) => hypot(x - p.x, y - p.y)).sort((a, b) => a - b).slice(0, max(4, p.homes.length * .85 | 0)); p.r = 1 + max(0, ...far);
  }
  size4(p) { return round(4 + sqrt(p.pop)); }
  towns4() { this.roads.build(); for (const p of this.places) if (p.kind === 'town') this.build4(p); this.roads.merge(); }

  // ---- what may go where
  // Cargo that would travel from a to b.
  cargo(a, b) { const out = []; if (a === b) return out; if (a.kind === 'town' && b.kind === 'town') out.push('people'); if (a.makes && b.takes?.includes(a.makes)) out.push(a.makes); return out; }
  trades(a, b) { return [...this.cargo(a, b).map((c) => ({ c, from: a, to: b })), ...this.cargo(b, a).map((c) => ({ c, from: b, to: a }))]; }
  between(a, b) { return this.lines.find((l) => l.stops.some((s) => s.p === a) && l.stops.some((s) => s.p === b)); }
  output(p) { return p.kind === 'town' ? p.pop * .105 * (1 + .25 * this.has('posters')) : p.out ? p.out * p.level : 0; } // a month
  supply(p) { return p.out || p.kind === 'town' ? this.output(p) : max(p.in, 40) * (p.each || 0); }

  // ---- planning
  costs(wide = this.wide) { return { wide, bridge: .5 ** this.has('bridge'), tunnel: .5 ** this.has('tunnel'), track: .7 ** this.has('track') }; }
  // Good spots for a station beside a place, the best one on each side and way round.
  // Only the bot asks; a player puts a station where they like.
  sites(p, to) {
    if (p.station) return [p.station.site]; const { g } = this.land, { block, at } = this.rail, best = new Map(), R = p.kind === 'town' ? min(8, p.r + 3) : 5, town = p.kind === 'town';
    for (let y = floor(-R); y <= R; y++) for (let x = floor(-R); x <= R; x++) for (let o = 0; o < 2; o++) {
      const cx = p.x + x, cy = p.y + y; let s = 0, low = 99, high = -9, bad = false;
      for (let u = -2; u <= 2 && !bad; u++) for (let v = -1; v <= 1; v++) { const X = cx + (o ? v : u), Y = cy + (o ? u : v), c = Y * N + X; if (X < 4 || Y < 4 || X > N - 5 || Y > N - 5 || block[c] || at.has(c) || g[c] < .3) { bad = true; break; } s += g[c]; low = min(low, g[c]); high = max(high, g[c]); }
      if (bad) continue; for (const d of [-3, -4]) for (const e of [1, -1]) { const c = (cy + (o ? d * e : 0)) * N + cx + (o ? 0 : d * e); if (block[c]) bad = bad === 2 ? 2 : 1; }
      const z = max(1, round(s / 15)), rough = max(high - z, z - low); if (rough > 1.6) continue;
      const away = town ? max(0, hypot(x, y) - p.r * .7) : hypot(x, y) - 2.5, face = hypot(cx - to.x, cy - to.y), c = rough * 1.4 + away * 1.1 + face * .12 + (bad ? 2 : 0), k = o * 4 + (x > 0 ? 1 : 0) + (y > 0 ? 2 : 0);
      if (!best.has(k) || best.get(k).c > c) best.set(k, { x: cx, y: cy, o, z, c, p });
    }
    return [...best.values()];
  }
  ends(site, inward) { // the two throats, and the way track leaves (or enters) each
    const d = site.o ? 2 : 0, h = site.h || 2; return [d, d + 4].map((f) => ({ x: site.x + DX[f] * h, y: site.y + DY[f] * h, z: site.z, d: inward ? opp(f) : f, c: site.c || 0, site }));
  }
  plan(a, b, { fast = false, via = null } = {}) {
    const trades = this.trades(a, b); if (!trades.length) return { a, b, ok: false, why: 'trade', trades }; if (this.between(a, b)) return { a, b, ok: false, why: 'linked', trades, line: this.between(a, b) };
    let A = this.sites(a, b), B = this.sites(b, a); const perk = this.costs();
    for (let tries = 0; tries < 4; tries++) {
      if (!A.length || !B.length) return { a, b, ok: false, why: 'room', trades, at: A.length ? b : a };
      const S = A.flatMap((s) => this.ends(s, false)), G = B.flatMap((s) => this.ends(s, true)); let f;
      if (via) { const v = this.rail.find(S, this.vias(via), { fast, ...perk }); if (v) { const [x, y, z] = v.nodes[v.nodes.length - 1], rest = this.rail.find([{ x, y, z, d: v.end & 7, c: 0 }], G, { fast, ...perk }); if (rest) { const all = [...v.nodes, ...rest.nodes.slice(1)], at = new Set(all.map((q) => q[1] * N + q[0])); if (at.size === all.length) f = { nodes: all, start: v.start, end: rest.end }; } } }
      f ||= this.rail.find(S, G, { fast, ...perk }); if (!f) return { a, b, ok: false, why: 'way', trades };
      const hit = (L, s) => L.find((q) => ((key(q.x, q.y, q.z) << 3) | q.d) === s).site, sa = hit(S, f.start), sb = hit(G, f.end), dA = f.start & 7, dB = f.end & 7;
      const bad = [sa, sb].find((s) => !s.p?.station && f.nodes.slice(1, -1).some(([x, y]) => Math.abs(x - s.x) <= (s.o ? 1 : 2) && Math.abs(y - s.y) <= (s.o ? 2 : 1))); if (bad) { A = A.filter((s) => s !== bad); B = B.filter((s) => s !== bad); continue; }
      const nodes = []; for (let i = -1; i < (sa.h || 2); i++) nodes.push([sa.x + DX[dA] * i, sa.y + DY[dA] * i, sa.z]); nodes.push(...f.nodes); for (let i = 1 - (sb.h || 2); i <= 1; i++) nodes.push([sb.x + DX[dB] * i, sb.y + DY[dB] * i, sb.z]);
      const bill = this.rail.price(f.nodes, perk), fresh = (a.station ? 0 : 1) + (b.station ? 0 : 1), way = new Way(nodes), engine = this.engineFor(trades), rails = round(bill.cost * 10) * 100, cost = rails + fresh * STATION + this.trainPrice(engine);
      return { a, b, ok: true, fast, via, trades, nodes, sa, sb, way, bill, rails, engine, fresh, cost, est: this.estimate(way, trades, engine) };
    }
    return { a, b, ok: false, why: 'way', trades };
  }
  vias([x, y]) { const g = this.land.g[y * N + x], out = []; if (this.rail.block[y * N + x]) return [{ x, y, z: 99, d: 0, c: 0 }]; for (let z = max(1, round(g) - 4); z <= min(15, round(g) + 4); z++) for (let d = 0; d < 8; d++) out.push({ x, y, z, d, c: 0 }); return out; }

  // ---- trains for a line
  cls(trades) { return trades.some((t) => CARGO[t.c].quick) ? 'fast' : 'strong'; }
  engineFor(trades, year = this.year) { const c = this.cls(trades); let e = ENGINES[0]; for (const q of ENGINES) if (q.from <= year && (q.cls === c || q.cls === 'both')) e = q; return e; }
  trainPrice(e) { return round((e.price + e.n * 2000) * (this.has('works') ? .67 : 1) / 100) * 100; }
  wagons(l, e) { return min(e.n, ...(l.stops || [l.A, l.B]).map((s) => SIZES[s.size].wagons)); }
  store(p) { return p.stations.reduce((n, s) => n + SIZES[s.size].store, 0); }
  cap() { return floor(WAGON * (1 + .25 * this.has('wagons'))); }
  worth(c, speed) { const k = CARGO[c]; return k.rate * (k.quick ? 1 + (clamp(.5 + .32 * speed, .5, 1.8) - 1) * k.quick : 1) * (c === 'people' ? 1 + .2 * this.has('fares') : 1 + .12 * this.has('freight')); }
  pay(c, n, from, to, time) { const d = hypot(from.x - to.x, from.y - to.y); return round(n * d * this.worth(c, d / max(1, time))); }
  trip(way, e, full = .8) { let t = e.v / .5; for (let i = 3; i < way.n - 3; i++) t += way.len[i] / this.top(e, way, i, full); return t; }
  top(e, way, i, full) { const up = i ? max(0, (way.p[i][2] - way.p[i - 1][2]) * LEVEL / way.len[i]) : 0, soft = this.has('pace') ? .5 : 1; return e.v * (way.turn(i) ? 1 - .22 * soft : 1) / (1 + up * 5.5 * (.35 + .65 * full) / e.pull * soft); }
  estimate(way, trades, e, trains = 1, wagons = e.n) {
    const go = this.trip(way, e), round2 = go * 2 + 11, trips = YEAR / round2 * trains, d = hypot(way.p[1][0] - way.p[way.n - 2][0], way.p[1][1] - way.p[way.n - 2][1]), cap = this.cap() * wagons; let inc = 0, need = 0;
    for (const { c, from } of trades) { const year = this.supply(from) * 12 / (1 + this.lines.filter((l) => l.trades.some((t) => t.c === c && t.from === from)).length * .7), n = min(year, trips * cap); inc += n * d * this.worth(c, d / go); need = max(need, year / (YEAR / round2 * cap)); }
    const run = trains * e.run * (this.has('firing') ? .75 : 1) + this.rent(way); return { year: round((inc - run) / 100) * 100, go, need: max(1, Math.ceil(need)) };
  }

  // The same for a line that may call at several places. `me` is the line as it is now, if it runs.
  forecast(stops, legs, e, trains = 1, me = null) {
    const go = legs.map((w) => this.trip(w, e)), k = legs.length, round2 = go.reduce((s, t) => s + t, 0) * 2 + 11 + (k - 1) * 6.4, cap = this.cap() * this.wagons({ stops }, e), room = YEAR / round2 * trains * cap, flow = [], load = [new Float32Array(k), new Float32Array(k)]; let inc = 0;
    stops.forEach((s, i) => { for (const c of this.exports(s.p)) { const to = []; stops.forEach((q, j) => { if (this.cargo(s.p, q.p).includes(c)) to.push([j, this.pull(c, q.p)]); }); if (!to.length) continue; const year = this.supply(s.p) * 12 / (1 + this.lines.filter((l) => l !== me && l.trades.some((t) => t.c === c && t.from === s.p)).length * .7), all = to.reduce((n, q) => n + q[1], 0); for (const [j, w] of to) { const n = year * w / all, d = j < i ? 1 : 0; flow.push([c, i, j, n]); for (let g = min(i, j); g < max(i, j); g++) load[d][g] += n; } } });
    for (const [c, i, j, n] of flow) { let fit = 1, time = (Math.abs(i - j) - 1) * 3.2; for (let g = min(i, j); g < max(i, j); g++) { fit = min(fit, room / load[j < i ? 1 : 0][g]); time += go[g]; } const a = stops[i], b = stops[j], d = hypot(a.x - b.x, a.y - b.y); inc += n * fit * d * this.worth(c, d / time); }
    const run = trains * e.run * (this.has('firing') ? .75 : 1) + legs.reduce((s, w) => s + this.rent(w), 0); return { year: round((inc - run) / 100) * 100, go: go.reduce((s, t) => s + t, 0), need: max(1, Math.ceil(max(...load[0], ...load[1]) / (room / trains))) };
  }
  exports(p) { return [...(p.kind === 'town' ? ['people'] : []), ...(p.makes ? [p.makes] : [])]; }
  // How strongly a place draws what is on its way there, when a train calls at several that want it.
  pull(c, p) { return c === 'people' ? p.pop : 1; }

  // ---- building by hand
  // What a finger at x, y takes hold of: a station, rails, or open ground.
  grip(x, y, r = 1.3) {
    let b = null, f = 1e9; for (const s of this.stations) { const u = Math.abs(s.o ? y - s.y : x - s.x), v = Math.abs(s.o ? x - s.x : y - s.y), d = hypot(max(0, u - s.h - .5), max(0, v - (s.size ? 1.2 : .4))); if (d < r * 1.15 && d < f) { f = d; b = { st: s, x: s.x, y: s.y }; } } if (b && f < .6) return b;
    for (const n of this.rail.nodes.values()) { if (n.st || (n.kind === 't' && n.n !== 1)) continue; const d = hypot(n.x - x, n.y - y) - (n.n === 1 ? 1 : 0); if ((d < r && d < f - .2) || (b?.n && b.x === n.x && b.y === n.y && n.z > b.n.z)) { f = d; b = { n, x: n.x, y: n.y }; } } return b; // the upper of two
  }
  // Ways to set out from a grip, or to come in to one.
  from(g, x, y) {
    if (g?.st) return this.ends(g.st.site, false); const out = []; if (g) { for (let a = 0; a < 8; a++) if (g.n.out[a]) out.push({ x: g.x, y: g.y, z: g.n.z, d: opp(a), c: 0 }); return out; }
    const at = this.open([x, y]); if (!at) return out; const z = clamp(round(this.land.g[at[1] * N + at[0]]), 1, 14); for (let d = 0; d < 8; d++) out.push({ x: at[0], y: at[1], z, d, c: 0 }); return out;
  }
  into(g, x, y, level) {
    if (g?.st) return this.ends(g.st.site, true).flatMap((e) => [0, 1, -1].map((t) => ({ ...e, d: (e.d + t + 8) & 7, c: t ? .1 : 0 }))); const out = []; if (g) { for (let a = 0; a < 8; a++) if (g.n.out[a]) for (let t = -1; t <= 1; t++) out.push({ x: g.x, y: g.y, z: g.n.z, d: (a + t + 8) & 7, c: t ? .1 : 0 }); return out; }
    const X = clamp(round(x), 2, N - 3), Y = clamp(round(y), 2, N - 3), h = this.land.g[Y * N + X]; for (let z = h < .15 ? 2 : 1; z < 15; z++) for (let d = 0; d < 8; d++) out.push({ x: X, y: Y, z, d, c: level ? 0 : min(4, Math.abs(z - max(h, 1)) * .4) }); return out;
  }
  open([x, y]) { let b = null, f = 1.9; const X = round(x), Y = round(y); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const a = X + i, c = Y + j, o = c * N + a, d = hypot(a - x, c - y); if (a < 2 || c < 2 || a > N - 3 || c > N - 3 || d >= f || this.rail.block[o] || this.rail.at.has(o) || this.land.g[o] < .3) continue; f = d; b = [a, c]; } return b; }
  // Track along a line drawn with a finger: [[x, y]…]. It keeps close to the line, eases its bends
  // and climbs, and joins whatever the line begins and ends at.
  // `roam` is for a line given by a few far points: the track is then freer to find its own way.
  draft(stroke, { level = false, r = 1.3, roam = false, over = this.hop, dig = false } = {}) {
    const a = stroke[0], b = stroke[stroke.length - 1], ga = this.grip(...a, r), gb = this.grip(...b, r), perk = this.costs(); if (ga && gb && (ga.st ? ga.st === gb.st : ga.n === gb.n)) return { ok: false, why: 'short', ga };
    const up = ga && gb && this.along(ga, gb, stroke); if (up) return { ...up, ok: !!this.wide, why: 'one', ga, gb };
    const S = this.from(ga, ...a), G = this.into(gb, ...b, level); if (!S.length) return { ok: false, why: this.land.g[round(a[1]) * N + round(a[0])] < .3 ? 'water' : 'start', ga }; const line = [ga ? [ga.x, ga.y] : a, ...stroke.slice(1, -1), gb ? [gb.x, gb.y] : b];
    let best = null; for (const [wide, pull] of roam ? [[9, .12], [24, .12]] : over ? [[2.6, 1.5], [5.5, 1.5], [5.5, .4]] : [[2.6, 1.5], [5.5, 1.5]]) { const f = this.rail.find(S, G, { ...perk, level, over, dig, lane: this.rail.lane(line, wide, pull), reach: roam ? 400000 : 90000 }); if (!f) continue; const m = this.rail.meets(f.nodes); if (!best || m.flat < best.meets.flat) best = { ...f, meets: m }; if (!over || !m.flat) break; }
    if (best) { const bill = this.rail.price(best.nodes, perk); return { ok: bill.fresh > 0, why: 'laid', nodes: best.nodes, bill, cost: round(bill.cost * 10) * 100, ga, gb, ...best.meets, way: best.nodes.length > 1 ? new Way(best.nodes) : null }; }
    const h = this.rail.block[round(b[1]) * N + round(b[0])]; return { ok: false, why: h === 1 ? 'houses' : 'way', ga };
  }
  // The same by tunnel: the quickest for its money of the ways through the hills, or null where there is none worth digging.
  bore(stroke, opts = {}) {
    let best = null; for (const dig of [1, 2, 3]) { const f = this.draft(stroke, { ...opts, dig }); if (!f.ok || !f.way || !(f.bill.tunnel >= 2)) continue; f.days = this.days(f.way); const v = f.days + f.cost / 15000; if (!best || v < best.v) best = { ...f, v, dug: true }; } return best;
  }
  days(way) { return this.trip(way, this.engineFor([])) / YEAR * 365; }
  // A line drawn along single track asks for its second track.
  along(ga, gb, stroke) {
    const at = (g) => g.n || this.rail.nodes.get(key(g.st.x, g.st.y, g.st.z)), a = at(ga), b = at(gb); if (!a || !b) return null; const seen = new Map(), q = []; for (let d = 0; d < 8; d++) if (a.out[d]) { q.push([a, d, 0]); seen.set(a.k * 8 + d, null); } let end = null;
    for (const [n, d, c] of q) { if (n === b && c) { end = n.k * 8 + d; break; } if (c > 90) break; for (const t of c ? [0, 1, 7] : [0]) { const e = (d + t) & 7, m = this.rail.next(n, e); if (!m || seen.has(m.k * 8 + e)) continue; seen.set(m.k * 8 + e, n.k * 8 + d); q.push([m, e, c + 1]); } }
    if (end === null) return null; const P = []; for (let s = end; s !== null; s = seen.get(s)) { const n = this.rail.nodes.get(s >> 3); P.push([n.x, n.y, n.z]); } P.reverse();
    return stroke.every(([x, y]) => P.some((p) => hypot(p[0] - x, p[1] - y) < 2)) ? this.widening(P) : null;
  }
  // The same track laid single or double instead.
  cast(f, wide = this.wide) { const bill = this.rail.price(f.nodes, this.costs(wide)); return { ...f, bill, ok: bill.fresh > 0, cost: round(bill.cost * 10) * 100 }; }
  // The track that would close a short gap: from an open end of track or of a station to the
  // nearest thing it could join. `any` lets it run into the side of a line as well.
  gap(s, far, any = false) {
    const G = []; for (const n of this.rail.nodes.values()) { if (max(Math.abs(n.x - s.x), Math.abs(n.y - s.y)) > far || (n.x === s.x && n.y === s.y) || (n.st && n.st === s.st)) continue; if (n.st) { if (n.end && n.n < 2) for (const t of [0, 1, -1]) G.push({ x: n.x, y: n.y, z: n.z, d: (opp(n.face) + t + 8) & 7, c: t ? .1 : 0 }); } else if (n.n === 1 || (any && n.kind === 'g')) for (let a = 0; a < 8; a++) if (n.out[a]) for (let t = -1; t <= 1; t++) G.push({ x: n.x, y: n.y, z: n.z, d: (a + t + 8) & 7, c: (t ? .1 : 0) + (n.n > 1 ? 1 : 0) }); }
    if (!G.length) return null; const o = this.rail.nodes.get(key(s.x, s.y, s.z)), i = o && !o.st ? o.out.indexOf(1) : -1, wide = i < 0 ? this.wide : o.two[i], perk = this.costs(wide), f = this.rail.find([s], G, { ...perk, reach: 6000 }); if (!f || f.nodes.length > far + 2.5) return null; const bill = this.rail.price(f.nodes, perk); return bill.fresh > 0 ? { nodes: f.nodes, bill, wide, way: new Way(f.nodes), cost: round(bill.cost * 10) * 100 } : null;
  }
  loose(st) { return this.ends(st.site, false).map((e) => ({ ...e, c: 0, st })).filter((e) => this.rail.nodes.get(key(e.x, e.y, e.z)).n < 2); }
  tail(n) { return { x: n.x, y: n.y, z: n.z, d: opp(n.out.indexOf(1)), c: 0 }; }
  // Close the gaps round a new station, or at the ends of new track. Returns what was laid.
  hook(S, far, any = false) {
    const done = []; let cost = 0; const put = (f) => { if (!f || f.cost > this.cash || f.cost > 15000) return false; done.push(...this.join4(f.nodes, f.wide)); this.cash -= f.cost; this.now.built += f.cost; cost += f.cost; return true; };
    for (const s of S) if (this.rail.nodes.get(key(s.x, s.y, s.z)).n < 2) put(this.gap(s, far)); if (any && !done.length && S.length > 1) put(S.map((s) => this.gap(s, far, true)).filter(Boolean).sort((a, b) => a.cost - b.cost)[0]); return { done, cost };
  }
  // Stations that trade and are joined by track no train could follow, because it bends too sharply.
  bends() { const out = [], S = this.stations; for (const a of S) { const ok = this.rail.reach(a); for (const b of S) if (a.id < b.id && !ok.has(b) && this.trades(a.p, b.p).length) { const q = this.rail.bent(a, b); if (q) out.push({ a, b, ...q }); } } return out; }
  curve(q) { const P = q.path, two = (i) => P[i] && P[i + 1] && P[i].two[this.rail.way(P[i], P[i + 1])], wide = two(q.at - 1) && two(q.at) ? 1 : 0, perk = this.costs(wide), nodes = this.rail.round(q, perk); if (!nodes) return null; const bill = this.rail.price(nodes, perk); return bill.fresh > 0 ? { nodes, bill, wide, cost: round(bill.cost * 10) * 100, way: new Way(nodes) } : null; }
  // Lay the curves that are missing. They belong to whatever was built last, and go with it.
  ease() {
    const e = this.log[this.log.length - 1], tried = new Set(), out = []; for (let i = 0; i < 12; i++) { const q = this.bends().find((b) => !tried.has(b.a.id + '.' + b.b.id + '.' + b.n.k)); if (!q) break; tried.add(q.a.id + '.' + q.b.id + '.' + q.n.k); const f = this.curve(q); if (!f || f.cost > this.cash) continue; const done = this.join4(f.nodes, f.wide); this.cash -= f.cost; this.now.built += f.cost; if (e?.done) { e.done.push(...done); e.cost += f.cost; } else this.log.push({ k: 'lay', done, cost: f.cost }); out.push({ ...f, q }); }
    if (out.length) this.changed(); return out;
  }
  // What a station stood here would be joined to, before it is built.
  joins(q, size) { if (!q.ok) return []; const site = { ...q, h: SIZES[size].h }, E = this.ends(site, false).filter((e) => !(this.rail.nodes.get(key(e.x, e.y, e.z))?.out[e.d])), out = E.map((e) => this.gap(e, 4.3)).filter(Boolean); return out.length || q.on ? out : E.map((e) => this.gap(e, 4.3, true)).filter(Boolean).sort((a, b) => a.cost - b.cost).slice(0, 1); }
  // The open end under a finger, joined to whatever is nearest.
  knobs() { const out = []; for (const st of this.stations) for (const e of this.loose(st)) out.push({ s: e, x: e.x + DX[e.d] * .7, y: e.y + DY[e.d] * .7, z: e.z }); for (const n of this.rail.nodes.values()) if (n.n === 1 && !n.st) { const s = this.tail(n); out.push({ s, x: n.x, y: n.y, z: n.z }); } return out; }
  knot(x, y, r = 1.5) { let b = null, f = r; for (const q of this.knobs()) { const d = hypot(q.x - x, q.y - y); if (d < f) { f = d; b = q.s; } } if (!b) return null; const g = this.gap(b, 7.5, !!b.st); return { end: b, ...(g || {}) }; }
  join4(nodes, wide = this.wide) { const done = []; let was = null; for (const q of nodes) { const n = this.rail.add(...q); const k = was && !(n.st && n.st === was.st) ? this.rail.link(was, n, wide) : 0; if (k) done.push([[was.x, was.y, was.z], [n.x, n.y, n.z], k]); was = n; } return done; }
  lay(nodes, cost = 0, snap = true, wide = this.wide) { const done = this.join4(nodes, wide); this.cash -= cost; this.now.built += cost; if (snap) { const j = this.hook([nodes[0], nodes[nodes.length - 1]].map((q) => this.rail.nodes.get(key(...q))).filter((n) => n.n === 1 && !n.st).map((n) => this.tail(n)), 3.2); done.push(...j.done); cost += j.cost; } if (cost) this.log.push({ k: 'lay', done, cost }); this.changed(); return done; }
  // Whether a station could stand here, lying east to west (o 0) or north to south (o 1).
  stand4(x, y, o, size = 1, me = null) {
    const { g } = this.land, { block, at } = this.rail, d = o ? 2 : 0, h = SIZES[size].h, wide = size ? 1 : 0; let s = 0, low = 99, high = -9, on = 0, z = 0, why = null, meet = 0; const no = (w) => { why ||= w; };
    for (let u = -h; u <= h; u++) for (let v = -wide; v <= wide; v++) {
      const X = x + (o ? v : u), Y = y + (o ? u : v), c = Y * N + X; if (X < 4 || Y < 4 || X > N - 5 || Y > N - 5) { no('edge'); continue; } s += g[c]; low = min(low, g[c]); high = max(high, g[c]); const rails = at.get(c), mine = me && rails?.[0].st === me;
      if (block[c]) no(block[c] === 2 ? 'station' : 'houses'); else if (g[c] < .3) no('water');
      if (rails) { const n = rails[0]; if (n.st && !mine) no('station'); else if (v || rails.length > 1 || n.kind !== 'g' || (on && n.z !== z)) no('track'); else { for (let a = 0; a < 8; a++) if (n.out[a]) { const t = (a - d + 8) & 7, end = u === h ? 0 : u === -h ? 4 : -1; if (t === 0 || t === 4) { const q = this.rail.next(n, a); if (q.z !== n.z && !((end === 0 && t === 0) || (end === 4 && t === 4))) no('slope'); } else if (!(end === 0 && (t === 1 || t === 7)) && !(end === 4 && (t === 3 || t === 5))) no('track'); } on++; z = n.z; } }
    }
    if (!on) z = max(1, round(s / ((2 * h + 1) * (wide * 2 + 1))));
    // Track that stops just ahead of a platform: meet it, at its height.
    if (!me) for (const e of [1, -1]) { const f = e > 0 ? d : d + 4; let m = 0; for (let u = h + 1; u < h + 4; u++) for (const v of [0, -1, 1]) for (const n of at.get((y + (o ? u * e : v)) * N + x + (o ? v : u * e)) || []) { const t = n.n === 1 && !n.st ? (n.out.indexOf(1) - f + 8) & 7 : 4, q = 1 - (u - h - 1) * .25 - (v ? .25 : 0); if (t > 1 && t < 7 || q <= m || (v && u === h + 1)) continue; m = q; if (!on && !meet) z = clamp(z, n.z - (u - h), n.z + (u - h)); } meet += m; }
    const rough = max(high - z, z - low); if (rough > 2.7) no('slope'); let p = me?.p || null, f = 1e9; if (!p) for (const q of this.places) { const e = hypot(q.x - x, q.y - y), r = q.kind === 'town' ? q.r + 4 : 5.5; if (e < r && e - r < f) { f = e - r; p = q; } } if (!p && why !== 'edge') why = 'far';
    return { ok: !why, why, x, y, o, z, p, rough, on, meet, size };
  }
  // The best spot close to a finger. Given no way round, it lines up with track that is there.
  spot(x, y, o = null, reach = 2.3, size = 1) {
    let b = null, f = 1e9; const X = round(x), Y = round(y), R = Math.ceil(reach); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) for (const k of o === null ? [0, 1] : [o]) { const e = hypot(X + i - x, Y + j - y); if (e > reach) continue; const q = this.stand4(X + i, Y + j, k, size), c = e + (q.ok ? 0 : 50 + (q.why === 'far' ? 5 : 0)) + q.rough * .3 - min(2, q.on) * .5 - q.meet + (size || !q.ok || this.stand4(X + i, Y + j, k).ok ? 0 : .8); if (c < f) { f = c; b = q; } } return b?.ok ? b : this.stand4(X, Y, o ?? b?.o ?? 0, size);
  }
  stationPrice(size) { return SIZES[size].price; }
  place(q, size = q.size ?? 1) { const c = this.stationPrice(size); if (!q.ok || this.cash < c || this.stations.some((t) => t.x === q.x && t.y === q.y)) return null; this.cash -= c; this.now.built += c; const st = this.setStation(q.p, { ...q, size }), j = this.hook(this.loose(st), 4.3, !q.on); st.joined = j.cost; this.log.push({ k: 'station', st, cost: c + j.cost, done: j.done }); this.changed(); this.say('placed', { st }); return st; }
  // Take up the rails through these tiles. Station tracks stay with their station.
  // The whole piece of track a tile belongs to: as far as the next junction, station or open end.
  stretch(n) {
    const out = new Set([n]); if (n.n > 2) return [n];
    for (let a = 0; a < 8; a++) { let q = n.out[a] && this.rail.next(n, a), d = a; while (q && !q.st && q.n < 3 && !out.has(q)) { out.add(q); const back = opp(d); d = q.out.findIndex((v, i) => v && i !== back); q = d < 0 ? null : this.rail.next(q, d); } } return [...out];
  }
  // Track that no line runs over.
  idle() { const on = new Set(); for (const l of this.lines) { for (const w of l.ways) for (const k of w.k) on.add(k); for (const t of l.trains) if (t.w) for (const k of t.w.k) on.add(k); } return [...this.rail.nodes.values()].filter((n) => !n.st && !on.has(n.k)); }
  refund(list) { const on = new Set(list); let c = 0; for (const n of on) for (let d = 0; d < 8; d++) { const q = this.rail.next(n, d); if (q) c += (on.has(q) ? .5 : 1) * (n.two[d] ? 300 : 150); } return c; }
  lift(list) {
    const done = [], on = new Set(list); let back = 0; for (const n of on) for (let d = 0; d < 8; d++) { const q = this.rail.next(n, d); if (!q || (n.st && q.st === n.st)) continue; done.push([[n.x, n.y, n.z], [q.x, q.y, q.z], n.two[d]]); back += n.two[d] ? 300 : 150; this.rail.cut(n, q); for (const m of [n, q]) if (!m.n && !m.st) this.rail.drop(m); }
    if (!done.length) return 0; this.cash += back; this.log.push({ k: 'lift', done, back }); this.changed(); return back;
  }
  raze(st) { // a station, and the lines that call at it
    const L = this.lines.filter((l) => l.stops.includes(st)); for (const l of L) if (!this.skip(l, st)) this.close(l); const back = round(SIZES[st.size].price / 300) * 100, had = this.unset(st); this.cash += back; if (L.length) this.log.length = 0; else this.log.push({ k: 'raze', st, had, back }); this.changed(); return back;
  }
  undo() { // the last thing built or taken away, as if it had never been
    const e = this.log.pop(); if (!e) return null; const at = (q) => this.rail.add(...q), rip = (L) => { for (const [a, b, k] of [...L].reverse()) { const n = this.rail.nodes.get(key(...a)), m = this.rail.nodes.get(key(...b)); if (n && m && k === 2) this.rail.narrow(n, m); else if (n && m && this.rail.cut(n, m)) for (const q of [n, m]) if (!q.n && !q.st) this.rail.drop(q); } };
    if (e.k === 'lay') { rip(e.done); this.cash += e.cost; this.now.built -= e.cost; }
    if (e.k === 'lift') { for (const [a, b, w] of e.done) this.rail.link(at(a), at(b), w); this.cash -= e.back; }
    if (e.k === 'station') { rip(e.done); this.unset(e.st); this.cash += e.cost; this.now.built -= e.cost; }
    if (e.k === 'raze') { for (const [a, b] of e.had) this.rail.link(at(a), at(b)); this.setStation(e.st.p, e.st); this.cash -= e.back; }
    if (e.k === 'grow') { this.restore(e.was); this.cash += e.cost; this.now.built -= e.cost; }
    if (e.k === 'open' && this.lines.includes(e.line)) { const c = this.cash; this.close(e.line); this.cash = c + e.cost; this.now.built -= e.cost; }
    this.changed(); return e;
  }
  // The rails are not what they were: lines find their way again, and trains whose track has gone
  // go back to the shed.
  changed() {
    for (const l of this.lines) {
      const R = l.legs.map((_, i) => this.rail.reach(l.stops[i]).get(l.stops[i + 1])); if (R.some((r) => !r)) { if (!l.cut) { l.cut = true; this.say('cut', { line: l }); } for (const t of l.trains) this.shed(t); continue; }
      if (l.cut) { l.cut = false; this.say('mended', { line: l }); } this.route(l, l.legs.map((g, i) => (spans(g.nodes, l.stops[i], l.stops[i + 1]) && this.sound(g.nodes) && R[i].cost >= this.rail.toll(g.nodes) * .97 ? g : leg(R[i].nodes))));
      for (const t of l.trains) if (t.state === 'stop') { t.w = this.way4(t); t.i = t.j = 0; } else if (t.state === 'run' && !(spans(t.w.p, null, t.to) && this.sound(t.w.p.slice(t.lo))) && !this.reroute(t)) this.shed(t);
    }
    this.tally(); this.signals(); this.towns4();
  }
  sound(nodes) { let was = null; for (const q of nodes) { const n = this.rail.nodes.get(key(...q)); if (!n || (was && !was.out[this.rail.way(was, n)])) return false; was = n; } return true; }
  tally() {
    let n = 0; for (const q of this.rail.nodes.values()) { if (!q.st) n++; q.use.fill(0); } this.track = n; for (const l of this.lines) if (!l.cut) for (const g of l.legs) { let was = null; for (const q of g.nodes) { const m = this.rail.nodes.get(key(...q)); if (was) { const d = this.rail.way(was, m); was.use[d]++; m.use[opp(d)]++; } was = m; } }
  }
  // ---- lines
  joined(A, B) { return this.lines.find((l) => l.stops.includes(A) && l.stops.includes(B)); }
  // A line is a list of stations and the track between each and the next. Everything else that is
  // asked of it follows from those.
  route(l, legs, stops = l.stops) {
    l.stops = stops; l.legs = legs; l.A = stops[0]; l.B = stops[stops.length - 1]; l.a = l.A.p; l.b = l.B.p; l.ways = legs.flatMap((g) => g.ways); l.path = legs.map((g) => g.ways[0]);
    l.trades = []; stops.forEach((s, i) => { for (const q of stops.slice(i + 1)) l.trades.push(...this.trades(s.p, q.p)); }); return l;
  }
  way4(t) { const i = t.line.stops.indexOf(t.from); return t.line.legs[t.dir ? i - 1 : i].ways[t.dir]; }
  // Where a train standing at a station goes next: on along the line, or back from its end.
  onward(t, st) { const S = t.line.stops, i = S.indexOf(st); if (i === 0) t.dir = 0; else if (i === S.length - 1) t.dir = 1; t.from = st; t.to = S[i + (t.dir ? -1 : 1)]; return i; }
  // A running train finds another way to where it is going, from the last tile it has leave to enter.
  reroute(t) {
    const w = t.w, h = t.hi; if (h >= w.n - 3 || !this.sound(w.p.slice(t.lo, h + 1))) return false; const n = this.rail.nodes.get(w.k[h]), r = n && this.rail.reach(null, { n, d: w.in[h] }, t.to).get(t.to); if (!r) return false; t.w = new Way([...w.p.slice(0, h), ...r.nodes]); return true;
  }
  // Stations a line could also call at, best first: where in the line each fits, and what it would
  // bring in. `pass` is for one the trains go through already.
  extras(l, only = null) {
    if (l.cut) return []; const e = this.engineFor(l.trades), n = max(1, l.trains.length), was = this.forecast(l.stops, l.path, e, n, l).year, short = this.wagons(l, e), out = [];
    for (const S of only ? [only] : this.stations) {
      if (l.stops.some((q) => q.p === S.p) || !l.stops.some((q) => this.trades(q.p, S.p).length)) continue; const near = this.rail.reach(S); let best = null;
      for (let i = 0; i <= l.stops.length; i++) { const p = l.stops[i - 1], q = l.stops[i], a = p && near.get(p), b = q && near.get(q); if ((p && !a) || (q && !b)) continue; const stops = [...l.stops], legs = l.legs.slice(); stops.splice(i, 0, S); legs.splice(max(0, i - 1), p && q ? 1 : 0, ...[a && leg([...a.nodes].reverse()), b && leg(b.nodes)].filter(Boolean)); const f = this.forecast(stops, legs.map((g) => g.ways[0]), this.engineFor(this.route({}, legs, stops).trades), n, l); if (!best || f.year > best.est.year) best = { st: S, i, stops, legs, est: f, end: !p || !q }; }
      if (best) out.push({ ...best, line: l, gain: best.est.year - was, pass: l.path.some((w) => w.k.some((k) => this.rail.nodes.get(k)?.st === S)), cars: this.wagons({ stops: best.stops }, e) - short });
    } return out.sort((p, q) => q.gain - p.gain);
  }
  call(x) { const l = x.line; if (!this.lines.includes(l) || l.stops.includes(x.st)) return false; this.route(l, x.legs, x.stops); this.amend(l); return true; }
  // A line no longer calls at a station. Says no if that would leave it with nowhere to go.
  skip(l, st) {
    const i = l.stops.indexOf(st); if (i < 0 || l.stops.length < 3) return false; const stops = l.stops.filter((s) => s !== st), legs = l.legs.slice(), ends = i === 0 || i === l.stops.length - 1, r = ends ? null : this.rail.reach(stops[i - 1]).get(stops[i]);
    if (ends) legs.splice(i ? i - 1 : 0, 1); else legs.splice(i - 1, 2, r ? leg(r.nodes) : l.legs[i - 1]); const was = l.trades; this.route(l, legs, stops); if (!l.trades.length) { const keep = [...stops]; keep.splice(i, 0, st); this.route(l, l.legs, keep); l.trades = was; return false; }
    for (const t of l.trains) { if (t.from === st && t.state !== 'run') this.shed(t); if (t.to === st && t.state === 'run') { const j = clamp(t.dir ? i - 1 : i, 0, stops.length - 1); t.to = stops[j]; if (!this.reroute(t)) t.to = st; } } this.amend(l); return true;
  }
  amend(l) { this.log.length = 0; for (const t of l.trains) { if (t.state === 'stop' && l.stops.includes(t.from)) { const was = t.w; this.onward(t, t.from); t.w = this.way4(t); if (was !== t.w) t.i = t.j = 0; } for (const b of t.bags) if (!l.stops.includes(b.to)) b.to = t.to; } this.changed(); this.checkLinks(); }
  // Where trains could run from a station: every one it could trade with, joined by track or not.
  choices(A) { const near = this.rail.reach(A), out = []; for (const B of this.stations) { if (B === A || this.joined(A, B)) continue; const trades = this.trades(A.p, B.p); if (!trades.length) continue; const r = near.get(B); out.push(r ? this.offerOf(A, B, r, trades) : { A, B, trades, ok: false }); } return out.sort((p, q) => q.ok - p.ok || (q.est?.year || 0) - (p.est?.year || 0)); }
  offerOf(A, B, r, trades = this.trades(A.p, B.p)) { const way = new Way(r.nodes), engine = this.engineFor(trades); return { A, B, trades, ok: true, nodes: r.nodes, way, engine, cost: this.trainPrice(engine), est: this.estimate(way, trades, engine, 1, this.wagons({ A, B }, engine)) }; }
  // Pairs that track now joins, want each other, and have no trains yet.
  ready() { const out = []; this.stations.forEach((A, i) => { const near = this.rail.reach(A); for (const B of this.stations.slice(i + 1)) { const r = near.get(B); if (r && !this.between(A.p, B.p) && this.trades(A.p, B.p).length) out.push(this.offerOf(A, B, r)); } }); return out.sort((p, q) => q.est.year - p.est.year); }
  start(A, B, e = null) {
    if (this.joined(A, B)) return null; const r = this.rail.reach(A).get(B), trades = this.trades(A.p, B.p); if (!r || !trades.length) return null; e ||= this.engineFor(trades); const cost = this.trainPrice(e); if (this.cash < cost) return null; this.cash -= cost; this.now.built += cost;
    const line = { id: this.ids++, color: this.hue(), auto: true, trains: [], now: this.page(), last: null, first: this.t, next: 0, load: .5, held: 0, cost }; this.route(line, [leg(r.nodes)], [A, B]);
    this.lines.push(line); this.hire(line, e); this.tally(); this.log.push({ k: 'open', line, cost }); this.say('built', { line }); this.checkLinks(); return line;
  }
  build(plan) { // all of it at once, for the bot
    if (!plan.ok || this.cash < plan.cost) return null; const { a, b } = plan; for (const [p, s] of [[a, plan.sa], [b, plan.sb]]) if (!p.station) { this.setStation(p, s); this.cash -= STATION; this.now.built += STATION; }
    this.lay(plan.nodes, plan.rails, false); const l = this.start(a.station, b.station, plan.engine); this.log.length = 0; return l;
  }
  hue() { const n = this.lines.map((l) => l.color); for (let r = 0; ; r++) for (let i = 0; i < 10; i++) if (n.filter((q) => q === i).length <= r) return i; }
  // The ground a station stands on, taken or given back.
  mark(st, on) {
    const d = st.o ? 2 : 0, h = st.h = SIZES[st.size].h; st.site = { x: st.x, y: st.y, o: st.o, z: st.z, c: 0, p: st.p, h };
    for (let i = -h; i <= h; i++) { const n = this.rail.nodes.get(key(st.x + DX[d] * i, st.y + DY[d] * i, st.z)); n.kind = on ? 'g' : kindAt(n.z, this.land.g[n.y * N + n.x]); n.st = on ? st : null; n.end = on && Math.abs(i) === h; n.face = i < 0 ? d + 4 : d; if (on && i < h) { n.two[d] = st.size ? 1 : 0; this.rail.next(n, d).two[d + 4] = n.two[d]; } }
    for (let i = -2; i <= 2; i++) for (const v of [-1, 1]) { const c = (st.y + (st.o ? i : v)) * N + st.x + (st.o ? v : i); if (st.size) this.rail.block[c] = on ? 2 : 0; else this.rail.keep[c] += on ? 1 : -1; }
  }
  setStation(p, s) {
    const st = s.plat ? s : { p, id: s.id || this.ids++ }; Object.assign(st, { x: s.x, y: s.y, o: s.o, z: s.z, size: s.size ?? 1, wait: 0, jam: 0 }); st.plat = Array(SIZES[st.size].plats).fill(null); st.h = SIZES[st.size].h;
    this.stand5(st);
    const side = hypot(s.x - p.x, s.y - p.y) < 2 ? 'Central' : Math.abs(s.x - p.x) > Math.abs(s.y - p.y) ? (s.x > p.x ? 'East' : 'West') : s.y > p.y ? 'South' : 'North', names = p.stations.map((q) => q.name); let name = names.length ? `${p.name} ${side}` : p.name; for (let i = 2; names.includes(name); i++) name = `${p.name} ${side} ${i}`; st.name = s.name || name;
    p.stations.push(st); p.station = p.stations[0]; this.stations.push(st); return st;
  }
  // A station goes, and leaves plain track behind it if track runs on from both its ends.
  unset(st) {
    const d = st.o ? 2 : 0, ns = []; for (let i = -st.h; i <= st.h; i++) ns.push(this.rail.nodes.get(key(st.x + DX[d] * i, st.y + DY[d] * i, st.z))); const on = ns[0].n > 1 && ns[ns.length - 1].n > 1, had = []; for (const t of st.plat) if (t) this.shed(t); this.mark(st, false); const wide = [ns[0], ns[ns.length - 1]].every((n) => n.out.every((v, i) => !v || n.two[i] || ns.includes(this.rail.next(n, i))));
    for (let i = 1; i < ns.length; i++) { const a = ns[i - 1], b = ns[i]; if (on) { had.push([[a.x, a.y, a.z], [b.x, b.y, b.z]]); if (wide) this.rail.link(a, b); else this.rail.narrow(a, b); } else this.rail.cut(a, b); } for (const n of ns) if (!n.n) this.rail.drop(n);
    const p = st.p; p.stations = p.stations.filter((q) => q !== st); p.station = p.stations[0] || null; if (!p.station) p.stock = 0; this.stations = this.stations.filter((q) => q !== st); return had;
  }
  close(line) { const was = this.cash; for (const t of [...line.trains]) this.scrap(t); this.lines = this.lines.filter((l) => l !== line); this.tally(); this.say('closed', { line }); return this.cash - was; }
  hire(line, e = this.engineFor(line.trades)) {
    const t = { id: this.ids++, line, e, dir: line.trains.length % 2, state: 'due', s: 0, v: 0, hi: 2, lo: 0, wag: [], bags: [], from: null, to: null, plat: -1, w: null, timer: 0, left: 0, stuck: 0, by: null, year: this.year, earned: 0 };
    const n = this.wagons(line, e); for (let i = 0; i < n; i++) t.wag.push({ c: line.trades[0].c, n: 0 }); t.len = LOCO + CAR * n; line.trains.push(t); return t;
  }
  buy(line) { const e = this.engineFor(line.trades), p = this.trainPrice(e); if (this.cash < p || line.trains.length >= this.room(line)) return false; this.cash -= p; this.now.built += p; this.hire(line, e); line.next = this.t + MONTH * 2; return true; }
  // How many trains a line has room for. Two small stations see to two; every size up of a station
  // and every stop between makes room for one more, as long as the line is long enough to spread them.
  room(line, size = (s) => s.size) { const S = line.stops, far = line.path.reduce((n, w) => n + w.L, 0); return max(1, min(this.space(line), floor(far / 8) + 1, max(2, 1 + S.reduce((n, s) => n + size(s), 0)))); }
  // What would let a full line carry more, cheapest first.
  more(line) {
    const n = this.room(line), e = this.engineFor(line.trades), w = this.wagons(line, e), out = []; for (const st of new Set(line.stops)) { const q = this.next(st); if (!q || q.why) continue; const size = (s) => (s === st ? q.size : s.size), room = this.room(line, size), cars = min(e.n, ...line.stops.map((s) => SIZES[size(s)].wagons)); if (room > n || cars > w) out.push({ st, room, cars: cars > w ? cars : 0, cost: q.cost }); }
    return out.sort((p, q) => p.cost - q.cost);
  }
  left(line) { const cap = this.cap() * this.wagons(line, line.trains[0]?.e || this.engineFor(line.trades)); return max(0, ...line.trades.map(({ from }) => from.stock / cap)); } // trainloads left waiting
  worthIt(line, n) { const e = this.engineFor(line.trades), f = (k) => this.forecast(line.stops, line.path, e, k, line).year; return f(n) - f(n - 1); } // what the nth train brings in
  space(line) { let sum = 0, safe = 99; line.path.forEach((w, i) => { const b = this.blocks(w), p = line.stops[i].plat.length, q = line.stops[i + 1].plat.length, one = this.narrow(w); sum += min(floor(w.n / 6.5) + 1, one ? b * 2 + p + q - 3 : b * 2 - 1 + min(p, q)); safe = min(safe, b * 2 + p + q - (one ? 3 : 1)); }); return max(1, min(sum, safe)); } // more would only queue, or stop each other for good
  // The single track on a way, as runs of tiles [from, to].
  narrow(w, all = false) { const out = []; let at = -1, was = null; for (let i = 1; i < w.n - 1; i++) { const n = this.rail.nodes.get(w.k[i]), one = n && was && !(n.st && n.st === was.st) && !n.two[opp(w.in[i])]; if (one) { if (at < 0) at = i - 1; } else if (at >= 0) { out.push([at, i - 1]); at = -1; } was = n; } if (at >= 0) out.push([at, w.n - 2]); return all ? out : out.length > 0; }
  // Where a second track would help a line most: a stretch in the middle of its longest single run,
  // just long enough for one train to wait while another goes by.
  passing(line) {
    const M = 5; let best = null; for (const w of line.path) for (const [a, b] of this.narrow(w, true)) for (let i = a; i + M <= b; i++) { let ok = true, more = 0; for (let j = i; j <= i + M && ok; j++) { const n = this.rail.nodes.get(w.k[j]), q = j > i && j < i + M; if (n.st || (q && this.rail.arms(n) > 2)) ok = false; if (n.kind !== 'g') more += 1.6; } if (!ok) continue; const v = min(i - a, b - i - M) - more; if (!best || v > best.v) best = { v, i, w }; }
    return best && this.widening(best.w.p.slice(best.i, best.i + M + 1));
  }
  // Whether a signal guards single track.
  solo(q) { let { n, d } = q; for (let i = 0; i < 5; i++) { const m = this.rail.next(n, d); if (!m || m.st) return false; if (!n.two[d]) return true; if (this.rail.arms(m) > 2) return false; n = m; if (!n.out[d]) d = [1, 7].map((t) => (d + t) & 7).find((e) => n.out[e]); if (d === undefined) return false; } return false; }
  widening(nodes) { const bill = this.rail.price(nodes, this.costs(1)); return bill.fresh > 0 ? { nodes, bill, cost: round(bill.cost * 10) * 100, way: new Way(nodes) } : null; }
  // All of a line made double, a piece between two stops at a time.
  doubling(l) { const parts = l.path.map((w) => this.widening(w.p)).filter(Boolean); return parts.length ? { ...parts[0], parts, cost: parts.reduce((n, f) => n + f.cost, 0) } : null; }
  widen(f) { if (!f || this.cash < f.cost) return false; if (f.parts?.length > 1) { for (const q of f.parts) { const g = this.widening(q.nodes); if (g) this.lay(g.nodes, g.cost, false, 1); } return true; } this.lay(f.nodes, f.cost, false, 1); return true; }
  rent(w) { let c = 220; for (let i = 1; i < w.n; i++) { const a = this.rail.nodes.get(w.k[i - 1]), d = w.out[i - 1]; c += (a?.out[d] ? a.two[d] : this.wide) ? 110 : 70; } return c; } // a year's upkeep
  clear(t) { if (t.state !== 'due') { for (let i = t.lo; i <= t.hi; i++) this.free(t.w.k[i], t); for (const s of this.stations) for (let i = 0; i < s.plat.length; i++) if (s.plat[i] === t) s.plat[i] = null; } }
  shed(t) { if (t.state === 'due') return; this.clear(t); Object.assign(t, { state: 'due', s: 0, v: 0, lo: 0, hi: 2, plat: -1, plat2: -1, timer: 0, stuck: 0, by: null, ghost: 0, i: 0, j: 0, full: 0, w: null }); for (const q of t.wag) q.n = 0; t.bags = []; t.from = t.to = null; }
  scrap(t) { this.clear(t); t.line.trains = t.line.trains.filter((q) => q !== t); this.cash += round(this.trainPrice(t.e) * .35); t.gone = true; }
  sell(line) { const t = line.trains.find((q) => q.state === 'due') || line.trains.find((q) => q.state === 'stop') || line.trains[line.trains.length - 1]; if (!t || line.trains.length < 2) return false; this.scrap(t); return true; }
  // Newer engines for every train that could have one. They change at the next station.
  dated() { const out = []; for (const l of this.lines) { const e = this.engineFor(l.trades); for (const t of l.trains) if (t.e !== e && t.next !== e) out.push([t, e]); } return out; }
  renewCost(list = this.dated()) { return list.reduce((s, [t, e]) => s + this.trainPrice(e) - round(this.trainPrice(t.e) * .35), 0); }
  renew() { const list = this.dated(), c = this.renewCost(list); if (!list.length || this.cash < c) return false; this.cash -= c; this.now.built += c; for (const [t, e] of list) t.next = e; return true; }
  // The next size up: what it costs, and why it may not be possible.
  next(st) { const k = st.size + 1, S = SIZES[k]; if (!S) return null; const q = this.stand4(st.x, st.y, st.o, 1, st); return { ...S, size: k, cost: S.price - SIZES[st.size].price, why: st.size || q.ok || roomy(this, st) ? null : 'room', moves: !st.size && !q.ok }; }
  enlarge(st) {
    const q = this.next(st); if (!q || q.why || this.cash < q.cost) return false; const was = this.snap(), d = st.o ? 2 : 0, at = (i) => [st.x + DX[d] * i, st.y + DY[d] * i, st.z];
    if (q.moves) { if (!regrow(this, st, was)) { this.signals(); return false; } } else { this.mark(st, false); if (!st.size) for (const e of [1, -1]) this.join4([at(e), at(e * 2)]); st.size++; this.mark(st, true); } this.cash -= q.cost; this.now.built += q.cost; while (st.plat.length < q.plats) st.plat.push(null); st.jam = 0; this.log.push({ k: 'grow', st, cost: q.cost, was }); this.changed(); this.say('station', { st }); return true;
  }
  // The track and stations as they stand, and a return to them.
  snap() { return { track: this.sketch(), st: this.stations.map((s) => [s, s.x, s.y, s.z, s.size]) }; }
  restore(d) {
    for (const s of this.stations) this.mark(s, false); this.rail.nodes.clear(); this.rail.at.clear();
    for (const [s, x, y, z, size] of d.st) { Object.assign(s, { x, y, z, size }); for (const t of s.plat.splice(SIZES[size].plats)) if (t) this.shed(t); while (s.plat.length < SIZES[size].plats) s.plat.push(null); this.stand5(s); } this.trace(d.track);
  }
  stand5(st) { const d = st.o ? 2 : 0, h = SIZES[st.size].h; let was = null; for (let i = -h; i <= h; i++) { const n = this.rail.add(st.x + DX[d] * i, st.y + DY[d] * i, st.z); if (was) this.rail.link(was, n); was = n; } this.mark(st, true); }
  trace(s) { for (const q of s ? s.split(',') : []) { const [k, m, w = 255] = q.split('.').map((v) => parseInt(v, 36)), c = k >> 4, n = this.rail.add(c % N, (c / N) | 0, k & 15); for (let i = 0; i < 8; i++) if ((m >> i) & 1) { if (!n.out[i]) { n.out[i] = 1; n.n++; } if (!n.st || n.st.size || w !== 255) n.two[i] = (w >> i) & 1; else if (n.end && i !== opp(n.face)) n.two[i] = 1; } } }
  borrow(n = 50000) { n = min(n, this.most - this.loan); if (n <= 0) return 0; this.loan += n; this.cash += n; return n; }
  repay(n = 50000) { n = min(n, this.loan, this.cash); if (n <= 0) return 0; this.loan -= n; this.cash -= n; return n; }
  value() { let v = this.cash - this.loan; for (const l of this.lines) for (const t of l.trains) v += this.trainPrice(t.e) * .35; return round(v + this.track * 300); }

  // ---- signals. Nobody places them: they stand along every track, for each way, and cut it into
  // blocks. A train passes one only when the whole block beyond is clear, and the last one before a
  // junction only when it can get right across and out of the way on the far side. Where junctions
  // are too close together for a train to wait between them, they work as one. A single track has none:
  // one train has all of it, from one station or double stretch to the next.
  signals() {
    const { rail } = this, small = (n) => n.st && !n.st.size, sp = new Set(), S = this.sig = new Map(); for (const n of rail.nodes.values()) { if (n.st || rail.arms(n) > 2 || rail.mixed(n)) sp.add(n); if (small(n) && n.end) for (let d = 0; d < 8; d++) { const q = rail.next(n, d); if (q) sp.add(q); } }
    for (const n of sp) for (let a = 0; a < 8; a++) {
      if (!n.out[a]) continue; if (n.st && ((n.st.size ? !n.end : n.end) && a === n.face)) S.set(n.k * 8 + a, { n, d: a, start: true, home: true });
      const run = []; let d = a, q = rail.next(n, d); while (q && !sp.has(q) && run.length < 9999) { let e = -1; for (let i = 0; i < 8; i++) if (q.out[i] && i !== opp(d)) e = i; if (e < 0) { q = null; break; } run.push([q, e]); d = e; q = rail.next(q, e); }
      const m = run.length; if (!q || m < 3 || !n.two[a]) continue; const b = max(1, floor(m / BLOCK)); for (let i = 1; i <= b; i++) { const [p, e] = run[round(m * i / b) - 1]; S.set(p.k * 8 + e, { n: p, d: e, home: i === b }); }
    }
  }
  // Blocks a line is cut into each way.
  blocks(w) { let b = 1; for (let i = 3; i < w.n - 4; i++) { const s = this.sig.get(w.k[i] * 8 + w.out[i]); if (s && !s.start) b++; } return b; }
  // Whether a signal shows red: something is in the block beyond. Green for a train with leave to go.
  stop4(s) {
    let n = s.n, d = s.d; for (let i = 0; i < 40; i++) {
      const q = this.rail.next(n, d); if (!q) return true; const o = this.occ.get(q.k), cross = this.rail.arms(q) > 2 || !q.two[opp(d)]; if (!i && o) for (const h of o) if (h.a === d && h.t.s <= h.t.w.cum[h.t.w.k.indexOf(q.k)]) return false;
      if (o) for (const h of o) if (h.a === d || cross) return true; if (q.st && q.st !== s.n.st) return q.st.plat.every(Boolean);
      let e = -1; for (let t = 0; t < 8; t++) if (q.out[t] && t !== opp(d)) e = e < 0 ? t : 9; if (e < 0 || e === 9) return false; const z = this.sig.get(q.k * 8 + e); if (z && !z.start) return false; n = q; d = e;
    } return false;
  }
  clash(k, t, a, b) { const o = this.occ.get(k); if (!o) return null; const two = this.rail.nodes.get(k)?.two, i = opp(a); for (const q of o) { if (q.t === t) continue; const j = opp(q.a); if (CROSS[a * 512 + b * 64 + q.a * 8 + q.b] || (two && ((!two[i] && (i === j || i === q.b)) || (!two[b] && (b === j || b === q.b))))) return q.t; } return null; }
  hold(k, t, a, b) { const o = this.occ.get(k); o ? o.push({ t, a, b }) : this.occ.set(k, [{ t, a, b }]); }
  free(k, t) { const o = this.occ.get(k); if (!o) return; const i = o.findIndex((q) => q.t === t); if (i >= 0) o.splice(i, 1); if (!o.length) this.occ.delete(k); }
  // Take everything up to the next signal, or nothing.
  take(t, w) {
    const first = t.hi + 1, end = w.n - 4, force = t.ghost > 0; let last = first, plat = -1, st = null;
    for (let i = first; i <= end; i++) {
      last = i; const who = force ? null : this.clash(w.k[i], t, w.in[i], w.out[i]); if (who) { t.by = who; return false; }
      if (i === end) { st = t.to; plat = this.platform(st, w, end); if (plat < 0) { st.wait++; t.by = st.plat.find((q) => q && q.state !== 'stop') || st.plat[0]; t.queued = true; return false; } break; }
      const n = this.rail.nodes.get(w.k[i]); if (n.st && !n.st.size && !force && n.st.plat[0] && n.st.plat[0] !== t) { t.by = n.st.plat[0]; return false; } const s = this.sig.get(w.k[i] * 8 + w.out[i]); if (s && !s.start) break;
    }
    for (let i = first; i <= last; i++) this.hold(w.k[i], t, w.in[i], w.out[i]); t.hi = last;
    if (plat >= 0) { st.plat[plat] = t; t.plat2 = plat; t.hi = w.n - 1; } return true;
  }
  // A small station has no track to spare: a train standing there is in the way of any other.
  platform(st, w, i) { if (!st.size) { const d = st.o ? 2 : 0; for (let k = -1; k <= 1; k++) if (this.occ.has(key(st.x + DX[d] * k, st.y + DY[d] * k, st.z))) return -1; } const near = this.side(w.in[i]) > 0 ? [0, 1, 2, 3] : [1, 0, 3, 2]; for (const p of near) if (p < st.plat.length && !st.plat[p]) return p; return -1; }
  // Platforms 0 and 2 are on one side of the station, 1 and 3 on the other. Trains keep left.
  side(d) { return d === 0 || d === 2 ? 1 : -1; }

  // ---- the clock
  tick() {
    if (this.over) return; this.t += STEP;
    for (const s of this.stations) { s.jam += (s.wait - s.jam) * .004; s.wait = 0; }
    for (const l of this.lines) for (const t of l.trains) this.drive(t);
    if (this.t >= (this.month + 1) * MONTH) { this.month++; this.monthly(); }
  }
  drive(t) {
    const l = t.line; t.queued = false;
    if (t.state === 'due') { // waiting for a platform at its first station
      if (t.rest > 0) { t.rest -= STEP; return; }
      if (l.cut) return; const st = t.dir ? l.B : l.A; this.onward(t, st); const w = this.way4(t), p = this.platform(st, w, 1); if (p < 0) return; t.w = w; st.plat[p] = t; t.plat = p; t.lo = 0; t.hi = 2; t.s = 1.5 + (t.len + LOCO) / 2; t.state = 'stop'; t.timer = 0; t.paid = true; t.ghost = 0; this.say('train', { t }); return;
    }
    const w = t.w; if (t.state === 'stop') return this.stand(t, w);
    let i = t.i = w.seg(t.s, t.i || 0); const e = t.e, stop = w.L - 1.5 + (t.len + LOCO) / 2, brake = 1.3 + e.v * .3, ahead = t.v * t.v / (2 * brake) + .22; if (t.ghost > 0) t.ghost -= STEP;
    while (t.hi < w.n - 1 && w.cum[t.hi + 1] - t.s < ahead) if (!this.take(t, w)) break;
    const lim = t.hi >= w.n - 1 ? stop : w.cum[t.hi + 1] - .06, left = max(0, lim - t.s), load = t.full || 0, tail = t.s - t.len;
    let up = (w.height(t.s, i) - w.height(max(0, tail), t.j || 0)) * LEVEL / t.len; const soft = this.has('pace') ? .5 : 1; let top = e.v / (1 + max(0, up) * 5.5 * (.35 + .65 * load) / e.pull * soft); if (up < 0) top *= 1.06; if (w.turn(i)) top *= 1 - .22 * soft; if (t.hi >= w.n - 1 && i >= w.n - 4) top = min(top, 1.5);
    const want = min(top, sqrt(2 * brake * left)); t.v += clamp(want - t.v, -brake * 1.6 * STEP, (.34 + e.v * .16) * STEP); t.up = up;
    t.s = min(lim, t.s + t.v * STEP); if (left < .004) t.v = 0;
    const back = t.s - t.len; while (w.cum[t.lo + 1] <= back) { if (t.lo > 2) this.free(w.k[t.lo], t); if (t.lo === 2) t.from.plat[t.plat] = null; t.lo++; } t.j = t.lo;
    if (t.v < .02 && t.hi < w.n - 1) { t.stuck += STEP; if (!t.queued) { const q = this.sig.get(w.k[t.hi] * 8 + w.out[t.hi]); if (q) q.wait = (q.wait || 0) + STEP; } if (t.stuck > 3 && !t.queued && ((t.stuck > 45 && (t.stuck > 150 || !this.narrow(w))) || this.ring(t))) { t.ghost = 4; t.stuck = 0; } } else { t.stuck = 0; t.by = null; } l.held += ((t.v < .05 ? 1 : 0) - l.held) * .0008;
    if (t.hi >= w.n - 1 && stop - t.s < .012) this.arrive(t, w);
  }
  ring(t) { let q = t.by; for (let i = 0; i < 40 && q; i++) { if (q === t) return true; if (q.v > .02 || q.state === 'stop' && !q.by) return false; q = q.by; } return false; }
  arrive(t, w) {
    for (let i = t.lo; i < w.n - 3; i++) this.free(w.k[i], t);
    const was = w.in[w.n - 1]; if (t.line.stops.includes(t.to)) { this.onward(t, t.to); t.w = this.way4(t); } else { t.from = t.to; t.w = new Way([...w.p].reverse()); } t.state = 'stop'; t.v = 0; t.lo = 0; t.hi = 2; t.s = 1.5 + (t.len + LOCO) / 2; t.i = t.j = 0; t.plat = t.plat2; t.timer = 0; t.paid = false; t.by = null; t.ghost = 0; t.came = this.t; if (t.w.out[0] !== was) t.wag.reverse();
  }
  stand(t, w) {
    const l = t.line, quick = this.has('porters') ? .5 : 1, st = t.from, here = st.p, at = l.stops.indexOf(st); t.timer += STEP;
    if (!t.paid) { if (t.timer < .7 * quick) return; this.unload(t, st); t.paid = true; if (at < 0) return this.shed(t);  const n = this.wagons(l, t.next || t.e); if (t.next || t.wag.length !== n) { if (t.next) this.say('newer', { t }); t.e = t.next || t.e; t.next = null; t.len = LOCO + CAR * n; t.s = 1.5 + (t.len + LOCO) / 2; t.wag = Array.from({ length: n }, (_, i) => t.wag[i] || { c: t.wag[0].c, n: 0 }); } }
    if (t.timer < 1.5 * quick) return; this.fill(t, st);
    const cap = this.cap() * t.wag.length, got = t.wag.reduce((s, q) => s + q.n, 0), ends = at === 0 || at === l.stops.length - 1, some = this.aboard(l, st, t.dir).length > 0; t.full = got / cap;
    if (t.timer < 2.6 * quick || (ends && some && t.full < .6 && t.timer < 10 && st.wait === 0 && !t.held)) return;
    t.by = null; if (t.ghost > 0) t.ghost -= STEP; if (!this.take(t, w)) { t.stuck += STEP; if (t.queued && t.stuck > 20 && this.ring(t)) { for (const b of t.bags) if (b.from === st) here.stock += b.n; this.shed(t); t.rest = 15; return; } l.held += (1 - l.held) * .0008; if (t.stuck > 3 && !t.queued && ((t.stuck > 45 && (t.stuck > 150 || !this.narrow(w))) || this.ring(t))) { t.ghost = 4; t.stuck = 0; } return; } t.by = null; t.state = 'run'; t.left = this.t; for (const b of t.bags) b.t ??= this.t; t.stuck = 0; l.load += (t.full * (some ? 1 : 0) - l.load) * (some ? .2 : 0); this.say('left', { t, here, st });
  }
  // What leaves a train at a station. Each lot aboard (`bags`) knows where it got on, where it is
  // going, and when it left.
  unload(t, st) {
    const here = st.p, by = {}, lots = new Map(); let pay = 0; t.bags = t.bags.filter((b) => { if (b.to !== st) return true; const k = b.c + b.from.id + '.' + b.t; lots.has(k) ? (lots.get(k).n += b.n) : lots.set(k, { ...b }); let n = b.n; for (let i = t.wag.length - 1; i >= 0 && n > 0; i--) { const q = t.wag[i]; if (q.c !== b.c) continue; const k2 = min(q.n, n); q.n -= k2; n -= k2; } return false; });
    for (const { c, n, from, t: at } of lots.values()) {
      if (!this.cargo(from.p, here).includes(c)) continue; pay += this.pay(c, n, from, st, t.came - at); by[c] = (by[c] || 0) + n; here.got[c] = (here.got[c] || 0) + n; this.now.units[c] = (this.now.units[c] || 0) + n; t.line.now.units[c] = (t.line.now.units[c] || 0) + n; this.carried[c] = (this.carried[c] || 0) + n; if (here.makes && here.each && here.takes.includes(c)) { here.fed = (here.fed || 0) + n; here.stock = min(this.store(here), here.stock + n * here.each); here.made += n * here.each; }
      const k = this.contract; if (k?.kind === 'haul' && k.c === c && k.to === here.id) { k.got += n; if (k.got >= k.v) this.fulfil(); }
    }
    if (pay) { this.cash += pay; this.now.inc += pay; t.line.now.inc += pay; t.earned += pay; this.say('paid', { t, here, st, pay, by }); }
  }
  // What may get on at a station, and the stops ahead that want it.
  aboard(l, st, dir) { const i = l.stops.indexOf(st), on = dir ? l.stops.slice(0, i).reverse() : l.stops.slice(i + 1), out = []; for (const c of this.exports(st.p)) { const to = on.filter((q) => this.cargo(st.p, q.p).includes(c)); if (to.length) out.push({ c, to }); } return out; }
  fill(t, st) {
    const here = st.p, cap = this.cap(); for (const { c, to } of this.aboard(t.line, st, t.dir)) {
      let sum = 0; for (const q of t.wag) { if (here.stock < 1) break; if (q.n && q.c !== c) continue; const n = min(cap - q.n, floor(here.stock)); if (n > 0) { q.c = c; q.n += n; here.stock -= n; here.moved += n; sum += n; } } if (!sum) continue;
      const W = to.map((q) => this.pull(c, q.p)), all = W.reduce((a, b) => a + b, 0); let left = sum; to.forEach((q, i) => { const n = i === to.length - 1 ? left : min(left, round(sum * W[i] / all)); left -= n; if (!n) return; const b = t.bags.find((z) => z.c === c && z.to === q && z.from === st && z.t === undefined); b ? (b.n += n) : t.bags.push({ c, n, from: st, to: q }); });
    }
  }

  // ---- months and years
  monthly() {
    for (const q of this.sig.values()) { q.busy = (q.busy || 0) * .75 + (q.wait || 0) / MONTH * .25; q.wait = 0; }
    const m = this.month % 12, p0 = this.now;
    for (const p of this.places) {
      const served = this.lines.some((l) => l.trades.some((q) => q.from === p)), make = this.output(p);
      if (make && served) { p.made += make; p.stock = min(make * 4 + 60, this.store(p), p.stock + make); }
      if (p.each) { p.in += ((p.fed || 0) - p.in) * .25; p.fed = 0; }
      const share = p.made > 5 ? clamp(p.moved / p.made, 0, 1) : 0; p.share += (share - p.share) * .3; p.made *= .7; p.moved *= .7;
      if (p.kind === 'town') {
        let good = 0; p.fare ||= {}; for (const c of ['food', 'lumber', 'goods', 'fuel']) { p.fare[c] = (p.fare[c] || 0) * .8 + (p.got[c] || 0); good += min(1, p.fare[c] / (40 + p.pop * .05)); } p.glad = good;
        const ride = min(1, ((p.got.people || 0) + p.share * p.pop * .05) / (20 + p.pop * .06)); p.ride = (p.ride || 0) * .7 + ride * .3;
        const was = p.pop, rate = (.0012 + (p.station ? .0085 * p.ride + .0055 * good : 0)) * (this.has('homes') ? 1.5 : 1) * (p.pop > 5000 ? 5000 / p.pop : 1); p.pop += p.pop * rate; if (this.size4({ pop: was }) !== this.size4(p)) { this.build4(p); this.roads.merge(); this.say('grow', { p }); } for (const v of [1000, 2000, 5000, 10000]) if (was < v && p.pop >= v) this.say('size', { p, v });
      }
      p.got = {};
    }
    const fire = this.has('firing') ? .75 : 1; for (const l of this.lines) { const run = (l.trains.reduce((s, t) => s + t.e.run, 0) * fire + l.path.reduce((n, w) => n + this.rent(w), 0)) / 12; l.now.run += run; p0.run += run; this.cash -= run; this.manage(l); }
    const keep = this.stations.reduce((s, q) => s + SIZES[q.size].keep, 0) / 12, interest = this.loan * LOAN / 12; p0.keep += keep; p0.interest += interest; this.cash -= keep + interest;
    const w = this.was || {}, m2 = {}; for (const k of ['inc', 'run', 'keep', 'interest', 'built']) m2[k] = round(p0[k] - (w[k] || 0)); // what came in and went out this month
    this.past.push({ p: p0.inc - p0.run - p0.keep - p0.interest - (w.p || 0), u: { ...p0.units }, ...(w.p && w.inc === undefined ? {} : { m: m2 }) }); this.was = { p: p0.inc - p0.run - p0.keep - p0.interest, inc: p0.inc, run: p0.run, keep: p0.keep, interest: p0.interest, built: p0.built };
    if (this.past.length > 12) this.past.shift();
    if (m === 0) this.yearly();
    this.talk(); this.judge(); this.bank();
  }
  // Takings less costs over the last twelve months, and what was carried in them.
  trailing() { const u = {}, a = this.past; let p = 0; for (let i = 0; i < a.length; i++) { p += a[i].p; const before = i ? a[i - 1].u : this.head || {}; for (const c in a[i].u) { const d = a[i].u[c] - (before[c] || 0); u[c] = (u[c] || 0) + (d < 0 ? a[i].u[c] : d); } } return { p, u }; }
  // Where the money of the last months came from and went, as far back as it is known; before the first
  // month of it, this year so far.
  ledger() { const L = this.past.filter((q) => q.m), sum = (k) => (L.length ? L.reduce((s, q) => s + q.m[k], 0) : this.now[k]), o = { months: L.length }; for (const k of ['inc', 'run', 'keep', 'interest', 'built']) o[k] = sum(k); o.left = o.inc - o.run - o.keep - o.interest; return o; }
  pace() { const a = this.past; return { last: a.length ? a[a.length - 1].p : 0, usual: a.length ? a.reduce((s, q) => s + q.p, 0) / a.length : 0, loan: this.loan * LOAN / 12 }; }
  yearly() {
    this.books.push({ year: this.year - 1, ...this.now, cash: round(this.cash), value: this.value() }); if (this.books.length > 60) this.books.shift();
    for (const l of this.lines) { l.last = l.now; l.now = this.page(); } this.now = this.page(); this.was = { p: 0 };
    for (const p of this.places) if (p.out) { if (p.share > .55 && p.level < 2.5) { p.level = min(2.5, p.level + .14); if (p.level < 2.45) this.say('more', { p }); } }
    this.most = max(this.most, round(this.value() * .6 / 50000) * 50000); this.say('year', { book: this.books[this.books.length - 1] });
    for (const e of ENGINES) if (e.from <= this.year && !this.seen[e.id]) { this.seen[e.id] = 1; this.say('engine', { e }); }
    if (this.year - this.region.year >= this.nextOffer) { this.nextOffer += 2; this.draw(); }
  }
  draw() { const has = (q) => [...this.rail.nodes.values()].some((n) => n.kind === q), all = Object.keys(PERKS).filter((k) => (k !== 'tunnel' || has('t')) && (k !== 'bridge' || has('b'))).filter((k) => !this.perks[k] || (['wagons', 'freight', 'fares', 'posters', 'grant', 'bridge', 'tunnel'].includes(k) && this.perks[k] < 2)), out = []; while (out.length < 3 && all.length) out.push(all.splice(floor(this.R() * all.length), 1)[0]); this.offer = out; this.say('offer', { offer: out }); }
  grant() { return max(40000, round((this.books[this.books.length - 1]?.inc || 0) * .35 / 5000) * 5000); }
  choose(k) { if (!this.offer?.includes(k)) return; if (k === 'grant') this.cash += this.grant(); this.perks[k] = (this.perks[k] || 0) + 1; this.offer = null; if (k === 'wagons' || k === 'posters') this.say('perk', { k }); }
  // A railway from when trains held half as much and a line could fill up with them: those it has no
  // room for now are bought back for all they cost then, which is half of what one costs today.
  thin() { let n = 0, back = 0; for (const l of this.lines) { const most = max(1, min(this.room(l), Math.ceil(l.trains.length / WAS))); while (l.trains.length > most) { const t = l.trains.find((q) => q.state === 'due') || l.trains.find((q) => q.state === 'stop') || l.trains[l.trains.length - 1], p = round(this.trainPrice(t.e) / WAS / 100) * 100; this.clear(t); l.trains = l.trains.filter((q) => q !== t); n++; back += p; } } this.cash += back; this.fewer = n ? { n, back } : null; }
  // A line looks after itself: another train when cargo is left standing, one fewer when they run empty.
  manage(l) {
    if (!this.auto || !l.auto || l.cut || this.t < l.next || l.trains.some((t) => t.state === 'due')) return; const e = this.engineFor(l.trades), price = this.trainPrice(e), left = this.left(l), n = l.trains.length;
    const busy = max(...l.stops.map((q) => q.jam)), spare = this.cash - price;
    if (left > 1.25 && spare > 15000 && busy < .6 && l.held < .14 && l.load > .5 && n < this.room(l) && this.t - l.first > MONTH * 4 && this.worthIt(l, n + 1) > price * .2) { this.buy(l); this.say('hired', { line: l, price }); l.next = this.t + MONTH * 6; }
    else if (n > 1 && ((l.load < .22 && left < .3) || l.held > .45)) { this.sell(l); this.say('sold', { line: l }); l.next = this.t + MONTH * 8; l.load = .5; }
  }
  // ---- contracts
  talk() {
    const k = this.contract; if (k && this.t > k.until) { this.contract = null; this.say('lapsed', { k }); this.nextContract = this.month + 6; } if (this.contract || this.month < this.nextContract || this.lines.length < 2) return;
    const P = this.places, pairs = []; if (this.R() < .55) { for (const a of P) for (const b of P) if (a.id < b.id && !this.between(a, b) && this.trades(a, b).length) { const d = hypot(a.x - b.x, a.y - b.y); if (d > 10 && d < 42) pairs.push([a, b, d]); } if (pairs.length) { const [a, b, d] = pairs[floor(this.R() * pairs.length)]; this.contract = { kind: 'link', a: a.id, b: b.id, pay: round(d * 1.15 + 8) * 1000, until: this.t + YEAR * 2 }; } }
    else { const ts = this.lines.flatMap((l) => l.trades); if (ts.length) { const q = ts[floor(this.R() * ts.length)], v = max(60, round(this.supply(q.from) * 8 / 20) * 20); this.contract = { kind: 'haul', c: q.c, to: q.to.id, v, got: 0, pay: round(v * CARGO[q.c].rate * 20 / 5000) * 5000 + 5000, until: this.t + YEAR }; } }
    if (this.contract) this.say('contract', { k: this.contract }); else this.nextContract = this.month + 3;
  }
  checkLinks() { const k = this.contract; if (k?.kind === 'link' && this.between(this.places[k.a], this.places[k.b])) this.fulfil(); }
  fulfil() { const k = this.contract; this.contract = null; this.nextContract = this.month + 8; this.cash += k.pay; this.won = (this.won || 0) + 1; this.say('fulfilled', { k }); }
  // ---- goals
  linked() { const up = new Map(this.places.map((p) => [p, p])), root = (p) => { while (up.get(p) !== p) p = up.get(p); return p; }; for (const l of this.lines) for (const q of l.stops) up.set(root(l.a), root(q.p)); const n = new Map(); for (const p of this.places) if (p.kind === 'town' && p.station) { const r = root(p); n.set(r, (n.get(r) || 0) + 1); } return max(0, ...n.values()); }
  reached(g, now = this.trailing()) { return g.t === 'people' ? now.u.people || 0 : g.t === 'cargo' ? now.u[g.c] || 0 : g.t === 'profit' ? max(0, now.p) : g.t === 'town' ? max(...this.places.filter((p) => p.kind === 'town').map((p) => p.pop)) : g.t === 'links' ? this.linked() : 0; }
  judge() { const now = this.trailing(); this.region.goals.forEach((g, i) => { if (this.stars[i]) return; if (this.reached(g, now) >= g.v) { this.stars[i] = 1; this.say('star', { i, g }); } }); }
  bank() { if (this.cash < 0 && this.loan < this.most) { this.borrow(min(50000, max(10000, -this.cash + 5000))); this.say('lent', {}); } if (this.cash < 0) { if (++this.red === 1) this.say('red', {}); if (this.red > 12) { this.over = true; this.say('over', {}); } } else this.red = 0; }

  // ---- saving
  save() {
    const P = (p) => p.id, trim = (o) => ({ ...o, units: { ...o.units } });
    return { v: 6, wide: this.wide, hop: this.hop, id: this.region.id, open: this.region.open, look: this.region.look, seed: this.seed, rolls: this.rolls, t: +this.t.toFixed(3), cash: round(this.cash), loan: this.loan, most: this.most, perks: this.perks, offer: this.offer, nextOffer: this.nextOffer, month: this.month, auto: this.auto, books: this.books.map(({ year, inc, run, keep, interest, built, units, value }) => ({ year, inc: round(inc), run: round(run), keep: round(keep), interest: round(interest), built: round(built), units, value })), now: trim(this.now), past: this.past, was: this.was, carried: this.carried, stars: this.stars, contract: this.contract, nextContract: this.nextContract, red: this.red, seen: this.seen, won: this.won, ids: this.ids,
      places: this.places.map((p) => [+p.pop.toFixed(2), +p.level.toFixed(2), +p.stock.toFixed(1), +p.in.toFixed(1), +p.moved.toFixed(1), +p.made.toFixed(1), +p.share.toFixed(3), +(p.ride || 0).toFixed(3), p.fare || 0, ...(p.kind === 'town' ? [p.homes.map(([x, y]) => (y * N + x).toString(36)).join()] : [])]), stations: this.stations.map((s) => [P(s.p), s.x, s.y, s.o, s.z, s.size, s.id, s.name]), track: this.sketch(),
      lines: this.lines.map((l) => ({ id: l.id, stops: l.stops.map((q) => q.id), legs: l.legs.map((g) => pack(g.nodes)), cut: l.cut ? 1 : 0, color: l.color, auto: l.auto ? 1 : 0, first: +l.first.toFixed(1), next: +l.next.toFixed(1), load: +l.load.toFixed(2), held: +l.held.toFixed(2), cost: l.cost, now: trim(l.now), last: l.last, trains: l.trains.map((t) => [t.id, t.e.id, t.next?.id || 0, t.dir, t.state, +t.s.toFixed(3), +t.v.toFixed(3), t.lo, t.hi, t.plat, t.plat2 ?? -1, +t.timer.toFixed(2), +t.left.toFixed(2), t.paid ? 1 : 0, round(t.earned), +(t.full || 0).toFixed(2), +(t.came || 0).toFixed(2), t.wag.map((q) => [q.c, q.n]), t.w && (!l.stops.includes(t.from) || t.w !== this.way4(t)) ? pack(t.w.p) : 0, t.from?.id || 0, t.to?.id || 0, t.bags.map((b) => [b.c, b.n, b.from.id, b.to.id, b.t === undefined ? -1 : +b.t.toFixed(2)])]) })) };
  }
  sketch() { return [...this.rail.nodes.values()].map((n) => `${n.k.toString(36)}.${[n.out, n.two].map((a) => a.reduce((s, v, i) => s | (v << i), 0).toString(36)).join('.')}`).join(); }
  static region(d) { return d.id === 'open' ? openRegion(d.open, d.look) : REGIONS.find((r) => r.id === d.id); }
  static load(d, land) {
    const s = new Sim(Sim.region(d), { seed: d.seed, land }), E = (id) => ENGINES.find((e) => e.id === id) || null; for (const k of ['rolls', 't', 'cash', 'loan', 'most', 'perks', 'offer', 'nextOffer', 'month', 'auto', 'wide', 'hop', 'books', 'now', 'past', 'was', 'carried', 'stars', 'contract', 'nextContract', 'red', 'seen', 'won', 'ids']) if (d[k] !== undefined) s[k] = d[k];
    for (const p of s.places) if (p.kind === 'town') { for (const [x, y] of p.homes) s.rail.block[y * N + x] = 0; p.homes = []; }
    d.places.forEach((q, i) => { const p = s.places[i]; if (p) [p.pop, p.level, p.stock, p.in, p.moved, p.made, p.share, p.ride, p.fare] = q; });
    for (const [p, x, y, o, z, size, id, name] of d.stations) s.setStation(s.places[p], { x, y, o, z, size: (size || 0) + (d.v > 2 ? 0 : 1), id, name }); // there were two sizes once
    s.trace(d.track);
    if (!d.track) for (const q of d.lines) { const w = unpack(q.way); w.forEach((p, i) => { const n = s.rail.add(...p); if (i) s.rail.link(s.rail.nodes.get(key(...w[i - 1])), n); }); q.A = s.places[q.a].station.id; q.B = s.places[q.b].station.id; } // from before track was laid by hand
    for (const q of d.lines) {
      const at = (id) => s.stations.find((t) => t.id === id), stops = (q.stops || [q.A, q.B]).map(at), l = s.route({ ...q, auto: !!q.auto, cut: !!q.cut, trains: [], held: q.held || 0 }, (q.legs || [q.way]).map((g) => leg(unpack(g))), stops); delete l.way; s.lines.push(l);
      for (const [id, e, next, dir, state, ts, v, lo, hi, plat, plat2, timer, left, paid, earned, full, time, wag, old, from, to, bags] of q.trains) {
        const t = { id, line: l, e: E(e) || ENGINES[0], next: next ? E(next) : null, dir, state, s: ts, v, lo, hi, plat, plat2, timer, left, paid: !!paid, earned, full, came: d.v > 4 ? time : left + (time || 0), wag: wag.map(([c, n]) => ({ c, n })), bags: [], stuck: 0, by: null, ghost: 0 }; t.len = LOCO + CAR * t.wag.length; l.trains.push(t); if (state === 'due') continue;
        t.from = from ? at(from) : dir ? l.B : l.A; t.to = to ? at(to) : dir ? l.A : l.B; const [F, G] = [t.from, t.to], back = state === 'stop' && !paid; // from before lines could call at several places
        t.bags = (bags || wag.filter((z) => z[1]).map(([c, n]) => [c, n, (back ? G : F).id, (back ? F : G).id, state === 'stop' && paid ? -1 : left])).map(([c, n, f, g, b]) => ({ c, n, from: at(f), to: at(g), t: b < 0 ? undefined : b })).filter((b) => b.from && b.to); const w = t.w = old ? new Way(unpack(old)) : s.way4(t); if (lo <= 2) F.plat[plat] = t; if (state === 'run') { for (let i = max(3, lo); i <= min(hi, w.n - 4); i++) s.hold(w.k[i], t, w.in[i], w.out[i]); if (hi >= w.n - 1) G.plat[plat2] = t; }
      }
    }
    if (d.v < 6) s.thin();
    s.tally(); s.signals(); d.places.forEach((q, i) => { if (q[9]) s.places[i].homes = q[9].split(',').map((v) => { const c = parseInt(v, 36); return [c % N, (c / N) | 0]; }); }); s.towns4();
    if (d.v === 2 && !s.over) { const was = new Set(s.ready().map((q) => q.A.id + '.' + q.B.id)); let any = 0; for (const st of s.stations) any += s.hook(s.loose(st), 2.9).done.length; if (any) { s.changed(); s.closed = s.ready().filter((q) => !was.has(q.A.id + '.' + q.B.id)); } } // gaps nobody could close before
    return s;
  }
}
export { MAIN, LEVEL, LEN, kindAt };
