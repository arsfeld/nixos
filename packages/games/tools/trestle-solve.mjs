// Finds cheap bridges for Trestle's levels, to set their goals and hints, and writes js/plans.js.
//
//   node tools/trestle-solve.mjs              every level, and the pool of daily crossings
//   node tools/trestle-solve.mjs 7 12         only these levels; the rest keep what they have
//   node tools/trestle-solve.mjs --broken       only those whose known bridges no longer hold
//   node tools/trestle-solve.mjs --rounds 9000  search longer (each round is one test drive)
//
// It starts from the bridges an engineer would try (trusses over and under the road, cables from
// towers), then changes one thing at a time and keeps whatever is cheaper and still stands. The
// goals leave a person room: the search is far more patient than anyone should have to be.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { LEVELS, DAILY, makeLevel, pack, unpack } from '../library/trestle/js/levels.js';
import { PLANS } from '../library/trestle/js/plans.js';
import { MATS, Sim, trial, cost, height, openAt, refuse, roadGap, clash } from '../library/trestle/js/sim.js';
import { DAILIES } from './trestle-dailies.mjs';

const hyp = Math.hypot;
function rng(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// How a design fares: its cost if it holds, and how far it got if not.
function judge(L, d) {
  const s = new Sim(L, d); let far = 0; while (!s.over) { s.step(); if (s.first && !far) { far = s.rides.reduce((n, r) => n + Math.min(1, Math.max(0, (r.bodies[0].x + 3) / (L.w + 6))), 0) / s.rides.length; break; } }
  const won = !!s.over?.won && !s.first, peaks = s.parts.slice(0, d.length).map((p) => p.peak), strain = Math.max(...peaks);
  if (!won && !far) far = .5;
  return { won, peaks, strain, score: cost(d) + (won ? strain > .97 ? 400 : 0 : 45000 * (1.4 - far) ) };
}
const add = (L, d, x1, y1, x2, y2, m) => { const p = [x1, y1, x2, y2, m]; if (refuse(L, p) || d.some((q) => clash(p, q))) return false; d.push(p); return true; };
// Keep only what hangs together.
function tidy(L, d) {
  for (;;) { const n = new Map(), k = (x, y) => x + ',' + y; for (const p of d) for (const e of [k(p[0], p[1]), k(p[2], p[3])]) n.set(e, (n.get(e) || 0) + 1);
    const out = d.filter((p) => [[p[0], p[1]], [p[2], p[3]]].every(([x, y]) => n.get(k(x, y)) > 1 || L.anchors.some((a) => a[0] === x && a[1] === y))); if (out.length === d.length) return d; d = out; }
}

function starts(L) {
  const out = [], M = L.mats, strong = M.includes('s') ? ['t', 's'] : ['t'];
  // The road: joints every two squares (or one, where the width is odd), climbing evenly, perhaps arched.
  for (const camber of [0, 1, 2, 3]) {
    const xs = []; for (let x = 0; x < L.w; x += 2) xs.push(x); xs.push(L.w); const road = xs.map((x) => [x, Math.round(L.rise * x / L.w + camber * Math.min(1, 2.5 * Math.min(x, L.w - x) / L.w) - 1e-9)]);
    road[0] = [...L.from]; road[road.length - 1] = [...L.to]; const deck = []; let ok = true; for (let i = 1; i < road.length; i++) ok = add(L, deck, ...road[i - 1], ...road[i], 'd') && ok; if (!ok) continue;
    for (const m of strong) for (const side of [-1, 1]) for (const h of [1, 2, 3, 4]) for (const kind of ['warren', 'pratt', 'arch']) {
      const d = [...deck], chord = [];
      if (kind === 'warren') for (let i = 1; i < road.length; i++) { const x = (road[i - 1][0] + road[i][0]) / 2, y = Math.round((road[i - 1][1] + road[i][1]) / 2) + side * h; if (Number.isInteger(x)) { chord.push([x, y]); add(L, d, ...road[i - 1], x, y, m); add(L, d, x, y, ...road[i], m); } }
      else for (let i = 0; i < road.length; i++) { const f = kind === 'arch' ? Math.round(h * 1.6 * Math.sin(Math.PI * i / (road.length - 1))) : h, y = road[i][1] + side * f; chord.push([road[i][0], y]); if (f) add(L, d, ...road[i], road[i][0], y, m); }
      for (let i = 1; i < chord.length; i++) { add(L, d, ...chord[i - 1], ...chord[i], m); if (kind !== 'warren') { const left = i <= chord.length / 2; add(L, d, ...(left ? road[i - 1] : road[i]), ...(left ? chord[i] : chord[i - 1]), m); add(L, d, ...(left ? chord[i - 1] : chord[i]), ...(left ? road[i] : road[i - 1]), m); } }
      // Tie it to any rock in reach.
      const e = JSON.parse(JSON.stringify(d)); const pts = [...road, ...chord]; for (const a of L.anchors) for (const p of pts) if (hyp(a[0] - p[0], a[1] - p[1]) <= 3.2) add(L, e, ...a, ...p, m); const f = [...e]; for (let i = 1; i < road.length; i++) add(L, f, ...road[i - 1], ...road[i], m); out.push(tidy(L, d), tidy(L, e), tidy(L, f));
    }
    if (M.includes('c')) for (const base of [deck, ...['t', 's'].filter((m) => M.includes(m)).flatMap((m) => [1, 2].map((h) => { const d = [...deck]; const c = []; for (let i = 1; i < road.length; i++) { const x = (road[i - 1][0] + road[i][0]) / 2, y = Math.round((road[i - 1][1] + road[i][1]) / 2) - h; c.push([x, y]); add(L, d, ...road[i - 1], x, y, m); add(L, d, x, y, ...road[i], m); } for (let i = 1; i < c.length; i++) add(L, d, ...c[i - 1], ...c[i], m); return d; }))])
      for (const all of [0, 1]) { const d = [...base]; for (const p of road.slice(1, -1)) { const up = L.anchors.filter((a) => a[1] > p[1] + 1).sort((a, b) => hyp(a[0] - p[0], a[1] - p[1]) - hyp(b[0] - p[0], b[1] - p[1])); for (const a of all ? up : up.slice(-2)) add(L, d, ...a, ...p, 'c'); } out.push(tidy(L, d)); const e = [...d]; for (let i = 1; i < road.length; i++) add(L, e, ...road[i - 1], ...road[i], strong.at(-1)); out.push(tidy(L, e)); }
  }
  return out.filter((d) => !roadGap(L, d));
}

function mutate(L, d, peaks, R) {
  d = d.map((p) => [...p]); const pick = (a) => a[(R() * a.length) | 0], times = 1 + (R() < .35) + (R() < .15);
  for (let q = 0; q < times; q++) {
    const r = R(), i = (R() * d.length) | 0, beams = L.mats.filter((m) => m !== 'd');
    if (r < .22) { // take away something idle
      const idle = d.map((p, j) => [j, (peaks?.[j] ?? .5) + R() * .5]).filter(([j]) => d[j]?.[4] !== 'd').sort((a, b) => a[1] - b[1]); if (idle.length) d.splice(idle[0][0], 1);
    } else if (r < .36) { if (d[i][4] !== 'd') { const m = pick(beams), p = [...d[i]]; p[4] = m; if (!refuse(L, p)) d[i] = p; } }
    else if (r < .7) { // move a joint, and with it everything bolted there
      const p = d[i], [x, y] = R() < .5 ? [p[0], p[1]] : [p[2], p[3]]; if (L.anchors.some((a) => a[0] === x && a[1] === y)) continue; const nx = x + pick([-1, 0, 0, 1]), ny = y + pick([-1, 0, 1]); if (!openAt(L, nx, ny)) continue;
      const e = d.map((p) => [p[0] === x && p[1] === y ? nx : p[0], p[0] === x && p[1] === y ? ny : p[1], p[2] === x && p[3] === y ? nx : p[2], p[2] === x && p[3] === y ? ny : p[3], p[4]]); if (e.every((p, j) => !refuse(L, p) && !e.some((q, k) => k < j && clash(p, q)))) d = e;
    } else if (r < .93) { // bolt on something new
      const pts = [...new Map([...d.flatMap((p) => [[p[0], p[1]], [p[2], p[3]]]), ...L.anchors].map((p) => [p.join(), p])).values()], a = pick(pts), m = pick(beams), near = pts.filter((b) => { const l = hyp(a[0] - b[0], a[1] - b[1]); return l > .5 && l <= MATS[m].max; }); if (near.length) add(L, d, ...a, ...pick(near), m);
    } else { const m = pick(beams), p = d[i], nx = Math.round((p[0] + p[2]) / 2 + (R() - .5) * 4), ny = Math.round((p[1] + p[3]) / 2 + (R() - .5) * 4); if (openAt(L, nx, ny)) { add(L, d, p[0], p[1], nx, ny, m); add(L, d, p[2], p[3], nx, ny, m); } }
  }
  return tidy(L, d);
}

function solve(L, rounds, seed = 1) {
  const R = rng(seed * 7919 + L.w), pool = starts(L).map((d) => ({ d, ...judge(L, d) })).sort((a, b) => a.score - b.score), hint = pool.find((p) => p.won && p.strain < .9) || null;
  let best = pool.find((p) => p.won) || null; const tried = new Set();
  for (let s = 0; s < 4; s++) {
    let cur = pool[s % pool.length] || null; if (!cur) return null; const n = rounds / 4;
    for (let i = 0; i < n; i++) {
      const heat = 700 * (1 - i / n) ** 2 + 5, d = mutate(L, cur.d, cur.peaks, R); if (roadGap(L, d)) continue; const k = pack(d); if (tried.has(k)) continue; tried.add(k);
      if (cost(d) > cur.score + heat * 6) continue; const j = judge(L, d); if (j.score < cur.score || R() < Math.exp((cur.score - j.score) / heat)) cur = { d, ...j }; if (j.won && j.strain < .985 && (!best || j.score < best.score)) best = { d, ...j };
      if (i % 400 === 399 && best && cur.score > best.score * 1.25) cur = best;
    }
  }
  if (!best) return null; const c = cost(best.d), nice = (v) => Math.ceil(v / 100) * 100;
  // The hint is a tidy bridge if one of the first ideas held, else the best one made a little safer.
  // Where there are towers, it shows what cables are for.
  const wired = (d) => !L.towers.length || !L.mats.includes('c') || d.some((p) => p[4] === 'c'), idea = hint && cost(hint.d) < c * 3 && (wired(hint.d) || !wired(best.d)) ? hint.d : best.d, gold = nice(c * 1.2 + 150);
  return { goals: [Math.max(nice(c * 1.65 + 200), gold + 300), gold], best: pack(best.d), idea: pack(idea) };
}

if (isMainThread) {
  const args = process.argv.slice(2), at = args.indexOf('--rounds'), rounds = at >= 0 ? +args.splice(at, 2)[1] : 5000, dailyOnly = args.includes('--daily'), noDaily = args.includes('--no-daily'), only = args.filter((a) => /^\d+$/.test(a)).map(Number);
  const jobs = []; if (!dailyOnly) LEVELS.forEach((L, i) => { if (!only.length || only.includes(i)) jobs.push(['main', i]); }); if (!only.length && !noDaily) DAILIES.forEach((_, i) => jobs.push(['daily', i]));
  if (args.includes('--broken')) { const ok = (L, p) => p?.best && [p.best, p.idea].every((d) => trial(L, unpack(d)).won), keep = jobs.filter(([set, i]) => (set === 'main' ? !ok(LEVELS[i], PLANS.main[i]) : !ok(makeLevel(DAILIES[i].region, DAILIES[i].name, DAILIES[i].spec), PLANS.daily[i]))); jobs.splice(0, jobs.length, ...keep); }
  const out = { main: LEVELS.map((L, i) => PLANS.main[i] || null), daily: DAILIES.map((d, i) => ({ ...d, ...(PLANS.daily[i] || {}), ...d })) };
  const save = () => writeFileSync(new URL('../library/trestle/js/plans.js', import.meta.url), '// Written by tools/trestle-solve.mjs: what each crossing can be done for, and a way to do it.\nexport const PLANS = ' + JSON.stringify(out, null, 1).replace(/\n\s{4,}/g, ' ') + ';\n');
  let left = 0; for (let w = 0; w < Math.min(cpus().length, jobs.length); w++) { left++; const k = new Worker(new URL(import.meta.url), { workerData: { rounds } }); const next = () => { const j = jobs.shift(); if (j) k.postMessage(j); else { k.terminate(); if (!--left) save(); } };
    k.on('message', ({ job: [set, i], name, r, ms }) => { if (r) { set === 'main' ? out.main[i] = r : Object.assign(out.daily[i], r); } console.log(`${set} ${i} ${name}: ${r ? `best $${cost(unpack(r.best))}, idea $${cost(unpack(r.idea))}, goals ${r.goals}` : 'NO BRIDGE FOUND'} (${(ms / 1000).toFixed(0)}s)`); next(); }); k.on('error', (e) => { console.error(e); process.exit(1); }); next(); }
} else parentPort.on('message', (job) => { const [set, i] = job, t = Date.now(), L = set === 'main' ? LEVELS[i] : makeLevel(DAILIES[i].region, DAILIES[i].name, DAILIES[i].spec), r = solve(L, workerData.rounds); parentPort.postMessage({ job, name: L.name, r, ms: Date.now() - t }); });
