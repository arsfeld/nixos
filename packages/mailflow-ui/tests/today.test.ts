import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Message } from '../src/lib/types';
import type { Briefing, TriageStore } from '../src/lib/triage-store';
import type { Verdict } from '../src/lib/triage';

vi.mock('../src/lib/api', async (orig) => ({
  ...(await orig<typeof import('../src/lib/api')>()),
  api: {
    messages: vi.fn(),
    thread: vi.fn(),
    body: vi.fn(),
    search: vi.fn(),
    bulkArchive: vi.fn(),
  },
}));

const { api } = await import('../src/lib/api');
const { MessagesStore } = await import('../src/lib/messages.svelte');
const { TodayStore } = await import('../src/lib/today.svelte');
const { toasts } = await import('../src/lib/toasts.svelte');

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;
const NOW = Date.parse('2026-12-15T17:00:00Z');
const ME = 'me@home.test';

let seq = 0;
function msg(key: string, from = 'them@x.test', ageHours = 1, extra: Partial<Message> = {}): Message {
  return {
    id: `${key}-${++seq}`, account_id: 'acc', account_name: 'Home', account_color: null, folder: 'INBOX', message_id: null,
    thread_id: key, subject: `About ${key}`, from_name: null, from_email: from, to_addresses: null,
    date: new Date(NOW - ageHours * 3_600_000).toISOString(), snippet: `snippet ${key}`, is_read: false, is_starred: false,
    has_attachments: false, ...extra,
  };
}

function memStore(): TriageStore & { puts: Verdict[] } {
  const vs = new Map<string, Verdict>();
  let br: Briefing | null = null;
  const puts: Verdict[] = [];
  return {
    puts,
    load: async () => new Map(vs),
    put: async (_u, v) => void (vs.set(v.key, v), puts.push(v)),
    briefing: async () => br,
    setBriefing: async (_u, b) => void (br = b),
  };
}

