// Hairpin: screens, camera, controls and what happens when. The racing is in sim.js, the places
// in world.js, the cars in cars.js.
import { THREE } from './look.js';
import { TRACKS, PLACES, EVENTS } from './tracks.js';
import { Race, MODE, CARS, TRAFFIC, RUSH, OUT_EVERY, TANK, DT, HALF, WALL, buildTrack, dailyTrack, drive, road, makeCar, clamp, wrap, rng } from './sim.js';
import { buildWorld, LOOKS } from './world.js';
import { carModel, poseCar, PAINTS } from './cars.js';
import { makeFx } from './fx.js';
import { Snd } from './audio.js';

const $ = (id) => document.getElementById(id), B = document.body, { min, max, abs, sin, cos, round, floor, hypot, PI } = Math;
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
const STAR = (on, c = '') => `<svg class="st ${on ? '' : 'no'} ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.800l3.1 6.7 7.3.9-5.4 5 1.4 7.200L12 18l-6.4 3.600L7 14.400l-5.4-5 7.3-.900z"/></svg>`;
const fmt = (t) => { const c = round(t * 100), m = floor(c / 6000), s = (c % 6000) / 100; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; }, ORD = ['', 'st', 'nd', 'rd', 'th', 'th', 'th'];
const touchy = matchMedia('(pointer: coarse)').matches, still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- the save: one localStorage key, kept in step between browsers by the games site
const KEY = 'hairpin.v1';
const save = { done: {}, car: 'pip', paint: {}, daily: {}, days: 0, seen: {}, opt: { music: 60, sound: 80, help: true, slide: false, calm: still } };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) Object.assign(save, s, { opt: { ...save.opt, ...s.opt } }); } catch {}
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };
const starsOf = (id) => save.done[id]?.s || 0, total = () => EVENTS.reduce((n, e) => n + starsOf(e.id), 0), inPlace = (p) => EVENTS.filter((e) => e.place === p);
const placeOpen = (p) => total() >= PLACES[p].need, eventOpen = (e) => placeOpen(e.place) && e.n < 2 + inPlace(e.place).filter((q) => starsOf(q.id)).length;
const carOpen = (c) => total() >= c.need, myCar = () => CARS.find((c) => c.id === save.car && carOpen(c)) || CARS[0], paintOf = (id) => PAINTS[save.paint[id] ?? { pip: 0, dora: 1, mule: 2, kite: 3, wasp: 4, baron: 7, comet: 6 }[id] ?? 0][0];
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, dayNo = (s) => round(Date.parse(s + 'T00:00:00Z') / 864e5);
function nextEvent() { return EVENTS.find((e) => !starsOf(e.id) && eventOpen(e)) || EVENTS.find((e) => starsOf(e.id) < 3 && eventOpen(e)) || EVENTS[0]; }

// ---- rivals
const DRIVERS = [['Moss', 'pip', 2], ['Beppe', 'dora', 0], ['Hanneke', 'mule', 5], ['Rooster', 'kite', 1], ['Aiko', 'wasp', 3], ['Lars', 'baron', 6], ['Mei', 'pip', 4], ['Tilda', 'dora', 7]];
const BOSS = [['baron', '#ffc234'], ['kite', '#ff8650'], ['wasp', '#2c9c9a'], ['baron', '#e2472f'], ['comet', '#eaf3fb'], ['comet', '#35e0d0']];
const spec = (id) => CARS.find((c) => c.id === id);
export function rivalsFor(e) {
  const r = rng(e.id * 53 + 9), level = e.place * 6 + e.n;
  // rivals share one kind of machine underneath, so that the field stays close; the shell is theirs
  if (e.mode === 'duel') { const [id, tint] = BOSS[e.place]; return [{ name: PLACES[e.place].boss, spec: { ...CARS[0], id, speed: 49.6 + e.place * .8 }, tint, pace: .835 + e.place * .012 }]; }
  const pool = [...DRIVERS]; for (let i = pool.length - 1; i > 0; i--) { const j = floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, 5).map(([name, id, p], i) => ({ name, spec: { ...CARS[0], id, speed: 49 + e.place * .7 }, tint: PAINTS[p][0], pace: .84 + level * .0026 - i * .021 }));
}
// How long a tidy driver takes, which the medals are set from.
const pars = {};
export function parFor(key, T, laps, grip, place) { return (pars[key] ||= (() => { const c = { ...CARS[0], speed: 49 + place * .6, grip: 1 + place * .015 }, R = new Race(T, { mode: 'time', laps, grip, player: { spec: c } }), keys = {}; R.go(); while (R.state === 'go' && R.t < 300) { R.step(drive(T, R.you, null, { grip, keys, nerve: .97 })); R.events.length = 0; } return R.t; })()); }
export const MEDAL = [1.35, 1.2, 1.1]; // one, two and three stars, as multiples of that time
const RUSHES = [6, 8, 10];
export const rushGoals = (e) => RUSHES.map((n) => n + floor(e.place / 2));

// ---- renderer
let renderer, scene, cam, fx, world = null, race = null, models = [], T = null, W = 1, H = 1, screen = 'title', now = 0, acc = 0, paused = false, ev = null, par = 0, ghost = null, tape = null, low = false, dpr = 1;
function initGL() {
  renderer = new THREE.WebGLRenderer({ canvas: $('stage'), antialias: true, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  low = touchy && (navigator.hardwareConcurrency || 8) <= 4; dpr = min(devicePixelRatio || 1, touchy ? 2 : 2); scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(60, 1, .3, 3000); fx = makeFx(scene); size(); addEventListener('resize', size);
}
function size() { W = innerWidth; H = innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); }

let built = '';
function load(place, key, def) {
  if (built === place + key) return; built = place + key; if (world) { scene.remove(world.group); world.dispose(); }
  T = buildTrack(def || TRACKS[key]); world = buildWorld(T, place, { low }); scene.add(world.group); fx.place(place); renderer.shadowMap.needsUpdate = true; drawMap();
}
function setCars() { for (const m of models) { scene.remove(m.g); m.dispose(); } models = race.cars.map((c, i) => { const paint = c.traffic ? PAINTS[[4, 0, 2, 1, 6, 5][c.tint]][0] : c.tint, m = carModel(c.spec.id, paint, c.you ? 7 : (i * 3 + 2) % 10); scene.add(m.g); m.car = c; return m; }); if (ghost) { ghost.m = carModel(myCar().id, '#fff2dc', 0); ghost.m.g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.material = ghostMat; } }); scene.add(ghost.m.g); models.push(ghost.m); } }
const ghostMat = new THREE.MeshBasicMaterial({ color: '#fff7e8', transparent: true, opacity: .3, depthWrite: false });

