// Three journeys in one localStorage entry, and what a new one starts with.
import { newKith, BY, SPECIES } from './data.js';
export const KEY = 'pokebell.v1';
export const read = () => { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d?.slots) return d; } catch {} return { v: 1, slots: [null, null, null], opts: {}, gone: [] }; };
export const write = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch { return false; } };
export const OPTS = { music: 2, sound: 2, flip: 0, words: 1, shake: 1, hand: 0, look: 1 };
export const fresh = (name, look) => ({ v: 1, id: Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36), at: Date.now(), when: Date.now(), name, look, play: 0, f: {}, band: [], meadow: [], book: {}, bag: {}, money: 500, map: 'lull/home', x: .2, z: 2.6, yaw: 3.1, hour: 8.2, hats: ['none'], hat: 'none', streak: { id: '', n: 0 }, walk: null, rest: 'lull', seen: {}, harmony: 0 });
export const partner = (s) => s.band.find((k) => k.p); export const caught = (s) => Object.values(s.book).filter((b) => b[1]).length; export const seen = (s) => Object.values(s.book).filter((b) => b[0]).length; export const TOWNS8 = ['fern', 'cob', 'gull', 'wind', 'hoar', 'cop', 'cin', 'gloam']; export const tones = (s) => TOWNS8.filter((k) => s.f['t_' + k]).length;
export const saw = (s, id) => { (s.book[id] ||= [0, 0, 0])[0]++; }; export const got = (s, k) => { const b = s.book[k.id] ||= [0, 0, 0]; b[0] ||= 1; b[1]++; if (k.lus) b[2] = 1; };
export const give = (s, it, n = 1) => { s.bag[it] = Math.max(0, (s.bag[it] || 0) + n); if (!s.bag[it]) delete s.bag[it]; }; export const has = (s, it) => s.bag[it] || 0;
export const part = (s) => { const t = tones(s); return s.f.end ? 'The Carillon is ringing' : !s.f.partner ? 'The first morning' : t === 0 ? 'On the road' : `${['', 'One Gym badge', 'Two Gym badges', 'Three Gym badges', 'Four Gym badges', 'Five Gym badges', 'Six Gym badges', 'Seven Gym badges', 'Eight Gym badges'][t]}`; };
export { newKith, BY, SPECIES };
