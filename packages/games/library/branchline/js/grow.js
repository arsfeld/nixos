// A small station made bigger where the ground round it is taken. Whatever is in the way makes room:
// houses go, and track is taken up and laid again so that it meets the new platforms, or passes
// round them, just as it did before. The station itself may move over by a tile or two.
import { N } from './data.js';
import { DX, DY, key, opp } from './rail.js';

const { abs, max, min } = Math, BACK = 9;
const SHIFT = [], OFF = [0, 1, -1, 2, -2, 3, -3, 4, -4]; for (const p of OFF) for (const a of OFF) SHIFT.push([a, p, abs(a) + abs(p) * 2.5]);
const ground = (st, a, p) => { const x = st.x + (st.o ? p : a), y = st.y + (st.o ? a : p), out = []; for (let u = -2; u <= 2; u++) for (let v = -1; v <= 1; v++) out.push([x + (st.o ? v : u), y + (st.o ? u : v)]); return { x, y, tiles: out }; };
const houses = (sim) => { const s = new Set(); for (const p of sim.places) for (const [x, y] of p.homes) s.add(y * N + x); return s; };

// The places a bigger station could stand, best first.
function sites(sim, st) {
  const { rail, land } = sim, soft = houses(sim), out = [];
  for (const [a, p, far] of SHIFT) {
    const q = ground(st, a, p); let c = far, ok = true;
    for (const [x, y] of q.tiles) {
      const k = y * N + x; if (x < 2 || y < 2 || x > N - 3 || y > N - 3 || (rail.block[k] && !soft.has(k))) { ok = false; break; }
      for (const n of rail.at.get(k) || []) { if (n.st && n.st !== st) ok = false; if (n.st !== st && abs(n.z - st.z) < 4) c += .25; }
      if (soft.has(k)) c += .3; const rough = abs(land.g[k] - st.z); c += max(0, rough - 1.5) * .25 + (land.g[k] < .3 ? .4 : 0);
    }
    if (ok) out.push({ ...q, c });
  }
  return out.sort((a, b) => a.c - b.c);
}
export const roomy = (sim, st) => sites(sim, st).length > 0;

// Everything that trains run over, or could run between this station and another, as pairs.
function links(sim, st) {
  const out = []; for (const b of sim.rail.reach(st).keys()) out.push([st, b]); for (const l of sim.lines) if (!l.cut) for (let i = 1; i < l.stops.length; i++) out.push([l.stops[i - 1], l.stops[i]]); return out;
}
const kept = (sim, L) => { const seen = new Map(); return L.every(([a, b]) => { if (!seen.has(a)) seen.set(a, sim.rail.reach(a)); return seen.get(a).has(b); }); };

// The ways a train may come in along track towards tile n, heading d: the last few tiles of each, so
// that new track can leave the old some way back.
function feeds(rail, n, d) {
  const out = [], turn = (a, b) => { const t = (b - a + 8) & 7; return t < 2 || t === 7; }, arms = []; for (let a = 0; a < 8; a++) if (n.out[a] && a !== d && turn(opp(a), d)) arms.push(a);
  if (!arms.length) return [[{ x: n.x, y: n.y, z: n.z, d, c: 0 }]];
  for (const a of arms) {
    const run = []; let q = n, back = a; for (let k = 0; k < BACK; k++) { run.push({ x: q.x, y: q.y, z: q.z, d: opp(back), c: k * .35 }); if (q.st) break; const m = rail.next(q, back); if (!m) break; q = m; const on = []; for (let i = 0; i < 8; i++) if (q.out[i] && i !== opp(back)) on.push(i); if (q.st ? !q.end : on.length !== 1) { if (q.st?.end) run.push({ x: q.x, y: q.y, z: q.z, d: opp(back), c: k * .35 + 1 }); break; } if (q.st) { run.push({ x: q.x, y: q.y, z: q.z, d: q.face, c: k * .35 }); break; } back = on[0]; }
    out.push(run);
  }
  return out;
}

