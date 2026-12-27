import { expect, test } from 'vitest';
import { ago, age, baseDisk, bits, bytes, group, percentUsed, span } from './format';
import type { Pool, Service } from './types';

test('sizes', () => {
  expect(bytes(14000519643136)).toBe('14.0 TB');
  expect(bytes(0)).toBe('0 B');
  expect(bytes(493855514112)).toBe('494 GB');
  expect(bits(13_089_766)).toBe('13.1 Mbit/s');
});
test('times', () => {
  expect(span(59)).toBe('59 s');
  expect(span(47 * 3600)).toBe('47 h');
  expect(span(26 * 86400)).toBe('26 days');
  expect(ago(100, 130)).toBe('just now');
  expect(age(57713)).toBe('6.6 years');
});
test('percent counts as df does, without root-only space', () => {
  expect(percentUsed({ total: 120, used: 90, avail: 10 } as Pool)).toBe(90);
});
test('base disks', () => {
  expect(['sda3', 'sdc', 'nvme0n1p2'].map(baseDisk)).toEqual(['sda', 'sdc', 'nvme0']);
});
test('groups filter by every word and keep the order', () => {
  const s = (title: string, category: string) => ({ name: title.toLowerCase(), title, category }) as Service;
  const all = [s('qdrant', 'Background'), s('Zed', 'Other'), s('Plex', 'Media'), s('Jellyfin', 'Media')];
  expect(group(all, '').map(([c, l]) => [c, l.map((x) => x.title)])).toEqual([
    ['Media', ['Jellyfin', 'Plex']],
    ['Other', ['Zed']],
    ['Background', ['qdrant']],
  ]);
  expect(group(all, 'media ple').flatMap(([, l]) => l.map((x) => x.title))).toEqual(['Plex']);
});
