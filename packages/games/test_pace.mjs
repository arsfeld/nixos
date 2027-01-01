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
