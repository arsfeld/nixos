// The only code that knows MailFlow's endpoints. MailFlow's API is unversioned and upstream
// releases often, so every request and response shape this UI depends on is kept here.
//
// Same origin as MailFlow (webmail.arsfeld.one): the session cookie authenticates, and the
// X-Requested-With header satisfies MailFlow's CSRF guard (backend/src/middleware/csrfGuard.js).

import type {
  Category,
  CategoryCounts,
  Account, Address, Alias, Body, Contact, DraftRequest, Folder, HeldSend, Me, Message, MessageDetail,
  SavedRef, SendRequest, SendStatus, UnreadCounts,
} from './types';

const BASE = '/api';
const CSRF = { 'X-Requested-With': 'MailFlow' };

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type AuthHandlers = { unauthorized: () => void; locked: () => void };

let redirecting = false;
const defaultHandlers: AuthHandlers = {
  // MailFlow owns sign-in (password or Authelia). Its /login ignores `next` and lands on
  // MailFlow's own inbox, so after signing in the user comes back to /next/ by hand; the
  // parameter is kept for the day it is honoured.
  unauthorized: () => {
    location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search);
  },
  locked: () => {},
};
let handlers = defaultHandlers;

export function setAuthHandlers(h: Partial<AuthHandlers>) {
  handlers = { ...defaultHandlers, ...h };
  redirecting = false;
}

// While `active` says so (a composer is open, or a held send is being watched), a 401 from any
// call, the reading path included, does not navigate away: `held` is called instead, so the
// composer can show its sign-in banner. A later 401 with nothing open redirects as usual.
type NavigationGuard = { active: () => boolean; held: () => void };
let guard: NavigationGuard | null = null;

export function setNavigationGuard(g: NavigationGuard | null) {
  guard = g;
}

function refused(status: number) {
  if (status === 401 && guard?.active()) {
    guard.held();
  } else if (status === 401) {
    // Concurrent calls all fail at once when the session expires: redirect once.
    if (!redirecting) {
      redirecting = true;
      handlers.unauthorized();
    }
  } else if (status === 423) {
    handlers.locked();
  }
}

export interface RequestOpts {
  // false: a 401 or 423 throws ApiError without calling the auth handlers. The composer uses
  // this so an expired session never navigates away from an unsent message.
  authRedirect?: boolean;
  headers?: Record<string, string>;
  // Browsers cap keepalive bodies at 64 KiB, so calls carrying attachments turn it off.
  keepalive?: boolean;
}

async function fail(res: Response, authRedirect: boolean): Promise<never> {
  if (authRedirect) refused(res.status);
  const err = await res.json().catch(() => ({}));
  throw new ApiError(typeof err.error === 'string' ? err.error : 'Request failed', res.status, typeof err.code === 'string' ? err.code : undefined);
}

async function requestRaw<T>(method: string, path: string, body?: unknown, opts: RequestOpts = {}): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = { ...CSRF, ...opts.headers };
  // keepalive: a write sent as the page goes away (flush on pagehide) still completes.
  const init: RequestInit = { method, credentials: 'include', headers, keepalive: opts.keepalive ?? method !== 'GET' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(BASE + path, init);
  if (!res.ok) return fail(res, opts.authRedirect !== false);
  if (res.status === 204) return { status: 204, data: null as T };
  return { status: res.status, data: await res.json() };
}

async function request<T>(method: string, path: string, body?: unknown, opts: RequestOpts = {}): Promise<T> {
  return (await requestRaw<T>(method, path, body, opts)).data;
}

function qs(params: Record<string, string | number | boolean | undefined>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== false) s.set(k, String(v));
  return s.toString();
}

export const NO_REDIRECT: RequestOpts = { authRedirect: false };

export interface ListParams {
  accountId?: string;
  folder?: string;
  offset?: number;
  limit?: number;
  // Inbox only; MailFlow's `primary` also matches mail with no category.
  category?: Category;
  unreadOnly?: boolean;
}

