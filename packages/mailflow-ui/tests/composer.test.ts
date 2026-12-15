import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import accounts from './fixtures/accounts.json';
import aliases from './fixtures/aliases.json';
import body from './fixtures/body.json';
import detail from './fixtures/message-detail.json';
import replyDraftOpen from './fixtures/reply-draft-open.json';
import type { Account, HeldSend, SavedRef } from '../src/lib/types';
import type { Composer } from '../src/lib/composer.svelte';

vi.mock('../src/lib/api', async (orig) => {
  const real = await orig<typeof import('../src/lib/api')>();
  return {
    ...real,
    api: {
      accounts: vi.fn(),
      aliases: vi.fn(),
      message: vi.fn(),
      messageBcc: vi.fn(),
      body: vi.fn(),
      replyDraft: vi.fn(),
      attachmentBase64: vi.fn(),
      saveDraft: vi.fn(),
      deleteDraft: vi.fn(),
      send: vi.fn(),
      sendStatus: vi.fn(),
      cancelSend: vi.fn(),
    },
  };
});

const { api, ApiError } = await import('../src/lib/api');
const { composers, openSavedDraft, startReply, startNew } = await import('../src/lib/composer.svelte');
const { selection } = await import('../src/lib/selection.svelte');
const { newDraft } = await import('../src/lib/compose');
const { mailboxes } = await import('../src/lib/mailboxes.svelte');
const { toasts } = await import('../src/lib/toasts.svelte');

const m = vi.mocked(api);
const A = accounts[0].id;
const UNCONFIRMED = "Couldn't confirm the message was sent. Check Sent.";
const held: HeldSend = { pendingId: 'p1', sendAt: '2026-12-15T12:00:10.000Z', remainingMs: 9800 };

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const ref = (uid: number): SavedRef => ({ uid, folder: 'Drafts', accountId: A });
const texts = () => toasts.items.map((t) => t.text);

