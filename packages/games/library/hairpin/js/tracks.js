// The circuits. A circuit is a ring of corners in units of 10 m: [x, z, corner radius, height
// in metres]. The road is straight between corners and an arc round each one; the start line is
// on the edge that runs into the first corner. `pads` are boost pads [edge, across the road
// -1..1, along the edge 0..1] and `jumps` are ramps [edge, along]; edge n runs into corner n.
// `mirror` flips a circuit left to right, so that half the places turn mostly the other way.
export const TRACKS = {
  // Lemon Coast
  c1: { name: 'Lemon Loop', laps: 3, v: [[26, 0, 6, 4], [35, 13, 5, 7], [23, 21, 4, 12], [31, 34, 4, 12], [10, 38, 6, 8], [-8, 30, 5, 5], [1, 16, 3.5, 5], [-14, 6, 5, 4]], pads: [[0, .4, .82], [5, -.4, .5]], jumps: [] },
  c2: { name: 'Harbour Steps', laps: 2, v: [[28, 0, 1.9, 4], [28, 4, 1.9, 5], [9, 7, 3, 8], [6, 16, 3, 12], [16, 21, 3.5, 17], [31, 15, 4, 18], [39, 25, 4, 15], [28, 35, 5, 11], [4, 32, 4, 7], [-13, 25, 5, 4], [-9, 11, 4, 4], [-19, 1, 4, 4]], pads: [[8, 0, .5], [0, -.4, .3]], jumps: [[8, .2]] },
  c3: { name: 'Cliff Road', laps: 2, v: [[24, 0, 5, 5], [32, 14, 3, 10], [20, 19, 2, 15], [31, 25, 2.2, 21], [20, 31, 2.2, 26], [30, 40, 4, 30], [12, 46, 5, 27], [0, 34, 4, 21], [7, 22, 3, 14], [-6, 15, 3, 9], [-20, 20, 4, 6], [-24, 4, 5, 4]], pads: [[6, .3, .5], [0, 0, .75]], jumps: [[7, .5]] },
  // Tulip Flats
  t1: { name: 'Windmill Way', laps: 3, mirror: true, v: [[30, 0, 5, 3], [30, 18, 4, 3], [14, 18, 3, 3], [14, 30, 4, 3], [-6, 30, 4, 3], [-6, 16, 3, 3], [-18, 16, 4, 3], [-18, 0, 4, 3]], pads: [[0, .4, .7], [1, 0, .5], [4, -.4, .5]], jumps: [] },
  t2: { name: 'Canal Sprint', laps: 2, mirror: true, v: [[36, 0, 2, 3], [36, 4.2, 2, 3], [10, 5, 2.5, 3], [10, 14, 2.5, 3], [26, 14, 3, 5], [38, 24, 6, 3], [22, 34, 6, 3], [-12, 28, 5, 3], [-20, 14, 5, 3], [-14, 0, 4, 3]], pads: [[0, .3, .4], [7, 0, .6], [2, -.3, .5]], jumps: [[0, .72], [7, .3]] },
  t3: { name: 'The Bulb Run', laps: 2, mirror: true, v: [[26, 0, 4, 3], [34, 10, 4, 3], [24, 18, 3, 3], [36, 26, 4, 6], [28, 38, 5, 3], [10, 32, 3, 3], [12, 20, 2.6, 3], [2, 14, 2.6, 3], [-8, 22, 3, 3], [-6, 36, 4, 5], [-24, 34, 5, 3], [-22, 10, 6, 3], [-14, 0, 5, 3]], pads: [[11, 0, .5], [0, -.4, .6]], jumps: [[11, .22]] },
  // Red Mesa
  m1: { name: 'Dry Creek', laps: 2, v: [[30, 0, 7, 5], [40, 16, 6, 8], [26, 28, 3, 14], [34, 40, 4, 16], [14, 44, 6, 12], [2, 30, 4, 6], [8, 16, 3, 5], [-12, 14, 5, 5], [-16, 2, 4, 5]], pads: [[0, .4, .7], [5, -.3, .5]], jumps: [[5, .22], [7, .5]] },
  m2: { name: 'Rattlesnake', laps: 2, v: [[22, 0, 4, 5], [22, 12, 2, 7], [35, 13, 2, 10], [35, 17.2, 2, 11], [16, 18.5, 2, 14], [16, 22.7, 2, 15], [36, 24, 2, 19], [36, 28.2, 2, 20], [12, 31, 4, 18], [0, 42, 4, 13], [-14, 34, 5, 8], [-8, 18, 4, 5], [-20, 6, 4, 5]], pads: [[8, 0, .5], [0, .4, .5]], jumps: [[8, .75], [11, .5]] },
  m3: { name: 'Big Arch', laps: 2, v: [[34, 0, 6, 5], [46, 14, 6, 6], [38, 30, 5, 13], [20, 24, 4, 19], [16, 40, 4, 25], [30, 50, 5, 24], [14, 60, 5, 18], [-6, 50, 5, 11], [0, 30, 4, 6], [-14, 20, 4, 5], [-22, 3, 4, 5]], pads: [[0, -.3, .5], [7, .3, .6], [8, 0, .4]], jumps: [[0, .8], [8, .7]] },
  // Maple Pass
  p1: { name: 'Shrine Road', laps: 2, mirror: true, v: [[22, 0, 4, 5], [30, 10, 3, 8], [20, 17, 2.4, 12], [32, 26, 3.5, 17], [22, 37, 4, 19], [8, 28, 3, 15], [-6, 34, 4, 11], [-14, 20, 4, 8], [-4, 12, 2.6, 6], [-18, 2, 4, 5]], pads: [[0, .3, .7], [7, 0, .5]], jumps: [] },
  p2: { name: 'Nine Bends', laps: 2, mirror: true, v: [[20, 0, 3, 4], [24, 8, 2.4, 8], [10, 12.5, 2.1, 13], [26, 18, 2.2, 18], [10, 23.5, 2.2, 23], [27, 29, 2.2, 28], [11, 35, 2.2, 32], [24, 44, 4, 34], [2, 49, 5, 29], [-8, 36, 4, 21], [-1, 22, 3, 14], [-12, 12, 4, 7], [-22, 3, 4, 4]], pads: [[9, .3, .5], [0, 0, .6]], jumps: [[9, .8]] },
  p3: { name: 'Lantern Ridge', laps: 2, mirror: true, v: [[28, 0, 4, 5], [36, 14, 4, 9], [24, 20, 2.4, 14], [34, 30, 3, 20], [20, 38, 3, 26], [28, 50, 4, 30], [8, 54, 4, 30], [4, 40, 3, 26], [-10, 44, 4, 20], [-16, 28, 4, 14], [-2, 22, 3, 10], [-17, 14, 3, 7], [-23, 3, 3, 5]], pads: [[0, .4, .6], [6, 0, .5]], jumps: [[9, .5], [6, .8]] },
  // Frostholm
  f1: { name: 'Frozen Lake', laps: 2, v: [[26, 0, 7, 4], [36, 16, 7, 4], [24, 30, 6, 6], [4, 26, 5, 8], [-8, 38, 5, 8], [-24, 26, 6, 5], [-14, 12, 4, 4], [-20, 1, 4, 4]], pads: [[0, 0, .7], [3, .3, .5]], jumps: [] },
  f2: { name: 'Pine Slalom', laps: 2, v: [[24, 0, 4, 5], [32, 9, 3.2, 8], [22, 17, 3, 12], [34, 24, 3.2, 16], [25, 33, 3, 19], [34, 43, 4, 21], [16, 49, 5, 18], [4, 40, 3.4, 14], [10, 29, 3, 11], [-3, 22, 3, 9], [2, 11, 2.8, 7], [-14, 10, 3, 5], [-20, 1, 3, 5]], pads: [[6, 0, .5], [0, .4, .7]], jumps: [[6, .25]] },
  f3: { name: 'Avalanche', laps: 2, v: [[30, 0, 5, 5], [42, 12, 5, 10], [34, 26, 3.4, 18], [44, 38, 4, 26], [28, 48, 5, 33], [10, 42, 3, 36], [14, 28, 2.6, 30], [2, 20, 2.6, 23], [-10, 30, 3.4, 17], [-24, 22, 4, 10], [-20, 6, 4, 5]], pads: [[4, 0, .5], [0, .3, .5], [9, 0, .6]], jumps: [[0, .75], [9, .3]] },
  // Lantern Bay
  n1: { name: 'Night Market', laps: 2, mirror: true, v: [[24, 0, 3, 4], [24, 11, 2.6, 4], [36, 11, 3, 4], [36, 26, 4, 4], [18, 26, 3, 6], [18, 37, 4, 6], [-6, 37, 4, 4], [-6, 22, 2.6, 4], [6, 18, 2.4, 4], [2, 9, 2.4, 4], [-14, 9, 3, 4], [-18, 0, 3, 4]], pads: [[0, 0, .6], [6, .3, .5]], jumps: [] },
  n2: { name: 'Ferry Terminal', laps: 2, mirror: true, v: [[34, 0, 2, 4], [34, 4.4, 2, 4], [14, 5.5, 2.4, 4], [14, 15, 2.6, 6], [32, 17, 4, 10], [32, 32, 4, 12], [12, 36, 4, 9], [2, 26, 3, 5], [-12, 32, 4, 4], [-22, 20, 4, 4], [-10, 12, 2.6, 4], [-16, 0, 3, 4]], pads: [[0, .3, .4], [5, 0, .5]], jumps: [[0, .75], [6, .5]] },
  n3: { name: 'Neon Heights', laps: 2, mirror: true, v: [[32, 0, 4, 4], [40, 12, 3.4, 12], [-14, 30, 4, 19], [-20, 44, 4, 17], [-2, 54, 5, 13], [8, 44, 3, 10], [26, 52, 4, 8], [38, 40, 4, 6], [-26, 12, 3.4, 4], [-23, 0, 3.4, 4]], pads: [[8, 0, .25], [2, -.3, .3], [0, .3, .5]], jumps: [[8, .72], [0, .75]] },
};

