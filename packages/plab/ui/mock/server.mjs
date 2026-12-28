// plab's /api with made-up data, for looking at the app without a backend: `npm run mock`.
// Pictures are generated gradients. The assistant answers for real, slowly, step by step:
// a message containing "fail" fails, and one containing "slow" takes 20 s.
const now = () => Math.floor(Date.now() / 1000);
const T = now();
const words = ['Northern', 'Harbor', 'Quiet', 'Paper', 'Copper', 'Late', 'Garden', 'Velvet', 'Second', 'Winter', 'Glass', 'Open'];
const nouns = ['Lights', 'Signal', 'Rooms', 'Lanterns', 'Season', 'Letters', 'Avenue', 'Tide', 'Orchard', 'Static'];
const studios = ['Studio Alder', 'Birch Films', 'Cedar House', 'Studio Dune'];
const people = ['Avery Stone', 'Blake Rivers', 'Casey Lane', 'Drew Park'];
const tags = ['drama', 'outdoor', 'interview', 'short', 'series', 'archive'];
const pick = (a, n) => a[n % a.length];
const title = (n) => `${pick(words, n * 7)} ${pick(nouns, n * 3)}`;

const scene = (n, over = {}) => ({
  ref: `s:${n}`, id: String(n), title: title(n), studio: pick(studios, n), performers: [pick(people, n), pick(people, n + 1)],
  screenshot: `/api/img/scene${n}`, preview: null, date: '2026-10-0' + (1 + (n % 9)), duration: 900 + n * 137, link: 'https://stash.example/scenes/' + n,
  oCounter: n % 3, rating100: n % 2 ? 80 : null, stream: '/api/none', transcode: null, directOk: true, ...over,
});
const statuses = [null, null, { kind: 'downloading', percent: 42 }, { kind: 'inStash', link: null, scenes: ['3'] }, { kind: 'failed', reason: 'download', detail: 'no peers' }, null];
const topic = (n, over = {}) => ({
  id: n, title: `${title(n)} 1080p`, name: title(n) + (n % 5 === 0 ? ' and a rather longer subtitle that runs to a second line' : ''), studio: pick(studios, n), quality: pick(['1080p', '2160p', '720p'], n),
  category: pick(['Feature', 'Short'], n), production: pick(['amateur', 'artistic', null], n), tags: [pick(tags, n), pick(tags, n + 2)], filters: n % 4 ? [] : ['favourites'],
  size: 1.2e9 + n * 2e8, seeders: 5 + n * 3, leechers: n, added: T - n * 9000, images: n % 6 === 5 ? [] : [`t${n}`], state: '', status: pick(statuses, n),
  source: null, link: null, kind: 'tracker', files: null, videoCount: null, imageCount: null, also: n % 4 === 1 ? [{ id: 900 + n, source: 'Indexer A', seeders: 12, size: 1e9, quality: '720p', link: null, state: '' }] : [], ownedBy: null, ...over,
});
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1));
const topics = {
  video: range(26, (n) => topic(n)),
  indexers: range(9, (n) => topic(100 + n, { source: 'Indexer A' })),
  albums: range(7, (n) => topic(200 + n, { kind: 'album', source: 'Albums', link: 'https://albums.example', files: 9, videoCount: 6, imageCount: 3, status: null, production: null, also: [] })),
  games: range(4, (n) => topic(300 + n, { production: null, also: [], status: null })),
};
const list = (section, over = {}) => ({ now: now(), section, updated: T - 1500, topicUrl: 'https://tracker.example/t/', curatedFilters: section === 'video' ? ['favourites'] : [], pending: 1, topics: topics[section], ...over });

