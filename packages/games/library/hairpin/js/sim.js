// The racing itself, with nothing about drawing or sound, so it also runs in Node for tests.
// Units are metres and seconds. x and z are the ground, y is up; an angle of 0 points along +x.
export const DT = 1 / 120;
const { PI, abs, sign, min, max, hypot, sin, cos, atan2, sqrt, exp, round, floor } = Math;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const wrap = (a) => { a = (a + PI) % (2 * PI); return a < 0 ? a + PI : a - PI; };
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const HALF = 6.6, VERGE = 3.6, WALL = HALF + VERGE; // half the road, then grass to the barrier
const G = 27;

// ---- a circuit, from corners to samples about 2 m apart
export function buildTrack(def) {
  const V = def.mirror ? def.v.map(([x, ...r]) => [-x, ...r]) : def.v, n = V.length, arcs = [];
  for (let i = 0; i < n; i++) {
    const [ax, az] = V[(i + n - 1) % n], [bx, bz, br, bh] = V[i], [cx, cz] = V[(i + 1) % n];
    let ux = bx - ax, uz = bz - az, vx = cx - bx, vz = cz - bz; const ul = hypot(ux, uz), vl = hypot(vx, vz);
    ux /= ul; uz /= ul; vx /= vl; vz /= vl;
    const turn = atan2(ux * vz - uz * vx, ux * vx + uz * vz), t = br * Math.tan(abs(turn) / 2);
    arcs.push({ x: bx * 10, z: bz * 10, ux, uz, turn, r: br * 10, t: t * 10, len: ul * 10, h: bh });
  }
  const P = [], edges = []; let warn = '', s = 0;
  const add = (x, z) => { const q = P[P.length - 1]; if (q) s += hypot(x - q[0], z - q[1]); P.push([x, z, s]); };
  for (let i = 0; i < n; i++) {
    const a = arcs[(i + n - 1) % n], b = arcs[i], len = b.len - a.t - b.t;
    if (len < 0) warn += ` edge ${i} short by ${(-len).toFixed(0)}m;`;
    const x0 = a.x + b.ux * a.t, z0 = a.z + b.uz * a.t, k = max(1, round(len / 1)), s0 = s;
    for (let j = 0; j < k; j++) add(x0 + b.ux * max(0, len) * j / k, z0 + b.uz * max(0, len) * j / k);
    edges.push([s0, s]);
    const bx = b.x - b.ux * b.t, bz = b.z - b.uz * b.t, sg = sign(b.turn), ox = bx - b.uz * b.r * sg, oz = bz + b.ux * b.r * sg, m = max(2, round(b.r * abs(b.turn))), a0 = atan2(bz - oz, bx - ox);
    b.s = s + b.r * abs(b.turn) / 2;
    for (let j = 0; j < m; j++) add(ox + cos(a0 + b.turn * j / m) * b.r, oz + sin(a0 + b.turn * j / m) * b.r);
  }
  let L = s + hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]);
  // the start line sits 60% along the first edge
  const shift = edges[0][0] + (edges[0][1] - edges[0][0]) * .6, N = round(L / 2), ds = L / N;
  let x = new Float64Array(N), y = new Float64Array(N), z = new Float64Array(N);
  { let j = 0; for (let i = 0; i < N; i++) { const q = (i * ds + shift) % L; if (i && q < ((i - 1) * ds + shift) % L) j = 0; while (j < P.length - 1 && P[j + 1][2] <= q) j++; const a = P[j], b = P[(j + 1) % P.length], e = (j === P.length - 1 ? L : b[2]) - a[2], f = e ? (q - a[2]) / e : 0; x[i] = a[0] + (b[0] - a[0]) * f; z[i] = a[1] + (b[1] - a[1]) * f; } }
  const ring = (a, it, k = .25) => { let b = new Float64Array(N); while (it--) { for (let i = 0; i < N; i++) b[i] = a[i] + k * (a[(i + 1) % N] + a[(i + N - 1) % N] - 2 * a[i]); [a, b] = [b, a]; } return a; };
  x = ring(x, 14); z = ring(z, 14);
  const at = (q) => ((q - shift) % L + L) % L / ds;
  { const K = arcs.map((a) => [at(a.s), a.h]).sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < N; i++) { let k = K.findIndex((q) => q[0] > i); if (k < 0) k = 0; const b = K[k], a = K[(k + K.length - 1) % K.length], w = (b[0] - a[0] + N) % N || N, f = ((i - a[0] + N) % N) / w; y[i] = a[1] + (b[1] - a[1]) * f * f * (3 - 2 * f); } }
  y = ring(y, 60);
  const on = (e, f) => at(edges[e][0] + (edges[e][1] - edges[e][0]) * f);
  const jumps = (def.jumps || []).map(([e, f]) => { const i = round(on(e, f)); for (let k = -9; k <= 0; k++) y[(i + k + N) % N] += 1.9 * ((k + 9) / 9) ** 1.35; return i % N; });
  const pads = (def.pads || []).map(([e, l, f]) => ({ i: round(on(e, f)) % N, l: l * (HALF - 1.8) }));
  const tx = new Float64Array(N), tz = new Float64Array(N), k = new Float64Array(N), th = new Float64Array(N);
  for (let i = 0; i < N; i++) { const a = (i + 1) % N, b = (i + N - 1) % N, dx = x[a] - x[b], dz = z[a] - z[b], l = hypot(dx, dz); tx[i] = dx / l; tz[i] = dz / l; th[i] = atan2(dz, dx); }
  for (let i = 0; i < N; i++) k[i] = wrap(th[(i + 1) % N] - th[(i + N - 1) % N]) / (2 * ds);
  const T = { def, name: def.name, N, ds, L, x, y, z, tx, tz, th, k, jumps, pads, warn };
  // n = (-tz, tx) is to the driver's right (x east, z south); lateral offsets are along it.
  line(T); return T;
}

