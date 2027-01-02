// Builds Pokébell's 3D Pokémon models from the optimized Gen 1 GLBs published by
// Pokemon-3D-api/assets. Each species becomes one compact, gzipped .pkm file in
// library/pokebell/models/: a single mesh with an atlas texture, normalized to one unit tall.
//
// Needs Node with: @gltf-transform/core @gltf-transform/extensions draco3d sharp
// Run from packages/games: node tools/pokebell-models.mjs [dex ...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3d';
import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPECIES } from '../library/pokebell/js/data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../library/pokebell/models');
const CACHE = path.resolve(process.env.POKEBELL_MODEL_CACHE || path.join(tmpdir(), 'pokebell-models'));
const SRC = (n) => `https://raw.githubusercontent.com/Pokemon-3D-api/assets/main/models/opt/regular/${n}.glb`;
const MAX_TEX = 256, PAD = 2, PAD_PAD = 4;
// Models from Sketchfab face different ways. Degrees to turn around Y so the front faces +z.
export const HEADING = { pikachu: 180, flareon: 90 };
// A few snake models are shipped straight up as a needle; curl them into an upright S and thicken.
export const BEND = { ekans: [.5, 2.6], arbok: [.48, 1.5], dratini: [.4, 2.2], dragonair: [.44, 2.4] };
// Species that hover or fly and should idle a little above the ground.
export const FLY = new Set(['caterpie', 'metapod', 'butterfree', 'weedle', 'kakuna', 'beedrill', 'zubat', 'golbat', 'venonat', 'venomoth', 'gastly', 'haunter', 'magnemite', 'magneton', 'voltorb', 'electrode', 'articuno', 'zapdos', 'moltres', 'dratini', 'dragonair', 'dragonite', 'mew', 'mewtwo']);
const GREAT = new Set(['articuno', 'lapras', 'mewtwo', 'moltres', 'zapdos']);

for (const d of [CACHE, OUT]) mkdirSync(d, { recursive: true });

async function get(url, to, min = 1000) {
  if (existsSync(to) && (await import('node:fs')).statSync(to).size >= min) return to;
  const r = await fetch(url, { headers: { 'User-Agent': 'pokebell-models/1' } });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  writeFileSync(to, Buffer.from(await r.arrayBuffer()));
  return to;
}
async function pool(items, n, f) {
  let i = 0, done = 0;
  const run = async () => { while (i < items.length) { const k = i++; await f(items[k], k); if (++done % 10 === 0) console.log(`  ${done}/${items.length}`); } };
  await Promise.all(Array.from({ length: n }, run));
}

const sizesFile = path.join(CACHE, 'sizes.json');
let heights = existsSync(sizesFile) ? JSON.parse(readFileSync(sizesFile, 'utf8')) : {};
async function heightsOf(ids) {
  const miss = ids.filter((n) => !heights[n]);
  await pool(miss, 8, async (n) => {
    const r = await fetch(`https://pokeapi.co/api/v2/pokemon/${n}/`, { headers: { 'User-Agent': 'pokebell-models/1' } });
    if (!r.ok) { console.warn('height', n, r.status); heights[n] = 10; return; }
    const d = await r.json(); heights[n] = d.height || 10;
  });
  if (miss.length) writeFileSync(sizesFile, JSON.stringify(heights));
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });

// column-major 4x4
const mmul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const mpoint = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const mnormal = (m, p) => { const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2], z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2], l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const wmul = (a, b, w) => a.map((v, i) => v * (1 - w) + b[i] * w);

function traverse(node, out) { if (node.getMesh()) out.push(node); for (const c of node.listChildren()) traverse(c, out); }