export const PLACES = [
  { id: 'coast', name: 'Lemon Coast', from: 'Greetings from the', need: 0, tracks: ['c1', 'c2', 'c3'], boss: 'Nonna Pia' },
  { id: 'tulip', name: 'Tulip Flats', from: 'Kind regards from', need: 8, tracks: ['t1', 't2', 't3'], boss: 'Joost' },
  { id: 'mesa', name: 'Red Mesa', from: 'Wish you were at', need: 20, tracks: ['m1', 'm2', 'm3'], boss: 'Dusty Rae' },
  { id: 'maple', name: 'Maple Pass', from: 'With love from', need: 34, tracks: ['p1', 'p2', 'p3'], boss: 'Old Kenji' },
  { id: 'frost', name: 'Frostholm', from: 'Warm wishes from', need: 50, tracks: ['f1', 'f2', 'f3'], boss: 'Sister Ylva' },
  { id: 'bay', name: 'Lantern Bay', from: 'Good night from', need: 66, tracks: ['n1', 'n2', 'n3'], boss: 'The Heron' },
];

// Six events a place, and a Grand Prix over all three of its circuits. An event's id is
// place * 6 + n, or 36 + place for a Grand Prix, and saves are keyed by it: never reorder.
const MODES = [['race', 0], ['time', 0], ['race', 1], ['rush', 1], ['last', 2], ['duel', 2]];
export const EVENTS = PLACES.flatMap((p, i) => [...MODES.map(([mode, t], n) => ({ id: i * 6 + n, place: i, n, mode, track: p.tracks[t] })), { id: 36 + i, place: i, n: 6, mode: 'cup', track: p.tracks[0] }]);
export const POINTS = [10, 7, 5, 3, 2, 1];
