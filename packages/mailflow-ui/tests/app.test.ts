import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import accounts from './fixtures/accounts.json';
import folders from './fixtures/folders.json';
import me from './fixtures/me.json';
import unified from './fixtures/messages-unified.json';
import thread from './fixtures/thread.json';
import body from './fixtures/body.json';
import counts from './fixtures/unread-counts.json';
import aliases from './fixtures/aliases.json';
import held from './fixtures/send-held.json';
import categoryCounts from './fixtures/category-counts.json';

vi.mock('../src/lib/api', async (orig) => {
  const real = await orig<typeof import('../src/lib/api')>();
  return {
    ...real,
    // Today's model: the cabin thread needs a reply, the Q2 one has a deadline, the rest nothing;
    // anything that is not a verdict prompt is the briefing.
    aiChat: vi.fn(async (prompt: string) => {
      if (!prompt.includes('### ')) return 'Priya is waiting on you about the cabin; the Q2 numbers are due Friday.';
      return [...prompt.matchAll(/^### (.+)$/gm)].map(([, k]) =>
        k === 't-cabin' ? '{"key":"t-cabin","needs":"reply","reason":"Asks who brings the kayaks"}'
          : k === 't-q2' ? '{"key":"t-q2","needs":"deadline","reason":"Wants the Q2 numbers","due":"2026-12-18"}'
          : `{"key":"${k}","needs":"none","reason":"FYI"}`).join('\n');
    }),
    api: {
      me: vi.fn(async () => me.user),
      aiStatus: vi.fn(async () => ({ enabled: true })),
      accounts: vi.fn(async () => structuredClone(accounts)),
      folders: vi.fn(async () => structuredClone(folders)),
      messages: vi.fn(async () => structuredClone(unified)),
      thread: vi.fn(async () => structuredClone(thread.messages)),
      body: vi.fn(async () => structuredClone(body)),
      unreadCounts: vi.fn(async () => counts),
      search: vi.fn(async () => []),
      bulkRead: vi.fn(async () => ({ updated: [] })),
      bulkStar: vi.fn(async () => ({ updated: [] })),
      bulkArchive: vi.fn(async () => ({ archived: [], noArchiveFolder: [] })),
      bulkDelete: vi.fn(async () => ({ deleted: [] })),
      bulkMove: vi.fn(async () => ({ moved: [] })),
      snooze: vi.fn(async () => ({ until: '' })),
      message: vi.fn(async (id: string) => {
        const m = unified.messages.find((x) => x.id === id)!;
        return { ...structuredClone(m), uid: 9, cc_addresses: [], reply_to: null, in_reply_to: null, thread_references: null, delivery_addresses: [] };
      }),
      messageBcc: vi.fn(async () => []),
      aliases: vi.fn(async () => structuredClone(aliases)),
      contacts: vi.fn(async () => []),
      replyDraft: vi.fn(async () => null),
      send: vi.fn(async () => ({ pendingId: held.pendingId, sendAt: held.sendAt, remainingMs: held.remainingMs })),
      sendStatus: vi.fn(async () => ({ status: 'sent' })),
      cancelSend: vi.fn(async () => ({ cancelled: true })),
      saveDraft: vi.fn(async (req: { accountId: string }) => ({ uid: 77, folder: 'Drafts', accountId: req.accountId })),
      deleteDraft: vi.fn(async () => {}),
      attachmentBase64: vi.fn(async () => 'AAAA'),
      categoryCounts: vi.fn(async () => structuredClone(categoryCounts)),
      setCategory: vi.fn(async () => {}),
      senderCategory: vi.fn(async () => ({ value: '@work.example', updated: 2 })),
    },
  };
});

// jsdom has no ProseMirror to speak of: a contenteditable stands in for Tiptap.
vi.mock('../src/lib/editor', () => ({
  createEditor: (el: HTMLElement, o: { content: string; onUpdate: (html: string) => void }) => {
    const div = document.createElement('div');
    div.contentEditable = 'true';
    div.className = 'tiptap';
    div.innerHTML = o.content;
    div.addEventListener('input', () => o.onUpdate(div.innerHTML));
    el.appendChild(div);
    return {
      setContent: (h: string) => void (div.innerHTML = h),
      getHTML: () => div.innerHTML,
      focus: () => div.focus(),
      destroy: () => div.remove(),
      run() {},
      selectAll() {},
      setLink() {},
      isActive: () => false,
    };
  },
}));

class QuietSocket {
  close() {}
}

let target: HTMLElement;
let app: Record<string, unknown>;

beforeEach(() => {
  vi.stubGlobal('WebSocket', QuietSocket);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  target = document.createElement('div');
  document.body.appendChild(target);
});
afterEach(async () => {
  unmount(app);
  target.remove();
  vi.unstubAllGlobals();
  // Stop every composer's autosave before dropping it, so none fires into the next test.
  const { composers } = await import('../src/lib/composer.svelte');
  for (const c of composers.list) {
    if (c.timer) clearTimeout(c.timer);
    c.timer = null;
  }
  composers.list.splice(0);
  const { toasts } = await import('../src/lib/toasts.svelte');
  toasts.items.splice(0);
  const { selection } = await import('../src/lib/selection.svelte');
  selection.clear();
  const { api } = await import('../src/lib/api');
  vi.mocked(api.messages).mockImplementation(async () => structuredClone(unified) as never);
  vi.mocked(api.folders).mockImplementation(async () => structuredClone(folders) as never);
  vi.mocked(api.message).mockClear();
  vi.mocked(api.send).mockClear();
  vi.mocked(api.bulkRead).mockClear();
  vi.mocked(api.setCategory).mockClear();
  const { messages } = await import('../src/lib/messages.svelte');
  messages.unreadOnly = false;
  // An archive still in its Undo window would hide its rows from the next test.
  messages.flush();
  await settle();
});

const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  flushSync();
};

