// The Kanto region of Pokébell: Pallet Town in the south-west, Viridian and Pewter up the west
// side, Cerulean in the north, Vermilion on the coast, Celadon and Saffron in the middle,
// Lavender and Fuchsia to the east, Cinnabar in the south-west sea, and the Indigo Plateau
// beyond Route 23. Metres; x is east, z is south, water is at y = 0.
// tools/pokebell-bake.mjs turns this into ground, paths and woods (world/*.bin): bake after any change.
export const TOWNS = {
  lull: { name: 'Pallet Town', x: -500, z: 430, r: 42, h: 2.2, bio: 'meadow', sub: 'where every journey begins', el: 'leaf' },
  gloam: { name: 'Viridian City', x: -500, z: 260, r: 42, h: 6, bio: 'wood', sub: 'the green city on Route 1', el: 'stone' },
  fern: { name: 'Pewter City', x: -500, z: 20, r: 40, h: 12, bio: 'stone', sub: 'the city of stone', el: 'stone' },
  cob: { name: 'Cerulean City', x: -80, z: -250, r: 42, h: 4, bio: 'coast', sub: 'a city of water and capes', el: 'tide' },
  gull: { name: 'Vermilion City', x: 90, z: 270, r: 44, h: 2, bio: 'coast', sub: 'the harbour city', el: 'spark' },
  wind: { name: 'Celadon City', x: -210, z: 40, r: 48, h: 6, bio: 'city', sub: 'the city of rainbow dreams', el: 'leaf' },
  hoar: { name: 'Fuchsia City', x: 280, z: 420, r: 42, h: 4, bio: 'wood', sub: 'the city of the Safari Zone', el: 'bane' },
  cop: { name: 'Saffron City', x: 90, z: 40, r: 48, h: 10, bio: 'city', sub: 'the golden heart of Kanto', el: 'chime' },
  cin: { name: 'Cinnabar Island', x: -360, z: 480, r: 36, h: 16, bio: 'ash', sub: 'the island of fire', el: 'ember' },
  lavender: { name: 'Lavender Town', x: 370, z: 40, r: 36, h: 6, bio: 'gloam', sub: 'where the Pokémon Tower keeps its silence', el: 'gloam' },
};
// Ways between: centre line [x, z, height], how wide the open ground is (r), how wide the path (w, 0 for none)
export const ROADS = {
  puddle: { name: 'Route 1', bio: 'meadow', r: 17, w: 2, pts: [[-500, 392, 2.2], [-486, 356, 2.4], [-514, 314, 3], [-500, 282, 5.6]] },
  dapple: { name: 'Route 2 · Viridian Forest', bio: 'wood', r: 18, w: 1.8, pts: [[-500, 248, 6], [-472, 210, 5.4], [-460, 162, 6], [-492, 118, 7], [-472, 78, 8], [-498, 48, 10], [-500, 32, 12]] },
  dappleN: { name: 'Viridian Forest', bio: 'wood', r: 14, w: 1, pts: [[-472, 210, 5.4], [-432, 192, 5.2], [-412, 154, 5.8], [-460, 162, 6]] },
  dappleS: { name: 'Viridian Forest', bio: 'wood', r: 14, w: 1, pts: [[-492, 118, 7], [-452, 108, 6.8], [-420, 78, 7.4], [-472, 78, 8]] },
  thorn: { name: 'Route 3', bio: 'stone', r: 14, w: 1.8, pts: [[-500, 12, 12], [-466, -10, 14], [-428, -36, 18], [-388, -62, 22], [-348, -92, 25], [-316, -114, 26], [-292, -126, 26]] },
  north: { name: 'Route 4', bio: 'stone', r: 15, w: 2, pts: [[-172, -174, 24], [-150, -195, 22], [-130, -220, 12], [-92, -248, 4]] },
  ferry: { name: 'Route 24 · 25', bio: 'coast', r: 15, w: 1.6, pts: [[-80, -250, 4], [-40, -286, 4.5], [10, -310, 4], [60, -330, 3], [105, -350, 1.8], [132, -356, 1.2]] },
  crag: { name: 'Route 5 · Route 6', bio: 'meadow', r: 15, w: 2, pts: [[-80, -250, 4], [-50, -225, 5], [-20, -180, 6], [10, -120, 7], [45, -65, 8], [72, -10, 9], [82, 20, 10], [86, 80, 9], [84, 140, 7], [82, 190, 5], [88, 240, 3]] },
  shell: { name: 'Route 11', bio: 'coast', r: 17, w: 1.6, pts: [[90, 270, 2], [130, 262, 2], [170, 238, 1.6], [196, 200, 1.2], [205, 160, .8]] },
  lark: { name: 'Route 7', bio: 'meadow', r: 17, w: 1.9, pts: [[90, 270, 2], [140, 235, 3], [168, 190, 3.5], [160, 130, 4], [140, 86, 6], [118, 52, 9], [90, 40, 10], [40, 38, 10], [-20, 42, 9], [-80, 38, 8], [-140, 32, 7], [-190, 40, 6]] },
  larkS: { name: 'Route 7', bio: 'meadow', r: 15, w: 1, pts: [[160, 130, 4], [200, 125, 4.5], [215, 90, 6], [140, 86, 6]] },
  tarnW: { name: 'Route 16', bio: 'meadow', r: 16, w: 2, pts: [[-210, 40, 6], [-260, 42, 6], [-310, 32, 8], [-350, 30, 10]] },
  tarnE: { name: 'Cycling Road (Route 17)', bio: 'meadow', r: 15, w: 2, pts: [[-350, 30, 10], [-350, 130, 8], [-340, 240, 6], [-320, 330, 5], [-260, 362, 4], [-180, 370, 4], [-80, 358, 4], [20, 350, 4], [100, 360, 4]] },
  hoarW: { name: 'Route 18', bio: 'meadow', r: 16, w: 2, pts: [[100, 360, 4], [150, 380, 4], [200, 398, 4], [245, 412, 4]] },
  brow: { name: 'Safari Zone', bio: 'wood', r: 18, w: 1.6, pts: [[280, 420, 5], [320, 430, 4], [365, 445, 3.5], [410, 452, 3.2], [450, 425, 3.6], [462, 390, 4]] },
  r9: { name: 'Route 9', bio: 'stone', r: 15, w: 1.8, pts: [[-80, -250, 4], [-30, -275, 5], [20, -290, 9], [70, -275, 13], [120, -248, 14], [160, -212, 14]] },
  r10: { name: 'Route 10', bio: 'stone', r: 16, w: 1.8, pts: [[247, -193, 14], [270, -170, 13], [292, -132, 11], [322, -92, 9], [348, -40, 8], [362, 8, 7]] },
  melt: { name: 'Route 12 · 13 · 14 · 15 · Route 8', bio: 'wood', r: 18, w: 1.8, pts: [[280, 420, 4], [315, 395, 4], [350, 355, 4.5], [365, 300, 5], [360, 240, 6], [368, 180, 6], [355, 120, 7], [362, 70, 8], [350, 40, 8], [300, 35, 8], [240, 38, 8], [180, 42, 8], [130, 40, 10], [95, 40, 10]] },
  works: { name: 'Silph Co.', bio: 'city', r: 16, w: 2, pts: [[90, 40, 10], [135, 52, 10], [172, 72, 12], [192, 92, 14]] },
  ash: { name: 'Route 19 · 20', bio: 'coast', r: 17, w: 2, pts: [[90, 40, 10], [88, 100, 9], [90, 170, 7], [70, 240, 5], [20, 300, 4], [-50, 340, 4], [-110, 375, 3], [-160, 420, 2], [-190, 455, 4], [-240, 470, 8], [-290, 478, 12], [-330, 480, 16]] },
  kettle: { name: 'Victory Road', bio: 'stone', r: 14, w: 1.6, pts: [[-548, -268, 12], [-560, -256, 14], [-575, -245, 16]] },
  scorch: { name: 'Route 21', bio: 'coast', r: 16, w: 1.8, pts: [[-360, 465, 16], [-410, 495, 8], [-470, 515, 4], [-515, 485, 3], [-522, 452, 2.6]] },
  scorchE: { name: 'Route 21', bio: 'coast', r: 16, w: 1.8, pts: [[-410, 495, 8], [-450, 528, 4], [-495, 542, 3], [-520, 522, 3]] },
  mourn: { name: 'Route 21', bio: 'coast', r: 16, w: 1.4, pts: [[-470, 515, 4], [-430, 538, 2], [-390, 548, 1.5], [-356, 512, 2]] },
  mournE: { name: 'Route 21', bio: 'coast', r: 14, w: 1, pts: [[-430, 538, 2], [-400, 512, 2.4], [-356, 512, 2]] },
  toll: { name: 'Route 22 · 23', bio: 'stone', r: 17, w: 2, pts: [[-500, 238, 6], [-560, 205, 10], [-592, 140, 16], [-594, 40, 22], [-588, -70, 30], [-574, -170, 28], [-562, -215, 20], [-548, -270, 12], [-540, -306, 4]] },
  spit: { name: 'Pallet Shore', bio: 'coast', r: 14, w: 1.4, pts: [[-500, 440, 2], [-470, 455, 1.4], [-440, 468, 1], [-400, 480, .9]] },
};
// Open ground off the roads
export const POCKETS = [
  { id: 'puddle', x: -466, z: 348, r: 15, h: 2.4 }, { id: 'puddle', x: -490, z: 330, r: 13, h: 3 },
  { id: 'dappleN', x: -430, z: 185, r: 13, h: 5.4 }, { id: 'dappleS', x: -438, z: 104, r: 13, h: 6.8 },
  { id: 'thorn', x: -412, z: -48, r: 14, h: 19 }, { id: 'north', x: -138, z: -198, r: 13, h: 22 },
  { id: 'crag', x: 35, z: -85, r: 14, h: 8 }, { id: 'crag', x: 74, z: 110, r: 13, h: 7 },
  { id: 'shell', x: 192, z: 192, r: 15, h: 1 }, { id: 'ferry', x: 118, z: -344, r: 14, h: 1.4 },
  { id: 'lark', x: 155, z: 155, r: 13, h: 4 }, { id: 'larkS', x: 204, z: 104, r: 13, h: 5 },
  { id: 'tarnW', x: -330, z: 26, r: 13, h: 9 }, { id: 'tarnE', x: -338, z: 275, r: 14, h: 5 },
  { id: 'hoarW', x: 162, z: 382, r: 13, h: 4 }, { id: 'brow', x: 420, z: 438, r: 18, h: 3.2 },
  { id: 'melt', x: 355, z: 210, r: 13, h: 6 }, { id: 'melt', x: 365, z: 92, r: 12, h: 7 },
  { id: 'works', x: 182, z: 82, r: 13, h: 13 },
  { id: 'ash', x: 10, z: 305, r: 13, h: 5 }, { id: 'ash', x: -255, z: 468, r: 12, h: 9 },
  { id: 'cove', x: -160, z: 430, r: 24, h: 1.4 }, { id: 'cradle', x: 440, z: 448, r: 16, h: 3.6 },
  { id: 'scorch', x: -440, z: 502, r: 13, h: 3 }, { id: 'scorchE', x: -480, z: 536, r: 12, h: 4 },
  { id: 'mourn', x: -410, z: 527, r: 11, h: 2 }, { id: 'mournE', x: -385, z: 512, r: 10, h: 2 },
  { id: 'toll', x: -590, z: 80, r: 13, h: 24 }, { id: 'toll', x: -565, z: -190, r: 13, h: 28 },
  { id: 'spit', x: -440, z: 468, r: 12, h: 1 }, { id: 'r9', x: 100, z: -264, r: 13, h: 12 },
  { id: 'r10', x: 300, z: -130, r: 13, h: 10 }, { id: 'power', x: 340, z: -92, r: 14, h: 9 },
  { id: 'swan', x: 132, z: -356, r: 15, h: 1.1 }, { id: 'vaultI', x: -110, z: 398, r: 12, h: 2 },
  { id: 'gannet', x: -210, z: 438, r: 12, h: 1.8 }, { id: 'isle', x: -540, z: -390, r: 40, h: 2 },
];
export const SPOTS = {
  isle: { name: 'Indigo Plateau', bio: 'stone' }, swan: { name: 'Cerulean Cape', bio: 'coast' }, cradle: { name: 'Safari Zone', bio: 'wood' },
  vaultI: { name: 'Seafoam Shoals', bio: 'coast' }, cove: { name: 'Seafoam Islands', bio: 'coast' }, gannet: { name: 'Seafoam Rocks', bio: 'coast' },
  power: { name: 'Power Plant', bio: 'stone' }, mere: { name: 'Kanto Sea', bio: 'coast' }, sea: { name: 'Kanto Sea', bio: 'coast' },
};
// The lake and the isle of the Indigo Plateau at the top of Route 23
export const PLATEAU = { x: -540, z: -390, bridgeX: -540, bridgeZ0: -312, bridgeZ1: -352, gateX: -540, gateZ: -372.5 };
export const TARN = { x: -540, z: -390, r: 80, y: 0 };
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
  echo: { name: 'Mt. Moon', w: 160, h: 200, bio: 'cave', dark: 1, doors: { s: [20, 84], n: [-18, -84] }, roads: [{ r: 9, w: 1.5, pts: [[20, 84, 2], [18, 58, 2], [-14, 46, 2.6], [-34, 22, 3.4], [-8, 4, 3], [26, -6, 2.6], [38, -36, 3], [8, -50, 3.6], [-18, -66, 4], [-18, -84, 4]] }, { r: 7, w: 0, pts: [[-34, 22, 3.4], [-54, -6, 4], [-44, -36, 4.4], [-18, -66, 4]] }, { r: 8, w: 0, pts: [[18, 58, 2], [48, 44, 2.4], [56, 20, 2.6]] }], pools: [[40, 30, 7]], pockets: [[56, 20, 11, 2.6], [-8, 4, 13, 3], [-52, -14, 11, 4]] },
  deeps: { name: 'Rock Tunnel', w: 220, h: 160, bio: 'crystal', dark: .7, doors: { w: [-98, 14], e: [98, -22] }, roads: [{ r: 10, w: 1.5, pts: [[-98, 14, 2], [-70, 20, 2], [-46, -4, 3], [-18, -20, 4], [10, 2, 4], [34, 26, 4.6], [62, 8, 5], [74, -20, 5.6], [98, -22, 6]] }, { r: 8, w: 0, pts: [[-46, -4, 3], [-52, -40, 2.4], [-14, -56, 3], [22, -44, 4], [40, -20, 4.6], [62, 8, 5]] }, { r: 8, w: 0, pts: [[10, 2, 4], [-10, 36, 3], [-44, 52, 2.6]] }], pools: [[-16, 42, 8], [14, -50, 7]], pockets: [[-44, 52, 13, 2.6], [10, 2, 14, 4], [-14, -56, 11, 3]] },
  kettle: { name: 'Victory Road', w: 180, h: 160, bio: 'magma', dark: .25, lava: 1, doors: { w: [-78, 10] }, roads: [{ r: 9, w: 1.4, pts: [[-78, 10, 3], [-48, 14, 3], [-26, -14, 4], [4, -30, 5], [36, -18, 6], [44, 14, 7], [20, 34, 7.6]] }, { r: 7, w: 0, pts: [[-48, 14, 3], [-34, 44, 3], [-2, 50, 4], [20, 34, 7.6]] }], pools: [[6, 4, 17], [-52, -34, 12], [62, -40, 14]], pockets: [[22, 40, 15, 7.6], [-34, 46, 10, 3]] },
  vault: { name: 'Seafoam Islands', w: 160, h: 180, bio: 'vault', dark: .35, doors: { s: [0, 78] }, roads: [{ r: 9, w: 1.6, pts: [[0, 78, 4], [0, 50, 3], [-28, 30, 2.4], [-30, 2, 2], [0, -14, 2], [30, 4, 2], [30, 32, 2.4], [0, 50, 3]] }, { r: 9, w: 1.6, pts: [[0, -14, 2], [0, -50, 1.6]] }], pools: [[0, 16, 14], [-50, -30, 12], [50, -30, 12]], pockets: [[0, -56, 20, 1.6]] },
  diglett: { name: "Diglett's Cave", w: 180, h: 120, bio: 'cave', dark: .55, doors: { w: [-78, 0], e: [78, 0] }, roads: [{ r: 9, w: 1.5, pts: [[-78, 0, 2], [-40, 6, 2.2], [0, 0, 2.4], [40, -6, 2.4], [78, 0, 2.6]] }], pools: [], pockets: [[0, 0, 14, 2.4], [-52, 26, 9, 2.2], [52, -26, 9, 2.4]] },
  cerulean: { name: 'Cerulean Cave', w: 180, h: 180, bio: 'crystal', dark: .45, doors: { s: [0, 86] }, roads: [{ r: 9, w: 1.6, pts: [[0, 86, 3], [0, 58, 3], [-34, 34, 2.6], [-36, 0, 2.2], [0, -20, 2], [36, 4, 2.2], [36, 36, 2.6], [0, 58, 3]] }, { r: 9, w: 1.6, pts: [[0, -20, 2], [0, -58, 1.5]] }], pools: [[0, 12, 15], [-56, -32, 12], [56, -32, 12]], pockets: [[0, -62, 22, 1.5]] },
  spire: { name: 'Indigo Plateau', w: 260, h: 200, bio: 'spire', dark: .15, doors: { s: [-90, 76] }, rooms: 1, roads: [{ r: 5, w: 2, pts: [[-90, 76, 2], [-90, 50, 2]] }], pools: [], pockets: [[-90, 48, 27, 2], [0, 48, 27, 2], [90, 48, 27, 2], [-60, -44, 27, 2], [50, -44, 34, 2]] },
};
// Ways in and out: [map, x, z] to [map, x, z, heading]
export const GATES = [
  { a: ['over', -292, -126], b: ['echo', 20, 84], ha: PIh(180), hb: PIh(0), kind: 'cave' }, { a: ['over', -172, -174], b: ['echo', -18, -84], ha: PIh(0), hb: PIh(180), kind: 'cave' },
  { a: ['over', 160, -212], b: ['deeps', -98, 14], ha: PIh(90), hb: PIh(-90), kind: 'cave' }, { a: ['over', 247, -193], b: ['deeps', 98, -22], ha: PIh(-90), hb: PIh(90), kind: 'cave' },
  { a: ['over', -577, -243], b: ['kettle', -78, 10], ha: PIh(90), hb: PIh(-90), kind: 'cave' },
  { a: ['over', -160, 452], b: ['vault', 0, 78], ha: PIh(180), hb: PIh(0), kind: 'cave' },
  { a: ['over', -140, -210], b: ['cerulean', 0, 86], ha: PIh(180), hb: PIh(0), kind: 'cave' },
  { a: ['over', -444, 178], b: ['diglett', -78, 0], ha: PIh(90), hb: PIh(-90), kind: 'cave' }, { a: ['over', 178, 228], b: ['diglett', 78, 0], ha: PIh(-90), hb: PIh(90), kind: 'cave' },
  { a: ['over', -540, -372.5], b: ['spire', -90, 76], ha: PIh(180), hb: PIh(0), kind: 'spire' },
  { a: ['spire', -108, 30], b: ['spire', -18, 64], ha: PIh(-135), hb: PIh(-45), kind: 'stair' }, { a: ['spire', 18, 30], b: ['spire', 72, 64], ha: PIh(135), hb: PIh(-45), kind: 'stair' }, { a: ['spire', 108, 30], b: ['spire', -78, -28], ha: PIh(135), hb: PIh(-45), kind: 'stair' }, { a: ['spire', -42, -62], b: ['spire', 26, -22], ha: PIh(135), hb: PIh(-45), kind: 'stair' },
];
function PIh(d) { return d * Math.PI / 180; }
// Houses: [what, dx, dz, facing in degrees (0 looks south), more]. kinds are in build.js. `in` is the room behind the door.
export const HOUSES = {
  lull: [['cottage', -18, -10, 20, { c: 0, in: 'home', id: 'home' }], ['foundry', 22, 8, -75, { in: 'foundry', id: 'foundry' }], ['cottage', -28, 12, 80, { c: 1, in: 'h1' }], ['cottage', 10, 28, 185, { c: 2, in: 'h2' }], ['well', 3, -4, 0]],
  gloam: [['hall', -24, -24, 0, { id: 'bell', in: 'hall' }], ['way', 22, -22, -25, { in: 'way' }], ['crooked', 24, 8, -80, { c: 0, in: 'h1' }], ['crooked', -26, 10, 85, { c: 1, in: 'h2' }], ['townhouse', 14, 30, 190, { c: 2, in: 'h3' }], ['crooked', -16, 30, 170, { c: 3 }], ['well', -2, 2, 0]],
  fern: [['hall', 2, -24, 0, { id: 'bell', in: 'hall' }], ['way', -18, -13, 30, { in: 'way' }], ['stonehouse', 23, -8, -62, { c: 0, in: 'h1' }], ['stonehouse', -24, 12, 88, { c: 1, in: 'h2' }], ['stonehouse', 22, 16, -115, { c: 2, in: 'h3' }], ['well', -2, 2, 0]],
  cob: [['hall', 0, -26, 0, { id: 'bell', in: 'hall' }], ['way', -21, -22, 35, { in: 'way' }], ['boathouse', -30, 6, 85, { c: 0, in: 'h1' }], ['boathouse', -12, -10, -70, { c: 1, in: 'h2' }], ['boathouse', 12, 30, 195, { c: 2, in: 'h3' }], ['fountain', -8, 20, 0]],
  gull: [['hall', -26, 4, 0, { id: 'bell', in: 'hall' }], ['way', 24, 8, -90, { in: 'way' }], ['boathouse', -26, 30, 165, { c: 0, in: 'h1' }], ['boathouse', 26, 30, 195, { c: 1, in: 'h2' }], ['boathouse', 0, 34, 180, { c: 2, in: 'h3' }], ['light', -28, 18, 80, { id: 'light' }], ['well', 14, -16, 0]],
  wind: [['hall', 0, -32, 0, { id: 'bell', in: 'hall' }], ['way', -24, -22, 35, { in: 'way' }], ['shop', 0, 34, 180, { in: 'dept', id: 'dept' }], ['townhouse', 26, -20, -30, { c: 0, in: 'h1' }], ['townhouse', 38, -14, -70, { c: 1, in: 'h2' }], ['townhouse', -36, -18, 70, { c: 2, in: 'h3' }], ['townhouse', 24, 22, 210, { c: 3 }], ['fountain', -14, 18, 0]],
  hoar: [['hall', 2, -26, 0, { id: 'bell', in: 'hall' }], ['way', -20, -13, 35, { in: 'way' }], ['cottage', -26, 10, 95, { c: 0, in: 'h1' }], ['cottage', 22, 18, -130, { c: 1, in: 'h2' }], ['stonehouse', 14, 30, 195, { c: 2, in: 'h3' }], ['well', -12, 24, 0]],
  cop: [['hall', 0, -34, 0, { id: 'bell', in: 'hall', s: 1.15 }], ['way', -24, -22, 28, { in: 'way' }], ['townhouse', 22, -26, -18, { c: 0, in: 'h1' }], ['townhouse', 36, -8, -55, { c: 1, in: 'h2' }], ['townhouse', 14, -38, 190, { c: 2, in: 'h3' }], ['townhouse', -36, 20, 95, { c: 3, in: 'h4' }], ['shop', -12, 30, 180, { in: 'silph', id: 'silph', s: .85 }], ['townhouse', 22, 30, 205, { c: 1 }], ['fountain', 38, -28, 0]],
  cin: [['hall', 2, -24, 0, { id: 'bell', in: 'hall' }], ['way', -20, -12, 38, { in: 'way' }], ['forge', 22, -8, -65, { c: 0, in: 'h1' }], ['stonehouse', -24, 12, 92, { c: 4, in: 'h2' }], ['stonehouse', 22, 16, -115, { c: 5, in: 'h3' }], ['well', -8, 14, 0]],
  lavender: [['tower', 0, -24, 0, { id: 'bell', s: .9 }], ['way', -20, -10, 35, { in: 'way' }], ['crooked', 22, -8, -65, { c: 0, in: 'h1' }], ['crooked', -22, 14, 95, { c: 1, in: 'h2' }], ['cottage', 20, 18, -130, { c: 2, in: 'h3' }], ['well', 2, 2, 0]],
};
export const rad = (d) => d * Math.PI / 180;
// A smooth line through points
export function line(pts, step = 4) { const o = [], n = pts.length; for (let i = 0; i < n - 1; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)], m = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step)); for (let j = 0; j < m; j++) { const t = j / m, t2 = t * t, t3 = t2 * t; o.push([0, 1, 2].map((k) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3))); } } o.push(pts[n - 1].slice()); return o; }
for (const k in ROADS) ROADS[k].line = line(ROADS[k].pts);
for (const k in CAVES) for (const r of CAVES[k].roads) r.line = line(r.pts);
// Which place is this? A town, a road, a spot or open water.
export function areaAt(map, x, z) {
  if (map !== 'over') return { id: map, name: CAVES[map]?.name || '', bio: CAVES[map]?.bio || 'room', cave: 1 };
  let best = null, bd = 1e9; for (const k in TOWNS) { const t = TOWNS[k], d = Math.hypot(x - t.x, z - t.z) - t.r * .84; if (d < 0) return { id: k, name: t.name, sub: t.sub, bio: t.bio, town: 1 }; }
  for (const k in ROADS) { const r = ROADS[k]; for (const p of r.line) { const d = Math.hypot(x - p[0], z - p[1]) - r.r; if (d < bd) { bd = d; best = { id: k, name: r.name, bio: r.bio }; } } }
  for (const p of POCKETS) { const d = Math.hypot(x - p.x, z - p.z) - p.r; if (d < bd) { bd = d; const s = SPOTS[p.id] || ROADS[p.id]; best = { id: p.id, name: s?.name || '', bio: s?.bio || 'meadow' }; } }
  if (bd > 9) { if (Math.hypot(x - TARN.x, z - TARN.z) < TARN.r + 4) return { id: 'indigoLake', name: 'Lake of Indigo', bio: 'coast', water: 1 }; if (z > 500 || x > 585) return { id: 'sea', ...SPOTS.sea, water: 1 }; }
  return best;
}
