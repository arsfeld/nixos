// The page: screens, controls, and a race from the lights to the flag.
import { PLACES, CARS, LAPS, FIELD, NEED } from './data.js';
import { LOOKS } from './places.js';
import { make, long } from './events.js';
import { SEG, HALF } from './track.js';
import { Scene } from './scene.js';
import { MODELS } from './cars.js';
import { bot } from './bot.js';
import { Sound } from './audio.js';
import * as S from './save.js';
const $ = (id) => document.getElementById(id), { min, max, abs, sin, floor, round, ceil } = Math, el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
const PAINTS = ['#e8452c', '#2f74d6', '#1fa88f', '#fff3dc', '#2b2f4f'], FIELDS = ['#e23a2c', '#2f6fd6', '#ffc23a', '#2fb58a', '#f4f0e8', '#ff7a30', '#7a4fb0', '#f287a5', '#3a4068', '#8fc23f'];
const save = S.load(), sound = new Sound(); let scene; const P = globalThis.Pace || { dpr: (c) => min(devicePixelRatio || 1, c), on() {}, tick() {}, light: false };
try { scene = new Scene($('stage')); } catch (e) { $('veil').remove(); document.body.append(el('p', 'say', 'This game needs WebGL 2, which this browser does not offer.')); throw e; }
const size = () => scene.resize(P.dpr(2)); P.on(size); addEventListener('resize', size);

let screen = 'title', race, ev, track, drive, event = [0, 0], demo = true, paused = false, ended = 0, shown = {}, place = save.at[0], model = S.carOf(save), look = 0, sunH = null, spin = 0, hintAt = 0;
const ordinal = (n) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
const KIND = { race: `${LAPS} laps, ${FIELD} cars`, sun: 'Get there before sunset' }, paintOf = (i) => save.paint[CARS[i].id] || CARS[i].paint;
const medal = (m) => `<svg class="medal m${m || 0}"><use href="#i-sun"/></svg>`;

