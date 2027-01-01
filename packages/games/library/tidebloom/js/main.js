// The game around the reef: time, input, the lists, and what the player is told.
import * as C from './core.js';
import * as A from './audio.js';
const { CORALS, FISH, VISITORS, GUIDE, WATERS, GIFTS, FINDS, fmt, span } = C;

const $ = (id) => document.getElementById(id), body = document.body;
const IC = { stir: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12c0-1.6 2.6-1.8 3.2.2.8 2.9-2.4 5-5.2 4.2C6 15.200 5.200 10.500 8 7.800c3.400-3.200 9.300-1.800 11.300 2.500"/><path d="M4 18.500c1 1 2 1.700 3.300 2.200M20.500 15.500c-.6 1.700-1.600 3-3 4"/></svg>', x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke-width="3.4"/></svg>' };
const PEARL = '<i class="pearl"></i>', ALL = Object.fromEntries([...CORALS, ...FISH, ...VISITORS].map((x) => [x.id, x]));
const load = () => { let d = null; try { d = JSON.parse(localStorage.getItem(C.KEY)); } catch {} return C.tidy(d); };

let S = load(), scene = null, pics = {}, mode = 'title', tab = 'reef', sheetName = '', back = C.advance(S), unsaved = 0, savedAt = 0;
let nextGuest = 0, crabAt = 0, sipAt = 0, chosen = 0, lastStir = 0;

// ---------- saving ----------
// Only what the player does is written. Watching changes nothing that the clock cannot work out,
// so an open page that is only being watched never argues with the browser being played in.
function save() {
  if (mode !== 'spawning') C.advance(S);
  unsaved = 0; savedAt = Date.now();
  try { localStorage.setItem(C.KEY, JSON.stringify(S)); } catch {}
}
const later = () => { unsaved ||= Date.now(); };
// Another browser got further. sync.js has already put its save in place of ours.
addEventListener('sync:newer', (e) => {
  e.preventDefault();
  if (mode === 'spawning') return void (stale = true);
  adopt();
});
let stale = false;
function adopt() {
  const away = document.hidden; stale = false; unsaved = 0; S = load(); C.advance(S); closeSheet(); dress(true); if (!away && mode === 'reef') toast('Caught up with your other screen');
}

// ---------- words on screen ----------
let toastT; const toast = (t, ms = 2800) => { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms); };
const news = []; let newsT = 0;
function tell(html, ms = 4600) { news.push([html, ms]); if (!newsT) nextNews(); }
function nextNews() { const n = news.shift(), e = $('card'); if (!n) { newsT = 0; return; } e.innerHTML = `<div class="news">${n[0]}</div>`; requestAnimationFrame(() => e.classList.add('on')); newsT = setTimeout(() => { e.classList.remove('on'); newsT = setTimeout(nextNews, 450); }, news.length ? Math.min(n[1], 3000) : n[1]); }
const img = (id, cls = '') => `<img class="${cls}" src="${pics[id] || ''}" alt="" draggable="false">`;
function pop(x, y, text, hot) { const b = document.createElement('b'); b.textContent = text; if (hot) b.className = 'hot'; b.style.left = x + 'px'; b.style.top = y - 12 + 'px'; $('pops').append(b); setTimeout(() => b.remove(), 1000); while ($('pops').childElementCount > 14) $('pops').firstChild.remove(); }
const buzz = (p) => { if (S.opts.haptics) try { navigator.vibrate?.(p); } catch {} };
const pct = (x) => Math.round(x * 100) + '%';

let hintNow = '';
function hint() {
  let h = '';
  if (mode === 'reef' && !sheetName && S.spawns === 0) {
    if (S.n[0] === 0) h = S.have < C.costOf(S, 0) ? 'Tap the water to stir up plankton' : 'Plant your first anemone';
    else if (S.n[0] < 3 && S.stirs < 40 && S.all < 60) h = 'Keep stirring, and plant a few more';
    else if (!S.seen.leave && S.n[1] > 0) { h = 'It all keeps growing while you’re away'; setTimeout(() => { if (!S.seen.leave) { S.seen.leave = 1; later(); } }, 6000); }
  }
  if (h !== hintNow) { hintNow = h; if (h) $('hint').textContent = h; $('hint').classList.toggle('on', !!h); }
}

