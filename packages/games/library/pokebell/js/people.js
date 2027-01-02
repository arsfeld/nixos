// What people can look like: the choices the player has, and passers-by made up from a number.
import { rng, hash } from './util.js';
export const SKIN = ['#ffe0c8', '#f6c9a4', '#dba377', '#b87a4f', '#8a5536', '#5f3a28'];
export const HAIR = ['#3b2620', '#6b4128', '#a8632f', '#e0b15c', '#f3ead8', '#22222e', '#c2503a', '#5a8fb0', '#b56aa6', '#9a9aa6'];
export const STYLES = ['short', 'bob', 'pony', 'curly', 'bun', 'spiky', 'long', 'braids'];
export const TOPS = ['#d8553f', '#3f7fb0', '#e7a83a', '#4f9a63', '#8a63b0', '#f0e6d4', '#37465f', '#e889a0'];
// what each choice does is in figure.js
export { person } from './figure.js';
// Passers-by with nothing special about them: made up from a number, always the same.
export function passer(seed, o = {}) { const r = rng(hash(String(seed))); const g = { skin: r.pick(SKIN), hair: r.pick(HAIR.slice(0, 7).concat(HAIR[9])), style: r.pick(STYLES), top: r.pick(['#c9624a', '#4f86a8', '#d9a441', '#5f9a68', '#8d6fb0', '#efe2c8', '#4a5d78', '#d98aa0', '#7a8f4a']), legs: r.pick(['#4b5570', '#6a5442', '#3d4a44', '#7a6a8a', '#54463c']), shoes: r.pick(['#5b3a2a', '#3a3440', '#7a4a36']), iris: r.pick(['#7a4a2e', '#4a7ab0', '#4f9060', '#8a6a3a', '#6a5a9a']) }; if (r() < .35) g.skirt = r.pick(['#b5504a', '#4a6a8a', '#5a8a62', '#8a5a88', '#c99a4a']); if (r() < .25) g.coat = r.pick(['#6a7f5a', '#7a5a4a', '#4f5f7f', '#a0644a']); if (r() < .22) g.glasses = 1; if (r() < .3) { g.hat = r.pick(['cap', 'brim', 'beanie', 'straw']); g.hatCol = r.pick(['#c8503c', '#3f6f8f', '#e0c080', '#5a7a4a']); } if (r() < .15) g.stout = 1; if (r() < .18) g.scarf = r.pick(['#e7574a', '#f2c14e', '#5aa0b8']); return { ...g, ...o }; }
