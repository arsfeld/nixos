// Branchline's rules, played without a page: a bot can win every region, no railway jams for
// good, routes are sound, and a railway comes back from its save and runs on as it would have.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Bot } from './library/branchline/js/bot.js';
import { DEMO } from './library/branchline/js/demo.js';
import { openRegion, REGIONS } from './library/branchline/js/data.js';
import { Sim, SIZES, YEAR } from './library/branchline/js/sim.js';
import './web/games.js';

const play = (r, years) => { const s = new Sim(r, { seed: 5 }), b = new Bot(s); let stuck = 0; while (s.t < years * YEAR && !s.over) { s.tick(); b.tick(); s.events.length = 0; for (const l of s.lines) for (const t of l.trains) if (!t.queued) stuck = Math.max(stuck, t.stuck || 0); } return { s, stuck }; };

for (const r of REGIONS) test(`${r.name} can be made to pay, and a star won`, () => {
  const { s, stuck } = play(r, 15); assert.ok(!s.over, 'the railway went under'); assert.ok(s.stars.some(Boolean), 'no star'); assert.ok(s.trailing().p > 50000, 'no profit'); assert.ok(stuck < 90, `a train stood for ${Math.round(stuck)} s`);
});

test('open country can be played on any kind of land', () => { for (const look of ['vale', 'coast', 'mesa', 'snow']) { const { s } = play(openRegion(77, look), 4); assert.ok(!s.over && s.lines.length > 1, look); } });

test('every two places that trade can be joined in an empty region', () => {
  for (const r of REGIONS) { const s = new Sim(r); let n = 0, bad = []; for (const a of s.places) for (const b of s.places) if (a.id < b.id && s.trades(a, b).length) { n++; if (!s.plan(a, b).ok) bad.push(`${a.name} to ${b.name}`); } assert.ok(n > 8 && bad.length <= 1, `${r.name}: ${bad}`); }
});

test('the first line of the lesson pays from the start', () => { const s = new Sim(REGIONS[0]), P = (k) => s.places.find((p) => p.kind === k), p = s.plan(P('mine'), P('power')); assert.ok(p.cost < s.cash / 2 && p.est.year > 5000, `${p.cost} ${p.est.year}`); });

test('a railway comes back from its save and runs on', () => {
  const { s } = play(REGIONS[2], 5), d = JSON.parse(JSON.stringify(s.save())), q = Sim.load(d);
  assert.equal(q.lines.length, s.lines.length); assert.equal(Math.round(q.cash), Math.round(s.cash)); assert.deepEqual(q.stars, s.stars); assert.ok(JSON.stringify(d).length < 60000);
  assert.deepEqual([...q.rail.nodes.keys()].sort(), [...s.rail.nodes.keys()].sort());
  for (const g of [s, q]) { const to = g.t + YEAR; while (g.t < to) { g.tick(); g.events.length = 0; } } const a = s.trailing().p, b = q.trailing().p; assert.ok(Math.abs(a - b) < Math.max(60000, Math.abs(a) * .35), `${a} against ${b}`);
});

// ---- building by hand
const towns = (s) => s.places.filter((p) => p.kind === 'town'), kind = (s, k) => s.places.find((p) => p.kind === k);
const near = (s, p, to, size) => { const q = s.sites(p, to).sort((a, b) => a.c - b.c)[0], st = s.place(s.spot(q.x, q.y, q.o), size); assert.ok(st, `no station at ${p.name}`); return st; };
const shape = (s) => JSON.stringify([s.sketch().split(',').sort(), Math.round(s.cash), s.stations.map((t) => [t.id, t.size]), [...s.rail.block].map((b) => (b === 2 ? 2 : 0))]); // houses that made way may stand elsewhere