function ready(saved: SavedRef | null = null) {
  const d = newDraft(A);
  d.to = ['priya@work.example'];
  d.subject = 'Cabin';
  d.html = '<p>Hello</p>';
  return composers.open(d, { place: 'floating', saved });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.resetAllMocks();
  m.saveDraft.mockImplementation(async () => ref(77));
  m.deleteDraft.mockResolvedValue(undefined);
  m.messageBcc.mockResolvedValue([]);
  m.aliases.mockResolvedValue(structuredClone(aliases));
  m.accounts.mockResolvedValue(structuredClone(accounts) as Account[]);
  mailboxes.accounts = structuredClone(accounts) as Account[];
  composers.list = [];
  // Held sends left over from earlier tests (their timers were cleared) must not count.
  composers['watches'].clear();
  toasts.items = [];
  selection.opened = null;
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

test('autosaves 2 s after the last edit and replaces the previous copy', async () => {
  const first = deferred<SavedRef>();
  m.saveDraft.mockReturnValueOnce(first.promise).mockResolvedValueOnce(ref(78));
  const c = composers.open(newDraft(A), { place: 'floating' });
  composers.edit(c, { to: ['priya@work.example'] });
  await vi.advanceTimersByTimeAsync(1000);
  composers.edit(c, { subject: 'Cabin' });
  await vi.advanceTimersByTimeAsync(1999);
  expect(m.saveDraft).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(m.saveDraft).toHaveBeenCalledTimes(1);
  expect(m.saveDraft.mock.calls[0][0].existingUid).toBeUndefined();
  expect(c.save).toBe('saving');
  first.resolve(ref(77));
  await flush();
  expect(c.save).toBe('saved');
  expect(c.saved).toEqual(ref(77));

  composers.edit(c, { html: '<p>More</p>' });
  await vi.advanceTimersByTimeAsync(2000);
  expect(m.saveDraft).toHaveBeenCalledTimes(2);
  expect(m.saveDraft.mock.calls[1][0]).toMatchObject({ existingUid: 77, existingFolder: 'Drafts', existingAccountId: A });
});

test('does not save an empty draft', async () => {
  const c = composers.open(newDraft(A), { place: 'floating' });
  composers.edit(c, { subject: '  ' });
  await vi.advanceTimersByTimeAsync(5000);
  expect(m.saveDraft).not.toHaveBeenCalled();
});

test('does not save while an attachment is loading or failed', async () => {
  const c = ready();
  composers.edit(c, {
    attachments: [{ key: 'k', filename: 'a.pdf', contentType: 'application/pdf', size: 3, state: 'loading' }],
  });
  await vi.advanceTimersByTimeAsync(5000);
  composers.edit(c, {
    attachments: [{ key: 'k', filename: 'a.pdf', contentType: 'application/pdf', size: 3, state: 'failed' }],
  });
  await vi.advanceTimersByTimeAsync(5000);
  await composers.saveNow(c);
  expect(m.saveDraft).not.toHaveBeenCalled();
});

test('an edit during a save is saved after it, replacing the new copy', async () => {
  const first = deferred<SavedRef>();
  let concurrent = 0;
  let maxConcurrent = 0;
  m.saveDraft.mockImplementation(async () => {
    concurrent++;
    maxConcurrent = Math.max(maxConcurrent, concurrent);
    try {
      return m.saveDraft.mock.calls.length === 1 ? await first.promise : ref(81);
    } finally {
      concurrent--;
    }
  });
  const c = ready();
  composers.edit(c, { subject: 'One' });
  await vi.advanceTimersByTimeAsync(2000);
  expect(m.saveDraft).toHaveBeenCalledTimes(1);
  composers.edit(c, { subject: 'Two' });
  await vi.advanceTimersByTimeAsync(2000);
  expect(m.saveDraft).toHaveBeenCalledTimes(1);
  first.resolve(ref(80));
  await flush();
  await vi.advanceTimersByTimeAsync(2000);
  expect(m.saveDraft).toHaveBeenCalledTimes(2);
  expect(m.saveDraft.mock.calls[1][0]).toMatchObject({ subject: 'Two', existingUid: 80 });
  expect(maxConcurrent).toBe(1);
  await vi.advanceTimersByTimeAsync(10000);
  expect(m.saveDraft).toHaveBeenCalledTimes(2);
  expect(c.dirty).toBe(false);
});

test('a failed save keeps the draft and sets error state', async () => {
  m.saveDraft.mockRejectedValue(new ApiError('Server error', 500));
  const c = ready();
  composers.edit(c, { subject: 'Keep me' });
  await vi.advanceTimersByTimeAsync(2000);
  await flush();
  expect(c.save).toBe('error');
  expect(c.draft.subject).toBe('Keep me');
  expect(c.dirty).toBe(true);
  expect(toasts.items).toHaveLength(0);
});

test('401 and 423 set the auth banner instead of navigating', async () => {
  m.saveDraft.mockRejectedValueOnce(new ApiError('Unauthorized', 401)).mockRejectedValueOnce(new ApiError('Locked', 423));
  const c = ready();
  composers.edit(c, { subject: 'x' });
  await composers.saveNow(c);
  expect(c.auth).toBe('signin');
  await composers.saveNow(c);
  expect(c.auth).toBe('locked');
  await composers.saveNow(c);
  expect(c.auth).toBeNull();
  expect(c.save).toBe('saved');
});

test('discard deletes the saved copy and Undo reopens and saves it', async () => {
  const c = ready(ref(77));
  await composers.discard(c);
  expect(m.deleteDraft).toHaveBeenCalledWith(ref(77));
  expect(composers.list).toHaveLength(0);
  const t = toasts.items.find((x) => x.text === 'Draft discarded')!;
  expect(t.action?.label).toBe('Undo');
  t.action!.run();
  await flush();
  expect(composers.list).toEqual([c]);
  expect(m.saveDraft).toHaveBeenCalledTimes(1);
  expect(m.saveDraft.mock.calls[0][0].existingUid).toBeUndefined();
  expect(c.saved).toEqual(ref(77));
});

test('send refuses blockers', async () => {
  const c = composers.open(newDraft(A), { place: 'floating' });
  expect(await composers.send(c)).toBe('Add a recipient.');
  composers.edit(c, { to: ['priya@work.example'] });
  const confirm = vi.fn(() => false);
  expect(await composers.send(c, { confirmEmptySubject: confirm })).toBe('');
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(m.send).not.toHaveBeenCalled();
  expect(composers.list).toEqual([c]);
});

test('send holds, counts down, and Undo restores', async () => {
  m.send.mockResolvedValue({ ...held });
  m.cancelSend.mockResolvedValue({ cancelled: true });
  const c = ready(ref(77));
  const before = structuredClone($state_snapshot(c.draft));
  expect(await composers.send(c)).toBeNull();
  expect(m.send.mock.calls[0][0]).toMatchObject({ undoSeconds: 10, draft: ref(77) });
  expect(composers.list).toHaveLength(0);
  expect(texts()).toEqual(['Sending… 10s']);
  await vi.advanceTimersByTimeAsync(1000);
  expect(texts()).toEqual(['Sending… 9s']);
  toasts.items[0].action!.run();
  await flush();
  expect(m.cancelSend).toHaveBeenCalledWith('p1');
  expect(composers.list).toEqual([c]);
  expect($state_snapshot(c.draft)).toEqual(before);
  expect(c.saved).toEqual(ref(77));
  expect(await composers.send(c)).toBeNull();
  expect(m.send.mock.calls[1][1]).not.toBe(m.send.mock.calls[0][1]);
});

test('a retried send reuses its idempotency key', async () => {
  m.send.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({ ...held });
  const c = ready();
  const err = await composers.send(c);
  expect(err).toBeTruthy();
  expect(c.error).toBe(err);
  expect(composers.list).toEqual([c]);
  expect(await composers.send(c)).toBeNull();
  expect(m.send.mock.calls[1][1]).toBe(m.send.mock.calls[0][1]);
});

test('undo after sending started is refused', async () => {
  m.send.mockResolvedValue({ ...held });
  m.cancelSend.mockResolvedValue({ cancelled: false, status: 'sending' });
  m.sendStatus.mockResolvedValue({ status: 'sending' });
  const c = ready();
  await composers.send(c);
  toasts.items[0].action!.run();
  await flush();
  expect(texts()).toContain('Too late to undo — the message is already sending.');
  expect(composers.list).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(9800 + 1000);
  expect(m.sendStatus).toHaveBeenCalledWith('p1');
});

test('a poll that sees our own undo leaves the outcome to the undo', async () => {
  const cancel = deferred<{ cancelled: boolean }>();
  m.send.mockResolvedValue({ ...held });
  m.cancelSend.mockReturnValue(cancel.promise);
  m.sendStatus.mockResolvedValue({ status: 'cancelled' });
  const c = ready();
  await composers.send(c);
  await vi.advanceTimersByTimeAsync(9800 + 500);
  toasts.items[0].action!.run();
  await vi.advanceTimersByTimeAsync(500);
  expect(m.sendStatus).toHaveBeenCalled();
  expect(composers.list).toHaveLength(0);
  cancel.resolve({ cancelled: true });
  await flush();
  expect(composers.list).toEqual([c]);
  expect(c.error).toBeNull();
});

test('polls after the window: sent ends silently', async () => {
  m.send.mockResolvedValue({ ...held });
  m.sendStatus.mockResolvedValueOnce({ status: 'pending' }).mockResolvedValueOnce({ status: 'sent' });
  await composers.send(ready());
  await vi.advanceTimersByTimeAsync(9800 + 999);
  expect(m.sendStatus).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(m.sendStatus).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(2000);
  expect(m.sendStatus).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(200000);
  expect(m.sendStatus).toHaveBeenCalledTimes(2);
  expect(composers.list).toHaveLength(0);
  expect(toasts.items).toHaveLength(0);
});

test('polls after the window: failed reopens with the error', async () => {
  m.send.mockResolvedValue({ ...held });
  m.sendStatus.mockResolvedValue({ status: 'failed', error: '550 rejected' });
  const c = ready();
  await composers.send(c);
  await vi.advanceTimersByTimeAsync(9800 + 1000);
  expect(composers.list).toEqual([c]);
  expect(c.error).toBe('550 rejected');
});

test('polls after the window: unknown for 120 s says to check Sent', async () => {
  m.send.mockResolvedValue({ ...held });
  m.sendStatus.mockResolvedValue({ status: 'unknown' });
  await composers.send(ready());
  await vi.advanceTimersByTimeAsync(9800 + 119_000);
  expect(texts()).not.toContain(UNCONFIRMED);
  await vi.advanceTimersByTimeAsync(1000);
  expect(texts()).toContain(UNCONFIRMED);
  const calls = m.sendStatus.mock.calls.length;
  await vi.advanceTimersByTimeAsync(100_000);
  expect(m.sendStatus.mock.calls.length).toBe(calls);
  expect(composers.list).toHaveLength(0);
});

test('409 is asked again with the same key until the held send comes back', async () => {
  const conflict = () => new ApiError('This message is already being sent.', 409);
  m.send.mockRejectedValueOnce(conflict()).mockRejectedValueOnce(conflict()).mockResolvedValueOnce({ ...held });
  m.sendStatus.mockResolvedValue({ status: 'sent' });
  const c = ready();
  const sent = composers.send(c);
  await flush();
  expect(m.send).toHaveBeenCalledTimes(1);
  expect(composers.list).toEqual([c]);
  await vi.advanceTimersByTimeAsync(1000);
  expect(m.send).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1000);
  expect(await sent).toBeNull();
  expect(m.send).toHaveBeenCalledTimes(3);
  expect(new Set(m.send.mock.calls.map((x) => x[1])).size).toBe(1);
  expect(composers.list).toHaveLength(0);
  expect(texts()).toEqual(['Sending… 10s']);
  await vi.advanceTimersByTimeAsync(9800 + 1000);
  expect(m.sendStatus).toHaveBeenCalledWith('p1');
  expect(texts()).not.toContain(UNCONFIRMED);
});

