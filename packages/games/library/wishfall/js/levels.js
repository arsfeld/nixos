/* Boards. The play field is 100 wide and 145 tall, y down. A figure supplies the sleeping
   stars; patterns scatter dust stars, glass ribbons, orbits, planets and wells around it. */
const W = 100, H = 145;
const P = {
  arc: (x, y, r, a0, a1, n, o = {}) => ({ t: 'arc', x, y, r, a0, a1, n, ...o }),
  line: (x0, y0, x1, y1, n, o = {}) => ({ t: 'line', x0, y0, x1, y1, n, ...o }),
  wave: (y, amp, len, n, ph = 0, o = {}) => ({ t: 'wave', y, amp, len, n, ph, ...o }),
  pts: (...p) => ({ t: 'pts', p }),
  // glass ribbon: an arc made of n solid segments
  rib: (x, y, r, a0, a1, n, o = {}) => ({ t: 'rib', x, y, r, a0, a1, n, ...o }),
  bar: (x0, y0, x1, y1, n = 1) => ({ t: 'bar', x0, y0, x1, y1, n }),
};
const { arc, line, wave, pts, rib, bar } = P;

const SKIES = [
  { id: 'shore', name: 'Saltglass Shore', by: 'whale', blurb: 'Warm dusk over a sleeping harbour.' },
  { id: 'pines', name: 'Green Fire Forest', by: 'fox', blurb: 'Aurora, frost, and stars that circle.' },
  { id: 'peaks', name: 'The Violet Peaks', by: 'moth', blurb: 'Thin air, and wells that lead elsewhere.' },
  { id: 'dawn', name: 'First Light Marsh', by: 'heron', blurb: 'Old planets hang low and pull hard.' },
  { id: 'dunes', name: 'The Copper Dunes', by: 'jerboa', blurb: 'Warm sand, and rows of stars that slide.' },
  { id: 'reef', name: 'The Sunken Garden', by: 'octopus', blurb: 'Currents carry a falling star where they please.' },
  { id: 'clock', name: 'Clockwork Heights', by: 'spider', blurb: 'Great clock hands sweep the sky and swat at stars.' },
  { id: 'isles', name: 'The Ember Isles', by: 'bat', blurb: 'Some stars here sleep under a crust. Strike them twice.' },
];
const COMPANIONS = {
  whale: { name: 'Morrow', kind: 'the whale', power: 'Breach', does: 'If your star reaches the bottom, Morrow leaps and throws it back up.', tip: 'Morrow is waiting below.' },
  fox: { name: 'Tamsin', kind: 'the fox', power: 'Mirror', does: 'A twin star appears on the opposite side of the sky.', tip: 'Tamsin split your star in two.' },
  moth: { name: 'Pell', kind: 'the moth', power: 'Lodelight', does: 'Your star drifts toward sleeping stars, for this shot and the next.', tip: 'Pell is drawn to the light.' },
  heron: { name: 'Isolde', kind: 'the heron', power: 'Wingbeat', does: 'Tap while your star is falling to kick it that way, up to three times.', tip: 'Tap to beat your wings. Three left.' },
  jerboa: { name: 'Pip', kind: 'the jerboa', power: 'Spring-heel', does: 'Your next eight bounces kick harder than the fall that made them.', tip: 'Pip put springs in your star.' },
  octopus: { name: 'Odalys', kind: 'the octopus', power: 'Second Throw', does: 'An arm catches your star in mid-air. Aim again from there and let go.', tip: 'Odalys caught it. Aim and throw again.' },
  spider: { name: 'Sabine', kind: 'the spider', power: 'Silk', does: 'Every star you hit is tied to the charm, and the silk wakes whatever it crosses.', tip: 'Sabine is spinning from the charm.' },
  bat: { name: 'Orrin', kind: 'the bat', power: 'Echo', does: 'When your star is gone, an echo flies the same shot through what is left.', tip: 'This shot will echo.' },
};