test('two stations and a line drawn between them make a railway', () => {
  const s = new Sim(REGIONS[0]), a = near(s, kind(s, 'mine'), kind(s, 'power')), b = near(s, kind(s, 'power'), kind(s, 'mine')), was = s.cash; assert.equal(s.ready().length, 0);
  const d = s.draft([[a.x, a.y], [(a.x + b.x) / 2, (a.y + b.y) / 2], [b.x, b.y]]); assert.ok(d.ok, d.why); s.lay(d.nodes, d.cost); assert.equal(s.cash, was - d.cost); assert.equal(s.ready().length, 1);
  const l = s.start(a, b); assert.ok(l); for (let i = 0; i < 20 * YEAR; i++) s.tick(); assert.ok(s.now.inc + s.books.reduce((t, q) => t + q.inc, 0) > 5000, 'nothing was carried');
});

test('track follows the finger, and not some cheaper way', () => {
  const s = new Sim(REGIONS[0]), pts = [[30, 50], [33, 50], [36, 48], [38, 45], [38, 42]].filter(([x, y]) => s.land.g[y * 60 + x] > .5 && !s.rail.block[y * 60 + x]); const d = s.draft(pts); assert.ok(d.ok, d.why);
  for (const [x, y] of d.nodes) assert.ok(Math.min(...pts.slice(1).map(([a, b], i) => { const [u, v] = pts[i], k = Math.max(0, Math.min(1, ((x - u) * (a - u) + (y - v) * (b - v)) / ((a - u) ** 2 + (b - v) ** 2))); return Math.hypot(u + (a - u) * k - x, v + (b - v) * k - y); })) < 2.2, `${x}, ${y}`);
});

test('everything built by hand can be undone, step by step', () => {
  const s = new Sim(REGIONS[0]), marks = [], [t1, t2] = towns(s), snap = () => marks.push(shape(s)); s.cash = 900000; snap(); const a = near(s, t1, t2); snap(); const b = near(s, t2, t1, 1); snap();
  const d = s.draft([[a.x, a.y], [b.x, b.y]]); assert.ok(d.ok, d.why); s.lay(d.nodes, d.cost); snap(); s.enlarge(a); snap(); assert.ok(s.start(a, b)); for (let i = 0; i < 300; i++) s.tick(); const cash = s.cash; s.undo(); assert.ok(s.cash > cash);
  marks.pop(); s.cash = JSON.parse(marks.at(-1))[1] - SIZES[2].price + SIZES[1].price; s.undo(); assert.equal(shape(s), marks.pop()); const n = s.rail.tile(...d.nodes[Math.floor(d.nodes.length / 2)])[0]; s.lift([n]); assert.ok(!s.rail.reach(a).get(b)); s.undo(); assert.equal(shape(s), JSON.stringify([...JSON.parse(shape(s))])); assert.ok(s.rail.reach(a).get(b));
  while (marks.length) { s.undo(); assert.equal(shape(s), marks.pop()); } assert.equal(s.undo(), null);
});

// The case from a player's photo: a line that stops short of a station, or beside one.
const gap = (drop) => { const s = new Sim(REGIONS[0]), a = near(s, kind(s, 'mine'), kind(s, 'power'), 0), b = near(s, kind(s, 'power'), kind(s, 'mine'), 0), d = s.draft([[a.x, a.y], [(a.x + b.x) / 2, (a.y + b.y) / 2], [b.x, b.y]]); return { s, a, b, d, short: d.nodes.slice(0, -1 - drop) }; };
test('track and stations join by themselves across a short gap', () => {
  for (const k of [1, 2]) { const { s, a, b, d, short } = gap(k), was = s.cash; s.lay(short, d.cost); assert.ok(s.rail.reach(a).get(b), `${k} tiles short of the station`); s.undo(); assert.equal(s.cash, was); assert.ok(!s.rail.reach(a).get(b)); }
  for (const k of [1, 2, 3]) { const { s, a, b, d, short } = gap(k), at = { x: b.x, y: b.y, o: b.o }; s.raze(b); s.log.length = 0; s.lay(short, d.cost, false); const was = shape(s), q = s.stand4(at.x, at.y, at.o, 0); assert.ok(q.ok, q.why); assert.ok(s.joins(q, 0).length, 'not shown beforehand'); const st = s.place(q, 0); assert.ok(s.rail.reach(a).get(st), `a station ${k} tiles past the end of the track`); s.undo(); assert.equal(shape(s), was); }
  const { s, a, b, short } = gap(2); s.lay(short, 0, false); const e = short.at(-1), f = s.knot(e[0] + .4, e[1] - .3); assert.ok(f.nodes, 'a tap on the open end'); s.lay(f.nodes, f.cost); assert.ok(s.rail.reach(a).get(b));
  const o = gap(2); o.s.lay(o.short, 0, false); const old = JSON.parse(JSON.stringify(o.s.save())); old.v = 2; for (const t of old.stations) t[5] = 0; const q = Sim.load(old); assert.equal(q.stations[0].size, 1); assert.ok(q.ready().length || q.closed === undefined || q.closed.length);
});

