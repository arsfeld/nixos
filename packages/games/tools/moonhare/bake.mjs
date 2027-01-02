// node tools/moonhare/bake.mjs [names…]: writes library/moonhare/models.bin from models.mjs. Needs
// meshoptimizer (npm i meshoptimizer anywhere above, or MESHOPT=<path to its index.js>). With names,
// only those are made again and the rest are kept from .cache.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { bake } from './sculpt.mjs';
const { MeshoptSimplifier: simp } = await import(process.env.MESHOPT || 'meshoptimizer'); await simp.ready; simp.useExperimentalFeatures = true;
const { MODELS } = await import('./models.mjs'), { PROPS } = await import('./props.mjs'), { BOSSES } = await import('./bosses.mjs');
const all = { ...MODELS, ...PROPS, ...BOSSES }, dir = process.env.CACHE || '/tmp/moonhare-cache'; mkdirSync(dir, { recursive: true });
const only = process.argv.slice(2), head = {}, parts = []; let at = 0;
const add = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = at; parts.push(b); at += b.length; const pad = (4 - (at % 4)) % 4; if (pad) { parts.push(Buffer.alloc(pad)); at += pad; } return o; };
for (const [name, [opts, make]] of Object.entries(all)) {
  const file = `${dir}/${name}.json`, key = JSON.stringify(opts) + make; let m = existsSync(file) ? JSON.parse(readFileSync(file)) : null;
  if (!m || m.key !== key || only.includes(name)) { const t = Date.now(); m = { key, ...bake(make, opts, simp) }; writeFileSync(file, JSON.stringify(m)); console.log(name.padEnd(12), m.pos.length, 'points', m.lods.map((l) => l.length / 3).join('/'), 'triangles', Date.now() - t, 'ms'); }
  const n = m.pos.length, lo = [0, 1, 2].map((a) => m.pos.reduce((v, p) => Math.min(v, p[a]), 1e9)), hi = [0, 1, 2].map((a) => m.pos.reduce((v, p) => Math.max(v, p[a]), -1e9)), b = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  const h = head[name] = { n, lo, hi, tri: m.lods.map((l) => l.length) };
  h.pos = add(Uint16Array.from(m.pos.flatMap((p) => p.map((v, a) => Math.round((v - lo[a]) / (hi[a] - lo[a] || 1) * 65535))))); h.nor = add(Int8Array.from(m.nor.flatMap((p) => p.map((v) => Math.round(v * 127)))));
  h.col = add(Uint8Array.from(m.col.flatMap((p) => p.map(b)))); h.mat = add(Uint8Array.from(m.mat.flatMap((p) => p.map(b)))); h.idx = add(Uint16Array.from(m.lods.flat()));
  if (m.skin) { h.bones = m.bones.map((q) => [q.name, q.pos, q.parent]); h.si = add(Uint8Array.from(m.skin[0].flat())); h.sw = add(Uint8Array.from(m.skin[1].flatMap((w) => { const r = w.map(b); r[0] += 255 - r.reduce((a, c) => a + c); return r; }))); }
}
const j = Buffer.from(JSON.stringify(head)), len = Buffer.alloc(4), pad = Buffer.alloc((4 - (j.length % 4)) % 4, 32); len.writeUInt32LE(j.length + pad.length);
const out = new URL('../../library/moonhare/models.bin', import.meta.url); writeFileSync(out, Buffer.concat([len, j, pad, ...parts])); console.log(Object.keys(head).length, 'models', ((at + j.length) / 1024) | 0, 'KB');