export const api = {
  me: async (): Promise<Me> => (await request<{ user: Me }>('GET', '/auth/me')).user,
  aiStatus: async (): Promise<{ enabled: boolean }> => {
    const s = await request<{ enabled?: boolean; features?: { summarize?: boolean } }>('GET', '/ai/status');
    return { enabled: !!s.enabled && !!s.features?.summarize };
  },
  accounts: (opts: RequestOpts = {}) => request<Account[]>('GET', '/accounts', undefined, opts),
  folders: (accountId: string) => request<Folder[]>('GET', `/accounts/${encodeURIComponent(accountId)}/folders`),
  // No accountId is the unified inbox (MailFlow's resolveAccountScope).
  messages: (p: ListParams) =>
    request<{ messages: Message[]; total: number }>('GET', '/mail/messages?' + qs({
      accountId: p.accountId,
      folder: p.folder ?? 'INBOX',
      limit: p.limit ?? 50,
      offset: p.offset ?? 0,
      category: p.category,
      unreadOnly: p.unreadOnly,
    })),
  // The id goes in the query: Message-IDs can contain slashes.
  thread: async (threadId: string, opts: { folder?: string; unified?: boolean }) =>
    (await request<{ messages: Message[] }>('GET', '/mail/thread?' + qs({ id: threadId, folder: opts.folder, unified: opts.unified }))).messages,
  // The composer passes NO_REDIRECT: an expired session must not navigate away from a reply.
  body: (id: string, remoteImages = false, opts: RequestOpts = {}) =>
    request<Body>('GET', `/mail/messages/${encodeURIComponent(id)}/body${remoteImages ? '?remoteImages=1' : ''}`, undefined, opts),
  unreadCounts: () => request<UnreadCounts>('GET', '/mail/unread-counts'),
  // Unread (`counts`) and all (`totals`) Inbox mail per category, unset counted as primary.
  categoryCounts: async (accountId?: string): Promise<CategoryCounts> => {
    const r = await request<Partial<CategoryCounts>>('GET', '/mail/category-counts?' + qs({ accountId }));
    return { counts: r.counts ?? {}, totals: r.totals ?? {} };
  },
  setCategory: async (id: string, category: Category): Promise<void> => {
    await request('PATCH', `/mail/messages/${encodeURIComponent(id)}/category`, { category });
  },
  // Saves (or updates) an all-account MailFlow rule for the message's sender or its domain and
  // re-sorts that sender's existing Inbox mail. `value` is the address or `@domain`; `updated`
  // how many messages moved.
  senderCategory: async (messageId: string, scope: 'sender' | 'domain', category: Category) => {
    const r = await request<{ value: string; updated: number }>('POST', '/rules/sender-category', { messageId, scope, category });
    return { value: r.value, updated: r.updated };
  },
  search: async (q: string, accountId?: string) =>
    (await request<{ messages: Message[] }>('GET', '/search?' + qs({ q, accountId }))).messages,

  bulkRead: async (ids: string[], read: boolean) =>
    pick(await request<{ updated?: string[] }>('POST', '/mail/messages/bulk-read', { ids, read }), 'updated'),
  bulkStar: async (ids: string[], starred: boolean) =>
    pick(await request<{ updated?: string[] }>('POST', '/mail/messages/bulk-star', { ids, starred }), 'updated'),
  bulkArchive: async (ids: string[]) => {
    const r = await request<{ archived?: string[]; noArchiveFolder?: string[] }>('POST', '/mail/messages/bulk-archive', { ids });
    return { archived: r.archived ?? [], noArchiveFolder: r.noArchiveFolder ?? [] };
  },
  bulkDelete: async (ids: string[]) =>
    pick(await request<{ deleted?: string[] }>('POST', '/mail/messages/bulk-delete', { ids }), 'deleted'),
  bulkMove: async (ids: string[], folder: string) =>
    pick(await request<{ moved?: string[] }>('POST', '/mail/messages/bulk-move', { ids, folder }), 'moved'),
  snooze: (id: string, until: Date) =>
    request<{ until: string }>('POST', `/mail/messages/${encodeURIComponent(id)}/snooze`, { until: until.toISOString() }),

  // Composer calls: authRedirect false, so a lapsed session surfaces as an error on the
  // composer instead of navigating away from an unsent message.
  message: (id: string) => request<MessageDetail>('GET', `/mail/messages/${encodeURIComponent(id)}`, undefined, NO_REDIRECT),
  messageBcc: async (id: string): Promise<Address[]> =>
    (await request<{ bcc?: Address[] }>('GET', `/mail/messages/${encodeURIComponent(id)}/bcc`, undefined, NO_REDIRECT)).bcc ?? [],
  aliases: (accountId: string) =>
    request<Alias[]>('GET', `/accounts/${encodeURIComponent(accountId)}/aliases`, undefined, NO_REDIRECT),
  contacts: async (q: string): Promise<Contact[]> =>
    (await request<{ contacts?: Contact[] }>('GET', '/search/contacts?' + qs({ q }), undefined, NO_REDIRECT)).contacts ?? [],
  send: async (req: SendRequest, idempotencyKey: string): Promise<HeldSend | { sent: true }> => {
    const { data } = await requestRaw<Partial<HeldSend> & { pending?: boolean }>('POST', '/mail/send', req, {
      authRedirect: false,
      headers: { 'X-Idempotency-Key': idempotencyKey },
      keepalive: false,
    });
    // 202 is a send held for undo. A replay of a still-held send (same idempotency key) is
    // answered 200 with the same pending body, so go by the body, not the status.
    if (data?.pending || data?.pendingId) {
      return { pendingId: data.pendingId!, sendAt: data.sendAt!, remainingMs: data.remainingMs! };
    }
    return { sent: true };
  },
  sendStatus: (id: string) => request<SendStatus>('GET', `/mail/send/${encodeURIComponent(id)}`, undefined, NO_REDIRECT),
  cancelSend: (id: string) =>
    request<{ cancelled: boolean } & Partial<SendStatus>>('POST', `/mail/send/${encodeURIComponent(id)}/cancel`, undefined, NO_REDIRECT),
  saveDraft: async (req: DraftRequest): Promise<SavedRef> => {
    const r = await request<{ uid: number; folder: string }>('POST', '/mail/draft', req, { authRedirect: false, keepalive: false });
    return { uid: r.uid, folder: r.folder, accountId: req.accountId };
  },
  deleteDraft: async (ref: SavedRef): Promise<void> => {
    await request('DELETE', `/mail/draft/${ref.uid}?` + qs({ accountId: ref.accountId, folder: ref.folder }), undefined, NO_REDIRECT);
  },
  replyDraft: async (messageId: string): Promise<{ draft: MessageDetail; body: Body } | null> => {
    const r = await request<{ draft: MessageDetail | null; body?: Body }>(
      'GET', `/mail/messages/${encodeURIComponent(messageId)}/reply-draft?open=true`, undefined, NO_REDIRECT);
    return r.draft && r.body ? { draft: r.draft, body: r.body } : null;
  },
  // Base64 of an attachment, for re-attaching a draft's files when it is saved again.
  attachmentBase64: async (messageId: string, part: string): Promise<string> => {
    const res = await fetch(attachmentUrl(messageId, part), { credentials: 'include', headers: { ...CSRF } });
    if (!res.ok) return fail(res, false);
    const bytes = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  },
};

