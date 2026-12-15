// The only code that knows MailFlow's endpoints. MailFlow's API is unversioned and upstream
// releases often, so every request and response shape this UI depends on is kept here.
//
// Same origin as MailFlow (webmail.arsfeld.one): the session cookie authenticates, and the
// X-Requested-With header satisfies MailFlow's CSRF guard (backend/src/middleware/csrfGuard.js).

import type { Account, Body, Folder, Me, Message, UnreadCounts } from './types';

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

function refused(status: number) {
  if (status === 401) {
    // Concurrent calls all fail at once when the session expires: redirect once.
    if (!redirecting) {
      redirecting = true;
      handlers.unauthorized();
    }
  } else if (status === 423) {
    handlers.locked();
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { ...CSRF };
  // keepalive: a write sent as the page goes away (flush on pagehide) still completes.
  const init: RequestInit = { method, credentials: 'include', headers, keepalive: method !== 'GET' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(BASE + path, init);
  if (!res.ok) {
    refused(res.status);
    const err = await res.json().catch(() => ({}));
    throw new ApiError(typeof err.error === 'string' ? err.error : 'Request failed', res.status, typeof err.code === 'string' ? err.code : undefined);
  }
  if (res.status === 204) return null as T;
  return res.json();
}

function qs(params: Record<string, string | number | boolean | undefined>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== false) s.set(k, String(v));
  return s.toString();
}

export interface ListParams {
  accountId?: string;
  folder?: string;
  offset?: number;
  limit?: number;
}

export const api = {
  me: async (): Promise<Me> => (await request<{ user: Me }>('GET', '/auth/me')).user,
  aiStatus: async (): Promise<{ enabled: boolean }> => {
    const s = await request<{ enabled?: boolean; features?: { summarize?: boolean } }>('GET', '/ai/status');
    return { enabled: !!s.enabled && !!s.features?.summarize };
  },
  accounts: () => request<Account[]>('GET', '/accounts'),
  folders: (accountId: string) => request<Folder[]>('GET', `/accounts/${encodeURIComponent(accountId)}/folders`),
  // No accountId is the unified inbox (MailFlow's resolveAccountScope).
  messages: (p: ListParams) =>
    request<{ messages: Message[]; total: number }>('GET', '/mail/messages?' + qs({
      accountId: p.accountId,
      folder: p.folder ?? 'INBOX',
      limit: p.limit ?? 50,
      offset: p.offset ?? 0,
    })),
  // The id goes in the query: Message-IDs can contain slashes.
  thread: async (threadId: string, opts: { folder?: string; unified?: boolean }) =>
    (await request<{ messages: Message[] }>('GET', '/mail/thread?' + qs({ id: threadId, folder: opts.folder, unified: opts.unified }))).messages,
  body: (id: string, remoteImages = false) =>
    request<Body>('GET', `/mail/messages/${encodeURIComponent(id)}/body${remoteImages ? '?remoteImages=1' : ''}`),
  unreadCounts: () => request<UnreadCounts>('GET', '/mail/unread-counts'),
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
const AI_MESSAGE_MAX = 32_000;

// POST /ai/chat streams OpenAI-style SSE: `data: {choices:[{delta:{content}}]}` lines, then
// `data: [DONE]`. A `data: {error}` line is a refusal.
export async function streamSummary(text: string, onDelta: (full: string) => void, signal?: AbortSignal): Promise<string> {
  const head = `${SUMMARIZE_PROMPT}\n\n`;
  const content = head + text.slice(0, AI_MESSAGE_MAX - head.length);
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
