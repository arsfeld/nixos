// Gen1Recomp keeps the game's save files in one localStorage key, each with the time it was written.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k),
};
await import('./web/games.js');
await import('./gen1recomp/page/files.js');
const bytes = (s) => new TextEncoder().encode(s), text = (b) => new TextDecoder().decode(b);

test('files come back as they were written, and deleted ones do not', async () => {
  store.clear();
  const odd = Uint8Array.from({ length: 40000 }, (_, i) => (i * 7919) >> 3);
  await Gen1Files.put({ 'save_red.lua': bytes('return {}'), 'slots/a.bin': odd }, 'Red');
  await Gen1Files.put({ 'save_red.lua': null }, 'Red');
  const all = await Gen1Files.all();
  assert.deepEqual(Object.keys(all), ['slots/a.bin']);
  assert.deepEqual(all['slots/a.bin'], odd);
  assert.deepEqual(GAMES.gen1recomp.progress(Gen1Files.read()), ['Red', null]);
});

test('two browsers keep the newest copy of each file, and a deletion counts', () => {
  const a = { files: { x: { t: 5, d: 'old' }, y: { t: 9 } }, last: { n: 'Red', t: 9 } };
  const b = { files: { x: { t: 7, d: 'new' }, y: { t: 3, d: 'gone' }, z: { t: 1, d: 'z' } }, last: { n: 'Gold', t: 7 } };
  for (const [p, q] of [[a, b], [b, a]]) {
    const out = JSON.parse(mergeSaves('gen1recomp', JSON.stringify(p), JSON.stringify(q)));
    assert.deepEqual(out.files, { x: { t: 7, d: 'new' }, y: { t: 9 }, z: { t: 1, d: 'z' } });
    assert.equal(out.last.n, 'Red');
  }
});

test('a write is newer than what it replaces even if the clock went back', async () => {
  const t = Date.now() + 1e9;
  store.set('gen1recomp.v1', JSON.stringify({ files: { s: { t, d: '' } } }));
  await Gen1Files.put({ s: bytes('later') }, 'Blue');
  assert.ok(Gen1Files.read().files.s.t > t);
});

test('what was made from a cartridge survives being packed', async () => {
  const files = { 'a/b.lua': bytes('return 1'), empty: new Uint8Array(), 'c.png': bytes('x'.repeat(5000)) };
  const back = await Gen1Files.unbundle(await Gen1Files.bundle(files));
  assert.deepEqual(Object.keys(back), Object.keys(files));
  for (const k in files) assert.equal(text(back[k]), text(files[k]));
});
