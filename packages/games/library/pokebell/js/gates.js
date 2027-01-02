// When each part of Kanto opens. Places and doors wait for a flag of the story, so no road leads to
// wild Pokémon or Trainers far beyond a journey's Badges. test_pokebell.mjs walks the whole map at every
// step of the story to prove it. Nothing here ever shuts anybody in: a closed place can always be left.
import { ROADS, POCKETS, TOWNS } from './region.js'; import { spot } from './cast.js'; import { badges } from './save.js'; import { hypot, sin, cos } from './util.js';
// place on the map: [the flag that opens it, what is said at its edge]. A place not listed is open.
const SEA = 'The current is too strong here. It keeps turning the raft round.';
export const OPENS = {
  dapple: 'balls', dappleN: 'balls', dappleS: 'balls', thorn: 't_fern', wind: 't_gull', lavender: 't_gull', r9: 't_gull', r10: 't_gull', power: 't_gull',
  tarnW: 't_wind', tarnE: 't_wind', hoarW: 't_wind', hoar: 't_wind', brow: 't_wind', cradle: 't_wind', melt: 't_hoar', works: 't_hoar',
  ash: 't_cop', cove: 't_cop', vaultI: 't_cop', gannet: 't_cop', cin: 't_cop', scorch: 't_cin', scorchE: 't_cin', mourn: 't_cin', mournE: 't_cin', toll: 't_gloam', isle: 't_gloam',
};
// Route 7 runs from Vermilion through Saffron to Celadon; its western half waits for the Thunder Badge
const flagOf = (id, x) => (id === 'lark' ? (x < 42 ? 't_gull' : 0) : OPENS[id] || 0);
export const isOpen = (id, x, f) => { const u = flagOf(id, x); return !u || !!f[u]; };
const GROUND = [...Object.keys(ROADS).flatMap((k) => ROADS[k].line.map((p) => [k, p[0], p[1], ROADS[k].r])), ...POCKETS.map((p) => [p.id, p.x, p.z, p.r])];
// Is this spot in a place that has not opened yet? Ground shared with an open road is open.
export function closed(x, z, f) {
  for (const k in TOWNS) { const t = TOWNS[k]; if (hypot(x - t.x, z - t.z) < t.r * .84) { const u = flagOf(k, x); return u && !f[u] ? k : null; } }
  let shut = null, sd = 1e9, od = 1e9; const see = (id, px, pz, r) => { const dx = x - px, dz = z - pz; if (dx > 45 || dx < -45 || dz > 45 || dz < -45) return; const d = hypot(dx, dz) - r, u = flagOf(id, px); if (u && !f[u]) { if (d < sd) { sd = d; shut = id; } } else if (d < od) od = d; };
  for (const g of GROUND) see(g[0], g[1], g[2], g[3]);
  return od > 0 && sd < od && sd < 9 ? shut : null;
}
// The barriers you can see: [road, how far along, +1 if the closed side is further along, or -1, flag, words]
export const BARS = [
  ['dapple', .105, 1, 'balls', 'Route 2 is for Trainers who can catch Pokémon. Your Poké Balls are at the Pokémon Center in Viridian City.'],
  ['thorn', .105, 1, 't_fern', 'Route 3 is closed to Trainers without the Boulder Badge. Brock is at Pewter Gym.'],
  ['r9', .205, 1, 't_gull', 'Route 9 is closed to Trainers without the Thunder Badge.'],
  ['lark', .615, 1, 't_gull', 'The road to Celadon City is closed to Trainers without the Thunder Badge.'],
  ['tarnW', .285, 1, 't_wind', 'Cycling Road is closed to Trainers without the Rainbow Badge.'],
  ['melt', .045, 1, 't_hoar', 'The road north is closed to Trainers without the Soul Badge.'],
  ['melt', .58, -1, 't_hoar', 'The road south is closed to Trainers without the Soul Badge.'],
  ['melt', .63, 1, 't_hoar', 'Route 8 is closed to Trainers without the Soul Badge.'],
  ['melt', .965, -1, 't_hoar', 'Route 8 is closed to Trainers without the Soul Badge.'],
  ['works', .45, 1, 't_hoar', 'The way to Silph Co. is closed to Trainers without the Soul Badge.'],
  ['ash', .345, 1, 't_cop', 'The coast road is closed to Trainers without the Marsh Badge.'],
  ['ash', .625, 1, 't_cop', 'The coast road is closed to Trainers without the Marsh Badge.'],
  ['scorch', .25, 1, 't_cin', 'Route 21 is closed to Trainers without the Volcano Badge.'],
  ['scorch', .985, -1, 't_cin', 'Route 21 is closed to Trainers without the Volcano Badge. The Pokémon there are far too strong for you.'],
  ['spit', .62, 1, 't_cin', 'The shore path is closed to Trainers without the Volcano Badge. The Pokémon beyond are far too strong for you.'],
  ['toll', .04, 1, 't_gloam', 'Route 22 is closed until you have all eight Gym Badges.'],
].map(([road, t, way, open, say]) => { const c = spot(road, t, 0), q = spot(road, t, 1), ux = q.x - c.x, uz = q.z - c.z; return { road, t, way, open, say, x: c.x, z: c.z, ux, uz, nx: -uz * way, nz: ux * way }; });
// How far a barrier reaches to each side before the ground runs out
export function span(G, b) { const far = (s) => { let k = 0; while (k < 17 && G.walk(b.x + b.ux * s * k, b.z + b.uz * s * k) > -.3) k += 1; return k; }; return [far(-1), far(1)]; }
export const edge = (raft, k) => (raft ? SEA : BARS.find((b) => b.road === k)?.say || 'This way is not open to you yet.');
// Caves and Gyms with a condition of their own: [flag, words]
const CAVE = {
  echo: ['light', 'It is pitch dark in there. You would need a light of your own.'], diglett: ['boulder', 'The tunnel is full of fallen stones. Somebody is clearing it from the other side.'],
  cerulean: ['end', 'A guard shakes their head. Only the Champion of Kanto may go in.'], deeps: ['t_gull', 'Rock Tunnel is closed to Trainers without the Thunder Badge.'],
  vault: ['t_cop', 'The steps are under water. The sea is too rough today.'], kettle: ['t_gloam', 'Victory Road is only for Trainers with all eight Gym Badges.'], spire: ['bridge', 'The League gate is shut.'],
};
const GYM = {
  cob: ['t_fern', 'The door is locked. A card on it says: Boulder Badge first, please.'], gull: ['t_cob', 'The door is locked. A card on it says: Cascade Badge first, please.'], wind: ['t_gull', 'The door is locked. A card on it says: Thunder Badge first, please.'],
  hoar: ['t_wind', 'The door is locked. A card on it says: Rainbow Badge first, please.'], cop: ['t_hoar', 'The door is locked. A card on it says: Soul Badge first, please.'], cin: ['t_cop', 'The door is locked. A card on it says: Marsh Badge first, please.'],
  gloam: ['t_cin', 'The doors are locked. An old man says the Gym Leader only comes back for a Trainer with seven Badges.'],
};
// Why this way in is shut, or null. Ways out never are.
export const barred = (from, to, f) => { if (from !== 'over') return null; const [town, room] = to.split('/'), w = room === 'hall' ? GYM[town] : CAVE[to]; return w && !f[w[0]] ? w[1] : null; };
// No wild Pokémon is above what the next Gym asks for, wherever it is met
const LID = [9, 17, 22, 28, 33, 39, 42, 48, 60];
export const lid = (S) => (S.f.end ? 70 : LID[badges(S)]);
