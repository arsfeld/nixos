import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import unified from './fixtures/messages-unified.json';
import type { Message } from '../src/lib/types';

vi.mock('../src/lib/api', () => ({
  api: {
    messages: vi.fn(),
    search: vi.fn(),
    bulkRead: vi.fn(),
    bulkStar: vi.fn(),
    bulkArchive: vi.fn(),
    bulkDelete: vi.fn(),
    bulkMove: vi.fn(),
    snooze: vi.fn(),
    setCategory: vi.fn(),
    senderCategory: vi.fn(),
  },
}));

const { api } = await import('../src/lib/api');
const { groupConversations, MessagesStore, threadOrder, UNDO_MS } = await import('../src/lib/messages.svelte');
const { toasts } = await import('../src/lib/toasts.svelte');

const rows = () => structuredClone(unified.messages) as Message[];
const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

async function loaded() {
  mocked.messages.mockResolvedValue({ messages: rows(), total: 4 });
  const store = new MessagesStore();
  await store.open({ folder: 'INBOX' });
  return store;
}

beforeEach(() => {
  vi.useFakeTimers();
  for (const fn of Object.values(mocked)) fn.mockReset();
  toasts.items.length = 0;
});
afterEach(() => vi.useRealTimers());

describe('groupConversations', () => {
  test('groups a thread across accounts', () => {
    const convs = groupConversations(rows());
    expect(convs.map((c) => c.key)).toEqual(['t-cabin', 't-q2', 'aaaaaaaa-0000-4000-8000-000000000005']);
    const cabin = convs[0];
    expect(cabin.count).toBe(2);
    expect(cabin.ids.sort()).toEqual(['aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002']);
    expect(cabin.latest.from_name).toBe('Priya Raman');
    expect(cabin.unread).toBe(true);
    expect(cabin.starred).toBe(true);
  });
});

describe('archive', () => {
  test('hides rows at once and sends every id after the undo window', async () => {
    const store = await loaded();
    mocked.bulkArchive.mockResolvedValue({ archived: ['aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002'], noArchiveFolder: [] });
    store.archive(['t-cabin']);
    expect(store.conversations.map((c) => c.key)).not.toContain('t-cabin');
    expect(mocked.bulkArchive).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(mocked.bulkArchive.mock.calls[0][0].sort()).toEqual(['aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002']);
    expect(store.conversations.map((c) => c.key)).not.toContain('t-cabin');
  });

  test('undo restores the rows and sends nothing', async () => {
    const store = await loaded();
    store.archive(['t-cabin']);
    store.undo();
    await vi.advanceTimersByTimeAsync(UNDO_MS * 2);
    expect(mocked.bulkArchive).not.toHaveBeenCalled();
    expect(store.conversations[0].key).toBe('t-cabin');
  });

  test('a refused archive puts the rows back with a toast', async () => {
    const store = await loaded();
    mocked.bulkArchive.mockRejectedValue(new Error('IMAP down'));
    store.archive(['t-cabin']);
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(store.conversations[0].key).toBe('t-cabin');
    expect(toasts.items.at(-1)?.text).toContain('IMAP down');
  });

  test('a partial archive restores what was not archived', async () => {
    const store = await loaded();
    mocked.bulkArchive.mockResolvedValue({ archived: ['aaaaaaaa-0000-4000-8000-000000000001'], noArchiveFolder: ['22222222-2222-4222-8222-222222222222'] });
    store.archive(['t-cabin']);
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    const cabin = store.conversations.find((c) => c.key === 't-cabin');
    expect(cabin?.ids).toEqual(['aaaaaaaa-0000-4000-8000-000000000002']);
    expect(toasts.items.at(-1)?.text).toMatch(/1 message not archived.*no Archive folder/);
  });

  test('nothing archived still says so', async () => {
    const store = await loaded();
    mocked.bulkArchive.mockResolvedValue({ archived: [], noArchiveFolder: ['22222222-2222-4222-8222-222222222222'] });
    store.archive(['t-q2']);
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(store.conversations.map((c) => c.key)).toContain('t-q2');
    expect(toasts.items.at(-1)?.text).toMatch(/not archived/);
  });

  test("each toast's Undo reverses its own action", async () => {
    const store = await loaded();
    mocked.bulkArchive.mockResolvedValue({ archived: ['aaaaaaaa-0000-4000-8000-000000000004'], noArchiveFolder: [] });
    store.archive(['t-cabin']);
    const cabinToast = toasts.items.at(-1)!;
    store.archive(['t-q2']);
    cabinToast.action!.run();
    expect(store.conversations.map((c) => c.key)).toContain('t-cabin');
    expect(store.conversations.map((c) => c.key)).not.toContain('t-q2');
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(mocked.bulkArchive).toHaveBeenCalledTimes(1);
    expect(mocked.bulkArchive).toHaveBeenCalledWith(['aaaaaaaa-0000-4000-8000-000000000004']);
  });

  test('a refresh during the undo window keeps pending rows hidden', async () => {
    const store = await loaded();
    store.archive(['t-cabin']);
    await store.refresh();
    expect(store.conversations.map((c) => c.key)).not.toContain('t-cabin');
  });

  test('flush sends pending actions at once', async () => {
    const store = await loaded();
    mocked.bulkArchive.mockResolvedValue({ archived: [], noArchiveFolder: [] });
    store.archive(['t-cabin']);
    store.flush();
    expect(mocked.bulkArchive).toHaveBeenCalledTimes(1);
  });
});

