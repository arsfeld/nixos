// Drives the player's car, so races can be tried without anyone playing. `skill` from 0 to 1: how
// early it sees what is coming, and whether it bothers with tokens and slipstreams.
import { bendAt, HALF, LANES } from './track.js';
import { PUSH } from './sim.js';
const { abs, max, min, sign } = Math;
export function bot(race, skill = 1, tokens = false) {
  const c = race.you, T = race.T, look = .35 + skill * .5; let aim = c.x, t = 0, now = 0, slop = (1 - skill) * 3.2, steer = 0, brake = false, boost = false;
  return (dt) => {
    now += dt; if ((t -= dt) <= 0) {
      t = .05 + (1 - skill) * .3;
      const cost = (x) => { let k = abs(x - c.x) * .25 + abs(x) * .1; for (const o of race.cars) { const d = o.s - c.s, close = c.v - o.v; if (o === c || d < -5 || d > 150) continue; const hit = abs(o.x - x); if (hit < 2.5 && (d < 7 || close > 0 && d / close < 1.4 + skill)) k += 24 - d * .12; else if (skill > .6 && hit < 1.2 && d > 8 && d < 48 && close < 6) k -= 2; }
        if (tokens) for (const q of race.tokens) if (q.on) { const d = T.loop ? ((q.s - c.s) % T.L + T.L) % T.L : q.s - c.s; if (d < 170 && d > 2) k += max(0, abs(q.x - x) - .8) * (d < 60 ? 5 : d < 110 ? 2 : .5); } return k; };
      let best = 1e9; for (let x = -7.6; x <= 7.7; x += .95) { const k = cost(x); if (k < best) { best = k; aim = x; } }
      aim = max(-8, min(8, aim + Math.sin(now * .9) * slop * Math.sin(now * .37 + 1)));
      const b = bendAt(T, c.s + c.v * .12), ff = b * c.v * c.v * PUSH / c.grip; steer = max(-1, min(1, ff + (aim - c.x) * look)); if (abs(steer) < .12) steer = 0; else if (skill < .9) steer = abs(steer) < .35 ? sign(steer) * .35 : sign(steer) * min(1, abs(steer) * 1.1);
      const ahead = max(...[0, .4, .8].map((k) => abs(bendAt(T, c.s + c.v * k)))); const need = ahead * c.v * c.v * PUSH / c.grip; brake = need > 1.08 || abs(c.x) > HALF - .6 && need > .9;
      boost = c.charge >= 1 && need < .55 && c.boost <= 0 && !race.cars.some((o) => o.s - c.s > 0 && o.s - c.s < 70 && abs(o.x - c.x) < 2.4);
    }
    return { steer, brake, boost };
  };
}
export function run(race, skill, tokens) { const b = bot(race, skill, tokens), dt = 1 / 60; for (let i = 0; i < 60 * 400 && !race.over; i++) race.step(dt, b(dt)); return race; }
