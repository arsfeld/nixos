// What the homepage and sync.js need to know about each game: where it keeps its save, how
// far a save has got, and how to join two saves made apart (one browser was offline).
// Adding a game: put its files in library/<name>/, add it here, and add its panel to index.html.
{
  const max = (a, b) => Math.max(a || 0, b || 0);
  const best = (a = {}, b = {}) => ({ score: max(a.score, b.score), moons: max(a.moons, b.moons) });
  const union = (a = {}, b = {}, join) => {
    const out = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = join(a[k], b[k]);
    return out;
  };
  const count = (o) => Object.keys(o || {}).length;

  // merge(mine, theirs): settings come from `mine`, progress from both.
  globalThis.GAMES = {
    rillwork: {
      key: 'rillwork.v1',
      merge: (a, b) => ({ ...b, ...a, done: union(a.done, b.done, max) }),
      progress: (s) => count(s.done) && [`${count(s.done)} of 36 machines`, count(s.done) / 36],
      home: 'body[data-s=title]',
    },
    huefall: {
      key: 'huefall.v1',
      // Coins and levels move together, so one save wins whole: the later reset, then the
      // most wins, then the most recent. The same rule the game uses for its own cloud copy.
      merge: (a, b) => {
        const by = (s) => [s.wiped || 0, s.stats?.wins || 0, s.ts || 0];
        const [x, y] = [by(a), by(b)], i = x.findIndex((v, n) => v !== y[n]);
        return i >= 0 && y[i] > x[i] ? b : a;
      },
      progress: (s) => s.stats?.pours > 0 && [`Level ${s.level}`, null],
      home: 'body:has(#home:not([hidden]))',
    },
    wishfall: {
      key: 'wishfall.v1',
      merge: (a, b) => {
        const daily = union(a.daily, b.daily, best), last = Object.keys(daily).sort().pop();
        return { ...b, ...a, done: union(a.done, b.done, best), seen: { ...b.seen, ...a.seen }, daily: last ? { [last]: daily[last] } : {} };
      },
      progress: (s) => count(s.done) && [`${count(s.done)} of 40 boards`, count(s.done) / 40],
      home: 'body:has(#title:not([hidden]))',
    },
    tidebloom: {
      key: 'tidebloom.v1',
      live: true,
      // Both saves have been paid for the same hours, so adding them up would pay twice. One
      // reef wins whole: the later reset, then the most spawnings, then whichever will have
      // gathered more an hour from now, so that something just planted counts. What only ever grows (the guide, plankton ever
      // gathered, and so the pearls due for it) is taken from both.
      merge: (a, b) => {
        const t = max(a.t, b.t) + 36e5, by = (s) => [s.wiped || 0, s.spawns || 0, (s.all || 0) + ((s.rate || 0) * (t - (s.t || 0))) / 1000, s.t || 0];
        const [x, y] = [by(a), by(b)], i = x.findIndex((v, n) => v !== y[n]), won = i >= 0 && y[i] > x[i] ? b : a;
        if (x[0] !== y[0]) return { ...won, opts: a.opts };
        return { ...won, opts: a.opts, all: max(a.all, b.all), guide: { ...a.guide, ...b.guide }, seen: { ...a.seen, ...b.seen } };
      },
      progress: (s) => count(s.guide) && [`${count(s.guide)} of 34 species`, count(s.guide) / 34],
      home: 'body:has(#title:not([hidden]))',
    },
    catchwork: {
      key: 'catchwork.v1',
      merge: (a, b) => {
        const ribbon = (x = {}, y = {}) => ({ ...y, ...x, t: Math.min(x.t || 1e9, y.t || 1e9), ...((x.clean || y.clean) && { clean: 1 }) });
        const done = union(a.done, b.done, ribbon), daily = union(a.daily, b.daily, ribbon), cur = { ...b.cur, ...a.cur };
        for (const k in cur) if ((k[0] === 'r' && done[k.slice(1)] && !(a.done?.[k.slice(1)] && a.cur?.[k])) || (k[0] === 'd' && daily[k.slice(1)] && !(a.daily?.[k.slice(1)] && a.cur?.[k]))) delete cur[k];
        return { ...b, ...a, done, daily, cur, scraps: max(a.scraps, b.scraps), seen: { ...b.seen, ...a.seen } };
      },
      progress: (s) => count(s.done) + count(s.daily) + (s.scraps || 0) > 0 && [`${count(s.done)} of 60 quilts`, count(s.done) / 60],
      home: 'body:has(#home:not([hidden]))',
    },
    sunholm: {
      key: 'sunholm.v1',
      // A town cannot be joined from two halves, so each island keeps whichever was saved last.
      merge: (a, b) => ({
        ...b, ...a, cur: (b.ts || 0) > (a.ts || 0) ? b.cur : a.cur, ts: max(a.ts, b.ts), best: max(a.best, b.best), open: max(a.open, b.open),
        towns: union(a.towns, b.towns, (x, y) => ((y?.ts || 0) > (x?.ts || 0) ? y : x)), stars: union(a.stars, b.stars, (x, y) => x | y),
      }),
      progress: (s) => {
        const n = Object.values(s.stars || {}).reduce((t, v) => t + (v & 1) + ((v >> 1) & 1) + ((v >> 2) & 1), 0);
        return n ? [`${n} of 24 stars`, n / 24] : s.towns?.[s.cur]?.p && [`${s.towns[s.cur].p} people`, null];
      },
      home: 'body[data-s=title]',
    },
    hairpin: {
      key: 'hairpin.v1',
      // Best result per event from either side; a ghost (g) belongs to the time (t) it was set in.
      merge: (a, b) => {
        const join = (x = {}, y = {}) => { const [p, q] = (y.t || Infinity) < (x.t || Infinity) ? [y, x] : [x, y]; return { ...q, ...p, s: max(x.s, y.s), ...(x.p || y.p ? { p: max(x.p, y.p) } : {}) }; };
        const daily = union(a.daily, b.daily, join), last = Object.keys(daily).sort().pop();
        return { ...b, ...a, done: union(a.done, b.done, join), seen: { ...b.seen, ...a.seen }, days: max(a.days, b.days), daily: last ? { [last]: daily[last] } : {} };
      },
      progress: (s) => { const n = Object.values(s.done || {}).filter((d) => d.s).length; return n && [`${n} of 36 events`, n / 36]; },
      home: 'body[data-s=title]',
    },
  };

  // Both sides are save strings. An unreadable one loses to the other.
  globalThis.mergeSaves = (name, mine, theirs) => {
    const read = (s) => { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : null; } catch { return null; } };
    const a = read(mine), b = read(theirs);
    if (!a) return b ? theirs : mine;
    return b ? JSON.stringify(GAMES[name].merge(a, b)) : mine;
  };
}
