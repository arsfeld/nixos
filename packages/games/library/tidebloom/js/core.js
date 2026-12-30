// The rules of Tidebloom, with no drawing in them: what grows, what it costs, what time earns.
//
// The save is a function of what the player did and when. Time is credited from `t` to now
// whenever the save is opened, at the same rate as an open page, so nothing has to be written
// while the player only watches, and the same hours are never paid for twice. How two saves
// made apart are joined is in ../../web/games.js.

export const KEY = 'tidebloom.v1';
const MIN = 60, HOUR = 3600;

// base cost, base plankton a second
export const CORALS = [
  { id: 'anemone', name: 'Anemone', many: 'anemones', cost: 10, rate: 0.4, note: 'Not a plant. Each arm is loaded with thousands of tiny stings, and it can walk, very slowly, if it dislikes its spot.' },
  { id: 'sponge', name: 'Tube sponge', many: 'tube sponges', cost: 160, rate: 3, note: 'Pumps thousands of times its own volume of water through its walls each day, keeping whatever it can eat.' },
  { id: 'staghorn', name: 'Staghorn coral', many: 'staghorn corals', cost: 2600, rate: 19, note: 'The sprinter of the reef. A branch can grow as long as your hand in a single year.' },
  { id: 'brain', name: 'Brain coral', many: 'brain corals', cost: 4.2e4, rate: 120, note: 'Grows a few millimetres a year and can live for nine hundred of them.' },
  { id: 'fan', name: 'Sea fan', many: 'sea fans', cost: 7e5, rate: 780, note: 'Always spreads itself square to the current, so the water has to pass through it.' },
  { id: 'clam', name: 'Giant clam', many: 'giant clams', cost: 1.25e7, rate: 5400, note: 'Farms algae in its lips. The colours are tiny crystals that steer sunlight down to the crop.' },
  { id: 'table', name: 'Table coral', many: 'table corals', cost: 2.4e8, rate: 4e4, note: 'One slender stalk holding up a roof. Half the reef shelters under it at noon.' },
  { id: 'star', name: 'Feather star', many: 'feather stars', cost: 5e9, rate: 3.2e5, note: 'A cousin of the starfish, older than the dinosaurs. When it wants to leave, it swims with its arms.' },
  { id: 'jelly', name: 'Moon jelly', many: 'moon jellies', cost: 1.2e11, rate: 2.8e6, note: 'Has no brain, no heart and no bones, and has managed perfectly well for five hundred million years.' },
  { id: 'lantern', name: 'Lantern coral', many: 'lantern corals', cost: 3.5e12, rate: 2.8e7, note: 'Drinks blue light and gives it back as gold. By night a whole bank of them glows.' },
];
const GROW = 1.15;

