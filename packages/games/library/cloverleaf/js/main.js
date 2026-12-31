// Screens, fingers and the clock. The city itself is sim.js; how it looks is view.js.
import { CITIES, HUES, LONG, SHORT, dailyCity } from './cities.js';
import { Sim, STEP, WEEK, DAY, CAPS } from './sim.js';
import { View } from './view.js';
import { Bot } from './bot.js';
import { Sound } from './audio.js';
import { DEMO } from './demo.js';

const $ = (q) => document.querySelector(q), KEY = 'cloverleaf.v1', hyp = Math.hypot, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const num = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
let save = { best: {}, daily: {}, cur: null, ts: 0, trips: 0, seen: {}, set: { music: true, sound: true, night: 'auto', symbols: false } };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) save = { ...save, ...s, set: { ...save.set, ...s.set } }; } catch {}
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };
const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const dark = matchMedia('(prefers-color-scheme:dark)'), isNight = () => (save.set.night === 'auto' ? dark.matches : save.set.night === 'night');
const stars = () => Object.values(save.best).reduce((n, b) => n + (b.k || 0), 0), starsFor = (c, s) => c.goals.filter((g) => s >= g).length;
const cityOf = (id, day) => (id === 'daily' ? dailyCity(day) : CITIES.find((c) => c.id === id));

let sim = null, view, bot = null, screen = 'title', speed = 1, acc = 0, tool = 'road', day = 0, last = 0, stashed = 0, ending = 0, replay = null, reached = 0, lastTouch = 0;

const I = {
  road: '<path d="M8 21 10 3M16 21 14 3"/><path d="M12 6v2.500M12 12v2.500M12 18v2.500"/>', rub: '<path d="m8.500 19.500-4.700-4.700a1.800 1.800 0 0 1 0-2.500l8.500-8.500a1.800 1.800 0 0 1 2.500 0l5.200 5.200a1.800 1.800 0 0 1 0 2.500l-8 8ZM8.500 8l7.700 7.700M8 19.500h12"/>',
  bridge: '<path d="M2 16h20M5 16V8M19 16V8M5 8c2 5.500 12 5.500 14 0M9.500 11.600V16M14.500 11.600V16M2 11l3-3M22 11l-3-3"/>', tunnel: '<path d="M2 20h20M4.500 20v-7a7.500 7.500 0 0 1 15 0v7M9 20v-6a3 3 0 0 1 6 0v6"/>',
  light: '<rect x="7.500" y="2.500" width="9" height="19" rx="4.500"/><circle cx="12" cy="7" r="1.300"/><circle cx="12" cy="12" r="1.300"/><circle cx="12" cy="17" r="1.300"/>', ring: '<path d="M19.300 9A8 8 0 0 0 5.800 7M4.700 15a8 8 0 0 0 13.500 2M4 12a8 8 0 0 1 1.800-5M20 12a8 8 0 0 1-1.800 5M5.500 3v4.300h4.300M18.500 21v-4.300h-4.300"/>',
  way: '<path d="M2 18c4 0 4-10 9-10h11M2 21c6 0 6-9.500 10-9.500h10M15 11.500V20M20 11.500V20"/>', roads: '<path d="M8 21 10 3M16 21 14 3"/><path d="M12 6v2.500M12 12v2.500M12 18v2.500"/>', star: '<path d="m12 2.300 3 6.200 6.800.9-5 4.700 1.300 6.800-6.100-3.300-6.100 3.300 1.300-6.800-5-4.700 6.800-.9Z"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`, starRow = (n) => `<span class="stars" aria-label="${n} of 3 stars">${[0, 1, 2].map((i) => `<svg viewBox="0 0 24 24" class="${i < n ? 'on' : ''}">${I.star}</svg>`).join('')}</span>`;
const GIFTS = {
  bridge: ['Bridge', 'Draw a road straight over the water. One bridge covers one crossing.'], tunnel: ['Tunnel', 'Draw a road straight through a hill. One tunnel covers one hill.'],
  light: ['Traffic lights', 'Tap a busy junction. Cars go through in groups instead of one by one.'], ring: ['Roundabout', 'Drop it on a junction with room around it. Cars merge without stopping.'],
  way: ['Motorway', 'Drag from one place to another. It flies over everything and cars go twice as fast.'], roads: ['More road', 'Extra road, nothing else.'],
};
const TIP = { light: 'Tap a junction where three or more roads meet.', ring: 'Tap a junction with clear ground around it.', way: 'Drag from where it starts to where it ends.', rub: 'Drag over roads to take them up. You get them back.', bridge: 'Draw a road over the water and a bridge goes in by itself.', tunnel: 'Draw a road through a hill and a tunnel goes in by itself.' };

// ------------------------------------------------------------------ screens

function show(name) {
  screen = name; document.body.dataset.s = name; for (const s of ['title', 'cities', 'hud']) $('#' + s).hidden = s !== name;
  $('#toast').classList.remove('on'); closeCard(); view.hint(null); $('#finger').hidden = true;
}
let veiling = false;
function through(f) { if (veiling) return; veiling = true; $('#veil').classList.remove('off'); setTimeout(() => { f(); veiling = false; last = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => $('#veil').classList.add('off'))); }, 380); }
function paint(city) { const n = isNight(), c = (n ? city.night : city.day).land; document.body.classList.toggle('night', n); document.documentElement.style.background = c; $('#veil').style.background = c; $('meta[name=theme-color]').content = c; return n; }

function title() {
  replay = null; ending = 0; mode(''); const up = innerHeight > innerWidth; sim = Sim.load(CITIES[0], DEMO[+up]); sim.relaxed = true; bot = new Bot(sim); speed = 1; view.zoom = 1; view.pan = { x: 0, z: 0 };
  show('title'); view.open(sim, paint(CITIES[0])); frameTitle(); const c = save.cur;
  $('#go b').textContent = c ? 'Continue' : 'Play'; $('#go span').textContent = c ? `${cityOf(c.id, c.day).name}, week ${c.week + 1}, ${num(c.score)} trips` : Object.keys(save.best).length ? 'Choose a city' : 'Start in Marlow Bend';
  $('#starCount').textContent = `${stars()} of ${CITIES.length * 3} stars`; const d = save.daily[today()]; $('#dayBest').textContent = d ? `Best ${num(d.s)} trips` : 'New every day';
}
function frameTitle() { const up = innerHeight > innerWidth, t = view.time * .05, R = sim.region(); view.drift = { x: R.x + R.w * (up ? .5 : .32) + Math.sin(t) * 1.4, z: R.z + R.h * .5 + Math.cos(t * .8) * (up ? 1.8 : .7), s: Math.max(innerWidth / (up ? 10.5 : 19), innerHeight / (up ? 22 : 15)) }; }

