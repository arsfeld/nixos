// Who you race, how hard they try, and what a result is worth. No page needed, so balance can be
// tried from Node.
import { Race, CARS, TYRES, PRICES, drive, rng } from './sim.js';
import { PLACES } from './tracks.js';
const { floor, max } = Math;

// Three classes. Stars count the same in all of them; the harder two pay better and leave a pennant.
// `top` and `gap` place the fastest rival and those behind; `late` is how late they brake.
export const LEVELS = [
  { name: 'Sunday', about: 'Rivals out for the view.', top: .84, up: .0026, gap: .021, late: 0, lead: .1, trail: .05, duel: .835, medal: [1.35, 1.2, 1.1], rush: 0, pay: 1 },
  { name: 'Club', about: 'Rivals who mean it.', top: .905, up: .0012, gap: .013, late: .5, lead: .05, trail: .03, duel: .92, medal: [1.25, 1.13, 1.06], rush: 1, pay: 1.5 },
  { name: 'Works', about: 'Rivals who are paid to win.', top: .965, up: .0012, gap: .009, late: 1, lead: .02, trail: .03, duel: .98, medal: [1.15, 1.06, 1.015], rush: 3, pay: 2.2 },
];

// name, car, paint, temperament, and what the paddock says
export const DRIVERS = [
  ['Moss', 'pip', 2, { att: .3, def: .2, calm: .9 }, 'Moss never puts a wheel wrong. You will have to be quicker.'],
  ['Beppe', 'dora', 0, { att: .9, def: .3, calm: .3 }, 'Beppe dives into every gap, and cracks if you sit on his bumper.'],
  ['Hanneke', 'mule', 5, { att: .4, def: 1, calm: .7 }, 'Hanneke covers the inside. Go round the outside.'],
  ['Rooster', 'kite', 1, { att: 1, def: .6, calm: .1 }, 'Rooster is fast and easily rattled. Stay close and wait.'],
  ['Aiko', 'wasp', 3, { att: .7, def: .7, calm: .8 }, 'Aiko gives nothing away. Save a boost for the last lap.'],
  ['Lars', 'baron', 6, { att: .1, def: .8, calm: .5 }, 'Lars is hard to pass and slow to pass you.'],
  ['Mei', 'pip', 4, { att: .8, def: .1, calm: .6 }, 'Mei attacks but leaves the door open.'],
  ['Tilda', 'dora', 7, { att: .5, def: .5, calm: .4 }, 'Tilda brakes too late when someone is behind her.'],
];
const BOSS = [['baron', '#ffc234', { att: .3, def: .5, calm: .3 }], ['kite', '#ff8650', { att: .8, def: .4, calm: .4 }], ['wasp', '#2c9c9a', { att: .9, def: .7, calm: .5 }], ['baron', '#e2472f', { att: .4, def: 1, calm: .8 }], ['comet', '#eaf3fb', { att: .6, def: .8, calm: .9 }], ['comet', '#35e0d0', { att: 1, def: 1, calm: .8 }]];

export function rivalsFor(e, level = 1, paints = []) {
  const r = rng(e.id * 53 + 9), n = e.place * 6 + e.n, L = LEVELS[level], tyre = level ? TYRES.medium : null, base = { ...CARS[0], grip: 1 + e.place * .008 * level };
  // rivals share one kind of machine underneath, so that the field stays close; the shell is theirs
  if (e.mode === 'duel') { const [id, tint, who] = BOSS[e.place]; return [{ name: PLACES[e.place].boss, spec: { ...base, id, speed: 49.6 + e.place * .8 }, tint, who, tyre, pace: L.duel + e.place * (level ? .004 : .012) }]; }
  const pool = [...DRIVERS]; for (let i = pool.length - 1; i > 0; i--) { const j = floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, 5).map(([name, id, p, who, say], i) => ({ name, say, who, tyre, spec: { ...base, id, speed: 49 + e.place * .7 }, tint: paints[p]?.[0], pace: L.top + n * L.up - i * L.gap }));
}
// How long a tidy driver takes, which the medals are set from.
const pars = {};
export function parFor(key, T, laps, grip, place) { return (pars[key] ||= (() => { const c = { ...CARS[0], speed: 49 + place * .6, grip: 1 + place * .015 }, R = new Race(T, { mode: 'time', laps, grip, player: { spec: c } }), keys = {}; R.go(); while (R.state === 'go' && R.t < 300) { R.step(drive(T, R.you, null, { grip, keys, nerve: .97 })); R.events.length = 0; } return R.t; })()); }
export const rushGoals = (e, level = 1) => [6, 8, 10].map((n) => n + floor(e.place / 2) + LEVELS[level].rush);

// ---- money: what has been won is kept, and what is left is worked out from the parts bought
export const spent = (parts = {}) => Object.values(parts).reduce((n, f) => n + f.reduce((m, k) => m + PRICES.slice(0, k).reduce((a, b) => a + b, 0), 0), 0);
export const purse = (s) => max(0, (s.won || 0) - spent(s.parts));
export const prize = (e, level, share) => Math.round((e.mode === 'cup' ? 420 : 130) * (1 + (e.place || 0) * .22) * LEVELS[level].pay * share / 5) * 5;
