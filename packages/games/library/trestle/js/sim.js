// The rules of Trestle: what a bridge is made of, where it may be built, and what happens when
// something drives over it. Nothing here knows about the page, so it runs from Node as well.
//
// One unit is one square of the building grid, about two metres. A design is a list of pieces,
// [x1, y1, x2, y2, material], whose ends are whole numbers; pieces that share an end are bolted
// together there. Every piece is a stiff spring between two joints: it is only ever pulled or
// pushed along its length, and it breaks when that is more than its material can take. `give` is how
// much it stretches before then. The deck is strong on purpose: a bridge should fail in its frame,
// where there is something to think about, so what the deck minds is being left to sag (see FOLD).
export const MATS = {
  d: { name: 'Deck', word: 'deck', max: 2.3, cost: 180, weight: 1.3, strength: 600, give: .0216 },
  t: { name: 'Timber', word: 'timber', max: 3, cost: 90, weight: .6, strength: 130, give: .009 },
  s: { name: 'Steel', word: 'steel beam', max: 4, cost: 230, weight: 1.1, strength: 480, give: .0055 },
  c: { name: 'Cable', word: 'cable', max: 12, cost: 60, weight: .16, strength: 300, give: .012, slack: true },
};
// bodies: weight, half length, bottom and top above the axles, wheels [x, radius]; x runs forward.
export const RIDES = {
  pickup: { name: 'pickup', speed: 3.4, bodies: [{ w: 45, l: 1.15, lo: -.05, hi: .62, wheels: [[-.72, .25], [.74, .25]] }] },
  van: { name: 'van', speed: 3.3, bodies: [{ w: 70, l: 1.3, lo: -.05, hi: 1.12, wheels: [[-.8, .27], [.84, .27]] }] },
  bus: { name: 'bus', speed: 3.1, bodies: [{ w: 110, l: 2.35, lo: -.02, hi: 1.35, wheels: [[-1.4, .32], [1.5, .32]] }] },
  lorry: { name: 'lorry', speed: 2.9, bodies: [{ w: 150, l: 2.1, lo: .05, hi: 1.4, wheels: [[-1.45, .33], [-.7, .33], [1.45, .33]] }] },
  tanker: { name: 'tanker', speed: 2.8, bodies: [{ w: 60, l: 1.05, lo: .05, hi: 1.35, wheels: [[-.6, .33], [.66, .33]], hitch: -.55 }, { w: 150, l: 2.1, lo: .25, hi: 1.35, wheels: [[-1.55, .33], [-.8, .33]], hitch: 1.55 }] },
  train: { name: 'train', speed: 2.8, bodies: [{ w: 170, l: 1.9, lo: .05, hi: 1.3, wheels: [[-1.3, .3], [-.45, .3], [.45, .3], [1.3, .3]], hitch: -2.12 }, ...[0, 1].map((i) => ({ w: 100, l: 1.7, lo: .05, hi: 1.05, wheels: [[-1.15, .27], [1.15, .27]], hitch: 1.9, tail: i ? 0 : -1.9 }))] },
};
// A road is not a rope: it folds where two stretches of deck turn this far against each other (FOLD),
// or one turns this far from how it was laid (BEND), both as sines. A frame of triangles comes nowhere near.
const FOLD = .16, BEND = .24;
export const G = 10, STEP = 1 / 960, MARGIN = 3.2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), hyp = Math.hypot;

// ---------------------------------------------------------------- the ground of a level

// Height of the ground at x; `line` runs from left to right.
export function height(line, x) {
  if (x <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) { const [a, b] = line[i - 1], [c, d] = line[i]; if (x <= c) return c === a ? Math.max(b, d) : b + (d - b) * (x - a) / (c - a); }
  return line[line.length - 1][1];
}
export const cost = (design) => Math.round(design.reduce((n, p) => n + MATS[p[4]].cost * hyp(p[2] - p[0], p[3] - p[1]), 0) / 10) * 10;
export const same = (p, q) => (p[0] === q[0] && p[1] === q[1] && p[2] === q[2] && p[3] === q[3]) || (p[0] === q[2] && p[1] === q[3] && p[2] === q[0] && p[3] === q[1]);
// A beam may lie along a deck piece, to stiffen it; otherwise one piece to a line.
export const clash = (p, q) => (p[4] === 'd') === (q[4] === 'd') && same(p, q);
export const isAnchor = (level, x, y) => level.anchors.some((a) => a[0] === x && a[1] === y);

