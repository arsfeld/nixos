// MailFlow's websocket (/ws, as frontend/src/hooks/useWebSocket.js opens it). Rather than
// patching rows from event payloads, any event that can change the list or the counts
// triggers one debounced refetch. MailFlow accepts the socket only from APP_URL's origin,
// which is why this UI is served on MailFlow's own host.

const CHANGES = new Set(['new_messages', 'folder_updated', 'folder_counts', 'flags_synced', 'sync_complete', 'snooze_wakeup']);
const DEBOUNCE_MS = 500;
const MAX_BACKOFF_MS = 30_000;
// MailFlow accepts the upgrade and only then closes a socket it refuses (1008, signed out or
// locked), so an open alone proves nothing: a socket counts as up once it lasted this long
// or delivered a message.
const STABLE_MS = 10_000;
const POLICY_CLOSE = 1008;

export interface LiveOptions {
  WebSocketImpl?: typeof WebSocket;
  onStatus?: (connected: boolean) => void;
}

export function startLive(onChange: () => void, opts: LiveOptions = {}) {
  const Impl = opts.WebSocketImpl ?? WebSocket;
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  let socket: WebSocket | null = null;
  let connected = false;
  let stopped = false;
  let backoff = 1000;
  let wasUp = false; // the previous socket was genuinely up: refetch on the next open
  let stable: ReturnType<typeof setTimeout> | null = null;
  let up = false;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let debounce: ReturnType<typeof setTimeout> | null = null;

  const changed = () => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => {
      debounce = null;
      onChange();
    }, DEBOUNCE_MS);
  };

  const status = (c: boolean) => {
    connected = c;
    opts.onStatus?.(c);
  };

  const connect = () => {
    socket = new Impl(url);
    up = false;
    const markUp = () => {
      if (up) return;
      up = true;
      backoff = 1000;
    };
    socket.onopen = () => {
      status(true);
      // Mail may have arrived while the last good socket was down.
      if (wasUp) changed();
      wasUp = false;
      stable = setTimeout(markUp, STABLE_MS);
    };
    socket.onmessage = (e: MessageEvent) => {
      markUp();
      try {
        if (CHANGES.has(JSON.parse(e.data).type)) changed();
      } catch {
        /* not JSON: ignore */
      }
    };
    socket.onclose = (e: CloseEvent) => {
      if (stable) clearTimeout(stable);
      status(false);
      if (up) wasUp = true;
      if (stopped) return;
      const wait = e?.code === POLICY_CLOSE ? MAX_BACKOFF_MS : backoff;
      retry = setTimeout(connect, wait);
      backoff = Math.min(Math.max(backoff, wait) * 2, MAX_BACKOFF_MS);
    };
  };

  connect();

  return {
    connected: () => connected,
    stop() {
      stopped = true;
      if (retry) clearTimeout(retry);
      if (debounce) clearTimeout(debounce);
      if (stable) clearTimeout(stable);
      socket?.close();
    },
  };
}
