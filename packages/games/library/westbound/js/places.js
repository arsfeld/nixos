// How each place looks: its light at different hours, its ground, what stands near and far, what
// hangs over the road, and the line of its horizon.
// sky: [overhead, high, low, at the horizon]; lit and shade colour everything that faces to or from
// the light; night turns the lamps on; high is how far up the sun is.
const L = (sky, sun, lit, shade, high, night = 0, more) => ({ sky, sun, lit, shade, high, night, haze: sky[3], ...more });
export const LOOKS = {
  laurentides: {
    accent: ['#e8452c', '#1d5f66'], road: ['#5b5a6b', '#565466'], kerb: ['#fff3dc', '#d8402c'], line: '#fff3dc',
    lights: {
      day: L(['#1a6fc0', '#3f9ed8', '#98d4e0', '#f4efd0'], '#fffbe0', '#fff6e0', '#6f78a8', .34),
      gold: L(['#3a64b0', '#7fa8cc', '#ffd792', '#ffb765'], '#fff4c4', '#ffe2ae', '#7a5f90', .2, .1),
      dusk: L(['#2c2468', '#7c3d88', '#ea6658', '#ffb45e'], '#ffe08a', '#ffb08a', '#4c3a78', .07, .75) },
    ground: ['#8fa443', '#859a3d'], far: ['#b0913a', '#c0662e', '#7d9140'], amp: 26, water: { chance: .45, col: '#2f7fa8', from: 26 },
    near: [['maple', 5, ['#e0402a', '#f0782a', '#f7b02e', '#c92f3a']], ['birch', 2, ['#f7c63c', '#f0a030']], ['pine', 3, ['#1f5f50', '#2a6d55']], ['bush', 2, ['#d8602c', '#9a9a3a', '#c93a34']], ['rock', 1, ['#8f8c98']], ['cabin', .35], ['board', .3, ['#e8452c', '#1d5f66', '#f2a62e']]],
    far2: [['maple', 4, ['#d84a2c', '#ee8430', '#f0b038', '#b8323a']], ['pine', 4, ['#1f5f50', '#2a6d55']]], wet: [['pier', 1]], over: 'covered', every: 190,
    horizon: [['round', 3, '#4d6f8c', .55, .05, .09], ['round', 5, '#a5502f', .3, .03, .06], ['trees', 90, '#7a3f34', .18, .012, .03]], clouds: 7 },
  bayou: {
    accent: ['#7a3fa8', '#f0a63a'], road: ['#64606e', '#5f5b69'], kerb: ['#f7e3b0', '#6a3a94'], line: '#f7e3b0',
    lights: {
      day: L(['#1f8792', '#58b3a8', '#c4e0b4', '#f9f0c0'], '#fffbd8', '#fdf3cc', '#4f7488', .3),
      dusk: L(['#2c1d60', '#8a3c90', '#f26e74', '#ffc27a'], '#fff0a0', '#ffbf9c', '#4a3478', .07, .7),
      night: L(['#0b1038', '#182560', '#2f4a88', '#5f83a8'], '#f4f2dc', '#8fa6e0', '#20285c', .36, 1, { moon: 1 }) },
    ground: ['#5c8f50', '#558749'], far: ['#4a8258', '#5f9455', '#3f7a5a'], amp: 3, water: { chance: 1, col: '#3a7f80', from: 19, both: 1 },
    near: [['willow', 2.4, ['#4f8a4a', '#6b9c4c']], ['bush', 2, ['#4f8a4a', '#7aa648']], ['reeds', 4, ['#8fb04c', '#6f9a48']], ['shack', .4], ['board', .35, ['#7a3fa8', '#f0a63a', '#2f8f8a']], ['lamp', .5]],
    far2: [], wet: [['cypress', 7, ['#3f7a58', '#57905a', '#4f8a50']], ['reeds', 3, ['#8fb04c']], ['shack', .7]], over: 'truss', every: 170,
    horizon: [['trees', 46, '#3f6f74', .55, .03, .055], ['trees', 70, '#2f5f5c', .3, .016, .034]], clouds: 9, flies: 1 },
  yucatan: {
    accent: ['#ff4f79', '#12a5a8'], road: ['#a78f86', '#a08880'], kerb: ['#fff8e8', '#12a5a8'], line: '#fff8e8',
    lights: {
      day: L(['#0578c8', '#1fb0e2', '#86e2e4', '#fff5d2'], '#fffdf0', '#fff9e8', '#8a86b0', .36),
      gold: L(['#2f6fc0', '#74b8d8', '#ffdf9a', '#ffbf7a'], '#fff6cc', '#ffe6b4', '#8a6a98', .18, .1),
      dusk: L(['#34246c', '#b03f8c', '#ff7068', '#ffc078'], '#fff09a', '#ffb894', '#593878', .07, .75),
      night: L(['#0c1242', '#1f2f78', '#4a4f9c', '#9a78ac'], '#fbf3d8', '#94a2e4', '#252a64', .34, 1, { moon: 1 }) },
    ground: ['#e9cf92', '#e2c686'], far: ['#5cae62', '#48a05c', '#79b85e'], amp: 9, water: { chance: .5, col: '#22b8c0', from: 30 },
    near: [['palm', 4, ['#2f9a58', '#4aac54', '#2a8a5c']], ['agave', 3], ['casa', 1.3, ['#ffb52e', '#ff6f8a', '#3fa8d8', '#ff8a4a', '#7fc86a']], ['arches', .4, ['#ffc23a']], ['bush', 2, ['#3a9a54', '#ff5f92', '#f0509a']], ['board', .3, ['#ff4f79', '#12a5a8', '#ffb52e']]],
    far2: [['palm', 4, ['#2f9a58', '#4aac54']], ['bush', 3, ['#3a9a54', '#2f8a50']], ['pyramid', .16]], wet: [['palm', 1, ['#2f9a58']]], over: 'papel', every: 160,
    horizon: [['round', 4, '#3f9a8a', .5, .012, .03], ['trees', 80, '#2f8a5c', .26, .01, .026]], clouds: 8 },
  altiplano: {
    accent: ['#d8408a', '#2f74d6'], road: ['#7c7688', '#767082'], kerb: ['#ffffff', '#d8408a'], line: '#ffffff', mirror: 1,
    lights: {
      day: L(['#12329a', '#2a6ad8', '#8ac6f4', '#fdeaf0'], '#ffffff', '#ffffff', '#8c98cc', .36),
      dusk: L(['#2e226c', '#9c408e', '#ff7c8c', '#ffd6ac'], '#fff4b4', '#ffc4b4', '#5c4488', .08, .65),
      night: L(['#070b30', '#132060', '#3a4c9c', '#8f8cc0'], '#ffffff', '#a4b2f0', '#2a3070', .36, 1, { moon: 1, stars: 1 }) },
    ground: ['#f6f2f4', '#eeeaf0'], far: ['#f2eef2', '#e9e6f0', '#f6f2f4'], amp: 0, water: { chance: 0 },
    near: [['cardon', 2.6], ['salt', 3], ['rock', 1.4, ['#a5604a', '#8a5444']], ['lodge', .25], ['wiphala', .5], ['board', .35, ['#d8408a', '#2f74d6', '#ffb52e']]],
    far2: [['salt', 3], ['flock', 3], ['cardon', .6]], wet: [], over: 'saltarch', every: 200,
    horizon: [['cone', 3, '#7a6a9c', .5, .05, .13], ['round', 4, '#a5708a', .38, .014, .034]], clouds: 5 },
  mekong: {
    accent: ['#e8402f', '#1f8f6a'], road: ['#5a6068', '#555b63'], kerb: ['#ffe9a8', '#e8402f'], line: '#ffe9a8',
    lights: {
      day: L(['#188c9c', '#5cbcaa', '#cfe8b4', '#fdf4cc'], '#fffde0', '#fffbe0', '#568890', .32),
      rain: L(['#3f5f70', '#5f8488', '#93b0a4', '#c6d4bc'], '#e8eed8', '#dce6d4', '#4c6a78', .4, .55, { dull: 1 }),
      dusk: L(['#2b2468', '#8c3f8a', '#f56a5c', '#ffc06a'], '#fff0a0', '#ffbe94', '#4c3878', .07, .8),
      night: L(['#0c0f38', '#22205f', '#5a2f78', '#b05a74'], '#fff0d0', '#a49ae0', '#28245c', .34, 1, { moon: 1 }) },
    ground: ['#6cb552', '#64ac4b'], far: ['#7fc652', '#5fb050', '#9ad05c'], amp: 6, water: { chance: .7, col: '#5fa8a0', from: 22 },
    near: [['bamboo', 3, ['#5fae48', '#86c24e']], ['banana', 3, ['#4aac4a', '#6cc050']], ['shop', 1.2, ['#ffd06a', '#7fc8b4', '#f29a7a', '#f6e6c0']], ['hut', .8], ['bush', 1.4, ['#4aa44a', '#ff6a5a']], ['board', .3, ['#e8402f', '#1f8f6a', '#ffb52e']], ['lamp', .5]],
    far2: [['banana', 3, ['#4aac4a', '#6cc050']], ['bamboo', 2, ['#5fae48', '#86c24e']], ['karst', .6], ['hut', .5]], wet: [['sampan', 1.2], ['karst', .5], ['hut', .4]], over: 'lanterns', every: 130,
    horizon: [['karst', 14, '#5f9a9c', .58, .03, .11], ['karst', 18, '#4a8a80', .4, .02, .065], ['trees', 90, '#3f8f5c', .22, .008, .02]], clouds: 7 },
  samarkand: {
    accent: ['#1f9fb0', '#e0782c'], road: ['#85706e', '#7f6a68'], kerb: ['#fff0cc', '#1f8fb8'], line: '#fff0cc',
    lights: {
      day: L(['#1466b8', '#48a4d4', '#b8dccc', '#ffecc0'], '#fffbe4', '#fff4d8', '#86789c', .35),
      gold: L(['#4a62a8', '#a8a0b4', '#ffcf86', '#ffa658'], '#fff4c0', '#ffdca4', '#845f88', .18, .1),
      dusk: L(['#2c2160', '#8a3a7c', '#f2654c', '#ffb85a'], '#ffec8c', '#ffb184', '#503468', .07, .75),
      night: L(['#0a1040', '#183078', '#2c6a9c', '#70a8ac'], '#fff8dc', '#90b0ec', '#20306c', .36, 1, { moon: 1, stars: 1 }) },
    ground: ['#e6b06c', '#dfa862'], far: ['#eab872', '#dca05a', '#f0c484'], amp: 20, water: { chance: 0 },
    near: [['poplar', 4, ['#6f9a4a', '#8fae4c', '#5a8a4c']], ['mudhouse', 1.3, ['#e6c08a', '#dcae74', '#f0d09c']], ['bush', 1.6, ['#a0a050', '#c0894a']], ['yurt', .7], ['camel', .9], ['rock', 1, ['#c98a5a']], ['board', .3, ['#1f9fb0', '#e0782c', '#2a63b8']], ['lamp', .4]],
    far2: [['dome', .5], ['minaret', .6], ['mudhouse', 2, ['#e6c08a', '#dcae74']], ['poplar', 3, ['#6f9a4a', '#8fae4c']], ['rock', 1, ['#c98a5a']]], wet: [], over: 'portal', every: 210,
    horizon: [['peak', 11, '#8a90b8', .55, .04, .1], ['dune', 5, '#d08a58', .36, .018, .05], ['city', 16, '#b87a58', .24, .01, .04]], clouds: 4 },
  lofoten: {
    accent: ['#d8382e', '#2b5fa8'], road: ['#5f6a80', '#59647a'], kerb: ['#ffffff', '#d8382e'], line: '#ffe28a',
    lights: {
      day: L(['#2f62b0', '#6fa6dc', '#c4dcec', '#ffe6d8'], '#fff8e8', '#ffffff', '#8098cc', .16),
      dusk: L(['#1f2468', '#5f4a98', '#e0788c', '#ffc8a0'], '#fff0c0', '#ffd0c4', '#5060a8', .06, .7),
      night: L(['#050c30', '#0c2450', '#1a4a70', '#3f7f90'], '#f0fff8', '#98c8e8', '#28407c', .3, 1, { moon: 1, aurora: 1, stars: 1 }) },
    ground: ['#f2f6fd', '#e9eff9'], far: ['#eaf1fb', '#dde8f6', '#f2f6fd'], amp: 16, water: { chance: 1, col: '#1f4f78', from: 20 },
    near: [['spruce', 4], ['rorbu', 1], ['rack', .8], ['rock', 1.6, ['#6a7892', '#5d6b86']], ['bush', 1, ['#dfe9f8']], ['board', .3, ['#d8382e', '#2b5fa8', '#ffb52e']], ['lamp', .7]],
    far2: [['spruce', 4], ['peak', .35], ['rorbu', .5]], wet: [['rorbu', 2], ['boat', 1.4], ['light', .25], ['peak', .18]], over: 'snowshed', every: 180,
    horizon: [['peak', 13, '#6f88b4', .5, .06, .17], ['peak', 17, '#54709c', .34, .03, .085]], clouds: 5 },
  alentejo: {
    accent: ['#2b5fc0', '#f2b632'], road: ['#7c6a72', '#76646c'], kerb: ['#fffaf0', '#2b5fc0'], line: '#fffaf0',
    lights: {
      day: L(['#1462c4', '#48a0e0', '#b4dce4', '#fff2c8'], '#fffce8', '#fff8e0', '#8478a8', .36),
      gold: L(['#4462b4', '#9aa8c8', '#ffd488', '#ffae5c'], '#fff6c8', '#ffdfa4', '#865f8c', .18, .1),
      dusk: L(['#2a2a78', '#b03c78', '#ff6644', '#ffc448'], '#fff08c', '#ffb07c', '#56346c', .08, .65) },
    ground: ['#eec052', '#e6b748'], far: ['#f2c85c', '#dcae48', '#c8b050'], amp: 24, water: { chance: .3, col: '#2f78b0', from: 34 },
    near: [['corkoak', 4, ['#4f7a42', '#5f8a48', '#44704a']], ['hay', 2], ['monte', .8, ['#2f6fc8', '#f2b632']], ['poppies', 3], ['bush', 1.2, ['#7a8f48', '#a8a050']], ['menhir', .35], ['board', .3, ['#2b5fc0', '#f2b632', '#ff6644']]],
    far2: [['corkoak', 5, ['#4f7a42', '#5f8a48']], ['hay', 2], ['monte', .6, ['#2f6fc8', '#f2b632']], ['windmill', .5], ['castle', .12]], wet: [], over: 'aqueduct', every: 200,
    horizon: [['round', 5, '#8a7a9c', .5, .03, .06], ['round', 7, '#c08a4a', .32, .018, .038], ['trees', 60, '#7a7a48', .2, .005, .018]], clouds: 6 },
};
