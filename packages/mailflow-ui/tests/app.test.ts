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

vi.mock('../src/lib/api', async (orig) => {
  const real = await orig<typeof import('../src/lib/api')>();
  return {
    ...real,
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
  const { composers } = await import('../src/lib/composer.svelte');
  composers.list.splice(0);
  const { selection } = await import('../src/lib/selection.svelte');
  selection.clear();
  const { api } = await import('../src/lib/api');
  vi.mocked(api.messages).mockImplementation(async () => structuredClone(unified) as never);
  vi.mocked(api.send).mockClear();
  vi.mocked(api.bulkRead).mockClear();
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

test('opening a draft in Drafts opens the composer', async () => {
  const { api } = await import('../src/lib/api');
  const personal = '11111111-1111-4111-8111-111111111111';
  vi.mocked(api.folders).mockImplementation(async (id: string) => [
    ...structuredClone(folders).filter((f) => f.account_id === id),
    { id: 'f4', account_id: personal, path: 'Drafts', name: 'Drafts', delimiter: '/', special_use: '\\Drafts', total_count: 1, unread_count: 1 },
  ] as never);
  vi.mocked(api.messages).mockImplementation(async () => {
    const list = structuredClone(unified);
    const d = list.messages.find((m) => m.id.endsWith('05'))!;
    d.folder = 'Drafts';
    d.is_read = false;
    return list as never;
  });
  await start();
  (target.querySelector('[data-conversation="aaaaaaaa-0000-4000-8000-000000000005"]') as HTMLElement).click();
  await settle();
  expect(target.querySelector('[data-compose-dock] [data-composer].floating')).not.toBeNull();
  expect(target.querySelector('[data-pane="conversation"] h2')).toBeNull();
  expect(api.bulkRead).not.toHaveBeenCalled();
  vi.mocked(api.folders).mockImplementation(async () => structuredClone(folders) as never);
});

test('list keys are inert while typing in a composer', async () => {
  const { selection } = await import('../src/lib/selection.svelte');
  await start();
  await openFirst();
  const opened = selection.opened;
  press('c');
  await settle();
  const subject = target.querySelector('[data-compose-dock] input[aria-label="Subject"]') as HTMLInputElement;
  subject.focus();
  press('j', {}, subject);
  await settle();
  expect(selection.opened).toBe(opened);
  expect(target.querySelector('[data-compose-dock] [data-composer]')).not.toBeNull();
});