test('sidebar, list, open and archive', async () => {
  const { default: App } = await import('../src/App.svelte');
  app = mount(App, { target });
  await settle();

  const sidebar = target.querySelector('[data-pane="sidebar"]')!;
  expect(sidebar.textContent).toContain('Personal');
  expect(sidebar.textContent).toContain('Work');

  const rows = target.querySelectorAll('[data-pane="list"] [data-conversation]');
  expect(rows.length).toBe(3);
  expect(rows[0].textContent).toContain('Priya Raman');

  (rows[0] as HTMLElement).click();
  await settle();
  const conv = target.querySelector('[data-pane="conversation"]')!;
  expect(conv.textContent).toContain('Weekend cabin plan');

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
  await settle();
  const keys = [...target.querySelectorAll('[data-pane="list"] [data-conversation]')].map((r) => r.getAttribute('data-conversation'));
  expect(keys).not.toContain('t-cabin');
});

test('starring does not reload the open conversation', async () => {
  const { api } = await import('../src/lib/api');
  const { default: App } = await import('../src/App.svelte');
  app = mount(App, { target });
  await settle();
  (target.querySelector('[data-conversation="t-q2"]') as HTMLElement).click();
  await settle();
  const calls = (api.thread as ReturnType<typeof vi.fn>).mock.calls.length;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', bubbles: true }));
  await settle();
  expect((api.thread as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls);
});

async function start() {
  const { default: App } = await import('../src/App.svelte');
  app = mount(App, { target });
  await settle();
}

// t-q2: the first test archives t-cabin, and the message store keeps it hidden afterwards.
async function openFirst() {
  (target.querySelector('[data-conversation="t-q2"]') as HTMLElement).click();
  await settle();
}

// Undo a held send: the watch stops its countdown and poll, so no timer outlives the test.
async function undoSend() {
  const undo = [...document.querySelectorAll('.toast button')].find((b) => b.textContent === 'Undo') as HTMLElement;
  undo.click();
  await settle();
  expect(target.querySelector('[data-composer]')).not.toBeNull();
}

const press = (key: string, init: KeyboardEventInit = {}, el: EventTarget = document) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));

