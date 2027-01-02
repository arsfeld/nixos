// The rules of a fight between two bands, turn by turn. No page needed: the tests play it.
// step() takes what each side does and gives back a list of things that happened, in order, for the
// screen to act out.
import { MOVE, BY, match, stat, maxHp, hpOf, nameOf, ITEMS, xpFor, MAXLV, worth, movesAt } from './data.js';
import { clamp, min, max, floor } from './util.js';
export const TEMPO = 5, STAGES = 3, ILLS = { scorch: 'burned', wilt: 'poisoned', numb: 'paralyzed', drowse: 'asleep', chill: 'frozen' };
const FX = { guard: 'guard', might: 'might', song: 'song', swift: 'swift', poise: 'guard' }, BASIC = { name: 'Flail', id: 'flail', el: 'plain', kind: 'm', pow: 30, cost: 0, acc: 100, fx: [] };
export const fighter = (k) => ({ k, hp: hpOf(k), max: maxHp(k), st: k.st || null, n: 0, up: { might: 0, song: 0, guard: 0, swift: 0 }, seen: false });
export function start(a, b, o = {}) { const side = (l) => ({ l: l.map(fighter), i: l.findIndex((k) => hpOf(k) > 0), tempo: 1, was: 0 }); const s = { s: [side(a), side(b)], turn: 0, harmony: o.harmony || 0, wild: !!o.wild, over: null, smart: o.smart || 0, partner: o.partner || null, boost: o.boost || 1 }; s.s.forEach((q) => { q.l[q.i].seen = true; }); tempo(s); return s; }
export const act = (s, i) => s.s[i].l[s.s[i].i];
const mult = (n) => (n >= 0 ? 1 + n * .35 : 1 / (1 - n * .35));
export const el = (f) => BY[f.k.id].el;
export const swift = (f) => stat(f.k, 'swift') * mult(f.up.swift) * (f.st === 'numb' ? .6 : 1);
export const moveOf = (id) => MOVE[id] || BASIC;
export function power(s, i, m, foe = act(s, 1 - i)) { // expected damage, without chance
  const f = act(s, i); if (!m.pow) return 0; const A = m.kind === 'm' ? stat(f.k, 'might') * mult(f.up.might) * (f.st === 'scorch' ? .78 : 1) : stat(f.k, 'song') * mult(f.up.song) * (f.st === 'chill' ? .78 : 1), D = stat(foe.k, 'guard') * mult(foe.up.guard), same = el(f).includes(m.el) ? 1.3 : 1, mm = match(m.el, el(foe));
  return ((2 * f.k.lv / 5 + 2) * m.pow * A / D / 50 + 2) * same * mm * (m.fx.includes('twice') ? 2 : 1) * (i === 0 ? s.boost : 1);
}
function tempo(s) { for (const q of s.s) { const f = q.l[q.i]; q.tempo = min(TEMPO, q.tempo + (f.st === 'chill' && s.turn % 2 ? 0 : 1)); } }
export const can = (s, i, id) => moveOf(id).cost <= s.s[i].tempo;

