// The cities: where the water and hills are, how each one looks and what it asks for.
// Ground is given as signed distances in tiles, negative inside: (u, v) runs along the long and the
// short side of a 28 x 16 board, so an upright phone gets the same city turned on its side.
export const LONG = 28, SHORT = 16;
const min = Math.min, max = Math.max, abs = Math.abs, hyp = Math.hypot, sin = Math.sin;
const blob = (u, v, x, y, rx, ry = rx) => (hyp((u - x) / rx, (v - y) / ry) - 1) * min(rx, ry);
const wave = (t, a, s, p) => a * sin(t * s + p) + a * .4 * sin(t * s * 2.3 + p * 1.7);
const river = (at, mid, half) => abs(at - mid) - half;
const FAR = 9;

// Building colours, the same everywhere so that a colour always means the same thing.
export const HUES = [
  { name: 'Red', c: '#e5503f', d: '#b93a30' }, { name: 'Blue', c: '#3f7fd8', d: '#2b5cab' }, { name: 'Yellow', c: '#f3b62f', d: '#cf8f16' },
  { name: 'Green', c: '#3da56f', d: '#287d51' }, { name: 'Purple', c: '#8b5fc9', d: '#6641a0' }, { name: 'Pink', c: '#ea77ad', d: '#c14f87' },
];