test('Reply opens an inline composer addressed to the sender', async () => {
  await start();
  await openFirst();
  (target.querySelector('button[aria-label="Reply"]') as HTMLElement).click();
  await settle();
  const c = target.querySelector('[data-pane="conversation"] [data-composer].inline')!;
  expect(c).not.toBeNull();
  expect(c.querySelector('.chip')!.textContent).toContain('Jordan Lee');
  expect((c.querySelector('input[aria-label="Subject"]') as HTMLInputElement).value).toMatch(/^Re: /);
});

test('r and Cmd+Enter reply and send', async () => {
  const { api } = await import('../src/lib/api');
  await start();
  await openFirst();
  press('r');
  await settle();
  await settle();
  const ed = target.querySelector('[data-composer] .tiptap') as HTMLElement;
  expect(ed).not.toBeNull();
  ed.innerHTML = '<p>Thanks!</p>';
  ed.dispatchEvent(new Event('input', { bubbles: true }));
  press('Enter', { metaKey: true }, ed);
  await settle();
  expect(api.send).toHaveBeenCalledTimes(1);
  const req = vi.mocked(api.send).mock.calls[0][0];
  expect(req.to.join(' ')).toContain('jordan@work.example');
  expect(req.undoSeconds).toBe(10);
  expect(req.body).toContain('Thanks!');
  expect(target.querySelector('[data-composer]')).toBeNull();
  expect(document.body.textContent).toContain('Sending… 10s');
  await undoSend();
});

test('Cmd+Enter commits a typed recipient before sending', async () => {
  const { api } = await import('../src/lib/api');
  vi.stubGlobal('confirm', vi.fn(() => true));
  await start();
  press('c');
  await settle();
  const to = target.querySelector('[data-composer] input[role="combobox"]') as HTMLInputElement;
  to.focus();
  to.value = 'a@b.co';
  to.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
  press('Enter', { metaKey: true }, to);
  await settle();
  expect(api.send).toHaveBeenCalledTimes(1);
  expect(vi.mocked(api.send).mock.calls[0][0].to).toEqual(['a@b.co']);
  expect(window.confirm).toHaveBeenCalledWith('Send without a subject?');
  await undoSend();
});

