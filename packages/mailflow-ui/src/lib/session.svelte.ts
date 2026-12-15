// Who is signed in, whether AI summaries are available, and whether MailFlow's screen
// lock is on (a 423 from any call).
import { api, setAuthHandlers } from './api';
import type { Me } from './types';

class Session {
  me = $state<Me | null>(null);
  aiEnabled = $state(false);
  locked = $state(false);

  async load() {
    setAuthHandlers({
      unauthorized: () => {
        location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search);
      },
      locked: () => {
        this.locked = true;
      },
    });
    this.me = await api.me();
    this.locked = this.me.locked;
    this.aiEnabled = (await api.aiStatus().catch(() => ({ enabled: false }))).enabled;
  }
}

export const session = new Session();