describe('read and star', () => {
  test('markRead is optimistic and rolls back on refusal', async () => {
    const store = await loaded();
    let reject!: (e: Error) => void;
    mocked.bulkRead.mockReturnValue(new Promise((_, r) => (reject = r)));
    const done = store.markRead(['t-cabin'], true);
    expect(store.conversations[0].unread).toBe(false);
    reject(new Error('nope'));
    await done;
    expect(store.conversations[0].unread).toBe(true);
  });

  test('star applies to every message in the conversation', async () => {
    const store = await loaded();
    mocked.bulkStar.mockResolvedValue({ updated: [] });
    await store.star(['t-q2'], true);
    expect(mocked.bulkStar).toHaveBeenCalledWith(['aaaaaaaa-0000-4000-8000-000000000004'], true);
    expect(store.conversations.find((c) => c.key === 't-q2')?.starred).toBe(true);
  });
});

describe('search', () => {
  test('search replaces the list and clearSearch restores it', async () => {
    const store = await loaded();
    mocked.search.mockResolvedValue([rows()[2]]);
    await store.search('launch');
    expect(store.conversations.map((c) => c.key)).toEqual(['t-q2']);
    expect(store.query).toBe('launch');
    await store.clearSearch();
    expect(store.query).toBe('');
    expect(store.conversations).toHaveLength(3);
  });
});

test('threadOrder puts the newest message last', () => {
  const ordered = threadOrder(rows());
  expect(ordered.map((m) => m.from_name)).toEqual(['Lena Fox', 'Jordan Lee', 'Noah Kim', 'Priya Raman']);
});

