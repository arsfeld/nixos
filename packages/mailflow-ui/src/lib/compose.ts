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
  // The From identity's signature as the composer shows it; null when it has none (or has it
  // switched off in MailFlow). The server ignores signature_enabled and appends the stored
  // signature unless told otherwise, so null is sent as editedSignature: null.
  signature: string | null;
  signatureOn: boolean;
  // A reopened draft: signature and quote are already inside html.
  merged: boolean;
  inReplyTo: string | null;
  references: string | null;
  attachments: Attach[];
  // The account's automatic Cc and Bcc; null where none apply (a reopened draft).
  auto: Auto | null;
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

// An empty html ("") falls back to the text: loading "" would autosave over the text part.
const bodyHtml = (body: Body) =>
  body.html || (body.text ? escapeHtml(body.text).replace(/\r?\n/g, '<br>') : '');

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

// The quote as plain text for the message's text/plain part, as MailFlow's
// composeFromMessage.js builds it: blockquoted lines get "> " (per level), the rest is as read.
const BLOCK = new Set([
  'ADDRESS', 'ARTICLE', 'BLOCKQUOTE', 'DIV', 'DL', 'DT', 'DD', 'FOOTER', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER',
  'HR', 'LI', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TR', 'UL',
]);
const SKIPPED = new Set(['HEAD', 'SCRIPT', 'STYLE', 'TEMPLATE', 'TITLE']);