// Every one of these numbers of a coral doubles it. The first and third also bring in a fish.
export const MARKS = [10, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000];
export const FISH = [
  { id: 'clown', c: 0, at: 10, name: 'Clownfish', note: 'Wears a coat of slime so the anemone takes it for part of itself.' },
  { id: 'damsel', c: 0, at: 50, name: 'Lemon damsel', note: 'Tends a garden of algae and chases off divers a thousand times its size.' },
  { id: 'cardinal', c: 1, at: 10, name: 'Banggai cardinal', note: 'The father carries the eggs in his mouth for a month and does not eat.' },
  { id: 'goby', c: 1, at: 50, name: 'Neon goby', note: 'Runs a cleaning station. Bigger fish queue for it and hold their mouths open.' },
  { id: 'chromis', c: 2, at: 10, name: 'Blue-green chromis', note: 'Hangs over the staghorn in a cloud, and drops into it all at once.' },
  { id: 'butterfly', c: 2, at: 50, name: 'Butterflyfish', note: 'Pairs up for life. If one falls behind, the other swims up to look for it.' },
  { id: 'wrasse', c: 3, at: 10, name: 'Fairy wrasse', note: 'Zips itself into a sleeping bag of mucus every single night.' },
  { id: 'puffer', c: 3, at: 50, name: 'Pufferfish', note: 'A male draws circles in the sand, two metres wide, to be noticed.' },
  { id: 'anthias', c: 4, at: 10, name: 'Anthias', note: 'Born female. When the male is gone, the largest female takes over his job and his colours.' },
  { id: 'gramma', c: 4, at: 50, name: 'Royal gramma', note: 'Half violet, half gold, and quite happy to swim upside down under a ledge.' },
  { id: 'tang', c: 5, at: 10, name: 'Blue tang', note: 'Keeps a blade folded beside its tail, as sharp as a scalpel.' },
  { id: 'mandarin', c: 5, at: 50, name: 'Mandarinfish', note: 'One of very few animals whose blue is a real pigment and not a trick of the light.' },
  { id: 'angel', c: 6, at: 10, name: 'Emperor angelfish', note: 'The young wear white rings on navy, and change the whole outfit when they grow up.' },
  { id: 'sweetlips', c: 6, at: 50, name: 'Sweetlips', note: 'Spends the day under a table coral, grunting. The grunting is its teeth.' },
  { id: 'idol', c: 7, at: 10, name: 'Moorish idol', note: 'The only member of its family left. Its nearest relatives are surgeonfish.' },
  { id: 'hawk', c: 7, at: 50, name: 'Flame hawkfish', note: 'Has no swim bladder, so it sits on its elbows and waits.' },
  { id: 'fusilier', c: 8, at: 10, name: 'Fusilier', note: 'Streams along the reef edge by day, turns from blue to red, and sleeps in a crack.' },
  { id: 'trigger', c: 8, at: 50, name: 'Clown triggerfish', note: 'Locks itself into a hole at night by raising one spine. Nothing can pull it out.' },
  { id: 'flash', c: 9, at: 10, name: 'Flashlight fish', note: 'Keeps glowing bacteria in a pouch under each eye, with a lid to blink them off.' },
  { id: 'dragon', c: 9, at: 50, name: 'Golden basslet', note: 'Lives so deep that nobody had seen one alive until people went down in submarines.' },
];
export const VISITORS = [
  { id: 'turtle', name: 'Green turtle', note: 'Crosses oceans to lay her eggs on the beach where she hatched.' },
  { id: 'manta', name: 'Manta ray', note: 'The largest brain of any fish. It seems to know itself in a mirror.' },
  { id: 'sunfish', name: 'Ocean sunfish', note: 'Lies on its side at the surface to warm up after a cold, deep lunch.' },
  { id: 'whale', name: 'Whale shark', note: 'The biggest fish there is. Eats the smallest things there are.' },
];
export const GUIDE = [...CORALS.map((c) => c.id), ...FISH.map((f) => f.id), ...VISITORS.map((v) => v.id)];

export const WATERS = [
  { id: 'jade', name: 'Jade shallows', twist: 'Calm green water. A good place to begin.', at: 0 },
  { id: 'kelp', name: 'Kelp cathedral', twist: 'Stirring the water gathers four times as much.', at: 1, tap: 4 },
  { id: 'ember', name: 'Ember vents', twist: 'Anemone to sea fan gather four times as much.', at: 2, low: 4 },
  { id: 'frost', name: 'Frost shelf', twist: 'Hours away count for half as much again.', at: 3, away: 1.5 },
  { id: 'violet', name: 'Violet drop', twist: 'Giant clam to lantern coral gather three times as much.', at: 5, high: 3 },
  { id: 'whaleroad', name: 'Whale road', twist: 'Visitors come twice as often, with double gifts.', at: 7, visit: 2 },
];