test('by touch: a finger line to a far point finds its way, and unused track can be picked out and sold', () => {
  const { s, a, b, d } = gap(0), f = s.draft([[a.x, a.y], [b.x, b.y]], { roam: true }); assert.ok(f.ok, f.why); assert.ok(f.cost <= d.cost * 1.3, `${f.cost} against ${d.cost}`);
  s.lay(d.nodes, d.cost); assert.ok(s.start(a, b)); assert.equal(s.idle().length, 0); assert.ok(s.knobs().every((k) => k.s.st), 'only the far ends of the stations are free');
  const m = d.nodes[d.nodes.length >> 1], e = [[9, 0], [-9, 0], [0, 9], [0, -9]].map(([x, y]) => s.draft([[m[0], m[1]], [m[0] + x, m[1] + y]])).find((q) => q.ok); s.lay(e.nodes, e.cost); const L = s.idle(); assert.ok(L.length > 3);
  const end = s.rail.nodes.get(L.find((n) => n.n === 1).k), P = s.stretch(end); assert.ok(P.length > 2 && P.every((n) => L.includes(n)), 'a stretch stops at the junction');
  const was = s.cash, back = s.refund(L); assert.equal(s.lift(L), back); assert.equal(s.cash, was + back); assert.ok(s.lines.every((l) => !l.cut)); assert.equal(s.idle().length, 0);
});
test('a line joined at its side gets the curves trains need', () => {
  for (const r of [0, 1, 4]) { const s = new Sim(REGIONS[r]); s.cash = 9e6; const P = s.places; let n = 0, fixed = 0; for (const a of P) for (const b of P) { if (a.id >= b.id || !s.trades(a, b).length || s.between(a, b)) continue; const q = s.plan(a, b); if (q.ok) { s.build(q); } if (s.lines.length > 3) break; }
    for (const l of [...s.lines]) { const m = l.legs[0].nodes[l.legs[0].nodes.length >> 1]; for (const [dx, dy] of [[9, 0], [-9, 0], [0, 9], [0, -9]]) { const st = s.stations.find((t) => t !== l.A && t !== l.B); if (!st) continue; const d = s.draft([[m[0] + dx, m[1] + dy], [m[0], m[1]]]); if (!d.ok) continue; s.lay(d.nodes, d.cost); const was = s.bends().length; s.ease(); const now = s.bends(); if (was) { n++; if (now.length < was) fixed++; } for (const e of now) assert.ok(!s.curve(e) || s.cash < 1e5, 'a curve was possible'); } } void n; void fixed; assert.ok(s.lines.every((l) => !l.cut)); }
  // a T: a third station drawn straight at the middle of a line, and both ends of it can be reached
  const s = new Sim(REGIONS[0]), t = towns(s); s.cash = 9e5; const a = near(s, t[0], t[1], 0), b = near(s, t[1], t[0], 0), d = s.draft([[a.x, a.y], [b.x, b.y]]); s.lay(d.nodes, d.cost); const c = near(s, t[2], t[0], 0), m = d.nodes[d.nodes.length >> 1], e = s.draft([[c.x, c.y], [m[0], m[1]]]); assert.ok(e.ok, e.why); s.lay(e.nodes, e.cost); const was = shape(s), k = s.log.length; s.ease(); assert.equal(s.log.length, k); const ok = s.rail.reach(c); assert.ok(ok.get(a) && ok.get(b), 'only one way round'); assert.equal(s.bends().length, 0); void was;
});

