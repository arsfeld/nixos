/* The night behind everything. Each sky is painted once: colour, haze, a few hundred stars and the land under
   it. A second sheet over it holds the little that moves, which is some twinkling, the odd shooting star, the
   northern lights and the ring that runs out when a puzzle is finished. */
(() => {
  const SKIES = [
    { top: '#0a1030', mid: '#152153', low: '#2b326b', haze: [96, 112, 226], land: 'hills', near: '#070b24', far: '#10183f' },
    { top: '#060d28', mid: '#0f2350', low: '#214a72', haze: [70, 140, 210], land: 'peaks', near: '#050b20', far: '#122a50' },
    { top: '#0b0f2e', mid: '#1c2157', low: '#413d74', haze: [150, 130, 226], land: 'pines', near: '#060a1f', far: '#171c4a', moon: 1 },
    { top: '#0b0a26', mid: '#241a4e', low: '#5a335f', haze: [184, 92, 178], land: 'mesas', near: '#0a071d', far: '#24153f' },
    { top: '#07102c', mid: '#0f2a57', low: '#1f5270', haze: [70, 160, 200], land: 'sea', near: '#071733', far: '#0c2a4c' },
    { top: '#050a22', mid: '#0b1d42', low: '#1b4a5c', haze: [60, 150, 150], land: 'snow', near: '#0c1838', far: '#14294e', aurora: 1 },
  ];
  class Sky {
    constructor(cv, fx) { this.cv = cv; this.fx = fx; this.g = cv.getContext('2d', { alpha: false }); this.f = fx.getContext('2d'); this.room = 0; this.seed = 1; this.calm = false; this.twinkle = []; this.wave = null; this.shots = []; this.next = 6; this.w = this.h = 0; }
    resize(w, h) { if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.d = Math.min(devicePixelRatio || 1, Math.sqrt(3.6e6 / (w * h)), 2.5); for (const c of [this.cv, this.fx]) { c.width = Math.round(w * this.d); c.height = Math.round(h * this.d); } this.paint(); }
    lay(room, seed) { if (room !== this.room) { this.room = room; if (this.w) this.paint(); } }
    paint() {
      const { g, w, h, d } = this, S = SKIES[this.room], R = Regions.rng(911 + this.room * 77); g.setTransform(d, 0, 0, d, 0, 0); g.globalAlpha = 1;
      const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, S.top); l.addColorStop(.55, S.mid); l.addColorStop(.93, S.low); g.fillStyle = l; g.fillRect(0, 0, w, h);
      // haze: soft noise in a band across the sky, worked out small and drawn large
      const W = 128, H = Math.max(40, Math.round(W * h / w)), c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), im = x.createImageData(W, H), T = Array.from({ length: 4096 }, R);
      const vn = (u, v) => { const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, a = s * s * (3 - 2 * s), b = t * t * (3 - 2 * t), z = (p, q) => T[((p & 63) + (q & 63) * 64)]; return (z(i, j) * (1 - a) + z(i + 1, j) * a) * (1 - b) + (z(i, j + 1) * (1 - a) + z(i + 1, j + 1) * a) * b; };
      const k = 5 / Math.min(W, H), band = (i, j) => { const u = (i / W - .5) * w, v = (j / H - .5) * h; return Math.exp(-(((u * .52 + v * .85) / (Math.max(w, h) * .23)) ** 2)); };
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x0 = i * k, y0 = j * k, u = x0 * .8 - y0 * .6 + 9 + .9 * vn(x0 * 1.3 + 20, y0 * 1.3), v = x0 * .6 + y0 * .8 + 9 + .9 * vn(x0 * 1.3, y0 * 1.3 + 30), n = vn(u, v) * .5 + vn(u * 1.7 - v * 1.2 + 40, u * 1.2 + v * 1.7) * .27 + vn(u * 4.3, v * 4.3 + 5) * .15 + vn(u * 6 - v * 6 + 90, u * 6 + v * 6) * .08, a = Math.max(0, n - .4) * (.22 + 1.05 * band(i, j)), o = (j * W + i) * 4; im.data[o] = S.haze[0]; im.data[o + 1] = S.haze[1]; im.data[o + 2] = S.haze[2]; im.data[o + 3] = Math.min(105, a * 270); }
      x.putImageData(im, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h);
      const ground = h - Math.min(150, h * .15), count = Math.round(Math.min(700, w * h / 1500)); this.twinkle = [];
      for (let i = 0; i < count; i++) { let X = R() * w, Y = R() * ground; if (R() < .45) { const t = (R() - .5) * 1.6, o = (R() + R() + R() - 1.5) * .2 * Math.max(w, h), L = Math.max(w, h); X = w / 2 + t * L * .85 + o * .52; Y = h / 2 - t * L * .52 + o * .85; if (Y > ground) continue; } const r = R() ** 5 * 1.1 + .35, tint = R() < .16 ? '#ffd9ad' : R() < .3 ? '#b9ccff' : '#eaf0ff'; if (r > .8 && this.twinkle.length < 46) { this.twinkle.push([X, Y, r, tint, R() * 9, 1 + R() * 1.6]); continue; } g.globalAlpha = .18 + R() * .62; g.fillStyle = tint; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill(); } g.globalAlpha = 1;
      if (S.moon) { const X = w * .83, Y = ground - Math.min(40, h * .05), r = Math.min(w, h) * .055, m = g.createRadialGradient(X, Y, r * .6, X, Y, r * 5); m.addColorStop(0, '#f6ecd055'); m.addColorStop(1, '#f6ecd000'); g.fillStyle = m; g.fillRect(X - r * 5, Y - r * 5, r * 10, r * 10); g.fillStyle = '#f4ecd8'; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill(); g.fillStyle = '#d9cfbc66'; for (const [a, b, q] of [[-.3, -.2, .24], [.3, .15, .3], [-.15, .45, .16], [.2, -.5, .14]]) { g.beginPath(); g.arc(X + a * r, Y + b * r, q * r, 0, 7); g.fill(); } }
      this.land(S, ground, R);
    }
    land(S, y0, R) {
      const { g, w, h } = this, H = h - y0, ph = R() * 9, line = (f, col, step = 3) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w + step; x += step) g.lineTo(x, f(x)); g.lineTo(w + step, h); g.fill(); };
      const wave = (x, a, b, c) => Math.sin(x / a + ph) * .5 + Math.sin(x / b + ph * 2) * .3 + Math.sin(x / c + ph * 3) * .2, zig = (x, p, s) => { const i = Math.floor(x / p), t = x / p - i, r = (k) => { const v = Math.sin(k * 127.1 + s) * 43758.5; return v - Math.floor(v); }; return r(i) * (1 - t) + r(i + 1) * t; };
      if (S.land === 'hills') { line((x) => y0 + H * .22 - H * .2 * wave(x, 130, 61, 37), S.far); line((x) => y0 + H * .56 - H * .16 * wave(x + 300, 170, 83, 41), S.near); }
      if (S.land === 'peaks') { line((x) => y0 + H * .52 - H * (.62 * zig(x, 74, 3) + .16 * zig(x, 23, 8)), S.far); line((x) => y0 + H * .85 - H * (.44 * zig(x, 58, 5) + .12 * zig(x, 17, 2)), S.near); }
      if (S.land === 'pines') { line((x) => y0 + H * .4 - H * .14 * wave(x, 150, 70, 40), S.far); const base = (x) => y0 + H * .74 - H * .08 * wave(x, 160, 77, 31); line(base, S.near); for (let x = -6; x < w + 8; x += 6 + R() * 8) { const t = H * (.16 + .3 * R()), b = base(x) + 4, z = t * .2; g.beginPath(); g.moveTo(x, b - t); for (let i = 1; i < 5; i++) { g.lineTo(x + z * i * .26, b - t + t * i * .22); g.lineTo(x + z * i * .15, b - t + t * i * .22); } g.lineTo(x + z, b); g.lineTo(x - z, b); for (let i = 4; i; i--) { g.lineTo(x - z * i * .15, b - t + t * i * .22); g.lineTo(x - z * i * .26, b - t + t * i * .22); } g.fill(); } }
      if (S.land === 'mesas') { const m = (x, p, s) => { const v = zig(x, p, s) * 2.2 - .9; return Math.max(0, Math.min(1, v * 7)) * .8 + Math.max(0, Math.min(1, v * 7 - 3)) * .2; }; line((x) => y0 + H * .56 - H * (.38 * m(x, 88, 1) + .10 * m(x + 40, 140, 6)), S.far); line((x) => y0 + H * .84 - H * (.22 * m(x, 126, 4) + .06 * wave(x, 90, 50, 30)), S.near); }
      if (S.land === 'sea') { const y = y0 + H * .2, l = g.createLinearGradient(0, y, 0, h); l.addColorStop(0, '#2b6686'); l.addColorStop(.25, S.far); l.addColorStop(1, S.near); g.fillStyle = l; g.fillRect(0, y, w, h - y); for (let i = 0; i < 90; i++) { const t = R() ** 1.4, Y = y + 2 + t * (h - y); g.globalAlpha = .06 + .2 * R() * (1 - t); g.fillStyle = '#cfe9ff'; g.fillRect(w * .5 + (R() - .5) * w * (.25 + t), Y, 6 + 36 * R() * (.3 + t), 1); } g.globalAlpha = 1; g.fillStyle = S.near; g.beginPath(); g.moveTo(0, y + 3); g.lineTo(0, y - 11); g.quadraticCurveTo(w * .09, y - 14, w * .16, y - 4); g.lineTo(w * .21, y + 3); g.fill(); g.fillRect(w * .07, y - 31, 5, 22); g.fillStyle = '#ffe2a0'; g.fillRect(w * .07, y - 34, 5, 4); }
      if (S.land === 'snow') { line((x) => y0 + H * .4 - H * (.4 * zig(x, 92, 7) + .08 * zig(x, 21, 3)), S.far); const l = g.createLinearGradient(0, y0 + H * .5, 0, h); l.addColorStop(0, '#2c5470'); l.addColorStop(1, S.near); line((x) => y0 + H * .66 - H * .12 * wave(x, 180, 95, 44), l); }
    }
    ripple(x, y, r) { this.wave = { x, y, r, t: 0 }; if (!this.calm) for (let i = 0; i < 3; i++) this.shoot(.5 + i * .45); }
    shoot(wait = 0) { const R = Math.random; this.shots.push({ x: this.w * (.1 + R() * .7), y: this.h * R() * .3, a: .35 + R() * .5, t: -wait, v: 420 + R() * 260 }); }
    get busy() { return !!this.wave || this.shots.length > 0; }
    frame(t, dt, quiet) {
      const { f, w, h, d } = this, S = SKIES[this.room]; if (!w) return; f.setTransform(d, 0, 0, d, 0, 0); f.clearRect(0, 0, w, h); const now = this.calm ? 3 : t;
      if (S.aurora) { // drawn small and stretched, so its curtains are soft
        const c = this.veil ??= document.createElement('canvas'), a = c.getContext('2d'), W = Math.ceil(w / 8), q = Math.ceil(h * .42 / 4); if (c.width !== W || c.height !== q) { c.width = W; c.height = q; } a.globalCompositeOperation = 'source-over'; a.clearRect(0, 0, W, q); a.globalCompositeOperation = 'lighter';
        for (let b = 0; b < 2; b++) for (let i = 0; i < W; i++) { const u = i * 8 / 190 + b * 2.3, y = q * (.42 + b * .26) + Math.sin(u + now * .11) * q * .11 + Math.sin(u * 2.7 - now * .17) * q * .04, H = q * (.42 + .16 * Math.sin(u * 1.9 + now * .23 + b)), o = .15 + .12 * Math.sin(u * 3.1 + now * .31) + .04 * Math.sin(u * 13 + now * .7), l = a.createLinearGradient(0, y - H, 0, y + H * .22); l.addColorStop(0, 'rgba(120,90,220,0)'); l.addColorStop(.45, `rgba(70,170,190,${o * .5})`); l.addColorStop(.82, `rgba(90,240,170,${o})`); l.addColorStop(1, 'rgba(90,240,170,0)'); a.fillStyle = l; a.fillRect(i, y - H, 1, H * 1.22); }
        f.imageSmoothingEnabled = true; f.imageSmoothingQuality = 'high'; f.drawImage(c, 0, 0, W * 8, q * 4); }
      for (const [x, y, r, c, p, v] of this.twinkle) { const k = .62 + .38 * Math.sin(now * v + p); f.globalAlpha = k; f.fillStyle = c; f.beginPath(); f.arc(x, y, r, 0, 7); f.fill(); if (r > 1.05) { f.globalAlpha = k * .5; f.fillRect(x - r * 4, y - .35, r * 8, .7); f.fillRect(x - .35, y - r * 4, .7, r * 8); } }
      if (!this.calm && !quiet && (this.next -= dt) < 0) { this.next = 9 + Math.random() * 16; this.shoot(); }
      for (const s of this.shots) { s.t += dt; if (s.t < 0) continue; const k = s.t / .8, X = s.x + Math.cos(s.a) * s.v * s.t, Y = s.y + Math.sin(s.a) * s.v * s.t, L = 90, l = f.createLinearGradient(X, Y, X - Math.cos(s.a) * L, Y - Math.sin(s.a) * L); l.addColorStop(0, '#ffffff'); l.addColorStop(1, '#bcd4ff00'); f.globalAlpha = Math.max(0, Math.sin(Math.min(1, k) * Math.PI)); f.strokeStyle = l; f.lineWidth = 1.8; f.lineCap = 'round'; f.beginPath(); f.moveTo(X, Y); f.lineTo(X - Math.cos(s.a) * L, Y - Math.sin(s.a) * L); f.stroke(); }
      this.shots = this.shots.filter((s) => s.t < .8);
      if (this.wave) { const W = this.wave; W.t += dt / 1.3; if (W.t >= 1) this.wave = null; else { const r = W.r * (1 - (1 - W.t) ** 2.4), l = f.createRadialGradient(W.x, W.y, Math.max(0, r - 60), W.x, W.y, r); l.addColorStop(0, '#ffe2a000'); l.addColorStop(.8, `rgba(255,226,160,${.32 * (1 - W.t)})`); l.addColorStop(1, '#ffe2a000'); f.globalAlpha = 1; f.fillStyle = l; f.beginPath(); f.arc(W.x, W.y, r, 0, 7); f.fill(); } }
      f.globalAlpha = 1;
    }
  }
  globalThis.Sky = Sky;
})();