const LEVELS = [
  // Saltglass Shore: waves, wind, rain. Everything holds still while you learn.
  { fig: 'boat', at: [50, 72, .7], w: 10, d: [wave(112, 3, 34, 13), wave(121, 3, 34, 13, 1.6), line(14, 46, 26, 40, 3), line(8, 60, 20, 54, 3), line(76, 44, 90, 38, 3), line(84, 58, 94, 53, 2), arc(50, 34, 10, 200, 340, 4), pts([43, 62], [57, 62], [50, 88], [36, 88], [64, 88])] },
  { fig: 'fish', at: [50, 74, .8], w: 10, d: [arc(78, 40, 5, 0, 300, 5), arc(20, 40, 4.5, 0, 288, 5), wave(115, 4, 50, 14), line(6, 96, 6, 122, 4), line(94, 100, 94, 124, 4), rib(50, 128, 26, 200, 245, 3), rib(50, 128, 26, 295, 340, 3), pts([50, 74], [42, 84], [58, 84], [42, 64], [58, 64], [10, 60], [90, 44])] },
  { fig: 'umbrella', at: [50, 74, .8], w: 10, d: [line(12, 40, 6, 64, 4), line(24, 34, 20, 44, 2), line(88, 40, 94, 64, 4), line(76, 34, 80, 44, 2), line(14, 88, 8, 112, 4), line(28, 90, 22, 114, 4), line(66, 90, 60, 114, 4), line(80, 88, 74, 112, 4), line(93, 84, 87, 108, 4), arc(50, 62, 14, 180, 360, 6), bar(34, 124, 24, 120), bar(66, 124, 76, 120)] },
  { fig: 'kettle', at: [48, 78, .74], w: 11, d: [arc(82, 44, 6, 90, 330, 5), arc(88, 32, 4, 0, 260, 4), arc(48, 88, 12, 0, 330, 8), rib(48, 88, 21, 25, 65, 3), rib(48, 88, 21, 115, 155, 3), line(8, 44, 8, 84, 6), line(92, 78, 92, 118, 6), wave(125, 2, 25, 12, 0)] },
  { fig: 'whale', at: [50, 74, .84], w: 11, d: [wave(112, 4, 40, 14, .5), wave(122, 4, 40, 14, 2.4), arc(26, 38, 9, 180, 360, 5), arc(74, 36, 7, 0, 300, 6), line(6, 48, 14, 42, 3), rib(56, 72, 13, 200, 340, 6), pts([36, 76], [44, 80], [54, 79], [66, 74]), line(92, 84, 92, 104, 4)] },
  // Green Fire Forest: things turn.
  { fig: 'mushroom', at: [50, 78, .76], w: 10, d: [arc(16, 38, 7, 0, 300, 6, { w: .7 }), arc(84, 38, 7, 0, 300, 6, { w: -.7 }), line(8, 108, 16, 98, 3), line(92, 108, 84, 98, 3), wave(126, 2, 20, 13), pts([50, 98], [44, 90], [56, 90], [50, 106]), line(6, 74, 6, 92, 4), line(94, 74, 94, 92, 4), arc(50, 36, 9, 200, 340, 4)] },
  { fig: 'owl', at: [50, 74, .72], w: 9, d: [arc(50, 78, 9, 0, 300, 6, { w: .8 }), bar(8, 116, 38, 113, 5), bar(92, 116, 62, 113, 5), line(6, 44, 6, 104, 8), line(94, 44, 94, 104, 8), arc(50, 26, 8, 0, 180, 4), line(14, 126, 86, 126, 9)] },
  { fig: 'key', at: [36, 76, .8], w: 9, d: [arc(78, 58, 8, 0, 315, 8, { w: .8 }), arc(78, 58, 15, 0, 330, 12, { w: -.5 }), arc(76, 104, 8, 0, 300, 6, { w: -.8 }), line(10, 82, 10, 118, 6), line(20, 86, 20, 118, 5), rib(36, 58, 26, 190, 250, 4), wave(126, 2, 30, 11), pts([88, 32], [78, 34], [68, 32], [94, 84], [60, 84])] },
  { fig: 'hare', at: [50, 74, .8], w: 9, d: [arc(80, 42, 9, 0, 320, 8, { w: .6 }), arc(80, 42, 3.2, 0, 0, 1), arc(24, 124, 22, 215, 325, 7), arc(74, 126, 22, 215, 325, 7), line(8, 40, 8, 58, 4), line(18, 34, 24, 44, 2), line(94, 70, 94, 104, 5), rib(56, 88, 15, 30, 100, 4), pts([48, 82], [56, 92], [66, 82], [38, 72])] },
  { fig: 'fox', at: [47, 76, .8], w: 10, d: [arc(82, 42, 7, 0, 300, 6, { w: .9 }), arc(82, 42, 13, 0, 324, 10, { w: -.6 }), arc(14, 106, 7, 0, 300, 6, { w: -.9 }), line(48, 90, 58, 104, 3), pts([37, 50], [37, 80], [66, 82], [66, 104], [50, 36]), rib(8, 74, 14, -40, 40, 4), wave(126, 2.5, 34, 13, 1), line(94, 66, 94, 112, 6)] },
  // The Violet Peaks: wells swallow a star at one end and let it go at the other.
  { fig: 'kite', at: [52, 72, .84], w: 7, wells: [[14, 40, 88, 100], ], d: [wave(112, 4, 50, 12, 0), wave(122, 4, 50, 13, .8), line(10, 62, 22, 72, 3), line(8, 76, 18, 84, 3), arc(76, 78, 10, 0, 315, 8, { w: .6 }), arc(76, 78, 4, 0, 240, 3, { w: -1 }), rib(40, 44, 14, 190, 250, 3), pts([90, 44], [94, 56], [94, 30])] },
  { fig: 'bell', at: [50, 72, .74], w: 8, wells: [[10, 34, 90, 116]], d: [arc(50, 70, 44, 150, 210, 7), arc(50, 70, 44, -30, 30, 7), arc(50, 104, 13, 20, 70, 3), arc(50, 104, 13, 110, 160, 3), arc(38, 66, 6, 0, 288, 5, { w: 1 }), arc(62, 66, 6, 0, 288, 5, { w: -1 }), rib(50, 128, 34, 200, 240, 4), rib(50, 128, 34, 300, 340, 4), line(30, 124, 70, 124, 6)] },
  { fig: 'lantern', at: [50, 74, .76], w: 8, wells: [[8, 124, 92, 34]], d: [line(8, 40, 22, 48, 3), line(8, 62, 18, 65, 2), line(6, 82, 16, 80, 2), line(10, 100, 22, 92, 3), line(92, 52, 80, 54, 2), line(94, 66, 84, 68, 2), line(94, 84, 84, 82, 2), line(90, 102, 78, 94, 3), arc(50, 122, 16, 200, 340, 6), arc(50, 77, 22, 0, 345, 1), rib(50, 50, 14, 205, 335, 4), wave(127, 1, 20, 9)] },
  { fig: 'swan', at: [50, 72, .84], w: 9, wells: [[88, 46, 12, 92]], d: [arc(50, 100, 42, 30, 65, 5), arc(50, 100, 42, 115, 150, 5), arc(50, 100, 32, 40, 140, 9), line(62, 40, 78, 34, 4), arc(72, 52, 5, 0, 288, 5, { w: 1 }), line(8, 62, 14, 76, 3), pts([38, 90], [50, 82], [62, 90], [74, 86], [22, 42], [24, 52]), rib(84, 84, 16, -20, 40, 4)] },
  { fig: 'moth', at: [50, 74, .8], w: 8, wells: [[10, 114, 50, 40]], d: [arc(29, 63, 4.4, 0, 240, 3, { w: 1.4 }), arc(71, 63, 4.4, 0, 240, 3, { w: -1.4 }), line(8, 88, 22, 98, 4), line(92, 88, 78, 98, 4), arc(82, 116, 7, 0, 300, 6, { w: .8 }), rib(50, 70, 48, 60, 80, 2), rib(50, 70, 48, 100, 120, 2), pts([26, 116], [34, 122], [66, 122], [14, 38], [86, 38], [24, 32], [76, 32]), line(6, 46, 6, 74, 4), line(94, 46, 94, 74, 4)] },
  // First Light Marsh: planets bend every path.
  { fig: 'snail', at: [50, 72, .84], w: 10, planets: [[84, 42, 5, 26]], d: [arc(84, 42, 12, 0, 330, 10, { w: .5 }), wave(114, 3, 30, 14), wave(123, 3, 30, 13, 1.5), line(44, 36, 62, 34, 3), rib(58, 66, 34, 235, 285, 4), pts([22, 74], [30, 76], [94, 74], [94, 86], [6, 40])] },
  { fig: 'hourglass', at: [50, 75, .76], w: 9, planets: [[18, 75, 5, 24], [82, 75, 5, 24]], d: [arc(18, 75, 11, 0, 315, 8, { w: .6 }), arc(82, 75, 11, 0, 315, 8, { w: -.6 }), pts([44, 54], [56, 54], [50, 48], [50, 70], [44, 103], [56, 103], [50, 88]), line(12, 44, 20, 38, 2), line(88, 44, 80, 38, 2), wave(121, 2, 30, 13), line(8, 100, 18, 106, 3), line(92, 100, 82, 106, 3)] },
  { fig: 'cat', at: [44, 74, .8], w: 9, planets: [[84, 48, 6, 28]], d: [arc(84, 48, 13, 40, 320, 9, { w: .4 }), line(4, 124, 22, 117, 4), line(22, 117, 40, 124, 4), line(40, 124, 58, 117, 4), line(58, 117, 76, 124, 4), line(76, 124, 94, 117, 4), line(6, 60, 6, 100, 6), rib(38, 90, 10, 30, 150, 4), pts([38, 60], [46, 80], [30, 84], [38, 72], [66, 108]), line(94, 74, 94, 106, 5)] },
  { fig: 'teacup', at: [48, 74, .82], w: 11, planets: [[82, 42, 5, 24], [16, 44, 4, 20]], wells: [[92, 116, 50, 78]], d: [arc(82, 42, 10, 0, 315, 8, { w: .7 }), arc(16, 44, 9, 0, 308, 7, { w: -.7 }), arc(48, 84, 9, 0, 0, 1), pts([38, 78], [30, 74], [62, 78], [60, 88], [38, 88]), rib(48, 116, 30, 25, 60, 3), rib(48, 116, 30, 120, 155, 3), line(18, 124, 78, 124, 8), line(6, 66, 6, 100, 5)] },
  { fig: 'heron', at: [50, 72, .84], w: 10, planets: [[80, 38, 6, 30], [18, 88, 5, 24]], d: [arc(80, 38, 13, 0, 324, 10, { w: .5 }), arc(18, 88, 11, 0, 315, 8, { w: -.6 }), line(6, 124, 10, 108, 3), line(24, 126, 30, 110, 3), line(40, 126, 42, 114, 2), line(78, 126, 76, 104, 4), line(92, 124, 94, 100, 4), rib(58, 72, 16, 205, 330, 6), pts([52, 80], [62, 78], [34, 44], [20, 38], [64, 118], [54, 122])] },
  // The Copper Dunes: whole rows slide from side to side.
  { fig: 'cactus', at: [50, 74, .8], w: 10, d: [line(16, 32, 40, 32, 5, { s: 9, sw: 1 }), line(63, 124, 87, 124, 5, { s: 8, sw: -1.1 }), line(10, 124, 40, 124, 6, { s: 6, sw: 1.1 }), line(6, 74, 6, 108, 6), line(94, 80, 94, 110, 5), rib(50, 128, 12, 210, 330, 3)] },
  { fig: 'beetle', at: [50, 76, .78], w: 10, d: [line(22, 34, 78, 34, 9, { s: 13, sw: .9 }), line(20, 122, 80, 122, 10, { s: 13, sw: -.9 }), pts([6, 50], [94, 50], [6, 70], [94, 70], [38, 60], [62, 60], [38, 80], [62, 80]), line(5, 84, 5, 110, 5), line(95, 84, 95, 110, 5)] },
  { fig: 'vase', at: [50, 74, .76], w: 10, d: [line(8, 31, 24, 31, 4, { s: 3, sw: 1.4 }), line(76, 31, 92, 31, 4, { s: 3, sw: -1.4 }), line(16, 118, 56, 118, 7, { s: 10, sw: 1 }), line(44, 127, 84, 127, 7, { s: 10, sw: -1 }), line(7, 62, 7, 104, 7), line(93, 62, 93, 104, 7), rib(50, 74, 8, 20, 160, 3)] },
  { fig: 'tortoise', at: [50, 78, .86], w: 10, d: [line(14, 32, 46, 32, 6, { s: 9, sw: 1.2 }), line(56, 40, 88, 40, 6, { s: 7, sw: -1.2 }), arc(12, 58, 5, 0, 288, 5, { w: .8 }), line(20, 124, 80, 124, 11, { s: 13, sw: .7 }), pts([50, 74], [66, 78], [58, 66], [36, 96], [94, 104], [6, 104])] },
  { fig: 'jerboa', at: [48, 74, .84], w: 10, d: [line(58, 32, 86, 32, 6, { s: 7, sw: 1.3 }), line(10, 114, 34, 114, 5, { s: 4, sw: -1.4 }), line(24, 124, 76, 124, 9, { s: 17, sw: .8 }), rib(82, 60, 9, 200, 330, 3), arc(12, 100, 5, 0, 288, 5, { w: -.9 }), line(94, 44, 94, 108, 9)] },
  // The Sunken Garden: currents. A stream is [x, y, width, height, push x, push y].
  { fig: 'scallop', at: [50, 72, .8], w: 10, streams: [[4, 78, 12, 50, 0, -205], [84, 78, 12, 50, 0, -205]], d: [wave(118, 3, 44, 12), wave(127, 2, 44, 10, 2), pts([42, 60], [58, 60], [34, 52], [66, 52], [50, 90], [10, 40], [90, 40]), line(10, 60, 10, 74, 3), line(90, 60, 90, 74, 3)] },
  { fig: 'jelly', at: [50, 74, .8], w: 9, streams: [[0, 112, 100, 13, 150, -30]], d: [line(8, 126, 92, 126, 12), arc(50, 36, 6, 180, 360, 4), line(6, 48, 6, 104, 8), line(94, 48, 94, 104, 8), pts([40, 66], [60, 66], [50, 70], [50, 88], [50, 100])] },
  { fig: 'anchor', at: [50, 73, .86], w: 10, streams: [[42, 98, 16, 30, 0, -230], [2, 40, 14, 44, 60, -90], [84, 40, 14, 44, -60, -90]], d: [line(28, 62, 36, 78, 3), line(72, 62, 64, 78, 3), line(8, 122, 34, 122, 5), line(66, 122, 92, 122, 5), rib(50, 74, 20, 200, 225, 2), rib(50, 74, 20, 315, 340, 2), pts([24, 34], [76, 34], [32, 40], [68, 40])] },
  { fig: 'crab', at: [50, 78, .82], w: 11, streams: [[0, 34, 50, 11, 130, -60], [50, 34, 50, 11, -130, -60]], d: [arc(50, 84, 8, 0, 300, 6, { w: .8 }), wave(125, 2, 30, 13), pts([50, 48], [44, 40], [56, 40]), line(5, 58, 5, 74, 3), line(95, 58, 95, 74, 3), rib(50, 124, 14, 220, 320, 3)] },
  { fig: 'octopus', at: [50, 74, .84], w: 10, streams: [[0, 94, 14, 34, 40, -225], [86, 94, 14, 34, -40, -225]], d: [arc(16, 42, 6, 0, 300, 6, { w: .9 }), arc(84, 42, 6, 0, 300, 6, { w: -.9 }), line(26, 124, 74, 124, 8), pts([50, 34], [50, 72], [50, 60], [42, 76], [58, 76], [50, 100]), line(94, 58, 94, 80, 4), line(6, 58, 6, 80, 4)] },
  // Clockwork Heights: solid hands turn. An arm is [x, y, half length, speed].
  { fig: 'watch', at: [50, 74, .8], w: 10, arms: [[12, 42, 8, 1.5], [88, 42, 8, -1.5]], d: [line(12, 122, 88, 122, 12), arc(50, 79.6, 20, 0, 330, 12, { w: .35 }), line(6, 62, 6, 104, 6), line(94, 62, 94, 104, 6), pts([20, 112], [80, 112])] },
  { fig: 'balloon', at: [50, 70, .84], w: 10, arms: [[16, 98, 9, -1.6], [84, 98, 9, 1.6]], d: [arc(50, 60, 9, 0, 300, 6, { w: .9 }), wave(122, 3, 40, 13), pts([32, 48], [68, 48], [36, 64], [64, 64], [50, 80], [10, 34], [90, 34]), line(6, 48, 6, 76, 4), line(94, 48, 94, 76, 4)] },
  { fig: 'hat', at: [50, 80, .84], w: 10, arms: [[14, 62, 9, 1.8], [86, 62, 9, -1.8]], d: [line(8, 34, 28, 34, 4), line(72, 34, 92, 34, 4), line(10, 122, 90, 122, 13), rib(50, 90, 10, 200, 340, 4), pts([50, 78], [44, 86], [56, 86], [50, 40], [6, 80], [94, 80])] },
  { fig: 'house', at: [48, 76, .84], w: 11, arms: [[88, 98, 7, 2], [10, 100, 6, -2]], d: [line(8, 34, 26, 48, 4), arc(48, 88, 5, 0, 288, 5, { w: 1 }), line(10, 124, 86, 124, 12), line(94, 50, 94, 80, 5), pts([48, 60], [40, 58], [56, 58], [38, 100], [60, 100], [6, 58], [6, 76])] },
  { fig: 'spider', at: [50, 74, .84], w: 10, arms: [[50, 121, 10, 1.4]], d: [arc(50, 77, 5, 0, 240, 3, { w: 1 }), arc(24, 36, 4, 0, 240, 3), arc(76, 36, 4, 0, 240, 3), rib(50, 74, 48, 60, 72, 1), line(8, 120, 28, 126, 4), line(92, 120, 72, 126, 4), pts([26, 76], [74, 76], [50, 60], [6, 56], [94, 56], [6, 82], [94, 82])] },
  // The Ember Isles: crusted stars need two strikes, and every old trick comes back.
  { fig: 'volcano', at: [50, 78, .84], w: 11, shell: [15, 16, 17], streams: [[43, 28, 14, 28, 0, -160]], d: [arc(16, 74, 6, 0, 300, 6, { w: .9 }), arc(84, 74, 6, 0, 300, 6, { w: -.9 }), line(14, 125, 86, 125, 12), pts([38, 96], [64, 96], [34, 84], [66, 84], [50, 106], [8, 40], [92, 40])] },
  { fig: 'crown', at: [50, 76, .86], w: 11, shell: [0, 2, 4, 6, 8], wells: [[8, 116, 92, 116]], d: [line(22, 34, 78, 34, 7, { s: 11, sw: 1 }), arc(50, 78, 6, 0, 300, 6, { w: 1 }), line(24, 124, 76, 124, 8), pts([30, 76], [70, 76], [6, 80], [94, 80], [6, 46], [94, 46])] },
  { fig: 'feather', at: [52, 76, .88], w: 9, shell: [0, 5, 12, 18], planets: [[20, 50, 5, 24]], arms: [[82, 98, 9, 1.5]], d: [arc(20, 50, 11, 0, 315, 8, { w: .6 }), wave(123, 3, 36, 12), pts([52, 60], [60, 52], [44, 68], [94, 60], [6, 90], [60, 100], [48, 104])] },
  { fig: 'dragon', at: [48, 76, .84], w: 11, shell: [2, 11, 14, 19, 22], streams: [[0, 88, 13, 40, 30, -220]], arms: [[84, 40, 9, -1.6]], d: [line(24, 124, 88, 124, 9), arc(16, 84, 1, 0, 0, 1), pts([32, 56], [40, 60], [40, 82], [48, 94], [60, 94], [60, 82], [12, 40], [26, 34]), line(95, 60, 95, 76, 3)] },
  { fig: 'bat', at: [50, 72, .86], w: 12, shell: [0, 5, 13, 18, 23], wells: [[8, 110, 92, 34]], planets: [[86, 110, 5, 24]], d: [line(26, 34, 52, 34, 4, { s: 6, sw: 1.2 }), arc(86, 110, 10, 0, 315, 8, { w: .6 }), line(20, 124, 70, 124, 8), pts([50, 74], [44, 84], [56, 84], [50, 92], [30, 104], [66, 104], [8, 86]), rib(50, 124, 14, 215, 325, 3)] },
];
LEVELS.forEach((l, i) => { l.i = i; l.sky = i / 5 | 0; l.name = FIGURES[l.fig].name; });