function pick<K extends string>(r: Partial<Record<K, string[]>>, key: K): Record<K, string[]> {
  return { [key]: r[key] ?? [] } as Record<K, string[]>;
}

export function attachmentUrl(id: string, part: string) {
  return `${BASE}/mail/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(part)}`;
}

// MailFlow's built-in summary prompt (frontend/src/aiActions.js), verbatim.
export const SUMMARIZE_PROMPT =
  'Summarize this email concisely in 2-4 sentences. Focus on the key points and any action items.';
// backend/src/routes/ai.js rejects a message longer than this.
export const AI_MESSAGE_MAX = 32_000;

// POST /ai/chat streams OpenAI-style SSE: `data: {choices:[{delta:{content}}]}` lines, then
// `data: [DONE]`. A `data: {error}` line is a refusal.
export function streamSummary(text: string, onDelta: (full: string) => void, signal?: AbortSignal): Promise<string> {
  return aiChat(`${SUMMARIZE_PROMPT}\n\n${text}`, onDelta, signal);
}

// One user message, sent as given (cut to AI_MESSAGE_MAX), under the summarize switch: every
// caller sends received mail. Resolves to the whole reply; onDelta sees it grow.
export async function aiChat(text: string, onDelta: (full: string) => void = () => {}, signal?: AbortSignal): Promise<string> {
  const content = text.slice(0, AI_MESSAGE_MAX);
  const res = await fetch(`${BASE}/ai/chat`, {
    method: 'POST',
    credentials: 'include',
    headers: { ...CSRF, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content }], purpose: 'summarize' }),
    signal,
  });
  if (!res.ok || !res.body) {
    refused(res.status);
    const err = await res.json().catch(() => ({}));
    throw new ApiError(typeof err.error === 'string' ? err.error : 'AI request failed', res.status, err.code);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  let done = false;
  const consume = (line: string) => {
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data) return;
    if (data === '[DONE]') {
      done = true;
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }
    if (parsed?.error) throw new ApiError(typeof parsed.error === 'string' ? parsed.error : parsed.error.message ?? 'AI request failed', 200);
    const delta = parsed?.choices?.[0]?.delta?.content;
    if (typeof delta === 'string' && delta) {
      full += delta;
      onDelta(full);
    }
  };
  try {
    while (!done) {
      const { done: end, value } = await reader.read();
      if (end) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        consume(line);
        if (done) break;
      }
    }
    if (!done && buffer) consume(buffer);
    return full;
  } finally {
    await reader.cancel().catch(() => {});
  }
}