// The model: every conversation in a verdict prompt needs a reply, unless `answer` says otherwise;
// a briefing prompt gets "BRIEF".
function model(answer: (key: string) => string = (k) => `{"key":"${k}","needs":"reply","reason":"asks ${k}"}`) {
  return vi.fn(async (prompt: string) => {
    if (!prompt.includes('### ')) return 'BRIEF';
    return [...prompt.matchAll(/^### (.+)$/gm)].map((m) => answer(m[1])).join('\n');
  });
}

async function setup(rows: Message[], chat = model(), store = memStore(), thread = (id: string) => rows.filter((m) => m.thread_id === id)) {
  mocked.messages.mockResolvedValue({ messages: rows, total: rows.length });
  mocked.thread.mockImplementation(async (id: string) => thread(id));
  mocked.body.mockImplementation(async (id: string) => ({ text: `body of ${id}`, html: null }));
  const messages = new MessagesStore();
  const today = new TodayStore({ chat, store, messages, userId: () => 'u1', ownAddresses: async () => new Set([ME]), now: () => NOW });
  await today.open();
  await today.idle();
  return { messages, today, chat, store };
}

beforeEach(() => {
  for (const fn of Object.values(mocked)) fn.mockReset();
  toasts.items.length = 0;
  seq = 0;
});

describe('TodayStore', () => {
  test('a conversation whose latest thread message is from you becomes none without an AI call', async () => {
    const inbox = msg('t1');
    const mine = msg('t1', ME, 0.5, { folder: 'Sent' });
    const { today, chat, messages } = await setup([inbox], model(), memStore(), () => [inbox, mine]);
    expect(chat.mock.calls.filter(([p]) => p.includes('### '))).toHaveLength(0);
    expect(messages.conversations).toHaveLength(0);
    expect(today.judged).toBe(1);
  });

  test('a row without thread_id is judged from the row itself', async () => {
    const lone = msg('lone', undefined, 1, { thread_id: null });
    const { messages, today } = await setup([lone]);
    expect(mocked.thread).not.toHaveBeenCalled();
    expect(messages.conversations.map((c) => c.key)).toEqual([lone.id]);
    expect(today.reason(lone.id)).toBe(`asks ${lone.id}`);
  });

  test('only Primary mail from the last 7 days is judged, 10 to a request', async () => {
    const rows = [...Array.from({ length: 12 }, (_, i) => msg(`k${i}`)), msg('old', undefined, 24 * 8)];
    const { chat, messages, today } = await setup(rows);
    expect(mocked.messages).toHaveBeenCalledWith(expect.objectContaining({ folder: 'INBOX', category: 'primary', limit: 200 }));
    const verdictCalls = chat.mock.calls.filter(([p]) => p.includes('### '));
    expect(verdictCalls).toHaveLength(2);
    expect(verdictCalls.every(([p]) => !p.includes('### old'))).toBe(true);
    expect(messages.conversations).toHaveLength(12);
    expect(today.progress).toBe(0);
    expect(today.briefing).toBe('BRIEF');
  });

  test('a failed batch leaves its conversations unjudged and retry() judges only them', async () => {
    const rows = Array.from({ length: 12 }, (_, i) => msg(`k${i}`));
    const chat = model();
    let first = true;
    chat.mockImplementation(async (p: string) => {
      if (!p.includes('### ')) return 'BRIEF';
      if (first) { first = false; throw new Error('provider down'); }
      return [...p.matchAll(/^### (.+)$/gm)].map((m) => `{"key":"${m[1]}","needs":"reply","reason":"r"}`).join('\n');
    });
    const { today, messages } = await setup(rows, chat);
    expect(today.failed).toBe(10);
    expect(messages.conversations).toHaveLength(2);
    chat.mockClear();
    await today.retry();
    const prompts = chat.mock.calls.map(([p]) => p).filter((p) => p.includes('### '));
    expect(prompts).toHaveLength(1);
    expect([...prompts[0].matchAll(/^### /gm)]).toHaveLength(10);
    expect(today.failed).toBe(0);
    expect(messages.conversations).toHaveLength(12);
  });

  test('a conversation missing from the answer counts as failed', async () => {
    const { today } = await setup([msg('a'), msg('b')], model((k) => (k === 'a' ? `{"key":"a","needs":"todo","reason":"pay"}` : 'no idea')));
    expect(today.failed).toBe(1);
  });

  test('a changed latest message is judged again', async () => {
    const a = msg('a');
    const store = memStore();
    await store.put('u1', { key: 'a', latestId: 'a-0', needs: 'none', reason: 'old', judgedAt: NOW });
    const chat = model();
    await setup([a], chat, store);
    expect(chat.mock.calls.some(([p]) => p.includes('### a'))).toBe(true);
  });

  test('a verdict at the current latest message is not asked again', async () => {
    const a = msg('a');
    const store = memStore();
    await store.put('u1', { key: 'a', latestId: a.id, needs: 'reply', reason: 'cached', judgedAt: NOW });
    const chat = model();
    const { today } = await setup([a], chat, store);
    expect(chat.mock.calls.some(([p]) => p.includes('### '))).toBe(false);
    expect(today.reason('a')).toBe('cached');
  });

  test('done hides an item, Undo restores it, and a newer message brings it back', async () => {
    const rows = [msg('a'), msg('b')];
    const { today, messages } = await setup(rows);
    today.done(['a']);
    expect(messages.conversations.map((c) => c.key)).toEqual(['b']);
    expect(toasts.items.at(-1)?.text).toBe('Marked done');
    toasts.items.at(-1)!.action!.run();
    expect(messages.conversations.map((c) => c.key).sort()).toEqual(['a', 'b']);
    today.done(['a']);
    const newer = msg('a', undefined, 0.1);
    mocked.messages.mockResolvedValue({ messages: [...rows, newer], total: 3 });
    await messages.refresh();
    await today.idle();
    expect(messages.conversations.map((c) => c.key).sort()).toEqual(['a', 'b']);
  });

  test('leaving Today mid-run keeps the answers already paid for but stops showing Today', async () => {
    const rows = [msg('a')];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const chat = vi.fn(async (p: string) => {
      if (!p.includes('### ')) return 'BRIEF';
      await gate;
      return '{"key":"a","needs":"reply","reason":"stale run"}';
    });
    mocked.messages.mockResolvedValue({ messages: rows, total: 1 });
    mocked.thread.mockResolvedValue(rows);
    mocked.body.mockResolvedValue({ text: 'b', html: null });
    const messages = new MessagesStore();
    const today = new TodayStore({ chat, store: memStore(), messages, userId: () => 'u1', ownAddresses: async () => new Set(), now: () => NOW });
    await today.open();
    await vi.waitFor(() => expect(chat).toHaveBeenCalled());
    await messages.open({ folder: 'INBOX' });
    release();
    await today.idle();
    expect(today.verdicts.get('a')?.reason).toBe('stale run');
    expect(messages.arrange).toBeNull();
    expect(today.progress).toBe(0);
  });

  test('the briefing is requested only when the item set changes, and not with no items', async () => {
    const rows = [msg('a')];
    const { today, chat } = await setup(rows);
    const briefs = () => chat.mock.calls.filter(([p]) => !p.includes('### ')).length;
    expect(briefs()).toBe(1);
    await today.run();
    expect(briefs()).toBe(1);
    today.done(['a']);
    await today.idle();
    expect(today.briefing).toBe('');
    expect(briefs()).toBe(1);
  });

  test('archiving a Today row removes it', async () => {
    const { today, messages } = await setup([msg('a'), msg('b')]);
    messages.archive(['a']);
    expect(messages.conversations.map((c) => c.key)).toEqual(['b']);
    expect(today.count).toBe(1);
  });
});

describe('TodayStore after review', () => {
  test('a list refresh during a run does not discard or repeat its AI requests', async () => {
    const rows = Array.from({ length: 30 }, (_, i) => msg(`k${i}`));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const chat = vi.fn(async (p: string) => {
      if (!p.includes('### ')) return 'BRIEF';
      await gate;
      return [...p.matchAll(/^### (.+)$/gm)].map((m) => `{"key":"${m[1]}","needs":"reply","reason":"r"}`).join('\n');
    });
    mocked.messages.mockResolvedValue({ messages: rows, total: 30 });
    mocked.thread.mockImplementation(async (id: string) => rows.filter((m) => m.thread_id === id));
    mocked.body.mockResolvedValue({ text: 'b', html: null });
    const messages = new MessagesStore();
    const today = new TodayStore({ chat, store: memStore(), messages, userId: () => 'u1', ownAddresses: async () => new Set(), now: () => NOW });
    await today.open();
    await new Promise((r) => setTimeout(r, 0));
    await messages.refresh();
    release();
    await today.idle();
    expect(chat.mock.calls.filter(([p]) => p.includes('### '))).toHaveLength(3);
    expect(messages.conversations).toHaveLength(30);
  });

  test('searching from Today shows every result, unfiltered', async () => {
    const { messages } = await setup([msg('a')]);
    const hits = [msg('x'), msg('y')];
    mocked.search.mockResolvedValue(hits);
    await messages.search('anything');
    expect(messages.conversations).toHaveLength(2);
  });

  test('a Reply item you have since answered leaves without an AI call', async () => {
    const a = msg('a');
    const mine = msg('a', ME, 0.5, { folder: 'Sent' });
    let answered = false;
    const chat = model();
    const { today, messages } = await setup([a], chat, memStore(), () => (answered ? [a, mine] : [a]));
    expect(messages.conversations).toHaveLength(1);
    answered = true;
    chat.mockClear();
    await today.run();
    expect(messages.conversations).toHaveLength(0);
    expect(chat.mock.calls.filter(([p]) => p.includes('### '))).toHaveLength(0);
  });

  test('a draft at the end of a thread is not a reply', async () => {
    const a = msg('a');
    const draft = msg('a', ME, 0.5, { folder: 'Drafts' });
    const { messages } = await setup([a], model(), memStore(), () => [a, draft]);
    expect(messages.conversations).toHaveLength(1);
  });

  test('conversations that failed are not re-sent by later refreshes, only by Retry', async () => {
    const chat = model();
    chat.mockImplementation(async (p: string) => (p.includes('### ') ? 'nonsense' : 'BRIEF'));
    const { today, messages } = await setup([msg('a')], chat);
    expect(today.failed).toBe(1);
    chat.mockClear();
    await messages.refresh();
    await today.idle();
    expect(chat).not.toHaveBeenCalled();
    expect(today.failed).toBe(1);
    await today.retry();
    expect(chat.mock.calls.filter(([p]) => p.includes('### '))).toHaveLength(1);
  });

  test('progress returns to 0 when your addresses cannot be read', async () => {
    mocked.messages.mockResolvedValue({ messages: [msg('a')], total: 1 });
    const messages = new MessagesStore();
    const today = new TodayStore({ chat: model(), store: memStore(), messages, userId: () => 'u1', ownAddresses: async () => { throw new Error('no accounts'); }, now: () => NOW });
    await today.open();
    await today.idle();
    expect(today.progress).toBe(0);
  });
});
