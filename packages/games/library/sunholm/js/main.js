// The game around the town: input, building, menus, islands and saving.
import { B, CATS, HOMES, NEEDS, FLOWS, ISLANDS, TIERS, isle as findIsle } from './data.js';
import { Town, TAX, D4 } from './sim.js';
import { View, GLYPH, iconTint } from './view.js';
import { MODELS } from './models.js';
import { Sound } from './audio.js';
import { LESSONS, face, makeAsk, askNow } from './asks.js';
import { DEMO } from './demo.js';

const $ = (id) => document.getElementById(id), KEY = 'sunholm.v1', fmt = (n) => Math.round(n).toLocaleString('en-US'), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const STAR = '<path d="M12 2.200l2.900 6.300 6.900.800-5.100 4.700 1.400 6.800L12 17.400l-6.100 3.400 1.400-6.800L2.200 9.300l6.900-.800z"/>', star = (on, x = '') => `<svg viewBox="0 0 24 24" class="${on ? 'on' : ''} ${x}">${STAR}</svg>`;
const icon = (k) => `<svg viewBox="0 0 24 24" style="color:${iconTint(k) || 'inherit'};fill:${['road', 'goods', 'theatre', 'school', 'coin', 'sad'].includes(k) ? 'none' : 'currentColor'}"><path d="${GLYPH[k]}"/></svg>`;

// ---- saving --------------------------------------------------------------------------------
const fresh = () => ({ v: 1, ts: 0, cur: 'pippin', towns: {}, stars: {}, best: 0, sound: true, music: true, day: false, open: 0 });
let S = fresh(); try { const r = JSON.parse(localStorage.getItem(KEY)); if (r && r.v === 1) S = { ...fresh(), ...r }; } catch {}
let town, view, loaded = null, savedAt = 0;
function save() {
  if (!town || loaded === 'demo' || !town.touched) return; const now = Date.now(); S.towns[loaded] = { ...town.save(), ts: now }; S.ts = now; S.cur = loaded; if (!town.isle.open) S.stars[loaded] = (S.stars[loaded] || 0) | town.stars; S.best = Math.max(S.best, town.peak); savedAt = performance.now();
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {}
}
const starsOf = (id) => [0, 1, 2].filter((k) => (S.stars[id] || 0) & (1 << k)).length, allStars = () => ISLANDS.reduce((s, i) => s + starsOf(i.id), 0);
const unlocked = (k) => k === 0 || !!(S.stars[ISLANDS[k - 1].id] & 1) || !!S.towns[ISLANDS[k].id];

// ---- screens -------------------------------------------------------------------------------
let screen = 'load', speed = 1, tool = null, cat = null, clearing = false, undo = [], picked = null, thumbs = {};
function go(s) { screen = s; document.body.dataset.s = s; closeSheet(); $('banner').innerHTML = ''; view.quiet = s !== 'game'; if (s !== 'game') { pickTool(null); inspect(null); } }
function open(id, demo) {
  save(); const key = demo ? 'demo' : id; if (loaded !== key) { town = new Town(id, demo ? DEMO.save : S.towns[id], demo ? 9999 : S.best); view.load(town); loaded = key; undo = []; town.touched = !demo && !!S.towns[id]; $('bUndo').disabled = true; lastGoal = ''; for (let i = 0; i < 2; i++) town.step(0.02); town.events.length = 0; view.stand(); }
}
const frameTitle = () => { view.offset = view.w > view.hh * 1.1 ? [-view.w * 0.17, 0] : [0, -view.hh * 0.015]; };
function title() {
  save(); const fresh1 = !S.towns[S.cur]; open(fresh1 ? DEMO.id : S.cur, fresh1); go('title'); Object.assign(view.to, { x: 0, z: 0, d: view.fit() * (view.w < view.hh ? 0.62 : 0.6), tilt: -0.24 }); view.at.d = Math.min(view.at.d, view.to.d * 1.15);
  frameTitle();
  $('bPlay').innerHTML = fresh1 ? '<b>Play</b>' : `<b>Continue</b><span>${findIsle(S.cur).name}${S.towns[S.cur].p ? `, ${fmt(S.towns[S.cur].p)} people` : ''}</span>`; $('bIsles').hidden = false;
}
function play(id) {
  const first = !S.towns[id]; open(id); go('game'); view.offset = null; view.to.yaw = Math.PI / 4 + Math.round((view.to.yaw - Math.PI / 4) / (Math.PI / 2)) * (Math.PI / 2); view.to.tilt = 0; const p = town.w.port;
  let x = view.wx(p.x + 0.5), z = view.wx(p.y + 0.5); const h = town.list.filter((b) => b.t === 'home'); if (!h.length) { const [a, b] = D4[p.d]; x -= a * 2.6; z -= b * 2.6; } else { x = h.reduce((s, b) => s + view.wx(b.x), 0) / h.length; z = h.reduce((s, b) => s + view.wx(b.y), 0) / h.length; }
  Object.assign(view.to, { x, z, d: view.w < view.hh ? 21 : 22 }); if (first) { view.at.d = view.fit(); town.touched = true; } setSpeed(1); buildTabs(); hud(true); save();
  $('banner').replaceChildren(el('div', 'arrive', `<h2>${town.isle.name}</h2><p>${town.isle.line}</p>`)); setTimeout(() => $('banner').querySelector('.arrive')?.remove(), 3700);
}

// ---- top of the screen ---------------------------------------------------------------------
const FL = ['water', 'food', 'power', 'goods']; let shown = {}, hudT = 0;
function goalPop() { const g = town.isle.pop; return town.isle.open ? [100, 200, 400, 800, 1200, 2000, 4000].find((v) => v > town.pop) || 9999 : !(town.stars & 1) ? g[0] : !(town.stars & 2) ? g[1] : null; }
function hud(now) {
  const t = town, g = goalPop(); $('pop').textContent = fmt(t.pop); $('popGoal').textContent = g ? `/ ${fmt(g)}` : ''; $('popBar').style.width = (g ? clamp(t.pop / g, 0, 1) * 100 : 100) + '%'; $('stars').innerHTML = t.isle.open ? '' : [0, 1, 2].map((k) => star(t.stars & (1 << k))).join('');
  shown.c = now ? t.coins : (shown.c ?? t.coins) + (t.coins - (shown.c ?? t.coins)) * 0.5; $('coins').textContent = fmt(Math.abs(shown.c - t.coins) < 2 ? t.coins : shown.c); const n = Math.round(t.net); $('net').textContent = (n < 0 ? '−' : '+') + fmt(Math.abs(n)) + ' a min'; $('net').className = n < 0 ? 'neg' : 'pos';
  const chips = []; for (const k of FL) { const f = t.flow[k], s = f.make - f.use, use = t.open({ water: 'well', food: 'fisher', power: 'wind', goods: 'sawmill' }[k]) || f.make || f.use; if (!use) continue; const dry = t.list.some((b) => b.dry?.[k]); chips.push(`<span class="${dry || (s < -0.5 && !FLOWS[k].buy) ? 'low' : s < f.use * 0.1 && f.use > 0 ? 'thin' : ''}">${icon(k)}${Math.round(s)}</span>`); }
  const idle = t.workers - t.jobs; chips.push(`<span class="${t.pop > 25 && idle > t.workers * 0.3 ? 'thin' : t.jobs && -idle > t.jobs * 0.25 ? 'thin' : ''}"><svg viewBox="0 0 24 24" style="color:#5b6f78"><path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"/></svg>${idle > 0 ? idle : idle < 0 ? idle : 0}</span>`);
  const m = Math.round(t.mood); chips.push(`<span class="${m < 40 ? 'low' : m < 50 ? 'thin' : ''}"><svg viewBox="0 0 24 24" style="color:${m >= 70 ? '#2c8c4e' : m >= 50 ? '#c98a12' : '#cf3f28'}"><path d="M12 3a9 9 0 1 0 .01 0zM8.500 9.500v1M15.500 9.500v1M${m >= 65 ? '8 14.500c2 2.500 6 2.500 8 0' : m >= 45 ? '8.500 15.500h7' : '8 16.500c2-2.500 6-2.500 8 0'}"/></svg>${m}</span>`);
  const h = chips.join(''); if (h !== shown.f) $('flows').innerHTML = shown.f = h; $('flows').setAttribute('aria-label', `Spare: ${FL.map((k) => `${k} ${Math.round(t.flow[k].make - t.flow[k].use)}`).join(', ')}. ${idle > 0 ? idle + ' without work' : 'Everyone has work'}. Mood ${m}.`);
  goal(); if (picked) inspect(picked, true); if (cat) for (const c of $('tray').children) c.classList.toggle('poor', !c.classList.contains('lock') && t.cost(c.dataset.t) > t.coins);
}

