// DS saves, one per game code, kept in the game's localStorage key so sync.js mirrors
// them to the server. Saves are gzipped when the browser has CompressionStream.
{
  const STORE = 'nds.v1';

  const empty = () => ({ saves: {} });
  const read = () => {
    try {
      const value = JSON.parse(localStorage.getItem(STORE));
      return value && typeof value === 'object' && value.saves && typeof value.saves === 'object'
        ? { saves: value.saves }
        : empty();
    } catch {
      return empty();
    }
  };
  const write = (store) => {
    try { localStorage.setItem(STORE, JSON.stringify({ saves: store.saves })); } catch {}
  };

  const toBase64 = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x4000) {
      s += String.fromCharCode(...bytes.subarray(i, i + 0x4000));
    }
    return btoa(s);
  };
  const fromBase64 = (text) => {
    const bin = atob(text), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };

  const gzip = async (bytes) => {
    if (typeof CompressionStream !== 'function') return null;
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };
  const gunzip = async (bytes) => {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };

  async function encode(bytes) {
    try {
      const z = await gzip(bytes);
      if (z) return { z: 1, d: toBase64(z) };
    } catch {}
    return { z: 0, d: toBase64(bytes) };
  }

  async function decode(entry) {
    if (!entry || typeof entry.d !== 'string') return null;
    const raw = fromBase64(entry.d);
    return entry.z ? await gunzip(raw) : raw;
  }

  function get(code) {
    return read().saves[code] || null;
  }

  function list() {
    return Object.values(read().saves).sort((a, b) => (b.t || 0) - (a.t || 0));
  }

  async function put(code, bytes, name) {
    const { z, d } = await encode(bytes);
    const store = read();
    const newest = Object.values(store.saves).reduce((x, y) => Math.max(x, y?.t || 0), 0);
    const t = Math.max(Date.now(), newest + 1);
    store.saves[code] = { t, n: name || code, z, d };
    write(store);
    return store.saves[code];
  }

  function remove(code) {
    const store = read();
    if (!store.saves[code]) return;
    delete store.saves[code];
    write(store);
  }

  globalThis.NdsSaves = { encode, decode, get, list, put, remove, read, gzip, gunzip };
}