// ---- ghosts: where the car was, five times a second, as distance round the lap and across the road
const packGhost = (a) => { const b = new Uint8Array(a.length * 3); a.forEach(([s, l], i) => { const q = round(s * 65535); b[i * 3] = q >> 8; b[i * 3 + 1] = q & 255; b[i * 3 + 2] = clamp(round(l * 11) + 128, 0, 255); }); let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s); };
const readGhost = (g) => { try { const s = atob(g), o = []; for (let i = 0; i + 2 < s.length; i += 3) o.push([((s.charCodeAt(i) << 8) | s.charCodeAt(i + 1)) / 65535, (s.charCodeAt(i + 2) - 128) / 11]); return o.length > 4 ? { a: o } : null; } catch { return null; } };
function poseGhost(t) {
  const a = ghost.a, u = t * 5, i = min(a.length - 2, floor(u)), f = min(1, u - i); ghost.m.g.visible = u < a.length - 1; const at = (k) => { const q = road(T, a[k][0] * T.L, {}); return [q.x - sin(q.th) * a[k][1], q.y, q.z + cos(q.th) * a[k][1]]; }, p = at(i), q = at(i + 1);
  ghost.m.g.position.set(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f); const th = -Math.atan2(q[2] - p[2], q[0] - p[0]); if (hypot(q[0] - p[0], q[2] - p[2]) > .2) ghost.h = ghost.h === undefined ? th : ghost.h + wrap(th - ghost.h) * .2; ghost.m.g.rotation.y = ghost.h || 0;
}

// ---- camera
const eye = new THREE.Vector3(), look = new THREE.Vector3(), tmp = new THREE.Vector3(), Q = {}; let yaw = 0, shake = 0, fov = 60, shot = null, zoom = 0, orbit = 0, dolly = 0;
function snapCam() { yaw = race.you ? race.you.psi : 0; shot = null; }
function chase(c, dt, x, z) {
  const tall = W / H < .85, sp = c.v / 52, k = 1 - Math.exp(-dt * (5.4 + sp * 2)); yaw = wrap(yaw + wrap(c.psi + c.st * .05 - yaw) * k); zoom += ((c.kick > 0 || c.boost > 0 ? 1 : 0) - zoom) * min(1, dt * 5);
  const d = (tall ? 9.8 : 7.6) - zoom * .5 + sp * .5, h = tall ? 5 : 3.35; eye.set(x - cos(yaw) * d, c.y + h, z - sin(yaw) * d);
  road(T, c.s - d, Q); eye.y = max(eye.y, Q.y + h * .72, world.heightAt(eye.x, eye.z) + 1.6);
  const a = tall ? 12 : 11; look.set(x + cos(yaw) * a, c.y + (tall ? .2 : 1.15), z + sin(yaw) * a); road(T, c.s + a, Q); look.y += clamp(Q.y - c.y, -4, 5) * .75;
  const f = (tall ? 68 : 56) + (save.opt.calm ? 0 : sp * 7 + zoom * 9); fov += (f - fov) * min(1, dt * 6);
  shake = max(0, shake - dt * 2.6); if (shake > 0 && !save.opt.calm) { const q = shake * shake * .5; eye.x += sin(now * 71) * q; eye.y += sin(now * 83) * q; }
}
function trackside(c, dt) { // the television view: a fixed camera that follows the car past
  if (!shot || hypot(c.x - shot.x, c.z - shot.z) > shot.far || now > shot.end) {
    const kind = floor(Math.random() * 3), i = (c.i + (kind === 0 ? 26 : 34)) % T.N, s = Math.random() < .5 ? -1 : 1, o = kind === 0 ? 5 : WALL - .9; const x = T.x[i] - T.tz[i] * o * s, z = T.z[i] + T.tx[i] * o * s; shot = { kind, x, z, y: max(T.y[i], world.heightAt(x, z)) + [1.1, 3.6, 7][kind], far: kind === 0 ? 74 : 92, end: now + 5.5, first: true };
  }
  if (shot.kind === 2 && screen !== 'result') { chase(c, dt, c.x, c.z); eye.set(c.x + cos(c.psi - .8) * 7.5, c.y + 2, c.z + sin(c.psi - .8) * 7.5); eye.y = max(eye.y, world.heightAt(eye.x, eye.z) + 1); look.set(c.x + cos(c.psi) * -2, c.y + .9, c.z + sin(c.psi) * -2); fov = 50; return; }
  eye.set(shot.x, shot.y, shot.z); tmp.set(c.x, c.y + .9, c.z); if (shot.first) look.copy(tmp); else look.lerp(tmp, min(1, dt * 14)); shot.first = false; const d = eye.distanceTo(tmp), f = clamp(1150 / max(d, 12), 22, 58); fov += (f - fov) * (d > 90 ? 1 : min(1, dt * 8));
}

// ---- controls
const held = new Set(), fingers = new Map(); let wantBoost = false, slideX = 0, hot = 0;
const keyOf = { arrowleft: 'l', a: 'l', arrowright: 'r', d: 'r', arrowdown: 'b', s: 'b' };
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key.toLowerCase(); Snd.init();
  if (k === 'escape' || (k === 'p' && screen === 'race')) { if (!$('sheet').hidden) return sheet(false); if (screen === 'race') return sheet(true); if (screen !== 'title') return go(screen === 'garage' ? cameFrom : 'title'); return; }
  if (screen === 'race' && $('sheet').hidden) { if (keyOf[k]) { held.add(keyOf[k]); B.classList.remove('tch'); e.preventDefault(); } else if ([' ', 'shift', 'arrowup', 'w', 'x'].includes(k)) { if (!e.repeat) wantBoost = true; e.preventDefault(); } if (!e.repeat) skipIntro(); }
  else if (screen === 'garage' && $('sheet').hidden) { if (k === 'arrowleft') turnCar(-1); if (k === 'arrowright') turnCar(1); } else if (screen === 'places' && $('sheet').hidden) { if (k === 'arrowleft') hop(-1); if (k === 'arrowright') hop(1); }
});
addEventListener('keyup', (e) => { const k = keyOf[e.key.toLowerCase()]; if (k) held.delete(k); }); addEventListener('blur', () => { held.clear(); fingers.clear(); });
function bindTouch() {
  const t = $('touch'); t.addEventListener('pointerdown', (e) => { Snd.init(); if (e.pointerType !== 'mouse') B.classList.add('tch'); skipIntro(); fingers.set(e.pointerId, { x: e.clientX, x0: e.clientX }); try { t.setPointerCapture(e.pointerId); } catch {} e.preventDefault(); });
  t.addEventListener('pointermove', (e) => { const f = fingers.get(e.pointerId); if (!f) return; f.x = e.clientX; const R = min(70, W * .16); if (f.x - f.x0 > R) f.x0 = f.x - R; if (f.x0 - f.x > R) f.x0 = f.x + R; });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) t.addEventListener(n, (e) => fingers.delete(e.pointerId));
  $('boost').addEventListener('pointerdown', (e) => { Snd.init(); wantBoost = true; skipIntro(); e.preventDefault(); }); $('boost').addEventListener('click', (e) => { if (e.detail === 0) wantBoost = true; });
}
function input() {
  let l = held.has('l'), r = held.has('r'), brake = held.has('b'), steer = 0;
  if (save.opt.slide && fingers.size) { const f = fingers.values().next().value; steer = clamp((f.x - f.x0) / min(58, W * .13), -1, 1); steer = Math.sign(steer) * max(0, abs(steer) - .08) / .92; if (fingers.size > 1) brake = true; }
  else for (const f of fingers.values()) f.x < W / 2 ? (l = true) : (r = true);
  if (l && r) brake = true; else if (l || r) steer = l ? -1 : 1; $('race').querySelector('.pad.l').classList.toggle('on', l); $('race').querySelector('.pad.r').classList.toggle('on', r);
  const o = { steer, brake, boost: wantBoost, help: save.opt.help }; wantBoost = false; return o;
}

