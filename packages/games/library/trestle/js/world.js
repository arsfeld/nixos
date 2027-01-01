// The place a bridge is built in: ground, river, sky, trees and weather, all grown from the
// level's gap. The two cliffs are exact where the bridge meets them (z near 0) and wander off from
// there, up the valley behind and round into headlands in front.
import { T, Kit, mat, air, xf, mix, clamp, step, lerp, random, noise, fbm, ridge, HAZE, NOISE, smooth } from './kit.js';
import { PLACES } from './places.js';
import { height } from './sim.js';

export const HALF = 1.05; // half the width of the road, and where the two sides of a bridge stand
const V = new T.Vector3(), Q = new T.Quaternion(), S = new T.Vector3(1, 1, 1), M = new T.Matrix4(), C = new T.Color(), UP = new T.Vector3(0, 1, 0);

export class World {
  constructor(level, { fine = 1 } = {}) {
    this.level = level; this.p = PLACES[level.region]; this.fine = fine; this.root = new T.Group(); this.seed = [...level.name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) | 0, 7); this.R = random(this.seed); this.off = (this.seed % 997) * .13; this.live = [];
    const p = this.p; air.uFar.value = p.far; air.uFogA.value.set(p.fogA); air.uFogB.value.set(p.fogB); air.uFogSun.value.set(p.fogSun); air.uSunDir.value.set(...p.sun).normalize(); air.uMist.value = p.mist; air.uWater.value = level.water; air.uLamp.value = p.night ? 1 : p.shape === 'sea' ? .6 : 0;
    this.sky(); this.lights(); this.ground(); this.piers(); this.road(); this.towers(); this.bolts(); this.river(); this.plants(); this.stones(); if (p.houses) this.houses(); this.birds(); this.mists(); if (p.flakes) this.flakes();
  }
  add(o, shade = false, catches = shade) { o.castShadow = shade; o.receiveShadow = catches; this.root.add(o); return o; }

  // ---------------------------------------------------------------- light

  lights() {
    const p = this.p, L = this.level; this.root.add(new T.HemisphereLight(p.amb[0], p.amb[1], p.amb[2])); const s = this.sun = new T.DirectionalLight(p.light, p.power), d = V.set(...p.sun); if (d.z < .15) d.z = p.shape === 'sea' ? -.55 : .15; d.y = Math.max(d.y, .42); d.normalize();
    const c = new T.Vector3(L.w / 2, (L.water + L.top) / 2, 0), r = Math.max(L.w / 2 + 9, 14); s.position.copy(c).addScaledVector(d, 70); s.target.position.copy(c); s.castShadow = true; s.shadow.mapSize.setScalar(Pace.map(2048)); s.shadow.radius = 2.2; s.shadow.bias = -.0004; s.shadow.normalBias = .035;
    Object.assign(s.shadow.camera, { left: -r, right: r, top: r * .8, bottom: -r * .8, near: 10, far: 140 }); this.root.add(s, s.target);
    if (p.shape === 'sea') { const f = new T.DirectionalLight('#ffb59a', 1.1); f.position.set(-20, 26, 60); this.root.add(f); }
  }
  sky() {
    const p = this.p, u = { a: { value: new T.Color(p.sky[0]) }, b: { value: new T.Color(p.sky[1]) }, c: { value: new T.Color(p.sky[2]) }, ca: { value: new T.Color(p.cloud[0]) }, cb: { value: new T.Color(p.cloud[1]) }, cover: { value: p.cloud[2] }, night: { value: p.night || 0 }, lit: { value: new T.Color(p.light) } };
    const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: { ...air, ...u }, vertexShader: 'varying vec3 d; void main(){ d = position; vec4 q = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = q.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 a, b, c, ca, cb, lit; uniform float cover, night; ${HAZE} ${NOISE}
      void main(){ vec3 r = normalize(d); float y = r.y; vec3 col = mix(c, b, smoothstep(.0, .2, y)); col = mix(col, a, smoothstep(.14, .72, y));
        vec3 sd = normalize(uSunDir); float s = max(dot(r, sd), 0.);
        if (night > .5) { vec2 q = r.xz / (abs(y) + .35) * 26.; vec2 i = floor(q), f = fract(q) - .5; float h = h21(i); vec2 o = vec2(h21(i + 3.1), h21(i + 8.7)) - .5; float st = step(.8, h) * smoothstep(.09 * h, 0., length(f - o * .7)) * (.6 + .4 * sin(uTime * (1. + h * 3.) + h * 40.)); col += st * smoothstep(.02, .3, y);
          float w = fbm(vec2(r.x * 2.2 + uTime * .012, 1.)) - .5, band = y - .3 - w * .55; float curt = pow(vn(vec2(r.x * 26. + w * 30., uTime * .12)), 1.4) * .7 + .3; float au = smoothstep(-.03, .02, band) * exp(-max(band, 0.) * 6.) * curt * smoothstep(.75, .1, abs(r.x + .15)); col += au * mix(vec3(.1, .85, .55), vec3(.45, .25, .85), smoothstep(0., .3, band)) * .75; }
        // Clouds: long banks low down, broken fleece above, lit on the side towards the sun.
        vec2 q = r.xz / (y + .22); q = vec2(q.x * .85, q.y * 1.7) + vec2(uTime * .006, 3.); float n = fbm(q * 1.25 + fbm(q * 2.2) * .7), n2 = fbm((q + sd.xz * .16) * 1.25 + fbm(q * 2.2) * .7);
        float k = smoothstep(cover, cover + .13, n) * smoothstep(.015, .17, y) * (1. - .55 * smoothstep(.5, .9, y)); float light = clamp(.62 + (n - n2) * 5., 0., 1.); vec3 cl = mix(cb, ca, light) + lit * pow(s, 6.) * .35; col = mix(col, cl, k * .9);
        col += lit * (pow(s, 6.) * .16 + pow(s, 60.) * .35) * (1. - night * .8); float disc = smoothstep(${p.night ? '.9994, .9996' : '.9988, .9992'}, s); col = mix(col, night > .5 ? vec3(.95, .97, 1.) : vec3(1.6, 1.45, 1.2), disc * (1. - k * .8));
        col = mix(hazeAt(r, 20. + y * 200.), col, smoothstep(-.03, .13, y)); gl_FragColor = vec4(col, 1.); #include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`.replace(' #include <tone', '\n#include <tone') });
    const o = this.dome = new T.Mesh(new T.SphereGeometry(1, 48, 32), m); o.frustumCulled = false; o.renderOrder = -10; this.root.add(o);
  }

  // ---------------------------------------------------------------- land

  // How far the gap's edges have moved sideways at depth z: [left, right], negative is left.
  edges(z) {
    const o = this.off, back = step(-2.6, -22, z), far = step(-10, -120, z), bend = (noise(z * .017 + o, 3) - .5) * 44 * step(-14, -95, z) + Math.sin(z * .07 + o) * 1.6 * back, sea = this.p.shape === 'sea', open = step(-3, -46, z) * 6 + (sea ? far * 130 : this.p.shape === 'fjord' ? far * 26 : far * 9);
    const j = (k) => (noise(z * .2 + k, o) - .5) * 5 * back + (noise(z * .55 + k, 7) - .5) * 1.6 * step(-1.6, -5, z);
    // In front of the bridge both banks curve away, so nothing stands between it and the eye.
    const f = z > 2 ? 2.2 * (z - 2) ** 1.55 + (noise(z * .9, o) - .5) * step(2, 4, z) * 2 : 0;
    return [bend + j(1) - open - f - (noise(z * .9 + 4, o) - .3) * step(2, 4, z), bend + j(9) + open + f];
  }
  // Height of the open ground at (x, z), away from the cliffs. d: distance back from the edge.
  land(x, z, side) {
    const { level: L, p } = this, base = side < 0 ? 0 : L.rise, [l, r] = this.edges(z), d = Math.max(0, side < 0 ? l - x : x - L.w - r), far = Math.max(0, -z - 7), o = this.off, near = step(1.6, 5, Math.abs(z)), k = .11;
    let h = lerp(base, Math.min(base, 0), step(4, 30, far)) + (fbm(x * k + o, z * k) - .5) * 2 * near * step(0, 5, d + far * .3) - step(3, 14, z) * 1.5 - step(6, 60, far) * 1.6; const away = Math.hypot(Math.max(0, d - 4), far), up = step(34, 190, away) * step(16, 80, far);
    if (p.shape === 'alps') h += up * (ridge(x * .0125 + o, z * .0135) ** 1.35 * p.high * 1.25 + fbm(x * .05, z * .05) * 5) * (.3 + .7 * step(8, 70, d)) + step(10, 60, away) * 3 * fbm(x * .05 + 3, z * .05) * step(3, 20, d);
    else if (p.shape === 'fjord') h += (step(1, 46, d) * .8 + .2) * step(24, 130, far) * (ridge(x * .011 + o, z * .012) ** 1.2 * p.high * .8 + fbm(x * .06, z * .06) * 7) + step(3, 34, d) * step(8, 40, far) * 4;
    else if (p.shape === 'mesa') { const n = fbm(x * .017 + o, z * .019) + .18 * fbm(x * .07, z * .07) - .06, t = step(26, 70, away) * step(12, 44, far) * step(3, 14, d) * (.45 + .55 * step(50, 170, far)); let e = 0; for (const [a, v] of [[.44, .34], [.53, .4], [.64, .26]]) e += step(a, a + .022, n) * v; h += t * (e * p.high * .82 + n * 5); }
    else if (p.shape === 'karst') { const n = noise(x * .052 + o, z * .055), m = noise(x * .11 + 4, z * .1 + o); h += step(12, 40, far) * (.35 + .65 * step(30, 150, far)) * (step(.52, .66, n) * p.high * (.4 + .5 * m) + step(.6, .7, m) * 5 + fbm(x * .07, z * .07) * 5) * step(1, 9, d); }
    else if (p.shape === 'sea') h += step(4, 50, away) * step(4, 24, far) * (fbm(x * .03 + o, z * .032) ** 1.6 * p.high * 1.6) - step(60, 170, far) * 14;
    return h;
  }
  ground() {
    const { level: L, p } = this, dz = [], fine = this.fine, sea = p.shape === 'sea'; for (let z = 15; z > 3; z -= z > 8 ? 1.1 : .5) dz.push(z); for (let z = 3; z > -5; z -= .42) dz.push(z); let s = .6; for (let z = -5; z > -260; z -= s) { dz.push(z); s = Math.min(9, s * (fine > .7 ? 1.055 : 1.09)); } dz.push(-262);
    // Along each row: back of the left bank to its edge, down the cliff, over the bed, and up again.
    const out = []; for (let d = 170; d > 1; d *= fine > .7 ? .87 : .82) out.push(d); out.push(.9, .45, .16, 0); const nc = 15, nb = 5, n = out.length * 2 + nc * 2 + nb, pos = [], col = [], idx = [], line = L.line, bed = L.bed;
    const foot = (side, y) => { // how far the cliff has come out into the gap at height y, as the rules have it
      const top = side < 0 ? 0 : L.rise, q = side < 0 ? line.slice(1, 5) : line.slice(-5, -1).reverse(), g = Math.abs(q[2][0] - q[1][0]); const y1 = q[1][1], y2 = q[2][1]; return y >= y1 ? 0 : y >= y2 ? g * (y1 - y) / (y1 - y2) : g + .5 * (y2 - y) / (y2 - bed); };
    for (const z of dz) {
      const [l, r] = this.edges(z), rough = step(1.15, 2.6, Math.abs(z)), row = [];
      for (const side of [-1, 1]) {
        const e = side < 0 ? l : L.w + r, part = []; for (const d of out) part.push([e + side * d, this.land(e + side * d, z, side)]); const top = part.at(-1)[1], away = step(1.5, 14, Math.abs(z));
        for (let i = 1; i <= nc; i++) {
          const t = i / nc, y = lerp(top, bed, t), yy = Math.min(side < 0 ? 0 : L.rise, lerp(side < 0 ? 0 : L.rise, bed, t)); let x = foot(side, yy) * (1 + away * 1.6);
          // Ledges and buttresses.
          const b = (fbm(z * .33 + side * 9 + this.off, y * .25) - .5) * 3.2 + (p.strata > .4 ? (step(.4, .6, (y * .42 + noise(z * .1, 2)) % 1 + (y < 0 ? 1 : 0)) - .5) * .55 : 0) + (noise(z * 1.1, y * 1.1 + side) - .5) * .8; x += b * rough * Math.sin(Math.PI * Math.min(1, t * 1.25)) * (sea ? .8 : 1) - rough * .25 * Math.sin(Math.PI * t); part.push([e - side * Math.max(x, -1.2), y]);
        }
        row.push(part);
      }
      const a = row[0], b = row[1].reverse(), x0 = a.at(-1)[0], x1 = b[0][0], mid = []; for (let i = 1; i <= nb; i++) { const t = i / (nb + 1); mid.push([lerp(x0, x1, t), bed - Math.sin(Math.PI * t) * 1.2]); }
      const fz = step(2.2, 4, z); for (const [x, y] of [...a, ...mid, ...b]) { const dn = step(0, -2, y - (x < L.w / 2 ? 0 : L.rise)); pos.push(x, y, z + fz * ((fbm(x * .22 + 3, y * .3) - .55) * 5 * dn + (noise(x * .8, y * .9) - .5) * .9 * dn + (fbm(x * .16, 5) - .5) * 2.4)); }
    }
    for (let j = 0; j < dz.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; if ((i + j) & 1) idx.push(a, b, c, b, d, c); else idx.push(a, b, d, a, d, c); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); this.rows = { dz, n, pos };
    this.landMat = this.earth(); const m = this.add(new T.Mesh(g, this.landMat), true); m.material.shadowSide = T.FrontSide; this.landMesh = m;
  }
  earth(rockOnly = 0) {
    const p = this.p, u = {}; ['grass', 'rock'].forEach((k) => p[k].forEach((c, i) => { u[k + i] = { value: new T.Color(c) }; })); u.snowAt = { value: p.snow || 999 }; u.wet = { value: this.level.water };
    const m = mat('MeshLambertMaterial', { vertexColors: false, key: 'earth' + rockOnly + p.strata + p.shape, pars: `uniform vec3 grass0, grass1, grass2, rock0, rock1, rock2; uniform float snowAt, wet; uniform sampler2D uRock; vec3 slopeOut;`,
      body: `vec3 P = vW; float n1 = fbm(P.xz * .22), n2 = vn(P.xz * 1.7), n3 = vn3(P * vec3(1.1, 1.9, 1.1)); float up = upN.y * (gl_FrontFacing ? 1. : 1.);
        vec3 slope; vec3 rk = mix(rock0, rock1, smoothstep(.35, .7, vn3(P * vec3(.33, .8, .33)))); float lay = P.y * ${p.shape === 'mesa' ? '1.15' : '.8'} + vn3(P * .35) * 1.6 + fbm(P.xz * .05) * 3.; float band = smoothstep(.3, .42, fract(lay)) * smoothstep(.95, .8, fract(lay)); float fineBand = smoothstep(.35, .5, fract(lay * 3.3 + .3));
        rk = mix(rk, mix(rock2, rock1, h21(vec2(floor(lay), 3.))), band * ${p.strata.toFixed(2)} * .85); rk *= 1. - fineBand * .13 * ${(p.strata * .7 + .3).toFixed(2)}; rk *= .88 + .24 * n3;
        { vec3 w = pow(abs(upN), vec3(3.)); w /= w.x + w.y + w.z; vec2 k = vec2(1., ${(1 + p.strata * .9).toFixed(2)}) / 8.5; vec4 f = vec4(0.); vec4 fx = texture2D(uRock, P.zy * k + .37), fz = texture2D(uRock, P.xy * k), fy = texture2D(uRock, P.xz * k.xx + .6), gz = texture2D(uRock, P.xy * k * .31 + .2), gx = texture2D(uRock, P.zy * k * .31 + .7);
          vec2 a = fx.xy * 2. - 1. + (gx.xy * 2. - 1.) * .5, b = fz.xy * 2. - 1. + (gz.xy * 2. - 1.) * .5, c = fy.xy * 2. - 1.; vec3 fl = vec3(1., ${(1 + p.strata * .9).toFixed(2)}, 1.); slope = (vec3(0., a.y, a.x) * w.x + vec3(b.x, b.y, 0.) * w.z + vec3(c.x, 0., c.y) * w.y) * fl; f = fx * w.x + fz * w.z + fy * w.y; vec4 o = gx * w.x + gz * w.z + vec4(1) * w.y; rk *= mix(.5, 1.06, f.z) * mix(.8, 1.03, o.z) * (.84 + .32 * f.w); }
        vec3 gr = mix(grass0, grass1, smoothstep(.35, .62, n1)); gr = mix(gr, grass2, smoothstep(.55, .75, fbm(P.xz * .5 + 9.)) * .7); gr *= .9 + .2 * n2; gr = mix(gr, gr * .82, smoothstep(.5, .8, vn(P.xz * 6.)) * .5);
        float flat_ = smoothstep(.6, .78, up + (n3 - .5) * .22 + (n2 - .5) * .08); ${rockOnly ? 'flat_ *= ' + rockOnly.toFixed(1) + ';' : ''} vec3 c = mix(rk, gr, flat_ * smoothstep(wet + .6, wet + 1.8, P.y + n2));
        float sn = smoothstep(snowAt - 7., snowAt + 5., P.y + (n1 - .5) * 16.) * smoothstep(.42, .66, up + (n3 - .5) * .25); c = mix(c, vec3(.93, .96, 1.), sn);
        c = mix(c, c * vec3(.42, .46, .48), smoothstep(wet + .75, wet + .1, P.y + (n2 - .5) * .5)); diffuseColor.rgb = c; slopeOut = slope * (1. - flat_ * .93) * (1. - sn * .8);`,
      grad: 'slopeOut * .95 * exp(-max(0., -vW.z) * .012)' }); m.userData.uniforms = u; return m;
  }
  // Is there open ground at (x, z)? Returns its height and distance from the edge.
  stand(x, z) { const [l, r] = this.edges(z), L = this.level; if (x < l) return { d: l - x, y: this.land(x, z, -1) }; if (x > L.w + r) return { d: x - L.w - r, y: this.land(x, z, 1) }; return null; }

  piers() {
    const L = this.level; for (const [x, top, half] of L.piers) {
      const k = 26, rows = 13, deep = 1.75, pos = [], idx = [], lo = L.bed - .6; for (let j = 0; j <= rows; j++) { const t = j / rows, y = lerp(top, lo, t); for (let i = 0; i < k; i++) { const a = i / k * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), sq = 1 / Math.max(Math.abs(c), Math.abs(s)) ** .7, grow = 1 + t * (.35 + .55 / half * .5), e = (fbm(a * 1.6 + x, y * .5) - .4) * .7 * step(0, .16, t) + (noise(a * 4, y * 1.4) - .5) * .22 * step(0, .1, t); pos.push(x + c * sq * (half + .1) * grow + c * e, y, s * sq * deep * grow + s * e); } }
      for (let j = 0; j < rows; j++) for (let i = 0; i < k; i++) { const a = j * k + i, b = j * k + (i + 1) % k; idx.push(a, b, a + k, b, b + k, a + k); } const c = pos.length / 3; pos.push(x, top + .03, 0); for (let i = 0; i < k; i++) idx.push(c, (i + 1) % k, i);
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const f = g.toNonIndexed(); smooth(f, .55); this.add(new T.Mesh(f, this.pierMat || (this.pierMat = this.earth(.35))), true);
    }
  }
  road() {
    const L = this.level, p = this.p, k = new Kit(), rail = L.rides.includes('train'), stone = mix(p.rock[2], '#d8d2c4', .5); const gray = p.road;
    for (const [x0, x1, y] of [[-95, 0, 0], [L.w, L.w + 95, L.rise]]) {
      const c = (x0 + x1) / 2, w = x1 - x0, at = x0 < 0 ? -.62 : L.w + .62; k.box(w, .16, HALF * 2 + .1, c, y - .075, 0, gray, { b: 0 });
      for (const s of [-1, 1]) { if (!rail) k.box(w, .018, .05, c, y + .004, s * (HALF - .14), '#e9e4d4', { b: 0 }); for (let i = 0; i < 9; i++) { const X = x0 < 0 ? -1.5 - i * 1.5 : L.w + 1.5 + i * 1.5; k.box(.1, .5, .1, X, y + .22, s * (HALF + .28), '#e8e2d2', { b: .015 }); k.box(.11, .1, .11, X, y + .4, s * (HALF + .28), '#d2553a', { b: .015 }); } }
      if (!rail) for (let i = 0; i < 30; i++) k.box(.8, .018, .06, (x0 < 0 ? -1.6 - i * 2 : L.w + 1.6 + i * 2), y + .004, 0, '#e9e4d4', { b: 0 });
      // The abutment: dressed stone holding up the end of the road.
      k.box(1.24, .62, HALF * 2 + .56, at, y - .335, 0, stone, { b: .05 }); k.box(1.34, .12, HALF * 2 + .7, at, y - .06, 0, mix(stone, '#ffffff', .25), { b: .03 }); for (const s of [-1, 1]) k.box(.5, .62, .3, at + (x0 < 0 ? .3 : -.3), y + .22, s * (HALF + .28), stone, { b: .05 }).box(.58, .1, .38, at + (x0 < 0 ? .3 : -.3), y + .56, s * (HALF + .28), mix(stone, '#ffffff', .3), { b: .03 });
      if (rail) { for (let i = 0; i < 100; i++) k.box(.2, .06, 1.6, x0 < 0 ? -.2 - i * .62 : L.w + .2 + i * .62, y + .02, 0, '#5a4636', { b: 0 }); for (const s of [-1, 1]) k.box(w, .1, .07, c, y + .08, s * .56, '#a8a9ad', { b: 0 }); }
    }
    this.add(new T.Mesh(k.build(), mat('MeshLambertMaterial', { key: 'road', body: 'diffuseColor.rgb *= .92 + .14 * vn(vW.xz * 5.) ;' })), true);
  }
  towers() {
    const L = this.level, p = this.p; if (!L.towers.length) return; const k = new Kit(), a = mix(p.rock[2], '#e2d8c4', .55), b = mix(a, '#6b5d52', .28), H = HALF + .34;
    for (const [x, top] of L.towers) {
      const y0 = height(L.line, x) - .5, cx = x + (x <= 0 ? -.42 : x >= L.w ? .42 : 0), face = x <= 0 ? 1 : -1;
      for (const s of [-1, 1]) { const n = Math.ceil((top + .5 - y0) / .8), h = (top + .5 - y0) / n; for (let i = 0; i < n; i++) k.box(.86 - i / n * .16, h - .02, .62 - i / n * .1, cx, y0 + h * (i + .5), s * H, i % 2 ? a : mix(a, b, .35), { b: .045 }); k.box(1.0, .5, .78, cx, y0 + .5, s * H, b, { b: .05 }).box(.9, .18, .7, cx, top + .58, s * H, b, { b: .04 }).cyl(.3, .06, .36, cx, top + .84, s * H, mix(p.rock[1], '#3a3a44', .4), { n: 4 }); }
      for (const y of [top + .1, Math.max(y0 + 3.1, (top + y0) / 2 + .8)]) { k.box(.42, .5, H * 2, cx, y, 0, a, { b: .05 }); k.box(.5, .1, H * 2, cx, y + .28, 0, b, { b: .02 }); }
      if (L.p === 0) k.box(0, 0, 0, face, 0, 0, a);
    }
    this.add(new T.Mesh(k.build(), mat('MeshLambertMaterial', { key: 'tower', body: 'diffuseColor.rgb *= .86 + .22 * vn3(vW * vec3(2.4, 3., 2.4));' })), true);
  }
  // Steel plates in the rock wherever a bridge may be bolted on.
  bolts() {
    const L = this.level, k = new Kit(); k.gloss = 1; for (const [x, y] of L.anchors) for (const s of [-1, 1]) { const z = s * HALF, d = x === 0 ? -1 : x === L.w ? 1 : 0; if (d) k.box(.08, .42, .42, x + d * .02, y, z, '#4b4f5a', { b: .02 }); else k.box(.42, .08, .42, x, y + .01, z, '#4b4f5a', { b: .02 }); k.cyl(.1, .1, .3, x, y, z, '#d9ae52', { along: 'z', n: 14 }); }
    this.add(new T.Mesh(k.build(), mat('MeshStandardMaterial', { key: 'bolt', roughness: .45, metalness: .5 })), true);
  }

  // ---------------------------------------------------------------- water

  river() {
    const { level: L, p } = this, W = 512, H = 512, x0 = -90, x1 = L.w + 90, z0 = -200, z1 = 60, d = new Uint8Array(W * H); // how far each spot is from the shore
    const xs = (z) => { const [l, r] = this.edges(clamp(z, -260, 14)), g = L.spec.lean || 1.2, a = 1 + step(1.5, 14, Math.abs(z)) * 1.6; return z > 9 ? [-999, 999] : [l + g * a, L.w + r - g * a]; };
    for (let j = 0; j < H; j++) { const z = lerp(z0, z1, (j + .5) / H), [a, b] = xs(z); for (let i = 0; i < W; i++) { const x = lerp(x0, x1, (i + .5) / W); let q = Math.min(x - a, b - x); for (const [px, , pr] of L.piers) q = Math.min(q, Math.hypot(Math.max(0, Math.abs(x - px) - pr - .2), Math.max(0, Math.abs(z) - 1.9)) - .3); if (z > 5) q = Math.min(q, 99); d[j * W + i] = clamp(q / 8 * 200 + 40, 0, 255); } }
    const t = new T.DataTexture(d, W, H, T.RedFormat); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; this.shore = t;
    const u = this.waterU = { ...air, shore: { value: t }, box: { value: new T.Vector4(x0, z0, x1 - x0, z1 - z0) }, deep: { value: new T.Color(p.water[0]) }, thin: { value: new T.Color(p.water[1]) }, foam: { value: new T.Color(p.night ? '#b9cdf0' : p.shape === 'sea' ? '#ffdcc0' : '#ffffff') }, lit: { value: new T.Color(p.light) }, mirror: { value: null }, mirrorOn: { value: 0 }, mirrorM: { value: new T.Matrix4() }, skyA: { value: new T.Color(p.sky[1]) }, skyB: { value: new T.Color(p.sky[2]) }, rings: { value: Array.from({ length: 6 }, () => new T.Vector4(0, 0, -99, 0)) }, flow: { value: p.shape === 'sea' || p.shape === 'fjord' ? .35 : 1 }, sh: { value: p.night ? .7 : 1 } };
    const m = new T.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 vW; varying vec4 vM; uniform mat4 mirrorM; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vM = mirrorM * w; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW; varying vec4 vM; uniform sampler2D shore, mirror; uniform vec4 box, rings[6]; uniform vec3 deep, thin, foam, lit, skyA, skyB; uniform float mirrorOn, flow, sh; ${HAZE} ${NOISE}
      float wave(vec2 p){ float t = uTime; return vn(p * vec2(.9, .5) + vec2(0., t * .5 * flow)) * .5 + vn(p * vec2(2.1, 1.2) + vec2(t * .25, t * .9 * flow)) * .3 + vn(p * vec2(5., 3.1) - vec2(t * .4, -t * 1.3 * flow)) * .2; }
      void main(){ vec2 p = vW.xz; float e = .07, w0 = wave(p); vec2 g = vec2(wave(p + vec2(e, 0.)) - w0, wave(p + vec2(0., e)) - w0) / e; vec3 V = normalize(cameraPosition - vW); float dist = length(cameraPosition - vW), calm = 1. / (1. + dist * .012);
        float rg = 0.; for (int i = 0; i < 6; i++) { float age = uTime - rings[i].z; if (age > 0. && age < 5.) { float r = length(p - rings[i].xy), q = r - age * 3.2; float a = exp(-q * q * 1.6) * exp(-age * .9) * rings[i].w; g += normalize(p - rings[i].xy + .001) * a * 1.6 * sin(q * 5.); rg += a * smoothstep(.2, .9, vn(p * 3.)) ; } }
        vec3 n = normalize(vec3(-g.x * .34 * calm, 1., -g.y * .34 * calm)); float fr = .04 + .96 * pow(1. - max(dot(n, V), 0.), 4.2);
        float q = (texture2D(shore, (p - box.xy) / box.zw).r * 255. - 40.) / 200. * 8.; q += (w0 - .5) * .7;
        vec3 body = mix(thin, deep, smoothstep(-.2, 3.4, q)); body = mix(body, thin, smoothstep(.55, .85, w0) * .22);
        vec3 R = reflect(-V, n); R.y = abs(R.y); vec3 sk = mix(skyB, skyA, smoothstep(0., .5, R.y)); if (mirrorOn > .5) { vec2 s = vM.xy / vM.w + n.xz * vec2(.55, .9) * .12; sk = texture2D(mirror, clamp(s, .002, .998)).rgb; }
        vec3 c = mix(body * (.75 + .25 * sh), sk, clamp(fr * .92 + .12, 0., .9)); vec3 H = normalize(V + normalize(uSunDir)); c += lit * pow(max(dot(n, H), 0.), 240.) * 2.2 * sh;
        float edge = 1. - smoothstep(.0, .55, q - .12 * sin(uTime * 1.1 + p.x + p.y)); float lace = smoothstep(.42, .7, vn(p * vec2(3.2, 2.2) + vec2(0., uTime * .7 * flow)) + edge * .35 - .1); c = mix(c, foam, clamp(edge * lace * .85 + rg, 0., .9)); float streak = smoothstep(.7, .9, vn(vec2(p.x * 6. + (w0 - .5) * 2., p.y * .34 + uTime * .9 * flow))) * smoothstep(.46, .66, fbm(vec2(p.x * .5, p.y * .12 + uTime * .3 * flow))) * flow; c = mix(c, foam, streak * .26);
        gl_FragColor = vec4(haze(c, vW), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
    const g = new T.PlaneGeometry(700, 460).rotateX(-Math.PI / 2).translate(L.w / 2, 0, -150); this.water = new T.Mesh(g, m); this.water.position.y = L.water; this.root.add(this.water);
  }
  ring(x, z, big) { const r = this.waterU.rings.value; this.nr = ((this.nr || 0) + 1) % 6; r[this.nr].set(x, z, air.uTime.value, big); }

  // ---------------------------------------------------------------- what grows

  plants() {
    const { p, R, level: L } = this, sway = { vpars: 'attribute float lit; uniform vec2 dummy;', vbody: '' }, spots = []; const want = Math.round(620 * this.fine);
    for (let i = 0; i < want * 9 && spots.length < want; i++) {
      const near = i < want * 2.4, z = near ? lerp(7, -34, R()) : -8 - R() ** 1.5 * 170, sd = R() < .5 ? -1 : 1, x = (sd < 0 ? 0 : L.w) + sd * (near ? R() ** 1.3 * 46 : R() ** 1.2 * 120) + (near ? 0 : (R() - .5) * 60), q = this.stand(x, z); if (!q || q.d < 1.2 || Math.abs(z) < 3.4 || (z > 0 && q.d < 2.6)) continue;
      const e = 1.2, h2 = this.stand(x + e, z), h3 = this.stand(x, z - e); if (!h2 || !h3) continue; const slope = Math.hypot(h2.y - q.y, h3.y - q.y) / e; if (slope > .95 || q.y > (p.snow > 0 ? p.snow - 2 : 60) || q.y < L.water + 1.2) continue; if (fbm(x * .06 + 40, z * .06) < (p.shape === 'mesa' ? .5 : .4) - (near ? .02 : .06)) continue; spots.push([x, q.y, z]);
    }
    const kinds = p.trees, tot = kinds.reduce((n, k) => n + k[1], 0), sets = kinds.map(() => []); for (const s of spots) { let r = (fbm(s[0] * .05, s[2] * .05 + 60) * .75 + R() * .25) * tot; r = clamp((r / tot - .22) / .56, 0, .999) * tot; let k = 0; while (r > kinds[k][1] && k < kinds.length - 1) r -= kinds[k++][1]; sets[k].push(s); }
    this.treeMat = mat('MeshLambertMaterial', { key: 'tree', vbody: 'float bend = max(position.y, 0.) * .012 * uWind; transformed.x += sin(uTime * 1.3 + instanceMatrix[3].x * .4 + instanceMatrix[3].z * .3 + position.y * .6) * bend; transformed.z += cos(uTime * 1.05 + instanceMatrix[3].x * .5) * bend * .6;' });
    kinds.forEach(([name, , cols], i) => { for (const v of [0, 1]) { const set = sets[i].filter((_, j) => j % 2 === v); if (!set.length) continue; const m = new T.InstancedMesh(tree(name, v, cols, p), this.treeMat, set.length); set.forEach(([x, y, z], j) => { const s = (.75 + R() * .6) * (z < -40 ? 1.25 : 1); m.setMatrixAt(j, M.compose(V.set(x, y - .12, z), Q.setFromAxisAngle(UP, R() * 6.28), S.set(s, s * (.88 + R() * .3), s))); m.setColorAt(j, C.setHSL(.1, 0, .82 + R() * .28)); }); m.frustumCulled = false; this.add(m, true); } });
    // Grass along the edges and beside the road.
    const tk = new Kit(), tc = p.tufts, b = (a, h, l) => { const c = Math.cos(a), s = Math.sin(a), w = .035; const q = [[-s * w, 0, c * w], [s * w, 0, -c * w], [c * l, h, s * l]]; for (const v of q) tk.put(...v, 0, 1, 0, v[1] ? mix(tc, '#ffffff', .16) : mix(tc, '#3b4a2a', .25)); }; for (let i = 0; i < 9; i++) b(i * 2.4, .2 + (i % 3) * .1, .1 + (i % 4) * .04);
    const tufts = [], n = Math.round(1300 * this.fine), tm = mat('MeshLambertMaterial', { key: 'tuft', side: T.DoubleSide, vbody: 'transformed.x += sin(uTime * 1.9 + instanceMatrix[3].x * .8 + instanceMatrix[3].z) * position.y * .22 * uWind;' });
    for (let i = 0; i < n * 5 && tufts.length < n; i++) { const z = lerp(6, -15, R() ** 1.2), sd = R() < .5 ? -1 : 1, x = (sd < 0 ? 0 : L.w) + sd * R() ** 1.6 * 26 - sd * 6 * step(2, 7, z) * 0, q = this.stand(x, z); if (!q || q.d < .12 || Math.abs(z) < HALF + .45 || fbm(x * .5, z * .5) < .42) continue; tufts.push([x, q.y - .04, z]); }
    if (!p.flakes) { const m = new T.InstancedMesh(tk.build(), tm, tufts.length); tufts.forEach(([x, y, z], j) => { const s = .4 + R() * .55; m.setMatrixAt(j, M.compose(V.set(x, y, z), Q.setFromAxisAngle(UP, R() * 6.28), S.set(s, s, s))); m.setColorAt(j, C.setHSL(.1, 0, .8 + R() * .3)); }); m.frustumCulled = false; this.add(m, false, true);
      if (p.flowers.length) { const f = new Kit(); for (let i = 0; i < 5; i++) { const a = i * 1.257; f.ball(.045, Math.cos(a) * .05, .3, Math.sin(a) * .05, '#fff', 1, .5, 1, 0); } f.bar([0, 0, 0], [0, .3, 0], .012, '#7f9a4a'); const fl = tufts.filter((_, i) => i % 6 === 0), fm = new T.InstancedMesh(f.build(), tm, fl.length); fl.forEach(([x, y, z], j) => { fm.setMatrixAt(j, M.compose(V.set(x + .2, y, z + .1), Q.identity(), S.set(.8, .4 + R() * .5, .8))); fm.setColorAt(j, C.set(p.flowers[(fbm(x * .3, z * .3) * 9 | 0) % p.flowers.length])); }); fm.frustumCulled = false; this.add(fm, false, true); } }
  }
  stones() {
    const { R, level: L } = this, g = new T.IcosahedronGeometry(1, 2), a = g.attributes.position; for (let i = 0; i < a.count; i++) { V.fromBufferAttribute(a, i); const k = 1 + (noise(V.x * 1.7 + 5, V.y * 1.7 + V.z * 2.1) - .5) * .75; a.setXYZ(i, V.x * k, V.y * k * .72, V.z * k); } smooth(g, .72);
    const set = []; for (let i = 0; i < 1100 && set.length < 150; i++) { const z = lerp(8, -46, R()), sd = R() < .5 ? -1 : 1, [l, r] = this.edges(Math.min(z, 14)), lean = 1.2 * (1 + step(1.5, 14, Math.abs(z)) * 1.6), foot = R() < .62; if (foot) { const x = sd < 0 ? l + lean * (.75 + R() * .7) : L.w + r - lean * (.75 + R() * .7); if (Math.abs(z) < 2.6) continue; set.push([x, L.water - .1 + R() * .25, z, .25 + R() ** 2 * .9]); } else { const x = (sd < 0 ? l : L.w + r) + sd * (.8 + R() * 22), q = this.stand(x, z); if (q && Math.abs(z) > 2.6) set.push([x, q.y, z, .12 + R() ** 3 * .8]); } }
    const m = new T.InstancedMesh(g, this.pierMat || (this.pierMat = this.earth(.35)), set.length); set.forEach(([x, y, z, s], j) => m.setMatrixAt(j, M.compose(V.set(x, y, z), Q.setFromEuler(new T.Euler(R() * .5, R() * 6, R() * .5)), S.set(s * (1 + R() * .5), s, s)))); m.frustumCulled = false; this.add(m, true);
  }
  houses() {
    const { R, level: L, p } = this, cols = p.shape === 'sea' ? ['#e9d3b0', '#d98b6b', '#e8b87a', '#f0e6d6'] : ['#b9423a', '#d9a441', '#e9e3d6', '#8f3530', '#4f6d7a'], k = new Kit(); let n = 0;
    for (let i = 0; i < 400 && n < 16; i++) { const z = -9 - R() * 34, sd = i % 2 ? -1 : 1, x = (sd < 0 ? 0 : L.w) + sd * (3 + R() * 26), q = this.stand(x, z); if (!q || q.d < 2.4) continue; const e = this.stand(x + 1.5, z + 1.5); if (!e || Math.abs(e.y - q.y) > .9) continue; if (this.homes?.some((h) => Math.hypot(h[0] - x, h[1] - z) < 4.2)) continue; (this.homes ||= []).push([x, z]); n++;
      const w = 1.9 + R(), d = 1.5, h = 1.25 + (R() < .4 ? .8 : 0), y = q.y - .5, c = cols[(R() * cols.length) | 0], roof = p.shape === 'sea' ? '#a8523c' : '#4a4f5c'; k.box(w, h + .5, d, x, y + (h + .5) / 2, z, c, { b: .03 }); const H = y + h + .5; k.side([[-w / 2 - .14, 0], [0, .72], [w / 2 + .14, 0], [w / 2 + .14, -.09], [-w / 2 - .14, -.09]].map(([a, b]) => [a + x, b + H]), d + .3, z, roof, { b: 0 }); k.box(.2, .6, .2, x + w * .22, H + .6, z - .2, '#8a6a5c', { b: .02 });
      for (let a = 0; a < 3; a++) for (let b = 0; b < (h > 1.5 ? 2 : 1); b++) { k.box(.32, .4, .04, x + (a - 1) * w * .3, y + 1.05 + b * .8, z + d / 2 + .01, '#f4efe4', { b: 0 }); k.lit = 1; k.box(.24, .32, .05, x + (a - 1) * w * .3, y + 1.05 + b * .8, z + d / 2 + .015, '#ffdf9a', { b: 0 }); k.lit = 0; } }
    if (n) this.add(new T.Mesh(k.build(), litMat()), true);
  }
  birds() {
    const n = this.p.birds; if (!n) return; const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 0, .1, 0, 0, -.12, .55, .05, -.06, 0, 0, .1, -.55, .05, -.06, 0, 0, -.12], 3));
    const m = new T.InstancedMesh(g, new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...air, ink: { value: new T.Color(mix(this.p.fogB, '#2c3440', .72)) } }, vertexShader: 'uniform float uTime; varying vec3 vW; void main(){ vec3 p = position; float k = instanceMatrix[3].x + instanceMatrix[3].y * 3.; float f = sin(uTime * 7. + k) * smoothstep(-.3, .6, sin(uTime * .7 + k)); p.y += abs(p.x) * f * .8; vec4 w = instanceMatrix * vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: `varying vec3 vW; uniform vec3 ink; ${HAZE} void main(){ gl_FragColor = vec4(haze(ink, vW), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }), n); m.frustumCulled = false; this.root.add(m); const R = this.R, b = Array.from({ length: n }, (_, i) => [i * 1.1 + R(), R() * 2, R() * 5, R()]);
    this.live.push((t) => { b.forEach(([a, h, d, k], i) => { const s = (t * 1.5 + a * .9) * .055 + (i > n / 2 ? 2.4 : 0), r = 17 + d, x = this.level.w / 2 + Math.cos(s) * r * 1.7, z = -26 + Math.sin(s) * r * .7; m.setMatrixAt(i, M.compose(V.set(x, 6.5 + h + Math.sin(t * .4 + k * 6) * .7, z), Q.setFromAxisAngle(UP, -s), S.set(1, 1, 1))); }); m.instanceMatrix.needsUpdate = true; });
  }
  mists() {
    const { p, level: L, R } = this, n = Math.round(5 + p.mist * 9), g = new T.PlaneGeometry(1, 1), m = new T.InstancedMesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...air }, vertexShader: 'varying vec2 u; varying vec3 vW; varying float k; void main(){ u = uv; k = instanceMatrix[3].z; vec4 w = instanceMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: `varying vec2 u; varying vec3 vW; varying float k; ${HAZE} ${NOISE} void main(){ vec2 q = u * 2. - 1.; float a = smoothstep(1., .1, length(q)); a *= smoothstep(.3, .75, fbm(vec2(u.x * 3. + uTime * .03 + k, u.y * 2. + k))); gl_FragColor = vec4(hazeAt(normalize(vW - cameraPosition), vW.y) * 1.05, a * .5 * min(uMist, 1.));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }), n);
    const s = Array.from({ length: n }, (_, i) => [(R() - .5) * 60, L.water + 1.5 + R() * 5, -9 - i * 6 - R() * 4, 22 + R() * 26, 4 + R() * 5]); m.frustumCulled = false; m.renderOrder = 3; this.root.add(m); this.live.push((t) => { s.forEach(([x, y, z, w, h], i) => m.setMatrixAt(i, M.compose(V.set(L.w / 2 + ((x + t * .35 + 40) % 80) - 40, y, z), Q.identity(), S.set(w, h, 1)))); m.instanceMatrix.needsUpdate = true; });
  }
  flakes() {
    const n = 900, a = new Float32Array(n * 3), R = this.R; for (let i = 0; i < n * 3; i++) a[i] = R(); const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...air, mid: { value: this.level.w / 2 }, px: { value: 1 } }, vertexShader: 'uniform float uTime, mid, px; varying float a; void main(){ vec3 q = position; vec3 w = vec3(mid + (fract(q.x + uTime * .012 + sin(uTime * .3 + q.y * 20.) * .01) - .5) * 70., -12. + fract(q.y - uTime * (.03 + q.x * .02)) * 34., -26. + q.z * 44.); vec4 v = viewMatrix * vec4(w, 1.); gl_Position = projectionMatrix * v; gl_PointSize = px * (30. + q.x * 34.) / -v.z; a = .35 + .5 * q.y; }', fragmentShader: 'varying float a; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(.9, .94, 1., a * smoothstep(.5, .15, d)); }' }); const o = this.snow = new T.Points(g, m); o.frustumCulled = false; o.renderOrder = 6; this.root.add(o);
  }

  tick(t) { air.uTime.value = t; for (const f of this.live) f(t); }
  dispose() { this.root.traverse((o) => { o.geometry?.dispose(); if (o.material) o.material.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.shadow?.map) o.shadow.map.dispose(); }); this.shore?.dispose(); }
}
export const litMat = (o = {}) => mat('MeshLambertMaterial', { key: 'lit', vpars: 'attribute float lit; varying float vLit;', vmain: 'vLit = lit;', pars: 'varying float vLit;', body: 'glow = diffuseColor.rgb * vLit * uLamp * 1.3;', ...o });