const step = (tool, query, over = {}) => ({ tool, query, done: true, count: null, error: null, sources: [], ...over });
const sources = [{ title: 'A long reference page', url: 'https://www.reference.example/series' }, { title: 'Catalogue', url: 'https://catalogue.example/x' }];
const user = (seq, text, attached = []) => ({ seq, role: 'user', text, picks: [], error: null, steps: [], attached });
const reply = (seq, text, over = {}) => ({ seq, role: 'assistant', text, picks: [], error: null, steps: [], attached: [], ...over });
const ANSWER = `The series has **three parts**, and you have the first.

| Part | Title | Year |
|---|---|---|
| 1 | Harbor Signal | 2024 |
| 2 | Paper Lanterns | 2025 |

1. *Paper Lanterns* is the best fit: same studio, well seeded.
2. \`Quiet Rooms\` is already in your library, unwatched.

See [the catalogue](https://catalogue.example/x). <img src=x onerror=alert(1)> stays text, as does [this](javascript:alert(1)).`;
const picks = [
  { ref: 't:2', action: 'download', reason: 'Part two, from a studio you rate highly' },
  { ref: 's:4', action: 'watch', reason: 'In your library and never played' },
  { ref: 's:5', action: 'watch', reason: 'Same performers as last week' },
];
let nextId = 50;
const chats = new Map();
const chat = (id, title, updatedAt, turns, over = {}) => {
  const c = { id, title, kind: 'chat', updatedAt, topicUrl: 'https://tracker.example/t/', degraded: [], scenesUnavailable: false, running: false, steps: [], turns, topics: [{ ...topic(2), section: 'video' }], scenes: [scene(4), scene(5)], ...over };
  chats.set(id, c);
  return c;
};
chat(9, 'What comes after Harbor Signal?', T - 500, [
  user(2, 'What comes after this one?', [{ ref: 's:1', title: 'Harbor Signal' }]),
  reply(6, ANSWER, { picks, steps: [step('find_stash_scenes', 'harbor signal', { count: 1 }), step('web_search', 'Harbor Signal sequel', { sources }), step('search_releases', 'paper lanterns', { count: 12 }), step('search_lists', 'quiet rooms', { error: 'Stash: no answer in 10s' })] }),
]);
chat(8, 'Something short for tonight', T - 90000, [user(2, 'Something short for tonight'), reply(3, '', { error: 'OpenRouter: 502 Bad Gateway' })]);
chat(7, 'Anything new from Birch Films, and is any of it worth the disk space it takes?', T - 86400 * 4, [user(2, 'Anything new?'), reply(3, 'Nothing this week.')]);
chat(6, 'Best rated this autumn', T - 86400 * 45, [user(2, 'Best rated?'), reply(3, 'A list.')]);
chat(5, 'Recommendations', T - 3000, [user(1, 'Recommend'), reply(2, 'You have been watching a lot from Studio Alder lately, so today leans that way, with two older scenes you never got to and a few well seeded releases.', { picks: [...picks, { ref: 's:6', action: 'watch', reason: 'A favourite studio' }] })], { kind: 'recommend', scenes: [scene(4), scene(5), scene(6)] });

const clients = new Set();
const publish = (e) => clients.forEach((r) => r.write(`data: ${JSON.stringify(e)}\n\n`));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function answer(c) {
  const text = c.turns.at(-1).text;
  c.running = true;
  c.steps = [];
  const plan = [step('find_stash_scenes', text.slice(0, 30), { count: 3 }), step('web_search', text.slice(0, 30), { sources })];
  const pace = text.includes('slow') ? 10000 : 900;
  for (const s of plan) {
    await sleep(pace / 3);
    c.steps = [...c.steps, { ...s, done: false, count: null, sources: [] }];
    publish({ type: 'assistantTurn', id: c.id, running: true, steps: c.steps });
    await sleep(pace);
    c.steps = [...c.steps.slice(0, -1), s];
    publish({ type: 'assistantTurn', id: c.id, running: true, steps: c.steps });
  }
  await sleep(pace / 3);
  const seq = c.turns.at(-1).seq + 1;
  c.turns.push(text.includes('fail') ? reply(seq, '', { error: 'OpenRouter: 502 Bad Gateway', steps: c.steps }) : reply(seq, ANSWER, { picks, steps: c.steps }));
  c.running = false;
  c.steps = [];
  publish({ type: 'assistantTurn', id: c.id, running: false, steps: [] });
}

