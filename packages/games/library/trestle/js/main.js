// Trestle: screens, building with a finger or a mouse, test drives, and the save.
import { LEVELS, DAILY, REGIONS, pack, unpack } from './levels.js';
import { MATS, RIDES, Sim, cost, refuse, openAt, roadGap, isAnchor, same, clash } from './sim.js';
import { View } from './view.js';
import { Sound } from './audio.js';
import { DOT, RING, DISC, CROSS } from './marks.js';
import { HALF } from './world.js';

const $ = (s) => document.querySelector(s), body = document.body, KEY = 'trestle.v1', hyp = Math.hypot, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const STAR = '<svg class="star" viewBox="0 0 24 24"><path d="M12 2.400l2.900 6.200 6.800.8-5 4.600 1.300 6.700-6-3.400-6 3.400 1.300-6.700-5-4.600 6.800-.8Z"/></svg>', stars = (n, of = 3) => Array.from({ length: of }, (_, i) => (i < n ? STAR.replace('star', 'star on') : STAR)).join('');
const COLS = { d: '#94785a', t: '#c08a4e', s: '#b8492f', c: '#d9d6cc' }, INK = '#f7f1e1', AMBER = '#ffb732', RED = '#ff6b4a', touchy = matchMedia('(pointer:coarse)').matches;

// ---------------------------------------------------------------- the save

const blank = () => ({ done: {}, designs: {}, daily: {}, seen: {}, at: 0, opts: { music: true, sound: true, shake: true }, ts: 0 });
let save = blank(); try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) save = { ...save, ...s, opts: { ...save.opts, ...s.opts } }; } catch {}
let kept = 0; const keep = (now) => { save.ts = Date.now(); clearTimeout(kept); const f = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} }; now ? f() : (kept = setTimeout(f, 400)); };
{ const old = Object.keys(save.daily).sort().slice(0, -14); for (const k of old) delete save.daily[k].d; } // old dailies keep their result, not the bridge
addEventListener('pagehide', () => keep(true));
const doneCount = () => Object.keys(save.done).length, starCount = () => Object.values(save.done).reduce((n, d) => n + d.s, 0), isOpen = (i) => i < doneCount() + 3 || !!save.done[i], nextUp = () => { for (let i = save.at || 0; i < LEVELS.length; i++) if (!save.done[i] && isOpen(i)) return i; for (let i = 0; i < LEVELS.length; i++) if (!save.done[i] && isOpen(i)) return i; return -1; };
const day = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }, dayNo = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5), today = () => DAILY[dayNo() % DAILY.length];
const calm = () => !save.opts.shake || matchMedia('(prefers-reduced-motion:reduce)').matches;

// ---------------------------------------------------------------- screens

const view = new View($('#stage')); let state = '', level = null, design = [], past = [], future = [], sim = null, peaks = null, firstBad = null, sag = null, born = new Map(), dirty = true, daily = 0, region = 0, tool = 'd', idea = false;
const SHOW = [5, 9, 15, 22, 29, 34]; // the crossing that stands for each region on the title and in the list
function screen(s) { state = s; body.dataset.s = s; for (const [id, on] of [['title', s === 'title'], ['map', s === 'map'], ['build', s === 'build'], ['run', s === 'run']]) $('#' + id).hidden = !on; $('#finger').hidden = true; clearChip(); view.calm = calm(); }
let veiling = 0; function veil(f) { const v = $('#veil'), n = ++veiling; v.classList.remove('off'); setTimeout(() => { if (n !== veiling) return; f(); view.draw(0); requestAnimationFrame(() => requestAnimationFrame(() => { v.classList.add('off'); last = 0; })); }, 380); }
function toast(t, ms = 2400) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), ms); }

function home() { veil(() => { closeCard(); daily = 0; const n = nextUp(); showcase(n < 0 ? 5 : REGIONS.findIndex((r) => r.id === LEVELS[n].region)); screen('title'); titleText(); }); }
function titleText() {
  const n = nextUp(), d = doneCount(), t = save.daily[day()]; $('#go b').textContent = n < 0 ? 'Build again' : d || save.designs[0]?.d ? 'Keep building' : 'Start building'; $('#go span').textContent = n < 0 ? 'Every gap is crossed' : LEVELS[n].name; $('#tally').textContent = d ? `${d} of ${LEVELS.length} gaps crossed` : 'Build it. Then drive over it.';
  $('#starCount').textContent = `${starCount()} of ${LEVELS.length * 3} stars`; const L = today(); $('#toDaily').hidden = !L; if (L) $('#dayBest').textContent = t?.c ? `Crossed for ${money(t.c)}` : L.name; $('#toMap').style.gridColumn = L ? '' : '1/-1';
}
// A finished bridge with traffic on it, seen from an angle.
function showcase(r) { region = r; level = LEVELS[SHOW[r]]; view.open(level); Sound.place(level.region); design = level.idea || []; demo(); view.heat(0); view.overlay.visible = false; orbit = Math.random() * 6; frameShow(true); }
function demo() { sim = new Sim(level, design); view.traffic(sim); view.drive(sim, design); }
let orbit = 0; function frameShow(jump) { const w = view.w, h = view.h, up = w < h, map = state === 'map'; view.inset = up ? { t: map ? h * .14 : h * .34, b: map ? h * .4 : h * .2, l: 0, r: 0 } : map ? { t: h * .22, b: h * .3, l: 0, r: 0 } : { t: h * .1, b: h * .08, l: w * .4, r: 0 }; const L = level; Object.assign(view.goal, { x: L.w / 2, y: L.rise / 2 - 1.2, z: 0, yaw: .34 + Math.sin(orbit * .06) * .2, pitch: .1 + Math.sin(orbit * .043) * .025, dist: view.fit(up ? Math.min(L.w * .8, 14) : L.w + (map ? 5 : 2), 8) * (up ? 1 : .92) }); if (jump) Object.assign(view.eye, view.goal); }

// ---------------------------------------------------------------- the list of crossings

