// Puts the place, the bridge and the traffic on the screen, and moves the camera. It reads the
// game's state and never changes it.
import { T, air, carve, clamp, lerp } from './kit.js';
import { World, HALF } from './world.js';
import { Bridge, heat } from './bridge.js';
import { Ride, boat } from './rides.js';
import { Marks, Bits } from './marks.js';

const V = new T.Vector3(), W = new T.Vector3(), PLANE = new T.Plane(new T.Vector3(0, 0, 1), -HALF), RAY = new T.Raycaster();

export class View {
  constructor(canvas) {
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); Pace.three(T); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1.02; carve(r);
    this.cam = new T.PerspectiveCamera(26, 1, 1, 900); this.mirrorCam = new T.PerspectiveCamera(); this.mirror = new T.WebGLRenderTarget(16, 16, { type: T.HalfFloatType, samples: 0 }); this.t = 0; this.calm = false; this.slow = 0; Pace.on(() => this.size());
    this.eye = { x: 0, y: 0, z: 0, yaw: 0, pitch: .1, dist: 40 }; this.goal = { ...this.eye }; this.inset = { t: 0, b: 0, l: 0, r: 0 }; this.shake = 0; this.size();
  }
  size() { const w = innerWidth, h = innerHeight; this.w = w; this.h = h; this.r.setPixelRatio(this.dpr = Pace.dpr(2.5)); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w < h ? 34 : 27; const k = this.dpr * .5; this.mirror.setSize(Math.max(8, w * k | 0), Math.max(8, h * k | 0)); if (this.world?.snow) this.world.snow.material.uniforms.px.value = this.dpr; }

  open(level) {
    this.close(); this.level = level; this.scene = new T.Scene(); this.world = new World(level, { fine: Math.min(innerWidth, innerHeight) < 560 ? .7 : 1 }); this.scene.add(this.world.root);
    // What metal and paint reflect: this place's own sky.
    const pm = new T.PMREMGenerator(this.r), s = new T.Scene(), dome = this.world.dome; s.add(dome); this.env = pm.fromScene(s, .02, .1, 10); this.world.root.add(dome); pm.dispose(); this.scene.environment = this.env.texture; this.scene.environmentIntensity = this.world.p.night ? .8 : .75;
    const rail = level.rides.includes('train'); this.bridge = new Bridge(level.region, rail); this.marks = new Marks(); this.bits = new Bits(); this.marks.channels(level); this.overlay = this.marks.root; this.scene.add(this.bridge.root, this.bits.root, this.overlay); this.rides = [];
    this.boats = level.boats.map((b) => { const m = boat(b.w, b.h - level.water, this.world.p.night); m.position.set(b.x, level.water, -19); this.scene.add(m); return m; }); this.sail = 0; this.r.shadowMap.autoUpdate = false; this.fresh = 3; this.compiled = false;
    this.world.waterU.mirror.value = this.mirror.texture; if (this.world.snow) this.world.snow.material.uniforms.px.value = this.dpr;
  }
  close() { if (!this.world) return; this.world.dispose(); this.bridge.dispose(); this.marks.dispose(); this.bits.dispose(); for (const b of this.boats) { b.geometry.dispose(); b.material.dispose(); } this.env.dispose(); this.world = null; }

  // Put this drive's vehicles on the road, or take them away.
  traffic(sim) { for (const q of this.rides) this.scene.remove(q.root); this.rides = sim ? sim.rides.map((q, i) => { const o = new Ride(q.kind, i); o.beam.visible = !!this.world.p.night; this.scene.add(o.root); o.pose(q); return o; }) : []; if (!sim) this.sail = 0; this.fresh = 2; }
  drive(sim, design) { this.bridge.drive(sim, design); sim.rides.forEach((q, i) => this.rides[i]?.pose(q)); this.fresh = 2; }
  heat(on) { heat.uHeat.value = on; }

  // ---------------------------------------------------------------- camera

  // Look at (x, y) on the bridge from `dist` away. Insets keep the subject clear of the buttons.
  place(e) {
    const c = this.cam, cy = Math.cos(e.pitch), i = this.inset; const px = (i.l - i.r) / 2, py = (i.t - i.b) / 2; c.setViewOffset(this.w, this.h, -px, -py, this.w, this.h);
    V.set(e.x + Math.sin(e.yaw) * cy * e.dist, e.y + Math.sin(e.pitch) * e.dist, (e.z || 0) + Math.cos(e.yaw) * cy * e.dist); V.y = Math.max(V.y, this.level.water + 1.2); const s = this.calm ? 0 : this.shake; if (s > .001) { V.x += Math.sin(this.t * 61) * s * .16; V.y += Math.sin(this.t * 47 + 1) * s * .16; }
    c.position.copy(V); c.lookAt(e.x, e.y, e.z || 0); c.updateMatrixWorld(); c.updateProjectionMatrix();
  }
  // The distance from which a box of w by h fits between the insets.
  fit(w, h) { const i = this.inset, t = Math.tan(this.cam.fov * Math.PI / 360) * 2, vh = this.h - i.t - i.b, vw = this.w - i.l - i.r; return Math.max(h / t * this.h / vh, w / t * this.h / vw); }
  toPlane(px, py) { RAY.setFromCamera(new T.Vector2(px / this.w * 2 - 1, 1 - py / this.h * 2), this.cam); return RAY.ray.intersectPlane(PLANE, W) ? [W.x, W.y] : null; }
  toScreen(x, y, z = HALF) { V.set(x, y, z).project(this.cam); return [(V.x + 1) / 2 * this.w, (1 - V.y) / 2 * this.h]; }

  reflect() {
    const w = this.world.water, y = this.level.water, c = this.cam, m = this.mirrorCam; if (Pace.light) { this.world.waterU.mirrorOn.value = 0; return; }
    m.position.set(c.position.x, 2 * y - c.position.y, c.position.z); m.up.set(0, -1, 0); c.getWorldDirection(V); m.lookAt(m.position.x + V.x, m.position.y - V.y, m.position.z + V.z); m.projectionMatrix.copy(c.projectionMatrix); m.updateMatrixWorld(); m.matrixWorldInverse.copy(m.matrixWorld).invert();
    this.world.waterU.mirrorM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    // Cut off everything below the water.
    const p = new T.Plane(new T.Vector3(0, 1, 0), -y + .02).applyMatrix4(m.matrixWorldInverse), k = new T.Vector4(p.normal.x, p.normal.y, p.normal.z, p.constant), P = m.projectionMatrix, e = P.elements, q = new T.Vector4((Math.sign(k.x) + e[8]) / e[0], (Math.sign(k.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); k.multiplyScalar(2 / k.dot(q)); e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w; m.projectionMatrixInverse.copy(P).invert();
    const r = this.r; const lay = this.overlay.visible; w.visible = false; this.overlay.visible = false; r.setRenderTarget(this.mirror); r.clear(); r.render(this.scene, m); r.setRenderTarget(null); w.visible = true; this.overlay.visible = lay; this.world.waterU.mirrorOn.value = 1;
  }
  draw(dt) {
    this.t += dt; this.shake *= Math.exp(-dt * 5); heat.uPulse.value = .5 + .5 * Math.sin(this.t * 6); this.world.tick(this.t); this.bits.tick(dt * (1 - this.slow), this.level.water);
    // The boats wait upstream, and pass beneath during a drive.
    if (this.boats.length) { const out = this.sail > 0; if (out) this.sail += dt; for (const [i, b] of this.boats.entries()) { const z = -19 + Math.max(0, this.sail - i * 1.2) * 3.1; b.position.z = z; b.position.x = this.level.boats[i].x + (this.level.boats[i].x - this.eye.x) * 19 / this.eye.dist * Math.max(0, 1 - this.sail / 4); /* seen in their channel from where the builder stands */ b.position.y = this.level.water + Math.sin(this.t * .9 + i) * .07; b.rotation.z = Math.sin(this.t * .7 + i * 2) * .012; if (out && z < 40) this.fresh = 1; b.visible = z < 34; } }
    this.place(this.eye); if (this.fresh > 0 && !(Pace.light && (this.odd = !this.odd))) { this.r.shadowMap.needsUpdate = true; this.fresh--; } this.world.dome.position.copy(this.cam.position); this.reflect(); this.r.render(this.scene, this.cam);
  }
  // Ease the camera towards where it is wanted.
  ease(dt, k = 4) { const e = this.eye, g = this.goal, f = 1 - Math.exp(-dt * k); for (const q of ['x', 'y', 'z', 'yaw', 'pitch', 'dist']) e[q] += (g[q] - e[q]) * f; }
}