describe('filters', () => {
  const lastList = () => mocked.messages.mock.calls.at(-1)![0];

  test('an Inbox opens on Primary', async () => {
    const store = await loaded();
    expect(lastList().category).toBe('primary');
    await store.open({ accountId: 'a', folder: 'Archive' });
    expect(lastList()).not.toHaveProperty('category');
    expect(store.inbox).toBe(false);
    await store.open({ accountId: 'a', folder: 'INBOX' });
    expect(lastList().category).toBe('primary');
    expect(store.inbox).toBe(true);
  });

  test('showCategory reloads that category', async () => {
    const store = await loaded();
    await store.showCategory('newsletter');
    expect(lastList().category).toBe('newsletter');
    expect(lastList().offset ?? 0).toBe(0);
    expect(store.mailbox.category).toBe('newsletter');
  });

  test('unread only sticks across folders and tabs', async () => {
    const store = await loaded();
    await store.setUnreadOnly(true);
    expect(lastList().unreadOnly).toBe(true);
    await store.open({ accountId: 'a', folder: 'Archive' });
    expect(lastList().unreadOnly).toBe(true);
    await store.open({ folder: 'INBOX' });
    await store.showCategory('automated');
    expect(lastList().unreadOnly).toBe(true);
    mocked.messages.mockResolvedValue({ messages: [], total: 200 });
    await store.loadMore();
    expect(lastList()).toMatchObject({ unreadOnly: true, category: 'automated' });
  });

  test('search ignores the filters', async () => {
    const store = await loaded();
    await store.setUnreadOnly(true);
    mocked.search.mockResolvedValue([]);
    await store.search('x');
    expect(mocked.search).toHaveBeenCalledWith('x', undefined);
    expect(store.inbox).toBe(false);
  });

  test('a read conversation stays while unread only is on', async () => {
    const store = await loaded();
    await store.setUnreadOnly(true);
    mocked.bulkRead.mockResolvedValue({ updated: [] });
    await store.markRead(['t-cabin'], true);
    expect(store.conversations.map((c) => c.key)).toContain('t-cabin');
  });

  test('a slow response for the previous tab is dropped', async () => {
    const store = await loaded();
    let slow!: (v: unknown) => void;
    mocked.messages.mockReturnValueOnce(new Promise((r) => (slow = r)));
    const first = store.showCategory('newsletter');
    mocked.messages.mockResolvedValueOnce({ messages: [], total: 0 });
    await store.showCategory('automated');
    slow({ messages: rows(), total: 4 });
    await first;
    expect(store.rows).toEqual([]);
    expect(store.total).toBe(0);
  });
});

const ID1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const ID2 = 'aaaaaaaa-0000-4000-8000-000000000002';

describe('recategorize', () => {
  test('moves out, patches every message, offers undo', async () => {
    const store = await loaded();
    const changed = vi.fn();
    store.onCountsChanged = changed;
    mocked.setCategory.mockResolvedValue(undefined);
    await store.recategorize(['t-cabin'], 'newsletter');
    expect(store.conversations.map((c) => c.key)).not.toContain('t-cabin');
    expect(mocked.setCategory.mock.calls.sort()).toEqual([[ID1, 'newsletter'], [ID2, 'newsletter']]);
    const toast = toasts.items.at(-1)!;
    expect(toast.text).toBe('Moved to Newsletters');
    expect(toast.action?.label).toBe('Undo');
    expect(changed).toHaveBeenCalledTimes(1);
  });

  test('undo puts messages back in their own category', async () => {
    const store = await loaded();
    for (const m of store.rows) m.category = m.id === ID1 ? null : m.id === ID2 ? 'automated' : m.category;
    mocked.setCategory.mockResolvedValue(undefined);
    await store.recategorize(['t-cabin'], 'newsletter');
    mocked.setCategory.mockClear();
    toasts.items.at(-1)!.action!.run();
    await vi.runAllTimersAsync();
    expect(store.conversations.map((c) => c.key)).toContain('t-cabin');
    expect(mocked.setCategory.mock.calls.sort()).toEqual([[ID1, 'primary'], [ID2, 'automated']]);
  });

  test('a refused message comes back', async () => {
    const store = await loaded();
    mocked.setCategory.mockImplementation(async (id: string) => {
      if (id === ID2) throw new Error('Nope');
    });
    await store.recategorize(['t-cabin'], 'newsletter');
    expect(store.rows.map((m) => m.id)).toContain(ID2);
    expect(store.rows.map((m) => m.id)).not.toContain(ID1);
    expect(toasts.items.map((t) => t.text)).toContain('Nope');
  });

  test('switching tabs before a refusal drops the rows', async () => {
    const store = await loaded();
    let refuse!: (e: Error) => void;
    mocked.setCategory.mockReturnValue(new Promise((_, rej) => (refuse = rej)));
    const moving = store.recategorize(['t-cabin'], 'newsletter');
    mocked.messages.mockResolvedValue({ messages: [], total: 0 });
    await store.showCategory('automated');
    refuse(new Error('Nope'));
    await moving;
    expect(store.rows).toEqual([]);
  });
});

