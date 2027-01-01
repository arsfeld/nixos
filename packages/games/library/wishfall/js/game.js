/* The board on screen: turns the rules into light, motion and sound. */
const C = { dust: [.8, .86, 1], star: [1, .74, .22], charm: [.25, .98, .76], wander: [1, .5, .62], glass: [.62, .8, 1], brass: [1, .8, .46], stream: [.62, .95, 1], ice: [.7, .92, 1], petal: [1, .66, .76], ball: [1, .86, .55], twin: [.6, .92, 1], aim: [1, .97, .88], thread: [1, .85, .5] };
const PEGC = [C.dust, C.star, C.charm, C.wander];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const ease = t => 1 - (1 - t) ** 3, back = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

class Game {
  constructor(cv, ui) {
    this.gl = new GL(cv); this.cv = cv; this.ui = ui; this.t = 0; this.last = 0; this.acc = 0; this.state = 'title'; this.sim = null;
    this.parts = []; this.rings = []; this.fx = { dim: 0, flash: 0, blur: 0, focus: [.5, .5], rip: [] }; this.sky = { w0: 0, w1: 0, mix: 0, wake: 0 };
    this.scale = 1; this.aim = .35; this.aimTo = .35; this.shake = 0; this.zoom = 1; this.fo = [50, 72]; this.slow = 1; this.after = []; this.trail = []; this.art = {}; this.dpr = 1; this.ft = [];
    this.fig = null; this.reveal = 0; this.creature = null; this.calm = false; this.preview = 0; this.kick = 0; this.leap = null;
    this.gl.onrestore = () => { this.art = {}; this.sprites(); };
    this.sprites(); this.resize(); addEventListener('resize', () => this.resize()); this.attract();
  }
  sprites() { this.gl.texture('moon', paintMoon()); this.gl.texture('barrel', paintBarrel()); this.gl.texture('ring', paintRing()); }
  need(id, sky) { const k = id + sky; if (!this.art[k]) { const ids = Object.keys(this.art); if (ids.length > 7) { this.gl.gl.deleteTexture(this.gl.tx[ids[0]]); delete this.gl.tx[ids[0]]; delete this.art[ids[0]]; } this.gl.texture(k, paintFigure(id, sky)); this.art[k] = 1; } return k; }
  resize() {
    const w = this.cv.clientWidth || innerWidth, h = this.cv.clientHeight || innerHeight; if (!w || !h) return; this.cw = w; this.ch = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5) * this.scale; const px = Math.min(1, Math.sqrt(3.2e6 / (w * h * this.dpr ** 2))); this.dpr *= px;
    this.gl.size(Math.round(w * this.dpr), Math.round(h * this.dpr));
    const cs = getComputedStyle(document.documentElement), st = parseFloat(cs.getPropertyValue('--st')) || 0, sb = parseFloat(cs.getPropertyValue('--sb')) || 0, top = st + 58, bot = sb + 6;
    this.s = Math.min(w / W, (h - top - bot) / H); this.ox = (w - W * this.s) / 2; this.oy = top + Math.max(0, (h - top - bot - H * this.s) * .4); this.wide = this.ox > 24;
    const r = document.documentElement.style; r.setProperty('--bx', this.ox + 'px'); r.setProperty('--by', this.oy + 'px'); r.setProperty('--u', this.s + 'px');
    const under = h - this.oy - H * this.s; r.setProperty('--tb', under > 66 ? (sb + 14) + 'px' : 'calc(var(--u)*17)'); const out = this.ox > 170; r.setProperty('--cl', out ? this.ox - 164 + 'px' : Math.max(10, this.ox) + 'px'); r.setProperty('--cr', out ? this.ox - 164 + 'px' : Math.max(12, this.ox) + 'px'); r.setProperty('--cw', out ? '150px' : 'calc(var(--u)*36)'); r.setProperty('--tl', under <= 66 && this.ox > 290 ? this.ox / 2 + 'px' : '50%'); r.setProperty('--tw', under <= 66 && this.ox > 290 ? this.ox - 40 + 'px' : 'min(88vw,400px)');
  }
  toBoard(px, py) { return [(px - this.ox) / this.s, (py - this.oy) / this.s]; }
  toScreen(x, y) { const z = this.s * this.zoom, cx = this.ox + this.fo[0] * this.s, cy = this.oy + this.fo[1] * this.s; return [cx + (x - this.fo[0]) * z, cy + (y - this.fo[1]) * z]; }
  setSky(i) { const s = this.sky; if (s.mix > 0 ? s.w1 === i : s.w0 === i) return; if (s.mix > .5) s.w0 = s.w1; s.w1 = i; s.mix = .001; Sound.sky(i); }
  wait(t, f) { this.after.push({ t, f }); }

  /* ---------- title ---------- */
  attract(id) {
    this.state = 'title'; this.sim = null; this.after = []; this.parts = []; this.rings = []; this.trail = []; this.zoom = 1; this.slow = 1; this.fx.dim = 0; this.leap = null; this.endAt = 0;
    const pool = id ? [id] : Object.keys(COMPANIONS); this.show = { list: pool, k: 0, t: 0, id: pool[0] }; this.setSky(HOME[pool[0]] ?? 0);
  }
  drawShow(dt) {
    if (this.ch < 480) return; const S = this.show, g = this.gl, F = FIGURES[S.id], port = this.cw < this.ch;
    const sz = port ? 78 : 64, cx = this.ch < 560 ? 12 : 50, cy = port ? 58 : 68, P = i => [cx + (F.s[i][0] - 50) * sz / 100, cy + (F.s[i][1] - 50) * sz / 100 + Math.sin(this.t * .8) * .8];
    const out = clamp((S.t - 11) / 1.2, 0, 1), f = 1 - out; let n = 0;
    const rev = clamp((S.t - 2.6) / 1.8, 0, 1); if (rev > 0) g.sprite(this.need(S.id, HOME[S.id]), cx, cy + Math.sin(this.t * .8) * .8, sz * .6, sz * .6, { light: 1, rev: rev * f + (f < 1 ? 0 : 0), glow: .75, tint: TONES[HOME[S.id]].glow, wob: 1, a: f });
    for (const L of F.l) for (let i = 1; i < L.length; i++, n++) { const k = clamp((S.t - .4 - n * .07) / .35, 0, 1); if (!k) continue; const a = P(L[i - 1]), b = P(L[i]); g.seg(a[0], a[1], lerp(a[0], b[0], k), lerp(a[1], b[1], k), 1, C.thread, (.55 - .4 * rev) * f, .1); }
    F.s.forEach((_, i) => { const k = back(clamp((S.t - i * .06) / .5, 0, 1)), [x, y] = P(i); g.q(K.FLARE, x, y, 3.6 * k, 3.6 * k, C.thread, .8 * f * (.75 + .25 * Math.sin(this.t * 2 + i * 2))); });
    if (S.t > 12.4 && S.list.length > 1) { S.k = (S.k + 1) % S.list.length; S.id = S.list[S.k]; S.t = 0; this.setSky(HOME[S.id]); }
  }

  /* ---------- a board ---------- */
  play(L, by) {
    this.L = L; this.by = by; this.sim = new Sim(L, by, (Date.now() ^ (Math.random() * 1e9)) >>> 0); this.sim.ev = []; this.state = 'intro'; this.t0 = this.t; this.after = []; this.parts = []; this.rings = []; this.trail = []; this.silk = []; this.reveal = 0; this.zoom = 1; this.slow = 1; this.fo = [50, 72]; this.leap = null; this.endAt = 0; this.show = null; this.creature = null; this.wonT = null; this.shown = 0; this.hushed = false; this.fx.dim = 0; this.aim = this.aimTo = 0; this.preview = 0;
    this.setSky(L.sky); Sound.sky(L.sky); Sound.calm(); this.need(L.fig, L.sky); this.need(by, HOME[by]); this.F = FIGURES[L.fig];
    this.starPeg = []; for (const p of this.sim.pegs) { p.born = .25 + p.y * .006 + Math.random() * .12; p.hitT = -9; if (p.star != null) this.starPeg[p.star] = p; }
    this.edges = []; for (const l of this.F.l) for (let i = 1; i < l.length; i++) this.edges.push({ a: l[i - 1], b: l[i], k: 0, on: false });
    this.wait(1.25, () => { this.state = 'aim'; this.ui.turn(); }); this.ui.hud();
  }
  aimAt(x, y) {
    if (!this.sim) return; let drop = 0, a = 0; const hb = this.sim.held;
    if (hb) { for (let i = 0; i < 6; i++) { a = Math.atan2(x - hb.x, y - drop - hb.y); const t = Math.min(.75, Math.hypot(x - hb.x, y - drop - hb.y) / LAUNCH); drop = .5 * this.sim.g * t * t; } this.aim = this.aimTo = a; return; }
    // aim so that the falling arc, not a straight line, passes under the finger
    for (let i = 0; i < 6; i++) { a = Math.atan2(x - MOUTH[0], Math.max(-5, y - drop - MOUTH[1])); const [mx, my] = Sim.muzzle(a), t = Math.min(.75, Math.hypot(x - mx, y - drop - my) / LAUNCH); drop = .5 * this.sim.g * t * t; }
    this.aimTo = clamp(a, -1.62, 1.62);
  }
  nudge(d) { if (this.sim && this.sim.held) { this.aim = this.aimTo += d; return; } this.aimTo = clamp(this.aimTo + d, -1.62, 1.62); this.preview = 1; }
  shoot() {
    if (this.state === 'hold') { if (!this.sim.toss(this.aim)) return false; this.state = 'fly'; this.acc = 0; this.ui.fired(); this.aimTo = clamp(this.aim, -1.62, 1.62); return true; }
    if (this.state !== 'aim' || !this.sim || this.sim.shot) return false; this.aim = this.aimTo; if (!this.sim.fire(this.aim)) return false;
    this.state = 'fly'; this.acc = 0; this.kick = 1; Sound.init(); this.ui.hud(); this.ui.fired(); return true;
  }
  tap(x, y) { if (this.state === 'fly' && this.sim.beat(x, y)) { this.ui.hud(); return true; } return false; }

  spark(x, y, n, col, sp = 26, life = .7, up = 0, size = .5) { if (this.calm) n = n * .4 | 0; for (let i = 0; i < n && this.parts.length < 700; i++) { const a = Math.random() * 6.283, v = sp * (.25 + Math.random()); this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, l: life * (.5 + Math.random() * .7), t: 0, col, s: size * (.6 + Math.random() * .8), g: 34 }); } }
  ring(x, y, r, col, life = .5, w = .16, a = 1) { this.rings.push({ x, y, r, col, l: life, t: 0, w, a }); }
  ripple(x, y, k = .012) { if (this.calm) return; this.fx.rip.push([x, y, 0, k]); if (this.fx.rip.length > 4) this.fx.rip.shift(); }
  buzz(n) { try { !this.calm && navigator.vibrate && navigator.vibrate(n); } catch (e) { } }

  events() {
    const s = this.sim, pan = x => clamp((x - 50) / 60, -.8, .8);
    for (const e of s.ev.splice(0)) {
      if (e.e === 'fire') { Sound.fire(); this.spark(e.x, e.y, 16, C.ball, 24, .5); this.ring(e.x, e.y, 7, C.ball, .35); this.trail = []; }
      if (e.e === 'hit') {
        const p = e.p, c = p.bar ? C.glass : PEGC[p.kind]; p.hitT = this.t; Sound.hit(e.n, p.kind, pan(p.x)); this.spark(p.x, p.y, p.kind ? 14 : 6, c, p.kind ? 34 : 22, .6); this.ring(p.x, p.y, p.kind ? 8 : 5, c, .42, .2, p.kind ? 1 : .6); this.shake = Math.max(this.shake, p.kind ? .35 : .15);
        if (p.kind) { this.ui.pop(p.x, p.y, '+' + e.pts, p.kind); this.buzz(8); } this.ui.shot(); if (p.kind === 1) this.link(p.star);
      }
      if (e.e === 'crack') { const p = e.p; p.hitT = this.t; Sound.crack(pan(p.x)); this.spark(p.x, p.y, 16, [1, .5, .2], 30, .7); this.spark(p.x, p.y, 8, [.5, .35, .35], 24, .8, 0, .8); this.ring(p.x, p.y, 7, [1, .6, .3], .4); this.shake = .4; this.ui.shot(); }
      if (e.e === 'spring') { Sound.spring(pan(e.x)); this.ring(e.x, e.y, 9, TONES[4].glow, .4, .22); }
      if (e.e === 'drum') { e.q.hitT = this.t; Sound.drum(pan(e.x), e.q.n); this.ring(e.q.x, e.q.y, e.q.r * 2.4, [1, .7, .5], .45, .2); this.spark(e.x, e.y, 10, C.star, 36, .5); this.shake = Math.max(this.shake, .5); this.ui.shot(); }
      if (e.e === 'drop') { e.p.goneT = this.t; Sound.crack(pan(e.p.x)); this.spark(e.p.x, e.p.y, 10, C.ice, 22, .6); }
      if (e.e === 'shatter') { Sound.shatter(pan(e.x)); this.spark(e.x, e.y, 20, C.ice, 34, .7); this.ring(e.x, e.y, 8, C.ice, .4); }
      if (e.e === 'arm') { Sound.arm(pan(e.x)); this.spark(e.x, e.y, 9, C.brass, 30, .4); this.shake = Math.max(this.shake, .3); }
      if (e.e === 'silk') { this.silk.push({ ...e, t: 0 }); Sound.silk(this.silk.length); }
      if (e.e === 'echo') { for (const p of e.gone) { p.goneT = this.t; this.spark(p.x, p.y, 3, PEGC[p.kind], 14, .5); } Sound.echo(); this.trail = []; for (let i = 0; i < 3; i++) this.ring(e.x, e.y, 14 + i * 12, C.twin, .7 + i * .2, .08, .8); this.guide = { t: 0, x: e.x, y: e.y }; this.ui.toast('Orrin’s echo flies again.'); }
      if (e.e === 'tick') Sound.tick(pan(e.p.x)); if (e.e === 'wall') Sound.wall(pan(e.x)); if (e.e === 'free') this.spark(e.p.x, e.p.y, 8, C.dust, 18, .5);
      if (e.e === 'planet') { Sound.planet(pan(e.x)); this.ring(e.q.x, e.q.y, e.q.r * 2.2, [1, .7, .6], .6, .12); this.shake = .4; }
      if (e.e === 'well') { Sound.well(); for (const q of [e.from, e.to]) { this.ring(q[0], q[1], 9, C.twin, .55); this.spark(q[0], q[1], 14, C.twin, 26); } this.trail.push(null); }
      if (e.e === 'moon') { Sound.moon(); this.spark(e.x, e.y - 2, 26, C.ball, 34, .9, 22); this.ring(e.x, e.y, 14, C.ball, .7); this.ui.pop(e.x, e.y - 8, 'Wish returned', 9); this.moonHit = 1; this.buzz(20); this.ui.hud(); }
      if (e.e === 'lost') { Sound.lost(); this.spark(e.x, H, 10, C.ball, 20, .6, 26); }
      if (e.e === 'gift') { Sound.gift(); this.ui.pop(e.x, e.y - 5, e.n + ' in a row: extra wish', 9); this.ui.hud(); }
      if (e.e === 'feat') this.ui.pop(e.x, e.y - 5, e.name + ' +' + e.pts, 8);
      if (e.e === 'power') { Sound.power(e.k); const c = TONES[HOME[e.k]].glow; this.ring(e.x, e.y, 26, c, .8, .1); this.ripple(...this.uv(e.x, e.y), .014); this.spark(e.x, e.y, 26, c, 44, .8); this.guide = { t: 0, x: e.x, y: e.y }; if (e.k === 'octopus') { e.p.goneT = this.t; this.state = 'hold'; this.hurry = false; this.aim = this.aimTo = 0; this.trail = []; Sound.hold(); this.ui.holding(); } this.ui.power(e.k); if (e.k === 'panda') { this.ring(e.p.x, e.p.y, BLOOM * 1.1, C.petal, .9, .14); for (let i = 0; i < 26; i++) { const a = i * .2417, r = BLOOM * (.3 + .7 * Math.random()); this.parts.push({ x: e.p.x + Math.cos(a) * r * .4, y: e.p.y + Math.sin(a) * r * .4, vx: Math.cos(a) * r * 1.9, vy: Math.sin(a) * r * 1.9, l: 1.1, t: 0, col: C.petal, s: .9, g: 12 }); } } if (e.k === 'fox') { this.spark(W - e.x, e.y, 20, C.twin, 34); this.ring(W - e.x, e.y, 14, C.twin); } }
      if (e.e === 'beat') { Sound.beat(); for (let i = 0; i < 12; i++) this.parts.push({ x: e.x, y: e.y, vx: -e.dx * 30 + (Math.random() - .5) * 30, vy: -e.dy * 30 + (Math.random() - .5) * 30, l: .6, t: 0, col: [.8, .86, 1], s: .8, g: 0 }); this.ring(e.x, e.y, 11, [.8, .86, 1]); this.ui.hud(); }
      if (e.e === 'breach') { Sound.breach(); this.leap = { x: clamp(e.x, 16, 84), t: 0 }; this.spark(e.x, H, 46, [.7, .95, 1], 52, 1, 52, .8); this.shake = 1; this.buzz([20, 30, 30]); this.ui.hud(); }
      if (e.e === 'awake') this.wake(e.p);
      if (e.e === 'settle' && this.state !== 'wake') this.settle(e);
    }
  }
  uv(x, y) { const [a, b] = this.toScreen(x, y); return [a / this.cw, 1 - b / this.ch]; }
  link(star) { for (const e of this.edges) if (!e.on && (e.a === star || e.b === star)) { const o = e.a === star ? e.b : e.a; if (this.starPeg[o] && this.starPeg[o].lit) { e.on = true; e.from = star; } } }
  settle(e) {
    this.silk.forEach(k => k.end = 1);  this.state = 'clear'; this.hurry = false; this.trail = []; const lit = e.lit.sort((a, b) => a.hitT - b.hitT), step = Math.min(.045, .9 / Math.max(1, lit.length));
    lit.forEach((p, i) => this.wait(.15 + i * step, () => { p.gone = true; p.goneT = this.t; Sound.pop(i, p.kind === 1); this.spark(p.x, p.y, p.kind ? 7 : 4, PEGC[p.kind], 14, .6, 8, .4); }));
    this.ui.settled(e.s, e.pts); if (e.s.back) this.ui.toast('Nothing touched. Have that wish back.');
    this.wait(.3 + lit.length * step + .15, () => {
      this.sim.clear(); this.ui.hud(); Sound.heat(1 - this.sim.left / this.sim.targets);
      if (this.sim.wishes <= 0) { this.state = 'lost'; Sound.fail(); this.wait(.9, () => this.ui.lose()); return; }
      this.sim.wander(); this.sim.ev = []; this.state = 'aim'; this.ui.turn();
    });
  }

  /* ---------- the constellation wakes ---------- */
  wake(p) {
    const s = this.sim; this.state = 'wake'; this.wakeT = 0; this.hushed = false; Sound.hush(false); Sound.awake(); this.slow = .12; this.fx.flash = this.calm ? .12 : .5; this.fx.dim = 0; this.shake = 1.4; this.ripple(...this.uv(p.x, p.y), .035); this.ring(p.x, p.y, 60, C.star, 1.3, .07); this.ring(p.x, p.y, 34, [1, 1, .9], .8, .1); this.spark(p.x, p.y, 60, C.star, 70, 1.4); this.buzz([40, 40, 80]); this.ui.waking();
    // redraw every thread outward from the last star
    const seen = new Set([p.star]), q = [[p.star, 0]], at = {}; at[p.star] = 0; while (q.length) { const [n, d] = q.shift(); for (const e of this.edges) if (e.a === n || e.b === n) { const o = e.a === n ? e.b : e.a; if (e.w == null) { e.w = d; e.from = n; } if (!seen.has(o)) { seen.add(o); at[o] = d + 1; q.push([o, d + 1]); } } }
    const far = Math.max(...this.edges.map(e => e.w || 0)), gap = .13, base = .95; for (const e of this.edges) { e.on = false; this.wait(base + (e.w ?? far) * gap, () => { e.on = true; e.k = 0; }); }
    for (let d = 0; d <= far + 1; d++) this.wait(base + d * gap, () => { Sound.thread(d); this.F.s.forEach((_, i) => { if (at[i] === d) { const [x, y] = this.starXY(i); this.ring(x, y, 7, C.star, .5); this.spark(x, y, 5, C.star, 16, .6); } }); });
    const T = base + (far + 2) * gap;
    this.wait(.85, () => { this.slow = 1; });
    this.wait(T, () => { Sound.arrive(); this.creature = { t: 0 }; this.fx.flash = this.calm ? .08 : .28; this.ripple(.5, .5, .02); for (const e of this.edges) e.fade = 1; });
    // the rest of the sky answers
    const rest = s.pegs.filter(q => !q.gone && q.kind !== 1).map(q => [q, Math.hypot(q.x - p.x, q.y - p.y)]).sort((a, b) => a[1] - b[1]); s.bonus = 0;
    rest.forEach(([q, d], i) => this.wait(T + .5 + d * .011, () => { q.lit = true; q.hitT = this.t; s.score += 50; this.ring(q.x, q.y, 4.5, PEGC[q.kind], .4); if (i % 3 === 0) Sound.pop(i / 3 | 0); this.ui.hud(); this.wait(.35, () => { q.gone = true; q.goneT = this.t; }); }));
    // wishes left over fall as meteors
    const n = s.wishes, M = T + 1.9; s.kept = n; for (let i = 0; i < n; i++) this.wait(M + i * .3, () => { s.wishes--; s.score += 2500; Sound.meteor(i); const x = 8 + Math.random() * 50; this.met = this.met || []; this.met.push({ x, y: -12 + Math.random() * 20, t: 0, a: .5 + Math.random() * .25 }); this.ui.hud(); this.ui.pop(x + 26, 30 + (i % 4) * 7, '+2500', 9); });
    this.wait(M + n * .3 + .9, () => { this.state = 'won'; this.wonT = this.t; this.ui.win(); });
  }
  starXY(i) { const [cx, cy, sc] = this.L.at, [x, y] = this.F.s[i]; let k = this.creature ? ease(clamp(this.creature.t / 2.4, 0, 1)) : 0; const m = this.lift(), q = m.s; if (this.L.spin && k < 1) { const p = this.starPeg[i]; if (p && p.orbit) return [lerp(p.x, m.x + (x - 50) * sc * q, k), lerp(p.y, m.y + (y - 50) * sc * q, k)]; } return [m.x + (x - 50) * sc * q, m.y + (y - 50) * sc * q + (k ? Math.sin(this.t * .9) * .8 * k : 0)]; }
  // where the woken creature floats; it makes room when the results arrive
  lift() { const [cx, cy] = this.L.at, k = this.creature ? ease(clamp(this.creature.t / 2.4, 0, 1)) : 0, e = this.wonT == null ? 0 : ease(clamp((this.t - this.wonT) / .8, 0, 1)); let y = cy - k * this.rise(), x = lerp(cx, 50, k), s = 1; if (e && !this.wide) { const top = this.toBoard(0, 62)[1], bot = this.toBoard(0, this.panelTop || this.ch * .42)[1]; s = lerp(1, clamp((bot - top) / 92, .4, 1), e); y = lerp(y, (top + bot) / 2, e); } else if (e) x = lerp(x, x - Math.min(this.ox / this.s, 46) * .9, e); return { x, y, s }; }
  rise() { return this.cw < this.ch * .8 ? 24 : 6; }
  skip() { if (this.state !== 'wake' || !this.creature || this.creature.t < .6) return; const q = this.after; this.after = []; this.calmPops = true; q.sort((a, b) => a.t - b.t).forEach(a => a.f()); const r = this.after; this.after = []; r.forEach(a => a.f()); this.calmPops = false; }

  /* ---------- frame ---------- */
  frame(now) {
    const raw = Math.min(.05, (now - this.last) / 1000 || .016); this.last = now; if (this.gl.dead) return; if (this.paused) { this.render(0); return; } this.adapt(raw); this.advance(raw); this.render(raw);
  }
  // hold the frame rate by drawing fewer pixels when a device struggles
  adapt(dt) { this.ft.push(dt); if (this.ft.length < 90) return; const m = this.ft.sort((a, b) => a - b)[45]; this.ft = []; if (this.fixed) return; if (m > .0225 && this.scale > .55) { this.scale *= .85; this.resize(); this.cool = 8; } else if (m < .0125 && this.scale < 1 && (this.cool = (this.cool || 0) - 1) < 0) { this.scale = Math.min(1, this.scale * 1.1); this.resize(); this.cool = 8; } }
  advance(raw) {
    const s = this.sim; this.t += raw; if (this.sky.mix > 0) { this.sky.mix += raw * .8; if (this.sky.mix >= 1) { this.sky.w0 = this.sky.w1; this.sky.mix = 0; } }
    const w = this.creature ? 1 : s ? .45 * (1 - s.left / s.targets) : .5; this.sky.wake += (w - this.sky.wake) * Math.min(1, raw * 1.5);
    const due = []; this.after = this.after.filter(a => { a.t -= raw; if (a.t <= 0) { due.push(a); return false; } return true; }); due.sort((a, b) => a.t - b.t).forEach(a => a.f());
    this.aim += (this.aimTo - this.aim) * Math.min(1, raw * 26); this.kick *= Math.exp(-raw * 9);
    if (s) {
      let slow = this.slow;
      if (this.state === 'fly') { // a held breath when the last sleeping star is about to be struck
        let near = false; if (s.left === 1) { const p = s.pegs.find(q => q.kind === 1 && !q.lit); if (p && s.open(p) >= .5) for (const b of s.balls) { const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy), v = Math.hypot(b.vx, b.vy) || 1, al = (dx * b.vx + dy * b.vy) / v; if (d < 17 && al > 0 && d * d - al * al < 26) { near = true; this.hushP = p; } } }
        if (near !== this.hushed) { this.hushed = near; Sound.hush(near); } if (near) slow = .2; else if (this.hurry) slow = 2.4;
      }
      const tz = this.hushed ? 1.55 : 1; this.zoom += (tz - this.zoom) * Math.min(1, raw * (this.hushed ? 5 : 3)); if (this.hushed) { this.fo[0] += (this.hushP.x - this.fo[0]) * raw * 6; this.fo[1] += (this.hushP.y - this.fo[1]) * raw * 6; }
      this.fx.dim += ((this.hushed ? 1 : 0) - this.fx.dim) * Math.min(1, raw * 6); this.sl = lerp(this.sl ?? 1, slow, Math.min(1, raw * 16));
      if (this.state !== 'won') { this.acc += raw * (this.state === 'intro' ? 1 : this.sl); let n = 0; while (this.acc > STEP && n++ < 40) { this.acc -= STEP; s.step(STEP); if (n % 3 === 0 && this.state !== 'clear') for (const b of s.balls) this.trail.push([b.x, b.y, this.t, b.twin]); if (s.ev.length) this.events(); } if (n > 39) this.acc = 0; }
      for (const e of this.edges) if (e.on && e.k < 1) e.k = Math.min(1, e.k + raw * (this.state === 'wake' ? 6 : 2.6));
      if (this.creature) this.creature.t += raw; if (this.shown !== s.score) { const d = s.score - this.shown; this.shown = Math.abs(d) < 12 ? s.score : this.shown + d * Math.min(1, raw * 9); this.ui.score(this.shown); }
      for (const k of this.silk) { k.t += raw; if (k.end && k.et == null) k.et = k.t; }
      if (this.leap && (this.leap.t += raw) > 1.6) this.leap = null; if (this.guide && (this.guide.t += raw) > 1.3) this.guide = null; this.preview = Math.max(0, this.preview - raw * .4);
    }
    const dt = raw * (this.state === 'wake' ? Math.max(.4, this.sl) : this.hushed ? .35 : 1);
    this.trail = this.trail.filter(q => !q || this.t - q[2] < .42); while (this.trail.length && !this.trail[0]) this.trail.shift();
    for (const p of this.parts) { p.t += dt; p.vy += p.g * dt; p.vx *= 1 - dt * 1.6; p.vy *= 1 - dt * 1.6; p.x += p.vx * dt; p.y += p.vy * dt; } this.parts = this.parts.filter(p => p.t < p.l);
    for (const r of this.rings) r.t += dt; this.rings = this.rings.filter(r => r.t < r.l); this.shake *= Math.exp(-raw * 8); this.fx.flash *= Math.exp(-raw * 4.5); this.moonHit = (this.moonHit || 0) * Math.exp(-raw * 6);
    this.fx.rip.forEach(r => { r[2] += raw * .8; r[3] *= Math.exp(-raw * 2.2); }); this.fx.rip = this.fx.rip.filter(r => r[3] > .0008); this.fx.blur += ((this.ui.veil ? 1 : 0) - this.fx.blur) * Math.min(1, raw * 7);
    if (this.show) this.show.t += raw;
    if (this.met) { this.met.forEach(m => m.t += raw); this.met = this.met.filter(m => m.t < .9); }
  }
  render(raw) {
    const g = this.gl, d = this.dpr, s = this.sim, z = this.s * this.zoom, sh = this.calm ? 0 : this.shake; const [ax, ay] = this.toScreen(0, 0);
    const view = [(ax + Math.sin(this.t * 71) * sh * 3) * d, (ay + Math.cos(this.t * 83) * sh * 3) * d, z * d, 0]; g.begin(this.sky, view, this.t); const T = this.t;
    // drifting motes give the air some depth
    for (let i = 0; i < 26; i++) { const sp = .5 + (i % 5) * .22, x = ((i * 37.7 + T * sp * 1.4) % 190) - 45, y = (((i * 23.3 - T * sp) % 150) + 150) % 150; g.q(K.GLOW, x + Math.sin(T * .5 + i) * 3, y, .7 + (i % 3) * .35, .7 + (i % 3) * .35, [1, .93, .8], .2 + .2 * Math.sin(T * 1.3 + i * 2)); }
    if (this.show) this.drawShow(raw); if (s) this.drawBoard(g, s, T);
    if (this.met) for (const m of this.met) { const k = m.t / .9, L = 150 * k, x = m.x + Math.cos(m.a) * L, y = m.y + Math.sin(m.a) * L; g.q(K.STREAK, x - Math.cos(m.a) * 14, y - Math.sin(m.a) * 14, 15, 1.1, C.ball, 1.6 * (1 - k), m.a); g.q(K.FLARE, x, y, 6, 6, C.ball, 1 - k); }
    for (const r of this.rings) { const k = r.t / r.l; g.q(K.RING, r.x, r.y, r.r * ease(k), r.r * ease(k), r.col, r.a * (1 - k) * (1 - k), 0, r.w); }
    for (const p of this.parts) { const k = 1 - p.t / p.l; g.q(K.GLOW, p.x, p.y, p.s * (1 + k) * 1.3, p.s * (1 + k) * 1.3, p.col, 1.5 * k); }
    const [fx, fy] = this.hushP && this.fx.dim > .01 ? this.uv(this.hushP.x, this.hushP.y) : [.5, .5]; this.fx.focus = [fx, fy]; g.end(this.fx);
  }
  drawBoard(g, s, T) {
    const age = T - this.t0, over = this.creature ? 1 - clamp(this.creature.t / .8, 0, 1) : 1;
    if (this.wide) for (const x of [-.6, W + .6]) { g.q(K.LINE, x, H / 2, H / 2, 1.4, [.8, .85, 1], .5 * over, Math.PI / 2, .1); }
    // threads between stars that are awake
    for (const e of this.edges) if (e.on) { const f = e.from ?? e.a, o = f === e.a ? e.b : e.a, a = this.starXY(f), b = this.starXY(o); const fade = e.fade ? lerp(1, .22, clamp((this.creature ? this.creature.t : 0) / 1.6, 0, 1)) : 1; g.seg(a[0], a[1], lerp(a[0], b[0], ease(e.k)), lerp(a[1], b[1], ease(e.k)), 1.3, C.thread, .85 * fade, .15); if (e.k < 1) g.q(K.FLARE, lerp(a[0], b[0], ease(e.k)), lerp(a[1], b[1], ease(e.k)), 3.4, 3.4, [1, .95, .8], 1); }
    if (this.creature) { const k = ease(clamp(this.creature.t / 2.4, 0, 1)), m = this.lift(), h = 60 * this.L.at[2] * m.s * (1 + .04 * Math.sin(T * 1.1)), tn = TONES[this.L.sky].glow; g.q(K.GLOW, m.x, m.y, 74 * m.s, 66 * m.s, tn, .13 * k); g.sprite(this.need(this.L.fig, this.L.sky), m.x, m.y + Math.sin(T * .9) * .8 * k, h, h, { light: 1, rev: clamp(this.creature.t / 1.5, 0, 1), glow: .7, tint: tn, wob: 1 }); }
    // companions appear when their charm is struck
    if (this.guide && this.by !== 'whale') { const k = this.guide.t / 1.3, a = Math.sin(Math.min(1, k) * Math.PI); g.sprite(this.need(this.by, HOME[this.by]), 50, 74 - k * 6, 44 + k * 5, 44 + k * 5, { light: 1, rev: 1, glow: .8, a: a * .62, tint: TONES[HOME[this.by]].glow, wob: 1.4 }); }
    if (s.held) { const b = s.held; g.q(K.GLOW, b.x, b.y, 15, 15, TONES[5].glow, .4); const n = 9; for (let j = 0; j < 2; j++) { let px = b.x + (j ? 5 : -5), py = b.y + 1; for (let i = 1; i <= n; i++) { const k = i / n, x = b.x + (j ? 1 : -1) * (5 + 10 * Math.sin(k * 2.6)) + Math.sin(T * 2 + k * 5 + j) * 2.2 * k, y = b.y + k * (H + 8 - b.y); g.seg(px, py, x, y, 1.6 + 2.6 * k, TONES[5].glow, .8, .5 + 1.3 * k); px = x; py = y; } } }
    if (this.leap) { const k = this.leap.t / 1.6, y = H + 26 - Math.sin(k * Math.PI) * 62; g.sprite(this.need('whale', 0), this.leap.x, y, 30, 30, { light: 1, rev: 1, glow: .8, tint: TONES[0].glow, wob: 1, rot: lerp(.75, -.5, k), a: clamp(4 - k * 4, 0, 1) }); }
    for (const q of s.planets) { g.q(K.FIELD, q.x, q.y, q.pull, q.pull, [1, .72, .6], .8 * over); g.q(K.PLANET, q.x, q.y, q.r * 1.22, q.r * 1.22, q.r > 5.4 ? [.98, .55, .5] : [.62, .6, .95], over, 0, q.x); }
    if (over > 0) for (const q of s.streams) g.q(K.STREAM, q.x + q.w / 2, q.y + q.h / 2, q.w / 2 + 1, q.h / 2 + 1, C.stream, .95 * over, 0, Math.atan2(q.fy, q.fx));
    for (const k of this.silk) { const e = ease(clamp(k.t / .22, 0, 1)), a = k.end ? clamp(1 - (k.t - (k.et || 0)) / .6, 0, 1) : 1; if (a > 0) g.seg(k.x0, k.y0, lerp(k.x0, k.x1, e), lerp(k.y0, k.y1, e), 1.1, [.95, .97, 1], .85 * a, .13); }
    s.wells.forEach((w, i) => { for (const [q, c] of [[w.a, [.55, .85, 1]], [w.b, [1, .62, .9]]]) g.q(K.WELL, q[0], q[1], 7.4, 7.4, c, over, 0, c[0] < .9 ? 1 : -1); });
    for (const q of s.drums) { const k = clamp((T - (q.hitT ?? -9)) / .35, 0, 1), r = q.r * 1.3 * (1 + (1 - k) * .22 * Math.cos(k * 9)); g.q(K.GLOW, q.x, q.y, q.r * 2.6, q.r * 2.6, [1, .5, .55], .3 * over); g.q(K.DRUM, q.x, q.y, r, r, [.9, .24, .38], over, 0, 1 - k, q.x); }
    for (const f of s.falls) { g.q(K.STREAK, f.x, f.y - 5, 6, 1.1, C.ice, .9, Math.PI / 2); g.q(K.GLOW, f.x, f.y, 6, 6, C.ice, .5); g.q(K.ICE, f.x, f.y + 1, 2.7, 5, C.ice); }
    // aim line, under the stars it points at
    if (this.state === 'aim' || s.held && this.state === 'hold') { const tr = s.trace(this.aim, 88, s.held ? [s.held.x, s.held.y] : null), P = tr.pts; let L = 0, nx = 2 - (T * 9 % 3.1); for (let i = 1; i < P.length; i++) { const dx = P[i][0] - P[i - 1][0], dy = P[i][1] - P[i - 1][1], l = Math.hypot(dx, dy); if (l > 30) continue; while (nx < L + l) { const k = (nx - L) / l; const f = clamp(1.12 - nx / 92, .1, 1); g.q(K.DOT, P[i - 1][0] + dx * k, P[i - 1][1] + dy * k, .3 + .28 * f, .3 + .28 * f, C.aim, .95 * f); nx += 3.1; } L += l; } if (tr.hit) { const e = P[P.length - 1]; g.q(K.RING, e[0], e[1], 2.6, 2.6, C.aim, .9, 0, .16); if (tr.hit.kind != null) g.q(K.RING, tr.hit.x, tr.hit.y, 4 + Math.sin(T * 6) * .3, 4 + Math.sin(T * 6) * .3, PEGC[tr.hit.kind], .7, 0, .14); } }
    for (const p of s.pegs) {
      const c = p.bar ? C.glass : PEGC[p.kind], tw = .5 + .5 * Math.sin(T * 2.2 + p.id * 1.7);
      if (p.gone) { const k = clamp((T - (p.goneT || 0)) / .3, 0, 1); if (p.kind === 1) { const [x, y] = this.starXY(p.star), f = this.creature ? .45 : .85; g.q(K.FLARE, x, y, lerp(8, 3.8, k), lerp(8, 3.8, k), C.thread, f * (.75 + .25 * tw)); } else if (k < 1) g.q(K.GLOW, p.x, p.y, 4 * (1 - k) + 1, 4 * (1 - k) + 1, c, .6 * (1 - k)); continue; }
      const b = back(clamp((age - p.born) / .45, 0, 1)); if (b <= 0) continue; const hk = clamp((T - p.hitT) / .3, 0, 1), pulse = 1 + (1 - hk) * .38 * Math.cos(hk * 9), lit = p.lit ? 1 : 0;
      if (this.creature && p.kind === 1) { const [x, y] = this.starXY(p.star); g.q(K.FLARE, x, y, 4.2, 4.2, C.thread, .5 * (.7 + .3 * tw)); continue; }
      if (p.bar) { const l = Math.hypot(p.x1 - p.x0, p.y1 - p.y0) / 2, a = Math.atan2(p.y1 - p.y0, p.x1 - p.x0), r = p.r * 1.5 * pulse; if (lit) g.q(K.GLOW, p.x, p.y, l + 4, 4.5, c, .55, a); g.q(K.BAR, p.x, p.y, (l + r) * b, r * b, c, 1, a, lit, a); continue; }
      const o = s.open(p); if (p.blink) g.q(K.PETAL, p.x, p.y, 5 * b * pulse, 5 * b * pulse, p.kind === 1 ? [1, .84, .62] : C.petal, (.5 + .5 * o) * (lit ? .55 : .92), 0, o, p.id);
      if (p.ice) g.q(K.ICE, p.x, p.y + 2.3, 3.3 * b, 5.6 * b, C.ice);
      const r = p.r * 1.45 * b * pulse * (.4 + .6 * o) * (p.kind === 1 && !lit ? 1 + .025 * tw : 1); if (lit) g.q(K.GLOW, p.x, p.y, 6.5, 6.5, c, (p.kind ? .55 : .26) + .6 * (1 - hk)); else if (p.kind === 1) g.q(K.GLOW, p.x, p.y, 5.2, 5.2, c, .16 + .14 * tw); else if (p.kind) g.q(K.GLOW, p.x, p.y, 6, 6, c, .3 + .25 * tw);
      g.q(p.kind + 1, p.x, p.y, r, r, c, .55 + .45 * o, 0, lit, p.id);
      if (p.shell) g.q(K.GLOW, p.x, p.y, 6.4, 6.4, [1, .55, .2], .45 + .25 * tw), g.q(K.CRUST, p.x, p.y, r * 1.1, r * 1.1, [.72, .42, .38], 1, 0, p.shell > 1 ? 1 : 0, p.id * 1.7);
    }
    for (const q of s.arms) { g.q(K.GLOW, q.x, q.y, q.len + 5, q.len + 5, C.brass, .13 * over); g.q(K.ARM, q.x, q.y, q.len + 2.6, 2.6, C.brass, over, q.a, 0, q.a); }
    if (over > 0) { // the slinger and the moon
      g.sprite('ring', 50, 9, 13.5, 13.5, { a: over }); const k = this.kick * 2; g.sprite('barrel', 50 - Math.sin(this.aim) * k, 9 - Math.cos(this.aim) * k, 12.4, 12.4, { rot: -this.aim, a: over });
      if ((this.state === 'aim' || this.state === 'intro') && s.wishes > 0) { const [x, y] = Sim.muzzle(this.aim); g.q(K.BALL, x, y, 3.4, 3.4, C.ball, .95, 0, T * 1.5); }
      const mx = s.moonX(), mr = this.mr = lerp(this.mr || 1, s.moonR / MOON_R, .12), sq = 1 + this.moonHit * .22; g.q(K.GLOW, mx, MOON_Y + 3, 17 * mr, 10 * mr, [1, .9, .7], (.16 + (mr - 1) * .9) * over + this.moonHit); g.sprite('moon', mx, MOON_Y + 1.4 + this.moonHit * 1.6, 11.2 * mr * (2 - 1 / sq), 5.6 * mr / sq, { rot: Math.cos(s.time * .85) * .07, a: over, glow: .94 + this.moonHit * .5 });
      if (s.breach > 0) g.q(K.GLOW, 50, H + 6, 70, 14, TONES[0].glow, .3 + .12 * Math.sin(T * 3));
    }
    for (let i = 0; i < this.trail.length; i++) { const q = this.trail[i]; if (!q) continue; const k = 1 - (T - q[2]) / .42; g.q(K.GLOW, q[0], q[1], .7 + 1.9 * k, .7 + 1.9 * k, q[3] ? C.twin : C.ball, .3 * k); }
    if (this.state !== 'clear') for (const b of s.balls) { const c = b.twin ? C.twin : C.ball; if (s.shot && s.shot.lode) g.q(K.RING, b.x, b.y, 5 + Math.sin(T * 8), 5 + Math.sin(T * 8), TONES[2].glow, .8, 0, .14); g.q(K.GLOW, b.x, b.y, 8, 8, c, .5); g.q(K.BALL, b.x, b.y, BALL * 2.6, BALL * 2.6, c, 1, 0, b.a + T * 3); if (b.heavy > 0) { g.q(K.GLOW, b.x, b.y, 11, 11, [1, .45, .5], .8); g.q(K.RING, b.x, b.y, 5.4, 5.4, TONES[9].glow, 1, 0, .3); } if (b.spring > 0) g.q(K.RING, b.x, b.y, 4.6 + Math.sin(T * 18) * .8, 4.6 + Math.sin(T * 18) * .8, TONES[4].glow, .9, 0, .16); if (s.beats > 0) for (const d of [-1, 1]) { const f = Math.sin(T * 14) * .5; g.q(K.STREAK, b.x + d * 3.6, b.y - 1, 3, .8, [.8, .86, 1], 1.2, d > 0 ? Math.PI - .4 - f : .4 + f); } }
  }
}