// ---- lessons and requests --------------------------------------------------------------------
let lastGoal = '', folded = false;
function goal() {
  const t = town, box = $('goal'); let now, title, text, gift = 0, who = 3, tag;
  const teach = t.isle.id === 'pippin' && t.lesson < LESSONS.length;
  if (teach) { const L = LESSONS[t.lesson]; now = L[1](t); [text, , , title] = L; tag = 'L' + t.lesson; gift = [40, 40, 40, 60, 80, 120, 150][t.lesson]; }
  else if (t.ask) { now = askNow(t, t.ask); if (!now) { t.ask = null; t.wait = 6; } else { ({ title, text, gift, who } = t.ask); tag = 'A' + t.asked; } }
  if (!now) { box.hidden = true; view.marks = view.marks.filter((m) => !m.ask); return; }
  if (now[0] >= now[1] && !box.done) { box.done = 1; t.coins += gift; Sound.coin(); toast(`${teach ? 'Well done' : 'Thank you!'} +${gift} coins`, 'coin'); setTimeout(() => { box.done = 0; if (teach) t.lesson++; else { t.ask = null; t.asked++; t.wait = 14 + Math.random() * 20; } save(); pulse(); }, 700); }
  const h = `${tag}|${now}`; if (h !== lastGoal) { const nu = !lastGoal.startsWith(tag + '|'); lastGoal = h; if (nu) { $('goalFace').innerHTML = face(who); box.querySelector('b').textContent = title; box.querySelector('p').textContent = text; box.classList.remove('min'); folded = false; box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop'); view.marks = view.marks.filter((m) => !m.ask); if (t.ask?.k === 'pretty' && !teach) { const b = t.on[t.i(t.ask.x, t.ask.y)]; if (b) { const p = view.place(b); view.marks.push({ ask: 1, x: p.x, y: p.y + view.tall(b) + 0.55, z: p.z, icon: 'beauty3', s: 1.35 }); } } pulse(); }
    box.querySelector('s').style.width = clamp(now[0] / now[1], 0, 1) * 100 + '%'; box.querySelector('strong').textContent = now[1] > 1 ? `${fmt(now[0])} of ${fmt(now[1])}` : `+${gift}`; }
  box.hidden = !!picked && innerWidth < 900;
}
function pulse() { // show where the lesson's building is
  for (const e of document.querySelectorAll('.pulse')) e.classList.remove('pulse'); const w = town?.isle.id === 'pippin' && town.lesson < LESSONS.length ? LESSONS[town.lesson][2] : null; if (!w || tool === w) return; const c = $('tray').querySelector(`[data-t="${w}"]`); if (c && cat) { c.classList.add('pulse'); c.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } else $('tabs').querySelector(`[data-c="${B[w].cat}"]`)?.classList.add('pulse');
}

// ---- the dock --------------------------------------------------------------------------------
const TAB = { town: 'M3 11.500 12 4l9 7.500M5.500 10v10h13V10M10 20v-6h4v6', supply: 'M13.500 2 5 13.500h5.500L9.500 22 19 9.500h-6z', work: 'M3 20V10l6 4v-4l6 4V4h5v16z', service: 'M12 4 2 9l10 5 10-5zM6 11.500V17c2 2 10 2 12 0v-5.500', beauty: 'M12 21v-7M12 14c-4.500 0-6-3-6-5.500S8.500 3 12 3s6 3 6 5.500S16.500 14 12 14z', clear: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5' };
function buildTabs() {
  $('tabs').replaceChildren(...[...CATS, ['clear', 'Remove']].map(([k, n]) => { const b = el('button', k === 'clear' ? 'clear' : '', `<svg viewBox="0 0 24 24"><path d="${TAB[k]}"/></svg>${n}`); b.dataset.c = k; b.onclick = () => { Sound.tap(); if (k === 'clear') { const on = !clearing; pickTool(null); showTray(null); setClearing(on); } else { clearing = false; if (cat === k && !tool) showTray(null); else { pickTool(null); showTray(k); } } }; return b; })); marks();
}
function marks() { for (const b of $('tabs').children) { const on = b.dataset.c === 'clear' ? clearing : b.dataset.c === cat; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } dockTop(); pulse(); }
const dockTop = () => requestAnimationFrame(() => $('game').style.setProperty('--dockTop', $('tools').getBoundingClientRect().top + 'px'));
function name(t) { return t === 'wonder' ? town.isle.wonder[0] : B[t].name; }
function showTray(k) {
  cat = k; const tr = $('tray'); inspect(null); if (!k) { tr.hidden = true; marks(); return; }
  tr.replaceChildren(...Object.keys(B).filter((t) => B[t].cat === k && (t !== 'vent' || town.isle.look === 'ash')).sort((a, b) => (town.open(b) - town.open(a)) || B[a].at - B[b].at).map((t) => { const ok = town.open(t), c = el('button', 'card' + (ok ? '' : ' lock') + (news.has(t) ? ' new' : ''), `<img alt="" src="${thumbs[t === 'wonder' ? 'wonder_' + town.isle.wonder[0] : t]}"><b>${ok || t !== 'wonder' ? name(t) : 'Landmark'}</b><span>${ok ? fmt(town.cost(t)) : `${t === 'wonder' ? town.isle.pop[0] : B[t].at} people`}</span>`); c.dataset.t = t; c.onclick = () => { if (dragged) return; Sound.tap(); if (!ok) return toast(`Opens when ${town.isle.name} reaches ${t === 'wonder' ? town.isle.pop[0] : B[t].at} people`); news.delete(t); c.classList.remove('new'); pickTool(tool === t ? null : t); }; return c; }));
  tr.hidden = false; tr.scrollLeft = 0; marks(); hud();
}
let dragged = false; { let x0 = 0, s0 = 0, on = false; const tr = $('tray'); tr.addEventListener('pointerdown', (e) => { dragged = false; if (e.pointerType !== 'mouse') return; on = true; x0 = e.clientX; s0 = tr.scrollLeft; }); addEventListener('pointermove', (e) => { if (!on) return; if (Math.abs(e.clientX - x0) > 5) dragged = true; tr.scrollLeft = s0 - e.clientX + x0; }); addEventListener('pointerup', () => { on = false; setTimeout(() => (dragged = false)); }); tr.addEventListener('wheel', (e) => { tr.scrollLeft += e.deltaY + e.deltaX; }, { passive: true }); }
const news = new Set();
function hint(t) { const h = $('hint'); h.hidden = !t; if (t) h.firstElementChild.textContent = t; dockTop(); }
function setClearing(on) { clearing = on; ghost = null; $('view').classList.toggle('clearing', on); if (on) { inspect(null); view.gridOn = true; hint(`${matchMedia('(hover:hover)').matches ? 'Click' : 'Tap'} what should go, or drag along roads and trees. Half the price comes back.`); } drawGhost(); marks(); }
function pickTool(t) { tool = t; $('dock').classList.toggle('holding', !!t); clearing = false; $('view').classList.remove('clearing'); ghost = null; if (t) inspect(null); for (const c of $('tray').children) c.classList.toggle('on', c.dataset.t === t); hint(t ? (t === 'wonder' ? `${name(t)}. ${B[t].text}` : B[t].text) : ''); if (view) { view.gridOn = !!t; drawGhost(); } if ($('tabs').children.length) marks(); }
$('hint').lastElementChild.onclick = () => { Sound.tap(); pickTool(null); };
function setSpeed(v) { speed = v; for (const b of $('speed').children) { b.classList.toggle('on', +b.dataset.v === v); b.setAttribute('aria-pressed', +b.dataset.v === v); } }
for (const b of $('speed').children) b.onclick = () => { Sound.tap(); setSpeed(+b.dataset.v); };

// ---- building ---------------------------------------------------------------------------------
let ghost = null, stroke = null; // where the building in hand would go; what the finger is drawing
function heat(t) { // colours the ground by what matters for this building
  const n = town.n, W = town.w; const seen = (i) => W.h[i] && !town.road[i];
  if (t === 'home' || t === 'park' || t === 'statue' || t === 'garden' || t === 'guest') return (put) => { for (let i = 0; i < n * n; i++) if (seen(i)) { const q = town.beauty[i], b = town.on[i]; if (b && b.t !== 'home') continue; if (q >= 0.8) put(i, 70, 190, 110, clamp(28 + q * 17, 0, 150)); else if (q < -0.3) put(i, 200, 70, 50, clamp(40 - q * 22, 0, 160)); } };
  const f = { farm: 2, sawmill: 1 }[t]; if (f) return (put) => { for (let i = 0; i < n * n; i++) { const x = i % n, y = (i / n) | 0, q = town.feat(x, y); if (t === 'farm' ? q === 3 && !town.on[i] && !town.road[i] : q === 1) put(i, t === 'farm' ? 255 : 70, t === 'farm' ? 205 : 190, t === 'farm' ? 80 : 110, 105); } };
  if (B[t].coast) return (put) => { for (let i = 0; i < n * n; i++) if (!town.block(t, i % n, (i / n) | 0)) put(i, 90, 215, 225, 130); };
  if (t === 'quarry' || t === 'vent') return (put) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!town.block(t, x, y)) for (let a = 0; a < B[t].s; a++) for (let b = 0; b < B[t].s; b++) put(town.i(x + a, y + b), 255, 205, 80, 120); };
  if (t === 'wind' || t === 'tower') return (put) => { for (let i = 0; i < n * n; i++) if (seen(i) && W.h[i] > 1 && !town.on[i]) put(i, 90, 215, 225, 30 + W.h[i] * 24); };
  return null;
}
function drawGhost() {
  const L = $('label'); if (view.ghostRoad && !(stroke?.road)) { view.ghostRoad = null; view.paint(); view.bridges(); } view.glow = null; if (view.stick) { view.stick.drop(); view.stick = null; }
  if (!tool && screen === 'game' && (clearing || picked?.tile !== undefined)) return aim();
  if (!tool || screen !== 'game') { view.shade(null); L.hidden = true; view.marks = view.marks.filter((m) => m.ask); view.stand(); return; }
  const base = heat(tool), on = ghost && town.inside(ghost.x, ghost.y) && town.on[town.i(ghost.x, ghost.y)], g = on && (stroke?.list || undo[undo.length - 1]?.list)?.includes(on) ? null : ghost; let J = null; view.marks = view.marks.filter((m) => m.ask);
  if (g && tool !== 'road') { J = town.judge(tool, g.x, g.y); const s = B[tool].s;
    if (!J.bad || !/sea/.test(J.bad)) { const b = { t: tool, x: g.x, y: g.y, s, lv: tool === 'home' ? 1 : 0, face: 1, id: -1 }; if (B[tool].coast) b.face = town.seaward(b); else b.face = (town.roadside(b).find(([i]) => town.linked[i]) || [0, 1])[1]; const p = view.place(b); if (!town.h(g.x, g.y)) p.y = 0.12; view.stick = view.ghostBatch(view.model(b), view.variant(b), p, J.bad ? 1 : 0, tool); }
    if (J.homes?.length) { view.glow = new Map(J.homes.map((b) => [b.id, 0.26])); for (const b of J.homes.slice(0, 60)) { const p = view.place(b); view.marks.push({ x: p.x, y: p.y + view.tall(b) + 0.3, z: p.z, icon: B[tool].serve?.[0] || (tool === 'cafe' ? 'coin' : 'beauty3'), s: 0.72 }); } }
    if (J.sad) for (const b of J.sad.slice(0, 40)) { const p = view.place(b); view.marks.push({ x: p.x, y: p.y + view.tall(b) + 0.3, z: p.z, icon: 'smoke', s: 0.72 }); } }
  view.stand(); view.shade((put) => { base?.(put); if (!J) return; const s = B[tool].s, c = (s - 1) / 2, f = { x: g.x, y: g.y, s }; if (!J.bad && (J.r || J.smoke)) town.reach(f, J.r || J.smoke, (i) => { if (town.w.h[i]) J.r ? put(i, 255, 214, 92, 120) : put(i, 150, 120, 130, 120); }); for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) if (town.inside(g.x + a, g.y + b)) put(town.i(g.x + a, g.y + b), J.bad ? 226 : 255, J.bad ? 70 : 255, J.bad ? 50 : 255, 200); });
  let text = '', small = '', bad = false, at = null;
  if (J) { bad = !!J.bad; text = J.bad || J.say || name(tool); small = J.warn || ''; const c = (B[tool].s - 1) / 2, h = town.h(g.x, g.y) ? view.tileY(town.i(g.x, g.y)) : 0.1; at = [view.wx(g.x) + c, h + view.tall({ t: tool, lv: 1 }) + 0.35, view.wx(g.y) + c]; }
  if (stroke?.road) { const p = stroke.path, cost = p ? p.reduce((s, i) => s + town.roadCost(i), 0) : 0; bad = !p || cost > town.coins; text = !p ? 'A road cannot reach there' : cost > town.coins ? `${fmt(cost - town.coins)} coins short` : cost ? `${p.filter((i) => !town.road[i]).length} tiles, ${cost} coins` : 'Already a road'; const e = p ? p[p.length - 1] : stroke.end; if (e !== undefined) at = [view.wx(e % town.n), view.tileY(e) + 0.7, view.wx((e / town.n) | 0)]; }
  L.hidden = !at; if (at) { L.className = bad ? 'bad' : ''; L.textContent = text; if (small) L.append(el('small', '', small)); L.at = at; placeLabel(); }
}
function placeLabel() { const L = $('label'); if (L.hidden || !L.at) return; const [x, y] = view.screen(...L.at), w = L.offsetWidth, h = L.offsetHeight; L.style.transform = `translate(${clamp(x - w / 2, 8, view.w - w - 8)}px,${Math.max(64, y - h - 8)}px)`; }
function pushUndo(u) { undo.push(u); if (undo.length > 30) undo.shift(); $('bUndo').disabled = false; town.touched = true; }
function did() { view.refresh(); hud(); save(); }
function putDown(x, y, group) {
  const J = town.judge(tool, x, y); if (J.bad) { if (!group) { Sound.bad(); if (/short/.test(J.bad)) flashCoins(); drawGhost(); } return false; }
  const b = town.build(tool, x, y); if (!b) return false; town.events = town.events.filter((e) => e.b !== b); const big = tool === 'wonder'; view.pop(b, big ? 'rise' : 'drop'); view.dust(b); Sound.place(b.s); buzz(8); if (big) toast(`Work begins on the ${name(tool)}`); if (group) group.push(b); else pushUndo({ k: 'build', list: [b] }); return true;
}
function flashCoins() { const c = $('bCoins'); c.classList.remove('no'); void c.offsetWidth; c.classList.add('no'); }
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };
$('bUndo').onclick = () => {
  const u = undo.pop(); $('bUndo').disabled = !undo.length; if (!u) return; Sound.undo();
  if (u.k === 'build') for (const b of u.list) { if (town.list.includes(b)) town.raze(b, 1); } else if (u.k === 'road') { for (const i of u.tiles) town.unpave(i, true); town.coins += u.cost; for (const i of u.was) town.gone[i] = 0; town.dirty = true; town.settle(); town.count(); }
  else if (u.k === 'raze') { if (!town.block(u.b.t, u.b.x, u.b.y)) { town.coins -= u.back; const b = town.put(u.b.t, u.b.x, u.b.y, { lv: u.b.lv, pop: u.b.pop, was: u.b.was }); town.settle(); town.count(); view.pop(b, 'drop'); } } else if (u.k === 'unpave') { town.repave(u.tiles, u.back); } else if (u.k === 'fell') { for (const i of u.tiles) town.fell(i, 0); }
  town.events.length = 0; view.refresh(u.k !== 'raze'); hud(); save(); drawGhost();
};
// What the remove tool would take at a spot: a building, or a tile of road or trees. Otherwise why not.
function removable(p) {
  const i = p && town.inside(p.x, p.y) ? town.i(p.x, p.y) : -1, b = p?.b || (i >= 0 ? town.on[i] : null);
  if (b) return B[b.t].fixed ? { b, why: 'The harbour stays. Every road starts there.' } : { b, text: `Remove ${b.t === 'home' ? HOMES[b.lv].name.toLowerCase() : name(b.t).toLowerCase()}, ${fmt(town.cost(b.t) / 2)} back` };
  if (i < 0) return { why: 'Nothing to remove here' };
  if (town.road[i]) return i === town.i(...town.w.port.road) ? { i, why: 'The harbour needs this piece of road' } : { i, kind: 'road', text: `Remove ${town.w.h[i] ? 'road' : 'bridge'}, ${Math.floor(town.roadPrice(i) / 2)} back` };
  const f = town.feat(p.x, p.y); if (f === 1) return { i, kind: 'tree', text: 'Cut down trees' };
  return { i, why: f === 2 ? 'Rock is too hard to clear' : f === 4 ? 'The vent stays' : 'Nothing to remove here' };
}
function aim() {
  const L = $('label'), i0 = picked?.tile, R = clearing ? ghost && removable(ghost) : { i: i0, kind: 1 }; view.marks = view.marks.filter((m) => m.ask); L.hidden = true;
  view.shade((put) => { if (!R || (R.why && !R.b && !/Rock|vent|harbour/.test(R.why))) return; const no = R.why || !clearing, c = no ? [255, 255, 255, 170] : [226, 70, 50, 210]; if (R.b) for (let a = 0; a < R.b.s; a++) for (let q = 0; q < R.b.s; q++) put(town.i(R.b.x + a, R.b.y + q), ...c); else put(R.i, ...c); });
  if (clearing && R?.b && !R.why) view.stick = view.ghostBatch(view.model(R.b), view.variant(R.b), view.place(R.b), 1, R.b.t);
  view.stand(); if (!clearing || !R || R.why === 'Nothing to remove here') return;
  const p = R.b ? view.place(R.b) : { x: view.wx(R.i % town.n), y: Math.max(0.1, view.tileY(R.i)), z: view.wx((R.i / town.n) | 0) }; L.hidden = false; L.className = R.why ? '' : 'bad'; L.textContent = R.why || R.text; L.at = [p.x, p.y + (R.b ? view.tall(R.b) + 0.3 : 0.6), p.z]; placeLabel();
}
function clearAt(p) {
  const R = removable(p); if (R.why) { Sound.bad(); return toast(R.why); }
  if (!R.b) { const s = { kind: R.kind, tiles: [], back: 0 }; sweep(s, R.i); return swept(s); }
  const b = R.b; view.dust(b, 1.5); const back = town.raze(b); Sound.raze(); buzz(8); pushUndo({ k: 'raze', b, back }); toast(`${name(b.t)} removed, ${fmt(back)} coins back`); ghost = null; did(); drawGhost();
}
function sweep(s, i) { if (s.kind === 'road') { s.back += town.unpave(i); view.refresh(); } else { town.fell(i); view.refresh(true); } s.tiles.push(i); Sound.raze(); }
function sweepTo(s, x, y) { // every tile between the last pointer position and this one, so a fast drag leaves no gaps
  const [X, Y] = s.at, k = Math.max(1, Math.ceil(Math.hypot(x - X, y - Y) / 10)); s.at = [x, y];
  for (let q = 1; q <= k; q++) { ghost = under(X + ((x - X) * q) / k, Y + ((y - Y) * q) / k, true); const R = removable(ghost); if (R.kind === s.kind) sweep(s, R.i); } drawGhost();
}
function swept(s) { const n = s.tiles.length; if (!n) return; pushUndo({ k: s.kind === 'road' ? 'unpave' : 'fell', tiles: s.tiles, back: s.back }); buzz(8); toast(s.kind === 'road' ? `${n > 1 ? `${n} pieces of road` : 'Road'} removed, ${s.back} coins back` : 'Trees cut down'); did(); drawGhost(); }

