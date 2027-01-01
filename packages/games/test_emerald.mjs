// Pokémon Emerald saves: the higher of two rotating save slots wins, and progress names badges and time.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k),
};
await import('./web/games.js');

const SECTOR = 4096, SECTORS = 14, FLASH = 128 * 1024;
// The port's SaveBlock1 layout (sector 4 is 0x0f0c); vanilla is 0x0f08.
const SIZES = [0x0f2c, 0x0f80, 0x0f80, 0x0f80, 0x0f0c, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x07d0];

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const checksum = (b, o, size) => {
  let sum = 0;
  for (let i = 0; i + 3 < size; i += 4) sum = (sum + u32(b, o + i)) >>> 0;
  return ((sum >>> 16) + (sum & 0xffff)) & 0xffff;
};

// slots: [{ slot, counter, hours, minutes, badges, sizes? }]
function makeFlash(slots, sizes = SIZES) {
  const b = new Uint8Array(FLASH).fill(0xff);
  for (const s of slots) {
    for (let id = 0; id < SECTORS; id++) {
      const o = (s.slot * SECTORS + id) * SECTOR, size = sizes[id];
      for (let i = 0; i < size; i++) b[o + i] = 0;
      b[o] = (id * 31 + 1) & 0xff;
      b[o + 1] = (s.counter + id) & 0xff;
      if (id === 0) {
        b[o + 0x0e] = (s.hours || 0) & 0xff;
        b[o + 0x0f] = ((s.hours || 0) >> 8) & 0xff;
        b[o + 0x10] = s.minutes || 0;
      }
      if (id === 2) for (let n = 1; n <= (s.badges || 0); n++) {
        const bit = 0x866 + n;
        b[o + 0x1270 - 0xf80 + (bit >> 3)] |= 1 << (bit & 7);
      }
      const cs = checksum(b, o, size);
      b[o + 0xff4] = id; b[o + 0xff5] = 0;
      b[o + 0xff6] = cs & 0xff; b[o + 0xff7] = cs >> 8;
      b[o + 0xff8] = 0x25; b[o + 0xff9] = 0x20; b[o + 0xffa] = 0x01; b[o + 0xffb] = 0x08;
      b[o + 0xffc] = s.counter & 0xff; b[o + 0xffd] = (s.counter >>> 8) & 0xff;
      b[o + 0xffe] = (s.counter >>> 16) & 0xff; b[o + 0xfff] = (s.counter >>> 24) & 0xff;
    }
  }
  return b;
}

const save = (bytes, at = 0) => ({ flash: Buffer.from(bytes).toString('base64'), at });
const merged = (mine, theirs) => JSON.parse(mergeSaves('emerald', JSON.stringify(mine), JSON.stringify(theirs)));

test('Emerald saves keep whichever save has the higher counter, from either side', () => {
  const old = save(makeFlash([{ slot: 1, counter: 5 }]));
  const next = save(makeFlash([{ slot: 0, counter: 6 }]));
  assert.equal(merged(old, next).flash, next.flash);
  assert.equal(merged(next, old).flash, next.flash);

  // The game's own slot picker treats counter 0 as newer than 0xFFFFFFFF (the wrapped counter).
  const wrapped = save(makeFlash([{ slot: 0, counter: 0xffffffff }, { slot: 1, counter: 0 }]));
  const before = save(makeFlash([{ slot: 0, counter: 0xfffffffe }]));
  assert.equal(merged(before, wrapped).flash, wrapped.flash);
  assert.equal(merged(wrapped, before).flash, wrapped.flash);
});

test('the same counter falls back to the later write, and a broken save loses', () => {
  const a = save(makeFlash([{ slot: 1, counter: 7 }]), 100);
  const b = save(makeFlash([{ slot: 1, counter: 7 }]), 200);
  assert.equal(merged(a, b).flash, b.flash);
  assert.equal(merged(b, a).flash, b.flash);

  const broken = save(makeFlash([{ slot: 1, counter: 9 }]));
  const raw = Buffer.from(broken.flash, 'base64');
  raw[14 * 4096] ^= 0xff;
  broken.flash = raw.toString('base64');
  assert.equal(merged(a, broken).flash, a.flash);
  assert.equal(merged(broken, a).flash, a.flash);
});

test('an older vanilla-layout save still reads', () => {
  const vanilla = [0x0f2c, 0x0f80, 0x0f80, 0x0f80, 0x0f08, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x0f80, 0x07d0];
  const old = save(makeFlash([{ slot: 0, counter: 3, hours: 2, minutes: 4 }], vanilla));
  assert.deepEqual(GAMES.emerald.progress(old), ['2h 4m', null]);
});

test('progress reads badges and play time from the newest save slot', () => {
  const s = save(makeFlash([
    { slot: 0, counter: 1, hours: 1, minutes: 0, badges: 1 },
    { slot: 1, counter: 2, hours: 5, minutes: 12, badges: 3 },
  ]));
  assert.deepEqual(GAMES.emerald.progress(s), ['3 badges · 5h 12m', null]);
  assert.equal(GAMES.emerald.progress(save(makeFlash([{ slot: 1, counter: 1 }]))), null);
});