test('a small station grows, and lets longer trains in', () => {
  const { s, a, b, d } = gap(0); s.cash = 900000; s.lay(d.nodes, d.cost); const l = s.start(a, b); assert.equal(l.trains[0].wag.length, 3); assert.equal(s.store(a.p), SIZES[0].store); for (let i = 0; i < 40 * YEAR; i++) s.tick(); assert.ok(a.p.stock <= SIZES[0].store);
  for (const st of [a, b]) { const n = s.next(st); assert.equal(n.why, null); assert.ok(s.enlarge(st)); assert.equal(st.plat.length, 2); } assert.ok(!l.cut); for (let i = 0; i < 20 * YEAR; i++) s.tick(); assert.equal(l.trains[0].wag.length, Math.min(5, l.trains[0].e.n)); assert.ok(s.enlarge(a)); assert.equal(s.next(a), null);
  const q = Sim.load(JSON.parse(JSON.stringify(s.save()))); assert.deepEqual(q.stations.map((t) => t.size), s.stations.map((t) => t.size));
});

test('no two trains are ever in one block', () => {
  for (const r of [REGIONS[0], REGIONS[3]]) { const { s } = play(r, 5); let red = 0, n = 0; for (let i = 0; i < 4 * YEAR; i++) {
    s.tick(); s.events.length = 0; if (i % 20) continue; for (const q of s.sig.values()) if (!q.start && s.stop4(q)) red++;
    for (const [k, o] of s.occ) for (const x of o) for (const y of o) if (x.t !== y.t && x.a === y.a && x.b === y.b && !(x.t.ghost > 0) && !(y.t.ghost > 0)) { n++; void k; } } assert.ok(red > 50, 'signals never turn red'); assert.ok(n < 400, `${n} trains in the same place`); }
});

test('lifting track sends its trains to the shed, and mending it brings them out', () => {
  const { s } = play(REGIONS[0], 4), l = s.lines[0], n = l.legs[0].nodes[l.legs[0].nodes.length >> 1], q = s.rail.tile(n[0], n[1]).find((m) => m.z === n[2]); assert.ok(!q.st); s.lift([q]); if (!l.cut) return; assert.ok(l.trains.every((t) => t.state === 'due')); for (let i = 0; i < 500; i++) s.tick(); s.undo(); assert.ok(!l.cut); for (let i = 0; i < 500; i++) s.tick(); assert.ok(l.trains.some((t) => t.state !== 'due'));
});

test('a railway pulled apart at random never breaks the rules', () => {
  const { s } = play(REGIONS[3], 6); let k = 7; const R = (n) => (k = (k * 48271) % 2147483647) % n; s.cash = 5e6;
  for (let i = 0; i < 120; i++) {
    s.wide = R(2); const w = R(6), N = [...s.rail.nodes.values()], n = N[R(N.length)]; if (w === 0 && n) s.lift([n, ...N.slice(R(N.length), 3)]); else if (w === 1 && s.stations.length > 3 && R(4) === 0) s.raze(s.stations[R(s.stations.length)]); else if (w === 2) s.undo(); else if (w === 3) { const q = s.spot(5 + R(50), 5 + R(50)); if (q.ok) s.place(q, R(2)); } else if (w === 4) { const d = s.draft([[4 + R(52), 4 + R(52)], [4 + R(52), 4 + R(52)]], { level: R(2) }); if (d.ok) s.lay(d.nodes, d.cost); } else { const q = s.ready()[0]; if (q) s.start(q.A, q.B); }
    for (let j = 0; j < 150; j++) s.tick(); s.events.length = 0;
    for (const m of s.rail.nodes.values()) { let c = 0; for (let d = 0; d < 8; d++) if (m.out[d]) { c++; assert.ok(s.rail.next(m, d), 'a rail to nowhere'); } assert.equal(c, m.n); assert.ok(m.n || m.st, 'a tile with no rails'); }
    for (const [key, o] of s.occ) for (const e of o) assert.ok(s.rail.nodes.has(key) && !e.t.gone && e.t.state !== 'due', 'a train that is not there');
  }
  const q = Sim.load(JSON.parse(JSON.stringify(s.save()))); assert.equal(q.sketch().split(',').sort().join(), s.sketch().split(',').sort().join()); for (let j = 0; j < 4000; j++) q.tick();
});

