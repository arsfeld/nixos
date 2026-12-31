// Huefall's bonus rounds come every few levels, hold three layers a bottle, can always be solved and are easy.
// Ordinary levels must stay the boards they were: a saved game holds only its own pours, and the level comes from here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
(0, eval)(readFileSync(new URL('library/huefall/js/core.js', import.meta.url), 'utf8'));
const HF = globalThis.HF;

test('bonus rounds', () => {
  const after = Array.from({ length: 200 }, (_, i) => i + 1).filter(HF.bonusAfter);
  assert.deepEqual(after.slice(0, 6), [3, 7, 10, 13, 17, 20]);
  for (const n of after) {
    const L = HF.makeBonus(n), full = L.board.filter(Boolean);
    assert.equal(L.size, 3); assert.equal(full.length, L.colours);
    assert.ok(full.every((b) => b.length === 3 && !HF.isDone(b, 3)));
    let b = L.board; for (const [f, t] of HF.solve(b, 30000, 2.2, 3).moves) { assert.ok(HF.pourCount(b[f], b[t], 3) > 0); b = HF.applyMove(b, f, t, 3); }
    assert.ok(HF.isWon(b, 3), `bonus ${n}`);
    assert.ok(L.trap <= 0.1, `bonus ${n} traps ${L.trap}`);
  }
});
test('ordinary levels have not moved', () => {
  const all = Array.from({ length: 60 }, (_, i) => HF.makeLevel(i + 1).board.join()).join('|') + HF.makeDaily('2026-12-31').board.join();
  assert.equal(createHash('sha256').update(all).digest('hex').slice(0, 16), '54ef9cf4d9259f8a');
});
