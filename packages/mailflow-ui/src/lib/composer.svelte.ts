// The open composers: their drafts, autosave, discard, and sending with the server-held undo.
//
// The rules that keep mail from being lost or sent twice live here:
// - saves of one composer are serialised, and each passes the previous copy's uid so the
//   server replaces it;
// - nothing is saved, sent or closed while an attachment is still loading or has failed,
//   because the request builders drop attachments that are not ready;
// - a send attempt keeps one idempotency key until it is held, sent, rejected or undone, so a
//   retry after a lost response can never deliver a second copy.

import { api, ApiError, NO_REDIRECT, setNavigationGuard } from './api';
import {
  attachBlocker, fromMessage, fromSavedDraft, isEmpty, newDraft, sendBlocker, signatureFor, swapAuto, toDraftRequest,
  toSendRequest, type Attach, type Draft, type Identity,
} from './compose';
import { mailboxes } from './mailboxes.svelte';
import { selection } from './selection.svelte';
import { toasts } from './toasts.svelte';
import type { Alias, HeldSend, SavedRef, SendStatus } from './types';

export type Place = 'inline' | 'floating';
export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const AUTOSAVE_MS = 2000;
// After the undo window: 1 s, then backing off to every 10 s, for 2 minutes.
const POLL_DELAYS = [1000, 2000, 4000, 8000];
const POLL_STEADY = 10_000;
const POLL_LIMIT = 120_000;
// A 409 is asked again with the same key, 1 s apart, this many times.
const CONFLICT_RETRIES = 5;
const CONFLICT_RETRY_MS = 1000;

const FAILED_ATTACHMENT = 'Remove or retry the attachment that failed.';
const LOADING_ATTACHMENT = 'Wait for the attachments to finish loading.';
const SAVE_FAILED = "Couldn't save the draft.";
const SIGN_IN = 'Sign in to MailFlow to keep going.';
const NETWORK = "Couldn't reach the server. Try again.";
const UNCONFIRMED = "Couldn't confirm the message was sent. Check Sent.";
const TOO_LATE = 'Too late to undo — the message is already sending.';
const NOT_SENT: Partial<Record<SendStatus['status'], string>> = {
  failed: 'The message could not be sent.',
  lost: 'The message was not sent: the server restarted before sending it.',
  cancelled: 'Sending was cancelled.',
};

let nextId = 1;

export class Composer {
  readonly id = nextId++;
  place = $state<Place>('floating');
  convKey = $state<string | null>(null);
  draft = $state<Draft>(null as unknown as Draft);
  saved = $state<SavedRef | null>(null);
  save = $state<SaveState>('idle');
  minimized = $state(false);
  error = $state<string | null>(null);
  auth = $state<null | 'signin' | 'locked'>(null);
  // MailFlow's text for the last failed save, shown with "Not saved · Retry".
  saveError = $state<string | null>(null);
  // Edited since the last save that captured every change.
  dirty = $state(false);
  sending = $state(false);

  // The current send attempt: its idempotency key and, once held, the server's id for it.
  sendKey: string | null = null;
  pendingId: string | null = null;

  timer: ReturnType<typeof setTimeout> | null = null;
  inflight: Promise<void> | null = null;
  files = new Map<string, File>();
  subjectConfirmed = false;
  // A discard or an emptied close is deleting the saved copy: no save may replace it meanwhile.
  closing = false;

  // The latest From change, so an older identity lookup that resolves late is dropped.
  fromSeq = 0;

  constructor(draft: Draft, place: Place) {
    this.draft = draft;
    this.place = place;
  }

  // Carried-over attachments (a forward, a reopened draft) past the draft limits: every save
  // would be refused by the server, so the composer says so.
  get overLimit(): string | null {
    return attachBlocker(this.draft.attachments, []);
  }
}

// A held send being counted down and then polled until it resolves.
interface Watch {
  c: Composer;
  pendingId: string;
  toastId: number | null;
  tick: ReturnType<typeof setInterval> | null;
  timer: ReturnType<typeof setTimeout> | null;
  undoing: boolean;
  done: boolean;
}

const plain = <T>(v: T): T => $state.snapshot(v) as T;