test('409 six times in a row keeps the composer and says to check Sent', async () => {
  m.send.mockRejectedValue(new ApiError('This message is already being sent.', 409));
  const c = ready(ref(77));
  composers.edit(c, { subject: 'Edited' });
  const sent = composers.send(c);
  await vi.advanceTimersByTimeAsync(5000);
  expect(await sent).toBe(UNCONFIRMED);
  expect(m.send).toHaveBeenCalledTimes(6);
  expect(composers.list).toEqual([c]);
  expect(c.error).toBe(UNCONFIRMED);
  expect(toasts.items).toHaveLength(0);
  // No autosave: the earlier request may still deliver and delete the saved copy.
  await vi.advanceTimersByTimeAsync(5000);
  expect(m.saveDraft).not.toHaveBeenCalled();
  // A new Send keeps the key, so a held send is answered rather than sent twice.
  m.send.mockResolvedValue({ ...held });
  expect(await composers.send(c)).toBeNull();
  expect(new Set(m.send.mock.calls.map((x) => x[1])).size).toBe(1);
});

test('a send error never rotates the key', async () => {
  m.send
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockRejectedValueOnce(new ApiError('Locked', 423))
    .mockResolvedValueOnce({ ...held });
  const c = ready();
  expect(await composers.send(c)).toBeTruthy();
  expect(await composers.send(c)).toBe('Locked');
  expect(c.auth).toBe('locked');
  expect(await composers.send(c)).toBeNull();
  expect(m.send).toHaveBeenCalledTimes(3);
  expect(new Set(m.send.mock.calls.map((x) => x[1])).size).toBe(1);
});