function cities() {
  show('cities'); const list = $('#list'), n = stars(); list.replaceChildren(); $('#total').textContent = `${n} of ${CITIES.length * 3} stars`;
  for (const c of CITIES) {
    const b = save.best[c.id], shut = n < c.need && !b, e = el(`<button class="city${shut ? ' shut' : ''}"><canvas width="336" height="240"></canvas><b>${c.name}</b><span></span></button>`);
    e.querySelector('span').innerHTML = shut ? `Opens at ${c.need} star${c.need > 1 ? 's' : ''}` : `${starRow(b?.k || 0)} ${b ? num(b.s) : ''}`; map(e.querySelector('canvas'), c, 20); e.onclick = () => { Sound.start(); Sound.tap(); shut ? toast(`${c.name} opens when you have ${c.need} star${c.need > 1 ? 's' : ''}. You have ${n}.`) : sheet(c); }; list.append(e);
  }
}
// A little map of a city, with whatever has been built in it so far.
function map(cv, city, tall, cur = save.cur?.id === city.id && !save.cur.day ? save.cur : null) {
  const g = cv.getContext('2d'), w = cv.width, h = cv.height, k = h / tall, L = isNight() ? city.night : city.day, im = g.createImageData(w, h), rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), C = Object.fromEntries(['land', 'water', 'deep', 'hill', 'foam'].map((q) => [q, rgb(L[q])])), x0 = LONG / 2 - w / k / 2, y0 = SHORT / 2 - tall / 2;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const u = x0 + (i + .5) / k, v = y0 + (j + .5) / k, a = city.water(u, v), b = city.hill(u, v), f = clamp(.5 - a * k, 0, 1); let c = C.land; if (b < 0) { const q = clamp(.5 - b * k, 0, 1), m = b < -1 ? .25 : b < -.5 ? .12 : 0; c = C.land.map((p, n) => p + ((C.hill[n] + (255 - C.hill[n]) * m) - p) * q); } if (f > 0) { const s = a < -.7 ? C.deep : a > -.18 ? C.foam : C.water; c = c.map((p, n) => p + (s[n] - p) * f); } const o = (j * w + i) * 4; im.data[o] = c[0]; im.data[o + 1] = c[1]; im.data[o + 2] = c[2]; im.data[o + 3] = 255; }
  g.putImageData(im, 0, 0); if (!cur) return; const n = cur.up ? SHORT : LONG, at = (t) => { const x = (t % n) + .5, z = Math.floor(t / n) + .5; return cur.up ? [(z - x0) * k, (x - y0) * k] : [(x - x0) * k, (z - y0) * k]; };
  g.lineCap = g.lineJoin = 'round'; g.lineWidth = k * .5; g.strokeStyle = L.road; g.beginPath(); for (const [a, b] of cur.links) { g.moveTo(...at(a)); g.lineTo(...at(b)); } g.stroke(); g.strokeStyle = '#8b97a8'; g.beginPath(); for (const [a, b] of cur.ways) { g.moveTo(...at(a)); g.lineTo(...at(b)); } g.stroke();
  for (const q of cur.houses) { const [x, y] = at(q[5]); g.fillStyle = HUES[q[0]].c; g.beginPath(); g.arc(x, y, k * .36, 0, 7); g.fill(); } for (const q of cur.shops) { const x = q[5] + (q[7] ? 1.5 : 1), z = q[6] + (q[7] ? 1 : 1.5), p = cur.up ? [(z - x0) * k, (x - y0) * k] : [(x - x0) * k, (z - y0) * k]; g.fillStyle = HUES[q[0]].c; g.beginPath(); g.roundRect ? g.roundRect(p[0] - k * .95, p[1] - k * .95, k * 1.9, k * 1.9, k * .3) : g.rect(p[0] - k * .95, p[1] - k * .95, k * 1.9, k * 1.9); g.fill(); }
}
const goals = (c, best) => `<ul class="goals">${c.goals.map((g, i) => `<li class="${best >= g ? 'on' : ''}"><span>${num(g)} trips</span><span class="stars" aria-hidden="true">${`<svg viewBox="0 0 24 24" class="${best >= g ? 'on' : ''}">${I.star}</svg>`.repeat(i + 1)}</span></li>`).join('')}</ul>`;

function sheet(c, date = 0) {
  const best = (date ? save.daily[date] : save.best[c.id])?.s || 0, cur = save.cur, here = cur && cur.id === c.id && (cur.day || 0) === date;
  card(`<canvas width="640" height="320"></canvas><h2>${c.name}</h2><p>${c.about}${best ? ` Your best is ${num(best)} trips.` : ''}</p>${date ? '' : goals(c, best)}
    ${here ? `<button class="big" data-a="on">Continue, week ${cur.week + 1}</button>` : `<button class="big" data-a="new">Play</button>`}
    <div class="row">${here ? '<button class="btn" data-a="new">Start over</button>' : '<button class="btn" data-a="easy">Relaxed</button>'}<button class="btn" data-a="x">Close</button></div>
    ${here ? '' : `<p>${cur ? `${cityOf(cur.id, cur.day).name} is still going, and starting here ends it. ` : ''}Relaxed never ends, and counts no stars.</p>`}`,
  { on: () => through(() => resume()), new: () => through(() => begin(c, date)), easy: () => through(() => begin(c, date, true)), x: closeCard });
  map($('#card canvas'), c, 16);
}

function begin(c, date = 0, relaxed = false) {
  if (save.cur) finish(save.cur, true); const lesson = c.id === 'marlow' && !save.seen.lesson && !relaxed;
  enter(new Sim(c, { seed: date || Math.floor(Math.random() * 1e6) + 1, upright: innerHeight > innerWidth, relaxed, lesson }), date);
}
function resume() { const c = save.cur; let s; try { s = Sim.load(cityOf(c.id, c.day), c); } catch (e) { console.error(e); save.cur = null; store(); return title(); } enter(s, c.day || 0); }
function enter(s, date) {
  sim = s; day = date; bot = null; replay = null; ending = 0; mode(''); acc = 0; stashed = 0; tool = 'road'; view.drift = null; view.zoom = 1; view.pan = { x: 0, z: 0 }; reached = starsFor(s.city, s.score);
  show('hud'); speed = s.t > 1 ? 0 : 1; tools(); coach.reset(); inset(); view.gridOn = 0; view.open(sim, paint(s.city)); view.aim(1); hud(true); if (sim.offer) offer(); else if (speed === 0) toast('Paused where you left it. Press play when you are ready.', 4); setSpeed(speed);
}
function stash() { if (!sim || bot || replay || sim.over || screen !== 'hud') return; save.cur = { ...sim.save(), ...(day && { day }) }; save.ts = Date.now(); stashed = sim.t; store(); }
// A city that is left for good still counts for what it did.
function finish(c, quiet) {
  const k = c.relaxed ? 0 : starsFor(cityOf(c.id, c.day), c.score), into = c.day ? save.daily : save.best, id = c.day || c.id, was = into[id] || { s: 0, k: 0 }; const first = !c.relaxed && c.score > was.s;
  if (!c.relaxed && c.score > 0) into[id] = { s: Math.max(was.s, c.score), w: Math.max(was.w || 0, c.week + 1), k: Math.max(was.k || 0, k) }; if (c.day) for (const q of Object.keys(save.daily).sort().slice(0, -14)) delete save.daily[q];
  save.trips += c.score; save.cur = null; save.ts = Date.now(); if (!quiet) store(); return { best: first, was: was.s, k };
}

