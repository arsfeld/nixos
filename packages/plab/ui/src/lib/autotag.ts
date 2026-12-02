import type { AutotagScene, AutotagTagStat, ServerEvent } from './types';

// The auto-tag page's pure helpers.

export interface Totals {
  scenes: number;
  written: number;
  removed: number;
  /** removed / written; null when nothing was written. */
  share: number | null;
}

/** Scenes tagged, tags written, and how many of those were removed by hand. */
export function totals(scenes: AutotagScene[]): Totals {
  let written = 0;
  let removed = 0;
  for (const s of scenes) {
    written += s.tags.length;
    removed += s.tags.filter((t) => t.removed).length;
  }
  return { scenes: scenes.length, written, removed, share: written ? removed / written : null };
}

export type TagKey = 'name' | 'written' | 'removed' | 'precision' | 'recall' | 'support';

/** A sorted copy: by `key`, nulls last in either direction, ties by name. */
export function sortTags(stats: AutotagTagStat[], key: TagKey, desc: boolean): AutotagTagStat[] {
  const byName = (a: AutotagTagStat, b: AutotagTagStat) => a.name.localeCompare(b.name);
  return [...stats].sort((a, b) => {
    if (key === 'name') return desc ? byName(b, a) : byName(a, b);
    const x = a[key];
    const y = b[key];
    if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
    return (desc ? y - x : x - y) || byName(a, b);
  });
}

/** The scenes `tag` was written on; all of them when no tag is chosen. */
export const scenesWithTag = (scenes: AutotagScene[], tag: string | null) =>
  tag === null ? scenes : scenes.filter((s) => s.tags.some((t) => t.name === tag));

/** A probability or rate as a whole percentage; a dash when there is none. */
export const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`);

export function ago(t: number, now: number): string {
  const s = Math.max(0, now - t);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 2 * 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} days ago`;
}

/** For an autotag job event: when its latest run finished (null while one runs);
 * undefined for any other event. */
export function finishedRun(ev: ServerEvent): number | null | undefined {
  if (ev.type !== 'job' || ev.name !== 'autotag') return undefined;
  return ev.runs[0]?.finished ?? null;
}