test('a composer is read-only while it is sending', async () => {
  const { api } = await import('../src/lib/api');
  vi.mocked(api.send).mockImplementationOnce(() => new Promise(() => {}));
  await start();
  await openFirst();
  press('r');
  await settle();
  const c = target.querySelector('[data-composer]') as HTMLElement;
  press('Enter', { ctrlKey: true }, c.querySelector('input[aria-label="Subject"]')!);
  await settle();
  const send = [...c.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Sending…') as HTMLButtonElement;
  expect(send).toBeDefined();
  expect(send.disabled).toBe(true);
  expect((c.querySelector('.fields') as HTMLElement & { inert: boolean }).inert).toBe(true);
});

test('c opens a floating composer', async () => {
  await start();
  press('c');
  await settle();
  expect(target.querySelector('[data-compose-dock] [data-composer].floating')).not.toBeNull();
});

// Every row is a saved draft in Personal's Drafts folder.
async function draftsFolder() {
  const { api } = await import('../src/lib/api');
  const personal = '11111111-1111-4111-8111-111111111111';
  vi.mocked(api.folders).mockImplementation(async (id: string) => [
    ...structuredClone(folders).filter((f) => f.account_id === id),
    ...(id === personal
      ? [{ id: 'f4', account_id: personal, path: 'Drafts', name: 'Drafts', delimiter: '/', special_use: '\\Drafts', total_count: 4, unread_count: 4 }]
      : []),
  ] as never);
  vi.mocked(api.messages).mockImplementation(async () => {
    const list = structuredClone(unified);
    for (const m of list.messages) {
      m.folder = 'Drafts';
      m.account_id = personal;
      m.is_read = false;
    }
    return list as never;
  });
  return api;
}

const rowKeys = () => [...target.querySelectorAll('[data-pane="list"] [data-conversation]')].map((r) => r.getAttribute('data-conversation')!);
const pressed = (key: string) => target.querySelector(`[data-conversation="${key}"]`)!.getAttribute('aria-pressed') === 'true';

test('clicking a draft in Drafts highlights it and opens the composer', async () => {
  const api = await draftsFolder();
  await start();
  const key = rowKeys()[1];
  (target.querySelector(`[data-conversation="${key}"]`) as HTMLElement).click();
  await settle();
  expect(pressed(key)).toBe(true);
  expect(target.querySelector('[data-compose-dock] [data-composer].floating')).not.toBeNull();
  expect(target.querySelector('[data-pane="conversation"] h2')).toBeNull();
  expect(api.bulkRead).not.toHaveBeenCalled();
});

test('j in Drafts moves the highlight only; Enter opens the highlighted draft', async () => {
  const api = await draftsFolder();
  const { messages } = await import('../src/lib/messages.svelte');
  await start();
  const keys = rowKeys();
  expect(keys.length).toBeGreaterThan(1);
  press('j');
  await settle();
  expect(pressed(keys[0])).toBe(true);
  press('j');
  await settle();
  expect(pressed(keys[1])).toBe(true);
  expect(pressed(keys[0])).toBe(false);
  expect(target.querySelector('[data-composer]')).toBeNull();
  expect(api.message).not.toHaveBeenCalled();
  press('Enter');
  await settle();
  const id = messages.conversations.find((c) => c.key === keys[1])!.latest.id;
  expect(api.message).toHaveBeenCalledWith(id);
  expect(target.querySelector('[data-compose-dock] [data-composer].floating')).not.toBeNull();
  expect(target.querySelector('[data-pane="conversation"] h2')).toBeNull();
  expect(api.bulkRead).not.toHaveBeenCalled();
});

test('New message in the list header opens a floating composer', async () => {
  await start();
  const btn = target.querySelector('[data-pane="list"] button[aria-label="New message"]') as HTMLElement;
  expect(btn.getAttribute('title')).toBe('New message (c)');
  btn.click();
  await settle();
  expect(target.querySelector('[data-compose-dock] [data-composer].floating')).not.toBeNull();
});

const touch = (el: Element, type: string, x: number) => {
  const e = new Event(type, { bubbles: true }) as Event & Record<string, unknown>;
  e.touches = [{ clientX: x }];
  e.changedTouches = [{ clientX: x }];
  el.dispatchEvent(e);
  flushSync();
};

test('an edge swipe inside a composer does not leave the conversation', async () => {
  const { ui } = await import('../src/lib/ui.svelte');
  await start();
  await openFirst();
  press('r');
  await settle();
  const inComposer = target.querySelector('[data-pane="conversation"] [data-composer] input[aria-label="Subject"]')!;
  touch(inComposer, 'touchstart', 10);
  touch(inComposer, 'touchend', 200);
  expect(ui.view).toBe('conversation');
  // The same swipe on the thread itself does go back.
  const h2 = target.querySelector('[data-pane="conversation"] h2')!;
  touch(h2, 'touchstart', 10);
  touch(h2, 'touchend', 200);
  expect(ui.view).toBe('list');
});

test('a refused send keeps focus where it was', async () => {
  await start();
  press('c');
  await settle();
  const to = target.querySelector('[data-composer] input[role="combobox"]') as HTMLInputElement;
  to.focus();
  to.value = 'bad';
  to.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
  press('Enter', { metaKey: true }, to);
  await settle();
  expect(target.querySelector('[data-composer] .error')!.textContent).toBe('Fix the address "bad".');
  expect(document.activeElement).toBe(to);
});

test('Esc closes the composer', async () => {
  const { ui } = await import('../src/lib/ui.svelte');
  await start();
  await openFirst();
  press('c');
  await settle();
  const cc = [...target.querySelectorAll('[data-compose-dock] [data-composer] button')].find((b) => b.textContent === 'Cc') as HTMLElement;
  cc.focus();
  press('Escape', {}, cc);
  await settle();
  expect(target.querySelector('[data-composer]')).toBeNull();
  expect(ui.view).toBe('conversation');
});

test('list keys are inert while typing in a composer', async () => {
  const { selection } = await import('../src/lib/selection.svelte');
  await start();
  await openFirst();
  const opened = selection.opened;
  press('c');
  await settle();
  // A button, not a text field: only the [data-composer] rule keeps these from acting.
  const cc = [...target.querySelectorAll('[data-compose-dock] [data-composer] button')].find((b) => b.textContent === 'Cc') as HTMLElement;
  cc.focus();
  press('j', {}, cc);
  press('r', {}, cc);
  await settle();
  expect(selection.opened).toBe(opened);
  expect(target.querySelector('[data-composer].inline')).toBeNull();
  expect(target.querySelector('[data-compose-dock] [data-composer]')).not.toBeNull();
});

const lastList = async () => {
  const { api } = await import('../src/lib/api');
  return vi.mocked(api.messages).mock.calls.at(-1)![0];
};
const tabs = () => [...target.querySelectorAll('[data-category]')].map((b) => b.textContent!.replace(/\s+/g, ' ').trim());

test('inbox shows category tabs with counts', async () => {
  const { default: App } = await import('../src/App.svelte');
  app = mount(App, { target });
  await settle();
  expect(tabs()).toEqual(['Today', 'Primary 12573', 'Newsletters 23758', 'Automated 7399', 'Promotions 51']);
  expect(target.querySelector('[data-category="primary"]')!.getAttribute('aria-pressed')).toBe('true');
});

test('clicking a tab reloads that category', async () => {
  const { default: App } = await import('../src/App.svelte');
  app = mount(App, { target });
  await settle();
  (target.querySelector('[data-category="newsletter"]') as HTMLElement).click();
  await settle();
  expect((await lastList()).category).toBe('newsletter');
  expect(target.querySelector('[data-category="newsletter"]')!.getAttribute('aria-pressed')).toBe('true');
});

test('unread only toggles the list request', async () => {
  const { default: App } = await import('../src/App.svelte');
  app = mount(App, { target });
  await settle();
  const toggle = target.querySelector('[data-unread-only]') as HTMLElement;
  toggle.click();
  await settle();
  expect((await lastList()).unreadOnly).toBe(true);
  expect(toggle.getAttribute('aria-pressed')).toBe('true');
  toggle.click();
  await settle();
  expect((await lastList()).unreadOnly).toBe(false);
});

test('no tabs in another folder or during a search', async () => {
  const { default: App } = await import('../src/App.svelte');
  app = mount(App, { target });
  await settle();
  const archive = [...target.querySelectorAll('[data-pane="sidebar"] button')].find((b) => b.textContent!.includes('Archive')) as HTMLElement;
  archive.click();
  await settle();
  expect(tabs()).toEqual([]);
  expect(target.querySelector('[data-unread-only]')).not.toBeNull();
  const { messages } = await import('../src/lib/messages.svelte');
  await messages.open({ folder: 'INBOX' });
  await messages.search('cabin');
  await settle();
  expect(tabs()).toEqual([]);
  expect(target.querySelector('[data-unread-only]')).toBeNull();
});

test('l opens Categorize; a choice moves the conversation', async () => {
  const { api } = await import('../src/lib/api');
  const { default: App } = await import('../src/App.svelte');
  app = mount(App, { target });
  await settle();
  (target.querySelector('[data-conversation="t-q2"]') as HTMLElement).click();
  await settle();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true }));
  await settle();
  const menu = target.querySelector('[data-menu="categorize"]')!;
  expect(menu.textContent).not.toContain('Primary');
  expect(menu.textContent).toContain('Newsletters');
  expect(menu.textContent).toContain('Always from jordan@work.example');
  expect(menu.textContent).toContain('Always from @work.example');
  (menu.querySelector('[data-move="newsletter:conversation"]') as HTMLElement).click();
  await settle();
  expect(vi.mocked(api.setCategory).mock.calls.map((c) => c[1])).toEqual(['newsletter']);
  const keys = [...target.querySelectorAll('[data-pane="list"] [data-conversation]')].map((r) => r.getAttribute('data-conversation'));
  expect(keys).not.toContain('t-q2');
});

