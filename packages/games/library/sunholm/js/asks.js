// What people in the town ask for: the first lessons, then a request at a time for as long as it runs.
import { B, HOMES, isle } from './data.js';

export const FOLK = [
  { name: 'Ottilie', skin: '#f3c9a5', hair: '#c9683a', top: '#1f8f94', style: 0 }, { name: 'Bram', skin: '#a86f48', hair: '#2f2622', top: '#ffc53a', style: 1 }, { name: 'Marisol', skin: '#d99f73', hair: '#3a2a26', top: '#ef5b3f', style: 2 }, { name: 'Captain Finch', skin: '#f3c9a5', hair: '#f4efe6', top: '#24506b', style: 3 },
  { name: 'Juno', skin: '#6f4630', hair: '#231b1a', top: '#8a5bb0', style: 4 }, { name: 'Old Pell', skin: '#f3c9a5', hair: '#d7d2ca', top: '#6cb24a', style: 5 }, { name: 'Ansel', skin: '#d99f73', hair: '#7a4c2c', top: '#e88a2e', style: 1 }, { name: 'Wren', skin: '#f3c9a5', hair: '#2f2622', top: '#f7a0b4', style: 2 },
];
export function face(k) {
  const f = FOLK[k % FOLK.length], h = f.hair, hair = [
    `<path d="M9 24c-1-12 5-17 13-17s14 5 13 17c-2-6-5-9-8-10-4 2-10 3-14 2-2 2-3 4-4 8z" fill="${h}"/><circle cx="22" cy="6.500" r="4.500" fill="${h}"/>`, `<path d="M11 19C11 10 16 8 22 8s11 2 11 11c-2-3-3-5-5-5-5 1-9 1-12 0-2 1-4 2-5 5z" fill="${h}"/><path d="M14 27c2 7 14 7 16 0-3 2-13 2-16 0z" fill="${h}"/>`,
    `<path d="M9 34C7 14 13 7 22 7s15 7 13 27l-5 1c2-8 1-14-1-19-4 1-10 1-14 0-2 5-3 11-1 19z" fill="${h}"/>`, `<path d="M11 24c0 12 22 12 22 0-1 3-4 3-11 3s-10 0-11-3z" fill="${h}"/><path d="M9 14c0-6 6-9 13-9s13 3 13 9l-2 3H11z" fill="#24506b"/><path d="M10 14h24v3c-7-2-17-2-24 0z" fill="#ffc53a"/>`,
    `<circle cx="13" cy="12" r="6" fill="${h}"/><circle cx="31" cy="12" r="6" fill="${h}"/><path d="M11 20c0-9 5-12 11-12s11 3 11 12c-3-5-19-5-22 0z" fill="${h}"/>`, `<path d="M10 20c1-3 1-6 3-8M34 20c-1-3-1-6-3-8" stroke="${h}" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M15 27c3-2 11-2 14 0" stroke="${h}" stroke-width="3" stroke-linecap="round" fill="none"/>`][f.style];
  return `<svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="22" fill="#8fdcd6"/><path d="M6 44c0-10 7-13 16-13s16 3 16 13z" fill="${f.top}"/><rect x="18" y="26" width="8" height="9" rx="4" fill="${f.skin}"/><circle cx="22" cy="20" r="10.500" fill="${f.skin}"/><circle cx="18" cy="20.500" r="1.500" fill="#33241f"/><circle cx="26" cy="20.500" r="1.500" fill="#33241f"/>${f.style === 3 ? '' : '<path d="M18.500 24.500c2 2 5 2 7 0" stroke="#33241f" stroke-width="1.500" stroke-linecap="round" fill="none"/>'}${hair}</svg>`;
}

const plural = (n, w) => `${n} ${n === 1 ? w : w + 's'}`;
const LV = ['', 'cabin', 'cottage', 'townhouse', 'apartment block', 'tower'];
// [text, how it is measured -> [now, goal], what to press]
export const LESSONS = [
  ['Welcome! Drag a road inland from the harbour, about eight tiles.', (t) => [Math.min(8, t.linked.reduce((a, b) => a + b, 0) - 1), 8], 'road', 'Your first road'],
  ['Now homes along the road. Drag to place several at once.', (t) => [Math.min(5, t.list.filter((b) => b.t === 'home' && b.link).length), 5], 'home', 'Somewhere to live'],
  ['Nobody moves in without water. Put a well beside the road.', (t) => [Math.min(1, t.list.filter((b) => b.t === 'well' && b.link).length), 1], 'well', 'Something to drink'],
  ['Here they come! Fill those homes. The buttons by the dock change the speed.', (t) => [Math.min(20, t.pop), 20], null, 'Moving in'],
  ['People work and eat. A fishing hut goes on the shore, a farm likes the ploughed soil. Both need the road.', (t) => [Math.min(1, t.list.filter((b) => (b.t === 'fisher' || b.t === 'farm') && b.link).length), 1], 'fisher', 'Jobs and dinner'],
  ['With food and a market in reach, cabins grow into cottages.', (t) => [Math.min(3, t.level(2)), 3], 'market', 'First cottages'],
  ['Tap any home to see what it needs next. Then grow the town to 60 people.', (t) => [Math.min(60, t.pop), 60], 'home', 'A proper village'],
];

