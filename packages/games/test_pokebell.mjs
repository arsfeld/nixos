// Pokémon Kanto, played without a page: all 150 Kanto Pokémon can be befriended, everything the data
// names exists, a band that keeps pace can win every keeper's tone, and journeys join.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import { SPECIES, BY, MOVE, ITEMS, ELEMENTS, newKith } from './library/pokebell/js/data.js';
import { WILD, GREAT, draw } from './library/pokebell/js/wild.js';
import { TRAINERS, KEEPERS } from './library/pokebell/js/cast.js';
import { TOWNS, ROADS, CAVES, GATES, POCKETS, SPOTS, PLATEAU } from './library/pokebell/js/region.js';
import { SONGS } from './library/pokebell/js/songs.js';
import * as B from './library/pokebell/js/battle.js';
import { fresh, TOWNS8 } from './library/pokebell/js/save.js';
runInThisContext(readFileSync(new URL('./web/games.js', import.meta.url), 'utf8'));
const { merge, guest, progress } = GAMES.pokebell;

test('all 150 Pokémon can be befriended', () => {
  assert.equal(SPECIES.length, 150); assert.equal(new Set(SPECIES.map((s) => s.name)).size, 150); SPECIES.forEach((s, i) => assert.equal(s.n, i + 1));
  const have = new Set(['bulbasaur', ...Object.values(WILD).flat().map((w) => w[0]), ...Object.keys(GREAT)]);
  for (const id of [...have]) for (let s = BY[id]; s.grow; s = BY[s.grow.to]) have.add(s.grow.to);
  assert.deepEqual(SPECIES.filter((s) => !have.has(s.id)).map((s) => s.id), []);
});

test('Kanto cities, routes, landmarks and Gyms are all on the map', () => {
  const towns = Object.values(TOWNS).map((t) => t.name);
  for (const n of ['Pallet Town', 'Viridian City', 'Pewter City', 'Cerulean City', 'Vermilion City', 'Celadon City', 'Lavender Town', 'Fuchsia City', 'Saffron City', 'Cinnabar Island']) assert.ok(towns.includes(n), n);
  assert.equal(towns.length, 10);
  const place = new Set([...Object.values(TOWNS).map((t) => t.name), ...Object.values(ROADS).map((r) => r.name), ...Object.values(CAVES).map((c) => c.name), ...Object.values(SPOTS).map((s) => s.name)]);
  for (const n of ['Route 1', 'Route 2 · Viridian Forest', 'Route 3', 'Route 4', 'Route 5 · Route 6', 'Route 7', 'Route 9', 'Route 10', 'Route 11', 'Route 16', 'Cycling Road (Route 17)', 'Route 18', 'Route 19 · 20', 'Route 21', 'Route 22 · 23', 'Route 24 · 25', 'Mt. Moon', 'Rock Tunnel', 'Victory Road', 'Seafoam Islands', 'Cerulean Cave', "Diglett's Cave", 'Indigo Plateau', 'Safari Zone', 'Power Plant', 'Silph Co.']) assert.ok(place.has(n), n);
  const gyms = { fern: 'Brock', cob: 'Misty', gull: 'Lt. Surge', wind: 'Erika', hoar: 'Koga', cop: 'Sabrina', cin: 'Blaine', gloam: 'Giovanni' };
  assert.deepEqual(Object.keys(gyms), TOWNS8);
  for (const [k, who] of Object.entries(gyms)) { assert.ok(KEEPERS[k].name.includes(who), k); assert.equal(TOWNS[k].name.endsWith('Gym') || ['Pewter City', 'Cerulean City', 'Vermilion City', 'Celadon City', 'Fuchsia City', 'Saffron City', 'Cinnabar Island', 'Viridian City'].includes(TOWNS[k].name), true); }
  assert.ok(!KEEPERS.lavender && TOWNS.lavender);
  for (const cave in CAVES) assert.ok(GATES.some((g) => g.a[0] === cave || g.b[0] === cave), cave);
  for (const p of POCKETS) assert.ok(SPOTS[p.id] || ROADS[p.id], p.id);
  for (const f of ['over', ...Object.keys(CAVES)]) { const b = readFileSync(new URL(`./library/pokebell/world/${f}.bin`, import.meta.url)); assert.ok(b.length > 1000 && b[0] === 0x1f && b[1] === 0x8b, f); }
  assert.ok(PLATEAU.x < 0 && PLATEAU.x === PLATEAU.bridgeX && PLATEAU.bridgeZ1 < PLATEAU.bridgeZ0);
});

