import { describe, expect, it } from 'vitest';
import { clickStar, clock, stars, transcodeAt } from './stashplay';

describe('stars', () => {
  it('maps rating100 to five stars', () => {
    expect(stars(null)).toBe(0);
    expect(stars(20)).toBe(1);
    expect(stars(80)).toBe(4);
    expect(stars(100)).toBe(5);
    expect(stars(1)).toBe(1);
    expect(stars(55)).toBe(3);
  });

  it('clicking the current star clears it', () => {
    expect(clickStar(null, 3)).toBe(60);
    expect(clickStar(60, 3)).toBe(null);
    expect(clickStar(60, 5)).toBe(100);
    expect(clickStar(55, 3)).toBe(null);
  });
});

describe('transcodeAt', () => {
  const url = 'https://s/scene/1/stream.mp4?resolution=ORIGINAL';
  it('appends whole seconds from one second on', () => {
    expect(transcodeAt(url, 0)).toBe(url);
    expect(transcodeAt(url, 0.5)).toBe(url);
    expect(transcodeAt(url, 61.9)).toBe(`${url}&start=61`);
  });
});

describe('clock', () => {
  it('formats minutes and hours', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(65.4)).toBe('1:05');
    expect(clock(3725)).toBe('1:02:05');
  });
});
