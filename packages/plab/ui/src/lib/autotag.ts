import type { AutotagRun, AutotagScene, AutotagTag, AutotagTagStat, ServerEvent } from './types';

// The auto-tag page's pure helpers.

export interface Totals {
  scenes: number;
  /** Written and not pruned. */
  written: number;
  removed: number;
  /** Taken back by a prune (not counted as removed). */
  pruned: number;
  /** removed / written; null when nothing was written. */
  share: number | null;
}

/** Scenes tagged, tags written (pruned ones apart), and how many were removed by hand. */
export function totals(scenes: AutotagScene[]): Totals {
  let written = 0;
  let removed = 0;
  let pruned = 0;
  for (const s of scenes) {
    pruned += s.tags.filter((t) => t.pruned).length;
    written += s.tags.filter((t) => !t.pruned).length;
    removed += s.tags.filter((t) => t.removed).length;
  }
  return { scenes: scenes.length, written, removed, pruned, share: written ? removed / written : null };
}

export type TagKey =
  | 'name'
  | 'written'
  | 'removed'
  | 'pruned'
  | 'precision'
  | 'recall'
  | 'support'
  | 'eligible'
  | 'cutoff';

/** A column's value as a number (eligible counts as 1), null when absent. */
const value = (t: AutotagTagStat, key: Exclude<TagKey, 'name'>): number | null => {
  const v = t[key];
  return typeof v === 'boolean' ? Number(v) : v;
};

/** A sorted copy: by `key`, nulls last in either direction, ties by name. */
export function sortTags(stats: AutotagTagStat[], key: TagKey, desc: boolean): AutotagTagStat[] {
  const byName = (a: AutotagTagStat, b: AutotagTagStat) => a.name.localeCompare(b.name);
  return [...stats].sort((a, b) => {
    if (key === 'name') return desc ? byName(b, a) : byName(a, b);
    const x = value(a, key);
    const y = value(b, key);
    if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
    return (desc ? y - x : x - y) || byName(a, b);
  });
}

/** A written tag's pill: pruned for falling ineligible, removed by hand, or still on. */
export function pill(t: AutotagTag): { cls: string; title: string } {
  if (t.pruned) return { cls: 'badge-ghost line-through opacity-40', title: 'pruned: no longer eligible' };
  if (t.removed) return { cls: 'badge-outline line-through opacity-60', title: 'removed by hand in Stash' };
  return { cls: 'badge-outline', title: '' };
}

/** A tag's own cutoff as a percentage, a dash when it has none. */
export const cutoff = (c: number | null) => (c === null ? '–' : `${(c * 100).toFixed(1)}%`);

/** The tags worth listing: those the job writes now or has written, unless `all`; then
 * those whose name contains `query` (case ignored). */
export function visibleTags(stats: AutotagTagStat[], all: boolean, query: string): AutotagTagStat[] {
  const q = query.trim().toLowerCase();
  return stats.filter(
    (t) => (all || t.eligible || t.written + t.removed + t.pruned > 0) && (!q || t.name.toLowerCase().includes(q)),
  );
}

/** The newest run that trained a model (its CV numbers are the model's), null when none did. */
export const lastTrained = (runs: AutotagRun[]) => runs.find((r) => r.cvPrecision !== null) ?? null;

/** What went wrong in a run, in a few words; empty when nothing did. */
export function runNote(r: AutotagRun): string {
  const notes = [];
  if (r.stopped) notes.push(r.stopped);
  if (r.embedFailed && !r.stopped) notes.push(`${r.embedFailed} embed${r.embedFailed === 1 ? '' : 's'} failed`);
  if (r.writeFailed) notes.push(`${r.writeFailed} Stash write${r.writeFailed === 1 ? '' : 's'} failed`);
  if (r.recordFailed) notes.push(`${r.recordFailed} written but not recorded`);
  return notes.join(' · ');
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
