// The rules of a fight, with no pictures. battle.js shows what this decides; the tests play it alone.
import { TECHS, FOES, HEROES, GEAR, ITEMS, WHEEL, opposite, xpFor } from './data.js';

export function heroStats(h, id) { // h: { lv, gear: { arm, body, charm } }
  const H = HEROES[id], s = {}, g = Object.values(h.gear || {}).map((k) => GEAR[k]).filter(Boolean), sum = (k) => g.reduce((t, x) => t + (x[k] || 0), 0);
  for (const k in H.base) s[k] = Math.round(H.base[k] + H.grow[k] * (h.lv - 1)); s.maxhp = Math.round(s.hp * (1 + sum('hp'))); s.maxmp = s.mp; delete s.hp; delete s.mp;
  s.atk = s.pow + sum('pow'); s.mgk = s.mag + sum('mag'); s.def += sum('def'); s.res += sum('res'); s.spd += sum('spd'); s.regen = sum('regen'); s.wake = sum('wake'); s.save = sum('save'); s.toll = sum('toll'); return s;
}
export const techCost = (t, u) => Math.max(1, Math.ceil(t.mp * (u.save ? .5 : 1)));

export class Fight {
  // party: [{ id, lv, gear, hp, mp, tp }], foes: [{ id, x, z }]
  constructor({ party, foes, hour = null, toll = 0, canToll = true, bag = {}, rnd = Math.random, hard = 1 }) {
    this.rnd = rnd; this.hour = hour; this.base = hour; this.toll = toll; this.canToll = canToll; this.bag = bag; this.locked = 0; this.units = []; this.t = 0; this.over = null;
    party.forEach((h, i) => { const s = heroStats(h, h.id); this.units.push({ ...s, side: 'hero', id: h.id, key: h.id, name: HEROES[h.id].name, hour: HEROES[h.id].hour, lv: h.lv, tp: h.tp || 0, ref: h, hp: Math.min(h.hp ?? s.maxhp, s.maxhp), mp: Math.min(h.mp ?? s.maxmp, s.maxmp), atb: .25 + this.rnd() * .45, st: {}, x: h.x ?? -2.5, z: h.z ?? i * 1.6, r: h.id === 'gnomon' ? .6 : .4 }); });
    const n = {}; foes.forEach((f, i) => this.addFoe(f, i, n, foes, hard));
  }
  addFoe(f, i, n = {}, all = [], hard = 1) {
    const d = FOES[f.id]; n[f.id] = (n[f.id] || 0) + 1; const many = all.filter((q) => q.id === f.id).length > 1;
    const u = { ...d, side: 'foe', id: f.id, key: f.id + i, def0: d, name: d.name + (many ? ' ' + 'ABCDEF'[n[f.id] - 1] : ''), maxhp: Math.round(d.hp * hard), hp: Math.round(d.hp * hard), maxmp: 99, mp: 99, atk: d.pow, mgk: d.mag, atb: this.rnd() * .35, st: {}, x: f.x ?? 2.5, z: f.z ?? i * 1.8, r: (d.size || d.look?.size || 1) * .55, phase: 0 }; this.units.push(u); return u;
  }
  get heroes() { return this.units.filter((u) => u.side === 'hero'); } get foes() { return this.units.filter((u) => u.side === 'foe'); }
  alive(side) { return this.units.filter((u) => u.side === side && u.hp > 0); }
  speed(u) { let k = 1; if (u.st.haste) k *= 1.5; if (u.st.slow) k *= .6; if (u.side === 'foe' && this.hour && u.hour === opposite(this.hour)) k *= .75; return u.st.stop ? 0 : (.09 + u.spd * .0085) * k; }
  // Let time pass. Returns whoever just became ready.
  tick(dt) {
    this.t += dt; const now = []; if (this.locked > 0) this.locked = Math.max(0, this.locked - dt);
    for (const u of this.units) {
      if (u.hp <= 0) continue; for (const k in u.st) { u.st[k] -= dt; if (u.st[k] <= 0) { delete u.st[k]; } }
      if (u.regen || u.st.regen) { u.rg = (u.rg || 0) + dt; if (u.rg > 3) { u.rg = 0; if (u.hp < u.maxhp) { const h = Math.max(1, Math.round(u.maxhp * .035)); u.hp = Math.min(u.maxhp, u.hp + h); u.ticked = h; } } }
      const was = u.atb; u.atb = Math.min(1, u.atb + this.speed(u) * dt); if (was < 1 && u.atb >= 1) now.push(u);
    } return now;
  }
  techs(u) { // what this hero can use now, together-techs included
    const out = []; for (const k in TECHS) { const t = TECHS[k]; if (t.who === u.id && u.tp >= t.tp) out.push({ k, t, ok: u.mp >= techCost(t, u) }); else if (t.pair?.includes(u.id)) { const us = t.pair.map((p) => this.heroes.find((h) => h.id === p)); if (us.some((h) => !h || h.tp < t.need)) continue; out.push({ k, t, us, ok: us.every((h) => h.hp > 0 && h.atb >= 1 && !h.st.stop && h.mp >= techCost(t, h)) }); } } return out;
  }
  // Who an action touches if aimed at `at`.
  touched(u, t, at) {
    const foe = u.side === 'hero' ? 'foe' : 'hero', E = this.alive(foe), F = this.alive(u.side);
    switch (t.reach) {
      case 'one': return at && at.hp > 0 ? [at] : E.slice(0, 1); case 'ally': return [at || u]; case 'self': return [u]; case 'party': return F; case 'all': return E; case 'fallen': return at ? [at] : [];
      case 'ring': return E.filter((e) => e === at || Math.hypot(e.x - at.x, e.z - at.z) - e.r < t.r);
      case 'line': { const dx = at.x - u.x, dz = at.z - u.z, L = Math.hypot(dx, dz) || 1; return E.filter((e) => { if (e === at) return true; const a = ((e.x - u.x) * dx + (e.z - u.z) * dz) / L, b = Math.abs(-(e.x - u.x) * dz + (e.z - u.z) * dx) / L; return a > 0 && a < L + 3.5 && b < .75 + e.r; }); }
    } return [];
  }
  pay(u, t) { const us = t.pair ? t.pair.map((p) => this.heroes.find((h) => h.id === p)) : [u]; for (const h of us) { if (h.side === 'hero') h.mp = Math.max(0, h.mp - techCost(t, h)); h.atb = 0; } return us; }
  // One blow or one healing touch on one unit. Changes it, and returns what to show.
  strike(us, t, v, part = 1) {
    us = [].concat(us); const u = us[0], out = { v, tags: [] };
    if (t.kind === 'raise') { v.hp = Math.max(1, Math.round(v.maxhp * t.p)); v.atb = .3; v.st = {}; out.heal = v.hp; out.raise = 1; return out; }
    if (t.kind === 'heal') { const m = us.reduce((s, h) => s + h.mgk, 0) / us.length, h = Math.round((18 + m * 2.1) * t.p * (.95 + this.rnd() * .1)); if (v.hp > 0) { out.heal = Math.min(h, v.maxhp - v.hp); out.shown = h; v.hp = Math.min(v.maxhp, v.hp + h); if (t.cure) { delete v.st.stop; delete v.st.slow; } } if (t.st) this.give(v, t.st, out); return out; }
    if (t.kind === 'help') { this.give(v, t.st, out); return out; }
    if (v.hp <= 0) return out;
    const mag = t.kind === 'magic', A = us.reduce((s, h) => s + (mag ? h.mgk : h.atk), 0) / us.length * (us.length > 1 ? 1.12 : 1), D = mag ? v.res : v.def;
    let d = A * A / (A + D * 1.35) * 2.05 * t.p * part * (.93 + this.rnd() * .14); const h = t.hour; let k = 1;
    if (h && this.hour === h) { k *= 1.35; out.tags.push('hour'); }
    if (v.side === 'foe') { if (h && v.hour === opposite(h)) { k *= 1.5; out.tags.push('weak'); } else if (h && v.hour === h) { k *= .55; out.tags.push('resist'); } if (v.shut && !mag && this.hour === v.hour) { k *= .3; out.tags.push('shut'); } }
    else if (u.side === 'foe' && this.hour && u.hour === this.hour) k *= 1.12;
    else if (u.side === 'foe' && this.hour && u.hour === opposite(this.hour)) k *= .8;
    if (v.st.guard) k *= .5; if (v.st.shield) k *= .67; if (v.st.brace) k *= .5; const crit = !mag && this.rnd() < (u.side === 'hero' ? .09 : .04); if (crit) { k *= 1.7; out.crit = 1; }
    d = Math.max(1, Math.round(d * k)); v.hp = Math.max(0, v.hp - d); out.dmg = d;
    if (t.st && v.hp > 0) this.give(v, t.st, out);
    if (this.canToll) this.toll = Math.min(100, this.toll + (u.side === 'hero' ? (7 / (t.n || 1)) * (1 + (u.toll || 0)) * (t.reach === 'one' ? 1 : .6) : 3.5) + (out.tags.includes('weak') ? 3 / (t.n || 1) : 0));
    if (v.side === 'foe' && v.ph && v.hp > 0) { const p = v.ph[v.phase]; if (p && v.hp <= v.maxhp * p[0]) { v.phase++; const c = p[1]; if (c.hour) v.hour = c.hour; if (c.spd) v.spd = c.spd; v.shut = !!c.shut; if (c.lock) { this.locked = 26; this.hour = v.hour; } out.phase = c; } }
    if (v.hp <= 0) { v.st = {}; v.atb = 0; out.down = 1; } this.judge(); return out;
  }
  give(v, [k, s], out) { if (k === 'stop' && (v.wake || v.boss)) { if (v.boss) { v.atb = Math.max(0, v.atb - .45); out.tags.push('stumble'); } else out.tags.push('awake'); return; } if (k === 'stop' && v.side === 'hero') s *= .8; if (k === 'haste') delete v.st.slow; if (k === 'slow') delete v.st.haste; v.st[k] = Math.max(v.st[k] || 0, s); out.st = k; }
  item(k, v) { const it = ITEMS[k], out = { v, tags: [] }; if (it.toll) { this.toll = 100; out.toll = 1; return out; } if (it.raise) { if (v.hp > 0) return out; v.hp = Math.round(v.maxhp * it.raise); v.atb = .3; out.heal = v.hp; out.raise = 1; return out; } if (v.hp <= 0) return out; if (it.heal) { out.shown = Math.min(it.heal, v.maxhp); v.hp = Math.min(v.maxhp, v.hp + it.heal); out.heal = 1; } if (it.mp) { v.mp = Math.min(v.maxmp, v.mp + it.mp); out.mp = it.mp; } return out; }
  ring(h) { if (this.toll < 100 || this.locked > 0 || h === this.hour) return false; this.toll = 0; this.hour = h; return true; }
  judge() { if (!this.over) this.over = !this.alive('foe').length ? 'won' : !this.alive('hero').length ? 'lost' : null; return this.over; }
  // What a foe does with its turn: { t, at }
  think(u) {
    const E = this.alive('hero'), W = u.ai.reduce((s, m) => s + m.w, 0); let r = this.rnd() * W, t = u.ai[0]; for (const m of u.ai) { r -= m.w; if (r <= 0) { t = m; break; } } if (t.name === u.last && t.w === 1) t = u.ai[0]; u.last = t.name;
    const g = E.find((h) => h.st.guard); let at = E[Math.floor(this.rnd() * E.length)]; if (g && this.rnd() < .85) at = g; return { t: { ...t }, at };
  }
  spoils() { const F = this.foes; const s = { xp: 0, tp: 0, gold: 0, items: [] }; for (const f of F) { s.xp += f.xp; s.tp += f.def0.tp; s.gold += f.gold; if (f.drop && this.rnd() < f.drop[1]) s.items.push(f.drop[0]); } return s; }
}
// A sensible player, for measuring how hard a fight is. Returns { won, time, hp share, used }.
export function autoplay(f, { limit = 600, skill = 1 } = {}) {
  let used = 0; const ATT = { name: 'Attack', reach: 'one', kind: 'hit', p: 1 };
  const acts = (u, t, at) => { const us = t.pair || t.mp ? f.pay(u, t) : (u.atb = 0, [u]); for (let i = 0; i < (t.n || 1); i++) for (const v of f.touched(u, t, at)) f.strike(us, t, v); return 1; };
  let lag = 0; while (!f.over && f.t < limit) {
    if (lag > 0) { lag -= .1; } f.tick(.1 * (lag > 0 ? .6 : 1)); const E = f.alive('foe'); if (!E.length) break;
    if (skill && f.toll >= 100 && !f.locked) { const c = {}; for (const e of E) c[opposite(e.hour)] = (c[opposite(e.hour)] || 0) + e.hp; const h = Object.keys(c).sort((a, b) => c[b] - c[a])[0]; f.ring(h); }
    if (lag > 0) continue;
    const u = f.units.find((q) => q.hp > 0 && q.atb >= 1 && !q.st.stop); if (!u) continue; lag = 1.2;
    if (u.side === 'foe') { const { t, at } = f.think(u); u.atb = 0; for (const v of f.touched(u, t, at)) f.strike(u, t, v); continue; }
    lag = 1.5; const H = f.heroes, low = H.filter((h) => h.hp > 0 && h.hp < h.maxhp * .45), dead = H.filter((h) => h.hp <= 0), T = f.techs(u).filter((q) => q.ok);
    const has = (p) => T.find(p); if (dead.length) { const r = has((q) => q.t.kind === 'raise'); if (r) { acts(u, r.t, dead[0]); continue; } if (f.bag.salts > 0) { f.bag.salts--; used++; f.item('salts', dead[0]); u.atb = 0; continue; } }
    if (low.length) { const h = has((q) => q.t.kind === 'heal' && (low.length > 1 ? q.t.reach === 'party' : 1)); const it = ['tonic', 'strong', 'cordial', 'loaf'].filter((k) => f.bag[k] > 0).pop(); if (h) { acts(u, h.t, low[0]); continue; } if (it) { f.bag[it]--; used++; for (const v of ITEMS[it].all ? f.alive('hero') : [low[0]]) f.item(it, v); u.atb = 0; continue; } }
    const tgt = [...E].sort((a, b) => a.hp - b.hp)[0]; let best = null, bs = tgt.boss ? .9 : 1.05; if (skill) for (const q of T) { if (!['hit', 'magic'].includes(q.t.kind)) continue; const n = f.touched(u, q.t, tgt).length; let s = q.t.p * (q.t.n || 1) * n * (q.t.hour && q.t.hour === f.hour ? 1.35 : 1) * (q.t.hour && tgt.hour === opposite(q.t.hour) ? 1.5 : q.t.hour === tgt.hour ? .55 : 1); if (q.us) s *= 1.12 / q.us.length; if (q.t.kind === 'magic') s *= u.mgk / u.atk; s *= tgt.boss || n > 1 ? 1 : .75; if (s > bs) { bs = s; best = q; } } acts(u, best ? best.t : ATT, tgt);
  }
  const H = f.heroes; return { won: f.over === 'won', time: f.t, hp: H.reduce((s, h) => s + h.hp, 0) / H.reduce((s, h) => s + h.maxhp, 0), mp: H.reduce((s, h) => s + h.mp, 0) / H.reduce((s, h) => s + h.maxmp, 0), used };
}
export { WHEEL, xpFor };