test('the Categorize menu works from the keyboard', async () => {
  const { api } = await import('../src/lib/api');
  const { default: App } = await import('../src/App.svelte');
  app = mount(App, { target });
  await settle();
  (target.querySelector('[data-conversation="t-q2"]') as HTMLElement).click();
  await settle();
  const key = (k: string, el: Element = document.activeElement ?? document.body) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    flushSync();
  };
  key('l', document.body);
  await settle();
  const items = () => [...target.querySelectorAll('[data-menu="categorize"] [role="menuitem"]')];
  expect(document.activeElement).toBe(items()[0]);
  key('ArrowDown');
  expect(document.activeElement).toBe(items()[1]);
  key('ArrowUp');
  key('ArrowUp');
  expect(document.activeElement).toBe(items().at(-1));
  // Escape closes the menu and leaves the conversation open.
  key('Escape');
  await settle();
  expect(target.querySelector('[data-menu="categorize"]')).toBeNull();
  expect(target.querySelector('[data-pane="conversation"]')!.textContent).toContain('Q2 launch plan');
  // Enter on an item picks it, without the list's Enter (open) taking the key.
  key('l', document.body);
  await settle();
  (items()[0] as HTMLElement).focus();
  key('Enter');
  (document.activeElement as HTMLElement).click();
  await settle();
  expect(vi.mocked(api.setCategory)).toHaveBeenCalled();
});