// Findings: bought with plankton, kept until the next spawning. Shown once `need` is met.
const C = Object.fromEntries(CORALS.map((c, i) => [c.id, i]));
const twice = (c, at, x, k, name, note) => ({ id: `${c}${at}`, c: C[c], name, note, x, need: [C[c], at], cost: CORALS[C[c]].cost * k });
const pair = (a, b, at, k, pct, name, note) => ({ id: `${a}+${b}`, c: C[a], by: C[b], pct, name, note, need: [C[b], at], also: [C[a], 1], cost: CORALS[Math.max(C[a], C[b])].cost * k });
const stir = (n, need, cost, pct, name, note) => ({ id: `stir${n}`, tap: pct, name, note, need, cost });
export const FINDS = [
  stir(1, [0, 5], 150, 0.01, 'Cupped fins', 'Each stir also brings 1% of a second’s catch'),
  twice('anemone', 5, 2, 12, 'Wandering feet', 'Anemones find better spots'),
  twice('sponge', 5, 2, 12, 'Wider chimneys', 'Tube sponges pump harder'),
  pair('anemone', 'sponge', 10, 25, 0.04, 'Second-hand water', 'Sponges push food past the anemones'),
  twice('staghorn', 5, 2, 12, 'Broken-branch cuttings', 'Every snapped staghorn tip takes root'),
  stir(2, [2, 10], 4e4, 0.02, 'Back-and-forth', 'Each stir brings another 2% of a second’s catch'),
  twice('brain', 5, 2, 12, 'Deeper folds', 'More room on a brain coral for more mouths'),
  pair('sponge', 'staghorn', 15, 25, 0.03, 'Shade tenants', 'Sponges thrive between staghorn branches'),
  twice('fan', 5, 2, 12, 'Square to the current', 'Sea fans turn to face the water'),
  pair('staghorn', 'brain', 15, 25, 0.03, 'Breakwater', 'Brain corals take the swell for the staghorn'),
  twice('clam', 5, 2, 12, 'Crystal lips', 'Giant clams steer light to their farms'),
  stir(3, [4, 25], 6e7, 0.03, 'Upwelling', 'Each stir brings another 3% of a second’s catch'),
  pair('brain', 'fan', 15, 25, 0.03, 'Slowed water', 'Fans drop their leftovers on the brain corals'),
  twice('table', 5, 2, 12, 'Longer eaves', 'Table corals spread their roofs'),
  pair('fan', 'clam', 15, 25, 0.03, 'Clear water', 'Clams filter the silt off the fans'),
  twice('star', 5, 2, 12, 'Two hundred arms', 'Feather stars reach further'),
  pair('clam', 'table', 15, 25, 0.03, 'Dappled light', 'Table corals keep the noon glare off the clams'),
  twice('jelly', 5, 2, 12, 'Moonlit pulse', 'Moon jellies swim in step'),
  stir(4, [6, 25], 2e10, 0.04, 'Tide turner', 'Each stir brings another 4% of a second’s catch'),
  pair('table', 'star', 15, 25, 0.03, 'Balcony seats', 'Feather stars comb the current above the tables'),
  twice('lantern', 5, 2, 12, 'Borrowed blue', 'Lantern corals drink deeper light'),
  pair('star', 'jelly', 15, 25, 0.03, 'Jelly weather', 'Drifting jellies draw plankton to the feather stars'),
  pair('jelly', 'lantern', 15, 25, 0.03, 'Night lights', 'Plankton gathers at the lanterns, and jellies at the plankton'),
  ...CORALS.map((c, i) => ({ id: `old${i}`, c: i, x: 3, name: `Old-growth ${c.many}`, note: 'A grove that has settled in for good', need: [i, 75], cost: c.cost * 2.5e5 })),
];

// Gifts: bought with moon pearls, kept for ever.
export const GIFTS = [
  { id: 'stock', name: 'Seed stock', note: ['Begin each reef with 10 anemones and 5 sponges', 'Add 10 staghorn corals', 'Add 10 brain corals and 5 sea fans'], cost: [2, 12, 60] },
  { id: 'slack', name: 'Slack tide', note: ['The reef gathers for 24 hours without you, up from 12', 'For two days', 'For a week'], cost: [3, 15, 80] },
  { id: 'crab', name: 'Gardener crab', note: ['A hermit crab plants the best value for you while you watch'], cost: [5] },
  { id: 'hands', name: 'Warm hands', note: ['Stirring gathers three times as much', 'Nine times', 'Twenty-seven times'], cost: [2, 10, 50] },
  { id: 'welcome', name: 'Open water', note: ['Visitors come half as long apart', 'Visitor gifts are twice as large', 'Blooms last twice as long'], cost: [4, 20, 90] },
  { id: 'kin', name: 'Long memory', note: ['Each species in the guide adds 3%, up from 2%', '4%', '6%'], cost: [6, 30, 140] },
  { id: 'thrift', name: 'Soft ground', note: ['Everything you plant costs 10% less', '20% less', '35% less'], cost: [8, 40, 180] },
  { id: 'spawn', name: 'Spring tide', note: ['Spawnings give 10% more pearls', '25% more', '50% more'], cost: [10, 60, 260] },
];