const sameRef = (a: SavedRef | null, b: SavedRef) =>
  !!a && a.uid === b.uid && a.folder === b.folder && a.accountId === b.accountId;

// What a save captured, without the base64 (an attachment's key stands for its content).
const fingerprint = (d: Draft) =>
  JSON.stringify({ ...plain(d), attachments: d.attachments.map((a) => [a.key, a.state]) });

function authOf(e: unknown): Composer['auth'] {
  if (e instanceof ApiError && e.status === 401) return 'signin';
  if (e instanceof ApiError && e.status === 423) return 'locked';
  return null;
}

function messageOf(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof TypeError) return NETWORK; // fetch's network failure
  if (e instanceof Error && e.message) return e.message;
  return 'Something went wrong.';
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const url = String(r.result ?? '');
      resolve(url.slice(url.indexOf(',') + 1));
    };
    r.onerror = () => reject(r.error ?? new Error(`Couldn't read ${file.name}.`));
    r.readAsDataURL(file);
  });
}

class Composers {
  list = $state<Composer[]>([]);
  private aliasCache = new Map<string, Promise<Alias[]>>();
  // Held sends being counted down or polled.
  private watches = new Set<Watch>();

  // Something a 401 must not navigate away from.
  busy(): boolean {
    return this.list.length > 0 || this.watches.size > 0;
  }

  // A 401 seen while busy: the open composers show their sign-in banner.
  signInNeeded() {
    if (!this.list.length) {
      toasts.push(SIGN_IN, { label: 'Sign in', run: () => void window.open('/login', '_blank', 'noopener') });
      return;
    }
    for (const c of this.list) c.auth = 'signin';
  }

  // A composer (open, or held for undo) already editing this saved draft.
  bySaved(ref: SavedRef): { c: Composer; held: boolean } | null {
    const open = this.list.find((c) => sameRef(c.saved, ref));
    if (open) return { c: open, held: false };
    for (const w of this.watches) if (sameRef(w.c.saved, ref)) return { c: w.c, held: true };
    return null;
  }

  // Brings an existing composer forward instead of opening a second one on the same draft.
  focusExisting(found: { c: Composer; held: boolean }): Composer {
    if (found.held) toasts.push('That draft is being sent.');
    else found.c.minimized = false;
    return found.c;
  }

  inlineFor(convKey: string): Composer | undefined {
    return this.list.find((c) => c.place === 'inline' && c.convKey === convKey);
  }

  open(draft: Draft, o: { place: Place; convKey?: string; saved?: SavedRef | null; error?: string }): Composer {
    if (o.place === 'inline' && o.convKey) {
      const existing = this.inlineFor(o.convKey);
      if (existing) return existing;
    }
    const c = new Composer(draft, o.place);
    c.convKey = o.convKey ?? null;
    c.saved = o.saved ?? null;
    c.error = o.error ?? null;
    this.list.push(c);
    return c;
  }

  // From identity for a draft: the account (with signature) and its aliases, cached per account.
  async identity(accountId: string): Promise<Identity> {
    const account =
      mailboxes.accounts.find((a) => a.id === accountId) ??
      (await api.accounts(NO_REDIRECT)).find((a) => a.id === accountId);
    if (!account) throw new Error('That account is no longer available.');
    let aliases = this.aliasCache.get(accountId);
    if (!aliases) {
      aliases = api.aliases(accountId);
      this.aliasCache.set(accountId, aliases);
      aliases.catch(() => this.aliasCache.delete(accountId));
    }
    return { account, aliases: await aliases };
  }

  // ---- editing and autosave ----

  edit(c: Composer, patch: Partial<Draft>): void {
    Object.assign(c.draft, patch);
    this.touch(c);
  }

  // Changes From. The signature follows the new identity (and its account's default for showing
  // it); switching account swaps the automatic Cc/Bcc. An identity that cannot be loaded leaves
  // no signature, so none is sent.
  async setFrom(c: Composer, accountId: string, aliasId: string | null): Promise<void> {
    const seq = ++c.fromSeq;
    const id = await this.identity(accountId).catch(() => null);
    if (seq !== c.fromSeq) return;
    const patch: Partial<Draft> = { accountId, aliasId, signature: null };
    if (id && !c.draft.merged) {
      patch.signature = signatureFor(id, aliasId);
      patch.signatureOn = id.account.signature_enabled;
      if (c.draft.auto && accountId !== c.draft.accountId) {
        const r = swapAuto(plain(c.draft), plain(c.draft.auto), id.account);
        Object.assign(patch, { cc: r.cc, bcc: r.bcc, auto: r.auto });
      }
    }
    this.edit(c, patch);
  }

