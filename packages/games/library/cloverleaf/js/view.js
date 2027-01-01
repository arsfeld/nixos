// Draws a city: ground, hills, trees, roads, buildings, cars and pins. It reads the Sim and never
// changes it. The camera looks almost straight down; a tile is one unit, x to the right, z to the
// bottom of the screen, y up.
import * as T from './three.module.min.js';
import { HUES } from './cities.js';
import { CAPS, STEP, wayHeight } from './sim.js';
import { Solid, houseModel, shopModel, shopTop, carModel, treeModel, disc, round, lin, mix } from './shapes.js';

const TILT = .5, ROAD = .56, PAD = 22, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), hyp = Math.hypot;
const ease = (t) => 1 - (1 - t) ** 3, back = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), S = new T.Vector3(), E = new T.Euler(), K = new T.Color();
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = smooth(0, 1, x - i), g = smooth(0, 1, y - j); return (hash(i, j) * (1 - f) + hash(i + 1, j) * f) * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g; };

export class View {
  constructor(canvas) {
    this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    Pace.three(T); this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFSoftShadowMap; this.r.shadowMap.autoUpdate = false; this.r.toneMapping = T.NoToneMapping;
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 160); this.time = 0; this.zoom = 1; this.pan = { x: 0, z: 0 }; this.inset = { t: 0, b: 0, l: 0, r: 0 };
    this.fit = { x: 14, z: 8, s: 40 }; this.gridOn = 0; this.grid = 0; this.symbols = false; this.pop = new Map(); this.sparks = []; this.shake = 0; this.calm = false; this.shades = 3;
    this.uni = { uTime: { value: 0 }, uGrid: { value: 0 }, uBox: { value: new T.Vector4() }, uField: { value: null }, uSpan: { value: new T.Vector4() }, uBoard: { value: new T.Vector2() }, uBorn: { value: 0 }, uNight: { value: 0 }, uPx: { value: 40 } };
    for (const k of ['land', 'shade', 'water', 'deep', 'bank', 'foam']) this.uni['c_' + k] = { value: new T.Color() };
    this.cars = carModel(); this.dpr = Pace.dpr(2.5);
    this.glow = this.lit({ vertexColors: true }, `#include <common>\nattribute float glow; varying float vGlow;`, null, '#include <begin_vertex>\nvGlow = glow;', '#include <common>\nvarying float vGlow; uniform float uNight;', ['#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, diffuseColor.rgb, vGlow * uNight);\n#include <opaque_fragment>']);
    this.roadMat = this.lit({ vertexColors: true, side: T.DoubleSide }, '#include <common>\nattribute vec2 side; attribute float born; uniform float uBorn;', null,
      '#include <begin_vertex>\nfloat q = clamp((uBorn - born) / .28, 0., 1.); float e = 1. + 2.2 * pow(q - 1., 3.) + 1.2 * pow(q - 1., 2.); transformed.xz += side * max(e, 0.);', null, ['#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;']);
    // Its shadow has to be widened the same way.
    this.roadShade = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }); this.roadShade.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.uni); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 side;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xz += side;'); };
  }
  lit(opt, vHead, _, vBody, fHead, fSwap) {
    const m = new T.MeshLambertMaterial(opt); m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uni); s.vertexShader = s.vertexShader.replace('#include <common>', vHead).replace('#include <begin_vertex>', vBody);
      if (fHead) s.fragmentShader = s.fragmentShader.replace('#include <common>', fHead); if (fSwap) s.fragmentShader = s.fragmentShader.replace(fSwap[0], fSwap[1]);
    }; m.customProgramCacheKey = () => vHead + vBody + (fHead || '') + (fSwap || ''); return m;
  }

  // ---------------------------------------------------------------- a new city

  open(sim, night) {
    this.close(); this.sim = sim; this.night = night; const L = this.look = night ? sim.city.night : sim.city.day; this.version = -1; this.uni.uNight.value = +night;
    this.scene = new T.Scene(); this.scene.background = new T.Color(L.land);
    const dim = night ? [.5, .56, .78] : [.6, .635, .74], sunAt = this.sunAt = new T.Vector3(-.62, 1, -.34).normalize(), up = sunAt.y;
    this.scene.add(new T.AmbientLight(new T.Color().setRGB(...dim, T.LinearSRGBColorSpace), Math.PI));
    this.sun = new T.DirectionalLight(new T.Color().setRGB(...dim.map((v) => (1 - v) / up), T.LinearSRGBColorSpace), Math.PI);
    this.sun.castShadow = true; const c = this.sun.shadow; c.mapSize.setScalar(Pace.map(2048)); c.radius = 3; c.bias = -.0006; c.normalBias = .012; this.scene.add(this.sun, this.sun.target);
    for (const k of ['land', 'shade', 'water', 'deep', 'bank', 'foam']) this.uni['c_' + k].value.set(L[k]);
    this.uni.uBoard.value.set(sim.cols, sim.rows);
    this.field(); this.ground(); this.hills(); this.trees();
    this.roads = new T.Mesh(new T.BufferGeometry(), this.roadMat); this.roads.receiveShadow = this.roads.castShadow = true; this.roads.customDepthMaterial = this.roadShade; this.roads.frustumCulled = false; this.scene.add(this.roads);
    this.dash = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: night ? '#a9b4d0' : '#ffffff', transparent: true, opacity: .55, depthTest: false })); this.dash.renderOrder = 4; this.dash.frustumCulled = false; this.scene.add(this.dash);
    this.seen = new WeakMap(); this.meshes = new Map(); this.geos = new Map(); this.shine = new WeakMap();
    const many = (geo, mat, n, order = 0) => { const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; m.renderOrder = order; m.setColorAt(0, K.set('#fff')); this.scene.add(m); return m; };
    const flat = (o) => new T.MeshBasicMaterial({ transparent: true, ...o });
    this.body = many(this.cars.body, new T.MeshLambertMaterial(), 400); this.glass = many(this.cars.glass, new T.MeshLambertMaterial({ vertexColors: true }), 400); this.body.receiveShadow = this.glass.receiveShadow = true;
    this.under = many(this.flatShape(round(.31, .17, .07, 3)), flat({ color: night ? '#0a1020' : '#4b4a63', opacity: .3, depthWrite: false }), 400, 1);
    this.ghosts = many(this.flatShape(round(.26, .14, .06, 3)), flat({ depthTest: false, opacity: .75 }), 120, 5);
    const beam = new T.PlaneGeometry(.62, .34, 1, 1); beam.rotateX(-Math.PI / 2); beam.translate(.44, .03, 0);
    this.beams = many(beam, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; void main(){ float d = abs(u.y - .5) * 2.; float a = smoothstep(.25 + u.x * .75, 0., d) * pow(1. - u.x, 1.6) * .5; gl_FragColor = vec4(vec3(1., .86, .58) * a, a); }' }), 400, 2);
    // Pins: a drop with a white eye, standing on the roof and facing the player.
    const pin = this.dropShape(), over = { depthTest: false, depthWrite: false };
    this.pinRim = many(pin.rim, flat({ color: night ? '#1a2036' : '#ffffff', ...over }), 400, 8); this.pinBody = many(pin.body, flat(over), 400, 9); this.pinEye = many(pin.eye, flat({ color: '#ffffff', ...over }), 400, 10);
    // For players who cannot tell the colours apart: a shape for each, in the pin's eye and on the roofs.
    const G = (n, r, a = 0) => new T.CircleGeometry(r, n, a), plus = new T.ShapeGeometry(new T.Shape([[-1, 3], [1, 3], [1, 1], [3, 1], [3, -1], [1, -1], [1, -3], [-1, -3], [-1, -1], [-3, -1], [-3, 1], [-1, 1]].map(([x, y]) => new T.Vector2(x * .02, y * .02)))), star = new T.ShapeGeometry(new T.Shape(Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5 + Math.PI / 2, r = i % 2 ? .03 : .074; return new T.Vector2(Math.cos(a) * r, Math.sin(a) * r); })));
    this.glyphs = [G(20, .052), G(3, .072, Math.PI / 2), G(4, .066, Math.PI / 4), G(4, .072), plus, star].map((g) => many(g, flat({ color: '#ffffff', ...over }), 200, 11));
    this.lamps = many(this.flatShape(round(.075, .2, .036, 3)), flat({ depthWrite: false }), 120, 3);
    this.spark = many(this.flatShape(disc(1, 24)), flat({ depthWrite: false, opacity: .8 }), 200, 6);
    this.rings = many(new T.RingGeometry(.82, 1, 48).rotateX(-Math.PI / 2), flat({ depthWrite: false, depthTest: false, opacity: .9 }), 60, 6);
    this.dials = many(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ transparent: true, ...over, vertexShader: 'varying vec2 u; varying vec3 k; void main(){ u = position.xy; k = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 u; varying vec3 k; void main(){ float r = length(u), w = fwidth(r); float ring = smoothstep(.72 - w, .72, r) * smoothstep(1., 1. - w, r); float a = atan(u.x, u.y) / 6.28318; a = a < 0. ? a + 1. : a; float on = step(a, k.x); vec3 c = mix(vec3(1.), vec3(.9, .2, .16), on); gl_FragColor = vec4(c, ring * mix(.75, 1., on) * k.y); }' }), 40, 7);
    this.marks = new T.Group(); this.scene.add(this.marks); this.fresh = 1; this.sync(); for (const m of this.meshes.values()) m.born = -9; this.aim(1);
  }
  close() { if (!this.scene) return; this.scene.traverse((o) => { if (o.geometry && o.geometry !== this.cars.body && o.geometry !== this.cars.glass) o.geometry.dispose(); if (o.material && o.material !== this.glow && o.material !== this.roadMat) o.material.dispose(); if (o.isInstancedMesh) o.dispose(); }); this.sun?.shadow.map?.dispose(); this.uni.uField.value?.dispose(); this.scene = null; }

  flatShape(pts) { const s = new Solid(); s.slab(pts, 0, 0, '#fff'); return s.done(); }
  dropShape() {
    const drop = (r) => { const s = new T.Shape(), k = r / .1, a = .62; s.moveTo(0, -(k - 1) * .03); s.quadraticCurveTo(-.03, .07, -Math.cos(a) * r * 1.0, .2 - Math.sin(a) * r); s.absarc(0, .2, r, Math.PI + a, -a, true); s.quadraticCurveTo(.03, .07, 0, -(k - 1) * .03); return new T.ShapeGeometry(s, 10); };
    const eye = new T.CircleGeometry(.043, 14); eye.translate(0, .2, 0); return { rim: drop(.128), body: drop(.1), eye };
  }

  // Distances to water and hills, as a picture the ground shader reads.
  field() {
    const s = this.sim, k = 6, w = (s.cols + 2 * PAD) * k, h = (s.rows + 2 * PAD) * k, d = new Uint16Array(w * h * 4), f = T.DataUtils.toHalfFloat;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = (i + .5) / k - PAD, z = (j + .5) / k - PAD, o = (j * w + i) * 4; d[o] = f(clamp(s.water(x, z), -4, 4)); d[o + 1] = f(clamp(s.hill(x, z), -4, 4)); d[o + 2] = f(noise(x * .16 + 9, z * .16) * .7 + noise(x * .4, z * .4 + 5) * .3); }
    const t = new T.DataTexture(d, w, h, T.RGBAFormat, T.HalfFloatType); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; this.uni.uField.value = t; this.uni.uSpan.value.set(-PAD, -PAD, s.cols + 2 * PAD, s.rows + 2 * PAD);
  }
  ground() {
    const s = this.sim, g = new T.PlaneGeometry(s.cols + 2 * PAD, s.rows + 2 * PAD).rotateX(-Math.PI / 2).translate(s.cols / 2, 0, s.rows / 2);
    const m = this.lit({}, '#include <common>\nvarying vec2 vP;', null, '#include <begin_vertex>\nvP = position.xz;', `#include <common>
      varying vec2 vP; uniform sampler2D uField; uniform vec4 uSpan, uBox; uniform vec2 uBoard; uniform float uTime, uGrid, uPx, uNight; uniform vec3 c_land, c_shade, c_water, c_deep, c_bank, c_foam;
      vec3 fieldAt(vec2 p){ return texture2D(uField, (p - uSpan.xy) / uSpan.zw).rgb; }`, ['#include <color_fragment>', `
      { float px = 1. / uPx; vec3 f = fieldAt(vP); float w = f.r;
        vec3 land = mix(c_land, c_shade, smoothstep(.46, .46 + .05, f.b) * .42 + smoothstep(.62, .62 + .04, f.b) * .4);
        // Water sits lower than the land: a bank shows under each northern shore, and a shadow beside it.
        float north = fieldAt(vP - vec2(0., .13)).r, lee = fieldAt(vP - vec2(.2, .24)).r;
        float swell = sin(uTime * .8 + vP.x * 1.7 + sin(vP.y * 1.3 + uTime * .35) * 1.2) * .035;
        vec3 sea = mix(c_water, c_deep, smoothstep(-.5, -.5 - px * 2., w + swell) * .55 + smoothstep(-1.25, -1.25 - px * 2., w - swell) * .45);
        sea = mix(sea, c_foam, (1. - smoothstep(.02, .02 + px, abs(w + .17 + swell * 1.3))) * .55);
        sea *= 1. - .15 * smoothstep(-px, px, lee);
        sea = mix(sea, c_bank, smoothstep(-px, px, north));
        vec3 c = mix(sea, land, smoothstep(-px, px, w));
        c = mix(c, mix(c_shade, c_bank, .5), (1. - smoothstep(0., px * 1.5, abs(w - .035) - .018)) * .5);
        // The tiles show while a road is being drawn.
        vec2 q = abs(fract(vP) - .5); float line = smoothstep(.5 - px * 1.2, .5 - px * .2, max(q.x, q.y)); vec2 on = step(vec2(0.), vP) * step(vP, uBoard);
        vec3 ink = uNight > .5 ? vec3(1.) : vec3(.16, .2, .26); c = mix(c, ink, line * uGrid * .13 * on.x * on.y);
        c = mix(c, uNight > .5 ? vec3(1.) : vec3(1.), (1. - smoothstep(.07, .07 + px, length(fract(vP) - .5))) * uGrid * .5 * on.x * on.y * step(0., w));
        vec2 b = abs(vP - uBox.xy) - uBox.zw + .7; float out_ = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - .7;
        c = mix(c, c * (uNight > .5 ? vec3(.8, .82, .88) : vec3(.93, .935, .955)), smoothstep(0., .05 + px, out_));
        diffuseColor.rgb = c; }`]);
    const o = new T.Mesh(g, m); o.receiveShadow = true; o.position.y = -.004; this.scene.add(o);
  }

  // Hills are cut like paper: one sheet on another, each following the ground's own outline.
  hills() {
    const s = this.sim, k = 4, w = (s.cols + 2 * PAD) * k, h = (s.rows + 2 * PAD) * k, f = new Float32Array((w + 1) * (h + 1)); let any = false;
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) { const e = i === 0 || j === 0 || i === w || j === h, v = e ? 5 : s.hill(i / k - PAD, j / k - PAD); f[j * (w + 1) + i] = v; if (v < 0) any = true; }
    this.peak = 0; if (!any) return; const L = this.look, up = this.night ? '#7a86b0' : '#ffffff';
    [[0, 0, .28], [-.5, .28, .16], [-1, .44, .14], [-1.55, .58, .12]].forEach(([at, y, t], n) => {
      const loops = this.contour(f, w, h, at).map((l) => l.map(([x, z]) => new T.Vector2(x / k - PAD, z / k - PAD))).filter((l) => l.length > 6); if (!loops.length) return;
      const big = loops.reduce((q, l) => (Math.abs(T.ShapeUtils.area(l)) > Math.abs(q) ? T.ShapeUtils.area(l) : q), 0), area = (l) => T.ShapeUtils.area(l) * Math.sign(big), outs = loops.filter((l) => area(l) > 0), ins = loops.filter((l) => area(l) <= 0);
      const shapes = outs.map((l) => { const q = new T.Shape(l); for (const i of ins) if (inside(i[0], l)) q.holes.push(new T.Path(i)); return q; }); if (!shapes.length) return;
      const g = new T.ExtrudeGeometry(shapes, { depth: t - .03, bevelEnabled: true, bevelThickness: .03, bevelSize: .035, bevelOffset: -.035, bevelSegments: 2, curveSegments: 1 }); g.rotateX(Math.PI / 2); g.translate(0, y + t, 0);
      const o = new T.Mesh(g, new T.MeshLambertMaterial({ color: mix(L.hill, up, n * (this.night ? .09 : .17)) })); o.castShadow = o.receiveShadow = true; this.scene.add(o); this.peak = y + t;
    });
  }
  // Marching squares, joined into closed loops with the inside always on the same hand.
  contour(f, w, h, at) {
    const W = w + 1, seg = new Map(), pt = (a, b) => { const A = f[a] - at, B = f[b] - at, t = A / (A - B); return [(a % W) + ((b % W) - (a % W)) * t, Math.floor(a / W) + (Math.floor(b / W) - Math.floor(a / W)) * t]; }, id = (a, b) => (a < b ? a * 4 + (b - a === 1 ? 0 : 1) : b * 4 + (a - b === 1 ? 0 : 1)), P = new Map();
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = j * W + i, c = [a, a + 1, a + W + 1, a + W], ins = c.map((q) => f[q] < at), n = ins.filter(Boolean).length; if (!n || n === 4) continue;
      const cross = []; for (let e = 0; e < 4; e++) if (ins[e] !== ins[(e + 1) & 3]) cross.push(e);
      const edge = (e) => { const p = c[e], q = c[(e + 1) & 3], k = id(p, q); if (!P.has(k)) P.set(k, pt(p, q)); return k; };
      // Going from the crossing that leaves the inside to the one that comes back keeps it on one side.
      const outs = cross.filter((e) => ins[e]), backs = cross.filter((e) => !ins[e]);
      if (outs.length === 1) seg.set(edge(backs[0]), edge(outs[0])); else for (const o of outs) seg.set(edge(backs.find((b) => b === ((o + 3) & 3)) ?? backs[0]), edge(o));
    }
    const loops = []; while (seg.size) { const s = seg.keys().next().value, l = []; let k = s; while (seg.has(k)) { l.push(P.get(k)); const n = seg.get(k); seg.delete(k); k = n; } loops.push(l); } return loops;
  }

  trees() {
    const s = this.sim, L = this.look, list = []; const R = PAD - 6;
    for (let z = -R; z < s.rows + R; z++) for (let x = -R; x < s.cols + R; x++) {
      const inBoard = x >= 0 && z >= 0 && x < s.cols && z < s.rows, wood = noise(x * .23 + 40, z * .23 + 11); let n = wood > .66 ? 3 : wood > .6 ? 1 : hash(x, z) > .965 ? 1 : 0;
      for (let i = 0; i < n; i++) {
        if (hash(x + i * 7, z - i * 3) < .3) continue; const px = x + .16 + .68 * hash(x * 3 + i, z), pz = z + .16 + .68 * hash(x, z * 3 + i); if (s.water(px, pz) < .3) continue; const hl = s.hill(px, pz); let y = 0;
        if (hl < .28) { if (hl > -.18) continue; y = hl < -1.7 ? .7 : hl < -1.15 ? .58 : hl < -.65 ? .44 : hl < -.42 ? -1 : .28; if (y < 0 || hash(px, pz) < .35) continue; }
        list.push({ x: px, z: pz, y, k: hash(px * 9, pz * 5) < .5 ? 1 : 0, s: .62 + .5 * hash(pz * 4, px * 7), c: L.tree[Math.floor(hash(px, pz * 2) * 3)], t: inBoard ? s.tile(px, pz) : -1, v: 1 });
      }
    }
    this.wood = [0, 1].map((k) => { const l = list.filter((t) => t.k === k), m = new T.InstancedMesh(treeModel(k), new T.MeshLambertMaterial(), Math.max(1, l.length)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = l.length; l.forEach((t, i) => { M.compose(V.set(t.x, t.y, t.z), Q.setFromEuler(E.set(0, t.s * 40, 0)), S.setScalar(t.s)); m.setMatrixAt(i, M); m.setColorAt(i, K.set(t.c)); }); this.scene.add(m); return { m, l }; });
  }
  thin() { // trees make room for whatever is built
    const s = this.sim, near = (t) => { if (t.t < 0) return false; if (s.at.has(t.t) || s.ringOf.has(t.t)) return true; const m = s.mid(t.t); for (const l of s.arms[t.t]) return true; for (let d = 0; d < 8; d++) { const u = s.step(t.t, d); if (u < 0) continue; for (const l of s.arms[u]) if (l.kind !== 'way') { const v = s.other(l, u), a = s.pos(u), b = s.pos(v), dx = b.x - a.x, dz = b.z - a.z, q = clamp(((t.x - a.x) * dx + (t.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1); if (hyp(a.x + dx * q - t.x, a.z + dz * q - t.z) < .42) return true; } } return false; };
    this.felling = true; for (const w of this.wood) for (const t of w.l) t.want = near(t) ? 0 : 1;
  }

  // ---------------------------------------------------------------- roads

  lift(x, z) { return .13 * smooth(.3, -.12, this.sim.water(x, z)); }
  end(t, l, r) { // where a road leaves a tile, and which way it is heading
    const s = this.sim, C = s.pos(t), O = s.pos(s.other(l, t)); if (l.kind === 'ring') { const m = s.mid(l.ring.mid), a = Math.atan2(C.z - m.z, C.x - m.x); let b = Math.atan2(O.z - m.z, O.x - m.x) - a; b = Math.atan2(Math.sin(b), Math.cos(b)); const e = a + b * .42, q = Math.sign(b); return { x: m.x + Math.cos(e) * 1.06, z: m.z + Math.sin(e) * 1.06, ux: -Math.sin(e) * q, uz: Math.cos(e) * q }; }
    const d = hyp(O.x - C.x, O.z - C.z), ux = (O.x - C.x) / d, uz = (O.z - C.z) / d; return { x: C.x + ux * r, z: C.z + uz * r, ux, uz };
  }
  curve(A, B, n = 10) { const turn = Math.acos(clamp(-(A.ux * B.ux + A.uz * B.uz), -1, 1)), h = hyp(B.x - A.x, B.z - A.z), k = turn > 2.8 ? .3 : h * (.34 + .1 * turn), q = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; q.push([a * A.x + b * (A.x - A.ux * k) + c * (B.x - B.ux * k) + d * B.x, a * A.z + b * (A.z - A.uz * k) + c * (B.z - B.uz * k) + d * B.z]); } return q; }
  pave() {
    const s = this.sim, L = this.look, G = { p: [], d: [], c: [], b: [], i: [] }, D = [], col = {}; for (const k of ['road', 'edge', 'line']) col[k] = lin(L[k]);
    const N = this.night, stone = lin(N ? '#7d86a3' : '#fffdf6'), wayC = lin(N ? '#7f8bb0' : '#8b97a8'), wayE = lin(N ? '#a7b2d6' : '#f7f6f0'), wayS = lin(N ? '#4c5676' : '#6f7b8d'), pale = (c) => { const g = lin(L.land); return c.map((v, i) => v * .4 + g[i] * .6); };
    // A strip along a line of points; y may follow the ground. `off` moves it sideways, `rise` stands it up as a wall.
    const strip = (pts, w, y, c, born, { off = 0, wall = 0, lift = true, sides = 0 } = {}) => {
      let base = G.p.length / 3; const n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], d = hyp(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, nz = (b[0] - a[0]) / d, h = (pts[i][2] ?? (lift ? this.lift(pts[i][0], pts[i][1]) : 0)) + y;
        for (const k of [-1, 1]) { G.p.push(pts[i][0], wall ? h + (k > 0 ? wall : 0) : h, pts[i][1]); const o = wall ? off : off + k * w / 2; if (sides) G.p[G.p.length - 2] = this.lift(pts[i][0] + nx * o, pts[i][1] + nz * o) * sides + y; G.d.push(nx * o, nz * o); G.c.push(...c); G.b.push(born); }
        if (i) G.i.push(base + 2 * i - 2, base + 2 * i - 1, base + 2 * i, base + 2 * i - 1, base + 2 * i + 1, base + 2 * i);
      }
    };
    const blob = (x, z, r, y, c, born) => { const b = G.p.length / 3, h = this.lift(x, z) + y; const n = r > .6 ? 48 : 20; for (let i = 0; i <= n; i++) { const a = i / n * 6.2832; G.p.push(x, h, z); G.d.push(i === n ? 0 : Math.cos(a) * r, i === n ? 0 : Math.sin(a) * r); G.c.push(...c); G.b.push(born); if (i < n) G.i.push(b + n, b + (i + 1) % n, b + i); } };
    const road = (pts, born, die, wide = ROAD, line = true, rail = true) => {
      const r = die ? pale(col.road) : col.road, e = die ? pale(col.edge) : col.edge; const wavy = !rail && pts.some((p) => { const q = s.water(p[0], p[1]); return q < .7 && q > -.6; });
      // Where roads meet on a shore each follows the slope closely, or they would cut through one another.
      if (wavy) for (let k = -1.5; k < 2; k++) { strip(pts, (wide + .09) / 4, .003, e, born, { off: k * (wide + .09) / 4, sides: .75 }); strip(longer(pts), wide / 4 + .004, .016, r, born, { off: k * wide / 4, sides: 1 }); }
      else { strip(pts, wide + .09, .006, e, born); strip(longer(pts), wide, .012, r, born); } if (line && !die) strip(pts, .024, .017, col.line, born);
      // Over water the road is a bridge: a deck with a wall on each side.
      const wet = pts.filter((p) => s.water(p[0], p[1]) < .12); if (rail && wet.length > 1) for (const k of [-1, 1]) { strip(wet, 0, -.12, stone, born, { off: k * (wide / 2 + .035), wall: .2 }); strip(wet, .05, .08, stone, born, { off: k * (wide / 2 + .035) }); }
    };
    const born = (l) => { let b = this.seen.get(l); if (b === undefined) { b = this.fresh ? -9 : this.time; this.seen.set(l, b); } return b; };
    const split = (A, B, n) => Array.from({ length: n + 1 }, (_, i) => [A.x + (B.x - A.x) * i / n, A.z + (B.z - A.z) * i / n]);
    const RR = .5; this.portals = [];
    for (const l of s.links.values()) {
      if (l.kind === 'ring') continue; const b = born(l);
      if (l.kind === 'way') { this.span(l, b, strip, { wayC, wayE, wayS }); continue; }
      const ha = s.at.get(l.a), hb = s.at.get(l.b), ra = ha ? 0 : RR, rb = hb ? 0 : RR, A = this.end(l.a, l, ra), B = this.end(l.b, l, rb); if (ha || hb || hyp(A.x - B.x, A.z - B.z) > .02) road(split(A, B, 4), b, l.dying, ROAD, !(ha || hb));
      const a = s.pos(l.a), c = s.pos(l.b);
      if (s.kind[l.a] === 2 || s.kind[l.b] === 2) {
        for (let i = 0; i < 4; i++) { const f = i / 4, g = f + .14; D.push([[a.x + (c.x - a.x) * f, a.z + (c.z - a.z) * f], [a.x + (c.x - a.x) * g, a.z + (c.z - a.z) * g]]); }
        // The mouth of a tunnel is where the road meets the foot of the hill.
        let prev = s.hill(a.x, a.z); for (let i = 1; i <= 16; i++) { const f = i / 16, x = a.x + (c.x - a.x) * f, z = a.z + (c.z - a.z) * f, v = s.hill(x, z); if (v < 0 !== prev < 0) { const q = Math.atan2(c.z - a.z, c.x - a.x); this.portals.push({ x, z, a: v < 0 ? q + Math.PI : q }); } prev = v; }
      }
    }
    for (let t = 0; t < s.n; t++) {
      const arms = s.arms[t]; if (!arms.length || s.at.has(t)) continue; const E = arms.map((l) => ({ ...this.end(t, l, RR), l }));
      if (arms.length === 1) { const e = E[0], C = s.pos(t), b = born(e.l), die = e.l.dying, big = e.l.kind === 'way'; road([[e.x, e.z], [(e.x + C.x) / 2, (e.z + C.z) / 2], [C.x, C.z]], b, die, ROAD, false); blob(C.x, C.z, ROAD / 2 + .045, .0055, die ? pale(col.edge) : col.edge, b); blob(C.x, C.z, ROAD / 2, .0115, die ? pale(col.road) : col.road, b); continue; }
      const n = E.length; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const d = E[i].l.dying || E[j].l.dying, live = E.filter((e) => !e.l.dying).length; if (E[i].l.kind === 'ring' && E[j].l.kind === 'ring') { road(this.curve(E[i], E[j]), Math.max(born(E[i].l), born(E[j].l)), d, ROAD, false, false); continue; } if (d && live > 1 && !(E[i].l.dying && E[j].l.dying)) { road(split(E[E[i].l.dying ? i : j], s.pos(t), 2), 0, true, ROAD, false); } else road(this.curve(E[i], E[j]), Math.max(born(E[i].l), born(E[j].l)), d, ROAD, n === 2, n === 2); }
    }
    for (const r of s.rings) { const b = this.seen.get(r) ?? (this.seen.set(r, this.fresh ? -9 : this.time), this.seen.get(r)), pts = [], m = s.mid(r.mid); for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.2832; pts.push([m.x + Math.cos(a) * 1.06, m.z + Math.sin(a) * 1.06, 0]); } road(pts, b, r.dying, ROAD, false); blob(m.x, m.z, .845, .02, r.dying ? pale(col.edge) : stone, b); blob(m.x, m.z, .78, .025, lin(L.shade), b); }
    const g = this.roads.geometry; g.dispose(); const f = (a, n) => new T.Float32BufferAttribute(a, n); g.setAttribute('position', f(G.p, 3)); g.setAttribute('side', f(G.d, 2)); g.setAttribute('color', f(G.c, 3)); g.setAttribute('born', f(G.b, 1)); g.setAttribute('normal', f(new Float32Array(G.p.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(G.p.length / 3 > 65000 ? new T.Uint32BufferAttribute(G.i, 1) : G.i);
    const p = [], ix = []; for (const [a, b] of D) { const d = hyp(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / d * .035, nz = (b[0] - a[0]) / d * .035, k = p.length / 3; p.push(a[0] - nx, 0, a[1] - nz, a[0] + nx, 0, a[1] + nz, b[0] - nx, 0, b[1] - nz, b[0] + nx, 0, b[1] + nz); ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const h = this.dash.geometry; h.dispose(); h.setAttribute('position', f(p, 3)); h.setIndex(ix); this.dash.visible = ix.length > 0; h.computeBoundingSphere();
    // Things that stand beside the road: portals, pillars, the green in the middle of a roundabout.
    if (this.props) { this.scene.remove(this.props); this.props.geometry.dispose(); } const o = new Solid(), st = N ? '#7d86a3' : '#fffaf0', dk = N ? '#141a2b' : '#4d4a52';
    for (const q of this.portals) { o.at(q.x, 0, q.z, q.a); o.box(.2, .36, .13, st); o.at(q.x, 0, q.z, q.a); for (const k of [-1, 1]) { o.at(q.x - Math.sin(q.a) * .35 * k, 0, q.z + Math.cos(q.a) * .35 * k, q.a).box(.22, .34, .13, st); } o.at(q.x, 0, q.z, q.a).box(.24, .1, .84, st, .27); o.at(q.x + Math.cos(q.a) * -.06, 0, q.z + Math.sin(q.a) * -.06, q.a).box(.14, .26, .6, dk, .012); }
    for (const l of s.ways) { const a = s.pos(l.a), b = s.pos(l.b), d = hyp(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(d / 1.6)); for (let i = 0; i <= n; i++) { const q = d * (i + .5) / (n + 1), y = wayHeight(q, d); if (y < .5) continue; const x = a.x + (b.x - a.x) * q / d, z = a.z + (b.z - a.z) * q / d, t = s.tile(x, z); if (t >= 0 && s.at.has(t)) continue; o.at(x, 0, z, Math.atan2(b.z - a.z, b.x - a.x)).box(.13, y - .05, .3, N ? '#5a658a' : '#a3adba'); } }
    for (const r of s.rings) if (!r.dying) { const m = s.mid(r.mid); o.at(m.x, 0, m.z).ball(0, .14, 0, .2, L.tree[0], 1).ball(.3, .08, .18, .12, L.tree[1], 1).ball(-.26, .09, .22, .13, L.tree[2], 1).ball(.1, .08, -.32, .12, L.tree[1], 1); }
    this.props = new T.Mesh(o.done(), this.glow); this.props.castShadow = this.props.receiveShadow = true; this.scene.add(this.props);
    this.thin(); this.r.shadowMap.needsUpdate = true;
  }
  span(l, born, strip, c) {
    const s = this.sim, a = s.pos(l.a), b = s.pos(l.b), d = hyp(b.x - a.x, b.z - a.z), n = Math.ceil(d * 4), pts = []; for (let i = 0; i <= n; i++) { const q = .3 + (d - .6) * i / n; pts.push([a.x + (b.x - a.x) * q / d, a.z + (b.z - a.z) * q / d, wayHeight(q, d)]); }
    const w = .6; strip(pts, w, .035, c.wayC, born); strip(pts, .03, .04, c.wayE, born); for (const k of [-1, 1]) { strip(pts, 0, -.05, c.wayS, born, { off: k * w / 2, wall: .13 }); strip(pts, .055, .085, c.wayE, born, { off: k * w / 2 }); }
  }

  // ---------------------------------------------------------------- buildings

  sync() {
    const s = this.sim;
    if (s.version !== this.version) { this.version = s.version; this.pave(); }
    for (const b of s.houses) if (!this.meshes.has(b.id)) this.build(b, houseModel(b.look, HUES[b.color], this.night));
    for (const b of s.shops) { const o = this.meshes.get(b.id); if (!o || o.level !== b.level) { if (o) { this.scene.remove(o.g); o.g.children[0].geometry.dispose(); } this.build(b, null, !!o); } }
    this.fresh = 0;
  }
  build(b, geo, again) {
    const g = new T.Group(), L = this.look, N = this.night, pad = new Solid(); let x, z;
    if (b.big) {
      const [w, h] = b.wide ? [3, 2] : [2, 3], cx = b.x + w / 2, cz = b.z + h / 2, k = b.flip ? 1 : -1; x = b.wide ? cx + k * .5 : cx; z = b.wide ? cz : cz + k * .5; geo = shopModel(b.look, HUES[b.color], b.level, N);
      pad.slab(round(w - .12, h - .12, .22, 5), .018, .014, L.edge, mix(L.road, L.land, .35)); const ax = b.wide ? -k * 1.5 : 0, az = b.wide ? 0 : -k * 1.5; pad.slab(round(b.wide ? .86 : 1.8, b.wide ? 1.8 : .86, .18, 5).map(([p, q]) => [p + (b.wide ? cx - k : cx) - cx, q + (b.wide ? cz : cz - k) - cz]), .024, .014, L.edge, N ? '#4a5568' : mix(L.edge, '#8a8f94', .35));
      for (let i = 0; i < 5; i++) { const f = -.2 - .233 + 1.4 * i / 3, m = s_mid(this.sim, b.lot[0]), n = s_mid(this.sim, b.lot[1]); const px = m.x + (n.x - m.x) * f - cx - (b.wide ? -k * .27 : 0), pz = m.z + (n.z - m.z) * f - cz - (b.wide ? 0 : -k * .27); if (Math.abs(f - .5) > .95) continue; pad.at(px, 0, pz).box(b.wide ? .32 : .022, .003, b.wide ? .022 : .32, N ? '#8f9ab2' : '#ffffff', .039).at(); }
      const p = new T.Mesh(pad.done(), this.glow); p.receiveShadow = true; g.position.set(cx, 0, cz); const m = new T.Mesh(geo, this.glow); m.position.set(x - cx, 0, z - cz); m.castShadow = m.receiveShadow = true; g.add(m, p);
    } else {
      const m = this.sim.mid(b.t); x = m.x; z = m.z; pad.slab(round(.88, .88, .2, 5), .018, .012, mix(L.shade, L.bank, .5), mix(L.land, N ? '#8a97c0' : '#ffffff', N ? .12 : .42)); const p = new T.Mesh(pad.done(), this.glow); p.receiveShadow = true;
      const h = new T.Mesh(geo, this.glow); h.castShadow = h.receiveShadow = true; h.rotation.y = -b.face; g.position.set(x, 0, z); g.add(h, p);
    }
    this.scene.add(g); this.meshes.set(b.id, { g, b, born: this.time, level: b.level, again, face: b.face, roof: { x, z } }); this.r.shadowMap.needsUpdate = true; this.thin();
    if (!again && this.time > 0 && !this.fresh) { const q = b.big ? [g.position.x, g.position.z, 2.4] : [x, z, 1.3]; for (let i = 0; i < 2; i++) this.sparks.push({ kind: 'ring', x: q[0], z: q[1], r: q[2], t: -i * .16, life: .8, c: HUES[b.color].c }); }
  }
  puff(x, z, c = '#ffffff', n = 6, r = .4) { for (let i = 0; i < n; i++) { const a = i / n * 6.28 + Math.random(); this.sparks.push({ kind: 'dot', x, z, y: .1, vx: Math.cos(a) * r * 2.4, vz: Math.sin(a) * r * 2.4, r: .08 + Math.random() * .05, t: 0, life: .4 + Math.random() * .2, c }); } }
  ripple(x, z, c = '#ffffff', r = .7, life = .45) { this.sparks.push({ kind: 'ring', x, z, r, t: 0, life, c }); }

  // ---------------------------------------------------------------- the camera

  size(w, h) { this.w = w; this.h = h; this.r.setPixelRatio(this.dpr = Pace.dpr(2.5)); this.r.setSize(w, h, false); this.aim(1); }
  // Shows the city's present edges between the bars, unless the player has zoomed in by hand.
  goal() { const s = this.sim, R = s.region(), i = this.inset, w = this.w - i.l - i.r, h = this.h - i.t - i.b, k = Math.cos(TILT), fit = Math.min(w / (R.w + .3), h / ((R.h + .3) * k + .3)); return { fit, s: fit * this.zoom, x: R.x + R.w / 2 + this.pan.x, z: R.z + R.h / 2 + this.pan.z, ox: (i.l - i.r) / 2, oy: (i.t - i.b) / 2 }; }
  aim(f) {
    if (!this.sim || !this.w) return; const g = this.goal(), c = this.fit; for (const k of ['s', 'x', 'z']) c[k] += (g[k] - c[k]) * f; c.ox = g.ox; c.oy = g.oy;
    if (this.drift) { c.x = this.drift.x; c.z = this.drift.z; c.s = this.drift.s; }
    const w = this.w / 2 / c.s, h = this.h / 2 / c.s; Object.assign(this.cam, { left: -w - c.ox / c.s, right: w - c.ox / c.s, top: h + c.oy / c.s, bottom: -h + c.oy / c.s }); this.cam.updateProjectionMatrix();
    const sx = this.shake ? Math.sin(this.time * 70) * this.shake * .04 : 0; this.cam.position.set(c.x + sx, Math.cos(TILT) * 60, c.z + Math.sin(TILT) * 60); this.cam.lookAt(c.x + sx, 0, c.z); this.cam.updateMatrixWorld();
    this.uni.uPx.value = c.s * this.dpr;
    const R = this.sim.region(), B = this.box ||= { x: R.x + R.w / 2, z: R.z + R.h / 2, w: R.w / 2, h: R.h / 2 }; for (const [k, v] of [['w', R.w / 2], ['h', R.h / 2]]) B[k] += (v - B[k]) * f; B.x = R.x + R.w / 2; B.z = R.z + R.h / 2; this.uni.uBox.value.set(B.x, B.z, B.w, B.h);
    // The shadow map covers the screen and no more, moved in steps so that edges do not crawl.
    const n = [Math.ceil(Math.max(w, h / Math.cos(TILT)) + 2.5), Math.round(c.x), Math.round(c.z)]; if (!this.lit_ || n.some((v, i) => v !== this.lit_[i])) { this.lit_ = n; const q = this.sun.shadow.camera, e = n[0]; Object.assign(q, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 90 }); q.updateProjectionMatrix(); this.sun.position.copy(this.sunAt).multiplyScalar(40).add(V.set(n[1], 0, n[2])); this.sun.target.position.set(n[1], 0, n[2]); this.r.shadowMap.needsUpdate = true; }
  }
  ground2(px, py) { const c = this.fit; return { x: c.x + (px - this.w / 2 - c.ox) / c.s, z: c.z + (py - this.h / 2 - c.oy) / c.s / Math.cos(TILT) }; }
  screen(x, z, y = 0) { const c = this.fit; return { x: this.w / 2 + c.ox + (x - c.x) * c.s, y: this.h / 2 + c.oy + (z - c.z) * c.s * Math.cos(TILT) - y * c.s * Math.sin(TILT) }; }

  // ---------------------------------------------------------------- every frame

  frame(dt, alpha = 1, speed = 1) {
    if (!this.scene) return; this.time += dt; const s = this.sim, t = this.time; this.uni.uTime.value = this.calm ? 0 : t; this.uni.uBorn.value = t;
    this.grid += (this.gridOn - this.grid) * Math.min(1, dt * 9); this.uni.uGrid.value = this.grid; this.sync(); this.aim(1 - Math.exp(-dt * 3.2));
    let moving = false;
    for (const o of this.meshes.values()) {
      const a = t - o.born; if (a < .75) { const f = clamp(a / .5, 0, 1); o.g.scale.setScalar(o.again ? 1 : Math.max(.001, back(f))); if (o.again) o.g.children[0].scale.set(1, .6 + .4 * back(f), 1); moving = true; } else if (!o.set) { o.set = true; o.g.scale.setScalar(1); o.g.children[0].scale.set(1, 1, 1); moving = true; }
      if (!o.b.big) { if (o.b.door >= 0) { const p = s.mid(o.b.t), q = s.pos(o.b.door); o.b.face = Math.atan2(q.z - p.z, q.x - p.x); } let d = o.b.face - o.face; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) > .002) { o.face += d * Math.min(1, dt * 14); o.g.children[0].rotation.y = -o.face; moving = true; } }
      else { const m = o.g.children[0], w = o.b.full > 0 ? Math.sin(t * 34) * .018 * smooth(0, .2, o.b.full) : 0; m.rotation.y = w; }
    }
    if (this.felling) { this.felling = false; for (const w of this.wood) { let any = false; w.l.forEach((q, i) => { if (q.want === undefined || Math.abs(q.want - q.v) < .001) return; q.v += clamp(q.want - q.v, -dt * 5, dt * 5); any = true; M.compose(V.set(q.x, q.y, q.z), Q.setFromEuler(E.set(0, q.s * 40, 0)), S.setScalar(Math.max(.0001, q.s * q.v))); w.m.setMatrixAt(i, M); }); if (any) { w.m.instanceMatrix.needsUpdate = true; this.felling = moving = true; } } }
    if (moving) this.r.shadowMap.needsUpdate = true;
    this.traffic(dt, alpha, speed); this.pins(dt); this.signals(); this.fx(dt); this.r.render(this.scene, this.cam);
  }

  traffic(dt, alpha, speed) {
    const s = this.sim, A = {}, B = {}, N = this.night; let n = 0, g = 0, near = 1 - Math.exp(-dt * 26 * Math.max(1, speed)); const put = (m, i, x, y, z) => { M.compose(V.set(x, y, z), Q, S); m.setMatrixAt(i, M); };
    for (const c of s.cars) {
      let x, y = 0, z, a, tilt = 0, on = !!c.piece;
      if (on) { s.where(c.piece, c.s, B); if (c.px && alpha < 1) { s.where(c.px, c.ps, A); x = A.x + (B.x - A.x) * alpha; y = A.y + (B.y - A.y) * alpha; z = A.z + (B.z - A.z) * alpha; } else { x = B.x; y = B.y; z = B.z; } a = B.a; tilt = B.tilt; if (c.piece.type === 'pull' && !c.piece.out && c.state !== 'park' && c.piece.len - c.s < .06 && c.v < .1) a = c.va ?? a; if (c.state === 'park' && c.pin) a += Math.PI; }
      else { const p = s.spot(c.house, c), m = this.meshes.get(c.house.id); a = m ? m.face : p.a; const q = s.mid(c.house.t), k = c.slot ? 1 : -1; x = q.x + Math.cos(a) * .22 - Math.sin(a) * .115 * k; z = q.z + Math.sin(a) * .22 + Math.cos(a) * .115 * k; }
      if (c.vx === undefined || c.jump > s.t - .05 || hyp(x - c.vx, z - c.vz) > 2.2) { c.vx = x; c.vz = z; c.va = a; c.vy = y; }
      c.vx += (x - c.vx) * near; c.vz += (z - c.vz) * near; c.vy += (y - c.vy) * near; let d = a - c.va; d = Math.atan2(Math.sin(d), Math.cos(d)); c.va += d * (1 - Math.exp(-dt * 16 * Math.max(1, speed)));
      const m = this.meshes.get(c.house.id), k = m ? clamp((this.time - m.born - .25) / .3, 0, 1) : 1; if (k <= 0) continue;
      if (on && s.kind[s.tile(c.vx, c.vz)] === 2 && c.vy < .4 && s.hill(c.vx, c.vz) < -.05) { Q.setFromEuler(E.set(0, -c.va, 0)); S.setScalar(1); put(this.ghosts, g, c.vx, 0, c.vz); this.ghosts.setColorAt(g++, K.set(HUES[c.color].c)); continue; }
      const h = c.vy > .02 ? c.vy + .035 : this.lift(c.vx, c.vz) + (on ? .014 : .03) + (c.state === 'park' ? .02 : 0); Q.setFromEuler(E.set(0, -c.va, c.vy > .02 ? tilt : 0, 'YXZ')); S.setScalar(k);
      put(this.body, n, c.vx, h, c.vz); this.glass.setMatrixAt(n, M); this.body.setColorAt(n, K.set(HUES[c.color].c)); if (N && on) { S.setScalar(c.state === 'park' ? .001 : 1); put(this.beams, n, c.vx, h, c.vz); } else if (N) { S.setScalar(.0001); put(this.beams, n, 0, 0, 0); } S.setScalar(k); put(this.under, n, c.vx + .035, h + .006, c.vz + .03); n++;
    }
    for (const m of [this.body, this.glass, this.under]) { m.count = n; m.instanceMatrix.needsUpdate = true; } this.beams.count = N ? n : 0; this.beams.instanceMatrix.needsUpdate = true; this.body.instanceColor.needsUpdate = true; this.ghosts.count = g; this.ghosts.instanceMatrix.needsUpdate = true; this.ghosts.instanceColor.needsUpdate = true;
  }

  pins(dt) {
    const s = this.sim, sign = [0, 0, 0, 0, 0, 0]; let n = 0, d = 0; Q.setFromEuler(E.set(-TILT - .35, 0, 0)); const face = Q.clone(), big = clamp(40 / this.fit.s, 1.3, 1.75);
    for (const b of s.shops) {
      const o = this.meshes.get(b.id), a = o.pins ||= [], y = shopTop(b.level) * (o.set ? 1 : .8), lots = b.pins; while (a.length < lots) a.push({ s: 0, v: 0 }); const gone = a.length - lots; for (let i = 0; i < gone; i++) a[a.length - 1 - i].off = true;
      const per = lots > 8 ? 5 : lots > 4 ? 4 : Math.max(1, lots), rows = Math.ceil(Math.max(1, lots) / per);
      for (let i = 0; i < a.length; i++) {
        const p = a[i], want = p.off ? 0 : 1; p.v += ((want - p.s) * 260 - p.v * 18) * Math.min(dt, .03); p.s = Math.max(0, p.s + p.v * Math.min(dt, .03)); if (p.off && p.s < .05) { a.splice(i--, 1); continue; }
        const row = Math.floor(i / per), inRow = Math.min(per, Math.max(lots, 1) - row * per), tx = (i % per - (Math.max(1, inRow) - 1) / 2) * .27 * big, tz = (row - (rows - 1) / 2) * .34 * big + .2; if (p.x === undefined) { p.x = tx; p.z = tz; } p.x += (tx - p.x) * Math.min(1, dt * 12); p.z += (tz - p.z) * Math.min(1, dt * 12);
        const hop = b.full > 0 && !this.calm ? Math.abs(Math.sin(this.time * 6 + i)) * .07 : 0; M.compose(V.set(o.roof.x + p.x, y + hop, o.roof.z + p.z), face, S.setScalar(p.s * big)); for (const m of [this.pinRim, this.pinBody, this.pinEye]) m.setMatrixAt(n, M); if (this.symbols && sign[b.color] < 200) { M.multiply(eyeUp); this.glyphs[b.color].setMatrixAt(sign[b.color]++, M); } this.pinBody.setColorAt(n, K.set(i >= CAPS[b.level] ? '#e02d1f' : HUES[b.color].d)); n++;
      }
      if (b.full > 0) { const q = 1.24 + (this.calm ? 0 : Math.sin(this.time * 6) * .035); M.compose(V.set(o.roof.x, y, o.roof.z), Q.setFromEuler(E.set(-Math.PI / 2 + TILT, 0, 0)), S.setScalar(q)); this.dials.setMatrixAt(d, M); this.dials.setColorAt(d++, K.setRGB(b.full, smooth(0, .03, b.full), 0, T.LinearSRGBColorSpace)); }
    }
    if (this.symbols) for (const h of s.houses) { const p = s.mid(h.t); M.compose(V.set(p.x - Math.cos(h.face) * .17, .42, p.z - Math.sin(h.face) * .17), Q.setFromEuler(E.set(-1.1, 0, 0)), S.setScalar(2.1)); if (sign[h.color] < 200) this.glyphs[h.color].setMatrixAt(sign[h.color]++, M); }
    this.glyphs.forEach((g, i) => { g.count = sign[i]; if (sign[i]) g.instanceMatrix.needsUpdate = true; }); this.pinEye.visible = !this.symbols;
    for (const m of [this.pinRim, this.pinBody, this.pinEye]) { m.count = n; m.instanceMatrix.needsUpdate = true; } if (this.pinBody.instanceColor) this.pinBody.instanceColor.needsUpdate = true; this.dials.count = d; this.dials.instanceMatrix.needsUpdate = true; if (this.dials.instanceColor) this.dials.instanceColor.needsUpdate = true;
  }

  signals() { // a bar across each lane at the lights
    const s = this.sim; let n = 0; for (const L of s.lights.values()) for (const [i, g] of L.groups.entries()) for (const u of g) { const l = s.link(u, L.t); if (!l) continue; const C = s.pos(L.t), O = s.pos(u), d = hyp(O.x - C.x, O.z - C.z), ux = (O.x - C.x) / d, uz = (O.z - C.z) / d; M.compose(V.set(C.x + ux * .42 + uz * .14, this.lift(C.x, C.z) + .03, C.z + uz * .42 - ux * .14), Q.setFromEuler(E.set(0, -Math.atan2(uz, ux), 0)), S.setScalar(1)); this.lamps.setMatrixAt(n, M); this.lamps.setColorAt(n++, K.set(L.wait > 0 || i !== L.on ? '#ea4c3b' : '#2fb56b')); }
    this.lamps.count = n; this.lamps.instanceMatrix.needsUpdate = true; if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
  }
  fx(dt) {
    let r = 0, d = 0; for (const p of this.sparks) { p.t += dt; const f = p.t / p.life; if (f < 0 || f >= 1) continue; if (p.kind === 'ring' && r < 60) { M.compose(V.set(p.x, .05, p.z), Q.identity(), S.set(p.r * ease(f), 1, p.r * ease(f))); this.rings.setMatrixAt(r, M); K.set(p.c); this.rings.setColorAt(r++, K.lerp(this.uni.c_land.value, f)); } else if (d < 200) { p.x += p.vx * dt * (1 - f); p.z += p.vz * dt * (1 - f); M.compose(V.set(p.x, p.y, p.z), Q.identity(), S.set(p.r * (1 - f), 1, p.r * (1 - f))); this.spark.setMatrixAt(d, M); this.spark.setColorAt(d++, K.set(p.c)); } }
    this.sparks = this.sparks.filter((p) => p.t < p.life); this.rings.count = r; this.spark.count = d; for (const m of [this.rings, this.spark]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } this.shake = Math.max(0, this.shake - dt * 3);
  }

  // What a tool would do if let go here.
  hint(kind, o = {}) {
    if (!this.scene) return;
    for (const c of [...this.marks.children]) { this.marks.remove(c); c.geometry.dispose(); c.material.dispose(); } if (!kind) return; const s = this.sim, good = '#2fa866', bad = '#e5503f', mat = (c, a = .5) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: a, depthTest: false }), add = (g, m, x, z, y = .05) => { const q = new T.Mesh(g, m); q.position.set(x, y, z); q.renderOrder = 6; this.marks.add(q); return q; };
    const hoop = (a, b, c, x, z, al) => add(new T.RingGeometry(a, b, 40).rotateX(-Math.PI / 2), mat(c, al), x, z);
    if (kind === 'light') for (const t of o.tiles) { const p = s.pos(t); hoop(.36, .46, t === o.at ? good : '#ffffff', p.x, p.z, .95); }
    if (kind === 'ring') { const p = s.mid(o.at); hoop(.82, 1.3, o.ok ? good : bad, p.x, p.z, .65); }
    if (kind === 'way') { for (const t of [o.a, o.b]) if (t >= 0) { const p = s.mid(t); hoop(.2, .42, o.ok || o.b < 0 ? good : bad, p.x, p.z, .9); } if (o.b >= 0 && o.a !== o.b) { const a = s.mid(o.a), b = s.mid(o.b), d = hyp(b.x - a.x, b.z - a.z), g = new T.PlaneGeometry(d, .5).rotateX(-Math.PI / 2), q = add(g, mat(o.ok ? good : bad, .45), (a.x + b.x) / 2, (a.z + b.z) / 2); q.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); } }
    if (kind === 'spot') for (const t of o.tiles) { const p = s.mid(t); hoop(.4, .5, o.c || '#ffffff', p.x, p.z, .95); }
  }
}
// A touch past each end, so that joints leave no hairline.
const longer = (p) => { const n = p.length - 1, f = (a, b) => { const d = hyp(a[0] - b[0], a[1] - b[1]) || 1; return [a[0] + (a[0] - b[0]) / d * .025, a[1] + (a[1] - b[1]) / d * .025, ...a.slice(2)]; }; return [f(p[0], p[1]), ...p.slice(1, n), f(p[n], p[n - 1])]; };
const eyeUp = new T.Matrix4().makeTranslation(0, .2, .001);
const s_mid = (s, t) => s.mid(t);
const inside = (p, l) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i].y > p.y !== l[j].y > p.y && p.x < (l[j].x - l[i].x) * (p.y - l[i].y) / (l[j].y - l[i].y) + l[i].x) c = !c; return c; };
