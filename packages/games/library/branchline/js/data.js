// What the railway carries, who makes it, who wants it, what pulls it, and the regions. Places are
// saved by position in a region's list, so only ever add to the end of one.
export const CARGO = {
  people: { name: 'People', rate: 3.3, quick: 1, color: '#f4ead2' },
  coal: { name: 'Coal', rate: 3.5, color: '#2b2b33' },
  ore: { name: 'Iron ore', rate: 3.6, color: '#b5532f' },
  steel: { name: 'Steel', rate: 4.1, color: '#7f97ad' },
  logs: { name: 'Logs', rate: 3.5, color: '#a5703f' },
  lumber: { name: 'Lumber', rate: 3.9, color: '#dfb06a' },
  grain: { name: 'Grain', rate: 3.6, color: '#e3b93c' },
  food: { name: 'Food', rate: 4.2, quick: .6, color: '#d8604a' },
  oil: { name: 'Oil', rate: 3.7, color: '#3c3a52' },
  fuel: { name: 'Fuel', rate: 4.1, color: '#cf4436' },
  goods: { name: 'Goods', rate: 4.8, quick: .5, color: '#3f8f86' },
};
export const C = Object.keys(CARGO);

// out: units a month. A works turns what it is brought into something worth more.
export const KINDS = {
  town: { takes: ['people', 'food', 'lumber', 'goods', 'fuel'] },
  mine: { name: 'Coal mine', makes: 'coal', out: 95 },
  power: { name: 'Power station', takes: ['coal'] },
  pit: { name: 'Iron mine', makes: 'ore', out: 90 },
  steelworks: { name: 'Steelworks', takes: ['ore', 'coal'], makes: 'steel', each: .6 },
  factory: { name: 'Factory', takes: ['steel'], makes: 'goods', each: .9 },
  camp: { name: 'Logging camp', makes: 'logs', out: 90 },
  sawmill: { name: 'Sawmill', takes: ['logs'], makes: 'lumber', each: .75 },
  farm: { name: 'Farm', makes: 'grain', out: 80 },
  mill: { name: 'Flour mill', takes: ['grain'], makes: 'food', each: .75 },
  wells: { name: 'Oil wells', makes: 'oil', out: 95 },
  refinery: { name: 'Refinery', takes: ['oil'], makes: 'fuel', each: .75 },
  harbour: { name: 'Harbour', takes: ['steel', 'lumber', 'food', 'fuel'] },
};

// v: tiles a second on the level. pull: how little a hill slows it. n: wagons. run: cost a year.
export const ENGINES = [
  { id: 'wren', name: 'Wren', from: 1900, v: 1.45, pull: 1, n: 3, price: 22000, run: 7200, cls: 'both' },
  { id: 'badger', name: 'Badger', from: 1906, v: 1.4, pull: 1.9, n: 5, price: 32000, run: 10000, cls: 'strong' },
  { id: 'heron', name: 'Heron', from: 1913, v: 2, pull: 1.3, n: 4, price: 40000, run: 12500, cls: 'fast' },
  { id: 'ox', name: 'Ox', from: 1922, v: 1.75, pull: 2.6, n: 5, price: 50000, run: 16000, cls: 'strong' },
  { id: 'kestrel', name: 'Kestrel', from: 1929, v: 2.5, pull: 1.6, n: 5, price: 62000, run: 23000, cls: 'fast' },
  { id: 'arrow', name: 'Silver Arrow', from: 1937, v: 3, pull: 1.7, n: 5, price: 82000, run: 34000, cls: 'fast' },
  { id: 'bison', name: 'Bison', from: 1947, v: 2.3, pull: 3.2, n: 5, price: 82000, run: 34000, cls: 'strong' },
  { id: 'meteor', name: 'Meteor', from: 1956, v: 3.5, pull: 2.2, n: 5, price: 104000, run: 50000, cls: 'fast' },
  { id: 'titan', name: 'Titan', from: 1966, v: 2.9, pull: 4, n: 5, price: 120000, run: 56000, cls: 'strong' },
  { id: 'comet', name: 'Comet', from: 1976, v: 4.4, pull: 2.8, n: 5, price: 160000, run: 78000, cls: 'fast' },
];
export const WAGON = 40; // units in one wagon
export const WAS = 2; // trains were this many times smaller, and cheaper, before save version 6