test('an edit during a send does not save a new copy', async () => {
  const req = deferred<HeldSend>();
  m.send.mockReturnValue(req.promise);
  const c = ready(ref(77));
  const sent = composers.send(c);
  await flush();
  composers.edit(c, { subject: 'Changed' });
  await vi.advanceTimersByTimeAsync(5000);
  expect(m.saveDraft).not.toHaveBeenCalled();
  req.resolve({ ...held });
  expect(await sent).toBeNull();
  expect(m.saveDraft).not.toHaveBeenCalled();
});

test('a failed send saves the edits made during it', async () => {
  const req = deferred<HeldSend>();
  m.send.mockReturnValue(req.promise);
  const c = ready(ref(77));
  const sent = composers.send(c);
  await flush();
  composers.edit(c, { subject: 'Changed' });
  await vi.advanceTimersByTimeAsync(5000);
  req.reject(new ApiError('Bad request', 400));
  expect(await sent).toBe('Bad request');
  await vi.advanceTimersByTimeAsync(2000);
  expect(m.saveDraft).toHaveBeenCalledTimes(1);
  expect(m.saveDraft.mock.calls[0][0]).toMatchObject({ subject: 'Changed', existingUid: 77 });
});

test('an edit during a discard does not save a new copy', async () => {
  const del = deferred<void>();
  m.deleteDraft.mockReturnValue(del.promise);
  const c = ready(ref(77));
  const gone = composers.discard(c);
  await flush();
  composers.edit(c, { subject: 'Changed' });
  await vi.advanceTimersByTimeAsync(5000);
  expect(m.saveDraft).not.toHaveBeenCalled();
  del.resolve();
  await gone;
  await vi.advanceTimersByTimeAsync(5000);
  expect(m.saveDraft).not.toHaveBeenCalled();
  expect(composers.list).toHaveLength(0);
});

