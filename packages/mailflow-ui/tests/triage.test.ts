import { describe, expect, test } from 'vitest';
import { AI_MESSAGE_MAX } from '../src/lib/api';
import type { Conversation } from '../src/lib/messages.svelte';
import {
  arrange, batches, inWindow, itemSetKey, MAX_JUDGED, parseVerdicts, pending, REASON_CHARS, verdictPrompt,
  type Candidate, type Verdict,
} from '../src/lib/triage';
import type { Message } from '../src/lib/types';

const NOW = Date.parse('2026-12-15T12:00:00Z');
const HOUR = 3_600_000;
const TODAY = '2026-12-15';

function conv(key: string, latestId: string, ageHours = 1): Conversation {
  const latest = { id: latestId, date: new Date(NOW - ageHours * HOUR).toISOString() } as Message;
  return { key, ids: [latestId], latest, count: 1, unread: true, starred: false };
}

function verdict(key: string, latestId: string, v: Partial<Verdict> = {}): Verdict {
  return { key, latestId, needs: 'reply', reason: 'r', judgedAt: NOW, ...v };
}

const map = (...vs: Verdict[]) => new Map(vs.map((v) => [v.key, v]));

function cand(key: string, body = 'body'): Candidate {
  return { key, latestId: key + '-m', subject: 's', from: 'a@x', date: '2026-12-14', body, earlier: [] };
}

describe('inWindow', () => {
  test('keeps conversations whose latest message is within 7 days', () => {
    const keep = conv('in', 'm1', 7 * 24 - 1);
    const drop = conv('out', 'm2', 7 * 24 + 1);
    expect(inWindow([keep, drop], NOW)).toEqual([keep]);
  });
});

describe('pending', () => {
  test('skips judged-at-latest and done-at-latest, re-includes a changed latest', () => {
    const judged = conv('a', 'a2');
    const changed = conv('b', 'b2');
    const done = conv('c', 'c1');
    const fresh = conv('d', 'd1');
    const vs = map(verdict('a', 'a2'), verdict('b', 'b1'), verdict('c', 'c1', { needs: 'none', done: 'c1' }));
    expect(pending([judged, changed, done, fresh], vs).map((c) => c.key)).toEqual(['b', 'd']);
  });

  test('caps at 50, newest first', () => {
    const convs = Array.from({ length: 60 }, (_, i) => conv(`k${i}`, `m${i}`, 60 - i));
    const out = pending(convs, new Map());
    expect(out).toHaveLength(MAX_JUDGED);
    expect(out[0].key).toBe('k59');
  });
});

describe('batches', () => {
  test('makes groups of 10', () => {
    const cs = Array.from({ length: 25 }, (_, i) => cand(`k${i}`));
    expect(batches(cs, TODAY).map((b) => b.length)).toEqual([10, 10, 5]);
  });

  test('halves a group over the request limit', () => {
    // Bodies are cut to 1,500 characters, so only long snippets can overflow a request.
    const cs = [{ ...cand('a'), earlier: ['x'.repeat(20_000)] }, { ...cand('b'), earlier: ['y'.repeat(20_000)] }];
    const out = batches(cs, TODAY);
    expect(out.map((b) => b.length)).toEqual([1, 1]);
    for (const b of out) expect(verdictPrompt(b, TODAY).length).toBeLessThanOrEqual(AI_MESSAGE_MAX);
  });
});

describe('verdictPrompt', () => {
  test('states the date, the timezone, the buckets and every key', () => {
    const p = verdictPrompt([cand('t1'), cand('t2')], TODAY);
    for (const s of [TODAY, 'America/Toronto', 'reply', 'todo', 'deadline', 'none', '### t1', '### t2']) expect(p).toContain(s);
  });
});

