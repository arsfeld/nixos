// Small things everything uses. No page needed: the bake tool and the tests load this too.
export const { min, max, abs, sin, cos, sqrt, floor, ceil, round, PI, hypot, atan2, sign, exp, pow } = Math;
export const TAU = PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const wrap = (a) => a - TAU * floor((a + PI) / TAU);
export const damp = (a, b, k, dt) => b + (a - b) * exp(-k * dt);
export const turn = (a, b, k, dt) => a + wrap(b - a) * (1 - exp(-k * dt));
export function rng(seed) { let a = seed >>> 0 || 1; const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.int = (n) => floor(f() * n); f.pick = (l) => l[floor(f() * l.length)]; f.range = (a, b) => a + (b - a) * f(); return f; }
export const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const h2 = (x, y, s) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y, s = 0) { const i = floor(x), j = floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return mix(mix(h2(i, j, s), h2(i + 1, j, s), u), mix(h2(i, j + 1, s), h2(i + 1, j + 1, s), u), v) * 2 - 1; }
export const fbm = (x, y, s = 0, o = 4) => { let v = 0, a = .5; for (let i = 0; i < o; i++) { v += noise(x, y, s + i) * a; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= .5; } return v; };
export const pick = (l) => l[floor(Math.random() * l.length)];
export const chance = (p) => Math.random() < p;
export const rand = (a, b) => a + (b - a) * Math.random();
// '#rrggbb' to three bytes, and mixes of them
export const rgb = (c) => (Array.isArray(c) ? c : c.length === 4 ? [1, 2, 3].map((i) => parseInt(c[i] + c[i], 16)) : [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
export const hex = (c) => '#' + c.map((v) => clamp(round(v), 0, 255).toString(16).padStart(2, '0')).join('');
export const blend = (a, b, t) => { a = rgb(a); b = rgb(b); return hex(a.map((v, i) => mix(v, b[i], t))); };
export function hue(c, dh, ds = 1, dl = 1) { // turn a colour round the wheel
  let [r, g, b] = rgb(c).map((v) => v / 255); const M = max(r, g, b), m = min(r, g, b), l = (M + m) / 2, d = M - m; let h = 0, s = 0;
  if (d) { s = d / (1 - abs(2 * l - 1)); h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; }
  h = (h * 60 + dh + 720) % 360; s = clamp(s * ds); const L = clamp(l * dl), C = (1 - abs(2 * L - 1)) * s, X = C * (1 - abs(((h / 60) % 2) - 1)), o = L - C / 2;
  [r, g, b] = h < 60 ? [C, X, 0] : h < 120 ? [X, C, 0] : h < 180 ? [0, C, X] : h < 240 ? [0, X, C] : h < 300 ? [X, 0, C] : [C, 0, X]; return hex([r + o, g + o, b + o].map((v) => v * 255));
}
