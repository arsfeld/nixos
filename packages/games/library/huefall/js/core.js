// Huefall rules: board state, legal moves, solver, level generator. No DOM in here, so it also runs in Node for tests.
// A bottle is a string of colour letters from bottom to top, for example "aabc". A board is an array of them.
{
  const HF = (globalThis.HF = globalThis.HF || {});
  const CAP = 4; // layers in a full bottle; bonus rounds use smaller ones, so every rule takes the size

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(list, rand) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  const topRun = (b) => {
    if (!b) return 0;
    let n = 1;
    while (n < b.length && b[b.length - 1 - n] === b[b.length - 1]) n++;
    return n;
  };
  const isUniform = (b) => b.length > 0 && topRun(b) === b.length;
  const isDone = (b, size = CAP) => b.length === size && topRun(b) === size;
  const isWon = (board, size = CAP) => board.every((b) => !b || isDone(b, size));

  // How many units would move from a to b. 0 means the pour is not allowed.
  function pourCount(a, b, size = CAP) {
    if (!a || b.length >= size || isDone(a, size)) return 0;
    if (b && b[b.length - 1] !== a[a.length - 1]) return 0;
    return Math.min(topRun(a), size - b.length);
  }
  function applyMove(board, from, to, size = CAP) {
    const n = pourCount(board[from], board[to], size);
    const next = board.slice();
    next[to] = board[to] + board[from].slice(-n);
    next[from] = board[from].slice(0, -n);
    return next;
  }

  // Moves worth making: skips moving a one-colour bottle into an empty one, and repeats of the same idea.
  function usefulMoves(board, size = CAP) {
    const out = [];
    let emptySeen;
    const fromSeen = new Set();
    for (let i = 0; i < board.length; i++) {
      const a = board[i];
      if (!a || isDone(a, size) || fromSeen.has(a)) continue;
      fromSeen.add(a);
      emptySeen = false;
      const uni = isUniform(a);
      const toSeen = new Set();
      for (let j = 0; j < board.length; j++) {
        if (i === j) continue;
        const b = board[j];
        if (!b) {
          if (emptySeen || uni) continue;
          emptySeen = true;
          out.push([i, j]);
        } else if (pourCount(a, b, size) > 0) {
          if (toSeen.has(b)) continue;
          toSeen.add(b);
          out.push([i, j]);
        }
      }
    }
    return out;
  }

  const keyOf = (board) => board.slice().sort().join('|');
  function blocks(board) {
    let n = 0;
    for (const b of board) for (let i = 0; i < b.length; i++) if (i === 0 || b[i] !== b[i - 1]) n++;
    return n;
  }

  // Weighted best-first search. Every pour removes at most one block, so (blocks - colours) never overestimates.
  // Returns {moves} when solved, {dead:true} when the whole space was searched, {} when the budget ran out.
  function solve(board, budget = 30000, weight = 2.2, size = CAP) {
    if (isWon(board, size)) return { moves: [], nodes: 0 };
    const colours = new Set(board.join('')).size;
    const heap = [];
    const push = (item) => {
      let i = heap.length;
      heap.push(item);
      while (i) {
        const p = (i - 1) >> 1;
        if (heap[p].f <= item.f) break;
        heap[i] = heap[p];
        i = p;
      }
      heap[i] = item;
    };
    const pop = () => {
      const head = heap[0], last = heap.pop();
      const n = heap.length;
      if (n) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= n) break;
          if (c + 1 < n && heap[c + 1].f < heap[c].f) c++;
          if (heap[c].f >= last.f) break;
          heap[i] = heap[c];
          i = c;
        }
        heap[i] = last;
      }
      return head;
    };
    const seen = new Set([keyOf(board)]);
    push({ b: board, g: 0, f: 0, p: null, m: null });
    let nodes = 0;
    while (heap.length) {
      const cur = pop();
      if (++nodes > budget) return { nodes };
      for (const m of usefulMoves(cur.b, size)) {
        const b = applyMove(cur.b, m[0], m[1], size);
        const h = blocks(b) - colours;
        const node = { b, g: cur.g + 1, f: cur.g + 1 + weight * h, p: cur, m };
        if (h === 0 && isWon(b, size)) {
          const moves = [];
          for (let n = node; n.p; n = n.p) moves.push(n.m);
          return { moves: moves.reverse(), nodes };
        }
        const k = keyOf(b);
        if (seen.has(k)) continue;
        seen.add(k);
        push(node);
      }
    }
    return { dead: true, nodes };
  }

  // Share of careless playthroughs that get stuck: a stand-in for how hard a deal feels.
  function trapRate(board, rand, runs = 24, size = CAP) {
    let stuck = 0;
    for (let r = 0; r < runs; r++) {
      let b = board, last = '';
      for (let step = 0; step < 160; step++) {
        if (isWon(b, size)) break;
        const ms = usefulMoves(b, size).filter((m) => m[1] + '>' + m[0] !== last);
        if (!ms.length) { stuck++; break; }
        const good = ms.filter((m) => b[m[1]]);
        const pick = good.length && rand() < 0.8 ? good : ms;
        const m = pick[Math.floor(rand() * pick.length)];
        last = m[0] + '>' + m[1];
        b = applyMove(b, m[0], m[1], size);
      }
    }
    return stuck / runs;
  }

  const LETTERS = 'abcdefghijkl';
  // First eight letters are the most distinct colours, so small boards use only those.
  function config(n) {
    if (n === 1) return { colours: 2, empties: 1, kind: 'normal' };
    const hard = n >= 10 && n % 10 === 0;
    const expert = n >= 40 && n % 20 === 0;
    const mystery = n >= 8 && (n % 10 === 8 || n % 10 === 3);
    const early = [0, 2, 3, 3, 4, 4, 5, 5, 5, 6];
    let c;
    if (n < 10) c = early[n];
    else {
      const base = 6 + 3.6 * (1 - Math.exp(-(n - 10) / 70)) + Math.min(1.4, n / 250);
      const wave = [1, -1, 0, -0.5, 0, 0.5, -1, 0.5, -0.5, 1][n % 10];
      c = Math.round(base + wave);
    }
    if (expert) c += 1;
    if (mystery) c -= 1;
    c = Math.max(3, Math.min(12, c));
    return { colours: c, empties: 2, kind: expert ? 'expert' : hard ? 'hard' : mystery ? 'mystery' : 'normal' };
  }

  function deal(colours, empties, letters, rand, size) {
    for (;;) {
      const units = shuffle(letters.slice(0, colours).join('').repeat(size).split(''), rand);
      const board = [];
      for (let i = 0; i < colours; i++) board.push(units.slice(i * size, i * size + size).join(''));
      if (board.some((b) => topRun(b) > size - 2)) continue;
      for (let i = 0; i < empties; i++) board.push('');
      return board;
    }
  }

  function build(seed, cfg) {
    const rand = rng(seed), size = cfg.size || CAP;
    const near = shuffle(LETTERS.slice(0, 8).split(''), rand);
    const letters = near.concat(shuffle(LETTERS.slice(8).split(''), rand));
    const want = cfg.kind === 'bonus' ? 0 : cfg.kind === 'expert' ? 1 : cfg.kind === 'hard' ? 0.8 : cfg.colours <= 5 ? 0.05 : 0.4;
    let best = null;
    for (let tries = 0, found = 0; found < 5 && tries < 60; tries++) {
      const board = deal(cfg.colours, cfg.empties, letters, rand, size);
      const res = solve(board, 6000, 3, size);
      if (!res.moves) continue;
      found++;
      const trap = trapRate(board, rand, 24, size);
      const miss = Math.abs(trap - want);
      if (!best || miss < best.miss) best = { board, par: res.moves.length, trap, miss };
    }
    // Mystery boards hide every unit except the top one of each bottle.
    const hidden = best.board.map((b) => (cfg.kind === 'mystery' ? Math.max(0, b.length - 1) : 0));
    return { board: best.board, hidden, par: best.par, trap: best.trap, kind: cfg.kind, colours: cfg.colours, size };
  }

  function makeLevel(n) {
    if (n === 1) return { board: ['hhcc', 'cchh', ''], hidden: [0, 0, 0], par: 3, trap: 0, kind: 'normal', colours: 2, size: CAP, fixed: true };
    return build(Math.imul(n, 7919) + 104729, config(n));
  }
  function makeDaily(key) {
    let h = 2166136261;
    for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const kinds = ['normal', 'mystery', 'hard'];
    const r = rng(h);
    return build(h, { colours: 8 + Math.floor(r() * 2), empties: 2, kind: kinds[Math.floor(r() * 3)] });
  }

  // Bonus rounds: small bottles of three layers and few colours, so careless pouring still works out.
  // One follows about every third level (after 3, 7, 10, 13, ...), so one always comes right after a hard level.
  const bonusAfter = (n) => [0, 3, 7].includes(n % 10);
  function makeBonus(n) {
    return build(Math.imul(n, 6101) + 7, { colours: n < 10 ? 3 : n < 40 || n % 10 === 0 ? 4 : 5, empties: n < 10 || n >= 40 && n % 10 ? 3 : 2, kind: 'bonus', size: 3 });
  }

  Object.assign(HF, { makeBonus, bonusAfter, blocks, CAP, rng, shuffle, topRun, isUniform, isDone, isWon, pourCount, applyMove, usefulMoves, solve, trapRate, config, makeLevel, makeDaily, keyOf });
}
