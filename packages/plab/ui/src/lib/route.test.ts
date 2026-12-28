import { expect, it } from 'vitest';
import { ACTIVITY, LIBRARY, SOURCES, canonical, describe as words, pageOf, parse, searchUrl } from './route';

it('maps every section page to its view', () => {
  expect(parse('/', '')).toEqual({ view: 'daily' });
  for (const [source, url] of SOURCES) expect(parse(url, '')).toEqual({ view: 'browse', source });
  for (const [tab, url] of LIBRARY) expect(parse(url, '')).toEqual({ view: 'library', tab });
  for (const [tab, url] of ACTIVITY) expect(parse(url, '')).toEqual({ view: 'activity', tab });
  expect(parse('/nowhere', '')).toEqual({ view: 'daily' });
});

it('opens a section on its first page', () => {
  expect(parse('/browse', '')).toEqual({ view: 'browse', source: 'video' });
  expect(parse('/library', '')).toEqual({ view: 'library', tab: 'watchlist' });
  expect(parse('/activity', '')).toEqual({ view: 'activity', tab: 'jobs' });
});

it('sends every old address to its new one', () => {
  const moved: [string, string][] = [
    ['/tracker', '/browse/tracker'],
    ['/indexers', '/browse/indexers'],
    ['/albums', '/browse/albums'],
    ['/games', '/browse/games'],
    ['/search', '/browse/search'],
    ['/watchlist', '/library/watchlist'],
    ['/votes', '/library/played'],
    ['/jobs', '/activity/jobs'],
    ['/grabs', '/activity/grabs'],
    ['/autotag', '/activity/autotag'],
  ];
  for (const [from, to] of moved) expect(canonical(from)).toBe(to);
  expect(canonical('/assistant/4')).toBe('/assistant/4');
  expect(canonical('/')).toBe('/');
});

it('parses a search, old address or new', () => {
  expect(parse('/search', '?q=%20alpha%20')).toEqual({ view: 'search', q: 'alpha' });
  expect(parse('/browse/search', '?q=')).toEqual({ view: 'browse', source: 'video' });
  const u = new URL(searchUrl('a & b'), 'http://x');
  expect(parse(u.pathname, u.search)).toEqual({ view: 'search', q: 'a & b' });
});

it('parses the assistant routes', () => {
  expect(parse('/assistant', '')).toEqual({ view: 'assistant', id: null });
  expect(parse('/assistant/12', '')).toEqual({ view: 'assistant', id: 12 });
  expect(parse('/assistant/x', '')).toEqual({ view: 'assistant', id: null });
});

it('names a page', () => {
  expect(words({ view: 'library', tab: 'liked' })).toBe('Library › Liked');
  expect(words({ view: 'search', q: 'x' })).toBe('Search results for “x”');
  expect(pageOf({ view: 'search', q: 'x' })).toBe('browse');
});