// ------------------------------------------------------------------ cards

function card(html, acts, low) { const c = $('#card'); c.innerHTML = html; c.scrollTop = 0; $('#shade').classList.toggle('low', !!low); $('#shade').hidden = false; c.onclick = (e) => { const b = e.target.closest('[data-a]'); if (!b) return; Sound.start(); Sound.tap(); acts[b.dataset.a]?.(b); }; cardAct = acts; c.querySelector('button')?.focus({ preventScroll: true, focusVisible: false }); }
let cardAct = null; function closeCard() { $('#shade').hidden = true; cardAct = null; }
let toastT = 0; function toast(html, s = 2.8) { const t = $('#toast'); t.innerHTML = html; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), s * 1000); }

function offer() {
  const o = sim.offer; Sound.week(); cancel(); hud(); const line = (p) => `<button class="pick" data-a="p${o.picks.indexOf(p)}">${icon(p.kind)}<b>${p.kind === 'roads' ? 'More road' : `${p.n > 1 ? p.n + ' ' : ''}${GIFTS[p.kind][0]}${p.n > 1 && p.kind === 'bridge' ? 's' : ''}`}</b><span>${GIFTS[p.kind][1]}</span><em>+${p.roads + (p.kind === 'roads' ? p.n : 0)} road</em></button>`;
  const pick = (i) => () => { const p = sim.offer && sim.choose(i); closeCard(); if (!p) return; Sound.put(); tools(); for (const k of ['roads', p.kind]) document.querySelector(`.tool[data-t=${k === 'roads' ? 'road' : k}]`)?.classList.add('got'); if (TIP[p.kind] && !save.seen['got_' + p.kind]) { save.seen['got_' + p.kind] = 1; toast(TIP[p.kind], 5); } last = performance.now(); stash(); };
  card(`<h2>Week ${sim.week + 1}</h2><p>${sim.week === 1 ? 'A new week brings new supplies. Pick one.' : 'Pick this week’s supplies.'}</p><div class="picks">${o.picks.map(line).join('')}</div>`, { p0: pick(0), p1: pick(1) });
}

function pauseCard() {
  if (ending || sim.offer) return; cancel(); const sets = () => settings(pauseCard), was = speed; setSpeed(0); stash();
  card(`<h2>${sim.city.name}</h2><p>Week ${sim.week + 1}, ${num(sim.score)} trips${sim.relaxed ? '. Relaxed: nothing overflows.' : ''}</p>${sim.relaxed || day ? '' : goals(sim.city, sim.score)}<button class="big" data-a="on">Back to the road</button><div class="row"><button class="btn" data-a="set">Settings</button><button class="btn" data-a="home">Leave</button></div><p>Your city is saved as you go.</p>`,
    { on: () => { closeCard(); setSpeed(was || 1); }, set: sets, home: () => { stash(); through(title); } });
}
function settings(backTo) {
  const S = save.set, sw = (k, name, note = '') => `<button class="set" role="switch" aria-checked="${!!S[k]}" data-a="${k}"><span>${name}${note && `<small>${note}</small>`}</span><i class="sw"></i></button>`;
  const flip = (k) => (b) => { S[k] = !S[k]; b.setAttribute('aria-checked', S[k]); Sound.volumes(S); view.symbols = S.symbols; store(); }, tone = (v) => () => { S.night = v; store(); relight(); settings(backTo); };
  card(`<h2>Settings</h2>${sw('music', 'Music', 'Played by your traffic')}${sw('sound', 'Sounds')}${sw('symbols', 'Shapes for colours', 'Marks each colour with its own shape')}<div class="set"><span>Light</span><div class="seg">${[['auto', 'Auto'], ['day', 'Day'], ['night', 'Night']].map(([k, n]) => `<button data-a="t_${k}" class="${S.night === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    ${backTo ? '' : `<div class="set"><span>Lesson<small>Shown again in Marlow Bend</small></span><button class="btn" data-a="again">Replay</button></div>`}<button class="big" data-a="ok">Done</button>`,
  { music: flip('music'), sound: flip('sound'), symbols: flip('symbols'), t_auto: tone('auto'), t_day: tone('day'), t_night: tone('night'), ok: () => (backTo ? backTo() : closeCard()), again: () => { save.seen = {}; store(); closeCard(); sheet(CITIES[0]); } });
}
function relight() { if (!sim) return; const f = view.drift, z = view.zoom, p = view.pan; view.open(sim, paint(sim.city)); view.drift = f; view.zoom = z; view.pan = p; view.aim(1); }

// ------------------------------------------------------------------ the bars