export function regrow(sim, st, was) {
  const need = links(sim, st); for (const q of sites(sim, st).slice(0, 16)) { if (attempt(sim, st, q) && kept(sim, need)) return true; sim.restore(was); } return false;
}
function attempt(sim, st, q) {
  const { rail } = sim, spot = new Set(q.tiles.map(([x, y]) => y * N + x)), inside = new Set(), loose = new Set(); for (const n of rail.nodes.values()) { if (n.n === 1 && !n.st) loose.add(n.k); if (n.st === st || (spot.has(n.y * N + n.x) && abs(n.z - st.z) < 4)) inside.add(n); }
  // Where track comes in from outside, and what each such track leads to.
  const ins = []; for (const n of inside) for (let a = 0; a < 8; a++) { const o = rail.next(n, a); if (o && !inside.has(o)) ins.push({ o, n, d: opp(a), two: n.two[a], runs: feeds(rail, o, opp(a)) }); }
  const jobs = []; for (const s of ins) {
    const seen = new Set(), todo = [[s.n, s.d]]; for (const [n, d] of todo) {
      const k = n.k * 8 + d; if (seen.has(k)) continue; seen.add(k); if (n.st === st) { jobs.push({ s, e: n.end ? n.face : d ^ 4 }); continue; }
      for (const t of [0, 1, 7]) { const e = (d + t) & 7, m = rail.next(n, e); if (!m) continue; if (inside.has(m)) todo.push([m, e]); else { const t2 = ins.find((z) => z.o === m && z.n === n); if (t2 && ins.indexOf(s) < ins.indexOf(t2)) jobs.push({ s, t: t2 }); } }
    }
  }
  const soft = houses(sim); for (const k of soft) rail.block[k] = 0; sim.mark(st, false);
  for (const n of inside) for (let a = 0; a < 8; a++) { const o = rail.next(n, a); if (o) { rail.cut(n, o); if (!o.n && !inside.has(o)) loose.add(o.k); } } for (const n of inside) rail.drop(n);
  Object.assign(st, { x: q.x, y: q.y, size: 1 }); sim.stand5(st);
  let ok = true; const lay = (S, G, two) => { for (const bar of [st, null]) { if (bar && G.some((g) => g.home)) continue; const f = rail.find(S, G, { ...sim.costs(two), reach: 25000, bar }); if (f) { sim.join4(f.nodes, two); return true; } } return false; }, into = (e) => ({ home: true, x: st.x + DX[e] * 2, y: st.y + DY[e] * 2, z: st.z });
  const done = new Set(); for (const j of jobs.sort((a, b) => !!a.t - !!b.t)) for (const run of j.s.runs) {
    if (!j.t) { const id = `${ins.indexOf(j.s)}.${j.s.runs.indexOf(run)}`; if (done.has(id)) continue; done.add(id); const goal = (e) => [0, 1, 7].map((t) => ({ ...into(e), d: (opp(e) + t) & 7, c: t ? .1 : 0 })); if (!lay(run, goal(j.e), j.s.two) && !lay(run, goal(opp(j.e)), j.s.two)) ok = false; }
    else for (const back of j.t.runs) { const G = back.flatMap((g) => [0, 1, 7].map((t) => ({ x: g.x, y: g.y, z: g.z, d: (opp(g.d) + t) & 7, c: g.c + (t ? .1 : 0) }))); if (!lay(run, G, j.s.two && j.t.two)) ok = false; }
    if (!ok) break;
  }
  // Rails that now lead nowhere go.
  for (let n; (n = [...rail.nodes.values()].find((m) => !m.st && m.n < 2 && !loose.has(m.k)));) { for (let a = 0; a < 8; a++) { const o = rail.next(n, a); if (o) rail.cut(n, o); } rail.drop(n); }
  for (const k of soft) if (!rail.at.has(k) && !spot.has(k)) rail.block[k] = 1; void key; void min; return ok;
}
