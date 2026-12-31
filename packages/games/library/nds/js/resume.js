// Fast-resume snapshots, one per game code and per login. Locally in IndexedDB (also for a
// guest), and on the games server for whoever is signed in. The container is:
//   "NDSR" | u16 version | u16 reserved | u64 time (ms) | u32 ROM size
//   | u16 code length | code | u32 title length | title (UTF-8) | gzipped melonDS state
{
  const VERSION = 1;
  const MAGIC = [0x4e, 0x44, 0x53, 0x52];
  const DB = 'nds-resume';
  const STORE = 'states';
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function currentUser() {
    try {
      const cloud = JSON.parse(document.getElementById('cloud-save').textContent);
      return cloud.user || null;
    } catch {
      return null;
    }
  }

  async function pack({ t, code, title, romSize }, raw) {
    const gz = await NdsSaves.gzip(raw);
    if (!gz) throw new Error('Fast resume needs gzip support.');
    const codeBytes = encoder.encode(code);
    const titleBytes = encoder.encode(title || '');
    const start = 26 + codeBytes.length + titleBytes.length;
    const out = new Uint8Array(start + gz.length);
    const view = new DataView(out.buffer);
    out.set(MAGIC, 0);
    view.setUint16(4, VERSION, true);
    view.setUint16(6, 0, true);
    view.setBigUint64(8, BigInt(Math.floor(t)), true);
    view.setUint32(16, romSize >>> 0, true);
    let offset = 20;
    view.setUint16(offset, codeBytes.length, true);
    offset += 2;
    out.set(codeBytes, offset);
    offset += codeBytes.length;
    view.setUint32(offset, titleBytes.length, true);
    offset += 4;
    out.set(titleBytes, offset);
    offset += titleBytes.length;
    out.set(gz, offset);
    return out;
  }

  function peek(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.length < 26) return null;
    for (let i = 0; i < 4; i++) if (bytes[i] !== MAGIC[i]) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint16(4, true) !== VERSION) return null;
    const t = Number(view.getBigUint64(8, true));
    const romSize = view.getUint32(16, true);
    let offset = 20;
    const codeLen = view.getUint16(offset, true);
    offset += 2;
    if (offset + codeLen + 4 > bytes.length) return null;
    const code = decoder.decode(bytes.subarray(offset, offset + codeLen));
    offset += codeLen;
    const titleLen = view.getUint32(offset, true);
    offset += 4;
    if (offset + titleLen > bytes.length) return null;
    const title = decoder.decode(bytes.subarray(offset, offset + titleLen));
    offset += titleLen;
    return { t, code, title, romSize, offset };
  }

  async function unpack(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const meta = peek(bytes);
    if (!meta) throw new Error('Unreadable fast-resume state.');
    const raw = await NdsSaves.gunzip(bytes.subarray(meta.offset));
    return { ...meta, raw };
  }

  let dbPromise = null;
  function openDb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  async function idb(mode, action) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = action(tx.objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  const localKey = (user, code) => `${user ? `u:${user}` : 'g'}:${code}`;

  async function localGet(key) {
    try {
      const value = await idb('readonly', (store) => store.get(key));
      if (!value) return null;
      return value instanceof Uint8Array ? value : new Uint8Array(value);
    } catch {
      return null;
    }
  }
  async function localPut(key, bytes) {
    try {
      await idb('readwrite', (store) => store.put(bytes, key));
      return true;
    } catch {
      return false;
    }
  }
  async function localDelete(key) {
    try {
      await idb('readwrite', (store) => store.delete(key));
    } catch {}
  }

  async function remoteGet(user, code) {
    if (!user) return null;
    try {
      const response = await fetch(`/api/nds/state/${encodeURIComponent(code)}`, { cache: 'no-store' });
      if (!response.ok) return null;
      return new Uint8Array(await response.arrayBuffer());
    } catch {
      return null;
    }
  }
  async function remotePut(user, code, bytes) {
    if (!user) return false;
    try {
      const response = await fetch(`/api/nds/state/${encodeURIComponent(code)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: bytes,
      });
      return response.ok;
    } catch {
      return false;
    }
  }
  async function remoteDelete(user, code) {
    if (!user) return;
    try { await fetch(`/api/nds/state/${encodeURIComponent(code)}`, { method: 'DELETE' }); } catch {}
  }

  function usable(container, code, romSize) {
    const meta = container ? peek(container) : null;
    if (!meta || meta.code !== code) return null;
    if (romSize != null && meta.romSize !== romSize) return null;
    return meta;
  }

  async function load(code, romSize) {
    const user = currentUser();
    const userKey = localKey(user, code);
    const guestKey = localKey(null, code);
    const candidates = [];
    for (const [key, owner] of [[userKey, true], [guestKey, false]]) {
      const container = await localGet(key);
      const meta = usable(container, code, romSize);
      if (meta) candidates.push({ container, meta, key, owner });
    }
    const remoteRaw = await remoteGet(user, code);
    const remoteMeta = usable(remoteRaw, code, romSize);
    let best = remoteMeta ? { container: remoteRaw, meta: remoteMeta, remote: true } : null;
    for (const item of candidates) if (!best || item.meta.t > best.meta.t) best = item;
    if (!best) return null;
    if (best.remote) {
      await localPut(userKey, best.container);
    } else if (user) {
      if (!best.owner) await localPut(userKey, best.container);
      if (!remoteMeta || best.meta.t > remoteMeta.t) remotePut(user, code, best.container);
    }
    return { container: best.container, meta: best.meta };
  }

  let queue = Promise.resolve();
  function save(code, romSize, title, raw) {
    const task = async () => {
      const user = currentUser();
      const t = Date.now();
      const container = await pack({ t, code, title, romSize }, raw);
      await localPut(localKey(user, code), container);
      if (user) await remotePut(user, code, container);
      return { t };
    };
    queue = queue.then(task, task);
    return queue.catch((err) => {
      console.warn('fast resume save failed', err);
      return null;
    });
  }

  async function clear(code) {
    const user = currentUser();
    await localDelete(localKey(user, code));
    await localDelete(localKey(null, code));
    if (user) await remoteDelete(user, code);
  }

  globalThis.NdsResume = { pack, unpack, peek, load, save, clear, currentUser };
}