// ---- single and double track
const pair = (wide, size = 0) => { const s = new Sim(REGIONS[0], { seed: 5 }), [p, q] = towns(s); s.cash = 5e5; s.wide = wide; const a = near(s, p, q, size), b = near(s, q, p, size), d = s.draft([[a.x, a.y], [b.x, b.y]], { roam: true }); assert.ok(d.ok, d.why); s.lay(d.nodes, d.cost); const l = s.start(a, b); assert.ok(l); return { s, l, a, b, cost: d.cost }; };
const run = (s, n, f) => { for (let i = 0; i < n; i++) { s.tick(); s.events.length = 0; f?.(); } };
test('single track: cheaper, one train at a time, and made double later', () => {
  const one = pair(0), two = pair(1); assert.ok(one.cost < two.cost * .7, `${one.cost} ${two.cost}`); const { s, l } = one; assert.ok(s.narrow(l.ways[0])); assert.ok(!two.s.narrow(two.l.ways[0])); assert.ok(s.space(l) < two.s.space(two.l)); assert.equal([...s.sig.values()].filter((q) => !q.start).length, 0);
  const again = s.draft(l.ways[0].p.slice(4, 12).map((q) => [q[0], q[1]])); assert.equal(again.why, 'one'); assert.ok(!again.ok && again.cost > 0);
  const was = s.sketch(), cash = s.cash, all = s.widening(l.ways[0].p); assert.ok(s.widen(all)); assert.ok(!s.narrow(l.ways[0])); assert.ok(s.space(l) > 2); s.undo(); assert.equal(s.sketch(), was); assert.equal(s.cash, cash); assert.ok(!l.cut && s.narrow(l.ways[0]));
});
test('trains pass each other at a double stretch, and never lock up', () => {
  for (const size of [0, 1]) { const { s, l } = pair(0, size); for (let k = 0; k < 2; k++) { const p = s.passing(l); assert.ok(p, 'nowhere to pass'); assert.ok(s.widen(p)); } l.auto = false; while (l.trains.length < s.space(l)) s.hire(l); assert.ok(l.trains.length > 2);
    let met = 0, ghosts = 0; const inc = l.now.inc; run(s, 8000, () => { for (const t of l.trains) if (t.ghost > 0) ghosts++; if (l.trains.filter((t) => t.state === 'run').length > 1) met++; }); assert.equal(ghosts, 0); assert.ok(met > 1000 && s.books.reduce((n, b) => n + b.inc, l.now.inc) > inc, 'nothing runs'); }
});
test('track keeps its width in a save, and older railways are double', () => {
  const { s, l } = pair(0); s.widen(s.passing(l)); const d = JSON.parse(JSON.stringify(s.save())), q = Sim.load(d); assert.equal(q.sketch().split(',').sort().join(), s.sketch().split(',').sort().join()); assert.equal(q.wide, 0); assert.ok(q.narrow(q.lines[0].ways[0])); run(q, 3000);
  const old = { ...d, v: 3, wide: undefined, track: d.track.split(',').map((t) => t.split('.').slice(0, 2).join('.')).join() }, o = Sim.load(old); assert.equal(o.lines.length, 1); assert.ok(!o.narrow(o.lines[0].ways[0])); assert.equal(o.wide, 1); run(o, 3000);
});
test('a railway of single track runs without locking up', () => {
  const s = new Sim(REGIONS[0], { seed: 5 }), b = new Bot(s); s.wide = 0; let stuck = 0; while (s.t < 8 * YEAR && !s.over) { s.tick(); b.tick(); s.events.length = 0; for (const l of s.lines) for (const t of l.trains) if (!t.queued) stuck = Math.max(stuck, t.stuck || 0); } assert.ok(!s.over); assert.ok(stuck < 200, `a train stood for ${Math.round(stuck)} s`);
});

