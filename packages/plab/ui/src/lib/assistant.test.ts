import { describe, expect, it } from 'vitest';
import { Latest } from './latest';
import { resolvePick, lastFailed, upsertSummary, shouldNavigate, openTarget, pickNote, wasCut, cutTarget, turnEnded } from './assistant';
import { HttpError } from './api';
import type { Conversation, PickedTopic } from './types';

const topic = { id: 5, title: 'Alpha One', section: 'video' } as PickedTopic;
const conv: Conversation = {
  id: 1, title: 't', kind: 'chat', updatedAt: 2, now: 3, topicUrl: 'u', degraded: [], scenesUnavailable: false,
  turns: [
    { seq: 1, role: 'user', text: 'hi', picks: [], error: null },
    { seq: 2, role: 'assistant', text: 'x', picks: [
      { ref: 't:5', action: 'download', reason: 'r' },
      { ref: 's:4', action: 'watch', reason: 'w' },
      { ref: 't:9', action: 'stream', reason: 'missing' },
    ], error: null },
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
    const failed = { ...conv, turns: [...conv.turns, { seq: 3, role: 'assistant' as const, text: '', picks: [], error: 'boom' }] };
    expect(lastFailed(failed)).toBe(true);
    const unanswered = { ...conv, turns: [...conv.turns, { seq: 3, role: 'user' as const, text: 'more', picks: [], error: null }] };
    expect(lastFailed(unanswered)).toBe(true);
    expect(lastFailed({ ...conv, turns: [] })).toBe(false);
  });
});

describe('upsertSummary', () => {
  it('moves the conversation to the top', () => {
    const list = [{ id: 2, title: 'b', kind: 'chat' as const, updatedAt: 1 }, { id: 1, title: 'old', kind: 'chat' as const, updatedAt: 0 }];
    expect(upsertSummary(list, conv).map((c) => [c.id, c.title])).toEqual([[1, 't'], [2, 'b']]);
  });
});

describe('shouldNavigate', () => {
  it('only when the route is unchanged since the request began', () => {
    expect(shouldNavigate({ view: 'assistant', id: null }, { view: 'assistant', id: null })).toBe(true);
    expect(shouldNavigate({ view: 'assistant', id: 3 }, { view: 'assistant', id: 3 })).toBe(true);
    expect(shouldNavigate({ view: 'assistant', id: 3 }, { view: 'assistant', id: 4 })).toBe(false);
    expect(shouldNavigate({ view: 'assistant', id: null }, { view: 'jobs' })).toBe(false);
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

describe('a request a gateway cut', () => {
  const chat = (id: number) => ({ id, title: 't', kind: 'chat' as const, updatedAt: 1 });
  it('is told from plab\'s own errors', () => {
    expect(wasCut(new HttpError('HTTP 524', 524))).toBe(true);
    expect(wasCut(new HttpError('a reply is already being written', 409))).toBe(false);
    expect(wasCut(new Error('plab not reachable'))).toBe(false);
  });
  it('belongs to the conversation it was sent to, else to the new chat', () => {
    expect(cutTarget(3, [3], [])).toBe(3);
    expect(cutTarget(null, [1, 2], [{ ...chat(5), kind: 'recommend' }, chat(4), chat(2)])).toBe(4);
    expect(cutTarget(null, [1, 2], [chat(2), chat(1)])).toBeNull();
  });
  it('is over once the last turn is a reply or an error', () => {
    const user = { seq: 9, role: 'user' as const, text: 'x', picks: [], error: null };
    expect(turnEnded({ ...conv, turns: [user] })).toBe(false);
    expect(turnEnded({ ...conv, turns: [user, { ...user, role: 'assistant' }] })).toBe(true);
    expect(turnEnded({ ...conv, turns: [user, { ...user, role: 'assistant', error: 'boom' }] })).toBe(true);
  });
});
