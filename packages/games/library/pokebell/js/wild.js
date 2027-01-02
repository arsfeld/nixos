import { BY, BEFORE } from './data.js';
// Who lives where in Kanto: [who, lowest level, highest, how common, when: d(ay) n(ight), where: w(ater)]
export const WILD = {
  puddle: [['pidgey', 2, 4, 9], ['rattata', 2, 4, 8], ['caterpie', 2, 4, 7], ['weedle', 2, 4, 6], ['spearow', 3, 5, 3]],
  spit: [['pidgey', 4, 7, 6], ['rattata', 4, 7, 6], ['krabby', 5, 8, 4], ['magikarp', 4, 7, 5, '', 'w'], ['tentacool', 5, 9, 4, '', 'w']],
  dapple: [['caterpie', 4, 7, 7], ['metapod', 5, 8, 4], ['weedle', 4, 7, 7], ['kakuna', 5, 8, 4], ['pidgey', 4, 7, 7], ['pikachu', 4, 7, 2], ['oddish', 5, 8, 4], ['bellsprout', 5, 8, 4], ['paras', 5, 8, 3], ['nidoran-f', 4, 7, 2], ['nidoran-m', 4, 7, 2]],
  dappleN: [['caterpie', 5, 8, 7], ['weedle', 5, 8, 7], ['pikachu', 5, 8, 3], ['oddish', 5, 8, 5], ['bellsprout', 5, 8, 5], ['paras', 6, 9, 4]],
  dappleS: [['metapod', 6, 9, 5], ['kakuna', 6, 9, 5], ['pidgey', 5, 8, 6], ['oddish', 5, 8, 5], ['bellsprout', 5, 8, 5], ['nidoran-f', 5, 8, 3], ['nidoran-m', 5, 8, 3]],
  thorn: [['spearow', 8, 11, 8], ['rattata', 8, 10, 6], ['sandshrew', 8, 11, 6], ['ekans', 8, 10, 6], ['mankey', 8, 11, 5], ['pidgey', 8, 10, 5], ['jigglypuff', 8, 11, 4]],
  north: [['rattata', 10, 14, 7], ['spearow', 11, 14, 7], ['ekans', 11, 14, 6], ['mankey', 11, 14, 5], ['sandshrew', 11, 14, 5], ['clefairy', 12, 15, 2]],
  echo: [['zubat', 10, 14, 9], ['geodude', 10, 14, 8], ['sandshrew', 10, 13, 5], ['paras', 11, 14, 6], ['clefairy', 11, 14, 3], ['cubone', 11, 14, 4], ['onix', 12, 15, 2]],
  ferry: [['pidgey', 11, 15, 6], ['rattata', 11, 14, 6], ['oddish', 12, 16, 5], ['bellsprout', 12, 16, 5], ['abra', 12, 16, 3], ['poliwag', 13, 17, 5, '', 'w']],
  crag: [['pidgey', 13, 17, 7], ['meowth', 14, 18, 6], ['oddish', 14, 18, 6], ['bellsprout', 14, 18, 6], ['vulpix', 15, 18, 3], ['growlithe', 15, 18, 3], ['abra', 14, 18, 2], ['ponyta', 15, 18, 3], ['eevee', 15, 18, 1]],
  shell: [['rattata', 15, 19, 7], ['spearow', 15, 18, 6], ['ekans', 15, 19, 6], ['sandshrew', 15, 18, 5], ['drowzee', 15, 19, 4], ['pidgey', 15, 18, 5], ['krabby', 16, 20, 4, '', 'w'], ['shellder', 16, 20, 3, '', 'w']],
  lark: [['pidgey', 18, 22, 8], ['meowth', 19, 23, 6], ['growlithe', 19, 23, 5], ['vulpix', 19, 23, 5], ['abra', 18, 22, 4], ['rattata', 18, 22, 6], ['jigglypuff', 19, 22, 4], ['venonat', 19, 22, 4]],
  larkS: [['meowth', 19, 23, 6], ['growlithe', 19, 23, 5], ['vulpix', 19, 23, 5], ['pidgey', 19, 22, 6], ['venonat', 20, 23, 4], ['drowzee', 20, 23, 3]],
  tarnW: [['doduo', 23, 27, 8], ['rattata', 23, 27, 6], ['spearow', 23, 27, 6], ['growlithe', 23, 27, 4], ['grimer', 24, 27, 3], ['pidgey', 23, 26, 5]],
  tarnE: [['doduo', 25, 29, 9], ['fearow', 27, 30, 2], ['rattata', 24, 28, 6], ['raticate', 27, 30, 2], ['pidgey', 24, 28, 6], ['pidgeotto', 26, 29, 2], ['grimer', 25, 29, 4], ['muk', 30, 32, 1]],
  hoarW: [['doduo', 26, 30, 8], ['spearow', 25, 29, 6], ['rattata', 25, 29, 6], ['pidgey', 25, 29, 5], ['grimer', 26, 30, 4], ['fearow', 27, 31, 2]],
  brow: [['kangaskhan', 24, 32, 5], ['tauros', 24, 32, 5], ['chansey', 24, 29, 4], ['scyther', 24, 31, 4], ['pinsir', 24, 31, 4], ['exeggcute', 24, 30, 6], ['rhyhorn', 24, 30, 6], ['dratini', 26, 30, 2], ['farfetchd', 24, 30, 4], ['lickitung', 25, 31, 3], ['tangela', 25, 30, 4], ['mr-mime', 26, 31, 2], ['eevee', 25, 30, 2], ['ditto', 26, 32, 4], ['hitmonlee', 26, 31, 1], ['hitmonchan', 26, 31, 1], ['parasect', 26, 30, 4], ['venomoth', 26, 30, 4]],
  cradle: [['exeggcute', 26, 31, 7], ['exeggutor', 29, 33, 2], ['rhyhorn', 26, 31, 6], ['tauros', 27, 32, 4], ['chansey', 27, 32, 3], ['venonat', 26, 30, 5]],
  r9: [['spearow', 18, 23, 8], ['fearow', 22, 25, 2], ['rattata', 18, 23, 6], ['raticate', 22, 25, 2], ['sandshrew', 18, 23, 5], ['nidoran-f', 18, 23, 4], ['nidoran-m', 18, 23, 4], ['ekans', 18, 23, 5], ['mankey', 18, 23, 4], ['voltorb', 19, 23, 2]],
  r10: [['voltorb', 22, 28, 8], ['magnemite', 22, 28, 8], ['grimer', 22, 27, 5], ['spearow', 20, 25, 5], ['pidgey', 20, 25, 5], ['raticate', 22, 26, 3], ['electabuzz', 28, 32, 1]],
  power: [['voltorb', 25, 30, 9], ['magnemite', 25, 30, 9], ['magneton', 27, 32, 4], ['electabuzz', 27, 32, 2], ['pikachu', 25, 29, 4], ['grimer', 24, 28, 4], ['jolteon', 27, 31, 1]],
  diglett: [['diglett', 15, 22, 9], ['dugtrio', 22, 26, 3], ['zubat', 15, 20, 4]],
  deeps: [['zubat', 19, 26, 9], ['golbat', 24, 29, 3], ['geodude', 19, 26, 8], ['graveler', 24, 29, 3], ['machop', 19, 26, 6], ['onix', 21, 27, 4], ['cubone', 21, 27, 5], ['diglett', 19, 24, 4], ['dugtrio', 24, 28, 2]],
  cerulean: [['golbat', 50, 58, 6], ['graveler', 50, 56, 6], ['rhyhorn', 50, 56, 5], ['rhydon', 54, 60, 2], ['golduck', 50, 56, 5], ['slowbro', 50, 56, 4], ['ditto', 50, 56, 4], ['snorlax', 52, 58, 2], ['chansey', 52, 58, 2], ['wigglytuff', 50, 56, 3], ['hypno', 50, 56, 3], ['poliwrath', 50, 56, 1]],
  melt: [['pidgey', 29, 35, 7], ['pidgeotto', 33, 38, 3], ['pidgeot', 39, 43, 1], ['oddish', 29, 35, 6], ['gloom', 33, 38, 3], ['venonat', 29, 35, 6], ['venomoth', 34, 39, 2], ['bellsprout', 29, 35, 6], ['weepinbell', 33, 38, 3], ['drowzee', 29, 35, 5], ['hypno', 35, 39, 2], ['rattata', 29, 34, 5], ['raticate', 34, 38, 2], ['spearow', 29, 35, 5], ['fearow', 34, 38, 2], ['ekans', 29, 35, 5], ['arbok', 34, 39, 2], ['sandshrew', 29, 35, 5], ['sandslash', 34, 39, 2], ['gastly', 31, 37, 3], ['haunter', 37, 41, 1], ['mr-mime', 37, 41, 1], ['snorlax', 35, 39, 1]],
  works: [['porygon', 32, 37, 4], ['voltorb', 30, 35, 6], ['magnemite', 30, 35, 6], ['grimer', 30, 35, 6], ['meowth', 30, 35, 6], ['koffing', 30, 35, 5], ['electabuzz', 32, 37, 2], ['hitmonlee', 32, 36, 1], ['hitmonchan', 32, 36, 1]],
  ash: [['tentacool', 30, 40, 8, '', 'w'], ['tentacruel', 35, 41, 2, '', 'w'], ['magikarp', 25, 35, 8, '', 'w'], ['gyarados', 35, 41, 2, '', 'w'], ['horsea', 30, 37, 6, '', 'w'], ['seadra', 35, 41, 2, '', 'w'], ['staryu', 30, 37, 6, '', 'w'], ['starmie', 35, 41, 2, '', 'w'], ['shellder', 30, 37, 6, '', 'w'], ['cloyster', 35, 41, 2, '', 'w'], ['krabby', 30, 37, 6, '', 'w'], ['kingler', 35, 41, 2, '', 'w'], ['slowpoke', 30, 37, 6], ['slowbro', 35, 41, 2], ['psyduck', 30, 37, 6], ['golduck', 35, 41, 2], ['seel', 30, 37, 6], ['dewgong', 35, 41, 2]],
  cove: [['seel', 30, 37, 7], ['dewgong', 35, 41, 3], ['staryu', 30, 37, 6, '', 'w'], ['starmie', 35, 41, 2, '', 'w'], ['goldeen', 30, 37, 6, '', 'w'], ['seaking', 35, 41, 2, '', 'w'], ['horsea', 30, 37, 5, '', 'w'], ['seadra', 35, 41, 2, '', 'w'], ['krabby', 30, 37, 5], ['kingler', 35, 41, 2], ['omanyte', 30, 39, 4, '', 'w'], ['omastar', 35, 41, 2, '', 'w'], ['kabuto', 30, 39, 3, '', 'w'], ['kabutops', 35, 41, 2, '', 'w'], ['slowpoke', 30, 37, 5], ['slowbro', 35, 41, 2], ['vaporeon', 35, 39, 1]],
  vault: [['seel', 40, 48, 6], ['dewgong', 44, 50, 4], ['golbat', 40, 48, 5], ['golduck', 42, 48, 4], ['slowbro', 42, 48, 4], ['cloyster', 44, 50, 4], ['starmie', 44, 50, 4], ['gyarados', 44, 50, 3], ['dragonair', 44, 50, 2], ['tentacruel', 44, 50, 3], ['kingler', 44, 50, 3]],
  scorch: [['pidgey', 34, 40, 7], ['pidgeotto', 38, 43, 3], ['pidgeot', 44, 48, 1], ['rattata', 34, 40, 6], ['raticate', 39, 44, 2], ['tangela', 36, 43, 5], ['oddish', 36, 42, 5], ['gloom', 40, 45, 2], ['venonat', 36, 42, 4], ['venomoth', 42, 46, 2]],
  scorchE: [['pidgey', 35, 41, 6], ['pidgeotto', 39, 44, 3], ['tangela', 36, 43, 6], ['oddish', 36, 42, 5], ['venonat', 37, 43, 5], ['venomoth', 42, 46, 2]],
  mourn: [['pidgey', 34, 40, 6], ['rattata', 34, 40, 6], ['gastly', 36, 42, 5], ['gloom', 38, 44, 4], ['venonat', 36, 42, 5], ['venomoth', 42, 46, 2], ['tangela', 36, 42, 4]],
  mournE: [['gastly', 37, 43, 6], ['haunter', 43, 47, 2], ['gloom', 38, 44, 5], ['venonat', 37, 43, 5], ['tangela', 37, 43, 4]],
  toll: [['doduo', 37, 43, 7], ['dodrio', 47, 52, 2], ['nidoran-f', 37, 43, 5], ['nidorina', 41, 46, 3], ['nidoran-m', 37, 43, 5], ['nidorino', 41, 46, 3], ['mankey', 37, 43, 5], ['primeape', 43, 48, 2], ['spearow', 37, 43, 5], ['fearow', 43, 48, 2], ['rattata', 37, 42, 5], ['raticate', 43, 48, 2], ['machop', 39, 45, 4], ['machoke', 45, 50, 2], ['onix', 39, 45, 3], ['arbok', 44, 49, 2], ['sandslash', 43, 48, 2], ['gastly', 39, 45, 3], ['eevee', 39, 44, 1], ['charmander', 39, 45, 3], ['charmeleon', 45, 50, 2], ['snorlax', 43, 47, 1]],
  kettle: [['onix', 43, 50, 7], ['graveler', 43, 50, 7], ['golem', 50, 56, 2], ['machop', 43, 49, 6], ['machoke', 47, 52, 4], ['machamp', 52, 56, 1], ['arbok', 45, 51, 4], ['sandslash', 45, 51, 4], ['primeape', 45, 51, 4], ['golbat', 45, 51, 4], ['rhyhorn', 45, 51, 4], ['rhydon', 50, 55, 2], ['magmar', 48, 54, 2], ['aerodactyl', 48, 54, 2], ['charmander', 43, 49, 3], ['charmeleon', 47, 52, 2], ['charizard', 52, 56, 1], ['flareon', 48, 53, 1]],
  spire: [['ditto', 48, 55, 6], ['hypno', 49, 56, 4], ['exeggutor', 49, 56, 4], ['nidorino', 49, 56, 4], ['nidorina', 49, 56, 3], ['hitmonchan', 49, 56, 2], ['hitmonlee', 49, 56, 2], ['arbok', 49, 55, 3], ['raichu', 51, 57, 2], ['dragonair', 51, 57, 2], ['jynx', 49, 55, 2]],
  swan: [['slowpoke', 14, 22, 8], ['slowbro', 22, 28, 2], ['pidgey', 12, 18, 5], ['rattata', 12, 18, 5], ['goldeen', 14, 22, 6, '', 'w'], ['poliwag', 14, 22, 6, '', 'w']],
  vaultI: [['krabby', 28, 36, 6], ['staryu', 28, 36, 5, '', 'w'], ['drowzee', 30, 36, 4], ['horsea', 28, 36, 5, '', 'w']],
  gannet: [['seel', 30, 38, 6], ['magikarp', 28, 36, 8, '', 'w'], ['gyarados', 36, 42, 2, '', 'w'], ['tentacool', 30, 38, 4, '', 'w']],
  sea: [['tentacool', 24, 34, 8, '', 'w'], ['magikarp', 20, 30, 8, '', 'w'], ['gyarados', 28, 36, 4, '', 'w'], ['horsea', 24, 32, 7, '', 'w'], ['seadra', 30, 36, 3, '', 'w'], ['staryu', 24, 32, 6, '', 'w'], ['starmie', 30, 36, 3, '', 'w'], ['squirtle', 24, 30, 2, '', 'w'], ['wartortle', 30, 35, 2, '', 'w'], ['blastoise', 36, 40, 1, '', 'w'], ['goldeen', 24, 32, 6, '', 'w'], ['seaking', 30, 36, 3, '', 'w'], ['shellder', 24, 32, 6, '', 'w'], ['cloyster', 30, 36, 3, '', 'w'], ['krabby', 24, 32, 6, '', 'w'], ['kingler', 30, 36, 3, '', 'w'], ['slowpoke', 24, 32, 6, '', 'w'], ['slowbro', 30, 36, 3, '', 'w'], ['psyduck', 24, 32, 6, '', 'w'], ['golduck', 30, 36, 3, '', 'w'], ['seel', 24, 32, 6, '', 'w'], ['dewgong', 30, 36, 3, '', 'w'], ['poliwag', 24, 32, 6, '', 'w'], ['poliwhirl', 30, 36, 3, '', 'w'], ['poliwrath', 36, 40, 1, '', 'w'], ['dratini', 30, 38, 2, '', 'w'], ['dragonair', 36, 42, 1, '', 'w'], ['dragonite', 44, 48, 1, '', 'w']],
  indigoLake: [['magikarp', 4, 20, 9, '', 'w'], ['poliwag', 10, 24, 5, '', 'w'], ['goldeen', 10, 24, 5, '', 'w'], ['dratini', 18, 28, 2, '', 'w']],
};
// Correct names for two species written with spacing above
for (const k in WILD) for (const w of WILD[k]) w[0] = w[0].replace(/ /g, '');
// Only one of each, each in its own place; see scenes for how they are met
export const GREAT = {
  moltres: { map: 'kettle', x: 22, z: 40, lv: 50 },
  articuno: { map: 'vault', x: 0, z: -58, lv: 50 },
  lapras: { map: 'over', x: -170, z: 440, lv: 50 },
  zapdos: { map: 'over', x: 340, z: -92, lv: 56 },
  mewtwo: { map: 'cerulean', x: 0, z: -58, lv: 65 },
};
// A place's own list for this hour and this ground; water only when one can be on it
// Nothing is drawn above `top`; what would be is younger, and not yet grown.
export function draw(area, hour, water, rnd = Math.random, top = 70) { const night = hour < 5.6 || hour > 20, L = (WILD[area] || []).filter((w) => (w[5] === 'w') === !!water && (!w[4] || (w[4] === 'n') === night)), sum = L.reduce((a, w) => a + w[3], 0); let p = rnd() * sum; for (const w of L) { p -= w[3]; if (p <= 0) { let id = w[0], lv = w[1] + Math.floor(rnd() * (w[2] - w[1] + 1)); if (lv > top) { lv = top - Math.floor(rnd() * 3); while (BEFORE[id] && BY[BEFORE[id]].grow.at > lv) id = BEFORE[id]; } return { id, lv }; } } return null; }
export const homes = (id) => Object.entries(WILD).filter(([, L]) => L.some((w) => w[0] === id)).map(([k]) => k);