function openMap(r = region) { screen('map'); mapText(r); if (r !== region || level !== LEVELS[SHOW[r]] || !sim) veil(() => { showcase(r); }); else frameShow(false); }
function turn(k) { const r = (region + k + 6) % 6; Sound.tap(); region = r; mapText(r); veil(() => showcase(r)); }
function mapText(r) {
  const R = REGIONS[r], list = LEVELS.filter((l) => l.region === R.id); $('#placeName').textContent = R.name; $('#placeWord').textContent = R.word; $('#total').innerHTML = `${STAR.replace('star', 'star on')}${starCount()} of ${LEVELS.length * 3}`;
  const cur = nextUp(); $('#tiles').innerHTML = list.map((l, k) => { const on = isOpen(l.id), d = save.done[l.id]; return `<button class="tile${l.id === cur ? ' now' : ''}" data-l="${l.id}" style="animation-delay:${k * 45}ms" ${on ? '' : 'disabled'} aria-label="${l.name}, ${on ? (d ? d.s + ' stars' : 'not crossed yet') : 'locked'}">${cutaway(l)}<b>${l.name}</b>${on ? `<span class="st">${stars(d?.s || 0)}</span>` : '<svg class="lock" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'}</button>`; }).join('');
  if (!isOpen(list[0].id)) toastLock(list[0].id);
}
const toastLock = (i) => toast(`Cross ${i - 2 - doneCount()} more ${i - 2 - doneCount() === 1 ? 'gap' : 'gaps'} to get here`, 3200);
// A crossing in section, with your bridge in it if you have built one.
const TINT = { larch: ['#a9d3e6', '#6d8a4a', '#2f8790'], red: ['#f3c79a', '#b9603f', '#5f8a72'], fjord: ['#c9d8de', '#5d6a72', '#256477'], cloud: ['#cfe7da', '#5e7d4c', '#4d9a80'], frost: ['#33498a', '#c3d0ea', '#1d3a70'], strait: ['#f2ab86', '#7d5a5c', '#5c5480'] };
function cutaway(l) {
  const [sky, land, water] = TINT[l.region], W = 160, H = 90, k = Math.min((W - 26) / l.w, 62 / (Math.max(l.rise, 0, ...l.towers.map((t) => t[1])) + l.deep + 2)), ox = (W - l.w * k) / 2, oy = 90 - 9 + (l.water) * k, X = (x) => (ox + x * k).toFixed(1), Y = (y) => (oy - y * k).toFixed(1), line = l.line.map(([x, y]) => `${X(clamp(x, -90, l.w + 90))},${Y(y)}`).join(' '), d = save.designs[l.id] && save.done[l.id] ? unpack(save.designs[l.id].d) : [];
  return `<svg class="cut" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="${W}" height="${H}" fill="${sky}"/><rect y="${Y(l.water)}" width="${W}" height="40" fill="${water}"/>${l.boats.map((b) => `<rect x="${X(b.x - b.w / 2)}" y="${Y(b.h)}" width="${b.w * k}" height="${(b.h - l.water) * k}" fill="#fff" opacity=".3"/>`).join('')}<polygon points="0,120 ${line} ${W},120" fill="${land}"/>${l.towers.map((t) => `<path d="M${X(t[0])} ${Y(Math.max(-9, t[0] > 0 && t[0] < l.w ? 0 : t[0] ? l.rise : 0))}V${Y(t[1])}" stroke="#efe6d2" stroke-width="4" stroke-linecap="butt"/>`).join('')}${d.map((p) => `<path d="M${X(p[0])} ${Y(p[1])}L${X(p[2])} ${Y(p[3])}" stroke="${p[4] === 'd' ? '#fff6e0' : p[4] === 'c' ? '#ffffffb0' : '#22302f'}" stroke-width="${p[4] === 'd' ? 2.600 : 1.300}"/>`).join('')}</svg>`;
}

// ---------------------------------------------------------------- building

let spots = [], cam = null, whole = 1, idle = 0;
function enter(l, isDaily = 0) {
  veil(() => { closeCard(); level = l; daily = isDaily; if (!isDaily) { save.at = l.id; region = REGIONS.findIndex((r) => r.id === l.region); } view.open(l); Sound.place(l.region); const kept = isDaily ? save.daily[isDaily]?.d : save.designs[l.id]?.d; design = kept ? unpack(kept).filter((p) => !refuse(l, p)) : []; past = []; future = []; peaks = null; firstBad = null; born.clear(); idea = false; sim = null; view.traffic(null); tool = design.length ? l.mats[1] : 'd'; arm = null; drag = null;
    spots = []; for (let x = 0; x <= l.w; x++) for (let y = Math.ceil(l.water); y <= l.top; y++) if (openAt(l, x, y)) spots.push([x, y, isAnchor(l, x, y)]); startBuild(true); intro(l); keep(); });
}
function intro(l) { const e = $('#intro'); e.hidden = true; void e.offsetWidth; e.innerHTML = `<b>${l.name}</b><span>${traffic(l)}</span>`; e.hidden = false; clearTimeout(intro.t); intro.t = setTimeout(() => { e.hidden = true; }, 2300); }
const traffic = (l) => { const w = l.rides.map((r) => RIDES[r].name), n = [...new Set(w)].map((x) => { const k = w.filter((y) => y === x).length; return k > 1 ? `${[, , 'two', 'three'][k]} ${{ bus: 'buses', lorry: 'lorries' }[x] || x + 's'}` : 'a ' + x; }); const t = n.length > 2 ? n.slice(0, -1).join(', ') + ' and ' + n.at(-1) : n.join(' and '); return t[0].toUpperCase() + t.slice(1) + ' must cross'; };
function startBuild(jump) { screen('build'); Sound.quiet(); Sound.mood(0); view.overlay.visible = true; view.slow = 0; view.heat(peaks ? .75 : 0); toolbar(); frameBuild(); if (jump) Object.assign(view.eye, view.goal, { yaw: .42, pitch: .16, dist: view.goal.dist * 1.25 }); dirty = true; idle = 0; bill(); coach(); }
function box() { const l = level, hi = Math.max(0, l.rise, ...l.towers.map((t) => t[1])); return { x: l.w / 2, w: l.w + 4.6, lo: Math.max(l.water - .4, Math.min(0, l.rise) - (view.h < 480 ? 5 : 9)), hi: hi + 3.4 }; }
function frameBuild() {
  const up = view.w < view.h, low = view.h < 480; view.inset = { t: low ? 60 : 72, b: up ? 150 : low ? 74 : 90, l: 6, r: 6 }; const b = box(), d = view.fit(b.w, b.hi - b.lo), most = view.h / 23 / (2 * Math.tan(view.cam.fov * Math.PI / 360)); // no square under 23 px at first
  whole = d; const dist = Math.min(d, Math.max(most, 12)); cam = { x: dist < d * .97 ? Math.min(b.x, visible(dist) / 2 - 2.3) : b.x, y: (b.lo + b.hi) / 2, dist }; if (dist < d * .97) cam.y = Math.min(0, level.rise) / 2 - .8; if (up) cam.y = level.rise / 2 + (b.hi - 3.4 - Math.max(0, level.rise)) * .3 - .5; aim(); }
const visible = (d) => 2 * Math.tan(view.cam.fov * Math.PI / 360) * d * view.w / view.h, wpp = () => 2 * Math.tan(view.cam.fov * Math.PI / 360) * view.eye.dist / view.h;
function aim() { const b = box(), vw = visible(cam.dist) / 2, vh = vw * view.h / view.w; cam.dist = clamp(cam.dist, 9, whole * 1.15); const mx = Math.max(0, b.w / 2 + 1 - vw * .6), my = Math.max(0, (b.hi - b.lo) / 2 + 1 - vh * .5); cam.x = clamp(cam.x, b.x - mx, b.x + mx); cam.y = clamp(cam.y, (b.lo + b.hi) / 2 - my, (b.lo + b.hi) / 2 + my); Object.assign(view.goal, { x: cam.x, y: cam.y, z: 0, yaw: 0, pitch: .075, dist: cam.dist }); $('#fit').hidden = cam.dist > whole * .93; }

