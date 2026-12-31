// Draws the bridge: each piece twice, once on either side of the road, with the bolts and cross
// bars that join them. The same code draws a design being built and a test drive in progress.
import { T, Kit, mat, mix } from './kit.js';
import { HALF } from './world.js';
import { isAnchor } from './sim.js';

const M = new T.Matrix4(), CAP = 1400, X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3();
export const heat = { uHeat: { value: 0 }, uPulse: { value: 0 } };
// `heat` per piece: x its load (1 breaks it, below 0 unknown), y a mark: 1 broke first, 2 about to go.
const HOT = { vpars: 'attribute vec2 heat; varying vec2 vHeat; varying vec3 vL;', vmain: 'vHeat = heat; vL = position * vec3(length(instanceMatrix[0].xyz), 1., 1.);', pars: 'varying vec2 vHeat; varying vec3 vL; uniform float uHeat, uPulse;' };
const HOTTER = `glow = diffuseColor.rgb * uLamp * vec3(.62, .5, .42); vec3 ramp = mix(vec3(.16, .62, .52), vec3(.95, .7, .16), smoothstep(.25, .62, vHeat.x)); ramp = mix(ramp, vec3(.9, .13, .07), smoothstep(.62, .92, vHeat.x)); float hk = vHeat.x < 0. ? 0. : max(uHeat * .86, smoothstep(.72, 1., vHeat.x) * .75); diffuseColor.rgb = mix(diffuseColor.rgb, ramp, hk); glow += ramp * hk * smoothstep(.75, 1., vHeat.x) * .45; if (vHeat.y > .5) { vec3 mk = vHeat.y > 1.5 ? vec3(1., .3, .16) : vec3(.95, .1, .06); diffuseColor.rgb = mix(diffuseColor.rgb, mk, .55 + .35 * uPulse); glow = mk * (.25 + .5 * uPulse); }`;