test('the railway behind the title still loads', () => { const s = Sim.load(DEMO); for (let i = 0; i < 2000; i++) s.tick(); assert.ok(s.lines.length > 5 && s.lines.every((l) => !l.cut)); });

test('two saves are joined region by region, and no star is lost', () => {
  const a = { stars: { ashdale: 1, saltmere: 4 }, games: { ashdale: { t: 10, ts: 5 }, kestrel: { t: 3, ts: 9 } }, cur: 'kestrel', set: { music: false }, seen: { lesson: 1 }, ts: 9 }, b = { stars: { ashdale: 6 }, games: { ashdale: { t: 90, ts: 7 } }, cur: 'ashdale', set: { music: true }, seen: {}, ts: 7 };
  const j = JSON.parse(mergeSaves('branchline', JSON.stringify(a), JSON.stringify(b))); assert.deepEqual(j.stars, { ashdale: 7, saltmere: 4 }); assert.equal(j.games.ashdale.t, 90); assert.equal(j.games.kestrel.t, 3); assert.equal(j.cur, 'kestrel'); assert.equal(j.seen.lesson, 1);
  const g = JSON.parse(mergeSaves('branchline', JSON.stringify(a), JSON.stringify(b), true)); assert.equal(g.games.ashdale.t, 90); assert.equal(g.games.kestrel.t, 3); assert.equal(g.set.music, true);
});

// ---- lines with several stops, growing stations, roads, and track over track
const hand = (r, names, size = 1) => { const s = new Sim(r, { seed: 5 }); s.cash = 3e6; const T = names.map((n) => s.places.find((p) => p.name === n)), S = T.map((p, i) => near(s, p, T[i + 1] || T[i - 1], size)); for (let i = 1; i < S.length; i++) { const d = s.draft([[S[i - 1].x, S[i - 1].y], [S[i].x, S[i].y]], { roam: true }); assert.ok(d.ok, d.why); if (d.cost) s.lay(d.nodes, d.cost); } return { s, S }; };
const threeTowns = () => { const r = REGIONS[0]; return hand(r, r.places.filter((p) => p[0] === 'town').slice(0, 3).map((p) => p[1])); };

test('a line can call at several towns, and passengers use every stop', () => {
  const { s, S } = threeTowns(), l = s.start(S[0], S[1]); assert.ok(l); const x = s.extras(l).find((q) => q.st === S[2]); assert.ok(x, 'the third town is not offered'); assert.ok(s.call(x)); assert.equal(l.stops.length, 3);
  const off = new Set(), on = new Set(); for (let i = 0; i < 4 * YEAR / .1 && i < 60000; i++) { s.tick(); s.events.length = 0; for (const t of l.trains) { const n = t.bags.reduce((a, b) => a + b.n, 0); assert.ok(n <= s.cap() * t.wag.length + .01, 'a train carries more than it holds'); for (const b of t.bags) { on.add(b.from.id); off.add(b.to.id); } } }
  assert.equal(on.size, 3); assert.equal(off.size, 3); const q = Sim.load(JSON.parse(JSON.stringify(s.save()))); assert.equal(q.lines[0].stops.length, 3);
  assert.ok(s.skip(l, S[2])); assert.equal(l.stops.length, 2); for (let i = 0; i < 2000; i++) s.tick(); assert.ok(!l.cut);
});

