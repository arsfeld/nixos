import { expect, test } from 'vitest';
import { keyToAction } from '../src/lib/keys';

const ev = (key: string, extra: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; target: EventTarget | null }> = {}) => ({
  key, ctrlKey: false, metaKey: false, altKey: false, target: document.body, ...extra,
});

test('maps the documented keys', () => {
  const map: Record<string, string> = { j: 'next', k: 'prev', ArrowDown: 'next', ArrowUp: 'prev', e: 'archive', '#': 'delete', s: 'star', u: 'toggleUnread', '/': 'search', Enter: 'open', Escape: 'back', c: 'compose', r: 'reply', a: 'replyAll', f: 'forward', l: 'categorize', y: 'done' };
  for (const [key, action] of Object.entries(map)) expect(keyToAction(ev(key))).toBe(action);
  expect(keyToAction(ev('x'))).toBeNull();
});

test('modifiers turn keys off', () => {
  expect(keyToAction(ev('e', { ctrlKey: true }))).toBeNull();
  expect(keyToAction(ev('e', { metaKey: true }))).toBeNull();
  expect(keyToAction(ev('e', { altKey: true }))).toBeNull();
});

test('typing in a field is left alone except Escape', () => {
  const input = document.createElement('input');
  const area = document.createElement('textarea');
  const select = document.createElement('select');
  const editable = document.createElement('div');
  editable.contentEditable = 'true';
  for (const target of [input, area, select, editable]) {
    expect(keyToAction(ev('e', { target }))).toBeNull();
    expect(keyToAction(ev('Enter', { target }))).toBeNull();
    expect(keyToAction(ev('ArrowDown', { target }))).toBeNull();
    expect(keyToAction(ev('Escape', { target }))).toBe('back');
  }
});

test('keys inside a composer are left to it', () => {
  const composer = document.createElement('div');
  composer.setAttribute('data-composer', '');
  const button = document.createElement('button');
  composer.appendChild(button);
  document.body.appendChild(composer);
  try {
    for (const key of ['Escape', 'j', 'c']) expect(keyToAction(ev(key, { target: button }))).toBeNull();
  } finally {
    composer.remove();
  }
});
