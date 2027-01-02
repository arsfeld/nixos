// Westbound, driven without a page: every race can be won in the car its place expects, by a good
// driver and not by a careless one alone; every sun can be taken; the tunes keep time; saves join.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
const L = './library/westbound/js/';
const { PLACES, CARS, NEED } = await import(L + 'data.js');
const { LOOKS } = await import(L + 'places.js');
const { PROPS } = await import(L + 'props.js');
const { Mesh } = await import(L + 'mesh.js');
const { make, long } = await import(L + 'events.js');
const { run } = await import(L + 'bot.js');
const { score } = await import(L + 'audio.js');
const { SONGS } = await import(L + 'songs.js');
const S = await import(L + 'save.js');
runInThisContext(readFileSync(new URL('./web/games.js', import.meta.url), 'utf8'));

const all = PLACES.flatMap((P, p) => P.events.map((v, e) => [p, e, `${P.name}: ${v.name}`]));
test('every race can be won, and medalled by a middling driver', () => {
  assert.equal(all.length, 40);
  for (const [p, e, name] of all) {
    const won = [1, .97, .94, .9].some((k) => [false, true].some((t) => run(make(p, e, CARS[p]).race, k, t).medal() === 3)); assert.ok(won, `${name}: no gold`);
    assert.ok([.6, .7, .5].some((k) => run(make(p, e, CARS[p]).race, k).medal() > 0), `${name}: no medal`);
  }
});
test('every sun can be taken', () => { for (const [p, e, name] of all) { const r = make(p, e, CARS[p]).race; let best = 0; for (const k of [1, .95, .9]) { const q = make(p, e, CARS[p]).race; run(q, k, true); best = Math.max(best, q.got / q.tokens.length); } assert.ok(best > .85, `${name}: ${best}`); for (const t of r.tokens) assert.ok(Math.abs(t.x) < 7.5 && t.s < r.total); } });
test('a lap ends as high as it began', () => { for (const [p, e, name] of all) { const { T } = make(p, e); if (T.loop) assert.ok(Math.abs(T.y[T.N] - T.y[0]) < .01, name); } });
test('the long road is long, and the sun does set on it', () => { const { race } = long(20455, CARS[0]); run(race, .5); assert.ok(race.lost && race.you.s > 6000, `${race.you.s}`); const best = long(20455, CARS[8]).race; run(best, 1, true); assert.ok(best.lost, `${best.you.s}`); });
test('places have all they draw', () => { for (const P of PLACES) { const k = LOOKS[P.id]; for (const [n] of [...k.near, ...k.far2, ...k.wet, [k.over]]) assert.ok(PROPS[n], n); for (const v of P.events) for (const l of v.light) assert.ok(k.lights[l], `${P.id} ${l}`); assert.ok(SONGS[P.id]); } for (const n in PROPS) { const m = new Mesh(3); PROPS[n](m, m.r); assert.ok(m.count && m.p.every(Number.isFinite), n); } });
test('tunes keep time', () => { for (const n in SONGS) { for (const part of [SONGS[n].A, SONGS[n].B]) { assert.equal(part.c.split(' ').length, 8, n); for (const b of part.m.split(' ')) assert.match(b, /^[1-7a-gA-G.-]{16}$/, n); } assert.equal(score(SONGS[n]).steps, 256, n); } });
test('places open before the points to open them run out', () => { const s = S.fresh(); PLACES.forEach((_, p) => { assert.ok(S.open(s, p), `${p} needs ${NEED[p]}, has ${S.points(s)}`); for (let e = 0; e < 5; e++) S.record(s, p, e, { m: 2, n: 3, t: 90 }); }); assert.ok(!S.owns(s, 1)); S.record(s, 0, 4, { m: 3, n: 3, t: 80 }); assert.ok(S.owns(s, 1)); });
test('saves join', () => { const { merge, progress } = GAMES.westbound, a = { ...S.fresh(), car: 'gumbo', long: 4, done: { '0.0': { m: 1, n: 30, all: 1, t: 90 } } }, b = { ...S.fresh(), long: 9, done: { '0.0': { m: 3, n: 4, t: 80 }, '1.4': { m: 3, n: 1, t: 70 } } }, j = merge(a, b); assert.deepEqual(j.done['0.0'], { m: 3, n: 30, all: 1, t: 80 }); assert.deepEqual([j.car, j.long, j.done['1.4'].m, progress(j)[0]], ['gumbo', 9, 3, '2 of 40 races']); assert.equal(progress(S.fresh()), 0); });