// ---- fingers, mouse and keys ---------------------------------------------------------------------
const cv = $('view'), P = new Map(); let pinch = null, down = null;
const under = (x, y, solid) => view.ground(x, y, solid);
function ghostAt(x, y) { const p = under(x, y); if (!p) return null; const s = B[tool].s; return s === 1 ? { x: p.x, y: p.y } : { x: Math.round(p.wx + town.n / 2 - s / 2), y: Math.round(p.wz + town.n / 2 - s / 2) }; }
function setGhost(g) { if (g && ghost && g.x === ghost.x && g.y === ghost.y) return; ghost = g; drawGhost(); }
function panBy(dx, dy) { const a = under(view.w / 2, view.hh / 2) || { wx: 0, wz: 0 }, k = (view.at.d * 2 * Math.tan((view.cam.fov * Math.PI) / 360)) / view.hh, y = view.at.yaw, f = 1.18; view.to.x -= (Math.cos(y) * dx + Math.sin(y) * dy * f) * k; view.to.z -= (-Math.sin(y) * dx + Math.cos(y) * dy * f) * k; view.limit(); }
function roadTo(x, y) { const p = under(x, y); if (!p) return; const i = town.inside(p.x, p.y) ? town.i(p.x, p.y) : -1; if (i < 0 || i === stroke.end) return; stroke.end = i; stroke.path = town.route(stroke.from, i); const c = stroke.path?.reduce((s, q) => s + town.roadCost(q), 0) || 0; view.ghostRoad = stroke.path?.filter((q) => !town.road[q]).map((q) => [q, c <= town.coins]) || []; view.paint(); view.bridges(); Sound.tick(stroke.path?.length || 0); drawGhost(); }
cv.addEventListener('pointerdown', (e) => {
  Sound.start(); if (screen !== 'game') return; cv.setPointerCapture?.(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.preventDefault(); cv.focus({ preventScroll: true });
  if (P.size === 2) { cancelStroke(); const [a, b] = [...P.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, zoom: view.to.d, yaw: view.to.yaw, turning: false }; down = null; return; } if (P.size > 2) return;
  down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), moved: false, touch: e.pointerType === 'touch', btn: e.button, vx: 0, vy: 0 };
  if (e.button) return; if (clearing) { const R = removable(under(e.clientX, e.clientY, true)); if (R.kind) { stroke = { clear: { kind: R.kind, tiles: [], back: 0, at: [e.clientX, e.clientY] } }; $('game').classList.add('drawing'); } return; }
  if (!tool) return; $('game').classList.add('drawing');
  if (tool === 'road') { const p = under(e.clientX, e.clientY); if (!p || !town.inside(p.x, p.y)) return; stroke = { road: 1, from: town.i(p.x, p.y) }; roadTo(e.clientX, e.clientY); } else if (B[tool].paint) { stroke = { list: [] }; paintAt(e.clientX, e.clientY, true); } else { stroke = { one: 1 }; setGhost(ghostAt(e.clientX, e.clientY)); }
});
function paintAt(x, y, first) { const p = under(x, y); if (!p) return; if (stroke.last === p.x + '.' + p.y) return; stroke.last = p.x + '.' + p.y; ghost = { x: p.x, y: p.y }; if (down?.touch && first) { stroke.wait = ghost; drawGhost(); return; } if (stroke.wait) { const w = stroke.wait; stroke.wait = null; if (putDown(w.x, w.y, stroke.list)) view.refresh(); } if (putDown(p.x, p.y, stroke.list)) { view.refresh(); hud(); } drawGhost(); }
function cancelStroke() { $('game').classList.remove('drawing'); if (stroke?.clear) swept(stroke.clear); if (stroke?.list?.length) { pushUndo({ k: 'build', list: stroke.list }); save(); } stroke = null; view.ghostRoad = null; view.paint(); view.bridges(); ghost = null; drawGhost(); }
cv.addEventListener('pointermove', (e) => {
  if (screen !== 'game') return; const q = P.get(e.pointerId);
  if (!q) { if (e.pointerType === 'mouse' && clearing) { const g = under(e.clientX, e.clientY, true); if (g?.x !== ghost?.x || g?.y !== ghost?.y || g?.b !== ghost?.b) { ghost = g; drawGhost(); } } else if (e.pointerType === 'mouse' && tool) { hover = [e.clientX, e.clientY]; if (tool === 'road') { const g = ghostAt(e.clientX, e.clientY); if (g && town.inside(g.x, g.y) && (g.x !== ghost?.x || g.y !== ghost?.y)) { ghost = g; view.shade((put) => put(town.i(g.x, g.y), 255, 255, 255, 200)); } } else setGhost(ghostAt(e.clientX, e.clientY)); } return; }
  q.x = e.clientX; q.y = e.clientY;
  if (pinch && P.size >= 2) { const [a, b] = [...P.values()], d = Math.hypot(a.x - b.x, a.y - b.y), an = Math.atan2(b.y - a.y, b.x - a.x), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; view.to.d = clamp((pinch.zoom * pinch.d) / Math.max(20, d), 7, view.fit() * 1.05); let da = ((an - pinch.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI; if (!pinch.turning && Math.abs(da) > 0.22) { pinch.turning = true; pinch.off = da; } if (pinch.turning) view.to.yaw = pinch.yaw + (da - pinch.off); panBy(x - pinch.x, y - pinch.y); pinch.x = x; pinch.y = y; return; }
  if (!down) return; const dx = e.clientX - down.lx, dy = e.clientY - down.ly; if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > (down.touch || clearing ? 10 : 5)) down.moved = true; down.lx = e.clientX; down.ly = e.clientY;
  if (down.btn === 2) { view.to.yaw -= dx * 0.007; view.to.tilt = clamp(view.to.tilt + dy * 0.004, -0.4, 0.4); return; }
  if (stroke && !down.btn) { hover = [e.clientX, e.clientY]; if (stroke.road) roadTo(e.clientX, e.clientY); else if (stroke.list) { if (down.moved) paintAt(e.clientX, e.clientY); } else if (stroke.clear) { if (down.moved) sweepTo(stroke.clear, e.clientX, e.clientY); } else setGhost(ghostAt(e.clientX, e.clientY - (down.touch && down.moved ? 46 : 0))); return; }
  if (down.moved) { panBy(dx, dy); down.vx = dx; down.vy = dy; down.lt = performance.now(); }
});
let hover = null;
function lift(e) {
  $('game').classList.remove('drawing');
  const had = P.delete(e.pointerId); if (!had) return; if (pinch) { if (P.size < 2) pinch = null; down = null; return; } if (!down) return; const d = down; down = null;
  if (stroke) { const s = stroke; stroke = null;
    if (s.road) { view.ghostRoad = null; const r = s.path && town.pave(s.path); if (r) { pushUndo({ k: 'road', ...r }); Sound.road(r.tiles.length); buzz(8); did(); town.events.length = 0; } else { view.paint(); view.bridges(); if (s.path?.some((i) => !town.road[i])) { Sound.bad(); flashCoins(); } else if (!s.path) Sound.bad(); } }
    else if (s.list) { if (s.wait) { if (!putDown(s.wait.x, s.wait.y, s.list)) { const J = town.judge(tool, s.wait.x, s.wait.y); Sound.bad(); if (J.bad) toast(J.bad); } } if (s.list.length) { pushUndo({ k: 'build', list: s.list }); did(); } }
    else if (s.clear) { if (s.clear.tiles.length) swept(s.clear); else clearAt(under(...s.clear.at, true)); }
    else if (s.one && ghost) { const J = town.judge(tool, ghost.x, ghost.y); if (J.bad && d.touch) toast(J.bad); if (putDown(ghost.x, ghost.y)) { did(); if (B[tool].once) return pickTool(null); } }
    if (d.touch) ghost = null; if (tool || clearing) drawGhost(); return; }
  if (d.btn) return; if (!d.moved) return tapAt(e.clientX, e.clientY); if (performance.now() - (d.lt || 0) < 60) glide = { x: d.vx, y: d.vy };
}
let glide = null; cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', (e) => { P.delete(e.pointerId); pinch = null; down = null; if (stroke) cancelStroke(); });
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !P.size && ghost) { ghost = null; drawGhost(); } });
cv.addEventListener('wheel', (e) => { if (screen !== 'game') return; e.preventDefault(); if (e.ctrlKey === false && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { panBy(-e.deltaX * 0.6, 0); return; } const a = under(e.clientX, e.clientY), z = view.to.d; view.to.d = clamp(z * Math.exp(clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.008 : 0.0016)), 7, view.fit() * 1.05); if (a) { const k = 1 - view.to.d / z; view.to.x += (a.wx - view.to.x) * k; view.to.z += (a.wz - view.to.z) * k; view.limit(); } }, { passive: false });
function tapAt(x, y) {
  const p = under(x, y, true), b = p && (p.b || (town.inside(p.x, p.y) ? town.on[town.i(p.x, p.y)] : null)); if (clearing) return clearAt(p);
  if (b?.fire > 0) { town.douse(b); view.splash(b); Sound.splash(); buzz(12); return; } if (b) { Sound.tap(); view.pop(b, 'up'); inspect(b); } else { const R = removable(p); if (R.kind && !tool) { Sound.tap(); inspect({ tile: R.i }); } else { inspect(null); if (cat && !tool) showTray(null); } }
}
const held = new Set();
addEventListener('keydown', (e) => {
  if (e.metaKey || e.altKey || (e.ctrlKey && e.key.toLowerCase() !== 'z')) return; const k = e.key.toLowerCase(); if (!$('veil').hidden) { if (k === 'escape') closeSheet(); return; } if (screen === 'isles' && k === 'escape') return title(); if (screen !== 'game') return;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', 'q', 'e'].includes(k)) { if (document.activeElement?.closest?.('#dock') && k.startsWith('arrow')) return; held.add(k); e.preventDefault(); return; } if (e.repeat) return;
  if (k === 'escape') { if (tool || clearing) { pickTool(null); hint(''); } else if (picked) inspect(null); else if (cat) showTray(null); else menu(); } else if (k === 'z') $('bUndo').click(); else if (k === ' ' && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); setSpeed(speed ? 0 : 1); } else if (k === 'f') setSpeed(speed === 3 ? 1 : 3); else if (k === 'r') { if (cat !== 'town') showTray('town'); pickTool('road'); } else if (k === 'h') { if (cat !== 'town') showTray('town'); pickTool('home'); } else if (k === 'delete' || k === 'backspace') { e.preventDefault(); const q = picked; if (!q) { if (!clearing) $('tabs').lastElementChild.click(); } else { inspect(null); clearAt(q.tile === undefined ? { b: q } : spot(q.tile)); } } else if (k === 'x') $('tabs').lastElementChild.click(); else if (k >= '1' && k <= '5') showTray(CATS[k - 1][0]); else if (k === '=' || k === '+') view.to.d = Math.max(7, view.to.d * 0.85); else if (k === '-') view.to.d = Math.min(view.fit(), view.to.d / 0.85);
}); addEventListener('keyup', (e) => held.delete(e.key.toLowerCase())); addEventListener('blur', () => held.clear());
function keysMove(dt) { const v = 760 * dt; if (held.has('arrowleft') || held.has('a')) panBy(v, 0); if (held.has('arrowright') || held.has('d')) panBy(-v, 0); if (held.has('arrowup') || held.has('w')) panBy(0, v); if (held.has('arrowdown') || held.has('s')) panBy(0, -v); if (held.has('q')) view.to.yaw += dt * 1.6; if (held.has('e')) view.to.yaw -= dt * 1.6;
  if (glide) { panBy(glide.x, glide.y); glide.x *= Math.exp(-dt * 6); glide.y *= Math.exp(-dt * 6); if (Math.hypot(glide.x, glide.y) < 0.3) glide = null; } if (down && glide) glide = null;
  if (stroke && down?.moved && hover) { const m = 34, x = hover[0], y = hover[1], top = 84, bot = $('tools').getBoundingClientRect().top; const dx = x < m ? 1 : x > view.w - m ? -1 : 0, dy = y < top ? 1 : y > bot - 6 ? -1 : 0; if (dx || dy) panBy(dx * 300 * dt, dy * 300 * dt); } }

