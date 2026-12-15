import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, ApiError, SUMMARIZE_PROMPT, setAuthHandlers, streamSummary } from '../src/lib/api';

type Call = { url: string; init: RequestInit };
let calls: Call[];

function respond(status: number, body: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  }));
}

function query(url: string) {
  const u = new URL(url, 'https://webmail.test');
  return { path: u.pathname, params: Object.fromEntries(u.searchParams) };
}

beforeEach(() => {
  calls = [];
  setAuthHandlers({ unauthorized: () => {}, locked: () => {} });
});
afterEach(() => vi.unstubAllGlobals());

describe('request basics', () => {
  test('sends the CSRF header and cookies', async () => {
    stubFetch(() => respond(200, []));
    await api.accounts();
    await api.bulkStar(['a'], true).catch(() => {});
    for (const { init } of calls) {
      expect(init.credentials).toBe('include');
      expect((init.headers as Record<string, string>)['X-Requested-With']).toBe('MailFlow');
    }
  });

  test('unified list omits accountId', async () => {
    stubFetch(() => respond(200, { messages: [], total: 0 }));
    await api.messages({});
    expect(query(calls[0].url)).toEqual({
      path: '/api/mail/messages',
      params: { folder: 'INBOX', limit: '50', offset: '0' },
    });
  });

  test('thread id rides in the query', async () => {
    stubFetch(() => respond(200, { messages: [] }));
    await api.thread('<a/b@x>', { unified: true });
    expect(calls[0].url).toBe('/api/mail/thread?id=%3Ca%2Fb%40x%3E&unified=true');
  });

  test('error text and code from MailFlow', async () => {
    stubFetch(() => respond(409, { error: 'Nope', code: 'x' }));
    const err = await api.accounts().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe('Nope');
    expect(err.status).toBe(409);
    expect(err.code).toBe('x');
  });
});

describe('auth handling', () => {
  test('401 calls unauthorized once', async () => {
    const unauthorized = vi.fn();
    setAuthHandlers({ unauthorized, locked: () => {} });
    stubFetch(() => respond(401, { error: 'Not authenticated' }));
    const results = await Promise.allSettled([api.accounts(), api.unreadCounts()]);
    expect(unauthorized).toHaveBeenCalledTimes(1);
    for (const r of results) {
      expect(r.status).toBe('rejected');
      expect((r as PromiseRejectedResult).reason.status).toBe(401);
    }
  });

  test('423 calls locked', async () => {
    const locked = vi.fn();
    setAuthHandlers({ unauthorized: () => {}, locked });
    stubFetch(() => respond(423, { error: 'Locked' }));
    await api.accounts().catch(() => {});
    expect(locked).toHaveBeenCalledTimes(1);
  });
});

describe('shapes', () => {
  test('me unwraps the user', async () => {
    stubFetch(() => respond(200, { user: { id: 'u1', username: 'a' } }));
    expect((await api.me()).username).toBe('a');
  });

  test('aiStatus reads the summarize switch', async () => {
    stubFetch(() => respond(200, { enabled: true, features: { compose: true, summarize: false } }));
    expect(await api.aiStatus()).toEqual({ enabled: false });
  });

  test('thread and search return message arrays', async () => {
    stubFetch(() => respond(200, { messages: [{ id: '1' }] }));
    expect(await api.thread('t', {})).toHaveLength(1);
    expect(await api.search('cabin')).toHaveLength(1);
    expect(query(calls[1].url)).toEqual({ path: '/api/search', params: { q: 'cabin' } });
  });

  test('body asks for remote images only when told', async () => {
    stubFetch(() => respond(200, { html: '', attachments: [] }));
    await api.body('m1');
    await api.body('m1', true);
    expect(calls.map((c) => c.url)).toEqual(['/api/mail/messages/m1/body', '/api/mail/messages/m1/body?remoteImages=1']);
  });

  test('bulk actions post ids', async () => {
    stubFetch(() => respond(200, { ok: true, archived: ['a'], noArchiveFolder: [] }));
    expect(await api.bulkArchive(['a'])).toEqual({ archived: ['a'], noArchiveFolder: [] });
    expect(calls[0].url).toBe('/api/mail/messages/bulk-archive');
    expect(calls[0].init.method).toBe('POST');
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ ids: ['a'] });
  });
});

function sseResponse(chunks: string[]) {
  const enc = new TextEncoder();
  return new Response(new ReadableStream({
    start(c) {
      for (const chunk of chunks) c.enqueue(enc.encode(chunk));
      c.close();
    },
  }), { status: 200 });
}

describe('streamSummary', () => {
  test('parses SSE split mid-line', async () => {
    stubFetch(() => sseResponse([
      'data: {"choices":[{"delta":{"content":"Hel"}}]}\nda',
      'ta: {"choices":[{"delta":{"content":"lo"}}]}\n',
      'data: [DONE]\n',
    ]));
    const seen: string[] = [];
    const full = await streamSummary('the email', (t) => seen.push(t));
    expect(full).toBe('Hello');
    expect(seen).toEqual(['Hel', 'Hello']);
    const body = JSON.parse(calls[0].init.body as string);
    expect(calls[0].url).toBe('/api/ai/chat');
    expect(body).toEqual({ messages: [{ role: 'user', content: `${SUMMARIZE_PROMPT}\n\nthe email` }], purpose: 'summarize' });
  });

  test('an error frame rejects', async () => {
    stubFetch(() => sseResponse(['data: {"error":"off"}\n']));
    await expect(streamSummary('x', () => {})).rejects.toThrow('off');
  });

  test('summary input is capped', async () => {
    stubFetch(() => sseResponse(['data: [DONE]\n']));
    await streamSummary('y'.repeat(40_000), () => {});
    const content = JSON.parse(calls[0].init.body as string).messages[0].content as string;
    expect(content.length).toBeLessThanOrEqual(32_000);
  });
});
