// Wishfall's boards: every one can be built, its stars are all there and clear of what hits back,
// and a clumsy bot can wake the constellations of the newer worlds. Saves and the daily board go
// by position and by date, so neither may shift under someone who has already played.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = ['figures', 'levels', 'sim'].map((f) => readFileSync(new URL(`library/wishfall/js/${f}.js`, import.meta.url), 'utf8')).join('\n').replace(/^if \(typeof module.*$/gm, '');
const art = readFileSync(new URL('library/wishfall/js/art.js', import.meta.url), 'utf8').match(/const HOME = .*/)[0];
const { FIGURES, LEVELS, SKIES, COMPANIONS, HOME, buildBoard, dailyLevel, Sim, rng } = new Function(`${src};${art};return { FIGURES, LEVELS, SKIES, COMPANIONS, HOME, buildBoard, dailyLevel, Sim, rng };`)();

test('five boards to a world, and a companion for each', () => {
  assert.equal(LEVELS.length, SKIES.length * 5);
  assert.equal(new Set(LEVELS.map((l) => l.fig)).size, LEVELS.length);
  SKIES.forEach((s, k) => { assert.ok(COMPANIONS[s.by]); assert.equal(HOME[s.by], k); assert.equal(LEVELS[k * 5 + 4].fig, s.by); });
});

test('the boards people have played stay where they are', () => {
  assert.equal(LEVELS.slice(0, 40).map((l) => l.fig).join(' '), 'boat fish umbrella kettle whale mushroom owl key hare fox kite bell lantern swan moth snail hourglass cat teacup heron cactus beetle vase tortoise jerboa scallop jelly anchor crab octopus watch balloon hat house spider volcano crown feather dragon bat');
});

test('every sleeping star is on the board, in reach, and clear of what hits back', () => {
  for (const L of LEVELS) {
    const F = FIGURES[L.fig], stars = buildBoard(L).filter((p) => p.kind === 1);
    assert.equal(stars.length, F.s.length, L.fig);
    for (const c of F.l) for (const i of c) assert.ok(F.s[i], `${L.fig} line ${i}`);
    for (const p of stars) {
      assert.ok(p.x >= 4 && p.x <= 96 && p.y >= 25 && p.y <= 132, `${L.fig} star ${p.star} is off the board`);
      for (const [x, y, r] of L.drums || []) assert.ok(Math.hypot(p.x - x, p.y - y) >= r + 5.6, `${L.fig} star ${p.star} is jammed against a drum`);
    }
  }
});

test('a flower that is shut lets a star fall past, and opens again', () => {
  const L = LEVELS[41], s = new Sim(L, 'whale', 1), p = s.pegs.find((q) => q.blink); let shut = 0, n = 0;
  for (let t = 0; t < 30; t += 0.05) { s.time = t; n++; if (s.open(p) < 0.5) shut++; }
  assert.ok(shut / n > 0.2 && shut / n < 0.6);
});

test('the daily board never changes once its day has come', () => {
  const day = (...d) => { const l = dailyLevel(new Date(...d)); return [l.fig, l.sky, l.by].join(' '); };
  for (let d = 1; d < 3; d++) assert.ok(dailyLevel(new Date(2027, 0, d)).sky < 8);
  const later = new Set(); for (let d = 3; d < 90; d++) { later.add(dailyLevel(new Date(2027, 0, d)).sky); buildBoard(dailyLevel(new Date(2027, 0, d))); }
  assert.equal(later.size, 12);
  assert.equal(day(2027, 0, 1), 'beetle 2 spider'); assert.equal(day(2027, 0, 20), 'bear 2 octopus');
});

// tries a few angles on a copy of the board, takes the best, and then does not quite hit it
function play(L, seed) {
  const copy = (s, r) => Object.assign(Object.create(Sim.prototype), s, { R: rng(r), ev: [], balls: [], falls: [], pegs: s.pegs.map((p) => ({ ...p, orbit: p.orbit && { ...p.orbit }, slide: p.slide && { ...p.slide } })), arms: s.arms.map((a) => ({ ...a })), drums: s.drums.map((a) => ({ ...a })) });
  const shoot = (s, a) => { s.fire(a); let n = 0; while (s.shot) { assert.ok(n++ < 120 * 60, `${L.fig}: a shot never ended`); if (s.held) s.toss(0); s.step(1 / 120); s.ev.length = 0; } s.clear(); s.wander(); };
  const s = new Sim(L, SKIES[L.sky].by, seed), R = rng(seed + 9);
  while (s.wishes > 0 && s.left > 0) {
    let best = null;
    for (let j = 0; j < 4; j++) { const a = -1.35 + 2.7 * R(), c = copy(s, seed + j); shoot(c, a); const v = (s.left - c.left) * 10 + (c.wishes - s.wishes) * 6; if (!best || v > best.v) best = { v, a }; }
    shoot(s, best.a + (R() + R() - 1) * 0.04);
  }
  return s.left === 0;
}

for (const L of LEVELS.slice(40)) test(`${L.name} can be woken`, () => {
  let won = false; for (let k = 0; k < 10 && !won; k++) won = play(L, k * 13 + 1);
  assert.ok(won);
});