// goals: trips for one, two and three stars. gifts: how likely each weekly offer is. need: stars to open.
export const CITIES = [
  {
    id: 'marlow', name: 'Marlow Bend', about: 'A slow river through soft green country.', need: 0, goals: [200, 500, 1000], colors: 5,
    water: (u, v) => river(v, 11.6 + wave(u, 1.5, .27, .6), .8 + .16 * sin(u * .7)), hill: () => FAR,
    gifts: { bridge: 3, light: 3, ring: 3, way: 2, roads: 2 }, start: { roads: 24, bridge: 1 },
    day: { land: '#cfdcae', shade: '#bccc9a', water: '#8fc7d2', deep: '#7cb8c8', bank: '#a9bb85', foam: '#d6eef0', hill: '#a9bf86', tree: ['#7fa565', '#93b572', '#6b9560'], road: '#fbfaf4', edge: '#dfe0cd', line: '#e3e2d4' },
    night: { land: '#2c4048', shade: '#263841', water: '#1a3a55', deep: '#16324b', bank: '#1f3038', foam: '#2f5b76', hill: '#35504f', tree: ['#2f5650', '#386158', '#284a48'], road: '#566873', edge: '#3a4c56', line: '#6d7f89' },
  },
  {
    id: 'sorrel', name: 'Port Sorrel', about: 'Warm stone round a harbour. The sea is in the way.', need: 1, goals: [200, 500, 1000], colors: 5,
    water: (u, v) => min(v - 1.9 + wave(u, .9, .35, 0) - 1.6 * Math.exp(-(((u - 7) / 5) ** 2)), blob(u, v, 15.5, 2.5, 3.2, 5.6) + .25 * sin(u * 1.4 + v)), hill: () => FAR,
    gifts: { bridge: 3, light: 3, ring: 3, way: 2, roads: 2 }, start: { roads: 24, bridge: 1 },
    day: { land: '#f1dcb9', shade: '#e6cda4', water: '#62b9c1', deep: '#4fa9b4', bank: '#cfae7f', foam: '#c4ebe6', hill: '#dcbc8d', tree: ['#8fa866', '#7c9a5d', '#a4b573'], road: '#fffaf0', edge: '#e0c79f', line: '#ecdcc2' },
    night: { land: '#43384d', shade: '#3a3145', water: '#17405a', deep: '#12374f', bank: '#2f283a', foam: '#2f6a80', hill: '#54465c', tree: ['#3d5a58', '#345050', '#476260'], road: '#6d6275', edge: '#4b4056', line: '#85798d' },
  },
  {
    id: 'kestrel', name: 'Kestrel Pass', about: 'Two valleys with a ridge between them.', need: 3, goals: [180, 450, 900], colors: 5,
    water: () => FAR,
    hill: (u, v) => min(max(river(u, 14.4 + wave(v, 1.1, .4, 1), 1.75), 4.6 - v + .8 * sin(u)), blob(u, v, 14, 1, 3.2, 2.1), blob(u, v, 3.4, 12.8, 2.4, 1.7), blob(u, v, 24.8, 3.4, 2.1, 1.7)) + .15 * sin(u * 2.1 + v * 1.3),
    gifts: { tunnel: 3, light: 3, ring: 3, way: 1, roads: 2 }, start: { roads: 24, tunnel: 1 },
    day: { land: '#dfe0cf', shade: '#d0d2bd', water: '#9cc9d6', deep: '#88bccb', bank: '#bcbfa8', foam: '#dff1f3', hill: '#b7b59c', tree: ['#5f8a72', '#6f9a7e', '#527c68'], road: '#fdfcf7', edge: '#cfcfba', line: '#e2e1d2' },
    night: { land: '#333b4d', shade: '#2c3445', water: '#1d3a5c', deep: '#193250', bank: '#262d3d', foam: '#365f82', hill: '#434a61', tree: ['#2f4f55', '#36595d', '#29464e'], road: '#5e677b', edge: '#414a5e', line: '#767f92' },
  },
  {
    id: 'isles', name: 'Five Isles', about: 'Every street ends at the water.', need: 5, goals: [180, 450, 900], colors: 5,
    water: (u, v) => -min(blob(u, v, 13.6, 8.2, 4.7, 4), blob(u, v, 4.6, 5, 4.4, 4.2), blob(u, v, 22.8, 4.4, 4.5, 4), blob(u, v, 5.6, 13.6, 4.6, 3.1), blob(u, v, 21.6, 12.9, 5.4, 3.4)) + .22 * sin(u * 1.5) * sin(v * 1.7 + 1), hill: () => FAR,
    gifts: { bridge: 5, light: 2, ring: 2, way: 3, roads: 2 }, start: { roads: 28, bridge: 3 },
    day: { land: '#f0e3c4', shade: '#e4d5b0', water: '#58b7c9', deep: '#45a5ba', bank: '#cdb88b', foam: '#bfebec', hill: '#d6c598', tree: ['#5da078', '#74b086', '#4c8f6b'], road: '#fffcf3', edge: '#dccda8', line: '#ebe1c8' },
    night: { land: '#3b4557', shade: '#333d4e', water: '#123b57', deep: '#0f324c', bank: '#2a3343', foam: '#2b6885', hill: '#4b566a', tree: ['#2d5a5c', '#356665', '#274f53'], road: '#657087', edge: '#465065', line: '#7e889d' },
  },
  {
    id: 'ochre', name: 'Ochre Flats', about: 'Nothing in the way, and everyone wants to live here.', need: 7, goals: [250, 700, 1300], colors: 6,
    water: () => FAR, hill: (u, v) => min(blob(u, v, 6.2, 3.2, 1.6, 1.2), blob(u, v, 21.8, 12.6, 1.9, 1.3), blob(u, v, 25.4, 6, 1.2, 1.5), blob(u, v, 9.4, 14.2, 1.7, 1)) + .1 * sin(u * 3 + v * 2),
    gifts: { light: 4, ring: 4, way: 3, roads: 3, tunnel: .5 }, start: { roads: 28, light: 1 },
    day: { land: '#edc9a0', shade: '#e2b98c', water: '#8fc3c0', deep: '#7ab4b2', bank: '#c8996a', foam: '#d8eee8', hill: '#d49a6a', tree: ['#8a9a5b', '#9ba968', '#788a50'], road: '#fff6ea', edge: '#dcb388', line: '#efd9bf' },
    night: { land: '#4a3547', shade: '#402e3f', water: '#24475a', deep: '#1f3d4f', bank: '#35263a', foam: '#3f6c7a', hill: '#5f4353', tree: ['#4a5a4c', '#556555', '#3f4e44'], road: '#756073', edge: '#523f53', line: '#8d798b' },
  },
  {
    id: 'norrhavn', name: 'Norrhavn', about: 'A fjord, a mountain wall and a short summer.', need: 10, goals: [180, 450, 900], colors: 5,
    water: (u, v) => max(river(u, 11 + v * .28 + wave(v, .7, .5, 2), 1.05 + v * .09), 2.6 - v + .5 * sin(u)),
    hill: (u, v) => min(max(river(u, 20.4 - .12 * v + wave(v, .8, .45, 0), 1.35), v - 10.4), blob(u, v, 4.2, 2.6, 3.6, 1.5), blob(u, v, 2.4, 12.6, 1.6, 2.1)) + .14 * sin(u * 1.9 - v * 1.6),
    gifts: { bridge: 3, tunnel: 2, light: 2, ring: 3, way: 2, roads: 2 }, start: { roads: 26, bridge: 1, tunnel: 1 },
    day: { land: '#e9eef0', shade: '#dbe3e7', water: '#7fb4cc', deep: '#6aa3bf', bank: '#bccad1', foam: '#e8f6fa', hill: '#c3d0d8', tree: ['#5a8288', '#6d9396', '#4d747c'], road: '#ffffff', edge: '#cad5da', line: '#e1e8eb' },
    night: { land: '#323f57', shade: '#2b374d', water: '#14304f', deep: '#112944', bank: '#243046', foam: '#2f5f88', hill: '#45536e', tree: ['#2b4d60', '#335869', '#254456'], road: '#5d6b87', edge: '#404d67', line: '#77849d' },
  },
  {
    id: 'twine', name: 'Twinewater', about: 'Two rivers meet in the middle of rush hour.', need: 13, goals: [200, 500, 1000], colors: 6,
    water: (u, v) => min(max(river(v, 4.4 + .32 * (u - 4) + wave(u, .6, .5, 1), .7), u - 15.4), max(river(v, 12.4 - .4 * (u - 4) + wave(u, .5, .6, 3), .7), u - 15.2), max(river(v, 8 + wave(u, .9, .34, 2.4), 1), 14.6 - u)), hill: () => FAR,
    gifts: { bridge: 4, light: 3, ring: 3, way: 3, roads: 2 }, start: { roads: 26, bridge: 2 },
    day: { land: '#e3d9ec', shade: '#d6cae2', water: '#8db4e0', deep: '#7aa4d5', bank: '#b9a9cb', foam: '#dfeafb', hill: '#c6b6d8', tree: ['#8b86b8', '#9d98c6', '#7a76a8'], road: '#fffdff', edge: '#cdbfdb', line: '#e6deed' },
    night: { land: '#38345a', shade: '#312d50', water: '#1a3568', deep: '#162d5a', bank: '#29264a', foam: '#365c97', hill: '#4a4570', tree: ['#41508a', '#4a5a93', '#38477c'], road: '#666089', edge: '#48426b', line: '#7f799f' },
  },
  {
    id: 'corrie', name: 'Corrie Head', about: 'Lakes and hills, and hardly a straight line to be had.', need: 16, goals: [180, 450, 900], colors: 6,
    water: (u, v) => min(blob(u, v, 7.6, 11.6, 3.4, 1.9), blob(u, v, 19.6, 3.6, 3.6, 1.8), blob(u, v, 13.4, 14, 1.6, 1.3), blob(u, v, 26, 9, 1.4, 2.6)) + .16 * sin(u * 1.8 + v),
    hill: (u, v) => min(blob(u, v, 8.4, 5.2, 2.7, 1.7), blob(u, v, 18.6, 10.8, 2.9, 1.8), blob(u, v, 1.8, 6.4, 1.5, 2.4), blob(u, v, 25.2, 14.4, 2, 1.4), blob(u, v, 13, 1.2, 1.7, 1.2)) + .16 * sin(u * 2 - v * 1.4),
    gifts: { bridge: 3, tunnel: 3, light: 3, ring: 3, way: 2, roads: 3 }, start: { roads: 28, bridge: 1, tunnel: 1 },
    day: { land: '#d9dcc0', shade: '#cacea9', water: '#86bfc4', deep: '#72afb6', bank: '#b0b48c', foam: '#d9eeec', hill: '#b99f86', tree: ['#a8793f', '#c1924f', '#8b9a5a'], road: '#fdfbf2', edge: '#cfcfae', line: '#e4e2cf' },
    night: { land: '#38413f', shade: '#303938', water: '#1b3f4e', deep: '#173643', bank: '#28302f', foam: '#33647a', hill: '#4d4a4c', tree: ['#5a4c3c', '#665745', '#42524a'], road: '#616a6b', edge: '#454e4f', line: '#7a8384' },
  },
];