function tidy(text: string): string {
  return text
    .split('\n')
    .map((l) => l.replace(/^[ \t]+|[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');
}

function textOf(node: Node, pre = false): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const t = node.textContent ?? '';
    return pre ? t : t.replace(/\s+/g, ' ');
  }
  if (!(node instanceof Element)) return '';
  const tag = node.tagName;
  if (SKIPPED.has(tag)) return '';
  if (tag === 'BR') return '\n';
  const inner = [...node.childNodes].map((n) => textOf(n, pre || tag === 'PRE')).join('');
  if (tag === 'BLOCKQUOTE') {
    const quoted = tidy(inner)
      .split('\n')
      .map((l) => (l ? `> ${l}` : '>'))
      .join('\n');
    return `\n${quoted}\n`;
  }
  if (tag === 'TD' || tag === 'TH') return `${inner} `;
  return BLOCK.has(tag) ? `\n${inner}\n` : inner;
}

export function quoteText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return tidy(textOf(doc.body));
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

// Without an identity (not yet known) the draft carries no signature, so none is sent.
export function newDraft(accountId: string, id?: Identity): Draft {
  const d: Draft = {
    kind: 'new',
    accountId,
    aliasId: null,
    to: [],
    cc: [],
    bcc: [],
    subject: '',
    html: '',
    quoteHtml: null,
    signature: null,
    signatureOn: false,
    merged: false,
    inReplyTo: null,
    references: null,
    attachments: [],
    auto: null,
  };
  if (id) withIdentity(d, id);
  return d;
}

// Signature and automatic Cc/Bcc of a freshly opened draft's From identity.
function withIdentity(d: Draft, id: Identity) {
  d.signature = signatureFor(id, d.aliasId);
  d.signatureOn = id.account.signature_enabled;
  const r = openAuto(d, id.account);
  d.cc = r.cc;
  d.bcc = r.bcc;
  d.auto = r.auto;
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
  // From is the identity the message was addressed to, for every opening.
  base.aliasId = pickAlias(m, id.aliases);
  if (kind === 'forward') {
    base.subject = prefixSubject('Fwd', m.subject);
    base.attachments = carried(m, body);
  } else {
    const r = replyRecipients(m, ownedAddresses(id), kind === 'replyAll');
    base.to = r.to;
    base.cc = r.cc;
    base.subject = prefixSubject('Re', m.subject);
    base.inReplyTo = m.message_id;
    base.references = referencesOf(m);
  }
  withIdentity(base, id);
  return base;
}

// A saved draft's From is the alias whose address it was written from, else the account.
export function fromSavedDraft(m: MessageDetail, body: Body, bcc: Address[], aliases: Alias[] = []): Draft {
  const d = newDraft(m.account_id);
  d.kind = 'draft';
  d.aliasId = aliases.find((a) => a.account_id === m.account_id && key(a.email) === key(m.from_email))?.id ?? null;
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

// ---- automatic Cc and Bcc ----
// A port of MailFlow's frontend/src/utils/autoRecipients.js (#491). The server never adds an
// account's auto_cc_addresses/auto_bcc_addresses: the composer adds them as ordinary chips the
// user can remove. A From switch takes out only what the old account placed; an address the user
// removed is never added again. Sets are kept as arrays so a draft stays plain data.

export interface Auto {
  lists: { cc: string[]; bcc: string[] };
  placed: { cc: string[]; bcc: string[] };
  present: string[];
  suppressed: string[];
}

type Fields = Pick<Draft, 'to' | 'cc' | 'bcc'>;

export function autoListsOf(account: Account | null | undefined): Auto['lists'] {
  const list = (v: unknown) =>
    (Array.isArray(v) ? v : [])
      .filter((a): a is string => typeof a === 'string')
      .map((a) => a.trim())
      .filter(Boolean);
  return { cc: list(account?.auto_cc_addresses), bcc: list(account?.auto_bcc_addresses) };
}

const addressesIn = (f: Fields) => new Set([...f.to, ...f.cc, ...f.bcc].map(emailOf));

function addAuto(f: Fields, lists: Auto['lists'], suppressed: Set<string>) {
  const seen = addressesIn(f);
  const placed = { cc: [] as string[], bcc: [] as string[] };
  const append = (chips: string[], list: string[], into: string[]) => {
    const added: string[] = [];
    for (const address of list) {
      const k = emailOf(address);
      if (!k || seen.has(k) || suppressed.has(k)) continue;
      seen.add(k);
      into.push(k);
      added.push(address);
    }
    return added.length ? [...chips, ...added] : chips;
  };
  return { cc: append(f.cc, lists.cc, placed.cc), bcc: append(f.bcc, lists.bcc, placed.bcc), placed };
}

// Only the bare chip the composer appended is taken out; a named or second copy is the user's.
function withoutPlaced(chips: string[], placed: string[]) {
  const left = new Set(placed);
  return chips.filter((chip) => {
    const k = emailOf(chip);
    if (!left.has(k) || chip.includes('<')) return true;
    left.delete(k);
    return false;
  });
}

function recompute(base: Fields, lists: Auto['lists'], prev: Pick<Auto, 'present' | 'suppressed'>, now: Fields) {
  const current = addressesIn(now);
  const suppressed = new Set(prev.suppressed);
  for (const k of prev.present) if (!current.has(k)) suppressed.add(k);
  const { cc, bcc, placed } = addAuto(base, lists, suppressed);
  const listed = new Set([...lists.cc, ...lists.bcc].map(emailOf));
  const present = [...addressesIn({ to: base.to, cc, bcc })].filter((k) => listed.has(k));
  return { cc, bcc, auto: { lists, placed, present, suppressed: [...suppressed] } };
}

export function openAuto(f: Fields, account: Account): { cc: string[]; bcc: string[]; auto: Auto } {
  return recompute(f, autoListsOf(account), { present: [], suppressed: [] }, f);
}

export function swapAuto(f: Fields, auto: Auto, account: Account): { cc: string[]; bcc: string[]; auto: Auto } {
  const base = { to: f.to, cc: withoutPlaced(f.cc, auto.placed.cc), bcc: withoutPlaced(f.bcc, auto.placed.bcc) };
  return recompute(base, autoListsOf(account), auto, f);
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
  // The server requires To (missingSendFields), so Cc or Bcc alone is not enough.
  if (!d.to.length) return 'Add a recipient.';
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
  | 'accountId' | 'aliasId' | 'to' | 'cc' | 'bcc' | 'subject' | 'body' | 'bodyIsHtml' | 'quotedBody' | 'quotedBodyHtml'
  | 'editedSignature' | 'inReplyTo' | 'references'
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
  if (!d.merged && d.quoteHtml) {
    r.quotedBodyHtml = unproxyImages(d.quoteHtml);
    // The server builds the text/plain part from quotedBody only, never from the HTML.
    r.quotedBody = (d.kind === 'forward' ? '\n\n' : '\n\n---\n') + quoteText(d.quoteHtml);
  }
  // Omitted, the server appends the identity's stored signature whatever signature_enabled
  // says; so anything but a signature shown and switched on is an explicit "none".
  if (d.merged || !d.signatureOn || !d.signature) r.editedSignature = null;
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
