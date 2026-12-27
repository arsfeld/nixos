import type { Snapshot } from './types';

/** The newest snapshot, pushed over SSE. */
class Live {
  snapshot = $state.raw<Snapshot | null>(null);
  connected = $state(false);
  /** Server time, ticking between snapshots, so a wrong client clock never shows. */
  now = $state(0);
  #offset = 0;

  start() {
    const tick = setInterval(() => (this.now = Math.floor(Date.now() / 1000) - this.#offset), 1000);
    if (import.meta.env.VITE_MOCK) {
      import('./mock').then((m) => {
        this.connected = true;
        this.#take(m.snapshot);
      });
      return () => clearInterval(tick);
    }
    let source: EventSource;
    let retry: ReturnType<typeof setTimeout>;
    const connect = () => {
      source = new EventSource('/api/events');
      source.onopen = () => (this.connected = true);
      source.onmessage = (e) => this.#take(JSON.parse(e.data));
      source.onerror = () => {
        this.connected = false;
        // After an HTTP error (the daemon restarting behind Caddy) the browser gives up.
        if (source.readyState === EventSource.CLOSED) retry = setTimeout(connect, 5000);
      };
    };
    connect();
    return () => {
      clearInterval(tick);
      clearTimeout(retry);
      source.close();
    };
  }

  #take(s: Snapshot) {
    this.snapshot = s;
    this.now = s.now;
    this.#offset = Math.floor(Date.now() / 1000) - s.now;
  }
}
export const live = new Live();