  private touch(c: Composer) {
    c.dirty = true;
    this.schedule(c);
  }

  private schedule(c: Composer) {
    this.clearTimer(c);
    c.timer = setTimeout(() => {
      c.timer = null;
      void this.saveNow(c);
    }, AUTOSAVE_MS);
  }

  private clearTimer(c: Composer) {
    if (c.timer) clearTimeout(c.timer);
    c.timer = null;
  }

  private async settled(c: Composer) {
    while (c.inflight) await c.inflight;
  }

  private isOpen(c: Composer) {
    return this.list.includes(c);
  }

  private attachmentProblem(c: Composer, needSave: boolean): string | null {
    if (c.draft.attachments.some((a) => a.state === 'failed')) return FAILED_ATTACHMENT;
    if (needSave && c.draft.attachments.some((a) => a.state === 'loading')) return LOADING_ATTACHMENT;
    return null;
  }

  async saveNow(c: Composer): Promise<void> {
    this.clearTimer(c);
    await this.settled(c);
    // While a send is in flight its request names the current copy: a new save would replace
    // that copy and leave an orphan behind after delivery. A failed send re-arms autosave.
    if (c.sending || c.closing) return;
    if (!this.isOpen(c) || !c.dirty || isEmpty(c.draft)) return;
    if (c.draft.attachments.some((a) => a.state !== 'ready')) return;
    const run = this.write(c);
    c.inflight = run;
    try {
      await run;
    } finally {
      if (c.inflight === run) c.inflight = null;
    }
  }

  private async write(c: Composer) {
    const draft = plain(c.draft);
    const mark = fingerprint(draft);
    c.save = 'saving';
    try {
      c.saved = await api.saveDraft(toDraftRequest(draft, plain(c.saved)));
      c.save = 'saved';
      c.saveError = null;
      c.auth = null;
      if (fingerprint(c.draft) === mark) c.dirty = false;
    } catch (e) {
      // Never a toast: the label reads "Not saved · Retry" and the text stays.
      c.save = 'error';
      const auth = authOf(e);
      c.auth = auth ?? c.auth;
      // The banner already explains a 401 or 423.
      c.saveError = auth ? null : messageOf(e);
    }
  }

  // ---- attachments ----

  async addFiles(c: Composer, files: File[]): Promise<string | null> {
    const blocked = attachBlocker(c.draft.attachments, files);
    if (blocked) return blocked;
    const added: Attach[] = files.map((f) => ({
      key: crypto.randomUUID(),
      filename: f.name || 'attachment',
      contentType: f.type || 'application/octet-stream',
      size: f.size,
      state: 'loading',
    }));
    added.forEach((a, i) => c.files.set(a.key, files[i]));
    c.draft.attachments.push(...added);
    this.touch(c);
    await Promise.all(added.map((a) => this.load(c, a.key)));
    return null;
  }

  retryAttachment(c: Composer, key: string): Promise<void> {
    return this.load(c, key);
  }

  removeAttachment(c: Composer, key: string): void {
    const i = c.draft.attachments.findIndex((a) => a.key === key);
    if (i === -1) return;
    c.draft.attachments.splice(i, 1);
    c.files.delete(key);
    this.touch(c);
  }

  // Fetches (a carried-over attachment) or reads (a local file) one attachment into base64.
  private async load(c: Composer, key: string) {
    const find = () => c.draft.attachments.find((a) => a.key === key);
    const a = find();
    if (!a) return;
    a.state = 'loading';
    const source = a.source ? { ...a.source } : null;
    const file = c.files.get(key);
    try {
      let base64: string;
      if (source) base64 = await api.attachmentBase64(source.messageId, source.part);
      else if (file) base64 = await readBase64(file);
      else throw new Error('Nothing to load.');
      const now = find();
      if (!now) return;
      now.base64 = base64;
      now.state = 'ready';
    } catch (e) {
      const now = find();
      if (now) now.state = 'failed';
      c.auth = authOf(e) ?? c.auth;
      return;
    }
    // A save skipped while this was loading happens now.
    if (c.dirty && this.isOpen(c)) this.schedule(c);
  }