// The racing line: pull the path straight inside the road, then find how fast it can be driven.
function line(T) {
  const { N, ds, x, z, tx, tz } = T, o = new Float64Array(N), lim = HALF - 1.7;
  const px = (i) => x[i] - tz[i] * o[i], pz = (i) => z[i] + tx[i] * o[i];
  for (const [g, it] of [[14, 60], [8, 120], [4, 160], [2, 80]]) for (let q = 0; q < it; q++) for (let i = 0; i < N; i++) {
    const a = (i + g) % N, b = (i + N - g) % N, mx = (px(a) + px(b)) / 2, mz = (pz(a) + pz(b)) / 2;
    o[i] = clamp(o[i] + .5 * ((mx - px(i)) * -tz[i] + (mz - pz(i)) * tx[i]), -lim, lim);
  }
  const k = new Float64Array(N), v = new Float64Array(N);
  for (let i = 0; i < N; i++) { const a = (i + 3) % N, b = (i + N - 3) % N, h1 = atan2(pz(i) - pz(b), px(i) - px(b)), h2 = atan2(pz(a) - pz(i), px(a) - px(i)); k[i] = wrap(h2 - h1) / (3 * ds); }
  for (let i = 0; i < N; i++) v[i] = min(70, sqrt(31 / max(1e-4, abs(k[i]))));
  const hv = v.slice(); // lv brakes in good time; hv leaves it as late as the brakes allow
  for (const [a, d] of [[v, 17], [hv, 25]]) for (let q = 0; q < 2; q++) for (let i = N - 1; i >= 0; i--) { const n = a[(i + 1) % N]; a[i] = min(a[i], sqrt(n * n + 2 * d * ds)); }
  // An apex is where the line bends hardest: clip it and the car earns boost.
  const apexes = [], w = 14;
  for (let i = 0; i < N; i++) { const a = abs(k[i]); if (a < 1 / 75 || abs(o[i]) < 2.5) continue; let top = true; for (let q = -w; q <= w && top; q++) if (q && (abs(k[(i + q + N) % N]) > a || (abs(k[(i + q + N) % N]) === a && q < 0))) top = false; if (top) apexes.push({ i, l: o[i], side: sign(k[i]) }); }
  T.line = o; T.lk = k; T.lv = v; T.hv = hv; T.apexes = apexes;
}