const ICON = {
  d: '<svg viewBox="0 0 34 24"><path d="M2 9h30M2 14h30M8 9v5M14 9v5M20 9v5M26 9v5"/></svg>', t: '<svg viewBox="0 0 34 24"><path d="M4 16.500 26 4.500l4 4.500L8 21Z"/><path d="M11 16l9-5"/></svg>', s: '<svg viewBox="0 0 34 24"><path d="M7 4h20M7 20h20M17 4v16M14 4v0M20 20v0" stroke-width="3.600"/></svg>', c: '<svg viewBox="0 0 34 24"><path d="M4 4c5 13 21 13 26 0M10 12.500V20M17 14V20M24 12.500V20" stroke-width="1.900"/></svg>',
  move: '<svg viewBox="0 0 34 24"><circle cx="17" cy="12" r="3"/><path d="M17 2v4M17 18v4M5 12h6M23 12h6M15 4l2-2 2 2M15 20l2 2 2-2M7 10l-2 2 2 2M27 10l2 2-2 2"/></svg>', cut: '<svg viewBox="0 0 34 24"><path d="M9 16 18.500 5.500a2 2 0 0 1 2.900 0l4.300 4.100a2 2 0 0 1 0 2.900L18 20h-5ZM14 10.500 21 17M18 20h9"/></svg>' };
function toolbar() { $('#tools').innerHTML = [...level.mats.map((m, i) => [m, MATS[m].name, i + 1]), null, ['move', 'Move', 'M'], ['cut', 'Erase', 'E']].map((t) => (t ? `<button class="tool" data-t="${t[0]}" aria-pressed="${tool === t[0]}" title="${t[1]}${MATS[t[0]] ? ', ' + money(MATS[t[0]].cost) + ' a square' : ''} (${t[2]})">${ICON[t[0]]}${t[1]}</button>` : '<hr>')).join(''); }
function setTool(t) { if (t === tool) return; tool = t; arm = null; Sound.pick(t); for (const b of document.querySelectorAll('.tool')) b.setAttribute('aria-pressed', b.dataset.t === t); if (MATS[t] && !(save.seen['m' + t])) { save.seen['m' + t] = 1; toast({ d: 'Deck: the road itself', t: 'Timber: cheap, fine for light loads', s: 'Steel: far stronger than timber, and dearer', c: 'Cable: long and strong, but it can only pull' }[t], 2800); keep(); } coach(); dirty = true; }
let shown = 0; function bill() { const c = cost(design), g = level.goals; $('#goals').innerHTML = g.map((v, i) => `<i class="${c <= v && design.length ? 'on' : ''}">${c <= v && design.length ? STAR.replace('star', 'star on') : STAR}${money(v)}</i>`).join(''); $('#bill').setAttribute('aria-label', `Cost ${money(c)}. Second star at ${money(g[0])}, third at ${money(g[1])}`); $('#undo').disabled = !past.length; $('#redo').disabled = !future.length; $('#drive').classList.toggle('wait', roadGap(level, design)); $('#hint').setAttribute('aria-pressed', idea); }

const snapshot = () => design.slice(); function change(f) { const was = snapshot(); f(); if (was.length === design.length && was.every((p, i) => p === design[i])) return false; past.push(was); if (past.length > 120) past.shift(); future = []; settle(); return true; }
function settle() { dirty = true; firstBad = firstBad && design.includes(firstBad) ? firstBad : null; if (daily) save.daily[daily] = { ...save.daily[daily], d: pack(design), t: Date.now() }; else save.designs[level.id] = { d: pack(design), t: Date.now() }; keep(); bill(); coach(); }
function step(from, to) { if (!from.length) return Sound.no(); to.push(snapshot()); design = from.pop(); Sound.off(); arm = null; settle(); }
const joints = () => { const m = new Map(); for (const a of level.anchors) m.set(a.join(), a); for (const p of design) { m.set(p[0] + ',' + p[1], [p[0], p[1]]); m.set(p[2] + ',' + p[3], [p[2], p[3]]); } return [...m.values()]; };
// Lay a piece. One that runs over a joint on its way is bolted there too.
let laid = 0; function lay(x1, y1, x2, y2, m, wait = 0) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy, mid = m === 'c' ? [] : joints().map(([x, y]) => [x, y, ((x - x1) * dx + (y - y1) * dy) / l2]).filter(([x, y, t]) => t > .01 && t < .99 && Math.abs((x - x1) * dy - (y - y1) * dx) < 1e-6).sort((a, b) => a[2] - b[2]), pts = [[x1, y1], ...mid, [x2, y2]]; let n = 0;
  for (let i = 1; i < pts.length; i++) { const p = [pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], m]; if (refuse(level, p)) continue; const j = design.findIndex((q) => clash(p, q)); if (j >= 0 && design[j][4] === m) continue; if (j >= 0) design = design.filter((_, k) => k !== j); design = [...design, p]; born.set(p, performance.now() + wait); n++; }
  if (n) { setTimeout(() => Sound.put(m, laid++), wait); const [sx, sy] = [x2, y2]; view.bits.puff(sx, sy, HALF, { s: .1, grow: 3, life: .35, a: .5, col: '#fff3d6' }); if (navigator.vibrate) navigator.vibrate(6); } return n;
}
const layAll = (plan) => plan.forEach((p, i) => lay(...p, i * 55));

// ---------------------------------------------------------------- hands