export class Bridge {
  constructor(place, rail) {
    this.root = new T.Group(); const steel = { larch: '#b8492f', red: '#4f7d86', fjord: '#c8452f', cloud: '#c9913a', frost: '#f0a352', strait: '#cf5a35' }[place] || '#b8492f';
    const make = (kit, m, name) => { const o = new T.InstancedMesh(kit.build(), m, CAP); o.geometry.setAttribute('heat', new T.InstancedBufferAttribute(new Float32Array(CAP * 2), 2)); o.instanceMatrix.setUsage(T.DynamicDrawUsage); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.count = 0; o.name = name; m.userData.uniforms = heat; this.root.add(o); return o; };
    const t = new Kit(); t.box(1, .19, .16, .5, 0, 0, '#c08a4e', { b: 0 }); for (const s of [0, 1]) t.box(.04, .2, .17, s, 0, 0, '#8a5d33', { b: 0 });
    const s = new Kit(), sc = steel; s.gloss = 1; s.box(1, .04, .17, .5, .095, 0, sc, { b: 0 }).box(1, .04, .17, .5, -.095, 0, sc, { b: 0 }).box(1, .16, .045, .5, 0, 0, mix(sc, '#1c1c22', .14), { b: 0 });
    const c = new Kit(); c.cyl(.036, .036, 1, .5, 0, 0, '#d9d6cc', { along: 'x', n: 7 });
    const d = new Kit(), wood = rail ? '#6d655c' : '#94785a'; d.box(1, .07, HALF * 2 - .1, .5, -.055, 0, wood, { b: 0 }); for (const q of [-1, 1]) { d.box(1, .15, .09, .5, .02, q * (HALF - .09), rail ? '#4c4f57' : '#e3d9c4', { b: 0 }); d.box(1, .15, .1, .5, -.15, q * .5, '#6e563f', { b: 0 }); if (rail) d.box(1, .1, .07, .5, .045, q * .56, '#b4b6ba', { b: 0 }); }
    const j = new Kit(); j.cyl(.17, .17, .05, 0, 0, 0, '#4b505b', { along: 'z', n: 14 }).cyl(.075, .06, .1, 0, 0, .01, '#d8b45c', { along: 'z', n: 6 }); const r = new Kit(); r.cyl(.045, .045, HALF * 2, 0, 0, 0, '#5b606b', { along: 'z', n: 7 });
    const f = new Kit(); f.box(.12, .16, HALF * 2 + .1, 0, -.17, 0, '#5d4a38', { b: .02 });
    const metal = (key, o) => mat('MeshStandardMaterial', { key, ...HOT, ...o });
    this.t = make(t, mat('MeshLambertMaterial', { key: 'timber', ...HOT, body: 'float gr = vn(vec2(vL.x * 1.6, vL.y * 26. + vL.z * 19.) + floor(vHeat.x * 3.)); diffuseColor.rgb *= .78 + .36 * gr;' + HOTTER }), 't');
    this.s = make(s, metal('steel', { roughness: .42, metalness: .25, body: 'diffuseColor.rgb *= .9 + .16 * vn(vL.xy * 3. + vL.z * 9.);' + HOTTER }), 's');
    this.c = make(c, metal('cable', { roughness: .35, metalness: .6, body: 'diffuseColor.rgb *= .82 + .3 * step(.5, fract(vL.x * 7. + vL.y * 9.));' + HOTTER }), 'c');
    this.d = make(d, mat('MeshLambertMaterial', { key: 'deck' + !!rail, ...HOT, body: `float pl = vL.x * 5.; float gap = smoothstep(.0, .07, fract(pl)) * smoothstep(1., .93, fract(pl)); if (abs(vL.z) < ${(HALF - .14).toFixed(2)} && vL.y < .0) diffuseColor.rgb *= (.8 + .34 * h21(vec2(floor(pl), 2.))) * (.62 + .38 * gap) * (.9 + .2 * vn(vec2(vL.x * 24., vL.z * 2.))); vec3 was = diffuseColor.rgb; ` + HOTTER + ' if (vL.y < -.0 && vL.y > -.09 && uHeat < .5 && vHeat.y < .5) { diffuseColor.rgb = mix(was, diffuseColor.rgb, .5); }' }), 'd');
    this.j = make(j, metal('pin', { roughness: .4, metalness: .6, body: '' }), 'j'); this.r = make(r, metal('rod', { roughness: .5, metalness: .4, body: '' }), 'r'); this.f = make(f, mat('MeshLambertMaterial', { key: 'floor', ...HOT, body: '' }), 'f');
    this.all = [this.t, this.s, this.c, this.d, this.j, this.r, this.f];
  }
  // One instance along the line from (x0, y0) to (x1, y1) at depth z.
  line(o, x0, y0, x1, y1, z, h, m) { const i = o.count; if (i >= CAP) return; o.count++; X.set(x1 - x0, y1 - y0, 0); const l = X.length() || .001; Y.set(-X.y / l, X.x / l, 0); Z.set(0, 0, z < 0 ? -1 : 1); if (o === this.d) Z.z = 1; if (Z.z < 0) { Y.negate(); } M.makeBasis(X, Y, Z).setPosition(x0, y0, z); M.toArray(o.instanceMatrix.array, i * 16); const a = o.geometry.attributes.heat.array; a[i * 2] = h; a[i * 2 + 1] = m; }
  spot(o, x, y, z) { this.line(o, x, y, x + 1, y, z, -1, 0); }
  begin() { for (const o of this.all) o.count = 0; }
  end() { for (const o of this.all) { o.instanceMatrix.needsUpdate = true; o.geometry.attributes.heat.needsUpdate = true; } }