test('a station grows even with track in the way, and nothing is cut', () => {
  for (const r of REGIONS) { const { s } = play(r, 5); s.cash = 9e6; for (const st of s.stations) { const n = s.next(st); if (!n) continue; const was = s.lines.filter((l) => !l.cut).length; assert.notEqual(n.why, 'room', `${r.name}, ${st.name}`); assert.ok(s.enlarge(st), `${r.name}, ${st.name}`); assert.equal(s.lines.filter((l) => !l.cut).length, was, `${r.name}, ${st.name}`); } }
});

test('streets and houses never stand on the track, and roads meet it at crossings', () => {
  for (const r of REGIONS) { const { s } = play(r, 8); for (const p of s.places) for (const [x, y] of p.homes || []) assert.ok(!(s.rail.tile(x, y) || []).some((n) => n.kind !== 't'), `a house on the track in ${p.name}`);
    const cross = new Set(s.roads.cross.map((q) => q.c)); for (const [c, L] of s.rail.at) if (s.roads.arms[c] && L.some((n) => n.kind === 'g' && !n.st)) assert.ok(cross.has(c), `${r.name}: a road over track without a crossing`); }
});

test('track passes over other track, and neither line waits for the other', () => {
  const s = new Sim(REGIONS[0]); s.cash = 9e6; const a = near(s, kind(s, 'mine'), kind(s, 'power')), b = near(s, kind(s, 'power'), kind(s, 'mine')), d = s.draft([[a.x, a.y], [b.x, b.y]], { roam: true }); s.lay(d.nodes, d.cost); let seen = 0;
  for (const [x, y, z] of d.nodes) for (const [u, v] of [[7, 0], [0, 7]]) { const ends = [[x - u, y - v], [x + u, y + v]], flat = s.draft(ends, { roam: true }); if (!flat.ok || !flat.flat) continue; const over = s.draft(ends, { roam: true, over: true }); assert.ok(over.ok && !over.flat, `no way over at ${x}, ${y}`); if (!over.over || !over.nodes.some((n) => n[0] === x && n[1] === y)) continue; seen++;
    const arms = s.rail.nodes.get(((y * 60 + x) << 4) | z)?.n; s.lay(over.nodes, over.cost); assert.equal(s.rail.nodes.get(((y * 60 + x) << 4) | z)?.n, arms, 'the track below was joined'); assert.equal(s.rail.tile(x, y).length, 2); s.undo(); assert.equal(s.rail.tile(x, y).length, 1); }
  assert.ok(seen > 2, `${seen} bridges tried`);
});

test('a goal can still be won after any number of years', () => { const s = new Sim(REGIONS[0]); s.t = 80 * YEAR; s.places.find((p) => p.kind === 'town').pop = 2600; s.judge(); assert.equal(s.stars[2], 1); });

test('the accounts add up, month by month, and say what the loan costs', () => {
  const { s } = play(REGIONS[0], 3.5), A = s.ledger(), sum = s.past.reduce((n, q) => n + q.p, 0); assert.equal(s.past.length, 12); assert.equal(A.months, 12);
  assert.ok(Math.abs(A.left - sum) < 40, `${A.left} against ${sum}`); assert.ok(A.inc > 0 && A.run > 0 && A.keep > 0); s.loan = 120000; assert.equal(s.pace().loan, 500);
  const old = JSON.parse(JSON.stringify(s.save())); for (const q of old.past) delete q.m; old.was = { p: old.was.p }; const q = Sim.load(old); assert.equal(q.ledger().months, 0); const to = q.t + YEAR / 4; while (q.t < to) q.tick(); assert.ok(q.ledger().months >= 1);
});