// a: {move} | {duet:1} | {swap:n} | {item:key, on:n} | {wait:1} | {run:1}
export function step(s, a, b, rnd = Math.random) {
  const ev = [], A = [a, b]; s.turn++; const say = (t, o) => ev.push({ t, ...o });
  const pri = (i) => { const q = A[i]; if (q.run) return 9; if (q.swap !== undefined) return 7; if (q.item) return 6; if (q.duet) return 1; if (q.wait) return 0; return moveOf(q.move).fx.includes('first') ? 3 : 1; };
  let order = [0, 1]; const pa = pri(0), pb = pri(1), sa = swift(act(s, 0)), sb = swift(act(s, 1)); if (pb > pa || (pb === pa && (sb > sa || (sb === sa && rnd() < .5)))) order = [1, 0];
  for (const i of order) { if (s.over) break; const f = act(s, i), foe = act(s, 1 - i), q = A[i]; if (f.hp <= 0) continue;
    if (q.run) { const p = s.wild ? clamp(.65 + (swift(f) - swift(foe)) / 120 + s.turn * .1, .35, 1) : 0; if (rnd() < p) { s.over = 'run'; say('run', { side: i }); } else say('norun', { side: i }); continue; }
    if (q.swap !== undefined) { swap(s, i, q.swap, ev); continue; }
    if (q.item) { const t = s.s[i].l[q.on ?? s.s[i].i], I = ITEMS[q.item]; if (I.kind === 'heal' && t.hp > 0) { const h = min(I.hp, t.max - t.hp); t.hp += h; say('item', { side: i, item: q.item, on: q.on, heal: h }); } else if (I.kind === 'cure') { t.st = null; say('item', { side: i, item: q.item, on: q.on, cure: 1 }); } else if (I.kind === 'wake' && t.hp <= 0) { t.hp = floor(t.max / 2); t.st = null; say('item', { side: i, item: q.item, on: q.on, heal: t.hp, woke: 1 }); } continue; }
    if (f.st === 'drowse') { if (f.n-- <= 0) { f.st = null; say('woke', { side: i }); } else { say('asleep', { side: i }); continue; } }
    if (q.wait) { s.s[i].tempo = min(TEMPO, s.s[i].tempo + 1); say('wait', { side: i }); continue; }
    if (f.st === 'numb' && rnd() < .2) { say('numbed', { side: i }); continue; }
    if (q.duet) { s.harmony = 0; const e = el(f).map((x) => [x, match(x, el(foe))]).concat([['mind', match('mind', el(foe))]]).sort((x, y) => y[1] - x[1])[0][0], m = { ...MOVE.duet, el: e, kind: stat(f.k, 'might') > stat(f.k, 'song') ? 'm' : 's' }; say('move', { side: i, move: 'duet', el: e }); hit(s, i, m, ev, rnd, 1); continue; }
    const m = moveOf(q.move); if (m.cost > s.s[i].tempo) { say('wait', { side: i }); continue; } s.s[i].tempo -= m.cost; say('move', { side: i, move: m.id, el: m.el });
    if (m.acc < 100 && rnd() * 100 > m.acc) { say('miss', { side: i }); continue; } if (m.pow) for (let k = 0; k < (m.fx.includes('twice') ? 2 : 1) && act(s, 1 - i).hp > 0; k++) hit(s, i, m, ev, rnd, k ? 0 : 1); else effects(s, i, m, ev, rnd);
  }
  if (!s.over) for (const i of order) { const f = act(s, i); if (f.hp <= 0) continue; if (f.st === 'scorch' || f.st === 'wilt') { const d = max(1, floor(f.max * (f.st === 'scorch' ? 1 / 12 : min(4, ++f.n) / 20))); f.hp = max(0, f.hp - d); say('ache', { side: i, dmg: d, st: f.st }); if (!f.hp) down(s, i, ev); } }
  if (!s.over) tempo(s); return ev;
}
export function swap(s, i, n, ev = []) { const q = s.s[i], f = q.l[q.i]; f.up = { might: 0, song: 0, guard: 0, swift: 0 }; q.i = n; q.l[n].seen = true; if (q.l[n].st === 'wilt') q.l[n].n = 0; ev.push({ t: 'swap', side: i, n }); return ev; }
function hit(s, i, m, ev, rnd, fx) {
  const f = act(s, i), foe = act(s, 1 - i), mm = match(m.el, el(foe)), crit = rnd() < (m.fx.includes('crit') ? .22 : .06) + (i === 0 ? f.k.bond / 2600 : 0), raw = power(s, i, { ...m, fx: [] }) * (crit ? 1.5 : 1) * (.88 + rnd() * .12); let d = max(1, floor(raw)); d = min(d, foe.hp); foe.hp -= d; let held = false; if (!foe.hp && i === 1 && foe.k.bond >= 120 && !foe.held && foe.max > 20 && rnd() < .22) { foe.hp = 1; d--; foe.held = held = true; } ev.push({ t: 'hit', side: 1 - i, dmg: d, mm, crit, el: m.el, held });
  s.harmony = min(100, s.harmony + (i === 0 ? 9 + (mm > 1 ? 9 : 0) + (crit ? 5 : 0) : 7 + 16 * d / foe.max)); if (m.fx.includes('drain')) heal(s, i, floor(d * .5), ev); if (m.fx.includes('recoil')) { const r = min(f.hp - 1, floor(d * .22)); if (r > 0) { f.hp -= r; ev.push({ t: 'ache', side: i, dmg: r, st: 'recoil' }); } }
  if (foe.hp <= 0) return down(s, 1 - i, ev); if (fx) effects(s, i, m, ev, rnd);
}
function heal(s, i, n, ev) { const f = act(s, i), h = min(n, f.max - f.hp); if (h > 0) { f.hp += h; ev.push({ t: 'heal', side: i, heal: h }); } }
function effects(s, i, m, ev, rnd) {
  for (const x of m.fx) { const [n, p] = x.split(':'), on = p ? rnd() * 100 < +p : true; if (!on || /^(first|crit|twice|drain|recoil|duet)$/.test(n)) continue;
    if (ILLS[n]) { const foe = act(s, 1 - i); if (foe.st || (n === 'scorch' && el(foe).includes('ember')) || (n === 'chill' && el(foe).includes('frost')) || (n === 'wilt' && el(foe).includes('bane')) || (n === 'numb' && el(foe).includes('spark')) || (n === 'drowse' && foe.slept)) { if (!m.pow) ev.push({ t: 'nothing', side: i }); continue; } foe.st = n; foe.n = n === 'drowse' ? 1 + floor(rnd() * 2) : 0; if (n === 'drowse') foe.slept = true; ev.push({ t: 'ill', side: 1 - i, st: n }); continue; }
    if (n === 'heal') { if (!m.pow) act(s, i).heals = (act(s, i).heals || 0) + 1; heal(s, i, floor(act(s, i).max * (p && m.pow ? .3 : .5)), ev); continue; }
    const up = x[0] === '+', w = FX[n.slice(1)]; if (!w) continue; const t = up ? i : 1 - i, f = act(s, t), b = f.up[w]; f.up[w] = clamp(b + (up ? 1 : -1), -STAGES, STAGES); ev.push(f.up[w] === b ? { t: 'nothing', side: i } : { t: 'stage', side: t, what: w, up }); }
}
function down(s, i, ev) { ev.push({ t: 'down', side: i }); if (!s.s[i].l.some((f) => f.hp > 0)) s.over = i === 0 ? 'lost' : 'won'; }

