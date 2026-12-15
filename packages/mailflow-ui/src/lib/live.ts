// MailFlow's websocket (/ws, as frontend/src/hooks/useWebSocket.js opens it). Rather than
// patching rows from event payloads, any event that can change the list or the counts
// triggers one debounced refetch. MailFlow accepts the socket only from APP_URL's origin,
// which is why this UI is served on MailFlow's own host.

const CHANGES = new Set(['new_messages', 'folder_updated', 'folder_counts', 'flags_synced', 'sync_complete', 'snooze_wakeup']);
const DEBOUNCE_MS = 500;
const MAX_BACKOFF_MS = 30_000;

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
  let everOpened = false;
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
    socket.onopen = () => {
      backoff = 1000;
      status(true);
      // Mail may have arrived while the socket was down.
      if (everOpened) changed();
      everOpened = true;
    };
    socket.onmessage = (e: MessageEvent) => {
      try {
        if (CHANGES.has(JSON.parse(e.data).type)) changed();
      } catch {
        /* not JSON: ignore */
      }
    };
    socket.onclose = () => {
      status(false);
      if (stopped) return;
      retry = setTimeout(connect, backoff);
      backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
    };
  };

  connect();

  return {
    connected: () => connected,
    stop() {
      stopped = true;
      if (retry) clearTimeout(retry);
      if (debounce) clearTimeout(debounce);
      socket?.close();
    },
  };
}
