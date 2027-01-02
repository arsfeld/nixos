// One map's ground, as baked by tools/wildbell-bake.mjs, and questions about it.
import { clamp, mix, ss, noise, hypot } from './util.js';
export async function loadMap(name) {
  const r = await fetch(`world/${name}.bin`); if (!r.ok) throw new Error('map ' + name); const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); return new Ground(name, b);
}
export class Ground {
  constructor(name, b) {
    const h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 0, 512))); Object.assign(this, h, { name }); const N = h.nx * h.nz; let o = 512; const take = (T, n) => { const a = new T(b.slice(o, o + n * T.BYTES_PER_ELEMENT)); o += n * T.BYTES_PER_ELEMENT; return a; };
    const d = take(Int16Array, N); this.H = new Float32Array(N); for (let j = 0; j < h.nz; j++) { let p = 0; for (let i = 0; i < h.nx; i++) { const q = i + j * h.nx; p += d[q]; this.H[q] = p / 64; } }
    this.C = [0, 1, 2, 3].map(() => take(Uint8Array, N)); this.Wk = take(Int8Array, N); this.Sw = take(Int8Array, N); this.T = [0, 1, 2].map(() => take(Uint8Array, h.tw * h.th * 4)); this.tr = take(Int16Array, h.trees * 4);
  }
  at(A, x, z) { const u = clamp((x - this.x0) / this.s, 0, this.nx - 1.001), v = clamp((z - this.z0) / this.s, 0, this.nz - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, o = i + j * this.nx, n = this.nx; return (A[o] * (1 - f) + A[o + 1] * f) * (1 - g) + (A[o + n] * (1 - f) + A[o + n + 1] * f) * g; }
  y(x, z) { return this.at(this.H, x, z); }
  walk(x, z) { return this.at(this.Wk, x, z) / 24; }
  swim(x, z) { return this.at(this.Sw, x, z) / 20; }
  path(x, z) { return (this.at(this.C[0], x, z) - 128) / 32; }
  tall(x, z) { return (this.at(this.C[1], x, z) - 128) / 32; }
  open(x, z) { return (this.at(this.C[3], x, z) - 128) / 10; }
  slope(x, z) { const e = this.s; return hypot(this.y(x + e, z) - this.y(x - e, z), this.y(x, z + e) - this.y(x, z - e)) / (2 * e); }
  // where a body of radius r ends up when it tries to be at x, z; f is walk, swim or both
  slide(x, z, r, f) { for (let k = 0; k < 4; k++) { const d = f(x, z); if (d >= r) break; const e = this.s * .6, gx = f(x + e, z) - f(x - e, z), gz = f(x, z + e) - f(x, z - e), l = hypot(gx, gz); if (l < 1e-4) return null; const m = Math.min(r - d, .6) + .005; x += gx / l * m; z += gz / l * m; } return f(x, z) < -.15 ? null : [x, z]; }
  tint(x, z, k = 0) { const i = clamp(Math.floor((x - this.x0) / this.ts), 0, this.tw - 1), j = clamp(Math.floor((z - this.z0) / this.ts), 0, this.th - 1), o = (i + j * this.tw) * 4; return [this.T[k][o], this.T[k][o + 1], this.T[k][o + 2]]; }
  // a painted map of the whole place, for the map page: lit from the top left, woods stippled, paths clean
  paint(cv, scale = 1) {
    const w = Math.round((this.nx - 1) * scale), h = Math.round((this.nz - 1) * scale), k = this.s / scale; cv.width = w; cv.height = h; const g = cv.getContext('2d'), im = g.createImageData(w, h), D = im.data; const cave = this.name !== 'over';
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = this.x0 + i * k, z = this.z0 + j * k, y = this.y(x, z), o = (j * w + i) * 4, water = y < -.1 || (this.name === 'over' && y < 44.3 && hypot(x + 193, z + 414) < 36); let c; const op = this.open(x, z);
      if (water) { const d = ss(0, -7, y); c = [mix(150, 62, d), mix(212, 140, d), mix(214, 184, d)]; if (y > -.9) c = c.map((v) => v + 22); }
      else { const sl = (this.y(x + 3, z + 3) - this.y(x - 3, z - 3)) / 6, li = clamp(1 + sl * .5, .62, 1.3); c = this.tint(x, z); const p = this.path(x, z), r = ss(.75, 1.3, this.slope(x, z)); const rk = this.tint(x, z, 2); c = c.map((v, q) => mix(v, rk[q], r)); if (op < -1) { const t = noise(x * .24, z * .24, 7); c = c.map((v, q) => v * (.8 + t * .1)); if (cave) c = [38, 34, 46]; } if (this.tall(x, z) > 0) c = c.map((v, q) => v * (q === 1 ? .97 : .88)); if (p > -.3) { const pc = this.tint(x, z, 1); c = c.map((v, q) => mix(v, pc[q], ss(-.3, .5, p))); } if (y < .7 && !cave) c = c.map((v, q) => mix(v, [236, 217, 166][q], .75)); c = c.map((v) => v * li); }
      for (let q = 0; q < 3; q++) D[o + q] = c[q]; D[o + 3] = 255;
    } g.putImageData(im, 0, 0);
  }
}