  private loadAll(c: Composer) {
    for (const a of c.draft.attachments) if (a.state === 'loading') void this.load(c, a.key);
  }

  // ---- closing ----

  async close(c: Composer): Promise<string | null> {
    // A send request in flight decides whether the composer goes.
    if (c.sending) return '';
    this.clearTimer(c);
    await this.settled(c);
    if (!this.isOpen(c)) return null;
    const blocked = this.attachmentProblem(c, c.dirty);
    if (blocked) return blocked;
    if (isEmpty(c.draft)) {
      // Cleared by the user: its saved copy goes too. A failed delete leaves only an empty draft.
      if (c.saved) {
        c.closing = true;
        await api.deleteDraft(plain(c.saved)).catch(() => {});
        c.closing = false;
      }
      this.remove(c);
      return null;
    }
    // Bounded: an edit landing during the save needs one more.
    for (let i = 0; c.dirty && i < 3; i++) {
      await this.saveNow(c);
      if (c.save === 'error') return SAVE_FAILED;
    }
    if (c.dirty) return SAVE_FAILED;
    this.remove(c);
    return null;
  }

  async discard(c: Composer): Promise<void> {
    if (c.sending) return;
    this.clearTimer(c);
    await this.settled(c);
    if (!this.isOpen(c)) return;
    if (c.saved) {
      c.closing = true;
      try {
        await api.deleteDraft(plain(c.saved));
      } catch (e) {
        c.auth = authOf(e) ?? c.auth;
        toasts.push(messageOf(e));
        if (c.dirty) this.schedule(c);
        return;
      } finally {
        c.closing = false;
      }
    }
    this.remove(c);
    c.saved = null;
    c.save = 'idle';
    c.dirty = true;
    toasts.push('Draft discarded', {
      label: 'Undo',
      run: () => {
        this.restore(c);
        void this.saveNow(c);
      },
    });
  }

  private remove(c: Composer) {
    this.clearTimer(c);
    const i = this.list.indexOf(c);
    if (i !== -1) this.list.splice(i, 1);
  }

  // Puts a removed composer back. Inline only if its conversation is the one open and has no
  // other inline composer: under a conversation that is not on screen it would be invisible
  // (a failed send nobody sees), so it comes back floating in the dock. Returns true if moved.
  private restore(c: Composer): boolean {
    if (this.isOpen(c)) return false;
    let moved = false;
    if (c.place === 'inline' && (!c.convKey || selection.opened !== c.convKey || this.inlineFor(c.convKey))) {
      c.place = 'floating';
      c.minimized = false;
      moved = true;
    }
    this.list.push(c);
    return moved;
  }

  // ---- sending ----

