import { describe, expect, it } from 'vitest';
import { age, alsoLabel, day, duration, filesLabel, freshShort, isFresh, mediaLabel, size } from './format';

describe('format', () => {
  it('names another release of a card\'s scene', () => {
    const a = { id: 2, source: 'Indexer A', seeders: 42, size: 0, quality: '1080p', link: null, state: '' as const };
    expect(alsoLabel(a)).toBe('Indexer A · 42 seeders · 1080p');
    expect(alsoLabel({ ...a, source: null, seeders: 3, quality: null })).toBe('Tracker · 3 seeders');
  });

  it('counts an album\'s files', () => {
    expect(filesLabel(1)).toBe('1 file');
    expect(filesLabel(3)).toBe('3 files');
    expect(filesLabel(0)).toBe('0 files');
  });

  it('counts an album\'s videos and images', () => {
    expect(mediaLabel(12, 3)).toBe('12 videos · 3 images');
    expect(mediaLabel(1, 1)).toBe('1 video · 1 image');
    expect(mediaLabel(2, 0)).toBe('2 videos');
    expect(mediaLabel(1, null)).toBe('1 video');
  });

  it('sizes in binary units', () => {
    expect(size(512)).toBe('512 B');
    expect(size(2048)).toBe('2.0 KB');
    expect(size(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(size(3.5 * 1024 ** 3)).toBe('3.5 GB');
  });
  it('ages in minutes then hours', () => {
    expect(age(0, 100)).toBe('never');
    expect(age(1000, 1000 + 59 * 60)).toBe('59 min ago');
    expect(age(1000, 1000 + 125 * 60)).toBe('2 h ago');
    expect(age(2000, 1000)).toBe('0 min ago');
    expect(freshShort(1000, 1000 + 5 * 60)).toBe('5m');
    expect(freshShort(1000, 1000 + 3 * 3600)).toBe('3h');
  });
  it('is fresh under a day', () => {
    expect(isFresh(1000, 1000 + 86399)).toBe(true);
    expect(isFresh(1000, 1000 + 86400)).toBe(false);
  });
  it('dates in UTC', () => {
    expect(day(1793501999)).toBe('2026-11-01');
  });
  it('durations', () => {
    expect(duration(42)).toBe('42s');
    expect(duration(125)).toBe('2m 5s');
    expect(duration(3 * 3600 + 7 * 60)).toBe('3h 7m');
  });
});
