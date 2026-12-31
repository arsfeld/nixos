// Every Tilewright puzzle has one answer that can be reasoned out a line at a time, and the hints
// alone, each with a true reason, get from an empty board to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
for (const f of ['logic', 'pictures']) (0, eval)(readFileSync(new URL(`library/tilewright/js/${f}.js`, import.meta.url), 'utf8'));
const { puzzle, solve, hint, pattern, squeeze, ticks } = Logic;

function byHints(p, name) {
  const st = new Uint8Array(p.w * p.h); let n = 0;
  while (p.sol.some((v, c) => (st[c] === 1) !== !!v)) {
    const h = hint(p, st); assert.ok(h && h.cells.length, `${name}: stuck after ${n} hints`);
    h.cells.forEach((c, i) => { assert.equal(h.vals[i], p.sol[c] ? 1 : 2, `${name}: wrong hint (${h.why})`); st[c] = h.vals[i]; });
    if (h.why === 'slide') for (const c of h.cells) { const i = h.line.cells.indexOf(c); assert.ok(h.line.clue.some((v, k) => i >= h.hi[k] && i < h.lo[k] + v), `${name}: a square the slide does not cover`); }
    assert.ok(++n < 400);
  }
}

test('the pictures', () => {
  assert.deepEqual(WALLS.map((w) => w.pics.length), Array(10).fill(10));
  assert.equal(new Set(WALLS.flatMap((w) => w.pics.map((p) => p.name))).size, 100);
  assert.match(readFileSync(new URL('web/games.js', import.meta.url), 'utf8'), /of 100 pictures`, count\(s\.done\) \/ 100/);
  for (const p of WALLS.flatMap((w) => w.pics)) {
    assert.ok(p.rows.every((r) => r.length === p.w), `${p.name}: uneven rows`); assert.ok(p.ink.every(Boolean), `${p.name}: unknown colour`);
    const q = puzzle(p.w, p.h, p.sol), s = solve(q); assert.equal(s.left, 0, `${p.name}: needs guessing`); byHints(q, p.name);
  }
});
test('patterns, the same for everyone on a day', () => {
  for (const n of [8, 10, 12, 15]) for (let i = 0; i < 40; i++) { const p = pattern('day' + (20270101 + i), n); assert.equal(solve(p).left, 0); byHints(p, `pattern ${i}`); }
  assert.deepEqual(pattern('day20270101', 10).sol, pattern('day20270101', 10).sol);
});
test('reading one line', () => {
  assert.deepEqual(squeeze([0, 0, 0, 0, 0], [3]), [0, 0, 1, 0, 0]); assert.deepEqual(squeeze([0, 0, 0, 0, 0], []), [2, 2, 2, 2, 2]);
  assert.equal(squeeze([1, 1, 0], [1]), null); assert.deepEqual(squeeze([1, 0, 0, 0, 0], [2, 1]), [1, 1, 2, 0, 0]);
  assert.deepEqual(ticks([1, 1, 2, 0, 0], [2, 1]), [true, false]); assert.deepEqual(ticks([1, 0, 0, 0, 1], [2, 1]), [false, false]);
});