test('undo of a send already cancelled elsewhere reopens', async () => {
  m.send.mockResolvedValue({ ...held });
  m.cancelSend.mockResolvedValue({ cancelled: false, status: 'cancelled' });
  const c = ready();
  await composers.send(c);
  toasts.items[0].action!.run();
  await flush();
  expect(composers.list).toEqual([c]);
  expect(c.error).toBeNull();
  expect(texts()).not.toContain('Too late to undo — the message is already sending.');
});

test('a held send with no time left polls without an undo toast', async () => {
  m.send.mockResolvedValue({ ...held, remainingMs: 0 });
  m.sendStatus.mockResolvedValue({ status: 'sent' });
  await composers.send(ready());
  expect(toasts.items).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(1000);
  expect(m.sendStatus).toHaveBeenCalledWith('p1');
});

const inbox = () => ({ ...structuredClone(detail), folder: 'INBOX' }) as never;

test('startReply reuses an existing reply draft', async () => {
  m.message.mockResolvedValue(inbox());
  m.replyDraft.mockResolvedValue(structuredClone(replyDraftOpen) as never);
  m.attachmentBase64.mockResolvedValue('QUJD');
  const c = await startReply('reply', 'm1', 't-cabin');
  expect(m.body).not.toHaveBeenCalled();
  expect(c.place).toBe('inline');
  expect(c.convKey).toBe('t-cabin');
  expect(c.draft.kind).toBe('draft');
  expect(c.draft.merged).toBe(true);
  expect(c.saved?.uid).toBe(78);
  expect(c.dirty).toBe(false);
  await flush();
  expect(m.attachmentBase64).toHaveBeenCalledWith(replyDraftOpen.draft.id, '2');
  expect(c.draft.attachments[0].state).toBe('ready');
  expect(c.draft.attachments[0].base64).toBe('QUJD');
});

test('one inline composer per conversation', async () => {
  m.replyDraft.mockResolvedValue(null);
  m.message.mockResolvedValue(structuredClone(detail) as never);
  m.body.mockResolvedValue(structuredClone(body) as never);
  const a = await startReply('reply', detail.id, 't-cabin');
  const b = await startReply('replyAll', detail.id, 't-cabin');
  expect(b).toBe(a);
  expect(composers.list).toHaveLength(1);
  expect(a.draft.kind).toBe('reply');
  // Cached per account (an earlier test may already have loaded them).
  expect(m.aliases.mock.calls.length).toBeLessThanOrEqual(1);
});

test('startReply failure toasts and opens nothing', async () => {
  m.replyDraft.mockResolvedValue(null);
  m.message.mockRejectedValue(new ApiError('Message not found', 404));
  m.body.mockResolvedValue(structuredClone(body) as never);
  await expect(startReply('forward', 'gone', 't-x')).rejects.toThrow('Message not found');
  expect(m.replyDraft).not.toHaveBeenCalled();
  expect(composers.list).toHaveLength(0);
  expect(texts()).toEqual(['Message not found']);
});

test('startNew defaults to the first account', async () => {
  const c = await startNew();
  expect(c.draft.accountId).toBe(A);
  expect(c.place).toBe('floating');
});

test('close refuses while an attachment failed', async () => {
  m.message.mockResolvedValue(inbox());
  m.replyDraft.mockResolvedValue(structuredClone(replyDraftOpen) as never);
  m.attachmentBase64.mockRejectedValue(new ApiError('Not found', 404));
  const c = await startReply('reply', 'm1', 't-cabin');
  await flush();
  expect(c.draft.attachments[0].state).toBe('failed');
  expect(await composers.close(c)).toBe('Remove or retry the attachment that failed.');
  expect(composers.list).toEqual([c]);
  composers.removeAttachment(c, c.draft.attachments[0].key);
  expect(await composers.close(c)).toBeNull();
  expect(m.saveDraft).toHaveBeenCalledTimes(1);
  expect(m.saveDraft.mock.calls[0][0]).toMatchObject({ existingUid: 78 });
  expect(m.saveDraft.mock.calls[0][0].attachments).toBeUndefined();
  expect(composers.list).toHaveLength(0);
});