// Every second January the board offers three of these.
export const PERKS = {
  bridge: { name: 'Bridge works', text: 'Bridges cost half as much.' },
  tunnel: { name: 'Tunnel crew', text: 'Tunnels cost half as much.' },
  track: { name: 'Navvy gangs', text: 'Plain track costs 30% less.' },
  wagons: { name: 'Bigger wagons', text: 'Every wagon holds 25% more.' },
  fares: { name: 'Dining cars', text: 'People pay 20% more for a trip.' },
  freight: { name: 'Freight office', text: 'All freight pays 12% more.' },
  works: { name: 'Our own workshops', text: 'New trains cost a third less.' },
  firing: { name: 'Careful firing', text: 'Trains cost 25% less to run.' },
  pace: { name: 'Heavier rails', text: 'Trains lose half as much speed on hills and bends.' },
  porters: { name: 'More porters', text: 'Trains load twice as fast.' },
  posters: { name: 'Travel posters', text: 'A quarter more people want to travel.' },
  homes: { name: 'Railway suburbs', text: 'Towns you serve grow half as fast again.' },
  grant: { name: 'A friendly investor', text: '' },
};

// Places: [kind, name, x, y, people]. Map is N by N; x runs east, y south.
// land: amp (rolling), mt (height of mountains), mts [x, y, radius], rivers [[x, y]…] with width,
// lakes [x, y, radius], coast [side, depth], step (mesas).
export const N = 60;
export const REGIONS = [
  {
    id: 'ashdale', name: 'Ashdale', year: 1902, look: 'vale', seed: 11, cash: 140000,
    about: 'Gentle hills, a slow river and a seam of coal.',
    land: { amp: 2.4, mt: 9, mts: [[6, 6, 15], [56, 54, 14], [58, 8, 9]], rivers: [{ w: 1.2, p: [[36, -12], [33, 8], [37, 20], [30, 31], [31, 42], [24, 52], [25, 74]] }] },
    places: [['town', 'Elmsworth', 20, 31, 620], ['mine', 'Black Gill', 21, 12], ['power', 'Weir Lane', 9, 28], ['town', 'Tarn Cross', 43, 24, 480], ['town', 'Hollin', 41, 46, 420], ['farm', 'Long Acre', 50, 35], ['mill', 'Skell Mill', 27, 21], ['camp', 'Thorn Wood', 9, 41], ['sawmill', 'Beck Yard', 46, 13], ['town', 'Upper Ings', 13, 52, 300]],
    goals: [{ t: 'people', v: 3000 }, { t: 'profit', v: 250000 }, { t: 'town', v: 2500 }],
  },
  {
    id: 'saltmere', name: 'Saltmere', year: 1912, look: 'coast', seed: 23, cash: 160000,
    about: 'An estuary cuts the coast in two. Bridge it or go round.',
    land: { amp: 2, mt: 7, mts: [[10, 12, 12], [48, 6, 11]], coast: ['s', 13], rivers: [{ w: 2.6, p: [[30, -12], [28, 10], [33, 24], [31, 38], [33, 74]] }, { w: .9, p: [[74, 27], [50, 28], [33, 26]] }] },
    places: [['town', 'Saltmere', 21, 40, 700], ['town', 'Gannet Point', 46, 41, 560], ['harbour', 'Merrow Quay', 11, 42], ['camp', 'Larkspur Wood', 12, 22], ['sawmill', 'Fenny Yard', 42, 18], ['town', 'Reedham', 42, 31, 380], ['farm', 'Sandy Acre', 19, 17], ['mill', 'Tide Mill', 53, 33], ['town', 'Coldwell', 20, 28, 420], ['mine', 'Hag Hill', 52, 14], ['power', 'Spit End', 36, 46]],
    goals: [{ t: 'cargo', c: 'lumber', v: 600 }, { t: 'links', v: 4 }, { t: 'profit', v: 180000 }],
  },
  {
    id: 'kestrel', name: 'Kestrel Fells', year: 1924, look: 'autumn', seed: 38, cash: 190000,
    about: 'Ore on one side of the mountains, steelworks on the other.',
    land: { amp: 2.4, mt: 12.5, mts: [[30, 18, 13], [29, 38, 12], [6, 32, 8], [56, 4, 10], [30, 58, 8]], rivers: [{ w: 1, p: [[14, -12], [15, 12], [11, 24], [17, 38], [13, 50], [15, 74]] }], lakes: [[45, 30, 4.5]] },
    places: [['pit', 'Redscar', 21, 27], ['steelworks', 'Anvil Side', 44, 19], ['town', 'Fellgate', 8, 15, 620], ['town', 'Corrie', 51, 41, 640], ['factory', 'Union Works', 43, 51], ['mine', 'Deep Hollow', 52, 12], ['town', 'Staveley Pass', 30, 28, 360], ['town', 'Birkrigg', 10, 46, 480], ['power', 'Mere Side', 53, 29], ['camp', 'Rowan Wood', 21, 50], ['sawmill', 'Gale Yard', 20, 6]],
    goals: [{ t: 'cargo', c: 'steel', v: 800 }, { t: 'profit', v: 500000 }, { t: 'cargo', c: 'goods', v: 900 }],
  },
  {
    id: 'redmesa', name: 'Red Mesa', year: 1936, look: 'mesa', seed: 42, cash: 240000,
    about: 'Canyon country. Long empty miles, and oil at the end of them.',
    land: { amp: 2.2, mt: 9, mts: [[14, 30, 9], [33, 11, 9], [44, 33, 9], [25, 50, 8], [57, 54, 9]], step: 1, rivers: [{ w: 1.3, p: [[-12, 20], [8, 18], [22, 23], [30, 33], [40, 43], [50, 45], [74, 50]] }] },
    places: [['wells', 'Dry Fork', 7, 8], ['refinery', 'Junction Flat', 51, 23], ['town', 'Providence', 52, 37, 760], ['town', 'Sable', 9, 42, 620], ['town', 'Mirage', 20, 12, 420], ['pit', 'Copperhead', 36, 52], ['steelworks', 'Sunrise Works', 48, 10], ['town', 'Last Water', 34, 24, 360], ['mine', 'Lizard Gulch', 15, 53], ['town', 'Chapel Rock', 46, 54, 380], ['factory', 'Mill Street', 25, 39]],
    goals: [{ t: 'cargo', c: 'fuel', v: 1500 }, { t: 'links', v: 5 }, { t: 'profit', v: 650000 }],
  },
  {
    id: 'norvik', name: 'Norvik', year: 1948, look: 'snow', seed: 57, cash: 280000,
    about: 'Deep fjords, deep snow and endless timber.',
    land: { amp: 2.6, mt: 13, mts: [[10, 5, 9], [30, 30, 10], [54, 16, 10], [12, 52, 8], [50, 56, 9]], coast: ['w', 5], rivers: [{ w: 2.3, p: [[-12, 24], [6, 25], [18, 20], [26, 17], [36, 14]] }, { w: 2, p: [[-12, 42], [8, 41], [20, 43], [33, 46], [42, 42]] }] },
    places: [['town', 'Norvik', 14, 31, 820], ['camp', 'Stor Skog', 42, 32], ['sawmill', 'Elvik Sag', 21, 36], ['harbour', 'Nordhavn', 10, 17], ['town', 'Hallen', 33, 7, 520], ['town', 'Brenna', 43, 50, 560], ['pit', 'Jernfjell', 53, 28], ['steelworks', 'Elvik Verk', 29, 53], ['town', 'Solberg', 44, 22, 440], ['wells', 'Isfeltet', 55, 42], ['refinery', 'Kaldvik', 23, 9], ['town', 'Fjordgard', 21, 53, 380]],
    goals: [{ t: 'cargo', c: 'lumber', v: 1000 }, { t: 'town', v: 4000 }, { t: 'profit', v: 500000 }],
  },
  {
    id: 'threelakes', name: 'Three Lakes', year: 1960, look: 'lakes', seed: 64, cash: 340000,
    about: 'Five towns, every trade, and a railway to tie them together.',
    land: { amp: 2.8, mt: 10, mts: [[30, 31, 7], [5, 30, 8], [57, 33, 8], [30, 1, 9]], lakes: [[17, 20, 6], [42, 19, 6.5], [30, 46, 7]], rivers: [{ w: 1, p: [[17, 20], [24, 30], [26, 38], [30, 46]] }, { w: 1, p: [[42, 19], [40, 30], [35, 38], [30, 46]] }, { w: 1.2, p: [[30, 46], [31, 56], [30, 74]] }] },
    places: [['town', 'Queensport', 30, 20, 1100], ['town', 'Westlake', 8, 12, 700], ['town', 'Eastlake', 52, 11, 700], ['town', 'Southport', 18, 50, 760], ['town', 'Marrow', 44, 50, 640], ['mine', 'Number Nine', 8, 41], ['steelworks', 'Lakeside Steel', 48, 37], ['pit', 'Ridge Pit', 52, 24], ['factory', 'Motor Works', 16, 34], ['farm', 'Broad Acre', 38, 7], ['mill', 'Crown Mill', 10, 24], ['wells', 'Field Six', 54, 54], ['refinery', 'Shore Refinery', 20, 7], ['power', 'Lock Street', 40, 34]],
    goals: [{ t: 'links', v: 5 }, { t: 'town', v: 6000 }, { t: 'profit', v: 1500000 }],
  },
];

