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
      progress: (s) => count(s.done) && [`${count(s.done)} of 60 boards`, count(s.done) / 60],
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
      progress: (s) => count(s.done) + count(s.daily) + (s.scraps || 0) > 0 && [`${count(s.done)} of 60 constellations`, count(s.done) / 60],
      home: 'body:has(#home:not([hidden]))',
    },
    sunholm: {
      key: 'sunholm.v1',
      // A town cannot be joined from two halves, so each island keeps whichever was saved last.
      merge: (a, b) => ({
        ...b, ...a, cur: (b.ts || 0) > (a.ts || 0) ? b.cur : a.cur, ts: max(a.ts, b.ts), best: max(a.best, b.best), open: max(a.open, b.open),
        towns: union(a.towns, b.towns, (x, y) => ((y?.ts || 0) > (x?.ts || 0) ? y : x)), stars: union(a.stars, b.stars, (x, y) => x | y),
      }),
      // The account's towns stay, however recently the guest built on the same island.
      guest: (s, account) => ({ ...s, ts: 0, towns: Object.fromEntries(Object.entries(s.towns || {}).filter(([k]) => !account.towns?.[k])) }),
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
        const join = (x = {}, y = {}) => { const [p, q] = (y.t || Infinity) < (x.t || Infinity) ? [y, x] : [x, y]; return { ...q, ...p, s: max(x.s, y.s), ...(x.p || y.p ? { p: max(x.p, y.p) } : {}), ...(x.w || y.w ? { w: max(x.w, y.w) } : {}) }; };
        const daily = union(a.daily, b.daily, join), last = Object.keys(daily).sort().pop();
        return { ...b, ...a, done: union(a.done, b.done, join), seen: { ...b.seen, ...a.seen }, days: max(a.days, b.days), daily: last ? { [last]: daily[last] } : {},
          // Money is what was won less what the parts cost, so neither side can spend it twice.
          ...(a.won || b.won ? { won: max(a.won, b.won) } : {}), parts: union(a.parts, b.parts, (x = [], y = []) => [0, 1, 2, 3].map((i) => max(x[i], y[i]))) };
      },
      progress: (s) => { const n = Object.values(s.done || {}).filter((d) => d.s).length; return n && [`${n} of 42 events`, n / 42]; },
      home: 'body[data-s=title]',
    },
    tilewright: {
      key: 'tilewright.v1',
      merge: (a, b) => {
        const join = (x = {}, y = {}) => ({ t: Math.min(x.t || 1e9, y.t || 1e9), ...((x.clean || y.clean) && { clean: 1 }) });
        const done = union(a.done, b.done, join), daily = union(a.daily, b.daily, join), cur = { ...b.cur, ...a.cur };
        // A picture finished on one side is not still half done on the other, unless it is being played again.
        const over = (k, all, mine) => all[k.slice(1)] && !(mine?.[k.slice(1)] && a.cur?.[k]);
        for (const k in cur) if ((k[0] === 'r' && over(k, done, a.done)) || (k[0] === 'd' && over(k, daily, a.daily))) delete cur[k];
        return { ...b, ...a, done, daily, cur, made: max(a.made, b.made), seen: { ...b.seen, ...a.seen } };
      },
      progress: (s) => count(s.done) + count(s.daily) + (s.made || 0) > 0 && [`${count(s.done)} of 100 pictures`, count(s.done) / 100],
      home: 'body:has(#home:not([hidden]))',
    },
    cloverleaf: {
      key: 'cloverleaf.v1',
      merge: (a, b) => {
        const join = (x = {}, y = {}) => ({ s: max(x.s, y.s), w: max(x.w, y.w), k: max(x.k, y.k) }), late = (b.ts || 0) > (a.ts || 0) ? b : a;
        // One city is under way at a time: the one touched last, or none if it was finished since.
        return { ...b, ...a, best: union(a.best, b.best, join), daily: union(a.daily, b.daily, join), cur: late.cur || null, ts: max(a.ts, b.ts), trips: max(a.trips, b.trips), seen: { ...b.seen, ...a.seen } };
      },
      // A city under way on the account is not swapped for one a guest began.
      guest: (a, b) => (b.cur ? { ...a, cur: b.cur, ts: b.ts } : a),
      progress: (s) => { const n = Object.values(s.best || {}).reduce((k, c) => k + (c.k || 0), 0); return (count(s.best) > 0 || s.cur) && [`${n} of 24 stars`, n / 24]; },
      home: 'body[data-s=title]',
    },
    trestle: {
      key: 'trestle.v1',
      // The cheapest crossing and the most stars from either side; each bridge as it was last built.
      merge: (a, b) => {
        const last = (x, y) => ((y?.t || 0) > (x?.t || 0) ? y : x) || {}, join = (x = {}, y = {}) => ({ ...last(x, y), ...(x.c || y.c ? { c: Math.min(x.c || 1e9, y.c || 1e9), s: max(x.s, y.s) } : {}) });
        return { ...b, ...a, done: union(a.done, b.done, join), designs: union(a.designs, b.designs, last), daily: union(a.daily, b.daily, join), seen: { ...b.seen, ...a.seen }, ts: max(a.ts, b.ts) };
      },
      progress: (s) => count(s.done) > 0 && [`${count(s.done)} of 36 crossings`, count(s.done) / 36],
      home: 'body[data-s=title]',
    },
    stillhour: {
      key: 'stillhour.v1',
      // Three journeys, known by their id: the later copy of each, and a new one takes an empty place.
      merge: (a, b) => {
        const gone = [...new Set([...(b.gone || []), ...(a.gone || [])])].slice(-30), live = (s) => (s?.at && !gone.includes(s.id) ? s : null);
        const theirs = (b.slots || []).map(live).filter(Boolean), slots = [0, 1, 2].map((i) => live(a.slots?.[i])).map((s) => { const t = s && theirs.find((q) => q.id === s.id); return t && t.when > s.when ? t : s; });
        for (const t of theirs.sort((x, y) => y.when - x.when)) if (!slots.some((s) => s?.id === t.id)) {
          let i = slots.indexOf(null); if (i < 0) { i = slots.reduce((k, s, n) => (s.when < slots[k].when ? n : k), 0); if (slots[i].when > t.when) continue; } slots[i] = t;
        }
        return { ...b, ...a, slots, gone };
      },
      // A guest's journeys go only where the account has room.
      guest: (a, b) => { const has = (b.slots || []).filter((s) => s?.at), ids = has.map((s) => s.id); let room = 3 - has.length; return { ...a, gone: [], slots: (a.slots || []).map((s) => (s?.at && (ids.includes(s.id) || room-- > 0) ? s : null)) }; },
      progress: (s) => { const j = (s.slots || []).filter((q) => q?.at).sort((x, y) => y.when - x.when)[0]; return j && (j.f?.end ? ['The day is moving', 1] : [`Level ${j.heroes.kes.lv}`, j.step / 19]); },
      home: 'body[data-s=title]',
    },
    branchline: {
      key: 'branchline.v1',
      // A railway cannot be joined from two halves, so each region keeps whichever was saved last.
      merge: (a, b) => ({
        ...b, ...a, cur: (b.ts || 0) > (a.ts || 0) ? b.cur : a.cur, ts: max(a.ts, b.ts), seen: { ...b.seen, ...a.seen },
        games: union(a.games, b.games, (x, y) => ((y?.ts || 0) > (x?.ts || 0) ? y : x)), stars: union(a.stars, b.stars, (x, y) => x | y),
      }),
      // The account's railways stay, however recently the guest built in the same region.
      guest: (s, account) => ({ ...s, ts: 0, games: Object.fromEntries(Object.entries(s.games || {}).filter(([k]) => !account.games?.[k])) }),
      progress: (s) => {
        const n = Object.values(s.stars || {}).reduce((t, v) => t + (v & 1) + ((v >> 1) & 1) + ((v >> 2) & 1), 0);
        return n ? [`${n} of 18 stars`, n / 18] : count(s.games) > 0 && ['Railway under way', null];
      },
      home: 'body[data-s=title]',
    },
    unicorn: {
      key: 'cotton-candy-unicorn',
      // The further game wins whole: more rainbows finished, then more stripes on this one.
      merge: (a, b) => {
        const by = (s) => (s.rounds || 0) * 8 + count(s.stripes);
        // What was won, and who was fed, is kept from both. Older saves list only what is worn.
        const both = (f) => [...new Set([...f(a), ...f(b)])];
        return { ...(by(b) > by(a) ? b : a), sound: a.sound, have: both((s) => s.have || Object.values(s.wear || {})), friends: both((s) => s.friends || []) };
      },
      progress: (s) => (count(s.stripes) > 0 ? [`${count(s.stripes)} of 7 rainbow stripes`, count(s.stripes) / 7] : s.rounds > 0 && [s.rounds === 1 ? '1 rainbow' : `${s.rounds} rainbows`, null]),
      home: 'body[data-s=title]',
    },
    nds: {
      key: 'nds.v1',
      // One .sav per game code; each browser keeps its newest save of each game.
      merge: (a, b) => ({
        ...b, ...a,
        saves: union(a.saves, b.saves, (x, y) => ((y?.t || 0) > (x?.t || 0) ? y : x)),
      }),
      progress: (s) => {
        const latest = Object.values(s.saves || {}).reduce((x, y) => ((y?.t || 0) > (x?.t || 0) ? y : x), null);
        return latest?.n && [latest.n, null];
      },
      home: 'body[data-s=title]',
    },
    gen1recomp: {
      key: 'gen1recomp.v1',
      // The game's save files: the newest copy of each. A deleted one is kept as just its time.
      merge: (a, b) => {
        const late = (x, y) => ((y?.t || 0) > (x?.t || 0) ? y : x);
        return { ...b, ...a, files: union(a.files, b.files, late), last: late(a.last, b.last) };
      },
      progress: (s) => s.last?.n && [s.last.n, null],
      home: 'body:has(#title:not([hidden]))',
    },
  };

  // Both sides are save strings. An unreadable one loses to the other. With `guest`, `mine` was
  // played before signing in: the account's settings stay, and a guest who started over does not
  // start the account over.
  const read = (s) => { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : null; } catch { return null; } };
  globalThis.mergeSaves = (name, mine, theirs, guest) => {
    const a = read(mine), b = read(theirs), { merge, guest: fit } = GAMES[name];
    if (!a) return b ? theirs : mine;
    if (!b) return mine;
    if (!guest) return JSON.stringify(merge(a, b));
    return JSON.stringify(merge(b, { ...(fit ? fit(a, b) : a), wiped: b.wiped }));
  };

  // When a game was last played in this browser, or in another that has been heard of. It has a
  // key of its own because opening a game counts, even if nothing in its save changes.
  globalThis.playedAt = (name, t) => {
    try {
      const was = Number(localStorage.getItem('played.' + name)) || 0;
      if (t > was) localStorage.setItem('played.' + name, t);
      return Math.max(was, t || 0);
    } catch { return t || 0; }
  };

  // Decide what this browser's copy of a game should be, given who is signed in (null: nobody)
  // and the save the server holds for them, and write it to localStorage. Beside the game's own
  // key, `sync.<game>` says whose copy it is, the server revision it grew from, and whether it
  // has changes the server lacks (dirty).
  //   nobody signed in   the copy is left alone, and still belongs to whoever it did: a login
  //                      that expired is no reason to lose anything
  //   same person        the newer wins, or the two are merged
  //   a guest's copy     joins the account it is signed in to
  //   someone else's     put aside if the server lacks any of it, for when they are back
  globalThis.settleSave = (name, user, cloud) => {
    const { key } = GAMES[name], META = 'sync.' + name;
    const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
    const put = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
    const was = get(key);
    let mine = was, meta = read(get(META)) || { user: null, rev: 0, dirty: true };
    if (user && meta.user && meta.user !== user) {
      if (meta.dirty && mine !== null) put(`${META}@${meta.user}`, JSON.stringify({ rev: meta.rev, mine }));
      const kept = read(get(`${META}@${user}`));
      mine = kept ? kept.mine : null;
      meta = { user, rev: kept ? kept.rev : 0, dirty: true };
      put(`${META}@${user}`, null);
      put('played.' + name, null);
    }
    let { rev } = meta, dirty = mine !== null && meta.dirty;
    // A page kept for offline play carries an old save, so only a newer revision counts.
    if (user && cloud.data !== null && cloud.rev > rev) {
      mine = dirty ? mergeSaves(name, mine, cloud.data, !meta.user) : cloud.data;
      rev = cloud.rev; dirty = mine !== cloud.data;
    }
    const owner = user || meta.user;
    if (mine !== was) put(key, mine);
    if (mine !== null) put(META, JSON.stringify({ user: owner, rev, dirty }));
    else put(META, null);
    return { mine, owner, rev, dirty };
  };
}