// ---- cars
export const CARS = [
  { id: 'pip', name: 'Pip', need: 0, speed: 49, accel: 1, grip: 1, brake: 1, about: 'Small, cheerful, forgives everything.' },
  { id: 'dora', name: 'Dorado', need: 5, speed: 49.6, accel: .96, grip: 1.07, brake: 1, about: 'A roadster that would rather take the long way.' },
  { id: 'mule', name: 'Mule', need: 14, speed: 49.4, accel: 1.2, grip: 1.03, brake: 1.05, about: 'A farm truck with a rally engine in it.' },
  { id: 'kite', name: 'Kite', need: 26, speed: 51.8, accel: 1, grip: 1.04, brake: 1.05, about: 'A folded-paper wedge from the future of 1974.' },
  { id: 'wasp', name: 'Wasp', need: 40, speed: 50.6, accel: 1.24, grip: 1.1, brake: 1.1, about: 'Four wheels, a roll cage and no manners.' },
  { id: 'baron', name: 'Baron', need: 56, speed: 53.8, accel: 1.04, grip: 1.06, brake: 1.08, about: 'A grand tourer. It arrives.' },
  { id: 'comet', name: 'Comet', need: 74, speed: 53.6, accel: 1.14, grip: 1.14, brake: 1.16, about: 'A cigar with a number on it.' },
  { id: 'gilt', name: 'Gilded Pip', need: 108, speed: 55, accel: 1.24, grip: 1.16, brake: 1.2, about: 'For someone who has won everything.' },
];
// Parts for a car, three steps of each: speed, pick-up, grip, brakes.
export const PARTS = [['speed', .55], ['accel', .05], ['grip', .018], ['brake', .07]], PRICES = [150, 300, 600];
export const tuned = (car, fit = []) => { const c = { ...car }; PARTS.forEach(([k, v], i) => { c[k] += v * (fit[i] || 0); }); return c; };
// Tyres: grip when new, what they lose by the time they are worn out, and how fast that comes.
export const TYRES = { soft: { grip: 1.07, fade: .17, wear: 1.35 }, medium: { grip: 1.03, fade: .08, wear: 1 }, hard: { grip: 1, fade: .025, wear: .6 } };
// What is on the road at rush hour: slow, wide and in no mood to move.
export const TRAFFIC = ['van', 'tractor', 'bus', 'milk'].map((id) => ({ id, name: '', speed: 49, accel: .8, grip: .9, brake: 1, big: id === 'bus' ? 1.5 : 1.15 }));

export function makeCar(spec, o = {}) {
  return { spec, name: '', ai: false, pace: 1, x: 0, y: 0, z: 0, psi: 0, v: 0, a: 0, w: 0, vy: 0, air: 0, st: 0, i: 0, s: 0, lat: 0, lap: -1, prog: 0,
    tank: 1, boost: 0, kick: 0, slip: 0, wall: 0, offroad: false, out: false, done: 0, place: 0, best: 0, lapT: 0, last: 0, bias: 0, dodge: 0, brake: false, next: 0, clean: 0, scraped: false, load: 0, tyre: null, wear: 0, bog: 0, press: 0, slipup: 0, ...o };
}
export const LEAN = .62; // how much of a bend the steering help takes
export const TANK = 3, BURST = 1.3; // boosts a car can hold, and how long one lasts

export function locate(T, c, all) {
  const { N, ds, x, z } = T; let bi = c.i, bd = 1e18;
  const from = all ? 0 : -6, to = all ? N : 14;
  for (let q = from; q < to; q++) { const i = (c.i + q + N * 2) % N, d = (x[i] - c.x) ** 2 + (z[i] - c.z) ** 2; if (d < bd) { bd = d; bi = i; } }
  const dx = c.x - x[bi], dz = c.z - z[bi], f = clamp(dx * T.tx[bi] + dz * T.tz[bi], -ds, ds);
  c.i = bi; c.s = (bi * ds + f + T.L) % T.L;
}
// Interpolated road at distance s: position, height, heading, slope.
export function road(T, s, o = {}) {
  const u = ((s / T.ds) % T.N + T.N) % T.N, i = floor(u) % T.N, j = (i + 1) % T.N, f = u - floor(u);
  o.i = i; o.x = T.x[i] + (T.x[j] - T.x[i]) * f; o.z = T.z[i] + (T.z[j] - T.z[i]) * f; o.y = T.y[i] + (T.y[j] - T.y[i]) * f;
  o.th = T.th[i] + wrap(T.th[j] - T.th[i]) * f; o.slope = (T.y[j] - T.y[i]) / T.ds; o.k = T.k[i] + (T.k[j] - T.k[i]) * f; return o;
}
const R = {};

