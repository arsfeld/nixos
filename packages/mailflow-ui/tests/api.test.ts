import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import held from './fixtures/send-held.json';
import saved from './fixtures/draft-saved.json';
import replyNone from './fixtures/reply-draft-none.json';
import replyOpen from './fixtures/reply-draft-open.json';
import contacts from './fixtures/contacts.json';
import { AI_MESSAGE_MAX, aiChat, api, ApiError, NO_REDIRECT, SUMMARIZE_PROMPT, setAuthHandlers, setNavigationGuard, streamSummary } from '../src/lib/api';
import categoryCountsFixture from './fixtures/category-counts.json';
import senderCategoryFixture from './fixtures/sender-category.json';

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

  test('a 401 while the navigation guard is active calls held, not unauthorized', async () => {
    const unauthorized = vi.fn();
    const held = vi.fn();
    let active = true;
    setAuthHandlers({ unauthorized, locked: () => {} });
    setNavigationGuard({ active: () => active, held });
    try {
      stubFetch(() => respond(401, { error: 'Not authenticated' }));
      await api.unreadCounts().catch(() => {});
      expect(held).toHaveBeenCalledTimes(1);
      expect(unauthorized).not.toHaveBeenCalled();
      active = false;
      await api.unreadCounts().catch(() => {});
      expect(unauthorized).toHaveBeenCalledTimes(1);
    } finally {
      setNavigationGuard(null);
    }
  });

  test('body and accounts take NO_REDIRECT', async () => {
    const unauthorized = vi.fn();
    setAuthHandlers({ unauthorized, locked: () => {} });
    stubFetch(() => respond(401, { error: 'Not authenticated' }));
    expect((await api.body('m', false, NO_REDIRECT).catch((e) => e)).status).toBe(401);
    expect((await api.accounts(NO_REDIRECT).catch((e) => e)).status).toBe(401);
    expect(unauthorized).not.toHaveBeenCalled();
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

describe('aiChat', () => {
  test('sends the content as one user message with purpose summarize', async () => {
    stubFetch(() => sseResponse(['data: {"choices":[{"delta":{"content":"a"}}]}\n', 'data: {"choices":[{"delta":{"content":"b"}}]}\n', 'data: [DONE]\n']));
    expect(await aiChat('hello')).toBe('ab');
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ messages: [{ role: 'user', content: 'hello' }], purpose: 'summarize' });
  });

  test('cuts content to AI_MESSAGE_MAX', async () => {
    stubFetch(() => sseResponse(['data: [DONE]\n']));
    await aiChat('z'.repeat(AI_MESSAGE_MAX + 10));
    expect((JSON.parse(calls[0].init.body as string).messages[0].content as string).length).toBe(AI_MESSAGE_MAX);
  });
});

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

