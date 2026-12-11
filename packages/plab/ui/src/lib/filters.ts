import type { List, Topic } from './types';
import { sceneTaken } from './status';

// The filter state and its URL-hash form, ported unchanged from the old page.js so saved
// filters (localStorage and bookmarked hashes) keep working.

export const TOGGLES = ['h24', 'new', 'hide', 'hideInd'] as const;
/** In the old page's key order, which toHash keeps. f: the active curated filter. */
export const SELECTS = ['cat', 'q', 'studio', 'prod', 'f'] as const;
export type Toggle = (typeof TOGGLES)[number];
export type Select = (typeof SELECTS)[number];

export interface Filters {
  h24: boolean;
  new: boolean;
  hide: boolean;
  /** Hide releases classified industrial. */
  hideInd: boolean;
  f: string;
  cat: string;
  q: string;
  studio: string;
  prod: string;
  tags: string[];
}

export const empty = (): Filters => ({
  h24: false, new: false, hide: false, hideInd: false, f: '', cat: '', q: '', studio: '', prod: '', tags: [],
});

/** The Tracker's and Indexers' defaults: what plab already has, and industrial releases, hidden. */
export const listDefaults = (): Filters => ({ ...empty(), hide: true, hideInd: true });

/** A toggle in the hash is `k=1` or `k=0`; one left out keeps its default, so a default
 * that is on can still be turned off and the URL stays short. */
export function fromHash(h: string, defaults: Filters = empty()): Filters {
  const o = { ...defaults, tags: [...defaults.tags] };
  for (const p of h.replace(/^#/, '').split('&')) {
    if (!p) continue;
    const i = p.indexOf('=');
    const k = i < 0 ? p : p.slice(0, i);
    const v = i < 0 ? '' : p.slice(i + 1);
    try {
      if ((TOGGLES as readonly string[]).includes(k)) o[k as Toggle] = v === '1';
      else if ((SELECTS as readonly string[]).includes(k)) o[k as Select] = decodeURIComponent(v);
      else if (k === 'tags')
        for (const t of v.split(',').filter(Boolean)) {
          try {
            o.tags.push(decodeURIComponent(t));
          } catch {
            /* skip a malformed tag */
          }
        }
    } catch {
      /* skip a malformed value */
    }
  }
  return o;
}

export function toHash(s: Filters, defaults: Filters = empty()): string {
  const p: string[] = [];
  for (const k of TOGGLES) if (s[k] !== defaults[k]) p.push(k + '=' + (s[k] ? '1' : '0'));
  for (const k of SELECTS) if (s[k]) p.push(k + '=' + encodeURIComponent(s[k]));
  if (s.tags.length) p.push('tags=' + s.tags.map(encodeURIComponent).join(','));
  return p.join('&');
}

/** The value a select filters a topic on. */
export function valueOf(t: Topic, k: Exclude<Select, 'f'>): string {
  switch (k) {
    case 'cat':
      return t.category;
    case 'q':
      return t.quality ?? '';
    case 'studio':
      return t.studio ?? '';
    case 'prod':
      return t.production ?? '';
  }
}

export function isVisible(s: Filters, t: Topic, fresh: boolean, isNew: boolean): boolean {
  return (
    (!s.h24 || fresh) &&
    (!s.new || isNew) &&
    (!s.hide || !sceneTaken(t)) &&
    (!s.hideInd || t.production !== 'industrial') &&
    (!s.f || t.filters.includes(s.f)) &&
    (!s.cat || valueOf(t, 'cat') === s.cat) &&
    (!s.q || valueOf(t, 'q') === s.q) &&
    (!s.studio || valueOf(t, 'studio') === s.studio) &&
    (!s.prod || valueOf(t, 'prod') === s.prod) &&
    s.tags.every((x) => t.tags.includes(x))
  );
}

/** Values by count descending, ties alphabetical; empty values are not counted. */
export function mostCommon(values: Iterable<string>): [string, number][] {
  const c = new Map<string, number>();
  for (const v of values) if (v) c.set(v, (c.get(v) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

/** Each select's offered values for a list. */
export function offered(l: List): Record<Select, Set<string>> {
  const vals = (k: Exclude<Select, 'f'>) => new Set(l.topics.map((t) => valueOf(t, k)).filter(Boolean));
  return { cat: vals('cat'), q: vals('q'), studio: vals('studio'), prod: vals('prod'), f: new Set(l.curatedFilters) };
}

/** Clear any select whose saved value is no longer offered: it would hide every card. The
 * same object comes back when nothing changes, so an effect can compare by identity. */
export function prune(s: Filters, o: Record<Select, Set<string>>): Filters {
  const drop = SELECTS.filter((k) => s[k] && !o[k].has(s[k]));
  if (!drop.length) return s;
  const n = { ...s, tags: [...s.tags] };
  for (const k of drop) n[k] = '';
  return n;
}
