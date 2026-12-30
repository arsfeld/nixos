// Game flow: levels, input, boosters, coins, menus.
{
  const HF = globalThis.HF, $ = (id) => document.getElementById(id), A = HF.audio, SV = HF.save;
  const WORLDS = [
    { name: 'Dawn lagoon', note: 'Still water, warm sky' }, { name: 'Blossom vale', note: 'Spring under the white peak' }, { name: 'Ember canyon', note: 'The last hour of sun' },
    { name: 'Aurora fjord', note: 'Green fire over the pines' }, { name: 'Coral garden', note: 'Light through deep water' }, { name: 'Sky isles', note: 'Forests above the clouds' },
  ];
  const PER = 20, UNDOS = 5, COST = { undo: 5, hint: 15, bottle: 60 }, PAY = { normal: 30, mystery: 40, hard: 50, expert: 60, bonus: 25 };
  const TAG = { hard: 'Hard level', expert: 'Expert level', mystery: 'Mystery level', bonus: 'Just relax' };
  const SKINS = [['tube', 0], ['flask', 150], ['gourd', 300], ['ribbed', 450], ['crystal', 650], ['vase', 900]];
  const INKS = [['Clear', 0], ['Stardust', 200], ['Fizz', 350], ['Nebula', 550], ['Pearl', 800]];
  const AWARDS = [
    ['First pour', 'Clear your first level', (s) => [s.stats.wins, 1], 20], ['Getting the hang of it', 'Clear 10 levels', (s) => [s.stats.wins, 10], 50], ['Steady hand', 'Clear 10 levels with no undo, hint or extra bottle', (s) => [s.stats.clean, 10], 80],
    ['On a roll', 'Clear 5 levels in a row without restarting', (s) => [s.stats.bestStreak, 5], 60], ['Through the murk', 'Clear 5 mystery levels', (s) => [s.stats.mystery, 5], 60], ['Hard glass', 'Clear 5 hard levels', (s) => [s.stats.hard, 5], 100],
    ['First light', 'Restore a whole landscape', (s) => [s.stats.worlds, 1], 100], ['Cellar keeper', 'Sort 250 bottles', (s) => [s.stats.sorted, 250], 100], ['Every day counts', 'Clear 7 daily puzzles', (s) => [s.stats.daily, 7], 120],
    ['Collector', 'Own 4 bottle shapes', (s) => [s.skins.length, 4], 120], ['Thousand pours', 'Make 1,000 pours', (s) => [s.stats.pours, 1000], 100], ['Full spectrum', 'Restore all six landscapes', (s) => [s.stats.worlds, 6], 500],
  ];
  const IC = {
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
    pause: '<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="4"/>', x: '<path d="M6 6l12 12M18 6L6 18" stroke-width="3.4"/>',
    undo: '<path d="M8.5 4.5L4 9l4.5 4.5"/><path d="M4.5 9H14a5.5 5.5 0 010 11h-4"/>', bulb: '<path d="M9 17.5c0-2.6-3-3.8-3-7.7a6 6 0 0112 0c0 3.9-3 5.1-3 7.7zM10 21.2h4"/>',
    bottle: '<path d="M9 3h6M10 3v5.2C10 10 7 10.6 7 13.5V18a3 3 0 003 3h4a3 3 0 003-3v-4.5c0-2.9-3-3.5-3-5.3V3"/><path d="M12 12.6v5M9.5 15.1h5"/>',
    again: '<path d="M19.5 12a7.5 7.5 0 11-2.3-5.4"/><path d="M19.8 3.3v4h-4"/>', cal: '<rect x="4" y="5.5" width="16" height="15" rx="3.5"/><path d="M4 10.5h16M8.5 3v4M15.5 3v4"/>',
    gift: '<rect x="4" y="10" width="16" height="10.5" rx="2.5"/><path d="M3 10h18M12 10v10.5M12 9.5C8 9.5 6.5 7.5 7.2 5.6S11 4 12 9.5c1-5.5 4-5.8 4.8-3.9S16 9.5 12 9.5z"/>',
    map: '<path d="M3 19l6-10 4 6 2.5-3.5L21 19z"/><circle cx="16.5" cy="6.5" r="2"/>', shop: '<path d="M4.5 9.5V20h15V9.5M3 9l2-5h14l2 5a3 3 0 01-6 0 3 3 0 01-6 0 3 3 0 01-6 0zM10 20v-5h4v5"/>',
    cup: '<path d="M7.5 4h9v6a4.5 4.5 0 01-9 0zM7.5 5.5H4c0 3.5 1.2 5 3.8 5M16.5 5.5H20c0 3.5-1.2 5-3.8 5M12 14.5V18M8.5 20.5h7"/>', home: '<path d="M4 11.5L12 4.5l8 7M6.5 10v10h11V10"/>',
    warn: '<path d="M12 3.8L2.8 19.8h18.4z"/><path d="M12 10v4.5M12 17.2v.1"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="3.4"/>', skip: '<path d="M5 5.5l8 6.5-8 6.5zM18 5.5v13"/>',
  };
  const ic = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
  const EVERY = 5; // a bonus round follows every fifth level, so one always comes right after a hard level
  const makeFor = (o) => (o.daily ? HF.makeDaily(o.daily) : o.bonus ? HF.makeBonus(o.bonus) : HF.makeLevel(o.level));
  const COIN = '<i class="coin"></i>';
  const fmt = (n) => n.toLocaleString('en-US');
  const day = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

  let D = SV.load(), gfx, stage, G = null, mode = 'home', dpr = 1, sheetName = '', demo = null, shown = D.coins;
  const cam = { home: { blur: 0, dark: 0.02 }, game: { blur: 0.86, dark: 0.62 } };
  const worldOf = (n) => Math.floor((n - 1) / PER) % WORLDS.length;
  const fillOf = (done) => 0.42 + 0.6 * (done / PER);
  const buzz = (p) => { if (D.haptics) try { navigator.vibrate?.(p); } catch {} };

  // ---------- small UI ----------
  let toastT;
  const toast = (text, ms = 2600) => { $('toast').textContent = text; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); };
  const paintCoins = (n) => document.querySelectorAll('[data-coins]').forEach((e) => (e.textContent = fmt(n)));
  const pay = (n) => { if (D.coins < n) { toast(`You need ${n - D.coins} more coins`); A.nope(); return false; } D.coins -= n; shown = D.coins; paintCoins(shown); return true; };
  // Coins are banked at once; only the counter waits for them to land.
  const earn = (n, x = gfx.W / 2, y = gfx.H * 0.5) => {
    D.coins += n;
    const pill = document.querySelector('.screen:not([hidden]) .purse'), r = pill.getBoundingClientRect(), k = Math.min(12, Math.max(4, Math.round(n / 6)));
    let left = n;
    stage.coins(x, y, r.left + 20, r.top + 20, k, (i) => {
      const q = i === k - 1 ? left : Math.floor(n / k); left -= q; shown = i === k - 1 ? D.coins : Math.min(D.coins, shown + q); paintCoins(shown); A.coin(i);
      pill.classList.remove('bump'); void pill.offsetWidth; pill.classList.add('bump');
    });
  };
  const checkAwards = () => {
    AWARDS.forEach(([name, , f, coins], i) => { const [a, b] = f(D); if (a >= b && !D.got.includes(i)) { D.got.push(i); D.coins += coins; stage.after(1.8, () => { shown = D.coins; paintCoins(shown); toast(`Award earned: ${name}. ${coins} coins added.`, 3200); A.coin(3); }); } });
  };

  let lastFocus = null;
  function sheet(name, html, opts = {}) {
    if ($('veil').hidden) lastFocus = document.activeElement;
    sheetName = name;
    const s = $('sheet');
    s.className = opts.wide ? 'wide' : '';
    s.innerHTML = (opts.lock ? '' : `<button class="x" data-do="close" aria-label="Close">${ic('x')}</button>`) + html;
    s.setAttribute('aria-label', s.querySelector('h2')?.textContent || name);
    s.style.animation = opts.still ? 'none' : ''; 
    $('veil').className = opts.low ? 'low' : '';
    $('veil').hidden = false;
    if (!opts.still) { s.scrollTop = 0; s.querySelector(opts.focus || 'button')?.focus({ preventScroll: true }); }
  }
  const closeSheet = () => { if (sheetName === 'stuck' && G && G.dead) setTimeout(() => { if (G && G.dead && !G.won && !sheetName) nudge('dead'); }, 50); $('veil').hidden = true; sheetName = ''; lastFocus?.focus?.({ preventScroll: true }); };

  // ---------- screens ----------
  const swap = (to) => {
    for (const id of ['home', 'game']) { const e = $(id), on = id === to; if (on) { e.hidden = false; requestAnimationFrame(() => e.classList.remove('off')); } else { e.classList.add('off'); setTimeout(() => { if (mode !== id) e.hidden = true; }, 280); } }
    mode = to; $('hand').hidden = true;
  };
  function areas() {
    const W = gfx.W, H = gfx.H;
    if (mode === 'game') {
      const top = $('game').querySelector('.bar').getBoundingClientRect().bottom, bot = $('game').querySelector('.tray').getBoundingClientRect().top;
      const w = Math.min(W - 12, 980), low = H < 720 ? 72 : 26; // short screens keep room for the help bar
      stage.area = { x: (W - w) / 2, y: top + (G?.coach ? 62 : 26), w, h: bot - top - (G?.coach ? 62 : 26) - low };
    } else {
      const top = document.querySelector('.logo').getBoundingClientRect().bottom, bot = document.querySelector('.foot').getBoundingClientRect().top;
      const w = Math.min(W * 0.86, 460), gap = bot - top;
      stage.area = { x: (W - w) / 2, y: top + gap * 0.24, w, h: Math.max(60, gap * 0.68) };
    }
  }
  const relayout = (snap) => { areas(); stage.layout(snap); placeKeys(); };

  function goHome() {
    swap('home'); G = null; $('keys').innerHTML = '';
    if (!$('veil').hidden) closeSheet();
    A.world(worldOf(D.level)); stage.setWorld(worldOf(D.level));
    const done = (D.level - 1) % PER;
    stage.cam.fill = fillOf(done); stage.flood = null; stage.goal = { ...cam.home };
    paintHome(); newDemo();
  }
  function paintHome() {
    const w = WORLDS[worldOf(D.level)], done = (D.level - 1) % PER;
    $('placeName').textContent = w.name; $('placeNote').textContent = done ? `${done} of ${PER} colours restored` : w.note;
    $('placeBar').style.width = (100 * done) / PER + '%';
    $('playLabel').textContent = D.bonus ? 'Bonus round' : `Level ${D.level}`;
    shown = D.coins; paintCoins(shown);
    const dock = [['daily', 'cal', 'Daily', !D.daily[day()]], ['gift', 'gift', 'Gift', giftLeft() <= 0], ['worlds', 'map', 'Worlds'], ['shop', 'shop', 'Shop'], ['awards', 'cup', 'Awards']];
    document.querySelector('.dock').innerHTML = dock.map(([go, i, t, dot]) => `<button data-go="${go}"><span class="round">${ic(i)}</span>${t}${dot ? '<i class="dot"></i>' : ''}</button>`).join('');
  }
  // The home screen plays a small board by itself.
  let demoN = 0;
  function newDemo() {
    const L = HF.makeLevel([4, 6, 7, 5][demoN++ % 4]);
    let board = L.board.slice(0, L.colours).concat(['']);
    let sol = HF.solve(board, 4000).moves;
    if (!sol) { board = L.board; sol = HF.solve(board, 4000).moves; }
    demo = { board, sol, i: 0, at: stage.time + 1.6 };
    areas(); stage.setBoard(board, board.map(() => 0), { intro: true });
  }
  function stepDemo() {
    const d = demo;
    if (!d || stage.time < d.at || !stage.settled()) return;
    if (d.i >= d.sol.length) { if (d.end) { newDemo(); return; } d.end = true; d.at = stage.time + 2.2; stage.bottles.forEach((b, i) => stage.after(1.2 + i * 0.05, () => { b.leave = stage.time; })); return; }
    const [f, t] = d.sol[d.i];
    if (!d.held) { d.held = true; stage.select(f); d.at = stage.time + 0.32; return; }
    d.held = false; d.i++; d.at = stage.time + 1.1;
    const n = HF.pourCount(d.board[f], d.board[t]), c = d.board[f].slice(-1);
    d.board = HF.applyMove(d.board, f, t);
    const now = d.board[t], order = d.board.filter(HF.isDone).length;
    stage.pour(f, t, n, c, { landed: () => HF.isDone(now) && stage.complete(t, order) });
  }

  // ---------- levels ----------
  const special = { hard: 'A tough one. Take your time.', expert: 'Expert level. Plan a few pours ahead.', mystery: 'Murky layers show their colour once they reach the top.', bonus: 'A quiet one. Undo is free, so just enjoy the pouring.' };
  function begin(opts) { // opts: {level}, {daily} or {bonus}
    const L = makeFor(opts);
    G = { ...opts, L, dead: false, back: 0, board: L.board.slice(), hidden: L.hidden.slice(), hist: [], sel: -1, undos: UNDOS, used: false, extra: opts.extra || 0, restarts: opts.restarts || 0, pours: 0, order: 0, won: false };
    for (let i = 0; i < G.extra; i++) { G.board.push(''); G.hidden.push(0); }
    open(true);
    if (special[L.kind] && !opts.restarts) stage.after(0.8, () => toast(special[L.kind], 3400));
    keep();
  }
  function resume(cur) {
    const L = makeFor(cur);
    G = { ...cur, L, sel: -1, order: cur.board.filter(HF.isDone).length, won: false };
    open(true);
  }
  const nameOf = () => (G.daily ? 'Daily puzzle' : G.bonus ? 'Bonus round' : 'Level ' + G.level);
  function open(intro) {
    $('toast').classList.remove('on'); demo = null; G.coach = !G.daily && G.level <= 3;
    if (!$('veil').hidden) closeSheet();
    const w = G.daily ? Math.abs(+G.daily.slice(-2)) % WORLDS.length : worldOf(G.level || D.level);
    swap('game'); A.world(w); stage.setWorld(w);
    stage.cam.fill = G.bonus ? 1.08 : G.daily ? 0.75 : fillOf((G.level - 1) % PER); stage.goal = G.bonus ? { blur: 0.8, dark: 0.42 } : { ...cam.game };
    $('lvl').textContent = nameOf();
    const tag = $('tag'), k = G.L.kind;
    tag.textContent = G.daily ? new Date(G.daily + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : TAG[k] || ''; tag.className = G.daily ? 'day' : k;
    G.wait = G.idle = 0; G.least = HF.blocks(G.board); nudge(''); judge();
    coach(); paintTools(); shown = D.coins; paintCoins(shown);
    areas(); stage.setBoard(G.board, G.hidden, { intro }); buildKeys();
  }
  const keep = () => { D.cur = G && !G.won ? { level: G.level, daily: G.daily, bonus: G.bonus, board: G.board, hidden: G.hidden, hist: G.hist.slice(-60), undos: G.undos, used: G.used, extra: G.extra, restarts: G.restarts, pours: G.pours } : null; SV.write(); };

  const can = (a, b) => Math.min(HF.pourCount(G.board[a], G.board[b]), G.board[a].length - G.hidden[a]);
  const movable = (i) => G.board[i] && !HF.isDone(G.board[i]);

  let later = [];
  const when = (test, fn) => later.push({ test, fn, g: G });

  function tap(i) {
    if (!G || G.won || G.locked || i < 0) return;
    G.idle = 0;
    if (G.sel === i) { G.sel = -1; stage.select(-1); A.drop(); buzz(6); return coach(); }
    if (G.sel < 0) {
      if (!movable(i)) { if (G.board[i]) { stage.shakeAt(i); A.nope(); } return; }
      if (stage.busyOut(i) || stage.busyIn(i)) { const g = G; when(() => !stage.busyOut(i) && !stage.busyIn(i), () => g === G && G.sel < 0 && tap(i)); return; }
      G.sel = i; stage.select(i); A.pick(); buzz(8); return coach();
    }
    const from = G.sel, n = can(from, i);
    if (n > 0) {
      if (stage.busyOut(i)) { when(() => !stage.busyOut(i), () => G.sel === from && tap(i)); return; }
      return move(from, i, n);
    }
    G.sel = -1; stage.select(-1); stage.shakeAt(i); A.nope(); buzz([10, 30, 10]);
    if (movable(i) && !stage.busyIn(i) && !stage.busyOut(i)) { G.sel = i; stage.select(i); }
    coach();
  }

  function move(from, to, n) {
    const g = G, c = G.board[from].slice(-1);
    G.hist.push({ b: G.board, h: G.hidden, f: from, t: to, n });
    const board = G.board.slice(), hidden = G.hidden.slice();
    board[to] += c.repeat(n); board[from] = board[from].slice(0, -n);
    if (hidden[from] >= board[from].length) hidden[from] = Math.max(0, board[from].length - 1);
    if (HF.isDone(board[to])) hidden[to] = 0;
    G.board = board; G.hidden = hidden; G.sel = -1; G.hintOn = null; G.pours++; D.stats.pours++;
    stage.hint(-1, -1); stage.select(-1); buzz(12);
    const won = HF.isWon(board);
    if (won) { G.won = true; }
    stage.pour(from, to, n, c, {
      emptied: () => { if (g === G) stage.setHidden(from, G.hidden[from]); },
      landed: () => {
        if (g !== G) return;
        if (HF.isDone(G.board[to]) && !stage.busyIn(to) && !stage.bottles[to].capGoal) { stage.complete(to, G.order++); D.stats.sorted++; buzz([15, 40, 25]); }
        if (won) when(stage.settled, win); else checkStuck();
      },
    });
    const left = HF.blocks(board); if (left < G.least) { G.least = left; G.wait = 0; }
    paintTools(); labelKeys(); coach(); if (won) nudge(''); else { keep(); judge(); }
  }

  function checkStuck() {
    if (!G || G.won || !stage.settled() && stage.jobs.some((j) => !j.full)) return;
    const b = G.board;
    let open = false;
    for (let i = 0; i < b.length && !open; i++) for (let j = 0; j < b.length; j++) if (i !== j && can(i, j) > 0 && (b[j] || !HF.isUniform(b[i]))) { open = true; break; }
    if (!open) { const g = G; when(stage.settled, () => { if (g === G && !G.won && b === G.board) stuck(); }); return; }
  }
  function stuck(again) {
    nudge(''); if (!again) { A.fail(); buzz([20, 60, 20]); }
    const cost = G.bonus || G.undos > 0 ? 'Undo' : `Undo ${COIN}${COST.undo}`;
    sheet('stuck', `<h2>No pours left</h2><p>Nothing here can be poured. Step back, or make some room.</p><div class="stack">
      ${G.back ? `<button class="btn" data-do="rewind">Go back ${G.back} pour${G.back > 1 ? 's' : ''}</button>` : ''}${G.extra < 2 ? `<button class="btn ok" data-do="bottle">Add a bottle ${COIN}${COST.bottle}</button>` : ''}<div class="pair"><button class="btn alt" data-do="undo">${cost}</button><button class="btn alt" data-do="restart">Restart</button></div>
      ${skippable() ? '<button class="btn alt" data-do="skip">Skip this level</button>' : ''}</div>`, { still: !!again });
  }
  const skippable = () => G && !G.daily && (G.bonus || G.restarts >= 4);

  function undo() {
    if (!G || G.won || !G.hist.length) return;
    if (!stage.settled()) { const g = G; if (!G.undoWait) { G.undoWait = true; when(stage.settled, () => { g.undoWait = false; if (g === G) undo(); }); } return; }
    if (G.bonus); else if (G.undos > 0) G.undos--; else if (!pay(COST.undo)) return;
    if (sheetName === 'stuck') closeSheet();
    const h = G.hist.pop();
    G.sel = -1; stage.select(-1); stage.hint(-1, -1); G.hintOn = null;
    stage.unpour(h.f, h.t, h.n, h.b[h.f].slice(-1));
    G.hidden = h.h.map((v, i) => Math.min(v, G.hidden[i])); // what was seen stays seen
    G.board = h.b; coach(); G.used = true; A.whoosh(); buzz(10);
    paintTools(); labelKeys(); keep(); judge();
  }
  // ---------- help when stuck ----------
  // A background check looks at the board after every pour and says so if it has become impossible.
  let ref = null, asked = 0, heard = false;
  try { ref = new Worker('js/referee.js'); ref.onmessage = (e) => { heard = true; ruling(e.data); }; ref.onerror = () => { ref = null; judge(); }; } catch {}
  function judge() {
    const id = ++asked;
    if (!G || G.won) return;
    if (ref) {
      ref.postMessage({ id, board: G.board, past: G.hist.map((h) => h.b) });
      if (!heard) setTimeout(() => { if (!heard && ref) { ref = null; judge(); } }, 4000);
      return;
    }
    // No background worker in this browser: do a shorter check right here.
    const dead = !!HF.solve(G.board, 4000, 3).dead; let back = 0;
    if (dead) for (let k = 1; k <= G.hist.length && !back; k++) if (HF.solve(G.hist[G.hist.length - k].b, 6000, 3).moves) back = k;
    ruling({ id, dead, back });
  }
  function ruling(r) {
    if (r.id !== asked || !G || G.won) return;
    const news = r.dead && !G.dead;
    G.dead = r.dead; G.back = r.back;
    if (sheetName === 'stuck') { if (r.dead) stuck(true); return; }
    if (!r.dead) { if (nudged === 'dead') nudge(''); return; }
    const g = G; when(stage.settled, () => { if (g === G && G.dead && !G.won && sheetName !== 'stuck') { nudge('dead'); if (news) { A.nope(); buzz([20, 50, 20]); } } });
  }
  let nudged = '';
  function nudge(kind) {
    const n = $('nudge'), same = kind && kind === nudged; nudged = kind; n.hidden = !kind;
    if (!kind) return;
    n.className = kind === 'dead' ? 'warn' : ''; n.style.animation = same ? 'none' : '';
    const k = G.back;
    n.innerHTML = kind === 'dead'
      ? `${ic('warn')}<span><b>You’re stuck</b> This can’t be solved from here</span><button class="btn" data-do="${k ? 'rewind' : 'restart'}">${k ? `Go back ${k}<span class="w"> pour${k > 1 ? 's' : ''}</span>` : 'Restart'}</button>`
      : `${ic('bulb')}<span><b>Need a nudge?</b> This hint is free</span><button class="btn ok" data-do="freeHint">Show me</button>`;
  }
  function rewind() {
    if (!G || G.won || !G.back) return;
    if (!stage.settled()) { when(stage.settled, rewind); return; }
    if (sheetName) closeSheet();
    const k = G.back, at = G.hist[G.hist.length - k];
    if (!at) return;
    G.hist.length -= k; G.board = at.b; G.hidden = at.h.map((v, i) => Math.min(v, G.hidden[i]));
    G.used = true; G.sel = -1; G.hintOn = null; G.dead = false; G.back = 0; G.wait = 0; nudge('');
    stage.setBoard(G.board, G.hidden); stage.bottles.forEach((b) => { b.wave = 1; b.flash = 0.35; b.vphi = 4; }); A.whoosh(); buzz(15);
    coach(); paintTools(); labelKeys(); keep(); judge();
  }
  // Time without progress, counted only while the board is in front of the player.
  const PATIENCE = 50;
  function patience(dt) {
    if (mode !== 'game' || !G || G.won || !$('veil').hidden || G.dead || G.hintOn || G.level === 1) return;
    G.wait += Math.min(dt, 0.2); G.idle += Math.min(dt, 0.2);
    $('game').querySelector('.tray').children[1].classList.toggle('call', G.idle > 15 || nudged === 'offer');
    if (nudged === 'offer') { if (G.wait > PATIENCE + 20) { nudge(''); G.wait = -PATIENCE; } } else if (G.wait > PATIENCE) nudge('offer');
  }

  function hint(free) {
    free = free === true;
    if (!G || G.won) return;
    if (G.hintOn) { stage.hint(...G.hintOn); return; }
    if (!stage.settled()) { when(stage.settled, () => hint(free)); return; }
    let r = HF.solve(G.board, 30000), k = 0;
    if (!r.moves) for (k = 1; k <= G.hist.length; k++) { r = HF.solve(G.hist[G.hist.length - k].b, 12000); if (r.moves) break; }
    if (!r.moves) { toast('No hint found for this board. Try a restart.'); return; }
    if (!free && !pay(COST.hint)) return;
    G.wait = free ? -PATIENCE / 2 : 0; if (nudged === 'offer') nudge(''); $('game').querySelector('.tray').children[1].classList.remove('call');
    G.used = true; G.sel = -1; stage.select(-1);
    if (k) {
      G.back = k; rewind();
      toast(`Went back ${k} pour${k > 1 ? 's' : ''} to where it can still be solved`, 3600);
    }
    G.hintOn = r.moves[0]; stage.hint(...G.hintOn); A.reveal(); buzz(15); coach();
    paintTools(); labelKeys(); keep();
  }
  function bottle() {
    if (!G || G.won || G.extra >= 2) return;
    if (!pay(COST.bottle)) return;
    if (sheetName) closeSheet();
    G.extra++; G.used = true; G.board = G.board.concat(''); G.hidden = G.hidden.concat(0);
    G.hist.forEach((h) => { h.b = h.b.concat(''); h.h = h.h.concat(0); });
    stage.addBottle(); buildKeys(); paintTools(); keep(); buzz(20); judge();
  }
  function restart() {
    if (!G || G.won) return;
    if (!G.bonus) D.streak = 0;
    A.whoosh();
    begin({ level: G.level, daily: G.daily, bonus: G.bonus, extra: G.extra, restarts: G.restarts + (G.pours > 3 ? 1 : 0) });
  }
  function skip() {
    if (D.bonus) { D.bonus = 0; D.cur = null; begin({ level: D.level }); return; }
    D.level++; D.streak = 0; D.cur = null; begin({ level: D.level }); toast('Level skipped'); }

  function win() {
    const g = G, { L } = G, clean = !G.used, st = D.stats, old = G.level;
    const lines = [];
    let coins = PAY[L.kind];
    if (G.daily) {
      const today = G.daily === day(); coins = today ? 80 : 30; if (!D.daily[G.daily]) st.daily++; else coins = 5;
      D.daily[G.daily] = 1; lines.push(today ? 'Today’s puzzle done' : 'Past puzzle done');
    } else if (G.bonus) { D.bonus = 0; lines.push('Bonus +25'); } else {
      lines.push(`${TAG[L.kind] || 'Level'} +${PAY[L.kind]}`);
      D.streak++; st.bestStreak = Math.max(st.bestStreak, D.streak);
      if (D.streak > 1) { const s = Math.min(20, (D.streak - 1) * 4); coins += s; lines.push(`${D.streak} in a row +${s}`); }
      if (L.kind === 'hard' || L.kind === 'expert') st.hard++; if (L.kind === 'mystery') st.mystery++;
      D.level = old + 1;
      if (old % EVERY === 0) D.bonus = old;
    }
    st.wins++; if (clean && !G.bonus) st.clean++;
    const side = G.daily || G.bonus, done = side ? 0 : ((old - 1) % PER) + 1, whole = done === PER, w = side ? null : WORLDS[worldOf(old)];
    if (whole) { st.worlds = Math.max(st.worlds, Math.min(WORLDS.length, Math.ceil(old / PER))); coins += 150; lines.push('Landscape restored +150'); }
    if (!G.daily && lines.length === 1) lines.length = 0; // the total already says it
    D.cur = null; SV.write();
    $('game').querySelector('.tray').style.visibility = 'hidden'; $('coach').hidden = true;
    stage.release(side ? 1 : whole ? 1.05 : fillOf(done), () => {
      if (g !== G) return;
      const from = side ? 0 : (100 * (done - 1)) / PER;
      sheet('win', `<h2>${side ? nameOf() + ' cleared' : whole ? w.name + ' restored' : 'Level ' + old + ' cleared'}</h2>
        <div class="gain">${COIN}+${coins}</div><ul class="lines">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>
        ${side ? '' : `<div class="meter"><i id="winBar" style="width:${from}%"></i></div><p>${whole ? 'Every colour is back.' : `${w.name}: ${done} of ${PER} colours`}</p>`}
        <div class="stack"><button class="btn ok big" data-do="next">${G.daily ? 'Done' : D.bonus ? 'Bonus round' : whole ? 'Travel on' : 'Next level'}</button>${D.bonus && !G.daily ? `<button class="btn alt" data-do="skip">Skip to level ${D.level}</button>` : ''}</div>`, { low: true, lock: true, focus: '.btn' });
      if (!side) setTimeout(() => { const e = $('winBar'); if (e) e.style.width = (100 * done) / PER + '%'; }, 250);
      const r = $('sheet').getBoundingClientRect();
      earn(coins, gfx.W / 2, r.top - 10); checkAwards(); SV.write();
      if (!G.daily) setTimeout(() => HF.makeLevel(D.level), 600);
    });
  }
  function next() { $('game').querySelector('.tray').style.visibility = ''; if (G.daily) goHome(); else begin(D.bonus ? { bonus: D.bonus } : { level: D.level }); }

  function paintTools() {
    const t = $('game').querySelector('.tray');
    if (!t.children.length) t.innerHTML = [['undo', 'undo', 'Undo'], ['hint', 'bulb', 'Hint'], ['bottle', 'bottle', 'Bottle'], ['restart', 'again', 'Restart']].map(([d, i, l]) => `<button class="tool" data-do="${d}"><span class="face">${ic(i)}</span>${l}<em></em></button>`).join('');
    const [u, h, b, r] = t.children, em = (e, s) => { const x = e.querySelector('em'); x.innerHTML = s; x.hidden = !s; };
    t.style.visibility = '';
    u.disabled = !G.hist.length; em(u, G.bonus ? '' : G.undos > 0 ? '' + G.undos : COIN + COST.undo); em(h, COIN + COST.hint);
    b.disabled = G.extra >= 2; em(b, G.extra >= 2 ? '' : COIN + COST.bottle); em(r, ''); r.disabled = !G.hist.length;
    u.setAttribute('aria-label', G.bonus ? 'Undo, free' : G.undos > 0 ? `Undo, ${G.undos} free left` : `Undo, ${COST.undo} coins`); h.setAttribute('aria-label', `Hint, ${COST.hint} coins`); b.setAttribute('aria-label', `Add a bottle, ${COST.bottle} coins`);
  }

  // ---------- first levels ----------
  function coach() {
    const c = $('coach'), h = $('hand');
    if (!G || G.won || !(G.coach || G.hintOn)) { c.hidden = true; h.hidden = true; return; }
    let text = '', at = -1;
    if (G.hintOn) { at = G.sel === G.hintOn[0] ? G.hintOn[1] : G.hintOn[0]; if (G.level === 1) text = 'Follow the hand'; } else
    if (G.level === 1) {
      const m = HF.solve(G.board).moves?.[0];
      if (m) { const right = G.sel >= 0 && G.sel === m[0]; text = right ? 'Now tap where to pour it' : G.pours ? 'Fill each bottle with one colour' : 'Tap a bottle to pick it up'; at = right ? m[1] : m[0]; }
    } else if (G.level === 2) text = 'Pour onto the same colour, or into an empty bottle';
    else text = 'Stuck? Undo is free five times a level';
    c.hidden = !text; c.textContent = text;
    h.hidden = at < 0;
    if (at >= 0) requestAnimationFrame(() => { const b = stage.bottles[at]; if (b) h.style.transform = `translate(${b.hx - 14}px,${b.hy - stage.unit * 1.25}px)`; });
  }

  // ---------- keyboard and screen readers ----------
  const spell = (i) => {
    const b = G.board[i], names = [];
    for (let k = b.length - 1; k >= 0; k--) names.push(k < G.hidden[i] ? 'hidden' : HF.INK_NAMES[b[k]]);
    return `Bottle ${i + 1}: ` + (b ? (HF.isDone(b) ? 'finished, ' + names[0] : names.join(', ') + ', top first') : 'empty');
  };
  function buildKeys() { $('keys').innerHTML = G.board.map((_, i) => `<button data-b="${i}"></button>`).join(''); labelKeys(); placeKeys(); }
  function labelKeys() { [...$('keys').children].forEach((e, i) => e.setAttribute('aria-label', spell(i))); }
  function placeKeys() {
    if (mode !== 'game') return;
    [...$('keys').children].forEach((e, i) => { const b = stage.bottles[i], u = stage.unit; if (b) e.style.cssText = `left:${b.hx - u * 0.62}px;top:${b.hy - u * (stage.shape.H + 0.12)}px;width:${u * 1.24}px;height:${u * (stage.shape.H + 0.3)}px`; });
  }

  // ---------- menus ----------
  const sw = (k, t, s) => `<div class="row"><span>${t}${s ? `<small>${s}</small>` : ''}</span><button class="sw" role="switch" aria-checked="${D[k]}" aria-label="${t}" data-sw="${k}"></button></div>`;
  const giftLeft = () => D.gift + 4 * 3600e3 - Date.now();
  let shopTab = 0, wipe = 0;
  const thumbs = {};
  const pic = (key, make) => (thumbs[key] ||= make());
  const bottlePic = (skin, ink) => pic(`${skin}/${ink}`, () => gfx.snapshot(200, 300, () => {
    gfx.beginBottles({ time: 4.2, style: ink, symbols: false, sky: [0.86, 0.88, 1] });
    const sh = HF.shape(skin);
    gfx.bottle({ shape: sh, x: 100, y: 284, s: 78, ang: 0, phi: 0.05, wave: 0.3, cap: 0, glow: 0, seed: 3, alpha: 1, flash: 0, dim: 1, glowCol: [1, 1, 1], capCol: [1, 1, 1], segs: [{ c: 'f', v: 1, hid: 0 }, { c: 'a', v: 1, hid: 0 }, { c: 'e', v: 1, hid: 0 }, { c: 'b', v: 1, hid: 0 }] });
  }));
  const MENUS = {
    settings() {
      sheet('settings', `<h2>Settings</h2>${sw('sound', 'Sound')}${sw('music', 'Music')}${sw('haptics', 'Vibration', 'On phones that support it')}${sw('symbols', 'Colour symbols', 'Puts a shape on every colour')}
        <div class="row"><span>Start over<small>Clears levels, coins and the shop</small></span><button class="btn alt" data-do="wipe" style="font-size:16px;min-height:46px;padding:6px 16px">${wipe ? 'Tap again to erase' : 'Reset'}</button></div>`, { still: sheetName === 'settings' });
    },
    pause() {
      if (!G || G.won) return;
      sheet('pause', `<h2>${nameOf()}</h2><p>${G.pours} pour${G.pours === 1 ? '' : 's'} so far. Your board is saved.</p><div class="stack"><button class="btn ok" data-do="close">Keep playing</button>
        <div class="pair"><button class="btn alt" data-do="restart">${ic('again')}Restart</button><button class="btn alt" data-do="home">${ic('home')}Home</button></div>${skippable() ? `<button class="btn alt" data-do="skip">${ic('skip')}Skip this ${G.bonus ? 'round' : 'level'}</button>` : ''}</div>
        <div style="margin-top:16px">${sw('sound', 'Sound')}${sw('music', 'Music')}${sw('symbols', 'Colour symbols')}</div>`, { still: sheetName === 'pause' });
    },
    daily() {
      const now = new Date(), y = now.getFullYear(), m = now.getMonth(), first = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate(), t = now.getDate();
      let cells = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<small>${d}</small>`).join('') + '<span></span>'.repeat(first);
      for (let d = 1; d <= n; d++) { const k = day(new Date(y, m, d)), c = (D.daily[k] ? 'won' : '') + (d === t ? ' now' : ''); cells += d > t ? `<i>${d}</i>` : `<button class="${c}" data-day="${k}" aria-label="${now.toLocaleDateString(undefined, { month: 'long' })} ${d}${D.daily[k] ? ', cleared' : ''}">${d}</button>`; }
      const has = D.daily[day()];
      sheet('daily', `<h2>Daily puzzle</h2><p>${has ? 'Today’s is done. Past days are open too.' : 'A new board every day. Today’s pays 80 coins.'}</p><b>${now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b><div class="cal">${cells}</div>
        <button class="btn ok" data-day="${day()}">${has ? 'Play it again' : 'Play today’s'}</button>`, { focus: '.btn' });
    },
    gift() {
      const left = giftLeft();
      if (left <= 0) { D.gift = Date.now(); const b = document.querySelector('[data-go=gift]').getBoundingClientRect(); earn(60, b.left + b.width / 2, b.top); SV.write(); paintHomeSoon(); toast('60 coins. The next gift is in 4 hours.'); buzz(20); } else { const m = Math.ceil(left / 60000); toast(`Next gift in ${m >= 60 ? Math.floor(m / 60) + ' h ' : ''}${m % 60} min`); A.tap(); }
    },
    worlds() {
      const cur = worldOf(D.level), lap = Math.floor((D.level - 1) / (PER * WORLDS.length));
      sheet('worlds', `<h2>Worlds</h2><p>Every level you clear gives a landscape one of its colours back.</p><div class="lands" tabindex="0" aria-label="Landscapes">${WORLDS.map((w, i) => {
        const done = i < cur ? PER : i > cur ? (lap ? PER : 0) : (D.level - 1) % PER, shut = !lap && i > cur;
        return `<div class="${shut ? 'shut' : ''}" data-w="${i}"><div class="cap"><b>${w.name}</b><small>${shut ? `Opens at level ${i * PER + 1}` : done === PER ? 'Fully restored' : `${done} of ${PER} colours`}</small><div class="thin" style="background:rgba(255,255,255,.3)"><i style="width:${(done / PER) * 100}%"></i></div></div></div>`;
      }).join('')}</div><button class="btn ok" data-do="play">${D.bonus ? 'Play bonus round' : 'Play level ' + D.level}</button>`, { focus: '.btn' });
      const box = $('sheet').querySelector('.lands');
      [...box.children].forEach((e, i) => setTimeout(() => { if (e.isConnected) e.prepend(pic('w' + i, () => gfx.worldThumb(i, 300, 430))); }, 60 * (i + 1)));
      requestAnimationFrame(() => { const e = box.children[cur]; box.scrollLeft = e.offsetLeft - (box.clientWidth - e.clientWidth) / 2; });
    },
    shop(still) {
      const list = shopTab ? INKS : SKINS;
      sheet('shop', `<h2>Shop</h2><span style="display:inline-flex;align-items:center;gap:7px;font-size:20px">${COIN}<b>${fmt(D.coins)}</b></span><div class="tabs" role="tablist"><button role="tab" data-tab="0" aria-selected="${!shopTab}">Bottles</button><button role="tab" data-tab="1" aria-selected="${!!shopTab}">Inks</button></div>
        <div class="goods">${list.map(([k, p], i) => { const id = shopTab ? i : k, own = (shopTab ? D.inks : D.skins).includes(id), on = (shopTab ? D.ink : D.skin) === id; return `<button data-buy="${i}" class="${on ? 'on' : ''}">${shopTab ? k : HF.SHAPES[k].name}<span class="tagline">${on ? 'In use' : own ? 'Use' : COIN + p}</span></button>`; }).join('')}</div>`, { still });
      [...$('sheet').querySelectorAll('.goods button')].forEach((e, i) => e.prepend(shopTab ? bottlePic('tube', i) : bottlePic(SKINS[i][0], 0)));
    },
    awards() {
      sheet('awards', `<h2>Awards</h2><p>${D.got.length} of ${AWARDS.length} earned</p>${AWARDS.map(([n, d, f, c], i) => { const [a, b] = f(D), g = D.got.includes(i); return `<div class="row ${g ? 'got' : ''}"><i class="medal">${ic(g ? 'check' : 'cup')}</i><span>${n}<small>${d}</small>${g ? '' : `<div class="thin"><i style="width:${Math.min(100, (100 * a) / b)}%"></i></div>`}</span><span style="flex:none;display:flex;gap:5px;align-items:center">${COIN}${c}</span></div>`; }).join('')}`);
    },
  };
  const paintHomeSoon = () => setTimeout(() => { if (mode === 'home') { const s = shown; paintHome(); shown = s; } }, 1400);
  function buy(i) {
    const ink = !!shopTab, [k, p] = (ink ? INKS : SKINS)[i], id = ink ? i : k, bag = ink ? D.inks : D.skins;
    if (!bag.includes(id)) { if (!pay(p)) return; bag.push(id); A.done(2); buzz([10, 30, 20]); checkAwards(); } else A.tap();
    if (ink) D.ink = id; else D.skin = id;
    dress(); SV.write(); MENUS.shop(true);
    if (mode === 'home') newDemo();
  }
  const dress = () => { stage.shape = HF.shape(D.skin); stage.style = D.ink; stage.symbols = D.symbols; };

  const DO = {
    close: closeSheet, undo, hint: () => hint(), freeHint: () => hint(true), rewind: () => rewind(), bottle, restart, skip, next, home: goHome, play: () => startPlay(),
    wipe() { if (!wipe) { wipe = 1; setTimeout(() => (wipe = 0), 3500); MENUS.settings(); } else { wipe = 0; SV.reset(); D = SV.data; dress(); goHome(); toast('Progress cleared'); } },
  };
  function startPlay() {
    const c = D.cur, want = D.bonus ? { bonus: D.bonus } : { level: D.level };
    if (c && !c.daily && (D.bonus ? c.bonus === D.bonus : !c.bonus && c.level === D.level)) resume(c); else begin(want);
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (e.target === $('veil') && !['win', 'stuck'].includes(sheetName)) return closeSheet();
    if (!b) return;
    const d = b.dataset;
    if (d.b) return tap(+d.b);
    if (d.go) { if (d.go !== 'gift') A.tap(); buzz(6); return MENUS[d.go](); }
    if (d.do) { if (!['undo', 'hint', 'bottle'].includes(d.do)) A.tap(); return DO[d.do](); }
    if (d.sw) { D[d.sw] = !D[d.sw]; b.setAttribute('aria-checked', D[d.sw]); if (d.sw === 'sound') A.set('sfx', D.sound); if (d.sw === 'music') A.set('music', D.music); dress(); SV.write(); A.tap(); buzz(8); return; }
    if (d.tab) { shopTab = +d.tab; A.tap(); return MENUS.shop(true); }
    if (d.buy) return buy(+d.buy);
    if (d.day) { A.tap(); return D.cur?.daily === d.day ? resume(D.cur) : begin({ daily: d.day }); }
    if (b.id === 'play') { A.tap(); startPlay(); }
  });
  const wake = () => A.start();
  for (const t of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(t, wake, { passive: true });
  $('view').addEventListener('pointerdown', (e) => { if (mode === 'game' && $('veil').hidden && e.button === 0) { e.preventDefault(); document.activeElement?.blur?.(); tap(stage.hit(e.clientX, e.clientY)); } });
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && gfx) { stage.parGoal = [(0.5 - e.clientX / gfx.W) * 1.4, (e.clientY / gfx.H - 0.5) * 1.1]; $('view').style.cursor = mode === 'game' && stage.hit(e.clientX, e.clientY) >= 0 ? 'pointer' : ''; } });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !$('veil').hidden) {
      const f = [...$('sheet').querySelectorAll('button:not([disabled]),[tabindex]')]; if (!f.length) return;
      const a = document.activeElement, i = f.indexOf(a); e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); return;
    }
    if (e.key === 'Escape') { if (!$('veil').hidden) { if (!['win'].includes(sheetName)) closeSheet(); } else if (mode === 'game') MENUS.pause(); return; }
    if (mode !== 'game' || !$('veil').hidden || e.metaKey || e.ctrlKey && e.key !== 'z') return;
    const k = e.key.toLowerCase(), i = [...$('keys').children].indexOf(document.activeElement);
    if (k === 'u' || k === 'z') undo(); else if (k === 'h') hint(); else if (k === 'r') restart();
    else if (k.startsWith('arrow')) {
      e.preventDefault(); const bs = stage.bottles; if (i < 0) { $('keys').children[0]?.focus(); return; }
      let to = i; if (k === 'arrowright') to = Math.min(bs.length - 1, i + 1); else if (k === 'arrowleft') to = Math.max(0, i - 1);
      else { const up = k === 'arrowup'; let bd = 1e9; bs.forEach((b, j) => { const dy = b.hy - bs[i].hy; if (up ? dy < -5 : dy > 5) { const q = Math.abs(dy) * 4 + Math.abs(b.hx - bs[i].hx); if (q < bd) { bd = q; to = j; } } }); }
      $('keys').children[to].focus();
    }
  });
  document.addEventListener('visibilitychange', () => { A.pause(document.hidden); last = 0; });

  // ---------- boot ----------
  let last = 0, slow = 0, frames = 0, paintT;
  function resize() {
    const w = innerWidth, h = innerHeight;
    if (w < 40 || h < 40) return;
    gfx.resize(w, h, dpr);
    clearTimeout(paintT); paintT = setTimeout(() => gfx.paint(stage.world), 160);
    relayout(true); coach();
  }
  function frame(t) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const dt = last ? (t - last) / 1000 : 0.016; last = t;
    // Give up resolution before giving up smoothness.
    if (dt < 0.2) { frames++; slow += dt; if (frames === 90) { if (slow / 90 > 0.0225 && dpr > 1.01) { dpr = Math.max(1, dpr * 0.8); gfx.resize(gfx.W, gfx.H, dpr); } frames = slow = 0; } }
    if (mode === 'home' && $('veil').hidden) stepDemo();
    if (later.length) { const q = later; later = []; for (const l of q) if (l.g !== G) continue; else if (l.test()) l.fn(); else later.push(l); }
    patience(dt);
    stage.frame(dt);
  }
  function boot() {
    document.querySelectorAll('.wv').forEach((p, i) => { const y = [52, 80, 107, 130][i]; let d = `M-160 ${y}`; for (let x = -160; x < 960; x += 80) d += `q20 -11 40 0t40 0`; p.setAttribute('d', d + 'V200H-160z'); });
    document.querySelector('[data-go=settings]').innerHTML = ic('gear'); document.querySelector('[data-go=pause]').innerHTML = ic('pause');
    try { gfx = HF.createRenderer($('view')); } catch (e) { console.error(e); }
    if (!gfx) { sheet('none', '<h2>Graphics are off</h2><p>Huefall draws its liquid with WebGL 2, which this browser has turned off or doesn’t support. Try a current version of Chrome, Safari, Firefox or Edge.</p>', { lock: true }); return; }
    dpr = Math.min(2, devicePixelRatio || 1);
    A.set('sfx', D.sound); A.set('music', D.music);
    stage = HF.createStage(gfx);
    gfx.resize(innerWidth, innerHeight, dpr); dress();
    gfx.onrestore = () => { gfx.paint(stage.world); };
    new ResizeObserver(resize).observe(document.documentElement);
    const hot = window.claude?.hot?.data;
    goHome(); if (hot?.playing && D.cur) startPlay();
    window.claude?.hot?.snapshot?.(() => ({ playing: mode === 'game' }));
    document.fonts?.ready.then(() => { gfx.refreshGlyphs(); relayout(true); });
    requestAnimationFrame(frame);
    SV.cloud((far) => { if (mode !== 'home') return; SV.data = D = far; SV.write(); A.set('sfx', D.sound); A.set('music', D.music); dress(); goHome(); });
  }
  boot();
  HF.debug = { get G() { return G; }, get D() { return D; }, get stage() { return stage; }, get mode() { return mode; }, get dpr() { return dpr; }, tap, begin, goHome, win, patience };
}
