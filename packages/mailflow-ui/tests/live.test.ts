import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { startLive } from '../src/lib/live';

class FakeSocket {
  static all: FakeSocket[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onclose: ((e: CloseEvent) => void) | null = null;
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
  drop(code = 1006) {
    this.onclose?.({ code } as CloseEvent);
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

function waitForReconnect() {
  const before = FakeSocket.all.length;
  let waited = 0;
  while (FakeSocket.all.length === before) {
    vi.advanceTimersByTime(1000);
    waited += 1000;
  }
  return waited;
}

test('backs off to 30 s and resets only after a socket stayed up', () => {
  const live = startLive(() => {}, opts());
  const delays: number[] = [];
  for (let i = 0; i < 7; i++) {
    last().drop();
    expect(live.connected()).toBe(false);
    delays.push(waitForReconnect());
  }
  expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
  // Opened and dropped at once (MailFlow closing a rejected session): no reset.
  last().open();
  expect(live.connected()).toBe(true);
  last().drop();
  expect(waitForReconnect()).toBe(30000);
  // Up for 10 s: reset.
  last().open();
  vi.advanceTimersByTime(10_000);
  last().drop();
  expect(waitForReconnect()).toBe(1000);
});

test('a policy close (1008, MailFlow refusing the session) waits the maximum', () => {
  startLive(() => {}, opts());
  last().open();
  last().drop(1008);
  expect(waitForReconnect()).toBe(30000);
});

test('sockets that never stay up do not trigger refetches', () => {
  const onChange = vi.fn();
  startLive(onChange, opts());
  for (let i = 0; i < 3; i++) {
    last().open();
    last().drop(1008);
    waitForReconnect();
  }
  last().open();
  vi.advanceTimersByTime(1000);
  expect(onChange).not.toHaveBeenCalled();
});

test('a reconnect after a socket that was up counts as a change', () => {
  const onChange = vi.fn();
  startLive(onChange, opts());
  last().open();
  vi.advanceTimersByTime(10_000);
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
