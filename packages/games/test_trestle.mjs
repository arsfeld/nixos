// Trestle's rules, played without a page: every crossing has a bridge that holds and stars that
// can be won, a road with nothing under it falls down, and saves join without losing anything.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DAILY, LEVELS, pack, unpack } from './library/trestle/js/levels.js';
import { clash, cost, refuse, Sim, trial } from './library/trestle/js/sim.js';
import './web/games.js';

const crosses = (L, d) => trial(L, d).won;

for (const L of [...LEVELS, ...DAILY]) test(`${L.name} can be crossed, and all its stars won`, () => {
  for (const d of [L.best, L.idea]) {
    assert.ok(d, 'no bridge is known');
    for (const [i, p] of d.entries()) { assert.equal(refuse(L, p), '', `piece ${p}`); assert.ok(!d.some((q, k) => k > i && clash(p, q)), `piece ${p} is laid over another`); }
    assert.ok(crosses(L, d), 'the bridge falls');
  }
  assert.ok(L.goals[0] > L.goals[1] && cost(L.best) <= L.goals[1], `goals ${L.goals}, but the best is ${cost(L.best)}`);
});

test('a drive comes out the same every time, however the time is cut up', () => {
  const L = LEVELS[5], run = (dt) => { const s = new Sim(L, L.best); for (let t = 0; t < 40 && !s.over; t += dt) s.run(dt); return [s.over.won, Math.max(...s.parts.map((p) => p.peak)).toFixed(6)]; };
  assert.deepEqual(run(1 / 60), run(1 / 30));
});

test('a road with nothing to hold it up falls', () => {
  for (const L of LEVELS.slice(0, 12)) {
    const d = []; let x = 0, y = 0; while (x < L.w) { const nx = Math.min(L.w, x + 2), ny = y + Math.max(-1, Math.min(1, L.rise - y)); d.push([x, y, nx, ny, 'd']); x = nx; y = ny; }
    assert.ok(!crosses(L, d), `${L.name} needs no bridge`);
  }
});

test('an overloaded bridge breaks in its frame, not in its deck', () => {
  for (const L of LEVELS) { const { first } = trial(L, L.idea, { rides: ['train', 'tanker'] }); assert.ok(!first || first.m !== 'd' || first.bent, `${L.name}: the deck snapped`); }
});

test('a bridge comes back from its save as it was', () => { for (const L of LEVELS) assert.deepEqual(unpack(pack(L.best)), L.best); });

test('two saves are joined without losing a star or a bridge', () => {
  const a = { done: { 0: { c: 900, s: 3 }, 1: { c: 2500, s: 1 } }, designs: { 0: { d: 'old', t: 1 } }, daily: { 20270101: { d: 'half', t: 9 } }, opts: { music: false }, ts: 1 };
  const b = { done: { 1: { c: 2000, s: 2 }, 2: { c: 4000, s: 1 } }, designs: { 0: { d: 'new', t: 5 }, 2: { d: 'x', t: 2 } }, daily: { 20270101: { c: 500, s: 2, d: 'whole', t: 3 } }, opts: { music: true }, ts: 7 };
  const j = JSON.parse(mergeSaves('trestle', JSON.stringify(a), JSON.stringify(b)));
  assert.deepEqual(j.done, { 0: { c: 900, s: 3 }, 1: { c: 2000, s: 2 }, 2: { c: 4000, s: 1 } });
  assert.deepEqual(j.designs, { 0: { d: 'new', t: 5 }, 2: { d: 'x', t: 2 } }); assert.deepEqual(j.daily[20270101], { d: 'half', t: 9, c: 500, s: 2 }); assert.equal(j.opts.music, false);
});
