import type { Section } from './types';

export type LibraryTab = 'watchlist' | 'played' | 'liked' | 'disliked';
export type ActivityTab = 'jobs' | 'grabs' | 'autotag';

export type Route =
  | { view: 'daily' }
  | { view: 'browse'; source: Section }
  | { view: 'search'; q: string }
  | { view: 'library'; tab: LibraryTab }
  | { view: 'activity'; tab: ActivityTab }
  | { view: 'assistant'; id: number | null };

export const SOURCES: [Section, string, string][] = [
  ['video', '/browse/tracker', 'Tracker'],
  ['indexers', '/browse/indexers', 'Indexers'],
  ['albums', '/browse/albums', 'Albums'],
  ['games', '/browse/games', 'Games'],
];
export const LIBRARY: [LibraryTab, string, string][] = [
  ['watchlist', '/library/watchlist', 'Watchlist'],
  ['played', '/library/played', 'Recently played'],
  ['liked', '/library/liked', 'Liked'],
  ['disliked', '/library/disliked', 'Disliked'],
];
export const ACTIVITY: [ActivityTab, string, string][] = [
  ['jobs', '/activity/jobs', 'Jobs'],
  ['grabs', '/activity/grabs', 'Grabs'],
  ['autotag', '/activity/autotag', 'Auto-tag'],
];
export const searchUrl = (q: string) => '/browse/search?q=' + encodeURIComponent(q);

/** The page each section opens on, and where the pages from before the sections went. */
const MOVED: Record<string, string> = {
  '/browse': '/browse/tracker',
  '/library': '/library/watchlist',
  '/activity': '/activity/jobs',
  '/tracker': '/browse/tracker',
  '/indexers': '/browse/indexers',
  '/albums': '/browse/albums',
  '/games': '/browse/games',
  '/search': '/browse/search',
  '/watchlist': '/library/watchlist',
  '/votes': '/library/played',
  '/jobs': '/activity/jobs',
  '/grabs': '/activity/grabs',
  '/autotag': '/activity/autotag',
};

/** The path a path has moved to; itself when it has not. */
export const canonical = (path: string): string => MOVED[path] ?? path;

/** The view for a URL; anything unknown is For you. */
export function parse(raw: string, search: string): Route {
  const path = canonical(raw);
  if (path === '/assistant' || path.startsWith('/assistant/')) {
    const n = Number(path.slice('/assistant/'.length));
    return { view: 'assistant', id: Number.isInteger(n) && n > 0 ? n : null };
  }
  if (path === '/browse/search') {
    const q = new URLSearchParams(search).get('q')?.trim() ?? '';
    return q ? { view: 'search', q } : { view: 'browse', source: 'video' };
  }
  const source = SOURCES.find(([, url]) => url === path);
  if (source) return { view: 'browse', source: source[0] };
  const library = LIBRARY.find(([, url]) => url === path);
  if (library) return { view: 'library', tab: library[0] };
  const activity = ACTIVITY.find(([, url]) => url === path);
  if (activity) return { view: 'activity', tab: activity[0] };
  return { view: 'daily' };
}

/** Which of the five pages a view belongs to. */
export const pageOf = (r: Route) => (r.view === 'search' ? 'browse' : r.view);

const name = <T,>(rows: [T, string, string][], key: T) => rows.find(([k]) => k === key)?.[2] ?? '';

/** The page in words: the document's title, and what the assistant is told. */
export function describe(r: Route): string {
  switch (r.view) {
    case 'daily':
      return 'For you';
    case 'browse':
      return `Browse › ${name(SOURCES, r.source)}`;
    case 'search':
      return `Search results for “${r.q}”`;
    case 'library':
      return `Library › ${name(LIBRARY, r.tab)}`;
    case 'activity':
      return `Activity › ${name(ACTIVITY, r.tab)}`;
    case 'assistant':
      return 'Assistant';
  }
}