const FIXED = ['road', 'rub', 'bridge', 'tunnel', 'light', 'ring', 'way'];
function tools() {
  const bar = $('#tools'), want = FIXED.filter((k) => k === 'road' || k === 'rub' || sim.own[k] > 0); if (bar.dataset.k !== want.join()) { bar.dataset.k = want.join(); bar.replaceChildren(...want.map((k) => { const b = el(`<button class="tool${k === 'rub' ? ' rub' : ''}" data-t="${k}" aria-label="${k === 'road' ? 'Road' : k === 'rub' ? 'Take up roads' : GIFTS[k][0]}">${icon(k)}<b></b></button>`); b.onpointerdown = (e) => pickUp(e, k); return b; })); }
  for (const b of bar.children) { const k = b.dataset.t, n = k === 'rub' ? 1 : sim.left(k === 'road' ? 'roads' : k), t = k === 'rub' ? 'Erase' : n; if (b.lastChild.textContent !== String(t)) b.lastChild.textContent = t; if (k === 'rub') b.lastChild.style.fontSize = '13px'; b.classList.toggle('on', tool === k); b.classList.toggle('none', n < 1 && k !== 'road'); b.classList.toggle('low', k === 'road' && n < 6); b.classList.toggle('hint', k === 'bridge' || k === 'tunnel'); }
}
function choose(k) { if (k === 'road' && tool !== k) $('#toast').classList.remove('on'); tool = k; view.gridOn = tool === 'road' ? 0 : .8; marks(); tools(); }
function marks(at = -1) { if (tool === 'light') view.hint('light', { tiles: [...Array(sim.n).keys()].filter((t) => sim.canLight(t)), at }); else if (tool !== 'ring' && tool !== 'way') view.hint(null); else if (at < 0) view.hint(null); }
// A tool can be tapped and then used, or dragged straight off the bar onto the map.
let carried = null;
function pickUp(e, k) {
  Sound.start(); e.preventDefault(); if (ending || sim.offer) return;
  if (k === 'bridge' || k === 'tunnel') { toast(sim.left(k) > 0 ? TIP[k] : `Your ${k}s are all in use.`, 3.5); Sound.tap(); choose('road'); return; }
  if (k !== 'road' && k !== 'rub' && sim.left(k) < 1) { toast(k === 'light' ? 'Your traffic lights are all in use. Erase one to move it.' : `Your ${k === 'way' ? 'motorways' : 'roundabouts'} are all in use. Erase one to move it.`, 3.5); Sound.no(); return; }
  Sound.tap(); if (tool === k && k !== 'road') { choose('road'); return; } choose(k); if (TIP[k] && !save.seen['tip_' + k]) { save.seen['tip_' + k] = 1; toast(TIP[k], 4.5); }
  if (k === 'light' || k === 'ring') { carried = e.pointerId; e.target.closest('button').releasePointerCapture?.(e.pointerId); }
}
let shown = {};
function hud(all) {
  const s = sim, d = Math.floor(s.t / DAY) % 7, set = (q, v, f) => { if (all || shown[q] !== v) { shown[q] = v; f(v); } };
  set('score', s.score, (v) => { $('#score b').textContent = num(v); const e = $('#score'); if (!all) { e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); } const g = s.city.goals, n = g.find((q) => v < q), p = g[g.indexOf(n) - 1] || 0; $('#score i').hidden = s.relaxed; $('#score u').style.width = n ? (v - p) / (n - p) * 100 + '%' : '100%'; });
  set('day', d, (v) => { $('#dayName').textContent = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][v]; }); set('week', s.week, (v) => { $('#weekNo').textContent = `Week ${v + 1}`; });
  set('dial', Math.round((s.t % WEEK) / WEEK * 200) / 2, (v) => $('#dial').setAttribute('stroke-dasharray', `${v} 100`) || ($('#dial').style.strokeDasharray = `${v} 100`)); $('#fit').hidden = view.zoom <= 1.02;
}
function setSpeed(v) { speed = v; $('#speed').classList.toggle('halt', !v); for (const b of $('#speed').children) b.classList.toggle('on', +b.dataset.v === v); }
function inset() { const up = innerHeight > innerWidth, st = parseFloat(getComputedStyle($('#top')).top) || 10, r = $('#tools').getBoundingClientRect(); const sign = coach.step ? (up ? 104 : 70) : 0; /* the lesson's sign never covers the map */ view.inset = { t: st + 46 + (up ? 12 + sign : 6), b: innerHeight - (r.height ? r.top : innerHeight - 80) + (up ? 8 : 4 + sign), l: 6, r: 6 }; }

// ------------------------------------------------------------------ the first lesson, and tips when they matter

const coach = {
  step: 0, since: 0, rubbing: 0, blue: false, reset() { this.step = sim.lesson && sim.t < 60 ? 1 : 0; this.since = this.rubbing = this.joined = 0; this.blue = false; this.say(null); },
  say(t) { const c = $('#coach'); if (t === this.text) return; this.text = t; c.hidden = !t; if (t) { c.textContent = t; c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; } },
  // The calendar waits for the road being asked for, so nobody is late before they have begun. Cars drive on.
  get waiting() { return (this.step === 1 && sim.t > .5) || (this.step === 3 && sim.t > 21) || (this.step === 5 && sim.t > 38 && !this.blue); },
  frame(dt) {
    // The nearest road that leads where this house wants to go, or failing that the nearest road.
    const nearestRoad = (h) => { const l = []; for (let t = 0; t < sim.n; t++) if (sim.paved(t) && !sim.at.has(t)) l.push(t); l.sort((a, b) => sim.gap(a, h.t) - sim.gap(b, h.t)); return l.find((t) => sim.shops.some((b) => b.color === h.color && b.door >= 0 && sim.route(t, b.node))) ?? l[0] ?? -1; };
    if (!this.step || bot) { $('#finger').hidden = true; return; } this.since += dt; const s = sim, red = s.houses.filter((h) => h.color === 0), blue = s.houses.filter((h) => h.color === 1), next = () => { this.step++; this.since = 0; }, ok = (h) => h && h.door >= 0 && s.shops.some((b) => b.color === h.color && b.door >= 0 && s.route(h.node, b.node)); let show = null;
    if (this.step === 1) { this.say('Draw a road from the red house to the driveway of the red building.'); if (red[0] && s.shops[0]) show = [red[0].t, s.shops[0].door]; if (ok(red[0])) { next(); Sound.star(); } }
    else if (this.step === 2) { this.say('Each pin is someone waiting. A red car drives over, picks it up and goes home. That is one trip.'); if (red.length > 1 && this.since > 7) next(); }
    else if (this.step === 3) { this.say('Another red house. Join it to your road and its two cars will help.'); const h = red[1]; if (h) show = [h.t, nearestRoad(h)]; if (ok(h)) next(); }
    else if (this.step === 4) { this.say(blue.length ? null : 'Roads cost one for each tile. The count is at the bottom, and more comes every week.'); if (blue.length && s.shops.length > 1) next(); }
    else if (this.step === 5) {
      this.blue = blue.some(ok); const rest = blue.find((h) => !ok(h)); this.say(this.blue ? 'Good. Join the other blue house to that road too.' : 'Blue cars only go to blue buildings, so blue needs a road of its own.');
      if (blue.length > 1 && !rest) next(); else if (this.blue) { if (rest) show = [rest.t, nearestRoad(rest)]; if ((this.joined += dt) > 14) next(); } else if (blue[0] && this.since > 4) show = [blue[0].t, s.shops[1].door];
    }
    else if (this.step === 6) { this.say('Cars slow down wherever roads meet. Fewer junctions, faster trips.'); if (this.since > 8) next(); }
    else if (this.step === 7) { this.say('If too many pins wait at one building, a red ring starts to close round it. When it closes, the city stops.'); if (this.since > 10) { next(); this.step = 0; this.say(null); inset(); save.seen.lesson = 1; store(); } }
    // Asked for a road with the eraser in hand: say how to get back to drawing.
    this.rubbing = show && tool === 'rub' && !stroke ? this.rubbing + dt : 0; if (show && tool === 'rub') { if (this.rubbing > 3) this.say('You are erasing. Tap the road button at the bottom to draw again.'); show = null; }
    const f = $('#finger'); f.hidden = !show || show[1] < 0 || !!stroke; if (show && !f.hidden) { const a = s.mid(show[0]), b = s.mid(show[1]), k = (this.since % 2.4) / 2.4, q = clamp((k - .12) / .66, 0, 1), e = q * q * (3 - 2 * q), p = view.screen(a.x + (b.x - a.x) * e, a.z + (b.z - a.z) * e); f.style.left = p.x + 'px'; f.style.top = p.y + 'px'; f.style.opacity = Math.min(1, k * 9, (1 - k) * 6); f.style.scale = 1 + Math.max(0, .12 - k) * 3; }
  },
};
function once(k, t, s = 5) { if (save.seen[k] || coach.step) return; save.seen[k] = 1; toast(t, s); }