test('close keeps the composer when its save fails', async () => {
  m.saveDraft.mockRejectedValue(new ApiError('Server error', 500));
  const c = ready();
  composers.edit(c, { subject: 'x' });
  expect(await composers.close(c)).toBeTruthy();
  expect(composers.list).toEqual([c]);
});

test('closing an emptied saved draft deletes it; an untouched empty one just closes', async () => {
  const c = ready(ref(77));
  composers.edit(c, { to: [], subject: '', html: '' });
  expect(await composers.close(c)).toBeNull();
  expect(m.deleteDraft).toHaveBeenCalledWith(ref(77));
  const e = composers.open(newDraft(A), { place: 'floating' });
  expect(await composers.close(e)).toBeNull();
  expect(m.deleteDraft).toHaveBeenCalledTimes(1);
  expect(m.saveDraft).not.toHaveBeenCalled();
  expect(composers.list).toHaveLength(0);
});

test('addFiles reads files and refuses past the limits', async () => {
  vi.useRealTimers();
  const c = ready();
  const err = await composers.addFiles(c, [new File([new Uint8Array(16 * 1024 * 1024)], 'big.bin')]);
  expect(err).toBe('Attachments are limited to 5 files and 15 MB.');
  expect(c.draft.attachments).toHaveLength(0);
  expect(await composers.addFiles(c, [new File(['ABC'], 'a.txt', { type: 'text/plain' })])).toBeNull();
  expect(c.draft.attachments[0]).toMatchObject({ filename: 'a.txt', state: 'ready', base64: 'QUJD', size: 3 });
  expect(c.dirty).toBe(true);
});

test('hasUnsaved is true for a dirty composer until its save completes', async () => {
  const c = ready();
  expect(composers.hasUnsaved()).toBe(false);
  composers.edit(c, { subject: 'x' });
  expect(composers.hasUnsaved()).toBe(true);
  await vi.advanceTimersByTimeAsync(2000);
  await flush();
  expect(c.save).toBe('saved');
  expect(composers.hasUnsaved()).toBe(false);
});

// $state.snapshot is only available inside .svelte files; a JSON round trip is enough here.
function $state_snapshot<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

// ---- final review fixes ----

const failedSend = async (c: Composer) => {
  m.send.mockResolvedValue({ ...held });
  m.sendStatus.mockResolvedValue({ status: 'failed', error: '550 rejected' });
  expect(await composers.send(c)).toBeNull();
  await vi.advanceTimersByTimeAsync(9800 + 1000);
};
const inlineReply = () => {
  const d = newDraft(A);
  d.kind = 'reply';
  d.to = ['priya@work.example'];
  d.subject = 'Re: Cabin';
  return composers.open(d, { place: 'inline', convKey: 't-cabin' });
};

test('C1: a reply to a message outside INBOX does not look for a reply draft', async () => {
  m.message.mockResolvedValue(structuredClone(detail) as never); // folder: Sent
  m.body.mockResolvedValue(structuredClone(body) as never);
  const c = await startReply('reply', detail.id, 't-cabin');
  expect(m.replyDraft).not.toHaveBeenCalled();
  expect(c.draft.kind).toBe('reply');
});

test.each([
  [404, 'Message not found'],
  [503, 'Mail server unavailable'],
  [409, 'The draft changed'],
])('C1: reply-draft lookup failing with %i falls back to a fresh reply', async (status, text) => {
  m.message.mockResolvedValue(inbox());
  m.body.mockResolvedValue(structuredClone(body) as never);
  m.replyDraft.mockRejectedValue(new ApiError(text, status));
  const c = await startReply('reply', detail.id, 't-cabin');
  expect(c.draft.kind).toBe('reply');
  expect(c.place).toBe('inline');
  expect(texts()).toEqual([]);
});