describe('recategorizeSender', () => {
  test('saves the rule, reports and refreshes', async () => {
    const store = await loaded();
    const changed = vi.fn();
    store.onCountsChanged = changed;
    mocked.senderCategory.mockResolvedValue({ value: '@news.example', updated: 312 });
    mocked.messages.mockClear();
    await store.recategorizeSender('t-cabin', ID2, 'domain', 'newsletter');
    expect(mocked.senderCategory).toHaveBeenCalledWith(ID2, 'domain', 'newsletter');
    const toast = toasts.items.at(-1)!;
    expect(toast.text).toBe('Newsletters: always from @news.example, 312 moved. Edit rules in MailFlow.');
    expect(toast.action).toBeUndefined();
    expect(mocked.messages).toHaveBeenCalled();
    expect(changed).toHaveBeenCalled();
  });

  test('a sender MailFlow cannot match comes back', async () => {
    const store = await loaded();
    mocked.senderCategory.mockRejectedValue(new Error('This message has no sender address to match'));
    mocked.messages.mockClear();
    await store.recategorizeSender('t-cabin', ID2, 'sender', 'newsletter');
    expect(store.conversations.map((c) => c.key)).toContain('t-cabin');
    expect(toasts.items.at(-1)!.text).toBe('This message has no sender address to match');
    expect(mocked.messages).not.toHaveBeenCalled();
  });
});

describe('review fixes', () => {
  test('with unread only on, a conversation read here survives the refresh that follows', async () => {
    const store = await loaded();
    await store.setUnreadOnly(true);
    mocked.bulkRead.mockResolvedValue({ updated: [] });
    await store.markRead(['t-cabin'], true);
    // MailFlow no longer lists the now-read rows.
    mocked.messages.mockResolvedValue({ messages: rows().filter((m) => m.thread_id !== 't-cabin'), total: 2 });
    await store.refresh();
    expect(store.conversations.map((c) => c.key)).toContain('t-cabin');
    // A new view starts clean.
    await store.showCategory('newsletter');
    expect(store.conversations.map((c) => c.key)).not.toContain('t-cabin');
  });

  test('undoing an archive after switching tabs does not put the rows in the new tab', async () => {
    const store = await loaded();
    store.archive(['t-cabin']);
    mocked.messages.mockResolvedValue({ messages: [], total: 0 });
    await store.showCategory('newsletter');
    store.undo();
    expect(store.rows).toEqual([]);
    // Nothing is sent once undone.
    await vi.advanceTimersByTimeAsync(UNDO_MS);
    expect(mocked.bulkArchive).not.toHaveBeenCalled();
  });

  test('a refused move after switching tabs does not put the rows in the new tab', async () => {
    const store = await loaded();
    let refuse!: (e: Error) => void;
    mocked.bulkMove.mockReturnValue(new Promise((_, rej) => (refuse = rej)));
    const moving = store.move(['t-cabin'], 'Archive');
    mocked.messages.mockResolvedValue({ messages: [], total: 0 });
    await store.showCategory('newsletter');
    refuse(new Error('Nope'));
    await moving;
    expect(store.rows).toEqual([]);
  });
});

describe('Today mode', () => {
  test('showToday lists primary with limit 200, without unreadOnly, and open() leaves it', async () => {
    const store = await loaded();
    store.unreadOnly = true;
    await store.showToday();
    expect(mocked.messages).toHaveBeenLastCalledWith({ folder: 'INBOX', category: 'primary', unreadOnly: false, limit: 200 });
    expect(store.mailbox.today).toBe(true);
    store.arrange = (cs) => cs;
    await store.open({ folder: 'INBOX' });
    expect(store.mailbox.today).toBeUndefined();
    expect(store.arrange).toBeNull();
  });

  test('arrange filters and orders conversations', async () => {
    const store = await loaded();
    const keys = store.conversations.map((c) => c.key);
    store.arrange = (cs) => [...cs].reverse().slice(0, 2);
    expect(store.conversations.map((c) => c.key)).toEqual([...keys].reverse().slice(0, 2));
  });
});
