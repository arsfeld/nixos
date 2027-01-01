// The game's files between visits. Saves and settings live in the one localStorage key that sync.js
// mirrors to the server, an entry per file. Cartridges, and what the game made of each (a few
// thousand files), stay on this device in IndexedDB.
{
  const KEY = 'gen1recomp.v1';
  const read = () => {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.files) return s; } catch {}
    return { files: {} };
  };
  const pipe = async (bytes, by) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(by)).arrayBuffer());
  const pack = (bytes) => pipe(bytes, new CompressionStream('gzip'));
  const unpack = (bytes) => pipe(bytes, new DecompressionStream('gzip'));
  const text = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x4000) s += String.fromCharCode(...bytes.subarray(i, i + 0x4000)); return btoa(s); };
  const bytes = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

  // put({ path: bytes, or null for a file that was deleted }, game)
  async function put(changed, game) {
    const made = [];
    for (const [path, data] of Object.entries(changed)) made.push([path, data && text(await pack(data))]);
    const s = read(), t = Math.max(Date.now(), ...Object.values(s.files).map((f) => f.t + 1));
    for (const [path, d] of made) s.files[path] = d ? { t, d } : { t };
    if (game) s.last = { n: game, t };
    localStorage.setItem(KEY, JSON.stringify(s));
  }
  async function all() {
    const out = {};
    for (const [path, f] of Object.entries(read().files)) if (f.d) out[path] = await unpack(bytes(f.d));
    return out;
  }

  const db = () => new Promise((done, fail) => {
    const r = indexedDB.open('gen1recomp', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('data');
    r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error);
  });
  const ask = async (mode, f) => {
    const d = await db();
    try {
      return await new Promise((done, fail) => {
        const t = d.transaction('data', mode), r = f(t.objectStore('data'));
        t.oncomplete = () => done(r.result); t.onerror = t.onabort = () => fail(t.error);
      });
    } finally { d.close(); }
  };
  const local = {
    get: (k) => ask('readonly', (s) => s.get(k)), set: (k, v) => ask('readwrite', (s) => s.put(v, k)),
    remove: (k) => ask('readwrite', (s) => s.delete(k)), keys: () => ask('readonly', (s) => s.getAllKeys()),
  };

  // Many small files as one: their names and sizes, then their bytes end to end, compressed.
  async function bundle(files) {
    const list = Object.entries(files), all = new Uint8Array(list.reduce((n, [, b]) => n + b.length, 0));
    let at = 0;
    for (const [, b] of list) { all.set(b, at); at += b.length; }
    return { list: list.map(([p, b]) => [p, b.length]), data: await pack(all) };
  }
  async function unbundle({ list, data }) {
    const all = await unpack(data), out = {};
    let at = 0;
    for (const [p, n] of list) { out[p] = all.subarray(at, at + n); at += n; }
    return out;
  }

  globalThis.Gen1Files = { read, put, all, local, bundle, unbundle };
}