let drag = null, arm = null; const fingers = new Map(); let pinch = null;
const cv = $('#stage'), near = (px, py, reach, list) => { let b = null, d = reach; for (const p of list) { const [x, y] = view.toScreen(p[0], p[1]), q = hyp(x - px, y - py); if (q < d) { d = q; b = p; } } return b; };
const pieceAt = (px, py, reach) => { let b = null, d = reach; for (const p of design) { const [ax, ay] = view.toScreen(p[0], p[1]), [bx, by] = view.toScreen(p[2], p[3]), t = clamp(((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1), q = hyp(ax + (bx - ax) * t - px, ay + (by - ay) * t - py) + (p[4] === 'd' ? 1.5 : 0); if (q < d) { d = q; b = p; } } return b; };
const reach = (e) => { const cell = 1 / wpp(); return e.pointerType === 'mouse' ? clamp(cell * .45, 10, 20) : clamp(cell * .55, 17, 32); };
cv.addEventListener('pointerdown', (e) => {
  Sound.start(); try { cv.setPointerCapture(e.pointerId); } catch {} fingers.set(e.pointerId, [e.clientX, e.clientY]); idle = 0;
  if (fingers.size === 2) { if (drag?.kind === 'erase' && drag.was.length !== design.length) { design = drag.was; settle(); } if (drag?.kind === 'move') design = drag.was; drag = null; dirty = true; const [a, b] = [...fingers.values()]; pinch = { d: hyp(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; return; } if (fingers.size > 2) return;
  const px = e.clientX, py = e.clientY; if (state === 'run') { drag = { kind: 'orbit', px, py }; return; } if (state !== 'build') return;
  const wipe = e.button === 2 || tool === 'cut'; if (e.button === 1) { drag = { kind: 'pan', px, py, sx: px, sy: py }; return; }
  if (wipe) { const p = pieceAt(px, py, reach(e)); if (p || tool === 'cut') { drag = { kind: 'erase', was: snapshot(), sx: px, sy: py, px, py, hit: 0 }; if (p) wipeOut(p); return; } drag = { kind: 'pan', px, py, sx: px, sy: py }; return; }
  const j = near(px, py, reach(e) * 1.25, tool === 'move' ? joints().filter((q) => !isAnchor(level, ...q)) : joints());
  if (tool === 'move') { if (j) { drag = { kind: 'move', at: j, to: j, was: snapshot(), px, py, sx: px, sy: py, ...grip(j, px, py), touch: e.pointerType !== 'mouse' }; arm = null; } else drag = { kind: 'pan', px, py, sx: px, sy: py }; dirty = true; return; }
  // With a bolt chosen, a press shows the piece to this spot; it is laid when the finger lifts. A drag that began on another bolt draws from that one instead.
  if (arm && !(j && j.join() === arm.join())) { const plan = reachFor(arm, px, py), to = plan && plan.at(-1).slice(2, 4); if (to) { const [sx, sy] = view.toScreen(...to); if (j ? to.join() === j.join() : plan.length === 1 && hyp(sx - px, sy - py) <= reach(e) * 1.4) { drag = { kind: 'draw', from: arm, to, plan, alt: j, px, py, sx: px, sy: py, ox: 0, oy: 0, touch: e.pointerType !== 'mouse', kept: true }; arm = null; knockTick(); dirty = true; return; } } }
  if (j) { drag = { kind: 'draw', from: j, to: null, plan: null, px, py, sx: px, sy: py, ...grip(j, px, py), touch: e.pointerType !== 'mouse', was: arm }; arm = null; Sound.tap(); dirty = true; } else { drag = { kind: 'pan', px, py, sx: px, sy: py }; }
});
// A finger never lands dead on a bolt. How far off it was is made up for, so a straight drag stays straight.
const grip = (j, px, py) => { const [x, y] = view.toScreen(...j); return { ox: x - px, oy: y - py }; };
const aimed = (g) => { const k = g.kind === 'move' ? 1 : clamp(1 - hyp(g.px - g.sx, g.py - g.sy) * wpp() / 4, 0, 1); return [g.px + g.ox * k, g.py + g.oy * k]; };
// What would be laid from a bolt toward the pointer: one piece, or for a road as many as it takes. Null if nothing fits.
function reachFor(from, px, py, held) {
  const at = view.toPlane(px, py); if (!at) return null; let [x, y] = at; const m = MATS[tool], [fx, fy] = from, road = tool === 'd', js = new Set(joints().map((p) => p.join())), far = hyp(x - fx, y - fy); if (far < .42) return null;
  if (!road && far > m.max) { x = fx + (x - fx) * m.max / far; y = fy + (y - fy) * m.max / far; }
  let end = null, d = 1e9; const X = Math.round(x), Y = Math.round(y), flat = road ? .3 + Math.min(.4, Math.abs(x - fx) * .05) : 0; // a road would rather be level
  for (let i = Math.max(level.x0, X - 2); i <= Math.min(level.x1, X + 2); i++) for (let k = Y - 2; k <= Y + 2; k++) { if (i === fx && k === fy) continue; const q = hyp(i - x, k - y) - (js.has(i + ',' + k) ? .22 : 0) - (k === fy ? flat : 0) - (held && held[0] === i && held[1] === k ? .12 : 0); if (q < d && (road ? openAt(level, i, k) : !refuse(level, [fx, fy, i, k, tool]))) { d = q; end = [i, k]; } }
  if (!end || hyp(end[0] - x, end[1] - y) > 1.2) return null; if (!road) return [[fx, fy, ...end, tool]];
  const L = hyp(end[0] - fx, end[1] - fy), ux = (end[0] - fx) / L, uy = (end[1] - fy) / L, plan = []; let [cx, cy] = from;
  while (cx !== end[0] || cy !== end[1]) { let b = null, s = 1e9; const done = (cx - fx) * ux + (cy - fy) * uy;
    for (let i = cx - 2; i <= cx + 2; i++) for (let k = cy - 2; k <= cy + 2; k++) { const on = (i - fx) * ux + (k - fy) * uy, off = Math.abs((i - fx) * uy - (k - fy) * ux); if (on < done + .5 || on > L + .01 || off > .75) continue; const q = off * 3 - on; if (q < s && !refuse(level, [cx, cy, i, k, tool])) { s = q; b = [i, k]; } }
    if (!b) break; plan.push([cx, cy, ...b, tool]); [cx, cy] = b; }
  return plan.length ? plan : null;
}
cv.addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId); if (!f) { hover(e); return; } const ox = f[0], oy = f[1]; f[0] = e.clientX; f[1] = e.clientY; idle = 0;
  if (fingers.size === 2 && pinch) { const [a, b] = [...fingers.values()], d = hyp(a[0] - b[0], a[1] - b[1]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; if (state === 'build') { zoom(pinch.d / d, x, y); const k = wpp(); cam.x -= (x - pinch.x) * k; cam.y += (y - pinch.y) * k; aim(); snapEye(); } else if (state === 'run') look.zoom = clamp(look.zoom * pinch.d / d, .45, 2); pinch = { d, x, y }; return; }
  if (!drag) return; const px = e.clientX, py = e.clientY; drag.px = px; drag.py = py;
  if (drag.kind === 'orbit') { look.yaw = clamp(look.yaw - (px - ox) * .006, -1.15, 1.15); look.pitch = clamp(look.pitch + (py - oy) * .004, -.06, .55); }
  else if (drag.kind === 'pan') { if (!drag.go && hyp(px - drag.sx, py - drag.sy) < 7) return; drag.go = 1; const k = wpp(); cam.x -= (px - ox) * k; cam.y += (py - oy) * k; aim(); snapEye(); }
  else if (drag.kind === 'erase') { for (let i = 0; i <= 4; i++) { const p = pieceAt(ox + (px - ox) * i / 4, oy + (py - oy) * i / 4, reach(e) * .75); if (p) wipeOut(p); } }
  else pull();
});
function snapEye() { Object.assign(view.eye, { x: view.goal.x, y: view.goal.y, dist: view.goal.dist }); dirty = true; }
function pull() { // the piece in hand follows the pointer
  const g = drag; if (g.kind === 'move') { const at = view.toPlane(...aimed(g)), x = clamp(Math.round(at[0]), level.x0, level.x1), y = Math.round(at[1]); if (x === g.to[0] && y === g.to[1]) return; const moved = g.was.map((p) => { const a = p[0] === g.at[0] && p[1] === g.at[1], b = p[2] === g.at[0] && p[3] === g.at[1]; return a || b ? [a ? x : p[0], a ? y : p[1], b ? x : p[2], b ? y : p[3], p[4]] : p; }); g.bad = !openAt(level, x, y) || moved.some((p, i) => p !== g.was[i] && (refuse(level, p) || moved.some((q, k) => k !== i && clash(p, q)))) ? [x, y] : null; if (g.bad) { dirty = true; return; } g.to = [x, y]; design = moved; Sound.tap(); dirty = true; bill(); return; }
  if (!g.moved && hyp(g.px - g.sx, g.py - g.sy) < (g.touch ? clamp(.4 / wpp(), 7, 12) : 7)) return; if (!g.moved && g.alt) Object.assign(g, { from: g.alt, alt: null, kept: false, to: null, plan: null }, grip(g.alt, g.sx, g.sy)); g.moved = 1;
  const plan = reachFor(g.from, ...aimed(g), g.to), to = plan && plan.at(-1).slice(2, 4), was = g.plan && g.plan.join(); g.plan = plan; g.to = to; if ((plan && plan.join()) !== was) { dirty = true; if (plan) knockTick(); } // only shown: nothing is laid until the finger lifts
}
let tickAt = 0; const knockTick = () => { const n = performance.now(); if (n - tickAt > 50) { tickAt = n; Sound.tap(); } };
function wipeOut(p) { design = design.filter((q) => q !== p); drag.hit++; Sound.off(); for (let i = 0; i < 4; i++) view.bits.chip((p[0] + p[2]) / 2 + (Math.random() - .5) * (p[2] - p[0]) * .8, (p[1] + p[3]) / 2 + (Math.random() - .5) * (p[3] - p[1]) * .8, HALF, { col: COLS[p[4]], vx: Math.random() - .5, vy: 1.5, vz: 1 + Math.random(), life: .8 }); dirty = true; bill(); }
let hovered = null; function hover(e) { if (state !== 'build') return; const p = tool === 'cut' ? pieceAt(e.clientX, e.clientY, 12) : null; if (p !== hovered) { hovered = p; dirty = true; } const j = tool === 'cut' ? null : near(e.clientX, e.clientY, 18, joints()); cv.style.cursor = tool === 'cut' ? (p ? 'pointer' : 'crosshair') : j ? 'pointer' : 'grab'; if ((j && j.join()) !== (warm && warm.join())) { warm = j; dirty = true; } } let warm = null;
function up(e) {
  if (!fingers.delete(e.pointerId)) return; if (fingers.size) { pinch = null; drag = null; return; } pinch = null; const g = drag; drag = null; dirty = true; if (!g || state !== 'build') return;
  if (e.type === 'pointercancel') { if (g.kind === 'erase' || g.kind === 'move') { design = g.was; settle(); } return; }
  if (g.kind === 'draw') { if (g.plan) { change(() => layAll(g.plan)); if (g.kept) arm = g.to; } else if (!g.moved) arm = g.was && g.was.join() === g.from.join() ? null : g.from; else why(g); }
  else if (g.kind === 'erase') { if (g.hit) { past.push(g.was); future = []; settle(); } else if (hyp(e.clientX - g.sx, e.clientY - g.sy) < 6) toast('Tap a piece to take it away'); } else if (g.kind === 'move') { if (g.to !== g.at) { past.push(g.was); future = []; settle(); } if (g.bad) { Sound.no(); toast('That stretches a piece too far, or is not open'); } } else if (g.kind === 'pan' && !g.go) { arm = null; }
}
function why(g) { const at = view.toPlane(...aimed(g)); if (!at) return; const dx = at[0] - g.from[0], dy = at[1] - g.from[1]; if (hyp(dx, dy) < .8) return; Sound.no(); const r = tool === 'd' && Math.abs(dy) > Math.abs(dx) * .7 ? 'steep' : refuse(level, [...g.from, Math.round(at[0]), Math.round(at[1]), tool]); toast({ steep: 'Too steep to drive up', ground: 'There is rock or water there', boat: 'Boats need the striped channel' }[r] || 'Nothing to bolt to there'); }
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, up); cv.addEventListener('contextmenu', (e) => e.preventDefault());
function zoom(k, px, py) { const a = view.toPlane(px, py); cam.dist *= k; aim(); snapEye(); view.place(view.eye); const b = view.toPlane(px, py); if (a && b) { cam.x += a[0] - b[0]; cam.y += a[1] - b[1]; aim(); snapEye(); view.place(view.eye); } }
cv.addEventListener('wheel', (e) => { e.preventDefault(); idle = 0; const k = Math.exp(clamp(e.deltaY, -80, 80) * .0022); if (state === 'build') zoom(k, e.clientX, e.clientY); else if (state === 'run') look.zoom = clamp(look.zoom * k, .45, 2); }, { passive: false });
for (const t of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });

