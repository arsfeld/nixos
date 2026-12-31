// The rules of a puzzle, and a solver that only ever reasons the way a person can.
//
// A puzzle is n by n squares cut into n regions. Every row, column and region holds k stars, and no
// two stars touch, not even at a corner. Some squares hold a clue instead of room for a star:
//   comet  { c, d }  at least one star lies in the direction it looks (0 right, 1 down, 2 left, 3 up)
//   moon   { c, n }  exactly n stars lie in the squares around it
//
// The solver has two moves, and every puzzle in the game can be finished with them:
//   group   list every way one group could be filled: a square used by all of them has a star, a
//           square ruled out by all of them has none
//   sets    when some rows (or columns) and some regions must share exactly the same stars, the
//           rest of either is empty
// The same steps, in the same order, are what the game's hints explain.
(() => {
  const W = 4; // 32-bit words in a set of squares
  const bit = (m, i) => (m[i >> 5] >>> (i & 31)) & 1;
  const add = (m, i) => { m[i >> 5] |= 1 << (i & 31); };
  const none = () => new Int32Array(W);

  // "7" size, "1" stars each, regions as letters, then clues: m<square><dir> and y<square><count>,
  // squares as two base-36 digits.
  function parse(s) {
    const [head, map, ...rest] = s.split('.');
    const n = parseInt(head[0], 36), k = +head[1], reg = [...map].map((ch) => ch.charCodeAt(0) - 97);
    const comets = [], moon = [];
    for (const t of rest) { const c = parseInt(t.slice(1, 3), 36), v = +t[3]; t[0] === 'm' ? comets.push({ c, d: v }) : moon.push({ c, n: v }); }
    return { n, k, reg, comets, moon };
  }
  const sq = (c) => c.toString(36).padStart(2, '0');
  const write = (q) => [q.n.toString(36) + q.k, q.reg.map((r) => String.fromCharCode(97 + r)).join(''), ...q.comets.map((m) => 'm' + sq(m.c) + m.d), ...q.moon.map((y) => 'y' + sq(y.c) + y.n)].join('.');

  const around = (n, c) => {
    const x = c % n, y = (c / n) | 0, out = [];
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if ((i || j) && x + i >= 0 && x + i < n && y + j >= 0 && y + j < n) out.push(c + j * n + i);
    return out;
  };
  const sight = (n, c, d) => {
    const dx = [1, 0, -1, 0][d], dy = [0, 1, 0, -1][d], out = [];
    for (let x = c % n + dx, y = ((c / n) | 0) + dy; x >= 0 && x < n && y >= 0 && y < n; x += dx, y += dy) out.push(y * n + x);
    return out;
  };

  // Everything about a puzzle that does not change while it is being solved.
  function board(q) {
    const { n, k } = q, N = n * n, groups = [], of = Array.from({ length: N }, () => []);
    const group = (type, i, cells, need, atLeast) => {
      const g = { id: groups.length, type, i, cells, need, atLeast: !!atLeast, mask: none() };
      for (const c of cells) { add(g.mask, c); if (!atLeast) of[c].push(g.id); }
      groups.push(g);
    };
    const all = [...Array(N).keys()];
    for (let r = 0; r < n; r++) group('row', r, all.slice(r * n, r * n + n), k);
    for (let c = 0; c < n; c++) group('col', c, all.filter((i) => i % n === c), k);
    for (let p = 0; p < n; p++) group('region', p, all.filter((i) => q.reg[i] === p), k);
    q.moon.forEach((y, i) => group('moon', i, around(n, y.c), y.n));
    q.comets.forEach((m, i) => group('comet', i, sight(n, m.c, m.d), 1, true));
    const near = all.map((c) => { const m = none(); for (const o of around(n, c)) add(m, o); return m; });
    return { q, n, k, N, groups, of, near };
  }

  // state: 0 not known, 1 star, 2 no star
  const start = (b) => { const s = new Uint8Array(b.N); for (const o of [...b.q.comets, ...b.q.moon]) s[o.c] = 2; return s; };

  function view(b, s) {
    const open = none(), need = new Int8Array(b.groups.length);
    for (let c = 0; c < b.N; c++) if (!s[c]) add(open, c);
    for (const g of b.groups) { let v = g.need; for (const c of g.cells) if (s[c] === 1) v--; need[g.id] = v; }
    return { open, need };
  }
  const outOf = (m, open, N) => { const r = []; for (let w = 0; w < W; w++) { let v = m[w] & open[w]; while (v) { const l = v & -v; r.push(w * 32 + 31 - Math.clz32(l)); v ^= l; } } return r; };

  // Squares that the stars already placed rule out.
  function direct(b, s) {
    const { need } = view(b, s), out = new Set();
    for (let c = 0; c < b.N; c++) if (s[c] === 1) for (const o of around(b.n, c)) if (!s[o]) out.add(o);
    for (const g of b.groups) if (!g.atLeast && need[g.id] <= 0) for (const c of g.cells) if (!s[c]) out.add(c);
    return [...out];
  }

  // Every way to fill one group. Returns what all the ways agree on, or null for no way at all.
  function agree(b, g, v) {
    const m = v.need[g.id], cells = outOf(g.mask, v.open, b.N);
    if (m <= 0) return { put: [], out: [], ways: 1 };
    const kill = none().fill(-1), use = none().fill(-1), pick = [], k = none(), u = none();
    let ways = 0;
    const count = new Int8Array(b.groups.length);
    const go = (from) => {
      if (pick.length === m) {
        ways++; k.fill(0); u.fill(0);
        for (const c of pick) { add(u, c); const nr = b.near[c]; for (let w = 0; w < W; w++) k[w] |= nr[w]; for (const id of b.of[c]) if (count[id] === v.need[id]) { const gm = b.groups[id].mask; for (let w = 0; w < W; w++) k[w] |= gm[w]; } }
        for (let w = 0; w < W; w++) { kill[w] &= k[w] & ~u[w]; use[w] &= u[w]; }
        return;
      }
      next: for (let i = from; i <= cells.length - (m - pick.length); i++) {
        const c = cells[i];
        for (const p of pick) if (bit(b.near[p], c)) continue next;
        for (const id of b.of[c]) if (count[id] >= v.need[id]) continue next;
        for (const id of b.of[c]) count[id]++;
        pick.push(c); go(i + 1); pick.pop();
        for (const id of b.of[c]) count[id]--;
      }
    };
    go(0);
    return ways ? { put: outOf(use, v.open, b.N), out: outOf(kill, v.open, b.N), ways, cells } : null;
  }

  const combos = (n, s) => { const out = [], go = (a, i) => { if (a.length === s) { out.push(a); return; } for (; i < n; i++) go([...a, i], i + 1); }; go([], 0); return out; };
  const COMBO = {}; const pickSets = (n, s) => (COMBO[n * 10 + s] ??= combos(n, s));

  function sets(b, v, size) {
    const { n } = b, regions = b.groups.slice(2 * n, 3 * n).filter((p) => v.need[p.id] > 0), opens = regions.map((p) => { const m = none(); for (let w = 0; w < W; w++) m[w] = p.mask[w] & v.open[w]; return m; });
    let best = null;
    for (const axis of [0, 1]) for (const pick of pickSets(n, size)) {
      const lines = pick.map((i) => b.groups[axis * n + i]); let need = 0, un = none(), dull = false;
      for (const l of lines) { if (v.need[l.id] <= 0) dull = true; need += v.need[l.id]; for (let w = 0; w < W; w++) un[w] |= l.mask[w]; }
      if (dull) continue;
      // regions that lie wholly inside these lines
      const inside = [], meet = []; let sumIn = 0, sumMeet = 0; const mi = none(), mm = none();
      regions.forEach((p, i) => {
        let inn = true, any = false;
        for (let w = 0; w < W; w++) { if (opens[i][w] & ~un[w]) inn = false; if (opens[i][w] & un[w]) any = true; }
        if (inn) { inside.push(p); sumIn += v.need[p.id]; for (let w = 0; w < W; w++) mi[w] |= p.mask[w]; }
        if (any) { meet.push(p); sumMeet += v.need[p.id]; for (let w = 0; w < W; w++) mm[w] |= p.mask[w]; }
      });
      const take = (kind, ps, m) => { const out = outOf(m, v.open, b.N); if (out.length && (!best || out.length > best.out.length)) best = { how: kind, axis, lines: lines.map((l) => l.id), regions: ps.map((p) => p.id), out, put: [], size }; };
      if (sumIn === need && inside.length < regions.length) take('inside', inside, un.map((x, w) => x & ~mi[w]));
      if (sumMeet === need) take('meet', meet, mm.map((x, w) => x & ~un[w]));
    }
    return best;
  }

  // The easiest next step from this state. Assumes the direct marks are already made.
  // null: nothing left to find. { bad: true }: the state cannot be completed.
  function step(b, s, deep = 4) {
    const v = view(b, s); let put = null, out = null;
    for (const g of b.groups) {
      if (v.need[g.id] < 0 && !g.atLeast) return { bad: true };
      if (v.need[g.id] <= 0) continue;
      const a = agree(b, g, v);
      if (!a) return { bad: true, group: g.id };
      const cost = a.ways + (g.type === 'region' ? 0 : .5) + (v.need[g.id] - 1) * 2;
      if (a.put.length && (!put || cost < put.cost)) put = { how: 'only', group: g.id, put: a.put, out: [], cost, ways: a.ways, cells: a.cells };
      if (a.out.length && (!out || cost < out.cost)) out = { how: 'group', group: g.id, put: [], out: a.out, cost, ways: a.ways, cells: a.cells };
    }
    if (put && put.ways === 1) return put;
    if (out && out.cost < 7) return put && put.cost < out.cost ? put : out;
    for (let z = 1; z <= Math.min(2, deep); z++) { const r = sets(b, v, z); if (r) return r; }
    if (put || out) return put || out;
    for (let z = 3; z <= Math.min(deep, b.n - 1); z++) { const r = sets(b, v, z); if (r) return r; }
    return null;
  }
  const WEIGHT = (st) => (st.how === 'only' ? (st.ways === 1 ? 1 : 3) : st.how === 'group' ? 2 + st.cost * .35 : [0, 4, 8, 15, 22][st.size]);

  function solve(q, deep = 4) {
    const b = board(q), s = start(b); let score = 0, steps = 0, hard = 0;
    for (;;) {
      for (;;) { const d = direct(b, s); if (!d.length) break; for (const c of d) s[c] = 2; }
      const st = step(b, s, deep);
      if (!st) break;
      if (st.bad) return { ok: false, bad: true, s, left: 999 };
      for (const c of st.put) s[c] = 1; for (const c of st.out) s[c] = 2;
      steps++; const w = WEIGHT(st); score += w; hard = Math.max(hard, w);
    }
    const left = s.reduce((a, x) => a + !x, 0), { need } = view(b, s);
    const ok = !left && b.groups.every((g) => (g.atLeast ? need[g.id] <= 0 : need[g.id] === 0));
    return { ok, bad: !left && !ok, s, left, score, steps, hard };
  }

  // Turned and flipped puzzles are new puzzles to the eye: t from 0 to 7.
  function turn(q, t) {
    const { n } = q, map = (c) => { let x = c % n, y = (c / n) | 0; if (t & 4) x = n - 1 - x; for (let i = 0; i < (t & 3); i++) [x, y] = [n - 1 - y, x]; return y * n + x; };
    const dir = (d) => { if (t & 4 && !(d & 1)) d = 2 - d; return (d + (t & 3)) % 4; }, reg = []; q.reg.forEach((r, c) => { reg[map(c)] = r; });
    return { n, k: q.k, reg, comets: q.comets.map((m) => ({ c: map(m.c), d: dir(m.d) })), moon: q.moon.map((y) => ({ c: map(y.c), n: y.n })) };
  }

  globalThis.Logic = { parse, write, around, sight, board, start, view, direct, step, solve, turn };
})();