// ---- a building's card ------------------------------------------------------------------------------
const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>', DOT = '<svg viewBox="0 0 24 24"><path d="M12 7v6M12 17v.01"/></svg>';
const spot = (i) => ({ x: i % town.n, y: (i / town.n) | 0 });
function inspect(b, again) { // a building, or { tile } for a piece of road or trees
  const box = $('info'), was = picked?.tile; if (b?.tile !== undefined) { if (!removable(spot(b.tile)).kind) b = null; } else if (b && !town.list.includes(b)) b = null; if (!b) { if (picked) { picked = null; if (was !== undefined) drawGhost(); box.hidden = true; $('goal').hidden = lastGoal === ''; document.querySelector('footer').hidden = false; } return; }
  if (!again && cat) showTray(null); picked = b; if (b.tile !== undefined || was !== undefined) drawGhost(); const T = b.tile !== undefined, road = T && town.road[b.tile], d = B[T ? 'road' : b.t]; let h = '', sub = '', key = T ? '' : view.model(b) + (b.t === 'home' ? view.variant(b) : '');
  if (T) sub = !road ? 'Trees make homes nearby nicer, and sawmills need them.' : town.linked[b.tile] ? 'Joined to the harbour.' : 'Not joined to the harbour yet.'; else if (b.t === 'home') {
    const now = b.lack, L = HOMES[b.lv]; sub = b.lv ? `${b.pop} of ${L.cap} people, ${Math.round(b.tax || 0)} coins a minute` : 'Nobody lives here yet'; h += `<div class="pips">${[1, 2, 3, 4, 5].map((l) => `<i class="${b.lv >= l ? 'on' : ''}"></i>`).join('')}</div>`;
    const need = (k, ok) => `<div class="need ${ok ? 'ok' : ''}">${ok ? CHECK : DOT}<div>${NEEDS[k][0]}${ok ? '' : `<small>${k.startsWith('beauty') ? `${NEEDS[k][1]} It is ${Math.max(0, Math.floor(town.beauty[town.i(b.x, b.y)]))} now.` : NEEDS[k][1]}</small>`}</div></div>`;
    if (now.length) h += `<p class="next">${b.lv ? 'Missing, or people will leave' : 'Before anyone moves in'}</p>` + [...new Set(now)].map((k) => need(k, false)).join(''); else if (b.lv < 5) { const list = town.list4(b, b.lv + 1); h += `<p class="next">To become ${b.lv + 1 === 4 ? 'apartments' : 'a ' + HOMES[b.lv + 1].name.toLowerCase()}</p>` + list.map(([k, ok]) => need(k, ok)).join(''); if (list.every((q) => q[1])) h += `<p class="sub">${b.pop < L.cap ? 'Fills up first, then grows.' : town.mood < 42 ? 'Waiting for a better mood in town.' : town.spare('water') < 1 ? 'Waiting for more water.' : 'Growing soon.'}</p>`; } else h += '<p class="next">The finest address in town</p>';
  } else {
    sub = d.text; const row = (a, v, c = '') => { h += `<div class="rowx"><span>${a}</span><b class="${c}">${v}</b></div>`; };
    if (!b.link && d.j !== undefined || (!b.link && (d.gives || d.serve || d.trade))) h += `<div class="need">${DOT}<div>No road to the harbour<small>It does nothing until one reaches it.</small></div></div>`; if (b.dark) h += `<div class="need">${DOT}<div>Not enough power<small>Build a wind turbine or another plant.</small></div></div>`;
    if (d.gives) row(`${FLOWS[d.gives[0]].name}`, `${Math.round(b.make || 0)} a minute`); if (d.gives && Math.abs(b.eff - 1) > 0.02) row('This spot', `${Math.round(b.eff * 100)}%`, b.eff >= 1 ? 'pos' : 'neg'); if (b.t === 'cafe' || b.t === 'guest') row('Earns', `${Math.round(b.make || 0)} a minute`, 'pos'); if (b.t === 'wonder') row('Visitors bring', `${Math.round(60 + town.isle.wonder[1] / 100)} a minute`, 'pos');
    if (d.serve && d.serve[0] !== 'fire') row('Homes in reach', town.list.filter((c) => c.t === 'home' && Town.within(b, c, d.serve[1])).length); if (d.j) row('Workers', `${Math.round(d.j * town.staff)} of ${d.j}`, town.staff < 0.9 ? 'neg' : ''); if (d.uses) row('Uses power', d.uses); if (d.u) row('Upkeep', `${d.u} a minute`);
    if (b.t === 'harbour') { row('Trade capacity', `${Math.round(town.trade)} a minute`); for (const k of ['food', 'goods']) { const s = town.flow[k].make - town.flow[k].use; row(s >= 0 ? `Selling ${k}` : `Buying ${k}`, `${Math.round(s >= 0 ? town.flow[k].sold || 0 : -s)} a minute`); } }
  }
  const html = `<div class="top"><img alt="" src="${T ? thumbs[road ? 'road' : 'park'] : thumbs[key] || thumbs[b.t] || thumbs[key + '0']}"><div><h3>${T ? (!road ? 'Trees' : town.w.h[b.tile] ? 'Road' : 'Bridge') : b.t === 'home' ? HOMES[b.lv].name : name(b.t)}</h3><p>${sub}</p></div><button class="rnd sm" data-x aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>${h}${d.fixed ? '' : `<div class="acts"><button class="del">${T && !road ? 'Cut down' : `Remove, ${fmt(T ? Math.floor(town.roadPrice(b.tile) / 2) : town.cost(b.t) / 2)} back`}</button></div>`}`;
  if (box.was !== html || box.hidden) { box.was = html; if (again) { const f = document.activeElement?.className; box.innerHTML = html; if (f && box.querySelector('.' + f.split(' ')[0])) box.querySelector('.' + f.split(' ')[0]).focus(); } else { box.innerHTML = html; } box.hidden = false; box.querySelector('[data-x]').onclick = () => { Sound.tap(); inspect(null); }; const del = box.querySelector('.del'); if (del) del.onclick = () => { inspect(null); clearAt(T ? spot(b.tile) : { b }); }; }
  if (innerWidth < 900) { document.querySelector('footer').hidden = true; $('goal').hidden = true; if (!again) { const p = T ? { x: view.wx(b.tile % town.n), z: view.wx((b.tile / town.n) | 0) } : view.place(b); const y = view.to.yaw, k = view.to.d * (view.w > view.hh ? 0.17 : 0.12); if (view.w > view.hh) { view.to.x = p.x + Math.cos(y) * k; view.to.z = p.z - Math.sin(y) * k; } else { view.to.x = p.x + Math.sin(y) * k; view.to.z = p.z + Math.cos(y) * k; } } }
}

