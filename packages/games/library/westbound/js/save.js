// What a player has done, and what that opens. Kept under one key, which web/sync.js mirrors.
import { PLACES, NEED, POINTS, CARS } from './data.js';
const KEY = 'westbound.v1';
export const fresh = () => ({ done: {}, car: 'pocket', paint: {}, long: 0, seen: {}, opts: { music: 60, sound: 80, hard: false, calm: false }, at: [0, 0] });
export function load() { const f = fresh(); try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) return { ...f, ...s, opts: { ...f.opts, ...s.opts } }; } catch {} return f; }
export const keep = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
// done['place.event'] = { m: medal 1-3, n: suns, all: 1 once every sun was taken in one go, t: best seconds }
export const got = (s, p, e) => s.done[p + '.' + e] || {};
export const points = (s) => Object.values(s.done).reduce((t, d) => t + POINTS[d.m || 0] + (d.all ? 1 : 0), 0);
export const open = (s, p) => points(s) >= NEED[p];
export const owns = (s, i) => i === 0 || got(s, i - 1, 4).m === 3;
export const carOf = (s) => { const i = CARS.findIndex((c) => c.id === s.car); return i > 0 && owns(s, i) ? i : 0; };
export function record(s, p, e, r) { const d = got(s, p, e), was = points(s); if (r.m) s.done[p + '.' + e] = { m: Math.max(d.m || 0, r.m), n: Math.max(d.n || 0, r.n), ...((d.all || r.all) && { all: 1 }), t: +Math.min(d.t || 1e9, r.t).toFixed(2) }; return points(s) - was; }
// The next thing worth doing: what follows, else the first not yet won, else the first without gold.
export function next(s, p, e) { const list = PLACES.flatMap((P, i) => (open(s, i) ? P.events.map((_, j) => [i, j]) : [])), k = list.findIndex(([a, b]) => a === p && b === e), rest = [...list.slice(k + 1), ...list.slice(0, k + 1)]; return rest.find(([a, b]) => !got(s, a, b).m) || rest.find(([a, b]) => got(s, a, b).m < 3) || rest[0]; }
