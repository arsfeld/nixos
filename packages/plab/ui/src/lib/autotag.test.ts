import { expect, it } from 'vitest';
import { ago, cutoff, finishedRun, lastTrained, pct, pill, runNote, scenesWithTag, sortTags, totals, visibleTags } from './autotag';
import type { AutotagRun, AutotagScene, AutotagTagStat, Job, ServerEvent } from './types';

const scene = (id: string, tags: [string, boolean, boolean?][]): AutotagScene => ({
  sceneId: id,
  writtenAt: 1,
  runId: 1,
  tags: tags.map(([name, removed, pruned]) => ({ name, score: 0.5, removed, pruned: pruned ?? false })),
  scene: { ref: `s:${id}`, id, title: id, studio: null, performers: [], screenshot: null, preview: null, date: null, duration: null, link: null, oCounter: 0, rating100: null, stream: null, transcode: null, directOk: false },
});

it('totals scenes, written tags and the share removed by hand', () => {
  const t = totals([scene('a', [['outdoor', false], ['night', true]]), scene('b', [['outdoor', true], ['indoor', false]])]);
  expect(t).toEqual({ scenes: 2, written: 4, removed: 2, pruned: 0, share: 0.5 });
  expect(totals([])).toEqual({ scenes: 0, written: 0, removed: 0, pruned: 0, share: null });
});

it('counts pruned tags apart from those removed by hand', () => {
  const t = totals([scene('a', [['outdoor', false], ['dusk', false, true], ['night', true]])]);
  expect(t).toEqual({ scenes: 1, written: 2, removed: 1, pruned: 1, share: 0.5 });
});

it('styles pruned, removed and kept pills apart', () => {
  const t = { name: 'x', score: 0.5, removed: false, pruned: false };
  const kept = pill(t);
  const removed = pill({ ...t, removed: true });
  const pruned = pill({ ...t, pruned: true });
  expect(new Set([kept.cls, removed.cls, pruned.cls]).size).toBe(3);
  expect(pruned.cls).toContain('line-through');
  expect(pruned.title).toMatch(/pruned/);
  expect(removed.title).toMatch(/by hand/);
  expect(kept.title).toBe('');
});


const stat = (
  name: string,
  written: number,
  removed: number,
  precision: number | null,
  eligible: boolean | null = null,
  cut: number | null = null,
): AutotagTagStat => ({
  tagId: null,
  name,
  support: null,
  precision,
  recall: null,
  eligible,
  cutoff: cut,
  written,
  removed,
  pruned: 0,
});

it('sorts tags by a column, nulls last either way, ties by name', () => {
  const s = [stat('b', 3, 0, null), stat('a', 3, 1, 0.9), stat('c', 9, 2, 0.5)];
  expect(sortTags(s, 'written', true).map((t) => t.name)).toEqual(['c', 'a', 'b']);
  expect(sortTags(s, 'written', false).map((t) => t.name)).toEqual(['a', 'b', 'c']);
  expect(sortTags(s, 'precision', true).map((t) => t.name)).toEqual(['a', 'c', 'b']);
  expect(sortTags(s, 'precision', false).map((t) => t.name)).toEqual(['c', 'a', 'b']);
  expect(sortTags(s, 'name', false).map((t) => t.name)).toEqual(['a', 'b', 'c']);
  expect(s.map((t) => t.name)).toEqual(['b', 'a', 'c']);
});

it('sorts by eligibility, eligible first descending, unknown last', () => {
  const s = [stat('b', 1, 0, null, false), stat('a', 1, 0, null, null), stat('c', 1, 0, null, true)];
  expect(sortTags(s, 'eligible', true).map((t) => t.name)).toEqual(['c', 'b', 'a']);
  expect(sortTags(s, 'eligible', false).map((t) => t.name)).toEqual(['b', 'c', 'a']);
});