// Today's city: the same for everyone on a day, made from the date.
export function dailyCity(seed) {
  let a = seed >>> 0; const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r(); const look = CITIES[Math.floor(r() * CITIES.length)], kind = Math.floor(r() * 4), p = [r() * 6, r() * 6, r() * 6, r()];
  const slope = (r() - .5) * .5, lake = () => { const x = 2 + r() * 24, y = 1 + r() * 14, s = 1.2 + r() * 1.9; return [abs(x - 14) < 4 && abs(y - 8) < 3 ? x + 7 : x, y, s * 1.35, s]; };
  const A = [lake(), lake(), lake()], B = [lake(), lake(), lake()], across = 9 + r() * 10, along = 3.4 + r() * 1.5 + (r() < .5 ? 7 : 0);
  const some = (l, u, v) => l.reduce((d, q) => min(d, blob(u, v, ...q)), FAR) + .15 * sin(u * 1.9 + v * 1.3 + p[0]);
  const water = [(u, v) => river(u, across + slope * (v - 8) + wave(v, .9, .45, p[0]), .85), (u, v) => river(v, along + wave(u, 1, .3, p[1]), .8), (u, v) => some(A, u, v), () => FAR][kind];
  const hill = [(u, v) => some(B.slice(0, 1), u, v), (u, v) => some(B.slice(0, 2), u, v), (u, v) => some(B.slice(0, 1), u, v), (u, v) => some(B, u, v)][kind];
  return { id: 'daily', name: "Today's city", about: 'A new place every day, the same for everyone.', need: 0, goals: [200, 500, 1000], colors: 5 + (p[3] > .5), day: look.day, night: look.night, water, hill: (u, v) => max(hill(u, v), .6 - water(u, v)),
    gifts: { bridge: kind === 3 ? 0 : 3, tunnel: 1.5, light: 3, ring: 3, way: 2, roads: 2 }, start: { roads: 26, bridge: kind === 3 ? 0 : 1, tunnel: 1 } };
}
