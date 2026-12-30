// Tidebloom earns while it is closed and may be open on two screens, so what matters is that
// joining two saves neither loses progress nor pays for the same hours twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import './web/games.js';
import * as C from './library/tidebloom/js/core.js';

const H = 36e5, T0 = Date.UTC(2027, 0, 1), copy = (s) => structuredClone(s);
const join = (a, b) => JSON.parse(mergeSaves('tidebloom', JSON.stringify(a), JSON.stringify(b)));
const near = (a, b) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const reef = () => { const s = C.fresh(T0); s.n = [30, 22, 12, 5, 0, 0, 0, 0, 0, 0]; s.all = s.run = 5e6; s.have = 2e5; s.guide = { anemone: 1, sponge: 1, staghorn: 1, brain: 1 }; s.rate = C.rateOf(s); return s; };

test('time pays the same in one piece or many', () => {
  const a = reef(), b = reef();
  C.advance(a, T0 + 2 * H);
  for (let k = 1; k <= 7200; k++) C.advance(b, T0 + k * 1000);
  near(b.all, a.all); near(b.have, a.have);
});

test('a bloom pays only while it lasts', () => {
  const s = reef(), r = C.rateOf(s); s.buff = { x: 5, from: T0, until: T0 + 60e3, secs: 60 };
  C.advance(s, T0 + H); near(s.all, 5e6 + r * 3600 + r * 60 * 4); assert.equal(s.buff, null);
});

test('time away is capped, and a clock set back pays nothing', () => {
  const s = reef(), r = C.rateOf(s); C.advance(s, T0 + 100 * H); near(s.all, 5e6 + r * 12 * 3600);
  const all = s.all; C.advance(s, T0); assert.equal(s.all, all);
});

test('two screens left open are paid once', () => {
  const a = reef(), b = reef(), alone = reef();
  C.advance(a, T0 + 3 * H); C.advance(b, T0 + 4 * H); C.advance(alone, T0 + 6 * H);
  for (const m of [join(a, b), join(b, a)]) { C.advance(m, T0 + 6 * H); near(m.all, alone.all); near(m.have, alone.have); }
});

test('something just planted is not lost to a screen that only watched', () => {
  const a = reef(), b = reef(); C.advance(a, T0 + H); assert.ok(C.plant(a, 3, 1)); C.advance(b, T0 + H + 5000);
  for (const m of [join(a, b), join(b, a)]) assert.equal(m.n[3], 6);
});

test('played apart, the reef that got further wins and nothing is added up', () => {
  const a = reef(), b = reef();
  C.advance(a, T0 + H); C.plant(a, 0, 5); C.advance(a, T0 + 5 * H);
  C.advance(b, T0 + H); for (let k = 0; k < 4; k++) C.plant(b, 3, 1); C.advance(b, T0 + 5 * H); b.guide.turtle = 1; a.guide.manta = 1;
  const m = join(a, b); assert.deepEqual(m, { ...join(b, a), opts: m.opts });
  assert.equal(m.all, Math.max(a.all, b.all)); assert.deepEqual(m.n, b.n); assert.ok(m.guide.turtle && m.guide.manta);
});

test('a spawning is kept, and pearls due for plankton gathered elsewhere are not lost', () => {
  const a = reef(), b = reef(); a.all = b.all = 9e10; C.advance(b, T0 + 9 * H); b.all = 4e12;
  const got = C.spawn(a, 1, T0 + H); assert.equal(got, C.pearlsFor(9e10));
  for (const m of [join(a, b), join(b, a)]) { assert.equal(m.spawns, 1); assert.equal(m.water, 1); assert.equal(m.ever + C.pending(m), C.pearlsFor(4e12)); }
});

test('when to spawn never changes how many pearls there are', () => {
  const a = reef(), b = reef();
  for (const all of [1e8, 3e9, 5e11]) { a.all = all; C.spawn(a, 0, T0); } b.all = 5e11; C.spawn(b, 0, T0); assert.equal(a.ever, b.ever);
});

test('starting over wins, whole', () => {
  const a = reef(), b = C.fresh(T0 + H); b.wiped = b.t; a.all = 1e20; a.spawns = 9;
  for (const m of [join(a, b), join(b, a)]) { assert.equal(m.all, 0); assert.deepEqual(m.guide, {}); }
});

test('joining a save with itself changes nothing', () => { const a = reef(); assert.deepEqual(join(a, copy(a)), a); });

test('every goal can be reached and every number has a name', () => {
  assert.equal(new Set(C.GUIDE).size, 34); assert.equal(new Set(C.FINDS.map((f) => f.id)).size, C.FINDS.length);
  for (const [x, t] of [[0, '0'], [9.96, '10'], [1234, '1,234'], [999999, '1.00M'], [1.5e13, '15.0T'], [2e40, '2.00e40']]) assert.equal(C.fmt(x), t);
});