export const fresh = (now = Date.now()) => ({
  v: 1, t: now, wiped: 0, spawns: 0, all: 0, run: 0, have: 0, n: CORALS.map(() => 0), finds: [],
  pearls: 0, ever: 0, gifts: {}, water: 0, guide: {}, buff: null, rate: 0, stirs: 0, began: now, seen: {}, crab: true,
  opts: { sound: true, music: true, haptics: true, many: 1 },
});
export function tidy(d, now = Date.now()) {
  const f = fresh(now);
  if (!d || d.v !== 1) return f;
  const s = { ...f, ...d, opts: { ...f.opts, ...d.opts } };
  s.n = CORALS.map((_, i) => Math.max(0, Math.floor(+s.n?.[i] || 0)));
  for (const k of ['all', 'run', 'have', 'pearls', 'ever', 'spawns']) if (!Number.isFinite(s[k]) || s[k] < 0) s[k] = 0;
  if (!WATERS[s.water]) s.water = 0;
  return s;
}

export const lvl = (s, id) => s.gifts[id] || 0;
export const awayCap = (s) => [12, 24, 48, 168][lvl(s, 'slack')] * HOUR;
export const marks = (n) => MARKS.filter((m) => n >= m).length;
export const nextMark = (n) => MARKS.find((m) => m > n);
export const PEARL = 0.05; // what each pearl ever found adds
export const kinPct = (s) => [0.02, 0.03, 0.04, 0.06][lvl(s, 'kin')];
export const guideCount = (s) => GUIDE.filter((id) => s.guide[id]).length;

export function everywhere(s) {
  return (1 + PEARL * s.ever) * (1 + kinPct(s) * guideCount(s));
}
const FIND = Object.fromEntries(FINDS.map((f) => [f.id, f]));
/** Plankton a second from one coral of kind i, before any bloom. */
export function each(s, i) {
  const w = WATERS[s.water];
  let m = 2 ** marks(s.n[i]) * (i < 5 ? w.low || 1 : w.high || 1);
  for (const id of s.finds) {
    const f = FIND[id];
    if (!f || f.c !== i) continue;
    m *= f.x || 1 + f.pct * s.n[f.by];
  }
  return CORALS[i].rate * m * everywhere(s);
}
export const rateOf = (s) => s.n.reduce((a, n, i) => a + (n ? n * each(s, i) : 0), 0);
export const bloom = (s, now) => (s.buff && s.buff.until > now ? s.buff.x : 1);

export function stirValue(s) {
  let pct = 0;
  for (const id of s.finds) pct += FIND[id]?.tap || 0;
  return (1 + rateOf(s) * pct) * (WATERS[s.water].tap || 1) * 3 ** lvl(s, 'hands');
}

export function earn(s, x) { s.have += x; s.run += x; s.all += x; }

/** Pay for the time since `t`. Returns what came in and over how many seconds. */
export function advance(s, now = Date.now()) {
  const real = (now - s.t) / 1000;
  if (!(real > 0)) { s.t = now; return { got: 0, secs: 0, away: false }; } // this clock is behind the one that saved
  const away = real > 5 * MIN, secs = Math.min(real, awayCap(s)), rate = rateOf(s);
  let got = rate * secs * (away ? WATERS[s.water].away || 1 : 1);
  if (s.buff) {
    const lit = Math.min(s.buff.until, now) - Math.max(s.t, s.buff.from || 0);
    if (lit > 0) got += rate * (Math.min(lit / 1000, secs)) * (s.buff.x - 1);
    if (s.buff.until <= now) s.buff = null;
  }
  s.t = now; s.rate = rate;
  earn(s, got);
  return { got, secs, away, full: real > secs };
}

