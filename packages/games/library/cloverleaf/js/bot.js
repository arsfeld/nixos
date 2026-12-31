// Somebody to play the game when nobody is: the city behind the title, the pictures on the homepage
// and the check that every city can be played. It keeps each colour to its own streets where it can.
export class Bot {
  constructor(sim, { fuss = 1 } = {}) { this.s = sim; this.fuss = fuss; this.next = 0; }
  owner() { // which colours use each paved tile
    const s = this.s, own = new Map();
    for (const h of s.houses) { const seen = new Set([h.t]), q = [h.t]; while (q.length) { const t = q.pop(); if (!s.at.has(t)) { if (!own.has(t)) own.set(t, new Set()); own.get(t).add(h.color); } if (t !== h.t && s.at.has(t)) continue; for (const l of s.arms[t]) { const u = s.other(l, t); if (!seen.has(u)) { seen.add(u); q.push(u); } } } }
    return own;
  }
  reaches(b) { // does this building have what it needs at the other end of its road?
    const s = this.s; if (b.door < 0) return false;
    return (b.big ? s.houses : s.shops).some((o) => o.color === b.color && o.door >= 0 && s.route(b.node, o.node));
  }
  connect(b) {
    const s = this.s, own = this.owner(), left = s.left('roads'), goal = new Set();
    // Joining any street that already leads to the right place is as good as going all the way.
    for (const o of b.big ? s.houses : s.shops) if (o.color === b.color) { if (o.door >= 0) { const q = [o.node], seen = new Set(q); while (q.length) { const t = q.pop(); if (!s.at.has(t) && !s.kind[t]) goal.add(t); if (t !== o.node && s.at.has(t)) continue; for (const l of s.arms[t]) { const u = s.other(l, t); if (l.from === undefined && !seen.has(u)) { seen.add(u); q.push(u); } } } } else for (const t of o.big ? o.lot : [o.t]) goal.add(t); }
    const from = b.big ? b.lot : [b.t]; let best = null;
    for (const f of from) {
      const cost = new Map([[f, 0]]), prev = new Map(), open = [f];
      while (open.length) {
        let i = 0; for (let j = 1; j < open.length; j++) if (cost.get(open[j]) < cost.get(open[i])) i = j;
        const t = open.splice(i, 1)[0]; if (t !== f && goal.has(t)) { if (!best || cost.get(t) < best.c) { const path = [t]; let u = t; while (u !== f) { u = prev.get(u); path.push(u); } best = { c: cost.get(t), path: path.reverse() }; } break; }
        if (t !== f && s.at.has(t)) continue;
        for (let d = 0; d < 8; d++) {
          const u = s.step(t, d); if (u < 0 || from.includes(u)) continue;
          const had = s.link(t, u); if (!had) { const why = s.cannot(t, u); if (why && why !== 'roads') continue; }
          if (had && (had.from !== undefined && had.from !== t)) continue;
          let c = (d & 1 ? 1.35 : 1) * (had ? .45 : 1); if (s.at.has(u) && !goal.has(u)) continue;
          if (s.kind[u] && !had) c += 1.2; const o = own.get(u); if (o && !o.has(b.color)) c += 1.5 * this.fuss * o.size; if (!had && s.paved(u)) c += .6;
          // Leave a little air round other people's doors.
          for (let e = 0; e < 8; e += 2) { const v = s.step(u, e), q = v >= 0 && s.at.get(v); if (q && q !== b && !s.paved(u)) c += .25; }
          const n = cost.get(t) + c; if (n < (cost.get(u) ?? 1e9)) { cost.set(u, n); prev.set(u, t); if (!open.includes(u)) open.push(u); }
        }
      }
    }
    if (!best) return false;
    let need = 0; for (const t of best.path) if (!s.at.has(t) && !s.paved(t)) need++; if (need > left) return false;
    for (let i = 1; i < best.path.length; i++) if (!s.link(best.path[i - 1], best.path[i]) || s.link(best.path[i - 1], best.path[i]).dying) { const why = s.lay(best.path[i - 1], best.path[i]); if (why && why !== 'there') return false; }
    return true;
  }
  tick() {
    const s = this.s; if (s.offer) { this.pick(); return; } if (s.over || s.t < this.next) return; this.next = s.t + .8;
    for (const b of [...s.shops, ...s.houses]) if (!this.reaches(b) && this.connect(b)) return;
    if (s.t % 7 < .9) this.improve();
  }
  pick() { const s = this.s, w = { roads: s.left('roads') < 16 ? 9 : 3, bridge: s.left('bridge') ? 2 : 6, tunnel: s.left('tunnel') ? 1 : 5, way: 7, ring: 4, light: 5 }, p = s.offer.picks; s.choose(w[p[0].kind] >= w[p[1].kind] ? 0 : 1); }
  improve() {
    const s = this.s, busy = new Map(); for (const c of s.cars) if (c.piece && c.v < .3 && c.askTurn && c.asked) busy.set(c.askTurn.via, (busy.get(c.askTurn.via) || 0) + 1);
    const hot = [...busy].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
    for (const t of hot) { if (busy.get(t) < 2) break; if (s.left('ring') > 0 && s.canRing(t)) { s.putRing(t); return; } if (s.left('light') > 0 && s.putLight(t)) return; }
    if (s.left('way') > 0) { // from beside the busiest car park to beside its furthest homes
      const w = [...s.shops].sort((a, b) => b.pins - a.pins)[0], hs = s.houses.filter((h) => h.color === w.color && h.door >= 0).sort((a, b) => s.gap(b.t, w.node) - s.gap(a.t, w.node));
      if (w.door >= 0) for (const h of hs) if (s.gap(h.t, w.node) > 6 && !s.kind[h.door] && !s.kind[w.door] && s.putWay(h.door, w.door)) return;
    }
  }
}
