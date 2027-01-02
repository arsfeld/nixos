// web/pace.js: a fast device keeps every pixel, a slow one ends up smooth, and a change that
// does not help is taken back. `cost(pixels)` is how long a made-up device takes over a frame.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const CODE = readFileSync(new URL('./web/pace.js', import.meta.url), 'utf8');

function device({ chip, w = 1280, h = 800, ratio = 1.5, store = new Map(), day = 20000 }) {
  let now = 0; const sent = [], page = {
    devicePixelRatio: ratio, innerWidth: w, innerHeight: h, location: { pathname: '/trestle/' }, navigator: { sendBeacon: (_, b) => sent.push(JSON.parse(b.text)) },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, performance: { now: () => now }, Date: { now: () => day * 864e5 },
    Blob: class { constructor([text]) { this.text = text; } }, addEventListener() {}, requestAnimationFrame() {},
    document: { hidden: false, createElement: () => ({ getContext: () => ({ RENDERER: 1, getExtension: () => null, getParameter: () => chip }) }) },
  };
  page.window = page.globalThis = page; vm.runInNewContext(CODE, page); const { Pace } = page; let dpr = Pace.dpr(2.5), changes = 0; Pace.on(() => { dpr = Pace.dpr(2.5); changes++; });
  return { Pace, store, sent, get dpr() { return dpr; }, get changes() { return changes; }, play(s, cost) { let dt; for (let t = 0; t < s; t += dt) { dt = cost(w * h * dpr * dpr); now += dt * 1000; Pace.tick(dt); } return 1 / dt; } };
}
const TABLET = 'ANGLE (ARM, Mali-G57, OpenGL ES 3.2)';

test('a fast phone keeps every pixel', () => {
  const d = device({ chip: 'Apple GPU', w: 393, h: 852, ratio: 3 }); d.play(120, () => 1 / 60);
  assert.deepEqual([d.dpr, d.changes, d.Pace.light, d.Pace.weak, d.Pace.map(2048)], [2.5, 0, false, false, 2048]);
});
test('a phone saving its battery at 30 frames a second is left sharp', () => {
  const d = device({ chip: 'Apple GPU', w: 393, h: 852, ratio: 3 }); d.play(20, () => 1 / 30);
  assert.equal(d.dpr, 2.5); d.play(600, () => 1 / 30); assert.ok(d.changes < 12);
});
test('a slow tablet starts with fewer pixels and cheaper shadows', () => {
  const d = device({ chip: TABLET }); assert.ok(1280 * 800 * d.dpr ** 2 <= 1.25e6); assert.ok(d.dpr >= 1); assert.ok(d.Pace.weak && d.Pace.light); assert.equal(d.Pace.map(2048), 1024);
});
test('pixels are given up until frames come on time, and the next visit starts there', () => {
  const cost = (px) => Math.max(1 / 90, px * 20e-9), d = device({ chip: TABLET }); assert.ok(d.play(15, cost) > 53);
  const again = device({ chip: TABLET, store: d.store }); assert.equal(again.dpr, d.dpr); again.play(15, cost); assert.equal(again.changes, 0);
  assert.ok(device({ chip: TABLET, store: d.store, day: 20001 }).dpr > d.dpr);
});
test('a slow chip nobody listed is found out as it plays', () => {
  const d = device({ chip: 'Unknown' }); assert.equal(d.dpr, 1.5); assert.ok(d.play(15, (px) => Math.max(1 / 60, px * 11e-9)) > 53); assert.ok(d.dpr >= .75);
});
test('fewer pixels are taken back when it is not pixels that are slow', () => {
  const d = device({ chip: 'Unknown' }); d.play(20, () => .024); assert.equal(d.dpr, 1.5);
});
// A screen that refreshes `rate` times a second: a frame is shown at the first refresh after its
// `cost(n)` milliseconds are over, and the next one starts there.
function screen({ rate = 90, cost, store = new Map(), chip = TABLET }) {
  let now = 0, queue = [], n = 0, last = 0, busy = 0; const shown = [], page = {
    devicePixelRatio: 1.75, innerWidth: 686, innerHeight: 1037, location: { pathname: '/hairpin/' }, navigator: {}, performance: { now: () => now }, Date: { now: () => 20000 * 864e5 }, addEventListener() {}, Blob,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, requestAnimationFrame: (f) => queue.push(f),
    document: { hidden: false, createElement: () => ({ getContext: () => ({ RENDERER: 1, getExtension: () => null, getParameter: () => chip }) }) },
  };
  page.window = page.globalThis = page; vm.runInNewContext(CODE, page); page.Pace.dpr(2);
  const frame = (t) => { page.requestAnimationFrame(frame); if (last) { page.Pace.tick((t - last) / 1000); shown.push(t - last); } last = t; busy = t + cost(n++); }; page.requestAnimationFrame(frame);
  return { store, run(s) { shown.length = 0; for (const end = now + s * 1000; now < end;) { now += 1000 / rate; if (now < busy) continue; const q = queue; queue = []; for (const f of q) f(now); } return shown.slice(); } };
}
const spread = (a) => new Set(a.slice(-200).map(Math.round)).size;
test('a slow chip that cannot keep up draws evenly, and remembers the beat', () => {
  const cost = (n) => (n % 3 ? 18 : 28), d = screen({ cost }), s = d.run(20); assert.ok(spread(s.slice(0, 150)) > 1); assert.equal(spread(s), 1); assert.ok(Math.abs(s.at(-1) - 1000 / 30) < 1);
  const again = screen({ cost, store: d.store }).run(5); assert.equal(spread(again), 1);
});
test('the beat quickens when the game gets lighter, and is not kept retrying when it does not', () => {
  let ms = 30; const d = screen({ cost: () => ms }); d.run(30); const long = d.run(600); assert.ok(long.filter((t) => Math.abs(t - 1000 / 30) > 1).length < long.length * .05);
  ms = 6; assert.ok(d.run(2000).at(-1) < 12);
});
test('a fast device is never held to a beat', () => {
  const s = screen({ rate: 60, chip: 'Apple GPU', cost: (n) => (n % 40 ? 5 : 20) }).run(60); assert.ok(s.filter((t) => t < 17).length > s.length * .9);
});
test('the report says how it ran', () => {
  const d = device({ chip: TABLET }); d.play(40, () => .02); const r = d.sent[0];
  assert.equal(r.game, 'trestle'); assert.equal(r.p50, 20); assert.equal(r.p95, 20); assert.equal(r.chip, TABLET); assert.ok(JSON.stringify(r).length < 1000);
});
test('the cheap shadow goes where three.js keeps its own', () => {
  for (const f of ['trestle/js', 'rillwork']) {
    const src = readFileSync(new URL(`./library/${f}/three.module.min.js`, import.meta.url), 'utf8'), i = src.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'), chunk = src.slice(i - 200, i + 6000).replaceAll('\\n', '\n').replaceAll('\\t', '\t');
    const T = { ShaderChunk: { shadowmap_pars_fragment: chunk } }; device({ chip: 'Apple GPU' }).Pace.three(T); assert.equal(T.ShaderChunk.shadowmap_pars_fragment, chunk);
    device({ chip: TABLET }).Pace.three(T); const out = T.ShaderChunk.shadowmap_pars_fragment; assert.equal(out.match(/floor\( q \)/g).length, 2); assert.ok(!out.includes('1.0 / 17.0') && out.includes('VSMShadow'));
  }
});