const rad = d => d * Math.PI / 180;
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* Turn a board into a list of pegs. kind: 0 dust, 1 sleeping star, 2 charm, 3 wanderer */
function buildBoard(L) {
  const F = FIGURES[L.fig], [cx, cy, sc] = L.at, pegs = [], bars = [];
  F.s.forEach(([x, y], i) => pegs.push({ x: cx + (x - 50) * sc, y: cy + (y - 50) * sc, r: 2.35, kind: 1, star: i }));
  const add = (x, y, orbit, slide) => {
    if (x < 4 || x > W - 4 || y < 27 || y > 130) return;
    const near = 5.3;
    for (const p of pegs) if (Math.hypot(p.x - x, p.y - y) < near) return;
    for (const b of bars) if (segDist(x, y, b)[0] < 4) return;
    for (const w of L.wells || []) if (Math.hypot(w[0] - x, w[1] - y) < 7 || Math.hypot(w[2] - x, w[3] - y) < 7) return;
    for (const w of L.planets || []) if (Math.hypot(w[0] - x, w[1] - y) < w[2] + 4.6) return;
    for (const w of L.arms || []) if (Math.hypot(w[0] - x, w[1] - y) < w[2] + 4.6) return;
    pegs.push({ x, y, r: 2.05, kind: 0, orbit, slide });
  };
  const addBar = (x0, y0, x1, y1) => {
    for (const p of pegs) if (segDist(p.x, p.y, { x0, y0, x1, y1 })[0] < 4 || p.slide && Math.abs(p.y - y0) < 6) return;
    bars.push({ x0, y0, x1, y1, x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: 1.15, kind: 0, bar: true });
  };
  // orbits first, so that still dust makes way for them; they must sweep a clear ring
  const D = [...L.d].sort((a, b) => (b.w || b.s ? 1 : 0) - (a.w || a.s ? 1 : 0));
  for (const p of D) {
    if (p.t === 'arc') for (let i = 0; i < p.n; i++) {
      const a = rad(p.n > 1 ? p.a0 + (p.a1 - p.a0) * i / (p.n - 1) : p.a0);
      add(p.x + Math.cos(a) * p.r, p.y + Math.sin(a) * p.r, p.w ? { x: p.x, y: p.y, r: p.r, a, w: p.w } : null);
    }
    if (p.t === 'line') for (let i = 0; i < p.n; i++) { const k = p.n > 1 ? i / (p.n - 1) : 0; add(p.x0 + (p.x1 - p.x0) * k, p.y0 + (p.y1 - p.y0) * k, null, p.s ? { x: p.x0 + (p.x1 - p.x0) * k, a: p.s, w: p.sw, t: 0 } : null); }
    if (p.t === 'wave') for (let i = 0; i < p.n; i++) { const x = 6 + 88 * i / (p.n - 1); add(x, p.y + Math.sin(x / p.len * 6.283 + p.ph) * p.amp); }
    if (p.t === 'pts') p.p.forEach(q => add(q[0], q[1]));
    if (p.t === 'rib') for (let i = 0; i < p.n; i++) { const g = .06, a = rad(p.a0 + (p.a1 - p.a0) * (i + g) / p.n), b = rad(p.a0 + (p.a1 - p.a0) * (i + 1 - g) / p.n); addBar(p.x + Math.cos(a) * p.r, p.y + Math.sin(a) * p.r, p.x + Math.cos(b) * p.r, p.y + Math.sin(b) * p.r); }
    if (p.t === 'bar') for (let i = 0; i < p.n; i++) { const g = .06, a = (i + g) / p.n, b = (i + 1 - g) / p.n; addBar(p.x0 + (p.x1 - p.x0) * a, p.y0 + (p.y1 - p.y0) * a, p.x0 + (p.x1 - p.x0) * b, p.y0 + (p.y1 - p.y0) * b); }
  }
  // a moving star may not run into a still one
  const orbits = pegs.filter(p => p.orbit), slides = pegs.filter(p => p.slide), still = pegs.filter(p => !p.orbit && !p.slide);
  const bad = new Set();
  for (const o of orbits) for (const s of still) { const d = Math.abs(Math.hypot(s.x - o.orbit.x, s.y - o.orbit.y) - o.orbit.r); if (d < 4.3) bad.add(s.kind === 1 ? o : s); }
  for (const o of slides) { for (const s of still) if (Math.abs(s.y - o.y) < 4.7 && Math.abs(s.x - o.slide.x) < o.slide.a + 4.7) bad.add(s.kind === 1 ? o : s); for (const s of orbits) if (Math.abs(s.orbit.y - o.y) < s.orbit.r + 4.7 && Math.abs(s.orbit.x - o.slide.x) < s.orbit.r + o.slide.a + 4.7) bad.add(o); }
  for (const i of L.shell || []) pegs[i].shell = 1;
  const out = pegs.filter(p => !bad.has(p)).concat(bars);
  // fill the widest gaps, one star at a time, always where the sky is emptiest
  const room = (x, y) => {
    let m = Math.min(x + 4, W + 4 - x, 134 - y, Math.hypot(x - 50, y - 9) - 12); for (const p of out) m = Math.min(m, p.bar ? segDist(x, y, p)[0] + 1 : p.slide ? Math.hypot(Math.max(0, Math.abs(x - p.slide.x) - p.slide.a), y - p.y) : p.orbit ? Math.abs(Math.hypot(x - p.orbit.x, y - p.orbit.y) - p.orbit.r) + 4 : Math.hypot(p.x - x, p.y - y));
    for (const w of L.wells || []) m = Math.min(m, Math.hypot(w[0] - x, w[1] - y) - 1, Math.hypot(w[2] - x, w[3] - y) - 1); for (const w of L.planets || []) m = Math.min(m, Math.hypot(w[0] - x, w[1] - y) - w[2] - 1); for (const w of L.arms || []) m = Math.min(m, Math.hypot(w[0] - x, w[1] - y) - w[2] + 4); return m; };
  const grid = []; for (let y = 31; y <= 126; y += 1.5) for (let x = 6; x <= 94; x += 2) { const m = room(x, y); if (m > 9.6) grid.push([x, y, m]); }
  for (let n = 0; n < 26; n++) { let b = null; for (const g of grid) if (g[2] > (b ? b[2] : 9.6)) b = g; if (!b) break; const [x, y] = b; out.push({ x, y, r: 2.05, kind: 0, fill: 1 }); for (const g of grid) g[2] = Math.min(g[2], Math.hypot(g[0] - x, g[1] - y)); }
  out.forEach((p, i) => { p.id = i; p.lit = false; p.gone = false; p.t = 0; });
  return out;
}
function segDist(x, y, b) { const dx = b.x1 - b.x0, dy = b.y1 - b.y0, t = Math.max(0, Math.min(1, ((x - b.x0) * dx + (y - b.y0) * dy) / (dx * dx + dy * dy))), px = b.x0 + dx * t, py = b.y0 + dy * t; return [Math.hypot(x - px, y - py), px, py]; }