// May a joint stand here? Anchors always; otherwise clear of the ground, the water and the boats' way.
export function openAt(level, x, y) {
  if (isAnchor(level, x, y)) return true;
  if (y < level.water + .5 || y > level.top || x < level.x0 || x > level.x1) return false;
  if (level.towers?.some((t) => x === t[0] && y >= height(level.line, x) && y <= t[1])) return false;
  return y > height(level.line, x) + .3 && !boatAt(level, x, y);
}
const boatAt = (level, x, y) => level.boats?.some((b) => x > b.x - b.w / 2 && x < b.x + b.w / 2 && y < b.h);
// Why a piece may not go here, or '' if it may.
export function refuse(level, p) {
  const [x1, y1, x2, y2, m] = p, len = hyp(x2 - x1, y2 - y1);
  if (!len) return 'short';
  if (len > MATS[m].max + 1e-6) return 'long';
  if (!openAt(level, x1, y1) || !openAt(level, x2, y2)) return 'ground';
  if (m === 'd' && Math.abs(y2 - y1) > Math.abs(x2 - x1) * .75) return 'steep';
  for (let i = 1, n = Math.ceil(len * 5); i < n; i++) {
    const x = x1 + (x2 - x1) * i / n, y = y1 + (y2 - y1) * i / n;
    if (y < height(level.line, x) - .12) return 'ground';
    if (boatAt(level, x, y)) return 'boat';
  }
  return '';
}
// Is there an unbroken road from one bank to the other?
export function roadGap(level, design) {
  const next = new Map(), k = (x, y) => x + ',' + y; for (const p of design) if (p[4] === 'd') for (const [a, b] of [[k(p[0], p[1]), k(p[2], p[3])], [k(p[2], p[3]), k(p[0], p[1])]]) next.set(a, [...(next.get(a) || []), b]);
  const seen = new Set([k(...level.from)]), todo = [...seen]; while (todo.length) for (const n of next.get(todo.pop()) || []) if (!seen.has(n)) { seen.add(n); todo.push(n); }
  return !seen.has(k(...level.to));
}

// ---------------------------------------------------------------- a test drive

export class Sim {
  constructor(level, design, { rides = level.rides } = {}) {
    this.level = level; this.t = 0; this.events = []; this.over = null; this.first = null; this.line = level.line;
    const at = new Map(), cap = design.length * 4 + 8, F = () => new Float64Array(cap);
    this.n = 0; for (const k of ['x', 'y', 'vx', 'vy', 'fx', 'fy', 'mass', 'float']) this[k] = F(); this.fixed = new Uint8Array(cap); this.wet = new Uint8Array(cap); this.loose = new Uint8Array(cap);
    const node = (x, y) => { const k = x + ',' + y; if (!at.has(k)) { const i = this.n++; at.set(k, i); this.x[i] = x; this.y[i] = y; this.fixed[i] = +isAnchor(level, x, y); } return at.get(k); };
    // f: the force now; load: the same as a share of strength, evened out; peak: its highest.
    this.parts = design.map((p, i) => { const m = MATS[p[4]], a = node(p[0], p[1]), b = node(p[2], p[3]), len = hyp(p[2] - p[0], p[3] - p[1]); return this.part(a, b, len, p[4], i); });
    this.home = this.n; this.decks = this.parts.filter((p) => p.m === 'd'); for (const p of this.decks) p.next = this.decks.filter((q) => q !== p && (q.a === p.a || q.b === p.b || q.a === p.b || q.b === p.a)); // the road on either side
    for (const p of this.parts) this.weigh(p, 1);
    this.rides = rides.map((kind, i) => this.ride(kind, i)); let x = level.from[0] - 3.2;
    for (const r of this.rides) for (const b of r.bodies) { b.x = x - b.spec.l; b.y = level.from[1] + b.spec.wheels[0][1]; x = b.x - b.spec.l - (r.bodies.at(-1) === b ? level.gap || 5 : .35); this.seat(b); }
    this.done = 0; this.max = 0;
  }
  part(a, b, len, m, i) { const M = MATS[m]; return { a, b, len, m, i, k: M.strength / (M.give * len), s: M.strength, slack: !!M.slack, next: [], turn: 0, fold: 0, hard: 0, f: 0, load: 0, peak: 0, push: 0, dead: false, half: 0, w: M.weight * len, bent: false, ux: (this.x[b] - this.x[a]) / len, uy: (this.y[b] - this.y[a]) / len }; }
  weigh(p, k) { for (const n of [p.a, p.b]) { this.mass[n] += k * (p.w / 2 / G + .06); this.float[n] += k * p.w / 2 * (p.m === 't' ? 1.35 : p.m === 'd' ? 1.12 : .25); } }
  ride(kind, i) { const spec = RIDES[kind]; return { kind, spec, i, state: 'wait', bodies: spec.bodies.map((s) => ({ spec: s, x: 0, y: 0, a: 0, vx: 0, vy: 0, w: 0, m: s.w / G * .86, inertia: s.w / G * .86 * (4 * s.l * s.l + (s.hi - s.lo) ** 2) / 12, wet: 0, wheels: s.wheels.map(([x, r]) => ({ lx: x, r, x: 0, y: 0, vx: 0, vy: 0, m: s.w / G * .14 / s.wheels.length, load: s.w / s.wheels.length, spin: 0, on: false })) })), stuck: 0 }; }
  seat(b) { for (const w of b.wheels) { w.x = b.x + w.lx; w.y = b.y; w.vx = w.vy = 0; } }