// ---------------------------------------------------------------- trees, about two to five units tall

function tree(kind, v, [a, b], p) {
  const k = new Kit(), R = random(kind.length * 31 + v), bark = '#6b4f3c', skirt = (y, r, h, col, tip, n = 9) => { // a drooping ring of boughs
    const g = new T.ConeGeometry(r, h, n, 1, true), q = g.attributes.position; for (let i = 0; i < q.count; i++) if (q.getY(i) < 0) { const j = i % (n + 1) % n, s = j % 2 ? 1.12 : .82; q.setXYZ(i, q.getX(i) * s, q.getY(i) - (j % 2 ? .1 : -.03) * r, q.getZ(i) * s); } g.computeVertexNormals(); const f = g.toNonIndexed(), nn = f.attributes.normal, pp = f.attributes.position; for (let i = 0; i < nn.count; i++) { V.set(pp.getX(i) / r, .55, pp.getZ(i) / r).normalize(); nn.setXYZ(i, V.x, V.y, V.z); } k.geo(f, xf(0, y + h / 2, 0, R() * 6), (x, yy) => mix(col, tip, clamp(yy / h + .5, 0, 1))); };
  if (kind === 'fir' || kind === 'snowfir' || kind === 'larch') {
    const H = 3.3 + v * .9, n = 6 + v, larch = kind === 'larch'; k.cyl(.1, .05, H * .5, 0, H * .25, 0, bark, { n: 6 }); for (let i = 0; i < n; i++) { const t = i / n, r = (larch ? .72 : .88) * (1 - t) ** .85 + .1, dark = mix(a, '#16302e', .42 * (1 - t)); if (kind === 'snowfir') skirt(.45 + t * (H - .7), r, .78, mix(b, '#ffffff', .15), '#f4f8ff'); skirt((kind === 'snowfir' ? .4 : .45) + t * (H - .7), r * (kind === 'snowfir' ? 1.04 : 1), .8 - t * .1, dark, mix(b, larch ? '#ffe08a' : '#a9c86a', .18)); }
  } else if (kind === 'bush' || kind === 'birch' || kind === 'jungle' || kind === 'pine') {
    const spec = { bush: [.5, 7, .75, .35], birch: [2.6, 9, .95, 1.5], jungle: [3.6, 12, 1.55, 1.1], pine: [2.9, 8, 1.35, .55] }[kind], [H, n, w, tall] = spec; const lean = kind === 'pine' ? .5 : .12; if (H > 1) { k.bar([0, -.1, 0], [lean * .6, H * .75, 0], kind === 'jungle' ? .13 : .085, kind === 'birch' ? '#e6e2d6' : bark, 7); if (kind !== 'birch') for (let i = 0; i < 3; i++) k.bar([lean * .5, H * .62, 0], [lean + Math.cos(i * 2.1 + v) * w * .5, H * .95, Math.sin(i * 2.1 + v) * w * .5], .05, bark, 5); }
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, an = i * 2.4 + v, r = Math.sqrt(t) * w * .72, y = H + (1 - t) * tall * .55 - (kind === 'birch' ? t * .9 : 0) + (R() - .5) * .25, s = w * (.46 + R() * .16), g = new T.IcosahedronGeometry(s, 1), q = g.attributes.position; for (let j = 0; j < q.count; j++) { V.fromBufferAttribute(q, j); const f = .86 + noise(V.x * 5 + i * 3, V.y * 5 + V.z * 5) * .34; q.setXYZ(j, V.x * f, V.y * f * (kind === 'pine' ? .5 : .78), V.z * f); } const nn = g.attributes.normal, cx = lean + Math.cos(an) * r, cz = Math.sin(an) * r; for (let j = 0; j < q.count; j++) { V.set(q.getX(j) + cx * .8, q.getY(j) + (y - H) + .35, q.getZ(j) + cz * .8).normalize(); nn.setXYZ(j, V.x, V.y, V.z); } const low = mix(a, '#17322a', .35), hi = mix(b, '#e6f08a', .16); k.geo(g, xf(cx, y, cz), (x, yy) => mix(low, hi, clamp(yy / s * .6 + .5 + (y - H) * .25, 0, 1))); }
  } else if (kind === 'cactus') { const c = (x, y0, y1) => { k.cyl(.17, .15, y1 - y0, x, (y0 + y1) / 2, 0, (X) => (Math.round(X * 24) & 1 ? a : b), { n: 10 }); k.ball(.15, x, y1, 0, b, 1, .8, 1, 1); }; c(0, -.1, 1.9 + v * .7); for (const [s, h] of v ? [[1, .8], [-1, 1.2]] : [[1, .9]]) { k.bar([0, h, 0], [s * .5, h + .05, 0], .12, a, 8); c(s * .5, h, h + .8); } }
  else if (kind === 'palm') { const H = 3.4 + v; let x = 0; for (let i = 0; i < 7; i++) { const t = i / 7, x2 = Math.sin((i + 1) / 7 * 1.3) * .8; k.bar([x, H * t, 0], [x2, H * (i + 1) / 7, 0], .1 - t * .035, i % 2 ? '#8a6f50' : '#7b6247', 7); x = x2; } for (let i = 0; i < 10; i++) { const an = i * .628 + v, c = Math.cos(an), s = Math.sin(an); let pr = [x, H, 0]; for (let j = 1; j <= 4; j++) { const t = j / 4, q = [x + c * t * 1.7, H + .55 * Math.sin(t * 2.6) - t * t * .75, s * t * 1.7], w0 = .26 * Math.sin((j - 1) / 4 * 2.9 + .35), w1 = .26 * Math.sin(t * 2.75 + .35) + .01; for (const e of [-1, 1]) { const A = [pr[0] - s * w0 * e, pr[1] - w0 * .5, pr[2] + c * w0 * e], B = [q[0] - s * w1 * e, q[1] - w1 * .5, q[2] + c * w1 * e], tri = e > 0 ? [pr, A, B, pr, B, q] : [pr, B, A, pr, q, B]; for (const P of tri) k.put(...P, c * .3, .9, s * .3, mix(a, b, t)); for (const P of [...tri].reverse()) k.put(...P, c * .3, .75, s * .3, mix(a, '#1d4a2c', .3)); } pr = q; } } }
  else if (kind === 'cypress') { const H = 3.6 + v * .7; k.cyl(.07, .06, .5, 0, .2, 0, bark, { n: 6 }); const g = new T.SphereGeometry(1, 10, 9), q = g.attributes.position; for (let i = 0; i < q.count; i++) { V.fromBufferAttribute(q, i); const t = V.y * .5 + .5, w = .42 * Math.sin(Math.min(1, t * 1.5 + .12) * Math.PI / 2) * (1 - t ** 3) + .02, f = .85 + noise(V.x * 6 + i, V.y * 9) * .35, l = Math.hypot(V.x, V.z) || 1; q.setXYZ(i, V.x / l * w * f * (l > .01 ? 1 : 0), .3 + t * H, V.z / l * w * f * (l > .01 ? 1 : 0)); } g.computeVertexNormals(); k.geo(g, null, (x, y) => mix(mix(a, '#1b2e25', .35), b, y / H)); }
  return k.build();
}