test('C1: reply-draft lookup 401 opens nothing and shows the error', async () => {
  m.message.mockResolvedValue(inbox());
  m.replyDraft.mockRejectedValue(new ApiError('Not authenticated', 401));
  await expect(startReply('reply', detail.id, 't-cabin')).rejects.toThrow('Not authenticated');
  expect(composers.list).toHaveLength(0);
  expect(m.body).not.toHaveBeenCalled();
});

test('C2: a failed reply whose conversation is not open comes back floating, with a toast', async () => {
  const c = inlineReply();
  selection.opened = 'other';
  await failedSend(c);
  expect(composers.list).toEqual([c]);
  expect(c.place).toBe('floating');
  expect(c.error).toBe('550 rejected');
  expect(texts()).toContain('Not sent: 550 rejected');
});

test('C2: a failed reply whose conversation is open comes back inline', async () => {
  const c = inlineReply();
  selection.opened = 't-cabin';
  await failedSend(c);
  expect(c.place).toBe('inline');
  expect(texts()).not.toContain('Not sent: 550 rejected');
});

test('C2: an undo cancelled elsewhere, after leaving the conversation, reopens floating', async () => {
  m.send.mockResolvedValue({ ...held });
  m.cancelSend.mockResolvedValue({ cancelled: false, status: 'cancelled' });
  const c = inlineReply();
  selection.opened = 't-cabin';
  await composers.send(c);
  selection.opened = null;
  toasts.items[0].action!.run();
  await flush();
  expect(composers.list).toEqual([c]);
  expect(c.place).toBe('floating');
});

test('I1: a new message from an account with its signature off sends editedSignature: null', async () => {
  mailboxes.accounts[0].signature_enabled = false;
  const c = await startNew();
  expect(c.draft.signature).toBeNull();
  composers.edit(c, { to: ['priya@work.example'], subject: 'Hi' });
  await composers.saveNow(c);
  expect(m.saveDraft.mock.calls[0][0].editedSignature).toBeNull();
  m.send.mockResolvedValue({ ...held });
  await composers.send(c);
  expect(m.send.mock.calls[0][0].editedSignature).toBeNull();
});

test('I1: changing From swaps the signature, and to none when the identity has none', async () => {
  const c = await startNew();
  expect(c.draft).toMatchObject({ signature: '<p>— Alex</p>', signatureOn: true });
  await composers.setFrom(c, A, aliases[0].id);
  expect(c.draft).toMatchObject({ aliasId: aliases[0].id, signature: '<p>Alex, Shop</p>' });
  mailboxes.accounts[1].signature = null;
  await composers.setFrom(c, accounts[1].id, null);
  expect(c.draft).toMatchObject({ accountId: accounts[1].id, aliasId: null, signature: null });
  composers.edit(c, { to: ['priya@work.example'] });
  m.send.mockResolvedValue({ ...held });
  await composers.send(c, { confirmEmptySubject: () => true });
  expect(m.send.mock.calls[0][0].editedSignature).toBeNull();
});

test('I2: a forward and a reopened draft keep the alias they belong to', async () => {
  m.message.mockResolvedValue({ ...structuredClone(detail), delivery_addresses: ['shop@example.com'] } as never);
  m.body.mockResolvedValue(structuredClone(body) as never);
  m.attachmentBase64.mockResolvedValue('QUJD');
  const f = await startReply('forward', detail.id, 't-cabin');
  expect(f.draft.aliasId).toBe(aliases[0].id);
  m.message.mockResolvedValue({ ...structuredClone(detail), id: 'd9', uid: 9, folder: 'Drafts', from_email: 'shop@example.com' } as never);
  const d = await openSavedDraft('d9');
  expect(d.draft.aliasId).toBe(aliases[0].id);
});

