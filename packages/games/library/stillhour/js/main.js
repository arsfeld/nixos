// Starting up, and the title: a quiet view of Larkholm with everyone in it, and the way into a game.
import { Game } from './game.js';
import { STEPS } from './story.js';
import { HEROES } from './data.js';
const $ = (s) => document.querySelector(s), G = window.G = new Game();
const title = $('#title'), menu = $('#title .menu'), show = (n) => { document.body.dataset.s = n; };

const line = (s) => `${s.f.end ? 'The day is moving' : HEROES.kes.name + ', level ' + s.heroes.kes.lv} · ${Math.floor(s.time / 3600)}:${String(Math.floor(s.time / 60) % 60).padStart(2, '0')}`;
const what = (s) => { const q = STEPS[s.step]; return typeof q.text === 'function' ? q.text(s) : q.text; };
const button = (html, f) => { const b = document.createElement('button'); b.className = 'opt'; b.innerHTML = html; b.onclick = () => { G.audio.start(); G.audio.sfx('ok'); f(); }; return b; };
let going = false;
async function leave(f) { if (going) return; going = true; title.classList.add('out'); await G.fade(1, .7); title.hidden = true; title.classList.remove('out'); show('play'); G.busy = 0; G.demoStep = null; going = false; try { await f(); } catch (e) { console.error(e); } $('#hud').hidden = false; G.refresh(); }

function draw() {
  const S = G.data.slots, used = S.map((s, i) => [s, i]).filter(([s]) => s?.at).sort((a, b) => b[0].when - a[0].when), won = used.find(([s]) => s.f.end); menu.innerHTML = '';
  if (used.length) { const [s, i] = used[0]; menu.append(button(`Continue<small>${what(s)}</small><small>${line(s)}</small>`, () => leave(() => G.resume(i)))); }
  menu.append(button('New game', async () => { let i = S.findIndex((s) => !s?.at); if (i < 0) { const k = await G.ui.ask('All three journeys are in use. Which one should the new one replace?', [...S.map((s) => `${what(s)}<small>${line(s)}</small>`), 'None of them']); if (k > 2) return; i = k; } leave(() => G.begin(i)); }));
  if (used.length > 1) menu.append(button('Other journeys', async () => { const k = await G.ui.ask('Which journey?', [...used.map(([s]) => `${what(s)}<small>${line(s)}</small>`), 'Back']); if (k < used.length) leave(() => G.resume(used[k][1])); }));
  if (won) menu.append(button('New Game +<small>Keep your levels, gear and gold. The Hushed are stronger</small>', async () => { const [s] = won; let i = S.findIndex((q) => !q?.at); if (i < 0) { const k = await G.ui.ask('Which journey should it replace?', [...S.map((q) => `${what(q)}<small>${line(q)}</small>`), 'None of them']); if (k > 2) return; i = k; } leave(() => G.begin(i, s)); }));
}
async function open() {
  document.body.classList.remove('scene'); $('#skip').hidden = true; $('#credits').hidden = true; G.ui.hush(); $('#hud').hidden = true; G.battle = null; await G.fade(1, G.place ? .5 : 0);
  G.fresh(); G.s.demo = 1; G.busy = 1; G.s.f.demo = 1; await G.enter('larkholm', 17.6, 19.6, .7, { quiet: 1 }); G.lastName = null; const L = G.lead; L.stand('idle'); L.yaw = L.rig.yaw = .9;
  for (const [id, x, z, y, mv] of [['maren', 19.6, 18.2, .6, 'arms'], ['gnomon', 15.6, 21, .9, 'idle'], ['ilse', 18.6, 21.4, 1.2, 'idle']]) G.add(id, null, x, z, y, mv);
  G.audio.music('title', .2); show('title'); title.hidden = false; draw(); const t0 = G.clock; G.demoStep = () => { const t = G.clock - t0, tall = G.tallScreen; G.cam.on = { p: G.cam.p, z: 1 }; const x = (tall ? 17 : 15.4) + Math.sin(t * .05) * 1.1, z = (tall ? 16.6 : 21.6) + Math.cos(t * .04) * .7; G.cam.p.set(x, G.place.y(17, 19) + 1.6, z); G.cam.z = tall ? .8 : .86; }; G.demoStep(); await G.fade(0, 1);
}
G.onTitle = open;
document.fonts.ready.then(open);