/* Tonight's sky: one shared board per calendar day, built from the date alone. */
function dailyLevel(d = new Date()) {
  const key = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(), R = rng(key), pick = a => a[R() * a.length | 0];
  const wide = key > 20261230, base = LEVELS[R() * (wide ? LEVELS.length : 20) | 0], sky = R() * (wide ? 8 : 4) | 0, dir = R() < .5 ? 1 : -1;
  const [x, y, s] = base.at, d2 = [];
  const sets = [
    () => [wave(114, 2 + R() * 3, 24 + R() * 30, 13, R() * 6), wave(124, 3, 24 + R() * 30, 13, R() * 6)],
    () => [arc(50, 128, 24, 200, 340, 9), arc(50, 128, 34, 195, 345, 11)],
    () => [line(5, 112, 35, 124, 6), line(95, 112, 65, 124, 6), line(38, 126, 62, 126, 4)],
    () => [arc(20, 118, 8, 0, 315, 8, { w: .7 * dir }), arc(50, 120, 7, 0, 300, 6, { w: -.8 * dir }), arc(80, 118, 8, 0, 315, 8, { w: .7 * dir })],
  ], tops = [
    () => [arc(84, 38, 8, 0, 315, 8, { w: .7 }), arc(16, 38, 8, 0, 315, 8, { w: -.7 })],
    () => [rib(50, 46, 14, 200, 340, 6), line(8, 36, 24, 32, 3), line(92, 36, 76, 32, 3)],
    () => [wave(34, 4, 30 + R() * 20, 11, R() * 6)],
  ];
  d2.push(...pick(sets)(), ...pick(tops)(), line(6, 56, 6, 100, 7), line(94, 56, 94, 100, 7), pts([50, 74], [42, 82], [58, 82], [42, 66], [58, 66], [50, 90]));
  const L = { fig: base.fig, at: [x, y, s], w: 9, d: d2, sky, i: -1, daily: key, name: FIGURES[base.fig].name, by: pick(Object.keys(COMPANIONS).slice(0, wide ? 8 : 4)) };
  if (R() < .35) { const w = [12, 108, 88, 48], F = FIGURES[base.fig].s; if (F.every(([a, b]) => { const X = x + (a - 50) * s, Y = y + (b - 50) * s; return Math.hypot(X - w[0], Y - w[1]) > 8 && Math.hypot(X - w[2], Y - w[3]) > 8; })) L.wells = [w]; }
  return L;
}
if (typeof module !== 'undefined') module.exports = { LEVELS, buildBoard, segDist, dailyLevel, rng, W, H, SKIES };