  // Run for `dt` seconds.
  run(dt) { this.owe = (this.owe || 0) + dt; while (this.owe >= STEP && !this.stop) { this.step(); this.owe -= STEP; } }

  step() {
    const { x, y, vx, vy, fx, fy, mass, fixed, n, parts } = this, h = STEP; this.t += h; const g = G * Math.min(1, this.t / .8), water = this.level.water;
    for (let i = 0; i < n; i++) { fx[i] = 0; fy[i] = -mass[i] * g; }
    for (const p of parts) {
      if (p.dead) continue; const a = p.a, b = p.b, dx = x[b] - x[a], dy = y[b] - y[a], d = Math.sqrt(dx * dx + dy * dy) || 1e-9, ux = dx / d, uy = dy / d;
      let f = p.k * (d - p.len); if (p.slack && f < 0) f = 0; const c = f || !p.slack ? p.damp || (p.damp = .16 * Math.sqrt(p.k * Math.min(mass[a], mass[b]))) : 0;
      const F = f + c * ((vx[b] - vx[a]) * ux + (vy[b] - vy[a]) * uy); fx[a] += F * ux; fy[a] += F * uy; fx[b] -= F * ux; fy[b] -= F * uy;
      p.f = f; let l = Math.abs(f) / p.s; if (p.m === 'd' && !p.half) { p.turn = (p.ux * uy - p.uy * ux); let t = Math.abs(p.turn) / BEND; p.fold = y[b] < y[a] ? 1 : 0; for (const q of p.next) if (!q.dead) { const u = Math.abs(p.turn - q.turn) / FOLD; if (u > t) { t = u; p.fold = q.a === b || q.b === b ? 1 : 0; } } p.hard = Math.max(p.hard, p.load > 1 ? 0 : l); p.bent = t > l; if (p.bent) l = t; } p.load += (l - p.load) * .06; if (p.load > p.peak) { p.peak = p.load; p.push = f < 0 ? 1 : 0; } if (p.load > 1 && !p.half) this.snap(p);
    }
    for (const r of this.rides) this.drive(r, g, h);
    const air = 1 - .22 * h, wetK = 1 - 3.4 * h;
    for (let i = 0; i < this.n; i++) {
      if (fixed[i]) { vx[i] = vy[i] = 0; continue; }
      if (y[i] < water) { fy[i] += this.float[i] * Math.min(1, (water - y[i]) * 3) * g / G; vx[i] *= wetK; vy[i] *= wetK; if (!this.wet[i]) { this.wet[i] = 1; if (vy[i] < -2) this.events.push({ type: 'splash', x: x[i], big: .35 + mass[i], v: -vy[i] }); } }
      if (this.loose[i] || this.first) this.bump(i);
      vx[i] = (vx[i] + fx[i] / mass[i] * h) * air; vy[i] = (vy[i] + fy[i] / mass[i] * h) * air; x[i] += vx[i] * h; y[i] += vy[i] * h;
    }
    if (this.over) return;
    if (this.rides.every((r) => r.state === 'across')) this.end(true);
    else { const bad = this.rides.find((r) => r.state === 'fell' || r.state === 'stuck'); if (bad) this.end(false, bad.state, bad); else if (this.t > 90) this.end(false, 'stuck', this.rides.find((r) => r.state !== 'across')); }
  }
  end(won, why = '', ride = null) { this.over = { won, why, ride, t: this.t }; this.events.push({ type: won ? 'won' : 'lost', why }); }

