/* Menus, input, saving, and the words on screen. */
{
  const $ = s => document.querySelector(s), KEY = 'wishfall.v1';
  let save = { done: {}, daily: {}, seen: {}, set: { music: .7, sfx: .9, fire: 'release', calm: matchMedia('(prefers-reduced-motion:reduce)').matches } };
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) save = { ...save, ...s, set: { ...save.set, ...s.set } }; } catch (e) { }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { } };
  const fmt = n => Math.round(n).toLocaleString('en-US'), coarse = matchMedia('(pointer:coarse)').matches;
  const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  const next = () => { for (let i = 0; i < LEVELS.length; i++) if (!save.done[i]) return i; return -1; };
  const open = i => i % 5 === 0 || !!save.done[i - 1] || !!save.done[i], known = k => { const i = HOME[k] * 5; return i === 0 || !!save.done[i - 1] || !!save.done[i]; };
  const moons = n => `<span class="moons" aria-label="${n} of 3 moons">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
  const rate = kept => kept >= 6 ? 3 : kept >= 3 ? 2 : 1;
  const faces = {}, face = k => { const c = document.createElement('canvas'); c.width = c.height = 160; faces[k] = faces[k] || paintFigure(k, HOME[k], 160, .04); c.getContext('2d').drawImage(faces[k], 0, 0); return c; };
  let game, L = null, by = null, drag = false, moved = 0, downAt = 0, lastKept = 0;

  /* ---------- what the game tells us ---------- */
  const ui = {
    veil: false,
    hud() {
      const s = game.sim; if (!s) return; const w = $('#wishes'), b = w.querySelector('b'), old = +b.textContent; b.textContent = s.wishes; w.classList.toggle('low', s.wishes <= 2 && s.left > 0);
      if (s.wishes > old && game.state !== 'intro') { w.classList.remove('gain'); void w.offsetWidth; w.classList.add('gain'); }
      const p = $('#pips'); if (p.children.length !== s.targets) p.innerHTML = '<i></i>'.repeat(s.targets); [...p.children].forEach((e, i) => e.classList.toggle('on', i < s.targets - s.left));
      const g = $('#glow'), t = '×' + s.glow; if (g.textContent !== t) { g.textContent = t; g.classList.remove('up'); void g.offsetWidth; if (s.glow > 1) g.classList.add('up'); }
      const c = COMPANIONS[by], st = by === 'whale' && s.breach ? `Ready ×${s.breach}` : by === 'heron' && s.beats ? `${s.beats} left` : by === 'moth' && (s.lode || s.shot && s.shot.lode) ? 'Drawn to light' : by === 'jerboa' && s.balls[0] && s.balls[0].spring > 0 ? 'Springing' : by === 'octopus' && s.held ? 'Aim again' : by === 'spider' && s.shot && s.shot.silk ? 'Spinning' : by === 'bat' && s.shot && s.shot.echo ? `Echo ×${s.shot.echo}` : by === 'bear' && s.balls[0] && s.balls[0].heavy > 0 ? `Strong ×${s.balls[0].heavy}` : by === 'wolf' && (s.howl || s.shot && s.shot.howl) ? 'Moon is called' : ''; $('#comp').classList.toggle('on', !!st); $('#comp b').textContent = c.name; $('#comp span').textContent = st || c.power;
    },
    score(v) { $('#score').textContent = fmt(v); },
    shot() { const s = game.sim.shot; this.hud(); if (!s) return; $('#shot').classList.add('on'); $('#shot b').textContent = '+' + fmt(s.pts); $('#shot span').textContent = s.hits + (s.hits === 1 ? ' star' : ' stars'); },
    settled(s, pts) { if (s.hits) { $('#shot b').textContent = '+' + fmt(pts); $('#shot span').textContent = s.hits + (s.hits === 1 ? ' star' : ' stars') + ' this shot'; } setTimeout(() => $('#shot').classList.remove('on'), 1300); if (s.moon) hint('moon'); },
    pop(x, y, t, k) {
      if (game.calmPops) return; const p = $('#pops'); if (p.children.length > 14) p.firstChild.remove(); const e = document.createElement('i'), [sx, sy] = game.toScreen(x, y); e.className = 'k' + k; e.textContent = t; p.append(e);
      const w = e.offsetWidth; e.style.transform = `translate(${clamp(sx - w / 2, 10, innerWidth - w - 10)}px,${clamp(sy - 26, 60, innerHeight - 40)}px)`; e.onanimationend = () => e.remove();
    },
    power(k) { this.hud(); toast(COMPANIONS[k].tip, 2600); },
    toast: t => toast(t),
    turn() { $('#bFire').disabled = false; this.hud(); const s = game.sim; if (s.shots === 0) hint('aim'); else if (s.shots === 1) hint('goal'); else if (s.shots === 2) hint('charm'); else if (s.shots === 3 && s.wishes > 1) hint('hurry'); else if (s.wishes === 1) toast('Last wish. Make it count.'); if (L.wells && !s.shots) hint('wells'); if (L.planets && !s.shots) hint('planets'); if (!s.shots && L.i >= 20) { if (L.sky === 4) hint('slide'); if (L.streams) hint('streams'); if (L.arms) hint('arms'); if (L.shell) hint('shell'); if (L.sky === 8) hint('buds'); if (L.drums) hint('drums'); if (L.sky === 10) hint('ice'); if (L.g) hint('float'); } },
    holding() { $('#bFire').disabled = false; },
    fired() { $('#bFire').disabled = true; toast(''); },
    waking() { $('#shot').classList.remove('on'); $('#comp').hidden = true; $('#bFire').hidden = true; toast(''); },
    win() {
      const s = game.sim, m = rate(s.kept), score = s.score; let first = false, best = 0, late = null;
      if (L.daily) { const o = save.daily[L.daily]; best = o ? o.score : 0; if (score > best) save.daily = { [L.daily]: { score, moons: Math.max(m, o ? o.moons : 0) } }; }
      else { const o = save.done[L.i]; first = !o; best = o ? o.score : 0; save.done[L.i] = { score: Math.max(score, best), moons: Math.max(m, o ? o.moons : 0) }; if (first && L.i % 5 === 4 && L.i < LEVELS.length - 1) late = SKIES[L.sky + 1]; }
      keep(); const end = first && L.i === LEVELS.length - 1 || !best && next() < 0 && !L.daily, n = L.i + 1 < LEVELS.length && !L.daily;
      sheet(`<h2>${L.name} is awake</h2>${moons(m)}<div class="res"><div><b>${fmt(score)}</b>score</div><div><b>${s.kept}</b>${s.kept === 1 ? 'wish' : 'wishes'} left</div><div><b>${fmt(s.best)}</b>best shot</div></div>
        <p class="say">${end ? '<b>Every constellation is awake.</b> The night is yours. Thank you for playing.' : late ? `<b>Next, ${late.name.replace(/^The/, 'the')}.</b> Win a board there and ${COMPANIONS[late.by].name} ${COMPANIONS[late.by].kind} will travel anywhere with you.` : best && score > best ? 'A new best for this sky.' : m < 3 ? `Keep ${m === 1 ? 'three' : 'six'} wishes for ${m === 1 ? 'a second' : 'the third'} moon.` : 'Three moons. It could not have gone better.'}</p>
        <button class="go" data-a="${n ? 'next' : 'atlas'}">${n ? 'Next constellation' : L.daily ? 'Done for tonight' : 'Star atlas'}</button><div class="acts"><button data-a="again">Play again</button>${n ? '<button data-a="atlas">Star atlas</button>' : '<button data-a="home">Title</button>'}</div>`, true); $('#pops').innerHTML = ''; game.panelTop = innerHeight - 14 - $('#sheet .panel').offsetHeight;
    },
    lose() { const s = game.sim; sheet(`<h2>Out of wishes</h2><p>${s.left === 1 ? 'One star is' : s.left + ' stars are'} still asleep. ${s.left <= 3 ? 'So close.' : 'Try the mint charms early, and watch the moon.'}</p><button class="go" data-a="again">Try again</button><div class="acts"><button data-a="atlas">Star atlas</button><button data-a="home">Title</button></div>`); },
  };

  const HINT = {
    aim: () => save.set.fire === 'button' ? 'Drag to aim, then press Shoot.' : coarse ? 'Drag to aim. Lift your finger to shoot.' : 'Point to aim, click to shoot.',
    goal: () => 'Wake every gold star before your wishes run out.', hurry: () => 'Hold anywhere while a star falls to hurry it along.', charm: () => `The mint diamonds call ${COMPANIONS[by].name} to help.`, moon: () => 'Landing in the moon gives your wish back.',
    slide: () => 'Whole rows slide here. Lead your shot.', streams: () => 'Currents sweep a falling star along.', arms: () => 'The brass hands never wake, but they hit hard.', shell: () => 'Crusted stars need two strikes.',
    buds: () => 'A star falls straight past a shut flower. Wait for it to open.', drums: () => 'Drums throw a star back hard.', ice: () => 'Strike an icicle to drop it on the stars below.', float: () => 'Things fall slowly here, so a shot flies farther.',
    wells: () => 'Fall into one well and you leave by the other.', planets: () => 'Planets pull falling stars toward them.',
  };
  function hint(k) { if (save.seen[k]) return; save.seen[k] = 1; keep(); toast(HINT[k](), 4200); }
  let tt; function toast(t, ms = 2400) { const e = $('#toast'); clearTimeout(tt); if (!t) { e.classList.remove('on'); return; } e.textContent = t; e.classList.add('on'); tt = setTimeout(() => e.classList.remove('on'), ms); }

  /* ---------- screens ---------- */
  const show = id => { for (const s of ['#title', '#atlas']) $(s).hidden = s !== id; const p = id === null; $('#hud').hidden = $('#comp').hidden = !p; if (!p) { $('#bFire').hidden = true; $('#shot').classList.remove('on'); $('#card').className = ''; } };
  let back = null;
  function sheet(html, low, onclose) { toast(''); const v = $('#sheet'); v.querySelector('.panel').innerHTML = html; v.className = 'veil' + (low ? ' low' : ''); v.hidden = false; back = onclose || null; ui.veil = !low; const g = v.querySelector('.go'); g && g.focus({ preventScroll: true, focusVisible: false }); }
  function close() { $('#sheet').hidden = true; ui.veil = false; const b = back; back = null; b && b(); }
  function home() { L = null; close(); game.paused = false; game.attract(); Sound.hush(false); Sound.calm(); show('#title'); titleText(); }
  function titleText() {
    const n = next(), any = Object.keys(save.done).length; $('#bGo').innerHTML = any && n >= 0 ? `Continue<small>${LEVELS[n].name}</small>` : 'Play'; const d = save.daily[today()];
    $('#bDaily span').textContent = d ? 'Best ' + fmt(d.score) : new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric' }); $('#bAtlas span').textContent = `${any} of ${LEVELS.length} awake`;
  }
  function start(level, who) {
    L = level; by = who || L.by || SKIES[L.sky].by; back = null; close(); game.paused = false; show(null); Sound.hush(false); $('#score').textContent = '0'; $('#wishes b').textContent = L.w; $('#pips').innerHTML = ''; $('#glow').textContent = '×1'; $('#pops').innerHTML = ''; $('#shot').classList.remove('on');
    game.play(L, by); const f = $('#comp .face'); f.innerHTML = ''; f.append(face(by)); $('#bFire').hidden = save.set.fire !== 'button'; $('#bFire').disabled = true;
    const c = $('#card'); c.className = ''; c.innerHTML = `<h2>${L.name}</h2><p>${L.daily ? 'Tonight’s sky, the same for everyone' : `${L.w} wishes, ${game.sim.targets} sleeping stars`}</p>`; void c.offsetWidth; c.className = 'on';
  }
  const BG = ['linear-gradient(#3a1d56,#a8476c 78%,#e98263)', 'linear-gradient(#0c1a38,#125062 62%,#1f8577)', 'linear-gradient(#1f1147,#5b338f 66%,#b8679f)', 'linear-gradient(#10304f,#5a6286 58%,#dd8b7c)', 'linear-gradient(#0f3a4d,#8d5a55 62%,#d98a5c)', 'linear-gradient(#1d7f95,#13476f 55%,#0d2450)', 'linear-gradient(#14222f,#4b4a47 58%,#b98545)', 'linear-gradient(#1d0a1f,#6d1a2c 62%,#c9512c)', 'linear-gradient(#1c2a4c,#7b4a78 58%,#d67f88)', 'linear-gradient(#0d0c30,#4a1f63 60%,#a83a6c)', 'linear-gradient(#12244f,#36609a 58%,#7fa9c9)', 'linear-gradient(#070816,#23264a 58%,#6f7590)'];
  function atlas() {
    L = null; close(); game.paused = false; if (game.sim || !game.show) { game.attract(); Sound.calm(); } show('#atlas'); const n = next(), tot = Object.values(save.done).reduce((a, b) => a + b.moons, 0); $('#tally').innerHTML = `${tot} of ${LEVELS.length * 3} <span class="moons"><i class="on"></i></span>`;
    const box = $('#skies'); box.innerHTML = SKIES.map((s, k) => `<div class="sky" id="sky-${s.id}" style="background:${BG[k]}"><div><div class="face" data-f="${s.by}"></div><div><h3>${s.name}</h3><p>${`${COMPANIONS[s.by].name} ${COMPANIONS[s.by].kind} travels with you here. ${COMPANIONS[s.by].does}`}</p><p>${s.blurb}</p></div></div><div class="row">${LEVELS.filter(l => l.sky === k).map(l => { const d = save.done[l.i]; return `<button class="pl ${d ? 'done' : l.i === n ? 'next' : ''}" data-l="${l.i}" ${open(l.i) ? '' : 'disabled'}><span class="im"></span><b>${l.name}</b>${d ? moons(d.moons) : ''}</button>`; }).join('')}</div></div>`).join('');
    const nav = $('#jump'); nav.innerHTML = SKIES.map((s, k) => { const d = LEVELS.filter(l => l.sky === k && save.done[l.i]).length; return `<button data-j="${s.id}"><span class="face" data-f="${s.by}"></span>${s.name.replace(/^The /, '')}<small>${d}/5</small></button>`; }).join(''); nav.querySelectorAll('[data-f]').forEach(e => e.append(face(e.dataset.f))); nav.querySelectorAll('button').forEach(b => b.onclick = () => { Sound.ui(); $('#sky-' + b.dataset.j).scrollIntoView({ behavior: save.set.calm ? 'auto' : 'smooth' }); });
    box.querySelectorAll('[data-f]').forEach(e => e.append(face(e.dataset.f))); box.querySelectorAll('[data-l]').forEach(e => { const l = LEVELS[e.dataset.l]; e.firstChild.append(save.done[l.i] ? paintFigure(l.fig, l.sky, 240, .02) : sketchFigure(l.fig, 240)); });
    const t = box.querySelector('.next'); $('#atlas').scrollTop = 0; t && n > 4 && t.scrollIntoView({ block: 'center' });
  }
  function board(i) {
    const l = LEVELS[i], d = save.done[i]; by = SKIES[l.sky].by; const draw = () => {
      sheet(`<div class="pic"></div><h2>${l.name}</h2><p>${d ? `Best ${fmt(d.score)}` : `${l.w} wishes to wake it`}</p>${d ? moons(d.moons) : ''}<div class="pick">${Object.keys(COMPANIONS).map(k => `<button data-w="${k}" aria-pressed="${k === by}" ${known(k) || k === SKIES[l.sky].by ? '' : 'disabled'}><span class="face" style="display:grid"></span>${COMPANIONS[k].name}</button>`).join('')}</div><p class="say"><b>${COMPANIONS[by].name}: ${COMPANIONS[by].power}.</b> ${COMPANIONS[by].does}</p><button class="go" data-a="play">Play</button><div class="acts"><button data-a="close">Not now</button></div>`);
      const p = $('.pic'); p.append(d ? paintFigure(l.fig, l.sky, 256, .02) : sketchFigure(l.fig, 256)); document.querySelectorAll('.pick button').forEach(b => { b.firstChild.append(face(b.dataset.w)); b.onclick = () => { Sound.ui(); by = b.dataset.w; draw(); }; });
    }; draw(); acts.play = () => start(l, by);
  }
  function pause() { if (!game.sim || !['aim', 'fly', 'hold', 'clear', 'intro'].includes(game.state) || game.paused) return; game.paused = true; settings(true); }
  function settings(inGame) {
    const s = save.set, seg = (id, k, a) => `<label>${id}<span class="seg">${a.map(([v, t]) => `<button data-s="${k}" data-v="${v}" aria-pressed="${String(s[k]) === String(v)}">${t}</button>`).join('')}</span></label>`;
    sheet(`<h2>${inGame ? 'Paused' : 'Settings'}</h2><div class="set"><label for="rMusic">Music<input id="rMusic" type="range" min="0" max="1" step=".05" value="${s.music}"></label><label for="rSfx">Sounds<input id="rSfx" type="range" min="0" max="1" step=".05" value="${s.sfx}"></label>${seg('Shooting', 'fire', [['release', 'Let go'], ['button', 'Press button']])}${seg('Motion', 'calm', [[false, 'Full'], [true, 'Calm']])}</div><button class="go" data-a="close">${inGame ? 'Resume' : 'Done'}</button>${inGame ? '<div class="acts"><button data-a="again">Restart</button><button data-a="atlas">Atlas</button><button data-a="home">Title</button></div>' : '<p class="say">On a keyboard: arrows aim, Space shoots, Esc pauses.</p>'}`, false, () => { game.paused = false; });
    const r = (id, k) => { const e = $(id), f = () => { e.style.setProperty('--v', e.value * 100 + '%'); s[k] = +e.value; Sound.volumes(s); keep(); }; e.oninput = f; f(); e.onchange = () => Sound.ui(); }; r('#rMusic', 'music'); r('#rSfx', 'sfx');
    document.querySelectorAll('[data-s]').forEach(b => b.onclick = e => { e.preventDefault(); const k = b.dataset.s; s[k] = k === 'calm' ? b.dataset.v === 'true' : b.dataset.v; game.calm = s.calm; keep(); Sound.ui(); document.querySelectorAll(`[data-s=${k}]`).forEach(o => o.setAttribute('aria-pressed', o === b)); if (inGame) $('#bFire').hidden = s.fire !== 'button'; });
  }
  const acts = { close, home, atlas, again: () => start(L, by), next: () => start(LEVELS[L.i + 1]) };

  /* ---------- input ---------- */
  function bind() {
    const cv = $('#cv'), at = e => game.toBoard(e.clientX, e.clientY), live = () => game.sim && !game.paused && ['aim', 'hold'].includes(game.state);
    let id = null;
    cv.addEventListener('pointerdown', e => { Sound.init(); if (!game.sim || id !== null) return; e.preventDefault(); if (game.state === 'wake') { game.skip(); return; } const [x, y] = at(e); if (game.state === 'fly') { if (!game.tap(x, y)) { game.hurry = true; id = e.pointerId; drag = false; } return; } id = e.pointerId; drag = live(); moved = 0; downAt = performance.now(); try { cv.setPointerCapture(id); } catch (_) { } if (live()) game.aimAt(x, y); });
    cv.addEventListener('pointermove', e => { if (id !== null && e.pointerId !== id) return; if (e.pointerType !== 'mouse' && id === null) return; if (live() || game.state === 'intro' && game.sim) { const [x, y] = at(e); game.aimAt(x, y); if (id !== null) { drag = live(); moved += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) + .5; } } });
    const up = e => {
      if (e.pointerId !== id) return; id = null; game.hurry = false; if (!drag || !live() || e.type === 'pointercancel') return; drag = false; if (save.set.fire === 'button') return; const [, y] = at(e);
      if (game.state === 'aim' && y < 3 && e.pointerType !== 'mouse') { toast('Shot cancelled.', 1200); return; }
      // a stray touch only points; a hold or a drag shoots
      if (e.pointerType !== 'mouse' && performance.now() - downAt < 110 && moved < 6) { toast('Hold or drag to aim, then let go.', 1800); return; } game.shoot();
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('wheel', e => { if (live()) game.nudge(Math.sign(e.deltaY) * .008); }, { passive: true });
    document.addEventListener('gesturestart', e => e.preventDefault());
    const held = {}; addEventListener('keydown', e => {
      Sound.init(); const sh = !$('#sheet').hidden; if (e.key === 'Escape' || e.key === 'p') { if (sh) { const c = $('#sheet [data-a=close]'); c && c.click(); } else if (!$('#atlas').hidden) home(); else pause(); return; }
      if (sh || !game.sim) return; if (e.key === ' ' || e.key === 'Enter') { if (e.target.tagName === 'BUTTON' && e.target.id !== 'bFire') e.target.blur(); e.preventDefault(); if (e.repeat) return; if (game.state === 'wake') game.skip(); else if (game.state === 'fly') { const b = game.sim.balls[0]; b && game.tap(b.x + (held.ArrowLeft ? -20 : held.ArrowRight ? 20 : 0), b.y - 20); } else game.shoot(); }
      if (e.key.startsWith('Arrow')) { held[e.key] = 1; e.preventDefault(); }
    }); addEventListener('keyup', e => delete held[e.key]);
    setInterval(() => { if (!live()) return; const f = held.ArrowUp || held.ArrowDown ? .25 : 1; if (held.ArrowLeft) game.nudge(-.012 * f); if (held.ArrowRight) game.nudge(.012 * f); }, 16);
    document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; Sound.init(); if (b.dataset.a) { (b.dataset.a === 'close' ? Sound.back : Sound.ui)(); acts[b.dataset.a](); } else if (b.dataset.l) { Sound.ui(); board(+b.dataset.l); } });
    $('#bGo').onclick = () => { Sound.ui(); const n = next(); n < 0 ? atlas() : start(LEVELS[n]); }; $('#bDaily').onclick = () => { Sound.ui(); start(dailyLevel()); }; $('#bAtlas').onclick = () => { Sound.ui(); atlas(); }; $('#bSet').onclick = () => { Sound.ui(); settings(false); }; $('#bPause').onclick = () => { Sound.ui(); pause(); }; $('[data-back]').onclick = () => { Sound.back(); home(); }; $('#bFire').onclick = () => game.shoot();
    document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); Sound.pause(); } else Sound.resume(); });
  }

  // safe-area values have to be measured: custom properties keep env() unresolved
  const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)'; document.body.append(probe);
  const safe = () => { const c = getComputedStyle(probe), r = document.documentElement.style; r.setProperty('--st', c.paddingTop); r.setProperty('--sb', c.paddingBottom); }; safe(); addEventListener('resize', safe);

  try {
    game = new Game($('#cv'), ui); game.calm = save.set.calm; Sound.volumes(save.set); bind(); titleText(); const loop = t => { requestAnimationFrame(loop); game.frame(t); }; requestAnimationFrame(loop);
    window.wishfall = { game, start, save, ui, atlas, board, home, settings, pause, LEVELS };
  } catch (e) { console.error(e); $('#fail').classList.add('on'); }
}
