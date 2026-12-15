import { expect, test } from 'vitest';
import { Selection } from '../src/lib/selection.svelte';

const order = ['a', 'b', 'c', 'd', 'e'];
const none = { shift: false, meta: false };

test('a plain click selects one', () => {
  const s = new Selection();
  s.click('b', none, order);
  s.click('d', none, order);
  expect([...s.selected]).toEqual(['d']);
});

test('meta toggles', () => {
  const s = new Selection();
  s.click('b', none, order);
  s.click('d', { shift: false, meta: true }, order);
  s.click('b', { shift: false, meta: true }, order);
  expect([...s.selected]).toEqual(['d']);
});

test('shift selects the range from the last plain click', () => {
  const s = new Selection();
  s.click('d', none, order);
  s.click('b', { shift: true, meta: false }, order);
  expect([...s.selected].sort()).toEqual(['b', 'c', 'd']);
});

test('open selects and opens', () => {
  const s = new Selection();
  s.open('c');
  expect(s.opened).toBe('c');
  expect([...s.selected]).toEqual(['c']);
  s.clear();
  expect(s.opened).toBeNull();
  expect(s.selected.size).toBe(0);
});
