// Pure builders for the composer: addresses, reply recipients, quotes, and the send/draft
// request bodies. No Svelte and no api.ts here, so every rule is testable on its own.
// Behaviour follows MailFlow's frontend/src/utils/composeFromMessage.js and imageProxy.js.

import type {
  Account,
  Address,
  Alias,
  Body,
  DraftRequest,
  MessageDetail,
  SavedRef,
  SendRequest,
} from './types';

export type Kind = 'new' | 'reply' | 'replyAll' | 'forward' | 'draft';

export interface Attach {
  key: string;
  filename: string;
  contentType: string;
  size: number;
  state: 'loading' | 'ready' | 'failed';
  base64?: string;
  source?: { messageId: string; part: string };
}

export interface Draft {
  kind: Kind;
  accountId: string;
  aliasId: string | null;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  html: string;
  quoteHtml: string | null;
  signatureOn: boolean;
  // A reopened draft: signature and quote are already inside html.
  merged: boolean;
  inReplyTo: string | null;
  references: string | null;
  attachments: Attach[];
}

export interface Identity {
  account: Account;
  aliases: Alias[];
}

export const MAX_FILES = 5;
export const MAX_BYTES = 15 * 1024 * 1024;

const ATTACH_LIMIT_MESSAGE = 'Attachments are limited to 5 files and 15 MB.';

// ---- addresses ----

const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ');

