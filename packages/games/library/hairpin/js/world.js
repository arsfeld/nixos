// Builds a place around a circuit: ground, road, barriers, water, scenery and sky.
import { THREE, Kit, mat, propMat, sky, GLSL, xf, mix } from './look.js';
import { PROPS } from './props.js';
import { HALF, WALL, VERGE, rng, clamp, road } from './sim.js';
const { sin, cos, PI, abs, min, max, hypot, floor, round } = Math;

export const LOOKS = [
  { // Lemon Coast: noon, warm stone, teal sea
    sky: ['#1f8fa8', '#6cc4bd', '#fbe3b0', '#ffd08a'], sun: [.62, -2.1], disc: '#fff6d8', discR: .075, fog: '#a9d8cf', fogSun: '#ffe2a4', far: 620, light: '#fff0cf', li: .98, amb: '#8fb3d8', gnd: '#c98f78', am: .62, cloud: '#fff4dd', cloudLo: '#f7cf9e',
    road: '#6f6a78', verge: ['#e9c98c', '#c9b56a'], line: '#fff6e2', kerb: ['#e4604a', '#fff6e6'], wall: ['#fff1d8', '#f3d8ae'], cap: '#e8a878', far0: '#4f9fb0', far1: '#7bbfbb', sea: ['#138a96', '#3fc0b4', '#d9fff0'], seaY: 0, grip: 1, car: '#ee6b52', banner: '#e4604a' },
  { // Tulip Flats: early, pink and powder blue
    sky: ['#6fa6d8', '#b5d3e6', '#ffe0d2', '#ffc7b8'], sun: [.38, -.9], disc: '#fffbe8', discR: .06, fog: '#d3dfe6', fogSun: '#ffd9bf', far: 640, light: '#ffeccf', li: .95, amb: '#a3b4e0', gnd: '#c9a0a8', am: .64, cloud: '#ffffff', cloudLo: '#f6c6c4',
    road: '#76748a', verge: ['#8dbb68', '#a9cb72'], line: '#fffaf0', kerb: ['#3f73b8', '#fffaf0'], wall: ['#fffaf0', '#e8dccb'], cap: '#fffaf0', far0: '#8fb1cf', far1: '#b3cbd9', sea: ['#5d93bd', '#8fbcd6', '#fff'], seaY: 1.1, grip: 1, car: '#3f73b8', banner: '#3f73b8' },
  { // Red Mesa: the hour before sunset
    sky: ['#7a4a8f', '#e0705f', '#ffb45e', '#ffd98a'], sun: [.24, -1.2], disc: '#fff0c0', discR: .115, fog: '#eb9a72', fogSun: '#ffd384', far: 680, light: '#ffd9a0', li: 1.02, amb: '#9a78b8', gnd: '#c46a5a', am: .62, cloud: '#ffcf96', cloudLo: '#d9708a',
    road: '#6d4f60', verge: ['#e58f55', '#d57848'], line: '#ffe9c4', kerb: ['#2c9c9a', '#ffe9c4'], wall: ['#8f4a42', '#a85a48'], cap: '#f0c088', far0: '#a8506a', far1: '#cf6f66', sea: null, grip: .98, car: '#2c9c9a', banner: '#2c9c9a' },
  { // Maple Pass: autumn, thin mist
    sky: ['#4f86a0', '#a9c3bd', '#f7e0b8', '#ffe9c0'], sun: [.42, -2.5], disc: '#fffbe6', discR: .07, fog: '#d9d2bd', fogSun: '#fff0c4', far: 430, light: '#ffeabf', li: .96, amb: '#8fa3c4', gnd: '#b0785a', am: .62, cloud: '#fff6e2', cloudLo: '#e2c9ae',
    road: '#676274', verge: ['#c79a4a', '#a88a48'], line: '#fff2d8', kerb: ['#e2472f', '#fff2d8'], wall: ['#d8432e', '#c13a2a'], cap: '#3a2c3a', far0: '#6f93a0', far1: '#a9b8ae', sea: ['#3f7f8a', '#6fb0ac', '#fff2d8'], seaY: .4, grip: 1, car: '#3c4c86', banner: '#d8432e' },
  { // Frostholm: blue hour, snow, a green ribbon in the sky
    sky: ['#1d2a5c', '#4a5c9e', '#b48fc0', '#ffc2a0'], sun: [.17, -1.9], disc: '#ffe8cc', discR: .085, fog: '#9c98c8', fogSun: '#ffc3a8', far: 560, light: '#ffd6c0', li: .8, amb: '#8494e0', gnd: '#8a86c0', am: .78, cloud: '#e8b4c8', cloudLo: '#8d82bc', stars: .8, aurora: 1, glow: 1,
    road: '#7e8bb0', verge: ['#eaf3fb', '#cddff0'], line: '#ffd27a', kerb: ['#e4513f', '#ffffff'], wall: ['#f4fafd', '#dbe8f5'], cap: '#ffffff', far0: '#5a64a4', far1: '#7f82bc', sea: ['#7fa8d8', '#a9cbea', '#fff'], seaY: 1.2, ice: 1, grip: .94, car: '#e4513f', banner: '#e4513f', snow: 1 },
  { // Lantern Bay: night
    sky: ['#0f1038', '#28235f', '#6a3a7e', '#e0658a'], sun: [.5, .7], disc: '#ffe9c8', discR: .05, fog: '#3f2f70', fogSun: '#8f4a86', far: 520, light: '#b9b4ff', li: .62, amb: '#7a6fd0', gnd: '#8a4a86', am: .82, cloud: '#6a4a92', cloudLo: '#8f4f8a', stars: 1, glow: 1.15,
    road: '#40396c', verge: ['#4d4680', '#584c88'], line: '#ffd27a', kerb: ['#ff5f8f', '#fff0dc'], wall: ['#6a5aa8', '#5a4a98'], cap: '#35e0d0', far0: '#2f2a68', far1: '#4a3a7e', sea: ['#171b52', '#3a3f8c', '#ffb98a'], seaY: 0, grip: .97, car: '#ffb52e', banner: '#ff5f8f', night: 1 },
];