async function bakeModel(sp) {
  const n = sp.n, name = sp.id;
  const glb = await get(SRC(n), path.join(CACHE, `${n}.glb`));
  const doc = await io.read(glb), root = doc.getRoot();
  // Some GLBs ship in a T-pose or stretched bind pose; if an idle/wait/appear clip exists, bake its first frame.
  const clips = root.listAnimations();
  const clip = clips.find((a) => /idle|wait|stand|appear/i.test(a.getName()) && !/sleep|ko|damage|attack|stun|down|run|walk|jump|turn|eat|roar/i.test(a.getName())) || clips.find((a) => /loop/i.test(a.getName()) && !/run|walk|sleep|sleep|stun|down|attack/i.test(a.getName()));
  if (clip) for (const ch of clip.listChannels()) {
    const path = ch.getTargetPath(), node = ch.getTargetNode(), val = ch.getSampler().getOutput().getElement(0, []);
    if (!node || !val?.length) continue;
    if (path === 'translation') node.setTranslation(val);
    else if (path === 'rotation') node.setRotation(val);
    else if (path === 'scale') node.setScale(val);
  }
  const meshNodes = [];
  for (const sc of root.listScenes()) for (const c of sc.listChildren()) traverse(c, meshNodes);
  const skinMats = new Map();
  const matsOf = (skin) => {
    if (skinMats.has(skin)) return skinMats.get(skin);
    const joints = skin.listJoints(), ibm = skin.getInverseBindMatrices(), mats = joints.map((j, i) => mmul(j.getWorldMatrix(), ibm.getElement(i, [])));
    skinMats.set(skin, mats); return mats;
  };

  const texMap = new Map(), texList = [], prims = [];
  const texKey = (t, factor, alpha) => {
    if (t) { if (!texMap.has(t)) { const k = texList.length; texMap.set(t, k); texList.push({ t, bytes: t.getImage(), mime: t.getMimeType(), ws: t.getWrapS?.() ?? 10497, wt: t.getWrapT?.() ?? 10497 }); } return texMap.get(t); }
    const c = factor.map((v) => Math.max(0, Math.min(255, Math.round(v * 255))));
    if (alpha) c[3] = Math.round(c[3] * alpha);
    const key = 'c:' + c.join(','); if (!texMap.has(key)) { const k = texList.length; texMap.set(key, k); texList.push({ color: c }); } return texMap.get(key);
  };

  let headWorld = null;
  for (const node of meshNodes) {
    const mesh = node.getMesh(), skin = node.getSkin(), world = node.getWorldMatrix(), mats = skin ? matsOf(skin) : null;
    if (!headWorld && skin) {
      const h = skin.listJoints().find((j) => /(^|[^a-z])head/i.test(j.getName()) || /skull/i.test(j.getName()));
      if (h) headWorld = h.getWorldTranslation();
    }
    for (const prim of mesh.listPrimitives()) {
      const mode = prim.getMode(); if (mode !== 4) continue;
      const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), U = prim.getAttribute('TEXCOORD_0');
      const J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
      const I = prim.getIndices();
      const mat = prim.getMaterial(), factor = mat?.getBaseColorFactor() || [1, 1, 1, 1], alphaMode = mat?.getAlphaMode() || 'OPAQUE';
      const tk = texKey(mat?.getBaseColorTexture() || null, factor, alphaMode === 'OPAQUE' ? 0 : 1);
      if (!P) continue;
      const pos = new Float32Array(P.getCount() * 3), nor = new Float32Array(P.getCount() * 3), uv = new Float32Array(P.getCount() * 2);
      const wdiv = W ? W.getComponentType() : 0;
      for (let i = 0; i < P.getCount(); i++) {
        const p = P.getElement(i, []), nn = N ? N.getElement(i, []) : [0, 1, 0], u = U ? U.getElement(i, []) : [0, 0];
        let tp = p, tn = nn;
        if (mats && J && W) {
          const j = J.getElement(i, []), w = W.getElement(i, []); let s = 0; for (let k = 0; k < 4; k++) s += w[k];
          if (s > 1e-6) {
            tp = [0, 0, 0]; tn = [0, 0, 0];
            for (let k = 0; k < 4; k++) { const wk = w[k] / s; if (!wk) continue; const m = mats[j[k]]; const q = mpoint(m, p), r = mnormal(m, nn); for (let a = 0; a < 3; a++) { tp[a] += q[a] * wk; tn[a] += r[a] * wk; } }
            const l = Math.hypot(...tn) || 1; tn = tn.map((v) => v / l);
          } else { tp = mpoint(mats[j[0]], p); tn = mnormal(mats[j[0]], nn); }
        } else { tp = mpoint(world, p); tn = mnormal(world, nn); }
        pos[i * 3] = tp[0]; pos[i * 3 + 1] = tp[1]; pos[i * 3 + 2] = tp[2];
        nor[i * 3] = tn[0]; nor[i * 3 + 1] = tn[1]; nor[i * 3 + 2] = tn[2];
        uv[i * 2] = u[0]; uv[i * 2 + 1] = u[1];
      }
      const idx = I ? Uint32Array.from(I.getArray()) : Uint32Array.from({ length: P.getCount() }, (_, i) => i);
      prims.push({ pos, nor, uv, idx, tk });
    }
  }
  if (!prims.length) throw new Error(`${name}: no geometry`);

  // ----- decode textures and pack an atlas
  const decoded = [];
  for (let i = 0; i < texList.length; i++) {
    const t = texList[i];
    if (t.color) {
      const px = Buffer.from([t.color[0], t.color[1], t.color[2], t.color[3]]);
      decoded.push({ i, raw: px, w: 1, h: 1, color: 1 });
    } else {
      let img = sharp(Buffer.from(t.bytes));
      const meta = await img.metadata(), mw = Math.min(meta.width || MAX_TEX, MAX_TEX), mh = Math.min(meta.height || MAX_TEX, MAX_TEX);
      const { data, info } = await img.ensureAlpha().resize({ width: mw, height: mh, fit: 'inside', withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
      decoded.push({ i, raw: data, w: info.width, h: info.height });
    }
  }
  // padded copies with edge extrusion
  for (const d of decoded) {
    if (d.color) { const b = Buffer.alloc(PAD_PAD * 2 * PAD_PAD * 2 * 4); for (let y = 0; y < PAD_PAD * 2; y++) for (let x = 0; x < PAD_PAD * 2; x++) b.set(d.raw, (y * PAD_PAD * 2 + x) * 4); d.pw = d.ph = PAD_PAD * 2; d.padded = b; d.pad = PAD_PAD; }
    else {
      const w = d.w, h = d.h, pw = w + PAD * 2, ph = h + PAD * 2, b = Buffer.alloc(pw * ph * 4);
      const at = (x, y) => { x = Math.max(0, Math.min(w - 1, x)); y = Math.max(0, Math.min(h - 1, y)); return (y * w + x) * 4; };
      for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) { const s = at(x - PAD, y - PAD), q = (y * pw + x) * 4; for (let c = 0; c < 4; c++) b[q + c] = d.raw[s + c]; }
      d.pw = pw; d.ph = ph; d.padded = b; d.pad = PAD;
    }
  }
  // shelf pack into a power-of-two atlas
  let size = 64, placed = null;
  const order = [...decoded].sort((a, b) => b.ph - a.ph);
  while (size <= 2048) {
    let x = 0, y = 0, rowH = 0, ok = true; const p = new Map();
    for (const d of order) {
      if (d.pw > size) { ok = false; break; }
      if (x + d.pw > size) { x = 0; y += rowH; rowH = 0; }
      if (y + d.ph > size) { ok = false; break; }
      p.set(d.i, { x, y, w: d.w, h: d.h, pad: d.pad, pw: d.pw, ph: d.ph }); x += d.pw; rowH = Math.max(rowH, d.ph);
    }
    if (ok) { placed = p; break; } size *= 2;
  }
  if (!placed) throw new Error(`${name}: textures will not fit`);
  const comps = decoded.map((d) => { const p = placed.get(d.i); return { input: d.padded, raw: { width: d.pw, height: d.ph, channels: 4 }, left: p.x, top: p.y }; });
  const atlas = await sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comps).webp({ quality: 82, alphaQuality: 85, effort: 4 }).toBuffer();

  // ----- normalize geometry (one unit tall, feet at y=0, centred) and turn to face +z
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of prims) for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = p.pos[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const hgt = Math.max(1e-6, hi[1] - lo[1]), cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2;
  const yaw = (HEADING[name] || 0) * Math.PI / 180, cy = Math.cos(yaw), sy = Math.sin(yaw), bend = BEND[name] || null;
  const norm = (p) => {
    let x = (p[0] - cx) / hgt, y = (p[1] - lo[1]) / hgt, z = (p[2] - cz) / hgt;
    if (bend) { const [R, thick] = bend, phi = Math.PI + Math.PI * y; x = x * thick + R * Math.sin(phi); z = z * thick + R * Math.cos(phi); }
    if (yaw) { const X = x * cy + z * sy, Z = -x * sy + z * cy; x = X; z = Z; }
    return [x, y, z];
  };
  const rotN = (p) => { let x = p[0], y = p[1], z = p[2]; if (yaw) { const X = x * cy + z * sy, Z = -x * sy + z * cy; x = X; z = Z; } const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  const headN = headWorld ? norm(headWorld) : [0, 0.78, 0];

  let totalV = 0, totalI = 0; for (const p of prims) { totalV += p.pos.length / 3; totalI += p.idx.length; }
  const posOut = new Float32Array(totalV * 3), norOut = new Int8Array(totalV * 3), uvOut = new Uint16Array(totalV * 2);
  const idxOut = new Uint32Array(totalI);
  let vo = 0, ioff = 0; const bounds = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] };
  for (const p of prims) {
    const rect = placed.get(p.tk), nv = p.pos.length / 3, tx = texList[p.tk];
    const wrap = (v, mode) => mode === 33071 ? Math.max(0, Math.min(1, v)) : mode === 33648 ? (() => { let q = v % 2; if (q < 0) q += 2; return q > 1 ? 2 - q : q; })() : v - Math.floor(v);
    for (let i = 0; i < nv; i++) {
      const q = norm([p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]]), nn = rotN([p.nor[i * 3], p.nor[i * 3 + 1], p.nor[i * 3 + 2]]);
      posOut.set(q, (vo + i) * 3); norOut.set(nn.map((x) => Math.max(-127, Math.min(127, Math.round(x * 127)))), (vo + i) * 3);
      const u = wrap(p.uv[i * 2], tx?.ws ?? 10497), v = wrap(p.uv[i * 2 + 1], tx?.wt ?? 10497);
      const uu = (rect.x + rect.pad + u * rect.w) / size, vv = (rect.y + rect.pad + v * rect.h) / size;
      uvOut[(vo + i) * 2] = Math.max(0, Math.min(65535, Math.round(uu * 65535))); uvOut[(vo + i) * 2 + 1] = Math.max(0, Math.min(65535, Math.round(vv * 65535)));
      for (let k = 0; k < 3; k++) { bounds.lo[k] = Math.min(bounds.lo[k], q[k]); bounds.hi[k] = Math.max(bounds.hi[k], q[k]); }
    }
    for (let i = 0; i < p.idx.length; i++) idxOut[ioff + i] = p.idx[i] + vo;
    vo += nv; ioff += p.idx.length;
  }
  // compact vertices? leave as is
  const idx16 = totalV <= 65535;
  const idxBytes = idx16 ? Buffer.from(new Uint16Array(idxOut).buffer) : Buffer.from(idxOut.buffer);
  const parts = [Buffer.from(posOut.buffer), Buffer.from(norOut.buffer), Buffer.from(uvOut.buffer), idxBytes, atlas];
  const layout = {}, names = ['pos', 'nor', 'uv', 'idx', 'img']; let off = 0;
  for (let i = 0; i < parts.length; i++) { layout[names[i]] = [off, parts[i].length]; off += parts[i].length; }
  const hInGame = Math.max(0.34, Math.min(2.8, (heights[n] || 10) / 10 * 0.62));
  const meta = { v: 1, dex: n, name, size: +hInGame.toFixed(2), fly: FLY.has(name), yaw: HEADING[name] || 0, head: headN.map((x) => +x.toFixed(4)), lo: bounds.lo.map((x) => +x.toFixed(4)), hi: bounds.hi.map((x) => +x.toFixed(4)), verts: totalV, tris: totalI / 3, atlas: size, idx16, layout };
  const head = Buffer.from(JSON.stringify(meta));
  const file = Buffer.concat([Buffer.from('PKM1'), Buffer.alloc(4), head, ...parts]);
  file.writeUInt32LE(head.length, 4);
  const z = gzipSync(file, { level: 9 });
  writeFileSync(path.join(OUT, `${n}.pkm`), z);
  return { n, raw: file.length, packed: z.length, verts: totalV, atlas: size };
}

const all = SPECIES.map((s) => s.n), want = process.argv.slice(2).map(Number).filter(Boolean), ids = want.length ? want : all;
await heightsOf(all);
const spById = new Map(SPECIES.map((s) => [s.n, s]));
await pool(ids, 4, async (n) => {
  const r = await bakeModel(spById.get(n));
  console.log(`${String(r.n).padStart(3)} ${spById.get(n).id.padEnd(12)} ${String(r.verts).padStart(5)}v atlas ${r.atlas} -> ${Math.round(r.packed / 1024)}k`);
});
console.log('done');
