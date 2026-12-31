/* The game itself: screens, touches, saving, hints and what is said. */
{
  const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)], KEY = 'catchwork.v1';
  const { parse, board, start: fresh, view, direct, step, solve, turn, around, sight } = Logic, { PLACES, NAMES, STARS, DAYS, SCRAPS } = SKY, { HUES } = Regions;
  const ROOM = PUZZLES.ROOM, TOTAL = ROOM.length, mod = (a, n) => ((a % n) + n) % n, pad = (n) => String(n).padStart(2, '0');

  /* ---------- the save ---------- */
  const blank = { v: 1, done: {}, daily: {}, scraps: 0, seen: {}, cur: {}, met: 0, set: { music: .6, sfx: .9, tap: 'cat', auto: true, calm: matchMedia('(prefers-reduced-motion:reduce)').matches } };
  let save = blank;
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && typeof s === 'object') save = { ...blank, ...s, set: { ...blank.set, ...s.set } }; } catch {}
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };
  const finished = () => Object.keys(save.done).length + Object.keys(save.daily).length + save.scraps;
  const livesHere = (n = finished()) => STARS.filter((c) => c.at <= n);
  const next = () => { for (let i = 0; i < TOTAL; i++) if (!save.done[i] && open(i)) return i; return -1; };
  const open = (i) => i % 10 === 0 || !!save.done[i - 1] || !!save.done[i];
  const time = (s) => (s >= 3600 ? Math.floor(s / 3600) + ':' + pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + pad(Math.floor(s % 60));

  /* ---------- days ---------- */
  const ymd = (d) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(), day = (k) => new Date((k / 10000) | 0, ((k / 100) | 0) % 100 - 1, k % 100, 12), today = () => ymd(new Date());
  const FIRST = 20261201, nth = (k) => { const d = day(k); return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 0, 5)) / 864e5); };
  const weekday = (k) => mod(nth(k), 7);
  const dailyPuzzle = (k) => { const n = nth(k), w = Math.floor(n / 7), d = mod(n, 7), pool = PUZZLES.DAILY[d]; return turn(parse(pool[mod(w * 17 + d * 5, pool.length)]), mod(w * 3 + (w / 8 | 0), 8)); };
  const streak = () => { let n = 0; const d = new Date(); d.setHours(12); if (!save.daily[ymd(d)]?.on) d.setDate(d.getDate() - 1); while (save.daily[ymd(d)]?.on) { n++; d.setDate(d.getDate() - 1); } return n; };

  /* ---------- pictures ---------- */
  const spikes = (k, long, waist, turn = 0) => Array.from({ length: k * 2 }, (_, i) => { const a = (i / k + turn / k) * Math.PI - Math.PI / 2, r = i % 2 ? waist : long; return (i ? 'L' : 'M') + (50 + r * Math.cos(a)).toFixed(1) + ' ' + (50 + r * Math.sin(a)).toFixed(1); }).join('') + 'Z';
  const star = (w) => { const o = STARS[w], k = o.big; return `<span class="st" style="--g:${o.c}"><i></i><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${spikes(o.r, 40 * k, 7.5 * k)}" fill="color-mix(in srgb,${o.c} 42%,#fff)"/>${o.s ? `<path d="${spikes(o.s, 23 * k, 7 * k, 1)}" fill="${o.c}"/>` : ''}<circle cx="50" cy="50" r="${11 * k}" fill="#fff"/></svg></span>`; };
  const DOT = '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="2.6"/><path d="M4 4L16 16M16 4L4 16"/></svg>';
  const COMET = '<svg viewBox="0 0 100 100" aria-hidden="true"><path class="t1" d="M4 50L58 33V67Z"/><path class="t2" d="M16 50L60 41V59Z"/><path class="hd" d="M56 25L88 50L56 75"/><circle cx="58" cy="50" r="11"/></svg>';
  // the badge for finding a constellation with no help: a moon and one star
  const badge = (clear) => `<svg viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="21" fill="${clear ? '#ffdf9a' : '#ffffff14'}" stroke="${clear ? '#fff3d3' : '#ffffff55'}" stroke-width="2"/><path d="M27 10.500A13.500 13.500 0 1 0 36 29A11.500 11.500 0 0 1 27 10.500Z" fill="${clear ? '#1a2356' : '#ffffff70'}"/><path d="M31.500 14.500l1.300 3.900 3.900 1.300-3.900 1.300-1.300 3.900-1.300-3.900-3.900-1.300 3.900-1.300z" fill="${clear ? '#1a2356' : '#ffffff70'}"/></svg>`;

  /* ---------- the stage ---------- */
  const B = $('#board'), marks = $('#marks'), things = $('#things'), starsEl = $('#stars'), lines = $('#lines');
  const scene = new Sky($('#view'), $('#fx'));
  let P = null, screen = '', HOME = null;

  const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)'; document.body.append(probe);
  let at = { x: 0, y: 0, c: 40 };
  const learning = () => P?.kind === 'lesson';
  function layout() {
    if (!P) return; const W = innerWidth, H = innerHeight, n = P.q.n, side = W / H > 1.12, s = getComputedStyle(probe), st = parseFloat(s.paddingTop) || 0, sb = parseFloat(s.paddingBottom) || 0, root = document.documentElement;
    document.body.classList.toggle('side', side); let x, y, c; const rim = .34;
    if (screen === 'home' || screen === 'list') {
      if (side) { c = Math.min(H * .80, W * .47) / (n + rim); x = W * .5 + Math.min(W * .235, 330); y = H * .5; }
      else { const logo = $('#home h1').getBoundingClientRect(), nav = $('#home nav').getBoundingClientRect(), top = Math.max(logo.bottom, 90), bot = nav.top || H * .7; c = Math.min((bot - top - 22) * .95, W * .80) / (n + rim); x = W / 2; y = (top + bot) / 2; }
    } else {
      if (side) { c = Math.min(H - st - sb - 26, W - 2 * Math.max(120, W * .15)) / (n + rim); x = W / 2; y = st + (H - st - sb) / 2; }
      else { const top = $('#game header').getBoundingClientRect().bottom + 6 || st + 70, bot = H - sb - (learning() ? 196 : 112); c = Math.min(W - 10, bot - top) / (n + rim); x = W / 2; y = top + (bot - top) * .47; }
    }
    c = Math.max(12, c); at = { x, y, c }; B.style.setProperty('--n', n); root.style.setProperty('--c', c + 'px'); root.style.setProperty('--bw', c * (n + rim) + 'px'); B.style.transform = `translate(${x - c * n / 2}px,${y - c * n / 2}px)`;
    for (const e of [lines, $('#regions'), $('#glow')]) e.setAttribute('viewBox', `0 0 ${n} ${n}`);
    scene.resize(W, H);
  }

  /* ---------- setting out a puzzle ---------- */
  // how: { key, q, room, name, sub, kind, ... }
  function lay(how) {
    const b = board(how.q), sol = solve(how.q).s, R = Regions.rng(Regions.seed('stars' + how.key)), n = how.q.n, here = livesHere().map((c) => STARS.indexOf(c));
    const newest = here.length > 6 ? here.pop() : null; for (let i = here.length; i > 1;) { const j = (R() * i--) | 0; [here[i], here[j]] = [here[j], here[i]]; } if (newest !== null) here.unshift(newest);
    P = { t: 0, hinted: false, hist: [], won: false, ...how, b, sol, how, hues: how.hues || Regions.dress(how.q, how.key), st: new Uint8Array(b.N), auto: new Set(), who: new Map(), els: new Map(), crew: here, dead: new Set([...how.q.comets, ...how.q.moon].map((o) => o.c)) };
    marks.innerHTML = P.q.reg.map(() => `<i>${DOT}</i>`).join(''); P.cells = [...marks.children]; starsEl.innerHTML = lines.innerHTML = things.innerHTML = '';
    const each = (f) => P.b.groups.filter((g) => g.type === 'region').map((g) => f(g.i, HUES[P.hues[g.i]].c)).join(''); $('#glow').innerHTML = each((r, c) => `<path d="${Regions.outline(P.q, r, .055, .25)}" stroke="${c}"/>`); $('#regions').innerHTML = each((r, c) => `<path d="${Regions.outline(P.q, r, .055, .25)}" style="--h:${c}"/>`) + `<path class="grid" d="${Regions.grid(P.q)}"/>`; P.outlines = [...$('#regions').children]; $('#focus').hidden = true; B.classList.remove('telling');
    const put = (o, cls, html) => { const e = document.createElement('div'); e.className = 'thing ' + cls; e.style.left = (o.c % n) / n * 100 + '%'; e.style.top = ((o.c / n) | 0) / n * 100 + '%'; e.innerHTML = html; things.append(e); return e; };
    P.comets = P.q.comets.map((m) => { const e = put(m, 'comet', COMET); e.style.setProperty('--r', m.d * 90 + 'deg'); return e; }); P.moons = P.q.moon.map((y) => put(y, 'moon', `<b>${y.n}</b>`));
    document.body.classList.toggle('lesson', how.kind === 'lesson'); document.querySelector('meta[name=theme-color]').content = PLACES[how.room].tone;
    scene.lay(how.room); Sound.room(how.room); layout();
  }
  const slots = (p) => Array.from({ length: P.q.k }, (_, j) => P.crew[(p + j * P.q.n) % P.crew.length]);

  // Make the screen agree with P.st. quiet: no landing, for a puzzle just opened or undone.
  function sync(quiet) {
    const { b, st, q } = P, n = q.n, stars = []; for (let c = 0; c < b.N; c++) if (st[c] === 1) stars.push(c);
    const s = fresh(b); for (const c of stars) s[c] = 1; P.auto = new Set(save.set.auto || learning() ? direct(b, s).filter((c) => !P.dead.has(c) && (!P.guide?.show || P.guide.show(c))) : []);
    P.cells.forEach((e, c) => { const x = st[c] === 2, a = !x && P.auto.has(c) && st[c] !== 1; e.classList.toggle('x', x); e.classList.toggle('a', a); });
    // who gets in whose way
    const bad = new Set(), pairs = [], { need } = view(b, s);
    stars.forEach((c, i) => { for (const d of stars.slice(i + 1)) if (around(n, c).includes(d)) { bad.add(c); bad.add(d); pairs.push([c, d]); } });
    for (const g of b.groups) if (!g.atLeast && need[g.id] < 0) { const l = g.cells.filter((c) => st[c] === 1); l.forEach((c) => bad.add(c)); if (g.type !== 'moon') for (let i = 1; i < l.length; i++) pairs.push([l[i - 1], l[i]]); }
    const xy = (c) => [(c % n) + .5, ((c / n) | 0) + .5], done = new Set(); const link = P.won || P.kind === 'home', edge = ([a, d], i) => { const [x, y] = xy(a), [u, v] = xy(d), l = Math.hypot(u - x, v - y), o = link ? .3 / l : 0; return `<line x1="${x + (u - x) * o}" y1="${y + (v - y) * o}" x2="${u - (u - x) * o}" y2="${v - (v - y) * o}" style="--i:${i}" vector-effect="non-scaling-stroke"/>`; }; lines.classList.toggle('join', link); lines.innerHTML = link ? Regions.figure(n, stars).map(edge).join('') : pairs.filter(([a, d]) => { const k = a * 200 + d; return !done.has(k) && done.add(k); }).map(edge).join('');
    // stars
    for (const [c, e] of P.els) if (st[c] !== 1) { P.els.delete(c); P.who.delete(c); if (quiet) e.remove(); else { e.classList.remove('new'); e.classList.add('gone'); setTimeout(() => e.remove(), 210); } }
    for (const c of stars) {
      let e = P.els.get(c);
      if (!e) {
        const mine = slots(q.reg[c]), used = stars.filter((d) => d !== c && q.reg[d] === q.reg[c]).map((d) => P.who.get(d)), w = mine.find((k) => !used.includes(k)) ?? mine[0], tint = w; P.who.set(c, w);
        e = document.createElement('div'); e.className = 'star' + (quiet ? '' : ' new'); e.style.left = (c % n) / n * 100 + '%'; e.style.top = ((c / n) | 0) / n * 100 + '%'; e.style.zIndex = (c / n) | 0;
        e.style.setProperty('--w', `${-(c * 2.37 % 6).toFixed(2)}s`); e.innerHTML = star(tint);
        starsEl.append(e); P.els.set(c, e); if (!quiet) { setTimeout(() => e.classList.remove('new'), 620); }
      }
      const was = e.classList.contains('no'); e.classList.toggle('no', bad.has(c)); if (bad.has(c) && !was) e.dataset.fresh = 1;
    }
    P.comets.forEach((e, i) => e.classList.toggle('ok', need[b.groups.length - q.comets.length + i] <= 0)); const y0 = 3 * n; P.moons.forEach((e, i) => { const v = need[y0 + i]; e.classList.toggle('ok', v === 0); if (v < 0) nudge(e); });
    P.bad = bad; P.need = need; $('#rule b').textContent = `${stars.length} of ${n * q.k}`; B.classList.toggle('won', P.won || P.kind === 'home'); B.classList.toggle('done', P.won); P.stars = stars; $('#bUndo').disabled = !P.hist.length || P.won; $('#bClear').disabled = P.won || !st.some((v) => v); $('#bHint').disabled = P.won;
  }
  const nudge = (e, cls = 'sad', ms = 600) => { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); setTimeout(() => e.classList.remove(cls), ms); };
  const stash = () => { if (P.kind === 'home' || learning() || P.won) return; if (P.st.some((v) => v)) { delete save.cur[P.key]; save.cur[P.key] = { s: P.st.join(''), t: Math.round(P.t), ...(P.hinted && { h: 1 }), ...(P.scrap && { q: P.scrap }) }; const k = Object.keys(save.cur); for (const o of k.slice(0, Math.max(0, k.length - 14))) delete save.cur[o]; } else delete save.cur[P.key]; keep(); };

  /* ---------- moves ---------- */
  function move(change) { P.hist.push(P.st.slice()); if (P.hist.length > 300) P.hist.shift(); change(); P.idle = 0; after(); }
  function after() { sync(); stash(); check(); }
  const pan = (c) => ((c % P.q.n) / (P.q.n - 1) - .5) * .7, buzz = (ms) => { try { save.set.calm || navigator.vibrate?.(ms); } catch {} };
  function putStar(c) { move(() => { P.st[c] = 1; }); if (P.bad.has(c)) { Sound.cross(P.who.get(c)); buzz([20, 40, 30]); toast(clash(c), 4200); } else { Sound.land(P.who.get(c), P.stars.length - 1, pan(c)); buzz(18); } }
  function takeStar(c, to = 0) { const w = P.who.get(c); move(() => { P.st[c] = to; }); Sound.lift(w); }
  function reason(c) { // a tap on a square a star has already ruled out: show which
    const { b, q, need } = P, by = new Set(P.stars.filter((d) => around(q.n, c).includes(d))); for (const id of b.of[c]) if (need[id] <= 0) { const g = b.groups[id]; if (g.type === 'moon') { if (!by.size) nudge(P.moons[g.i], 'hop'); } else if (!by.size) g.cells.filter((d) => P.st[d] === 1).forEach((d) => by.add(d)); }
    for (const d of by) nudge(P.els.get(d), 'hop'); Sound.nope();
    const tip = (save.seen.why || 0) < 3 && !learning(); if (tip) { save.seen.why = (save.seen.why || 0) + 1; keep(); } toast(blocked(c) + (tip ? ' If that star is in the wrong place, tap it to take it away.' : ''), 4200);
  }
  // Which rule is it? In words, for a square that is ruled out and for a star that has just been put somewhere it can't stay.
  const whose = (g) => (g.type === 'region' ? 'this region' : g.type === 'row' ? 'this row' : 'this column');
  function blocked(c) {
    const { b, q, need } = P; if (P.stars.some((d) => around(q.n, c).includes(d))) return 'Too close to another star. Stars never touch, not even at the corners.';
    const g = b.of[c].map((id) => b.groups[id]).find((o) => need[o.id] <= 0); return !g ? 'That square is ruled out.' : g.type === 'moon' ? 'This moon already has all its stars.' : `${whose(g)[0].toUpperCase() + whose(g).slice(1)} already has ${q.k > 1 ? 'both its stars' : 'its star'}.`;
  }
  function clash(c) {
    const { b, q, need } = P; if (P.stars.some((d) => around(q.n, c).includes(d))) return 'These stars are touching. They can’t be next to each other, not even at the corners.';
    const g = b.of[c].map((id) => b.groups[id]).find((o) => need[o.id] < 0); return !g ? '' : g.type === 'moon' ? 'That’s too many stars around this moon.' : `That’s ${NUM[q.k - need[g.id] ] ?? 'too many'} stars in ${whose(g)}. There’s only room for ${NUM[q.k]}.`;
  }
  function clue(c) {
    const q = P.q, m = q.comets.findIndex((o) => o.c === c), y = q.moon.findIndex((o) => o.c === c); const show = m >= 0 ? sight(q.n, c, q.comets[m].d) : around(q.n, c); nudge((m >= 0 ? P.comets[m] : P.moons[y]), 'hop');
    show.forEach((d, i) => { const e = P.cells[d]; if (P.st[d] === 1) return; e.classList.remove('see'); void e.offsetWidth; e.style.setProperty('--d', i); e.classList.add('see'); setTimeout(() => e.classList.remove('see'), 1500); });
    if (m >= 0) { Sound.comet(); toast('This comet is flying towards at least one star along here.'); } else { Sound.moon(); const v = q.moon[y].n; toast(v ? `Exactly ${v === 1 ? 'one star is' : v + ' stars are'} right around this moon.` : 'There are no stars right around this moon.'); }
  }
  function tap(c, hard) { // hard: held, or the other button
    if (P.won) return; if (learning()) return learn(c); if (P.dead.has(c)) return clue(c); const v = P.st[c], easy = save.set.tap === 'cat'; hush();
    const cross = () => { move(() => { P.st[c] = v ? 0 : 2; }); v ? Sound.unstitch() : Sound.stitch(c); };
    if (v === 1) return takeStar(c);
    if (hard) return easy && (v || !P.auto.has(c)) ? cross() : putStar(c);
    if (v === 2) return easy ? cross() : putStar(c);
    if (P.auto.has(c)) return reason(c);
    easy ? putStar(c) : cross();
  }

  /* ---------- fingers, pointer, keys ---------- */
  let grab = null;
  const cellAt = (e) => { const n = P.q.n, x = Math.floor((e.clientX - at.x) / at.c + n / 2), y = Math.floor((e.clientY - at.y) / at.c + n / 2); return x >= 0 && y >= 0 && x < n && y < n ? y * n + x : -1; };
  const pet = (c) => { const e = P.els.get(c); if (!e) return; nudge(e, 'fast', 1600); Sound.pet(P.who.get(c)); buzz(12); };
  B.addEventListener('pointerdown', (e) => {
    Sound.init(); if (grab || !P) return; const c = cellAt(e); if (c < 0) return; e.preventDefault(); $('#focus').hidden = true; if (P.kind === 'home' || P.won) return pet(c);
    if (e.button === 2) { tap(c, true); return; } if (e.button) return;
    grab = { id: e.pointerId, c, at: e.timeStamp, last: [e.clientX, e.clientY], mode: P.dead.has(c) || P.st[c] === 1 ? '' : P.st[c] === 2 ? 'rub' : 'sew', drag: false, before: P.st.slice(), n: 0 }; try { B.setPointerCapture(e.pointerId); } catch {}
    grab.timer = setTimeout(() => { if (grab && !grab.drag && P.st[c] !== 1 && !P.dead.has(c)) { grab.held = true; tap(c, true); } }, 380);
  });
  B.addEventListener('pointermove', (e) => {
    if (!grab || e.pointerId !== grab.id || grab.held) return; const [x0, y0] = grab.last, n = Math.max(1, Math.ceil(Math.hypot(e.clientX - x0, e.clientY - y0) / (at.c * .3)));
    for (let i = 1; i <= n; i++) { const c = cellAt({ clientX: x0 + (e.clientX - x0) * i / n, clientY: y0 + (e.clientY - y0) * i / n }); if (c < 0) continue; if (!grab.drag) { if (c === grab.c) continue; clearTimeout(grab.timer); grab.drag = true; if (!learning()) hush(); brush(grab.c); } brush(c); }
    grab.last = [e.clientX, e.clientY];
  });
  function brush(c) { if (learning() && !(P.guide?.cross && P.guide.act.includes(c))) return; if (!grab.mode || P.dead.has(c) || P.st[c] === 1) return; const to = grab.mode === 'sew' ? 2 : 0; if (P.st[c] === to || (to === 2 && P.auto.has(c))) return; P.st[c] = to; P.cells[c].classList.toggle('x', !!to); to ? Sound.stitch(grab.n) : Sound.unstitch(); grab.n++; }
  const drop = (e) => { if (!grab || e.pointerId !== grab.id) return; const g = grab; grab = null; clearTimeout(g.timer); if (g.held) return; if (g.drag) { if (g.n) { P.hist.push(g.before); P.idle = 0; after(); if (learning()) learnt(); } } else if (e.type === 'pointerup') tap(g.c, e.timeStamp - g.at > 380 && P.st[g.c] !== 1 && !P.dead.has(g.c)); }; // timed by the finger, in case a slow phone never got to the timer
  B.addEventListener('pointerup', drop); B.addEventListener('pointercancel', drop); B.addEventListener('contextmenu', (e) => e.preventDefault()); document.addEventListener('gesturestart', (e) => e.preventDefault());
  const live = document.createElement('div'); live.setAttribute('aria-live', 'polite'); live.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)'; document.body.append(live);
  let foc = 0;
  function focusAt(c) {
    foc = c; const f = $('#focus'), n = P.q.n; f.hidden = false; f.style.left = (c % n) / n * 100 + '%'; f.style.top = ((c / n) | 0) / n * 100 + '%'; const m = P.q.comets.find((o) => o.c === c), y = P.q.moon.find((o) => o.c === c);
    live.textContent = `Row ${((c / n) | 0) + 1}, column ${c % n + 1}, ${HUES[P.hues[P.q.reg[c]]].name}: ${m ? 'comet flying ' + ['right', 'down', 'left', 'up'][m.d] : y ? 'moon, ' + y.n : P.st[c] === 1 ? 'star' + (P.bad.has(c) ? ', in another star’s way' : '') : P.st[c] === 2 || P.auto.has(c) ? 'ruled out' : 'free'}`;
  }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (!$('#veil').hidden) $('#veil [data-a=close]')?.click(); else if (learning()) leave(); else if (!$('#card').hidden) hush(); else if (screen === 'game') leave(); else if (screen === 'list') go('home'); return; }
    if (screen !== 'game' || !$('#veil').hidden || P.won || (learning() && /^[xhuz]$/i.test(e.key))) return; const n = P.q.n, k = e.key, d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -n, ArrowDown: n }[k];
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); return undo(); } if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (d) { e.preventDefault(); if ($('#focus').hidden) return focusAt(foc < P.b.N ? foc : 0); const x = foc % n + (Math.abs(d) === 1 ? d : 0), y = ((foc / n) | 0) + (Math.abs(d) === 1 ? 0 : d / n); if (x >= 0 && x < n && y >= 0 && y < n) focusAt(y * n + x); return; }
    if ($('#focus').hidden || e.target.tagName === 'BUTTON' && (k === ' ' || k === 'Enter')) { if (k === 'h') hint(); if (k === 'u') undo(); return; }
    if (k === ' ' || k === 'Enter') { e.preventDefault(); Sound.init(); tap(foc); } else if (k === 'c') { if (learning()) learn(foc); else if (P.dead.has(foc)) clue(foc); else if (P.st[foc] !== 1) { hush(); putStar(foc); } } else if (k === 'x' && P.st[foc] !== 1 && !P.dead.has(foc)) { move(() => { P.st[foc] = P.st[foc] ? 0 : 2; }); Sound.stitch(foc); } else if (k === 'h') return hint(); else if (k === 'u') return undo(); else return; focusAt(foc);
  });
  function undo() { if (!P?.hist.length || P.won) return; hush(); P.st = P.hist.pop(); sync(true); stash(); Sound.unstitch(); }

  /* ---------- hints ---------- */
  const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'], many = (n, one, more = one + 's') => (n === 1 ? one : more);
  const hue = (p) => HUES[P.hues[p]].name;
  const LINE = ['row', 'column'];
  function find() {
    const { b, st, q, sol } = P, n = q.n, wrong = P.stars.filter((c) => sol[c] !== 1);
    if (wrong.length) { const c = wrong.find((x) => P.bad.has(x)) ?? wrong[wrong.length - 1]; return { title: 'This star can’t stay here', text: P.bad.has(c) ? 'It’s in another star’s way, and it’s the one that has to move.' : 'Nothing is touching it yet, but the puzzle can’t be finished with it there.', why: [], act: [c], put: [], out: [], clear: [c] }; }
    const covered = []; for (let c = 0; c < b.N; c++) if (st[c] === 2 && sol[c] === 1) covered.push(c);
    if (covered.length) return { title: 'One cross too many', text: 'There’s a star on a square you’ve crossed out.', why: [], act: [covered[0]], put: [], out: [], clear: [covered[0]] };
    const s = fresh(b); for (let c = 0; c < b.N; c++) if (st[c]) s[c] = st[c]; const dir = direct(b, s);
    if (dir.length && !save.set.auto) return { title: 'Cross out what’s ruled out', text: 'These squares are too close to a star, or in a row, column or region that already has one.', why: P.stars, act: dir, put: [], out: dir };
    for (let d = dir; d.length; d = direct(b, s)) for (const c of d) s[c] = 2;
    const f = step(b, s); if (!f || f.bad) return null; const act = [...f.put, ...f.out], one = act.length === 1, sq = one ? 'the glowing square' : 'the glowing squares', v = view(b, s), openIn = (g) => g.cells.filter((c) => !s[c]);
    let title, text, why;
    if (f.how === 'only' || f.how === 'group') {
      const g = b.groups[f.group], m = v.need[g.id], nm = g.type === 'region' ? 'this region' : { row: 'this row', col: 'this column', moon: 'this moon', comet: 'this comet' }[g.type]; why = [...f.cells]; if (g.type === 'moon') why.push(q.moon[g.i].c); if (g.type === 'comet') why.push(q.comets[g.i].c); title = 'Look at ' + nm;
      const full = m === q.k && q.k > 1 ? `both stars in ${nm}` : m > 1 ? `the ${NUM[m]} missing stars` : 'its star', rowOf = (c) => (c / n) | 0, colOf = (c) => c % n;
      if (f.how === 'only' && f.ways === 1) text = g.type === 'comet' ? 'It’s flying towards a star, and only one square ahead of it is still free.' : g.type === 'moon' ? `It still needs ${NUM[m]} ${many(m, 'star')}, and there’s only one way to fit ${m === 1 ? 'it' : 'them'} in.` : m === 1 ? 'Only one of its squares is still free, so that’s where its star is.' : `There’s only one way left to fit ${NUM[m]} stars in without them touching.`;
      else if (f.how === 'only') text = `There are ${f.ways} ways to place ${full}, and every one of them uses ${sq}.`;
      else {
        const axis = f.cells.every((c) => rowOf(c) === rowOf(f.cells[0])) && f.out.every((c) => rowOf(c) === rowOf(f.cells[0])) ? 0 : f.cells.every((c) => colOf(c) === colOf(f.cells[0])) && f.out.every((c) => colOf(c) === colOf(f.cells[0])) ? 1 : -1, p0 = q.reg[f.cells[0]], same = f.cells.every((c) => q.reg[c] === p0) && f.out.every((c) => q.reg[c] === p0);
        if (g.type === 'region' && axis >= 0 && m === 1 && q.k === 1) text = `All its free squares are in the same ${LINE[axis]}, so its star will be in that ${LINE[axis]}. No other star can be there: ${sq} can’t have one.`;
        else if ((g.type === 'row' || g.type === 'col') && same && m === 1 && q.k === 1) text = `All its free squares are in the same region, so that region’s star has to be in ${nm}. The rest of the region, ${sq}, can’t have one.`;
        else if (g.type === 'comet') text = `The star it’s flying towards is on one of the outlined squares. Whichever it is, it rules out ${sq}.`;
        else if (g.type === 'moon') text = `However you place the ${m === 1 ? 'star' : NUM[m] + ' stars'} it still needs, ${sq} ${one ? 'gets' : 'get'} ruled out.`;
        else text = m === 1 ? `There ${f.ways === 1 ? 'is one place' : 'are ' + NUM[Math.min(f.ways, 10)].replace('ten', String(f.ways)) + ' places'} its star could be. Every one of them rules out ${sq}.` : `However you fit ${full}, ${sq} ${one ? 'ends' : 'end'} up ruled out.`;
      }
    } else {
      const L = f.lines.map((i) => b.groups[i]), Q = f.regions.map((i) => b.groups[i]), a = LINE[f.axis], z = L.length, these = z === 1 ? `this ${a}` : `these ${NUM[z]} ${a}s`;
      title = `Look at ${these}`; const these2 = Q.length === 1 ? 'one region' : `${NUM[Q.length]} regions`;
      if (f.how === 'inside') { why = Q.flatMap(openIn); text = `${these2[0].toUpperCase() + these2.slice(1)} only ${many(Q.length, 'has', 'have')} free squares here. ${Q.length === 1 ? 'Its stars' : 'Their stars'} take every place in ${these}, so ${sq} can’t hold one.`; }
      else { why = L.flatMap(openIn); text = `${z === 1 ? 'It' : 'They'} can only take stars from ${these2}. That uses up ${many(Q.length, 'that region', 'those regions')}, so ${sq} outside can’t hold one.`; }
    }
    const mark = f.how === 'only' || f.how === 'group' ? (b.groups[f.group].type === 'region' ? [b.groups[f.group].i] : []) : f.regions.map((i) => b.groups[i].i); return { title, text, mark, why: why.filter((c) => !act.includes(c)), act, put: f.put, out: f.out };
  }
  function light(h, html) { P.cells.forEach((e, c) => { e.classList.toggle('why', !!h.why?.includes(c)); e.classList.toggle('act', !!h.act?.includes(c)); }); P.outlines.forEach((e, i) => e.classList.toggle('on', !!h.mark?.includes(i))); B.classList.toggle('telling', !!(h.why || h.act)); document.body.classList.add('telling'); const k = $('#card'); k.innerHTML = html; k.hidden = false; k.style.animation = 'none'; void k.offsetWidth; k.style.animation = ''; }
  function tell(h) {
    P.tell = h; const star = h.put.length, what = h.clear ? 'Take it away' : star ? `Put ${many(star, 'it', 'them')} there` : `Cross ${many(h.act.length, 'it', 'them')} out`;
    light(h, `<h3>${h.title}</h3><p>${h.text}</p><div class="acts"><button data-c="ok">I’ll do it</button><button class="yes" data-c="do">${what}</button></div>`);
  }
  function hush() { if (!P?.tell && !P?.guide) return; P.tell = P.guide = null; B.classList.remove('telling'); document.body.classList.remove('telling'); $('#card').hidden = true; }
  function hint() { if (P.won || learning()) return; Sound.init(); toast(''); P.idle = 0; const h = find(); if (!h) return toast('Nothing to add. You’re nearly there.'); if (!P.hinted) { P.hinted = true; stash(); } Sound.hint(); tell(h); }
  function carry() { const h = P.tell; if (!h) return; hush(); move(() => { for (const c of h.clear || []) P.st[c] = 0; for (const c of h.out) P.st[c] = 2; for (const c of h.put) P.st[c] = 1; }); if (h.put.length) { Sound.land(P.who.get(h.put[0]), P.stars.length - 1, 0); buzz(18); } else h.clear ? Sound.unstitch() : Sound.stitch(0); }
  /* ---------- the lesson: three small puzzles, one rule at a time, each learnt by doing it ---------- */
  // A step has words and either a button, squares to act on (act; cross: cross them out), or neither: then any
  // square that has to hold a star will do. show: which of the ruled-out squares to mark so far.
  const LESSON = [
    { q: '41.abccaaccaaddaddd', hues: [0, 4, 3, 1], steps: [
      { title: 'Find the hidden stars', text: 'This sky has four regions: blue, pink, green and purple. Each one hides <b>one star</b>. Your job is to work out which square it’s on.', go: 'Show me how' },
      { title: 'Start with the pink region', text: 'It’s only one square, so its star must be there. <b>Tap it.</b>', act: [1], show: (c) => c === 0 || c === 2 || c === 3 || c % 4 === 1 },
      { title: 'One in each row and column', text: 'So no other star can be in this row or this column. The dots mark squares where a star can’t be.', why: [0, 1, 2, 3, 5, 9, 13], show: (c) => c < 4 || c % 4 === 1, go: 'Next' },
      { title: 'Stars never touch', text: 'Not even at the corners. So all the squares around a star get a dot too.', why: [0, 1, 2, 4, 5, 6], go: 'Next' },
      { title: 'Now the green region', text: 'Three of its four squares have a dot. Only one is left, so that’s where its star is. <b>Tap it.</b>', why: [2, 3, 6], act: [7] },
      { title: 'Your turn', text: 'Two stars to go. <b>Find the region with only one square left</b> and tap that square.' },
    ], end: ['That’s the whole game', 'One star in each region, each row and each column, and no two touching.', 'Try a bigger one'] },
    { q: '51.bbbbabbbccddbccddbbbddeeb', hues: [4, 0, 3, 1, 2], steps: [
      { title: 'Five regions, five stars', text: 'You never have to guess. <b>Look for a region with only one square left</b>, tap it, and see which region that leaves with one.' },
    ], end: ['You found all five', 'There’s one more trick, for when no region is down to its last square.', 'Show me'] },
    { q: '51.aaaaaddbaaddbbcddbbcddbee', hues: [0, 1, 4, 2, 3], steps: [
      { title: 'Look at the pink region', text: 'Its star is on one of these two squares. You don’t know which, but either way it’s <b>in this column</b>.', why: [14, 19], go: 'So?' },
      { title: 'So nothing else is', text: 'The column already has its star, so these squares can’t have one. <b>Drag across them</b> to cross them out, or tap them.', why: [14, 19], act: [4, 9, 24], cross: true },
      { title: 'That did it', text: 'Now a region has only one square left. <b>Find it, and finish the puzzle.</b>' },
    ], end: ['You’re ready', 'In any puzzle, tap to place a star and drag to cross squares out. When you’re stuck, <b>Hint</b> shows you the next step and why it works.', ''] },
  ];
  let after3 = null; // what the lesson was started in front of
  function lesson(i, then) {
    if (then) after3 = then; const l = LESSON[i]; hush(); close(); lay({ kind: 'lesson', key: 'lesson' + i, i, q: parse(l.q), hues: l.hues, room: 0, step: 0 }); go('game'); $('.ttl h2').textContent = 'How to play'; $('.ttl p').textContent = `${i + 1} of ${LESSON.length}`; guide(l.steps[0]); layout();
  }
  function guide(g) { P.guide = g; sync(true); light(g, `<h3>${g.title}</h3><p>${g.text}</p>${g.go ? `<div class="acts"><button class="yes" data-c="next">${g.go}</button></div>` : ''}`); }
  function nextStep() { if (P.guide?.end) return P.i < 2 ? lesson(P.i + 1) : schooled(); const g = LESSON[P.i].steps[++P.step]; if (g) guide(g); }
  function schooled() { save.seen.lesson = 1; keep(); hush(); const f = after3; after3 = null; f ? f() : home(); }
  const freeIn = (g) => g.cells.filter((c) => !P.st[c] && !P.auto.has(c));
  function learn(c) {
    const g = P.guide, bump = () => { Sound.nope(); nudge($('#card'), 'bump'); }; if (!g || g.go) return bump(); if (P.st[c] === 1) return pet(c);
    if (g.cross) { if (!g.act.includes(c) || P.st[c]) return bump(); move(() => { P.st[c] = 2; }); Sound.stitch(c); return learnt(); }
    if (g.act && !g.act.includes(c)) return bump(); if (P.auto.has(c)) return reason(c); if (P.st[c]) return toast('You’ve crossed that one out: the pink region’s star is in this column.', 4200);
    const free = freeIn(P.b.groups[2 * P.q.n + P.q.reg[c]]).length; if (free > 1 && !P.b.of[c].some((id) => freeIn(P.b.groups[id]).length === 1)) { Sound.nope(); return toast(`Maybe, but you can’t be sure yet: the ${hue(P.q.reg[c])} region still has ${NUM[free] ?? free} free squares.`, 4600); }
    if (!save.seen.lesson) { save.set.tap = 'cat'; keep(); } toast(''); putStar(c); if (g.act) learnt();
  }
  function learnt() { const g = P.guide, mine = P; if (!g?.act || !g.act.every((c) => P.st[c])) return; P.guide = { ...g, go: '-' }; setTimeout(() => { if (P === mine && screen === 'game') nextStep(); }, 650); }
  function graduate() { const [title, text, go] = LESSON[P.i].end; guide({ title, text, end: true, go: go || (finished() ? 'Back to the game' : 'Start the first puzzle') }); }

  /* ---------- the end of a puzzle ---------- */
  const flare = (c) => scene.ripple(at.x + (c % P.q.n + .5 - P.q.n / 2) * at.c, at.y + (((c / P.q.n) | 0) + .5 - P.q.n / 2) * at.c, at.c * P.q.n * 1.5);
  function check() {
    const { b, need, stars, q } = P; if (P.bad.size || stars.length < q.n * q.k) return;
    if (b.groups.some((g) => (g.atLeast ? need[g.id] > 0 : need[g.id] !== 0))) { P.comets.forEach((e, i) => need[b.groups.length - q.comets.length + i] > 0 && nudge(e)); P.moons.forEach((e, i) => need[3 * q.n + i] && nudge(e)); toast(q.comets.length && P.comets.some((e) => e.classList.contains('sad')) ? 'Every star has a place, but one comet isn’t flying towards any of them.' : 'Every star has a place, but a moon’s number doesn’t add up.'); return; }
    P.won = true; const last = stars.at(-1); if (learning()) { const mine = P; toast(''); sync(); flare(last); setTimeout(Sound.win, 260); setTimeout(() => { if (P === mine && screen === 'game') graduate(); }, 1500); return; } hush(); toast(''); const before = finished(); delete save.cur[P.key]; const t = Math.max(1, Math.round(P.t)), clean = !P.hinted;
    const best = (o) => ({ t: o ? Math.min(o.t, t) : t, ...((clean || o?.clean) && { clean: 1 }), ...((o?.on || P.day === today()) && { on: 1 }) }); let old = null;
    if (P.kind === 'room') { old = save.done[P.i]; save.done[P.i] = best(old); delete save.done[P.i].on; } else if (P.kind === 'day') { old = save.daily[P.day]; save.daily[P.day] = best(old); } else save.scraps++;
    keep(); sync(); flare(last); setTimeout(() => Sound.win(), 260); buzz([20, 60, 20, 60, 40]); const mine = P; const moved = livesHere().filter((c) => c.at > before);
    setTimeout(() => { if (P === mine && screen === 'game') result(t, clean, old, moved); }, save.set.calm ? 500 : 2100);
  }
  function result(t, clean, old, moved) {
    const rows = `<div class="res">${badge(clean)}<div><b>${time(t)}</b><span>${old && old.t < t ? 'best ' + time(old.t) : old && t < old.t ? 'your best yet' : 'to find them all'}</span></div></div>`, got = moved[0], i = P.i, s = streak(), roomDone = P.kind === 'room' && i % 10 === 9, all = Object.keys(save.done).length === TOTAL;
    const line = P.kind === 'room' && all && !old ? 'That’s every constellation in the sky. Thank you for playing.' : clean ? 'Clear night: not a single hint.' : 'Do it without a hint for a clear night.', extra = P.kind === 'day' && P.day === today() ? `<p style="margin-top:12px;font-weight:700">${s} ${many(s, 'day')} in a row</p>` : P.kind === 'scrap' ? `<p style="margin-top:12px;font-weight:700">${save.scraps} found in the endless sky</p>` : '';
    const n = P.kind === 'room' ? (i + 1 < TOTAL ? i + 1 : -1) : 0, go1 = P.kind === 'room' ? (n < 0 ? ['house', 'Back to the skies'] : ['next', roomDone ? `On to ${PLACES[(n / 10) | 0].name}` : 'Next puzzle']) : P.kind === 'day' ? ['home', 'Done'] : ['scrap', 'Another puzzle'];
    sheet(`<h2>${P.name}</h2><p>${line}</p>${rows}${extra}${got ? `<div class="newstar">${star(STARS.indexOf(got))}<p><b>You discovered ${got.name}</b>${got.about}</p></div>` : ''}<button class="go" data-a="${go1[0]}">${go1[1]}</button><div class="acts"><button data-a="look">Look at the sky</button><button data-a="${P.kind === 'room' && n >= 0 ? 'house' : 'home'}">${P.kind === 'room' && n >= 0 ? 'Skies' : 'Title'}</button></div>`, true); if (got) setTimeout(Sound.gift, 350);
  }

  /* ---------- starting puzzles ---------- */
  function begin(how) {
    if (!save.seen.lesson) return lesson(0, () => begin(how));
    hush(); close(); lay(how); go('game'); const c = save.cur[how.key]; if (c && c.s.length === P.b.N) { P.st = Uint8Array.from(c.s, Number); for (const d of P.dead) P.st[d] = 0; P.t = c.t; P.hinted = !!c.h; }
    const two = P.q.k > 1; $('#rule span').textContent = two ? 'Two stars in each row, column and region. They never touch.' : 'One star in each row, column and region. They never touch.';
    $('.ttl h2').textContent = how.name; $('.ttl p').textContent = how.sub; sync(true); layout(); const meet = two && !save.seen.two ? 'two' : P.q.comets.length && !save.seen.comet ? 'comet' : P.q.moon.length && !save.seen.moon ? 'moon' : null;
    if (meet) { save.seen[meet] = 1; keep(); intro(meet); }
  }
  const playRoom = (i) => { const r = (i / 10) | 0; save.met = i; begin({ kind: 'room', key: 'r' + i, i, q: parse(ROOM[i]), room: r, name: NAMES[i], sub: `${PLACES[r].name}, ${i % 10 + 1} of 10` }); };
  const playDay = (k) => { const w = weekday(k); begin({ kind: 'day', key: 'd' + k, day: k, q: dailyPuzzle(k), room: [0, 1, 1, 2, 3, 5, 4][w], name: k === today() ? 'Tonight’s sky' : day(k).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }), sub: `${day(k).toLocaleDateString('en-US', { weekday: 'long' })}: ${DAYS[w].toLowerCase()}` }); };
  function playScrap(z, again) {
    const c = !again && save.cur['s' + z]?.q, pool = PUZZLES.SCRAPS[z], i = c ? c[0] : (Math.random() * pool.length) | 0, t = c ? c[1] : (Math.random() * 8) | 0; if (again) delete save.cur['s' + z]; const id = `s${z}-${i}-${t}`;
    begin({ kind: 'scrap', key: 's' + z, z, scrap: [i, t], q: turn(parse(pool[i]), t), room: [0, 1, 3, 4][z], name: NAMES[mod(Regions.seed(id), TOTAL)], sub: `Endless sky, ${SCRAPS[z][0].toLowerCase()}` });
  }

  /* ---------- screens ---------- */
  function go(to) { screen = to; for (const s of ['home', 'game', 'list']) $('#' + s).hidden = s !== to; B.classList.toggle('away', to === 'list'); if (to !== 'game') hush(); }
  function home() {
    close(); go('home'); if (P?.kind !== 'home') { HOME ??= parse(ROOM[1]); lay({ kind: 'home', key: 'title', q: HOME, room: 0 }); P.sol.forEach((v, c) => { if (v === 1) P.st[c] = 1; }); sync(true); }
    const n = next(), d = save.daily[today()], s = streak(), k = Object.keys(save.done).length, i = save.met && !save.done[save.met] && save.cur['r' + save.met] ? save.met : n; const pick = i < 0 ? null : i;
    $('#bPlay b').textContent = pick === null ? 'Skies' : k || save.cur.r0 ? 'Continue' : 'Play'; $('#bPlay span').textContent = pick === null ? 'Every constellation is found' : save.seen.lesson ? `${NAMES[pick]}, ${PLACES[(pick / 10) | 0].name}` : 'Starts with a short lesson'; $('#bPlay').onclick = () => { Sound.ui(); pick === null ? house() : playRoom(pick); };
    $('#bDay span').textContent = s ? `${s} ${many(s, 'day')} in a row` : d ? 'Done' : DAYS[weekday(today())]; $('#bHouse span').textContent = `${k} of ${TOTAL} found`; $('#bStars span').textContent = `${livesHere().length} of ${STARS.length} discovered`; if (save.scraps) $('#bScrap span').textContent = `${save.scraps} found`; layout();
  }
  function leave() { stash(); hush(); toast(''); const k = P.kind; k === 'room' ? house((P.i / 10) | 0) : home(); }
  const PIC = {}, FOUND = {}; // worked out once per puzzle
  function house(at) {
    close(); go('list'); $('#list h2').textContent = 'Skies'; const n = next(), b = Object.values(save.done).filter((d) => d.clean).length; $('#tally').textContent = `${b} clear ${many(b, 'night')}`;
    $('#rows').innerHTML = PLACES.map((r, k) => `<div class="room" style="--tone:${r.tone}"><h3>${r.name}</h3><p>${r.about}</p><div class="grid">${NAMES.slice(k * 10, k * 10 + 10).map((nm, j) => { const i = k * 10 + j, d = save.done[i]; return `<button class="pc ${d ? 'done' : i === n ? 'next' : open(i) ? 'open' : ''}" data-q="${i}" ${open(i) ? '' : 'disabled'}><canvas></canvas>${d?.clean ? `<i class="rib">${badge(true)}</i>` : ''}<span>${nm}</span></button>`; }).join('')}</div></div>`).join('');
    const px = innerWidth < 760 ? 200 : 260; $$('.pc').forEach((e) => { const i = +e.dataset.q, q = parse(ROOM[i]), d = save.done[i]; PIC[i] ??= Regions.dress(q, 'r' + i); if (d) FOUND[i] ??= solve(q).s.reduce((a, v, c) => (v === 1 ? [...a, c] : a), []); Regions.picture($('canvas', e), q, PIC[i], px, d ? { stars: FOUND[i], join: true } : { faint: !open(i) }); });
    const to = at ?? (n > 9 ? (n / 10) | 0 : 0); $('#list').scrollTop = 0; if (to) $('#list').scrollTop = $$('.room')[to].offsetTop - $('#list header').offsetHeight;
  }
  function album() {
    close(); go('list'); const n = finished(), up = STARS.find((c) => c.at > n); $('#list h2').textContent = 'Stars'; $('#tally').textContent = `${livesHere().length} of ${STARS.length}`; $('#list').scrollTop = 0;
    $('#rows').innerHTML = `<div class="album">${STARS.map((c, i) => (c.at <= n ? `<button class="in" data-star="${i}">${star(i)}<b>${c.name}</b><span>${c.about}</span></button>` : `<button disabled>${star(i)}<b>${c === up ? 'Soon' : '?'}</b><span>${c === up ? `After ${c.at - n} more ${many(c.at - n, 'puzzle')}` : `After ${c.at} puzzles`}</span></button>`)).join('')}</div>`;
    $$('[data-star]').forEach((e) => { e.onclick = () => { Sound.pet(+e.dataset.star); nudge($('.st', e), 'fast', 1600); }; });
  }

  /* ---------- sheets ---------- */
  let onclose = null, tt = 0;
  function sheet(html, low, then) { toast(''); const v = $('#veil'); v.className = low ? 'low' : ''; $('.panel').innerHTML = html; v.hidden = false; onclose = then || null; $('.panel .go')?.focus({ preventScroll: true, focusVisible: false }); }
  function close() { $('#veil').hidden = true; const f = onclose; onclose = null; f?.(); }
  function toast(t, ms = 2800) { const e = $('#toast'); clearTimeout(tt); if (!t) return e.classList.remove('on'); e.textContent = t; e.classList.add('on'); tt = setTimeout(() => e.classList.remove('on'), ms); }
  const say = (k, t) => { if ((save.seen[k] || 0) >= 3) return; save.seen[k] = (save.seen[k] || 0) + 1; keep(); toast(t, 4200); };
  // little drawings of the rules
  const sketch = (cv, n, reg, hues, o) => Regions.picture(cv, { n, reg: [...reg].map(Number) }, hues, 172, o);
  function howTo() {
    sheet(`<h2>How to play</h2><p>Work out which square each star is on.</p><div class="how"><div><canvas></canvas><p><b>One star</b> in each region, each row and each column.</p></div><div><canvas></canvas><p>Stars <b>never touch</b>, not even at the corners.</p></div><div><canvas></canvas><p>${save.set.tap === 'cat' ? '<b>Tap</b> to place a star, tap it again to take it away. <b>Drag</b> or press and hold to cross squares out.' : '<b>Tap</b> to cross a square out, tap again for a star. <b>Drag</b> to cross out several.'}</p></div></div><button class="go" data-a="close">Got it</button><div class="acts"><button data-a="lesson">Play the lesson</button></div>`);
    const c = $$('.how canvas'); sketch(c[0], 4, '0001201122312333', [0, 4, 3, 1], { stars: [1, 7, 8, 14] }); sketch(c[1], 3, '000000000', [0], { stars: [4], dots: [0, 1, 2, 3, 5, 6, 7, 8] }); sketch(c[2], 2, '0011', [1, 2], { stars: [3], dots: [0, 1, 2] });
  }
  function intro(k) {
    const T = { comet: ['Comets', `<div class="thing comet">${COMET}</div><p>There’s <b>at least one star</b> somewhere ahead of a comet, in the direction it’s flying.</p>`, 'A comet’s own square never has a star. Tap one to see where it’s heading.'], moon: ['Moons', '<div class="thing moon"><b>2</b></div><p>The number on a moon is <b>exactly how many stars</b> are in the eight squares around it.</p>', 'A moon’s own square never has a star. Tap one to see the squares it counts.'], two: ['Two of everything', `${star(5)}<p>From here on, every row, column and region has <b>two stars</b>. They still never touch.</p>`, 'Counting where two stars can fit is worth more than ever.'] }[k];
    sheet(`<h2>${T[0]}</h2><div class="how"><div>${T[1]}</div></div><p style="margin-top:14px">${T[2]}</p><button class="go" data-a="close">Show me</button>`); if (k === 'comet') Sound.comet(); if (k === 'moon') Sound.moon();
  }
  function settings() {
    const s = save.set, seg = (n, k, a) => `<div class="l">${n}<span class="seg">${a.map(([v, t]) => `<button data-s="${k}" data-v="${v}" aria-pressed="${String(s[k]) === String(v)}">${t}</button>`).join('')}</span></div>`;
    sheet(`<h2>Settings</h2><div class="set"><label>Music<input type="range" min="0" max="1" step=".05" value="${s.music}" data-r="music"></label><label>Sounds<input type="range" min="0" max="1" step=".05" value="${s.sfx}" data-r="sfx"></label>${seg('First tap', 'tap', [['cat', 'Star'], ['stitch', 'Cross']])}${seg('Rule out squares', 'auto', [[true, 'For me'], [false, 'I’ll do it']])}${seg('Motion', 'calm', [[false, 'Full'], [true, 'Calm']])}</div><button class="go" data-a="close">Done</button><div class="acts"><button data-a="how">How to play</button>${screen === 'game' ? '<button data-a="home">Title</button>' : ''}</div>`);
    $$('[data-r]').forEach((r) => { const f = () => { r.style.setProperty('--v', r.value * 100 + '%'); s[r.dataset.r] = +r.value; Sound.volumes(s); keep(); }; f(); r.oninput = f; r.onchange = Sound.ui; });
    $$('[data-s]').forEach((b) => { b.onclick = () => { const v = b.dataset.v; s[b.dataset.s] = v === 'true' ? true : v === 'false' ? false : v; keep(); Sound.ui(); calm(); $$(`[data-s=${b.dataset.s}]`).forEach((o) => o.setAttribute('aria-pressed', o === b)); if (P && P.kind !== 'home') sync(true); }; });
  }
  const calm = () => { document.body.classList.toggle('calm', save.set.calm); scene.calm = save.set.calm; };
  const CHEV = (l) => `<svg viewBox="0 0 24 24"><path d="${l ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;
  function calendar(y, m) {
    const now = new Date(), t = today(); y ??= now.getFullYear(); m ??= now.getMonth(); const first = new Date(y, m, 1, 12), days = new Date(y, m + 1, 0).getDate(), lead = mod(first.getDay() - 1, 7), s = streak(), d0 = save.daily[t];
    sheet(`<h2>Tonight’s sky</h2><p>${s ? `${s} ${many(s, 'day')} in a row. ` : ''}They get harder from Monday to Sunday.</p><div class="mon"><button data-m="-1" aria-label="Month before" ${y * 100 + m + 1 <= (FIRST / 100 | 0) ? 'disabled' : ''}>${CHEV(1)}</button>${first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}<button data-m="1" aria-label="Month after" ${y * 100 + m + 1 >= (t / 100 | 0) ? 'disabled' : ''}>${CHEV(0)}</button></div><div class="cal">${[...'MTWTFSS'].map((c) => `<i>${c}</i>`).join('')}${'<span></span>'.repeat(lead)}${Array.from({ length: days }, (_, i) => { const k = y * 10000 + (m + 1) * 100 + i + 1, d = save.daily[k]; return `<button data-d="${k}" class="${d ? (d.clean ? 'clean' : 'done') : ''} ${k === t ? 'now' : ''}" ${k > t || k < FIRST ? 'disabled' : ''} aria-label="${day(k).toDateString()}${d ? ', finished' : ''}">${i + 1}</button>`; }).join('')}</div><button class="go" data-d="${t}">${d0 ? 'Play it again' : save.cur['d' + t] ? 'Carry on' : 'Play'}: ${DAYS[weekday(t)].toLowerCase()}</button><div class="acts"><button data-a="close">Not now</button></div>`);
    $$('[data-d]').forEach((b) => { b.onclick = () => { Sound.ui(); playDay(+b.dataset.d); }; }); $$('[data-m]').forEach((b) => { b.onclick = () => { Sound.ui(); const d = new Date(y, m + +b.dataset.m, 1); calendar(d.getFullYear(), d.getMonth()); }; });
  }
  function basket() { sheet(`<h2>Endless sky</h2><p>As many puzzles as you like, in any size.</p><div class="sizes">${SCRAPS.map(([a, b], i) => `<button class="tag" data-z="${i}"><b>${a}</b><span>${save.cur['s' + i] ? 'Half finished' : b}</span></button>`).join('')}</div><div class="acts"><button data-a="close">Not now</button></div>`); $$('[data-z]').forEach((b) => { b.onclick = () => { Sound.ui(); playScrap(+b.dataset.z); }; }); }

  const acts = { close, home, house: () => house(P?.kind === 'room' ? (P.i / 10) | 0 : undefined), next: () => playRoom(P.i + 1), scrap: () => playScrap(P.z, true), how: howTo, lesson: () => { const h = P.how; if (screen === 'game' && P.kind !== 'lesson') { stash(); lesson(0, () => begin(h)); } else lesson(0, home); }, look: () => { close(); toast('Tap a star to make it sparkle. Back is at the top.', 3200); } };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; Sound.init(); if (b.dataset.a) { b.dataset.a === 'close' || b.dataset.a === 'home' ? Sound.back() : Sound.ui(); acts[b.dataset.a](); } else if (b.dataset.c) { const k = b.dataset.c; k === 'do' ? carry() : k === 'next' ? (Sound.ui(), nextStep()) : (Sound.back(), hush()); } else if (b.dataset.q) { Sound.ui(); playRoom(+b.dataset.q); }
  });
  // Chrome swallows the click of the first tap after a quick swipe, as if stopping a scroll. Give the
  // buttons round the puzzle theirs back.
  let down = null, clicked = 0; addEventListener('click', () => { clicked = performance.now(); }, true);
  $('#game').addEventListener('pointerdown', (e) => { down = e.target.closest('button'); });
  $('#game').addEventListener('pointerup', (e) => { const b = e.target.closest('button'), t = performance.now(); if (b && b === down && !b.disabled && e.pointerType === 'touch') setTimeout(() => { if (clicked < t) b.click(); }, 80); down = null; });
  $('#veil').addEventListener('pointerdown', (e) => { if (e.target.id === 'veil' && !e.target.classList.contains('low')) $('#veil [data-a=close]')?.click(); });
  const on = (id, f) => { $(id).onclick = () => { Sound.init(); Sound.ui(); f(); }; };
  on('#bSet', settings); on('#bOpt', settings); on('#bDay', () => calendar()); on('#bHouse', () => house()); on('#bStars', album); on('#bScrap', basket); $('#bBack').onclick = () => { Sound.back(); leave(); }; $('#bUndo').onclick = undo; $('#bHint').onclick = () => (P.tell ? hush() : hint()); on('#rule', howTo); on('#bHow', howTo); on('#bSkip', schooled);
  $('#bClear').onclick = () => { hush(); Sound.lift(0); move(() => P.st.fill(0)); toast('Cleared. Undo brings it back.'); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (P) stash(); Sound.pause(); } else Sound.resume(); });
  addEventListener('pagehide', () => P && stash());

  /* ---------- the clock ---------- */
  let last = 0, drawn = 0;
  function frame(ms) {
    requestAnimationFrame(frame); const t = ms / 1000, dt = Math.min(.1, t - last); last = t; if (screen === 'game' && P && !P.won && $('#veil').hidden) { P.t += dt; P.idle = (P.idle || 0) + dt; $('#bHint').classList.toggle('pulse', P.idle > 25 && finished() < 5 && !P.tell); } if (screen === 'list') return;
    // thirty frames a second is plenty for twinkling; calm draws only what changes
    if (!scene.busy && t - drawn < (save.set.calm ? 1 : .031)) return; const step = Math.min(.05, t - drawn); drawn = t; scene.frame(t, step, screen === 'game' && !P.won);
  }
  let rs = 0; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(layout, 60); });
  Sound.volumes(save.set); calm(); home(); document.fonts?.ready.then(() => layout()); requestAnimationFrame(frame);
  window.catchwork = { get P() { return P; }, save, playRoom, playDay, playScrap, home, house, album, find, tap, tell, lesson, get scene() { return scene; }, dailyPuzzle, FIRST };
}