function colours(p) { const [a, b] = LOOKS[PLACES[p].id].accent; document.documentElement.style.setProperty('--a', a === '#ffffff' ? b : darker(a)); document.documentElement.style.setProperty('--b', darker(b)); }
// Signs carry cream letters, so their plates are never pale.
function darker(c) { let v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); const lum = (q) => { const [r, g, b] = q.map((x) => ((x /= 255) <= .04 ? x / 12.9 : ((x + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; }; while (lum(v) > .19) v = v.map((x) => x * .95); return `rgb(${v.map(round)})`; }

// What runs behind the menus: this place, driven by nobody in particular.
let back = null;
function backdrop(p, still = false) { const key = p + (still ? 's' : ''); if (back === key && demo) return; back = key; demo = true; const e = still ? 0 : [1, 3, 1, 1, 3, 1, 1, 3][p]; ({ T: track, race, ev } = make(p, e, CARS[model])); race.go = 0; if (still) race.cars = [race.you]; drive = bot(race, .8); scene.load(track, ev); for (let i = 0; i < (still ? 0 : 420); i++) race.step(1 / 60, drive(1 / 60)); if (still) { race.you.s = 75 * SEG; race.you.x = 0; } look = still ? .1 : .45; sunH = null; snap = 1; }
let snap = 1;
function go(s) {
  screen = s; document.body.dataset.s = s; $('sheet').hidden = true; paused = false; if (s === 'title') title(); if (s === 'places') places(); if (s === 'garage') garage(); if (s !== 'race' && s !== 'result') { sound.quiet(); sound.play('title'); }
}
function title() {
  colours(place); backdrop(place); const n = Object.keys(save.done).length, [p, e] = n ? S.next(save, save.at[0], save.at[1]) : [0, 0]; event = [p, e]; $('go').innerHTML = `<span>${n ? 'Drive on' : 'Start'}<small>${PLACES[p].name}: ${PLACES[p].events[e].name}</small></span>`;
  $('sub').textContent = n ? `${n} of 40 races done${save.long ? `, and ${save.long.toFixed(1)} km down the long road` : ''}` : 'Race round the world after the setting sun';
}
function places() {
  colours(place); backdrop(place); const Q = PLACES[place], can = S.open(save, place); $('points').textContent = S.points(save); $('pname').innerHTML = `<h2>${Q.name}</h2><p>${Q.where}</p>`; $('prev').style.visibility = place ? '' : 'hidden'; $('next').style.visibility = place < 7 ? '' : 'hidden';
  const box = $('events'); box.replaceChildren(); if (!can) { const d = el('p', '', `<svg><use href="#i-lock"/></svg><span>Opens at ${NEED[place]} points. You have ${S.points(save)}.</span>`); d.id = 'shut'; box.append(d); return; }
  Q.events.forEach((v, e) => { const d = S.got(save, place, e), b = el('button', 'ev ' + v.kind, `<b>${v.name}</b><span>${v.kind === 'duel' ? `Beat ${Q.ace}, win the ${CARS[place + 1].name}` : KIND[v.kind]}</span><i class="got">${medal(d.m)}${d.all ? `<span class="full" title="Every sun"><svg><use href="#i-sun"/></svg>All</span>` : ''}</i>`); b.onclick = () => begin(place, e); box.append(b); });
}
function garage() {
  colours(place); backdrop(place, true); const c = CARS[model], own = S.owns(save, model); $('cname').innerHTML = `<h2>${c.name}</h2><p>${c.say}</p>`; $('carp').style.visibility = model ? '' : 'hidden'; $('carn').style.visibility = model < CARS.length - 1 ? '' : 'hidden';
  const v = (x, a, b) => round(20 + 80 * (x - a) / (b - a)); $('bars').innerHTML = [['Speed', v(c.top, 138, 163)], ['Pick-up', v(c.acc, 42, 63)], ['Grip', v(c.grip, 20.1, 24.8)], ['Boost', v(c.tow, 1, 1.25)]].map(([n, x]) => `<span>${n}</span><i style="--v:${x}%"></i>`).join('');
  $('paints').replaceChildren(...[c.paint, ...PAINTS.filter((q) => q !== c.paint).slice(0, 4)].map((q) => { const b = el('button'); b.style.setProperty('--c', q); b.setAttribute('aria-label', 'Paint ' + q); b.setAttribute('aria-pressed', paintOf(model) === q); b.onclick = () => { sound.fx('tap'); save.paint[c.id] = q; S.keep(save); garage(); }; return b; })); $('paints').style.visibility = own ? '' : 'hidden';
  $('take').textContent = !own ? `Beat ${PLACES[model - 1].ace} to win it` : save.car === c.id ? 'Your car' : 'Drive this one'; $('take').disabled = !own; $('take').style.opacity = own ? 1 : .75;
}

function begin(p, e) {
  sound.start(); event = [p, e]; model = S.carOf(save); demo = false; back = null; $('veil').classList.remove('off');
  setTimeout(() => {
    const day = floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5); ({ T: track, race, ev } = p < 0 ? long(day, CARS[model]) : make(p, e, CARS[model], save.opts.hard ? .022 : 0)); scene.load(track, ev); if (p >= 0) { place = p; save.at = [p, e]; S.keep(save); } const here = track.zones[0].place; colours(here); sound.play(PLACES[here].id);
    ended = 0; look = 0; snap = 1; shown = {}; sunH = race.gateAt ? sunUp(1) : null; fxReset(); go('race'); $('count').textContent = ''; $('call').className = ''; $('hint').className = ''; hintAt = 0; $('clock').hidden = !race.gateAt; $('line').hidden = !!race.endless; $('hud').className = race.gateAt ? 'sunward' : ''; $('pos').style.visibility = race.kind === 'sun' ? 'hidden' : ''; $('suns').style.display = ''; hud(true); $('veil').classList.add('off'); last = 0;
  }, 120);
}
// With daylight left, 0 to 1, how high the sun stands.
const sunUp = (k) => -.07 + .37 * min(1, k) ** .8;

// What a result says, and what it opens.
function results() {
  const r = race; if (r.endless) { const km = r.you.s / 1000, best = km > save.long; if (best) save.long = +km.toFixed(2); S.keep(save); colours(track.zones.findLast((z) => z.from * SEG <= r.you.s).place); $('rkind').textContent = 'The long road'; $('rhead').textContent = `${km.toFixed(1)} km`; $('rmedal').innerHTML = ''; $('rline').textContent = `The sun went down after ${round(r.go)} seconds. You passed ${r.passed || 0} cars.`; $('rsuns').textContent = best ? '' : `Your best is ${save.long.toFixed(1)} km`; $('rnew').textContent = best ? 'Your furthest yet' : ''; $('rnext').textContent = 'Again'; $('rnext').onclick = () => begin(-1, 0); $('ragain').hidden = true; sound.fx(best ? 'win' : 'lose'); return go('result'); }
  const [p, e] = event, m = r.medal(), all = r.got === r.tokens.length, openBefore = PLACES.map((_, i) => S.open(save, i)), had = S.owns(save, p + 1), plus = S.record(save, p, e, { m, n: r.got, all: all && m > 0, t: r.you.done }); const news = []; if (!had && p < 8 && S.owns(save, p + 1)) news.push(`The ${CARS[p + 1].name} is yours`); PLACES.forEach((Q, i) => { if (!openBefore[i] && S.open(save, i)) news.push(`${Q.name} is open`); }); if (r.ace && m === 3 && !had) { save.car = CARS[p + 1].id; } S.keep(save);
  const Q = PLACES[p]; $('rkind').textContent = `${Q.name}: ${ev.name}`; $('rhead').textContent = r.kind === 'race' ? ordinal(r.pos) : r.kind === 'duel' ? (r.pos === 1 ? 'You won' : `${Q.ace.split(' ')[0]} won`) : r.lost ? 'Sunset' : 'Made it'; $('rmedal').innerHTML = medal(m);
  const clock = (t) => `${floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`; $('rline').textContent = r.kind === 'sun' ? (r.lost ? `${max(.1, (r.total - r.you.s) / 1000).toFixed(1)} km short` : `${r.sun.toFixed(1)} seconds of daylight left`) + (m < 3 && !r.lost ? '. Seven for gold' : '') : clock(r.you.done) + (r.kind === 'race' && !m ? '. Top six for a medal' : r.kind === 'duel' && r.pos > 1 ? `, ${max(.1, (r.ace.s - r.you.s) / r.par).toFixed(1)} s behind` : '');
  $('rsuns').textContent = all ? 'Every sun collected' : `${r.got} of ${r.tokens.length} suns`; $('rnew').innerHTML = [plus ? `+${plus} point${plus > 1 ? 's' : ''}` : '', ...news].filter(Boolean).join('<br>'); const to = S.next(save, p, e), again = !m; $('rnext').textContent = again ? 'Try again' : `Next: ${PLACES[to[0]].events[to[1]].name}`; $('rnext').onclick = () => (again ? begin(p, e) : begin(...to)); $('ragain').hidden = again; model = S.carOf(save); colours(p); go('result'); sound.fx(m ? 'win' : 'lose');
}

// Controls. The car keeps its own foot down; you steer, brake and boost.
const keys = new Set(), fingers = new Map(), input = { steer: 0, brake: false, boost: false }; const LEFT = ['ArrowLeft', 'KeyA'], RIGHT = ['ArrowRight', 'KeyD'], BRAKE = ['ArrowDown', 'KeyS'], BOOST = ['Space', 'ArrowUp', 'KeyW', 'ShiftLeft', 'ShiftRight', 'Enter'], any = (l) => l.some((k) => keys.has(k));
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return; sound.start(); document.body.classList.remove('touch'); if (e.target.type === 'range' && e.code !== 'Escape') return; if (e.code === 'Escape' || e.code === 'KeyP') { if (!$('sheet').hidden) return shut(); if (screen === 'race') return e.repeat || sheet(true); if (screen !== 'title') return go('title'); } if (screen === 'race' && $('sheet').hidden) { if (/^(Arrow|Space|Enter)/.test(e.code)) e.preventDefault(); if (e.code === 'KeyR' && !e.repeat) return begin(...event); keys.add(e.code); return; }
  const step = e.code === 'ArrowLeft' ? -1 : e.code === 'ArrowRight' ? 1 : 0; if (step && $('sheet').hidden) { if (screen === 'places') turn(step); if (screen === 'garage') pick(step); } if (e.code === 'Enter' && e.target === document.body && !e.repeat) { if (screen === 'title') begin(...event); if (screen === 'result') $('rnext').click(); }
}); addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); fingers.clear(); if (screen === 'race' && !ended && race.go > -3) sheet(true); });
const pads = [...document.querySelectorAll('.pad')]; $('pads').style.pointerEvents = 'none';
// A thumb may slide from one pad to another, and just outside one still counts.
function touch(e) { if (screen !== 'race' || paused) return; const x = e.clientX, y = e.clientY; let best = null, d = 34; for (const p of pads) { const r = p.getBoundingClientRect(), q = max(r.left - x, x - r.right, r.top - y, y - r.bottom); if (q < d) { d = q; best = p.dataset.k; } } fingers.set(e.pointerId, best); }
addEventListener('pointerdown', (e) => { sound.start(); if (e.pointerType !== 'mouse') document.body.classList.add('touch'); if (e.target.closest('button,#sheet')) return; touch(e); }); addEventListener('pointermove', (e) => { if (fingers.has(e.pointerId)) touch(e); }); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => fingers.delete(e.pointerId)); addEventListener('contextmenu', (e) => e.preventDefault()); if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch');
let padWas = {};
function read() {
  const f = new Set(fingers.values()); let s = (any(RIGHT) || f.has('right') ? 1 : 0) - (any(LEFT) || f.has('left') ? 1 : 0), br = any(BRAKE) || f.has('brake'), bo = any(BOOST) || f.has('boost');
  for (const g of navigator.getGamepads?.() || []) { if (!g) continue; const b = (i) => !!g.buttons[i]?.pressed, x = g.axes[0] || 0; if (abs(x) > .14) s = max(-1, min(1, (x - .14 * Math.sign(x)) / .8)); if (b(14)) s = -1; if (b(15)) s = 1; br ||= b(1) || b(6) || b(4); bo ||= b(0) || b(2) || b(5) || b(7); const now = { start: b(9), a: b(0), l: b(14), r: b(15) }; if (now.start && !padWas.start) screen === 'race' ? ($('sheet').hidden ? sheet(true) : shut()) : 0; if (now.a && !padWas.a && screen !== 'race') { sound.start(); if (screen === 'title') begin(...event); else if (screen === 'result') $('rnext').click(); } padWas = now; }
  input.steer = s; input.brake = br; input.boost = bo; for (const p of pads) p.classList.toggle('on', f.has(p.dataset.k));
}