// Open country: an endless region made from a number.
const TOWN = 'Alder Bram Carrow Dun Elder Farn Glen Harrow Ivel Kirk Lang Mor Nether Oak Penn Raven Stan Thorn Ulls West Yar'.split(' ');
const END = 'by ford ham ley mouth ton wick worth stead dale bridge field'.split(' ');
const SPOT = 'Cold Broad High Nether Long Black Red Stony Green Far Old Marsh'.split(' '), LIE = 'Bank Hollow End Side Cross Moor Head Gate Edge Green'.split(' ');
export const LOOKS = ['vale', 'coast', 'autumn', 'mesa', 'snow', 'lakes'];
export function openRegion(seed, look = LOOKS[seed % 6]) {
  let s = seed * 7919 + 13; const R = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return ((s >>> 8) & 0xffff) / 65536; }, pick = (a) => a[Math.floor(R() * a.length)], at = () => 6 + R() * (N - 12);
  const land = { amp: 2 + R(), mt: look === 'snow' ? 12 : look === 'autumn' ? 11.5 : 8, mts: [], rivers: [], lakes: [] };
  for (let i = 0, n = 3 + Math.floor(R() * 3); i < n; i++) land.mts.push([at(), at(), 7 + R() * 6]);
  const river = (w) => { const down = R() < .5, a = 12 + R() * 36, p = []; let q = a; for (let k = -12; k <= N + 14; k += 12) { p.push(down ? [q, k] : [k, q]); q = Math.min(N - 8, Math.max(8, q + (R() - .5) * 18)); } land.rivers.push({ w, p }); };
  river(.9 + R() * 1.2); if (look === 'snow' || R() < .3) river(1.4);
  if (look === 'coast' || look === 'snow') land.coast = [pick(['n', 's', 'e', 'w']), look === 'coast' ? 11 : 5];
  if (look === 'lakes') for (let i = 0; i < 3; i++) land.lakes.push([at(), at(), 4 + R() * 3]);
  if (look === 'mesa') land.step = 1;
  const chains = [['mine', 'power'], ['camp', 'sawmill'], ['farm', 'mill'], ['wells', 'refinery'], ['pit', 'steelworks', 'factory']]; while (chains.length > 4) chains.splice(Math.floor(R() * chains.length), 1);
  const kinds = ['town', 'town', 'town', 'town', 'town', ...chains.flat()], places = [], used = new Set();
  const name = (k) => { let n; do n = k === 'town' ? pick(TOWN) + pick(END) : `${pick(SPOT)} ${pick(LIE)}`; while (used.has(n)); used.add(n); return n; };
  for (const k of kinds) { let best = null, far = -1; for (let i = 0; i < 14; i++) { const x = at(), y = at(), d = Math.min(18, ...places.map((p) => Math.hypot(p[2] - x, p[3] - y))); if (d > far) { far = d; best = [Math.round(x), Math.round(y)]; } } places.push([k, name(k), ...best, ...(k === 'town' ? [350 + Math.floor(R() * 12) * 50] : [])]); }
  return { id: 'open', name: 'Open country', open: seed, year: 1900, look, seed: seed % 100000, cash: 150000, land, places, goals: [] };
}