// One step of one car. `inp` is { steer: -1..1 (+ is right), brake, boost }. `ev(name, car, value)`.
export function step(T, c, inp, grip, ev) {
  const sp = c.spec, dt = DT, p = c.pace, st0 = inp.steer;
  // help: brakes for the next corner a little earlier than a good driver would
  c.brake = inp.brake || (inp.help && c.v > cornerSpeed(T, c, grip) * .97 + 2 && c.v > 16);
  const rate = abs(st0) > abs(c.st) || st0 * c.st < 0 ? 7 : 11;
  c.st += clamp(st0 - c.st, -rate * dt, rate * dt);
  const ground = c.air === 0, off = abs(c.lat) > HALF + .5; c.offroad = off && ground;
  const v = max(c.v, .1), ty = c.tyre; let g = grip * (off ? .82 : 1);
  if (ty) g *= ty.grip - ty.fade * c.wear * c.wear;
  // weight: on the brakes it sits over the front wheels and the car turns in; under power it lifts off them
  c.load += ((c.brake ? 1 : c.kick > 0 || c.boost > 0 ? -.8 : 0) - c.load) * min(1, dt * 7); const turn = g * (1 + .09 * c.load);
  // tyres only turn the car so fast: the quicker it goes, the wider it runs
  const lim0 = min(v / 7.6, 33 * sp.grip * turn * p / v); let w = c.st * lim0;
  // help: the wheel follows most of the road's bend by itself, and leans away from the barrier
  if (inp.help && ground) { const h = wrap(c.psi - T.th[c.i]); if (cos(h) > .5) { w += T.k[(c.i + 1) % T.N] * v * LEAN * (st0 * T.k[c.i] < 0 ? .5 : 1); const e = abs(c.lat) - (HALF - 1.4), o = h * sign(c.lat); if (e > 0 && o > 0) w -= sign(c.lat) * min(1, e * .5) * o * 5; w = clamp(w, -lim0 * 1.06, lim0 * 1.06); } }
  if (!ground) w *= .3;
  if (ty && ground) c.wear = min(1, c.wear + dt * ty.wear * (.0013 + .0076 * min(1.3, abs(w * v) / 33) ** 2 + (c.brake && v > 12 ? .005 : 0) + (off ? .012 : 0)));
  c.w = w; c.psi = wrap(c.psi + w * dt);
  if (inp.boost && c.tank >= 1 && c.kick <= 0 && ground) { c.tank -= 1; c.kick = BURST; ev('boost', c); }
  c.kick = max(0, c.kick - dt); const boosting = c.kick > 0 || c.boost > 0;

  // speed
  const top = sp.speed * p * (boosting ? 1.25 : 1) * (c.slip > .4 ? 1.07 : 1) * (off ? .56 : 1);
  let a = v < top ? 19 * sp.accel * p * (1 - (v / top) ** 2.2) + (boosting ? 22 : 0) + (c.slip > .4 ? 3 : 0) : -(v - top) * (off ? 2.6 : 1);
  a -= abs(c.st) * v * .13;
  if (c.brake) a = v > 3 ? -31 * sp.brake * min(1.04, g) * (1 - .38 * c.st * c.st) : -v * 4; // turning takes grip from the brakes
  else if (c.bog > 0) { c.bog -= dt; a *= .25; }
  if (!ground) a = -1;
  road(T, c.s, R); if (ground) a -= R.slope * cos(c.psi - R.th) * 11;
  c.a = a; c.v = max(0, c.v + a * dt); c.boost = max(0, c.boost - dt);

  c.x += cos(c.psi) * c.v * dt; c.z += sin(c.psi) * c.v * dt;
  const i0 = c.i, s0 = c.s; locate(T, c); road(T, c.s, R);
  let ds = c.s - s0; if (ds > T.L / 2) { ds -= T.L; c.lap--; } else if (ds < -T.L / 2) { ds += T.L; c.lap++; ev('lap', c); }
  c.prog = c.lap * T.L + c.s;
  const tx = cos(R.th), tz = sin(R.th); c.lat = (c.x - R.x) * -tz + (c.z - R.z) * tx;

  // barrier: keeps the car in and turns it along the road
  c.wall = max(0, c.wall - dt); const lim = WALL - .95, head = wrap(c.psi - R.th);
  if (abs(c.lat) > lim) {
    const side = sign(c.lat), push = abs(c.lat) - lim; c.x += tz * side * push; c.z -= tx * side * push; c.lat = side * lim;
    const into = sin(head) * side;
    if (into > 0) {
      if (into > .1 && !c.wall) { c.v *= 1 - min(.62, into * .85); ev('wall', c, into); c.wear = min(1, c.wear + .05); c.boost = c.kick = 0; c.wall = .3; c.scraped = true; }
      c.v -= min(c.v * .25, 7) * dt; c.psi = cos(head) > 0 ? wrap(R.th - side * .035) : wrap(R.th + PI + side * .035);
    }
  } else if (inp.help && ground && abs(st0) < .1 && cos(head) > .4) c.psi = wrap(c.psi - head * dt * 1.8);

  // height: the car leaves the road when the road falls away faster than it can
  const vyRoad = R.slope * c.v * cos(head);
  if (c.air === 0) {
    const fall = c.vy - G * dt; const ny = c.y + fall * dt;
    if (ny > R.y + .02 && c.v > 14) { c.air = dt; c.vy = fall; c.y = ny; c.air0 = 0; } else { c.y = R.y; c.vy += (vyRoad - c.vy) * min(1, dt * 60); }
  } else {
    c.vy -= G * dt; c.y += c.vy * dt; c.air += dt;
    if (c.air > .12 && !c.air0) { c.air0 = 1; ev('jump', c); }
    if (c.y <= R.y) { const t = c.air, hit = vyRoad - c.vy; c.y = R.y; c.vy = vyRoad; c.air = 0; if (t > .16) { ev('land', c, hit); if (t > .3) c.boost = max(c.boost, min(.9, t)); } }
  }
  if (c.air === 0) for (const pd of T.pads) { const d = c.s - pd.i * T.ds; if (d > -1.6 && d < 3 && abs(c.lat - pd.l) < 2.5 && c.boost < .9) { c.boost = 1.05; ev('pad', c); } }
  // apexes, in order: near enough and unscraped is a clean corner
  const A = T.apexes; if (A.length) {
    const q = A[c.next % A.length], d = ((c.s - q.i * T.ds) % T.L + T.L * 1.5) % T.L - T.L / 2;
    if (d >= 0 && d < 30) {
      const miss = abs(c.lat - q.l);
      if (miss < 1.9 && !c.scraped && c.v > 12) { c.clean++; c.tank = min(TANK, c.tank + (miss < .7 ? .5 : .3)); ev('apex', c, miss); } else c.clean = 0;
      c.scraped = false; c.next = (c.next + 1) % A.length;
    } else if (d >= 30 && d < T.L / 2 - 1 && d < 60) c.next = (c.next + 1) % A.length;
  }
}
// The fastest a car should be going now, to make the corners ahead. `late` is 0 to 1.
function cornerSpeed(T, c, grip, late = 0) { let m = 99; for (let q = 1; q <= 4; q++) { const i = (c.i + q * 2) % T.N; m = min(m, T.lv[i] + (T.hv[i] - T.lv[i]) * late + (q - 1) * 1.1); } const ty = c.tyre; return m * sqrt(grip * c.spec.grip * (ty ? ty.grip - ty.fade * c.wear * c.wear : 1)); }
// How much too fast the car is for the road `n` samples ahead, were it to get there at this speed.
export function excess(T, c, grip, i) { const ty = c.tyre; return c.v - T.lv[i] * sqrt(grip * c.spec.grip * (ty ? ty.grip - ty.fade * c.wear * c.wear : 1)); }

