// One town: what stands where, how the flows add up, and how people come and go.
// No drawing and no page here, so it also runs in Node (see tests in play.mjs).
import { B, HOMES, TIERS, HARBOUR_TRADE, HELP, DRINK, BRIDGE, FLOWS, isle as findIsle } from './data.js';
import { makeWorld, NONE, TREE, ROCK, SOIL, VENT, SHOAL } from './world.js';

export const D4 = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const TAX = [{ name: 'Low', k: 0.75, mood: 9 }, { name: 'Fair', k: 1, mood: 0 }, { name: 'High', k: 1.3, mood: -15 }];
const TYPES = Object.keys(B), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const b36 = (v, w) => v.toString(36).padStart(w, '0');

export class Town {
  constructor(id, saved, known = 0) {
    this.isle = findIsle(id); this.w = makeWorld(this.isle);
    const N = this.w.n * this.w.n; this.n = this.w.n;
    this.road = new Uint8Array(N); this.on = new Array(N).fill(null); this.gone = new Uint8Array(N);
    this.list = []; this.events = []; this.uid = 1; this.known = known;
    this.coins = this.isle.coins; this.tax = 1; this.time = 0; this.peak = 0; this.stars = 0; this.pop = 0;
    this.mood = 62; this.moodWhy = []; this.flow = {}; this.money = {}; this.jobs = 0; this.workers = 0; this.staff = 1;
    this.ask = null; this.asked = 0; this.wait = 25; this.lesson = 0; this.fireT = 60; this.broke = 0; this.earn = 0;
    this.beauty = new Float32Array(N); this.smoke = new Float32Array(N); this.linked = new Uint8Array(N); this.cover = {};
    const p = this.w.port; this.put('harbour', p.x, p.y);
    const [rx, ry] = p.road; this.road[ry * this.n + rx] = 1;
    if (saved) this.load(saved);
    this.dirty = true; this.settle(); this.count();
  }
  i(x, y) { return y * this.n + x; }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.n && y < this.n; }
  h(x, y) { return this.inside(x, y) ? this.w.h[y * this.n + x] : 0; }
  // The level a road runs at: bridges sit at beach height.
  rh(i) { return this.w.h[i] || 1; }
  feat(x, y) { if (!this.inside(x, y)) return NONE; const i = y * this.n + x; return this.gone[i] && this.w.f[i] === TREE ? NONE : this.w.f[i]; }
  say(type, d = {}) { this.events.push({ type, ...d }); }
  knows(t) { return B[t].at <= Math.max(this.known, this.peak); }
  open(t) { return t === 'wonder' ? this.peak >= this.isle.pop[0] : this.knows(t); }
  cost(t) { return t === 'wonder' ? this.isle.wonder[1] : B[t].c; }

  // ---- building -------------------------------------------------------------------------
  put(t, x, y, extra) {
    const s = B[t].s, b = { id: this.uid++, t, x, y, s, lv: 0, pop: 0, lack: [], bad: 0, grow: 0, eff: 1, born: this.time, fire: 0, ...extra };
    for (let Y = 0; Y < s; Y++) for (let X = 0; X < s; X++) { const i = this.i(x + X, y + Y); this.on[i] = b; this.gone[i] = 1; }
    this.list.push(b); this.dirty = true; return b;
  }
  // Why something cannot stand here, or null.
  block(t, x, y) {
    const d = B[t], s = d.s; let lvl = -1, coast = false, rock = false;
    for (let Y = 0; Y < s; Y++) for (let X = 0; X < s; X++) {
      const a = x + X, b = y + Y; if (!this.inside(a, b)) return 'Out at sea';
      const i = this.i(a, b), h = this.w.h[i], f = this.w.f[i];
      if (this.on[i] || this.road[i]) return 'Something is already here';
      if (!h) return d.coast ? 'Goes on the shore, not in the water' : 'Needs dry land';
      if (f === ROCK) return 'Rock is too hard to build on';
      if (f === VENT && !d.vent) return 'Only a vent plant can stand on a vent';
      if (f !== VENT && d.vent) return 'Goes on a steaming vent';
      if (lvl < 0) lvl = h; else if (lvl !== h) return 'Needs level ground';
    }
    for (let k = -1; k <= s; k++) for (const [a, b] of [[x + k, y - 1], [x + k, y + s], [x - 1, y + k], [x + s, y + k]]) {
      if (k >= 0 && k < s && !this.h(a, b)) coast = true;
      if (this.feat(a, b) === ROCK) rock = true;
    }
    if (d.coast && (!coast || lvl !== 1)) return 'Goes on the shore, beside water';
    if (d.rock && !rock) return 'Goes beside rocks';
    if (d.once && this.list.some((b) => b.t === t)) return 'This island already has its landmark';
    if (t === 'wonder' && !this.open(t)) return `Opens at ${this.isle.pop[0]} people`;
    return null;
  }
  build(t, x, y) {
    if (!this.open(t) || this.block(t, x, y)) return null;
    const c = this.cost(t); if (this.coins < c) return null;
    this.coins -= c; const was = [];
    for (let Y = 0; Y < B[t].s; Y++) for (let X = 0; X < B[t].s; X++) { const i = this.i(x + X, y + Y); if (!this.gone[i]) was.push(i); }
    const b = this.put(t, x, y); b.was = was; this.settle(); this.count(); this.say('built', { b }); return b;
  }
  raze(b, refund = 0.5) {
    if (B[b.t].fixed) return 0;
    this.list.splice(this.list.indexOf(b), 1);
    for (let Y = 0; Y < b.s; Y++) for (let X = 0; X < b.s; X++) this.on[this.i(b.x + X, b.y + Y)] = null;
    if (refund === 1) for (const i of b.was || []) this.gone[i] = 0;
    const back = Math.round(this.cost(b.t) * refund); this.coins += back; this.dirty = true; this.settle(); this.count(); this.say('razed', { b }); return back;
  }
  canRoad(i) { return this.road[i] || (!this.on[i] && this.w.f[i] !== ROCK && this.w.f[i] !== VENT && this.w.sea[i] <= 3 && !this.pier(i)); }
  pier(i) { const p = this.w.port, [a, b] = D4[p.d], x = i % this.n, y = (i / this.n) | 0; const cx = p.x + 0.5 + a * 2.5, cy = p.y + 0.5 + b * 2.5; return Math.abs(x - cx) < 1.6 && Math.abs(y - cy) < 1.6; }
  roadPrice(i) { return this.w.h[i] ? B.road.c : BRIDGE; }
  roadCost(i) { return this.road[i] ? 0 : this.roadPrice(i); }
  // The cheapest sensible route between two tiles: follows existing roads, avoids turns and water.
  route(a, z) {
    if (!this.canRoad(a) || !this.canRoad(z)) return null;
    const n = this.n, best = new Map([[a * 5 + 4, 0]]), from = new Map(), open = [[0, a, 4]];
    while (open.length) {
      let k = 0; for (let q = 1; q < open.length; q++) if (open[q][0] < open[k][0]) k = q;
      const [d, i, dir] = open.splice(k, 1)[0], key = i * 5 + dir;
      if (d > best.get(key)) continue;
      if (i === z) { const out = []; let c = key; while (c !== undefined) { out.push((c / 5) | 0); c = from.get(c); } return out.reverse(); }
      const x = i % n, y = (i / n) | 0;
      for (let e = 0; e < 4; e++) {
        const X = x + D4[e][0], Y = y + D4[e][1]; if (!this.inside(X, Y)) continue;
        const j = Y * n + X; if (!this.canRoad(j) || Math.abs(this.rh(i) - this.rh(j)) > 1) continue;
        const nd = d + (this.road[j] ? 0.7 : this.w.h[j] ? 1 : 2.6) + (dir !== 4 && dir !== e ? 0.35 : 0) + (this.rh(i) !== this.rh(j) ? 0.3 : 0), nk = j * 5 + e;
        if (nd < (best.get(nk) ?? 1e9)) { best.set(nk, nd); from.set(nk, key); open.push([nd, j, e]); }
      }
    }
    return null;
  }
  pave(path) {
    const fresh = path.filter((i) => !this.road[i]), cost = fresh.reduce((s, i) => s + this.roadCost(i), 0);
    if (!fresh.length || cost > this.coins) return null;
    const was = fresh.filter((i) => !this.gone[i]);
    this.coins -= cost; for (const i of fresh) { this.road[i] = 1; this.gone[i] = 1; }
    this.dirty = true; this.settle(); this.count(); this.say('paved', { tiles: fresh }); return { tiles: fresh, cost, was };
  }
  unpave(i, undo) {
    if (!this.road[i]) return 0; const p = this.w.port.road; if (i === this.i(...p)) return 0;
    this.road[i] = 0; const back = undo ? 0 : Math.floor(this.roadCost(i) / 2); this.coins += back; this.dirty = true; if (!undo) { this.settle(); this.count(); this.say('unpaved', { i }); } return back;
  }

  repave(tiles, back) { for (const i of tiles) this.road[i] = 1; this.coins -= back; this.dirty = true; this.settle(); this.count(); }
  fell(i, gone = 1) { this.gone[i] = gone; this.dirty = true; this.settle(); this.count(); }

  // ---- everything that only changes when something is built ------------------------------
  reach(b, r, fn) { const c = (b.s - 1) / 2, cx = b.x + c, cy = b.y + c, R = r + c; for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(this.n - 1, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(this.n - 1, cx + R); x++) { const d = Math.hypot(x - cx, y - cy) - c; if (d <= r + 0.3) fn(y * this.n + x, Math.max(0, d)); } }
  static within(a, b, r) { const A = (a.s - 1) / 2, C = (b.s - 1) / 2; return Math.hypot(a.x + A - b.x - C, a.y + A - b.y - C) - A - C <= r + 0.3; }
  roadside(b) { // indexes around a building where a connected road can meet it
    const out = [], H = this.h(b.x, b.y);
    for (let k = 0; k < b.s; k++) for (const [x, y, d] of [[b.x + b.s, b.y + k, 0], [b.x + k, b.y + b.s, 1], [b.x - 1, b.y + k, 2], [b.x + k, b.y - 1, 3]]) if (this.inside(x, y)) { const i = this.i(x, y); if (this.road[i] && Math.abs(this.rh(i) - H) <= 1) out.push([i, d]); }
    return out;
  }
  settle() {
    if (!this.dirty) return; this.dirty = false;
    const n = this.n, N = n * n, L = this.linked.fill(0), har = this.list[0], q = [];
    for (const [i] of this.roadside(har)) { L[i] = 1; q.push(i); }
    for (let k = 0; k < q.length; k++) { const x = q[k] % n, y = (q[k] / n) | 0; for (const [a, b] of D4) { if (!this.inside(x + a, y + b)) continue; const j = this.i(x + a, y + b); if (this.road[j] && !L[j] && Math.abs(this.rh(j) - this.rh(q[k])) <= 1) { L[j] = 1; q.push(j); } } }
    for (const b of this.list) { const s = this.roadside(b), l = s.find(([i]) => L[i]); b.link = b.t === 'harbour' || !!l; b.face = B[b.t].coast || b.t === 'harbour' ? this.seaward(b) : (l || s[0] || [0, b.face ?? 1])[1]; b.eff = this.output(b.t, b.x, b.y, b); }
    const g = { green: new Float32Array(N), garden: new Float32Array(N), stat: new Float32Array(N), other: new Float32Array(N) };
    this.smoke.fill(0);
    for (const b of this.list) { const d = B[b.t];
      if (d.beauty) { const m = g[{ park: 'green', garden: 'garden', statue: 'stat' }[b.t] || 'other']; this.reach(b, d.beauty[1], (i) => { m[i] += d.beauty[0]; }); }
      if (d.smoke) this.reach(b, d.smoke[1], (i, r) => { this.smoke[i] += d.smoke[0] * (1 - (0.75 * r) / d.smoke[1]); }); }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = this.i(x, y);
      let trees = 0, sea = 9; for (let Y = -2; Y <= 2; Y++) for (let X = -2; X <= 2; X++) { if (!this.inside(x + X, y + Y)) { sea = 1; continue; } if (Math.abs(X) < 2 && Math.abs(Y) < 2 && this.feat(x + X, y + Y) === TREE) trees++; if (!this.w.h[this.i(x + X, y + Y)]) sea = Math.min(sea, Math.max(Math.abs(X), Math.abs(Y))); }
      this.beauty[i] = Math.min(4, g.green[i]) + Math.min(6, g.garden[i]) + Math.min(5, g.stat[i]) + Math.min(6, g.other[i]) + Math.min(2, trees * 0.5) + (sea === 1 ? 2 : sea === 2 ? 1 : 0) + Math.max(0, this.w.h[i] - 1) * 0.5 - this.smoke[i];
    }
    for (const k of ['market', 'school', 'clinic', 'theatre', 'fire']) this.cover[k] = new Uint8Array(N);
    for (const b of this.list) { const s = B[b.t].serve; if (s && b.link) this.reach(b, s[1], (i) => { this.cover[s[0]][i] = 1; }); }
    // Cafés share the people around them.
    for (const b of this.list) if (b.t === 'home') b.cafes = this.list.filter((c) => c.t === 'cafe' && c.link && Town.within(c, b, 3)).length;
    for (const b of this.list) if (b.t === 'cafe') b.near = this.list.filter((c) => c.t === 'home' && Town.within(c, b, 3));
  }
  seaward(b) { if (b.t === 'harbour') return this.w.port.d; for (let d = 0; d < 4; d++) if (!this.h(b.x + D4[d][0], b.y + D4[d][1])) return d; return 1; }

  // How much a spot suits a producer: a multiple of what the building gives at its plainest.
  output(t, x, y, self) {
    const I = this.isle, others = (type, r) => this.list.filter((b) => b.t === type && b !== self && Math.hypot(b.x - x, b.y - y) <= r).length;
    if (t === 'fisher') { let open = 0, shoal = 0; for (let Y = -3; Y <= 3; Y++) for (let X = -3; X <= 3; X++) if (this.inside(x + X, y + Y) && !this.h(x + X, y + Y) && !this.road[this.i(x + X, y + Y)]) { open++; if (this.w.f[this.i(x + X, y + Y)] === SHOAL) shoal++; } return Math.max(0.25, (0.5 + open * 0.02 + shoal * 0.09) * Math.pow(0.78, others('fisher', 4))); }
    if (t === 'farm') { let s = 0; for (let Y = 0; Y < 2; Y++) for (let X = 0; X < 2; X++) if (this.inside(x + X, y + Y) && this.w.f[this.i(x + X, y + Y)] === SOIL) s++; return (1 + s * 0.25) * (I.look === 'snow' ? 0.5 : 1); }
    if (t === 'sawmill') { let w = 0; for (let Y = -2; Y <= 2; Y++) for (let X = -2; X <= 2; X++) if (this.feat(x + X, y + Y) === TREE) w++; return (1 + Math.min(16, w) * 0.17) * Math.pow(0.7, others('sawmill', 4)); }
    if (t === 'quarry') { let r = 0; for (let Y = -1; Y <= 2; Y++) for (let X = -1; X <= 2; X++) if (this.feat(x + X, y + Y) === ROCK) r++; return 0.7 + Math.min(6, r) * 0.35; }
    if (t === 'tower') return 1 + (Math.max(1, this.h(x, y)) - 1) * 0.25;
    if (t === 'wind') { let c = 0; for (let Y = -1; Y <= 1; Y++) for (let X = -1; X <= 1; X++) if ((X || Y) && this.inside(x + X, y + Y)) { const b = this.on[this.i(x + X, y + Y)]; if (b && b !== self && b.t !== 'park' && b.t !== 'wind') c++; } return Math.max(0.3, 0.8 + (this.h(x, y) - 1) * 0.3 + (this.w.sea[this.i(x, y)] === 0 && D4.some(([a, b]) => !this.h(x + a, y + b)) ? 0.2 : 0) - c * 0.13) * (I.wind || 1); }
    if (t === 'solar') return I.look === 'snow' ? 0.7 : 1;
    return 1;
  }

  // ---- the running town ------------------------------------------------------------------
  drinks(lv, pop) { return { water: pop * DRINK, food: lv >= 2 ? pop * 0.5 : 0, power: lv >= 4 ? pop * 0.4 : this.isle.cold && lv >= 2 ? pop * 0.25 : 0, goods: lv >= 4 ? pop * 0.25 : 0 }; }
  count() { // totals for this moment
    const F = {}; for (const k in FLOWS) F[k] = { make: 0, use: 0 };
    let pop = 0, jobs = 0, up = 0, tax = 0, cafe = 0, guest = 0, trade = HARBOUR_TRADE, docks = 0;
    for (const b of this.list) { if (b.t === 'home') pop += b.pop; else if (b.link && !(b.fire > 0)) jobs += B[b.t].j || 0; }
    this.workers = Math.floor(pop * 0.6); this.jobs = jobs; this.staff = jobs ? Math.min(1, this.workers / jobs) : 1;
    const busy = this.workers ? Math.min(1, jobs / this.workers) : 1, taxK = TAX[this.tax].k * (0.72 + 0.28 * busy) * (this.mood >= 80 ? 1.1 : 1);
    let powered = 0; for (const b of this.list) { const d = B[b.t]; if (d.gives?.[0] === 'power' && b.link && !(b.fire > 0)) powered += d.gives[1] * b.eff * (d.j ? Math.max(0.25, this.staff) : 1); }
    F.power.make = powered;
    for (const b of this.list) { const d = B[b.t]; up += d.u || 0; b.on = b.link && !(b.fire > 0);
      if (b.on && d.uses) { if (F.power.use + d.uses <= powered + 0.01) F.power.use += d.uses; else b.on = false; b.dark = !b.on; } else b.dark = false;
      if (!b.on) { b.make = 0; continue; }
      const st = d.j ? Math.max(0.25, this.staff) : 1;
      if (d.gives && d.gives[0] !== 'power') { b.make = d.gives[1] * b.eff * st; F[d.gives[0]].make += b.make; } else if (d.gives) b.make = d.gives[1] * b.eff * st;
      if (d.trade) { trade += d.trade; docks++; }
      if (b.t === 'cafe') { let c = 0; for (const h of b.near || []) c += h.pop / Math.max(1, h.cafes); b.make = Math.min(80, c * 0.55) * st; cafe += b.make; }
      if (b.t === 'guest') { b.make = clamp(8 + this.beauty[this.i(b.x, b.y)] * 7, 4, 70) * st * clamp(this.mood / 60, 0.3, 1.2); guest += b.make; }
      if (b.t === 'wonder') guest += 60 + this.isle.wonder[1] / 100;
    }
    // Homes draw in the order they were built. The harbour fills gaps in food and goods while there is money.
    const room = (k) => (FLOWS[k].buy && this.coins > 0 ? trade : 0); let bought = 0;
    for (const b of this.list) if (b.t === 'home') {
      b.tax = b.pop * HOMES[b.lv].tax * taxK; tax += b.tax; b.dry = {};
      const d = this.drinks(b.lv, b.pop);
      for (const k in d) { if (!d[k]) continue; const f = F[k], over = Math.max(0, f.use + d[k] - f.make); if (over <= 0.01) f.use += d[k]; else if (room(k) && bought + Math.min(d[k], over) <= trade) { bought += Math.min(d[k], over); f.use += d[k]; } else b.dry[k] = 1; }
    }
    this.trade = trade; this.bought = bought;
    let sold = 0, sell = 0, buy = 0; const sk = (this.isle.sell || 1) * (1 + Math.min(4, docks) * 0.1);
    for (const k of ['goods', 'food']) { const f = F[k], x = f.make - f.use; if (x < 0) buy += -x * FLOWS[k].buy; else { const m = Math.min(x, trade - bought - sold); sold += m; sell += m * FLOWS[k].sell * (k === 'food' ? sk : 1 + Math.min(4, docks) * 0.1); f.sold = m; } }
    this.flow = F; this.pop = pop; this.money = { tax, cafe, guest, sell, upkeep: -up, buy: -buy };
    const own = tax + cafe + guest + sell - up - buy, help = Math.max(0, HELP.base + pop * HELP.head - own) * clamp((HELP.to - this.coins) / (HELP.to - HELP.from), 0, 1);
    this.money.help = help; this.net = own + help;
  }
  spare(k) { const f = this.flow[k]; return f.make - f.use + (FLOWS[k].buy && this.coins > 0 ? this.trade - this.bought : 0); }
  // Does this home have `need`? `lv` is the level it would be at.
  has(b, need, lv) {
    const i = this.i(b.x, b.y);
    switch (need) {
      case 'road': return b.link;
      case 'beauty3': return this.beauty[i] >= 3;
      case 'beauty7': return this.beauty[i] >= 7;
      case 'market': case 'school': case 'clinic': case 'theatre': return !!this.cover[need][i];
      default: { if (lv <= b.lv) return !b.dry?.[need]; const now = this.drinks(b.lv, b.pop)[need], then = this.drinks(lv, HOMES[b.lv].cap || 2)[need]; return !b.dry?.[need] && this.spare(need) >= then - now - 0.01; }
    }
  }
  needs(lv) { const n = [...(HOMES[lv]?.needs || [])]; if (this.isle.cold && lv === 2) n.push('power'); if (lv === 4 && this.isle.cold) n.splice(n.indexOf('power'), 1); return n; }
  // [need, met] for everything up to and including level lv
  list4(b, lv) { return this.needs(lv).map((k) => [k, this.has(b, k, lv)]); }

  step(dt) { // dt in game seconds, at most about 1
    this.time += dt; this.count();
    this.coins += (this.net * dt) / 60; if (this.net > 0) this.earn += (this.net * dt) / 60;
    this.feel(dt); const speed = clamp(this.mood / 60, 0.35, 1.5);
    for (const b of this.list) if (b.t === 'home') this.live(b, dt, speed);
    this.fires(dt); this.goals();
    if (this.money.help > 5) { if (!this.helped) { this.helped = 1; this.say('help'); } } else if (this.coins > 400) this.helped = 0;
    if (this.coins < 0) { this.broke += dt; if (this.broke > 1 && !this.warned) { this.warned = 1; this.say('broke'); } if (this.broke > 24 || this.coins < -120) { this.coins = 150; this.broke = 0; this.say('aid'); } } else { this.broke = 0; if (this.coins > 150) this.warned = 0; }
  }
  live(b, dt, speed) {
    b.lack.length = 0;
    for (let l = 1; l <= Math.max(1, b.lv); l++) for (const k of this.needs(l)) if (!this.has(b, k, l)) b.lack.push(k);
    if (b.fire > 0) return;
    const leaving = this.mood < 30;
    if (b.lack.length) {
      b.bad += dt; b.grow = 0;
      if (b.bad > 26) { b.bad = 14; if (b.lv > 1 && !(b.lack.includes('road') || b.lack.includes('water'))) { b.lv--; b.pop = Math.min(b.pop, HOMES[b.lv].cap); this.say('down', { b }); } else if (b.pop > 0) { b.pop = Math.max(0, b.pop - 2); if (!b.pop && b.lv) { b.lv = 0; this.say('down', { b }); } } }
      if (b.lv) return;
    } else b.bad = Math.max(0, b.bad - dt * 2);
    if (!b.lv) { if (!b.lack.length) { b.grow += dt * speed; if (b.grow > 3) { b.lv = 1; b.pop = 1; b.grow = 0; this.say('up', { b }); } } return; }
    b.in = (b.in || 0) + dt * speed * (1 + b.lv * 0.25);
    if (leaving) { if (b.in > 5) { b.in = 0; b.pop = Math.max(1, b.pop - 1); } return; }
    const cap = HOMES[b.lv].cap;
    if (b.pop < cap) { if (b.in > 4) { b.in = 0; if (this.spare('water') >= 1) b.pop++; } return; }
    if (b.lv < 5 && this.mood >= 42 && this.needs(b.lv + 1).every((k) => this.has(b, k, b.lv + 1)) && this.spare('water') >= 1) { b.grow += dt * speed; if (b.grow > 16 + (b.id % 5) * 3) { b.grow = 0; b.lv++; b.pop++; this.say('up', { b }); this.count(); } } else b.grow = Math.max(0, b.grow - dt);
  }
  feel(dt) {
    const why = [], hs = this.list.filter((b) => b.t === 'home' && b.lv), n = hs.length || 1; let m = 60;
    const add = (v, t) => { v = Math.round(v); if (v) { m += v; why.push([t, v]); } };
    if (hs.length) {
      let be = 0, sm = 0, la = 0; for (const b of hs) { const i = this.i(b.x, b.y); be += clamp(this.beauty[i] + this.smoke[i], 0, 8); sm += this.smoke[i]; if (b.lack.length) la++; }
      add(TAX[this.tax].mood, TAX[this.tax].name + ' taxes'); add(Math.min(18, (be / n) * 3.2), 'Pleasant streets'); add(-Math.min(24, (sm / n) * 7), 'Smoke and noise'); add((-45 * la) / n, 'Homes going without');
      if (this.workers > 14) add(-38 * Math.max(0, 1 - this.jobs / this.workers), 'Not enough jobs'); if (this.jobs > 20) add(-12 * Math.max(0, 1 - this.staff), 'Not enough workers');
      if (this.list.some((b) => b.t === 'wonder')) add(8, 'Proud of the landmark'); if (this.scare > 0) add(-8, 'Shaken by a fire'); if (this.coins < 0) add(-10, 'The town is in debt');
    }
    this.scare = Math.max(0, (this.scare || 0) - dt); this.moodWhy = why; this.mood += (clamp(m, 5, 100) - this.mood) * Math.min(1, dt * 0.25);
  }
  fires(dt) {
    for (const b of [...this.list]) if (b.fire > 0) {
      const sta = this.cover.fire[this.i(b.x, b.y)];
      b.fire += sta ? -dt * 0.12 : dt / 48;
      if (b.fire <= 0) { b.fire = 0; this.say('doused', { b, crew: !!sta }); } else if (b.fire >= 1) { this.scare = 90; this.raze(b, 0); this.say('lost', { b }); }
    }
    if (this.pop < 90) return;
    this.fireT -= dt * (this.isle.fire || 1) * clamp(this.list.length / 60, 0.5, 1.6);
    if (this.fireT <= 0) { this.fireT = 110 + Math.random() * 110; const c = this.list.filter((b) => !B[b.t].fixed && b.t !== 'park' && b.t !== 'garden' && b.t !== 'statue' && b.t !== 'well' && b.t !== 'wonder' && b.t !== 'solar' && !b.fire && (b.t !== 'home' || b.lv)); const b = c[(Math.random() * c.length) | 0]; if (b) { b.fire = 0.12; this.say('fire', { b }); } }
  }
  douse(b) { if (!(b.fire > 0)) return false; b.fire -= 0.2; if (b.fire <= 0) { b.fire = 0; this.say('doused', { b }); } return true; }
  goals() {
    if (this.pop > this.peak) { const was = this.peak; this.peak = this.pop;
      for (const t of TIERS) if (t && was < t && this.pop >= t && t > this.known) { const gift = 80 + t * 2; this.coins += gift; this.say('tier', { at: t, gift, news: TYPES.filter((k) => B[k].at === t) }); }
      if (was < this.isle.pop[0] && this.pop >= this.isle.pop[0] && !this.isle.open) this.star(0); if (was < this.isle.pop[1] && this.pop >= this.isle.pop[1] && !this.isle.open) this.star(1); }
    if (!(this.stars & 4) && !this.isle.open) { const w = this.list.find((b) => b.t === 'wonder'); if (w && this.time - w.born > 20) this.star(2); }
  }
  star(k) { if (this.stars & (1 << k)) return; this.stars |= 1 << k; const gift = [400, 900, 0][k]; this.coins += gift; this.say('star', { k, gift }); }
  tally(t) { let c = 0; for (const b of this.list) if (b.t === t) c++; return c; }
  level(l) { let c = 0; for (const b of this.list) if (b.t === 'home' && b.lv >= l) c++; return c; }

  // What building here would mean, for the label beside the ghost.
  judge(t, x, y) {
    const d = B[t], why = this.block(t, x, y); if (why) return { bad: why };
    const cost = this.cost(t); if (this.coins < cost) return { bad: `${Math.ceil(cost - this.coins)} coins short` };
    const o = { homes: [], say: '' }, i = this.i(x, y), fake = { x, y, s: d.s };
    if (d.gives) { const e = this.output(t, x, y); o.gain = Math.round(d.gives[1] * e); o.flow = d.gives[0]; o.say = `+${o.gain} ${o.flow}`; }
    const r = d.serve?.[1] || d.beauty?.[1] || (t === 'cafe' ? 3 : 0); o.r = d.serve ? d.serve[1] : d.beauty ? d.beauty[1] : 0;
    if (t === 'cafe') o.r = 3;
    if (r) { const k = d.serve?.[0]; for (const b of this.list) if (b.t === 'home' && Town.within(fake, b, o.r) && (!k || !this.cover[k][this.i(b.x, b.y)])) o.homes.push(b);
      const H = `${o.homes.length} home${o.homes.length === 1 ? '' : 's'}`; if (k) o.say = o.homes.length ? `Reaches ${H}` : 'No new homes in reach'; else if (t === 'cafe') o.say = `${o.homes.reduce((s, b) => s + b.pop, 0)} customers`; else o.say = `Beauty for ${H}`; }
    if (d.smoke) { o.smoke = d.smoke[1]; const h = this.list.filter((b) => b.t === 'home' && Town.within(fake, b, d.smoke[1])); if (h.length) { o.warn = `Smoke on ${h.length} home${h.length === 1 ? '' : 's'}`; o.sad = h; } }
    if (t === 'home') { const q = this.beauty[i]; o.say = `Beauty ${Math.max(0, Math.round(q))}`; if (this.smoke[i] > 0.5) o.warn = 'Smoky here'; }
    if (t === 'guest') o.say = `About ${Math.round(clamp(8 + this.beauty[i] * 7, 4, 70))} coins a minute`;
    if (!this.roadside({ x, y, s: d.s }).some(([j]) => this.linked[j]) && t !== 'park' && t !== 'statue' && t !== 'garden') o.warn = o.warn || 'No road here yet';
    return o;
  }

  // ---- saving ----------------------------------------------------------------------------
  save() {
    const roads = [], gone = []; for (let i = 0; i < this.road.length; i++) { if (this.road[i]) roads.push(b36(i, 3)); else if (this.gone[i] && !this.on[i] && this.w.f[i] === TREE) gone.push(b36(i, 3)); }
    return { c: Math.round(this.coins), x: this.tax, t: Math.round(this.time), k: this.peak, s: this.stars, p: this.pop, m: Math.round(this.mood), l: this.lesson, a: this.ask, q: this.asked, r: roads.join(''), g: gone.join(''),
      b: this.list.slice(1).map((b) => TYPES.indexOf(b.t).toString(36) + b36(this.i(b.x, b.y), 3) + b.lv + b36(b.pop, 2)).join('') };
  }
  load(s) {
    this.coins = s.c; this.tax = s.x ?? 1; this.time = s.t || 0; this.peak = s.k || 0; this.stars = s.s || 0; this.mood = s.m || 60; this.lesson = s.l || 0; this.ask = s.a || null; this.asked = s.q || 0;
    for (let k = 0; k < s.r.length; k += 3) { const i = parseInt(s.r.substr(k, 3), 36); this.road[i] = 1; this.gone[i] = 1; }
    for (let k = 0; k < (s.g || '').length; k += 3) this.gone[parseInt(s.g.substr(k, 3), 36)] = 1;
    for (let k = 0; k < s.b.length; k += 7) { const t = TYPES[parseInt(s.b[k], 36)], i = parseInt(s.b.substr(k + 1, 3), 36); if (!t || !B[t] || this.on[i]) continue; this.put(t, i % this.n, (i / this.n) | 0, { lv: +s.b[k + 4], pop: parseInt(s.b.substr(k + 5, 2), 36), born: -99 }); }
  }
}