  // A design as built. `grow` maps a piece to how far it has been put up (0 to 1); `peaks` the loads of the last drive.
  design(level, list, { grow, peaks, first = -1, hover } = {}) {
    this.begin(); const deck = list.filter((p) => p[4] === 'd'), on = new Set(deck.map(key)), pts = new Map();
    list.forEach((p, i) => { const g = grow ? grow(p) : 1, x1 = p[0] + (p[2] - p[0]) * g, y1 = p[1] + (p[3] - p[1]) * g, h = peaks?.get(p) ?? -1; this.piece(p[4], p[0], p[1], x1, y1, i, h, hover === p ? 2 : first === p ? 1 : 0, p[4] !== 'd' && on.has(key(p))); for (const [x, y] of [[p[0], p[1]], ...(g > .95 ? [[p[2], p[3]]] : [])]) { const k = x + ',' + y, q = pts.get(k) || { x, y, d: 0 }; if (p[4] === 'd') q.d = 1; pts.set(k, q); } });
    for (const q of pts.values()) this.joint(q.x, q.y, q.d, isAnchor(level, q.x, q.y), deck); this.end();
  }
  piece(m, x0, y0, x1, y1, i, h, mark, under) {
    if (m === 'd') { this.line(this.d, x0, y0, x1, y1, 0, h, mark); return; } const o = this[m], dz = ((i * 7) % 11 - 5) * .007, l = Math.hypot(x1 - x0, y1 - y0) || 1, s = under ? .2 : 0, ox = (y1 - y0) / l * s * Math.sign(x1 - x0 || 1), oy = -Math.abs(x1 - x0) / l * s;
    for (const z of [HALF + dz, -HALF - dz]) this.line(o, x0 + ox, y0 + oy, x1 + ox, y1 + oy, z, h, mark);
  }
  joint(x, y, isDeck, anchor, deck) {
    for (const z of [HALF + .11, -HALF - .11]) this.spot(this.j, x, y, z); if (isDeck) return this.spot(this.f, x, y, 0); if (anchor) return;
    // A bar across, unless it would stand in the way of traffic.
    for (const p of deck) { const [a, b] = p[0] < p[2] ? [p[0], p[2]] : [p[2], p[0]]; if (x < a - .01 || x > b + .01) continue; const at = p[1] + (p[3] - p[1]) * ((x - p[0]) / (p[2] - p[0] || 1)); if (y > at && y < at + 2.6) return; } this.spot(this.r, x, y, 0);
  }
  // A test drive: every piece where it is now, in one piece or two.
  drive(sim, list) {
    this.begin(); const { x, y, parts } = sim; if (this.of !== list) { this.of = list; const deck = list.filter((p) => p[4] === 'd'), on = new Set(deck.map(key)); this.under = list.map((p) => p[4] !== 'd' && on.has(key(p))); this.deck = deck; }
    for (const p of parts) { if (p.dead) continue; const a = p.a, b = p.b; if (p.slack && p.f <= 0 && !p.half && !p.dead) { const dx = x[b] - x[a], dy = y[b] - y[a], sag = Math.max(0, p.len - Math.hypot(dx, dy)); if (sag > .03) { const mx = (x[a] + x[b]) / 2, my = (y[a] + y[b]) / 2 - Math.sqrt(sag * p.len) * .5; this.piece('c', x[a], y[a], mx, my, p.i, p.load, 0); this.piece('c', mx, my, x[b], y[b], p.i, p.load, 0); continue; } } const flip = p.half === 2; this.piece(p.m, flip ? x[b] : x[a], flip ? y[b] : y[a], flip ? x[a] : x[b], flip ? y[a] : y[b], p.i, p.half ? -1 : Math.max(p.load, 0), 0, this.under[p.i]); }
    const seen = new Uint8Array(sim.n); for (const p of parts) if (p.m === 'd' && !p.dead) { seen[p.a] |= 2; seen[p.b] |= 2; } for (const p of parts) if (!p.dead) { seen[p.a] |= 1; if (!p.half) seen[p.b] |= 1; } for (let i = 0; i < sim.home; i++) if (seen[i]) { if (sim.first && !(seen[i] & 2)) { for (const z of [HALF + .11, -HALF - .11]) this.spot(this.j, x[i], y[i], z); this.spot(this.r, x[i], y[i], 0); } else this.joint(x[i], y[i], seen[i] & 2, sim.fixed[i], this.deck); }
    this.end();
  }
  dispose() { this.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); o.dispose?.(); }); }
}
const key = (p) => (p[0] < p[2] || (p[0] === p[2] && p[1] < p[3]) ? [p[0], p[1], p[2], p[3]] : [p[2], p[3], p[0], p[1]]).join();