it('filters scenes to those a tag was written on', () => {
  const s = [scene('a', [['outdoor', false]]), scene('b', [['night', true]])];
  expect(scenesWithTag(s, null)).toBe(s);
  expect(scenesWithTag(s, 'night').map((x) => x.scene?.id)).toEqual(['b']);
});

it('formats scores and rates as percentages, dash when absent', () => {
  expect(pct(0.734)).toBe('73%');
  expect(pct(1)).toBe('100%');
  expect(pct(null)).toBe('–');
});

it('says how long ago', () => {
  expect(ago(1000, 1030)).toBe('just now');
  expect(ago(1000, 1000 + 5 * 60)).toBe('5 min ago');
  expect(ago(0, 3 * 3600)).toBe('3 h ago');
  expect(ago(0, 3 * 86400)).toBe('3 days ago');
});

const job = (name: string, finished: number | null): ServerEvent => ({
  type: 'job',
  name,
  state: 'idle',
  since: null,
  pending: null,
  restart_at: null,
  next: null,
  step: null,
  progress: null,
  lines: [],
  runs: [{ started: 1, finished, ok: true, error: null }],
} satisfies { type: 'job' } & Job);

it("reads the autotag job's latest finished run from a job event", () => {
  expect(finishedRun(job('autotag', 50))).toBe(50);
  expect(finishedRun(job('autotag', null))).toBeNull();
  expect(finishedRun(job('sweep', 50))).toBeUndefined();
  expect(finishedRun({ type: 'resync' })).toBeUndefined();
});

it('shows each tag its own cutoff, a dash when it has none', () => {
  expect([cutoff(0.425), cutoff(0.05), cutoff(null)]).toEqual(['42.5%', '5.0%', '–']);
});

it('sorts tags by their own cutoff, ineligible ones last', () => {
  const s = [stat('a', 1, 0, 0.8, true, 0.6), stat('b', 1, 0, 0.4, false, null), stat('c', 1, 0, 0.9, true, 0.3)];
  expect(sortTags(s, 'cutoff', false).map((t) => t.name)).toEqual(['c', 'a', 'b']);
  expect(sortTags(s, 'cutoff', true).map((t) => t.name)).toEqual(['a', 'c', 'b']);
});

it('lists eligible or written tags unless asked for all, filtered by name', () => {
  const stats = [stat('Outdoor', 3, 0, 0.8, true), stat('Night', 0, 0, 0.8, true), stat('Dusk', 1, 0, 0.4, false), stat('Rain', 0, 0, 0.2, false)];
  const names = (all: boolean, q: string) => visibleTags(stats, all, q).map((t) => t.name);
  expect(names(false, '')).toEqual(['Outdoor', 'Night', 'Dusk']);
  expect(names(true, '')).toEqual(['Outdoor', 'Night', 'Dusk', 'Rain']);
  expect(names(true, ' ra ')).toEqual(['Rain']);
  expect(names(false, 'OUT')).toEqual(['Outdoor']);
});

const run = (over: Partial<AutotagRun>): AutotagRun => ({
  id: 1, finishedAt: 1, embedded: 0, embedFailed: 0, skipped: 0, training: 0, vocab: 0, cvPrecision: null, cvRecall: null,
  tagged: 0, tagsWritten: 0, writeFailed: 0, recordFailed: 0, stopped: null, ...over,
});

it('finds the newest run that trained a model', () => {
  expect(lastTrained([run({ id: 3 }), run({ id: 2, cvPrecision: 0.7 }), run({ id: 1, cvPrecision: 0.6 })])?.id).toBe(2);
  expect(lastTrained([run({})])).toBeNull();
});

it('notes what went wrong in a run', () => {
  expect(runNote(run({}))).toBe('');
  expect(runNote(run({ embedFailed: 1 }))).toBe('1 embed failed');
  expect(runNote(run({ embedFailed: 2, stopped: 'every embed failed (2 of 2)' }))).toBe('every embed failed (2 of 2)');
  expect(runNote(run({ writeFailed: 2, recordFailed: 1 }))).toBe('2 Stash writes failed · 1 written but not recorded');
});
