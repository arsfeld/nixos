// What is remembered: for each level the bells won (bits: 1 the bell, 2 the second, 4 the swift
// one), the best time and the most moonberries. Everything else is worked out from that.
import { WORLDS, LEVELS } from './levels.js';
export const KEY = 'moonhare.v1';
export const fresh = () => ({ v: 1, at: 0, lv: {}, seen: {}, opts: { music: 3, sound: 3, shake: 1, turn: 1, invert: 0 }, scarf: 0 });
export function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.v) { const f = fresh(); return { ...f, ...s, opts: { ...f.opts, ...s.opts } }; } } catch {} return fresh(); }
export function store(s) { s.at = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }
const pop = (b = 0) => (b & 1) + (b >> 1 & 1) + (b >> 2 & 1);
export const bells = (s, world) => LEVELS.reduce((n, l) => n + (!world || l.world === world ? pop(s.lv[l.id]?.b) : 0), 0);
export const berries = (s) => Object.values(s.lv).reduce((n, l) => n + (l.n || 0), 0);
export const won = (s, id) => !!((s.lv[id]?.b || 0) & 1);
export const beaten = (s) => WORLDS.filter((w) => won(s, w.levels.at(-1).id)).map((w) => w.id);
export const openWorlds = (s) => { const n = bells(s); return WORLDS.filter((w) => n >= w.need).map((w) => w.id); };
// The three levels in order; the trial after the second; the thief once all three are done.
export function openLevel(s, l) { const w = WORLDS.find((q) => q.id === l.world), i = w.levels.indexOf(l); return won(s, l.id) || i === 0 || won(s, w.levels[i === 3 ? 1 : i === 4 ? 2 : i - 1].id); }
export function next(s, l) { const i = LEVELS.indexOf(l); const r = LEVELS.slice(i + 1).filter((q) => q.world === l.world && openLevel(s, q)); return r.find((q) => !won(s, q.id)) || r[0] || null; }
// Takes in a finished level; says what was new.
export function record(s, l, r) { const o = (s.lv[l.id] ||= { b: 0 }), was = o.b, b = 1 | (r.second ? 2 : 0) | (r.time <= l.par ? 4 : 0), first = !(was & 1), quick = !o.t || r.time < o.t; o.b |= b; if (quick) o.t = +r.time.toFixed(2); o.n = Math.max(o.n || 0, r.berries); return { got: b, fresh: o.b & ~was, first, quick: quick && !first }; }
// How a new scarf is come by.
export const SCARVES = [['Marigold', 0xf2a03d, 0], ['Seaglass', 0x3fc2b4, 120], ['Poppy', 0xe8503a, 260], ['Clover', 0x6fbf4a, 420], ['Plum', 0x9a58c8, 600], ['Moonlight', 0xf4f0ff, 800]];