// ------------------------------------------------------------------ hands on the map

const touches = new Map(); let stroke = null, pinch = null, wayFrom = -1, denied = 0;
const at = (e) => view.ground2(e.clientX, e.clientY), tileAt = (e) => { const p = at(e); return sim.tile(p.x, p.z); };
const near = (e, ok, far = 1.3) => { const p = at(e); let b = -1, d = far; for (let t = 0; t < sim.n; t++) if (ok(t)) { const m = sim.pos(t), q = hyp(m.x - p.x, m.z - p.z); if (q < d) { d = q; b = t; } } return b; };
const WHY = { roads: 'You are out of road. Erase some you no longer need, or wait for Monday’s supplies.', bridge: 'Crossing water takes a bridge, and yours are all in use.', tunnel: 'Going through a hill takes a tunnel, and yours are all in use.', span: 'Roads cannot meet or start on a bridge or in a tunnel.', ring: 'Roads join a roundabout from outside.', building: 'Cars go in and out by the driveway. Bring the road there.' };
function deny(why) { const now = performance.now(); if (now - denied < 700) return; denied = now; Sound.no(); if (why === 'roads') { const b = $('.tool[data-t=road]'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); } if (WHY[why]) toast(why === 'bridge' && !sim.own.bridge ? 'Crossing water takes a bridge. One may come with the week’s supplies.' : why === 'tunnel' && !sim.own.tunnel ? 'Going through a hill takes a tunnel. One may come with the week’s supplies.' : WHY[why], 3.2); }
const settleRoads = () => { if (sim.dying.size) sim.clear(); };

function walk(a, b, far = 3) { // the shortest way over open ground, if it is no more than a few tiles
  const from = new Map([[a, -1]]); let edge = [a];
  for (let n = 0; n < far && !from.has(b); n++) { const next = []; for (const t of edge) for (const d of [0, 2, 4, 6, 1, 3, 5, 7]) { const u = sim.step(t, d); if (u < 0 || from.has(u) || sim.at.has(u) || sim.kind[u] || !['', 'there', 'roads'].includes(sim.cannot(t, u))) continue; from.set(u, t); next.push(u); } edge = next; }
  if (!from.has(b)) return null; const q = [b]; while (q[0] !== a) q.unshift(from.get(q[0])); return q;
}
function lay(a, b) { // one step of the finger, from tile a to its neighbour b
  const S = stroke, A = sim.at.get(a), B = sim.at.get(b);
  if (A && A === B) return true; // still over the building it set out from
  // A building has one driveway. A road brought to another side is led round to it if it is close.
  if (B?.gate) { const [t, u] = B.gate; if (a !== u) { const q = !A && walk(a, u); if (!q) { if (!A) deny('building'); return false; } for (let i = 1; i < q.length; i++) if (!lay(q[i - 1], q[i])) return false; a = u; } b = t; }
  if (A?.gate) { const [t, u] = A.gate; if (b !== u) { const q = walk(u, b); if (!q) { deny('building'); S.trail = [b]; return true; } S.trail = [t, u]; for (let i = 1; i < q.length; i++) if (!lay(q[i - 1], q[i])) return false; return true; } S.trail = [a = t]; }
  const n = S.trail.length, top = S.laid[S.laid.length - 1];
  if (n > 1 && S.trail[n - 2] === b && top && top[0] === b && top[1] === a) { sim.cut(a, b); sim.changed(); settleRoads(); S.laid.pop(); S.trail.pop(); Sound.rub(); return true; } // back the way it came: take it up again
  const why = sim.lay(a, b);
  if (why === 'cross') { const d = sim.dir(a, b); for (const e of [(d + 1) & 7, (d + 7) & 7]) { const m = sim.step(a, e); if (!sim.at.has(m) && !['roads', 'building', 'span', 'bridge', 'tunnel', 'ring'].includes(sim.cannot(a, m)) && lay(a, m) && lay(m, b)) return true; } return false; }
  if (why && why !== 'there') { deny(why); return false; }
  if (!why) { S.laid.push([a, b]); Sound.step(Math.min(10, S.laid.length)); const p = sim.pos(b); view.ripple(p.x, p.z, view.night ? '#8fa0c0' : '#ffffff', .5, .35); }
  S.trail.push(b); if (B) S.done = true; return true;
}
// A tile counts once the finger is well into it, so a slanting stroke gives a slanting road.
function follow(e) {
  const S = stroke, p = at(e); for (let i = 0; i < 40 && !S.done; i++) {
    const c = S.trail[S.trail.length - 1], m = sim.mid(c), d = hyp(p.x - m.x, p.z - m.z); if (d < .5) return; let best = -1, near = d - .16;
    for (let k = 0; k < 8; k++) { const t = sim.step(c, k); if (t < 0) continue; const q = sim.mid(t), f = hyp(p.x - q.x, p.z - q.z) + (k & 1 ? .04 : 0); if (f < near) { near = f; best = t; } }
    if (best < 0 || (near > .4 && d < 1.05)) return; const was = S.trail.length; if (!lay(c, best)) return; if (S.trail.length === was && S.trail[was - 1] === c) S.trail[was - 1] = best; tools();
  }
}
function rub(e) {
  const S = stroke, p = at(e), q = S.at || p, n = Math.max(1, Math.ceil(hyp(p.x - q.x, p.z - q.z) / .4)); S.at = p;
  for (let i = 1; i <= n; i++) { const t = sim.tile(q.x + (p.x - q.x) * i / n, q.z + (p.z - q.z) * i / n); if (t < 0) continue; if (sim.lights.has(t) && S.first !== false && !S.moved) { sim.lights.delete(t); sim.changed(); Sound.rub(); puff(t); S.first = false; S.lit = t; tools(); return; } if (t === S.lit) continue; const w = sim.erase(t); if (w) { Sound.rub(); puff(t); if (w === 'ring' || w === 'way') S.lit = t; settleRoads(); tools(); } S.first = false; }
}
function puff(t) { const p = sim.pos(t); view.puff(p.x, p.z, view.night ? '#7f8db0' : '#ffffff'); }
function place(e, up) {
  if (tool === 'light') { const t = near(e, (q) => sim.canLight(q)); if (!up) return marks(t); if (t >= 0 && sim.putLight(t)) { Sound.put(); const p = sim.pos(t); view.ripple(p.x, p.z, '#2fa866', 1); choose('road'); } else { deny(); marks(); if (t < 0) toast(TIP.light); } }
  else if (tool === 'ring') { const p = at(e); let t = near(e, (q) => sim.deg(q) >= 3 && sim.canRing(q), .9); if (t < 0) t = sim.tile(p.x, p.z); if (!up) return view.hint('ring', { at: Math.max(0, t), ok: sim.canRing(t) }); if (sim.putRing(t)) { Sound.put(); const m = sim.mid(t); view.ripple(m.x, m.z, '#2fa866', 2); choose('road'); } else { deny(); view.hint(null); toast('A roundabout needs three clear tiles each way: no buildings, water or hills.'); } }
}
function wayMove(e, up) {
  const t = tileAt(e), a = stroke.from; if (t < 0) return; const ok = sim.canWay(a, t); if (!up) return view.hint('way', { a, b: t, ok });
  if (t === a) { wayFrom = a; view.hint('way', { a, b: -1 }); if (!sim.at.has(a) && !sim.kind[a]) toast('Now tap where it should come down.'); return; }
  if (sim.putWay(a, t)) { Sound.put(); wayFrom = -1; for (const q of [a, t]) { const p = sim.mid(q); view.ripple(p.x, p.z, '#2fa866', 1); } choose('road'); } else { deny(); wayFrom = -1; view.hint(null); toast(sim.gap(a, t) < 3 ? 'A motorway has to cover at least three tiles.' : 'Both ends need open ground or a plain road.'); }
}
function cancel() { stroke = null; pinch = null; carried = null; wayFrom = -1; if (sim && view?.scene && !bot) { view.hint(null); if (tool !== 'road') choose('road'); view.gridOn = 0; } }

