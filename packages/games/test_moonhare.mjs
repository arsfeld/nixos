// Moonhare, played without a page: a simple bot can ring every bell, so every level can be
// finished; the swift bells can be won; the songs keep time; and saves join.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
globalThis.Pace = { weak: false };
const { LEVELS, WORLDS, make } = await import('./library/moonhare/js/levels.js');
const { play } = await import('./library/moonhare/js/bot.js');
const { score } = await import('./library/moonhare/js/audio.js');
const { SONGS } = await import('./library/moonhare/js/songs.js');
const S = await import('./library/moonhare/js/save.js');
runInThisContext(readFileSync(new URL('./web/games.js', import.meta.url), 'utf8'));
const { merge, progress } = GAMES.moonhare;

test('every level can be won, and its swift bell too', () => {
  assert.equal(LEVELS.length, 30);
  for (const l of LEVELS) {
    let r; for (let i = 0; i < 4 && !(r?.ok && r.time <= l.par && !(l.trial?.kind === 'rush' && r.time > l.trial.limit)); i++) r = play(l.id, { limit: 200 });
    assert.ok(r.ok, `${l.id} ${l.name}: stuck at ${r.at} of ${r.of}, next ${r.next}`); assert.ok(r.time <= l.par, `${l.id}: ${r.time} over ${l.par}`);
    if (l.trial?.need) assert.ok(r.berries >= l.trial.need, `${l.id}: ${r.berries} berries`);
  }
});

test('every level has its second bell', () => { for (const l of LEVELS) if (!l.special) assert.ok(make(l.id).things.some((t) => t.kind === 'bell' && t.hidden), l.id); });

test('worlds open before the bells to open them run out', () => {
  const s = S.fresh(); for (const w of WORLDS) { assert.ok(S.openWorlds(s).includes(w.id), `${w.id} stays shut with ${S.bells(s)} bells`); for (const l of w.levels) { assert.ok(S.openLevel(s, l), l.id); S.record(s, l, { second: false, time: l.par - 1, berries: 10 }); } }
});

test('songs keep time', () => {
  for (const [k, s] of Object.entries(SONGS)) { const P = score(s); for (const p in P) { const beats = s[p].ch.split(' ').length * (s.beats || 4); for (const t of s[p].t) if (t.n) assert.equal(t.n.split(/[\s|]+/).filter(Boolean).length, beats * (t.s || 1), `${k} ${p} ${t.i}`); } }
});

test('saves join without losing a bell', () => {
  const a = { v: 1, at: 5, lv: { m1: { b: 3, t: 70, n: 40 }, m2: { b: 1, t: 50, n: 9 } }, seen: { intro: 1 }, scarf: 1, opts: { music: 0 } }, b = { v: 1, at: 9, lv: { m1: { b: 5, t: 60, n: 30 }, m3: { b: 1, n: 2 } }, seen: { end: 1 }, scarf: 0, opts: { music: 3 } }, m = merge(a, b);
  assert.deepEqual(m.lv, { m1: { b: 7, t: 60, n: 40 }, m2: { b: 1, t: 50, n: 9 }, m3: { b: 1, n: 2 } }); assert.deepEqual(m.seen, { intro: 1, end: 1 }); assert.equal(m.scarf, 1); assert.equal(m.opts.music, 0);
  assert.deepEqual(merge(m, b).lv, m.lv); assert.equal(progress(S.fresh()), undefined); assert.equal(progress(m)[0], '5 of 90 bells, and the Belfry rings');
});