const thrift = (s) => [1, 0.9, 0.8, 0.65][lvl(s, 'thrift')];
export const costOf = (s, i, k = 1) => Math.ceil(CORALS[i].cost * thrift(s) * GROW ** s.n[i] * ((GROW ** k - 1) / (GROW - 1)));
export function most(s, i) {
  const one = CORALS[i].cost * thrift(s) * GROW ** s.n[i];
  let k = Math.floor(Math.log((s.have * (GROW - 1)) / one + 1) / Math.log(GROW));
  while (k > 0 && costOf(s, i, k) > s.have) k--;
  return Math.max(0, k);
}
/** How many a press of the button plants: 1, 10, up to the next doubling ('mark'), or 'max'. */
export function lot(s, i, many = s.opts.many) {
  if (many === 'max') return Math.max(1, most(s, i));
  if (many === 'mark') return (nextMark(s.n[i]) || s.n[i] + 10) - s.n[i];
  return many;
}
export function plant(s, i, k) {
  const cost = costOf(s, i, k);
  if (!(k > 0) || cost > s.have) return null;
  s.have -= cost;
  return settle(s, i, k);
}
function settle(s, i, k) {
  const was = s.n[i]; s.n[i] += k;
  const out = { i, k, doubled: marks(s.n[i]) - marks(was), first: !s.guide[CORALS[i].id], fish: [] };
  s.guide[CORALS[i].id] = 1;
  for (const f of FISH) if (f.c === i && was < f.at && s.n[i] >= f.at) { out.fish.push({ ...f, isNew: !s.guide[f.id] }); s.guide[f.id] = 1; }
  s.rate = rateOf(s);
  return out;
}
/** Which corals are on the list: everything owned, plus the next one or two in sight. */
export const inSight = (s, i) => i < 2 || s.n[i] > 0 || s.n[i - 1] > 0;

export const openFinds = (s) => FINDS.filter((f) => !s.finds.includes(f.id) && s.n[f.need[0]] >= f.need[1] && (!f.also || s.n[f.also[0]] >= f.also[1])).sort((a, b) => a.cost - b.cost);
export function take(s, id) {
  const f = FIND[id];
  if (!f || s.finds.includes(id) || f.cost > s.have) return false;
  s.have -= f.cost; s.finds.push(id); s.rate = rateOf(s);
  return true;
}

export const fishIn = (s) => FISH.filter((f) => s.n[f.c] >= f.at);

// ---- visitors ----
export const visitEvery = (s) => (150 / (WATERS[s.water].visit || 1)) * (lvl(s, 'welcome') > 0 ? 0.5 : 1);
export function greet(s, id, now, roll = Math.random()) {
  const isNew = !s.guide[id]; s.guide[id] = 1;
  const big = (WATERS[s.water].visit || 1) * (lvl(s, 'welcome') > 1 ? 2 : 1), rate = rateOf(s);
  if (roll < 0.5) {
    const got = Math.max(30, rate * 8 * MIN) * big;
    earn(s, got); s.rate = rateOf(s);
    return { kind: 'gift', got, isNew };
  }
  const x = roll < 0.88 ? 5 : 12, secs = (x === 5 ? 60 : 25) * (lvl(s, 'welcome') > 2 ? 2 : 1);
  s.buff = { x: x * (big > 1 ? 1 + big / 4 : 1), from: now, until: now + secs * 1000, secs };
  s.rate = rateOf(s);
  return { kind: 'bloom', x: s.buff.x, secs, isNew };
}