// ---------------------------------------------------------------- what is drawn over the bridge

let chip = null; function clearChip() { chip?.remove(); chip = null; }
function drawBuild(now) {
  let growing = false; const grow = (p) => { const t = born.get(p); if (t === undefined) return 1; const k = Math.max(.02, (now - t) / 170); if (k >= 1) { born.delete(p); return 1; } growing = true; return 1 - (1 - k) ** 3; };
  if (dirty) { view.bridge.design(level, design, { grow, peaks, first: sag ? null : firstBad, hover: hovered && design.includes(hovered) ? hovered : null }); view.fresh = 2; } dirty = growing;
  const m = view.marks, k = wpp(), px = (n) => n * k; m.begin(); const g = drag?.kind === 'draw' ? drag : null, from = g ? g.from : arm, mat = MATS[tool];
  if (tool !== 'cut') for (const [x, y, a] of spots) { if (a) continue; const r = from && mat && hyp(x - from[0], y - from[1]) <= mat.max + 1e-6 && !(x === from[0] && y === from[1]) && !refuse(level, [...from, x, y, tool]); m.dot(DOT, x, y, px(r ? 3.4 : 1.7), r ? AMBER : INK, r ? .95 : from ? .2 : .42); }
  if (idea && level.idea) for (const p of level.idea) m.line(p[0], p[1], p[2], p[3], px(p[4] === 'd' ? 3 : 2), { d: INK, t: '#e8b06a', s: '#ff8f70', c: '#9fd8ff' }[p[4]], .9, true);
  const les = lessonGhost(); if (les) for (const p of les) m.line(p[0], p[1], p[2], p[3], px(3), AMBER, .95, true);
  if (from && mat && mat.max < 7) { const n = 60; for (let i = 0; i < n; i += 2) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832; m.line(from[0] + Math.cos(a) * mat.max, from[1] + Math.sin(a) * mat.max, from[0] + Math.cos(b) * mat.max, from[1] + Math.sin(b) * mat.max, px(1), INK, .4); } }
  const pulse = .5 + .5 * Math.sin(view.t * 4), js = joints(), many = clamp(8 / Math.max(1, 23 * k * 1), 5, 8); void many; const free = !design.length;
  if (tool !== 'cut') for (const [x, y] of js) { const an = isAnchor(level, x, y), hot = warm && warm[0] === x && warm[1] === y; if (tool === 'move' && an) continue; m.dot(RING, x, y, px((an ? 7.5 : 6) + (hot ? 2.5 : 0) + (an && free ? pulse * 1.5 : 0)), an ? AMBER : INK, 1); if (an && free) m.dot(DISC, x, y, px(12 + pulse * 7), AMBER, .6 * (1 - pulse)); }
  if (from) m.dot(DISC, from[0], from[1], px(14 + pulse * 2), AMBER, 1);
  if (g?.plan) { for (const p of g.plan) { m.line(...p.slice(0, 4), tool === 'd' ? Math.max(.07, px(4)) : Math.max(.05, px(3)), INK, .95); if (p !== g.plan.at(-1)) m.dot(DISC, p[2], p[3], px(8), INK, 1); } m.dot(DISC, ...g.to, px(15), INK, 1); if (g.touch) m.dot(RING, ...g.to, px(34), AMBER, .4); }
  if (drag?.kind === 'move') { m.dot(DISC, ...drag.to, px(16), AMBER, 1); if (drag.bad) m.dot(CROSS, ...drag.bad, px(9), RED, 1); }
  if (firstBad && !drag) m.dot(CROSS, ...(sag || [(firstBad[0] + firstBad[2]) / 2, (firstBad[1] + firstBad[3]) / 2]), px(9 + pulse * 2), RED, 1); m.end();
  if (g?.to) { if (!chip) { chip = document.createElement('div'); chip.className = 'chip'; body.append(chip); } const [sx, sy] = view.toScreen(...g.to), c = cost(g.plan.filter((p) => !design.some((q) => same(p, q)))); chip.textContent = '+' + money(c); chip.style.left = clamp(sx, 40, view.w - 40) + 'px'; chip.style.top = sy - (g.touch ? 48 : 22) + 'px'; } else if (chip) clearChip();
  const c = cost(design); if (Math.abs(shown - c) > .5) { shown += (c - shown) * .3; if (Math.abs(shown - c) < 6) shown = c; $('#bill b').textContent = money(Math.round(shown / 10) * 10); } if (!design.length && $('#bill b').textContent !== '$0' && c === 0 && shown < 1) $('#bill b').textContent = '$0';
}

