import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import accounts from './fixtures/accounts.json';
import folders from './fixtures/folders.json';
import me from './fixtures/me.json';
import unified from './fixtures/messages-unified.json';
import thread from './fixtures/thread.json';
import body from './fixtures/body.json';
import counts from './fixtures/unread-counts.json';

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
    },
  };
});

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
afterEach(() => {
  unmount(app);
  target.remove();
  vi.unstubAllGlobals();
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
