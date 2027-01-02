// Roads. A road is a list of short pieces, each with how much it bends and how high its end is, as
// in the arcade: nothing says where it lies on a map, so it never has to join up. Works without a page.
export const SEG = 4, HALF = 9, LANES = [-6.7, -2.25, 2.25, 6.7];
const BEND = [0, 1 / 320, 1 / 185, 1 / 122, 1 / 87, 1 / 65]; // the last two cannot be taken flat out
export const BENT = 1 / 222; // a bend worth a warning sign
export function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const ease = (t) => t * t * (3 - 2 * t), { floor, min, max, round, abs, sign } = Math;

// loop: a lap, whose end meets its start. Otherwise it runs from one end to the other.
export function road({ seed, len, curvy, hilly, loop = true, tokens = 30 }) {
  const r = rng(seed * 7919), N = len, bend = new Float32Array(N), y = new Float32Array(N + 1), pick = (a) => a[floor(r() * a.length)];
  // Bends: they snap in, hold, and let go, and there is never long to wait for the next.
  let i = 56, last = 0;
  const add = (n, k) => { const e = max(4, min(9, round(n * .2))); for (let j = 0; j < n && i < N - 26; j++, i++) bend[i] = k * ease(min(1, (j + 1) / e, (n - j) / e)); };
  while (i < N - 30) {
    const d = (r() < .68 ? -sign(last) || 1 : sign(last) || 1) * (last ? 1 : r() < .5 ? 1 : -1), p = r();
    const hard = min(5, 1 + floor(r() * (3 + curvy * 2.3)));
    if (p < .2 - curvy * .08) { i += 30 + floor(r() * 30); }
    else if (p < .42) { const k = BEND[min(4, hard)] * d, n = 20 + floor(r() * 14); add(n, k); add(n, -k); last = -d; if (r() < .3 + curvy * .3) { add(n, k); last = d; } i += 6; }
    else { add((hard > 3 ? 26 : 36) + floor(r() * (hard > 3 ? 20 : 34)), BEND[hard] * d); last = d; i += 4 + floor(r() * (22 - curvy * 12)); }
  }
  // Hills: one rise or fall after another, then the whole tilted so a lap ends as high as it began.
  let h = 0, a = 16, up = r() < .5 ? 1 : -1;
  while (a < N) { const n = 34 + floor(r() * 52), d = up * hilly * n * SEG * (.07 + r() * .12); for (let j = 1; j <= n && a + j <= N; j++) y[a + j] = h + d * ease(j / n); a += n; h += d; up = r() < .78 ? -up : up; if (abs(h) > 80) up = -sign(h); }
  if (loop) { const d = y[N]; for (let j = 0; j <= N; j++) y[j] -= d * ease(min(1, max(0, (j - 12) / (N - 24)))); }
  // Humps, on the straighter bits: taken fast, they throw a car into the air.
  const hops = []; for (let g = 0, want = round(N / 260 * (1 + hilly)); g < 60 && hops.length < want; g++) { const n = 14 + floor(r() * 6), q = 70 + floor(r() * (N - 150)); if (hops.some((o) => abs(o - q) < 90)) continue; let clear = true; for (let j = -4; j < n + 26; j++) if (abs(bend[q + j]) > BENT) clear = false; if (!clear) continue; hops.push(q); const H = 1.7 + r() * 1.1; for (let j = 1; j < n; j++) y[q + j] += H * Math.sin(j / n * Math.PI) ** 2; }
  const T = { N, L: N * SEG, hops, bend, y, loop, seed, tokens: [] };
  const groups = round(tokens / 5), at = (N - 70) / groups;
  for (let g = 0; g < groups; g++) {
    let s0 = 44 + floor(at * (g + r() * .5)); for (let n = 0; n < at * .6 && s0 < N - 110; n++) { let hard = 0; for (let j = -6; j < 24; j++) hard = max(hard, abs(bend[s0 + j])); if (hard < 1 / 148) break; s0++; } // never where the bend itself is all you can do
    const A = pick(LANES), B = r() < .5 ? A : max(-6.7, min(6.7, A + pick([-4.45, 4.45])));
    for (let j = 0; j < 5; j++) T.tokens.push({ s: (s0 + j * 5) * SEG, x: A + (B - A) * ease(j / 4) });
  }
  T.tokens.sort((p, q) => p.s - q.s); return T;
}
const wrap = (T, i) => (T.loop ? (i % T.N + T.N) % T.N : max(0, min(T.N - 1, i)));
export const bendAt = (T, s) => T.bend[wrap(T, floor(s / SEG))];
export const slopeAt = (T, s) => { const i = wrap(T, floor(s / SEG)); return (T.y[i + 1] - T.y[i]) / SEG; };
export const highAt = (T, s) => { const u = s / SEG, i = floor(u), k = wrap(T, i); return T.y[k] + (T.y[k + 1] - T.y[k]) * (u - i); };
