// Today's verdicts and briefing, kept in this browser (IndexedDB `mailflow-ui`, store `today`).
// Keys are `<userId>\n<conversation key>`, and `<userId>\n#briefing` for the briefing, so two
// people signed in to one browser never see each other's. Without IndexedDB (private windows,
// quota, a refused open) the same interface runs in memory for the session.

import type { Verdict } from './triage';

export interface Briefing {
  itemKeys: string;
  text: string;
  builtAt: number;
}

export interface TriageStore {
  load(userId: string): Promise<Map<string, Verdict>>;
  put(userId: string, v: Verdict): Promise<void>;
  briefing(userId: string): Promise<Briefing | null>;
  setBriefing(userId: string, b: Briefing): Promise<void>;
}

const KEEP_MS = 30 * 86_400_000;
const BRIEFING = '#briefing';
const STORE = 'today';

const id = (userId: string, key: string) => `${userId}\n${key}`;

// A key-value backend: IndexedDB's object store or a Map.
interface Backend {
  get(k: string): Promise<unknown>;
  set(k: string, v: unknown): Promise<void>;
  del(k: string): Promise<void>;
  entries(from: string, to: string): Promise<Array<[string, unknown]>>;
}

function memory(): Backend {
  const m = new Map<string, unknown>();
  return {
    get: async (k) => m.get(k),
    set: async (k, v) => void m.set(k, v),
    del: async (k) => void m.delete(k),
    entries: async (from, to) => [...m].filter(([k]) => k >= from && k <= to),
  };
}

const done = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

function indexed(db: IDBDatabase): Backend {
  const store = (mode: IDBTransactionMode) => db.transaction(STORE, mode).objectStore(STORE);
  return {
    get: (k) => done(store('readonly').get(k)),
    set: async (k, v) => void (await done(store('readwrite').put(v, k))),
    del: async (k) => void (await done(store('readwrite').delete(k))),
    entries: async (from, to) => {
      const s = store('readonly');
      const range = IDBKeyRange.bound(from, to);
      const [keys, values] = await Promise.all([done(s.getAllKeys(range)), done(s.getAll(range))]);
      return keys.map((k, i) => [String(k), values[i]]);
    },
  };
}

function open(factory: IDBFactory | undefined): Promise<Backend> {
  return new Promise((resolve) => {
    try {
      if (!factory) return resolve(memory());
      const r = factory.open('mailflow-ui', 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => resolve(indexed(r.result));
      r.onerror = () => resolve(memory());
      r.onblocked = () => resolve(memory());
    } catch {
      resolve(memory());
    }
  });
}

export function openTriageStore(factory: IDBFactory | undefined = globalThis.indexedDB): TriageStore {
  let backend: Promise<Backend> | null = null;
  // A backend that fails mid-session (quota, a closed database) is swapped for memory, once.
  const use = async <T>(f: (b: Backend) => Promise<T>): Promise<T> => {
    backend ??= open(factory);
    try {
      return await f(await backend);
    } catch {
      const m = memory();
      backend = Promise.resolve(m);
      return f(m);
    }
  };
  return {
    load: (userId) =>
      use(async (b) => {
        const out = new Map<string, Verdict>();
        const cutoff = Date.now() - KEEP_MS;
        for (const [k, value] of await b.entries(id(userId, ''), id(userId, '￿'))) {
          const key = k.slice(userId.length + 1);
          if (key === BRIEFING) continue;
          const v = value as Verdict;
          if (v.judgedAt < cutoff) await b.del(k);
          else out.set(key, v);
        }
        return out;
      }),
    put: (userId, v) => use((b) => b.set(id(userId, v.key), v)),
    briefing: (userId) => use(async (b) => ((await b.get(id(userId, BRIEFING))) as Briefing | undefined) ?? null),
    setBriefing: (userId, br) => use((b) => b.set(id(userId, BRIEFING), br)),
  };
}