// ---- sheets --------------------------------------------------------------------------------------------
let paused = false;
function sheet(html, wire) { const s = $('sheet'); s.innerHTML = `<button class="rnd sm x" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>` + html; s.scrollTop = 0; $('veil').hidden = false; paused = true; s.querySelector('.x').onclick = () => { Sound.tap(); closeSheet(); }; wire?.(s); s.querySelector('button:not(.x)')?.focus({ preventScroll: true }); document.activeElement?.blur(); }
function closeSheet() { $('veil').hidden = true; paused = false; }
$('veil').onclick = (e) => { if (e.target === $('veil')) closeSheet(); };
const line = (a, v) => (Math.abs(v) < 0.5 ? '' : `<div class="rowx"><span>${a}</span><b class="${v < 0 ? 'neg' : 'pos'}">${v < 0 ? '−' : '+'}${fmt(Math.abs(v))}</b></div>`);
function money() {
  const m = town.money; sheet(`<h2>Money</h2><p class="sub">Coins a minute</p><div style="margin-top:10px">${line('Taxes', m.tax)}${line('Cafés', m.cafe)}${line('Visitors', m.guest)}${line('Exports', m.sell)}${line('Upkeep', m.upkeep)}${line('Imports', m.buy)}${m.help >= 0.5 ? line('Harbour help', m.help) : ''}<div class="rowx sum"><span>Together</span><b>${town.net < 0 ? '−' : '+'}${fmt(Math.abs(town.net))}</b></div></div>${m.help >= 0.5 ? '<p class="sub">The harbour helps while the town has little saved, so you can always build your way out.</p>' : ''}<h4>Taxes</h4><div class="seg">${TAX.map((t, k) => `<button data-k="${k}" class="${town.tax === k ? 'on' : ''}" aria-pressed="${town.tax === k}">${t.name}</button>`).join('')}</div><p class="sub">${['People are happier, and pay a quarter less.', 'Nobody grumbles.', 'Three coins in ten more, and people resent it.'][town.tax]}</p>`, (s) => { for (const b of s.querySelectorAll('.seg button')) b.onclick = () => { town.tax = +b.dataset.k; town.touched = true; town.count(); Sound.tap(); save(); hud(); money(); }; });
}
function supplies() {
  const w = town.workers, j = town.jobs, F = town.flow, R = (k, t, n, v, cls) => `<div class="rowx">${icon(k)}<span>${t}<small>${n}</small></span><b class="${cls}">${v}</b></div>`; const note = { water: () => 'Homes cannot grow without spare water', food: (s) => (s < 0 ? `Buying ${fmt(-s)} at the harbour` : selling(F.food)), power: () => 'For apartments, factories and greenhouses', goods: (s) => (s < 0 ? `Buying ${fmt(-s)} at the harbour` : selling(F.goods)) };
  const selling = (f) => (f.sold > 0.5 ? `Selling ${fmt(f.sold)} at the harbour` : 'Sells at the harbour');
  sheet(`<h2>The town today</h2><div style="margin-top:14px">${FL.map((k) => { const f = F[k], s = f.make - f.use; return R(k, `${FLOWS[k].name}`, `${fmt(f.make)} made, ${fmt(f.use)} used. ${note[k](s)}.`, `${s < 0 ? '−' : '+'}${fmt(Math.abs(s))}`, s < 0 ? 'neg' : 'pos'); }).join('')}<div class="rowx"><svg viewBox="0 0 24 24" style="color:#5b6f78"><path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"/></svg><span>Work<small>${fmt(j)} jobs for ${fmt(w)} workers. ${w > j ? 'More workplaces would help.' : j > w ? 'More homes would help.' : ''}</small></span><b>${w > j ? `${w - j} idle` : j > w ? `${j - w} open` : 'Even'}</b></div></div><h4>Mood ${Math.round(town.mood)} of 100</h4><p class="sub" style="margin:0 0 8px">Happy people move in faster. From 80, they pay a tenth more.</p>${town.moodWhy.length ? town.moodWhy.map(([t, v]) => line(t, v)).join('') : '<p>Nobody has an opinion yet.</p>'}`);
}
function goals() {
  const I = town.isle; if (I.open) return supplies(); const G = [[`Home to ${fmt(I.pop[0])} people`, 'Opens the next island and the landmark', '+400'], [`Home to ${fmt(I.pop[1])} people`, `${fmt(Math.max(town.pop, 0))} live here now`, '+900'], [`Build the ${I.wonder[0]}`, `${fmt(I.wonder[1])} coins, on 3 by 3 tiles`, '']];
  sheet(`<h2>${I.name}</h2><p class="sub">${I.line}</p><div class="goals">${G.map((g, k) => `<div class="rowx ${town.stars & (1 << k) ? 'done' : ''}">${star(town.stars & (1 << k))}<span>${g[0]}<small>${g[1]}</small></span><b>${g[2]}</b></div>`).join('')}</div><h4>Homes grow in five steps</h4>${[1, 2, 3, 4, 5].map((l) => `<div class="rowx"><span>${HOMES[l].name}, ${HOMES[l].cap} people<small>${town.needs(l).map((k) => ({ road: 'road', water: 'water', market: 'market', food: 'food', school: 'school', beauty3: 'beauty 3', power: 'power', goods: 'goods', clinic: 'clinic', theatre: 'theatre', beauty7: 'beauty 7' })[k]).join(', ')}</small></span><b>${fmt(town.list.filter((b) => b.t === 'home' && b.lv === l).length)}</b></div>`).join('')}`);
}
const sw = (k, t, sub = '') => `<div class="rowx"><span>${t}${sub ? `<small>${sub}</small>` : ''}</span><button class="sw" role="switch" aria-label="${t}" aria-checked="${!!S[k]}" data-k="${k}"></button></div>`;
function options(inGame) {
  sheet(`<h2>${inGame ? 'Paused' : 'Settings'}</h2><div style="margin-top:12px">${sw('sound', 'Sounds')}${sw('music', 'Music')}${sw('day', 'Always daytime')}</div>${inGame ? `<button class="big" data-a="back">Back to ${town.isle.name}</button><div class="two"><button class="big alt" data-a="isles">Islands</button><button class="big alt" data-a="title">Title</button></div><p style="text-align:center;margin-top:16px"><button data-a="again" style="color:var(--bad);font-weight:700;padding:10px">Start this island over</button></p>` : ''}${matchMedia('(hover:hover)').matches ? '<h4>Keys</h4><p class="sub">W A S D or arrows move, Q and E turn, right-drag turns and tilts. R road, H home, X remove, Delete removes what you picked, Z undo, 1 to 5 open the build menus, Space pauses, F speeds up.</p>' : '<h4>Two fingers</h4><p class="sub">Drag to move, pinch to zoom, twist to turn. It works while you are building, too.</p>'}`, (s) => {
    for (const b of s.querySelectorAll('.sw')) b.onclick = () => { const k = b.dataset.k; S[k] = !S[k]; b.setAttribute('aria-checked', S[k]); Sound.set({ sound: S.sound, music: S.music }); Sound.tap(); view.frozen = S.day ? 0.24 : null; S.ts = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
    for (const b of s.querySelectorAll('[data-a]')) b.onclick = () => { Sound.tap(); const a = b.dataset.a; if (a === 'back') closeSheet(); if (a === 'isles') isles(); if (a === 'title') title(); if (a === 'again') sheet(`<h2>Start over?</h2><p style="margin-top:10px">Everything built on ${town.isle.name} will be gone. The stars you have earned stay.</p><button class="big" data-y>Clear the island</button><button class="big alt" data-n>Keep my town</button>`, (q) => { q.querySelector('[data-n]').onclick = closeSheet; q.querySelector('[data-y]').onclick = () => { const id = loaded; loaded = null; town = null; delete S.towns[id]; play(id); }; }); };
  });
}
const menu = () => options(true);
$('bMenu').onclick = () => { Sound.tap(); menu(); }; $('bCoins').onclick = () => { Sound.tap(); money(); }; $('flows').onclick = () => { Sound.tap(); supplies(); }; $('bPop').onclick = () => { Sound.tap(); goals(); };
$('goalFace').onclick = () => { Sound.tap(); folded = !folded; $('goal').classList.toggle('min', folded); };
$('bPlay').onclick = () => { Sound.start(); Sound.tap(); play(S.cur); }; $('bIsles').onclick = () => { Sound.start(); Sound.tap(); isles(); }; $('bSet').onclick = () => { Sound.start(); Sound.tap(); options(false); };

// ---- the chart of islands -------------------------------------------------------------------------------
const col = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
function chartOf(c, id) { // a little map, painted from the island and what is built there
  const t = new Town(id, S.towns[id], 9999), n = t.n, Q = 264; c.width = c.height = Q; const x = c.getContext('2d'), im = x.createImageData(Q, Q), look = { snow: ['#e6f0f7', '#d2e2ee', '#c5d6e4', '#b6cbdc', '#a8c0d4'], ash: ['#8bb458', '#7da14f', '#6f8c4c', '#7a6a62', '#6a5a55'] }[t.isle.look] || ['#a3cf69', '#8fc05b', '#82ad55', '#b39b72', '#a58c66'], L = look.map(col), sand = col(t.isle.look === 'ash' ? '#8b7f78' : '#f3dfac'), fl = Math.floor;
  const f = (u, v, k) => { const X = fl(u), Y = fl(v), a = u - X, b = v - Y, h = (i, j) => (t.h(i, j) >= k ? 1 : 0); return (h(X, Y) * (1 - a) + h(X + 1, Y) * a) * (1 - b) + (h(X, Y + 1) * (1 - a) + h(X + 1, Y + 1) * a) * b; };
  for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const u = (i / Q) * n - 0.5, v = (j / Q) * n - 0.5, g = f(u, v, 1); let p; if (g < 0.5) { const X = clamp(Math.round(u), 0, n - 1), Y = clamp(Math.round(v), 0, n - 1), s = g > 0.32 ? 0 : t.w.sea[Y * n + X]; p = s < 1 ? [200, 244, 236] : s < 3 ? [110, 214, 212] : s < 5 ? [64, 190, 200] : [42, 167, 189]; } else if (g < 0.72) p = sand; else { let k = 1; while (k < 5 && f(u, v, k + 1) > 0.5) k++; p = L[k - 1]; const e = k < 5 && f(u - 0.1, v - 0.16, k + 1) > 0.5; if (e) p = p.map((q) => q * 0.82); } const o = (j * Q + i) * 4; im.data[o] = p[0]; im.data[o + 1] = p[1]; im.data[o + 2] = p[2]; im.data[o + 3] = 255; }
  x.putImageData(im, 0, 0); x.scale(Q / n, Q / n); for (let i = 0; i < n * n; i++) { const q = t.feat(i % n, fl(i / n)), a = (i % n) + 0.5, b = fl(i / n) + 0.5; if (q === 1) { x.fillStyle = t.isle.look === 'snow' ? '#5b9a7c' : '#5fa045'; x.beginPath(); x.arc(a, b, 0.36, 0, 7); x.fill(); } if (q === 2) { x.fillStyle = '#a89d91'; x.beginPath(); x.arc(a, b, 0.32, 0, 7); x.fill(); } }
  x.strokeStyle = '#fff3d6'; x.lineWidth = 0.42; x.lineCap = 'round'; for (let i = 0; i < n * n; i++) if (t.road[i]) for (const [a, b] of [[1, 0], [0, 1]]) { const X = i % n, Y = fl(i / n); if (t.inside(X + a, Y + b) && t.road[t.i(X + a, Y + b)]) { x.beginPath(); x.moveTo(X + 0.5, Y + 0.5); x.lineTo(X + a + 0.5, Y + b + 0.5); x.stroke(); } }
  if (S.towns[id]) for (const b of t.list) { x.fillStyle = b.t === 'home' ? ['#d2b988', '#ef7a56', '#ef6a4b', '#e2573d', '#d9604f', '#c93f27'][b.lv] : b.t === 'park' || b.t === 'garden' ? '#4f9f3f' : b.t === 'wonder' ? '#ffc53a' : '#1f7f88'; const m = b.t === 'home' ? 0.2 : 0.14; x.beginPath(); x.roundRect(b.x + m, b.y + m, b.s - m * 2, b.s - m * 2, 0.15); x.fill(); }
}
function isles() {
  save(); go('isles'); $('tally').innerHTML = `${star(1)} ${allStars()} of ${ISLANDS.length * 3}`; const list = ISLANDS.map((I, k) => [I, unlocked(k), k]); const canOpen = S.stars.twins & 1, wide = Object.keys(S.towns).filter((k) => k.startsWith('open-')).map((id) => findIsle(id));
  const card = (I, ok, k) => { const c = el('button', 'isle' + (ok && S.cur === I.id && S.towns[I.id] ? ' here' : ''), `<canvas></canvas><div><h3>${I.name}</h3><p>${ok ? I.line : `Reach ${ISLANDS[k - 1].pop[0]} people on ${ISLANDS[k - 1].name}`}</p><div class="st">${I.open ? '' : [0, 1, 2].map((q) => star((S.stars[I.id] || 0) & (1 << q))).join('')}${S.towns[I.id] ? `<span>${fmt(S.towns[I.id].p)} people</span>` : ''}</div></div>`); c.disabled = !ok; c.onclick = () => { Sound.start(); Sound.tap(); play(I.id); }; return [c, I.id]; };
  const cards = [...list.map(([I, ok, k]) => card(I, ok, k)), ...wide.map((I) => card(I, true))]; $('chart').replaceChildren(...cards.map((c) => c[0]));
  const more = el('button', 'isle', `<canvas></canvas><div><h3>Uncharted</h3><p>${canOpen ? 'A new island every time, with no goals and nothing to prove' : `Reach ${ISLANDS[1].pop[0]} people on The Twins`}</p></div>`); more.disabled = !canOpen; more.onclick = () => { Sound.tap(); S.open = (S.open || 0) + 1; play('open-' + (S.open * 7 + ((Date.now() / 1000) | 0) % 997)); }; $('chart').append(more); const mc = more.querySelector('canvas'); mc.width = mc.height = 264; { const x = mc.getContext('2d'); x.fillStyle = '#2aa7bd'; x.fillRect(0, 0, 264, 264); x.strokeStyle = '#fff8e955'; x.lineWidth = 3; x.setLineDash([8, 12]); for (const r of [40, 76, 112]) { x.beginPath(); x.arc(132, 132, r, 0, 7); x.stroke(); } x.setLineDash([]); x.translate(132, 132); for (let k = 0; k < 8; k++) { x.fillStyle = k % 2 ? '#fff8e9' : k ? '#ffc53a' : '#ef5b3f'; const L = k % 2 ? 34 : 66; x.beginPath(); x.moveTo(0, -L); x.lineTo(11, -11); x.lineTo(0, 0); x.lineTo(-11, -11); x.fill(); x.rotate(Math.PI / 4); } }
  let k = 0; const next = () => { if (screen !== 'isles' || k >= cards.length) return; const [c, id] = cards[k++]; chartOf(c.querySelector('canvas'), id); setTimeout(next, 0); }; next(); $('chart').querySelector('.here')?.scrollIntoView({ block: 'nearest' });
}
document.querySelector('[data-back]').onclick = () => { Sound.tap(); title(); };

