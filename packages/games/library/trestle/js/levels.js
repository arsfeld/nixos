// The crossings. Each is described by the shape of its gap: how wide, how deep, how much higher the
// far side is, where rock will hold a bolt (anchors), and what has to get across.
//
// goals: the second and third stars, in dollars; idea: a design that works, shown as a hint. Both
// are worked out by tools/trestle-solve.mjs, which finds a cheap bridge for each level by trial.
import { PLANS } from './plans.js';
import { height } from './sim.js';

export const REGIONS = [
  { id: 'larch', name: 'Larch Valley', word: 'Timber and triangles' },
  { id: 'red', name: 'Redwall Canyon', word: 'Steel for heavy loads' },
  { id: 'fjord', name: 'Skarn Fjord', word: 'Keep the channel clear' },
  { id: 'cloud', name: 'Cloud Forest', word: 'Hang it from cables' },
  { id: 'frost', name: 'Frostline', word: 'The night train' },
  { id: 'strait', name: 'Sunset Strait', word: 'The long crossings' },
];

// w, rise: the far edge; deep: water below the near bank; hold: how far down each cliff there is
// firm rock, [left, right]; piers: [x, top, half width]; towers: [x, top] beside the road; boats:
// [x, width, height above water]; lean: how far the cliffs' feet reach into the gap.
function level(region, name, o) {
  const { w, rise = 0, deep = 7, hold = [0, 0], piers = [], towers = [], boats = [], lean = 1.2, mats = 'dt', rides = ['pickup'], gap = 5 } = o, water = -deep, bed = water - 1.6;
  const end = (y, h) => Math.max(y - h - .5, water + .6), line = [[-90, 0], [0, 0], [0, end(0, hold[0])], [lean, water - .4], [lean + .5, bed]];
  for (const [x, y, r] of piers) line.push([x - r - .55, bed], [x - r, y], [x + r, y], [x + r + .55, bed]);
  line.push([w - lean - .5, bed], [w - lean, water - .4], [w, end(rise, hold[1])], [w, rise], [w + 90, rise]);
  const anchors = [[0, 0], [w, rise]]; for (let k = 1; k <= hold[0]; k++) anchors.push([0, -k]); for (let k = 1; k <= hold[1]; k++) anchors.push([w, rise - k]);
  for (const [x, y, r] of piers) for (let k = -Math.floor(r); k <= r; k++) anchors.push([x + k, y]);
  for (const [x, top] of towers) for (let y = height(line, x) + 3; y <= top; y++) anchors.push([x, y]);
  const top = Math.max(rise, 0, ...towers.map((t) => t[1])) + (towers.length ? 2 : 6);
  return { region, name, w, rise, deep, water, bed, line, anchors, from: [0, 0], to: [w, rise], mats: mats.split(''), rides, gap, piers, towers, boats: boats.map(([x, bw, h]) => ({ x, w: bw, h: water + h })), top, x0: 0, x1: w, hold, spec: o };
}
export { level as makeLevel };