describe('compose endpoints', () => {
  const sendReq = { accountId: 'a1', to: ['noah@example.com'], subject: 'Hi', body: '<p>x</p>', bodyIsHtml: true };
  const draftReq = { accountId: 'a1', to: ['noah@example.com'], subject: 'Hi', body: '<p>x</p>', bodyIsHtml: true };

  test('send posts the body with the idempotency key and maps 202 to a held send', async () => {
    stubFetch(() => respond(202, held));
    const r = await api.send({ ...sendReq, undoSeconds: 10 }, 'k1');
    const { init, url } = calls[0];
    expect(url).toBe('/api/mail/send');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['X-Idempotency-Key']).toBe('k1');
    expect(JSON.parse(init.body as string)).toEqual({ ...sendReq, undoSeconds: 10 });
    expect(init.keepalive).toBe(false);
    expect(r).toEqual({ pendingId: held.pendingId, sendAt: held.sendAt, remainingMs: 9800 });
  });

  test('send maps 200 to sent', async () => {
    stubFetch(() => respond(200, { ok: true }));
    expect(await api.send(sendReq, 'k2')).toEqual({ sent: true });
  });

  test('send maps a 200 replay of a held send to the held send', async () => {
    stubFetch(() => respond(200, held));
    expect(await api.send(sendReq, 'k1')).toEqual({ pendingId: held.pendingId, sendAt: held.sendAt, remainingMs: 9800 });
  });

  test('saveDraft returns a SavedRef carrying the account', async () => {
    stubFetch(() => respond(200, saved));
    expect(await api.saveDraft(draftReq)).toEqual({ uid: 77, folder: 'Drafts', accountId: draftReq.accountId });
    expect(calls[0].init.keepalive).toBe(false);
  });

  test('deleteDraft puts account and folder in the query', async () => {
    stubFetch(() => respond(200, { ok: true }));
    await api.deleteDraft({ uid: 77, folder: 'Drafts', accountId: 'a1' });
    expect(query(calls[0].url)).toEqual({ path: '/api/mail/draft/77', params: { accountId: 'a1', folder: 'Drafts' } });
    expect(calls[0].init.method).toBe('DELETE');
  });

  test('replyDraft maps {draft:null} to null', async () => {
    stubFetch(() => respond(200, replyNone));
    expect(await api.replyDraft('m1')).toBeNull();
  });

  test('replyDraft opens an existing reply draft', async () => {
    stubFetch(() => respond(200, replyOpen));
    const r = await api.replyDraft('m1');
    expect(query(calls[0].url)).toEqual({ path: '/api/mail/messages/m1/reply-draft', params: { open: 'true' } });
    expect(r?.draft.uid).toBe(78);
    expect(r?.body.attachments).toHaveLength(1);
  });

  test('contacts and messageBcc unwrap their lists', async () => {
    stubFetch((url) => (url.includes('/bcc') ? respond(200, { bcc: [{ name: null, email: 'b@x' }] }) : respond(200, contacts)));
    expect(await api.contacts('no')).toHaveLength(2);
    expect(query(calls[0].url)).toEqual({ path: '/api/search/contacts', params: { q: 'no' } });
    expect(await api.messageBcc('m1')).toEqual([{ name: null, email: 'b@x' }]);
  });

  test('message, aliases, sendStatus and cancelSend hit their endpoints', async () => {
    stubFetch(() => respond(200, {}));
    await api.message('m1');
    await api.aliases('a1');
    await api.sendStatus('p1');
    await api.cancelSend('p1');
    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual([
      'GET /api/mail/messages/m1',
      'GET /api/accounts/a1/aliases',
      'GET /api/mail/send/p1',
      'POST /api/mail/send/p1/cancel',
    ]);
  });

  test('composer calls do not redirect on 401 or 423', async () => {
    const unauthorized = vi.fn();
    const locked = vi.fn();
    setAuthHandlers({ unauthorized, locked });
    stubFetch(() => respond(401, { error: 'Not authenticated' }));
    const err = await api.saveDraft(draftReq).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(unauthorized).not.toHaveBeenCalled();
    stubFetch(() => respond(423, { error: 'Locked' }));
    await api.contacts('no').catch(() => {});
    expect(locked).not.toHaveBeenCalled();
    stubFetch(() => respond(401, { error: 'Not authenticated' }));
    await api.accounts().catch(() => {});
    expect(unauthorized).toHaveBeenCalledTimes(1);
  });

  test('attachmentBase64 returns the base64 of the response bytes', async () => {
    stubFetch(() => new Response('hi', { status: 200, headers: { 'Content-Type': 'application/pdf' } }));
    expect(await api.attachmentBase64('m1', '2')).toBe('aGk=');
    expect(calls[0].url).toBe('/api/mail/messages/m1/attachments/2');
    expect((calls[0].init.headers as Record<string, string>)['X-Requested-With']).toBe('MailFlow');
  });

  test('attachmentBase64 throws ApiError without redirecting on 401', async () => {
    const unauthorized = vi.fn();
    setAuthHandlers({ unauthorized, locked: () => {} });
    stubFetch(() => respond(401, { error: 'no' }));
    const err = await api.attachmentBase64('m1', '2').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(unauthorized).not.toHaveBeenCalled();
  });
});

describe('categories', () => {
  test('list sends category and unreadOnly', async () => {
    stubFetch(() => respond(200, { messages: [], total: 0 }));
    await api.messages({ category: 'newsletter', unreadOnly: true });
    await api.messages({ unreadOnly: false });
    expect(query(calls[0].url)).toEqual({
      path: '/api/mail/messages',
      params: { folder: 'INBOX', limit: '50', offset: '0', category: 'newsletter', unreadOnly: 'true' },
    });
    expect(query(calls[1].url).params).not.toHaveProperty('unreadOnly');
  });

  test('category counts, scoped and parsed', async () => {
    stubFetch(() => respond(200, categoryCountsFixture));
    expect(await api.categoryCounts('acc-1')).toEqual(categoryCountsFixture);
    expect(query(calls[0].url)).toEqual({ path: '/api/mail/category-counts', params: { accountId: 'acc-1' } });
    await api.categoryCounts();
    expect(query(calls[1].url)).toEqual({ path: '/api/mail/category-counts', params: {} });
    stubFetch(() => respond(200, { counts: {} }));
    expect(await api.categoryCounts()).toEqual({ counts: {}, totals: {} });
  });

  test('setCategory patches one message', async () => {
    stubFetch(() => respond(200, { ok: true, category: 'automated' }));
    await api.setCategory('aaaaaaaa-0000-4000-8000-000000000001', 'automated');
    expect(calls[0].url).toBe('/api/mail/messages/aaaaaaaa-0000-4000-8000-000000000001/category');
    expect(calls[0].init.method).toBe('PATCH');
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ category: 'automated' });
  });

  test('senderCategory posts and returns value and updated', async () => {
    stubFetch(() => respond(200, senderCategoryFixture));
    const r = await api.senderCategory('aaaaaaaa-0000-4000-8000-000000000001', 'domain', 'newsletter');
    expect(calls[0].url).toBe('/api/rules/sender-category');
    expect(calls[0].init.method).toBe('POST');
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ messageId: 'aaaaaaaa-0000-4000-8000-000000000001', scope: 'domain', category: 'newsletter' });
    expect(r).toEqual({ value: '@news.example', updated: 312 });
  });
});
