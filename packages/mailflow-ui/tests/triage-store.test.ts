import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import type { Verdict } from '../src/lib/triage';
import { openTriageStore } from '../src/lib/triage-store';

const DAY = 86_400_000;
const v = (key: string, judgedAt = Date.now()): Verdict => ({ key, latestId: key + '-1', needs: 'reply', reason: 'r', judgedAt });

describe('triage store', () => {
  test('put then load round-trips a verdict', async () => {
    const s = openTriageStore(new IDBFactory());
    await s.put('u1', v('a'));
    expect((await s.load('u1')).get('a')).toEqual(v('a', (await s.load('u1')).get('a')!.judgedAt));
  });

  test('load prunes verdicts judged more than 30 days ago', async () => {
    const factory = new IDBFactory();
    const s = openTriageStore(factory);
    await s.put('u1', v('old', Date.now() - 31 * DAY));
    await s.put('u1', v('new'));
    expect([...(await s.load('u1')).keys()]).toEqual(['new']);
    // Gone from the database, not only from the result.
    expect([...(await openTriageStore(factory).load('u1')).keys()]).toEqual(['new']);
  });

  test("users do not see each other's verdicts or briefing", async () => {
    const s = openTriageStore(new IDBFactory());
    await s.put('u1', v('a'));
    await s.setBriefing('u1', { itemKeys: 'a@a-1', text: 'hi', builtAt: 1 });
    expect((await s.load('u2')).size).toBe(0);
    expect(await s.briefing('u2')).toBeNull();
    expect(await s.briefing('u1')).toEqual({ itemKeys: 'a@a-1', text: 'hi', builtAt: 1 });
  });

  test('a factory whose open() throws gives a working in-memory store', async () => {
    const broken = { open: () => { throw new Error('denied'); } } as unknown as IDBFactory;
    const s = openTriageStore(broken);
    await s.put('u1', v('a'));
    expect((await s.load('u1')).has('a')).toBe(true);
  });
});
