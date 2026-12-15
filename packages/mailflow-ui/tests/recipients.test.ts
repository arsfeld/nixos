import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import RecipientField from '../src/components/RecipientField.svelte';
import { api } from '../src/lib/api';

vi.mock('../src/lib/api', async (orig) => {
  const real = await orig<typeof import('../src/lib/api')>();
  return { ...real, api: { contacts: vi.fn(async () => []) } };
});

const contacts = vi.mocked(api.contacts);
let target: HTMLElement;
let comp: Record<string, unknown>;
let onchange: ReturnType<typeof vi.fn<(values: string[]) => void>>;

function setup(values: string[] = []) {
  onchange = vi.fn<(values: string[]) => void>();
  target = document.createElement('div');
  document.body.append(target);
  comp = mount(RecipientField, { target, props: { label: 'To', values, onchange } });
  flushSync();
}
const input = () => target.querySelector('input')!;
function type(text: string) {
  input().value = text;
  input().dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}
function key(k: string, init: KeyboardEventInit = {}) {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  input().dispatchEvent(e);
  flushSync();
  return e;
}
const settle = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  flushSync();
};

beforeEach(() => {
  vi.useFakeTimers();
  contacts.mockReset();
  contacts.mockResolvedValue([]);
});
afterEach(() => {
  unmount(comp);
  target.remove();
  vi.useRealTimers();
});

test('typing a comma makes a chip', () => {
  setup();
  type('a@b.co,');
  expect(onchange).toHaveBeenCalledWith(['a@b.co']);
  expect(input().value).toBe('');
});

test('pasting a list makes chips', () => {
  setup();
  const e = new Event('paste', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
  e.clipboardData = { getData: () => 'Priya <p@x.com>, q@x.com' };
  input().dispatchEvent(e);
  flushSync();
  expect(onchange).toHaveBeenCalledWith(['Priya <p@x.com>', 'q@x.com']);
});

test('searches from two characters after 150 ms', async () => {
  setup();
  type('p');
  await settle(300);
  expect(contacts).not.toHaveBeenCalled();
  type('pr');
  await settle(149);
  expect(contacts).not.toHaveBeenCalled();
  await settle(1);
  expect(contacts).toHaveBeenCalledTimes(1);
  expect(contacts).toHaveBeenCalledWith('pr');
});

test('stale answers are dropped', async () => {
  setup();
  let resolvePr!: (c: { name: string | null; email: string }[]) => void;
  contacts.mockImplementation((q: string) =>
    q === 'pr'
      ? new Promise((r) => { resolvePr = r; })
      : Promise.resolve([{ name: 'Pri', email: 'pri@x.com' }]),
  );
  type('pr');
  await settle(150);
  type('pri');
  await settle(150);
  resolvePr([{ name: 'Old', email: 'old@x.com' }]);
  await settle(0);
  const opts = [...target.querySelectorAll('[role=option]')].map((o) => o.textContent);
  expect(opts.length).toBe(1);
  expect(opts[0]).toContain('pri@x.com');
});

async function withSuggestion() {
  setup();
  contacts.mockResolvedValue([{ name: 'Priya Shah', email: 'priya@example.com' }]);
  type('pr');
  await settle(150);
  expect(target.querySelector('[role=listbox] [role=option]')).not.toBeNull();
}

test('picking a suggestion with ArrowDown + Enter', async () => {
  await withSuggestion();
  key('ArrowDown');
  expect(target.querySelector('[role=option]')!.getAttribute('aria-selected')).toBe('true');
  key('Enter');
  expect(onchange).toHaveBeenCalledWith(['Priya Shah <priya@example.com>']);
});

test('Tab picks a suggestion', async () => {
  await withSuggestion();
  key('ArrowDown');
  const e = key('Tab');
  expect(onchange).toHaveBeenCalledWith(['Priya Shah <priya@example.com>']);
  expect(e.defaultPrevented).toBe(true);
});

test('Tab with nothing highlighted keeps the typed address, not the first suggestion', async () => {
  setup();
  contacts.mockResolvedValue([{ name: 'Priya Shah', email: 'priya@example.com' }]);
  type('pr@x.co');
  await settle(150);
  expect(target.querySelector('[role=option]')).not.toBeNull();
  const e = key('Tab');
  expect(onchange).toHaveBeenCalledWith(['pr@x.co']);
  expect(e.defaultPrevented).toBe(false);
});

test('Shift+Tab never picks a suggestion', async () => {
  await withSuggestion();
  key('ArrowDown');
  const e = key('Tab', { shiftKey: true });
  expect(onchange).not.toHaveBeenCalledWith(['Priya Shah <priya@example.com>']);
  expect(e.defaultPrevented).toBe(false);
});

test('Enter during IME composition is ignored', () => {
  setup();
  type('a@b.co');
  const e = key('Enter', { isComposing: true });
  expect(onchange).not.toHaveBeenCalled();
  expect(e.defaultPrevented).toBe(false);
});

test('duplicate values and suggestions render once', async () => {
  setup(['a@b.co', 'a@b.co']);
  expect(target.querySelectorAll('.chip').length).toBe(1);
  contacts.mockResolvedValue([
    { name: 'Noah', email: 'noah@x.com' },
    { name: 'Noah K', email: 'NOAH@x.com' },
  ]);
  type('no');
  await settle(150);
  expect(target.querySelectorAll('[role=option]').length).toBe(1);
});

test('Esc closes the list and is consumed only then', async () => {
  await withSuggestion();
  const outer = vi.fn();
  // Svelte delegates keydown at the mount target, so an outer handler lives above it.
  document.body.addEventListener('keydown', outer);
  key('Escape');
  expect(target.querySelector('[role=option]')).toBeNull();
  expect(outer).not.toHaveBeenCalled();
  key('Escape');
  expect(outer).toHaveBeenCalledTimes(1);
  document.body.removeEventListener('keydown', outer);
});

test('Cmd+Enter is not consumed', () => {
  setup();
  type('a@b.co');
  const outer = vi.fn();
  document.body.addEventListener('keydown', outer);
  key('Enter', { metaKey: true });
  expect(outer).toHaveBeenCalledTimes(1);
  expect(onchange).not.toHaveBeenCalled();
  document.body.removeEventListener('keydown', outer);
});

test('Backspace in an empty field removes the last chip', () => {
  setup(['a@b.co', 'c@d.co']);
  key('Backspace');
  expect(onchange).toHaveBeenCalledWith(['a@b.co']);
});

test('an invalid address is kept, marked invalid', () => {
  setup();
  type('bad@');
  key('Enter');
  expect(onchange).toHaveBeenCalledWith(['bad@']);
  unmount(comp);
  target.remove();
  setup(['bad@']);
  expect(target.querySelector('.chip')!.classList.contains('invalid')).toBe(true);
});

test('chips show the name, title holds the full value, remove works', () => {
  setup(['Priya <p@x.com>']);
  const chip = target.querySelector('.chip')!;
  expect(chip.textContent).toContain('Priya');
  expect(chip.getAttribute('title')).toBe('Priya <p@x.com>');
  (target.querySelector('button[aria-label="Remove Priya"]') as HTMLElement).click();
  expect(onchange).toHaveBeenCalledWith([]);
});

test('duplicates are not added; blur keeps leftover text', () => {
  setup(['a@b.co']);
  type('A@B.co,');
  expect(onchange).not.toHaveBeenCalled();
  type('z@y.com');
  input().dispatchEvent(new FocusEvent('blur'));
  expect(onchange).toHaveBeenCalledWith(['a@b.co', 'z@y.com']);
});
