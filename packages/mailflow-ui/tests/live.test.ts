import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { startLive } from '../src/lib/live';

class FakeSocket {
  static all: FakeSocket[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  constructor(url: string) {
    this.url = url;
    FakeSocket.all.push(this);
  }
  close() {
    this.closed = true;
  }
  open() {
    this.onopen?.();
  }
  drop() {
    this.onclose?.();
  }
  send(type: string) {
    this.onmessage?.({ data: JSON.stringify({ type }) });
  }
}

const last = () => FakeSocket.all.at(-1)!;
const opts = () => ({ WebSocketImpl: FakeSocket as unknown as typeof WebSocket });

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
});
afterEach(() => vi.useRealTimers());

test('connects to /ws on this host', () => {
  startLive(() => {}, opts());
  expect(last().url).toBe(`ws://${location.host}/ws`);
});

test('debounces change events and ignores others', () => {
  const onChange = vi.fn();
  startLive(onChange, opts());
  last().open();
  last().send('new_messages');
  vi.advanceTimersByTime(50);
  last().send('flags_synced');
  last().send('folder_updated');
  last().send('backfill_progress');
  vi.advanceTimersByTime(499);
  expect(onChange).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(onChange).toHaveBeenCalledTimes(1);
  last().send('backfill_progress');
  vi.advanceTimersByTime(1000);
  expect(onChange).toHaveBeenCalledTimes(1);
});

test('backs off to 30 s and resets after an open', () => {
  const live = startLive(() => {}, opts());
  const delays: number[] = [];
  for (let i = 0; i < 7; i++) {
    const before = FakeSocket.all.length;
    last().drop();
    expect(live.connected()).toBe(false);
    let waited = 0;
    while (FakeSocket.all.length === before) {
      vi.advanceTimersByTime(1000);
      waited += 1000;
    }
    delays.push(waited);
  }
  expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
  last().open();
  expect(live.connected()).toBe(true);
  const before = FakeSocket.all.length;
  last().drop();
  vi.advanceTimersByTime(1000);
  expect(FakeSocket.all.length).toBe(before + 1);
});

test('a reconnect counts as a change', () => {
  const onChange = vi.fn();
  startLive(onChange, opts());
  last().open();
  last().drop();
  vi.advanceTimersByTime(1000);
  last().open();
  vi.advanceTimersByTime(500);
  expect(onChange).toHaveBeenCalledTimes(1);
});

test('stop closes and schedules nothing', () => {
  const live = startLive(() => {}, opts());
  const sock = last();
  live.stop();
  expect(sock.closed).toBe(true);
  sock.drop();
  vi.advanceTimersByTime(60_000);
  expect(FakeSocket.all.length).toBe(1);
});
