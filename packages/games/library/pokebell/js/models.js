// The actual Pokémon: one baked GLB per species in models/<dex>.pkm, loaded when first seen.
// Each file carries one atlas-textured mesh normalized to one unit tall, feet at y = 0.
import { THREE, modelMat } from './look.js';
import { BY } from './data.js';
const cache = new Map();

async function decode(dex) {
  const r = await fetch(`models/${dex}.pkm`);
  if (!r.ok) throw new Error('model ' + dex);
  const raw = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const dv = new DataView(raw);
  if (dv.getUint32(0, true) !== 0x314d4b50) throw new Error('model magic ' + dex);
  const hl = dv.getUint32(4, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, hl))), base = 8 + hl;
  const part = (k, Type, extra) => { const [o, n] = meta.layout[k]; return new Type(raw.slice(base + o, base + o + n), ...(extra || [])); };
  const pos = part('pos', Float32Array), nor = part('nor', Int8Array), uv = part('uv', Uint16Array);
  const idx = part('idx', meta.idx16 ? Uint16Array : Uint32Array);
  const img = new Uint8Array(raw, base + meta.layout.img[0], meta.layout.img[1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  const blob = new Blob([img], { type: 'image/webp' });
  let tex;
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(blob);
    tex = new THREE.Texture(bmp);
  } else {
    const url = URL.createObjectURL(blob), im = new Image(); im.src = url; await im.decode(); tex = new THREE.Texture(im);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  return { model: 1, id: meta.name, dex, size: meta.size, fly: meta.fly, head: meta.head, lo: meta.lo, hi: meta.hi, geometry: g, texture: tex, kind: 'model', meta };
}

export function loadModel(id) {
  let p = cache.get(id);
  if (!p) {
    const s = BY[id]; if (!s) return Promise.reject(new Error('unknown Pokémon ' + id));
    p = decode(s.n); cache.set(id, p);
  }
  return p;
}

export function modelMesh(d) {
  const group = new THREE.Group(), root = new THREE.Group(), mat = modelMat(d.texture), body = new THREE.Mesh(d.geometry, mat);
  body.castShadow = true; body.receiveShadow = true; body.frustumCulled = true;
  root.add(body);
  const head = new THREE.Group();
  head.position.set(d.head[0], d.head[1], d.head[2]);
  root.add(head);
  group.add(root);
  return { group, bones: { hips: root, head }, body, face: null, mat, fm: null, data: d, model: true };
}
