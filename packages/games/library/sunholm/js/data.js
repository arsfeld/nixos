// What can be built, what homes ask for, and the islands.

// Flows, all per game minute. Homes and buildings draw on them; the harbour buys and sells the difference.
export const FLOWS = {
  water: { name: 'Water' }, food: { name: 'Food', buy: 3, sell: 1.1 },
  power: { name: 'Power' }, goods: { name: 'Goods', buy: 5, sell: 2.2 },
};
export const HARBOUR_TRADE = 60; // units a minute the harbour can move, each way

export const DRINK = 0.5; // water a person uses a minute
// While the purse is nearly empty the harbour tops the town's income up to a floor, so there is always
// something to build with soon. It fades out between `from` and `to` coins.
export const HELP = { base: 40, head: 0.2, from: 200, to: 300 };

// Homes grow by themselves, one level at a time, when everything the next level asks for is there.
export const HOMES = [
  { name: 'Plot', cap: 0, tax: 0 },
  { name: 'Cabin', cap: 4, tax: 2, needs: ['road', 'water'] },
  { name: 'Cottage', cap: 8, tax: 2.1, needs: ['market', 'food'] },
  { name: 'Townhouse', cap: 14, tax: 2.25, needs: ['school', 'beauty3'] },
  { name: 'Apartments', cap: 24, tax: 2.4, needs: ['power', 'goods', 'clinic'] },
  { name: 'Tower', cap: 40, tax: 2.7, needs: ['theatre', 'beauty7'] },
];
export const NEEDS = {
  road: ['A road to the harbour', 'Draw a road from this home to the harbour.'],
  water: ['Water', 'Build a well or a water tower.'],
  market: ['A market nearby', 'Build a market within 6 tiles.'],
  food: ['Food', 'Build a fishing hut or a farm.'],
  school: ['A school nearby', 'Build a school within 7 tiles.'],
  beauty3: ['Pleasant street', 'Reach beauty 3 here with parks, trees or a sea view.'],
  power: ['Power', 'Build a wind turbine.'],
  goods: ['Goods', 'Build a sawmill or a factory.'],
  clinic: ['A clinic nearby', 'Build a clinic within 7 tiles.'],
  theatre: ['A theatre nearby', 'Build a theatre within 9 tiles.'],
  beauty7: ['Lovely street', 'Reach beauty 7 here with gardens, statues or a sea view.'],
};