const back2 = () => go('title'), turn = (d) => { const p = max(0, min(7, place + d)); if (p !== place) { place = p; sound.fx('tap'); veil(places); } }, pick = (d) => { model = max(0, min(CARS.length - 1, model + d)); sound.fx('tap'); garage(); };
function veil(f) { $('veil').style.transitionDuration = '.1s'; $('veil').classList.remove('off'); setTimeout(() => { f(); $('veil').style.transitionDuration = ''; $('veil').classList.add('off'); }, 110); }
function sheet(inRace) { paused = screen === 'race'; $('sht').textContent = inRace ? 'Paused' : 'Settings'; $('inrace').hidden = !inRace; $('close').hidden = !!inRace; $('keys').textContent = document.body.classList.contains('touch') ? 'The car drives itself forward. Steer with your left thumb, and brake and boost with your right.' : 'Steer with the left and right arrows or A and D. Down brakes, space boosts, R starts again. Gamepads work too.'; for (const k of ['music', 'sound']) $(k).value = save.opts[k]; for (const k of ['hard', 'calm']) $(k).checked = save.opts[k]; $('sheet').hidden = false; if (paused) sound.quiet(); (inRace ? $('resume') : $('close')).focus({ preventScroll: true }); }
function shut() { $('sheet').hidden = true; paused = false; last = 0; keys.clear(); S.keep(save); }
for (const k of ['music', 'sound']) $(k).oninput = (e) => { save.opts[k] = +e.target.value; sound.set(save.opts.music / 100, save.opts.sound / 100); }; for (const k of ['hard', 'calm']) $(k).onchange = (e) => { save.opts[k] = e.target.checked; S.keep(save); };
sound.set(save.opts.music / 100, save.opts.sound / 100);
document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { sound.start(); sound.fx('tap'); } }, true);
$('go').onclick = () => begin(...event); $('toPlaces').onclick = () => go('places'); $('toLong').onclick = () => begin(-1, 0); $('toGarage').onclick = () => go('garage'); document.querySelectorAll('[data-back]').forEach((b) => b.onclick = back2); document.querySelectorAll('[data-sheet]').forEach((b) => b.onclick = () => sheet(false)); document.querySelector('[data-garage]').onclick = () => go('garage');
$('prev').onclick = () => turn(-1); $('next').onclick = () => turn(1); $('carp').onclick = () => pick(-1); $('carn').onclick = () => pick(1); $('take').onclick = () => { if (S.owns(save, model)) { save.car = CARS[model].id; S.keep(save); garage(); } }; $('pause').onclick = () => sheet(true); $('resume').onclick = shut; $('close').onclick = shut; $('restart').onclick = () => { shut(); begin(...event); }; $('quit').onclick = () => { shut(); veil(() => go(event[0] < 0 ? 'title' : 'places')); }; $('ragain').onclick = () => begin(...event); $('rmap').onclick = () => veil(() => go('places'));
document.addEventListener('visibilitychange', () => { sound.sleep(document.hidden); if (document.hidden && screen === 'race' && !ended) sheet(true); last = 0; });

