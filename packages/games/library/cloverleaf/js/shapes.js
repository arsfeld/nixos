// Small solid models, built in code: every vertex carries its colour, so a building is one mesh.
import * as T from './three.module.min.js';
const C = new T.Color();
export const lin = (hex) => C.set(hex).toArray();
export const mix = (a, b, t) => '#' + new T.Color(a).lerp(new T.Color(b), t).getHexString();

export class Solid {
  constructor() { this.p = []; this.n = []; this.c = []; this.g = []; this.m = new T.Matrix4(); this.glow = 0; }
  at(x = 0, y = 0, z = 0, r = 0) { this.m.makeRotationY(-r).setPosition(x, y, z); return this; }
  tri(a, b, c, col) {
    const v = [a, b, c].map((q) => new T.Vector3(...q).applyMatrix4(this.m)), n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
    for (const q of v) { this.p.push(q.x, q.y, q.z); this.n.push(n.x, n.y, n.z); this.c.push(...col); this.g.push(this.glow); } return this;
  }
  quad(a, b, c, d, col) { return this.tri(a, b, c, col).tri(a, c, d, col); }
  box(w, h, d, hex, y = 0) {
    const c = lin(hex), x = w / 2, z = d / 2, t = y + h;
    this.quad([-x, t, z], [x, t, z], [x, t, -z], [-x, t, -z], c); this.quad([-x, y, z], [x, y, z], [x, t, z], [-x, t, z], c); this.quad([x, y, -z], [-x, y, -z], [-x, t, -z], [x, t, -z], c);
    return this.quad([x, y, z], [x, y, -z], [x, t, -z], [x, t, z], c).quad([-x, y, -z], [-x, y, z], [-x, t, z], [-x, t, -z], c);
  }
  // An outline raised to a height, with a small chamfer round the top.
  slab(pts, y, h, side, top = side, b = 0) {
    const s = lin(side), t = lin(top), n = pts.length, cx = pts.reduce((q, p) => q + p[0], 0) / n, cz = pts.reduce((q, p) => q + p[1], 0) / n;
    const inn = pts.map(([x, z]) => { const d = Math.hypot(x - cx, z - cz) || 1; return [x - (x - cx) / d * b * 1.2, z - (z - cz) / d * b * 1.2]; });
    for (let i = 0; i < n; i++) { const a = pts[i], c = pts[(i + 1) % n], A = inn[i], D = inn[(i + 1) % n]; this.quad([a[0], y, a[1]], [a[0], y + h - b, a[1]], [c[0], y + h - b, c[1]], [c[0], y, c[1]], s); if (b) this.quad([a[0], y + h - b, a[1]], [A[0], y + h, A[1]], [D[0], y + h, D[1]], [c[0], y + h - b, c[1]], t); this.tri([cx, y + h, cz], [D[0], y + h, D[1]], [A[0], y + h, A[1]], t); }
    return this;
  }
  gable(w, h, d, hex, wall, y, over = .04) { // ridge along x
    const c = lin(hex), k = lin(wall), x = w / 2 + over, z = d / 2 + over, t = y + h, e = y - .02;
    this.quad([-x, e, z], [x, e, z], [x, t, 0], [-x, t, 0], c).quad([x, e, -z], [-x, e, -z], [-x, t, 0], [x, t, 0], c);
    return this.tri([x - over, y, z - over], [x - over, y, -z + over], [x - over, t - .02, 0], k).tri([-x + over, y, -z + over], [-x + over, y, z - over], [-x + over, t - .02, 0], k);
  }
  hip(w, h, d, hex, y, over = .04) {
    const c = lin(hex), x = w / 2 + over, z = d / 2 + over, t = y + h, r = Math.max(0, x - z);
    this.quad([-x, y, z], [x, y, z], [r, t, 0], [-r, t, 0], c).quad([x, y, -z], [-x, y, -z], [-r, t, 0], [r, t, 0], c);
    return this.tri([x, y, z], [x, y, -z], [r, t, 0], c).tri([-x, y, -z], [-x, y, z], [-r, t, 0], c);
  }
  ball(x, y, z, r, hex, flat = .85) {
    const c = lin(hex), g = new T.IcosahedronGeometry(r, 1), p = g.attributes.position; const v = (i) => [x + p.getX(i), y + p.getY(i) * flat, z + p.getZ(i)];
    for (let i = 0; i < p.count; i += 3) this.tri(v(i), v(i + 1), v(i + 2), c); return this;
  }
  cone(x, y, z, r, h, hex, n = 7) { const c = lin(hex), v = (i) => [x + Math.cos(i / n * 6.2832) * r, y, z + Math.sin(i / n * 6.2832) * r]; for (let i = 0; i < n; i++) this.tri([x, y + h, z], v(i + 1), v(i), c); return this; }
  done() { const g = new T.BufferGeometry(), f = (a, n) => new T.Float32BufferAttribute(a, n); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('glow', f(this.g, 1)); return g; }
}
export const round = (w, d, r, n = 5) => { const q = []; for (const [sx, sz, a] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= n; i++) { const t = (a + i / n) * Math.PI / 2; q.push([sx * (w / 2 - r) + Math.cos(t) * r, sz * (d / 2 - r) + Math.sin(t) * r]); } return q; };
export const disc = (r, n = 28) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 6.2832) * r, Math.sin(i / n * 6.2832) * r]);