  // A piece breaks in the middle, and each half goes on hanging from its joint.
  snap(p) {
    const push = p.f < 0, x = (this.x[p.a] + this.x[p.b]) / 2, y = (this.y[p.a] + this.y[p.b]) / 2; p.dead = true; this.weigh(p, -1);
    const e = { type: 'snap', i: p.i, m: p.m, push, bent: !!p.bent, end: p.fold, x, y, t: this.t, len: p.len }; if (!this.first) { this.first = e; } this.events.push(e); p.damp = 0;
    for (const n of [p.a, p.b]) {
      const c = this.n++; this.x[c] = x + (this.x[n] - x) * .04; this.y[c] = y + (this.y[n] - y) * .04; this.vx[c] = (this.vx[p.a] + this.vx[p.b]) / 2 + (n === p.a ? -.5 : .5); this.vy[c] = (this.vy[p.a] + this.vy[p.b]) / 2 + (push ? .9 : -.3); this.loose[c] = 1;
      const q = this.part(n, c, p.len * .48, p.m, p.i); q.half = n === p.a ? 1 : 2; q.k *= .5; this.weigh(q, 1); this.mass[n] = Math.max(this.mass[n], .04); this.parts.push(q);
    }
    this.decks = this.parts.filter((q) => q.m === 'd' && !q.dead);
    for (const q of this.parts) q.damp = 0;
  }
  // Loose ends come to rest on the ground.
  bump(i) {
    const { x, y, vx, vy, fx, fy, mass } = this, q = this.under(x[i], y[i]); if (!q) return; const m = mass[i], d = Math.min(q.d, .3);
    const vn = vx[i] * q.nx + vy[i] * q.ny, vt = -vx[i] * q.ny + vy[i] * q.nx, N = Math.max(0, m * (9000 * d - 60 * vn)); const T = clamp(-vt * m * 80, -N * .6, N * .6); fx[i] += N * q.nx - T * q.ny; fy[i] += N * q.ny + T * q.nx;
  }
  // How deep a point is in the ground, and the shortest way out.
  under(px, py) {
    const l = this.line; if (py >= height(l, px)) return null; let best = null;
    for (let i = 1; i < l.length; i++) { const ax = l[i - 1][0], ay = l[i - 1][1], dx = l[i][0] - ax, dy = l[i][1] - ay, t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1), ex = ax + dx * t - px, ey = ay + dy * t - py, d = hyp(ex, ey); if (!best || d < best.d) { const s = hyp(dx, dy); best = { d, nx: -dy / s, ny: dx / s }; } }
    return best;
  }

  // ---------------------------------------------------------------- what drives over it

  drive(r, g, h) {
    const { bodies, spec } = r, L = this.level, lead = bodies[0];
    if (r.state === 'wait' && this.t > 1.1) r.state = 'go';
    const want = r.state === 'wait' ? 0 : spec.speed, ahead = this.rides[r.i - 1], held = ahead && ahead.state !== 'across' && ahead.bodies.at(-1).x - ahead.bodies.at(-1).spec.l - lead.x - lead.spec.l < 1.2;
    const wheels = bodies.reduce((n, b) => n + b.wheels.length, 0);
    for (const b of bodies) {
      const s = b.spec, c = Math.cos(b.a), sn = Math.sin(b.a); let fx = 0, fy = -b.m * g, tq = 0;
      const push = (px, py, ax, ay) => { fx += ax; fy += ay; tq += (px - b.x) * ay - (py - b.y) * ax; };
      const W = s.w / b.wheels.length, ks = W / .07, cs = 2 * .42 * Math.sqrt(ks * b.m / b.wheels.length), kl = W / .012, cl = 2 * .5 * Math.sqrt(kl * .14 * b.m / b.wheels.length + 1);
      for (const w of b.wheels) {
        const mx = b.x + w.lx * c - .07 * -sn, my = b.y + w.lx * sn + .07 * c, dx = w.x - mx, dy = w.y - my, mvx = b.vx - b.w * (my - b.y), mvy = b.vy + b.w * (mx - b.x), rvx = w.vx - mvx, rvy = w.vy - mvy;
        const along = dx * c + dy * sn, down = -dx * sn + dy * c, va = rvx * c + rvy * sn, vd = -rvx * sn + rvy * c;
        const fa = -kl * along - cl * va, fd = clamp(-ks * down - cs * vd, -W * 9, W * 9), ax = fa * c - fd * sn, ay = fa * sn + fd * c;
        push(mx, my, -ax, -ay); let ox = ax, oy = ay - w.m * g;
        const q = this.touch(w.x, w.y, w.r); w.on = !!q;
        if (q) {
          const kc = W / .035, cc = 1.1 * Math.sqrt(kc * (w.m + .3)); let gvx = 0, gvy = 0; const p = q.part, j = q.t; if (p) { gvx = this.vx[p.a] * (1 - j) + this.vx[p.b] * j; gvy = this.vy[p.a] * (1 - j) + this.vy[p.b] * j; }
          const vn = (w.vx - gvx) * q.nx + (w.vy - gvy) * q.ny, tx = q.ny, ty = -q.nx, vt = (w.vx - gvx) * tx + (w.vy - gvy) * ty, N = clamp(kc * q.d - cc * vn, 0, W * 7);
          const T = clamp((held ? 0 : want) - vt, -1, 1) * Math.min(1.15 * N, spec.bodies.reduce((n, q) => n + q.w, 0) * .75 / wheels * (r.state === 'wait' ? 3 : 1)), Fx = N * q.nx + T * tx, Fy = N * q.ny + T * ty; ox += Fx; oy += Fy; w.spin += vt * h / w.r;
          if (p) { this.fx[p.a] -= Fx * (1 - j); this.fy[p.a] -= Fy * (1 - j); this.fx[p.b] -= Fx * j; this.fy[p.b] -= Fy * j; }
        } else w.spin += want * h / w.r * .6;
        if (w.y < L.water) { w.vx *= 1 - 2 * h; w.vy *= 1 - 3 * h; }
        w.vx += ox / w.m * h; w.vy += oy / w.m * h;
      }
      // The bodywork itself only touches things once something has gone wrong.
      if (this.first || Math.abs(b.a) > .5) for (const [lx, ly] of [[-s.l, s.lo], [s.l, s.lo], [-s.l, s.hi], [s.l, s.hi]]) {
        const px = b.x + lx * c - ly * sn, py = b.y + lx * sn + ly * c, q = this.touch(px, py, .06); if (!q) continue;
        const pvx = b.vx - b.w * (py - b.y), pvy = b.vy + b.w * (px - b.x), vn = pvx * q.nx + pvy * q.ny, vt = pvx * q.ny - pvy * q.nx, N = clamp(s.w / .06 * q.d - s.w * .5 * vn, 0, s.w * 6), T = clamp(-vt * s.w * .4, -N * .5, N * .5), Fx = N * q.nx + T * q.ny, Fy = N * q.ny - T * q.nx;
        push(px, py, Fx, Fy); if (vn < -2.5 && this.t - (b.hit || 0) > .3) { b.hit = this.t; this.events.push({ type: 'crash', x: px, y: py, v: -vn }); }
        if (q.part) { const p = q.part, j = q.t; this.fx[p.a] -= Fx * (1 - j); this.fy[p.a] -= Fy * (1 - j); this.fx[p.b] -= Fx * j; this.fy[p.b] -= Fy * j; }
      }
      const deep = L.water - (b.y + s.lo); if (deep > 0) { if (!b.wet) { b.wet = this.t; this.events.push({ type: 'splash', x: b.x, big: 1 + s.w / 60, v: -b.vy }); } const k = clamp(deep / (s.hi - s.lo), 0, 1); fy += s.w * .8 * k * g / G; const dr = 1 - 3.2 * k * h; b.vx *= dr; b.vy *= dr; b.w *= dr; }
      b.f = [fx, fy, tq];
    }
    // Couplings: a short stiff bar between two bodies.
    for (let i = 1; i < bodies.length; i++) {
      const A = bodies[i - 1], B = bodies[i], la = i > 1 ? A.spec.tail : A.spec.hitch, lb = B.spec.hitch, ax = A.x + la * Math.cos(A.a), ay = A.y + la * Math.sin(A.a), bx = B.x + lb * Math.cos(B.a), by = B.y + lb * Math.sin(B.a), k = 9000, c = 120;
      const X = (bx - ax) * k + (B.vx - B.w * (by - B.y) - A.vx + A.w * (ay - A.y)) * c, Y = (by - ay) * k + (B.vy + B.w * (bx - B.x) - A.vy - A.w * (ax - A.x)) * c;
      A.f[0] += X; A.f[1] += Y; A.f[2] += (ax - A.x) * Y - (ay - A.y) * X; B.f[0] -= X; B.f[1] -= Y; B.f[2] -= (bx - B.x) * Y - (by - B.y) * X;
    }
    let low = false, all = true;
    for (const b of bodies) {
      b.vx += b.f[0] / b.m * h; b.vy += b.f[1] / b.m * h; b.w += b.f[2] / b.inertia * h; b.x += b.vx * h; b.y += b.vy * h; b.a += b.w * h; for (const w of b.wheels) { w.x += w.vx * h; w.y += w.vy * h; }
      if (b.y < Math.min(L.from[1], L.to[1]) - 3.4 && b.y < this.deckLow() - 2 || b.wet) low = true; if (b.x - b.spec.l < L.to[0] + 1) all = false;
    }
    if (r.state === 'go') {
      if (low) { r.state = 'fell'; this.events.push({ type: 'fell' }); } else if (all) { r.state = 'across'; this.done++; this.events.push({ type: 'across', kind: r.kind, x: lead.x }); }
      else if (!held && Math.abs(lead.vx) < .25 && this.t > 3) { r.stuck += h; if (r.stuck > 5) r.state = 'stuck'; } else r.stuck = Math.max(0, r.stuck - h);
    }
  }
  deckLow() { if (this.low === undefined) { this.low = Math.min(this.level.from[1], this.level.to[1]); for (const p of this.parts) if (p.m === 'd') this.low = Math.min(this.low, this.y[p.a], this.y[p.b]); } return this.low; }

  // The deepest contact of a circle with the road or the ground.
  touch(px, py, r) {
    let best = null; const { x, y } = this;
    for (const p of this.decks) {
      const ax = x[p.a], ay = y[p.a], bx = x[p.b], by = y[p.b]; if ((px + r < ax && px + r < bx) || (px - r > ax && px - r > bx) || (py - r > ay && py - r > by) || (py + r < ay && py + r < by)) continue;
      const dx = bx - ax, dy = by - ay, t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1), ex = px - ax - dx * t, ey = py - ay - dy * t, d = hyp(ex, ey); if (d < r && (!best || r - d > best.d)) best = { d: r - d, nx: ex / (d || 1), ny: ey / (d || 1), part: p, t };
    }
    const l = this.line; if (py - r < height(l, px) || py - r < Math.max(height(l, px - r), height(l, px + r))) {
      const u = this.under(px, py); if (u) { if (!best || u.d + r > best.d) best = { d: Math.min(u.d + r, r * 2), nx: u.nx, ny: u.ny }; }
      else for (let i = 1; i < l.length; i++) { const ax = l[i - 1][0], ay = l[i - 1][1], dx = l[i][0] - ax, dy = l[i][1] - ay; if (px + r < ax || px - r > ax + dx) continue; const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1), ex = px - ax - dx * t, ey = py - ay - dy * t, d = hyp(ex, ey); if (d < r && (!best || r - d > best.d)) best = { d: r - d, nx: ex / (d || 1), ny: ey / (d || 1) }; }
    }
    return best;
  }
}

// Drive every ride over a design at once and say how it went.
export function trial(level, design, opt) { const s = new Sim(level, design, opt); while (!s.over) s.step(); return { won: s.over.won, why: s.over.why, first: s.first, t: s.t, cost: cost(design), peaks: s.parts.slice(0, design.length).map((p) => p.peak), sim: s }; }