  // Returns blocker or error text, '' when the user declined to send, or null once the
  // composer has closed for the send.
  async send(c: Composer, opts: { confirmEmptySubject?: () => boolean } = {}): Promise<string | null> {
    if (c.sending || !this.isOpen(c)) return '';
    const blocked = sendBlocker(c.draft) ?? this.attachmentProblem(c, true);
    if (blocked) return blocked;
    if (!c.draft.subject.trim() && !c.subjectConfirmed && opts.confirmEmptySubject) {
      if (!opts.confirmEmptySubject()) return '';
      c.subjectConfirmed = true;
    }
    c.sending = true;
    try {
      // The draft reference sent must be the latest copy, so let a running save finish.
      this.clearTimer(c);
      await this.settled(c);
      const late = this.attachmentProblem(c, true);
      if (late) return late;
      c.error = null;
      c.sendKey ??= crypto.randomUUID();
      const req = toSendRequest(plain(c.draft), plain(c.saved));
      let res: HeldSend | { sent: true };
      // The key is never rotated on an error: an earlier request with it may have been held
      // by the server even though this one failed, and a new key would send a second copy.
      // It changes only where the server is known to have freed it (undo, a failed send).
      for (let conflicts = 0; ; conflicts++) {
        try {
          res = await api.send(req, c.sendKey);
          break;
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) {
            // An earlier request with this key is still reserving delivery. Once it has been
            // held, the same key is answered with that held send, so ask again.
            if (conflicts < CONFLICT_RETRIES) {
              await new Promise((r) => setTimeout(r, CONFLICT_RETRY_MS));
              continue;
            }
            // Still unresolved: the composer stays, keeping its key, so a Send from here is
            // answered with the held send if there is one. No autosave meanwhile: the earlier
            // request may yet deliver and delete the saved copy, and a save would orphan another.
            c.error = UNCONFIRMED;
            return c.error;
          }
          c.auth = authOf(e) ?? c.auth;
          c.error = messageOf(e);
          if (c.dirty) this.schedule(c);
          return c.error;
        }
      }
      c.auth = null;
      this.remove(c);
      if ('sent' in res) return null;
      c.pendingId = res.pendingId;
      this.hold(c, res);
      return null;
    } finally {
      c.sending = false;
    }
  }

  private watch(c: Composer, pendingId: string): Watch {
    const w: Watch = { c, pendingId, toastId: null, tick: null, timer: null, undoing: false, done: false };
    this.watches.add(w);
    return w;
  }

  private hold(c: Composer, h: HeldSend) {
    const w = this.watch(c, h.pendingId);
    let remaining = Math.max(0, h.remainingMs);
    // The window has already passed (a replayed send): nothing left to undo.
    if (remaining <= 0) {
      this.poll(w, 0, 0);
      return;
    }
    const label = () => `Sending… ${Math.ceil(remaining / 1000)}s`;
    w.toastId = toasts.push(label(), { label: 'Undo', run: () => void this.undo(w) }, remaining + 1000);
    w.tick = setInterval(() => {
      remaining -= 1000;
      if (remaining > 0) toasts.update(w.toastId!, label());
      else this.stopTick(w);
    }, 1000);
    w.timer = setTimeout(() => this.poll(w, 0, 0), remaining);
  }

  private stopTick(w: Watch) {
    if (w.tick) clearInterval(w.tick);
    w.tick = null;
  }

  private stop(w: Watch) {
    w.done = true;
    this.watches.delete(w);
    this.stopTick(w);
    if (w.timer) clearTimeout(w.timer);
    w.timer = null;
    if (w.toastId !== null) toasts.dismiss(w.toastId);
  }

  // Schedules poll number `step`, `elapsed` ms after the undo window closed.
  private poll(w: Watch, step: number, elapsed: number) {
    if (w.done) return;
    const delay = Math.min(POLL_DELAYS[step] ?? POLL_STEADY, POLL_LIMIT - elapsed);
    w.timer = setTimeout(async () => {
      w.timer = null;
      const at = elapsed + delay;
      const s = await api.sendStatus(w.pendingId).catch(() => null);
      if (w.done) return;
      // An undo in flight decides the outcome itself.
      if (!w.undoing && s && this.resolve(w, s)) return;
      if (at >= POLL_LIMIT) {
        this.stop(w);
        toasts.push(UNCONFIRMED);
        return;
      }
      this.poll(w, step + 1, at);
    }, delay);
  }

  // Acts on a final status; false while the send is still unresolved.
  private resolve(w: Watch, s: Partial<SendStatus>): boolean {
    if (s.status === 'sent') {
      this.stop(w);
      return true;
    }
    const failed = s.status ? NOT_SENT[s.status] : undefined;
    if (failed) {
      this.reopen(w, s.error || failed);
      return true;
    }
    return false;
  }

  private async undo(w: Watch) {
    if (w.done || w.undoing) return;
    w.undoing = true;
    let r: { cancelled: boolean } & Partial<SendStatus>;
    try {
      r = await api.cancelSend(w.pendingId);
    } catch (e) {
      w.undoing = false;
      toasts.push(messageOf(e));
      return;
    }
    w.undoing = false;
    if (w.done) return;
    // Cancelled here, or already cancelled elsewhere: either way it will not be sent.
    if (r.cancelled || r.status === 'cancelled') {
      this.reopen(w, null);
      return;
    }
    if (r.status === 'failed' || r.status === 'lost') {
      this.resolve(w, r);
      return;
    }
    if (w.toastId !== null) toasts.dismiss(w.toastId);
    toasts.push(TOO_LATE);
    if (r.status === 'sent') this.stop(w);
    // Otherwise polling carries on.
  }

  // Brings the composer back as it was; a new send is a new attempt with a new key.
  private reopen(w: Watch, error: string | null) {
    this.stop(w);
    const c = w.c;
    c.sendKey = null;
    c.pendingId = null;
    c.error = error;
    c.dirty = true;
    // Moved out of a conversation that is not open: say so, in case the dock is not noticed.
    if (this.restore(c) && error) toasts.push(`Not sent: ${error}`);
    this.schedule(c);
  }

  hasUnsaved(): boolean {
    return this.list.some((c) => c.dirty || c.save === 'saving');
  }

  // Opens a composer and starts fetching its carried-over attachments.
  openLoaded(draft: Draft, o: Parameters<Composers['open']>[1]): Composer {
    const before = this.list.length;
    const c = this.open(draft, o);
    if (this.list.length > before) this.loadAll(c);
    return c;
  }
}