// ---- a driver: aims along the racing line, and gives the car what a player's thumbs could.
// `c.who` is temperament, each 0 to 1: `att` goes for gaps, `def` covers the inside, `calm` keeps
// its head with someone on its bumper.
const Q = {}, PLAIN = { att: .4, def: 0, calm: 1 };
export function drive(T, c, others, o) {
  const ahead = 5 + c.v * .3, who = c.who || PLAIN; road(T, c.s + ahead, Q); const li = T.line[Q.i], head = wrap(c.psi - T.th[c.i]);
  let dodge = 0, front = null, fg = 99, back = null, bg = 99;
  if (others) for (const b of others) { if (b === c || b.out) continue; const d = b.prog - c.prog, gap = ((d % T.L) + T.L * 1.5) % T.L - T.L / 2; if (gap > 0 && gap < fg) { fg = gap; front = b; } else if (gap <= 0 && -gap < bg) { bg = -gap; back = b; } }
  if (front || back) { // which way the next corner goes, and how far off it is
    let inside = 0, far = 0; for (let q = 4; q < 60 && !inside; q += 4) if (abs(T.lk[(c.i + q) % T.N]) > 1 / 90) { inside = sign(T.lk[(c.i + q) % T.N]); far = q * T.ds; }
    if (front && fg < 6 + who.att * 5 + max(0, c.v - front.v) * 1.3 && abs(front.lat - c.lat) < 2.7) {
      let side = c.lat >= front.lat ? 1 : -1; if (fg > 5 && inside && front.lat * inside < HALF - 3.8) side = inside;
      if (side * front.lat > HALF - 3.4) side = -side; dodge = clamp(front.lat + side * 2.8, 1.2 - HALF, HALF - 1.2) - li - c.bias;
    } else if (back && who.def > .3 && bg < 16 && bg > 4 && back.v > c.v - 2 && inside && far > 14) dodge = (inside * 2.4 - li - c.bias) * who.def;
  }
  c.dodge += (dodge - c.dodge) * .04;
  // pressed for long enough, a nervous driver brakes too late and runs wide
  if (o.luck) { c.press = clamp(c.press + (bg < 9 ? DT : -DT * .7), 0, 4); if (c.slipup > 0) c.slipup -= DT; else if (c.press > 1.6 && o.luck() < DT * .3 * (1 - who.calm)) { c.slipup = 1.5; c.press = 0; } }
  const lat = clamp(li + c.bias + c.dodge, -HALF + 1.2, HALF - 1.2), px = Q.x - sin(Q.th) * lat, pz = Q.z + cos(Q.th) * lat;
  const a = wrap(atan2(pz - c.z, px - c.x) - c.psi), dist = hypot(px - c.x, pz - c.z), want = 2 * c.v * sin(a) / dist - (o.help ? T.k[(c.i + 1) % T.N] * c.v * LEAN : 0);
  const unit = min(c.v / 7.6, 33 * c.spec.grip * o.grip * c.pace / max(c.v, 1)) || 1; let steer = clamp(want / unit, -1, 1);
  const vt = cornerSpeed(T, c, o.grip, o.late) * c.pace * (o.nerve || 1) * (c.slipup > 0 ? 1.22 : 1);
  // spend boost where there is straight road to use it on, and on someone if there is anyone
  let open = c.tank >= 1 && c.v > 20 && c.kick <= 0 && c.boost <= 0; if (open) for (let q = 0; q < 34 && open; q += 3) if (T.lv[(c.i + q) % T.N] < 58) open = false;
  if (open && o.craft && c.tank < 2.4 && fg > 26 && bg > 14) open = false;
  if (o.keys) steer = abs(steer) > (o.keys.on ? .22 : .42) ? sign(steer) : 0, o.keys.on = steer !== 0; // as a keyboard would
  return { steer, brake: c.v > vt + 2 && c.v > 14 && cos(head) > .3, boost: open && !o.saving };
}