const pick = (a) => a[(Math.random() * a.length) | 0];
export function makeAsk(t) {
  const o = [], who = (Math.random() * FOLK.length) | 0, gift = Math.round((110 + t.pop * 1.1) / 10) * 10, add = (w, x) => { for (let i = 0; i < w; i++) o.push({ who, gift, ...x }); };
  for (const l of [2, 3, 4, 5]) { const have = t.level(l), can = { 2: 'market', 3: 'school', 4: 'clinic', 5: 'theatre' }[l]; if (t.open(can)) { const step = l < 4 ? 4 : 2, n = have + step; add(l > 2 && !have ? 4 : 1, { k: 'level', l, n, title: l === 2 ? 'More cottages' : `${HOMES[l].name}${l === 4 ? '' : 's'} next`, text: `Let's see ${plural(n, LV[l])} or better.` }); } }
  const lines = { cafe: 'I would love somewhere to sit with a coffee.', guest: 'My cousin wants to visit. Could we have a guest house?', statue: 'A statue would give us something to meet under.', garden: 'Picture a proper garden, with a fountain.', firehouse: 'Someone should be ready when a chimney catches.', theatre: 'We have songs. We have no stage.', school: 'The children are teaching each other to swear. A school, please.', clinic: 'It is a long boat ride to the nearest doctor.', studio: 'Give us workshops and we will make beautiful things.', dock: 'With a trade dock we could sell twice as much.', glass: 'Tomatoes in winter! All it takes is glass.', solar: 'All this sun, and we let it go to waste.' };
  for (const k in lines) if (t.open(k) && !t.tally(k)) add(3, { k: 'build', b: k, n: 1, title: B[k].name, text: lines[k] });
  if (t.mood < 72) add(2, { k: 'mood', n: Math.min(80, Math.round((t.mood + 10) / 5) * 5), title: 'Better spirits', text: 'People could be happier. Parks, jobs and gentle taxes all help.' });
  for (const f of ['food', 'goods']) { const s = Math.max(0, t.flow[f].make - t.flow[f].use); if (t.flow[f].make > 0) { const n = Math.ceil((s + 15) / 5) * 5; if (n < 110) add(1, { k: 'ship', f, n, title: `Export ${f}`, text: `A trader wants ${n} spare ${f} a minute.` }); } }
  if (t.pop > 60) { const n = Math.ceil((t.net + 60) / 50) * 50; add(1, { k: 'net', n, title: 'Fill the coffers', text: `Bring in ${n} coins a minute after costs.` }); }
  const hs = t.list.filter((b) => b.t === 'home' && b.lv > 1 && t.beauty[t.i(b.x, b.y)] < 5); if (hs.length) { const b = pick(hs), now = Math.floor(t.beauty[t.i(b.x, b.y)]); add(2, { k: 'pretty', x: b.x, y: b.y, n: Math.max(3, now + 2), title: 'A prettier street', text: `Could my street reach beauty ${Math.max(3, now + 2)}? I live at the marker.` }); }
  return o.length ? pick(o) : null;
}
export function askNow(t, a) {
  if (a.k === 'level') return [t.level(a.l), a.n]; if (a.k === 'build') return [t.list.filter((b) => b.t === a.b && b.link).length ? 1 : 0, 1]; if (a.k === 'mood') return [Math.round(t.mood), a.n];
  if (a.k === 'ship') return [Math.round(Math.max(0, t.flow[a.f].make - t.flow[a.f].use)), a.n]; if (a.k === 'net') return [Math.max(0, Math.round(t.net)), a.n];
  if (a.k === 'pretty') { const b = t.on[t.i(a.x, a.y)]; return b?.t === 'home' ? [Math.max(0, Math.floor(t.beauty[t.i(a.x, a.y)] + 0.01)), a.n] : null; }
  return null;
}
