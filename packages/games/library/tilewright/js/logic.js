/* The rules of a number picture, without a page: clues, what follows from them, and patterns.
   A cell is 0 unknown, 1 filled, 2 known empty. A line is an array of cells; its clues are the
   lengths of its runs of filled cells, in order. */
globalThis.Logic = (() => {
  const runs = (line) => { const out = []; let n = 0; for (const v of line) if (v === 1) n++; else if (n) { out.push(n); n = 0; } if (n) out.push(n); return out; };
  const rowOf = (w, y) => Array.from({ length: w }, (_, x) => y * w + x), colOf = (w, h, x) => Array.from({ length: h }, (_, y) => y * w + x);

  // A puzzle from its answer: every line with its cells and clues, rows first.
  function puzzle(w, h, sol) {
    const lines = []; for (let y = 0; y < h; y++) lines.push({ row: true, i: y, cells: rowOf(w, y) }); for (let x = 0; x < w; x++) lines.push({ row: false, i: x, cells: colOf(w, h, x) });
    for (const l of lines) l.clue = runs(l.cells.map((c) => sol[c]));
    return { w, h, sol, lines };
  }

  // What every arrangement of the clues that fits the line agrees on. null if none fits.
  // fits(i, k): cells from i on can hold clues from k on. can: which cells may be filled, or empty.
  function squeeze(line, clue) {
    const n = line.length, m = clue.length, memo = new Int8Array((n + 2) * (m + 1)), fill = new Uint8Array(n), gap = new Uint8Array(n);
    const run = (i, len) => { if (i + len > n) return false; for (let j = i; j < i + len; j++) if (line[j] === 2) return false; return line[i + len] !== 1; };
    const fits = (i, k) => {
      if (i >= n) return k === m; const at = i * (m + 1) + k; if (memo[at]) return memo[at] > 0;
      let ok = false;
      if (line[i] !== 1 && fits(i + 1, k)) { gap[i] = 1; ok = true; }
      if (k < m && run(i, clue[k]) && fits(Math.min(n, i + clue[k] + 1), k + 1)) { for (let j = i; j < i + clue[k]; j++) fill[j] = 1; if (i + clue[k] < n) gap[i + clue[k]] = 1; ok = true; }
      memo[at] = ok ? 1 : -1; return ok;
    };
    if (!fits(0, 0)) return null;
    return Array.from(line, (v, i) => v || (fill[i] && !gap[i] ? 1 : gap[i] && !fill[i] ? 2 : 0));
  }

  // The leftmost place each run can go: reversed, the rightmost.
  function leftmost(line, clue) {
    const n = line.length, out = [];
    const go = (i, k) => {
      if (k === clue.length) { for (let j = i; j < n; j++) if (line[j] === 1) return false; return true; }
      for (let s = i; s + clue[k] <= n; s++) {
        let ok = line[s + clue[k]] !== 1; for (let j = s; ok && j < s + clue[k]; j++) if (line[j] === 2) ok = false;
        if (ok) { out[k] = s; if (go(s + clue[k] + 1, k + 1)) return true; } if (line[s] === 1) return false;
      }
      return false;
    };
    return go(0, 0) ? out.slice(0, clue.length) : null;
  }
  const rightmost = (line, clue) => { const n = line.length, r = leftmost([...line].reverse(), [...clue].reverse()); return r && r.reverse().map((s, i) => n - s - clue[i]); };

  // Solve by looking at one line at a time, as a person does. rounds measures how hard it was.
  function solve(p, start) {
    const st = start ? Uint8Array.from(start) : new Uint8Array(p.w * p.h); let left = st.reduce((n, v) => n + !v, 0), rounds = 0, looks = 0, dirty = new Set(p.lines);
    while (dirty.size && left) {
      const now = dirty; dirty = new Set(); rounds++;
      for (const l of now) {
        looks++; const got = squeeze(l.cells.map((c) => st[c]), l.clue); if (!got) return { st, left, bad: true };
        got.forEach((v, i) => { const c = l.cells[i]; if (v !== st[c]) { st[c] = v; left--; dirty.add(p.lines[l.row ? p.h + (c % p.w) : (c / p.w) | 0]); } });
      }
    }
    return { st, left, rounds, looks };
  }

  // Which of a line's numbers are certainly placed: runs closed off from either end.
  function ticks(line, clue) {
    const n = line.length, on = clue.map(() => false), got = runs(line); if (got.length === clue.length && got.every((v, i) => v === clue[i])) return clue.map(() => true);
    const side = (at, num, mark) => { let i = 0, k = 0; while (i < n && k < clue.length) { const v = line[at(i)]; if (v === 0) return; if (v === 2) { i++; continue; } let e = i; while (e < n && line[at(e)] === 1) e++; if (e - i !== num(k) || (e < n && line[at(e)] !== 2)) return; mark(k++); i = e; } };
    side((i) => i, (k) => clue[k], (k) => { on[k] = true; }); side((i) => n - 1 - i, (k) => clue[clue.length - 1 - k], (k) => { on[clue.length - 1 - k] = true; });
    return on;
  }
  const full = (line, clue) => { const g = runs(line); return g.length === clue.length && g.every((v, i) => v === clue[i]); };

  // The easiest next step, and the reason for it, for a board with no wrong cells.
  function hint(p, st) {
    let best = null;
    for (const l of p.lines) {
      const line = l.cells.map((c) => st[c]); if (!line.includes(0)) continue; const got = squeeze(line, l.clue); if (!got) continue;
      const news = got.map((v, i) => (v !== line[i] ? i : -1)).filter((i) => i >= 0); if (!news.length) continue;
      const n = line.length, sum = l.clue.reduce((a, b) => a + b, 0), need = sum + Math.max(0, l.clue.length - 1), fills = news.filter((i) => got[i] === 1), gaps = news.filter((i) => got[i] === 2), left = line.filter((v) => !v).length;
      let why, cost, take = news;
      if (!l.clue.length) { why = 'none'; cost = 0; }
      else if (full(line, l.clue)) { why = 'done'; cost = 1; }
      else if (need === n && line.every((v) => !v || v === 1)) { why = 'whole'; cost = 0; take = fills; }
      else if (line.filter((v) => v === 1).length + left === sum) { why = 'rest'; cost = 1.5; }
      else if (fills.length && line.every((v) => !v)) { why = 'slide'; cost = 3 - fills.length / n; take = fills; }
      else if (l.clue.length === 1 && fills.length) { why = 'slide'; cost = 4; take = fills; }
      else if (l.clue.length === 1 && gaps.length) { why = 'reach'; cost = 4.500; take = gaps; }
      else if (fills.length) { why = 'slide'; cost = 5.5 + l.clue.length * .3; take = fills; }
      else { why = 'fit'; cost = 6 + l.clue.length * .4; take = gaps; }
      const lo = leftmost(line, l.clue), hi = rightmost(line, l.clue);
      if (why === 'slide') { // only true of squares the same run covers both times
        const sure = take.filter((i) => l.clue.some((v, k) => i >= hi[k] && i < lo[k] + v)); if (sure.length) take = sure; else { why = 'always'; cost += 2; }
      }
      cost += (n - take.length) / n * .4 + n * .001; if (!best || cost < best.cost) best = { line: l, why, cost, cells: take.map((i) => l.cells[i]), vals: take.map((i) => got[i]), lo, hi };
    }
    return best;
  }

  const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const seed = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

  // A patterned tile: petals, rings, bars and dots about the centre, turned or mirrored so that
  // copies laid side by side join up. Always solvable a line at a time. Same seed, same pattern.
  function pattern(key, n) {
    const R = rng(seed(key)), pick = (a) => a[(R() * a.length) | 0], c = (n - 1) / 2;
    for (let tries = 0; tries < 4000; tries++) {
      const kind = pick(['turn', 'turn', 'turn', 'flip', 'both']), layers = [], many = 3 + ((R() * 3) | 0);
      for (let i = 0; i < many; i++) {
        const t = pick(['ring', 'petal', 'bar', 'dot', 'corner', 'diag', 'diamond', 'hook']), a = R(), b = R(), k = R(), on = i < 2 || R() < .55;
        layers.push([on, {
          ring: (x, y) => Math.abs(Math.hypot(x, y) - (a * c * 1.1 + 1)) < .55 + b * .5,
          petal: (x, y) => Math.hypot((x - c * (.25 + a * .5)) / (c * (.28 + b * .3)), (y - c * (k - .3) * .6) / (c * (.16 + a * .22))) < 1,
          bar: (x, y) => Math.abs(y - Math.round(a * c)) < .6 + (b > .6) && x > b * c * .6 - .5,
          dot: (x, y) => Math.hypot(x - a * c, y - b * c) < 1 + k * 1.4,
          corner: (x, y) => Math.abs(Math.hypot(Math.abs(x) - c - .5, Math.abs(y) - c - .5) - (c * (.35 + a * .5))) < .5 + b * .55,
          diag: (x, y) => Math.abs(x - y - Math.round((a - .5) * c)) < .8 && x + y > b * c * .5,
          diamond: (x, y) => { const d = Math.abs(x) + Math.abs(y); return d < c * (.5 + a * .9) && d > c * b * .9; },
          hook: (x, y) => (Math.abs(x - Math.round(a * c)) < .6 && y > -.6 && y < c * (.4 + b * .6)) || (Math.abs(y - Math.round(b * c * .8)) < .6 && x > a * c - .6 && x < a * c + k * c * .7),
        }[t]]);
      }
      const at = (x, y) => { let v = 0; for (const [on, f] of layers) if (f(x, y)) v = on ? 1 : 0; return v; }, sol = new Uint8Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        let x = i - c, y = j - c;
        if (kind === 'turn') { let g = 0; while (!(x > 0 && y >= 0) && !(x === 0 && y === 0) && g++ < 4) [x, y] = [-y, x]; } else { x = Math.abs(x); y = kind === 'both' ? Math.abs(y) : y; }
        sol[j * n + i] = at(x, y);
      }
      const ink = sol.reduce((a, b) => a + b, 0) / (n * n); if (ink < .42 || ink > .68) continue;
      const p = puzzle(n, n, sol); if (p.lines.some((l) => !l.clue.length || l.clue.length > n * .42) || p.lines.reduce((a, l) => a + l.clue.length, 0) < n * 4) continue;
      const s = solve(p); if (s.left || s.rounds < 4) continue;
      return { ...p, kind, rounds: s.rounds, tries };
    }
    return pattern(key + '+', n);
  }
  return { puzzle, squeeze, solve, ticks, full, hint, runs, rng, seed, pattern };
})();
