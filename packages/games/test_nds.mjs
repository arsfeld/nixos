// DS saves: one .sav per game code, gzipped when possible, and merged per game by newest write.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k),
};
await import('./web/games.js');
await import('./library/nds/js/saves.js');
await import('./library/nds/js/resume.js');

const dumps = (bytes) => Buffer.from(bytes).toString('hex');

test('DS saves keep the newest save of each game from both sides', () => {
  const mine = { saves: { ADAE: { t: 10, n: 'Old', z: 0, d: 'AA' }, BCDE: { t: 50, n: 'Mine', z: 0, d: 'MM' } } };
  const theirs = { saves: { ADAE: { t: 20, n: 'New', z: 0, d: 'BB' }, CDEF: { t: 5, n: 'Theirs', z: 0, d: 'CC' } } };
  const out = JSON.parse(mergeSaves('nds', JSON.stringify(mine), JSON.stringify(theirs)));
  assert.deepEqual(out.saves, {
    ADAE: { t: 20, n: 'New', z: 0, d: 'BB' },
    BCDE: { t: 50, n: 'Mine', z: 0, d: 'MM' },
    CDEF: { t: 5, n: 'Theirs', z: 0, d: 'CC' },
  });
  assert.deepEqual(GAMES.nds.progress(out), ['Mine', null]);
});

test('a guest\'s DS saves join the account without dropping either side', () => {
  const guest = { saves: { ADAE: { t: 30, n: 'Guest', z: 0, d: 'GG' } } };
  const account = { saves: { ADAE: { t: 20, n: 'Acct', z: 0, d: 'AA' }, ZZZZ: { t: 1, n: 'Other', z: 0, d: 'ZZ' } } };
  const out = JSON.parse(mergeSaves('nds', JSON.stringify(guest), JSON.stringify(account), true));
  assert.equal(out.saves.ADAE.d, 'GG');
  assert.equal(out.saves.ZZZZ.d, 'ZZ');
  assert.deepEqual(GAMES.nds.progress(out), ['Guest', null]);
});

test('a save survives encode and decode, compressed when it is sparse', async () => {
  const sparse = new Uint8Array(512 * 1024).fill(0xff);
  for (let i = 0; i < sparse.length; i += 4096) sparse[i] = i & 0xff;
  const entry = await NdsSaves.encode(sparse);
  if (typeof CompressionStream === 'function') {
    assert.equal(entry.z, 1);
    assert.ok(entry.d.length < 20000, `compressed save is ${entry.d.length} chars`);
  }
  assert.equal(dumps(await NdsSaves.decode(entry)), dumps(sparse));

  const random = crypto.getRandomValues(new Uint8Array(1000));
  const raw = await NdsSaves.encode(random);
  assert.equal(dumps(await NdsSaves.decode(raw)), dumps(random));
});

test('put, get, list and remove keep saves in the shared game key', async () => {
  store.clear();
  await NdsSaves.put('ADAE', new Uint8Array([1, 2, 3]), 'Title A');
  await NdsSaves.put('BCDE', new Uint8Array([4, 5]), 'Title B');
  assert.equal(JSON.parse(store.get('nds.v1')).saves.ADAE.n, 'Title A');
  assert.deepEqual(dumps(await NdsSaves.decode(NdsSaves.get('BCDE'))), '0405');
  assert.deepEqual(NdsSaves.list().map((e) => e.n), ['Title B', 'Title A']);
  NdsSaves.remove('ADAE');
  assert.equal(NdsSaves.get('ADAE'), null);
  assert.equal(NdsSaves.list().length, 1);
});

test('fast-resume snapshots round-trip with their game, ROM size and time', async () => {
  const raw = new Uint8Array(256 * 1024).fill(0xff);
  for (let i = 0; i < raw.length; i += 4096) raw[i] = i & 0xff;
  raw.set(crypto.getRandomValues(new Uint8Array(64)), 64);
  const container = await NdsResume.pack(
    { t: 1798730123456, code: 'ADAE', title: 'Pokémon HeartGold', romSize: 134217728 }, raw,
  );
  const meta = NdsResume.peek(container);
  assert.deepEqual(
    { t: meta.t, code: meta.code, title: meta.title, romSize: meta.romSize },
    { t: 1798730123456, code: 'ADAE', title: 'Pokémon HeartGold', romSize: 134217728 },
  );
  const back = await NdsResume.unpack(container);
  assert.equal(dumps(back.raw), dumps(raw));
  assert.equal(back.code, 'ADAE');
  const badMagic = container.slice();
  badMagic[0] = 0;
  assert.equal(NdsResume.peek(badMagic), null);
  const short = container.slice(0, 20);
  assert.equal(NdsResume.peek(short), null);
});

test('saves still work when the browser cannot compress', async () => {
  const original = globalThis.CompressionStream;
  globalThis.CompressionStream = undefined;
  try {
    const data = new Uint8Array([9, 8, 7, 6]);
    const entry = await NdsSaves.encode(data);
    assert.equal(entry.z, 0);
    assert.deepEqual([...await NdsSaves.decode(entry)], [9, 8, 7, 6]);
  } finally {
    globalThis.CompressionStream = original;
  }
});