function down(e) {
  Sound.start(); if (screen !== 'hud' || ending || replay || !$('#shade').hidden || sim.offer) return; e.preventDefault(); $('#stage').setPointerCapture?.(e.pointerId); touches.set(e.pointerId, e);
  if (touches.size === 2) { // a second finger: this was never a road
    if (stroke?.laid?.length && stroke.laid.length < 4) { for (const [a, b] of stroke.laid.reverse()) sim.cut(a, b); sim.changed(); settleRoads(); tools(); }
    stroke = null; view.hint(null); const [a, b] = [...touches.values()], x = (a.clientX + b.clientX) / 2, y = (a.clientY + b.clientY) / 2; pinch = { d: hyp(a.clientX - b.clientX, a.clientY - b.clientY), z: view.zoom, x, y }; view.gridOn = 0; return;
  }
  if (touches.size > 2) return; if (e.button === 1) { stroke = { kind: 'pan', x: e.clientX, y: e.clientY }; return; }
  const erase = e.button === 2 || tool === 'rub', t = tileAt(e);
  if (erase) { stroke = { kind: 'rub' }; rub(e); view.gridOn = .8; return; }
  if (tool === 'road') { if (t < 0) { stroke = { kind: 'pan', x: e.clientX, y: e.clientY }; return; } stroke = { kind: 'road', trail: [t], laid: [] }; view.gridOn = 1; }
  else if (tool === 'way') { stroke = { kind: 'way', from: wayFrom >= 0 ? wayFrom : t }; wayMove(e); } else { stroke = { kind: 'place' }; place(e); }
}
function move(e) {
  if (carried === e.pointerId && sim && screen === 'hud') { if (e.clientY < innerHeight - view.inset.b) place(e); return; }
  if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
  if (pinch && touches.size >= 2) { const [a, b] = [...touches.values()], x = (a.clientX + b.clientX) / 2, y = (a.clientY + b.clientY) / 2, d = hyp(a.clientX - b.clientX, a.clientY - b.clientY); const p = view.ground2(x, y); zoomAt(clamp(pinch.z * d / pinch.d, 1, 3.5), x, y, p, x - pinch.x, y - pinch.y); pinch.x = x; pinch.y = y; return; }
  if (!stroke) { if (tool !== 'road' && e.pointerType === 'mouse' && screen === 'hud' && sim && !bot && $('#shade').hidden && e.target === $('#stage')) { if (tool === 'light' || tool === 'ring') place(e); else if (tool === 'way' && wayFrom >= 0) view.hint('way', { a: wayFrom, b: Math.max(0, tileAt(e)), ok: sim.canWay(wayFrom, tileAt(e)) }); } return; }
  if (!touches.has(e.pointerId)) return; const all = e.getCoalescedEvents?.(); for (const q of all?.length ? all : [e]) { if (!stroke) break; if (stroke.kind === 'road') follow(q); else if (stroke.kind === 'rub') { stroke.moved = true; rub(q); } } if (!stroke) return;
  if (stroke.kind === 'way') wayMove(e); else if (stroke.kind === 'place') place(e); else if (stroke.kind === 'pan') { slide(e.clientX - stroke.x, e.clientY - stroke.y); stroke.x = e.clientX; stroke.y = e.clientY; }
}
function up(e) {
  if (carried === e.pointerId) { carried = null; if (e.clientY < innerHeight - view.inset.b && screen === 'hud' && !sim.offer) place(e, true); return; }
  if (!touches.delete(e.pointerId)) return; if (pinch) { if (touches.size < 2) pinch = null; return; } if (!stroke) return; const S = stroke;
  if (e.type !== 'pointercancel') { if (S.kind === 'way') wayMove(e, true); else if (S.kind === 'place') place(e, true); }
  stroke = null; view.gridOn = tool === 'road' ? 0 : .8; if (S.kind === 'road' && S.laid.length) stash();
}
function slide(dx, dy) { const c = view.fit, R = sim.region(), g = view.goal(), mx = Math.max(0, R.w / 2 - view.w / g.s / 2.4), mz = Math.max(0, R.h / 2 - view.h / g.s / 2.4); view.pan.x = clamp(view.pan.x - dx / c.s, -mx - .01, mx + .01); view.pan.z = clamp(view.pan.z - dy / c.s / Math.cos(.5), -mz - .01, mz + .01); view.aim(1); }
function zoomAt(z, x, y, p, dx = 0, dy = 0) { view.zoom = z; view.aim(1); const q = view.ground2(x, y); view.pan.x += p.x - q.x; view.pan.z += p.z - q.z; slide(dx, dy); if (z <= 1.02) { view.zoom = 1; view.pan = { x: 0, z: 0 }; } }