// ---------------------------------------------------------------- lessons

const TIPS = { 1: 'A triangle keeps its shape. Brace the road with triangles down to the rock.', 2: 'No rock to lean on here. Build a row of triangles along the road, above it or below.', 3: 'The rock in the river will hold a bolt too.', 4: 'The road may climb, but not too steeply.', 5: 'A bus is heavy. Deep triangles carry more than shallow ones.', 6: 'Steel carries more than three times what timber can.', 7: 'Save steel for the pieces that work hardest. After a drive, they show red.', 12: 'Boats need the striped channel. Nothing may be built inside it.', 14: 'Tall masts are coming. Take the road up and over them.', 18: 'Cable can only pull. Hang the road from the tower with it.', 19: 'Two towers. A cable from high up lifts better than a flat one.', 24: 'A train is long and heavy, and loads the whole bridge at once.' };
// The first crossing teaches by letting the bridge fall down once.
const L0 = [[0, -2, 2, 0, 't'], [4, -2, 2, 0, 't']]; const inLesson = () => state === 'build' && level === LEVELS[0] && !save.done[0], has = (p) => design.some((q) => same(p, q));
function lessonGhost() { if (!inLesson()) return null; if (roadGap(level, design)) return [[0, 0, 4, 0, 'd']]; if (!save.seen.fell) return null; const left = L0.filter((p) => !has(p)); return left.length && tool === 't' ? left : null; }
function coach() {
  let t = '', nudge = '', fingerAt = null; if (state === 'build') {
    if (inLesson()) { const left = L0.filter((p) => !has(p)); if (roadGap(level, design)) { t = 'Lay the road: drag from one bolt across to the other.'; if (tool !== 'd') { nudge = 'd'; t = 'Choose Deck to lay the road.'; } else fingerAt = [0, 0, 4, 0]; } else if (!save.seen.fell && left.length) { t = 'That is a road. Press Drive and see if it holds.'; nudge = 'go'; } else if (left.length) { if (tool !== 't') { t = 'It needs holding up. Choose Timber.'; nudge = 't'; } else { t = 'Drag from the bolt in the rock up to the middle of the road.'; const p = left[0]; fingerAt = p; } } else { t = 'Two triangles, pushing back on the rock. Drive again.'; nudge = 'go'; } }
    else if (TIPS[level.id] && !save.done[level.id] && past.length < 4 && !peaks) t = TIPS[level.id]; }
  const e = $('#coach'); if (e.textContent !== t) { e.hidden = true; void e.offsetWidth; e.textContent = t; } e.hidden = !t; $('#drive').classList.toggle('nudge', nudge === 'go'); for (const b of document.querySelectorAll('.tool')) b.classList.toggle('nudge', b.dataset.t === nudge); show = fingerAt;
}
let show = null; function finger(now) { const e = $('#finger'), on = show && !drag && state === 'build' && $('#shade').hidden; e.hidden = !on; if (!on) return; const t = now / 1900 % 1, k = clamp((t - .15) / .6, 0, 1), s = k * k * (3 - 2 * k), [x, y] = view.toScreen(show[0] + (show[2] - show[0]) * s, show[1] + (show[3] - show[1]) * s); e.style.transform = `translate(${x}px,${y}px) scale(${t < .12 ? 1.35 - t * 3 : 1})`; e.style.opacity = t > .82 ? (1 - t) / .18 : t < .1 ? t * 10 : 1; }

// ---------------------------------------------------------------- the test drive

let look = { yaw: 0, pitch: 0, zoom: 1 }, speed = 1, slowT = 0, endT = 0, heatOn = 0, told = false;
function go() {
  if (roadGap(level, design)) { Sound.no(); toast('The road does not reach the other side yet'); return; }
  screen('run'); arm = null; peaks = null; firstBad = null; sim = new Sim(level, design); view.bridge.of = null; view.traffic(sim); view.sail = level.boats.length ? .01 : 0; view.overlay.visible = false; heatOn = save.opts.heat ? .75 : 0; view.heat(heatOn); $('#xray').setAttribute('aria-pressed', !!heatOn); $('#key').hidden = !heatOn; speed = save.opts.fast ? 2 : 1; $('#fast').setAttribute('aria-pressed', speed > 1); look = { yaw: 0, pitch: 0, zoom: 1 }; slowT = 0; endT = 0; told = false; Sound.go(); Sound.mood(1); $('#intro').hidden = true; who(); }
