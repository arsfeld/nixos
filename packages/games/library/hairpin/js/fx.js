// Dust, sparks, confetti, tyre marks, weather and the streaks of speed.
import { THREE, sky, GLSL } from './look.js';
const MAX = 420, MARKS = 700;
export function makeFx(scene) {
  // ---- puffs and flecks
  const pos = new Float32Array(MAX * 3), col = new Float32Array(MAX * 4), siz = new Float32Array(MAX * 2), P = Array.from({ length: MAX }, () => ({ life: 0 })); let head = 0;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('co', new THREE.BufferAttribute(col, 4)); g.setAttribute('sz', new THREE.BufferAttribute(siz, 2));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...sky, uH: { value: 800 } },
    vertexShader: 'attribute vec4 co; attribute vec2 sz; varying vec4 c; varying float sq; varying vec3 rel; uniform float uH; void main(){ c = co; sq = sz.y; vec4 w = modelMatrix*vec4(position,1.); rel = w.xyz - cameraPosition; vec4 m = viewMatrix*w; gl_Position = projectionMatrix*m; gl_PointSize = min(260., sz.x*uH*projectionMatrix[1][1]/max(.1,-m.z)*.5); }',
    fragmentShader: `varying vec4 c; varying float sq; varying vec3 rel; ${GLSL.fogPars} void main(){ vec2 p = gl_PointCoord*2.-1.; float d = sq > .5 ? max(abs(p.x*cos(sq)+p.y*sin(sq)), abs(p.y*cos(sq)-p.x*sin(sq))*1.8) : length(p); if (d > 1.) discard; vec3 k = c.rgb; if (sq < .5) k *= p.y + p.x*.4 > .1 ? .86 : 1.; gl_FragColor = vec4(haze(k, rel), c.a);\n#include <colorspace_fragment>\n}` })); pts.frustumCulled = false; pts.renderOrder = 5;
  const C = new THREE.Color();
  function add(x, y, z, vx, vy, vz, o) { const p = P[head]; head = (head + 1) % MAX; C.set(o.c); Object.assign(p, { x, y, z, vx, vy, vz, r: C.r, g: C.g, b: C.b, life: o.life, max: o.life, s0: o.s0, s1: o.s1, a: o.a ?? 1, grav: o.grav || 0, drag: o.drag || 0, sq: o.sq || 0 }); }
  const rn = (a) => (Math.random() - .5) * a;

  // ---- tyre marks: a ring of short quads
  const mp = new Float32Array(MARKS * 12), ma = new Float32Array(MARKS * 4), mi = []; for (let i = 0; i < MARKS; i++) { const o = i * 4; mi.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); mg.setAttribute('al', new THREE.BufferAttribute(ma, 1)); mg.setIndex(mi); let mh = 0; const last = new Map();
  const marks = new THREE.Mesh(mg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, side: THREE.DoubleSide, vertexShader: 'attribute float al; varying float a; void main(){ a = al; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(.05,.03,.09,a); }' })); marks.frustumCulled = false; marks.renderOrder = 1;
  function mark(key, x, y, z, dx, dz, a) { const p = last.get(key), w = .13, q = [x - dz * w, y, z + dx * w, x + dz * w, y, z - dx * w]; if (p && p.a > 0 && a > 0 && Math.hypot(p.x - x, p.z - z) < 4) { const o = mh * 12; mp.set(p.q, o); mp.set(q, o + 6); ma.set([p.a, p.a, a, a], mh * 4); mh = (mh + 1) % MARKS; mg.attributes.position.needsUpdate = mg.attributes.al.needsUpdate = true; } last.set(key, { x, z, a, q }); }

  // ---- weather: a box of flecks that travels with the camera
  const WN = 340, wp = new Float32Array(WN * 3), wk = new Float32Array(WN * 2); for (let i = 0; i < WN; i++) { wp.set([Math.random(), Math.random(), Math.random()], i * 3); wk.set([Math.random(), Math.random()], i * 2); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wp, 3)); wg.setAttribute('k', new THREE.BufferAttribute(wk, 2));
  const wu = { uTime: sky.uTime, uH: { value: 800 }, uKind: { value: 0 }, uFall: { value: 1 }, uS: { value: .1 }, a: { value: new THREE.Color() }, b: { value: new THREE.Color() } };
  const weather = new THREE.Points(wg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: wu,
    vertexShader: 'attribute vec2 k; varying vec2 q; varying float fade; uniform float uTime,uH,uFall,uS,uKind; void main(){ q = k; vec3 B = vec3(46.,22.,46.); vec3 p = position*B; p.y -= uTime*uFall*(.7+k.x*.6); p.x += sin(uTime*(.6+k.y)+k.x*20.)*1.4; p.z += cos(uTime*(.5+k.x)+k.y*20.)*1.1; p = mod(p - cameraPosition, B) - B*.5; vec4 m = viewMatrix*vec4(p + cameraPosition,1.); fade = smoothstep(23.,12.,length(p))*smoothstep(2.5,8.,-m.z); if (uKind > 2.5) fade *= .5+.5*sin(uTime*(1.+k.x*2.)+k.y*30.); gl_Position = projectionMatrix*m; gl_PointSize = uS*(.6+k.x*.8)*uH*projectionMatrix[1][1]/max(.1,-m.z)*.5; }',
    fragmentShader: 'varying vec2 q; varying float fade; uniform vec3 a,b; uniform float uTime,uKind; void main(){ vec2 p = gl_PointCoord*2.-1.; float t = uTime*(1.5+q.x*2.)+q.y*30.; if (uKind > .5 && uKind < 2.5) { p = vec2(p.x*cos(t*.5)+p.y*sin(t*.5), p.y*cos(t*.5)-p.x*sin(t*.5)); p.y /= .35+.5*abs(sin(t)); if (abs(p.x)+abs(p.y)*1.1 > 1.) discard; } else if (length(p) > 1.) discard; gl_FragColor = vec4(q.y > .5 ? a : b, fade);\n#include <colorspace_fragment>\n}' })); weather.frustumCulled = false; weather.renderOrder = 6;
  const W = [[0, '#fff6d8', '#fff6d8', .05, .15], [1, '#f58ab4', '#fff2e4', .13, 1.1], [0, '#ffd9a0', '#f0a060', .06, .2], [2, '#f0603c', '#ffb23f', .2, 1.5], [0, '#ffffff', '#e3eeff', .11, 2.6], [3, '#ffc66a', '#ff8a5a', .1, -.35]];

  // ---- streaks past the camera at speed
  const SN = 46, sp = new Float32Array(SN * 6), sk = new Float32Array(SN * 4); for (let i = 0; i < SN; i++) { const a = Math.random() * 6.283, r = 2.6 + Math.random() * 3.4, z = Math.random(), k = Math.random(); for (const e of [0, 1]) { sp.set([Math.cos(a) * r, Math.sin(a) * r * .8, z], i * 6 + e * 3); sk.set([e, k], i * 4 + e * 2); } }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('k', new THREE.BufferAttribute(sk, 2));
  const su = { uTime: sky.uTime, uOn: { value: 0 } }, streaks = new THREE.LineSegments(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: su, vertexShader: 'attribute vec2 k; varying float a; uniform float uTime; void main(){ float z = fract(position.z + uTime*(1.3+k.y)); a = (1.-k.x)*smoothstep(0.,.3,z)*(1.-z*.3); gl_Position = projectionMatrix*vec4(position.xy, -24. + z*23. - k.x*(2.+k.y*3.), 1.); }', fragmentShader: 'varying float a; uniform float uOn; void main(){ gl_FragColor = vec4(1.,.97,.9,a*uOn*.75); }' })); streaks.frustumCulled = false; streaks.renderOrder = 7;
  scene.add(marks, pts, weather, streaks);

  return {
    place(i) { const w = W[i]; wu.uKind.value = w[0]; wu.a.value.set(w[1]); wu.b.value.set(w[2]); wu.uS.value = w[3]; wu.uFall.value = w[4]; this.clear(); },
    clear() { for (const p of P) p.life = 0; ma.fill(0); mg.attributes.al.needsUpdate = true; last.clear(); },
    dust(x, y, z, vx, vz, c, k = 1, a = .7) { add(x + rn(.5), y + .2, z + rn(.5), vx * .25 + rn(2), 1 + Math.random() * 1.4, vz * .25 + rn(2), { c, life: .55 + Math.random() * .35, s0: .35 * k, s1: 1.7 * k, a, drag: 2 }); },
    sparks(x, y, z, n = 10) { for (let i = 0; i < n; i++) add(x, y, z, rn(11), 1 + Math.random() * 5, rn(11), { c: i % 2 ? '#fff1b8' : '#ffa23a', life: .25 + Math.random() * .3, s0: .16, s1: .03, grav: 16 }); },
    burst(x, y, z, cs, n = 14, v = 5) { for (let i = 0; i < n; i++) add(x, y, z, rn(v * 2), v * .4 + Math.random() * v, rn(v * 2), { c: cs[i % cs.length], life: .5 + Math.random() * .5, s0: .22, s1: .1, grav: 9, sq: 1 + Math.random() * 3 }); },
    confetti(x, y, z) { const cs = ['#ee5a44', '#ffc234', '#2c9c9a', '#fff2dc', '#f07fa4']; for (let i = 0; i < 70; i++) add(x + rn(16), y + 7 + Math.random() * 3, z + rn(16), rn(5), Math.random() * 3, rn(5), { c: cs[i % 5], life: 2 + Math.random() * 1.6, s0: .26, s1: .22, grav: 3.4, drag: 1.2, sq: 1 + Math.random() * 3 }); },
    mark,
    update(dt, h, speed) {
      pts.material.uniforms.uH.value = wu.uH.value = h; su.uOn.value += (speed - su.uOn.value) * Math.min(1, dt * 6); streaks.visible = su.uOn.value > .02;
      for (let i = 0; i < MAX; i++) { const p = P[i]; if (p.life <= 0) { siz[i * 2] = 0; continue; } p.life -= dt; p.vy -= p.grav * dt; const q = Math.max(0, 1 - p.drag * dt); p.vx *= q; p.vy *= q; p.vz *= q; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const f = 1 - Math.max(0, p.life) / p.max; pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; col[i * 4] = p.r; col[i * 4 + 1] = p.g; col[i * 4 + 2] = p.b; col[i * 4 + 3] = p.a * Math.min(1, (1 - f) * 3); siz[i * 2] = p.s0 + (p.s1 - p.s0) * Math.sqrt(f); siz[i * 2 + 1] = p.sq ? p.sq + f * 6 : 0; }
      g.attributes.position.needsUpdate = g.attributes.co.needsUpdate = g.attributes.sz.needsUpdate = true;
    },
  };
}