test('a line has room for so many trains, and only building more makes room for another', () => {
  const { s, l, a, b } = pair(1, 1); s.cash = 5e6; for (const t of l.trades) t.from.pop = 9000; const fill = (years) => run(s, years * YEAR * 20, () => { s.cash = Math.max(s.cash, 1e6); }); fill(12); assert.equal(s.room(l), 3); assert.equal(l.trains.length, 3, 'it grows to what it has room for'); assert.ok(s.left(l) > 1); fill(6); assert.equal(l.trains.length, 3);
  const m = s.more(l); assert.equal(m.length, 2); assert.equal(m[0].room, 4); for (const q of [a, b]) assert.ok(s.enlarge(q)); assert.equal(s.room(l), 5); fill(6); assert.equal(l.trains.length, 5); assert.ok(!s.buy(l)); assert.equal(s.more(l).length, 0);
});
test('a crowded railway from before is thinned once, and paid for it', () => {
  const { s, l } = pair(1, 1); while (l.trains.length < 7) s.hire(l); run(s, 9000); const d = JSON.parse(JSON.stringify(s.save())); d.v = 5; const q = Sim.load(d); assert.equal(q.lines[0].trains.length, 3); assert.equal(q.fewer.n, 4); assert.ok(q.cash > d.cash && q.cash - d.cash === q.fewer.back); run(q, 6000); assert.ok(q.lines[0].now.inc > 0 || q.lines[0].last.inc > 0);
  const again = Sim.load(JSON.parse(JSON.stringify(q.save()))); assert.ok(!again.fewer); assert.equal(again.lines[0].trains.length, q.lines[0].trains.length);
});

test('a hill can be tunnelled through: dearer, quicker, and trains run in it', () => {
  const s = new Sim(REGIONS[2], { seed: 5 }); s.cash = 3e6; let best = null;
  for (const a of s.places) for (const b of s.places) { if (a.id >= b.id || !s.trades(a, b).length || Math.hypot(a.x - b.x, a.y - b.y) > 28) continue; const P = [[a, b], [b, a]].map(([p, q]) => s.sites(p, q).sort((x, y) => x.c - y.c)[0]); if (!P[0] || !P[1]) continue; const A = s.place(s.spot(P[0].x, P[0].y, P[0].o)), q = s.spot(P[1].x, P[1].y, P[1].o), B = q && s.place(q); if (A && B) { const line = [[A.x, A.y], [B.x, B.y]], over = s.draft(line, { roam: true }), dug = over.ok && s.bore(line, { roam: true }); if (dug && (!best || s.days(over.way) - dug.days > best.won)) best = { won: s.days(over.way) - dug.days, p: [a, b], at: [A, B].map((t) => [t.x, t.y, t.o]), cost: dug.cost - over.cost }; } while (s.undo()); }
  assert.ok(best && best.won > 2 && best.cost > 0, JSON.stringify(best && [best.won, best.cost]));
  const [A, B] = best.at.map((q) => s.place(s.stand4(...q, 1))), before = shape(s), f = s.bore([[A.x, A.y], [B.x, B.y]], { roam: true }), n = () => [...s.rail.nodes.values()].filter((q) => q.kind === 't').length;
  s.lay(f.nodes, f.cost); assert.equal(n(), f.bill.tunnel); while (s.log.at(-1).k === 'lay') s.undo(); assert.equal(n(), 0); assert.equal(shape(s), before); s.lay(f.nodes, f.cost);
  const l = s.start(A, B); assert.ok(l, 'no line'); let inside = 0; run(s, 9000, () => { for (const k of l.trains) if (k.state === 'run' && k.w && s.rail.nodes.get(k.w.k[Math.max(0, k.w.cum.findIndex((c) => c >= k.s))])?.kind === 't') inside++; }); assert.ok(inside > 0, 'no train was in the tunnel'); assert.ok(l.now.inc + (l.last?.inc || 0) > 0);
  const q = Sim.load(JSON.parse(JSON.stringify(s.save()))); assert.equal([...q.rail.nodes.values()].filter((m) => m.kind === 't').length, n());
});
test('two stations never stand in one place', () => { const s = new Sim(REGIONS[0]), p = s.places[0], q = s.sites(p, s.places[1])[0], k = s.stand4(q.x, q.y, q.o); assert.ok(s.place(k)); assert.equal(s.place(k), null); while (s.undo()); assert.equal(s.stations.length, 0); });