// ---------- sheets ----------
let focusWas = null;
function sheet(name, html) {
  if (!sheetName) focusWas = document.activeElement;
  sheetName = name; const s = $('sheet'); s.innerHTML = `<button class="x" data-do="close" aria-label="Close">${IC.x}</button>${html}`; s.setAttribute('aria-label', s.querySelector('h2')?.textContent || name); $('veil').hidden = false; s.scrollTop = 0; s.querySelector('.x').focus({ preventScroll: true });
}
function closeSheet() { if (!sheetName) return; sheetName = ''; $('veil').hidden = true; focusWas?.focus?.({ preventScroll: true }); }
const facts = (rows) => `<dl class="tally">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;

function openCoral(i) {
  const c = CORALS[i], n = S.n[i], next = C.nextMark(n), e = C.each(S, i), kin = FISH.filter((f) => f.c === i);
  sheet('coral', `${img(c.id, 'hero')}<h2>${c.name}</h2><p>${c.note}</p>${facts([
    ['Planted', n.toLocaleString('en-US')], ['Each gathers', `${fmt(e)} a second`], ['Together', `${fmt(e * n)} a second`], ['Share of the reef', C.rateOf(S) ? pct((e * n) / C.rateOf(S)) : '0%'], ...(next ? [['Doubles again at', next]] : []),
    ...kin.map((f) => [S.guide[f.id] ? f.name : 'A fish you haven’t met', n >= f.at ? 'Here now' : `Comes at ${f.at}`]),
  ])}`);
}
function openGuide(id) {
  const x = ALL[id], known = S.guide[id], c = x.c !== undefined ? CORALS[x.c] : null;
  const how = c ? `Something swims in once a reef has ${x.at} ${c.many}.` : VISITORS.includes(x) ? 'Passes by now and then. Tap it before it leaves.' : 'Not planted yet.';
  sheet('guide', `${img(id, known ? 'hero' : 'hero no')}<h2>${known ? x.name : 'Not met yet'}</h2><p>${known ? x.note : how}</p>${known && c ? `<p>Lives with ${c.many}. Comes when there are ${x.at}.</p>` : ''}`);
}
function openMoon() {
  const p = C.pending(S), open = C.watersOpen(S, S.spawns + 1), can = p >= 1; if (!open.includes(chosen)) chosen = open[open.length - 1];
  const next = WATERS.find((w) => w.at > S.spawns + 1), need = C.pearlAt(S) - S.all;
  const phase = C.moon(S);
  sheet('moon', `<h2>${phase >= 1 ? 'The moon is full' : can ? 'The moon is filling' : 'A dark moon'}</h2>
    <p>On a full moon, every coral on a reef lets go of its eggs in the same hour. The current carries them somewhere new, and they start again there.</p>
    <div class="haul">${PEARL}<div data-live="pearls">${p}</div><span>${p === 1 ? 'pearl' : 'pearls'} to be had now</span></div>
    <p data-live="next">${fmt(need)} more plankton for the next pearl.</p>
    <p><b>You leave behind</b> this reef, its findings and your plankton. <b>You keep</b> your guide, gifts and pearls. Each pearl you have ever found adds 5% to everything, even after you spend it.</p>
    <p class="sec" id="wl">Where to next?</p>
    <div class="waters" role="radiogroup" aria-labelledby="wl">${open.map((i) => { const w = WATERS[i], l = scene.LOOK[w.id]; return `<button role="radio" aria-checked="${i === chosen}" data-water-pick="${i}"><i style="background:linear-gradient(${l.top},${l.mid} 55%,${l.deep})"></i><div><strong>${w.name}</strong><span>${w.twist}</span></div></button>`; }).join('')}</div>
    ${next ? `<p>${next.name} opens after ${next.at} spawnings.</p>` : ''}
    <button class="big" data-do="spawn" aria-disabled="${!can}">${can ? `Spawn for ${p} ${p === 1 ? 'pearl' : 'pearls'}` : 'Not enough for a pearl yet'}</button>
    ${can && phase < 1 ? '<p>You can wait. The moon is full when the pearls would make a real difference.</p>' : ''}`);
}
function openSettings() {
  const sw = (k, t) => `<button class="sw" role="switch" aria-checked="${S.opts[k]}" data-opt="${k}">${t}<i></i></button>`;
  sheet('settings', `<h2>Settings</h2><div style="margin-top:14px">${sw('sound', 'Sounds')}${sw('music', 'Music')}${'vibrate' in navigator ? sw('haptics', 'Vibration') : ''}</div>
    ${facts([['Reefs grown', S.spawns + 1], ['Plankton gathered, ever', fmt(S.all)], ['Pearls found', S.ever], ['Species in the guide', `${C.guideCount(S)} of ${GUIDE.length}`], ['Water stirred', `${S.stirs.toLocaleString('en-US')} times`]])}
    <button class="plain" data-do="wipe">Start over from nothing</button>`);
}
function openAway(b) {
  sheet('away', `<h2>While you were away</h2><div class="haul"><div>${fmt(b.got)}</div><span>plankton</span></div><p>${awayLine(b)}</p><button class="big" data-do="close">Back to the reef</button>`);
}
const awayLine = (b) => (b.full ? `The reef gathered for ${span(b.secs)}, then went slack. A pearl gift can make that longer.` : `gathered in ${span(b.secs)}`);

// ---------- the lists ----------
const LOTS = [[1, '1'], [10, '10'], ['mark', 'To ×2'], ['max', 'Max']];
let rows = {}, drawn = '';
function tabs() {
  const f = C.openFinds(S).filter((x) => x.cost <= S.have).length, g = GIFTS.filter((x) => S.pearls >= (x.cost[C.lvl(S, x.id)] ?? Infinity)).length;
  const T = [['reef', 'Reef', 0], ['finds', 'Findings', f], ...(S.spawns || S.pearls ? [['gifts', 'Gifts', g]] : []), ['guide', 'Guide', 0]];
  const sig = tab + JSON.stringify(T); if (sig === drawn) return; drawn = sig;
  $('tabs').innerHTML = T.map(([id, name, n]) => `<button role="tab" data-tab="${id}" aria-selected="${id === tab}">${name}${n ? `<em aria-label="${n} within reach">${n}</em>` : ''}</button>`).join('');
}
function list() {
  const L = $('list'); rows = {}; $('lots').hidden = tab !== 'reef'; L.scrollTop = 0; tabs();
  if (tab === 'reef') { $('lots').innerHTML = LOTS.map(([v, t]) => `<button role="radio" aria-checked="${S.opts.many === v}" data-lot="${v}">${t}</button>`).join(''); L.innerHTML = ''; }
  else if (tab === 'finds') finds(); else if (tab === 'gifts') gifts();
  else {
    const n = C.guideCount(S), part = (name, xs) => `<p class="sec">${name}</p><div class="grid">${xs.map((x) => `<button data-guide="${x.id}" class="${S.guide[x.id] ? '' : 'no'}" aria-label="${S.guide[x.id] ? x.name : 'Not met yet'}">${img(x.id)}</button>`).join('')}</div>`;
    L.innerHTML = `<div class="lead"><h3>${n} of ${GUIDE.length} species met</h3>Each one adds ${pct(C.kinPct(S))} to everything, on this reef and every reef after it.</div>${part('Corals and their kin', CORALS)}${part('Fish', FISH)}${part('Passing through', VISITORS)}`;
  }
  refresh();
}
let findSig = '';
function finds() {
  const F = C.openFinds(S); findSig = F.map((f) => f.id).join();
  $('list').innerHTML = F.length ? F.map((f) => `<div class="row" data-row="${f.id}"><div class="who"><div class="pic">${f.c === undefined ? IC.stir : img(CORALS[f.c].id)}</div><div class="what"><strong>${f.name}</strong><span>${f.note}</span><span><b>${f.x ? `${CORALS[f.c].name} ×${f.x}` : f.pct ? `${CORALS[f.c].name} +${pct(f.pct)} for each ${CORALS[f.by].name.toLowerCase()}` : 'Stirring'}</b></span></div></div><button class="buy" data-find="${f.id}">${fmt(f.cost)}</button></div>`).join('')
    : `<div class="lead"><h3>${S.finds.length ? 'All caught up' : 'Nothing found yet'}</h3>${S.finds.length ? 'More turn up as each kind of coral spreads.' : 'Reefs work out clever things as they grow. The first turn up at five anemones.'}</div>`;
}
let giftSig = '';
function gifts() {
  giftSig = S.pearls + JSON.stringify(S.gifts) + S.crab;
  $('list').innerHTML = `<div class="lead"><h3>${PEARL}${S.pearls} to spend</h3>Your ${S.ever} ${S.ever === 1 ? 'pearl adds' : 'pearls add'} <b>${pct(S.ever * C.PEARL)}</b> to everything, spent or not. Gifts last for good.</div>` + GIFTS.map((g) => {
    const l = C.lvl(S, g.id), cost = g.cost[l], end = cost === undefined;
    return `<div class="gift"><div class="what"><strong>${g.name}</strong><span>${g.note[end ? l - 1 : l]}</span>${g.cost.length > 1 ? `<div class="pips" aria-label="${l} of ${g.cost.length}">${g.cost.map((_, k) => `<i class="${k < l ? 'on' : ''}"></i>`).join('')}</div>` : ''}</div>${end ? (g.id === 'crab' ? `<button class="sw" role="switch" aria-checked="${S.crab}" data-do="crab" aria-label="Gardener crab" style="justify-content:center"><i></i></button>` : '<div class="done">Yours</div>') : `<button class="buy" data-gift="${g.id}" aria-disabled="${S.pearls < cost}">${PEARL}${cost}</button>`}</div>`;
  }).join('');
}
const put = (el, k, v) => { if (el[k] !== v) el[k] = v; };
function refresh() {
  if (mode !== 'reef') return;
  tabs(); hint();
  if (tab === 'reef') {
    CORALS.forEach((c, i) => {
      if (!C.inSight(S, i)) return;
      let r = rows[i];
      if (!r) {
        const d = document.createElement('div'); d.className = 'row'; d.innerHTML = `<button class="who" data-coral="${i}"><div class="pic">${img(c.id)}<b></b></div><div class="what"><strong>${c.name}</strong><span></span><span class="bar"><i></i></span></div></button><button class="buy" data-plant="${i}"><span></span><small></small></button>`;
        $('list').append(d); const q = (s) => d.querySelector(s);
        r = rows[i] = { d, n: q('.pic b'), say: q('.what span'), bar: q('.bar'), fill: q('.bar i'), buy: q('.buy'), cost: q('.buy span'), k: q('.buy small') };
      }
      const n = S.n[i], k = C.lot(S, i), cost = C.costOf(S, i, k), can = cost <= S.have, next = C.nextMark(n), from = [0, ...C.MARKS].filter((m) => m <= n).pop();
      r.d.classList.toggle('new', !S.guide[c.id]); put(r.n, 'hidden', !n); put(r.n, 'textContent', String(n));
      put(r.say, 'textContent', n ? `${fmt(C.each(S, i) * n)}/s` + (next ? `, doubles at ${next}` : '') : `${fmt(C.each(S, i))}/s each`);
      put(r.bar, 'hidden', !n || !next); if (next) r.fill.style.transform = `scaleX(${(n - from) / (next - from)})`;
      put(r.cost, 'textContent', fmt(cost)); put(r.k, 'textContent', `Plant ${k}`); if (r.can !== can) { r.can = can; r.buy.setAttribute('aria-disabled', !can); }
      r.buy.classList.toggle('nudge', i === 0 && n === 0 && can && S.spawns === 0);
    });
  } else if (tab === 'finds') { if (findSig !== C.openFinds(S).map((f) => f.id).join()) finds(); document.querySelectorAll('[data-find]').forEach((b) => b.setAttribute('aria-disabled', FINDS.find((f) => f.id === b.dataset.find).cost > S.have)); }
  else if (tab === 'gifts' && giftSig !== S.pearls + JSON.stringify(S.gifts) + S.crab) gifts();
  if (sheetName === 'moon') { const a = document.querySelector('[data-live=pearls]'), p = C.pending(S); if (a && a.textContent !== String(p)) openMoon(); else document.querySelector('[data-live=next]').textContent = `${fmt(C.pearlAt(S) - S.all)} more plankton for the next pearl.`; }
  // the moon
  const m = C.moon(S), p = C.pending(S), b = $('bMoon'), q = (x) => Math.round(x * 100) / 100, w = q(19 * Math.abs(1 - 2 * m));
  put(b, 'hidden', S.spawns === 0 && S.all < 5e4);
  b.querySelector('.lit').setAttribute('d', m < 0.02 ? '' : `M24 5A19 19 0 0 1 24 43A${w} 19 0 0 ${m > 0.5 ? 1 : 0} 24 5Z`); b.classList.toggle('can', p >= 1); b.classList.toggle('full', m >= 1);
  put(b.querySelector('span'), 'innerHTML', p ? PEARL + fmt(p) : ''); b.setAttribute('aria-label', `Full moon spawning, ${p} pearls`);
}
function purse(now) {
  const x = C.bloom(S, now); put($('have'), 'textContent', fmt(Math.floor(S.have))); put($('rate'), 'textContent', `${fmt(C.rateOf(S) * x)} a second`);
  const b = $('buff'); put(b, 'hidden', x === 1); if (x > 1) { const left = (S.buff.until - now) / 1000; put(b.firstChild, 'textContent', `Bloom ×${+x.toFixed(1)}, ${Math.ceil(left)}s`); b.lastChild.style.transform = `scaleX(${left / S.buff.secs})`; }
}

// ---------- doing things ----------
function celebrate(r, quiet) { // quiet: the crab did it
  if (!r) return;
  scene.set(S.n, C.fishIn(S)); scene.cheer(r.i, r.doubled > 0); const row = rows[r.i]?.d; if (row) { row.classList.remove('bump'); void row.offsetWidth; row.classList.add('bump'); }
  if (!quiet) { A.plant(r.i, r.k); buzz(r.doubled ? [12, 40, 18] : 8); } A.lively(S.n.filter(Boolean).length / 10);
  if (r.doubled) { A.twice(); if (!r.fish.length) toast(`${CORALS[r.i].name} ${r.doubled > 1 ? 'doubled again and again' : 'doubled'}`); }
  if (r.first) tell(`${img(CORALS[r.i].id)}<div><h3>${CORALS[r.i].name}</h3><p>First in your guide. <b>+${pct(C.kinPct(S))} to everything</b></p></div>`);
  for (const f of r.fish) { A.fish(); tell(`${img(f.id)}<div><h3>${f.name}</h3><p>${f.isNew ? `Moved in with the ${CORALS[f.c].many}. <b>+${pct(C.kinPct(S))} to everything</b>` : `Back again, now there are ${f.at} ${CORALS[f.c].many}`}</p></div>`); }
}
function plant(i) {
  C.advance(S); const r = C.plant(S, i, C.lot(S, i));
  if (!r) { A.nope(); const c = C.costOf(S, i, C.lot(S, i)), rate = C.rateOf(S); toast(rate > 0 ? `Enough in about ${span((c - S.have) / rate)}` : 'Stir the water for more plankton', 1800); return; }
  celebrate(r); save(); refresh();
}
function takeFind(id) {
  C.advance(S); const f = FINDS.find((x) => x.id === id);
  if (!C.take(S, id)) { A.nope(); toast(`Enough in about ${span((f.cost - S.have) / Math.max(C.rateOf(S), 0.01))}`, 1800); return; }
  A.find(); buzz(14); if (f.c !== undefined) scene.cheer(f.c, true); toast(f.x ? `${CORALS[f.c].name} now gathers ×${f.x}` : f.pct ? `${CORALS[f.c].name} and ${CORALS[f.by].name.toLowerCase()} now help each other` : 'Stirring brings more'); save(); refresh();
}
function takeGift(id) {
  if (!C.give(S, id)) { A.nope(); toast('Not enough pearls'); return; }
  A.gift(); buzz([10, 30, 20]); scene.set(S.n, C.fishIn(S)); scene.rain(70); scene.crab(C.lvl(S, 'crab') > 0 && S.crab); save(); refresh();
}
function stir(x, y) {
  const now = Date.now(); C.advance(S, now); const hot = C.bloom(S, now) > 1, v = C.stirValue(S) * C.bloom(S, now);
  C.earn(S, v); S.stirs++; lastStir = now; later(); scene.stir(x, y, hot); A.stir(); pop(x, y, '+' + fmt(v), hot);
}
function callGuest() {
  const fresh = VISITORS.filter((v) => !S.guide[v.id]), v = fresh.length && Math.random() < 0.6 ? fresh[0] : VISITORS[(Math.random() * 4) | 0];
  scene.sendGuest(v.id); A.guest(); $('guest').lastChild.textContent = v.name; $('guest').setAttribute('aria-label', `${v.name} passing by`);
}
const guestIn = (first) => { nextGuest = performance.now() + 1000 * C.visitEvery(S) * (first ? 0.5 : 0.75 + Math.random() * 0.5); };
function meetGuest() {
  const g = scene.guest; if (!g) return;
  const now = Date.now(); C.advance(S, now); const r = C.greet(S, g.id, now), v = ALL[g.id]; scene.meet(); $('guest').hidden = true; A.gift(); buzz([15, 40, 25]); if (r.kind === 'gift') scene.rain(110);
  tell(`${img(g.id)}<div><h3>${v.name}</h3><p>${r.kind === 'gift' ? `Stirred up <b>${fmt(r.got)} plankton</b> on the way through` : `Brought a bloom. <b>Everything ×${+r.x.toFixed(1)} for ${r.secs} seconds</b>`}${r.isNew ? '. New in your guide' : ''}</p></div>`, 5200); guestIn(); save(); refresh();
}

// ---------- the full moon ----------
function spawn() {
  if (C.pending(S) < 1) { A.nope(); return; }
  closeSheet(); C.advance(S); const got = C.spawn(S, chosen); if (!got) return;
  // Saved at once, so closing the page part-way through loses nothing.
  save(); mode = 'spawning'; body.classList.add('still'); $('panel').classList.add('away'); $('guest').hidden = true; $('hint').classList.remove('on'); hintNow = ''; layout(); A.spawn(); buzz([30, 200, 30, 200, 60]);
  scene.spawn(() => $('dusk').classList.add('on'), () => { dress(true, true); setTimeout(() => $('dusk').classList.remove('on'), 250); A.arrive(); }, () => {
    mode = 'reef'; body.classList.remove('still'); $('panel').classList.remove('away'); tab = 'gifts'; layout(); list(); guestIn();
    if (stale) return adopt();
    tell(`<div style="padding:4px 0 4px 10px"><h3>${WATERS[S.water].name}</h3><p>Reef number ${S.spawns + 1}. You brought <b>${got} ${got === 1 ? 'pearl' : 'pearls'}</b>, worth +${pct(got * C.PEARL)} to everything</p></div>`, 6000);
  });
}

// ---------- layout and the clock ----------
const wide = () => innerWidth / innerHeight > 1.05;
function layout(snap) {
  const p = $('panel'), up = mode === 'reef' && !p.classList.contains('down'), title = mode === 'title';
  const h = wide() ? 0 : Math.round(Math.min(innerHeight * 0.47, 440)); document.documentElement.style.setProperty('--panelH', h + 'px');
  const side = wide() ? (up ? p.offsetWidth : 0) : 0, base = wide() ? 0 : up ? h : mode === 'reef' ? 74 : 0; document.documentElement.style.setProperty('--base', base + 'px');
  scene?.resize(innerWidth, innerHeight, { l: 0, r: side, t: title ? innerHeight * (wide() ? 0.24 : 0.2) : wide() ? 20 : 70, b: title ? innerHeight * (wide() ? 0.12 : 0.3) : base }, snap);
}
/** Make everything on screen match the save. */
const SHOW = [22, 14, 16, 12, 11, 12, 11, 10, 9, 8]; // a grown reef for the first title screen
function dress(instant, soft) {
  const w = WATERS[S.water].id; body.dataset.water = w; scene.look(w); A.sea(w); A.lively(S.n.filter(Boolean).length / 10); { const n = mode === 'title' && !S.all ? SHOW : S.n; scene.set(n, C.fishIn({ n }), instant); } scene.crab(C.lvl(S, 'crab') > 0 && S.crab);
  document.querySelector('meta[name=theme-color]').content = scene.LOOK[w].mid; if (!soft) list();
}
let was = 0, uiAt = 0;
function frame(ms) {
  requestAnimationFrame(frame);
  const raw = (ms - was) / 1000, dt = Math.min(0.1, raw || 0.016); Pace.tick(raw); was = ms; const now = Date.now();
  if (mode !== 'spawning') {
    if (now - S.t < 3e5) C.advance(S, now); else { back = C.advance(S, now); if (back.got > 0 && mode === 'reef') openAway(back); }
    purse(now); scene.bloom(C.bloom(S, now) > 1 ? 0.6 + 0.4 * Math.sin(ms / 300) : 0);
  }
  if (mode === 'reef') {
    if (ms - uiAt > 160) { uiAt = ms; refresh(); if (unsaved && now - unsaved > 1200 || now - savedAt > 6e5) save(); }
    if (ms > nextGuest && !scene.guest && !sheetName && S.all > 200) { callGuest(); nextGuest = Infinity; }
    const g = scene.guest, G = $('guest'); if (g) { const [x, y] = scene.where(); G.style.transform = `translate(${x}px,${y}px)`; const off = x < 10 || x > innerWidth - 10; put(G, 'hidden', off); } else { put(G, 'hidden', true); if (nextGuest === Infinity) guestIn(); }
    if (C.lvl(S, 'crab') && S.crab && ms > crabAt && now - lastStir > 400) { crabAt = ms + 1600; const b = C.bestBuy(S); if (b && b.cost <= S.have) { if (b.find) { if (C.take(S, b.find)) { A.find(); later(); } } else { const r = C.plant(S, b.i, 1); scene.crabTo(b.i); celebrate(r, true); later(); } } }
  }
  if (mode !== 'spawning' && ms > sipAt && S.rate > 0) { sipAt = ms + Math.max(90, 900 - 90 * Math.log2(1 + S.rate)); scene.sip(); }
  scene.frame(dt);
}

// ---------- input ----------
function touch() {
  const v = $('view'), P = new Map(); let gap = 0;
  v.addEventListener('pointerdown', (e) => { P.set(e.pointerId, { x: e.clientX, y: e.clientY, d: 0 }); try { v.setPointerCapture(e.pointerId); } catch {} if (mode !== 'reef') return; A.start(); if (P.size === 1) stir(e.clientX, e.clientY); else { const [a, b] = [...P.values()]; gap = Math.hypot(a.x - b.x, a.y - b.y); } });
  v.addEventListener('pointermove', (e) => { const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.d += Math.hypot(dx, dy); if (P.size === 1 && p.d < 9) return; p.x = e.clientX; p.y = e.clientY; if (mode === 'spawning') return; if (P.size === 2) { const [a, b] = [...P.values()], g = Math.hypot(a.x - b.x, a.y - b.y); if (gap) scene.pinch(g / gap); gap = g; } else if (P.size === 1) scene.turn(p.d < 9 ? 0 : dx, dy); });
  for (const t of ['pointerup', 'pointercancel']) v.addEventListener(t, (e) => { P.delete(e.pointerId); gap = 0; });
  v.addEventListener('wheel', (e) => { e.preventDefault(); if (mode !== 'spawning') scene.pinch(Math.exp(-e.deltaY * 0.0014)); }, { passive: false });
  v.addEventListener('contextmenu', (e) => e.preventDefault());
}
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sheetName) return closeSheet();
  if (sheetName && e.key === 'Tab') { const f = [...$('sheet').querySelectorAll('button')], a = document.activeElement; if (e.shiftKey ? a === f[0] : a === f[f.length - 1]) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } return; }
  if (mode !== 'reef' || sheetName) return;
  const free = document.activeElement === body || document.activeElement === $('view');
  if (e.key === ' ' && free) { e.preventDefault(); if (!e.repeat) { const { l, r, t, b } = scene.view.pad; A.start(); stir(l + (innerWidth - l - r) * (0.35 + Math.random() * 0.3), t + (innerHeight - t - b) * (0.4 + Math.random() * 0.25)); } }
  else if (free && e.key.startsWith('Arrow')) { e.preventDefault(); scene.turn({ ArrowLeft: 14, ArrowRight: -14 }[e.key] || 0, { ArrowUp: 14, ArrowDown: -14 }[e.key] || 0); }
  else if (/^[0-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey) { const i = (+e.key + 9) % 10; if (C.inSight(S, i)) plant(i); }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'), d = b?.dataset; if (!b) { if (e.target.id === 'veil') closeSheet(); return; }
  A.start();
  if (d.plant) return plant(+d.plant); if (d.find) return takeFind(d.find); if (d.gift) return takeGift(d.gift);
  if (b.id === 'guest') return meetGuest();
  if (b.id === 'bGo') return dive(); if (d.do === 'spawn') return spawn();
  A.tap();
  if (d.tab) { tab = d.tab; if ($('panel').classList.contains('down')) grip(); list(); $('tabs').querySelector('[aria-selected=true]').focus({ preventScroll: true }); }
  else if (d.lot) { S.opts.many = isNaN(d.lot) ? d.lot : +d.lot; for (const x of $('lots').children) x.setAttribute('aria-checked', x === b); later(); refresh(); }
  else if (d.coral) openCoral(+d.coral); else if (d.guide) openGuide(d.guide);
  else if (d.waterPick) { chosen = +d.waterPick; for (const x of document.querySelectorAll('[data-water-pick]')) x.setAttribute('aria-checked', x === b); }
  else if (d.opt) { S.opts[d.opt] = !S.opts[d.opt]; b.setAttribute('aria-checked', S.opts[d.opt]); if (d.opt !== 'haptics') A.set(d.opt, S.opts[d.opt]); else buzz(20); save(); }
  else if (d.do === 'close') closeSheet(); else if (d.do === 'crab') { S.crab = !S.crab; scene.crab(S.crab); save(); refresh(); }
  else if (d.do === 'wipe') sheet('wipe', '<h2>Start over?</h2><p>This clears every reef, your pearls, gifts and guide, in every browser you play in. It can’t be undone.</p><button class="big" data-do="wiped">Clear everything</button><button class="plain" data-do="close">Keep my reef</button>');
  else if (d.do === 'wiped') { const o = S.opts; S = C.fresh(); S.opts = o; S.wiped = S.t; tab = 'reef'; closeSheet(); save(); dress(true); surface(); }
  else if (b.id === 'bHome') surface(); else if (b.id === 'bSet') openSettings(); else if (b.id === 'bMoon') openMoon(); else if (b.id === 'grip') grip();
});
function grip() { const p = $('panel'), down = p.classList.toggle('down'); $('grip').setAttribute('aria-expanded', !down); $('grip').setAttribute('aria-label', down ? 'Show the list' : 'Hide the list'); layout(); }
{ let y0 = null; const g = $('panel'); g.addEventListener('pointerdown', (e) => { y0 = e.target.closest('#grip,#tabs') && !wide() ? e.clientY : null; }); g.addEventListener('pointerup', (e) => { if (y0 === null) return; const d = e.clientY - y0, down = g.classList.contains('down'); y0 = null; if (d > 34 && !down || d < -34 && down) { grip(); addEventListener('click', (q) => { q.stopPropagation(); q.preventDefault(); }, { capture: true, once: true, signal: AbortSignal.timeout(80) }); } }); }

function dive() {
  if (!S.all && !$('dusk').classList.contains('on')) { A.start(); $('dusk').classList.add('on'); setTimeout(() => { mode = 'reef'; dress(true); dive(); $('dusk').classList.remove('on'); }, 850); return; }
  mode = 'reef'; $('title').style.opacity = 0; setTimeout(() => { if (mode !== 'title') $('title').hidden = true; }, 500); $('hud').hidden = $('panel').hidden = false; A.start(); A.arrive(); list(); layout(); guestIn(true); savedAt = Date.now();
  $('view').focus({ preventScroll: true });
}
function surface() {
  if (unsaved) save(); mode = 'title'; $('hud').hidden = $('panel').hidden = true; $('hint').classList.remove('on'); hintNow = ''; $('guest').hidden = true; $('back').hidden = true; $('title').hidden = false; $('title').style.opacity = ''; $('bGo').textContent = S.all ? 'Dive in' : 'Begin'; layout(); $('bGo').focus({ preventScroll: true });
}
document.addEventListener('visibilitychange', () => { A.pause(document.hidden); if (document.hidden) { if (unsaved) save(); } else was = performance.now(); });
addEventListener('pagehide', () => { if (unsaved) save(); });
addEventListener('resize', () => layout(true));

// ---------- start ----------
A.set('sound', S.opts.sound); A.set('music', S.opts.music); body.dataset.water = WATERS[S.water].id;
if (back.away && back.got >= 1) { $('back').innerHTML = `While you were away<b>${fmt(back.got)} plankton</b>${awayLine(back)}`; $('back').hidden = false; }
(async () => {
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw 0;
    const { makeScene } = await import('./scene.js'); scene = await makeScene($('view'));
  } catch (e) { if (e) console.error(e); $('fail').hidden = false; return; }
  pics = scene.portraits([...CORALS.map((c) => [c.id, 'coral']), ...FISH.map((f) => [f.id, 'fish']), ...VISITORS.map((v) => [v.id, 'visitor'])], 200);
  layout(true); dress(true); touch(); requestAnimationFrame(frame);
  $('bGo').disabled = false; $('bGo').textContent = S.all ? 'Dive in' : 'Begin';
})();
