// From an event in data.js to a race ready to run.
import { PLACES, CARS } from './data.js';
import { road, SEG, rng } from './track.js';
import { Race } from './sim.js';

// What a place expects you to be driving by then.
export const par = (p) => CARS[Math.min(p, 8)].top * (p === 2 ? .99 : 1);
export function make(p, e, car = CARS[0], hard = 0) {
  const P = PLACES[p], ev = P.events[e], T = road({ seed: ev.seed, len: ev.len, curvy: P.curvy + e * .05, hilly: P.hilly, loop: ev.kind !== 'sun', tokens: ev.kind === 'duel' ? 20 : 30 });
  T.zones = [{ from: 0, place: p }]; return { T, race: new Race(T, { kind: ev.kind, place: p, car, par: par(p), hard }), ev };
}
// The endless road: every place in turn, each a stretch of its own, with a gate at every border and one half way.
export const STRETCH = 1000;
export function long(seed, car = CARS[0], rounds = 4) {
  const n = PLACES.length * rounds, N = STRETCH * n, T = { N, L: N * SEG, bend: new Float32Array(N), y: new Float32Array(N + 1), loop: false, seed, tokens: [], zones: [] }; let h = 0; const first = Math.floor(rng(seed)() * 8);
  for (let i = 0; i < n; i++) { const p = (first + i) % 8, P = PLACES[p], a = road({ seed: seed * 17 + i, len: STRETCH, curvy: P.curvy + Math.floor(i / 8) * .15, hilly: P.hilly, loop: false, tokens: 20 }), o = i * STRETCH; T.bend.set(a.bend, o); const tail = a.y[STRETCH]; for (let j = 0; j <= STRETCH; j++) T.y[o + j] = h + a.y[j]; h += tail; for (const k of a.tokens) T.tokens.push({ s: k.s + o * SEG, x: k.x }); T.zones.push({ from: o, place: p }); }
  const gates = Array.from({ length: n * 2 - 1 }, (_, i) => (i + 1) * STRETCH * SEG / 2);
  return { T, race: new Race(T, { kind: 'sun', place: 2, car, par: 52 + car.top * .65, endless: true, gates }), ev: { kind: 'sun', name: 'The long road', light: ['day', 'dusk'] } };
}