const WALL = '#fdf5e8', GLASS = '#33475b';
export function houseModel(look, hue, night) {
  const s = new Solid(), wall = night ? '#b9bdd0' : WALL, win = night ? '#ffd98a' : '#7f97a8';
  // The door is towards +x; the cars stand there.
  s.at(-.17, 0, 0);
  if (look === 0) { s.box(.4, .2, .52, wall); s.at(-.17, 0, 0, Math.PI / 2).gable(.52, .19, .4, hue.c, wall, .2); s.at(-.24, 0, -.14).box(.07, .16, .07, wall, .26); }
  else if (look === 1) { s.box(.42, .19, .5, wall); s.hip(.42, .2, .5, hue.c, .19); s.at(-.3, 0, .12).box(.06, .14, .06, wall, .26); }
  else { s.at(-.19, 0, -.07).box(.38, .22, .36, wall).gable(.38, .19, .36, hue.c, wall, .22); s.at(-.15, 0, .2).box(.3, .13, .2, wall).box(.34, .035, .24, hue.d, .13); }
  s.glow = 1; const x = look === 2 ? .003 : look === 1 ? .043 : .033, z = look === 2 ? [-.17, .03] : [-.14, .14];
  for (const q of z) { s.at(x, 0, q); const c = lin(win); s.quad([0, .06, .045], [0, .06, -.045], [0, .15, -.045], [0, .15, .045], c); }
  // And one on the side that faces the player, whichever way the house is turned.
  s.at(-.17, 0, 0); const c = lin(win); for (const k of [1, -1]) { const e = (look === 2 ? (k > 0 ? .303 : .253) : look === 1 ? .253 : .263) * k; s.quad([-.05 * k, .05, e], [.05 * k, .05, e], [.05 * k, .12, e], [-.05 * k, .12, e], c); }
  return s.done();
}
// The building of a destination, drawn about its middle. Each level adds a storey.
export function shopModel(look, hue, level, night) {
  const s = new Solid(), top = night ? '#8d90a8' : '#fff7ec', win = night ? '#ffd98a' : mix(hue.d, '#ffffff', .62), H = [.36, .55, .74][level], base = look === 1 ? disc(.86, 32) : round(1.7, 1.7, look === 2 ? .42 : .2);
  const scale = (p, k) => p.map(([x, z]) => [x * k, z * k]);
  s.slab(scale(base, 1.06), 0, .05, mix(hue.d, night ? '#223' : '#fff', .25));
  const n = level + 1, h = H / n;
  for (let i = 0; i < n; i++) {
    const k = 1 - i * .11; s.slab(scale(base, k), .05 + i * h, h, hue.c, i === n - 1 ? hue.c : mix(hue.c, '#ffffff', .25), .02);
    // A band of windows round each storey.
    s.glow = 1; const w = scale(base, k * 1.004), c = lin(win), a = .05 + i * h + h * .3, b = .05 + i * h + h * .72, m = w.length;
    for (let j = 0; j < m; j++) { const p = w[j], q = w[(j + 1) % m], L = Math.hypot(q[0] - p[0], q[1] - p[1]); const cells = Math.max(1, Math.round(L / .24)); for (let e = 0; e < cells; e++) { if (L < .12 && j % 2) continue; const f = (e + .18) / cells, g = (e + .82) / cells, x0 = p[0] + (q[0] - p[0]) * f, z0 = p[1] + (q[1] - p[1]) * f, x1 = p[0] + (q[0] - p[0]) * g, z1 = p[1] + (q[1] - p[1]) * g; s.quad([x0, a, z0], [x0, b, z0], [x1, b, z1], [x1, a, z1], c); } }
    s.glow = 0;
  }
  const k = 1 - level * .11; s.slab(scale(base, k * .86), .05 + H, .012, top, top);
  return s.done();
}
export const shopTop = (level) => .06 + [.36, .55, .74][level];
export function carModel() {
  const body = new Solid(), glass = new Solid(), b = round(.3, .158, .058, 4);
  body.slab(b, .022, .07, '#ffffff', '#ffffff', .014); body.slab(round(.135, .118, .03, 3).map(([x, z]) => [x - .012, z]), .09, .035, '#ffffff', '#ffffff', .008);
  glass.slab(round(.185, .124, .03, 3).map(([x, z]) => [x - .012, z]), .088, .024, GLASS, GLASS, 0);
  return { body: body.done(), glass: glass.done() };
}
export const treeModel = (kind) => { const s = new Solid(); if (kind) s.cone(0, .02, 0, .17, .24, '#ffffff').cone(0, .15, 0, .125, .22, '#ffffff'); else s.ball(0, .17, 0, .17, '#ffffff', 1); return s.done(); };