// ---- news ------------------------------------------------------------------------------------------------
function toast(t, ic, cls = '', act) { const e = el('div', 'toast ' + cls, ic ? icon(ic) : ''); e.append(t); if (ic) e.querySelector('svg').style.color = '#ffd257'; const box = $('toasts'); while (box.children.length > 1) box.firstChild.remove(); box.append(e); if (act) { e.style.cursor = 'pointer'; e.onclick = act; } setTimeout(() => { e.classList.add('out'); setTimeout(() => e.remove(), 260); }, act ? 6000 : 2600); }
const queue = []; function news1(html, wire) { queue.push([html, wire]); if (queue.length === 1) showNews(); }
function showNews() { const q = queue[0]; if (!q || screen !== 'game') { queue.length = 0; return; } const n = el('div', 'news', q[0]); n.setAttribute('role', 'dialog'); $('banner').replaceChildren(n); n.querySelector('[data-ok]').onclick = () => { Sound.tap(); n.remove(); queue.shift(); showNews(); }; q[1]?.(n); }
const shows = []; // fireworks still to go up
function handle(e) {
  switch (e.type) {
    case 'up': view.pop(e.b, 'up'); { const p = view.place(e.b); if (e.b.lv > 1) view.confetti(p.x, p.y + view.tall(e.b), p.z, 10 + e.b.lv * 3, ['#fffaf0', '#ffc53a', '#ef5b3f']); else view.dust(e.b, 0.5); } if (performance.now() - (handle.g || 0) > 260) { handle.g = performance.now(); Sound.grow(e.b.lv); } return 'paint';
    case 'down': view.pop(e.b, 'up'); return 'paint';
    case 'fire': Sound.alarm(); buzz([30, 40, 30]); { const sta = town.cover.fire[town.i(e.b.x, e.b.y)], look = () => { const p = view.place(e.b); view.to.x = p.x; view.to.z = p.z; view.to.d = Math.min(view.to.d, 16); }; toast(sta ? `Fire at a ${name(e.b.t).toLowerCase()}. The crew is on its way.` : 'Fire! Tap here, then tap the flames.', 'fire', 'fire', look); } return;
    case 'doused': if (!e.crew) { toast('The fire is out'); Sound.coin(); } return; case 'lost': if (e.b === picked) inspect(null); Sound.raze(); toast(`The fire took a ${name(e.b.t).toLowerCase()}. A fire station would help.`, 'fire'); return 'all';
    case 'broke': toast('The town is in debt. Raise taxes or remove something costly.', 'coin'); return;
    case 'help': toast('Funds are low. The harbour is helping out.', 'coin'); return;
    case 'aid': toast('The harbour company pays the debt and leaves 150 coins.', 'coin'); return;
    case 'tier': { if (!e.news.length) return; for (const k of e.news) news.add(k); const list = e.news.filter((k) => k !== 'vent' || town.isle.look === 'ash'); Sound.tier(); if (cat) showTray(cat); news1(`<h2>${e.at} people!</h2><p>New to build. <span class="gift">+${e.gift} coins</span></p><div class="new3">${list.map((k) => `<div><img alt="" src="${thumbs[k]}">${B[k].name}</div>`).join('')}</div><button class="big" data-ok>Build on</button>`); return; }
    case 'star': { save(); Sound.star(); for (let i = 0; i < 14; i++) shows.push(0.3 + i * 0.42); const k = e.k, i = ISLANDS.findIndex((q) => q.id === town.isle.id), nx = ISLANDS[i + 1], all = town.stars === 7, T = [['A town at last', `${town.isle.pop[0]} people call ${town.isle.name} home. ${nx ? `${nx.name} is open to you now, and so is the landmark.` : 'The landmark is open to you now.'}`], ['The talk of the sea', `${fmt(town.isle.pop[1])} people, and more on every boat.`], [town.isle.wonder[0], 'It stands. You can see it from the next island over.']][k];
      news1(`<div class="st">${[0, 1, 2].map((q) => star(town.stars & (1 << q), q === k ? 'now' : '')).join('')}</div><h2>${all ? 'All three stars' : T[0]}</h2><p>${T[1]}${e.gift ? ` <span class="gift">+${e.gift} coins</span>` : ''}</p>${nx && (k !== 1 || all) ? `<button class="big" data-go>Sail to ${nx.name}</button><button class="big alt" data-ok>Stay a while</button>` : '<button class="big" data-ok>Keep building</button>'}`, (n) => { const g = n.querySelector('[data-go]'); if (g) g.onclick = () => { Sound.tap(); queue.length = 0; play(nx.id); }; }); }
  }
}