// s: size in tiles, c: cost, u: upkeep a minute, j: jobs, at: population that unlocks it.
// gives: [flow, amount]; uses: power drawn; serve: [need, radius]; beauty/smoke: [amount, radius].
export const B = {
  road: { name: 'Road', cat: 'town', s: 1, c: 5, u: 0, at: 0, line: 1, text: 'Links buildings to the harbour. Drawn over shallow water it becomes a bridge, 25 a tile.' },
  home: { name: 'Home', cat: 'town', s: 1, c: 35, u: 0, at: 0, paint: 1, text: 'People move in, and the home grows by itself as the neighbourhood improves.' },
  well: { name: 'Well', cat: 'supply', s: 1, c: 80, u: 2, at: 0, gives: ['water', 50], text: 'Water for about 100 people.' },
  fisher: { name: 'Fishing hut', cat: 'work', s: 1, c: 150, u: 5, j: 6, at: 0, coast: 1, gives: ['food', 24], text: 'Goes on the shore. Open water and shoals nearby mean bigger catches.' },
  park: { name: 'Park', cat: 'beauty', s: 1, c: 50, u: 2, at: 0, paint: 1, beauty: [2, 2], text: 'Beauty 2 for homes within 2 tiles.' },
  farm: { name: 'Farm', cat: 'work', s: 2, c: 190, u: 5, j: 5, at: 20, gives: ['food', 20], text: 'Each tile of ploughed soil adds a quarter more.' },
  market: { name: 'Market', cat: 'service', s: 1, c: 220, u: 6, j: 6, at: 20, serve: ['market', 6], text: 'Homes within 6 tiles can become cottages.' },
  sawmill: { name: 'Sawmill', cat: 'work', s: 1, c: 210, u: 6, j: 8, at: 40, gives: ['goods', 6], smoke: [2, 2], text: 'Makes goods from the woods around it. Noisy for close neighbours.' },
  school: { name: 'School', cat: 'service', s: 2, c: 380, u: 12, j: 10, at: 60, serve: ['school', 7], text: 'Homes within 7 tiles can become townhouses.' },
  firehouse: { name: 'Fire station', cat: 'service', s: 1, c: 260, u: 8, j: 6, at: 60, serve: ['fire', 8], text: 'Puts out fires within 8 tiles before they do harm.' },
  cafe: { name: 'Café', cat: 'beauty', s: 1, c: 200, u: 6, j: 4, at: 60, beauty: [1, 2], text: 'Earns from everyone living within 3 tiles. Two cafés share the same customers.' },
  wind: { name: 'Wind turbine', cat: 'supply', s: 1, c: 260, u: 6, at: 110, gives: ['power', 24], text: 'Turns faster on high ground, slower with neighbours in the way.' },
  clinic: { name: 'Clinic', cat: 'service', s: 1, c: 460, u: 16, j: 10, at: 110, serve: ['clinic', 7], text: 'Homes within 7 tiles can become apartments.' },
  tower: { name: 'Water tower', cat: 'supply', s: 1, c: 340, u: 6, at: 110, gives: ['water', 160], text: 'Water for more than 300 people. Higher ground adds pressure.' },
  statue: { name: 'Statue', cat: 'beauty', s: 1, c: 180, u: 1, at: 110, beauty: [3, 3], text: 'Beauty 3 for homes within 3 tiles.' },
  guest: { name: 'Guest house', cat: 'beauty', s: 1, c: 360, u: 10, j: 6, at: 160, text: 'Visitors pay more the lovelier the spot, up to 70 a minute.' },
  factory: { name: 'Factory', cat: 'work', s: 2, c: 620, u: 24, j: 26, at: 160, gives: ['goods', 46], uses: 12, smoke: [5, 5], text: 'Plenty of goods, plenty of jobs, and smoke for 5 tiles around.' },
  quarry: { name: 'Quarry', cat: 'work', s: 2, c: 420, u: 14, j: 14, at: 160, rock: 1, gives: ['goods', 14], smoke: [3, 4], text: 'Goes beside rocks. Every rock touching it adds to the output.' },
  dock: { name: 'Trade dock', cat: 'supply', s: 1, c: 480, u: 12, j: 8, at: 160, coast: 1, trade: 90, text: 'Ships 90 more food and goods a minute, at better prices.' },
  steam: { name: 'Steam plant', cat: 'supply', s: 2, c: 780, u: 40, j: 12, at: 240, gives: ['power', 170], smoke: [6, 6], text: 'Power for a whole town. Keep it well away from homes.' },
  vent: { name: 'Vent plant', cat: 'supply', s: 1, c: 560, u: 14, j: 6, at: 160, vent: 1, gives: ['power', 130], text: 'Goes on a steaming vent. Clean, steady power.' },
  garden: { name: 'Garden', cat: 'beauty', s: 2, c: 340, u: 6, at: 240, beauty: [4, 4], text: 'Beauty 4 for homes within 4 tiles.' },
  studio: { name: 'Workshops', cat: 'work', s: 1, c: 420, u: 12, j: 12, at: 240, gives: ['goods', 16], uses: 5, text: 'Goods without the smoke.' },
  glass: { name: 'Greenhouse', cat: 'work', s: 2, c: 760, u: 18, j: 10, at: 320, gives: ['food', 80], uses: 14, text: 'Grows food on any soil, in any weather.' },
  solar: { name: 'Sun field', cat: 'supply', s: 2, c: 900, u: 6, at: 320, gives: ['power', 90], text: 'Silent, smokeless power.' },
  theatre: { name: 'Theatre', cat: 'service', s: 2, c: 1300, u: 40, j: 18, at: 320, serve: ['theatre', 9], beauty: [2, 4], text: 'Homes within 9 tiles can become towers.' },
  wonder: { name: 'Landmark', cat: 'town', s: 3, c: 4000, u: 0, at: 0, beauty: [5, 6], once: 1, text: 'The pride of the island.' },
  harbour: { name: 'Harbour', s: 2, c: 0, u: 0, fixed: 1, text: 'Every road starts here. Spare food and goods are sold, and what the town lacks is bought in.' },
};
export const CATS = [['town', 'Town'], ['supply', 'Supply'], ['work', 'Work'], ['service', 'Service'], ['beauty', 'Beauty']];
export const BRIDGE = 25;
export const TIERS = [0, 20, 40, 60, 110, 160, 240, 320]; // populations that unlock buildings