export function formatAddress(a: Address): string {
  const name = oneLine(a.name ?? '').trim();
  if (!name) return a.email;
  // Quote whenever the name holds anything RFC 5322 reads as syntax, so a comma cannot split it.
  if (/[",;:<>@()[\]\\.]/.test(name)) {
    return `"${name.replace(/[\\"]/g, '\\$&')}" <${a.email}>`;
  }
  return `${name} <${a.email}>`;
}

// Split on commas, semicolons and newlines, but not inside a quoted name or the angle brackets.
export function parseAddressInput(text: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  let angle = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      cur += c;
      if (c === '\\' && i + 1 < text.length) cur += text[++i];
      else if (c === '"') quoted = false;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === '<') angle = true;
    else if (c === '>') angle = false;
    else if (!angle && (c === ',' || c === ';' || c === '\n' || c === '\r')) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

export function emailOf(recipient: string): string {
  const m = recipient.match(/<([^<>]*)>\s*$/);
  return (m ? m[1] : recipient).trim().toLowerCase();
}

export function isValidAddress(recipient: string): boolean {
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(emailOf(recipient));
}

export function prefixSubject(prefix: 'Re' | 'Fwd', subject: string | null): string {
  const s = (subject ?? '').trim();
  const has = prefix === 'Re' ? /^re:/i : /^fwd?:/i;
  return has.test(s) ? s : `${prefix}: ${s}`;
}

// ---- reply logic ----

const key = (e: string | null | undefined) => (e ?? '').trim().toLowerCase();
const real = (list: Address[] | null | undefined): Address[] => (list ?? []).filter((a) => a && key(a.email));

export function ownedAddresses(id: Identity): Set<string> {
  return new Set([id.account.email_address, ...id.aliases.map((a) => a.email)].map(key).filter(Boolean));
}

export function replyRecipients(
  m: MessageDetail,
  owned: Set<string>,
  all: boolean,
): { to: string[]; cc: string[] } {
  const dedupe = (list: Address[], seen = new Set<string>()) =>
    list.filter((a) => {
      const k = key(a.email);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  const external = (list: Address[]) => list.filter((a) => !owned.has(key(a.email)));
  const to = dedupe(real(m.to_addresses));
  const cc = dedupe(real(m.cc_addresses));
  const externalTo = external(to);
  const externalCc = external(cc);
  const externalReplyTo = external(real(m.reply_to)).slice(0, 1);
  const from = real([{ name: m.from_name, email: m.from_email ?? '' }]);

  let targets: Address[];
  if (owned.has(key(m.from_email))) {
    // Your own message: answer whoever you wrote to.
    targets = externalTo.length ? externalTo
      : externalCc.length ? externalCc
      : externalReplyTo.length ? externalReplyTo
      : to.length ? to
      : cc;
  } else {
    targets = real(m.reply_to).slice(0, 1);
  }
  if (!targets.length) targets = from;

  const extras = all
    ? dedupe([...externalTo, ...externalCc], new Set(targets.map((a) => key(a.email))))
    : [];
  return { to: targets.map(formatAddress), cc: extras.map(formatAddress) };
}

export function pickAlias(m: MessageDetail, aliases: Alias[]): string | null {
  const byEmail = (emails: string[]) => {
    for (const e of emails) {
      const hit = aliases.find((a) => key(a.email) === key(e));
      if (hit) return hit.id;
    }
    return null;
  };
  return (
    byEmail(m.delivery_addresses ?? []) ??
    byEmail(real(m.to_addresses).map((a) => a.email)) ??
    byEmail(real(m.cc_addresses).map((a) => a.email)) ??
    null
  );
}

export function referencesOf(m: MessageDetail): string | null {
  const refs = (m.thread_references ?? '').split(/\s+/).filter(Boolean);
  const ids = refs.length ? refs : (m.in_reply_to ?? '').split(/\s+/).filter(Boolean);
  const all = [...ids, ...(m.message_id ? [m.message_id] : [])];
  const uniq = all.filter((v, i) => all.indexOf(v) === i);
  return uniq.length ? uniq.join(' ') : null;
}

// ---- quote and signature ----

const escapeHtml = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const bodyHtml = (body: Body) =>
  body.html ?? (body.text ? escapeHtml(body.text).replace(/\r?\n/g, '<br>') : '');

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
};

const addrList = (list: Address[] | null) => real(list).map(formatAddress).join(', ');

export function buildQuote(kind: 'reply' | 'replyAll' | 'forward', m: MessageDetail, body: Body): string {
  const date = formatDate(m.date);
  const from = formatAddress({ name: m.from_name, email: m.from_email ?? '' });
  const content = bodyHtml(body);
  if (kind === 'forward') {
    const to = addrList(m.to_addresses);
    const cc = addrList(m.cc_addresses);
    const head =
      `---------- Forwarded message ----------<br>From: ${escapeHtml(from)}<br>Date: ${escapeHtml(date)}` +
      `<br>Subject: ${escapeHtml(oneLine(m.subject ?? ''))}` +
      (to ? `<br>To: ${escapeHtml(to)}` : '') +
      (cc ? `<br>Cc: ${escapeHtml(cc)}` : '');
    return `${head}<br><br>${content}`;
  }
  return `On ${escapeHtml(date)}, ${escapeHtml(from)} wrote:<blockquote type="cite">${content}</blockquote>`;
}

export function signatureFor(id: Identity, aliasId: string | null): string | null {
  if (!id.account.signature_enabled) return null;
  const alias = aliasId ? id.aliases.find((a) => a.id === aliasId) : undefined;
  return alias?.signature || id.account.signature || null;
}

// ---- builders ----

const carried = (m: MessageDetail, body: Body): Attach[] =>
  body.attachments.map((a) => ({
    key: `${m.id}:${a.part}`,
    filename: a.filename || 'attachment',
    contentType: a.type || 'application/octet-stream',
    size: a.size || 0,
    state: 'loading' as const,
    source: { messageId: m.id, part: a.part },
  }));

export function newDraft(accountId: string): Draft {
  return {
    kind: 'new',
    accountId,
    aliasId: null,
    to: [],
    cc: [],
    bcc: [],
    subject: '',
    html: '',
    quoteHtml: null,
    signatureOn: true,
    merged: false,
    inReplyTo: null,
    references: null,
    attachments: [],
  };
}

export function fromMessage(
  kind: 'reply' | 'replyAll' | 'forward',
  m: MessageDetail,
  body: Body,
  id: Identity,
): Draft {
  const base = newDraft(m.account_id);
  base.kind = kind;
  base.quoteHtml = buildQuote(kind, m, body);
  base.signatureOn = id.account.signature_enabled;
  if (kind === 'forward') {
    base.subject = prefixSubject('Fwd', m.subject);
    base.attachments = carried(m, body);
    return base;
  }
  const r = replyRecipients(m, ownedAddresses(id), kind === 'replyAll');
  base.to = r.to;
  base.cc = r.cc;
  base.subject = prefixSubject('Re', m.subject);
  base.aliasId = pickAlias(m, id.aliases);
  base.inReplyTo = m.message_id;
  base.references = referencesOf(m);
  return base;
}

export function fromSavedDraft(m: MessageDetail, body: Body, bcc: Address[]): Draft {
  const d = newDraft(m.account_id);
  d.kind = 'draft';
  d.to = real(m.to_addresses).map(formatAddress);
  d.cc = real(m.cc_addresses).map(formatAddress);
  d.bcc = real(bcc).map(formatAddress);
  d.subject = m.subject ?? '';
  d.html = bodyHtml(body);
  d.signatureOn = false;
  d.merged = true;
  d.inReplyTo = m.in_reply_to;
  d.references = m.thread_references;
  d.attachments = carried(m, body);
  return d;
}

// ---- images ----

// Backend services/imageProxy.js: proxied remote images are turned back to the email's own
// reference before the HTML leaves for the server.
const PROXIED =
  /(?:https?:\/\/[^\s"'<>()/]+)?\/api\/mail\/messages\/[0-9a-f-]{36}\/image\?u=([A-Za-z0-9%._~-]*)(?:&(?:amp;)?w=\d+)?/gi;

export function unproxyImages(html: string): string {
  if (!html) return html;
  return html.replace(PROXIED, (match, encoded: string) => {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return match;
    }
  });
}

// ---- checks ----

export function isEmpty(d: Draft): boolean {
  const text = d.html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .trim();
  return !d.to.length && !d.cc.length && !d.bcc.length && !d.subject.trim() && !text && !d.attachments.length;
}

export function sendBlocker(d: Draft): string | null {
  if (!d.to.length && !d.cc.length && !d.bcc.length) return 'Add a recipient.';
  for (const r of [...d.to, ...d.cc, ...d.bcc]) {
    if (!isValidAddress(r)) return `Fix the address "${r}".`;
  }
  return null;
}

export function attachBlocker(current: Attach[], adding: { size: number }[]): string | null {
  const count = current.length + adding.length;
  const bytes = [...current, ...adding].reduce((n, a) => n + a.size, 0);
  return count > MAX_FILES || bytes > MAX_BYTES ? ATTACH_LIMIT_MESSAGE : null;
}

// ---- requests ----

type Common = Pick<
  SendRequest,
  'accountId' | 'aliasId' | 'to' | 'cc' | 'bcc' | 'subject' | 'body' | 'bodyIsHtml' | 'quotedBodyHtml' | 'editedSignature' | 'inReplyTo' | 'references'
>;

function common(d: Draft): Common {
  const r: Common = {
    accountId: d.accountId,
    to: d.to,
    subject: d.subject,
    body: unproxyImages(d.html),
    bodyIsHtml: true,
  };
  if (d.aliasId) r.aliasId = d.aliasId;
  if (d.cc.length) r.cc = d.cc;
  if (d.bcc.length) r.bcc = d.bcc;
  if (d.inReplyTo) r.inReplyTo = d.inReplyTo;
  if (d.references) r.references = d.references;
  if (d.merged) {
    r.editedSignature = null;
  } else {
    if (d.quoteHtml) r.quotedBodyHtml = unproxyImages(d.quoteHtml);
    if (!d.signatureOn) r.editedSignature = null;
  }
  return r;
}

const ready = (d: Draft) => d.attachments.filter((a) => a.state === 'ready' && a.base64 !== undefined);

export function toSendRequest(d: Draft, saved: SavedRef | null): SendRequest {
  const req: SendRequest = { ...common(d), undoSeconds: 10 };
  const files = ready(d);
  if (files.length) {
    req.attachments = files.map((a) => ({ filename: a.filename, content: a.base64!, contentType: a.contentType }));
  }
  if (saved) req.draft = saved;
  return req;
}

export function toDraftRequest(d: Draft, saved: SavedRef | null): DraftRequest {
  const req: DraftRequest = common(d);
  const files = ready(d);
  if (files.length) {
    req.attachments = files.map((a) => ({ filename: a.filename, contentBase64: a.base64!, contentType: a.contentType }));
  }
  if (saved) {
    req.existingUid = saved.uid;
    req.existingFolder = saved.folder;
    req.existingAccountId = saved.accountId;
  }
  return req;
}
