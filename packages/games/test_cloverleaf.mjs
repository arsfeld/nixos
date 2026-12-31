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