// ------------------------------------------------------------------ the end, and watching it all again

function fall() {
  const b = sim.over, m = sim.mid(b.lot[0]), R = sim.region(); ending = 1; mode('over'); $('#toast').classList.remove('on'); cancel(); coach.step = 0; coach.say(null); $('#finger').hidden = true; Sound.over(); setSpeed(0); const c = { ...sim.save(), ...(day && { day }) }, r = finish(c); last = performance.now();
  view.zoom = 2; view.pan = { x: m.x - R.x - R.w / 2, z: m.z - R.z - R.h / 2 }; view.shake = 1;
  setTimeout(() => { if (sim.over !== b) return; ended(c, r); }, 2300);
}
// The place that overflowed stays in sight beside the card.
function room() { const b = $('#card').getBoundingClientRect(), up = innerHeight > innerWidth; view.zoom = up ? 1.6 : 2; view.inset = up ? { t: 20, l: 6, r: 6, b: innerHeight - b.top + 10 } : { t: 20, l: 6, b: 20, r: innerWidth - b.left + 10 }; }
function mode(m) { document.body.dataset.m = m; }
function ended(c, r) {
  const k = r.k, next = CITIES.find((q) => q.need > stars() - k && q.need <= stars() && !save.best[q.id]);
  card(`<h2>${HUES[sim.over.color].name} gave up waiting</h2><p>${day ? "Today's city" : sim.city.name} kept moving for ${sim.week + 1} ${sim.week ? 'weeks' : 'week'}.</p><div class="tally"><b>${num(c.score)}</b><span>trips<br>${r.best && r.was ? `Best yet, up from ${num(r.was)}` : r.best ? 'Your first result' : `Best ${num(r.was)}`}</span></div>
    ${day ? '' : `<div class="won">${[0, 1, 2].map((i) => `<svg viewBox="0 0 24 24" class="${i < k ? 'on' : ''}" style="animation-delay:${.3 + i * .22}s">${I.star}</svg>`).join('')}</div><p>${k < 3 ? `${num(sim.city.goals[k])} trips earns the next star.` : 'All three stars.'}${next ? ` ${next.name} is open.` : ''}</p>`}
    <button class="big" data-a="again">Try again</button><div class="row"><button class="btn" data-a="film">Watch it grow</button><button class="btn" data-a="on">Keep building</button></div><div class="row" style="margin-top:10px"><button class="btn" data-a="cities">Cities</button></div>`,
  { again: () => through(() => begin(sim.city, day)), cities: () => through(() => { title(); cities(); }), film: () => film(c, r), on: () => { closeCard(); ending = 0; mode(''); inset(); view.zoom = 1; view.pan = { x: 0, z: 0 }; sim.keepOn(); setSpeed(1); tools(); hud(true); toast('Nothing overflows from here on, and no more stars are counted.', 4.5); } }, true);
  room(); if (k) setTimeout(() => Sound.star(), 350);
}
function film(c, r) {
  const over = sim, s = new Sim(sim.city, { seed: c.seed, upright: !!c.up, relaxed: true }); for (const q in s.own) s.own[q] = 999; closeCard();
  through(() => { sim = s; view.zoom = 1; view.pan = { x: 0, z: 0 }; view.open(sim, paint(sim.city)); mode('film'); inset(); view.aim(1); replay = { log: c.log, i: 0, t: 0, end: c.t, rate: c.t / clamp(c.t / 40, 9, 22), done: () => through(() => { replay = null; sim = over; mode('over'); const m = sim.mid(sim.over.lot[0]), R = sim.region(); view.open(sim, paint(sim.city)); view.pan = { x: m.x - R.x - R.w / 2, z: m.z - R.z - R.h / 2 }; ended(c, { ...r }); view.aim(1); }) }; toast('Tap to stop.', 2); });
}
function roll(dt) {
  const R = replay, s = sim; if (R.over) return; R.t += dt * R.rate; let n = 0; const go = { '+': (a, b) => s.lay(a, b), '-': (a, b) => { s.cut(a, b); s.changed(); s.clear(); }, l: (t) => s.putLight(t), o: (m) => s.putRing(m), x: (m) => { const r = s.rings.find((q) => q.mid === m); if (r) { s.unring(r); s.changed(); s.clear(); } }, w: (a, b) => s.putWay(a, b), h: (c, t, f, l) => { s.moveIn(c, t, f).look = l; }, s: (c, x, z, w, f, l, t, u) => { s.open(c, { x, z, wide: !!w, flip: !!f, ...s.plan(x, z, !!w, !!f), gate: u === undefined ? null : [t, u] }).look = l; }, g: (k) => { s.size = k; } };
  while (R.i < R.log.length && R.log[R.i][0] <= R.t) { const [, k, ...a] = R.log[R.i++]; try { go[k]?.(...a); } catch {} if (k === 'h') Sound.house(); else if (k === 's') Sound.shop(); else if (k === '+' && n++ < 1) Sound.step(R.i % 10); }
  s.t = Math.min(R.t, R.end); hud(); s.events.length = 0; if (R.t > R.end + R.rate * 1.8) { R.over = true; R.done(); }
}

// ------------------------------------------------------------------ the clock