test('moving to another conversation closes the Categorize menu', async () => {
  const { default: App } = await import('../src/App.svelte');
  app = mount(App, { target });
  await settle();
  (target.querySelector('[data-conversation="t-q2"]') as HTMLElement).click();
  await settle();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true }));
  await settle();
  expect(target.querySelector('[data-menu="categorize"]')).not.toBeNull();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }));
  await settle();
  expect(target.querySelector('[data-menu="categorize"]')).toBeNull();
});

// Today judges mail from the last 7 days of the fixtures' dates.
const todayClock = () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
};

const openToday = async () => {
  const { default: App } = await import('../src/App.svelte');
  app = mount(App, { target });
  await settle();
  (target.querySelector('[data-category="today"]') as HTMLElement).click();
  for (let i = 0; i < 5; i++) await settle();
};

test('no Today tab when AI is off', async () => {
  const { api } = await import('../src/lib/api');
  vi.mocked(api.aiStatus).mockResolvedValueOnce({ enabled: false });
  const { default: App } = await import('../src/App.svelte');
  app = mount(App, { target });
  await settle();
  expect(tabs()[0]).toBe('Primary 12573');
  const { session } = await import('../src/lib/session.svelte');
  session.aiEnabled = true;
});

test('Today tab shows the briefing, groups and reasons', async () => {
  todayClock();
  try {
    await openToday();
    expect(target.querySelector('[data-category="today"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(tabs()[0]).toBe('Today 2');
    expect(target.querySelector('[data-today-briefing]')!.textContent).toContain('Priya is waiting on you');
    expect([...target.querySelectorAll('[data-today-group]')].map((h) => h.textContent!.trim())).toEqual(['Reply', 'Deadline']);
    const rows = [...target.querySelectorAll('[data-conversation]')];
    expect(rows.map((r) => r.getAttribute('data-conversation'))).toEqual(['t-cabin', 't-q2']);
    expect(rows[0].textContent).toContain('Asks who brings the kayaks');
    expect(rows[1].textContent).toContain('Due Fri 18 Dec · Wants the Q2 numbers');
  } finally {
    vi.useRealTimers();
  }
});

// Last of the Today tests: Done is kept for the session (in memory under jsdom).
test('y marks the opened Today item done', async () => {
  todayClock();
  try {
    await openToday();
    (target.querySelector('[data-conversation="t-cabin"]') as HTMLElement).click();
    await settle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'y' }));
    await settle();
    expect([...target.querySelectorAll('[data-conversation]')].map((r) => r.getAttribute('data-conversation'))).toEqual(['t-q2']);
    const { toasts } = await import('../src/lib/toasts.svelte');
    expect(toasts.items.at(-1)?.text).toBe('Marked done');
  } finally {
    vi.useRealTimers();
  }
});
