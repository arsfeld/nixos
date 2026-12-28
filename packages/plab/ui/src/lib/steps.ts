import type { Source, Step } from './types';

const VERBS: Record<string, [doing: string, did: string]> = {
  search_lists: ['Checking your lists', 'Checked your lists'],
  find_stash_scenes: ['Searching your library', 'Searched your library'],
  search_releases: ['Searching the tracker and indexers', 'Searched the tracker and indexers'],
  recent_views: ['Reading your recent views', 'Read your recent views'],
  web_search: ['Searching the web', 'Searched the web'],
};

/** A step in words: "Searched the web: alpha". */
export function stepLabel(s: Step): string {
  const verb = VERBS[s.tool]?.[s.done ? 1 : 0] ?? s.tool;
  return s.query ? `${verb}: ${s.query}` : verb;
}

/** What came of it, or null while it runs and when there is nothing to say. */
export function stepResult(s: Step): string | null {
  if (!s.done) return null;
  if (s.error !== null) return 'failed';
  if (s.sources.length) return `${s.sources.length} ${s.sources.length === 1 ? 'page' : 'pages'}`;
  if (s.count === null) return null;
  return s.count === 0 ? 'nothing found' : `${s.count} ${s.count === 1 ? 'result' : 'results'}`;
}

/** The web pages behind an answer, each once, only ones a link may point at. */
export function sourcesOf(steps: Step[]): Source[] {
  const seen = new Set<string>();
  return steps
    .flatMap((s) => s.sources)
    .filter((s) => safeUrl(s.url) !== null && !seen.has(s.url) && !!seen.add(s.url));
}

/** The URL if it is a web address, else null: a link in an answer comes from the model, or
 * from a page it read. */
export function safeUrl(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

export const host = (url: string): string => new URL(url).hostname.replace(/^www\./, '');
