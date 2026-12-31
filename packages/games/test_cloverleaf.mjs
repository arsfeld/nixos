// Cloverleaf's rules, played without a page: every city can be played, cars never get stuck for
// good, the first lesson fits both ways up, and a city comes back from its save as it was.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CITIES, dailyCity } from './library/cloverleaf/js/cities.js';
import { Sim, WEEK } from './library/cloverleaf/js/sim.js';
import { Bot } from './library/cloverleaf/js/bot.js';
import { DEMO } from './library/cloverleaf/js/demo.js';

const play = (sim, weeks) => {
  const bot = new Bot(sim); let towed = 0;
  while (!sim.over && sim.t < WEEK * weeks) { sim.tick(); bot.tick(); for (const e of sim.events) if (e.type === 'towed') towed++; sim.events.length = 0; }
  return towed;
};

for (const city of CITIES) test(`${city.name} can be played, and its first star reached`, () => {
  let best = 0;
  for (const seed of [1, 2]) {
    const sim = new Sim(city, { seed, upright: seed === 2 }), towed = play(sim, 12);
    assert.equal(towed, 0, 'a car was stuck until it had to be taken off the road');
    assert.ok(sim.t > WEEK * 5, `over after ${(sim.t / WEEK).toFixed(1)} weeks`);
    best = Math.max(best, sim.score);
  }
  assert.ok(best >= city.goals[0], `${best} trips, the first star takes ${city.goals[0]}`);
});

test('a daily city is the same for everyone and can be played', () => {
  assert.deepEqual(dailyCity(20270101).goals, dailyCity(20270101).goals);
  for (const day of [20270101, 20270102, 20270103, 20270104]) {
    const a = new Sim(dailyCity(day), { seed: day }), b = new Sim(dailyCity(day), { seed: day });
    play(a, 3); play(b, 3); assert.ok(a.score > 10, `${day}: ${a.score}`); assert.equal(a.score, b.score);
  }
});

test('the first lesson sets out two colours, either way up', () => {
  for (const upright of [false, true]) {
    const sim = new Sim(CITIES[0], { seed: 5, upright, lesson: true }); play(sim, .9);
    assert.deepEqual([...new Set(sim.shops.map((s) => s.color))], [0, 1]); assert.ok(sim.score > 3);
  }
});

test('a city comes back from its save as it was', () => {
  const sim = new Sim(CITIES[3], { seed: 3 }); play(sim, 6.5);
  const kept = JSON.parse(JSON.stringify(sim.save())), back = Sim.load(CITIES[3], kept);
  assert.deepEqual(JSON.parse(JSON.stringify(back.save())), kept);
  for (const k of ['roads', 'bridge', 'way']) assert.equal(back.left(k), sim.left(k));
  play(back, 7); assert.ok(back.score > sim.score);
});

test('the cities behind the title screen still load', () => {
  for (const d of DEMO) { const sim = Sim.load(CITIES[0], d); sim.relaxed = true; const s = sim.score; play(sim, sim.t / WEEK + 1); assert.ok(sim.score > s + 20); }
});

test('the lesson can hold the calendar while cars drive on', () => {
  const sim = new Sim(CITIES[0], { seed: 5, lesson: true }), bot = new Bot(sim); while (sim.t < 24) { sim.tick(); bot.tick(); }
  const t = sim.t, score = sim.score; sim.held = true; for (let i = 0; i < 3000; i++) sim.tick();
  assert.equal(sim.t, t); assert.ok(sim.score > score); assert.equal(sim.over, null);
});

test('a building has one entrance, and it never moves', () => {
  const sim = new Sim(CITIES[2], { seed: 4 }), was = new Map(), bot = new Bot(sim);
  while (sim.t < WEEK * 5) { sim.tick(); bot.tick(); for (const s of sim.shops) { if (!was.has(s)) was.set(s, [...s.gate]); assert.deepEqual([s.node, s.door], was.get(s)); } }
  sim.own.roads += 99;
  for (const s of sim.shops) {
    const [t, u] = s.gate, used = sim.usedRoads(); assert.ok(sim.link(t, u)); assert.ok(!sim.at.has(u) && !sim.kind[u]);
    for (const a of s.tiles) for (let d = 0; d < 8; d++) { const b = sim.step(a, d); if (b < 0 || s.tiles.includes(b) || (a === t && b === u)) continue; assert.notEqual(sim.lay(b, a), ''); assert.notEqual(sim.lay(a, b), ''); }
    assert.equal(sim.erase(t), ''); assert.equal(sim.usedRoads(), used); sim.erase(u); assert.ok(sim.link(t, u) && !sim.link(t, u).dying);
  }
});

test('a city kept before entrances were fixed keeps the ones it was using', () => {
  const sim = new Sim(CITIES[1], { seed: 6 }); play(sim, 5); const d = JSON.parse(JSON.stringify(sim.save()));
  d.links.push(...d.shops.map((q) => [Math.min(q[14], q[15]), Math.max(q[14], q[15])])); d.shops = d.shops.map((q) => q.slice(0, 14)); d.shops[0][2] = -1;
  const back = Sim.load(CITIES[1], d); back.shops.forEach((s, i) => { assert.ok(s.gate); if (i) assert.deepEqual(s.gate, sim.shops[i].gate); });
  play(back, 6); assert.ok(back.score > sim.score);
});