function hear() {
  for (const e of sim.events) {
    if (e.type === 'trip') { Sound.trip(e.shop.color); const g = sim.city.goals; if (!sim.relaxed && !bot && !day && sim.score >= g[reached]) { reached++; const m = { ...(save.best[sim.city.id] || { s: 0 }) }; save.best[sim.city.id] = { ...m, s: Math.max(m.s || 0, sim.score), w: Math.max(m.w || 0, sim.week + 1), k: Math.max(m.k || 0, reached) }; stash(); Sound.star(); toast(`<svg viewBox="0 0 24 24">${I.star}</svg>${['First', 'Second', 'Third'][reached - 1]} star: ${num(g[reached - 1])} trips`, 4); } }
    if (bot) continue; if (e.type === 'house') Sound.house(); else if (e.type === 'shop') { Sound.shop(); } else if (e.type === 'full') { Sound.alarm(); once('full', 'Too many pins are waiting there. If the red ring closes, the city stops. Get more cars to it, or clear their way.', 6); }
    else if (e.type === 'week') { stash(); if (!sim.over) setTimeout(() => sim.offer && screen === 'hud' && offer(), 350); } else if (e.type === 'over') fall();
  }
  sim.events.length = 0;
}
function frame(ms) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (ms - last) / 1000); last = ms; if (!sim || !view.scene || document.hidden) return; if (screen === 'cities' || dt <= 0) return;
  if (replay) { roll(dt); view.frame(dt); return; }
  const hold = !bot && (!$('#shade').hidden || ending), v = bot ? 1 : hold ? 0 : speed; acc += dt * v; let n = 0; sim.held = !bot && !!coach.waiting; while (acc >= STEP && n++ < 14) { sim.tick(); if (bot) bot.tick(); acc -= STEP; } if (acc > STEP) acc = 0; hear();
  if (bot) { frameTitle(); if (sim.t > DEMO[0].t + 900) title(); } else { coach.frame(dt); hud(); if (sim.t - stashed > 15) { stash(); } if (sim.version !== shown.v) { shown.v = sim.version; tools(); } if (!coach.step && sim.left('roads') < 3) once('low', 'Road is running out. Straight lines and shared streets use less, and erased road comes back to you.', 6); }
  Sound.city(bot ? .25 : clamp(sim.cars.filter((c) => c.piece).length / 45, 0, 1), sim.worst && !bot ? sim.worst : 0); view.frame(dt, v ? acc / STEP : 1, Math.max(1, v));
  tune(dt);
}
// Fewer pixels if the machine cannot keep up. A picture that moves beats one that is sharp.
let slow = 0, frames = 0; function tune(dt) { frames++; slow += dt; if (frames < 90) return; const mean = slow / frames; frames = slow = 0; if (mean > .024 && view.dpr > 1.25) { view.dpr = Math.max(1.25, view.dpr - .5); view.size(innerWidth, innerHeight, view.dpr); } }

function resize() { view.size(innerWidth, innerHeight, view.dpr); if (screen === 'title' && bot) frameTitle(); if (screen === 'hud') { inset(); if (ending && !replay && !$('#shade').hidden) room(); } view.aim(1); }
function boot() {
  try { view = new View($('#stage')); } catch (e) { console.error(e); $('#veil').innerHTML = ''; document.body.append(el('<p style="position:fixed;inset:auto 24px 50%;text-align:center;z-index:99">Cloverleaf needs WebGL, and this browser has it switched off.</p>')); return; }
  view.dpr = Math.min(devicePixelRatio || 1, 2.5); view.symbols = save.set.symbols; view.calm = matchMedia('(prefers-reduced-motion:reduce)').matches; Sound.volumes(save.set); view.size(innerWidth, innerHeight, view.dpr);
  $('#go').onclick = () => { Sound.start(); Sound.tap(); save.cur ? through(resume) : Object.keys(save.best).length ? cities() : through(() => begin(CITIES[0])); };
  $('#toCities').onclick = () => { Sound.start(); Sound.tap(); cities(); }; $('#toDaily').onclick = () => { Sound.start(); Sound.tap(); sheet(dailyCity(today()), today()); }; $('#toSet').onclick = () => { Sound.start(); settings(); };
  for (const b of document.querySelectorAll('[data-home]')) b.onclick = () => { Sound.tap(); title(); }; $('#menu').onclick = () => { Sound.tap(); pauseCard(); }; $('#fit').onclick = () => { view.zoom = 1; view.pan = { x: 0, z: 0 }; };
  for (const b of $('#speed').children) b.onclick = () => { Sound.start(); Sound.tap(); const v = +b.dataset.v; setSpeed(speed === v && v !== 1 ? 1 : v); $('#toast').classList.remove('on'); };
  const st = $('#stage'); st.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); st.addEventListener('contextmenu', (e) => e.preventDefault());
  st.addEventListener('pointerdown', () => { if (replay && !replay.over) { replay.over = true; replay.done(); } });
  st.addEventListener('wheel', (e) => { if (screen !== 'hud' || ending) return; e.preventDefault(); zoomAt(clamp(view.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016)), 1, 3.5), e.clientX, e.clientY, view.ground2(e.clientX, e.clientY)); }, { passive: false });
  for (const t of ['gesturestart', 'touchmove']) document.addEventListener(t, (e) => { if (!e.target.closest?.('#list,#card')) e.preventDefault(); }, { passive: false });
  $('#shade').addEventListener('click', (e) => { if (e.target.id === 'shade') (cardAct?.x || cardAct?.ok)?.(); });
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key.toLowerCase(); if (!$('#shade').hidden) { if (k === 'escape') (cardAct?.x || cardAct?.on || cardAct?.ok)?.(); else if (cardAct?.p0 && (k === '1' || k === '2')) cardAct['p' + (k - 1)](); return; }
    if (k === 'escape' && screen === 'cities') return title(); if (screen !== 'hud' || ending || replay) return; if (e.target.closest?.('button') && (k === ' ' || k === 'enter')) e.target.blur();
    if (k === ' ') { e.preventDefault(); setSpeed(speed ? 0 : 1); } else if (k === '1') setSpeed(1); else if (k === '2') setSpeed(2.5); else if (k === 'escape') tool !== 'road' ? choose('road') : pauseCard(); else if (k === 'e') choose(tool === 'rub' ? 'road' : 'rub'); else { const q = { r: 'road', l: 'light', o: 'ring', m: 'way' }[k]; if (q && (q === 'road' || sim.left(q) > 0)) choose(q); }
  });
  addEventListener('resize', resize); dark.addEventListener?.('change', () => save.set.night === 'auto' && relight());
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stash(); Sound.pause(); if (screen === 'hud' && !ending && !replay && $('#shade').hidden) setSpeed(0); } else { Sound.resume(); last = performance.now(); } }); addEventListener('pagehide', stash);
  $('#stage').addEventListener('webglcontextlost', (e) => e.preventDefault()); $('#stage').addEventListener('webglcontextrestored', () => sim && relight());
  title(); last = performance.now(); requestAnimationFrame(frame); (document.fonts?.ready || Promise.resolve()).then(() => setTimeout(() => $('#veil').classList.add('off'), 60));
}
boot();
globalThis.cloverleaf = { get sim() { return sim; }, get view() { return view; }, get save() { return save; }, get coach() { return coach; }, begin, resume, title, cities, sheet, setSpeed, stash, choose, Bot, Sim, CITIES, set bot(b) { bot = b; } };