// ---- an event
export const MODE = {
  race: { name: 'Race', cars: 6 }, time: { name: 'Time trial', cars: 1 }, rush: { name: 'Rush hour', cars: 1 },
  last: { name: 'Last one out', cars: 6 }, duel: { name: 'Duel', cars: 2 }, daily: { name: "Today's road", cars: 1 }, demo: { name: '', cars: 6 }, cup: { name: 'Grand Prix', cars: 6 },
};
export const OUT_EVERY = 14, RUSH = 60; // seconds between eliminations; seconds of rush hour

export class Race {
  // `late`: how late rivals brake. `lead`, `trail`: how much a rival ahead of you eases off, and one behind
  // you tries harder. `slot`: how many rivals start in front of you.
  constructor(T, { mode, grip = 1, laps, player, rivals = [], pace = 1, seed = 1, late = 0, lead = .1, trail = .05, slot = 9 }) {
    Object.assign(this, { T, mode, grip, laps: laps || T.def.laps, t: 0, n: 0, state: 'grid', events: [], score: 0, outAt: OUT_EVERY + 6, late, lead, trail, luck: rng(seed + 99) });
    const r = rng(seed), field = [...rivals.map((q) => makeCar(q.spec, { ai: true, name: q.name, tint: q.tint, base: pace * q.pace, bias: (r() - .5) * (2.6 - late * 1.4), who: q.who, tyre: q.tyre }))];
    if (player) field.splice(slot, 0, makeCar(player.spec, { name: 'You', you: true, tint: player.tint, tyre: player.tyre }));
    this.cars = field; this.you = field.find((c) => c.you) || null;
    field.forEach((c, i) => { const s = T.L - 7 - i * 6.5, q = road(T, s, {}), lat = field.length === 1 ? 0 : i % 2 ? 2.6 : -2.6; c.x = q.x - sin(q.th) * lat; c.z = q.z + cos(q.th) * lat; c.y = q.y; c.psi = q.th; c.i = q.i; c.s = s; c.lat = lat; c.prog = s - T.L; c.place = i + 1; });
    if (mode === 'rush') { // traffic all the way round
      const n = round(T.L / 74); for (let i = 1; i < n; i++) { const s = (i * T.L / n + r() * 26) % T.L, q = road(T, s, {}), lat = [-3.2, 0, 3.2][floor(r() * 3)]; if (s > T.L - 60) continue;
        const c = makeCar(TRAFFIC[floor(r() * TRAFFIC.length)], { ai: true, traffic: true, base: .48 + r() * .1, bias: lat, tint: floor(r() * 6), v: 20, ahead: true }); c.x = q.x - sin(q.th) * lat; c.z = q.z + cos(q.th) * lat; c.y = q.y; c.psi = q.th; c.i = q.i; c.s = s; c.lat = lat; c.lap = 0; c.prog = s; field.push(c); } }
    for (const c of field) { let b = 1e9; T.apexes.forEach((a, k) => { const d = ((a.i * T.ds - c.s) % T.L + T.L) % T.L; if (d < b) { b = d; c.next = k; } }); }
  }
  ev = (name, car, value) => {
    this.events.push({ name, car, value });
    if (name === 'lap' && this.state === 'go' && !car.done) {
      if (car.lap > (car.maxLap || 0)) {
        car.maxLap = car.lap; car.last = this.t - car.lapT; car.lapT = this.t; if (!car.best || car.last < car.best) car.best = car.last;
        this.events.push({ name: 'lapdone', car, value: car.last });
        if (car.lap >= this.laps && this.mode !== 'last' && this.mode !== 'rush' && this.mode !== 'demo') { car.done = this.t; this.events.push({ name: 'finish', car }); if (car === this.you) this.finish(); }
      }
    }
  };
  go() { this.state = 'go'; this.t = 0; for (const c of this.cars) if (c.ai && c.who && this.luck() < this.late * .5) c.kick = .5; }
  // the start: on the green for a push, or too soon and the wheels spin
  launch(good) { const c = this.you; if (good) { c.kick = .9; this.events.push({ name: 'launch', car: c, value: 1 }); } else { c.bog = .8; this.events.push({ name: 'launch', car: c, value: 0 }); } }
  finish() { this.state = 'done'; this.place = this.you.place; this.events.push({ name: 'end', car: this.you }); }
  step(inp) {
    if (this.state === 'grid') return;
    const { T, cars, you } = this; this.t += DT; this.n++;
    for (const c of cars) {
      if (c.out) { c.v = max(0, c.v - 14 * DT); }
      let q = inp;
      if (c !== you || c.done || this.state === 'done') {
        c.pace = c === you ? 1 : c.base;
        if (you && c.ai && !c.traffic && this.state === 'go') { const d = c.prog - you.prog; c.pace *= 1 - clamp(d / 140, -1, 1) * (d > 0 ? this.lead : this.trail); }
        q = drive(T, c, c.traffic ? null : cars, { grip: this.grip, saving: c.traffic, late: c.traffic ? 0 : this.late, luck: c.who ? this.luck : null, craft: !!c.who }); if (c.out) q.brake = true;
      }
      step(T, c, q, this.grip, this.ev);
    }
    this.bump(); this.draft();
    const order = cars.slice().sort((a, b) => (a.out ? 1 : 0) - (b.out ? 1 : 0) || (a.done || 1e9) - (b.done || 1e9) || b.prog - a.prog);
    order.forEach((c, i) => { if (!c.done && !c.out) { const p = i + 1; if (c === you && p !== c.place && this.t > 1) this.events.push({ name: 'place', car: c, value: c.place - p }); c.place = p; } });
    if (this.state !== 'go') return;
    if (this.mode === 'last' && this.t > this.outAt) {
      const live = order.filter((c) => !c.out), c = live[live.length - 1]; c.out = true; c.place = live.length; this.outAt += OUT_EVERY;
      this.events.push({ name: 'out', car: c }); if (c === you) this.finish(); else if (live.length === 2) { you.place = 1; you.done = this.t; this.finish(); }
    }
    if (this.mode === 'rush') {
      for (const c of cars) if (c.traffic) { const d = ((c.prog - you.prog) % T.L + T.L * 1.5) % T.L - T.L / 2; if (c.ahead && d < -3 && d > -40) { c.ahead = false; this.score++; const near = abs(c.lat - you.lat) < 3.2 && !(c.bumped > this.t - 1.5); if (near) you.tank = min(TANK, you.tank + .34); this.events.push({ name: 'pass', car: you, value: near ? 1 : 0 }); } else if (d > 60) c.ahead = true; }
      if (this.t >= RUSH) { you.done = this.t; this.finish(); }
    }
  }
  bump() {
    const C = this.cars;
    for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
      const a = C[i], b = C[j]; if (abs(a.x - b.x) > 5 || abs(a.z - b.z) > 5 || abs(a.y - b.y) > 1.6 || a.out || b.out) continue;
      let bx = 0, bz = 0, pen = 0;
      const la = 1.05 * (a.spec.big || 1), lb = 1.05 * (b.spec.big || 1); for (const p of [-la, la]) for (const q of [-lb, lb]) { const ha = a.psi, hb = b.psi, dx = b.x + cos(hb) * q - a.x - cos(ha) * p, dz = b.z + sin(hb) * q - a.z - sin(ha) * p, d = hypot(dx, dz) || .01, o = 2.05 * ((a.spec.big || 1) + (b.spec.big || 1)) / 2 - d; if (o > pen) { pen = o; bx = dx / d; bz = dz / d; } }
      if (!pen) continue;
      a.x -= bx * pen / 2; a.z -= bz * pen / 2; b.x += bx * pen / 2; b.z += bz * pen / 2;
      let avx = cos(a.psi) * a.v, avz = sin(a.psi) * a.v, bvx = cos(b.psi) * b.v, bvz = sin(b.psi) * b.v; const rel = (avx - bvx) * bx + (avz - bvz) * bz;
      if (rel > 0) {
        if (a === this.you) b.bumped = this.t; if (b === this.you) a.bumped = this.t;
        const m = rel * .62; avx -= bx * m; avz -= bz * m; bvx += bx * m; bvz += bz * m;
        for (const [c, vx, vz] of [[a, avx, avz], [b, bvx, bvz]]) { const v = hypot(vx, vz); if (v > 1) c.psi = wrap(c.psi + clamp(wrap(atan2(vz, vx) - c.psi), -.12, .12)); c.v = max(v, c.v * .9); }
        if (rel > 1.6 && (a === this.you || b === this.you)) this.events.push({ name: 'bump', car: a === this.you ? a : b, value: rel, x: (a.x + b.x) / 2, y: a.y + .6, z: (a.z + b.z) / 2 });
      }
    }
  }
  draft() {
    for (const c of this.cars) {
      let on = false; if (c.v > 28) for (const b of this.cars) if (b !== c && !b.out) { const dx = b.x - c.x, dz = b.z - c.z, f = dx * cos(c.psi) + dz * sin(c.psi), l = -dx * sin(c.psi) + dz * cos(c.psi); if (f > 3 && f < 17 && abs(l) < 1.9) on = true; }
      const was = c.slip > .4; if (was && on) c.tank = min(TANK, c.tank + DT * .3); c.slip = clamp(c.slip + (on ? DT : -DT * 1.6), 0, .9); if (!was && c.slip > .4) this.events.push({ name: 'draft', car: c });
    }
  }
}