test('I4: a 401 while a composer is open or a send is held does not navigate', async () => {
  const real = await vi.importActual<typeof import('../src/lib/api')>('../src/lib/api');
  const unauthorized = vi.fn();
  real.setAuthHandlers({ unauthorized });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Not authenticated' }), { status: 401 })));
  try {
    const c = ready();
    await expect(real.api.thread('t', {})).rejects.toThrow();
    expect(unauthorized).not.toHaveBeenCalled();
    expect(c.auth).toBe('signin');

    m.send.mockResolvedValue({ ...held });
    await composers.send(c);
    expect(composers.list).toHaveLength(0);
    await expect(real.api.unreadCounts()).rejects.toThrow();
    expect(unauthorized).not.toHaveBeenCalled();
    expect(texts()).toContain('Sign in to MailFlow to keep going.');

    // Nothing left to protect: the next 401 redirects as before.
    m.sendStatus.mockResolvedValue({ status: 'sent' });
    await vi.advanceTimersByTimeAsync(9800 + 1000);
    await expect(real.api.unreadCounts()).rejects.toThrow();
    expect(unauthorized).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('I4: composer paths fetch bodies and accounts without the redirect', async () => {
  m.message.mockResolvedValue(structuredClone(detail) as never);
  m.body.mockResolvedValue(structuredClone(body) as never);
  await startReply('reply', detail.id, 't-cabin');
  expect(m.body).toHaveBeenCalledWith(detail.id, false, { authRedirect: false });
  mailboxes.accounts = [];
  await startNew();
  expect(m.accounts).toHaveBeenCalledWith({ authRedirect: false });
});

test('I5: a forward past the draft limits says so, and a failed save shows the server text', async () => {
  const many = { ...structuredClone(body), attachments: Array.from({ length: 6 }, (_, i) => ({ ...body.attachments[0], part: String(i + 2) })) };
  m.message.mockResolvedValue(structuredClone(detail) as never);
  m.body.mockResolvedValue(many as never);
  m.attachmentBase64.mockResolvedValue('QUJD');
  const c = await startReply('forward', detail.id, 't-cabin');
  expect(c.overLimit).toBe('Attachments are limited to 5 files and 15 MB.');
  composers.removeAttachment(c, c.draft.attachments[0].key);
  expect(c.overLimit).toBeNull();

  m.saveDraft.mockRejectedValue(new ApiError('Too many attachments (max 5)', 400));
  const r = ready();
  composers.edit(r, { subject: 'x' });
  await composers.saveNow(r);
  expect(r.save).toBe('error');
  expect(r.saveError).toBe('Too many attachments (max 5)');
});

test('I6: a reply draft already open in a composer is focused, not opened twice', async () => {
  const found = structuredClone(replyDraftOpen);
  const d = newDraft(A);
  d.subject = 'Open from Drafts';
  const open = composers.open(d, { place: 'floating', saved: { uid: found.draft.uid, folder: found.draft.folder, accountId: found.draft.account_id } });
  open.minimized = true;
  m.message.mockResolvedValue(inbox());
  m.replyDraft.mockResolvedValue(found as never);
  const c = await startReply('reply', 'm1', 't-cabin');
  expect(c).toBe(open);
  expect(open.minimized).toBe(false);
  expect(composers.list).toEqual([open]);
});

test('M3: a draft in its undo hold is not opened a second time from Drafts', async () => {
  m.send.mockResolvedValue({ ...held });
  const c = ready(ref(77));
  await composers.send(c);
  expect(composers.list).toHaveLength(0);
  m.message.mockResolvedValue({ ...structuredClone(detail), uid: 77, folder: 'Drafts', account_id: A } as never);
  m.body.mockResolvedValue(structuredClone(body) as never);
  expect(await openSavedDraft('d77')).toBe(c);
  expect(composers.list).toHaveLength(0);
  expect(texts()).toContain('That draft is being sent.');
});

test('I7: account automatic Cc/Bcc are added, and swapped when From changes account', async () => {
  mailboxes.accounts[0].auto_cc_addresses = ['boss@example.com'];
  mailboxes.accounts[0].auto_bcc_addresses = ['archive@example.com'];
  mailboxes.accounts[1].auto_cc_addresses = ['team@work.example'];
  const c = await startNew();
  expect(c.draft).toMatchObject({ cc: ['boss@example.com'], bcc: ['archive@example.com'] });
  composers.edit(c, { cc: ['boss@example.com', 'me@typed.example'] });
  await composers.setFrom(c, accounts[1].id, null);
  // What the old account placed goes; what the user typed stays.
  expect(c.draft).toMatchObject({ cc: ['me@typed.example', 'team@work.example'], bcc: [] });

  m.message.mockResolvedValue(structuredClone(detail) as never);
  m.body.mockResolvedValue(structuredClone(body) as never);
  const r = await startReply('reply', detail.id, 't-other');
  expect(r.draft.cc).toContain('boss@example.com');
  expect(r.draft.bcc).toEqual(['archive@example.com']);
});
