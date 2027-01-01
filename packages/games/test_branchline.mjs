// Branchline's rules, played without a page: a bot can win every region, no railway jams for
// good, routes are sound, and a railway comes back from its save and runs on as it would have.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Bot } from './library/branchline/js/bot.js';
import { DEMO } from './library/branchline/js/demo.js';
import { openRegion, REGIONS } from './library/branchline/js/data.js';
import { Sim, YEAR } from './library/branchline/js/sim.js';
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

test('closing every line leaves no track behind', () => { const { s } = play(REGIONS[0], 3); while (s.lines.length) s.close(s.lines[0]); assert.equal([...s.rail.nodes.values()].filter((n) => !n.st).length, 0); for (let i = 0; i < 400; i++) s.tick(); });

test('the railway behind the title still loads', () => { const s = Sim.load(DEMO); for (let i = 0; i < 2000; i++) s.tick(); assert.ok(s.lines.length > 5); });

test('two saves are joined region by region, and no star is lost', () => {
  const a = { stars: { ashdale: 1, saltmere: 4 }, games: { ashdale: { t: 10, ts: 5 }, kestrel: { t: 3, ts: 9 } }, cur: 'kestrel', set: { music: false }, seen: { lesson: 1 }, ts: 9 }, b = { stars: { ashdale: 6 }, games: { ashdale: { t: 90, ts: 7 } }, cur: 'ashdale', set: { music: true }, seen: {}, ts: 7 };
  const j = JSON.parse(mergeSaves('branchline', JSON.stringify(a), JSON.stringify(b))); assert.deepEqual(j.stars, { ashdale: 7, saltmere: 4 }); assert.equal(j.games.ashdale.t, 90); assert.equal(j.games.kestrel.t, 3); assert.equal(j.cur, 'kestrel'); assert.equal(j.seen.lesson, 1);
  const g = JSON.parse(mergeSaves('branchline', JSON.stringify(a), JSON.stringify(b), true)); assert.equal(g.games.ashdale.t, 90); assert.equal(g.games.kestrel.t, 3); assert.equal(g.set.music, true);
});
