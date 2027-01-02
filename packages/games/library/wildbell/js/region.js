// The region of Carrowmere: a ring of eight towns round a great lake, the Mere, with the Carillon on
// an island in the middle. Metres; x is east, z is south, water is at y = 0. tools/wildbell-bake.mjs
// turns this into ground, paths and woods (world/*.bin): bake again after any change here.
export const TOWNS = {
  lull: { name: 'Lullwater', x: 0, z: 330, r: 46, h: 2.2, bio: 'meadow', sub: 'where the first bell was cast' },
  fern: { name: 'Fernhollow', x: -335, z: 220, r: 40, h: 5, bio: 'wood', sub: 'the town under the leaves', el: 'leaf' },
  cob: { name: 'Cobblestow', x: -390, z: -24, r: 42, h: 18, bio: 'stone', sub: 'every wall laid by hand', el: 'stone' },
  gull: { name: 'Gullhaven', x: -520, z: -246, r: 42, h: 3, bio: 'coast', sub: 'the harbour at the end of the sky', el: 'tide' },
  wind: { name: 'Windle', x: -290, z: -372, r: 40, h: 45, bio: 'moor', sub: 'hold on to your hat', el: 'gale' },
  hoar: { name: 'Hoarfell', x: 22, z: -462, r: 40, h: 70, bio: 'snow', sub: 'the warmest windows in the north', el: 'frost' },
  cop: { name: 'Copperwick', x: 292, z: -310, r: 54, h: 12, bio: 'city', sub: 'the city that never stops humming', el: 'spark' },
  cin: { name: 'Cinderford', x: 432, z: -50, r: 42, h: 30, bio: 'ash', sub: 'mind the floor, it is warm', el: 'ember' },
  gloam: { name: 'Gloamstead', x: 288, z: 276, r: 42, h: 5, bio: 'gloam', sub: 'it is nearly evening, always', el: 'gloom' },
};
// Ways between: centre line [x, z, height], how wide the open ground is (r), how wide the path (w, 0 for none)
export const ROADS = {
  puddle: { name: 'Puddle Lane', bio: 'meadow', r: 17, w: 2, pts: [[0, 330, 2.2], [-46, 345, 2], [-88, 330, 2.5], [-128, 354, 3], [-166, 346, 3.4], [-204, 336, 4]] },
  dapple: { name: 'Dapplewood', bio: 'wood', r: 19, w: 1.6, pts: [[-204, 336, 4], [-232, 314, 4.5], [-262, 346, 4], [-292, 322, 5], [-300, 282, 6], [-318, 250, 5.4], [-335, 220, 5]] },
  dappleN: { name: 'Dapplewood', bio: 'wood', r: 15, w: 1, pts: [[-232, 314, 4.5], [-240, 284, 6], [-262, 268, 7], [-300, 282, 6]] },
  dappleS: { name: 'Dapplewood', bio: 'wood', r: 15, w: 1, pts: [[-262, 346, 4], [-250, 380, 5], [-284, 392, 6], [-312, 372, 6]] },
  thorn: { name: 'Thornwick Path', bio: 'wood', r: 14, w: 1.8, pts: [[-335, 220, 5], [-354, 190, 6], [-376, 172, 8], [-386, 146, 10], [-387, 134, 10.4]] },
  north: { name: 'Quarry Steps', bio: 'stone', r: 13, w: 1.9, pts: [[-397, 70, 13], [-394, 46, 14], [-384, 16, 17], [-390, -24, 18]] },
  ferry: { name: 'Ferry Steps', bio: 'stone', r: 13, w: 1.6, pts: [[-390, -24, 18], [-352, -14, 13], [-318, -22, 8], [-286, -8, 3], [-262, -6, .8]] },
  crag: { name: 'Cragside Road', bio: 'stone', r: 15, w: 2, pts: [[-390, -24, 18], [-408, -66, 21], [-428, -98, 25], [-456, -118, 26], [-468, -154, 21], [-494, -186, 11], [-514, -214, 4.5], [-520, -246, 3]] },
  shell: { name: 'Shellstrand', bio: 'coast', r: 19, w: 0, pts: [[-540, -222, 1.3], [-556, -186, .8], [-552, -140, .9], [-558, -96, .8], [-553, -56, .95]] },
  lark: { name: 'Larkrise Moor', bio: 'moor', r: 21, w: 1.9, pts: [[-520, -246, 3], [-496, -280, 9], [-462, -302, 19], [-428, -300, 27], [-396, -330, 33], [-360, -336, 38], [-326, -356, 43], [-290, -372, 45]] },
  larkS: { name: 'Larkrise Moor', bio: 'moor', r: 17, w: 1, pts: [[-428, -300, 27], [-416, -266, 30], [-384, -256, 34], [-358, -286, 37], [-360, -336, 38]] },
  tarnW: { name: 'High Tarn', bio: 'tarn', r: 15, w: 1.8, pts: [[-290, -372, 45], [-258, -392, 45.4], [-234, -410, 45]] },
  tarnE: { name: 'High Tarn', bio: 'tarn', r: 12, w: 1.8, pts: [[-152, -414, 45], [-138, -408, 46.5], [-130, -406, 47]] },
  hoarW: { name: 'Hoarfell Gate', bio: 'snow', r: 13, w: 1.8, pts: [[-52, -440, 66], [-28, -448, 68], [22, -462, 70]] },
  brow: { name: 'Whitebrow', bio: 'snow', r: 10, w: 1.3, pts: [[22, -462, 70], [44, -496, 76], [70, -498, 82], [86, -520, 92], [72, -532, 95]] },
  melt: { name: 'Icemelt Road', bio: 'snow', r: 17, w: 2, pts: [[22, -462, 70], [58, -442, 66], [92, -420, 58], [128, -408, 48], [162, -378, 37], [202, -366, 26], [246, -334, 16], [292, -310, 12]] },
  works: { name: 'The Old Works', bio: 'city', r: 19, w: 2, pts: [[292, -310, 12], [334, -338, 13], [360, -366, 14], [392, -388, 15]] },
  ash: { name: 'Ashfall Road', bio: 'ash', r: 17, w: 2, pts: [[292, -310, 12], [334, -276, 14], [350, -236, 19], [350, -198, 22], [380, -164, 25], [404, -128, 28], [416, -88, 30], [432, -50, 30]] },
  kettle: { name: 'Kettle Steps', bio: 'ash', r: 12, w: 1.6, pts: [[432, -50, 30], [470, -46, 36], [494, -58, 43], [510, -60, 46]] },
  scorch: { name: 'Scorchvale', bio: 'canyon', r: 16, w: 1.8, pts: [[432, -50, 30], [440, -2, 26], [424, 34, 21], [444, 72, 18], [416, 106, 15], [392, 132, 10], [364, 158, 2.6]] },
  scorchE: { name: 'Scorchvale', bio: 'canyon', r: 13, w: 0, pts: [[444, 72, 18], [478, 84, 20], [496, 58, 23], [480, 30, 25]] },
  mourn: { name: 'Mournmoor', bio: 'swamp', r: 23, w: 1.3, pts: [[364, 158, 2.4], [352, 184, .9], [322, 196, .8], [342, 226, .8], [318, 250, 1.8], [288, 276, 5]] },
  mournE: { name: 'Mournmoor', bio: 'swamp', r: 20, w: 0, pts: [[342, 226, .8], [380, 222, .7], [392, 190, .8], [364, 158, 2.4]] },
  toll: { name: 'Old Toll Road', bio: 'meadow', r: 17, w: 2, pts: [[288, 276, 5], [250, 302, 5], [212, 320, 4.4], [170, 346, 4], [126, 350, 3], [82, 346, 2.4], [44, 336, 2.1], [0, 330, 2.2]] },
  spit: { name: 'Mereside', bio: 'meadow', r: 15, w: 2, pts: [[0, 330, 2.2], [4, 288, 1.7], [-3, 250, 1.3], [0, 212, 1.3], [0, 186, 1.6]] },
};
// Open ground off the roads
export const POCKETS = [
  { id: 'puddle', x: -106, z: 372, r: 17, h: 2.6 }, { id: 'puddle', x: -66, z: 312, r: 13, h: 2.2 }, { id: 'thorn', x: -396, z: 186, r: 12, h: 8 }, { id: 'north', x: -422, z: 34, r: 13, h: 16 }, { id: 'crag', x: -486, z: -128, r: 13, h: 25 }, { id: 'crag', x: -424, z: -140, r: 14, h: 24 }, { id: 'lark', x: -470, z: -262, r: 13, h: 20 }, { id: 'tarnW', x: -244, z: -374, r: 13, h: 46 }, { id: 'melt', x: 118, z: -374, r: 15, h: 47 }, { id: 'melt', x: 210, z: -396, r: 13, h: 27 }, { id: 'works', x: 396, z: -360, r: 20, h: 15 }, { id: 'ash', x: 322, z: -212, r: 13, h: 22 }, { id: 'ash', x: 408, z: -182, r: 13, h: 26 }, { id: 'toll', x: 196, z: 352, r: 15, h: 4 }, { id: 'toll', x: 104, z: 372, r: 15, h: 3 }, { id: 'mourn', x: 302, z: 220, r: 12, h: .9 }, { id: 'dappleS', x: -322, z: 372, r: 15, h: 6.4 },
  { id: 'isle', x: 0, z: 0, r: 46, h: 6 }, { id: 'isle', x: 0, z: 42, r: 12, h: 3.5 }, { id: 'swan', x: -132, z: 72, r: 20, h: 2 }, { id: 'cradle', x: 124, z: -84, r: 22, h: 2.4 }, { id: 'vaultI', x: 112, z: 106, r: 15, h: 2 }, { id: 'cove', x: 262, z: 14, r: 26, h: 2.4 }, { id: 'gannet', x: -606, z: -292, r: 14, h: 2 }, { id: 'gannet', x: -610, z: -176, r: 13, h: 1.8 },
];
export const SPOTS = { isle: { name: 'Carillon Isle', bio: 'isle' }, swan: { name: 'Swan Isle', bio: 'isle' }, cradle: { name: 'Cradle Isle', bio: 'isle' }, vaultI: { name: 'The Sunken Steps', bio: 'isle' }, cove: { name: 'Fallow Cove', bio: 'isle' }, gannet: { name: 'Gannet Rocks', bio: 'coast' }, mere: { name: 'The Mere', bio: 'isle' }, sea: { name: 'The Long Sea', bio: 'coast' } };
export const TARN = { x: -193, z: -414, r: 33, y: 44.4 };
// what a kind of country looks like: grass from and to, path, cliff, far tint; how high its edges stand; trees by weight
export const BIO = {
  meadow: { g: ['#8cc152', '#6fae49'], path: '#e0c48c', rock: '#a39a86', edge: 7, tree: { oak: 6, birch: 3, bush: 3 }, dense: 1, lawn: 1, fl: ['#ffffff', '#ffd84d', '#ff9ec0'] },
  wood: { g: ['#5f9e4a', '#4a8742'], path: '#b99a6c', rock: '#847f6c', edge: 9, tree: { elder: 5, oak: 4, fir: 2, fern: 4, shroom: 1 }, dense: 1.5, lawn: 1, fl: ['#cfe6ff', '#b99cff', '#ffffff'] },
  stone: { g: ['#a2ba62', '#86a557'], path: '#d3c6a8', rock: '#aaa195', edge: 13, tree: { fir: 4, birch: 2, rock: 5, bush: 2 }, dense: .8, lawn: .8, fl: ['#ffe27a', '#ffffff', '#e5a0ff'] },
  coast: { g: ['#a9c96a', '#8fbb63'], path: '#ecd9a6', rock: '#c9bda6', edge: 9, tree: { palm: 4, bush: 3, rock: 2, reed: 2 }, dense: .6, lawn: .8, fl: ['#ffb3a0', '#ffffff', '#ffe27a'] },
  moor: { g: ['#b3b35c', '#9a9350'], path: '#d8bd8b', rock: '#9c8f8a', edge: 8, tree: { heather: 7, birch: 1, rock: 2, fir: 1 }, dense: .8, lawn: 1.1, fl: ['#c98be0', '#e6a5d8', '#f7d27a'] },
  tarn: { g: ['#84b273', '#6a9d6c'], path: '#cfc2a4', rock: '#8f95a0', edge: 16, tree: { fir: 7, rock: 3, heather: 1 }, dense: 1.1, lawn: .8, fl: ['#9fc4ff', '#ffffff', '#c9a5ff'] },
  snow: { g: ['#eaf3fb', '#d6e6f4'], path: '#c6cfdd', rock: '#8c97ab', edge: 15, tree: { snowfir: 7, rock: 2 }, dense: 1, lawn: 0, fl: ['#bfe3ff'] },
  city: { g: ['#8dba5c', '#76a854'], path: '#c9b9a6', rock: '#9a9088', edge: 8, tree: { oak: 4, birch: 4, bush: 4 }, dense: .8, lawn: .7, fl: ['#ffcf57', '#ff8a6b', '#ffffff'] },
  ash: { g: ['#a59a68', '#8d7c5c'], path: '#7e6f6a', rock: '#6c5d60', edge: 13, tree: { snag: 3, rock: 5, ember: 3, bush: 1 }, dense: .6, lawn: .5, fl: ['#ff9d4d', '#ffd060'] },
  canyon: { g: ['#dcae6a', '#cf9858'], path: '#f0cf93', rock: '#c4744a', edge: 19, tree: { cactus: 5, rock: 4, scrub: 4 }, dense: .5, lawn: .3, fl: ['#ff7f9a', '#ffd84d'] },
  swamp: { g: ['#6f8a4e', '#5b7547'], path: '#9a8a66', rock: '#6f7264', edge: 7, tree: { willow: 5, snag: 2, reed: 5, shroom: 2 }, dense: 1.1, lawn: 1, fl: ['#c7b6ff', '#9be6d0'] },
  gloam: { g: ['#6f9a72', '#5b8370'], path: '#b9a8b4', rock: '#7f7892', edge: 8, tree: { plum: 6, willow: 2, bush: 2, shroom: 2 }, dense: 1.1, lawn: .9, fl: ['#b48cff', '#ff9ec0', '#9be6ff'] },
  isle: { g: ['#97cc63', '#79b958'], path: '#e9d3a4', rock: '#b5ab98', edge: 3, tree: { cherry: 5, oak: 2, bush: 3 }, dense: .7, lawn: 1, fl: ['#ffffff', '#ff9ec0', '#ffd84d'] },
  cave: { g: ['#77706f', '#686263'], path: '#948a80', rock: '#57525c', edge: 9, tree: { spike: 5, rock: 2, glowcap: 3 }, dense: .8, lawn: 0, fl: [] },
  crystal: { g: ['#6f7690', '#5d637f'], path: '#98a0b4', rock: '#4a4f6b', edge: 9, tree: { crystal: 5, spike: 3, glowcap: 2 }, dense: .8, lawn: 0, fl: [] },
  magma: { g: ['#6b4f4a', '#57403f'], path: '#8a6a5c', rock: '#3f2f35', edge: 9, tree: { spike: 4, ember: 4 }, dense: .8, lawn: 0, fl: [] },
  vault: { g: ['#5f8a8c', '#4d7579'], path: '#a8c0b4', rock: '#3b5a68', edge: 8, tree: { coral: 5, pillar: 3 }, dense: .7, lawn: 0, fl: [] },
  spire: { g: ['#c9b48a', '#b9a47c'], path: '#e6d3a4', rock: '#8a745c', edge: 9, tree: { pillar: 4 }, dense: .4, lawn: 0, fl: [] },
};
// Underground. Each is its own small map, made the same way; the same words as above.
export const CAVES = {
  echo: { name: 'Echo Cave', w: 160, h: 200, bio: 'cave', dark: 1, doors: { s: [20, 84], n: [-18, -84] }, roads: [{ r: 9, w: 1.5, pts: [[20, 84, 2], [18, 58, 2], [-14, 46, 2.6], [-34, 22, 3.4], [-8, 4, 3], [26, -6, 2.6], [38, -36, 3], [8, -50, 3.6], [-18, -66, 4], [-18, -84, 4]] }, { r: 7, w: 0, pts: [[-34, 22, 3.4], [-54, -6, 4], [-44, -36, 4.4], [-18, -66, 4]] }, { r: 8, w: 0, pts: [[18, 58, 2], [48, 44, 2.4], [56, 20, 2.6]] }], pools: [[40, 30, 7]], pockets: [[56, 20, 11, 2.6], [-8, 4, 13, 3], [-52, -14, 11, 4]] },
  deeps: { name: 'Glimmer Deeps', w: 220, h: 160, bio: 'crystal', dark: .7, doors: { w: [-98, 14], e: [98, -22] }, roads: [{ r: 10, w: 1.5, pts: [[-98, 14, 2], [-70, 20, 2], [-46, -4, 3], [-18, -20, 4], [10, 2, 4], [34, 26, 4.6], [62, 8, 5], [74, -20, 5.6], [98, -22, 6]] }, { r: 8, w: 0, pts: [[-46, -4, 3], [-52, -40, 2.4], [-14, -56, 3], [22, -44, 4], [40, -20, 4.6], [62, 8, 5]] }, { r: 8, w: 0, pts: [[10, 2, 4], [-10, 36, 3], [-44, 52, 2.6]] }], pools: [[-16, 42, 8], [14, -50, 7]], pockets: [[-44, 52, 13, 2.6], [10, 2, 14, 4], [-14, -56, 11, 3]] },
  kettle: { name: 'Kettle Caldera', w: 180, h: 160, bio: 'magma', dark: .25, lava: 1, doors: { w: [-78, 10] }, roads: [{ r: 9, w: 1.4, pts: [[-78, 10, 3], [-48, 14, 3], [-26, -14, 4], [4, -30, 5], [36, -18, 6], [44, 14, 7], [20, 34, 7.6]] }, { r: 7, w: 0, pts: [[-48, 14, 3], [-34, 44, 3], [-2, 50, 4], [20, 34, 7.6]] }], pools: [[6, 4, 17], [-52, -34, 12], [62, -40, 14]], pockets: [[22, 40, 15, 7.6], [-34, 46, 10, 3]] },
  vault: { name: 'The Drowned Vault', w: 160, h: 180, bio: 'vault', dark: .35, doors: { s: [0, 78] }, roads: [{ r: 9, w: 1.6, pts: [[0, 78, 4], [0, 50, 3], [-28, 30, 2.4], [-30, 2, 2], [0, -14, 2], [30, 4, 2], [30, 32, 2.4], [0, 50, 3]] }, { r: 9, w: 1.6, pts: [[0, -14, 2], [0, -50, 1.6]] }], pools: [[0, 16, 14], [-50, -30, 12], [50, -30, 12]], pockets: [[0, -56, 20, 1.6]] },
  spire: { name: 'The Carillon', w: 260, h: 200, bio: 'spire', dark: .15, doors: { s: [-90, 76] }, rooms: 1, roads: [{ r: 5, w: 2, pts: [[-90, 76, 2], [-90, 50, 2]] }], pools: [], pockets: [[-90, 48, 27, 2], [0, 48, 27, 2], [90, 48, 27, 2], [-60, -44, 27, 2], [50, -44, 34, 2]] },
};
// Ways in and out: [map, x, z] to [map, x, z, heading]
export const GATES = [
  { a: ['over', -387.5, 129], b: ['echo', 20, 84], ha: PIh(180), hb: PIh(0), kind: 'cave' }, { a: ['over', -397.5, 75], b: ['echo', -18, -84], ha: PIh(0), hb: PIh(180), kind: 'cave' },
  { a: ['over', -126, -405], b: ['deeps', -98, 14], ha: PIh(90), hb: PIh(-90), kind: 'cave' }, { a: ['over', -57, -438], b: ['deeps', 98, -22], ha: PIh(-90), hb: PIh(90), kind: 'cave' },
  { a: ['over', 515, -60], b: ['kettle', -78, 10], ha: PIh(90), hb: PIh(-90), kind: 'cave' }, { a: ['over', 112, 99], b: ['vault', 0, 78], ha: PIh(180), hb: PIh(0), kind: 'steps' }, { a: ['over', 0, 17.5], b: ['spire', -90, 76], ha: PIh(180), hb: PIh(0), kind: 'spire' },
  { a: ['spire', -108, 30], b: ['spire', -18, 64], ha: PIh(-135), hb: PIh(-45), kind: 'stair' }, { a: ['spire', 18, 30], b: ['spire', 72, 64], ha: PIh(135), hb: PIh(-45), kind: 'stair' }, { a: ['spire', 108, 30], b: ['spire', -78, -28], ha: PIh(135), hb: PIh(-45), kind: 'stair' }, { a: ['spire', -42, -62], b: ['spire', 26, -22], ha: PIh(135), hb: PIh(-45), kind: 'stair' },
];
function PIh(d) { return d * Math.PI / 180; }
// Houses: [what, dx, dz, facing in degrees (0 looks south), more]. kinds are in build.js. `in` is the room behind the door.
export const HOUSES = {
  lull: [['cottage', -20, -12, 20, { c: 0, in: 'home', id: 'home' }], ['way', 17, -17, -12, { in: 'way' }], ['foundry', 27, 10, -75, { in: 'foundry', id: 'foundry' }], ['cottage', -30, 10, 80, { c: 1, in: 'h1' }], ['cottage', -11, 26, 168, { c: 2, in: 'h2' }], ['cottage', 12, 27, 195, { c: 3 }], ['tower', 0, -27, 0, { id: 'bell', s: .8 }], ['well', 4, 5, 0]],
  fern: [['way', -18, -13, 30, { in: 'way' }], ['hall', 4, -25, 0, { id: 'bell', in: 'hall' }], ['treehouse', 25, 0, -80, { c: 1, in: 'h1' }], ['treehouse', -27, 8, 85, { c: 2, in: 'h2' }], ['cottage', 17, 21, 210, { c: 4 }], ['cottage', -15, 25, 165, { c: 5, in: 'h3' }], ['well', -2, 2, 0]],
  cob: [['hall', 0, -27, 0, { id: 'bell', in: 'hall' }], ['way', 21, -14, -30, { in: 'way' }], ['stonehouse', -23, -12, 45, { c: 0, in: 'h1' }], ['stonehouse', -28, 12, 88, { c: 1 }], ['stonehouse', 27, 9, -85, { c: 2, in: 'h2' }], ['stonehouse', 14, 27, 200, { c: 3, in: 'h3' }], ['stonehouse', -14, 27, 160, { c: 1 }], ['well', 3, 3, 0]],
  gull: [['hall', -6, -26, 0, { id: 'bell', in: 'hall' }], ['way', 17, -19, -25, { in: 'way' }], ['boathouse', -30, -8, 80, { c: 0, in: 'h1' }], ['boathouse', 28, 4, -80, { c: 1, in: 'h2' }], ['boathouse', 15, 25, 200, { c: 2 }], ['boathouse', -9, 27, 170, { c: 3, in: 'h3' }], ['light', -34, 20, 60, { id: 'light' }], ['well', 2, 0, 0]],
  wind: [['hall', 0, -26, 0, { id: 'bell', in: 'hall' }], ['way', -21, -12, 40, { in: 'way' }], ['mill', 24, -12, -35, { c: 0, in: 'h1' }], ['mill', -27, 13, 70, { c: 1 }], ['cottage', 24, 14, -100, { c: 6, in: 'h2' }], ['cottage', -5, 27, 180, { c: 7, in: 'h3' }], ['well', 0, 2, 0]],
  hoar: [['hall', 2, -25, 0, { id: 'bell', in: 'hall' }], ['way', -21, -12, 35, { in: 'way' }], ['chalet', 23, -8, -60, { c: 0, in: 'h1' }], ['chalet', -26, 12, 95, { c: 1, in: 'h2' }], ['chalet', 22, 17, -130, { c: 2 }], ['chalet', -4, 27, 180, { c: 3, in: 'h3' }], ['well', -1, 1, 0]],
  cop: [['hall', 0, -36, 0, { id: 'bell', in: 'hall', s: 1.15 }], ['way', -23, -24, 28, { in: 'way' }], ['townhouse', 20, -28, -18, { c: 0, in: 'h1' }], ['townhouse', 34, -14, -55, { c: 1 }], ['townhouse', 40, 6, -92, { c: 2, in: 'h2' }], ['townhouse', -38, -8, 75, { c: 3, in: 'h3' }], ['townhouse', -40, 13, 98, { c: 4 }], ['townhouse', -27, 31, 140, { c: 0, in: 'h4' }], ['shop', -6, 38, 180, { in: 'dept', id: 'dept' }], ['townhouse', 20, 34, 205, { c: 1 }], ['townhouse', 34, 24, 235, { c: 3 }], ['fountain', 0, 0, 0]],
  cin: [['hall', 2, -27, 0, { id: 'bell', in: 'hall' }], ['way', -21, -14, 38, { in: 'way' }], ['forge', 25, -10, -65, { c: 0, in: 'h1' }], ['stonehouse', -28, 12, 92, { c: 4, in: 'h2' }], ['stonehouse', 25, 15, -115, { c: 5 }], ['stonehouse', -6, 28, 178, { c: 4, in: 'h3' }], ['well', 1, 2, 0]],
  gloam: [['hall', 0, -26, 0, { id: 'bell', in: 'hall' }], ['way', 20, -14, -35, { in: 'way' }], ['crooked', -24, -11, 50, { c: 0, in: 'h1' }], ['crooked', -27, 13, 95, { c: 1 }], ['crooked', 27, 8, -88, { c: 2, in: 'h2' }], ['crooked', 9, 28, 190, { c: 3, in: 'h3' }], ['crooked', -11, 27, 165, { c: 1 }], ['well', 2, 2, 0]],
};
export const rad = (d) => d * Math.PI / 180;
// A smooth line through points
export function line(pts, step = 4) { const o = [], n = pts.length; for (let i = 0; i < n - 1; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)], m = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step)); for (let j = 0; j < m; j++) { const t = j / m, t2 = t * t, t3 = t2 * t; o.push([0, 1, 2].map((k) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3))); } } o.push(pts[n - 1].slice()); return o; }
for (const k in ROADS) ROADS[k].line = line(ROADS[k].pts);
for (const k in CAVES) for (const r of CAVES[k].roads) r.line = line(r.pts);
// Which place is this? A town, a road, an isle or open water.
export function areaAt(map, x, z) {
  if (map !== 'over') return { id: map, name: CAVES[map]?.name || '', bio: CAVES[map]?.bio || 'room', cave: 1 };
  let best = null, bd = 1e9; for (const k in TOWNS) { const t = TOWNS[k], d = Math.hypot(x - t.x, z - t.z) - t.r * .84; if (d < 0) return { id: k, name: t.name, sub: t.sub, bio: t.bio, town: 1 }; }
  for (const k in ROADS) { const r = ROADS[k]; for (const p of r.line) { const d = Math.hypot(x - p[0], z - p[1]) - r.r; if (d < bd) { bd = d; best = { id: k, name: r.name, bio: r.bio }; } } }
  for (const p of POCKETS) { const d = Math.hypot(x - p.x, z - p.z) - p.r; if (d < bd) { bd = d; const s = SPOTS[p.id] || ROADS[p.id]; best = { id: p.id, name: s.name, bio: s.bio }; } }
  if (bd > 9) { if (Math.hypot(x / 262, z / 206) < 1.02) return { id: 'mere', ...SPOTS.mere, water: 1 }; if (x < -560) return { id: 'sea', ...SPOTS.sea, water: 1 }; if (Math.hypot(x - TARN.x, z - TARN.z) < TARN.r + 4) return { id: 'tarnW', name: 'High Tarn', bio: 'tarn', water: 1 }; } return best;
}