// ---- words on screen
function pop(t, c, small) { const p = el('p', small ? 's' : ''); p.textContent = t; if (c) p.style.setProperty('--c', c); const b = $('pop'); b.replaceChildren(p); setTimeout(() => p.remove(), 1200); }
let noteT = 0; const note = (t, hotq, hold) => { const n = $('note'); if (n.textContent !== t) n.textContent = t; n.className = 'on' + (hotq ? ' hot' : ''); noteT = hold || .1; };
const LESSONS = [
  ['steer', () => B.classList.contains('tch') ? (save.opt.slide ? 'Slide a thumb left or right to steer. The car drives itself forward.' : 'Hold the left or right side to steer. The car drives itself forward.') : 'Steer with the left and right arrows. The car drives itself forward.', (y) => race.t > 1.2],
  ['apex', () => 'Clip the inside of a corner and you earn boost.', (y) => race.t > 9],
  ['boost', () => B.classList.contains('tch') ? 'Tap Boost on a straight.' : 'Press space to boost on a straight.', (y) => y.tank >= 1 && race.t > 16 && abs(T.k[y.i]) < .004],
  ['draft', () => 'Sit right behind a rival: their slipstream pulls you along.', (y) => race.mode === 'race' && race.t > 26 && race.cars.some((c) => c !== y && c.prog - y.prog > 4 && c.prog - y.prog < 30)],
]; let lesson = 0;
function coach(dt) { const c = $('coach'); if (lesson > 0) { lesson -= dt; if (lesson <= 0) { c.classList.remove('on'); lesson = -2.5; } return; } if (lesson < 0) { lesson = min(0, lesson + dt); return; } if (race.state !== 'go') return; for (const [k, t, when] of LESSONS) if (!save.seen[k]) { if (when(race.you)) { c.textContent = t(); c.classList.add('on'); lesson = 4.2; save.seen[k] = 1; store(); } return; } }

