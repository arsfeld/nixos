// The look of the game: every level is a page of an inventor's notebook, and the machine drawn on
// it is real, built of wood, rope and gilded brass. The rules, motion and levels are in index.html.
export function makeNotebook(X) {
  const { THREE, mesh, cylZ, pillZ, lathe, tube, slabGeo, quad, V, TAU, clamp, ease, outBack, springy, lastOf, COLORS, G3, glyphPlate, liftAt, R, ZM } = X;
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const now = () => G3.q.calm ? 0 : performance.now();
  const texs = []; const canvasTex = (...a) => { const t = X.canvasTex(...a); texs.push(t); return t; };
  const hex = c => new THREE.Color(c);

  // ------------------------------------------------------------------ materials
  // Ink: light becomes pen hatching, so a solid part reads as a drawing that happens to move.
  const PAPER = [
    { page: '#ead8b0', wash: '#c9a873', ink: '#4a2a14', chalk: '#a8371d', wood: '#d9a868', dark: '#94633a' },
    { page: '#cfd9c4', wash: '#9fb397', ink: '#24372b', chalk: '#a63a20', wood: '#d6ad72', dark: '#8b6038' },
    { page: '#f3deae', wash: '#d6a85c', ink: '#50300f', chalk: '#9d2f28', wood: '#d79f5c', dark: '#8d5a30' },
    { page: '#c3d1dc', wash: '#8fa6b9', ink: '#1f3044', chalk: '#a63a20', wood: '#d8ae78', dark: '#89603c' },
    { page: '#e8cdbd', wash: '#c99f8b', ink: '#47221c', chalk: '#8f2430', wood: '#d6a56b', dark: '#8c5a3a' },
    { page: '#4a4743', wash: '#6a655d', ink: '#f3e8d0', chalk: '#ef8a5a', wood: '#b98a57', dark: '#7a5534', night: true },
  ];
  function hatch(color, ink, o = {}) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 1, map: o.map || null });
    m.userData.ink = o.line !== false; m.envMapIntensity = .4;
    m.onBeforeCompile = s => {
      s.uniforms.uInk = { value: hex(ink) }; s.uniforms.uH = { value: o.k || 30 }; s.uniforms.uLo = { value: o.lo ?? .5 }; s.uniforms.uHi = { value: o.hi ?? 1.05 }; s.uniforms.uDeep = { value: o.deep ?? .74 };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vW; uniform vec3 uInk; uniform float uH,uLo,uHi,uDeep;
        float pen(float c,float w){ float f=abs(fract(c)-.5)*2.; float a=fwidth(c)*2.; return 1.-smoothstep(w-a,w+a,f); }`)
        .replace('#include <opaque_fragment>', `{ vec3 lw=vec3(.3,.6,.1); float L=dot(outgoingLight,lw)/max(dot(diffuseColor.rgb,lw),.02);
          float d=1.-smoothstep(uLo,uHi,L); vec2 p=vW.xy+vW.z*vec2(.5,.3); float wb=sin(p.x*7.+p.y*3.)*.12+sin(p.y*17.)*.05;
          float h=pen((p.x+p.y)*uH*.5+wb,d*.62)*step(.06,d); h=max(h,pen((p.x-p.y*.8)*uH*.5-wb,(d-.55)*.9)*step(.58,d));
          outgoingLight=mix(diffuseColor.rgb*mix(1.,uDeep,d),uInk,h*.72); }
          #include <opaque_fragment>`);
    }; return m;
  }
  const hullMat = c => { const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide, toneMapped: false }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position+normal*.014;'); }; return m; };
  function outline(root, ink) { const M = hullMat(ink), a = []; root.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.material.userData.ink) a.push(o); }); for (const o of a) { const h = new THREE.Mesh(o.geometry, M); h.castShadow = h.receiveShadow = false; o.add(h); } }
  const pbr = (color, o) => new THREE.MeshPhysicalMaterial({ color, ...o });
  const glassMat = () => { const m = pbr('#ffffff', { roughness: .04, transparent: true, opacity: .16, envMapIntensity: 2.4, depthWrite: false }); m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `{ float f=1.-abs(dot(normalize(vViewPosition),normal)); diffuseColor.a=clamp(.05+.75*pow(f,2.6)+dot(outgoingLight-diffuseColor.rgb*.8,vec3(.12)),0.,.92); }
      #include <opaque_fragment>`); }; return m; };
  const perColour = f => Object.fromEntries(Object.keys(COLORS).map(k => [k, f(COLORS[k], k)]));

  // ------------------------------------------------------------------ shared shapes
  function gearGeo(r, n, d, h = .06, spokes = 5, hub = .1) {
    const s = new THREE.Shape(), st = TAU / n; for (let i = 0; i < n; i++) { const a = i * st; for (const [q, e] of [[0, r - h], [.18, r - h], [.3, r], [.62, r], [.74, r - h]]) s[i || q ? 'lineTo' : 'moveTo'](Math.cos(a + q * st) * e, Math.sin(a + q * st) * e); } s.closePath();
    const o = r - h - .07; if (spokes && o > hub + .08) for (let i = 0; i < spokes; i++) { const a = i / spokes * TAU, b = (i + 1) / spokes * TAU, g = .045, p = new THREE.Path(); p.absarc(0, 0, o, a + g / o, b - g / o, false); p.absarc(0, 0, hub, b - g / hub, a + g / hub, true); p.closePath(); s.holes.push(p); }
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelThickness: .008, bevelSize: .008, bevelSegments: 1, curveSegments: 10 }); return g;
  }
  const box = (w, h, d, m, x, y, z, r = .02) => mesh(slabGeo(w, h, r, d, Math.min(.015, d / 4)).translate(0, 0, -d / 2), m, x, y, z);
  const zcyl = (r, z0, z1, m, x, y) => mesh(cylZ(r, z1 - z0, 20), m, x, y, (z0 + z1) / 2);
  const ringY = (r, t, m, x, y, z) => mesh(new THREE.TorusGeometry(r, t, 12, 44).rotateX(Math.PI / 2), m, x, y, z);

  // ------------------------------------------------------------------ machines of wood, rope and brass
  const MACHINES = {
    vane(n, M, g) {
      const wheel = new THREE.Group(); wheel.position.set(0, .043, .1); g.add(wheel); wheel.add(mesh(gearGeo(.46, 20, .06), M.gear));
      const pin = new THREE.Group(); pin.position.set(.0, -.4, .1); g.add(pin); pin.position.y = .043 - .6; pin.add(mesh(gearGeo(.19, 8, .06, .06, 0), M.gear2)); g.add(zcyl(.04, 0, .24, M.metal, 0, pin.position.y));
      const arm = new THREE.Group(); arm.position.set(0, .043, ZM); g.add(arm);
      arm.add(box(1.04, .085, .46, M.wood, 0, 0, 0)); for (const s of [-1, 1]) { arm.add(box(.1, .125, .5, M.metal, s * .47, 0, 0)); arm.add(box(.07, .2, .1, M.wood2, s * .2, -.1, 0)); }
      g.add(zcyl(.065, 0, ZM + .27, M.metal, 0, .043)); g.add(mesh(pillZ(.125, .06), M.accent, 0, .043, ZM + .24)); g.add(mesh(pillZ(.05, .03), M.metal, 0, .043, ZM + .3));
      const ang = s => (s ? -1 : 1) * .49;
      return { pose(c, log, st) { const e = lastOf(log, c), a = e ? springy(c - e.t, ang(e.from), ang(e.to), 24, 8) : ang(st); arm.rotation.z = a; wheel.rotation.z = a * 1.6; pin.rotation.z = -a * 1.6 * 2.4; } };
    },
    sieve(n, M, g) {
      const d = n.side === 'l' ? -1 : 1; g.add(mesh(new THREE.TorusGeometry(.57, .055, 12, 60), M.col[n.c], 0, .04, .05)); g.add(mesh(new THREE.TorusGeometry(.64, .025, 10, 60), M.metal, 0, .04, .04));
      g.add(glyphPlate(n.c, 0, .04, .07, .34));
      const hinge = new THREE.Group(); hinge.position.set(-d * .48, .293, ZM); g.add(hinge);
      hinge.add(box(1.08, .06, .44, M.wood, d * .54, -.02, 0)); hinge.add(box(1.02, .045, .4, M.col[n.c], d * .54, .03, 0)); for (const x of [.16, .92]) hinge.add(box(.07, .1, .48, M.metal, d * x, 0, 0));
      g.add(zcyl(.06, 0, ZM + .27, M.metal, -d * .48, .293));
      // the keeper's flag shows which colour is let through
      const fl = new THREE.Group(); fl.position.set(-d * .48, .33, ZM); g.add(fl); fl.add(mesh(new THREE.CylinderGeometry(.018, .018, .5, 8), M.wood2, 0, .2, 0));
      const sh = new THREE.Shape(); sh.moveTo(0, .1); sh.lineTo(-d * .3, .07); sh.lineTo(-d * .2, 0); sh.lineTo(-d * .3, -.07); sh.lineTo(0, -.1); sh.closePath(); const flag = mesh(new THREE.ExtrudeGeometry(sh, { depth: .015, bevelEnabled: false }), M.col[n.c], 0, .34, 0); fl.add(flag);
      const rest = -d * .49;
      return { pose(c, log) { const e = lastOf(log, c); let a = rest, w = 0; if (e) { const t = c - e.t; w = Math.exp(-3 * t) * Math.sin(16 * t); if (e.k === 'open') a = rest - d * 1.02 * (t < .3 ? outBack(t / .16) : 1 - ease((t - .3) / .25)); else a = rest - d * .1 * Math.exp(-9 * t) * Math.sin(30 * t); } hinge.rotation.z = a; fl.rotation.z = w * .4; flag.rotation.y = w * .9; } };
    },
    dye(n, M, g) {
      g.add(box(.2, .62, ZM - .3, M.wood2, 0, 0, (ZM - .3) / 2)); g.add(box(1.02, .12, .14, M.wood, 0, -.42, .1)); 
      const liq = mesh(new THREE.CylinderGeometry(.3, .3, .46, 40), M.colGlass[n.c], 0, 0, ZM, false, false); liq.renderOrder = 4; g.add(liq);
      const gl = mesh(new THREE.CylinderGeometry(.35, .35, .6, 40, 1, true), M.glass, 0, 0, ZM, false, false); gl.renderOrder = 5; g.add(gl);
      for (const y of [-.31, .31]) { g.add(ringY(.36, .055, M.wood, 0, y, ZM)); g.add(ringY(.375, .02, M.metal, 0, y + .07 * Math.sign(-y), ZM)); }
      for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(.03, .03, .62, 10), M.wood2, s * .39, 0, ZM + .02));
      // a rag of the last batch, hung out to dry
      const rag = new THREE.Group(); rag.position.set(.5, .3, .22); g.add(rag); g.add(box(.36, .04, .05, M.wood2, .5, .31, .22)); const q = new THREE.Shape(); q.moveTo(-.12, 0); q.lineTo(.12, 0); q.lineTo(.13, -.34); q.quadraticCurveTo(.06, -.27, 0, -.36); q.quadraticCurveTo(-.06, -.28, -.13, -.33); q.closePath(); rag.add(mesh(new THREE.ExtrudeGeometry(q, { depth: .02, bevelEnabled: false }), M.col[n.c]));
      return { pose(c, log) { const e = lastOf(log, c), t = e ? c - e.t : 9, w = Math.exp(-5 * t) * Math.sin(26 * t); liq.scale.set(1 - .06 * w, 1 + .16 * w, 1 - .06 * w); rag.rotation.z = Math.exp(-1.6 * t) * Math.sin(8 * t) * .35 + Math.sin(now() / 1300 + n.x) * .04; } };
    },
    echo(n, M, g) {
      const prof = []; for (let i = 0; i <= 24; i++) { const y = -.33 + i / 24 * .66; prof.push([.29 - .11 * Math.cos(y / .33 * Math.PI), y]); }
      const lm = M.colGlass.r.clone(); const liq = mesh(lathe(prof.map(p => [p[0] - .035, p[1] * .92])), lm, 0, 0, ZM, false, false); liq.renderOrder = 4; g.add(liq);
      const gl = mesh(lathe(prof), M.glass, 0, 0, ZM, false, false); gl.renderOrder = 5; g.add(gl); g.add(box(.2, .7, ZM - .36, M.wood2, 0, 0, (ZM - .36) / 2));
      for (const y of [-.36, .36]) { const p = mesh(new THREE.TorusGeometry(.39, .06, 10, 8).rotateX(Math.PI / 2), M.wood, 0, y, ZM); g.add(p); g.add(ringY(.33, .025, M.metal, 0, y + Math.sign(-y) * .05, ZM)); }
      for (const s of [-1, 1]) g.add(mesh(lathe([[.02, -.33], [.045, -.28], [.025, -.2], [.03, -.08], [.055, 0], [.03, .08], [.025, .2], [.045, .28], [.02, .33]], 14), M.wood2, s * .43, 0, ZM - .02));
      const gp = glyphPlate(n.mem, 0, 0, ZM + .42, .3); g.add(gp); const A = new THREE.Color(), B2 = new THREE.Color();
      return { pose(c, log, st) { const e = lastOf(log, c), k = e ? e.mem : st, p = e ? e.c : st, t = e ? c - e.t : 9; A.copy(G3.pal[p].c); B2.copy(G3.pal[k].c); lm.color.copy(A).lerp(B2, ease(t / .45)); lm.emissive.copy(lm.color); gp.userData.set(k); const w = Math.exp(-5 * t) * Math.sin(24 * t); liq.scale.set(1 - .05 * w, 1 + .1 * w, 1 - .05 * w); } };
    },
    lever(n, M, g) {
      const wh = new THREE.Group(); wh.position.set(.42, .02, ZM); g.add(wh); for (const z of [-.19, .15]) { const r = mesh(new THREE.TorusGeometry(.27, .028, 8, 36), M.wood, 0, 0, z); wh.add(r); }
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6, q = box(.36, .05, .36, M.wood, Math.cos(a) * .2, Math.sin(a) * .2, 0); q.rotation.z = a; wh.add(q); const b = box(.05, .17, .36, M.accent, Math.cos(a) * .36, Math.sin(a) * .36, 0); b.rotation.z = a; wh.add(b); }
      wh.add(mesh(cylZ(.1, .42), M.metal)); g.add(zcyl(.045, 0, ZM + .3, M.metal, .42, .02)); const cog = new THREE.Group(); cog.position.set(.42, .02, .08); g.add(cog); cog.add(mesh(gearGeo(.3, 14, .05, .05), M.gear));
      return { pose(c, log) { const e = lastOf(log, c), i = log.indexOf(e); cog.rotation.z = wh.rotation.z = Math.PI / 6 - (e ? (i + springy(c - e.t, 0, 1, 15, 6)) * TAU / 3 : 0); } };
    },
    nest(n, M, g) { // two talons that keep hold of one marble
      const L = new THREE.Group(), Q = new THREE.Group(); g.add(L, Q); g.add(box(1.0, .11, .1, M.wood, 0, .1, .07)); g.add(box(.12, .8, .06, M.wood2, 0, -.06, .03));
      for (const [h, s] of [[L, -1], [Q, 1]]) { h.position.set(s * .38, .08, ZM);
        for (const z of [-.15, 0, .15]) { const pts = []; for (let i = 0; i <= 12; i++) { const a = Math.PI * 1.5 + s * ((z ? .1 : .3) + i / 12 * 1.4), rr = .3 + (i / 12) ** 3 * .03; pts.push(V(Math.cos(a) * rr - s * .38, Math.sin(a) * rr - .08, z * (1 + .3 * i / 12))); } h.add(mesh(tube(pts, .03, 24), M.metal)); const e = pts[0]; const tip = mesh(new THREE.ConeGeometry(.032, .11, 10), M.accent, e.x - s * .04, e.y + .004, e.z); tip.rotation.z = s * Math.PI / 2; h.add(tip); }
        h.add(mesh(cylZ(.085, .46, 20), M.wood)); h.add(mesh(pillZ(.05, .03), M.metal, 0, 0, .23)); g.add(zcyl(.045, 0, ZM, M.metal, s * .38, .08)); }
      return { pose(c, log) { const e = lastOf(log, c); let a = 0; if (e && e.k === 'kick') { const t = c - e.t; a = t < .16 ? outBack(t / .1) : 1 - outBack((t - .16) / .2); } L.rotation.z = -a * .85; Q.rotation.z = a * .85; } };
    },
    tipper(n, M, g) {
      const cup = new THREE.Group(); cup.position.set(0, .1, ZM); g.add(cup);
      const U = (r0, r1, d, m) => { const s = new THREE.Shape(); s.absarc(0, 0, r1, Math.PI, TAU); s.lineTo(r1, .1); s.lineTo(r0, .1); s.lineTo(r0, 0); s.absarc(0, 0, r0, 0, Math.PI, true); s.lineTo(-r0, .1); s.lineTo(-r1, .1); s.lineTo(-r1, 0); const u = new THREE.ExtrudeGeometry(s, { depth: d, bevelThickness: .01, bevelSize: .01, bevelSegments: 1, curveSegments: 9 }); u.translate(0, 0, -d / 2); return mesh(u, m); };
      cup.add(U(R + .035, R + .11, .4, M.wood)); for (const z of [-.14, .14]) { const b = U(R + .11, R + .135, .06, M.metal); b.position.z = z; cup.add(b); } for (const x of [-1, 1]) cup.add(mesh(cylZ(.05, .46, 18), M.accent, x * (R + .075), .1, 0));
      g.add(zcyl(.05, 0, .26, M.metal, 0, .1)); const cog = new THREE.Group(); cog.position.set(0, .1, .05); g.add(cog); cog.add(mesh(gearGeo(.36, 15, .05), M.gear));
      const dirs = [[-1, 0, Math.PI / 2], [0, -1, Math.PI], [1, 0, -Math.PI / 2]], pips = dirs.map(([x, y, a]) => { const t = new THREE.Shape(); t.moveTo(-.12, -.05); t.lineTo(.12, -.05); t.lineTo(0, .13); t.closePath(); const q = mesh(new THREE.ExtrudeGeometry(t, { depth: .03, bevelThickness: .008, bevelSize: .012, bevelSegments: 1 }), M.pip.clone(), x * .56, y * .5, .05, false); q.rotation.z = a; g.add(q); return q; });
      const on = hex(M.pipOn), off = hex(M.pipOff);
      return { pose(c, log, st) { const e = lastOf(log, c); let a = 0, s = st; if (e) { const t = c - e.t, tilt = [1.75, Math.PI, -1.75][e.from]; a = tilt * (t < .34 ? ease(t / .17) : 1 - outBack((t - .34) / .35)); s = t > .3 ? e.to : e.from; } cup.rotation.z = a; cog.rotation.z = -a * .8; pips.forEach((p, i) => { p.material.color.copy(i === s ? on : off); p.scale.setScalar(i === s ? 1.15 : .8); p.position.z = i === s ? .08 : .03; }); } };
    },
    kiln(n, M, g) { // a small brick furnace with its own bellows
      const br = [M.brick, M.brick2]; for (const s of [-1, 1]) for (let i = 0; i < 5; i++) g.add(box(.17 + (i % 2) * .05, .115, .5, br[(i + (s > 0 ? 1 : 0)) % 2], s * (.415 + (i % 2) * .02), -.36 + i * .125, ZM - .06, .02));
      for (let i = 0; i < 4; i++) g.add(box(.21, .115, .5, br[i % 2], -.33 + i * .22, -.49, ZM - .06, .02)); g.add(box(.72, .75, .05, M.soot, 0, -.1, .06));
      const pan = mesh(lathe([[.08, -.3], [.24, -.27], [.34, -.17], [.345, -.12], [.31, -.12], [.21, -.22], [.08, -.25]]), M.metal, 0, 0, ZM); g.add(pan);
      const F = [-.2, -.07, .07, .2].map((x, i) => { const f = mesh(lathe([[0, .34], [.03, .22], [.075, .09], [.06, .02], [0, 0]], 12), M.flame[i % 2], x, -.42, ZM + .1 + (i % 2) * .06, false, false); g.add(f); return f; });
      const glow = mesh(quad(), new THREE.MeshBasicMaterial({ map: G3.dot, color: '#ff8a3a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), 0, -.1, ZM + .4, false, false); glow.renderOrder = 6; glow.scale.setScalar(1.8); g.add(glow);
      const bl = new THREE.Group(); bl.position.set(.62, -.48, .3); g.add(bl); const b1 = box(.42, .05, .26, M.wood, .16, 0, 0), b2 = new THREE.Group(); b2.add(box(.42, .05, .26, M.wood, .16, 0, 0)); const ws = new THREE.Shape(); ws.moveTo(-.02, 0); ws.lineTo(.34, 0); ws.lineTo(.33, .15); ws.closePath(); const bag = mesh(new THREE.ExtrudeGeometry(ws, { depth: .2, bevelEnabled: false }).translate(0, 0, -.1), M.accent); bl.add(mesh(new THREE.ConeGeometry(.045, .2, 10).rotateZ(Math.PI / 2), M.metal, -.12, .03, 0)); bl.add(b1, b2, bag);
      return { pose(c, log) { const e = lastOf(log, c); let h = 0; if (e) { const t = c - e.t; h = e.k === 'heat' ? ease(t / .3) : e.k === 'melt' ? Math.exp(-2.2 * t) : 0; } const T = now() / 1000; F.forEach((f, i) => { f.scale.set(1 + h * .4, .75 + .22 * Math.sin(T * (7 + i) + i * 2) + h * 1.3, 1); }); glow.material.opacity = .12 + h * .6; const q = .5 + .5 * Math.sin(T * (h > .05 ? 14 : 1.6)); b2.position.y = .02; b2.rotation.z = .1 + q * .34; bag.scale.y = Math.tan(.1 + q * .34) * .36 / .15; } };
    },
  };

  // ------------------------------------------------------------------ pen and canvas
  const dsk = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  function penOn(g, K, x0, y1, ink) { // drawing in board units, y up, with a hand that shakes a little
    const X_ = x => (x - x0) * K, Y_ = y => (y1 - y) * K; let col = ink;
    const P = {
      K, X: X_, Y: Y_, colour(c) { col = c || ink; },
      line(pts, w = .012, a = .8, wob = .012) { g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round'; const o = []; for (let i = 1; i < pts.length; i++) { const [x, y] = pts[i - 1], [u, v] = pts[i], n = Math.max(1, Math.round(Math.hypot(u - x, v - y) / .12)); for (let j = i > 1 ? 1 : 0; j <= n; j++) o.push([x + (u - x) * j / n + (rnd() - .5) * wob, y + (v - y) * j / n + (rnd() - .5) * wob]); }
        for (let i = 1; i < o.length; i++) { const e = Math.min(1, i / 3, (o.length - i) / 3); g.globalAlpha = a * (.7 + rnd() * .3); g.lineWidth = w * K * (.55 + .45 * e + rnd() * .25); g.beginPath(); g.moveTo(X_(o[i - 1][0]), Y_(o[i - 1][1])); g.lineTo(X_(o[i][0]), Y_(o[i][1])); g.stroke(); } g.globalAlpha = 1; },
      arc(x, y, r, a = 0, b = TAU, w, al, wob) { const n = Math.max(6, Math.ceil(Math.abs(b - a) * r / .1)), o = []; for (let i = 0; i <= n; i++) { const t = a + (b - a) * i / n; o.push([x + Math.cos(t) * r, y + Math.sin(t) * r]); } P.line(o, w, al, wob); },
      arrow(x, y, a, s = .1, w, al) { P.line([[x + Math.cos(a + 2.65) * s, y + Math.sin(a + 2.65) * s], [x, y], [x + Math.cos(a - 2.65) * s, y + Math.sin(a - 2.65) * s]], w, al, .003); },
      dots(pts, r = .022, gap = .15, a = .75) { g.fillStyle = col; let d = 0; for (let i = 1; i < pts.length; i++) { const [x, y] = pts[i - 1], [u, v] = pts[i], L = Math.hypot(u - x, v - y); while (d < L) { const q = d / L; g.globalAlpha = a * (.7 + rnd() * .3); g.beginPath(); g.arc(X_(x + (u - x) * q), Y_(y + (v - y) * q), r * K * (.8 + rnd() * .4), 0, 7); g.fill(); d += gap; } d -= L; } g.globalAlpha = 1; },
      hatch(x, y, r, n = 14, a = .35, tilt = .8) { for (let i = 0; i < n; i++) { const q = -1 + 2 * (i + .5) / n, h = Math.sqrt(1 - q * q) * r, c = Math.cos(tilt), s = Math.sin(tilt), mx = x + -s * q * r, my = y + c * q * r; P.line([[mx - c * h, my - s * h], [mx + c * h, my + s * h]], .006, a, .004); } },
      text(s, x, y, size, { align = 'left', a = .88, font = HAND, rot = 0, mirror = false } = {}) { g.save(); g.translate(X_(x), Y_(y)); g.rotate(rot); if (mirror) g.scale(-1, 1); g.font = `${size * K}px ${font}`; g.wordSpacing = `${size * K * .3}px`; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillStyle = col; g.globalAlpha = a; g.fillText(s, 0, 0); g.restore(); },
      width(s, size, font = HAND) { g.font = `${size * K}px ${font}`; g.wordSpacing = `${size * K * .3}px`; return g.measureText(s).width / K; },
    }; return P;
  }
  const HAND = '"Homemade Apple",cursive';
  function speckle(g, w, h, n, dark, light) { for (let i = 0; i < n; i++) { g.fillStyle = rnd() < .5 ? dark : light; const s = 1 + rnd() * 2.2; g.fillRect(rnd() * w, rnd() * h, s, s); } }
  function paper(g, w, h, P, gutter) {
    g.fillStyle = P.page; g.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { const x = rnd() * w, y = rnd() * h, r = (.08 + rnd() * .3) * w, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, P.wash + (rnd() < .5 ? '26' : '18')); q.addColorStop(1, P.wash + '00'); g.fillStyle = q; g.fillRect(0, 0, w, h); }
    g.globalAlpha = .06; g.strokeStyle = P.ink; g.lineWidth = 1; for (let y = 6; y < h; y += 7) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(w, y + .5); g.stroke(); } g.globalAlpha = 1; // laid lines of the mould
    speckle(g, w, h, 5200, P.ink + '12', '#ffffff14'); for (let i = 0; i < 20; i++) dsk(g, rnd() * w, rnd() * h, 2 + rnd() * 6, P.wash + '55');
    for (const [a, b, c, d] of [[0, 0, 1, 0], [1, 0, 0, 0], [0, 0, 0, 1], [0, 1, 0, 0]]) { const q = g.createLinearGradient(a * w, b * h, a * w + (c - a) * w * .09, b * h + (d - b) * w * .09); q.addColorStop(0, P.wash + (P.night ? '30' : 'aa')); q.addColorStop(1, P.wash + '00'); g.fillStyle = q; g.fillRect(0, 0, w, h); }
    const q = g.createLinearGradient(gutter ? 0 : w, 0, gutter ? w * .1 : w * .9, 0); q.addColorStop(0, '#1c0f0688'); q.addColorStop(.25, '#1c0f0630'); q.addColorStop(1, '#1c0f0600'); g.fillStyle = q; g.fillRect(0, 0, w, h);
  }
  const NOTES = {
    vane: ['It leans one way,\nthen thinks better of it.', 'Each marble changes\nits mind.', 'Left, right, left.\nIt never tires.', 'A see-saw for one.'], sieve: c => [`Admits ${c} only.\nOthers go round.`, `The keeper likes ${c}.\nNo use arguing.`, `Only ${c} may fall\nstraight through.`],
    dye: c => [`All leave it ${c}.\nDo not lean over it.`, `Best ${c}, from the\ndyer. Paid too much.`], lever: ['One turn here,\nmischief over there.', 'Pull this, that moves.\nMy best idea.'], nest: ['Keeps one guest until\nthe next arrives.', 'Will not let go\nwithout a good reason.'],
    tipper: ['Left, down, right,\nand round again.', 'The bucket keeps\ncount. I do not.'], echo: ['Wears the colour of\nwhoever came before.', 'Remembers the last one.\nForgets the rest.'], kiln: ['Two go in. One\ncomes out, changed.', 'Hot. Ask me\nhow I know.'],
  };
  const layRails = (l, off = .225, half = .125, lift = 0) => { const n = l.pts.length, W = [-1, 1].map(s => { const o = []; for (let i = 0; i < n; i++) { const a = l.pts[Math.max(0, i - 1)], b = l.pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], q = Math.hypot(dx, dy), sd = dx >= 0 ? 1 : -1; o.push(V(l.pts[i][0] + dy / q * sd * off, l.pts[i][1] - dx / q * sd * off, ZM + lift + (l.humps ? liftAt(l, ...l.pts[i]) : 0) + s * half)); } const e = o[n - 1], f = o[n - 2]; o.push(V(e.x + (e.x - f.x) * .8, e.y + (e.y - f.y) * .8 - .015, e.z)); return o; }); return W; };
  const airPts = l => { const { a, b } = l, o = []; for (let i = 0; i <= 16; i++) { const q = i / 16; o.push([a[0] + (b[0] - a[0]) * (1 - (1 - q) ** 1.7), a[1] + (b[1] - a[1]) * q ** 1.5]); } return o; };

  // ------------------------------------------------------------------ the open book
  const BOARD = {
    spread(B, g, M, bx) {
      const P = M.paper, K = Math.min(300, 2300 / bx.h), x0 = bx.L - .12, x1 = bx.R + .12, y0 = bx.bot - .1, y1 = bx.top + .12, w = x1 - x0, h = y1 - y0;
      const leaf = (tex, X0, X1, z) => { const s = new THREE.Shape(), N = 46, e = .022; const J = () => (rnd() - .5) * e; s.moveTo(X0, y0); for (let i = 1; i <= N; i++) s.lineTo(X0 + (X1 - X0) * i / N, y0 + J()); for (let i = 1; i <= N; i++) s.lineTo(X1 + J(), y0 + h * i / N); for (let i = 1; i <= N; i++) s.lineTo(X1 - (X1 - X0) * i / N, y1 + J()); for (let i = 1; i < N; i++) s.lineTo(X0 + J(), y1 - h * i / N); s.closePath(); const q = new THREE.ExtrudeGeometry(s, { depth: .03, bevelEnabled: false }), u = q.attributes.uv, p = q.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, (p.getX(i) - X0) / (X1 - X0), (p.getY(i) - y0) / h); const m = hatch('#ffffff', P.ink, { map: tex, k: 20, lo: .3, hi: .82, deep: P.night ? .62 : .84, line: false }); g.add(mesh(q, m, 0, 0, z)); };
      const mk = (X0, draw, gut) => { const k = gut || innerWidth > innerHeight ? K : 50; return canvasTex(Math.round(w * k), Math.round(h * k), (c, W, H) => { paper(c, W, H, P, gut); draw(penOn(c, k, X0, y1, P.ink), c); }); };
      const names = Object.values(B.nodes), right = mk(x0, (p, c) => this.sheet(p, c, B, P, bx, names), true);
      leaf(right, x0, x1, -.03); const lx = x0 - w - .02; leaf(mk(lx, (p, c) => this.verso(p, c, B, P, lx, x0, y0, y1, names), false), lx, x0 - .02, -.03);
      for (let i = 1; i <= 4; i++) g.add(box(w * 2 + .04, h - .02 * i, .035, i % 2 ? M.edge : M.edge2, (lx + x1) / 2 + i * .012, (y0 + y1) / 2 - i * .012, -.045 - i * .036, .01)); g.add(box(w * 2 + .3, h + .3, .12, M.leather, (lx + x1) / 2, (y0 + y1) / 2 - .03, -.27, .08));
      // on the desk: ink and a quill
      const D = new THREE.Group(); g.add(D); const ix = x1 + 1.05, iy = y1 - 1.5; D.position.z = -.5; D.add(mesh(lathe([[0, 0], [.42, 0], [.46, .08], [.44, .34], [.2, .46], [.18, .62], [.25, .66], [.17, .66], [.15, .5]], 36).rotateX(Math.PI / 2), M.pot, ix, iy, 0)); D.add(mesh(new THREE.CircleGeometry(.16, 24), M.black, ix, iy, .56, false));
      const q = new THREE.Group(); q.position.set(ix + .02, iy - .75, .3); q.rotation.set(.12, .1, -.5); D.add(q); const f = new THREE.Shape(); f.moveTo(0, -1.2); f.quadraticCurveTo(-.34, -.4, -.16, .9); f.quadraticCurveTo(-.02, 1.5, .18, 1.75); f.quadraticCurveTo(.3, .8, .16, -.2); f.quadraticCurveTo(.1, -.8, 0, -1.2); q.add(mesh(new THREE.ExtrudeGeometry(f, { depth: .015, bevelThickness: .01, bevelSize: .01, bevelSegments: 1 }), M.quill)); q.add(mesh(new THREE.CylinderGeometry(.03, .012, 3.4, 8), M.edge, .02, -.35, .03)); q.position.y -= .8;
    },
    sheet(p, c, B, P, bx, nodes) {
      const { L, R: Rr, top, bot, cx, cy } = bx, hw = Math.min(bx.w, bx.h) / 2;
      p.colour(P.ink); for (let k = 0; k < 3; k++) p.arc(cx, cy, hw * (.62 + k * .3), 0, TAU, .006, .16, .004); p.line([[L, bot], [Rr, top]], .006, .14, .004); p.line([[Rr, bot], [L, top]], .006, .14, .004); p.line([[cx, bot], [cx, top]], .006, .18, .004);
      for (let y = bot + .2; y < top - .1; y += .2) p.line([[L - .03, y], [L + (Math.round((y - bot) / .2) % 5 ? .05 : .12), y]], .008, .45, .003);
      for (const n of [...nodes]) { p.line([[n.x, top], [n.x, bot]], .005, .13, .004); const ox = n.type === 'lever' ? .3 : 0; p.arc(n.x + ox, n.y + .03, .66, 0, TAU, .01, .5, .008); p.arc(n.x + ox, n.y + .03, .7, .3, 2.2, .007, .35, .01); p.hatch(n.x + ox, n.y + .03, .65, 22, .13); if (n.type === 'vane') for (const s of [-1, 1]) { for (let i = -3; i <= 3; i++) { const a = (s < 0 ? Math.PI : 0) + i * .16; p.line([[n.x + Math.cos(a) * .7, n.y + .04 + Math.sin(a) * .7], [n.x + Math.cos(a) * (i % 3 ? .75 : .8), n.y + .04 + Math.sin(a) * (i % 3 ? .75 : .8)]], .008, .55, .003); } } }
      for (const l of B.links) { if (!l.pts) { const o = airPts(l); p.colour(P.chalk); p.dots(o, .017, .11, .85); const a = o[13], b = o[14]; p.arrow(b[0], b[1], Math.atan2(b[1] - a[1], b[0] - a[0]), .1, .014, .85); } else { p.colour(P.ink); for (const s of [-.2, -.26]) p.line(l.pts.filter((_, i) => i % 3 === 0 || i === l.pts.length - 1).map(q => [q[0], q[1] + s]), .008, .4, .008); } }
      p.colour(P.ink); B.tubes.forEach(t => { p.line([[t.x - .4, t.base - .1], [t.x + .4, t.base - .1]], .012, .7); for (let i = 0; i < 8; i++) p.line([[t.x - .38 + i * .1, t.base - .1], [t.x - .45 + i * .1, t.base - .2]], .007, .5, .003); p.line([[t.x - .41, t.base], [t.x - .41, t.mouth]], .009, .5); p.line([[t.x + .41, t.base], [t.x + .41, t.mouth]], .009, .5); });
      // notes go wherever the machine has left room
      const busy = []; const add = (x, y, r) => busy.push([x, y, r]); nodes.forEach(n => { add(n.x, n.y, .74); if (n.type === 'dye') add(n.x + .55, n.y + .15, .26); if (n.type === 'sieve') add(n.x + (n.side === 'l' ? .55 : -.55), n.y + .65, .26); if (n.type === 'vane') add(n.x, n.y - .62, .26); if (n.type === 'kiln') add(n.x + .8, n.y - .4, .3); }); B.inlets.forEach(n => { add(n.x, n.y, .55); add(n.x, n.y + .4, .45); }); B.tubes.forEach(t => { for (let y = t.base; y < t.mouth + .3; y += .25) add(t.x, y, .42); }); B.links.forEach(l => (l.pts || airPts(l)).forEach(q => add(q[0], q[1], l.pts ? .25 : .1))); nodes.forEach(n => n.pulls?.forEach(v => { const t = B.nodes[v]; for (let i = 0; i <= 10; i++) add(n.x + .42 + (t.x - n.x - .42) * i / 10, n.y + (t.y - n.y) * i / 10 + .1, .12); }));
      const clash = (x, y, w, h) => { let s = 0; for (const [a, b, r] of busy) { const dx = Math.max(x - a, 0, a - x - w), dy = Math.max(y - h - b, 0, b - y), d = Math.hypot(dx, dy); if (d < r) s += (r - d) * (r - d) * 40 + .4; } return s; };
      const seen = {}; const rare = { vane: 5, sieve: 1 }; for (const n of [...nodes].sort((a, b) => (rare[a.type] || 0) - (rare[b.type] || 0))) { if ((seen[n.type] = (seen[n.type] || 0) + 1) > 2) continue; const src = NOTES[n.type], list = typeof src === 'function' ? src(COLORS[n.c].name) : src, lines = list[(B.no + seen[n.type]) % list.length].split('\n'); let best = null;
        for (const size of [.135, .115, .1]) { const w = Math.max(...lines.map(s => p.width(s, size))), h = size * 1.75 * lines.length; for (let i = 0; i < 900; i++) { const x = L + .12 + rnd() * Math.max(0, bx.w - w - .24), y = bot + h + .06 + rnd() * (bx.h - h - .3), far = Math.hypot(x + w / 2 - n.x, y - h / 2 - n.y), other = nodes.reduce((m, q) => q === n ? m : Math.min(m, Math.hypot(x + w / 2 - q.x, y - h / 2 - q.y)), 9), s = clash(x, y, w, h) * 3 + far * .35 + Math.max(0, far - other) * .5; if (far < 2.3 && (!best || s < best.s)) best = { x, y, w, h, s, size, c: clash(x, y, w, h) }; } if (best && best.c < .02) break; }
        if (!best || best.c > 1.3) continue; const { x, y, w, h, size } = best; p.colour(P.ink); lines.forEach((s, i) => p.text(s, x, y - size * 1.1 - i * size * 1.75, size, { rot: 0 })); for (let i = 0; i <= 6; i++) for (let j = 0; j <= 2; j++) add(x + w * i / 6, y - h * j / 2, .14);
        const ex = clamp(n.x, x, x + w), ey = n.y > y ? y + .02 : n.y < y - h ? y - h - .02 : y - h / 2, a = Math.atan2(ey - n.y, ex - n.x), tx = n.x + Math.cos(a) * .72, ty = n.y + Math.sin(a) * .72, dd = Math.hypot(tx - ex, ty - ey); if (dd > .14 && dd < 1.6) { const mx = (ex + tx) / 2 - (ty - ey) * .18, my = (ey + ty) / 2 + (tx - ex) * .18, o = []; for (let i = 0; i <= 10; i++) { const t = i / 10; o.push([ex * (1 - t) ** 2 + 2 * mx * t * (1 - t) + tx * t * t, ey * (1 - t) ** 2 + 2 * my * t * (1 - t) + ty * t * t]); } p.line(o, .009, .7, .004); p.arrow(tx, ty, Math.atan2(ty - my, tx - mx), .07, .01, .75); } }
    },
    verso(p, c, B, P, x0, x1, y0, y1, nodes) { // the facing page: studies, sums and second thoughts
      if (B.title) return; const w = x1 - x0, cx = x0 + w * .52; p.colour(P.ink); p.text(B.L.name, cx, y1 - .62, .27, { align: 'center' }); p.line([[cx - w * .3, y1 - .78], [cx + w * .3, y1 - .75]], .012, .6);
      const gear = (x, y, r, n) => { p.arc(x, y, r * .82, 0, TAU, .013, .8); p.arc(x, y, r * .2, 0, TAU, .013, .8); p.arc(x, y, r * .7, 0, TAU, .007, .5); const o = []; for (let i = 0; i <= n; i++) { const a = i / n * TAU; for (const [q, e] of [[0, .84], [.25, 1], [.55, 1], [.8, .84]]) o.push([x + Math.cos(a + q * TAU / n) * r * e, y + Math.sin(a + q * TAU / n) * r * e]); } p.line(o, .013, .85, .006); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .2; for (const s of [-.05, .05]) p.line([[x + Math.cos(a + s * 3) * r * .2, y + Math.sin(a + s * 3) * r * .2], [x + Math.cos(a + s) * r * .7, y + Math.sin(a + s) * r * .7]], .009, .7); } p.hatch(x + r * .1, y - r * .1, r * .66, 20, .2); p.line([[x - r * 1.25, y], [x + r * 1.25, y]], .006, .3); p.line([[x, y - r * 1.25], [x, y + r * 1.25]], .006, .3); };
      const gy = y1 - 2.05; gear(cx + .35, gy, .85, 18); gear(cx - .82, gy - .48, .44, 10); p.text('a', cx + .28, gy - .05, .16); p.text('b', cx - .88, gy - .52, .14); p.text('for every turn of  b,  a  takes', cx, gy - 1.25, .115, { align: 'center' }); p.text('its time. So do I.', cx, gy - 1.46, .115, { align: 'center' });
      const sy = gy - 2.5, a0 = .42; for (let i = 0; i < 9; i++) { const t = i / 8, sx = cx - 1.25 + t * 2.3, yy = sy - .5 + t * 2.3 * Math.tan(a0) * .55; const o = []; for (let j = 0; j <= 16; j++) { const q = j / 16 * TAU; o.push([sx + Math.cos(q) * .12 + Math.sin(q) * .1, yy + Math.sin(q) * .3]); } p.line(o, .011, .75, .006); } p.line([[cx - 1.5, sy - .62], [cx + 1.4, sy + .87 * .75]], .016, .85); p.line([[cx - 1.55, sy - .85], [cx + 1.4, sy - .85]], .012, .6); for (let i = 0; i < 16; i++) p.arc(cx - 1.45 + i * .18, sy - .9, .09, .2, 2.9, .008, .45, .004); p.text('marbles, unlike water,', cx - .1, sy - 1.2, .115, { align: 'center' }); p.text('will not go up again', cx - .1, sy - 1.41, .115, { align: 'center' });
      p.colour(P.chalk); if (y1 - y0 > 6.2) { const ty = y0 + .75; for (let i = 0; i < 3; i++) p.text(['the glasses fill from below', 'every colour in its order', 'nothing here is lost, only early'][i], cx, ty - i * .21, .1, { align: 'center', mirror: true, a: .6 }); }
    },
  };

  function mats(i) {
      const P = PAPER[i], ink = P.night ? '#241a12' : P.ink, W = hatch(P.wood, ink, { k: 34 }), W2 = hatch(P.dark, ink, { k: 34 }), gold = pbr('#ffc65a', { metalness: 1, roughness: .28, envMapIntensity: 2.8, emissive: '#b06a10', emissiveIntensity: .2 });
      return { paper: P, wood: W, wood2: W2, gear: hatch(P.night ? '#8d8272' : P.page, ink, { k: 40 }), gear2: W2, metal: gold, accent: hatch(P.chalk, ink, { k: 34 }), leather: hatch('#5e3320', '#1b0d06', { k: 16, line: false }), edge: hatch('#efe2c4', ink, { line: false }), edge2: hatch('#cdb88c', ink, { line: false }), quill: hatch('#f4efe4', '#4a3a2c', { k: 26 }), pot: pbr('#23343b', { roughness: .15, clearcoat: 1 }), black: pbr('#0b0a10', { roughness: .08, clearcoat: 1 }), brick: hatch('#c4643e', ink, { k: 34 }), brick2: hatch('#a94f30', ink, { k: 34 }), soot: hatch('#4b3a2e', ink), flame: [new THREE.MeshBasicMaterial({ color: '#ff7a1c' }), new THREE.MeshBasicMaterial({ color: '#ffc043' })], glass: glassMat(), col: perColour(c => hatch(c.hex, ink, { k: 34 })), colGlass: perColour(c => pbr(c.hex, { roughness: .1, transparent: true, opacity: .8, clearcoat: 1, emissive: c.hex, emissiveIntensity: .12 })), pip: new THREE.MeshBasicMaterial({ color: '#fff' }), pipOn: P.chalk, pipOff: P.wash, funnel: gold, plate: hatch(P.night ? '#6a655d' : '#f6ecd2', ink, { k: 30 }), base: W, cord: hatch(P.chalk, ink, { line: false }), bead: gold, tray: W2, trayIn: W, wall: null, line: ink };
  }
  function drawDesk(g, w, h) {
    const a = '#4b2f1c', b = '#2c190d', l = '#6a4629'; g.fillStyle = a; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 4; k++) { const y0 = k * h / 4; g.fillStyle = [a, l, a, b][k] + '66'; g.fillRect(0, y0, w, h / 4); for (let i = 0; i < 70; i++) { const y = y0 + rnd() * h / 4, m = rnd() * 9, f = 1 + (rnd() * 3 | 0); g.strokeStyle = (rnd() < .6 ? b : l) + (rnd() < .3 ? '88' : '44'); g.lineWidth = .6 + rnd() * 2.2; g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x / w * TAU * f + i) * m * .5); g.stroke(); } g.fillStyle = '#00000088'; g.fillRect(0, y0, w, 3); }
  }
  function wall() { const t = canvasTex(1024, 1024, drawDesk); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 5); return new THREE.MeshStandardMaterial({ map: t, roughness: .62 }); }
  // the desk and the six papers again, as pictures for the level screen
  function pictures() {
    const url = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return `url(${c.toDataURL('image/jpeg', .86)})`; };
    return { desk: url(1024, 1024, drawDesk), papers: PAPER.map(P => ({ ...P, url: url(520, 800, (g, w, h) => { paper(g, w, h, P, true); const p = penOn(g, 100, 0, 8, P.ink); for (let k = 0; k < 3; k++) p.arc(2.6, 3.6, 1.6 + k * .8, 0, TAU, .008, .2, .01); p.line([[0, 0], [5.2, 8]], .008, .16); p.line([[5.2, 0], [0, 8]], .008, .16); }) })) };
  }

  // ------------------------------------------------------------------ assembling a level
  function build(B, ci) {
    texs.splice(0).forEach(t => t.dispose()); const g = G3.board, M = mats(ci); G3.M = M; G3.night = !!M.paper.night; seed = 97 + B.no * 7919;
    const top = .95, bot = B.bottom - .42, L = Math.min(-1.5, B.minX - .76), Rr = Math.max(1.5, B.maxX + .76), bx = { top, bot, L, R: Rr, w: Rr - L, h: top - bot, cx: (L + Rr) / 2, cy: (top + bot) / 2 };
    B.box = bx; G3.renderer.toneMappingExposure = 1; G3.sun.intensity = 2.7; G3.renderer.setClearColor('#23140c');
    g.add(mesh(new THREE.PlaneGeometry(70, 50), wall(), bx.cx, bx.cy, -.64, false)); BOARD.spread(B, g, M, bx);
    for (const l of B.links) if (l.pts) {
      if (l.kind === 'rail') { const W = layRails(l); for (const p of W) { g.add(mesh(tube(p, .03, 60), M.metal)); for (const e of [p[0], p[p.length - 1]]) g.add(mesh(new THREE.SphereGeometry(.045, 12, 8), M.metal, e.x, e.y, e.z)); }
        const cv = W.map(p => new THREE.CatmullRomCurve3(p)), len = cv[0].getLength(), nt = Math.max(2, Math.round(len / .24)); for (let i = 0; i <= nt; i++) { const a = cv[0].getPointAt(i / nt), b = cv[1].getPointAt(i / nt); g.add(zcyl(.02, a.z - .03, b.z + .03, M.wood2, a.x, a.y - .035)); }
        for (const f of len > 1.1 ? [.2, .8] : [.55]) { const a = cv[0].getPointAt(f), b = cv[1].getPointAt(f); g.add(zcyl(.032, 0, b.z, M.wood2, a.x, a.y - .06)); g.add(mesh(pillZ(.085, .05, .01), M.metal, a.x, a.y - .06, 0, false)); }
      } else { const c = new THREE.CatmullRomCurve3(l.pts.map(p => V(p[0], p[1], ZM + (l.humps ? liftAt(l, ...p) : 0)))), t = mesh(new THREE.TubeGeometry(c, 70, R + .055, 24, false), M.glass, 0, 0, 0, false, false); t.renderOrder = 5; g.add(t); for (const f of [0, .5, 1]) { const p = c.getPointAt(f), r = mesh(new THREE.TorusGeometry(R + .06, .035, 12, 40), M.metal, p.x, p.y, p.z); r.quaternion.setFromUnitVectors(V(0, 0, 1), c.getTangentAt(f)); g.add(r); if (f === .5) g.add(zcyl(.03, 0, p.z - R, M.metal, p.x, p.y)); } }
    }
    const cords = []; for (const n of Object.values(B.nodes)) if (n.type === 'lever') for (const v of n.pulls) { const t = B.nodes[v], a = V(n.x + .42, n.y + .02, .16), b = V(t.x, t.y + .04, .16), mid = a.clone().lerp(b, .5), s = Math.sign(b.x - a.x) || 1; mid.x += (a.y - b.y) * .18 * s; mid.y += .18; const cv = new THREE.QuadraticBezierCurve3(a, mid, b);
      { const N = 90, r = [[], []]; for (let i = 0; i <= N; i++) { const p = cv.getPointAt(i / N), q = i * .75; for (const k of [0, 1]) r[k].push(V(p.x + Math.cos(q + k * Math.PI) * .02, p.y + Math.sin(q + k * Math.PI) * .02, p.z + Math.sin(q + k * Math.PI) * .014)); } for (const o of r) g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(o), 260, .018, 5), M.cord)); }
      const bead = mesh(new THREE.SphereGeometry(.085, 16, 12), M.bead); g.add(bead); cords.push({ cv, bead, from: n.id, to: v }); g.add(mesh(new THREE.TorusGeometry(.66, .026, 10, 60), M.cord, t.x, t.y + .04, .06, false)); }
    const parts = {}; for (const n of Object.values(B.nodes)) { const q = new THREE.Group(); q.position.set(n.x, n.y, 0); g.add(q); parts[n.id] = { ...MACHINES[n.type](n, M, q), log: [], n }; }
    const inlets = B.inlets.map(i => { const q = new THREE.Group(); q.position.set(i.x, i.y, ZM); g.add(q); q.add(mesh(lathe([[.25, -.34], [.285, -.34], [.29, -.2], [.33, -.02], [.44, .19], [.47, .235], [.43, .25], [.4, .21], [.265, -.1], [.25, -.34]], 48), M.funnel)); q.add(ringY(.45, .035, M.metal, 0, .235, 0)); q.add(ringY(.3, .03, M.wood2, 0, -.18, 0)); q.add(zcyl(.05, -ZM, -.2, M.metal, 0, -.12)); q.add(box(.24, .3, .08, M.wood, 0, -.05, -ZM + .04, .04));
      const ring = mesh(new THREE.RingGeometry(.53, .585, 64), new THREE.MeshBasicMaterial({ color: M.paper.chalk, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), 0, .02, .5, false, false); ring.renderOrder = 8; q.add(ring); return { ...i, g: q, ring }; });
    const tubes = B.tubes.map(t => { const q = new THREE.Group(); q.position.set(t.x, t.base, 0); g.add(q); const H = t.h; q.add(mesh(slabGeo(.7, H + .26, 0.03, .06, .02), M.plate, 0, H / 2 - .02, 0));
      const discs = [...t.want].map((k, i) => { const y = .08 + R + i * 2 * R, d = mesh(pillZ(.205, .05, .015), M.col[k], 0, y, .05, false); q.add(d); q.add(glyphPlate(k, 0, y, .11, .26)); const tab = mesh(slabGeo(.08, .3, .036, .1, .02), M.col[k], -.325, y, .04, false); q.add(tab); return { d, tab, y }; });
      const gl = mesh(new THREE.CylinderGeometry(R + .045, R + .045, H, 40, 1, true), M.glass, 0, H / 2, ZM, false, false); gl.renderOrder = 5; q.add(gl); q.add(ringY(R + .05, .03, M.metal, 0, H, ZM)); q.add(mesh(new THREE.CylinderGeometry(R + .075, R + .1, .12, 40), M.base, 0, -.01, ZM)); q.add(ringY(R + .085, .018, M.metal, 0, .03, ZM)); q.add(zcyl(.05, 0, ZM - R, M.metal, 0, 0)); return { ...t, g: q, discs }; });
    outline(g, M.line);
    const s = G3.sun, rad = Math.hypot(bx.w, bx.h) / 2 + 2.6; s.target.position.set(bx.cx, bx.cy - .4, 0); s.position.copy(s.target.position).addScaledVector(V(-.36, .55, .754).normalize(), 18); Object.assign(s.shadow.camera, { left: -rad, right: rad, top: rad, bottom: -rad, near: 4, far: 34 }); s.shadow.camera.updateProjectionMatrix(); s.target.updateMatrixWorld();
    return { B, M, parts, inlets, tubes, cords };
  }
  return { build, pictures };
}