function who() { const n = sim.rides.length, d = sim.done; $('#who').textContent = n === 1 ? 'Test drive' : `${d} of ${n} across`; }
function stopRun() { const d = design, w = sim; peaks = new Map(); w.parts.slice(0, d.length).forEach((p, i) => peaks.set(d[i], p.m === 'd' ? p.hard : p.peak)); firstBad = w.first ? d[w.first.i] : null; sag = null; if (w.first?.bent) { const e = [firstBad.slice(0, 2), firstBad.slice(2, 4)]; if (w.first.end) e.reverse(); sag = e.find((q) => !isAnchor(level, ...q)) || null; } sim = null; view.traffic(null); view.bits.clear(); closeCard(); startBuild(false); }
function runFrame(dt) {
  const real = dt; if (slowT > 0) { slowT -= real; const k = slowT > .25 ? .22 : .22 + (1 - slowT / .25) * .78; dt *= k; view.slow = 1 - k; } else { view.slow = 0; dt *= speed; } sim.run(Math.min(dt, .1));
  for (const e of sim.events) {
    if (e.type === 'snap') { const big = e.t === sim.first.t; Sound.snap(e.m, big ? 1 : .45); view.bits.snap(e, COLS); view.shake = Math.max(view.shake, big ? 1 : .35); if (big && speed === 1) slowT = 1.15; if (navigator.vibrate) navigator.vibrate(big ? 60 : 15); }
    else if (e.type === 'splash') { Sound.splash(e.big); view.bits.splash(e.x, level.water, e.big, view.world.p.night ? '#a9c0ea' : '#f4fbfb'); view.world.ring(e.x, 0, Math.min(1.4, .4 + e.big * .4)); if (e.big > 1) view.shake = Math.max(view.shake, .6); }
    else if (e.type === 'crash') { Sound.crash(e.v); view.shake = Math.max(view.shake, Math.min(1, e.v * .1)); for (let i = 0; i < 6; i++) view.bits.puff(e.x, e.y, (Math.random() - .5) * 1.4, { vx: Math.random() - .5, vy: .5, s: .3, grow: 2, life: .8, a: .35, col: '#d8cbb4' }); }
    else if (e.type === 'across') { Sound.across(); who(); }
    else if (e.type === 'won') { endT = .7; Sound.won(); } else if (e.type === 'lost') { endT = sim.first ? 1.5 : .3; Sound.lost(); } } sim.events.length = 0;
  view.drive(sim, design); const lead = sim.rides.find((r) => r.state !== 'across') || sim.rides.at(-1), b = lead.bodies[0]; let load = 0; for (const p of sim.parts) if (!p.dead && !p.half) load = Math.max(load, p.load); Sound.drive(lead.state === 'go' ? lead.kind : null, b.vx, sim.over ? 0 : load);
  if (endT > 0 && (endT -= real) <= 0) { if (sim.over.won) win(); else lose(); }
  // The camera rides alongside, a little ahead, and holds the whole bridge if there is room.
  const up = view.w < view.h, L = level, x = clamp(b.x + 1, -1, L.w + 1), wide = view.fit(L.w + 5, 8), close = view.fit(up ? 11 : 17, 8), dist = Math.min(wide, close), k = clamp((wide - dist) / wide * 2.2, .25, 1), y = clamp(b.y, L.water, 99); const c = sim.over?.won ? .5 : 0;
  view.inset = { t: 60, b: $('#shade').hidden ? 20 : up ? 300 : 0, l: 0, r: $('#shade').hidden || up ? 0 : 390 }; Object.assign(view.goal, { x: L.w / 2 * (1 - k) + x * k, y: (L.rise / 2 - .6) * (1 - k) + (y - .2) * k, yaw: .36 + look.yaw + c * .2, pitch: .1 + look.pitch, dist: dist * look.zoom * (1 + c * .3) });
}
function best() { return daily ? save.daily[daily] : save.done[level.id]; }
function win() {
  const c = cost(design), g = level.goals, n = 1 + (c <= g[0]) + (c <= g[1]), was = best(), top = Math.max(...sim.parts.slice(0, design.length).map((p) => p.peak)); const rec = { c: Math.min(c, was?.c || 1e9), s: Math.max(n, was?.s || 0) }; if (daily) save.daily[daily] = { ...was, ...rec, d: pack(design) }; else save.done[level.id] = rec; keep(true); Sound.quiet(); Sound.mood(0);
  const nx = daily ? null : LEVELS[level.id + 1], line = n === 3 ? (was?.c > c ? 'Your cheapest yet.' : 'It could hardly be done for less.') : `${n === 1 ? 'Second' : 'Third'} star at ${money(g[n - 1])}.`, all = nx && nx.region !== level.region;
  card(`<h3>${['Across', 'Well built', 'Master builder'][n - 1]}</h3><div class="stars">${stars(n)}</div><div class="sum">${money(c)}</div><p>${line} The hardest-worked piece took ${Math.round(Math.min(1, top) * 100)}% of what it can bear.</p><div class="row">${nx ? `<button class="big" data-a="next">${all ? REGIONS.find((r) => r.id === nx.region).name : 'Next crossing'}</button>` : `<button class="big" data-a="home">Done</button>`}<button class="ic" data-a="edit" aria-label="Improve this bridge"><svg viewBox="0 0 24 24"><path d="M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19ZM13.500 7l3.500 3.500"/></svg></button><button class="ic" data-a="again" aria-label="Watch it again"><svg viewBox="0 0 24 24"><path d="M5 12a7 7 0 1 0 2.200-5.100M7.500 3v4h4"/></svg></button></div>`, 'side');
  document.querySelectorAll('#card .stars .on').forEach((e, i) => { e.style.animationDelay = .25 + i * .22 + 's'; setTimeout(() => state === 'run' && Sound.star(i), 260 + i * 220); });
}
function lose() {
  const o = sim.over, f = sim.first, m = f && MATS[f.m]; if (level === LEVELS[0] && !save.seen.fell) { save.seen.fell = 1; keep(); } Sound.quiet(); Sound.mood(0);
  const t = f ? [f.bent ? 'The road sagged' : `The ${m.word} gave way`, f.bent ? 'Nothing stiff was holding it up. Bolt a triangle to the joint marked with a red cross, above or below the road.' : f.push ? 'It was crushed: too much weight pushing along it. A shorter span or a stronger piece there will help.' : f.m === 'd' ? 'The road was pulled apart. Hold it up nearer the middle, or stiffen it with a beam.' : 'It was pulled apart. Share the load with another triangle, or use something stronger there.'] : o.why === 'stuck' ? [`The ${RIDES[o.ride.kind].name} got stuck`, 'The road sags or climbs too steeply for it.'] : [`The ${RIDES[o.ride.kind].name} went over`, 'The road tipped it off. Hold the deck steadier.'];
  card(`<h3>${t[0]}</h3><p>${t[1]}</p><div class="row"><button class="big" data-a="edit">Back to the bridge</button></div>`, 'side');
}

// ---------------------------------------------------------------- cards and buttons