export const composers = new Composers();

setNavigationGuard({ active: () => composers.busy(), held: () => composers.signInNeeded() });

async function reporting<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    toasts.push(messageOf(e));
    throw e;
  }
}

export function startNew(accountId?: string): Promise<Composer> {
  return reporting(async () => {
    let id = accountId ?? mailboxes.accounts[0]?.id;
    if (!id) {
      const all = (await api.accounts(NO_REDIRECT)).filter((a) => a.enabled).sort((a, b) => a.sort_order - b.sort_order);
      id = all[0]?.id;
    }
    if (!id) throw new Error('There is no account to send from.');
    // Signature and automatic Cc/Bcc come from the identity. Without it the draft opens with
    // no signature (so none is sent) rather than not at all.
    const identity = await composers.identity(id).catch(() => undefined);
    return composers.open(newDraft(id, identity), { place: 'floating' });
  });
}

const isAuth = (e: unknown) => e instanceof ApiError && (e.status === 401 || e.status === 423);

export function startReply(kind: 'reply' | 'replyAll' | 'forward', messageId: string, convKey: string): Promise<Composer> {
  return reporting(async () => {
    const existing = composers.inlineFor(convKey);
    if (existing) return existing;
    const m = await api.message(messageId);
    // A reply draft already on this thread is reopened rather than starting a second one.
    // MailFlow looks only from INBOX messages (routes/draft.js replyContexts: anything else is a
    // 404); any failure but a lapsed session falls back to a fresh reply.
    if (kind !== 'forward' && m.folder === 'INBOX') {
      let found: Awaited<ReturnType<typeof api.replyDraft>> = null;
      try {
        found = await api.replyDraft(messageId);
      } catch (e) {
        if (isAuth(e)) throw e;
      }
      if (found) {
        const saved: SavedRef = { uid: found.draft.uid, folder: found.draft.folder, accountId: found.draft.account_id };
        const same = composers.bySaved(saved);
        if (same) return composers.focusExisting(same);
        const [bcc, id] = await Promise.all([api.messageBcc(found.draft.id), composers.identity(found.draft.account_id)]);
        return composers.openLoaded(fromSavedDraft(found.draft, found.body, bcc, id.aliases), {
          place: 'inline',
          convKey,
          saved,
        });
      }
    }
    const [body, id] = await Promise.all([api.body(messageId, false, NO_REDIRECT), composers.identity(m.account_id)]);
    return composers.openLoaded(fromMessage(kind, m, body, id), { place: 'inline', convKey });
  });
}

export function openSavedDraft(messageId: string): Promise<Composer> {
  return reporting(async () => {
    const [m, body, bcc] = await Promise.all([
      api.message(messageId),
      api.body(messageId, false, NO_REDIRECT),
      api.messageBcc(messageId),
    ]);
    const saved: SavedRef = { uid: m.uid, folder: m.folder, accountId: m.account_id };
    const same = composers.bySaved(saved);
    if (same) return composers.focusExisting(same);
    const id = await composers.identity(m.account_id);
    // A second click while the identity loaded may have opened it already.
    const opened = composers.bySaved(saved);
    if (opened) return composers.focusExisting(opened);
    return composers.openLoaded(fromSavedDraft(m, body, bcc, id.aliases), { place: 'floating', saved });
  });
}