// ---- the full moon ----
const UNIT = 6e6, ROOT = 5;
export const pearlsFor = (all) => Math.floor((all / UNIT) ** (1 / ROOT) + 1e-9);
const extra = (s) => [1, 1.1, 1.25, 1.5][lvl(s, 'spawn')];
// Pearls come from everything ever gathered, less what has been paid out, so when to spawn
// changes how fast they come and never how many there are to be had.
export const pending = (s) => Math.floor(Math.max(0, pearlsFor(s.all) - (s.paid || 0)) * extra(s));
export const pearlAt = (s) => ((s.paid || 0) + Math.max(0, pearlsFor(s.all) - (s.paid || 0)) + 1) ** ROOT * UNIT;
/** 0 to 1: the moon is full once spawning would raise everything by half. */
export const moon = (s) => {
  const want = Math.max(5, Math.ceil(s.ever * 0.5 + 0.5 / PEARL * 0.5)), p = pending(s);
  const base = ((s.paid || 0) + p) ** ROOT * UNIT, part = Math.min(1, Math.max(0, (s.all - base) / (pearlAt(s) - base)));
  return Math.min(1, (p + part) / want);
};
export const canSpawn = (s) => pending(s) >= 1;
export const watersOpen = (s, spawns = s.spawns) => WATERS.map((w, i) => i).filter((i) => spawns >= WATERS[i].at);
export function spawn(s, water, now = Date.now()) {
  const p = pending(s);
  if (p < 1 || !watersOpen(s, s.spawns + 1).includes(water)) return 0;
  Object.assign(s, { paid: pearlsFor(s.all), pearls: s.pearls + p, ever: s.ever + p, spawns: s.spawns + 1, water, have: 0, run: 0, n: CORALS.map(() => 0), finds: [], buff: null, t: now, began: now });
  stock(s, 0);
  s.rate = rateOf(s);
  return p;
}
const STOCK = [[[0, 10], [1, 5]], [[2, 10]], [[3, 10], [4, 5]]];
const stock = (s, from) => STOCK.slice(from, lvl(s, 'stock')).flat().forEach(([i, k]) => { if (s.n[i] < k) settle(s, i, k - s.n[i]); });
export function give(s, id) {
  const g = GIFTS.find((x) => x.id === id), l = lvl(s, id);
  if (!g || l >= g.cost.length || s.pearls < g.cost[l]) return false;
  s.pearls -= g.cost[l]; s.gifts[id] = l + 1;
  if (id === 'stock') stock(s, l);
  s.rate = rateOf(s);
  return true;
}

/** What the crab would do next: the purchase that pays for itself soonest. */
export function bestBuy(s) {
  let best = null;
  const rate = rateOf(s);
  for (let i = 0; i < CORALS.length; i++) {
    if (!inSight(s, i)) continue;
    const cost = costOf(s, i);
    s.n[i]++; const up = rateOf(s) - rate; s.n[i]--;
    const worth = cost / up + cost / Math.max(rate, 1);
    if (!best || worth < best.worth) best = { i, cost, worth };
  }
  for (const f of openFinds(s)) {
    if (f.tap) continue;
    s.finds.push(f.id); const up = rateOf(s) - rate; s.finds.pop();
    if (up <= 0) continue;
    const worth = f.cost / up + f.cost / Math.max(rate, 1);
    if (worth < best.worth) best = { find: f.id, cost: f.cost, worth };
  }
  return best;
}

const NAMES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
export function fmt(x) {
  if (!(x >= 0)) return '0';
  if (x < 10) return x % 1 && x < 9.95 ? x.toFixed(1) : String(Math.round(x));
  if (x < 1e4) return Math.floor(x).toLocaleString('en-US');
  let e = Math.floor(Math.log10(x) / 3 + 1e-9), m = x / 1000 ** e;
  if (m >= 999.95) { m = 1; e++; }
  if (e >= NAMES.length) return x.toExponential(2).replace('e+', 'e');
  return (m < 10 ? m.toFixed(2) : m < 100 ? m.toFixed(1) : String(Math.floor(m))) + NAMES[e];
}
export function span(secs) {
  const s = Math.max(0, Math.round(secs)), u = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (s < 60) return u(s, 'second');
  if (s < HOUR) return u(Math.floor(s / 60), 'minute');
  if (s < 48 * HOUR) { const m = Math.floor((s % HOUR) / 60); return u(Math.floor(s / HOUR), 'hour') + (m ? ` ${m} min` : ''); }
  return u(Math.floor(s / 86400), 'day');
}