describe('parseVerdicts', () => {
  const keys = new Set(['a', 'b', 'c']);

  test('reads plain lines', () => {
    expect(parseVerdicts('{"key":"a","needs":"reply","reason":"asks"}\n{"key":"b","needs":"none","reason":"fyi"}', keys)).toEqual([
      { key: 'a', needs: 'reply', reason: 'asks' },
      { key: 'b', needs: 'none', reason: 'fyi' },
    ]);
  });

  test('reads lines inside a code fence and around prose', () => {
    const text = 'Here you go:\n```json\n  {"key":"a", "needs":"todo", "reason":"pay"}  \n```\nThanks';
    expect(parseVerdicts(text, keys)).toEqual([{ key: 'a', needs: 'todo', reason: 'pay' }]);
  });

  test('ignores keys not asked for', () => {
    expect(parseVerdicts('{"key":"zz","needs":"reply","reason":"x"}', keys)).toEqual([]);
  });

  test('maps an unknown needs to none', () => {
    expect(parseVerdicts('{"key":"a","needs":"urgent","reason":"x"}', keys)[0].needs).toBe('none');
  });

  test('keeps a valid due and drops a deadline whose due is not a date to todo', () => {
    const out = parseVerdicts('{"key":"a","needs":"deadline","reason":"x","due":"2026-12-19"}\n{"key":"b","needs":"deadline","reason":"y","due":"Friday"}', keys);
    expect(out).toEqual([
      { key: 'a', needs: 'deadline', reason: 'x', due: '2026-12-19' },
      { key: 'b', needs: 'todo', reason: 'y' },
    ]);
  });

  test('cuts the reason to 80 characters', () => {
    const out = parseVerdicts(JSON.stringify({ key: 'a', needs: 'reply', reason: 'w'.repeat(200) }), keys);
    expect(out[0].reason).toHaveLength(REASON_CHARS);
  });

  test('reads a JSON array, objects sharing a line, and a pretty-printed object', () => {
    const arr = parseVerdicts('[{"key":"a","needs":"reply","reason":"x"},{"key":"b","needs":"todo","reason":"y"}]', keys);
    expect(arr.map((v) => v.key)).toEqual(['a', 'b']);
    const same = parseVerdicts('{"key":"a","needs":"reply","reason":"x"} {"key":"b","needs":"none","reason":"{odd}"}', keys);
    expect(same.map((v) => [v.key, v.reason])).toEqual([['a', 'x'], ['b', '{odd}']]);
    const pretty = parseVerdicts('{\n  "key": "c",\n  "needs": "reply",\n  "reason": "multi"\n}', keys);
    expect(pretty).toEqual([{ key: 'c', needs: 'reply', reason: 'multi' }]);
  });

  test('returns nothing for garbage', () => {
    expect(parseVerdicts('I cannot help with that. {not json}', keys)).toEqual([]);
  });
});

describe('arrange', () => {
  test('orders Reply, To do, Deadline by due, and drops none, stale and done', () => {
    const convs = [
      conv('late', 'l1', 1), conv('soon', 's1', 2), conv('todo', 't1', 3), conv('rep-old', 'r1', 5), conv('rep-new', 'r2', 1),
      conv('none', 'n1'), conv('stale', 'x2'), conv('done', 'd1'), conv('unjudged', 'u1'),
    ];
    const vs = map(
      verdict('late', 'l1', { needs: 'deadline', due: '2026-12-30' }),
      verdict('soon', 's1', { needs: 'deadline', due: '2026-12-17' }),
      verdict('todo', 't1', { needs: 'todo' }),
      verdict('rep-old', 'r1'),
      verdict('rep-new', 'r2'),
      verdict('none', 'n1', { needs: 'none' }),
      verdict('stale', 'x1'),
      verdict('done', 'd1', { done: 'd1' }),
    );
    expect(arrange(convs, vs).map((c) => c.key)).toEqual(['rep-new', 'rep-old', 'todo', 'soon', 'late']);
  });
});

describe('itemSetKey', () => {
  test('ignores order', () => {
    const a = [{ key: 'x', latestId: '1' }, { key: 'y', latestId: '2' }];
    expect(itemSetKey(a)).toBe(itemSetKey([...a].reverse()));
    expect(itemSetKey(a)).not.toBe(itemSetKey([{ key: 'x', latestId: '1' }, { key: 'y', latestId: '3' }]));
  });
});
