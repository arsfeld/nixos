// People sign in and out, share a browser and play as guests. Whatever the order, nobody's
// progress is lost and nobody gets someone else's.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k),
};
await import('./web/games.js');

const RILL = 'rillwork.v1', none = { rev: 0, data: null };
const rill = (...done) => JSON.stringify({ sound: 1, done: Object.fromEntries(done.map((d) => [d, 3])) });
const done = (s) => Object.keys(JSON.parse(s).done).sort().join('');
const settle = (user, cloud = none) => settleSave('rillwork', user, cloud);
const start = (save, meta) => { store.clear(); if (save) store.set(RILL, save); if (meta) store.set('sync.rillwork', JSON.stringify(meta)); };

test('a guest keeps their save, and it is nobody else\'s', () => {
  start(rill('a')); const s = settle(null);
  assert.deepEqual([s.mine, s.owner, s.dirty], [rill('a'), null, true]);
});

test('guest progress goes up to an account that has none', () => {
  start(rill('a')); settle(null); const s = settle('ana');
  assert.deepEqual([done(s.mine), s.owner, s.rev, s.dirty], ['a', 'ana', 0, true]);
});

test('guest progress joins the account, whose settings stay', () => {
  start(JSON.stringify({ sound: 0, done: { b: 1, a: 1 } })); settle(null);
  const s = settle('ana', { rev: 7, data: rill('a', 'c') }), v = JSON.parse(s.mine);
  assert.deepEqual([v.done, v.sound, s.rev, s.dirty], [{ a: 3, b: 1, c: 3 }, 1, 7, true]);
  assert.equal(store.get(RILL), s.mine);
});

test('a browser with no save takes the account\'s', () => {
  start(); const s = settle('ana', { rev: 7, data: rill('a') });
  assert.deepEqual([s.mine, s.rev, s.dirty], [rill('a'), 7, false]);
});

test('an expired login loses nothing, and the save still belongs to its owner', () => {
  start(rill('a'), { user: 'ana', rev: 3, dirty: false });
  assert.deepEqual([settle(null).owner, settle(null).mine], ['ana', rill('a')]);
});

test('someone else signing in gets only their own, and the first gets theirs back', () => {
  start(rill('a', 'b'), { user: 'ana', rev: 3, dirty: true });
  const bo = settle('bo', { rev: 2, data: rill('z') });
  assert.deepEqual([done(bo.mine), bo.dirty], ['z', false]);
  const ana = settle('ana', { rev: 4, data: rill('a', 'c') });
  assert.deepEqual([done(ana.mine), ana.rev, ana.dirty], ['abc', 4, true]);
  assert.equal(store.has('sync.rillwork@ana'), false);
});

test('someone new gets a clean start in a browser that was another\'s', () => {
  start(rill('a'), { user: 'ana', rev: 3, dirty: false });
  assert.equal(settle('bo').mine, null); assert.equal(store.has(RILL), false);
});

test('a page kept for offline play does not bring an old save back', () => {
  start(rill('a', 'b'), { user: 'ana', rev: 5, dirty: false });
  assert.equal(done(settle('ana', { rev: 4, data: rill('a') }).mine), 'ab');
});