// ---- the little map
let mapK = 1, mapX = 0, mapZ = 0, mapBase = null;
function drawMap() {
  const c = document.createElement('canvas'); c.width = c.height = 240; const g = c.getContext('2d'); let a = 1e9, b = -1e9, d = 1e9, e = -1e9; for (let i = 0; i < T.N; i++) { a = min(a, T.x[i]); b = max(b, T.x[i]); d = min(d, T.z[i]); e = max(e, T.z[i]); }
  mapK = 204 / max(b - a, e - d); mapX = 120 - (a + b) / 2 * mapK; mapZ = 120 - (d + e) / 2 * mapK; g.lineJoin = g.lineCap = 'round'; const path = () => { g.beginPath(); for (let i = 0; i < T.N; i += 2) g.lineTo(T.x[i] * mapK + mapX, T.z[i] * mapK + mapZ); g.closePath(); }; g.strokeStyle = '#2b2238cc'; g.lineWidth = 17; path(); g.stroke(); g.strokeStyle = '#fff2dc'; g.lineWidth = 8; path(); g.stroke(); const x = T.x[0] * mapK + mapX, z = T.z[0] * mapK + mapZ; g.strokeStyle = '#ee5a44'; g.lineWidth = 7; g.beginPath(); g.moveTo(x - T.tz[0] * -11, z + T.tx[0] * -11); g.lineTo(x - T.tz[0] * 11, z + T.tx[0] * 11); g.stroke(); mapBase = c;
}
function dots() { const g = $('map').getContext('2d'); g.clearRect(0, 0, 240, 240); g.drawImage(mapBase, 0, 0); const dot = (x, z, r, c) => { g.beginPath(); g.arc(x * mapK + mapX, z * mapK + mapZ, r, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 3; g.strokeStyle = '#2b2238'; g.stroke(); }; if (ghost?.m?.g.visible) dot(ghost.m.g.position.x, ghost.m.g.position.z, 7, '#fff7e8'); for (const c of race.cars) if (!c.out && c !== race.you) dot(c.x, c.z, c.traffic ? 5 : 7, c.traffic ? '#b7a6c9' : c.tint); dot(race.you.x, race.you.z, 11, '#ffc234'); }

// ---- starting an event
let intro = 0, count = -1, busy = false, res = null;
const rule = (e) => ({ race: `${T.def.laps} laps. Finish first.`, time: `${T.def.laps} laps. Three stars for ${fmt(par * MEDAL[2])}.`, rush: `Pass ${rushGoals(e)[2]} cars in a minute.`, last: `Every ${OUT_EVERY} seconds, last place goes home.`, duel: `${T.def.laps} laps. Get there before ${PLACES[e.place]?.boss}.`, daily: `${T.def.laps} laps. Three stars for ${fmt(par * MEDAL[2])}.` })[e.mode];
function veil(text, f) { if (busy) return; busy = true; const v = $('veil'); $('veilt').textContent = text; v.className = 'ready'; v.offsetWidth; v.className = ''; setTimeout(() => { f(); requestAnimationFrame(() => requestAnimationFrame(() => { v.className = 'gone'; busy = false; })); }, 520); }
function start(e) { veil(e.mode === 'daily' ? "Today's road" : PLACES[e.place].name, () => setup(e)); }
function setup(e) {
  ev = e; ghost = null; tape = []; res = null; let def;
  if (e.mode === 'daily') { const q = dailyTrack(dayNo(e.day)); def = q.def; load(e.place, 'daily' + e.day, def); } else load(e.place, e.track);
  const L = LOOKS[e.place], timed = e.mode === 'time' || e.mode === 'daily'; if (timed) { par = parFor(e.mode === 'daily' ? 'd' + e.day : e.track, T, T.def.laps, L.grip, e.mode === 'daily' ? 2 : e.place); const s = e.mode === 'daily' ? save.daily[e.day] : save.done[e.id]; if (s?.g) ghost = readGhost(s.g); }
  race = new Race(T, { mode: e.mode === 'daily' ? 'time' : e.mode, grip: L.grip, player: { spec: myCar(), tint: paintOf(myCar().id) }, rivals: ['race', 'last', 'duel'].includes(e.mode) ? rivalsFor(e) : [], seed: e.id * 7 + 3 });
  setCars(); fx.clear(); snapCam(); Snd.tune(e.place); Snd.heat(.3); acc = 0; paused = false; held.clear(); fingers.clear(); wantBoost = false; lesson = 0; $('coach').classList.remove('on');
  $('bk').textContent = e.mode === 'daily' ? new Date(e.day + 'T12:00').toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' }) : MODE[e.mode].name; $('bt').textContent = e.mode === 'daily' ? "Today's road" : T.name; $('bb').textContent = rule(e); $('brief').classList.add('on'); $('lights').className = ''; for (const i of $('lights').children) i.className = '';
  $('pos').hidden = timed || e.mode === 'rush'; if (e.mode === 'rush') $('pos').hidden = false; B.classList.add('intro'); B.classList.toggle('slide', save.opt.slide); show('race'); intro = save.seen.steer ? 2.6 : 3.2; count = -1; hud(); $('note').className = '';
}
function skipIntro() { if (screen === 'race' && race?.state === 'grid' && intro > .35 && intro < 2.6) intro = .35; }
function grid(dt) {
  if (intro > 0) { intro -= dt; if (intro <= 0) { B.classList.remove('intro'); $('brief').classList.remove('on'); $('lights').className = 'on'; count = 0; } return; }
  const was = floor(count / .72); count += dt; const is = floor(count / .72); if (is !== was || count === dt) { if (is >= 1 && is <= 3) { $('lights').children[is - 1].className = 'r'; Snd.light(false); } if (is === 4) { for (const i of $('lights').children) i.className = 'g'; Snd.light(true); Snd.heat(.7); race.go(); buzz(30); setTimeout(() => { $('lights').className = ''; }, 700); } }
}
const buzz = (n) => { try { navigator.vibrate?.(n); } catch {} };

// ---- what the race reports
const CLEAN = ['Clean', 'Clean ×2', 'Clean ×3', 'Clean ×4', 'Clean ×5', 'Lovely ×6', 'Lovely ×7', 'Lovely ×8', 'Perfect'];
function hear(e) {
  const you = e.car === race.you, c = e.car;
  if (e.name === 'finish' && !you && race.mode !== 'demo') return;
  if (!you) { if (e.name === 'out') { pop(`${c.name} is out`, '#2c9c9a'); Snd.out(); } return; } if (screen !== 'race') return;
  switch (e.name) {
    case 'apex': if (race.state === 'go') { Snd.apex(c.clean - 1); if (c.clean > 1) pop(CLEAN[min(8, c.clean - 1)], '#2c9c9a', true); const a = T.apexes[(c.next + T.apexes.length - 1) % T.apexes.length]; fx.burst(T.x[a.i] - T.tz[a.i] * a.l, T.y[a.i] + .3, T.z[a.i] + T.tx[a.i] * a.l, ['#ffc234', '#fff2dc'], 10, 4); } break;
    case 'boost': Snd.boost(); buzz(20); break; case 'pad': Snd.pad(); buzz(15); break;
    case 'wall': Snd.wall(min(1, e.value * 1.4)); shake = min(1, .35 + e.value); buzz(40); { const s = Math.sign(c.lat); fx.sparks(c.x - sin(road(T, c.s, Q).th) * s * 1.1, c.y + .5, c.z + cos(Q.th) * s * 1.1, 14); } break;
    case 'bump': Snd.bump(min(1, e.value / 12)); shake = max(shake, min(.8, e.value / 14)); fx.sparks(e.x, e.y, e.z, 8); buzz(25); break;
    case 'land': Snd.land(min(1, .4 + e.value / 16)); shake = max(shake, min(.6, e.value / 18)); for (let i = 0; i < 8; i++) fx.dust(c.x, c.y, c.z, cos(c.psi) * c.v, sin(c.psi) * c.v, world.look.verge[0], .8); break;
    case 'place': Snd.place(e.value > 0); if (race.state === 'go' && race.mode !== 'rush' && race.cars.length > 1) pop(e.value > 0 ? (race.you.place === 1 ? 'In the lead' : `Up to ${race.you.place}${ORD[race.you.place]}`) : `Down to ${race.you.place}${ORD[race.you.place]}`, e.value > 0 ? '#2c9c9a' : '#ee5a44', true); break;
    case 'pass': Snd.pass(clamp((race.you.lat) / -6, -.7, .7)); pop(e.value ? `${race.score} close!` : String(race.score), e.value ? '#ee5a44' : '#2c9c9a', !e.value); break;
    case 'lapdone': if (race.mode === 'last' || race.mode === 'rush') break; Snd.lap(); if (c.lap < race.laps) { pop(c.lap === race.laps - 1 ? 'Last lap' : `Lap ${c.lap + 1}`, '#ee5a44'); note(fmt(e.value), false, 2.4); if (c.lap === race.laps - 1) Snd.heat(1); } break;
    case 'end': ended(); break;
  }
}
function ended() {
  const y = race.you; fx.confetti(y.x + cos(y.psi) * 12, y.y, y.z + sin(y.psi) * 12); const t = race.t; let s = 0, head, body, rec = {}, old = ev.mode === 'daily' ? save.daily[ev.day] : save.done[ev.id];
  const who = race.cars.slice().sort((a, b) => a.place - b.place);
  if (ev.mode === 'race') { s = [0, 3, 2, 1][race.place] || 0; head = race.place === 1 ? 'You won' : `You came ${race.place}${ORD[race.place]}`; body = s ? (s === 3 ? 'Nobody saw which way you went.' : 'Finish first for all three stars.') : 'Finish in the top three for a star.'; rec.t = t; }
  if (ev.mode === 'last') { s = [0, 3, 2, 1][race.place] || 0; head = race.place === 1 ? 'Last one standing' : `Out in ${race.place}${ORD[race.place]}`; body = race.place === 1 ? 'Everyone else is on the bus home.' : 'Stay off the back when the clock runs down.'; }
  if (ev.mode === 'duel') { const boss = race.cars.find((c) => !c.you), gap = max(0, (y.prog - boss.prog) / max(15, boss.v)); if (race.place === 1) { s = gap > 1 ? 3 : 2; head = 'You won'; body = s === 3 ? `${boss.name} was ${gap.toFixed(1)} seconds behind.` : `By ${gap.toFixed(2)} seconds. Win by a full second for the third star.`; } else { const g = (boss.prog - y.prog) / max(15, y.v); s = 0; head = `${boss.name} won`; body = `You were ${max(.01, g).toFixed(1)} seconds behind.`; if (g < 2) { s = 1; body += ' Close enough for a star.'; } } rec.t = t; }
  if (ev.mode === 'time' || ev.mode === 'daily') { s = MEDAL.filter((q) => t <= par * q).length; head = fmt(t); const best = old?.t; body = best && t >= best ? `Your best is ${fmt(best)}.` : best ? `Your best by ${(best - t).toFixed(2)} seconds.` : s === 3 ? 'All three stars.' : ''; if (s < 3) body += ` ${s === 2 ? 'Three' : s === 1 ? 'Two' : 'One'} star${s ? 's' : ''} for ${fmt(par * MEDAL[s])}.`; rec.t = t; if (!best || t < best) rec.g = packGhost(tape); }
  if (ev.mode === 'rush') { const g = rushGoals(ev); s = g.filter((n) => race.score >= n).length; head = `${race.score} passed`; body = s === 3 ? 'The road is yours.' : `Pass ${g[s]} for ${['one star', 'two stars', 'three stars'][s]}.`; rec.p = race.score; }
  const before = total(), openP = PLACES.filter((p, i) => placeOpen(i)).length, openC = CARS.filter(carOpen);
  if (ev.mode === 'daily') { if (!old) save.days = (save.days || 0) + 1; save.daily = { [ev.day]: { s: max(s, old?.s || 0), t: min(t, old?.t || 1e9), g: rec.g || old?.g } }; }
  else if (s || old) { const d = save.done[ev.id] = { ...old, s: max(s, old?.s || 0) }; if (rec.t && ev.mode !== 'last') { if (!old?.t || rec.t < old.t) { d.t = round(rec.t * 1000) / 1000; if (rec.g) d.g = rec.g; } } if (rec.p) d.p = max(rec.p, old?.p || 0); }
  else if (rec.g) save.done[ev.id] = { s: 0, t: rec.t, g: rec.g };
  store(); const news = []; if (total() > before) { const p = PLACES.filter((q, i) => placeOpen(i)).length; if (p > openP) news.push(`${PLACES[p - 1].name} is open.`); for (const c of CARS) if (carOpen(c) && !openC.includes(c)) news.push(`New in the garage: ${c.name}.`); }
  res = { s, head, body, news, who, at: now + 1.5 }; Snd.win(s > 0); buzz(s ? [40, 60, 40] : 60); pop(ev.mode === 'race' || ev.mode === 'duel' || ev.mode === 'last' ? (race.place === 1 ? 'First!' : `${race.place}${ORD[race.place]}`) : ev.mode === 'rush' ? 'Time!' : 'Finish'); shot = null; $('note').className = ''; $('coach').classList.remove('on'); lesson = 0;
}
function showResult() {
  const r = res; $('rk').textContent = ev.mode === 'daily' ? "Today's road" : `${MODE[ev.mode].name}, ${T.name}`; $('rt').textContent = r.head; $('rs').innerHTML = [0, 1, 2].map((i) => STAR(i < r.s)).join(''); $('rb').textContent = r.body; $('ru').textContent = r.news.join(' ');
  const stand = ['race', 'last'].includes(ev.mode); $('rl').hidden = !stand; if (stand) $('rl').replaceChildren(...race.cars.slice().sort((a, b) => a.place - b.place).map((c) => { const li = el('li', c.you ? 'you' : ''); li.append(el('span', '', String(c.place))); const n = el('span'); n.textContent = c.name; li.append(n, el('span', '', c.done && ev.mode === 'race' ? fmt(c.done) : '')); return li; }));
  const n = ev.mode === 'daily' ? null : follow(); $('rnext').textContent = r.s === 0 && ev.mode !== 'daily' ? 'Try again' : n ? 'Next race' : 'Places'; show('result'); Snd.heat(.2);
  [...$('rs').children].forEach((x, i) => { if (i < r.s) { x.style.visibility = 'hidden'; setTimeout(() => { x.style.visibility = ''; x.classList.add('pop'); Snd.star(i); buzz(12); }, 420 + i * 260); } }); $('rnext').focus({ preventScroll: true });
}
const follow = () => EVENTS.find((e) => e.id > ev.id && !starsOf(e.id) && eventOpen(e)) || EVENTS.find((e) => !starsOf(e.id) && eventOpen(e)) || null;

// ---- each frame of the race display
let shown = {}; const set = (k, node, v, html) => { if (shown[k] !== v) { shown[k] = v; html ? (node.innerHTML = v) : (node.textContent = v); } };
function hud() {
  const y = race.you, m = race.mode, P = $('pos'), C = $('clock'), t = race.state === 'grid' ? 0 : race.t;
  if (m === 'rush') { set('p', P.children[0], String(race.score), true); set('pi', P.children[1], 'passed'); const l = max(0, RUSH - t); set('c', C.children[0], l.toFixed(1)); C.children[0].className = l < 10 ? 'hot' : ''; const g = rushGoals(ev), k = g.find((n) => n > race.score); set('ci', C.children[1], k ? `next star at ${k}` : 'all three stars'); }
  else { set('p', P.children[0], `${y.place}<sup>${ORD[y.place]}</sup>`, true); set('pi', P.children[1], `of ${m === 'last' ? race.cars.filter((c) => !c.out).length : race.cars.length}`); C.children[0].className = ''; if (m === 'last') { const l = max(0, race.outAt - t), w = y.place === race.cars.filter((c) => !c.out).length; set('c', C.children[0], l.toFixed(1)); C.children[0].className = l < 5 ? 'hot' : ''; set('ci', C.children[1], 'until last is out'); if (race.state === 'go' && l < 5 && w) note("You're last!", true); } else { set('c', C.children[0], fmt(race.state === 'done' && y.done ? y.done : t)); set('ci', C.children[1], `lap ${clamp(y.lap + 1, 1, race.laps)} of ${race.laps}`); } }
  set('s', $('speed').children[0], String(round(y.v * 4)));
  const b = $('boost'); b.classList.toggle('ready', y.tank >= 1 && y.kick <= 0); b.classList.toggle('fire', y.kick > 0); const pips = $('pips').querySelectorAll('.f'), full = 74.6; for (let i = 0; i < TANK; i++) { const f = clamp(y.tank - i, 0, 1); pips[i].style.strokeDashoffset = full * (1 - f); pips[i].style.opacity = f > .03 ? (f >= 1 ? 1 : .6) : 0; }
}
function pips() { const g = $('pips'); for (const c of ['b', 'f']) for (let i = 0; i < 3; i++) { const a0 = (i * 120 + 14) * PI / 180, a1 = (i * 120 + 106) * PI / 180, r = 46, p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', `M${50 + r * cos(a0)} ${50 + r * sin(a0)}A${r} ${r} 0 0 1 ${50 + r * cos(a1)} ${50 + r * sin(a1)}`); p.setAttribute('class', c); p.style.strokeDasharray = 74.6; if (c === 'f') p.style.strokeDashoffset = 74.6; g.append(p); } }

let stuck = 0;
function simulate(dt) {
  acc += dt; const y = race.you;
  while (acc >= DT) {
    acc -= DT; const inp = y ? frameInput : { steer: 0 }; race.step(inp); if (inp) inp.boost = false;
    if (y && race.state === 'go' && tape && race.n % 24 === 1) tape.push([y.s / T.L, y.lat]);
    if (y && race.state === 'go') { const back = cos(wrap(y.psi - T.th[y.i])) < -.2 || y.v < 3; stuck = back && race.t > 3 ? stuck + DT : 0; if (stuck > 1.8) { stuck = 0; const q = road(T, y.s, Q); y.psi = q.th; y.x = q.x; y.z = q.z; y.lat = 0; y.v = 16; y.st = 0; snapCam(); pop('This way', '#2c9c9a', true); } }
    for (const e of race.events) hear(e); race.events.length = 0;
  }
}
let frameInput = { steer: 0 };
function effects(dt) {
  const y = race.you || race.cars[0]; let i = 0;
  for (const m of models) { const c = m.car; if (!c) continue; if (++i > 8 && !c.you) break; const far = hypot(c.x - cam.position.x, c.z - cam.position.z) > 90; if (far || c.air) { fx.mark(c, 0, 0, 0, 1, 0, 0); fx.mark(m, 0, 0, 0, 1, 0, 0); continue; }
    const f = cos(c.psi), s = sin(c.psi), bx = c.x - f * 1.35, bz = c.z - s * 1.35, load = abs(c.w * c.v), hard = c.brake && c.v > 12 ? .34 : load > 29 ? min(.3, (load - 29) * .05) : 0;
    fx.mark(c, bx - s * .84, c.y + .05, bz + f * .84, f, s, c.offroad ? .16 : hard); fx.mark(m, bx + s * .84, c.y + .05, bz - f * .84, f, s, c.offroad ? .16 : hard);
    if (c.offroad && c.v > 8 && Math.random() < dt * 34) fx.dust(bx, c.y, bz, f * c.v, s * c.v, world.look.verge[1], 1); else if (hard > .2 && Math.random() < dt * 12) fx.dust(bx, c.y, bz, f * c.v * .6, s * c.v * .6, '#f3ece6', .5, .4);
    if ((c.kick > 0 || c.boost > 0) && Math.random() < dt * 70) { const o = Math.random() < .5 ? -.35 : .35; fx.burst(c.x - f * 2.3 - s * o, c.y + .45, c.z - s * 2.3 + f * o, ['#ffc234', '#ff7a3c', '#fff2dc'], 1, 1.2); } }
}
function sound() {
  const y = race.you; if (!y || screen !== 'race' || paused || race.state === 'grid' && intro > 0) return Snd.drive(null);
  let near = null, nd = 40; for (const c of race.cars) if (c !== y && !c.out) { const d = hypot(c.x - y.x, c.z - y.z); if (d < nd) { nd = d; const a = Math.atan2(c.z - y.z, c.x - y.x) - yaw; near = { k: (1 - d / 40) ** 1.5, pan: clamp(sin(a), -.8, .8), v: c.v / 60, dop: 1 + clamp((y.v - c.v) * cos(a) * .004, -.12, .12) }; } }
  Snd.drive({ v: y.v / 62, gas: !y.brake, boost: y.kick > 0 || y.boost > 0, slip: clamp((abs(y.w * y.v) - 26) / 9, 0, 1) + (y.brake && y.v > 14 ? .45 : 0), dirt: y.offroad, air: y.air > .05, near });
}

// ---- the frame
let last = 0, slow = 0, frames = 0;
function frame(ms) {
  requestAnimationFrame(frame); const raw = (ms - last) / 1000; last = ms; if (document.hidden || !race) return; const dt = clamp(raw, .001, .05); if (!paused) now += dt;
  // on a machine that cannot keep up, draw fewer pixels
  if (raw < .2 && !paused) { slow += (raw - slow) * .04; if (++frames > 90 && slow > 1 / 46 && dpr > 1) { dpr = max(1, dpr - .34); frames = 0; size(); } else if (frames > 200 && slow > 1 / 36 && !lowShadow) { lowShadow = true; world.group.traverse((o) => { if (o.isInstancedMesh) o.castShadow = false; }); frames = 0; } }
  if (!paused) { if (screen === 'race' && race.state === 'grid') { frameInput = input(); grid(dt); } else if (screen === 'race') { const b = frameInput.boost; frameInput = input(); frameInput.boost ||= b; } simulate(dt); if (noteT > 0 && (noteT -= dt) <= 0) $('note').className = ''; if (screen === 'race') coach(dt); }
  if (res && now > res.at && screen === 'race') showResult();
  const lead = race.you || race.cars[3] || race.cars[0];
  const near = max(4.8, hypot(lead.x - eye.x, lead.z - eye.z) * .72); // closer than this, a rival would fill the screen
  for (const m of models) { const c = m.car; if (!c) continue; const far = hypot(c.x - eye.x, c.z - eye.z); m.g.visible = !(c.out && c.v < 1) && far < 330 && (c.you || far > near || screen !== 'race'); if (!m.g.visible) continue; if (paused) continue; poseCar(m, c, dt, road(T, c.s, Q).slope * cos(wrap(c.psi - Q.th))); if (race.state !== 'grid') { m.g.position.x += cos(c.psi) * c.v * acc; m.g.position.z += sin(c.psi) * c.v * acc; } }
  if (ghost?.m && race.state !== 'grid') poseGhost(race.t); else if (ghost?.m) ghost.m.g.visible = false;
  if (screen === 'garage') showroom(dt); else if (screen === 'race' && race.state === 'grid' && intro > 0) { const c = race.you, u = clamp(intro / 2.6, 0, 1), e = u * u * (3 - 2 * u), a = c.psi + PI + e * 1.45; chase(c, 1, c.x, c.z); const d = 8 + e * 5; tmp.set(c.x + cos(a) * d, c.y + 3.3 + e * 2.4, c.z + sin(a) * d); eye.lerp(tmp, min(1, e * 3)); look.lerp(tmp.set(c.x, c.y + 1.2, c.z), min(1, e * 3)); eye.y = max(eye.y, world.heightAt(eye.x, eye.z) + 1.5); }
  else if (!paused) { const go = race.state !== 'grid'; if (screen === 'race' && race.state !== 'done') chase(lead, dt, lead.x + (go ? cos(lead.psi) * lead.v * acc : 0), lead.z + (go ? sin(lead.psi) * lead.v * acc : 0)); else trackside(lead, dt); }
  if (screen !== 'garage') { cam.position.copy(eye); cam.lookAt(look); }
  if (W / H >= 1 && (screen === 'title' || screen === 'result')) cam.setViewOffset(W, H, screen === 'title' ? -W * .17 : W * .14, 0, W, H); else if (screen === 'result') cam.setViewOffset(W, H, 0, H * .2, W, H); else if (cam.view?.enabled && screen !== 'garage') cam.clearViewOffset();
  if (abs(cam.fov - fov) > .01) cam.fov = fov; cam.updateProjectionMatrix();
  if (!paused && screen !== 'garage') effects(dt); const y = race.you, fast = y && screen === 'race' && !save.opt.calm ? (y.kick > 0 || y.boost > 0 ? 1 : y.slip > .4 ? .5 : 0) : 0; fx.update(paused ? 0 : dt, renderer.domElement.height, fast);
  tmp.set(lead.x + cos(yaw) * 26, lead.y, lead.z + sin(yaw) * 26); if (screen !== 'race') tmp.set(lead.x, lead.y, lead.z); if (screen === 'garage') tmp.copy(stand); world.update(now, dt, tmp, cam); if (screen === 'race') { hud(); if (mapTick = !mapTick) dots(); } sound(); renderer.render(scene, cam);
}
let lowShadow = false, mapTick = false;

// ---- screens
let cameFrom = 'title';
function show(s) { screen = s; B.dataset.s = s; for (const k of ['title', 'places', 'garage', 'race', 'result']) $(k).inert = k !== s; if (s !== 'race') { $('pop').replaceChildren(); Snd.drive(null); } }
function go(s) {
  sheet(false, true); if (s === 'title') { if (screen === 'race' || screen === 'result') veil('Hairpin', () => demo()); else { titleText(); show('title'); if (race?.mode !== 'demo') demo(); else snapDemo(); } }
  if (s === 'places') { const w = screen; const f = () => { drawCards(); show('places'); if (race?.mode !== 'demo') demo(true); $('cards').scrollTo({ left: 0 }); toCard(ev ? ev.place : nextEvent().place, true); }; w === 'race' || w === 'result' ? veil('Places', f) : f(); }
  if (s === 'garage') { cameFrom = screen === 'places' ? 'places' : 'title'; carI = CARS.indexOf(myCar()); veil('Garage', () => { openGarage(); show('garage'); }); }
}
function snapDemo() { shot = null; for (const m of models) m.g.visible = true; }
function demo(keep) { // rivals race round behind the title
  const e = nextEvent(); ghost = null; load(e.place, e.track); race = new Race(T, { mode: 'demo', grip: LOOKS[e.place].grip, rivals: [{ name: '', spec: myCar(), tint: paintOf(myCar().id), pace: 1 }, ...rivalsFor({ ...e, mode: 'race' })].map((r, i) => ({ ...r, pace: .93 + i * .004 })), seed: 5 }); race.cars.reverse(); race.go(); for (let i = 0; i < 1500; i++) race.step(null); race.events.length = 0; setCars(); fx.clear(); Snd.tune(e.place); Snd.heat(.2); acc = 0; paused = false; res = null; shot = null; if (!keep) { titleText(); show('title'); }
}
function titleText() { const n = total(), d = EVENTS.filter((e) => starsOf(e.id)).length; $('sub').textContent = d ? `${d} of 36 events, ${n} stars` : 'Eighteen roads in six postcards'; $('go').textContent = d ? 'Race on' : 'Race'; const q = save.daily[today()]; $('toDaily').textContent = q ? `Today ${fmt(q.t)}` : "Today's road"; }

const ICON = { race: 'M7 21V4M7 4.5h11.5l-2.5 4 2.5 4H7', time: 'M12 8.5V13l3 2M9.5 3h5M12 5.5a7.75 7.75 0 1 0 .01 0', rush: 'M4 9h9M4 15h5M12.5 5.5 19 12l-6.5 6.5', last: 'M6.5 3.5h11M6.5 20.5h11M8 3.5c0 5 8 4.5 8 8.5s-8 3.5-8 8.5M16 3.5c0 5-8 4.5-8 8.5s8 3.5 8 8.5', duel: 'M4.5 4.5l11 11M19.5 4.5l-11 11M13 18l5-5M11 18l-5-5M17 17l3 3M7 17l-3 3' };
function drawCards() {
  $('total').innerHTML = STAR(1) + `${total()} of 108`; const nx = nextEvent();
  $('cards').replaceChildren(...PLACES.map((p, i) => {
    const a = el('article', 'pc'), box = el('div'), open = placeOpen(i), n = inPlace(i).reduce((s, e) => s + starsOf(e.id), 0); if (!open) a.className += ' shut';
    const pic = el('div', 'pic', `<h2><small>${p.from}</small>${p.name}</h2>`); pic.style.backgroundImage = `url(cards/${p.id}.webp)`; if (open) pic.append(el('div', 'stamp', STAR(1) + `<span>${n}/18</span>`)); box.append(pic);
    if (!open) { const l = el('p', 'lockt'); const need = p.need - total(); l.textContent = `${need} more star${need === 1 ? '' : 's'} and this road opens.`; box.append(l); }
    else { const ul = el('ul', 'evs'); for (const e of inPlace(i)) { const s = starsOf(e.id), d = save.done[e.id], ok = eventOpen(e), li = el('li'), b = el('button', ok && e === nx ? 'next' : '', `<svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[e.mode]}"/></svg><span><b>${e.mode === 'duel' ? `Duel with ${p.boss}` : MODE[e.mode].name}</b><small>${TRACKS[e.track].name}${d?.p ? `, best ${d.p}` : d?.t && e.mode === 'time' ? `, best ${fmt(d.t)}` : ''}</small></span><span class="s3" aria-label="${s} of 3 stars">${[0, 1, 2].map((k) => STAR(k < s)).join('')}</span>`); b.disabled = !ok; b.onclick = () => { Snd.init(); Snd.ui(); start(e); }; li.append(b); ul.append(li); } box.append(ul); }
    a.append(box); return a;
  })); $('dots').replaceChildren(...PLACES.map((p, i) => { const b = el('button'); b.setAttribute('aria-label', p.name); b.onclick = () => toCard(i); return b; })); mark();
}
const cardAt = () => round($('cards').scrollLeft / max(1, $('cards').clientWidth)), toCard = (i, nowq) => { $('cards').scrollTo({ left: clamp(i, 0, 5) * $('cards').clientWidth, behavior: nowq || still ? 'instant' : 'smooth' }); }, hop = (d) => toCard(cardAt() + d);
const BACK = ['#17606b', '#46709c', '#8a4152', '#6b5a48', '#3d4a86', '#33265f'];
function mark() { const k = cardAt(); [...$('dots').children].forEach((d, i) => d.classList.toggle('on', i === k)); $('prev').disabled = k === 0; $('nxt').disabled = k === 5; $('places').style.background = BACK[k]; }

// garage: the car on the start line, turning
let carI = 0, show1 = null, spin = 2.4, spinV = 0; const stand = new THREE.Vector3();
function openGarage() { if (race?.mode !== 'demo') demo(true); for (const m of models) { scene.remove(m.g); m.dispose(); } models = []; race.cars = race.cars.slice(0, 1); const q = road(T, 14, {}); stand.set(q.x, q.y, q.z); fx.clear(); pickCar(); $('paints').replaceChildren(...PAINTS.map(([c, n], i) => { const b = el('button'); b.style.setProperty('--c', c); b.setAttribute('role', 'radio'); b.setAttribute('aria-label', n); b.onclick = () => { save.paint[CARS[carI].id] = i; store(); Snd.init(); Snd.ui(); pickCar(); }; return b; })); pickCar(); }
function pickCar() {
  const c = CARS[carI], open = carOpen(c); if (show1) { scene.remove(show1.g); show1.dispose(); } show1 = carModel(c.id, open ? paintOf(c.id) : '#6d6480', 7); show1.g.position.copy(stand); scene.add(show1.g);
  $('carName').textContent = c.name; $('carAbout').textContent = c.about; $('stats').innerHTML = [['Speed', (c.speed - 46) / 9.5], ['Pick-up', (c.accel - .75) / .52], ['Grip', (c.grip - .8) / .38], ['Brakes', (c.brake - .75) / .48]].map(([n, v]) => `<dt>${n}</dt><dd><i style="width:${round(clamp(v, .08, 1) * 100)}%"></i></dd>`).join('');
  const b = $('take'), need = c.need - total(); b.disabled = !open; b.textContent = open ? (save.car === c.id ? 'Done' : 'Drive it') : `${need} more star${need === 1 ? '' : 's'}`; [...$('paints').children].forEach((p, i) => { const on = PAINTS[i][0] === paintOf(c.id); p.className = on ? 'on' : ''; p.setAttribute('aria-checked', on); }); $('paints').style.visibility = open && c.id !== 'gilt' ? '' : 'hidden'; $('carp').disabled = carI === 0; $('carn').disabled = carI === CARS.length - 1;
}
function turnCar(d) { const i = clamp(carI + d, 0, CARS.length - 1); if (i === carI) return; carI = i; Snd.init(); Snd.ui(); pickCar(); }
function showroom(dt) { if (!show1) return; spin += dt * .45 + spinV; spinV *= .92; show1.g.rotation.y = spin; const tall = W / H < 1, d = tall ? 10.5 : 7.4, a = T.th[7] + .5; cam.position.set(stand.x - cos(a) * d, stand.y + 2.1, stand.z - sin(a) * d); cam.lookAt(stand.x, stand.y + .7, stand.z); fov = tall ? 50 : 46; eye.copy(cam.position); cam.setViewOffset(W, H, tall ? 0 : W * .2, tall ? H * .16 : 0, W, H); }

function sheet(on, quietly) { const e = $('sheet'); if (e.hidden === !on) return; e.hidden = !on; paused = on && screen === 'race'; Snd.hush(on); if (!quietly) Snd.ui(!on); held.clear(); fingers.clear(); $('sht').textContent = paused ? 'Paused' : 'Settings'; $('close').hidden = paused; $('restart').hidden = false; if (on) (paused ? $('resume') : $('close')).focus({ preventScroll: true }); }
function options() { const o = save.opt; Snd.volumes({ music: o.music / 100, sound: o.sound / 100 }); B.classList.toggle('slide', o.slide); }

function boot() {
  try { initGL(); } catch { $('veilt').textContent = 'Hairpin needs WebGL, which this browser has switched off.'; $('veilt').style.fontSize = '28px'; return; }
  $('stage').addEventListener('webglcontextlost', () => { store(); setTimeout(() => location.reload(), 400); }); pips(); bindTouch(); B.classList.toggle('tch', touchy); options();
  const on = (id, f) => $(id).addEventListener('click', () => { Snd.init(); f(); });
  on('go', () => { Snd.ui(); start(nextEvent()); }); on('toPlaces', () => { Snd.ui(); go('places'); }); on('toGarage', () => { Snd.ui(); go('garage'); }); on('toDaily', () => { Snd.ui(); const day = today(); start({ mode: 'daily', day, place: dayNo(day) % 6, id: 99 }); });
  for (const b of document.querySelectorAll('[data-sheet]')) b.onclick = () => { Snd.init(); sheet(true); }; for (const b of document.querySelectorAll('[data-back]')) b.onclick = () => { Snd.init(); Snd.ui(true); if (screen === 'garage') leaveGarage(cameFrom); else go('title'); }; for (const b of document.querySelectorAll('[data-garage]')) b.onclick = () => { Snd.init(); Snd.ui(); go('garage'); };
  on('pause', () => sheet(true)); on('resume', () => sheet(false)); on('close', () => sheet(false)); on('restart', () => { sheet(false, true); start(ev); }); on('quit', () => { sheet(false, true); go(ev.mode === 'daily' ? 'title' : 'places'); }); $('sheet').addEventListener('pointerdown', (e) => e.target === $('sheet') && sheet(false));
  on('rnext', () => { Snd.ui(); if (ev.mode === 'daily') return go('places'); if (res.s === 0) return start(ev); const n = follow(); n ? start(n) : go('places'); }); on('ragain', () => { Snd.ui(); start(ev); }); on('rplaces', () => { Snd.ui(); go('places'); });
  on('prev', () => hop(-1)); on('nxt', () => hop(1)); $('cards').addEventListener('scroll', mark, { passive: true }); on('carp', () => turnCar(-1)); on('carn', () => turnCar(1)); on('take', () => { const c = CARS[carI]; if (!carOpen(c)) return; save.car = c.id; store(); Snd.place(1); leaveGarage(cameFrom); });
  { const s = $('swipe'); let x0 = null, lx = 0; s.addEventListener('pointerdown', (e) => { x0 = lx = e.clientX; s.setPointerCapture(e.pointerId); }); s.addEventListener('pointermove', (e) => { if (x0 === null) return; spinV = (e.clientX - lx) * .004; lx = e.clientX; }); for (const n of ['pointerup', 'pointercancel']) s.addEventListener(n, () => { x0 = null; }); }
  for (const k of ['music', 'sound']) { $(k).value = save.opt[k]; $(k).addEventListener('input', (e) => { Snd.init(); save.opt[k] = +e.target.value; options(); store(); }); } for (const k of ['help', 'slide', 'calm']) { $(k).checked = save.opt[k]; $(k).addEventListener('change', (e) => { Snd.init(); save.opt[k] = e.target.checked; options(); store(); Snd.ui(); }); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { Snd.pause(); if (screen === 'race' && race.state !== 'done') sheet(true); } else Snd.resume(); }); addEventListener('pointerdown', () => Snd.init(), { capture: true }); addEventListener('contextmenu', (e) => e.preventDefault());
  demo(); requestAnimationFrame(frame); setTimeout(() => { $('veil').className = 'gone'; }, 250);
}
function leaveGarage(to) { veil(to === 'places' ? 'Places' : 'Hairpin', () => { if (show1) { scene.remove(show1.g); show1.dispose(); show1 = null; } demo(to === 'places'); if (to === 'places') { drawCards(); show('places'); toCard(nextEvent().place, true); } }); }
(document.fonts?.load ? Promise.race([document.fonts.load('40px Shrikhand'), new Promise((r) => setTimeout(r, 1200))]) : Promise.resolve()).then(boot);

if (location.hash === '#dev') Object.assign(window, { hp: { get race() { return race; }, get screen() { return screen; }, get world() { return world; }, get T() { return T; }, get ghost() { return ghost; }, get models() { return models; }, get dpr() { return dpr; }, save, start, setup, go, EVENTS, drive, simulate, renderer: () => renderer, scene: () => scene, cam: () => cam, step(n) { for (let i = 0; i < n; i++) { race.step(drive(T, race.you, race.cars, { grip: race.grip })); for (const e of race.events) hear(e); race.events.length = 0; } }, freeze(v) { paused = v; }, begin() { intro = 0; B.classList.remove('intro'); $('brief').classList.remove('on'); race.go(); }, fx } });