// The figures on the glass: written only when they change.
const put = (id, v, f) => { if (shown[id] !== v) { shown[id] = v; f(v); } };
function hud() {
  const r = race, y = r.you; if (r.kind !== 'sun') { const n = y.done ? r.pos : r.rank(), was = shown.pos; put('pos', n, (v) => { $('pos').firstElementChild.textContent = v; $('pos').lastElementChild.textContent = '/' + (r.kind === 'race' ? FIELD : 2); if (was > v) { $('pos').classList.remove('up'); void $('pos').offsetWidth; $('pos').classList.add('up'); } }); }
  put('lap', r.endless ? (y.s / 1000).toFixed(1) + ' km' : r.kind === 'sun' ? max(0, (r.total - y.s) / 1000).toFixed(1) + ' km' : `Lap ${min(r.laps, (r.lap || 0) + 1)}/${r.laps}`, (v) => { $('lap').textContent = v; }); put('suns', r.endless ? r.got : `${r.got}/${r.tokens.length}`, (v) => { $('suns').lastElementChild.textContent = v; });
  put('speed', round(y.v * 2.35), (v) => { $('speed').firstElementChild.textContent = v; }); const cells = $('boost').children; for (let i = 0; i < 3; i++) put('b' + i, round(max(0, min(1, y.charge - i)) * 20) / 20, (v) => { cells[i].style.setProperty('--v', v); cells[i].classList.toggle('full', v >= 1); }); put('ready', y.charge >= 1 || y.boost > 0, (v) => pads[3].classList.toggle('ready', v));
  if (r.gateAt) { put('clock', ceil(r.sun), (v) => { $('clock').textContent = v; if (v <= 5 && v > 0 && r.go > 0 && !y.done) sound.fx('low'); }); put('low', r.sun < 6, (v) => $('clock').classList.toggle('low', v)); }
  if (!r.endless) put('line', floor(performance.now() / 90), () => { const g = $('line').getContext('2d'), X = (s) => 14 + 452 * max(0, min(1, s / r.total)); g.clearRect(0, 0, 480, 28); g.fillStyle = '#1d1838a0'; g.fillRect(12, 11, 456, 6); g.fillStyle = '#fff6e4'; for (let i = 1; i < (r.gateAt ? 5 : r.laps); i++) g.fillRect(X(r.gateAt ? r.gateAt[i - 1] : i * track.L) - 1, 7, 3, 14); const dot = (s, q, c) => { g.beginPath(); g.arc(X(s), 14, q, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 2; g.strokeStyle = '#1d1838'; g.stroke(); }; for (const c of r.cars) if (!c.traffic && c !== y) dot(c.s, 5, c.paint || '#fff'); dot(y.s, 9, '#ffc93c'); });
}
const say = (t) => { const c = $('call'); c.textContent = t; c.className = ''; void c.offsetWidth; c.className = 'on'; };
function hint(k, t, f) { if (save.seen[k] || hintAt > 0) return; save.seen[k] = 1; S.keep(save); $('hint').textContent = t; $('hint').className = 'on'; hintAt = f || 4.5; }
let counted = 9, tow = 0, dust = 0; const fxReset = () => { counted = 9; tow = 0; dust = 0; scene.cam.shake = 0; };
const buzz = (n) => { try { navigator.vibrate?.(n); } catch {} };
function events() {
  const y = race.you; for (const f of race.fx) {
    if (f.k === 'go') { $('count').textContent = 'Go!'; repop(); sound.fx('count', 1); } else if (f.k === 'token') { sound.fx('token', f.n); for (let i = 0; i < 5; i++) scene.puff(y.s + 2, y.x + (i - 2) * .35, 1.2, y.v * .96, (i - 2) * 1.6, 3.4, .32, .4, '#ffe08a'); }
    else if (f.k === 'boost') { sound.fx('boost'); buzz(30); scene.cam.shake = max(scene.cam.shake, .75); } else if (f.k === 'bump') { sound.fx('bump', f.v); scene.cam.shake = min(1, .35 + f.v * .03); buzz(40); for (let i = 0; i < 4; i++) scene.puff(y.s + (f.rear ? 2.4 : 0), y.x + (i - 1.5) * .5, .7, y.v, (i - 1.5) * 3, 2.5, .28, .35, '#fff1c0'); }
    else if (f.k === 'wall') { sound.fx('wall'); scene.cam.shake = 1; buzz(90); for (let i = 0; i < 8; i++) scene.puff(y.s + 1, y.x, .8, y.v * .7, -Math.sign(y.x) * (1 + i), 3, .7, .6, '#d9cdb8'); } else if (f.k === 'pass') { sound.fx(f.shave ? 'shave' : 'pass'); if (f.shave) hint('shave', 'Close passes fill your boost'); }
    else if (f.k === 'land') { if (f.v > .25) { sound.fx('land'); buzz(35); scene.cam.shake = max(scene.cam.shake, min(1, .4 + f.v)); for (const q of [-1, 1]) for (let i = 0; i < 3; i++) scene.puff(y.s - 1, y.x + q * .9, .2, y.v * .8, q * (2 + i * 2), 1.6, .8, .45, '#e9e4ea'); } }
    else if (f.k === 'lap') { sound.fx('lap'); say(f.n === race.laps ? 'Last lap' : `Lap ${f.n}`); } else if (f.k === 'gate') { sound.fx('gate'); say(`+${round(f.add)} seconds of sun`); } else if (f.k === 'finish' || f.k === 'sunset') { ended = .001; say(f.k === 'sunset' ? 'Sunset' : race.kind === 'sun' ? 'Made it!' : race.pos === 1 ? 'First!' : ordinal(race.pos)); sound.fx(f.k === 'sunset' ? 'low' : 'gate'); sunH = f.k === 'sunset' ? sunH : sunH; }
  } race.fx.length = 0;
}
const repop = () => { const c = $('count'); c.className = ''; void c.offsetWidth; c.className = 'pop'; };

// One frame: move the race on, then draw it from behind the car.
let last = 0;
function frame(t) {
  requestAnimationFrame(frame); const raw = last ? (t - last) / 1000 : 0; last = t; if (raw) P.tick(raw); let dt = min(raw, .1); if (paused || !race) dt = 0; const y = race.you, garageUp = screen === 'garage', racing = !demo;
  if (dt && !garageUp) { if (racing) read(); for (let left = dt; left > 1e-5;) { const h = min(left, 1 / 60); race.step(h, racing ? input : drive(h)); left -= h; } if (demo) { race.fx.length = 0; if (race.over) { back = null; backdrop(place); } } else events(); }
  if (racing && !ended && race.go < 0) { const n = ceil(-race.go); if (n < counted && n <= 3) { counted = n; $('count').textContent = n; repop(); sound.fx('count'); } }
  if (racing && dt) {
    if (ended) { ended += dt; if (ended > 2.3 && screen === 'race') results(); } if (hintAt > 0) { hintAt -= dt; if (hintAt <= 0) $('hint').className = ''; }
    const tch = document.body.classList.contains('touch'); if (race.go > .8 && !ended) { hint('steer', tch ? 'Steer with the arrows on the left. The car does the rest' : 'Steer with the left and right arrows. The car does the rest', 5); if (race.go > 9 && y.charge >= 1) hint('boost', tch ? 'Tap Boost on a straight' : 'Press space on a straight to boost'); if (y.slip > .3 && (tow += dt) > .3) hint('tow', 'Tuck in behind a car to fill your boost'); if (race.gateAt && race.go > 1) hint('sun', 'The sun is your clock. Every gate lifts it again'); if (y.hard > 1.05) hint('brake', tch ? 'Too fast for the bend! Hold Brake' : 'Too fast for the bend! Hold the down arrow'); }
    const top = y.top * 1.3; if (screen === 'race') sound.drive(y.v, top, { boost: y.boost > 0, rough: y.off, hard: y.hard * (y.v > 60 ? 1 : 0), idle: race.go < 0, rev: race.go > -2.4 && race.go < 0 ? .5 + .4 * sin(race.go * 9) : 0 }); else sound.quiet();
    dust += dt; if (dust > .05 && y.v > 18 && !P.light || dust > .1) { dust = 0; const look = LOOKS[PLACES[track.zones.findLast((z) => z.from * SEG <= (track.loop ? 0 : y.s)).place].id]; if (y.off || abs(y.x) > HALF) for (const q of [-.8, .8]) scene.puff(y.s - 2, y.x + q, .2, y.v * .55, (Math.random() - .5) * 2, 2.2, .9, .55, look.ground[1]); else if (!y.air && (y.hard > .8 && y.v > 70 || y.brake && y.v > 50)) for (const q of [-.8, .8]) scene.puff(y.s - 2, y.x + q, .15, y.v * .6, 0, 1.2, .6, .4, '#e9e4ea'); else if (ev.wet && y.v > 40) for (const q of [-.8, .8]) scene.puff(y.s - 2.2, y.x + q, .2, y.v * .7, q, 1.8, .5, .3, '#cfe0e0'); }
  }
  // The light follows the race; against the sun, it follows the sun.
  if (racing) { const k = race.gateAt ? 1 - min(1, race.sun / race.full) : min(1, y.s / race.total); look += (k - look) * (race.gateAt ? min(1, dt * 1.6) : 1); if (race.gateAt) { const h = race.lost ? -.1 : sunUp(race.sun / race.full); sunH += (h - sunH) * min(1, dt * 1.6); } }
  if (garageUp) { spin += dt * .7; }
  const roll = (c) => c.steer * .09, yaw = (c) => c.steer * (c === y ? .27 : .2), L = track.L, pre = racing && race.go < 0 && !ended ? (-race.go / 3.2) ** 2 : 0, out = ended ? min(1, ended / 2) : 0;
  const cars = race.cars.map((c, i) => { if (c === y) return { s: c.s, x: garageUp && innerHeight <= 460 ? -1.9 : c.x, model: CARS[model].id, paint: paintOf(model), yaw: garageUp ? spin : yaw(c), roll: garageUp ? 0 : roll(c), pitch: garageUp ? 0 : c.air ? -.07 : c.brake ? .03 : c.boost > 0 ? -.05 : 0, h: c.h + (c.off && c.v > 10 ? abs(sin(t * .05)) * .09 : 0), boost: c.boost > 0, brake: !!c.brake }; c.paint ||= c.ace ? CARS[event[0] + 1]?.paint || '#fff' : FIELDS[floor(c.tint * 9.99)]; c.model ||= c.ace ? CARS[event[0] + 1]?.id || 'swallow' : c.traffic ? MODELS[9 + floor(c.kind * 2)] : MODELS[floor(c.kind * 8.99)]; return { s: c.s, x: c.x, h: c.h, model: c.model, paint: c.paint, yaw: yaw(c), roll: roll(c), boost: c.boost > 0 }; });
  const tokens = []; for (const k of race.tokens) if (k.on) { const s = track.loop ? k.s + L * max(0, ceil((y.s - 8 - k.s) / L)) : k.s; if (s > y.s - 8 && s < y.s + 420 && s < race.total) tokens.push({ s, x: k.x }); }
  const here = PLACES[track.zones.findLast((z) => z.from * SEG <= (track.loop ? 0 : y.s)).place].id;
  scene.draw({ s: y.s, x: y.x, v: garageUp ? 0 : y.v, dt, look: garageUp ? .1 : look, sunH: racing && race.gateAt ? sunH : undefined, cars, tokens: garageUp ? [] : tokens, gates: (race.gateAt || []).filter((g) => g > y.s - 10 && g < y.s + 780), boost: y.boost > 0, lean: garageUp ? 0 : y.steer, up: y.h, off: y.off, calm: save.opts.calm, flies: LOOKS[here].flies && scene.now?.night > .6, back: pre * 9 + out * 5 - (garageUp ? 1.6 : 0), high: pre * 5 + out * 1.6 - (garageUp ? .7 : 0), pitch: -pre * .12 - (garageUp ? .05 : 0), snap }, dt); snap = 0;
  if (racing && screen === 'race') hud();
}
size(); go('title'); $('veil').classList.add('off'); requestAnimationFrame(frame);
globalThis.westbound = { get race() { return race; }, get scene() { return scene; }, save, begin, go, results, bot, set(f) { drive = f; }, input }; // for trying things from the console