test('signing in never lowers an account, in any game', () => {
  const join = (g, mine, theirs) => JSON.parse(mergeSaves(g, JSON.stringify(mine), JSON.stringify(theirs), true));
  // A guest who started over does not start the account over.
  const hue = { level: 90, coins: 5, ts: 1, stats: { wins: 89 } };
  assert.equal(join('huefall', { level: 2, wiped: 9, ts: 9, stats: { wins: 1 } }, hue).level, 90);
  const reef = { t: 1, all: 5e6, spawns: 2, rate: 9, guide: { a: 1 }, seen: {} };
  assert.equal(join('tidebloom', { t: 9, all: 10, wiped: 9, spawns: 0, rate: 0, guide: { b: 1 }, seen: {} }, reef).spawns, 2);
  // An older town on the account beats a newer one the guest built on the same island.
  const town = join('sunholm', { cur: 1, ts: 9, towns: { 0: { ts: 9, p: 3 }, 1: { ts: 9, p: 4 } }, stars: { 0: 1 } }, { cur: 0, ts: 1, towns: { 0: { ts: 1, p: 500 } }, stars: { 0: 6 } });
  assert.deepEqual([town.towns[0].p, town.towns[1].p, town.stars[0], town.cur], [500, 4, 7, 0]);
  assert.equal(join('catchwork', { scraps: 1, done: {} }, { scraps: 8, done: { 3: { t: 40 } } }).done[3].t, 40);
  assert.equal(join('hairpin', { done: { 1: { t: 60, s: 1 } } }, { done: { 1: { t: 50, s: 3 } } }).done[1].t, 50);
  // Parts and prize money come from both, and a part is never paid for twice.
  const car = join('hairpin', { won: 300, parts: { pip: [1, 0, 0, 0] }, done: { 2: { s: 3, w: 1 } } }, { won: 900, parts: { pip: [0, 2, 0, 0], kite: [1, 1, 0, 0] }, done: { 2: { s: 2, w: 2 } } });
  assert.deepEqual([car.won, car.parts.pip, car.parts.kite, car.done[2]], [900, [1, 2, 0, 0], [1, 1, 0, 0], { s: 3, w: 2 }]);
  // A picture finished on either side is finished, with the better time, and not still half done.
  const tiles = join('tilewright', { done: { 0: { t: 40 } }, daily: {}, made: 1, cur: { r3: { s: '1' }, r5: { s: '1' } } }, { done: { 0: { t: 60, clean: 1 }, 3: { t: 90 } }, daily: {}, made: 4, cur: {} });
  assert.deepEqual([tiles.done[0], tiles.done[3].t, tiles.made, Object.keys(tiles.cur)], [{ t: 40, clean: 1 }, 90, 4, ['r5']]);
  // The best of each city, and the account's city under way stays under way.
  const roads = join('cloverleaf', { best: { marlow: { s: 300, w: 9, k: 1 } }, cur: { id: 'marlow' }, ts: 9 }, { best: { marlow: { s: 250, w: 11, k: 1 }, isles: { s: 500, w: 9, k: 2 } }, cur: { id: 'isles' }, ts: 1, trips: 4 });
  assert.deepEqual([roads.best.marlow, roads.best.isles.k, roads.cur.id, roads.trips], [{ s: 300, w: 11, k: 1 }, 2, 'isles', 4]);
  // Each journey keeps its own place, and a guest's never pushes out one of the account's.
  const trip = (id, when, lv) => ({ id, when, at: {}, f: {}, step: 3, heroes: { kes: { lv } } });
  const trips = join('stillhour', { v: 1, slots: [trip('g', 9, 2), null, null] }, { v: 1, slots: [trip('a', 1, 8), null, trip('c', 2, 4)] });
  assert.deepEqual(trips.slots.map((s) => s?.id), ['a', 'g', 'c']);
  assert.deepEqual(join('stillhour', { v: 1, slots: [trip('g', 9, 2), null, null] }, { v: 1, slots: [trip('a', 1, 8), trip('b', 1, 8), trip('c', 2, 4)] }).slots.map((s) => s.id), ['a', 'b', 'c']);
  // The further rainbow wins whole, with what she is wearing.
  const pony = join('unicorn', { rounds: 0, stripes: ['red', 'blue'], wear: {}, sound: false }, { rounds: 1, stripes: [], wear: { head: 'crown' }, sound: true });
  assert.deepEqual(pony, { rounds: 1, stripes: [], wear: { head: 'crown' }, sound: true, have: ['crown'], friends: [] });
  // Prizes from both sides stay in the dress-up box, also those from before there was one.
  const prizes = join('unicorn', { rounds: 1, stripes: [], wear: { eyes: 'cool' }, have: ['cool'], friends: ['frog'] }, { rounds: 2, stripes: [], wear: { back: 'wings' } });
  assert.deepEqual([prizes.have, prizes.friends, prizes.wear], [['wings', 'cool'], ['frog'], { back: 'wings' }]);
  assert.equal(join('wishfall', { done: { 1: { score: 5 } } }, { done: { 1: { score: 9, moons: 3 } } }).done[1].score, 9);
});