// ---- the clock ---------------------------------------------------------------------------------------------
let last = 0, acc = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000, dt = Math.min(0.1, raw || 0.016); last = now; if (screen === 'isles') return; Pace.tick(raw);
  const run = screen === 'title' ? 1 : paused ? 0 : speed; if (screen === 'title') { view.to.yaw += dt * 0.035; } else if (!paused) keysMove(dt);
  if (screen === 'game' && run) { acc += dt * run; let paint = 0; while (acc >= 0.25) { acc -= 0.25; town.step(0.25); for (const e of town.events.splice(0)) { const r = handle(e); if (r === 'paint') paint = Math.max(paint, 1); if (r === 'all') paint = 2; } } if (paint === 2) view.refresh(); else if (paint) { view.stand(); view.paint(); }
    if (!town.ask && !(town.isle.id === 'pippin' && town.lesson < LESSONS.length) && town.pop > 15) { town.wait -= dt; if (town.wait <= 0) { town.ask = makeAsk(town); town.wait = 20; } } if (town.touched && now - savedAt > 12000) save(); }
  if ((hudT -= dt) <= 0 && screen === 'game') { hudT = 0.25; hud(); }
  for (let i = shows.length - 1; i >= 0; i--) if ((shows[i] -= dt) <= 0) { shows.splice(i, 1); view.firework(view.at.x + (Math.random() - 0.5) * 8, view.at.z + (Math.random() - 0.5) * 8, 3.5 + Math.random() * 2.5); Sound.boom(); }
  Sound.mood(view.frozen === null ? nightNow() : 0); view.frame(dt, paused ? 0.0001 : run); placeLabel();
}
const nightNow = () => (view.hour > 0.68 && view.hour < 0.98 ? 1 : 0);
function boot() {
  try { view = new View(cv); } catch (e) { console.error(e); $('fail').hidden = false; return; }
  const list = []; for (const t of Object.keys(B)) { if (t === 'road') continue; if (t === 'home') { for (let l = 0; l <= 5; l++) MODELS['home' + l].forEach((_, v) => list.push(['home' + l + v, 'home' + l, v])); list.push(['home', 'home2', 0]); } else if (t === 'wonder') { for (const k in MODELS) if (k.startsWith('wonder_')) list.push([k, k, 0]); } else if (MODELS[t]) list.push([t, t, 0]); }
  list.push(['road', 'roadpic', 0]); thumbs = view.thumbs(list, 168); view.frozen = S.day ? 0.24 : null; Sound.set({ sound: S.sound, music: S.music }); $('bPop').querySelector('.ic').innerHTML = `<path d="${GLYPH.people}"/>`; $('bCoins').querySelector('.ic').innerHTML = '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M9.500 10h4a1.500 1.500 0 0 1 0 4h-4"/>';
  view.onShip = () => { if (screen === 'game' && speed) Sound.horn(); }; title(); requestAnimationFrame(frame);
}
addEventListener('resize', () => { view?.resize(); if (screen === 'title') frameTitle(); dockTop(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); Sound.sleep(document.hidden); last = performance.now(); }); addEventListener('pagehide', save); cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); save(); location.reload(); });
if (new URLSearchParams(location.search).has('debug')) globalThis.G = { get town() { return town; }, get view() { return view; }, S, play, isles, title, open, hud, handle, pickTool, showTray, setSpeed, inspect };
boot();