const job = (name, over = {}) => ({ name, state: 'idle', since: null, pending: null, restart_at: null, next: T + 1800, step: { at: T - 60, level: 'INFO', msg: 'nothing new' }, progress: null, lines: [{ at: T, level: 'INFO', msg: 'started' }, { at: T, level: 'WARN', msg: 'slow answer' }], runs: [{ started: T - 4000, finished: T - 3900, ok: true, error: null }], ...over });
const autotag = {
  enabled: true, nextRun: T + 40000, error: null,
  runs: range(3, (n) => ({ id: n, finishedAt: T - n * 86400, embedded: 12, embedFailed: 0, skipped: 0, training: 900, vocab: 60, cvPrecision: 0.86, cvRecall: 0.54, tagged: 10, tagsWritten: 31, writeFailed: 0, recordFailed: 0, stopped: null })),
  tagStats: tags.map((name, n) => ({ tagId: String(n), name, support: 40 + n, precision: 0.9, recall: 0.5, eligible: n < 4, cutoff: n < 4 ? 0.7 : null, written: 9 - n, removed: n % 2, pruned: 0 })),
  scenes: range(6, (n) => ({ scene: scene(n), sceneId: String(n), writtenAt: T - n * 4000, runId: 1, tags: [{ name: 'drama', score: 0.91, removed: false, pruned: false }, { name: 'short', score: 0.74, removed: n === 2, pruned: false }] })),
};
const get = {
  '/api/jobs': () => ({ now: now(), jobs: [job('refresh', { state: 'running', since: T - 20, progress: [14, 60], next: null }), job('identify', { state: 'watching', pending: 2 }), job('grab', { runs: [{ started: T - 9000, finished: T - 8990, ok: false, error: 'indexer answered 503' }] }), job('autotag'), job('curated')] }),
  '/api/watchlist/ids': () => ({ ids: ['1', '2', '3'] }),
  '/api/watchlist': () => ({ now: now(), error: null, scenes: range(3, (n) => scene(n, { addedAt: T - n * 5000 })) }),
  '/api/votes': () => ({ votes: { 4: 1, 7: -1 } }),
  '/api/votes/scenes': () => ({ now: now(), error: null, scenes: [scene(4, { vote: 1, votedAt: T - 5000 }), scene(7, { vote: -1, votedAt: T - 9000 })] }),
  '/api/plays': () => ({ scenes: range(9, (n) => scene(n, { lastPlayedAt: T - n * 7000, playedSecs: 60 * n })) }),
  '/api/recent': () => ({ scenes: range(6, (n) => scene(20 + n)) }),
  '/api/discover': () => ({ rows: [{ key: 'grabbed', title: 'Grabbed lately', scenes: range(7, (n) => scene(30 + n)) }, { key: 'studio', title: 'More from Studio Alder', scenes: range(6, (n) => scene(40 + n)) }] }),
  '/api/autotag': () => autotag,
  '/api/grabs/all': () => ({ now: now(), error: null, grabs: range(8, (n) => ({ studio: pick(studios, n), title: `${title(n)}.1080p.WEB`, at: T - n * 20000, keys: [`ep:${n}`], reason: { query: pick(studios, n), indexer: 'Indexer A', seeders: 30, size: 2e9, published: '2026-12-20', copies: 3 }, status: n % 3 ? { kind: 'inStash', link: null, scenes: [String(n)] } : { kind: 'downloading', percent: 60 }, scenes: n % 3 ? [scene(n)] : [], deleted: n === 5 })) }),
  '/api/assistant/daily': () => ({ conversation: view(chats.get(5)), generatedOn: '2026-12-27', refreshing: false, error: null, ready: true }),
  '/api/assistant/conversations': () => [...chats.values()].filter((c) => c.kind === 'chat').sort((a, b) => b.updatedAt - a.updatedAt).map(({ id, title, kind, updatedAt }) => ({ id, title, kind, updatedAt })),
};
const view = (c) => ({ ...c, now: now() });

function svg(key) {
  const h = [...key].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${h} 45% 45%)"/><stop offset="1" stop-color="hsl(${(h + 70) % 360} 50% 18%)"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/><circle cx="${120 + (h % 400)}" cy="150" r="90" fill="#fff" opacity=".12"/></svg>`;
}
const read = (req) => new Promise((done) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => done(b ? JSON.parse(b) : {})); });

export async function api(req, res, next) {
  const u = new URL(req.url, 'http://x');
  if (!u.pathname.startsWith('/api/')) return next();
  const p = u.pathname;
  const json = (v, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
  const plain = (code, t) => { res.writeHead(code, { 'content-type': 'text/plain' }); res.end(t); };
  if (p === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    res.write(': hi\n\n');
    clients.add(res);
    return req.on('close', () => clients.delete(res));
  }
  if (p.startsWith('/api/img/') || p.startsWith('/api/thumb/')) {
    res.writeHead(200, { 'content-type': 'image/svg+xml' });
    return res.end(svg(p));
  }
  if (req.method === 'GET') {
    if (p === '/api/list') return json(list(u.searchParams.get('section')));
    if (p === '/api/search') return json(list('video', { query: u.searchParams.get('q'), topics: topics.video.slice(0, 5), error: null, curatedFilters: [] }));
    if (get[p]) return json(get[p]());
  }
  const m = p.match(/^\/api\/assistant\/conversations(?:\/(\d+)(?:\/(\w+))?)?$/);
  if (m) {
    const c = m[1] ? chats.get(+m[1]) : null;
    if (m[1] && !c) return plain(404, 'no such conversation');
    if (req.method === 'DELETE') { chats.delete(c.id); res.writeHead(204); return res.end(); }
    if (req.method === 'GET') return json(view(c));
    const b = await read(req);
    if (c?.running) return plain(409, 'a reply is already being written');
    const t = c ?? chat(nextId++, b.text.slice(0, 60), T, []);
    if (m[2] === 'retry') t.turns = t.turns.slice(0, t.turns.findLastIndex((x) => x.role === 'user') + 1);
    else t.turns.push(user((t.turns.at(-1)?.seq ?? 0) + 1, b.text, (b.refs ?? []).map((ref) => ({ ref, title: title(+ref.slice(2)) }))));
    t.updatedAt = now();
    console.log('assistant:', JSON.stringify(b));
    void answer(t);
    return json(view(t));
  }
  return plain(404, 'not in the mock');
}
