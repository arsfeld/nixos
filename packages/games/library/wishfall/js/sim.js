/* The rules and the physics. No drawing, no sound: it reports what happened through `ev`. */
const G = 120, LAUNCH = 110, BALL = 1.65, BOUNCE = .72, STEP = 1 / 240, MOUTH = [50, 9], BARREL = 9, MOON_Y = 136.5, MOON_R = 8.8;
const BLOOM = 17; // how far the panda's charm reaches
const POINTS = [10, 100, 50, 500];

class Sim {
  constructor(level, companion, seed = Date.now()) {
    this.level = level; this.by = companion; this.R = rng(seed);
    this.pegs = buildBoard(level);
    this.wells = (level.wells || []).map(w => ({ a: [w[0], w[1]], b: [w[2], w[3]] }));
    this.planets = (level.planets || []).map(p => ({ x: p[0], y: p[1], r: p[2], pull: p[3] }));
    this.streams = (level.streams || []).map(a => ({ x: a[0], y: a[1], w: a[2], h: a[3], fx: a[4], fy: a[5] }));
    this.arms = (level.arms || []).map((a, i) => ({ x: a[0], y: a[1], len: a[2], w: a[3], a: i * 1.1, r: 1.3 }));
    this.drums = (level.drums || []).map(d => ({ x: d[0], y: d[1], r: d[2], n: 0 }));
    this.g = G * (level.g || 1); this.falls = []; this.howl = 0; this.mx = 50;
    this.wishes = level.w; this.score = 0; this.balls = []; this.time = 0; this.ev = [];
    this.targets = this.pegs.filter(p => p.kind === 1).length; this.left = this.targets;
    this.shot = null; this.shots = 0; this.best = 0; this.breach = 0; this.lode = 0; this.beats = 0; this.caught = 0;
    const dust = this.pegs.filter(p => p.kind === 0 && !p.bar && !p.slide && p.y > 40 && p.y < 118);
    for (let i = 0; i < 2 && dust.length; i++) {
      // keep the two charms on opposite halves so that one good shot rarely takes both
      const side = dust.filter(p => i ? p.x > 50 : p.x <= 50), from = side.length ? side : dust;
      const c = from[this.R() * from.length | 0]; c.kind = 2; c.r = 2.35; dust.splice(dust.indexOf(c), 1);
    }
    this.wander();
  }
  wander() {
    for (const p of this.pegs) if (p.kind === 3 && !p.lit) { p.kind = 0; p.r = 2.05; }
    const c = this.pegs.filter(p => p.kind === 0 && !p.bar && !p.lit && !p.gone);
    if (c.length) { const p = c[this.R() * c.length | 0]; p.kind = 3; p.r = 2.35; this.ev.push({ e: 'wander', p }); }
  }
  get glow() { const f = 1 - this.left / this.targets; return this.left <= 2 ? 8 : f >= .75 ? 5 : f >= .5 ? 3 : f >= .25 ? 2 : 1; }
  moonX() { return this.mx; }
  get moonR() { return this.shot && this.shot.howl ? MOON_R * 1.4 : MOON_R; }
  /* the moon keeps its own slow swing unless the wolf has called it to the falling star */
  swing(h) {
    let to = 50 + Math.sin(this.time * .85) * 38, v = 60; const s = this.shot;
    if (s && s.howl && this.balls.length) { const b = this.balls.reduce((a, c) => c.y > a.y ? c : a); to = Math.max(10, Math.min(90, b.x + b.vx * .12)); v = 75; }
    this.mx += Math.max(-v * h, Math.min(v * h, to - this.mx));
  }
  /* how far a flower is open, 0 to 1. Below one half a star falls past it. */
  open(p) { return !p.blink || p.lit ? 1 : Math.max(0, Math.min(1, .5 + 2.2 * (Math.sin(this.time / p.blink.t * 6.2832 + p.blink.a) + .25))); }
  static muzzle(a) { return [MOUTH[0] + Math.sin(a) * BARREL, MOUTH[1] + Math.cos(a) * BARREL]; }
  fire(a) {
    if (this.shot || this.wishes <= 0) return false;
    this.wishes--; this.shots++;
    const [x, y] = Sim.muzzle(a);
    this.shot = { hits: 0, targets: 0, pts: 0, t: 0, gave: 0, moon: false, lode: this.lode > 0, wells: 0, longest: 0, echo: 0, a, silk: null, threads: 0, howl: this.howl > 0 };
    if (this.howl > 0) this.howl--; for (const d of this.drums) d.n = 0;
    if (this.lode > 0) this.lode--;
    this.balls = [this.ball(x, y, Math.sin(a) * LAUNCH, Math.cos(a) * LAUNCH)];
    this.ev.push({ e: 'fire', x, y, a });
    return true;
  }
  ball(x, y, vx, vy, twin = false) { return { x, y, vx, vy, twin, well: 0, slow: 0, since: 0, hits: 0, a: 0 }; }
  /* throw a star that is being held in mid-air: the octopus's power */
  toss(a) {
    const b = this.held; if (!b) return false; this.held = null; b.vx = Math.sin(a) * LAUNCH; b.vy = Math.cos(a) * LAUNCH; b.since = 0; b.slow = 0; this.shot.t = 0;
    this.ev.push({ e: 'fire', x: b.x, y: b.y, a }); return true;
  }
  /* kick toward a point: the heron's power */
  beat(tx, ty) {
    if (this.beats <= 0 || !this.balls.length) return false;
    this.beats--;
    for (const b of this.balls) { let dx = tx - b.x, dy = ty - b.y; const d = Math.hypot(dx, dy) || 1; b.vx = dx / d * 100; b.vy = dy / d * 100 - 12; this.ev.push({ e: 'beat', x: b.x, y: b.y, dx: dx / d, dy: dy / d }); }
    return true;
  }
  step(h = STEP) {
    this.time += h;
    this.swing(h);
    for (const p of this.pegs) if (p.orbit && (!p.gone || p.kind === 1)) { p.orbit.a += p.orbit.w * h; p.x = p.orbit.x + Math.cos(p.orbit.a) * p.orbit.r; p.y = p.orbit.y + Math.sin(p.orbit.a) * p.orbit.r; }
    for (const p of this.pegs) if (p.slide && !p.gone) { p.slide.t += h; p.x = p.slide.x + Math.sin(p.slide.t * p.slide.w) * p.slide.a; }
    for (const a of this.arms) a.a += a.w * h;
    if (!this.shot || this.held) return;
    this.shot.t += h;
    for (const b of this.balls) this.move(b, h);
    this.balls = this.balls.filter(b => !b.dead);
    this.drop(h);
    if (!this.balls.length && !this.falls.length) this.settle();
  }
  /* icicles on their way down: each wakes up to three stars, then breaks */
  drop(h) {
    for (const f of this.falls) {
      f.vy += this.g * 1.2 * h; f.y += f.vy * h; f.since = 0; if (f.y > H + 6) f.dead = true;
      for (const p of this.pegs) {
        if (f.dead) break; if (p.lit || p.gone || p.kind === 2 || this.open(p) < .5) continue;
        const d = p.bar ? segDist(f.x, f.y, p)[0] : Math.hypot(p.x - f.x, p.y - f.y); if (d > p.r + 1.6) continue;
        this.touch(f, p, true); if (++f.n >= 3) { f.dead = true; this.ev.push({ e: 'shatter', x: f.x, y: f.y }); }
      }
    }
    this.falls = this.falls.filter(f => !f.dead);
  }
  force(b) {
    let ax = 0, ay = this.g;
    if (!this.shot || this.shot.t < 9) for (const s of this.streams) if (b.x > s.x && b.x < s.x + s.w && b.y > s.y && b.y < s.y + s.h) { ax += s.fx; ay += s.fy; }
    if (!(b.free > 0)) for (const q of this.planets) { const dx = q.x - b.x, dy = q.y - b.y, d = Math.hypot(dx, dy); if (d < q.pull) { const f = 170 * (1 - d / q.pull); ax += dx / d * f; ay += dy / d * f; } }
    return [ax, ay];
  }
  move(b, h) {
    let [ax, ay] = this.force(b);
    if (this.shot.lode && this.shot.t < 18) {
      let best = 34, t = null;
      for (const p of this.pegs) if (p.kind === 1 && !p.lit) { const d = Math.hypot(p.x - b.x, p.y - b.y); if (d < best) { best = d; t = p; } }
      if (t) { ax += (t.x - b.x) / best * 150; ay += (t.y - b.y) / best * 150; }
    }
    b.vx += ax * h; b.vy += ay * h;
    const sp = Math.hypot(b.vx, b.vy); if (sp > 190) { b.vx *= 190 / sp; b.vy *= 190 / sp; }
    b.x += b.vx * h; b.y += b.vy * h; b.a += b.vx * h * .2; b.since += h; b.well -= h; b.free = (b.free || 0) - h;
    if (b.x < BALL) { b.x = BALL; if (b.vx < 0) { b.vx *= -BOUNCE; this.ev.push({ e: 'wall', x: 0, y: b.y, v: sp }); } }
    if (b.x > W - BALL) { b.x = W - BALL; if (b.vx > 0) { b.vx *= -BOUNCE; this.ev.push({ e: 'wall', x: W, y: b.y, v: sp }); } }
    if (b.y < BALL && b.vy < 0) { b.y = BALL; b.vy *= -BOUNCE; }
    for (const p of this.pegs) {
      if (p.gone || p.blink && this.open(p) < .5) continue;
      let px = p.x, py = p.y, d;
      if (p.bar) { if (Math.abs(b.x - p.x) > 12 || Math.abs(b.y - p.y) > 12) continue;[d, px, py] = segDist(b.x, b.y, p); }
      else { const dx = b.x - px, dy = b.y - py; if (dx > 6 || dx < -6 || dy > 6 || dy < -6) continue; d = Math.hypot(dx, dy); }
      const min = p.r + BALL;
      if (d >= min) continue;
      if (b.heavy > 0 && !p.bar) { if (!p.lit) { b.heavy--; this.touch(b, p, true); if (this.held) return; } continue; }
      if (b.spring > 0 && !p.lit) { b.spring--; this.reflect(b, px, py, d, min, 1, 88); this.ev.push({ e: 'spring', x: px, y: py }); } else this.reflect(b, px, py, d, min);
      this.touch(b, p); if (this.held) return;
      // a star that comes to rest is set free by letting go of whatever holds it
      if (p.lit && (b.slow > .5 || p.n > 7)) { p.gone = true; this.ev.push({ e: 'free', p }); }
    }
    for (const q of this.arms) {
      const c = Math.cos(q.a) * q.len, s = Math.sin(q.a) * q.len, [d, px, py] = segDist(b.x, b.y, { x0: q.x - c, y0: q.y - s, x1: q.x + c, y1: q.y + s }); if (d >= q.r + BALL) continue;
      const ux = -(py - q.y) * q.w, uy = (px - q.x) * q.w; b.vx -= ux; b.vy -= uy; this.reflect(b, px, py, d, q.r + BALL, .85, 24); b.vx += ux; b.vy += uy; this.ev.push({ e: 'arm', x: px, y: py });
    }
    for (const q of this.planets) { const d = Math.hypot(b.x - q.x, b.y - q.y); if (d < q.r + BALL) { this.reflect(b, q.x, q.y, d, q.r + BALL, .92); if (sp > 14) this.ev.push({ e: 'planet', x: b.x, y: b.y, q }); b.hold = (b.hold || 0) + 1; if (b.slow > .3 || b.hold > 6 || this.shot.t > 10) { b.free = 1.6; b.hold = 0; b.slow = 0; b.vx += (b.x < q.x ? -1 : 1) * 26; } } }
    for (const q of this.drums) { const d = Math.hypot(b.x - q.x, b.y - q.y); if (d < q.r + BALL) { const k = Math.max(0, 112 - q.n++ * 9); this.reflect(b, q.x, q.y, d, q.r + BALL, .8, k); if (q.n < 12) this.shot.pts += 10; this.ev.push({ e: 'drum', q, x: b.x, y: b.y }); } }
    if (b.well <= 0) for (const w of this.wells) for (const [i, o] of [[w.a, w.b], [w.b, w.a]]) if (Math.hypot(b.x - i[0], b.y - i[1]) < 4.2) {
      b.x = o[0]; b.y = o[1]; b.well = .45; this.shot.wells++; this.ev.push({ e: 'well', from: i, to: o }); return;
    }
    if (this.shot.t > 14 && this.planets.length) b.free = 1;
    b.slow = Math.hypot(b.vx, b.vy) < 9 ? b.slow + h : Math.max(0, b.slow - h * .5);
    if (this.shot.t > 12) for (const p of this.pegs) if (p.lit && !p.gone && Math.hypot(p.x - b.x, p.y - b.y) < 9) { p.gone = true; this.ev.push({ e: 'free', p }); }
    if (b.y > MOON_Y && b.y < MOON_Y + 4 && b.vy > 0 && Math.abs(b.x - this.mx) < this.moonR) {
      b.dead = true; this.wishes++; this.caught++; this.shot.moon = true; this.shot.pts += 250; this.ev.push({ e: 'moon', x: b.x, y: b.y }); return;
    }
    if (b.y > H + 4) {
      if (this.breach > 0) { this.breach--; b.y = H + 2; b.vy = -166; b.vx = (50 - b.x) * .5 + (this.R() - .5) * 30; this.ev.push({ e: 'breach', x: b.x }); }
      else { b.dead = true; this.ev.push({ e: 'lost', x: b.x }); }
    }
  }
  reflect(b, px, py, d, min, e = BOUNCE, least = 0) {
    let nx = (b.x - px) / (d || 1), ny = (b.y - py) / (d || 1);
    if (!d) { nx = 0; ny = -1; }
    b.x = px + nx * min; b.y = py + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; }
    if (least) { const o = b.vx * nx + b.vy * ny; if (o < least) { b.vx += (least - o) * nx; b.vy += (least - o) * ny; } }
    // never balance on a point
    if (Math.abs(b.vx) < 1.5 && Math.abs(nx) < .05) b.vx += (this.R() < .5 ? -1 : 1) * 4;
  }
  touch(b, p, tied = false) {
    if (p.shell) { if (this.time - (p.crackT ?? -9) < .15) return; p.crackT = this.time; if (p.shell++ < 2 && !tied) { this.shot.pts += 20; this.shot.hits++; b.since = 0; this.ev.push({ e: 'crack', p }); return; } p.shell = 0; }
    p.n = (p.n || 0) + 1;
    if (p.lit) { this.ev.push({ e: 'tick', p }); return; }
    p.lit = true; b.hits++;
    const s = this.shot; s.hits++;
    const pts = POINTS[p.kind] * this.glow; s.pts += pts;
    if (b.since > .85 && s.hits > 1 && !s.long) { s.long = true; s.pts += 1000; this.ev.push({ e: 'feat', name: 'Long fall', pts: 1000, x: p.x, y: p.y }); }
    b.since = 0;
    if (p.kind === 1) { this.left--; s.targets++; }
    this.ev.push({ e: 'hit', p, n: s.hits, pts, left: this.left });
    if (p.kind === 2) this.power(b, p);
    else if (s.silk && !tied && s.threads < 7) {
      s.threads++; const L = { x0: s.silk.x, y0: s.silk.y, x1: p.x, y1: p.y }; this.ev.push({ e: 'silk', ...L });
      for (const q of this.pegs) if (!q.lit && !q.gone && q.kind !== 2 && segDist(q.x, q.y, L)[0] < q.r + .5) this.touch(b, q, true);
    }
    if (s.hits === 15 || s.hits === 25) { this.wishes++; s.gave++; this.ev.push({ e: 'gift', n: s.hits, x: b.x, y: b.y }); }
    if (p.ice) { p.gone = true; this.falls.push({ x: p.x, y: p.y, vy: 20, n: 0, hits: 0, since: 0 }); this.ev.push({ e: 'drop', p }); }
    if (p.kind === 1 && this.left === 0) this.ev.push({ e: 'awake', p, b });
  }
  power(b, p) {
    const k = this.by;
    if (k === 'whale') this.breach++;
    if (k === 'fox') { const t = this.ball(W - b.x, b.y, -b.vx, b.vy, true); t.since = b.since; this.balls.push(t); }
    if (k === 'moth') { this.shot.lode = true; this.lode = Math.max(1, this.lode + 1); }
    if (k === 'heron') this.beats = Math.min(6, this.beats + 3);
    if (k === 'jerboa') b.spring = (b.spring || 0) + 8;
    if (k === 'octopus') { this.held = b; p.gone = true; }
    if (k === 'spider') { this.shot.silk = { x: p.x, y: p.y }; this.shot.threads = 0; }
    if (k === 'bat') this.shot.echo++;
    if (k === 'panda') for (const q of this.pegs) if (!q.lit && !q.gone && q.kind !== 2 && Math.hypot(q.x - p.x, q.y - p.y) < BLOOM) this.touch(b, q, true);
    if (k === 'bear') b.heavy = (b.heavy || 0) + 8;
    if (k === 'penguin') for (const d of [-1, 1]) { const t = this.ball(b.x, b.y, d * 42, -46, true); t.since = b.since; this.balls.push(t); }
    if (k === 'wolf') { this.shot.howl = true; this.howl = Math.max(1, this.howl); }
    this.ev.push({ e: 'power', k, p, x: b.x, y: b.y });
  }
  settle() {
    const s = this.shot;
    if (s.echo > 0 && this.left > 0) {
      s.echo--; s.t = 0; const gone = this.pegs.filter(p => p.lit && !p.gone); gone.forEach(p => p.gone = true); const [x, y] = Sim.muzzle(s.a);
      this.balls = [this.ball(x, y, Math.sin(s.a) * LAUNCH, Math.cos(s.a) * LAUNCH, true)]; this.ev.push({ e: 'echo', x, y, gone }); return;
    }
    if (s.wells >= 2) { s.pts += 1500; this.ev.push({ e: 'feat', name: 'Twice through', pts: 1500, x: 50, y: 70 }); }
    if (s.targets >= 5) { const p = s.targets * 400; s.pts += p; this.ev.push({ e: 'feat', name: s.targets + ' stars woken', pts: p, x: 50, y: 60 }); }
    // the sky is kind: a shot that touches nothing is sometimes handed back
    if (!s.hits && this.R() < .5) { this.wishes++; s.back = true; }
    const pts = Math.round(s.pts * (1 + Math.min(s.hits, 40) * .05) / 10) * 10;
    this.score += pts; this.best = Math.max(this.best, pts);
    this.shot = null;
    this.ev.push({ e: 'settle', s, pts, lit: this.pegs.filter(p => p.lit && !p.gone) });
  }
  /* called by the game once the lit stars have been cleared away */
  clear() { for (const p of this.pegs) if (p.lit) p.gone = true; }
  /* where a star would go, up to the first thing it touches */
  trace(a, len = 95, from = null) {
    let [x, y] = from || Sim.muzzle(a), vx = Math.sin(a) * LAUNCH, vy = Math.cos(a) * LAUNCH, L = 0; const out = [[x, y]], h = 1 / 120;
    for (let i = 0; i < 400 && L < len; i++) {
      const [ax, ay] = this.force({ x, y }); vx += ax * h; vy += ay * h; x += vx * h; y += vy * h; L += Math.hypot(vx, vy) * h;
      if (x < BALL) { x = BALL; vx *= -BOUNCE; } if (x > W - BALL) { x = W - BALL; vx *= -BOUNCE; }
      out.push([x, y]);
      for (const p of this.pegs) if (!p.gone && this.open(p) >= .5 && (p.bar ? segDist(x, y, p)[0] : Math.hypot(p.x - x, p.y - y)) < p.r + BALL) return { pts: out, hit: p };
      for (const p of this.planets.concat(this.drums)) if (Math.hypot(p.x - x, p.y - y) < p.r + BALL) return { pts: out, hit: p };
      for (const q of this.arms) { const c = Math.cos(q.a) * q.len, s = Math.sin(q.a) * q.len; if (segDist(x, y, { x0: q.x - c, y0: q.y - s, x1: q.x + c, y1: q.y + s })[0] < q.r + BALL) return { pts: out, hit: q }; }
      for (const w of this.wells) if (Math.hypot(w.a[0] - x, w.a[1] - y) < 4 || Math.hypot(w.b[0] - x, w.b[1] - y) < 4) return { pts: out, hit: null };
    }
    return { pts: out, hit: null };
  }
}
if (typeof module !== 'undefined') module.exports = { Sim, STEP };
