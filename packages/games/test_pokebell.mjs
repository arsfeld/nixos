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
import { Ground } from './library/pokebell/js/world.js';
import { goal, ZONES, GREATS } from './library/pokebell/js/scenes.js';
import { BARS, OPENS, span, closed, isOpen, barred, lid } from './library/pokebell/js/gates.js';
import { areaAt, HOUSES } from './library/pokebell/js/region.js';
import { spot, LOOK } from './library/pokebell/js/cast.js';
import { person, passer, STYLES } from './library/pokebell/js/people.js';
import { next as way } from './library/pokebell/js/route.js';
import { gunzipSync } from 'node:zlib';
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

// Walk the whole of Kanto from Pallet Town, as far as the story lets a journey go: past no fence, into no
// place or cave that is still shut, over no boulder, and on water only with Surf.
const land = gunzipSync(readFileSync(new URL('./library/pokebell/world/over.bin', import.meta.url))), G = new Ground('over', land.buffer.slice(land.byteOffset, land.byteOffset + land.byteLength));
const cell = 1.5, NX = Math.floor((G.nx - 1) * G.s / cell), NZ = Math.floor((G.nz - 1) * G.s / cell), px = (i) => G.x0 + (i % NX) * cell, pz = (i) => G.z0 + (i / NX | 0) * cell, at = (x, z) => Math.round((x - G.x0) / cell) + Math.round((z - G.z0) / cell) * NX, areas = [];
const explore = (f) => {
  const bars = BARS.filter((b) => !f[b.open]).map((b) => [b, ...span(G, b)]), B0 = spot('crag', .32, 0), B1 = spot('crag', .32, 1), ok = new Uint8Array(NX * NZ), seen = new Uint8Array(NX * NZ), todo = [], caves = new Set();
  const can = (i) => { if (ok[i]) return ok[i] === 1; const x = px(i), z = pz(i), a = (x - B0.x) * (B1.x - B0.x) + (z - B0.z) * (B1.z - B0.z), n = (z - B0.z) * (B1.x - B0.x) - (x - B0.x) * (B1.z - B0.z); const y = (G.walk(x, z) > .35 || (f.tide && G.swim(x, z) > .35)) && !(!f.boulder && Math.abs(n) < 1.6 && a > -16 && a < 21) && !closed(x, z, f); ok[i] = y ? 1 : 2; return y; };
  const near = (x, z, see) => { for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const i = at(x, z) + a + b * NX; if (see(i)) return i; } return -1; }, put = (x, z) => { const i = near(x, z, can); if (i < 0 || seen[i]) return false; seen[i] = 1; todo.push(i); return true; };
  put(TOWNS.lull.x, TOWNS.lull.z);
  for (let more = true; more;) {
    while (todo.length) { const i = todo.pop(), x = px(i), z = pz(i); for (const d of [1, -1, NX, -NX]) { const j = i + d; if (j < 0 || j >= seen.length || seen[j] || !can(j)) continue; const X = px(j), Z = pz(j); if (bars.some(([b, l, r]) => (x - b.x) * b.nx + (z - b.z) * b.nz <= 0 && (X - b.x) * b.nx + (Z - b.z) * b.nz > 0 && (X - b.x) * b.ux + (Z - b.z) * b.uz > -l - 1 && (X - b.x) * b.ux + (Z - b.z) * b.uz < r + 1)) continue; seen[j] = 1; todo.push(j); } }
    more = false; for (const g of GATES) { if (g.a[0] !== 'over') continue; const c = g.b[0], here = near(g.a[1], g.a[2], (i) => seen[i]) >= 0; if (here && !caves.has(c) && !barred('over', c, f)) { caves.add(c); more = true; } if (caves.has(c) && !here && put(g.a[1], g.a[2])) more = true; }
  }
  const where = new Set(caves); for (let i = 0; i < seen.length; i++) if (seen[i]) { const a = (areas[i] ??= areaAt('over', px(i), pz(i))?.id || ''); if (!where.has(a) && (TOWNS[a] || isOpen(a, px(i), f))) where.add(a); }
  return { where, can: (x, z) => near(x, z, (i) => seen[i]) >= 0 };
};
// The story a flag at a time: [what has just happened, the places that open with it]
const STORY = [
  ['partner', 'lull puddle spit gloam'], ['balls', 'dapple dappleN dappleS fern'], ['first', ''], ['duo1', ''], ['t_fern light', 'thorn echo north cob ferry swan crag'], ['echo', ''], ['t_cob force', ''], ['boulder', 'diglett shell gull cop lark larkS'], ['wren2', ''], ['harbour', ''],
  ['t_gull tide', 'wind r9 deeps r10 power lavender'], ['t_wind wind', 'tarnW tarnE hoarW hoar brow cradle'], ['wren3', ''], ['t_hoar', 'melt works'], ['works key', ''], ['t_cop', 'ash cove vaultI gannet cin vault'], ['t_cin', 'scorch scorchE mourn mournE'], ['t_gloam', 'toll kettle isle indigoLake'], ['bridge wren4', 'spire'], ['end', 'cerulean'],
];
test('Kanto opens in the order of the story, and the next goal can always be reached', () => {
  const S = fresh('Robin', {}), f = S.f; f.intro = f.met = 1; const open = new Set(), done = TOWNS8.map((k) => 't_' + k); let last = '', seen;
  for (const [flags, places] of STORY) {
    for (const k of flags.split(' ')) f[k] = 1; for (const k of places.split(' ').filter(Boolean)) open.add(k); if (!/^(first|duo1|echo|wren2|harbour|wren3|works key)$/.test(flags)) seen = explore(f); const { where, can } = seen;
    assert.deepEqual([...where].filter((k) => !['sea', 'mere', 'indigoLake'].includes(k) && !open.has(k)), [], `too early, after ${flags}`); assert.deepEqual([...open].filter((k) => !['mere', 'indigoLake'].includes(k) && !where.has(k)), [], `cannot be reached after ${flags}`);
    const [text, to] = goal(S); if (flags !== 'wren2') assert.notEqual(text, last, `${flags}: nothing new to do`); last = text;
    if (to) { assert.equal(to[0], 'over'); assert.ok(can(to[1], to[2]), `${flags}: "${text}" cannot be reached`); assert.ok(way(['over', TOWNS.lull.x, TOWNS.lull.z], to, f), `${flags}: no arrow to "${text}"`); }

    for (const k of TOWNS8) if (!barred('over', k + '/hall', f) && !f['t_' + k]) assert.equal(done.find((t) => !f[t]), 't_' + k, `${k}'s Gym is open too early`);
    // nothing wild is far above the next Gym Leader
    const due = TOWNS8.find((k) => !f['t_' + k]), ace = due ? TRAINERS[KEEPERS[due].id].band.at(-1)[1] : 70;
    for (const k of where) if (WILD[k]) for (const wet of [false, true]) for (let i = 0; i < 60; i++) { const w = draw(k, 12, wet, Math.random, lid(S)); if (w) assert.ok(w.lv <= ace, `${k}: ${w.id} ${w.lv} before ${due}`); }
  }
});
test('a place opens with wild Pokémon that suit its Badge', () => {
  const need = { partner: 0, balls: 0, t_fern: 1, t_cob: 2, t_gull: 3, t_wind: 4, t_hoar: 5, t_cop: 6, t_cin: 7, t_gloam: 8 };
  for (const [k, u] of Object.entries(OPENS)) for (const [id, lo] of WILD[k] || []) assert.ok(lo <= lid({ f: Object.fromEntries(TOWNS8.slice(0, need[u]).map((t) => ['t_' + t, 1])) }), `${k}: ${id} starts at ${lo}`);
  for (const k of ['puddle', 'spit']) for (const [id, , hi] of WILD[k]) assert.ok(hi <= 9, `${k}: ${id} ${hi}`);
});
test('Gym Leaders, rivals and the League get steadily stronger, and every story battle exists', () => {
  const src = readFileSync(new URL('./library/pokebell/js/scenes.js', import.meta.url), 'utf8'); for (const [, id] of src.matchAll(/(?:g\.fight\(|rival\(g, |duo\(g, )'(\w+)'/g)) assert.ok(TRAINERS[id], id);
  const top = (id) => Math.max(...TRAINERS[id].band.map((q) => q[1])), line = ['wren1', 'dampA', ...TOWNS8.map((k) => KEEPERS[k].id), 'wren4', 'hushS1', 'hushS2', 'agatha', 'lance', 'wren5'].map(top);
  for (let i = 1; i < line.length; i++) assert.ok(line[i] > line[i - 1] && line[i] - line[i - 1] <= 8, `${line}`);
  for (const id in GREATS) assert.ok(GREATS[id].map === 'over' || CAVES[GREATS[id].map], id); for (const z of ZONES) assert.ok(z.map === 'over' || CAVES[z.map]); for (const k in HOUSES) assert.ok(TOWNS[k]);
});

test('journeys join: the later copy of each, and a guest’s go only where there is room', () => {
  const j = (id, when, n = 0) => ({ ...fresh('Robin', {}), id, at: 1, when, book: Object.fromEntries(SPECIES.slice(0, n).map((s) => [s.id, [1, 1, 0]])) });
  const a = { v: 1, slots: [j('a', 5), null, null], opts: {}, gone: ['x'] }, b = { v: 1, slots: [j('a', 9, 30), j('b', 2), j('x', 3)], opts: {}, gone: [] };
  const m = merge(a, b); assert.deepEqual(m.slots.map((s) => s?.id ?? null), ['a', 'b', null]); assert.equal(m.slots[0].when, 9);
  assert.deepEqual(progress(m), ['30 of 150 Pokémon', 0.2]); assert.ok(!progress({ slots: [null, null, null] }));
  assert.equal(merge(guest({ slots: [j('g', 99), null, null] }, b), b).slots.filter((s) => s.id === 'g').length, 0);
});

test('everyone in the cast can be drawn, and cheaply', () => {
  const all = [...Object.values(LOOK), ...Object.values(TRAINERS).map((t) => t.look).filter((l) => l && typeof l === 'object'), ...STYLES.flatMap((style) => [{ style, kid: 1 }, { style, hat: 'cap', skirt: '#a33' }]), ...Array.from({ length: 30 }, (_, i) => passer(i))];
  for (const o of all) {
    const d = person(o), n = d.pos.length / 3, who = JSON.stringify(o); assert.ok(d.tris < 9000, who); assert.ok(d.pos.every(Number.isFinite), who); assert.ok(d.idx.every((i) => i < n), who);
    for (let i = 0; i < n; i++) assert.equal(d.sw[i * 4] + d.sw[i * 4 + 1] + d.sw[i * 4 + 2] + d.sw[i * 4 + 3], 255, who);
  }
});