let cardBack = null; function card(html, kind = '') { const s = $('#shade'); s.className = kind; $('#card').innerHTML = html; $('#card').style.animation = 'none'; void s.offsetWidth; $('#card').style.animation = ''; s.hidden = false; cardBack = document.activeElement; $('#card .big, #card button')?.focus({ preventScroll: true }); document.activeElement?.blur?.(); }
function closeCard() { $('#shade').hidden = true; }
const sw = (k, t, on) => `<button class="sw" role="switch" data-o="${k}" aria-checked="${!!on}">${t}<i></i></button>`, switches = () => sw('music', 'Music', save.opts.music) + sw('sound', 'Sounds', save.opts.sound) + sw('shake', 'Camera shake', save.opts.shake);
function menu() { Sound.tap(); card(`<h3>${level.name}</h3><p>${traffic(level)}.</p><div class="list"><button class="big" data-a="close" style="text-align:center">Keep building</button><div class="row" style="margin:0"><button class="btn" data-a="clear">Clear the bridge</button><button class="btn" data-a="${daily ? 'home' : 'map'}">${daily ? 'Leave' : 'All crossings'}</button></div>${switches()}</div>`); }
function settings() { card(`<h3>Settings</h3><div class="list">${switches()}<button class="big" data-a="close" style="text-align:center">Done</button></div>`); }
function billCard() { const g = level.goals, b = best(); card(`<h3>Stars</h3><p>One for getting everything across. The other two are for doing it cheaply.</p><div class="list"><div class="sw"><span class="st" style="display:flex">${stars(2, 2)}</span><b>${money(g[0])} or less</b></div><div class="sw"><span class="st" style="display:flex">${stars(3)}</span><b>${money(g[1])} or less</b></div></div>${b?.c ? `<p>Your cheapest so far: ${money(b.c)}.</p>` : ''}<div class="row"><button class="big" data-a="close">Keep building</button></div>`); }
$('#card').addEventListener('click', (e) => {
  const o = e.target.closest('[data-o]'); if (o) { const k = o.dataset.o; save.opts[k] = !save.opts[k]; o.setAttribute('aria-checked', save.opts[k]); Sound.start(); Sound.volumes(save.opts); Sound.tap(); view.calm = calm(); keep(); return; } const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return; Sound.tap();
  if (a === 'close') { closeCard(); coach(); } else if (a === 'home') { home(); } else if (a === 'map') { const r = region; veil(() => { closeCard(); showcase(r); screen('map'); mapText(r); frameShow(true); }); } else if (a === 'clear') { closeCard(); change(() => { design = []; }); peaks = null; view.heat(0); } else if (a === 'edit') stopRun(); else if (a === 'again') { closeCard(); go(); } else if (a === 'next') { const n = LEVELS[level.id + 1]; if (isOpen(n.id)) enter(n); else home(); }
});
$('#shade').addEventListener('pointerdown', (e) => { if (e.target === $('#shade') && state !== 'run') { closeCard(); coach(); } });
const press = (id, f) => $(id).addEventListener('click', () => { Sound.start(); f(); });
press('#go', () => { const n = nextUp(); Sound.go(); if (n < 0) openMap(); else enter(LEVELS[n]); }); press('#toMap', () => { Sound.tap(); const n = nextUp(); openMap(n < 0 ? region : REGIONS.findIndex((r) => r.id === LEVELS[n].region)); }); press('#toDaily', () => { Sound.go(); enter(today(), day()); }); press('#toSet', settings); $('[data-home]').addEventListener('click', () => { Sound.tap(); screen('title'); titleText(); frameShow(false); });
press('#prev', () => turn(-1)); press('#next', () => turn(1)); $('#tiles').addEventListener('click', (e) => { const b = e.target.closest('.tile'); if (b && !b.disabled) { Sound.start(); Sound.go(); enter(LEVELS[+b.dataset.l]); } });
press('#menu', menu); press('#bill', () => { Sound.tap(); billCard(); }); press('#undo', () => step(past, future)); press('#redo', () => step(future, past)); press('#fit', () => { Sound.tap(); const b = box(); cam = { x: b.x, y: (b.lo + b.hi) / 2, dist: whole }; aim(); }); press('#drive', go);
press('#hint', () => { idea = !idea; Sound.tap(); bill(); if (idea) toast(level.idea ? `One way to do it, for ${money(cost(level.idea))}` : 'No hint for this one', 3000); }); $('#tools').addEventListener('click', (e) => { const b = e.target.closest('.tool'); if (b) { Sound.start(); setTool(b.dataset.t); } });
press('#stop', stopRun); press('#fast', () => { speed = speed > 1 ? 1 : 2; save.opts.fast = speed > 1; $('#fast').setAttribute('aria-pressed', speed > 1); Sound.tap(); keep(); }); press('#xray', () => { heatOn = heatOn ? 0 : .75; save.opts.heat = !!heatOn; view.heat(heatOn); $('#xray').setAttribute('aria-pressed', !!heatOn); $('#key').hidden = !heatOn; Sound.tap(); keep(); });
addEventListener('keydown', (e) => {
  if (e.metaKey || (e.ctrlKey && !/^[zy]$/i.test(e.key)) || e.altKey) return; const k = e.key.toLowerCase(), open = !$('#shade').hidden; if (k === 'escape') { if (open && state !== 'run') { closeCard(); coach(); } else if (state === 'run') stopRun(); else if (state === 'build') { if (arm || drag) { arm = null; drag = null; dirty = true; } else menu(); } else if (state === 'map') $('[data-home]').click(); return; }
  if (open) { if ((k === ' ' || k === 'enter') && !e.target.closest?.('button')) { e.preventDefault(); $('#card .big')?.click(); } return; } if (state === 'map') { if (k === 'arrowleft') turn(-1); if (k === 'arrowright') turn(1); return; } if (state === 'title') { if (k === 'enter' && e.target === body) $('#go').click(); return; }
  if (state === 'run') { if (k === ' ') { e.preventDefault(); stopRun(); } if (k === 'f') $('#fast').click(); return; } if (state !== 'build') return;
  if (k === ' ') { e.preventDefault(); go(); } else if (k === 'z') { e.preventDefault(); e.shiftKey ? step(future, past) : step(past, future); } else if (k === 'y') { e.preventDefault(); step(future, past); } else if (k === 'e' || k === 'x') setTool('cut'); else if (k === 'm') setTool('move'); else if (k === 'h') $('#hint').click(); else if (level.mats[+k - 1]) setTool(level.mats[+k - 1]);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { Sound.pause(); keep(true); } else { Sound.resume(); last = 0; } });
addEventListener('resize', () => { view.size(); if (!level) return; if (state === 'build') { frameBuild(); snapEye(); } else if (state !== 'run') frameShow(true); });
cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 400); });

// ---------------------------------------------------------------- every frame

let last = 0, slowFrames = 0, frames = 0, odd = 0;
function frame(now) {
  requestAnimationFrame(frame); if (!level || document.hidden || !view.world) return; const raw = last ? (now - last) / 1000 : 0, dt = Math.min(raw, .05); if (dt && idle > 1.2 && state === 'build' && !dirty && (odd ^= 1)) return; last = now; idle += dt;
  if (state === 'build') { if (drag?.kind === 'draw' || drag?.kind === 'move') edge(dt); view.ease(dt, 5); view.place(view.eye); drawBuild(now); finger(now); } else if (state === 'run') { runFrame(dt); view.ease(dt, 2.6); } else { orbit += dt; sim.run(dt); sim.events.length = 0; view.drive(sim, design); if (sim.over && sim.rides.at(-1).bodies.at(-1).x > level.w + 26) demo(); frameShow(false); view.ease(dt, 1.4); }
  view.draw(dt);
  // Give up some sharpness if this machine cannot keep up.
  if (raw > 0 && raw < .3 && idle < 1.2 | state !== 'build') { frames++; if (raw > .024) slowFrames++; if (frames >= 90) { if (slowFrames > 55 && view.quality > .5) { view.quality = Math.max(.5, view.quality - .17); view.size(); } frames = slowFrames = 0; } }
}
// Drag a piece to the edge of the screen and the view follows.
function edge(dt) { const m = 44, g = drag, vx = g.px < m ? -1 : g.px > view.w - m ? 1 : 0, py = g.py, vy = py < 80 ? 1 : py > view.h - 60 ? -1 : 0; if (!vx && !vy || cam.dist > whole * .97 || !g.moved && g.kind === 'draw') return; cam.x += vx * dt * cam.dist * .22; cam.y += vy * dt * cam.dist * .16; aim(); snapEye(); view.place(view.eye); pull(); }

Sound.volumes(save.opts); titleText(); screen('title'); if (document.fonts?.load) document.fonts.load('800 40px "National Park"').catch(() => {});
{ const n = nextUp(); showcase(n < 0 ? 5 : REGIONS.findIndex((r) => r.id === LEVELS[n].region)); view.draw(0); requestAnimationFrame(() => requestAnimationFrame(() => $('#veil').classList.add('off'))); requestAnimationFrame(frame); }
// For tests: what is going on, and where things are on the screen.
globalThis.trestle = { get state() { return state; }, get level() { return level; }, get design() { return design; }, set design(d) { design = d; settle(); }, get sim() { return sim; }, view, Sound, at: (x, y) => { view.place(view.eye); return view.toScreen(x, y); }, enter: (i) => enter(LEVELS[i]), go, skip(t) { for (let i = 0; i < t * 60 && state === 'run'; i++) { runFrame(1 / 60); view.ease(1 / 60, 2.6); view.bits.tick(1 / 60, level.water); } }, frame: () => view.r.info.render };
if (touchy) body.classList.add('touch');