test('the data hangs together', () => {
  for (const s of SPECIES) {
    for (const e of s.el) assert.ok(ELEMENTS[e], `${s.id}: ${e}`);
    for (const [, m] of s.learn) assert.ok(MOVE[m], `${s.id}: ${m}`);
    if (s.grow) assert.ok(BY[s.grow.to], s.id); assert.ok(s.text && Object.values(s.base).every((v) => v > 0), s.id);
    assert.ok(newKith(s.id, 1).mv.some((m) => MOVE[m].pow > 0 && MOVE[m].cost <= 1), `${s.id} has nothing to open with`);
  }
  for (const [area, l] of Object.entries(WILD)) { for (const [id, lo, hi] of l) assert.ok(BY[id] && lo <= hi, `${area}: ${id}`); assert.ok([3, 9, 13, 18, 22].some((h) => draw(area, h)) || draw(area, 12, true), `${area} is empty`); }
  for (const t of Object.values(TRAINERS)) { assert.ok(t.band.length, t.id); for (const [id, lv] of t.band) assert.ok(BY[id] && lv > 0 && lv <= 70, `${t.id}: ${id}`); }
  for (const k of TOWNS8) assert.ok(TRAINERS[KEEPERS[k].id], k);
  assert.ok(Object.keys(ITEMS).length && Object.keys(SONGS).length);
});

// Both sides play their best move; ours is a full band, picked without
// looking, at the keeper's own level and grown as far as that level allows.
const grown = (id, lv) => { while (BY[id].grow && lv >= BY[id].grow.at) id = BY[id].grow.to; return id; };
const play = (t) => {
  const top = Math.max(...t.band.map((q) => q[1])), us = ['bulbasaur', ...SPECIES.filter((s) => !s.great && s.n > 1).sort(() => Math.random() - .5).slice(0, 5).map((s) => s.id)].map((id) => newKith(grown(id, top), top)), s = B.start(us, t.band.map(([id, lv]) => newKith(id, lv)), { smart: t.smart ?? 1 });
  for (let n = 0; !s.over && n < 400; n++) {
    B.step(s, B.think(s, 0), B.think(s, 1)); if (s.over) break;
    for (const i of [1, 0]) if (B.act(s, i).hp <= 0) { const q = B.next(s, i); if (q >= 0) B.swap(s, i, q); }
  }
  assert.ok(s.over, `${t.id}: the battle never ends`); return s.over === 'won';
};
test('every keeper can be beaten by a band of their own level', () => {
  for (const k of TOWNS8) { const t = TRAINERS[KEEPERS[k].id]; let won = 0; for (let i = 0; i < 100; i++) won += play(t); process.env.SHOW && console.log(t.id, won); assert.ok(won >= 15, `${t.id}: won ${won} of 100`); }
});

test('journeys join: the later copy of each, and a guest’s go only where there is room', () => {
  const j = (id, when, n = 0) => ({ ...fresh('Robin', {}), id, at: 1, when, book: Object.fromEntries(SPECIES.slice(0, n).map((s) => [s.id, [1, 1, 0]])) });
  const a = { v: 1, slots: [j('a', 5), null, null], opts: {}, gone: ['x'] }, b = { v: 1, slots: [j('a', 9, 30), j('b', 2), j('x', 3)], opts: {}, gone: [] };
  const m = merge(a, b); assert.deepEqual(m.slots.map((s) => s?.id ?? null), ['a', 'b', null]); assert.equal(m.slots[0].when, 9);
  assert.deepEqual(progress(m), ['30 of 150 Pokémon', 0.2]); assert.ok(!progress({ slots: [null, null, null] }));
  assert.equal(merge(guest({ slots: [j('g', 99), null, null] }, b), b).slots.filter((s) => s.id === 'g').length, 0);
});
