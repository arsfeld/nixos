// The stage: bottle motion, pouring, slosh, particles and the backdrop. Turns game events into animation.
{
  const HF = globalThis.HF;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const back = (t) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);
  const R = Math.random;
  const FALL = 0.075;

  HF.createStage = (gfx) => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const S = {
      bottles: [], jobs: [], parts: [], motes: [], rows: [], time: 0, shape: HF.shape('tube'), size: 4, ring: false, style: 0, symbols: false, world: 0,
      cam: { blur: 1, dark: 0.5, fill: 0.3, rim: 0 }, goal: { blur: 1, dark: 0.5 }, par: [0, 0], parGoal: [0, 0], flood: null, area: { x: 0, y: 0, w: 1, h: 1 }, timers: [], shelf: 1,
    };
    const after = (t, fn) => S.timers.push({ at: S.time + t, fn });
    S.after = after;

    const segsOf = (str, hidden) => {
      const out = [];
      for (let i = 0; i < str.length; i++) {
        const hid = i < hidden ? 1 : 0, last = out[out.length - 1];
        if (last && last.c === str[i] && !hid && !last.goalHid) last.v++;
        else out.push({ c: str[i], v: 1, hid, goalHid: hid });
      }
      return out;
    };
    const vol = (b) => b.segs.reduce((n, s) => n + s.v, 0);
    const makeBottle = (str, hidden) => ({
      shape: S.shape, x: 0, y: 0, hx: 0, hy: 0, s: 60, ang: 0, phi: 0, vphi: 0, wave: 0, cap: 0, capGoal: 0, capV: 0, glow: 0, glowGoal: 0, seed: R() * 50, alpha: 1, flash: 0, dim: 1,
      glowCol: [1, 1, 1], capCol: [1, 1, 1], segs: segsOf(str, hidden), lift: 0, liftV: 0, liftGoal: 0, shake: 0, out: 0, inn: 0, px: 0, pvx: 0, pang: 0, drop: 0, sel: false, hop: 0, hopV: 0, nudge: 0,
    });

    // ---------- layout ----------
    S.layout = (snap) => {
      const n = S.bottles.length, a = S.area, H = S.shape.H;
      if (!n) return;
      if (S.ring) return ringLayout(snap);
      let best = null;
      for (let rows = 1; rows <= 4; rows++) {
        const cols = Math.ceil(n / rows), gap = rows > 1 ? 1.05 : 0.7;
        const s = Math.min(a.w / (cols * 1.42 + 0.1), a.h / (rows * H + (rows - 1) * gap + 0.75), 112);
        if (!best || s > best.s * 1.04) best = { s, rows, cols, gap };
      }
      // Leave air around the board: bottles take about three quarters of the room they could, and never look oversized.
      const { rows, gap } = best, cap = gfx.W < 700 ? Math.min(54, gfx.W * 0.138) : 74;
      const s = Math.min(cap, Math.max(Math.min(best.s, 38), best.s * 0.76));
      const total = (rows * H + (rows - 1) * gap) * s;
      let y = a.y + (a.h - total) / 2 + H * s + 0.2 * s, i = 0;
      S.rows = [];
      S.unit = s;
      for (let r = 0; r < rows; r++) {
        const left = n - i, k = Math.ceil(left / (rows - r));
        const pitch = Math.min(a.w / k, s * 1.78), x0 = a.x + a.w / 2 - (pitch * (k - 1)) / 2;
        S.rows.push({ x: a.x + a.w / 2, y, w: (pitch * (k - 1)) / 2 + s * 0.85 });
        for (let c = 0; c < k; c++, i++) {
          place(S.bottles[i], x0 + pitch * c, y, pitch, s, snap);
        }
        y += (H + gap) * s;
      }
    };
    const place = (b, x, y, pitch, s, snap) => {
      b.hx = x; b.hy = y; b.pitch = pitch; b.sGoal = s;
      if (snap || b.fresh) { b.x = b.px = x; b.y = y; b.s = s; b.fresh = false; }
    };
    // Bonus rounds stand in a ring. Bottles stay upright, so neighbours must clear each other sideways or up and down:
    // take the largest bottles that do, preferring a round ring over a stretched one.
    const ringLayout = (snap) => {
      const n = S.bottles.length, a = S.area, H = S.shape.H, top = gfx.W < 700 ? Math.min(54, gfx.W * 0.138) : 74;
      let best = null;
      for (const ratio of [1, 0.85, 1.2, 0.7, 1.5, 2, 2.8, 4]) for (const turn of [0, 0.5]) for (let s = top; s > 14; s -= 1) {
        const rx0 = (a.w - 1.5 * s) / 2, ry0 = (a.h - (H + 0.95) * s) / 2, rx = Math.min(rx0, ry0 * ratio, s * 3.6), ry = rx / ratio;
        if (rx < s) continue;
        const at = Array.from({ length: n }, (_, i) => { const t = ((i + turn) / n) * Math.PI * 2; return [Math.sin(t) * rx, -Math.cos(t) * ry]; });
        if (at.some((p, i) => at.some((q, j) => j > i && Math.abs(p[0] - q[0]) < s * 1.4 && Math.abs(p[1] - q[1]) < s * (H + 0.5)))) continue;
        const score = s * Math.pow(Math.max(ratio, 1 / ratio), -0.4);
        if (!best || score > best.score + 0.01) best = { score, s, at, rx, ry };
        break;
      }
      if (!best) { S.ring = false; S.layout(snap); S.ring = true; return; }
      const { s, at, rx, ry } = best, ys = at.map((p) => p[1]), mid = a.y + a.h / 2 + (0.35 + H / 2) * s - (Math.min(...ys) + Math.max(...ys)) / 2;
      S.unit = s; S.rows = []; S.hoop = { x: a.x + a.w / 2, y: mid, rx, ry };
      at.forEach(([x, y], i) => place(S.bottles[i], a.x + a.w / 2 + x, mid + y, s * 1.6, s, snap));
    };
    S.setBoard = (board, hidden, opts = {}) => {
      S.jobs = []; S.timers = []; S.flood = null; S.lerps = []; S.shelfGoal = 1;
      S.bottles = board.map((b, i) => makeBottle(b, hidden[i]));
      S.layout(true);
      S.bottles.forEach((b, i) => {
        if (HF.isDone(board[i], S.size)) { b.cap = b.capGoal = 1; b.capCol = HF.RGB[board[i][0]]; b.segs.forEach((s) => (s.hid = s.goalHid = 0)); }
        if (opts.intro) { b.drop = 1; b.dropAt = S.time + 0.05 + i * 0.045; b.alpha = 0; }
      });
      if (opts.intro) after(0.3, () => HF.audio.whoosh());
    };
    S.addBottle = () => {
      const b = makeBottle('', 0);
      b.fresh = true; b.drop = 1; b.dropAt = S.time + 0.1; b.alpha = 0;
      S.bottles.push(b);
      S.layout();
      after(0.42, () => { ring(b.hx, b.hy - b.sGoal * 1.7, b.sGoal * 2.2, [1, 1, 1]); burst(b.hx, b.hy - b.sGoal * 1.6, [1, 1, 1], 14, 3); });
    };
    S.hit = (x, y) => {
      let best = -1, bd = 1e9;
      S.bottles.forEach((b, i) => {
        const dx = Math.abs(x - b.hx), top = b.hy - S.unit * (S.shape.H + 0.45), bot = b.hy + S.unit * 0.42;
        const d = dx + Math.max(0, b.hy - S.unit * S.shape.H - y, y - b.hy);
        if (dx < Math.max(b.pitch / 2, 22) && y > top && y < bot && d < bd) { bd = d; best = i; }
      });
      return best;
    };

    // ---------- events ----------
    S.select = (i) => S.bottles.forEach((b, k) => {
      const on = k === i;
      if (on && !b.sel) { b.vphi += (R() < 0.5 ? -1 : 1) * 1.6; b.wave = Math.max(b.wave, 0.5); }
      b.sel = on; b.liftGoal = on ? 1 : 0;
      if (on) { b.glowGoal = 0.9; b.glowCol = [1, 1, 1]; } else if (!b.hinted) b.glowGoal = 0;
    });
    S.targets = (list) => S.bottles.forEach((b, k) => (b.nudgeOn = list.includes(k)));
    S.hint = (from, to) => S.bottles.forEach((b, k) => {
      b.hinted = k === from || k === to;
      if (b.hinted) { b.glowGoal = 1.25; b.glowCol = k === from ? [1, 0.8, 0.2] : [0.45, 1, 0.75]; b.hopV = k === from ? 5 : 0; } else if (!b.sel) b.glowGoal = 0;
    });
    S.shakeAt = (i) => { const b = S.bottles[i]; b.shake = 1; b.vphi += 2; };
    S.busyOut = (i) => S.bottles[i].out > 0;
    S.busyIn = (i) => S.bottles[i].inn > 0;
    S.idle = () => !S.jobs.length;

    S.pour = (from, to, n, c, cb = {}) => {
      const a = S.bottles[from], b = S.bottles[to];
      const dx = b.hx - a.hx, H = S.shape.H;
      let dir = Math.abs(dx) < 4 ? (b.hx < gfx.W / 2 ? -1 : 1) : Math.sign(dx);
      // Prefer the near side, unless the tilted bottle would leave the screen.
      const reach = H * 0.92 * S.unit;
      const over = (d) => Math.max(0, d > 0 ? reach - b.hx : b.hx + reach - gfx.W);
      if (over(dir) > S.unit * 1.25 && over(-dir) < over(dir)) dir = -dir;
      a.out++; b.inn++;
      a.sel = false; a.liftGoal = 0; a.glowGoal = 0; a.hinted = b.hinted = false; b.glowGoal = 0;
      const v0 = Math.round(vol(a));
      const job = { a, b, n, c, dir, v0, t: 0, poured: 0, landed: 0, phase: 0, x0: a.x, y0: a.y, a0: a.ang, cb, dur: 0.15 + 0.155 * n, tb0: Math.round(vol(b)) + S.jobs.filter((j) => j.b === b).reduce((q, j) => q + (j.n - j.landed), 0) };
      job.th0 = S.shape.pourAngle(v0); job.th1 = S.shape.pourAngle(Math.max(0.02, v0 - n));
      job.move = clamp(0.2 + Math.hypot(dx, b.hy - a.hy) / 2600, 0.22, 0.42);
      S.jobs.push(job);
    };
    const pose = (job, th) => {
      const s = job.a.s, L = S.shape.lipPt, lx = L[0] * job.dir, ly = L[1], c = Math.cos(th), k = Math.sin(th);
      const tx = job.b.hx - job.dir * 0.1 * s, ty = job.b.hy - (S.shape.H + 0.3) * s;
      job.lip = [tx, ty];
      return [tx - s * (lx * c + ly * k), ty + s * (-lx * k + ly * c)];
    };
    const topSeg = (b) => { for (let i = b.segs.length - 1; i >= 0; i--) if (b.segs[i].v > 0.0005) return b.segs[i]; return null; };
    const addTo = (b, c, v) => { let s = topSeg(b); if (!s || s.c !== c || s.goalHid) { b.segs = b.segs.filter((q) => q.v > 0.0005); s = { c, v: 0, hid: 0, goalHid: 0 }; b.segs.push(s); } s.v += v; };
    const takeFrom = (b, v) => { while (v > 1e-5) { const s = topSeg(b); if (!s) return; const k = Math.min(v, s.v); s.v -= k; v -= k; } };

    const stepJob = (j, dt) => {
      const a = j.a, b = j.b, s = a.s;
      j.t += dt;
      if (j.phase === 0) {
        const t = clamp(j.t / j.move, 0, 1), e = ease(t);
        const th = j.dir * mix(Math.abs(j.a0), j.th0, Math.pow(e, 1.5));
        const p = pose(j, th);
        a.ang = th; a.x = mix(j.x0, p[0], e); a.y = mix(j.y0, p[1], e) - Math.sin(e * Math.PI) * s * 0.18;
        if (t >= 1) { j.phase = 1; j.t = 0; HF.audio.pour(j.dur, j.tb0, j.tb0 + j.n); j.cb.flow?.(); }
      } else if (j.phase === 1) {
        const t = clamp(j.t / j.dur, 0, 1), want = j.n * (t * t * (3 - 2 * t) * 0.35 + t * 0.65);
        takeFrom(a, want - j.poured); j.poured = want;
        a.ang = j.dir * S.shape.pourAngle(Math.max(0.02, j.v0 - want));
        [a.x, a.y] = pose(j, a.ang);
        a.phi *= 0.8; a.vphi *= 0.6;
        const tl = clamp((j.t - FALL) / j.dur, 0, 1), l = j.n * (tl * tl * (3 - 2 * tl) * 0.35 + tl * 0.65);
        land(j, l);
        if (t >= 1) {
          j.phase = 2; j.t = 0; j.x0 = a.x; j.y0 = a.y; j.a0 = a.ang;
          a.segs = a.segs.filter((q) => q.v > 0.02); a.segs.forEach((q) => (q.v = Math.round(q.v)));
          j.cb.emptied?.();
        }
      } else {
        const T = j.move * 1.05, t = clamp(j.t / T, 0, 1), e = ease(t);
        if (!j.home) { a.ang = j.a0 * (1 - easeOut(clamp(t * 1.15, 0, 1))); a.x = mix(j.x0, a.hx, e); a.y = mix(j.y0, a.hy, e) - Math.sin(e * Math.PI) * s * 0.12; }
        const tl = clamp((j.dur + j.t - FALL) / j.dur, 0, 1), l = j.n * (tl * tl * (3 - 2 * tl) * 0.35 + tl * 0.65);
        if (!j.full) land(j, l);
        if (!j.full && j.t > FALL + 0.03) { j.full = true; land(j, j.n); b.inn--; if (!b.inn) b.segs.forEach((q) => (q.v = Math.round(q.v))); j.cb.landed?.(); }
        if (t >= 1 && !j.home) { j.home = true; a.ang = 0; a.out--; a.vphi -= j.dir * 2.2; a.wave = Math.max(a.wave, 0.6); if (a.segs.length) HF.audio.drop(); j.cb.home?.(); }
        if (j.home && j.full) j.dead = true;
      }
    };
    const land = (j, l) => {
      const d = l - j.landed;
      if (d <= 0) return;
      addTo(j.b, j.c, d); j.landed = l;
      j.b.wave = Math.min(1.15, j.b.wave + d * 1.6);
      const y = surfaceY(j.b);
      if (R() < 0.75 && !calm) drop(j.b.hx + (R() - 0.5) * 0.3 * j.b.s, y, (R() - 0.5) * 110, -60 - R() * 150, j.b.s * (0.028 + R() * 0.035), HF.RGB[j.c], 0.34, true);
    };
    const surfaceY = (b) => b.y - b.s * S.shape.levelAt(b.phi, vol(b));

    // Undo: the liquid slips back without a second full pour.
    S.unpour = (from, to, n, c) => {
      const a = S.bottles[from], b = S.bottles[to];
      const x0 = b.hx, y0 = surfaceY(b), x1 = a.hx, y1 = a.hy - a.s * S.shape.H;
      takeFrom(b, n); b.segs = b.segs.filter((q) => q.v > 0.02);
      b.capGoal = 0; b.wave = 0.8;
      for (let i = 0; i < n * 7; i++) S.parts.push({ k: 'arc', t: -i * 0.011, d: 0.3, x0, y0, x1, y1, c: HF.RGB[c], s: b.s * (0.07 + R() * 0.07), bend: -b.s * (1.6 + R()), type: 1 });
      a.inn++;
      const T = S.time + 0.26;
      S.lerps = (S.lerps || []).concat({ from: T, to: T + 0.22, a, c, n, got: 0 });
    };
    S.settled = () => !S.jobs.length && !(S.lerps && S.lerps.length);

    S.setHidden = (i, hidden) => { // reveal layers that are now on top
      const b = S.bottles[i];
      let depth = 0, hit = false;
      for (const s of b.segs) { depth += Math.round(s.v); if (s.goalHid && depth > hidden) { s.goalHid = 0; hit = true; } }
      if (hit) { HF.audio.reveal(); burst(b.hx, surfaceY(b) + b.s * 0.3, HF.RGB[topSeg(b).c], 10, 3); }
    };
    S.complete = (i, order) => {
      const b = S.bottles[i], c = HF.RGB[b.segs[0].c];
      b.segs = [{ c: b.segs[0].c, v: S.size, hid: b.segs[0].hid, goalHid: 0 }];
      b.capCol = c; b.capGoal = 1; b.glowCol = c; b.glow = 1.3; b.glowGoal = 0; b.flash = 0.5; b.hopV = 4.4;
      HF.audio.done(order);
      after(0.17, () => {
        const y = b.y - b.s * S.shape.H;
        ring(b.x, b.y - b.s * 1.7, b.s * 2.7, c); burst(b.x, y, c, 20, 3); burst(b.x, y, [1, 0.95, 0.7], 10, 3);
        if (!calm) for (let k = 0; k < 14; k++) confetti(b.x, y, 0.7, c);
      });
    };

    // ---------- particles ----------
    const drop = (x, y, vx, vy, s, c, life, inside) => S.parts.push({ k: 'p', x, y, vx, vy, g: 900, s, c, life, max: life, type: 1, inside });
    const ring = (x, y, s, c) => S.parts.push({ k: 'ring', x, y, s, c, life: 0.55, max: 0.55, type: 5 });
    const burst = (x, y, c, n, type) => { if (calm) n = Math.min(n, 5); for (let i = 0; i < n; i++) { const a = R() * 6.283, v = 60 + R() * 260; S.parts.push({ k: 'p', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, g: 120, dr: 2.6, s: (0.08 + R() * 0.16) * S.unit, c, life: 0.4 + R() * 0.5, max: 0.8, type, add: 0.85, rot: R() * 3, vr: (R() - 0.5) * 6 }); } };
    const confetti = (x, y, pow, c) => { const a = -Math.PI / 2 + (R() - 0.5) * 1.9, v = (260 + R() * 620) * pow; S.parts.push({ k: 'conf', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 620, dr: 1.7, s: 4 + R() * 5, c: c || HF.RGB['abcdefghi'[(R() * 9) | 0]], life: 1.6 + R() * 1.4, max: 3, type: R() < 0.2 ? 1 : 2, rot: R() * 6, vr: (R() - 0.5) * 12, f: R() * 6, vf: 5 + R() * 9 }); };
    S.party = () => { if (calm) return; for (let i = 0; i < 90; i++) confetti(i % 2 ? -10 : gfx.W + 10, gfx.H * 0.62, 1.25); S.parts.slice(-90).forEach((p, i) => { p.vx = (i % 2 ? 1 : -1) * Math.abs(p.vx) * 1.3 + (i % 2 ? 160 : -160); }); };
    S.coins = (x, y, tx, ty, n, each) => { for (let i = 0; i < n; i++) S.parts.push({ k: 'arc', t: -i * 0.055, d: 0.6, x0: x + (R() - 0.5) * 60, y0: y + (R() - 0.5) * 24, x1: tx, y1: ty, c: [1, 0.76, 0.16], s: 10, bend: -80 - R() * 60, type: 1, cb: () => each(i) }); };

    // The colours leave the bottles and flood the landscape.
    S.release = (fillTo, done) => {
      const L = S.bottles.filter((b) => b.segs.length);
      S.goal = { blur: 0, dark: 0 };
      L.forEach((b, i) => after(0.1 + i * 0.05, () => { b.hopV = 6; b.flash = 0.45; }));
      const T = 0.45 + L.length * 0.05;
      after(T, () => { HF.audio.win(); S.party(); });
      L.forEach((b, i) => after(T + i * 0.06, () => {
        b.capGoal = 0; b.drain = 1; b.wave = 1;
        const c = HF.RGB[b.segs[0].c];
        for (let k = 0; k < (calm ? 4 : 20); k++) S.parts.push({ k: 'arc', t: -k * 0.026, d: 0.85 + R() * 0.25, x0: b.x, y0: b.y - b.s * S.shape.H, x1: gfx.W * (0.5 + (R() - 0.5) * 0.7), y1: gfx.H * (0.56 + (R() - 0.5) * 0.2), c, s: b.s * (0.09 + R() * 0.16), bend: -gfx.H * (0.16 + R() * 0.22), type: k % 3 ? 1 : 0, big: 1 });
      }));
      after(T + 0.55, () => { S.flood = { from: S.cam.fill, to: 1.08, t: 0, d: 1.5 }; });
      if (fillTo < 1) after(T + 3.2, () => { S.flood = { from: S.cam.fill, to: fillTo, t: 0, d: 3.5, soft: 1 }; });
      after(T + 1.1, () => S.bottles.forEach((b, i) => { b.leave = S.time + i * 0.03; }));
      after(T + 0.9, () => { S.shelfGoal = 0; });
      after(T + 1.75, done);
    };

    const PAL = [
      { type: 0, add: 1, c: [1, 0.8, 0.5], n: 22, s: [2, 5], vy: -9, vx: 6 }, { type: 4, add: 0, c: [1, 0.72, 0.82], n: 24, s: [4, 9], vy: 34, vx: -22 }, { type: 0, add: 1, c: [1, 0.55, 0.2], n: 26, s: [2, 5], vy: -30, vx: 16 },
      { type: 0, add: 0.6, c: [0.85, 0.95, 1], n: 34, s: [1.5, 4], vy: 20, vx: -6 }, { type: 6, add: 0.4, c: [0.8, 1, 1], n: 22, s: [3, 10], vy: -34, vx: 4 }, { type: 3, add: 1, c: [1, 0.92, 0.85], n: 24, s: [3, 9], vy: -6, vx: 8 },
    ];
    S.setWorld = (w) => {
      S.world = w; gfx.paint(w);
      const m = PAL[w];
      S.motes = Array.from({ length: calm ? 0 : m.n }, () => ({ x: R(), y: R(), s: mix(m.s[0], m.s[1], R()), p: R() * 6, k: 0.6 + R() * 0.8 }));
    };

    // ---------- frame ----------
    const stepBottle = (b, dt) => {
      if (b.sGoal) b.s += (b.sGoal - b.s) * Math.min(1, dt * 10);
      if (b.drop) {
        const t = (S.time - b.dropAt) / 0.62;
        if (t < 0) return;
        b.alpha = Math.min(1, t * 4);
        b.hopOff = (1 - back(clamp(t, 0, 1))) * -b.s * 3.2;
        if (t >= 1) { b.drop = 0; b.hopOff = 0; }
        if (!b.landedOnce && t > 0.5) { b.landedOnce = true; b.vphi += (R() - 0.5) * 7; b.wave = 0.9; if (R() < 0.5) HF.audio.drop(); }
      }
      if (!b.out) {
        // lift is a spring, everything else eases home
        b.liftV += ((b.liftGoal - b.lift) * 420 - b.liftV * 24) * dt; b.lift += b.liftV * dt;
        b.hopV -= 26 * dt; b.hop += b.hopV * dt; if (b.hop < 0) { b.hop = 0; b.hopV = b.hopV < -2.4 ? -b.hopV * 0.32 : 0; }
        b.shake = Math.max(0, b.shake - dt * 2.8);
        const wob = Math.sin(b.shake * 26) * b.shake * 0.12 * b.s;
        const nx = b.hx + wob, ny = b.hy - b.lift * b.s * 0.36 - b.hop * b.s * 0.3 + (b.hopOff || 0);
        const k = b.fly ? 1 : Math.min(1, dt * 22);
        b.x += (nx - b.x) * k; b.y += (ny - b.y) * Math.min(1, dt * 40);
        b.ang = Math.sin(b.shake * 26 + 1) * b.shake * 0.05;
      } else { b.lift = b.liftV = b.hop = b.hopV = 0; }
      // slosh: a damped pendulum driven by how the bottle moves
      const vx = (b.x - b.px) / dt, ax = (vx - b.pvx) / dt, va = (b.ang - b.pang) / dt;
      b.px = b.x; b.pvx = vx; b.pang = b.ang;
      b.vphi += clamp(-ax / b.s * 0.9, -160, 160) * dt * 0.9 - clamp(va, -9, 9) * dt * 3.2;
      b.vphi += (-b.phi * 150 - b.vphi * 4.6) * dt;
      b.vphi = clamp(b.vphi, -9, 9);
      b.phi = clamp(b.phi + b.vphi * dt, -0.34, 0.34);
      b.wave = Math.max(0, b.wave - dt * (0.7 + b.wave)) ; b.wave = Math.min(1.2, Math.max(b.wave, Math.abs(b.vphi) * 0.07));
      b.glow += (b.glowGoal * (b.hinted ? 0.7 + 0.35 * Math.sin(S.time * 6) : 1) - b.glow) * Math.min(1, dt * 9);
      b.flash = Math.max(0, b.flash - dt * 1.7);
      b.capV += ((b.capGoal - b.cap) * 520 - b.capV * 27) * dt; b.cap = clamp(b.cap + b.capV * dt, 0, 1.06);
      for (const s of b.segs) s.hid += (s.goalHid - s.hid) * Math.min(1, dt * 7);
      for (let i = b.segs.length - 1; i > 0; i--) { const p = b.segs[i - 1], q = b.segs[i]; if (p.c === q.c && !p.goalHid && !q.goalHid && p.hid < 0.03 && q.hid < 0.03) { p.v += q.v; b.segs.splice(i, 1); } }
      if (b.drain) { const v = vol(b); if (v > 0.01) takeFrom(b, dt * 5.5); else { b.segs = []; b.drain = 0; } }
      if (b.leave && S.time > b.leave) { b.alpha = Math.max(0, b.alpha - dt * 2.6); b.hy += dt * b.s * 1.6; }
    };
    const stepPart = (p, dt) => {
      if (p.k === 'arc') { p.t += dt; if (p.t > p.d) { p.life = 0; p.cb?.(); p.dead = true; } return; }
      p.life -= dt; if (p.life <= 0) { p.dead = true; return; }
      if (p.k === 'ring') return;
      const dr = Math.exp(-(p.dr || 0) * dt);
      p.vx *= dr; p.vy = p.vy * dr + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.vr) p.rot += p.vr * dt; if (p.vf) p.f += p.vf * dt;
    };
    const drawPart = (p) => {
      const c = p.c;
      if (p.k === 'arc') {
        if (p.t < 0) return;
        const t = ease(clamp(p.t / p.d, 0, 1)), x = mix(p.x0, p.x1, t), y = mix(p.y0, p.y1, t) + p.bend * Math.sin(t * Math.PI), f = p.big ? Math.min(1, (1 - p.t / p.d) * 4) : 1;
        if (p.big) gfx.sprite(x, y, p.s * 4, p.s * 4, 0, 0, 1, c[0], c[1], c[2], 0.35 * f);
        gfx.sprite(x, y, p.s, p.s, 0, p.type, p.type ? 0 : 1, c[0], c[1], c[2], f);
      } else if (p.k === 'ring') { const t = 1 - p.life / p.max, s = p.s * easeOut(t); gfx.sprite(p.x, p.y, s, s, 0, 5, 1, c[0], c[1], c[2], (1 - t) * 0.75); }
      else if (p.k === 'conf') gfx.sprite(p.x, p.y, p.s, p.s * (p.type === 2 ? Math.max(0.12, Math.abs(Math.cos(p.f))) * 0.7 : 0.6), p.rot, p.type, 0, c[0], c[1], c[2], Math.min(1, p.life * 2));
      else { const k = Math.min(1, p.life / p.max * 2); gfx.sprite(p.x, p.y, p.s * (p.type === 3 ? k : 1), p.s * (p.type === 3 ? k : 1), p.rot || 0, p.type, p.add || 0, c[0], c[1], c[2], k); }
    };

    S.frame = (dtReal) => {
      let dt = Math.min(dtReal, 0.05);
      S.time += dt;
      for (const t of S.timers.slice()) if (S.time >= t.at) { S.timers.splice(S.timers.indexOf(t), 1); t.fn(); }
      const steps = Math.ceil(dt / 0.0125), h = dt / steps;
      for (let k = 0; k < steps; k++) { for (const j of S.jobs) if (!j.dead) stepJob(j, h); S.jobs = S.jobs.filter((j) => !j.dead); for (const b of S.bottles) stepBottle(b, h); }
      if (S.lerps) S.lerps = S.lerps.filter((l) => {
        const want = l.n * clamp((S.time - l.from) / (l.to - l.from), 0, 1);
        if (want > l.got) { addTo(l.a, l.c, want - l.got); l.got = want; l.a.wave = 0.7; }
        if (want >= l.n) { l.a.inn--; l.a.segs.forEach((q) => (q.v = Math.round(q.v))); return false; }
        return true;
      });
      for (const p of S.parts) stepPart(p, dt);
      S.parts = S.parts.filter((p) => !p.dead);
      const C = S.cam;
      C.blur += (S.goal.blur - C.blur) * Math.min(1, dt * 3.2); C.dark += (S.goal.dark - C.dark) * Math.min(1, dt * 3.2);
      if (S.flood) { const f = S.flood; f.t += dt / f.d; const e = ease(clamp(f.t, 0, 1)); C.fill = mix(f.from, f.to, e); C.rim = Math.sin(clamp(f.t, 0, 1) * Math.PI) * (f.soft ? 0.12 : 0.8); if (f.t >= 1) { S.flood = null; C.rim = 0; } }
      for (const i of [0, 1]) S.par[i] += (S.parGoal[i] - S.par[i]) * Math.min(1, dt * 3);
      S.shelfA += (S.shelfGoal - S.shelfA) * Math.min(1, dt * 4);
      S.draw(dt);
    };

    S.draw = (dt) => {
      if (gfx.lost) return;
      const C = S.cam;
      gfx.backdrop({ blur: C.blur, fill: C.fill, rim: C.rim, dark: C.dark, time: S.time, px: S.par[0] + (calm ? 0 : Math.sin(S.time * 0.13) * 0.4), py: S.par[1] + (calm ? 0 : Math.cos(S.time * 0.11) * 0.3) });
      const m = PAL[S.world], dimM = 1 - C.dark * 0.8;
      for (const q of S.motes) {
        q.y += (m.vy * q.k * dt) / gfx.H; q.x += ((m.vx * q.k + Math.sin(S.time * q.k + q.p) * 14) * dt) / gfx.W;
        q.y = ((q.y % 1) + 1) % 1; q.x = ((q.x % 1) + 1) % 1;
        const edge = Math.min(1, Math.min(q.y, 1 - q.y) * 8), tw = m.type === 4 || m.type === 6 ? 0.9 : 0.5 + 0.5 * Math.sin(S.time * q.k * 1.7 + q.p * 3), z = m.type === 0 ? 2.4 : 1;
        gfx.sprite(q.x * gfx.W, q.y * gfx.H, q.s * z, q.s * z, m.type === 4 ? S.time * q.k + q.p : 0, m.type, m.add, m.c[0], m.c[1], m.c[2], edge * tw * dimM * 0.9 * clamp(C.fill * 1.4, 0.25, 1));
      }
      const s = S.unit || 1;
      if (S.shelf) for (const r of S.rows) gfx.sprite(r.x, r.y + s * 0.06, r.w, s * 0.34, 0, 8, 0, 0.72, 0.78, 0.98, 0.42 * S.shelfA);
      if (S.ring && S.hoop) for (const [k, al] of [[1.19, 0.5], [1.25, 0.2]]) gfx.sprite(S.hoop.x, S.hoop.y, S.hoop.rx * k, S.hoop.ry * k, 0, 5, 0, 0.86, 0.9, 1, al * S.shelfA);
      for (const b of S.bottles) {
        const up = clamp(1 - (b.hy - b.y) / (b.s * 2.4), 0, 1) * (b.out ? 0.25 : 1) * b.alpha;
        gfx.sprite(b.hx, b.hy + s * 0.0, s * 0.62, s * 0.15, 0, 7, 0, 0.02, 0.02, 0.10, 0.62 * up);
        if (b.segs.length) { const g = b.segs[0], c = HF.RGB[g.c], k = 1 - g.hid; gfx.sprite(b.hx + s * 0.1, b.hy + s * 0.05, s * 0.85, s * 0.2, 0, 7, 1, mix(0.3, c[0], k), mix(0.33, c[1], k), mix(0.5, c[2], k), 0.6 * up); }
      }
      gfx.flush();
      const o = { time: S.time, style: S.style, symbols: S.symbols, sky: S.world === 3 ? [0.6, 0.8, 0.95] : S.world === 2 ? [1, 0.82, 0.72] : [0.86, 0.88, 1] };
      gfx.beginBottles(o);
      for (const b of S.bottles) if (!b.out && b.alpha > 0.01) gfx.bottle(b);
      for (const j of S.jobs) {
        if (j.phase === 0 || !j.lip || j.full) continue;
        const t = j.phase === 1 ? j.t : j.dur + j.t, y1 = surfaceY(j.b), y0 = j.lip[1] - j.a.s * 0.02;
        const head = clamp(t / FALL, 0, 1), tail = clamp((t - j.dur) / FALL, 0, 1);
        const w = j.a.s * 0.105 * (0.8 + 0.35 * Math.sin(clamp(t / j.dur, 0, 1) * Math.PI));
        gfx.stream({ x0: j.lip[0], y0, x1: j.b.hx, y1: y1 + j.b.s * 0.03, head: head + (head >= 1 ? 0.2 : 0), tail, w, c: j.c, time: S.time });
      }
      gfx.beginBottles(o);
      for (const b of S.bottles) if (b.out && b.alpha > 0.01) gfx.bottle(b);
      for (const p of S.parts) drawPart(p);
      gfx.flush();
    };
    S.shelfA = 1;
    return S;
  };
}