// What the other side does. smart: 0 wild, 1 most people, 2 keepers
export function think(s, i, rnd = Math.random) {
  const q = s.s[i], f = act(s, i), foe = act(s, 1 - i), L = f.k.mv.filter((m) => can(s, i, m)); if (!L.length) return { wait: 1 }; if (!s.smart) { const at = L.filter((m) => MOVE[m].pow); return { move: (at.length && rnd() < .85 ? at : L)[floor(rnd() * (at.length && rnd() < .85 ? at : L).length)] || L[0] }; }
  if (s.smart > 1 && q.l.filter((x) => x.hp > 0).length > 1 && rnd() < .4) { const bad = Math.max(...el(foe).map((e) => match(e, el(f)))), me = Math.max(...L.map((m) => power(s, i, MOVE[m]))); if (bad > 1.5 && me < foe.hp * .6 && f.hp > f.max * .4) { const o = q.l.map((x, n) => [x, n]).filter(([x, n]) => n !== q.i && x.hp > 0 && Math.max(...el(foe).map((e) => match(e, el(x)))) <= 1); if (o.length) return { swap: o[0][1] }; } }
  let best = null, bv = -1; for (const id of f.k.mv) { const m = MOVE[id], d = power(s, i, m) * m.acc / 100; let v = min(d, foe.hp) / (1 + m.cost * .28); if (d >= foe.hp && m.acc > 89) v = foe.hp * 1.5 - m.cost; if (!m.pow) { v = 0; if (m.fx.some((x) => x.startsWith('heal'))) v = f.hp < f.max * .45 && !(f.heals > 2) ? foe.max * .5 : 0; else if (m.fx.some((x) => ILLS[x.split(':')[0]])) { const im = m.fx.some((x) => { const n = x.split(':')[0]; return (n === 'scorch' && el(foe).includes('ember')) || (n === 'chill' && el(foe).includes('frost')) || (n === 'wilt' && el(foe).includes('bane')) || (n === 'numb' && el(foe).includes('spark')); }); v = foe.st || im || (foe.slept && m.fx[0].startsWith('drowse')) ? 0 : foe.max * .24; } else if (f.hp > f.max * .6 && s.turn < 4) v = foe.max * .16; } if (!can(s, i, id)) v *= s.smart > 1 && q.tempo >= 2 ? .0 : 0; v *= .8 + rnd() * (s.smart > 1 ? .25 : .5); if (v > bv) { bv = v; best = id; } }
  if (q.tempo < 3 && rnd() < (s.smart > 1 ? .16 : .06) && f.hp > f.max * .5) return { wait: 1 }; return { move: best || L[0] };
}
// Who comes in when one is down
export const next = (s, i) => { const q = s.s[i], foe = act(s, 1 - i); let b = -1, bv = -9; q.l.forEach((f, n) => { if (f.hp <= 0 || n === q.i) return; const v = (s.smart > 1 ? Math.max(...f.k.mv.map((m) => match(moveOf(m).el, el(foe)))) - Math.max(...el(foe).map((e) => match(e, el(f)))) : 0) - n * .01; if (v > bv) { bv = v; b = n; } }); return b; };
// After: put the hearts back into the band
export const settle = (s) => { for (const f of s.s[0].l) { f.k.hp = f.hp >= f.max ? null : f.hp; f.k.st = f.hp > 0 && f.st !== 'drowse' ? f.st : null; } };
// Give experience; returns what changed: [{k, from, to, moves:[...]}]
export function learn(k, xp) { const from = k.lv; if (k.lv >= MAXLV) return null; k.xp += Math.round(xp); const was = maxHp(k), moves = []; while (k.lv < MAXLV && k.xp >= xpFor(k.lv + 1)) { k.lv++; for (const [n, m] of BY[k.id].learn) if (n === k.lv && !k.mv.includes(m)) moves.push(m); } if (k.hp !== null && k.hp > 0) k.hp = min(maxHp(k), k.hp + maxHp(k) - was); return { k, from, to: k.lv, moves }; }
export const reward = (id, lv, trainer) => worth(id, lv) * (trainer ? 1.5 : 1);
// What one of ours learns from a Pokémon of level lv: more from those above it, little from those far below,
// so nobody runs away from the road ahead and newcomers catch up.
export const share = (k, x, lv) => x * clamp(((2 * lv + 10) / (lv + k.lv + 10)) ** 2.5, .1, 1.3);
export const ready = (k) => { const g = BY[k.id].grow; return g && k.lv >= g.at ? g.to : null; };
export const grow = (k, to) => { const was = maxHp(k), h = k.hp; k.id = to; if (h !== null && h > 0) k.hp = min(maxHp(k), h + maxHp(k) - was); const nw = []; for (const [n, m] of BY[to].learn) if (n <= k.lv && !k.mv.includes(m) && n > k.lv - 3) nw.push(m); return nw; };
export { movesAt };
