import { expect, it } from 'vitest';
import { ago, finishedRun, pct, scenesWithTag, sortTags, totals } from './autotag';
import type { AutotagScene, AutotagTagStat, Job, ServerEvent } from './types';

const scene = (id: string, tags: [string, boolean][]): AutotagScene => ({
  sceneId: id,
  writtenAt: 1,
  runId: 1,
  tags: tags.map(([name, removed]) => ({ name, score: 0.5, removed })),
  scene: { ref: `s:${id}`, id, title: id, studio: null, performers: [], screenshot: null, preview: null, date: null, duration: null, link: null },
});

it('totals scenes, written tags and the share removed by hand', () => {
  const t = totals([scene('a', [['outdoor', false], ['night', true]]), scene('b', [['outdoor', true], ['indoor', false]])]);
  expect(t).toEqual({ scenes: 2, written: 4, removed: 2, share: 0.5 });
  expect(totals([])).toEqual({ scenes: 0, written: 0, removed: 0, share: null });
});

const stat = (name: string, written: number, removed: number, precision: number | null): AutotagTagStat => ({
  tagId: null,
  name,
  support: null,
  precision,
  recall: null,
  written,
  removed,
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
