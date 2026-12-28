import { describe, expect, it } from 'vitest';
import { Latest } from './latest';
import { resolvePick, lastFailed, upsertSummary, openTarget, pickNote, attach, pageContext, MAX_ATTACHED } from './assistant';
import { empty } from './filters';
import type { Conversation, PickedTopic } from './types';

const topic = { id: 5, title: 'Alpha One', section: 'video' } as PickedTopic;
const conv: Conversation = {
  id: 1, title: 't', kind: 'chat', updatedAt: 2, now: 3, topicUrl: 'u', degraded: [], scenesUnavailable: false, running: false, steps: [],
  turns: [
    { seq: 1, role: 'user', text: 'hi', picks: [], error: null, steps: [], attached: [] },
    { seq: 2, role: 'assistant', text: 'x', picks: [
      { ref: 't:5', action: 'download', reason: 'r' },
      { ref: 's:4', action: 'watch', reason: 'w' },
      { ref: 't:9', action: 'stream', reason: 'missing' },
    ], error: null, steps: [], attached: [] },
  ],
  topics: [topic],
  scenes: [{ ref: 's:4', id: '4', title: 'S', studio: null, performers: [], screenshot: null, preview: null, date: null, duration: null, link: null, oCounter: 0, rating100: null, stream: null, transcode: null, directOk: false }],
};

describe('resolvePick', () => {
  it('finds topics and scenes by ref', () => {
    const [a, b, c] = conv.turns[1].picks.map((p) => resolvePick(conv, p));
    expect(a).toEqual({ kind: 'topic', topic, pick: conv.turns[1].picks[0] });
    expect(b?.kind).toBe('scene');
    expect(c).toBeNull();
  });
});

describe('lastFailed', () => {
  it('is true when the last turn is an error or an unanswered user turn', () => {
    expect(lastFailed(conv)).toBe(false);
    const failed = { ...conv, turns: [...conv.turns, { seq: 3, role: 'assistant' as const, text: '', picks: [], error: 'boom', steps: [], attached: [] }] };
    expect(lastFailed(failed)).toBe(true);
    const unanswered = { ...conv, turns: [...conv.turns, { seq: 3, role: 'user' as const, text: 'more', picks: [], error: null, steps: [], attached: [] }] };
    expect(lastFailed(unanswered)).toBe(true);
    expect(lastFailed({ ...unanswered, running: true })).toBe(false);
    expect(lastFailed({ ...conv, turns: [] })).toBe(false);
  });
});

describe('upsertSummary', () => {
  it('moves the conversation to the top', () => {
    const list = [{ id: 2, title: 'b', kind: 'chat' as const, updatedAt: 1 }, { id: 1, title: 'old', kind: 'chat' as const, updatedAt: 0 }];
    expect(upsertSummary(list, conv).map((c) => [c.id, c.title])).toEqual([[1, 't'], [2, 'b']]);
  });
});

describe('openTarget', () => {
  it('clears, keeps or fetches', () => {
    expect(openTarget(5, null)).toBe('clear');
    expect(openTarget(null, null)).toBe('clear');
    expect(openTarget(5, 5)).toBe('keep');
    expect(openTarget(5, 6)).toBe('fetch');
    expect(openTarget(null, 6)).toBe('fetch');
  });
});

describe('Latest guarding open()', () => {
  it('lets only the newest request write', () => {
    const latest = new Latest<'open'>();
    const a = latest.next('open');
    const b = latest.next('open');
    expect(latest.current('open', a)).toBe(false);
    expect(latest.current('open', b)).toBe(true);
  });
});

describe('pickNote', () => {
  it('stands in for the actions of an expired search pick only', () => {
    expect(pickNote({ ...topic, expired: true })).toBe('Search result expired, search again');
    expect(pickNote({ ...topic, expired: false })).toBeNull();
    expect(pickNote(topic)).toBeNull();
  });
});

describe('attach', () => {
  it('adds a card once, and stops at what the server takes', () => {
    const a = (n: number) => ({ ref: `s:${n}`, title: '' });
    expect(attach([a(1)], a(1))).toEqual([a(1)]);
    expect(attach([a(1)], a(2))).toEqual([a(1), a(2)]);
    const full = Array.from({ length: MAX_ATTACHED }, (_, i) => a(i));
    expect(attach(full, a(99))).toBe(full);
  });
});

describe('pageContext', () => {
  it('names the filters that are on', () => {
    expect(pageContext('Browse', null)).toBe('Browse');
    expect(pageContext('Browse', empty())).toBe('Browse');
    expect(pageContext('Browse', { ...empty(), studio: 'A', tags: ['b'] })).toBe('Browse, filtered by A, b');
  });
});
