/* The game itself: screens, touches, saving, lessons, hints and what is said. */
{
  const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)], KEY = 'tilewright.v1';
  const { puzzle, squeeze, ticks, full, hint: think, pattern, rng, seed } = Logic, { hex, FL } = Scene;
  const PICS = WALLS.flatMap((w, i) => w.pics.map((p, j) => ({ ...p, wall: i, j }))), TOTAL = PICS.length;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), pad = (n) => String(n).padStart(2, '0'), clock = (s) => Math.floor(s / 60) + ':' + pad(Math.floor(s % 60)), root = document.documentElement;

  /* ---------- the save ---------- */
  const blank = { v: 1, done: {}, daily: {}, made: 0, seen: {}, cur: {}, set: { music: .6, sfx: .9, auto: true, flag: true, calm: matchMedia('(prefers-reduced-motion:reduce)').matches } };
  let save = blank;
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && typeof s === 'object') save = { ...blank, ...s, set: { ...blank.set, ...s.set } }; } catch {}
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };
  const count = (o) => Object.keys(o).length, ymd = (d = new Date()) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  const streak = () => { let n = 0; const d = new Date(); d.setHours(12); if (!save.daily[ymd(d)]) d.setDate(d.getDate() - 1); while (save.daily[ymd(d)]) { n++; d.setDate(d.getDate() - 1); } return n; };
  const nextPic = (after = -1) => { for (let k = 1; k <= TOTAL; k++) { const i = (after + k) % TOTAL; if (!save.done[i]) return i; } return -1; };
  const open = () => { const k = Object.keys(save.cur).filter((x) => x[0] === 'r').pop(); return k ? +k.slice(1) : -1; };

  /* ---------- colours for patterns ---------- */
  const GLAZES = [['#eef4fb', '#1f4fc0', '#f7c531', '#7fc4ea'], ['#fbe9c6', '#1a8f86', '#e2553a', '#f3b43a'], ['#f8d24a', '#23409b', '#ffffff', '#e8603c'], ['#d9eef0', '#d14a33', '#22366f', '#f3b43a'], ['#1e3a86', '#f4f8fc', '#f7c531', '#5fb3e6'], ['#f7e3e6', '#8d2f55', '#2b8f7b', '#f08a4b'], ['#dcefd2', '#23694a', '#f7c531', '#e8603c']];
  function glaze(p, key) {
    const { w, h, sol } = p, pal = GLAZES[seed('glaze' + key) % GLAZES.length].map(String), id = new Int16Array(w * h).fill(-1), blobs = [];
    for (let s = 0; s < w * h; s++) if (id[s] < 0) { const b = { on: sol[s], n: 0, edge: false, r: 0 }, q = [s]; id[s] = blobs.length; while (q.length) { const c = q.pop(), x = c % w, y = (c / w) | 0; b.n++; b.r += Math.hypot(x - (w - 1) / 2, y - (h - 1) / 2); if (!x || !y || x === w - 1 || y === h - 1) b.edge = true; for (const [i, j] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (i >= 0 && j >= 0 && i < w && j < h && id[j * w + i] < 0 && sol[j * w + i] === b.on) { id[j * w + i] = blobs.length; q.push(j * w + i); } } b.r /= b.n; blobs.push(b); }
    const most = Math.max(...blobs.filter((b) => b.on).map((b) => b.n)); return Array.from(id, (i) => { const b = blobs[i]; return b.on ? (b.n > most * .55 ? pal[1] : b.r < w * .3 ? pal[2] : pal[3]) : b.edge ? pal[0] : b.r < w * .22 ? pal[2] : pal[3]; });
  }

  /* ---------- the wall ---------- */
  // Without WebGL 2 the same tiles are drawn flat.
  class Flat {
    constructor(cv) { this.g = cv.getContext('2d'); this.cv = cv; this.slab = [0, 0, 0, 0]; this.board = [0, 0, 10, 0]; this.n = [1, 1]; this.marks = new Uint8Array(4); this.glass = []; }
    resize(W, H) { this.W = W; this.H = H; this.d = Math.min(2, devicePixelRatio || 1); this.cv.width = W * this.d; this.cv.height = H * this.d; }
    draw(t, a, n) {
      const g = this.g, rgb = (v, i) => `rgb(${v[i] * 255},${v[i + 1] * 255},${v[i + 2] * 255})`, [bx, by, c, on] = this.board; g.setTransform(this.d, 0, 0, this.d, 0, 0); g.fillStyle = rgb(this.wall, 0); g.fillRect(0, 0, this.W, this.H); g.fillStyle = '#e9eff6'; g.fillRect(...this.slab);
      if (on > .5) for (let i = 0; i < this.n[0] * this.n[1]; i++) { const x = bx + (i % this.n[0]) * c, y = by + ((i / this.n[0]) | 0) * c, m = this.marks[i * 4]; g.fillStyle = '#c6d1e0'; g.fillRect(x + c * .04, y + c * .04, c * .92, c * .92); if (m > 90) { g.strokeStyle = '#4a5b7e'; g.lineWidth = c * .07; g.beginPath(); g.moveTo(x + c * .32, y + c * .32); g.lineTo(x + c * .68, y + c * .68); g.moveTo(x + c * .68, y + c * .32); g.lineTo(x + c * .32, y + c * .68); g.stroke(); } }
      if (this.lines > .5) { g.fillStyle = '#33559a'; for (let i = 5; i < this.n[0]; i += 5) g.fillRect(bx + i * c - 1, by, 2, c * this.n[1]); for (let i = 5; i < this.n[1]; i += 5) g.fillRect(bx, by + i * c - 1, c * this.n[0], 2); }
      for (let i = 0; i < n * FL; i += FL) { const k = Math.cos(a[i + 5]), s = a[i + 2] * .92, w = s * Math.abs(k); g.globalAlpha = a[i + 6]; g.fillStyle = rgb(a, i + (k >= 0 ? 8 : 11)); g.fillRect(a[i] - w / 2, a[i + 1] - s / 2, w, s); } g.globalAlpha = 1;
    }
  }
  let scene; try { scene = new Scene($('#view')); } catch (e) { console.warn('drawing flat tiles:', e.message); const v = $('#view'), n = v.cloneNode(); v.replaceWith(n); scene = new Flat(n); }

  const B = $('#board'), G = $('#grid'), rowsEl = $('#rows'), colsEl = $('#cols'), glow = $('#glow'), card = $('#card'), lens = $('#lens'), slide = $('#slide'), finger = $('#finger'), bubble = $('#count');
  const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)'; document.body.append(probe);
  let P = null, screen = '', mode = 1, V = { x: 0, y: 0, c: 30, gl: 0, gt: 0, pad: 10, grid: 1 }, V0 = V, V1 = V, moveAt = -9, moveFor = .6, now = 0, busy = 0;
  const COBALT = hex('#1f45bd'), BARE = hex('#dde5ef'); let inst = new Float32Array(FL * 400);

  // Where the picture goes, by what is on screen.
  function target() {
    const W = innerWidth, H = innerHeight, side = W / H > 1.12, s = getComputedStyle(probe), st = parseFloat(s.paddingTop) || 0, sb = parseFloat(s.paddingBottom) || 0, { w, h } = P.pz; document.body.classList.toggle('side', side);
    const put = (x0, x1, y0, y1, most, padk = .34) => { const c = Math.min((x1 - x0) / (w + padk * 2), (y1 - y0) / (h + padk * 2), most); return { x: (x0 + x1) / 2 - w * c / 2, y: (y0 + y1) / 2 - h * c / 2, c, gl: 0, gt: 0, pad: c * padk, grid: 1 }; };
    if (screen !== 'game') {
      if (side) return put(W * .5, W - Math.max(24, W * .05), 30, H - 30, 60);
      const a = $('#home h1').getBoundingClientRect(), b = $('#home nav').getBoundingClientRect(); return put(24, W - 24, (a.bottom || H * .3) + 20, (b.top || H * .7) - 20, 46);
    }
    if (P.won) {
      const a = side ? [226, W - Math.max(370, W * .33), 20 + st, H - 20 - sb] : [18, W - 18, st + 72, H - sb - 268]; if (P.kind === 'pic') return put(...a, 58);
      const m = { ...put(...a, 58) }, c = Math.max(12, Math.min(W, H) / (w * (side ? 2.3 : 2.05))), cx = m.x + w * m.c / 2, cy = m.y + h * m.c / 2; return { ...m, c, x: cx - w * c / 2, y: cy - h * c / 2, pad: Math.max(W, H) * 1.3, wide: true };
    }
    const box = side ? [Math.max(150, W * .15), W - Math.min(340, W * .31) - 34, st + 12, H - sb - 12] : [7, W - 7, st + 66, H - sb - 122], digits = Math.max(...P.pz.lines.slice(0, h).map((l) => l.clue.reduce((a, v) => a + String(v).length * .63, 0) + Math.max(0, l.clue.length - 1) * .33)), tall = Math.max(...P.pz.lines.slice(h).map((l) => l.clue.length || 1));
    const fit = (c) => { const f = clamp(c * .56, 12.5, 25), gp = clamp(c * .2, 4, 9), p = 6; return { c, f, gp, pad: p, gl: Math.max(digits, .8) * f + gp + 9, gt: tall * f * 1.12 + gp + 4, grid: 1 }; };
    let lo = 8, hi = 66; for (let i = 0; i < 22; i++) { const c = (lo + hi) / 2, m = fit(c); (m.gl + w * c + m.pad * 2 <= box[1] - box[0] && m.gt + h * c + m.pad * 2 <= box[3] - box[2]) ? lo = c : hi = c; }
    const m = fit(Math.floor(lo * 2) / 2), tw = m.gl + w * m.c, th = m.gt + h * m.c; m.x = Math.round((box[0] + box[1]) / 2 - tw / 2 + m.gl); m.y = Math.round((box[2] + box[3]) / 2 - th / 2 + m.gt); return m;
  }
  function layout(ease) {
    if (!P) return; scene.resize(innerWidth, innerHeight); V1 = target(); document.body.classList.toggle('wide', !!V1.wide); if (ease && !save.set.calm) { V0 = { ...V }; moveAt = now; moveFor = ease; busy = Math.max(busy, now + ease + .1); } else { V0 = V1; V = { ...V1 }; moveAt = -9; }
    if (screen === 'game' && !P.won) {
      const { x, y, c, gl, gt, f, gp } = V1, { w, h } = P.pz, set = (e, l, t, W, H) => { e.style.left = l + 'px'; e.style.top = t + 'px'; e.style.width = W + 'px'; e.style.height = H + 'px'; };
      root.style.setProperty('--c', c + 'px'); root.style.setProperty('--f', f + 'px'); root.style.setProperty('--gx', f * .33 + 'px'); root.style.setProperty('--gp', gp + 'px');
      set(rowsEl, x - gl, y, gl - 1, h * c); set(colsEl, x, y - gt, w * c, gt - 1); set(G, x, y, w * c, h * c); if (P.shown) show(P.shown);
    }
    poke();
  }
  const poke = (s = 0) => { busy = Math.max(busy, now + s); dirty = true; }; let dirty = true;

  /* ---------- putting a puzzle up ---------- */
  function hang(how) {
    const n = how.pz.w * how.pz.h; hush(); P = { t: 0, hist: [], won: false, hinted: false, st: new Uint8Array(n), auto: new Uint8Array(n), ...how };
    P.col = P.ink.map(hex); P.pr = new Float32Array(n); P.due = new Float32Array(n); P.on = new Uint8Array(n); P.face = new Uint8Array(n); P.mk = new Float32Array(n); P.turn = new Float32Array(n).fill(1e9); P.shine = new Float32Array(n).fill(-9); P.seed = Array.from({ length: n }, (_, i) => (i * .6180339 + .137) % 1);
    scene.n = [P.pz.w, P.pz.h]; scene.marks = new Uint8Array(n * 4); const W = WALLS[P.wall]; scene.wall = hex(W.wall); scene.lit = hex(W.lit); root.style.setProperty('--on', W.on); document.body.style.background = W.wall; $('meta[name=theme-color]').content = W.wall; Sound.wall(P.wall);
    B.classList.toggle('away', screen !== 'game' || P.won); if (screen !== 'game') return;
    const make = (l) => `<div class="cl${l.i % 2 ? '' : ' alt'}" style="${l.row ? 'top' : 'left'}:calc(var(--c)*${l.i})">${(l.clue.length ? l.clue : [0]).map((v) => `<b>${v}</b>`).join('')}</div>`;
    rowsEl.innerHTML = P.pz.lines.filter((l) => l.row).map(make).join(''); colsEl.innerHTML = P.pz.lines.filter((l) => !l.row).map(make).join(''); P.els = [...rowsEl.children, ...colsEl.children]; P.full = P.pz.lines.map(() => false); $('#focus').hidden = true;
  }
  const lineOf = (c) => [P.pz.lines[(c / P.pz.w) | 0], P.pz.lines[P.pz.h + (c % P.pz.w)]];
  const seen = (l, st = P.st) => l.cells.map((c) => st[c] || (P.auto[c] ? 2 : 0));

  // Make the screen agree with P.st.
  function sync(quiet) {
    const { st, pz } = P, was = P.full; P.auto.fill(0); P.full = pz.lines.map((l) => full(l.cells.map((c) => st[c]), l.clue));
    if (save.set.auto || P.steps) pz.lines.forEach((l, i) => { if (P.full[i]) for (const c of l.cells) if (!st[c]) P.auto[c] = 1; });
    let fresh = 0;
    pz.lines.forEach((l, i) => {
      const e = P.els[i], ok = ticks(seen(l), l.clue); [...e.children].forEach((b, k) => b.classList.toggle('ok', !!ok[k])); e.classList.toggle('done', P.full[i]); e.classList.toggle('no', save.set.flag && !P.won && !squeeze(l.cells.map((c) => st[c]), l.clue));
      if (P.full[i] && !was[i] && !quiet && l.clue.length) { fresh++; e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); l.cells.forEach((c, k) => { P.shine[c] = now + k * .022; }); }
    });
    for (let c = 0; c < st.length; c++) { P.on[c] = st[c] === 1 ? 1 : 0; if (quiet) { P.pr[c] = P.on[c]; P.mk[c] = st[c] === 2 || P.auto[c] ? 1 : 0; } }
    if (fresh && !P.won) Sound.line(P.full.filter(Boolean).length); $('#bUndo').disabled = !P.hist.length; poke(.7); return fresh;
  }
  const stash = () => { if (P.kind === 'home' || P.won || P.steps) return; delete save.cur[P.key]; if (P.st.some((v) => v)) { save.cur[P.key] = { s: P.st.join(''), t: Math.round(P.t), ...(P.hinted && { h: 1 }), ...(P.size && { n: P.size }) }; const k = Object.keys(save.cur); for (const o of k.slice(0, Math.max(0, k.length - 16))) delete save.cur[o]; } keep(); };

  /* ---------- moves ---------- */
  function after(quiet) { sync(quiet); if (P.pz.sol.every((v, c) => (P.st[c] === 1) === !!v)) return win(); stash(); if (P.steps) step(); }
  const change = (f) => { P.hist.push(P.st.slice()); if (P.hist.length > 400) P.hist.shift(); f(); };
  const buzz = (ms) => { try { save.set.calm || navigator.vibrate?.(ms); } catch {} };
  let grab = null;
  const cellAt = (e, any) => { const { x, y, c } = V1, { w, h } = P.pz, i = Math.floor((e.clientX - x) / c), j = Math.floor((e.clientY - y) / c); return any ? [clamp(i, 0, w - 1), clamp(j, 0, h - 1)] : i >= 0 && j >= 0 && i < w && j < h ? j * w + i : -1; };
  const cross = (c) => P.els.forEach((e, i) => e.classList.toggle('at', c >= 0 && (i === ((c / P.pz.w) | 0) || i === P.pz.h + (c % P.pz.w))));
  function brush(c) {
    const { from, to } = grab, s = P.st[c]; if (s !== from || (to && P.auto[c])) return; if (P.steps && (to !== 1 || !P.step?.cells?.includes(c))) return;
    P.st[c] = to; P.on[c] = to === 1 ? 1 : 0; grab.n++; grab.last = c; to === 1 ? Sound.lay(grab.n - 1) : to === 2 ? Sound.mark(grab.n) : from === 1 ? Sound.lift() : Sound.mark(0); if (to === 1) buzz(8); poke(.4);
  }
  function tally(e, c) { // how long the run under the finger is
    if (!grab.axis || !grab.to) { bubble.hidden = true; return; } const l = lineOf(c)[grab.axis === 'x' ? 0 : 1], at = l.cells.indexOf(c); let a = at, b = at; const same = (i) => P.st[l.cells[i]] === grab.to; while (a > 0 && same(a - 1)) a--; while (b < l.cells.length - 1 && same(b + 1)) b++;
    bubble.hidden = !same(at); bubble.textContent = b - a + 1; bubble.classList.toggle('mark', grab.to === 2); bubble.style.left = clamp(e.clientX, 34, innerWidth - 34) + 'px'; bubble.style.top = Math.max(104, e.clientY) + 'px';
  }
  G.addEventListener('pointerdown', (e) => {
    Sound.init(); if (grab || !P || P.won || screen !== 'game') return; const c = cellAt(e); if (c < 0) return; e.preventDefault(); $('#focus').hidden = true; if (!P.steps) hush();
    const from = P.st[c], to = from ? 0 : P.steps ? 1 : e.button === 2 ? 3 - mode : mode;
    if (P.steps ? !P.step?.cells?.includes(c) || from : !from && P.auto[c]) { Sound.nope(); if (!P.steps) toast(P.full[(c / P.pz.w) | 0] ? 'This row already has all its tiles. If one is wrong, take it out first.' : 'This column already has all its tiles. If one is wrong, take it out first.'); else { card.classList.remove('nudge'); void card.offsetWidth; card.classList.add('nudge'); } if (!P.steps) return; }
    grab = { id: e.pointerId, c, from, to, before: P.st.slice(), n: 0, x: c % P.pz.w, y: (c / P.pz.w) | 0, cx: c % P.pz.w, cy: (c / P.pz.w) | 0, axis: '' }; try { G.setPointerCapture(e.pointerId); } catch {} cross(c); brush(c);
  });
  G.addEventListener('pointermove', (e) => {
    if (!grab) { if (e.pointerType === 'mouse' && P && !P.won && screen === 'game') cross(cellAt(e)); return; } if (e.pointerId !== grab.id) return; let [i, j] = cellAt(e, true); if (!grab.axis) { if (i === grab.x && j === grab.y) return; grab.axis = Math.abs(i - grab.x) >= Math.abs(j - grab.y) ? 'x' : 'y'; }
    if (grab.axis === 'x') j = grab.y; else i = grab.x; // a stroke stays in the row or column it set out in
    const n = Math.max(Math.abs(i - grab.cx), Math.abs(j - grab.cy)); for (let k = 1; k <= n; k++) brush((grab.cy + Math.sign(j - grab.cy) * k) * P.pz.w + grab.cx + Math.sign(i - grab.cx) * k); grab.cx = i; grab.cy = j; const c = j * P.pz.w + i; cross(c); tally(e, c);
  });
  G.addEventListener('pointerleave', () => grab || cross(-1));
  const drop = (e) => { if (!grab || e.pointerId !== grab.id) return; const g = grab; grab = null; bubble.hidden = true; if (e.pointerType !== 'mouse') cross(-1); if (g.n) { P.hist.push(g.before); if (P.hist.length > 400) P.hist.shift(); P.from = g.last; after(); } };
  G.addEventListener('pointerup', drop); G.addEventListener('pointercancel', drop); G.addEventListener('contextmenu', (e) => e.preventDefault()); document.addEventListener('gesturestart', (e) => e.preventDefault());
  for (const k of ['pointerup', 'click', 'touchend']) addEventListener(k, () => Sound.init(), { passive: true });

  let foc = 0; const say = (s) => { $('#say').textContent = s; };
  function focusAt(c) { foc = c; const { w } = P.pz, f = $('#focus'), [r, k] = lineOf(c), num = (l) => l.clue.join(' ') || 'none'; f.hidden = false; f.style.left = `calc(var(--c)*${c % w})`; f.style.top = `calc(var(--c)*${(c / w) | 0})`; cross(c); say(`Row ${r.i + 1}, clue ${num(r)}. Column ${k.i + 1}, clue ${num(k)}. ${P.st[c] === 1 ? 'Filled' : P.st[c] || P.auto[c] ? 'Marked empty' : 'Open'}.`); }
  addEventListener('keydown', (e) => {
    if (!$('#veil').hidden) { if (e.key === 'Escape') shut(); return; } if (screen !== 'game') { if (e.key === 'Escape' && screen === 'list') home(); return; } if (e.metaKey && e.key !== 'z') return;
    if (e.key === 'Escape') return card.hidden ? home() : P.steps || hush(); if (P.won) return; const { w, h } = P.pz, k = e.key.toLowerCase(), d = { arrowleft: -1, arrowright: 1, arrowup: -w, arrowdown: w }[k];
    if (d) { e.preventDefault(); G.focus({ preventScroll: true }); if ($('#focus').hidden) return focusAt(foc < w * h ? foc : 0); const x = foc % w; if ((d === -1 && !x) || (d === 1 && x === w - 1)) return; return focusAt(clamp(foc + d, foc % w, w * h - 1) === foc + d ? foc + d : foc); }
    if (k === 'z') return undo(); if (k === 'h' && !P.steps) return hint(); const v = k === 'x' ? 2 : k === ' ' || k === 'enter' ? 1 : 0; if (!v || $('#focus').hidden || (e.target !== G && e.target !== document.body)) return; e.preventDefault(); if (P.steps && (v !== 1 || !P.step?.cells?.includes(foc))) return Sound.nope(); if (!P.st[foc] && P.auto[foc]) return Sound.nope();
    if (!P.steps) hush(); change(() => { P.st[foc] = P.st[foc] === v ? 0 : v; }); P.from = foc; P.st[foc] === 1 ? Sound.lay(0) : P.st[foc] ? Sound.mark() : Sound.lift(); after(); if (!P.won) focusAt(foc);
  });
  function undo() { if (!P.hist.length || P.won || P.steps) return; hush(); P.st.set(P.hist.pop()); Sound.lift(); sync(); stash(); }
  const setMode = (m) => { mode = m; $$('#mode button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.m === m))); };

  /* ---------- pointing at things: hints and lessons ---------- */
  // s: { title, text, line, cells, wrong, slide, swipe, acts: [[label, fn, main]], tip }
  function show(s) {
    P.shown = s; card.classList.toggle('tip', !!s.tip); document.body.classList.toggle('held', !s.tip); const { x, y, c, gl, gt } = V1, { w, h } = P.pz;
    const html = (s.title ? `<h3>${s.title}</h3>` : '') + `<p>${s.text}</p>` + (s.acts ? '<div class="acts">' + s.acts.map(([t, , y]) => `<button${y ? ' class="yes"' : ''}>${t}</button>`).join('') + '</div>' : ''); if (card.dataset.for !== html) { card.hidden = true; card.innerHTML = html; card.dataset.for = html; void card.offsetWidth; } card.hidden = false; if (s.acts) $$('.acts button', card).forEach((b, i) => { b.onclick = s.acts[i][1]; });
    const l = s.line; lens.hidden = !l; if (l) { const r = l.row ? [x - gl + 1, y + l.i * c, gl + w * c + 2, c] : [x + l.i * c, y - gt + 1, c, gt + h * c + 2]; ['left', 'top', 'width', 'height'].forEach((k, i) => { lens.style[k] = r[i] + 'px'; }); }
    glow.innerHTML = (s.cells || []).filter((k) => s.wrong || !P.st[k]).map((k) => `<i class="${s.wrong ? 'wrong' : ''}" style="left:calc(var(--c)*${k % w});top:calc(var(--c)*${(k / w) | 0})"></i>`).join('');
    slide.hidden = !s.slide; if (s.slide) { const { lo, hi } = s.slide; slide.style.left = x + 'px'; slide.style.top = y + 'px'; slide.innerHTML = l.clue.map((v, i) => { const a = lo[i] * c, d = (hi[i] - lo[i]) * c, m = c * .08; return `<i style="${l.row ? `left:${a + m}px;top:${l.i * c + m}px;width:${v * c - 2 * m}px;height:${c - 2 * m}px;--dx:${d}px;--dy:0px` : `top:${a + m}px;left:${l.i * c + m}px;height:${v * c - 2 * m}px;width:${c - 2 * m}px;--dx:0px;--dy:${d}px`}"></i>`; }).join(''); }
    finger.hidden = !s.swipe || save.set.calm; if (s.swipe) { const at = (k) => [x + (k % w + .5) * c, y + (((k / w) | 0) + .62) * c], [a, b] = s.swipe.map(at); finger.style.left = a[0] + 'px'; finger.style.top = a[1] + 'px'; finger.style.setProperty('--dx', b[0] - a[0] + 'px'); finger.style.setProperty('--dy', b[1] - a[1] + 'px'); }
  }
  function hush() { if (P) P.shown = null; card.hidden = lens.hidden = slide.hidden = finger.hidden = true; card.dataset.for = ''; glow.innerHTML = ''; document.body.classList.remove('held'); }
  const list = (a) => (a.length < 2 ? String(a[0]) : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  function hint() {
    if (P.won || P.steps) return; const { st, pz } = P, wrong = [...st.keys()].filter((c) => (st[c] === 1 && !pz.sol[c]) || (st[c] === 2 && pz.sol[c])); Sound.hint(); P.hinted = true;
    if (wrong.length) return show({ title: wrong.length > 1 ? `${wrong.length} squares are wrong` : 'One square is wrong', text: 'It happens to everyone. Clear them and carry on from there.'.replace('them', wrong.length > 1 ? 'them' : 'it'), cells: wrong, wrong: true, acts: [['Leave it', hush], [wrong.length > 1 ? 'Clear them' : 'Clear it', () => { hush(); change(() => wrong.forEach((c) => { st[c] = 0; })); Sound.lift(); after(); }, 1]] });
    const h = think(pz, Uint8Array.from(st, (v, c) => v || (P.auto[c] ? 2 : 0))); if (!h) return; const l = h.line, W = l.row ? 'row' : 'column', k = l.clue, fill = h.vals[0] === 1, many = h.cells.length > 1, end = l.row ? ['left', 'right'] : ['up', 'down'];
    const text = {
      none: `A <b>0</b> means this ${W} has no tiles at all.`,
      done: `This ${W} already has its <b>${list(k)}</b>, so whatever is left in it is empty.`,
      whole: k.length < 2 ? `The <b>${k[0]}</b> fills this whole ${W}.` : `<b>${list(k)}</b>, with one empty square between groups, take up the whole ${W}. There is only one way to do it.`,
      rest: `This ${W} needs every square it has left. Fill ${many ? 'them all' : 'it'}.`,
      slide: k.length < 2 ? `Wherever the <b>${k[0]}</b> ends up in this ${W}, it covers ${many ? 'these squares' : 'this square'}. So ${many ? 'they are' : 'it is'} certain.` : `Push the groups as far ${end[0]} as they go, then as far ${end[1]}. ${many ? 'These squares are' : 'This square is'} covered both times, so ${many ? 'they are' : 'it is'} certain.`,
      reach: `The <b>${k[0]}</b> cannot stretch as far as ${many ? 'these squares' : 'this square'}, so ${many ? 'they are' : 'it is'} empty.`,
      always: `However <b>${list(k)}</b> fit in this ${W}, ${many ? 'these squares are' : 'this square is'} always filled.`,
      fit: `However <b>${list(k)}</b> fit in this ${W}, ${many ? 'these squares stay' : 'this square stays'} empty.`,
    }[h.why];
    show({ text, line: l, cells: h.cells, slide: h.why === 'slide' && { lo: h.lo, hi: h.hi }, acts: [['I’ll do it', hush], [fill ? 'Fill for me' : 'Mark for me', () => { hush(); change(() => h.cells.forEach((c, i) => { st[c] = h.vals[i]; })); P.from = h.cells[0]; fill ? Sound.lay(2) : Sound.mark(); after(); }, 1]] });
  }

  // The first puzzle is played hand in hand; the second starts with the one trick worth knowing.
  const LESSONS = {
    0: (L) => [
      { line: L[1], cells: L[1].cells, swipe: [5, 9], text: 'Each number says how many squares to fill in its row. This row says <b>5</b>, so fill all five. Slide your finger across.' },
      { line: L[2], cells: L[2].cells, text: 'The same again: another <b>5</b>. Fill the whole row.' },
      { line: L[0], cells: [0, 1, 3, 4], text: '<b>2 2</b> means two groups of two, with a gap between them. In five squares they only fit one way.' },
      { line: L[5], text: 'Numbers on top work the same way for columns. This column says <b>3</b> and has its 3, so the rest is empty and gets a <b>×</b>.', acts: [['Got it', () => { P.at++; step(); Sound.ui(); }, 1]] },
      { line: L[3], cells: [16, 17, 18], text: 'With both ends ruled out, only three squares are left for this <b>3</b>.' },
      { line: L[4], cells: [22], text: 'One number left. Lay the last tile and see what you made.' },
    ],
    1: (L) => [
      { line: L[0], cells: [2], slide: { lo: [0], hi: [2] }, text: 'This <b>3</b> could sit left, middle or right. Every time, it covers the middle square, so that one is certain. Fill it.' },
      { text: 'That trick opens most puzzles, and it works best on big numbers. The rest of this one is yours. If you get stuck, <b>Hint</b> shows the next step and why.', acts: [['Finish it', () => { P.steps = null; hush(); sync(true); stash(); Sound.ui(); }, 1]] },
    ],
  };
  function step() { while (P.steps[P.at]?.cells && P.steps[P.at].cells.every((c) => P.st[c] === 1)) P.at++; const s = P.step = P.steps[P.at]; if (!s) { P.steps = null; hush(); return; } show(s); }

  /* ---------- finishing ---------- */
  function win() {
    const { w, h } = P.pz, at = P.from ?? ((h >> 1) * w + (w >> 1)), x0 = at % w, y0 = (at / w) | 0, calm = save.set.calm; hush(); P.won = true; P.steps = null; cross(-1); B.classList.add('away'); $('#game .tools').hidden = true; let last = 0;
    for (let c = 0; c < w * h; c++) { const d = Math.hypot(c % w - x0, ((c / w) | 0) - y0); P.turn[c] = calm ? -9 : now + .30 + d * .055; last = Math.max(last, d * .055); } if (!calm) for (let i = 0; i < 9; i++) setTimeout(() => Sound.turn(i / 9), 300 + i * last * 105);
    setTimeout(() => Sound.win(), calm ? 0 : 420); const pic = P.kind === 'pic', clean = !P.hinted, was = pic ? save.done[P.i] : save.daily[P.day], res = { t: Math.min(Math.round(P.t), was?.t || 1e9), ...((clean || was?.clean) && { clean: 1 }) };
    delete save.cur[P.key]; if (pic) save.done[P.i] = res; else if (P.kind === 'day') save.daily[P.day] = res; else save.made++; keep(); layout(calm ? 0 : .8); if (!pic) P.spread = now + .55 + last; poke(3.5 + last);
    const mine = P; setTimeout(() => { if (P === mine && screen === 'game') result(true); }, calm ? 300 : 1250 + last * 1000);
  }
  function result(fresh) {
    const pic = P.kind === 'pic', W = WALLS[P.wall], took = P.kind === 'day' ? save.daily[P.day] : save.done[P.i], n = pic ? nextPic(P.i) : 0, left = pic ? W.pics.filter((_, j) => !save.done[P.wall * 10 + j]).length : 0; const notes = [];
    if (fresh) notes.push(P.hinted ? `Finished in ${clock(P.t)}.` : `Finished in ${clock(P.t)}, no hints.`); else if (took) notes.push(`Best time ${clock(took.t)}${took.clean ? ', no hints' : ''}.`); if (fresh && pic && !left) notes.push(`That completes the ${W.name.toLowerCase()}.`); if (fresh && P.kind === 'day' && streak() > 1) notes.push(`${streak()} days in a row.`);
    const go = pic ? (n < 0 ? 'More patterns' : 'Next picture') : P.kind === 'day' ? 'Done' : 'Another one';
    sheet(`<h2>${pic ? P.name : P.kind === 'day' ? 'Today’s pattern' : 'Finished pattern'}</h2><p>${notes.join(' ')}</p><button class="go" data-a="go">${go}</button><div class="acts"><button data-a="again">Play again</button><button data-a="list">${pic ? 'All pictures' : 'Home'}</button></div>`, { go: () => { shut(); pic ? (n < 0 ? home() : playPic(n)) : P.kind === 'day' ? home() : playMore(P.size); }, again: () => { shut(); const q = P; delete save.cur[q.key]; pic ? playPic(q.i, true) : begin({ ...q.how }); }, list: () => { shut(); pic ? album(P.wall) : home(); } }, 'low');
  }

  /* ---------- starting ---------- */
  function begin(how) {
    go('game'); $('#game .tools').hidden = false; setMode(1); hang({ ...how, how }); const c = save.cur[P.key]; if (c && c.s.length === P.st.length) { P.st.set([...c.s].map(Number)); P.t = c.t; P.hinted = !!c.h; }
    $('.ttl h2').textContent = how.title; $('.ttl p').textContent = how.sub; layout(); if (P.steps) { P.at = 0; P.st.fill(0); } sync(true); if (P.steps) step(); else if (P.i === 2 && !save.seen.empty) { save.seen = { ...save.seen, empty: 1 }; keep(); show({ tip: 1, text: 'When you know a square stays bare, switch to <b>Empty</b> below and mark it with a <b>×</b>. It is only a note to yourself.', acts: [['Got it', () => { hush(); Sound.ui(); }]] }); }
  }
  const pictureOf = (i) => { const p = PICS[i]; return { kind: 'pic', key: 'r' + i, i, wall: p.wall, name: p.name, ink: p.ink, pz: puzzle(p.w, p.h, p.sol), title: `${WALLS[p.wall].name} ${p.j + 1}`, sub: `${p.w} × ${p.h}` }; };
  function playPic(i, again) { const how = pictureOf(i), teach = LESSONS[i] && (!save.done[i] || again) && !save.cur['r' + i]; begin({ ...how, ...(teach && { steps: LESSONS[i](how.pz.lines) }) }); }
  function look(i) { go('game'); hang({ ...pictureOf(i), won: true }); $('.ttl h2').textContent = `${WALLS[P.wall].name} ${P.i % 10 + 1}`; $('.ttl p').textContent = `${P.pz.w} × ${P.pz.h}`; $('#game .tools').hidden = true; P.turn.fill(-9); layout(); result(false); }
  function playDay() {
    const day = ymd(), d = new Date(), pz = pattern('day' + day, [15, 10, 10, 12, 12, 12, 15][d.getDay()]), how = { kind: 'day', key: 'd' + day, day, wall: d.getDay() % 6, ink: glaze(pz, day), pz, title: 'Today’s pattern', sub: d.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' }) };
    if (!save.daily[day] || save.cur[how.key]) return begin(how); go('game'); hang({ ...how, how, won: true }); $('.ttl h2').textContent = how.title; $('.ttl p').textContent = how.sub; $('#game .tools').hidden = true; P.turn.fill(-9); P.spread = -9; layout(); result(false);
  }
  function playMore(size) {
    let key = Object.keys(save.cur).find((k) => k[0] === 'm' && save.cur[k].n === size); if (!key) key = 'm' + Date.now().toString(36); const pz = pattern(key, size); begin({ kind: 'more', key, size, wall: seed(key) % 6, ink: glaze(pz, key), pz, title: 'Pattern', sub: `${size} × ${size}` });
  }
  const more = () => sheet('<h2>More patterns</h2><p>A new one every time, as many as you like.</p><div class="sizes">' + [[8, 'Small', 'A couple of minutes'], [10, 'Medium', 'Five minutes or so'], [12, 'Large', 'Ten minutes or so'], [15, 'Extra large', 'Settle in']].map(([n, a, b]) => `<button class="tag" data-a="s${n}"><b>${a}, ${n} × ${n}</b><span>${Object.values(save.cur).some((c) => c.n === n) ? 'Carry on where you left off' : b}</span></button>`).join('') + '</div>', Object.fromEntries([8, 10, 12, 15].map((n) => ['s' + n, () => { shut(); playMore(n); }])));

  /* ---------- screens ---------- */
  function go(s) { if (screen === 'game' && P && s !== 'game') stash(); screen = s; hush(); for (const k of ['home', 'game', 'list']) $('#' + k).hidden = k !== s; }
  let idle = 0;
  function gallery(first) { // the title screen's wall: your own pictures, or a pattern before there are any
    const mine = Object.keys(save.done).filter((i) => i !== P?.i + '' || count(save.done) < 2), R = Math.random(); let how;
    if (mine.length && R < .75) { const i = +mine[(Math.random() * mine.length) | 0]; how = { ...pictureOf(i), kind: 'home' }; } else { const key = 'home' + (first && !mine.length ? 3 : (Math.random() * 1e6) | 0), pz = pattern(key, 12); how = { kind: 'home', pz, ink: glaze(pz, key), wall: P?.wall ?? 0 }; }
    const wall = first ? Math.max(0, (nextPic() / 10) | 0) : P.wall; hang({ ...how, wall, won: true }); P.turn.fill(-9); const { w, h } = P.pz; for (let c = 0; c < w * h; c++) P.due[c] = save.set.calm ? 0 : now + (first ? .25 : .05) + (c % w + ((c / w) | 0)) * .035 + Math.random() * .05; layout(); poke(2.5); idle = now + 9;
  }
  function home() {
    go('home'); const o = open(), n = o >= 0 ? o : nextPic(), d = ymd(), s = streak(), dn = count(save.done); $('#bPlay b').textContent = o >= 0 ? 'Continue' : n < 0 ? 'Play a pattern' : 'Play'; $('#bPlay span').textContent = n < 0 ? 'Every picture is finished' : dn || o >= 0 ? `${WALLS[(n / 10) | 0].name}, ${n % 10 + 1} of 10` : 'New here? The first one shows you how';
    $('#bPlay').onclick = () => { Sound.ui(); n < 0 ? more() : playPic(n); }; $('#bDay span').textContent = save.daily[d] ? (s > 1 ? `Done, ${s} days running` : 'Done for today') : save.cur['d' + d] ? 'Carry on' : s > 1 ? `${s} days running` : 'New each morning'; $('#bWall span').textContent = `${dn} of ${TOTAL} finished`; $('#bMore span').textContent = save.made ? `${save.made} finished` : 'As many as you like'; gallery(true);
  }
  function album(at) {
    go('list'); $('#tally').textContent = `${count(save.done)} of ${TOTAL}`; const o = open(), nx = o >= 0 ? o : nextPic();
    $('#walls').innerHTML = WALLS.map((W, i) => `<section class="wall" style="--wall:${W.wall};--lit:${W.lit};--on:${W.on}"><h3>${W.name}</h3><p>${W.note}</p><div class="shelf">${W.pics.map((p, j) => { const k = i * 10 + j, d = save.done[k], c = save.cur['r' + k]; return `<button class="pc${d ? '' : ' shut'}${k === nx ? ' next' : ''}" data-i="${k}" aria-label="${d ? p.name : `Picture ${j + 1}, ${p.w} by ${p.h}${c ? ', started' : ''}`}"><div>${d || c ? '<canvas></canvas>' : `<em>${j + 1}</em>`}</div><span>${d ? p.name : c ? 'Started' : `${p.w} × ${p.h}`}</span></button>`; }).join('')}</div></section>`).join('');
    $$('.pc').forEach((b) => { const k = +b.dataset.i, cv = $('canvas', b); if (cv) { const c = save.cur['r' + k]; save.done[k] ? thumb(cv, PICS[k]) : thumb(cv, PICS[k], [...c.s].map(Number), true); } b.onclick = () => { Sound.ui(); save.done[k] && !save.cur['r' + k] ? look(k) : playPic(k); }; });
    const top = $('#list'); top.scrollTop = 0; const sec = $$('.wall')[at ?? (Math.max(0, nx) / 10) | 0]; if (sec && (at ?? nx >= 10)) top.scrollTop = sec.offsetTop - $('#list header').offsetHeight;
  }
  let acts = {}; const veil = $('#veil'), panel = $('.panel');
  function sheet(html, on = {}, cls = '') { acts = on; panel.innerHTML = html; veil.className = cls; veil.hidden = false; if (!cls) $('button', panel)?.focus({ preventScroll: true, focusVisible: false }); }
  function shut() { if (veil.className === 'low' && P?.won && screen === 'game') { veil.hidden = true; return; } veil.hidden = true; }
  veil.addEventListener('click', (e) => { const a = e.target.closest('[data-a]')?.dataset.a; if (a && acts[a]) { Sound.ui(); acts[a](); } else if (e.target === veil && !veil.className) shut(); });
  const line = (n, s) => `<div class="ln"><b>${n}</b>${[...s].map((c) => `<s class="${c === '#' ? 'f' : c === 'x' ? 'x' : ''}"></s>`).join('')}</div>`;
  const how = () => sheet(`<h2>How to play</h2><div class="how"><div>${line('4', 'x####')}<p>A number is a group of tiles side by side. <b>4</b> means four in a row.</p></div><div>${line('2 1', '##x#x')}<p>Two numbers are two groups, in that order, with at least one empty square between.</p></div><div>${line('3', '..#..')}<p>This <b>3</b> covers the middle wherever it goes. Look for squares like that.</p></div></div><p style="margin-top:16px">Rows and columns must both come out right. Then the picture shows.</p><button class="go" data-a="teach">Show me on a real one</button>`, { teach: () => { shut(); delete save.cur.r0; playPic(0, true); } });
  function options() {
    const inGame = screen === 'game' && !P.won, r = (k, t) => `<label>${t}<input type="range" min="0" max="1" step=".05" value="${save.set[k]}" style="--v:${save.set[k] * 100}%" data-r="${k}"></label>`, s = (k, t, n) => `<label class="sw"><span>${t}<small>${n}</small></span><input type="checkbox" role="switch" data-s="${k}"${save.set[k] ? ' checked' : ''}></label>`;
    sheet(`<h2>${inGame ? 'Paused' : 'Settings'}</h2><div class="set">${r('music', 'Music')}${r('sfx', 'Sounds')}${s('auto', 'Mark finished lines', 'Puts a × on what is left once a line has all its tiles')}${s('flag', 'Show impossible lines', 'Turns a line red when its numbers no longer fit')}${s('calm', 'Less motion', 'No flips, waves or drifting light')}</div>${inGame ? '<div class="acts"><button data-a="clear">Start over</button><button data-a="how">How to play</button></div>' : ''}<button class="go" data-a="ok">${inGame ? 'Back to the puzzle' : 'Done'}</button>`, { ok: shut, how, clear: () => { shut(); if (P.steps) return playPic(P.i, true); if (P.st.some((v) => v)) { change(() => P.st.fill(0)); Sound.lift(); sync(); stash(); toast('Cleared. Undo brings it back.'); } } });
    $$('[data-r]', panel).forEach((i) => { i.oninput = () => { save.set[i.dataset.r] = +i.value; i.style.setProperty('--v', i.value * 100 + '%'); Sound.volumes(save.set); }; i.onchange = () => { keep(); Sound.lay(3); }; });
    $$('[data-s]', panel).forEach((i) => { i.onchange = () => { save.set[i.dataset.s] = i.checked; keep(); calm(); Sound.ui(); if (inGame) sync(true); }; });
  }
  const calm = () => document.body.classList.toggle('calm', save.set.calm);
  let tt = 0; const toast = (s) => { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2800); };

  /* ---------- buttons ---------- */
  const TONES = [['#2f63d8', '#1a3a9c'], ['#ffd94f', '#f2b41f'], ['#f0634a', '#c93a28'], ['#2ba59a', '#157a72'], ['#8a63c9', '#6340a2']], WORD = ['TILE', 'WRIGHT']; let li = 0;
  $('#home h1').innerHTML = WORD.map((w, r) => `<span aria-hidden="true">${[...w].map((c, i) => { const k = [[0, 1, 2, 3], [3, 0, 4, 1, 2, 0]][r][i]; return `<i class="${k === 1 ? 'y' : ''}" style="--a:${TONES[k][0]};--b:${TONES[k][1]};--i:${li++}">${c}</i>`; }).join('')}</span>`).join('');
  $('#bDay').onclick = () => { Sound.ui(); playDay(); }; $('#bWall').onclick = () => { Sound.ui(); album(); }; $('#bMore').onclick = () => { Sound.ui(); more(); }; $('#bHow').onclick = () => { Sound.ui(); how(); }; $('#bSet').onclick = $('#bOpt').onclick = () => { Sound.ui(); options(); };
  $('#bBack').onclick = () => { Sound.back(); veil.hidden = true; home(); }; $('#bUndo').onclick = undo; $('#bHint').onclick = hint; $$('#mode button').forEach((b) => { b.onclick = () => { setMode(+b.dataset.m); Sound.ui(); }; }); $('[data-a=home]').onclick = () => { Sound.back(); home(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (P) stash(); Sound.pause(); } else { Sound.resume(); poke(); } }); addEventListener('pagehide', () => P && stash());

  /* ---------- the clock ---------- */
  const ease = (k) => 1 - (1 - k) ** 3, spring = (k) => 1 - Math.cos(k * 4.2) * (1 - k) ** 2.2; let last = 0, drawn = 0;
  function paint(dt) {
    const { w, h } = P.pz, N = w * h, k = clamp((now - moveAt) / moveFor, 0, 1), e = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; if (k < 1) for (const f in V1) V[f] = typeof V1[f] === 'number' ? (V0[f] ?? V1[f]) + (V1[f] - (V0[f] ?? V1[f])) * e : V1[f]; else V = { ...V1 };
    const { x, y, c, gl, gt, pad: p } = V; scene.slab = [x - gl - p, y - gt - p, gl + w * c + p * 2, gt + h * c + p * 2]; scene.board = [x, y, c, 1]; scene.lines = P.won ? Math.max(0, (scene.lines ?? 0) - dt * 4) : 1; scene.glass = [x + w * c / 2, y + h * c / 2, Math.max(260, Math.max(w, h) * c)];
    const far = P.spread !== undefined && now > P.spread, i0 = far ? Math.ceil(x / (w * c)) : 0, i1 = far ? Math.ceil((innerWidth - x) / (w * c)) : 1, j0 = far ? Math.ceil(y / (h * c)) : 0, j1 = far ? Math.ceil((innerHeight - y) / (h * c)) : 1, need = FL * N * (i0 + i1) * (j0 + j1); if (inst.length < need) inst = new Float32Array(need); let o = 0;
    const put = (X, Y, s, lift, turn, a, shine, f, b) => { inst[o++] = X; inst[o++] = Y; inst[o++] = c; inst[o++] = s; inst[o++] = lift; inst[o++] = turn; inst[o++] = a; inst[o++] = shine; for (const v of f) inst[o++] = v; for (const v of b) inst[o++] = v; };
    for (let q = 0; q < N; q++) {
      const flip = clamp((now - P.turn[q]) / .55, 0, 1), up = flip > 0 ? 1 : P.on[q]; if (now >= P.due[q]) { P.pr[q] = clamp(P.pr[q] + (up ? dt / .2 : -dt / .13), 0, 1); }
      const mk = !P.won && (P.st[q] === 2 || P.auto[q]) ? 1 : 0; P.mk[q] = clamp(P.mk[q] + (mk ? dt / .12 : -dt / .1), 0, 1); scene.marks[q * 4] = P.mk[q] * 255; scene.marks[q * 4 + 1] = 0; scene.marks[q * 4 + 2] = P.st[q] === 2 ? 0 : 255;
      if (P.on[q]) P.face[q] = 1; else if (flip > 0 && P.pr[q] <= 0) P.face[q] = 0; // never the answer's colour before it is finished
      const pr = P.pr[q]; if (pr <= 0) { P.face[q] = P.on[q]; continue; } const s = (now - P.shine[q]) / .5, sh = s > 0 && s < 1 ? Math.sin(s * Math.PI) * .30 : 0, tn = (flip < 1 ? ease(flip) : 1) * Math.PI, g = clamp((now - P.turn[q] - .75) / .5, 0, 1);
      put(x + (q % w + .5) * c, y + (((q / w) | 0) + .5) * c, P.seed[q], up ? 1 - spring(pr) : 1 - pr, tn, Math.min(1, pr * 2.4), sh + (P.kind !== 'home' && g > 0 && g < 1 ? Math.sin(g * Math.PI) * .22 : 0), P.face[q] ? COBALT : BARE, P.col[q]);
    }
    if (far) for (let j = -j0; j < j1; j++) for (let i = -i0; i < i1; i++) { if (!i && !j) continue; for (let q = 0; q < N; q++) { const u = i * w + q % w, v = j * h + ((q / w) | 0), d = Math.hypot(u - w / 2, v - h / 2) - w * .5, pr = clamp((now - P.spread - Math.max(0, d) * .035) / .22, 0, 1); if (!pr) continue; const X = x + (u + .5) * c, Y = y + (v + .5) * c; if (X < -c || Y < -c || X > innerWidth + c || Y > innerHeight + c) continue; put(X, Y, (P.seed[q] + i * .37 + j * .73 + 9) % 1, 1 - spring(pr), Math.PI, Math.min(1, pr * 2.4), 0, BARE, P.col[q]); } }
    scene.draw(save.set.calm ? 0 : now, inst, o / FL);
  }
  function frame(ms) {
    requestAnimationFrame(frame); const t = ms / 1000, dt = Math.min(.1, t - last); last = t; now = t; if (!P || screen === 'list') return; if (screen === 'game' && !P.won && veil.hidden) P.t += dt; if (screen === 'home' && t > idle && veil.hidden && !save.set.calm) gallery();
    if (t > busy && !grab && !dirty && (save.set.calm || t - drawn < .049)) return; const d = Math.min(.05, t - drawn); drawn = t; dirty = t < busy; paint(d);
  }
  scene.onrestore = () => poke(1);
  let rs = 0; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => layout(), 50); });
  Sound.volumes(save.set); calm(); now = last = performance.now() / 1000; home(); document.fonts?.ready.then(() => layout()); requestAnimationFrame(frame);
  window.tilewright = { scene, get P() { return P; }, get V() { return V1; }, save, playPic, playDay, playMore, home, album, hint, look, layout, pattern, glaze, LESSONS };
}
