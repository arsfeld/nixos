// The places, what is raced there, and the cars. Saves go by place and event number and by car id,
// so only ever add at the end.

// top speed in m/s, acceleration, how hard it steers, how fast slipstreaming fills the boost
export const CARS = [
  { id: 'pocket', name: 'Pocket', say: 'A shopping car with ideas', top: 80, acc: 20, grip: 13.4, tow: 1, paint: '#f4b53a' },
  { id: 'lumberjack', name: 'Lumberjack', say: 'Odile’s rally wagon. Never mind the weather', top: 82, acc: 23, grip: 13.8, tow: 1, paint: '#c93a2c' },
  { id: 'gumbo', name: 'Gumbo', say: 'All engine, and it knows it', top: 86, acc: 21, grip: 13, tow: 1.1, paint: '#5b3fa0' },
  { id: 'hummingbird', name: 'Hummingbird', say: 'A wedge that turns before you ask', top: 85, acc: 25, grip: 15, tow: 1, paint: '#12a88f' },
  { id: 'flamingo', name: 'Flamingo', say: 'Long, low and hard to miss', top: 88, acc: 23, grip: 14, tow: 1.15, paint: '#f0708c' },
  { id: 'dragonfly', name: 'Dragonfly', say: 'No roof, no weight, no excuses', top: 87, acc: 28, grip: 15.6, tow: 1, paint: '#2f7fd6' },
  { id: 'caravan', name: 'Caravan', say: 'A grand tourer for very long roads', top: 91, acc: 24, grip: 14.4, tow: 1.25, paint: '#1d3f8f' },
  { id: 'kittiwake', name: 'Kittiwake', say: 'Wings, flares and a bad temper', top: 91, acc: 29, grip: 15.4, tow: 1.1, paint: '#eef2f6' },
  { id: 'swallow', name: 'Swallow', say: 'It has come a long way to get here', top: 95, acc: 30, grip: 16, tow: 1.2, paint: '#ff5a36' },
];

// kind: race (laps against 19), sun (there before sunset), duel (one rival; win and you get their car)
// light: which of the place's lights the event starts, passes and ends in
const E = (kind, name, seed, len, light, more) => ({ kind, name, seed, len, light, ...more });
export const PLACES = [
  { id: 'laurentides', name: 'Laurentides', where: 'Québec', ace: 'Odile Roy', curvy: .55, hilly: .75, events: [
    E('race', 'Val-David', 11, 560, ['day', 'day']), E('race', 'Rivière Rouge', 12, 600, ['day', 'gold']), E('sun', 'Lac Supérieur', 13, 1420, ['gold', 'dusk']),
    E('race', 'Mont Tremblant', 14, 640, ['gold', 'dusk']), E('duel', 'The Roy family road', 15, 640, ['dusk', 'dusk'])] },
  { id: 'bayou', name: 'The Bayou', where: 'Louisiana', ace: 'Deacon Fontenot', curvy: .7, hilly: .25, events: [
    E('race', 'Breaux Bridge', 21, 600, ['day', 'day']), E('race', 'Atchafalaya', 22, 640, ['day', 'dusk']), E('sun', 'Bayou Teche', 23, 1470, ['day', 'dusk']),
    E('race', 'Houma by night', 24, 620, ['dusk', 'night']), E('duel', 'Deacon’s levee', 25, 660, ['night', 'night'])] },
  { id: 'yucatan', name: 'Yucatán', where: 'México', ace: 'Itzel Canul', curvy: .8, hilly: .45, events: [
    E('race', 'Valladolid', 31, 620, ['day', 'day']), E('race', 'Izamal', 32, 640, ['day', 'gold']), E('sun', 'Río Lagartos', 33, 1520, ['gold', 'dusk']),
    E('race', 'Uxmal', 34, 680, ['gold', 'dusk']), E('duel', 'The white road', 35, 680, ['dusk', 'night'])] },
  { id: 'altiplano', name: 'Altiplano', where: 'Bolivia', ace: 'Wara Quispe', curvy: .6, hilly: .2, events: [
    E('race', 'Uyuni', 41, 660, ['day', 'day']), E('race', 'Colchani', 42, 680, ['day', 'dusk']), E('sun', 'Laguna Colorada', 43, 1620, ['day', 'dusk']),
    E('race', 'Tunupa', 44, 700, ['dusk', 'night']), E('duel', 'Across the salt', 45, 720, ['dusk', 'dusk'])] },
  { id: 'mekong', name: 'Mekong', where: 'Việt Nam', ace: 'Linh Tran', curvy: .95, hilly: .5, events: [
    E('race', 'Can Tho', 51, 640, ['day', 'day']), E('race', 'Vinh Long in the rain', 52, 660, ['rain', 'rain'], { wet: 1 }), E('sun', 'Ha Tien', 53, 1570, ['day', 'dusk']),
    E('race', 'Sa Dec lanterns', 54, 680, ['dusk', 'night']), E('duel', 'The last ferry', 55, 700, ['night', 'night'])] },
  { id: 'samarkand', name: 'Silk Road', where: 'Uzbekistan', ace: 'Timur Aliev', curvy: .85, hilly: .7, events: [
    E('race', 'Bukhara', 61, 680, ['day', 'day']), E('race', 'Khiva', 62, 700, ['day', 'gold']), E('sun', 'Red Sands', 63, 1670, ['gold', 'dusk']),
    E('race', 'Samarkand', 64, 720, ['dusk', 'night']), E('duel', 'The caravan road', 65, 720, ['gold', 'dusk'])] },
  { id: 'lofoten', name: 'Lofoten', where: 'Norge', ace: 'Sigrid Moen', curvy: 1, hilly: .85, events: [
    E('race', 'Reine', 71, 680, ['day', 'day']), E('race', 'Henningsvær', 72, 700, ['day', 'dusk'], { snow: 1 }), E('sun', 'Nusfjord', 73, 1670, ['day', 'dusk']),
    E('race', 'Under the aurora', 74, 720, ['night', 'night']), E('duel', 'Sigrid’s storm', 75, 740, ['dusk', 'night'], { snow: 1 })] },
  { id: 'alentejo', name: 'Alentejo', where: 'Portugal', ace: 'Amália Reis', curvy: 1, hilly: .9, events: [
    E('race', 'Évora', 81, 700, ['day', 'day']), E('race', 'Monsaraz', 82, 720, ['day', 'gold']), E('sun', 'Mértola', 83, 1770, ['gold', 'dusk']),
    E('race', 'Cabo Sardão', 84, 760, ['gold', 'dusk']), E('duel', 'The end of the west', 85, 780, ['dusk', 'dusk'])] },
];
export const LAPS = 3, FIELD = 20;
// Points open the next place: three for gold, two for silver, one for bronze, one more for every token.
export const NEED = [0, 6, 13, 21, 30, 40, 50, 60];
export const POINTS = [0, 1, 2, 3];