// A road for a date: a wobbly ring with a couple of folds in it, retried until it is clean.
export function dailyTrack(day) {
  for (let k = 0; k < 400; k++) {
    const r = rng(day * 977 + k * 131 + 7), n = 8 + floor(r() * 4), v = [], sx = 1.15 + r() * .35;
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * PI + (r() - .5) * .3, q = (i % 2 ? 13 : 21) + (r() - .5) * 9; v.push([cos(a) * q * sx, sin(a) * q, 2.4 + r() * 3, 5 + r() * 14]); }
    let e = 0, b = 0; v.forEach((p, i) => { const q = v[(i + n - 1) % n], d = hypot(p[0] - q[0], p[1] - q[1]); if (d > b) { b = d; e = i; } });
    const w = [...v.slice(e), ...v.slice(0, e)]; w[0][3] = w[n - 1][3] = 6;
    const def = { name: "Today's road", laps: 2, v: w, pads: [[0, (r() - .5), .8], [3, (r() - .5), .5]], jumps: r() < .6 ? [[0, .25]] : [] }, T = buildTrack(def);
    if (!T.warn && T.L > 820 && T.L < 1250 && b > 13 && clear(T) > 27) return { def, T };
  }
}
// The least distance between two parts of the road that are not neighbours.
export function clear(T) {
  let m = 1e9; for (let i = 0; i < T.N; i += 2) for (let j = i + 2; j < T.N; j += 2) { const q = min(j - i, T.N - j + i) * T.ds; if (q < 75 || abs(T.y[i] - T.y[j]) > 7) continue; m = min(m, hypot(T.x[i] - T.x[j], T.z[i] - T.z[j])); } return m;
}
