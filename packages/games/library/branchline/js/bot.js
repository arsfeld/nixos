// Plays the railway well enough to tell whether a region can be won, and lays out the railway
// behind the title screen.
import { PERKS } from './data.js';
import { MONTH } from './sim.js';

const TASTE = ['wagons', 'freight', 'fares', 'posters', 'pace', 'homes', 'works', 'porters', 'firing', 'track', 'grant', 'bridge', 'tunnel'];
export class Bot {
  constructor(sim, { every = 2, lines = 30 } = {}) { this.sim = sim; this.every = every; this.lines = lines; this.next = .5; }
  tick() {
    const s = this.sim; if (s.offer) s.choose([...s.offer].sort((a, b) => TASTE.indexOf(a) - TASTE.indexOf(b))[0]);
    if (s.t < this.next) return; this.next = s.t + MONTH * this.every;
    for (const q of s.stations) if (q.size < 2 && q.jam > .7 && s.cash > 60000) s.enlarge(q);
    for (const l of s.lines) if (!l.cut && l.trains.length >= s.room(l) && s.left(l) > 1.5 && l.held < .2) { const m = s.more(l)[0]; if (m && s.cash > m.cost + 60000) { s.enlarge(m.st); break; } }
    if (s.dated().length && s.cash > s.renewCost() * 1.6) s.renew();
    if (s.loan && s.cash > 250000 + s.loan) s.repay(s.loan);
    if (s.lines.length >= this.lines) return;
    const all = [], P = s.places, k = s.contract; for (const a of P) for (const b of P) if (a.id < b.id && !s.between(a, b)) {
      const t = s.trades(a, b); if (!t.length) continue; const d = Math.hypot(a.x - b.x, a.y - b.y); let v = 0; for (const q of t) v += s.supply(q.from) * d * s.worth(q.c, 1.3) * (s.lines.some((l) => l.trades.some((z) => z.c === q.c && z.from === q.from)) ? .25 : 1) * (q.from.each && !(q.from.in > 5) ? .05 : 1);
      if (k?.kind === 'link' && k.a === a.id && k.b === b.id) v += k.pay * .6; for (const g of s.region.goals) if (g.t === 'links' && t.some((q) => q.c === 'people')) v *= 1.5; all.push([v / (d + 18), a, b]);
    }
    all.sort((a, b) => b[0] - a[0]); for (const [, a, b] of all.slice(0, 3)) { const p = s.plan(a, b, { fast: s.cash > 400000 }); if (!p.ok) { (this.bad ||= []).push([a.name, b.name, p.why]); continue; } const need = p.cost + 12000; if (s.cash + s.most - s.loan < need || p.est.year < p.cost * .07) continue; while (s.cash < need && s.borrow()); if (s.cash >= p.cost) { s.build(p); return; } }
  }
}
export { PERKS };