// pop: the two population goals. The third star is the landmark, open at the first goal.
export const ISLANDS = [
  { id: 'pippin', name: 'Pippin Cay', line: 'Flat, green and kind to beginners', n: 26, seed: 11, coins: 900, pop: [80, 200], wonder: ['Lighthouse', 2400], port: [0, 1], form: 'round' },
  { id: 'twins', name: 'The Twins', line: 'Good soil lies across the water', n: 30, seed: 23, coins: 1700, pop: [140, 320], wonder: ['Big Wheel', 3600], port: [-0.4, 1], form: 'twins' },
  { id: 'kettle', name: 'Kettle Hill', line: 'Steep terraces and a steady wind', n: 30, seed: 5, coins: 1900, pop: [200, 450], wonder: ['Observatory', 4800], port: [1, 0.4], form: 'hill', wind: 1.6 },
  { id: 'longwater', name: 'Longwater', line: 'A river, and the best farmland in the sea', n: 34, seed: 31, coins: 2100, pop: [260, 600], wonder: ['Clock Tower', 6000], port: [0.2, 1], form: 'river', sell: 1.5 },
  { id: 'ashcone', name: 'Ashcone', line: 'Warm vents, black soil, sudden fires', n: 34, seed: 8, coins: 2300, pop: [320, 750], wonder: ['Hot Springs', 7200], port: [-1, 0.6], form: 'cone', look: 'ash', fire: 2.2 },
  { id: 'reedmere', name: 'Reedmere', line: 'More lagoon than land', n: 36, seed: 41, coins: 2600, pop: [360, 850], wonder: ['Opera House', 8400], port: [0.8, 0.8], form: 'atoll' },
  { id: 'frost', name: 'Frostholm', line: 'Cottages need power to keep warm', n: 34, seed: 19, coins: 2900, pop: [420, 1000], wonder: ['Winter Palace', 9600], port: [0, 1], form: 'fjord', look: 'snow', cold: 1 },
  { id: 'sound', name: 'Grand Sound', line: 'Room for a real city', n: 42, seed: 77, coins: 3500, pop: [700, 1800], wonder: ['The Sun Tower', 15000], port: [0.3, 1], form: 'grand' },
];
export const isle = (id) => ISLANDS.find((i) => i.id === id) || openIsle(id);
// "Open water": an island from a number, without goals.
const FORMS = ['round', 'twins', 'hill', 'river', 'atoll', 'grand'];
export function openIsle(id) {
  const seed = +String(id).slice(5) || 1;
  const a = 'Alder Brine Cinder Dune Ember Fern Gull Heron Juniper Kelp Lark Marram Nettle Osprey Pebble Quill Rook Sorrel Tern Willow'.split(' ');
  const z = 'Cay Holm Reach Sound Skerry Ness Bay Point Isle Rock'.split(' ');
  return { id: 'open-' + seed, open: 1, name: a[seed % a.length] + ' ' + z[(seed >> 3) % z.length], line: 'No goals, just room', n: 36, seed: 1000 + seed, coins: 3000, pop: [400, 1200], wonder: ['The Sun Tower', 9000],
    port: [Math.cos(seed), Math.sin(seed)], form: FORMS[(seed >> 1) % FORMS.length], look: seed % 7 === 3 ? 'snow' : seed % 7 === 5 ? 'ash' : undefined };
}
