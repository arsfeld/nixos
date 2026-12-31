// Stillhour's battles, played without a page: each boss can be beaten at the level the story
// brings a party to, and every foe, piece of gear and hour named in the data exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fight, autoplay } from './library/stillhour/js/fight.js';
import { FOES, GEAR, ITEMS, TECHS, HEROES } from './library/stillhour/js/data.js';

const KIT = {
  2: { kes: ['wakeblade', 'wardcoat'], maren: ['lampbow', 'wardcoat'], gnomon: ['brassfist', 'wardcoat'] },
  3: { kes: ['saltedge', 'brigandine'], maren: ['glassbow', 'brigandine'], gnomon: ['millfist', 'brigandine'] },
  4: { kes: ['firstcast', 'festcoat'], gnomon: ['anvilfist', 'festcoat'], ilse: ['orrery', 'festcoat'] },
  5: { kes: ['paleiron', 'stillmail'], gnomon: ['towerfist', 'stillmail'], ilse: ['frostglass', 'stillmail'] },
};
const wins = (tier, who, lv, tp, foes, hour, n = 40) => {
  let won = 0;
  for (let i = 0; i < n; i++) {
    const party = who.map((id) => ({ id, lv, tp, gear: { arm: KIT[tier][id][0], body: KIT[tier][id][1] } }));
    const f = new Fight({ party, foes: foes.map((id, k) => ({ id, x: 3 + (k % 2) * 1.5, z: k * 1.7 })), hour, canToll: true, bag: { tonic: 5, strong: tier > 2 ? 6 : 2, salts: 3, loaf: tier > 4 ? 4 : 0 } });
    won += autoplay(f).won;
  }
  return won / n;
};

test('every boss can be beaten at the level the story brings you to', () => {
  const A = ['kes', 'maren', 'gnomon'], B = ['kes', 'gnomon', 'ilse'];
  for (const [tier, who, lv, tp, foe, hour] of [
    [2, ['kes', 'maren'], 6, 40, 'stag', 'dusk'], [2, A, 10, 110, 'engine', 'noon'], [3, A, 13, 200, 'wyrm', 'night'],
    [4, B, 15, 260, 'herald', 'dusk'], [5, B, 18, 450, 'king', 'night'], [5, B, 18, 450, 'still', 'night'],
  ]) assert.ok(wins(tier, who, lv, tp, [foe], hour) >= 0.5, `${foe} is too strong at level ${lv}`);
});

test('the data hangs together', () => {
  for (const t of Object.values(TECHS)) for (const w of [t.who, ...(t.pair || [])]) assert.ok(!w || HEROES[w], t.name);
  for (const [k, g] of Object.entries(GEAR)) assert.ok(g.name && g.slot && !ITEMS[k], k);
  for (const [k, f] of Object.entries(FOES)) assert.ok(f.name && f.hp > 0 && f.pow > 0, k);
});
