import { describe, expect, it } from 'vitest';
import { host, safeUrl, sourcesOf, stepLabel, stepResult } from './steps';
import type { Step } from './types';

const step = (over: Partial<Step> = {}): Step => ({
  tool: 'web_search', query: 'alpha', done: true, count: null, error: null, sources: [], ...over,
});

describe('a step', () => {
  it('reads as doing, then done', () => {
    expect(stepLabel(step({ done: false }))).toBe('Searching the web: alpha');
    expect(stepLabel(step())).toBe('Searched the web: alpha');
    expect(stepLabel(step({ tool: 'recent_views', query: null }))).toBe('Read your recent views');
    expect(stepLabel(step({ tool: 'brand_new', query: null }))).toBe('brand_new');
  });
  it('says what came of it', () => {
    expect(stepResult(step({ done: false }))).toBeNull();
    expect(stepResult(step({ error: 'down' }))).toBe('failed');
    expect(stepResult(step({ count: 0 }))).toBe('nothing found');
    expect(stepResult(step({ count: 1 }))).toBe('1 result');
    expect(stepResult(step({ sources: [{ title: 'a', url: 'https://a.example' }] }))).toBe('1 page');
    expect(stepResult(step())).toBeNull();
  });
});

describe('sources', () => {
  it('are listed once, web addresses only', () => {
    const a = { title: 'a', url: 'https://www.a.example/x' };
    const bad = { title: 'b', url: 'javascript:alert(1)' };
    expect(sourcesOf([step({ sources: [a, bad] }), step({ sources: [a] })])).toEqual([a]);
    expect(host(a.url)).toBe('a.example');
  });
  it('refuse anything but http and https', () => {
    for (const u of ['javascript:alert(1)', 'data:text/html,x', '/relative', 'nonsense']) expect(safeUrl(u)).toBeNull();
    expect(safeUrl('https://a.example')).toBe('https://a.example/');
  });
});
