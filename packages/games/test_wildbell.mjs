// Wildbell, played without a page: all 150 kith can be befriended, everything the data names
// exists, a band that keeps pace can win every keeper's tone, and journeys join.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import { SPECIES, BY, MOVE, ITEMS, ELEMENTS, newKith } from './library/wildbell/js/data.js';
import { WILD, GREAT, draw } from './library/wildbell/js/wild.js';
import { TRAINERS, KEEPERS } from './library/wildbell/js/cast.js';
import { SONGS } from './library/wildbell/js/songs.js';
import * as B from './library/wildbell/js/battle.js';
import { fresh, TOWNS8 } from './library/wildbell/js/save.js';
runInThisContext(readFileSync(new URL('./web/games.js', import.meta.url), 'utf8'));
const { merge, guest, progress } = GAMES.wildbell;

test('all 150 kith can be befriended', () => {
  assert.equal(SPECIES.length, 150); assert.equal(new Set(SPECIES.map((s) => s.name)).size, 150); SPECIES.forEach((s, i) => assert.equal(s.n, i + 1));
  const have = new Set(['tintle', ...Object.values(WILD).flat().map((w) => w[0]), ...Object.keys(GREAT)]);
  for (const id of [...have]) for (let s = BY[id]; s.grow; s = BY[s.grow.to]) have.add(s.grow.to);
  assert.deepEqual(SPECIES.filter((s) => !have.has(s.id)).map((s) => s.id), []);
});

test('the data hangs together', () => {
  for (const s of SPECIES) {
    for (const e of s.el) assert.ok(ELEMENTS[e], `${s.id}: ${e}`);
    for (const [, m] of s.learn) assert.ok(MOVE[m], `${s.id}: ${m}`);
    if (s.grow) assert.ok(BY[s.grow.to], s.id); assert.ok(s.text && Object.values(s.base).every((v) => v > 0), s.id);
    assert.ok(newKith(s.id, 1).mv.some((m) => MOVE[m].pow > 0 && MOVE[m].cost <= 1), `${s.id} has nothing to open with`);
  }
  for (const [area, l] of Object.entries(WILD)) { for (const [id, lo, hi] of l) assert.ok(BY[id] && lo <= hi, `${area}: ${id}`); assert.ok([3, 9, 13, 18, 22].some((h) => draw(area, h)) || draw(area, 12, true), `${area} is empty`); }
  for (const t of Object.values(TRAINERS)) { assert.ok(t.band.length, t.id); for (const [id, lv] of t.band) assert.ok(BY[id] && lv > 0 && lv <= 70, `${t.id}: ${id}`); }
  for (const k of TOWNS8) assert.ok(TRAINERS[KEEPERS[k].id], k);
  assert.ok(Object.keys(ITEMS).length && Object.keys(SONGS).length);
});

// Both sides play their best move; ours is a full band, picked without
// looking, at the keeper's own level and grown as far as that level allows.
const grown = (id, lv) => { while (BY[id].grow && lv >= BY[id].grow.at) id = BY[id].grow.to; return id; };
const play = (t) => {
  const top = Math.max(...t.band.map((q) => q[1])), us = ['tintle', ...SPECIES.filter((s) => !s.great && s.n > 1).sort(() => Math.random() - .5).slice(0, 5).map((s) => s.id)].map((id) => newKith(grown(id, top), top)), s = B.start(us, t.band.map(([id, lv]) => newKith(id, lv)), { smart: t.smart ?? 1 });
  for (let n = 0; !s.over && n < 400; n++) {
    B.step(s, B.think(s, 0), B.think(s, 1)); if (s.over) break;
    for (const i of [1, 0]) if (B.act(s, i).hp <= 0) { const q = B.next(s, i); if (q >= 0) B.swap(s, i, q); }
  }
  assert.ok(s.over, `${t.id}: the battle never ends`); return s.over === 'won';
};
test('every keeper can be beaten by a band of their own level', () => {
  for (const k of TOWNS8) { const t = TRAINERS[KEEPERS[k].id]; let won = 0; for (let i = 0; i < 100; i++) won += play(t); process.env.SHOW && console.log(t.id, won); assert.ok(won >= 15, `${t.id}: won ${won} of 100`); }
});

test('journeys join: the later copy of each, and a guest’s go only where there is room', () => {
  const j = (id, when, n = 0) => ({ ...fresh('Robin', {}), id, at: 1, when, book: Object.fromEntries(SPECIES.slice(0, n).map((s) => [s.id, [1, 1, 0]])) });
  const a = { v: 1, slots: [j('a', 5), null, null], opts: {}, gone: ['x'] }, b = { v: 1, slots: [j('a', 9, 30), j('b', 2), j('x', 3)], opts: {}, gone: [] };
  const m = merge(a, b); assert.deepEqual(m.slots.map((s) => s?.id ?? null), ['a', 'b', null]); assert.equal(m.slots[0].when, 9);
  assert.deepEqual(progress(m), ['30 of 150 friends', 0.2]); assert.ok(!progress({ slots: [null, null, null] }));
  assert.equal(merge(guest({ slots: [j('g', 99), null, null] }, b), b).slots.filter((s) => s.id === 'g').length, 0);
});