function noise2(seed) {
  const r = rng(seed), g = new Float32Array(65536); for (let i = 0; i < 65536; i++) g[i] = r();
  const at = (x, y) => g[((y & 255) << 8) | (x & 255)];
  return (x, y) => { const i = floor(x), j = floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
}
const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

export function buildWorld(T, pi, opt = {}) {
  const L = LOOKS[pi], group = new THREE.Group(), R = rng(pi * 991 + T.N * 7 + 5), no = noise2(pi * 77 + 13), trash = [];
  const { N, ds, x: X, y: Y, z: Z, tx, tz } = T, bad = (g) => (trash.push(g), g);
  const sunDir = new THREE.Vector3(cos(L.sun[1]) * cos(L.sun[0]), sin(L.sun[0]), sin(L.sun[1]) * cos(L.sun[0]));
  sky.uFog.value.set(L.fog); sky.uFogSun.value.set(L.fogSun); sky.uSun.value.copy(sunDir); sky.uFar.value = L.far; sky.uGlow.value = L.glow || .25;

  // ---- nearest road: a coarse grid of sample indices
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < N; i++) { x0 = min(x0, X[i]); x1 = max(x1, X[i]); z0 = min(z0, Z[i]); z1 = max(z1, Z[i]); }
  const mid = [(x0 + x1) / 2, (z0 + z1) / 2];
  const near = (x, z) => { let b = 0, d = 1e18; for (let i = 0; i < N; i += 3) { const q = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (q < d) { d = q; b = i; } } for (let k = -2; k <= 2; k++) { const i = (b + k + N) % N, q = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (q < d) { d = q; b = i; } } return [Math.sqrt(d), b]; };

  // ---- the shape of the land away from the road
  const fbm = (x, z, s) => no(x / s + 7, z / s + 3) * .6 + no(x / s * 2.1 + 31, z / s * 2.1 + 11) * .28 + no(x / s * 4.3, z / s * 4.3) * .12;
  const LAND = [
    (x, z) => { const c = z - z0 + 26 + (no(x / 90, 5) - .5) * 60; return c < 0 ? max(-14, c * .28 - 2) : ss(0, 200, c) * 34 * fbm(x, z, 120) + min(4, c * .1) + ss(z1 - 60, z1 + 120, z) * 55 * fbm(x, z, 90); },
    (x, z) => 2.6 + fbm(x, z, 200) * 1.4,
    (x, z) => 3 + fbm(x, z, 140) * 9 + ss(.62, .72, fbm(x + 90, z, 110)) * 16,
    (x, z) => { const e = max(x0 - x, x - x1, z0 - z, z - z1); return 2 + fbm(x, z, 95) * 30 + ss(0, 160, e) * 70 * fbm(x, z, 120); },
    (x, z) => { const e = max(x0 - x, x - x1, z - z1); return 2 + fbm(x, z, 100) * 20 + ss(10, 170, e) * 80 * fbm(x + 50, z, 110); },
    (x, z) => { const c = z - z0 + 30; return c < 0 ? -8 : 3.4 + fbm(x, z, 160) * 5; },
  ][pi];
  const lake = pi === 4 || pi === 3 ? lakeSpot() : null;
  function lakeSpot() { let b = null, bd = 0; for (let k = 0; k < 500; k++) { const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0), d = near(x, z)[0]; if (d > bd) { bd = d; b = [x, z, d]; } } return b && b[2] > 34 ? [b[0], b[1], b[2] - 16] : null; }
  const seaY = L.sea ? (lake ? 0 : L.seaY) : -99;
  let lakeY = seaY; if (lake) { lakeY = 1e9; for (let i = 0; i < N; i += 4) if (hypot(X[i] - lake[0], Z[i] - lake[1]) < lake[2] + 60) lakeY = min(lakeY, Y[i]); lakeY -= 2.2; }

  // ---- ground
  const step = opt.low ? 8 : 6.5, axis = (a, b) => { const o = []; for (const e of [700, 420, 260, 190]) o.push(a - e); for (let v = a - 140; v < b + 140; v += step) o.push(v); for (const e of [140, 190, 260, 420, 700]) o.push(b + e); return o; };
  const gx = axis(x0, x1), gz = axis(z0, z1), nx = gx.length, nz = gz.length, H = new Float32Array(nx * nz), D = new Float32Array(nx * nz);
  const PX = [], PZ = [], PY = []; for (let i = 0; i < N; i += 2) { PX.push(X[i]); PZ.push(Z[i]); PY.push(Y[i]); }
  function ground(x, z) {
    let lo = 1e9, d2 = 1e18; const m = PX.length, near2 = (WALL + 10) ** 2;
    for (let i = 0; i < m; i++) { const q = (PX[i] - x) ** 2 + (PZ[i] - z) ** 2; if (q < d2) d2 = q; if (q < near2 && PY[i] < lo) lo = PY[i]; }
    let a = 0, w = 0; for (let i = 0; i < m; i++) { if (PY[i] > lo + 5) continue; const q = (PX[i] - x) ** 2 + (PZ[i] - z) ** 2, e = 1 / (q * q + 900); a += PY[i] * e; w += e; }
    const d = Math.sqrt(d2), hr = a / w; let far = LAND(x, z); if (lake) { const q = hypot(x - lake[0], z - lake[1]) / lake[2]; far = far + (lakeY - 3 - far) * (1 - ss(.7, 1.25, q)); } else far = max(far, L.sea ? -20 : 1);
    const t = ss(WALL + 2, pi === 1 ? 40 : WALL + 58, d); return [hr - (d < WALL + 3.4 ? 1.3 : .5) + (far - hr + .5) * t, d];
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const [h, d] = ground(gx[i], gz[j]); H[j * nx + i] = h; D[j * nx + i] = d; }
  const cell = (a, v) => { let lo = 0, hi = a.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= v) lo = m; else hi = m - 1; } return lo; };
  const heightAt = (x, z) => { const i = cell(gx, x), j = cell(gz, z), u = clamp((x - gx[i]) / (gx[i + 1] - gx[i]), 0, 1), v = clamp((z - gz[j]) / (gz[j + 1] - gz[j]), 0, 1), a = j * nx + i; return u + v < 1 ? H[a] + (H[a + 1] - H[a]) * u + (H[a + nx] - H[a]) * v : H[a + nx + 1] + (H[a + nx] - H[a + nx + 1]) * (1 - u) + (H[a + 1] - H[a + nx + 1]) * (1 - v); };

  const c = (s) => new THREE.Color(s), P = [
    { hi: c('#a9bf62'), mid: c('#d9c878'), lo: c('#f3dcae'), rock: c('#d8a078'), dry: c('#8fae5a') },
    { hi: c('#93c070'), mid: c('#86b566'), lo: c('#a6cc78'), rock: c('#b0a06a'), dry: c('#a9cb72') },
    { hi: c('#f2a765'), mid: c('#e58a52'), lo: c('#d97a4c'), rock: c('#b84c3c'), dry: c('#eb9a5c') },
    { hi: c('#d99a42'), mid: c('#b8a052'), lo: c('#8f9a56'), rock: c('#8a6a5c'), dry: c('#cf7a3a') },
    { hi: c('#f2f8fd'), mid: c('#dfeaf6'), lo: c('#c9dbef'), rock: c('#7f88b4'), dry: c('#e9f2fa') },
    { hi: c('#4a5a80'), mid: c('#4c4a80'), lo: c('#5a5290'), rock: c('#3b356a'), dry: c('#45568a') },
  ][pi];
  { const pos = [], col = [], nor = [], q = new THREE.Color();
    const put = (a, b, d) => {
      const A = [gx[a % nx], H[a], gz[floor(a / nx)]], B = [gx[b % nx], H[b], gz[floor(b / nx)]], E = [gx[d % nx], H[d], gz[floor(d / nx)]];
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = E[0] - A[0], vy = E[1] - A[1], vz = E[2] - A[2]; let nxx = uy * vz - uz * vy, nyy = uz * vx - ux * vz, nzz = ux * vy - uy * vx; const l = hypot(nxx, nyy, nzz); nxx /= l; nyy /= l; nzz /= l;
      const h = (A[1] + B[1] + E[1]) / 3, xx = (A[0] + B[0] + E[0]) / 3, zz = (A[2] + B[2] + E[2]) / 3, n = fbm(xx, zz, 55), wy = lake && hypot(xx - lake[0], zz - lake[1]) < lake[2] * 1.4 ? lakeY : seaY;
      q.copy(n > .56 ? P.hi : n > .44 ? P.mid : P.dry); if (nyy < (pi === 2 ? .8 : .72)) q.copy(P.rock); else if (h < wy + 1.6) q.copy(P.lo); q.multiplyScalar(.965 + R() * .07);
      for (const p of [A, B, E]) { pos.push(p[0], p[1], p[2]); nor.push(nxx, nyy, nzz); col.push(q.r, q.g, q.b); }
    };
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; put(a, a + nx, a + 1); put(a + 1, a + nx, a + nx + 1); }
    const g = bad(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const pat = [
      `float r = vn(vW.xz*.35); diffuseColor.rgb *= .95 + .1*aa(r-.52); float t = vW.y/2.6 + vn(vW.xz*.05)*.8; float e = abs(fract(t)-.5); if (vW.y > 9.) diffuseColor.rgb *= 1. - .1*aa(.06-e);`,
      // rows of flowers in fields, with grass between the fields
      `vec2 f = vW.xz/vec2(58., 44.); vec2 id = floor(f), u = fract(f); float edge = min(min(u.x,1.-u.x)*58., min(u.y,1.-u.y)*44.); float k = h21(id+3.);
       float along = k > .5 ? vW.x : vW.z; float row = fract(along/1.9); float far = clamp(fwidth(along/1.9)*1.6, 0., 1.); float on = mix(aa(abs(row-.5)*1.9-.38), .62, far);
       float hue = h21(id+9.+floor(along/9.5)*vec2(.0,1.)); vec3 fl = hue<.2?vec3(.86,.07,.12):hue<.38?vec3(1.,.55,.05):hue<.56?vec3(.92,.25,.45):hue<.7?vec3(1.,.86,.75):hue<.85?vec3(.27,.1,.5):vec3(1.,.24,.08);
       if (k > .24) diffuseColor.rgb = mix(diffuseColor.rgb, fl*(.86+.2*vn(vW.xz*2.)), on*aa(edge-4.));`,
      `float t = vW.y*.55 + vn(vW.xz*.04)*1.4; float b = fract(t); if (vW.y > 7.) diffuseColor.rgb *= .9 + .16*aa(b-.5); float r = sin((vW.x*.35 + vW.z*.8)*1.1 + vn(vW.xz*.12)*7.); diffuseColor.rgb *= 1. - .055*aa(r-.72);`,
      `float r = vn(vW.xz*.5); diffuseColor.rgb *= .92 + .13*aa(r-.5); float l = h21(floor(vW.xz*1.6)); if (l > .93) diffuseColor.rgb = mix(diffuseColor.rgb, l>.97?vec3(.82,.18,.06):vec3(.95,.5,.08), .7*clamp(1.-length(vRel)/140.,0.,1.));`,
      `float r = sin(vW.x*.22 + vW.z*.5 + vn(vW.xz*.09)*6.); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55,.66,.9), .16*aa(r-.6)); float k = h21(floor(vW.xz*7.)); if (k > .992) glow = vec3(.5)*clamp(1.-length(vRel)/45.,0.,1.);`,
      `vec2 f = fract(vW.xz/5.); float e = min(min(f.x,1.-f.x),min(f.y,1.-f.y))*5.; diffuseColor.rgb *= 1. - .16*aa(.09-e)*clamp(1.-length(vRel)/120.,0.,1.); diffuseColor.rgb *= .93 + .12*h21(floor(vW.xz/5.)); glow = diffuseColor.rgb * vec3(1.,.5,.35) * .5 * aa(vn(vW.xz*.05)-.62);`,
    ][pi];
    const m = new THREE.Mesh(g, bad(mat({ key: 'land' + pi, body: pat }))); m.receiveShadow = true; group.add(m); }

  // ---- road: one ribbon; its markings are drawn in the shader so they stay sharp up close
  { const cols = [-WALL - 2.6, -WALL + .1, -HALF - .95, -HALF, 0, HALF, HALF + .95, WALL - .1, WALL + 2.6], K = 80;
    const kerb = new Float32Array(N); for (const a of T.apexes) for (let k = -9; k <= 9; k++) { const i = (a.i + k + N) % N; kerb[i] = a.side; } for (let i = 0; i < N; i++) if (abs(T.k[i]) > 1 / 90) for (let k = -4; k <= 4; k++) { const j = (i + k + N) % N; if (!kerb[j]) kerb[j] = -Math.sign(T.k[i]) * 2; }
    const m = bad(mat({ key: 'road' + pi, vpars: 'attribute vec4 rd; varying vec4 vR;', vmain: 'vR = rd;', pars: 'varying vec4 vR; uniform vec3 cRoad, cV0, cV1, cLine, cK0, cK1; uniform float uLen, uWet;', body: `
      float l = vR.x, s = vR.y, al = abs(l), ln = vR.z, kb = vR.w, dist = length(vRel), fine = clamp(1. - dist/90., 0., 1.);
      vec3 vg = mix(cV0, cV1, aa(vn(vec2(s*.22, l*.7)) - .5)); vg *= 1. - .1*fine*aa(vn(vec2(s*1.7, l*2.6))-.6);
      float n = vn(vec2(s*.09, l*.35+9.)); vec3 rc = cRoad * (.955 + .07*aa(n-.5)) * (1. + .1*fine*(h21(floor(vec2(s*9., l*9.)))-.5));
      float rub = exp(-pow(abs(l-ln)-.78, 2.)*3.2); rc *= 1. - .16*rub*(.6+.4*vn(vec2(s*.5,l*4.)));
      float seam = abs(fract(s/38.)-.5)*38.; rc *= 1. - .12*aa(.05-seam);
      float edge = aa(HALF_ - .62 - al) ; float lw = aa(al-(HALF_-.62))*aa(HALF_-.38-al)*step(.13, vn(vec2(s*1.3,l*5.))+(1.-fine)); rc = mix(rc, cLine, lw*.92);
      float dash = aa(.11-al)*aa(.42-abs(fract(s/8.)-.5)*2.*.9-.0); rc = mix(rc, cLine, dash*.85);
      float sl = min(s, uLen - s); vec2 ck = floor(vec2((s < uLen*.5 ? s : s - uLen)/1.1 + 8., l/1.1 + 40.)); rc = mix(rc, mod(ck.x+ck.y,2.)<.5 ? vec3(.92,.88,.8) : vec3(.05,.035,.07), aa(1.1-sl));
      vec3 c = mix(vg, rc, aa(HALF_ + .02*sin(s*3.) - al));
      float side = sign(l); float isK = aa(al-HALF_)*aa(HALF_+.9-al)*step(.5, abs(kb))*step(0., side*sign(kb));
      float st = fract(s/3.2); vec3 kc = mix(mix(cK0, cK1, aa(abs(st-.5)*3.2-.8)), (cK0+cK1)*.5, clamp(fwidth(s/3.2)*1.4-.2,0.,1.)); c = mix(c, kc, isK);
      diffuseColor.rgb = c;
      if (uWet > 0. && al < HALF_) { float cl = floor(s/26.), kk = h21(vec2(cl, floor(l/2.2+.5*sin(cl)))); float w = smoothstep(.62,.95,vn(vec2(l*1.5+cl, s*.045)))*(.45+.55*aa(vn(vec2(l*2., s*1.1))-.42)); vec3 nc = kk<.4 ? vec3(1.,.42,.2) : kk<.75 ? vec3(.95,.16,.42) : vec3(.1,.7,.68); nc = mix(nc, vec3(1.,.4,.3), smoothstep(.35,.5,abs(fract(s/26.)-.5))); glow = nc * w * .3; }`.replaceAll('HALF_', HALF.toFixed(2)) }));
    m.userData.uniforms = { cRoad: { value: c(L.road) }, cV0: { value: c(L.verge[0]) }, cV1: { value: c(L.verge[1]) }, cLine: { value: c(L.line) }, cK0: { value: c(L.kerb[0]) }, cK1: { value: c(L.kerb[1]) }, uLen: { value: T.L }, uWet: { value: L.night ? 1 : 0 } };
    for (let a = 0; a < N; a += K) {
      const e = min(N, a + K), p = [], n = [], rd = [], co = [], ix = [];
      for (let q = a; q <= e; q++) { const i = q % N, sl = (Y[(i + 1) % N] - Y[(i + N - 1) % N]) / (2 * ds), nl = hypot(1, sl); cols.forEach((l, j) => { const out = j === 0 || j === cols.length - 1; p.push(X[i] - tz[i] * l, Y[i] - (out ? 2.8 : 0) + (abs(l) > HALF && !out ? .03 : 0), Z[i] + tx[i] * l); n.push(-sl * tx[i] / nl, 1 / nl, -sl * tz[i] / nl); rd.push(l, q * ds, T.line[i], kerb[i]); co.push(1, 1, 1); }); if (q < e) { const o = (q - a) * cols.length; for (let j = 0; j < cols.length - 1; j++) ix.push(o + j, o + j + 1, o + j + cols.length, o + j + 1, o + j + 1 + cols.length, o + j + cols.length); } }
      const g = bad(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('rd', new THREE.Float32BufferAttribute(rd, 4)); g.setAttribute('color', new THREE.Float32BufferAttribute(co, 3)); g.setIndex(ix);
      const r = new THREE.Mesh(g, m); r.receiveShadow = true; group.add(r);
    } }

  // ---- barriers
  { const m = bad(propMat()), K = 80, H0 = [.85, .95, .8, .9, .8, .9][pi], rail = pi === 1 || pi === 2 || pi === 5;
    for (let a = 0; a < N; a += K) { const k = new Kit();
      for (let i = a; i < min(N, a + K); i++) for (const s of [-1, 1]) {
        const j = (i + 1) % N, P3 = (q, l, h) => [X[q] - tz[q] * l * s, Y[q] + h, Z[q] + tx[q] * l * s], Q = (p, q, r, t, co) => (s > 0 ? k.quad(p, q, r, t, co) : k.quad(q, p, t, r, co)), l0 = WALL, l1 = WALL + (pi === 4 ? 1.3 : .5), co = L.wall[floor(i / 2) % 2], cap = L.cap;
        if (pi === 5) k.lit = .9;
        if (rail) { // posts and rails
          k.lit = 0; for (const [h0, h1, cc] of pi === 5 ? [[.2, .8, co], [.8, .98, cap]] : [[.28, .46, co], [.66, .86, pi === 1 ? co : cap]]) { if (pi === 5 && cc === cap) k.lit = 1; Q(P3(i, l0, h0), P3(i, l0, h1), P3(j, l0, h1), P3(j, l0, h0), cc); Q(P3(i, l0, h1), P3(i, l0 + .16, h1), P3(j, l0 + .16, h1), P3(j, l0, h1), cc); Q(P3(j, l0 + .16, h0), P3(j, l0 + .16, h1), P3(i, l0 + .16, h1), P3(i, l0 + .16, h0), cc); k.lit = 0; }
          if (i % 2 === 0) k.box(.2, 1.35, .2, ...((p) => [p[0], p[1] - .4, p[2]])(P3(i, l0 + .14, 0)), pi === 2 ? '#6b3a3a' : co, -T.th[i]);
        } else {
          const y = pi === 4 ? H0 * (.8 + .35 * no(i * .3, s * 9)) : H0, y2 = pi === 4 ? H0 * (.8 + .35 * no((i + 1) * .3, s * 9)) : H0;
          Q(P3(i, l0, -.4), P3(i, l0 + (pi === 4 ? .4 : 0), y), P3(j, l0 + (pi === 4 ? .4 : 0), y2), P3(j, l0, -.4), co); Q(P3(i, l0 + (pi === 4 ? .4 : -.07), y), P3(i, l1, y + (pi === 4 ? -.1 : 0)), P3(j, l1, y2 + (pi === 4 ? -.1 : 0)), P3(j, l0 + (pi === 4 ? .4 : -.07), y2), cap); Q(P3(j, l1, -1.6), P3(j, l1, y2), P3(i, l1, y), P3(i, l1, -1.6), co);
        }
      }
      const me = new THREE.Mesh(bad(k.build()), m); me.castShadow = me.receiveShadow = true; group.add(me); } }

  // where one part of the road passes over another: sides and legs for the upper one
  { const k = new Kit(); let any = false, last = -99;
    for (let i = 0; i < N; i++) { const g = heightAt(X[i], Z[i]); if (Y[i] - g < 3.4) continue; any = true; const j = (i + 1) % N;
      for (const s of [-1, 1]) { const P3 = (q, l, h) => [X[q] - tz[q] * l * s, Y[q] + h, Z[q] + tx[q] * l * s], Q = (a, b, d, e, co) => (s > 0 ? k.quad(a, b, d, e, co) : k.quad(b, a, e, d, co)); Q(P3(i, WALL + 2.7, -3), P3(i, WALL + .7, .3), P3(j, WALL + .7, .3), P3(j, WALL + 2.7, -3), L.wall[0]); Q(P3(j, 0, -3), P3(j, WALL + 2.7, -3), P3(i, WALL + 2.7, -3), P3(i, 0, -3), L.wall[1]); }
      if (i - last > 9) { let clear = true; for (let q = 0; q < N; q++) if (min(abs(q - i), N - abs(q - i)) > 30 && hypot(X[q] - X[i], Z[q] - Z[i]) < WALL + 12) clear = false; if (clear) { last = i; for (const s of [-1, 1]) k.box(1.6, Y[i] - g + 1, 1.6, X[i] - tz[i] * 7 * s, g - 2, Z[i] + tx[i] * 7 * s, L.wall[1], -T.th[i]); } } }
    if (any) { const m = new THREE.Mesh(bad(k.build()), bad(propMat({ side: THREE.DoubleSide }))); m.castShadow = m.receiveShadow = true; group.add(m); } }

  // ---- water
  if (L.sea) {
    const um = { uA: { value: c(L.sea[0]) }, uB: { value: c(L.sea[1]) }, uC: { value: c(L.sea[2]) }, uIce: { value: L.ice || 0 }, uNight: { value: L.night || 0 } };
    Object.assign(um, sky);
    const m = bad(new THREE.ShaderMaterial({ uniforms: um, vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec3 vW; uniform vec3 uA, uB, uC; uniform float uIce, uNight; ${GLSL.fogPars} ${GLSL.hash}
      void main(){ vec3 rel = vW - cameraPosition; float d = length(rel); vec2 p = vW.xz; vec3 c = mix(uA, uB, .25 + .3*vn(p*.02));
        if (uIce > .5) { float e = abs(vn(p*.06)-.5) ; c = mix(c, vec3(.86,.93,1.), .5*aa(.012-e) + .35*aa(vn(p*.11+4.)-.62)); }
        else { float t = uTime; float w = vn(vec2(p.x*.05 + t*.12, p.y*.22 - t*.25)); float fade = clamp(1.-d/900.,0.,1.); c = mix(c, uB, .75*aa(w-.6)); float w2 = vn(vec2(p.x*.11 - t*.1, p.y*.55 + t*.3)); c = mix(c, uC, aa(w2-.8)*.8*fade);
          vec2 sd = normalize(uSun.xz); vec2 v = normalize(rel.xz); float path = smoothstep(.93, .999, dot(sd, v)); c = mix(c, uC, path*aa(w2 - .74 + path*.3)*.9);
          if (uNight > .5) { float q = vn(vec2(dot(p, vec2(-v.y, v.x))*.09, d*.012)); float a = aa(q-.6)*aa(w2-.4); c += (h21(floor(vec2(dot(p, vec2(-v.y, v.x))*.02, 1.)))>.5 ? vec3(.9,.28,.12) : vec3(.6,.1,.4))*a*.4; } }
        gl_FragColor = vec4(haze(c, rel), 1.); #include <colorspace_fragment>\n }`.replace('1.); #include', '1.);\n#include') }));
    if (lake) { const g = bad(new THREE.CircleGeometry(lake[2] * 1.45, 40)); const w = new THREE.Mesh(g, m); w.rotation.x = -PI / 2; w.position.set(lake[0], lakeY, lake[1]); group.add(w); }
    else { const w = new THREE.Mesh(bad(new THREE.PlaneGeometry(4000, 4000)), m); w.rotation.x = -PI / 2; w.position.set(mid[0], seaY, mid[1]); group.add(w); }
  }

  // ---- scenery: a list of copies per shape, then one instanced mesh per shape per block of land
  const put = {}, busy = new Map(), geos = {}, moving = [];
  const geo = (t, v, o) => (geos[t + v] ||= (() => { const k = new Kit(); PROPS[t](k, v, o); return bad(k.build()); })());
  const claim = (x, z, r) => { const s = 12, a = floor(x / s), b = floor(z / s), m = Math.ceil((r + 14) / s); for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) for (const q of busy.get((a + i) * 4099 + b + j) || []) if (hypot(q[0] - x, q[1] - z) < q[2] + r) return false; const k = a * 4099 + b; (busy.get(k) || busy.set(k, []).get(k)).push([x, z, r]); return true; };
  const place = (t, v, x, y, z, ry = 0, s = 1, sy = s) => { (put[t + '|' + v] ||= []).push([x, y, z, ry, s, sy]); };
  const facing = (x, z, i) => Math.atan2(X[i] - x, Z[i] - z); // turn +z towards the road
  // n copies at least `a` and at most `b` metres outside the barrier
  function scatter(t, vs, n, a, b, r, { s = [1, 1], ok, face, sink = 0, free, tries = 9 } = {}) {
    let left = n; for (let k = 0; k < n * tries && left > 0; k++) {
      const i = floor(R() * N), side = R() < .5 ? -1 : 1, o = WALL + a + r + (b - a) * R() ** 2.1, x = X[i] - tz[i] * o * side + (R() - .5) * 4, z = Z[i] + tx[i] * o * side + (R() - .5) * 4, [d, q] = near(x, z); if (d < WALL + a * .8 + r) continue;
      const h = heightAt(x, z); if (lake && hypot(x - lake[0], z - lake[1]) < lake[2] * 1.25 && h < lakeY + 1) continue; if (!lake && L.sea && h < seaY + 1.2) continue; if (ok && !ok(x, h, z, d)) continue; if (!free && !claim(x, z, r)) continue;
      const sc = s[0] + (s[1] - s[0]) * R(); place(t, floor(R() * vs), x, h - .25 - sink, z, face ? facing(x, z, q) + (R() - .5) * .3 : R() * 6.28, sc, sc * (.9 + R() * .2)); left--;
    }
  }
  // both sides of the road, every so often
  const row = (t, vs, every, off, { sides = [-1, 1], s = 1, turn = 0, skip = 0, from = 0, to = N, dy = 0 } = {}) => { for (let i = from; i < to; i += every) for (const q of sides) { if (R() < skip) continue; const j = i % N, x = X[j] - tz[j] * (WALL + off) * q, z = Z[j] + tx[j] * (WALL + off) * q; if (near(x, z)[0] < WALL + off - 1.5) continue; const h = max(heightAt(x, z), Y[j] - 1.5); if (h > Y[j] + 5) continue; place(t, floor(R() * vs), x, h + dy, z, facing(x, z, j) + turn, s); } };
  const spots = (t, v, n, a, b, r, o) => scatter(t, v, n, a, b, r, { face: true, ...o }), many = opt.low ? .6 : 1, D2 = (n) => round(n * many * T.L / 1700);
  const over = (t, i, v = 0) => { const h = Y[i]; place(t, v, X[i], h, Z[i], -T.th[i] + PI / 2, 1); };

  over('gantry', 1); // start
  { const S = (i) => (i + N) % N; for (const s of [-1, 1]) for (let q = -16; q < 24; q += 1) { const i = S(q), rows = 1 + (R() < .6); for (let k = 0; k < rows; k++) { if (R() < .22) continue; const o = WALL + 1.6 + k * 1.1 + R() * .3, x = X[i] - tz[i] * o * s, z = Z[i] + tx[i] * o * s; place('fan', floor(R() * 12), x, max(heightAt(x, z) + .3, Y[i] - .5 + k * .3), z, facing(x, z, i), .95 + R() * .15); } } row('flag', 3, 6, 3.6, { from: N - 18, to: N + 26, dy: .3 }); claim(X[0], Z[0], 24); }
  for (const a of T.apexes) { // corners: boards outside, people inside
    const sh = abs(T.lk[a.i]) > 1 / 38, out = -a.side; for (let k = -2; k <= 3; k++) { const i = (a.i + k * 5 + N) % N; if (abs(T.k[i]) < 1 / 80 && !sh) continue; const o = WALL + 1.5, x = X[i] - tz[i] * o * out, z = Z[i] + tx[i] * o * out; if (near(x, z)[0] > o - 1) place('chevron', a.side > 0 ? 1 : 0, x, Y[i] - .1, z, facing(x, z, (i + N - 4) % N), 1.05); }
    for (let k = 0; k < 7; k++) { const i = (a.i + round((R() - .5) * 26) + N) % N, s = R() < .7 ? out : a.side, o = WALL + 3.2 + R() * 1.6, x = X[i] - tz[i] * o * s, z = Z[i] + tx[i] * o * s; if (near(x, z)[0] > o - 1.4) place('fan', floor(R() * 12), x, max(heightAt(x, z) + .3, Y[i] - .7), z, facing(x, z, i), .95 + R() * .15); } }

  const dry = (x, h) => h > seaY + 2, flat = (m) => (x, h, z) => abs(heightAt(x + 5, z) - heightAt(x - 5, z)) + abs(heightAt(x, z + 5) - heightAt(x, z - 5)) < m;
  [
    () => { spots('church', 1, 1, 8, 40, 12, { ok: flat(6) }); spots('villa', 6, D2(74), 2, 60, 5.4, { ok: dry }); scatter('pine', 1, D2(34), 3, 40, 3); row('cypress', 1, 8, 3.4, { skip: .5 }); scatter('cypress', 1, D2(150), 1.5, 70, 1.3, { s: [.75, 1.3] }); scatter('lemon', 4, D2(240), 1.5, 40, 1.8, { s: [.8, 1.25] }); scatter('boulder', 4, D2(60), 1, 60, 1.6, { s: [.5, 1.6] }); scatter('agave', 1, D2(120), .6, 16, .7, { free: true, s: [.7, 1.3] }); scatter('parasol', 3, D2(50), 6, 80, 1.8, { ok: (x, h) => h < 3.4 });
      for (let k = 0; k < 16; k++) moving.push(['sail', k % 3, x0 - 80 + R() * (x1 - x0 + 160), seaY - .2, z0 - 90 - R() * 240, R() * 6, 'bob', 1 + R() * .5]); { const x = mid[0] + (x1 - x0) * .32, z = z0 - 105; place('lighthouse', 0, x, .5, z, 0, 1.5); } },
    () => { for (let k = 0; k < 9; k++) spot('mill', 3, 8, 90, 8, (x, y, z, ry, s) => moving.push(['blades', 0, x + sin(ry) * 4.1 * s, y + 12 * s, z + cos(ry) * 4.1 * s, ry, 'spin', s])); spots('farm', 3, D2(20), 5, 60, 7.5); scatter('poplar', 4, D2(26), 3, 90, 1.6, { s: [.9, 1.4] }); row('poplar', 4, 9, 5.5, { sides: [1], skip: .35, s: 1.15 }); scatter('cow', 3, D2(34), 4, 40, 1.4); scatter('bale', 1, D2(26), 3, 30, 1.2); row('tulips', 6, 2, 1.5, { skip: .18, dy: .35 }); row('tulips', 6, 2, 2.7, { skip: .3, dy: .35 }); scatter('tulips', 6, D2(260), 2.5, 14, .5, { free: true }); },
    () => { spots('dino', 1, 1, 6, 20, 7, { ok: flat(3) }); spots('gas', 1, 1, 5, 20, 9, { ok: flat(3) }); spots('tower', 1, 2, 5, 40, 4); spots('trailer', 1, D2(4), 4, 20, 4, { ok: flat(3) }); scatter('butte', 5, 16, 50, 190, 20, { s: [.8, 2.1] }); scatter('butte', 5, 6, 22, 60, 9, { s: [.4, .65] }); scatter('hoodoo', 4, D2(70), 4, 60, 2, { s: [.7, 1.6] }); row('pole', 1, 17, 4.4, { sides: [1], turn: PI / 2 }); scatter('saguaro', 6, D2(150), 1.5, 60, 1.4, { s: [.7, 1.25] }); scatter('boulder', 4, D2(60), 1, 50, 1.6, { s: [.5, 1.5] }); scatter('scrub', 4, D2(260), .8, 50, .5, { free: true, s: [.7, 1.6] });
      const st = straightest(); for (const i of T.name === 'Big Arch' ? [st, (st + round(N * .47)) % N] : [st]) over('arch', i); },
    () => { spots('pagoda', 1, 1, 7, 28, 9, { ok: flat(8) }); spots('teahouse', 2, D2(9), 4, 30, 6, { ok: flat(8) }); const st = straightest(); for (let k = 0; k < 5; k++) over('torii', (st - 14 + k * 7 + N) % N); over('torii', (st + round(N / 2)) % N); row('maple', 4, 9, 4.6, { skip: .45, s: 1.15 }); scatter('maple', 4, D2(420), 1.6, 80, 2, { s: [.8, 1.5] }); scatter('sugi', 1, D2(130), 10, 120, 2, { s: [.9, 1.7] }); scatter('bamboo', 3, D2(26), 2, 14, 1.8); row('toro', 1, 11, 1.7, { skip: .2, dy: .3 }); scatter('boulder', 4, D2(40), 1, 40, 1.6, { s: [.5, 1.2] }); },
    () => { spots('stave', 1, 1, 7, 26, 9, { ok: flat(7) }); spots('cabin', 4, D2(20), 4, 40, 6); row('fir', 6, 8, 4.4, { skip: .5 }); scatter('fir', 6, D2(520), 1.6, 110, 1.8, { s: [.7, 1.6] }); spots('snowman', 3, D2(12), 1.5, 8, 1.2); scatter('reindeer', 1, D2(12), 3, 24, 1.4); row('drift', 3, 5, 2.8, { skip: .45 }); if (lake) for (let k = 0; k < 9; k++) { const a = R() * 6.3, q = lake[2] * .75 * R(); place('icehut', k % 3, lake[0] + cos(a) * q, lakeY, lake[1] + sin(a) * q, R() * 6, 1.1); } for (let k = 0; k < 10; k++) { const x = x0 - 40 + k * (x1 - x0 + 80) / 9, z = mid[1] + (k - 5) * 9; if (near(x, z)[0] > WALL + 3) place('pylon', 0, x, heightAt(x, z), z, PI / 2 + .3); } },
    () => { spots('stall', 4, D2(34), 1.2, 7, 2.4); scatter('block', 6, D2(90), 4, 80, 8, { face: true, s: [.9, 1.15] }); for (let k = 0; k < 3; k++) { const x = x0 + (x1 - x0) * (.12 + k * .3), z = z0 - 40; place('crane', k % 2, x, 1.5, z, PI, 1); } scatter('boxes', 5, D2(16), 3, 16, 5, { face: true }); row('palm', 2, 10, 2.6, { skip: .35, dy: .2 }); for (let k = 0; k < 9; k++) moving.push(['junk', 0, x0 - 40 + R() * (x1 - x0 + 80), seaY, z0 - 70 - R() * 170, R() < .5 ? 0 : PI, 'bob', 1.2]); { const x = mid[0], z = z0 - 74; place('wheel', 0, x, 1, z, 0, 1.5); moving.push(['rim', 0, x, 31.5, z, 0, 'roll', 1.5]); } lanterns(); },
  ][pi]();
  function spot(t, vs, a, b, r, then) { for (let k = 0; k < 60; k++) { const i = floor(R() * N), side = R() < .5 ? -1 : 1, o = WALL + a + r + (b - a) * R(), x = X[i] - tz[i] * o * side, z = Z[i] + tx[i] * o * side; if (near(x, z)[0] < WALL + a + r || !claim(x, z, r)) continue; const h = heightAt(x, z) - .2, ry = facing(x, z, near(x, z)[1]) + (R() - .5) * .8, s = 1 + R() * .35; place(t, floor(R() * vs), x, h, z, ry, s); then(x, h, z, ry, s); return; } }
  function straightest() { let b = 0, bv = 1e9; for (let i = 0; i < N; i += 3) { if (min(i, N - i) < 60) continue; let v = 0; for (let k = -24; k <= 24; k += 3) v += abs(T.k[(i + k + N) % N]); if (v < bv - 1e-4 && heightAt(X[i], Z[i]) > Y[i] - 3) { bv = v; b = i; } } return b; }
  function lanterns() { // strings of paper lanterns over the road
    const k = new Kit(), cs = ['#ff6a4a', '#ffb52e', '#ff5f8f', '#ffd27a']; for (let i = 22; i < N - 10; i += 13) { if (min(i, N - i) < 8) continue; const A = (l, h) => [X[i] - tz[i] * l, Y[i] + h, Z[i] + tx[i] * l], w = WALL + 1; for (const s of [-1, 1]) k.cyl(.12, .1, 7.4, 5, A(w * s, 0)[0], Y[i] - .6, A(w * s, 0)[2], '#6a5aa8'); let p = null; for (let q = 0; q <= 8; q++) { const l = -w + 2 * w * q / 8, h = 6.7 - 1.5 * (1 - (q / 4 - 1) ** 2), c0 = A(l, h); if (p) { const u = [p[0], p[1] + .05, p[2]], v = [c0[0], c0[1] + .05, c0[2]]; k.quad(p, c0, v, u, '#2a2050').quad(c0, p, u, v, '#2a2050'); } p = c0; if (q && q < 8) { k.lit = 1; k.ball(.42, c0[0], c0[1] - .5, c0[2], cs[(q + i) % 4], 1.12, 1); k.lit = 0; } } }
    const m = new THREE.Mesh(bad(k.build()), bad(propMat())); group.add(m); }
  for (let k = 0; k < (L.night ? 0 : 3); k++) moving.push(['balloon', k + pi, mid[0] + (R() - .5) * 420, 62 + R() * 40, mid[1] + (R() - .5) * 320, R() * 6, 'float', 1.2 + R() * .6]);

  const pm = bad(propMat()), S = 130, dummy = new THREE.Matrix4(), people = [];
  for (const [key, list] of Object.entries(put)) {
    const [t, v] = key.split('|'), g = geo(t, +v, t === 'gantry' ? { c: L.banner } : undefined), cells = {}, big = t === 'butte' ? 400 : S;
    for (const p of list) (cells[floor(p[0] / big) + ',' + floor(p[2] / big)] ||= []).push(p);
    for (const ps of Object.values(cells)) { const m = new THREE.InstancedMesh(g, pm, ps.length); ps.forEach((p, i) => m.setMatrixAt(i, dummy.compose(new THREE.Vector3(p[0], p[1], p[2]), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p[3]), new THREE.Vector3(p[4], p[5], p[4])))); m.castShadow = !['agave', 'tulips', 'scrub', 'butte'].includes(t); m.receiveShadow = t !== 'fan'; m.computeBoundingSphere(); m.userData.small = ['fan', 'agave', 'tulips', 'scrub', 'toro', 'parasol', 'bale', 'cow'].includes(t); if (t === 'fan') { m.userData.base = ps; people.push(m); } group.add(m); }
  }
  const movers = moving.map(([t, v, x, y, z, ry, how, s]) => { const m = new THREE.Mesh(geo(t, v), pm); m.position.set(x, y, z); m.rotation.set(0, ry, 0, 'YXZ'); m.scale.setScalar(s); m.castShadow = how === 'spin'; m.userData = { how, y, k: R() * 6, x }; group.add(m); return m; });

  // ---- pads and ramps on the road
  const padU = { uTime: sky.uTime }; { const pmat = bad(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, uniforms: padU, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform float uTime; void main(){ vec2 p = u*vec2(4.4, 6.); float a = fract((p.y - abs(p.x-2.2)*.8)/2. - uTime*1.6); float w = fwidth(a); float on = smoothstep(.5-w,.5+w,a); vec3 c = mix(vec3(1.,.32,.12), vec3(1.,.83,.3), on); float e = min(min(p.x,4.4-p.x),min(p.y,6.-p.y)); gl_FragColor = vec4(e < .16 ? vec3(1.,.95,.84) : c, .96); #include <colorspace_fragment>\n }'.replace('.96); #', '.96);\n#') }));
    for (const p of T.pads) { const g = new THREE.BufferGeometry(), po = [], uv = [], ix = []; for (let q = 0; q <= 3; q++) for (const s of [-1, 1]) { const i = (p.i + q) % N, l = p.l + s * 2.2; po.push(X[i] - tz[i] * l, Y[i] + .06, Z[i] + tx[i] * l); uv.push((s + 1) / 2, q / 3); } for (let q = 0; q < 3; q++) { const o = q * 2; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } g.setAttribute('position', new THREE.Float32BufferAttribute(po, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); group.add(new THREE.Mesh(bad(g), pmat)); }
    const k = new Kit(); for (const j of T.jumps) for (let q = -8; q < 0; q++) { const a = (j + q + N) % N, b = (a + 1) % N; for (let e = 0; e < 8; e++) { const l0 = -HALF + e * HALF / 4, l1 = l0 + HALF / 4, A = (i, l) => [X[i] - tz[i] * l, Y[i] + .05, Z[i] + tx[i] * l]; if ((e + q + 80) % 2) k.quad(A(a, l0), A(a, l1), A(b, l1), A(b, l0), q > -3 ? '#fff6e6' : L.kerb[0]); } } if (T.jumps.length) { const m = new THREE.Mesh(bad(k.build()), bad(propMat({ polygonOffset: true, polygonOffsetFactor: -3 }))); m.receiveShadow = true; group.add(m); } }

  // ---- sky, with layered hills on the horizon
  const skyM = bad(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...sky, c0: { value: c(L.sky[0]) }, c1: { value: c(L.sky[1]) }, c2: { value: c(L.sky[2]) }, c3: { value: c(L.sky[3]) }, cD: { value: c(L.disc) }, cC: { value: c(L.cloud) }, cL: { value: c(L.cloudLo) }, h0: { value: c(L.far0) }, h1: { value: c(L.far1) }, uR: { value: L.discR }, uStars: { value: L.stars || 0 }, uAur: { value: L.aurora || 0 }, uKind: { value: pi } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; uniform vec3 c0,c1,c2,c3,cD,cC,cL,h0,h1; uniform float uR,uStars,uAur,uKind; ${GLSL.fogPars} ${GLSL.hash}
    float hill1(float a, float s, float k){ float n = vn(vec2(a*s+k, k))*.62 + vn(vec2(a*s*2.7+k*3., k))*.28 + vn(vec2(a*s*7.+k, 2.))*.1; if (uKind > 1.5 && uKind < 2.5) n = floor(n*4.+.5)/4.*.8 + n*.16; if (uKind > .5 && uKind < 1.5) n *= .22; if (uKind > 4.5) n = .2 + .5*h21(vec2(floor(a*s*9.), k)); return n; }
    float seam(float a){ return smoothstep(2.5, 3.1416, a); } // the sky is a ring: ease each end into the other
    float hills(float a, float s, float k){ float w = seam(a); return w > 0. ? mix(hill1(a,s,k), hill1(a-6.28318,s,k), w) : hill1(a,s,k); }
    void main(){ vec3 v = normalize(d), s = normalize(uSun); float y = v.y; vec3 c = y > .34 ? mix(c1, c0, smoothstep(.34, .95, y)) : y > .1 ? mix(c2, c1, smoothstep(.1,.34,y)) : mix(c3, c2, smoothstep(-.02,.1,y));
      float a = atan(v.z, v.x), sd = acos(clamp(dot(v, s), -1., 1.));
      c = mix(c, hazeAt(v), .55*smoothstep(.16, -.02, y));
      if (uStars > 0.) { vec2 g = vec2(a*38./3.14159*3.14159, y*46.); vec2 id = floor(g); float k = h21(id); vec2 o = fract(g)-.5 - (vec2(h21(id+1.),h21(id+2.))-.5)*.7; c += vec3(1.,.95,.85)*uStars*smoothstep(.09,.0,length(o))*step(.72,k)*smoothstep(.1,.4,y)*(.6+.4*sin(uTime*2.+k*40.)); }
      if (uAur > 0.) for (int i = 0; i < 2; i++) { float f = float(i); float w = .42 + f*.16 + .09*sin(a*3.+uTime*.12+f*2.) + .04*sin(a*8.-uTime*.2); float q = y - w; float b = smoothstep(-.012,.0,q)*exp(-max(q,0.)*(8.-f*2.)); c = mix(c, i==0 ? vec3(.2,.95,.62) : vec3(.35,.5,.95), b*.5*(.55+.45*vn(vec2(a*22.,uTime*.3+f)))); }
      c = mix(c, mix(c, cD, .34), aa((uR*2.1-sd)*60.)*.55); c = mix(c, mix(c, cD, .5), aa((uR*1.5-sd)*60.)*.6); c = mix(c, cD, aa((uR-sd)*200.));
      for (int i = 0; i < 3; i++) { float f = float(i); vec2 p = vec2(a*(2.2+f*.7) + uTime*.004*(1.+f) + f*9., (y-(.13+f*.13))*(15.-f*2.)); float n = vn(p*vec2(1.6,1.))*.6 + vn(p*vec2(4.2,1.6)+7.)*.4; float m = n - .5 - abs(p.y)*.32 - .5*smoothstep(2.7,3.1,abs(a)); c = mix(c, mix(cL, cC, aa(vn(p*vec2(4.2,1.6)+7.)*.5 + p.y*.6 - .1)), aa(m*6.)*.9); }
      float k1 = .035 + .13*hills(a, 2.4, 3.), k2 = .012 + .085*hills(a, 3.6, 8.); vec3 hz = hazeAt(v);
      c = mix(c, mix(h1, hz, .45), aa((k1-y)*300.)); c = mix(c, mix(h0, hz, .5+.4*smoothstep(.05,0.,y)), aa((k2-y)*300.));
      if (uKind > 4.5) { vec2 g = vec2(a*190., y*230.); float w = step(.62, h21(floor(g)))*step(.25,fract(g.x))*step(.3,fract(g.y))*step(y,k2-.004)*step(0.,y); c = mix(c, vec3(1.,.68,.3), w*.75); }
      c = mix(c, hz, smoothstep(.012, -.03, y)); gl_FragColor = vec4(c, 1.);\n#include <colorspace_fragment>\n }` }));
  const dome = new THREE.Mesh(bad(new THREE.SphereGeometry(10, 32, 24)), skyM); dome.frustumCulled = false; dome.renderOrder = 10; // last, so that only the sky that shows is worked out
  group.add(dome);

  // ---- light
  const lin = (s, k) => new THREE.Color(s).multiplyScalar(k), sun = new THREE.DirectionalLight(lin(L.light, L.li), PI), hemi = new THREE.HemisphereLight(lin(L.amb, L.am), lin(L.gnd, L.am), PI); group.add(sun, sun.target, hemi);
  const q = opt.low ? 1024 : 2048; sun.castShadow = opt.shadows !== false; sun.shadow.mapSize.set(q, q); sun.shadow.bias = -.0006; sun.shadow.normalBias = .06; sun.shadow.radius = 1; const B = opt.low ? 52 : 68, sc = sun.shadow.camera; sc.left = sc.bottom = -B; sc.right = sc.top = B; sc.near = 10; sc.far = 420; sc.updateProjectionMatrix();
  const low = max(sunDir.y, .5), sd = new THREE.Vector3(sunDir.x, low, sunDir.z).normalize(), right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), sd).normalize(), up = new THREE.Vector3().crossVectors(sd, right);

  const v3 = new THREE.Vector3(), qt = new THREE.Quaternion(), ax = new THREE.Vector3(0, 1, 0), sv = new THREE.Vector3(); let frame = 0;
  return {
    group, look: L, heightAt, sunDir, T,
    update(t, dt, focus, cam) {
      sky.uTime.value = t; frame++;
      const tx = 2 * B / q, a = round(focus.dot(right) / tx) * tx, b = round(focus.dot(up) / tx) * tx, e = focus.dot(sd); sun.target.position.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(sd, e); sun.position.copy(sun.target.position).addScaledVector(sd, 200);
      for (const m of movers) { const u = m.userData, w = t + u.k; if (u.how === 'spin') m.rotation.z = w * .5; else if (u.how === 'roll') m.rotation.z = w * .06; else if (u.how === 'bob') { m.position.y = u.y + sin(w * 1.1) * .22; m.rotation.z = sin(w * .8) * .05; } else { m.position.y = u.y + sin(w * .3) * 3; m.position.x = u.x + sin(w * .05) * 40; } }
      if (frame % 2 === 0) for (const m of people) { m.visible = cam.position.distanceTo(m.boundingSphere.center) < 190; if (!m.visible || cam.position.distanceTo(m.boundingSphere.center) > 130) continue; m.userData.base.forEach((p, i) => { const j = max(0, sin(t * 7 + p[0] * 1.7 + p[2])) * .28; dummy.compose(v3.set(p[0], p[1] + j, p[2]), qt.setFromAxisAngle(ax, p[3]), sv.set(p[4], p[5], p[4])); m.setMatrixAt(i, dummy); }); m.instanceMatrix.needsUpdate = true; }
    },
    dispose() { for (const g of trash) g.dispose(); group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); }); sun.shadow.map?.dispose(); },
  };
}