// Hints drawn by hand. First Thread's truss falls without its two cables.
const SHOWN = { 18: '0,0,2,0,d;2,0,4,0,d;4,0,6,0,d;6,0,8,0,d;8,0,10,0,d;0,0,1,-1,t;1,-1,2,0,t;1,-1,3,-1,t;2,0,3,-1,t;3,-1,4,0,t;3,-1,5,-1,t;4,0,5,-1,t;5,-1,6,0,t;5,-1,7,-1,t;6,0,7,-1,t;7,-1,8,0,t;7,-1,9,-1,t;8,0,9,-1,t;9,-1,10,0,t;0,6,4,0,c;0,6,6,0,c' };
export const LEVELS = [
  level('larch', 'Miller\'s Creek', { w: 4, deep: 5, hold: [2, 2] }),
  level('larch', 'Otter Run', { w: 6, deep: 6, hold: [3, 3] }),
  level('larch', 'Bare Rock', { w: 8, deep: 6, rides: ['pickup', 'pickup'] }),
  level('larch', 'Stepping Stone', { w: 10, deep: 6, piers: [[5, -3, .7]], rides: ['pickup', 'van'] }),
  level('larch', 'Uphill Post', { w: 10, rise: 3, deep: 6, hold: [2, 4], rides: ['van'] }),
  level('larch', 'School Run', { w: 12, deep: 8, hold: [3, 3], rides: ['bus', 'pickup'] }),

  level('red', 'Copper Gulch', { w: 10, deep: 11, mats: 'dts', rides: ['lorry'] }),
  level('red', 'The Chimney', { w: 14, deep: 12, piers: [[7, -5, .7]], mats: 'dts', rides: ['lorry', 'pickup'] }),
  level('red', 'Dry Fork', { w: 12, rise: -3, deep: 12, hold: [4, 0], mats: 'dts', rides: ['lorry', 'van'] }),
  level('red', 'Twin Needles', { w: 18, deep: 13, piers: [[6, -4, .6], [12, -6, .6]], mats: 'dts', rides: ['tanker'] }),
  level('red', 'Fuel Stop', { w: 14, deep: 13, hold: [4, 4], mats: 'dts', rides: ['tanker', 'pickup'] }),
  level('red', 'Redwall', { w: 18, rise: 2, deep: 14, hold: [2, 6], mats: 'dts', rides: ['lorry', 'tanker'], gap: 3 }),

  level('fjord', 'Ferry Lane', { w: 12, deep: 7, hold: [3, 3], boats: [[6, 5, 6]], mats: 'dts', rides: ['van', 'bus'] }),
  level('fjord', 'Skerry', { w: 16, deep: 7, piers: [[5, -5, 1.2]], boats: [[11, 5, 6]], mats: 'dts', rides: ['lorry'] }),
  level('fjord', 'Tall Ship', { w: 16, deep: 8, hold: [2, 2], boats: [[8, 4, 10]], mats: 'dts', rides: ['pickup'] }),
  level('fjord', 'Two Channels', { w: 20, deep: 8, piers: [[10, -5, 1.2]], hold: [3, 3], boats: [[5, 4, 6], [15, 4, 6]], mats: 'dts', rides: ['bus', 'lorry'] }),
  level('fjord', 'Fish Market', { w: 16, rise: -2, deep: 8, hold: [4, 1], boats: [[9, 6, 5]], mats: 'dts', rides: ['lorry', 'lorry'] }),
  level('fjord', 'Skarn Head', { w: 20, rise: 2, deep: 9, piers: [[6, -5, 1.2]], hold: [2, 5], boats: [[13, 6, 8]], mats: 'dts', rides: ['lorry', 'van'] }),

  level('cloud', 'First Thread', { w: 10, deep: 12, towers: [[0, 6]], mats: 'dtc', rides: ['pickup', 'van'] }),
  level('cloud', 'Two Towers', { w: 16, deep: 13, towers: [[0, 6], [16, 6]], mats: 'dtc', rides: ['van', 'van'] }),
  level('cloud', 'Overhang', { w: 14, rise: 3, deep: 13, towers: [[14, 10]], mats: 'dtc', rides: ['bus'] }),
  level('cloud', 'Tea Lorry', { w: 18, deep: 13, towers: [[0, 7], [18, 7]], mats: 'dtsc', rides: ['lorry', 'pickup'] }),
  level('cloud', 'The Lone Mast', { w: 20, deep: 13, piers: [[10, 0, .7]], towers: [[10, 8]], mats: 'dtc', rides: ['bus', 'van'] }),
  level('cloud', 'Above the Mist', { w: 22, deep: 15, hold: [3, 3], towers: [[0, 9], [22, 9]], mats: 'dtsc', rides: ['bus', 'lorry'] }),

  level('frost', 'Halt No. 9', { w: 10, deep: 9, hold: [4, 4], mats: 'dts', rides: ['train'] }),
  level('frost', 'Ice Road', { w: 14, deep: 9, piers: [[4, -5, .7], [10, -5, .7]], mats: 'dts', rides: ['train'] }),
  level('frost', 'Snowplough', { w: 14, rise: 2, deep: 9, hold: [3, 5], mats: 'dtsc', rides: ['lorry', 'train'] }),
  level('frost', 'Signal Box', { w: 18, deep: 10, towers: [[0, 7]], hold: [0, 4], mats: 'dtsc', rides: ['train'] }),
  level('frost', 'Icebreaker', { w: 18, deep: 9, hold: [3, 3], boats: [[9, 8, 8]], mats: 'dtsc', rides: ['train'] }),
  level('frost', 'Midnight Express', { w: 24, deep: 12, piers: [[8, -7, .7], [16, -7, .7]], hold: [5, 5], mats: 'dtsc', rides: ['train', 'train'], gap: 6 }),

  level('strait', 'Lighthouse', { w: 20, deep: 9, hold: [4, 4], towers: [[0, 7]], boats: [[10, 6, 7]], mats: 'dtsc', rides: ['lorry', 'bus', 'pickup'] }),
  level('strait', 'Gull Rock', { w: 22, deep: 10, piers: [[7, -5, 1.2]], boats: [[15, 6, 9]], hold: [3, 4], mats: 'dtsc', rides: ['tanker', 'bus'] }),
  level('strait', 'Regatta', { w: 24, rise: 2, deep: 10, piers: [[12, -6, 1.2]], boats: [[6, 5, 8], [18, 5, 10]], hold: [4, 4], mats: 'dtsc', rides: ['bus', 'lorry', 'van'] }),
  level('strait', 'Boat Train', { w: 20, deep: 10, hold: [2, 2], towers: [[0, 8], [20, 8]], boats: [[10, 9, 9]], mats: 'dtsc', rides: ['train'] }),
  level('strait', 'Rush Hour', { w: 26, deep: 11, piers: [[13, 0, .7]], towers: [[13, 9]], boats: [[6, 5, 9], [20, 5, 9]], mats: 'dtsc', rides: ['lorry', 'bus', 'tanker'], gap: 3 }),
  level('strait', 'Sunset Strait', { w: 26, deep: 13, piers: [[6, 0, .7], [20, 0, .7]], towers: [[6, 10], [20, 10]], hold: [2, 2], boats: [[13, 9, 11]], mats: 'dtsc', rides: ['lorry', 'train'] }),
].map((l, i) => finish(l, i, i in SHOWN ? { ...PLANS.main[i], idea: SHOWN[i] } : PLANS.main[i]));
export const DAILY = PLANS.daily.map((p, i) => finish(level(p.region, p.name, p.spec), 'd' + i, p));

function finish(l, id, p) { l.id = id; l.goals = p?.goals || [9e9, 9e9]; l.idea = p?.idea ? unpack(p.idea) : null; l.best = p?.best ? unpack(p.best) : null; return l; }

// A design as text: "0,0,2,0,d;…"
export function pack(d) { return d.map((p) => p.join(',')).join(';'); }
export function unpack(s) { return s ? s.split(';').map((p) => { const q = p.split(','); return [+q[0], +q[1], +q[2], +q[3], q[4]]; }) : []; }
