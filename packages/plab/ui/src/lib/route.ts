import type { Section } from './types';

export type Route =
  | { view: Section }
  | { view: 'search'; q: string }
  | { view: 'daily' }
  | { view: 'jobs' }
  | { view: 'watchlist' }
  | { view: 'votes' }
  | { view: 'grabs' }
  | { view: 'autotag' }
  | { view: 'assistant'; id: number | null };

/** The view for a URL; anything unknown is For you. */
export function parse(path: string, search: string): Route {
  if (path === '/assistant' || path.startsWith('/assistant/')) {
    const n = Number(path.slice('/assistant/'.length));
    return { view: 'assistant', id: Number.isInteger(n) && n > 0 ? n : null };
  }
  switch (path) {
    case '/tracker':
      return { view: 'video' };
    case '/indexers':
      return { view: 'indexers' };
    case '/albums':
      return { view: 'albums' };
    case '/games':
      return { view: 'games' };
    case '/jobs':
      return { view: 'jobs' };
    case '/watchlist':
      return { view: 'watchlist' };
    case '/votes':
      return { view: 'votes' };
    case '/grabs':
      return { view: 'grabs' };
    case '/autotag':
      return { view: 'autotag' };
    case '/search': {
      const q = new URLSearchParams(search).get('q')?.trim() ?? '';
      return q ? { view: 'search', q } : { view: 'video' };
    }
    case '/':
    default:
      return { view: 'daily' };
  }
}
