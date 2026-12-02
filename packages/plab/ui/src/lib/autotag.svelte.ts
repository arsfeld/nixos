import { fetchAutotag } from './api';
import { finishedRun } from './autotag';
import { Latest } from './latest';
import type { AutotagReply, ServerEvent } from './types';

class Autotag {
  data = $state<AutotagReply | null>(null);
  error = $state('');
  private latest = new Latest<'load'>();
  /** When the autotag job's latest run finished, as the last job event said; undefined
   * until one arrives, so the first event only sets it (the page loads on mount). */
  private finished: number | null | undefined = undefined;

  async load() {
    const token = this.latest.next('load');
    try {
      const r = await fetchAutotag();
      if (this.latest.current('load', token)) {
        this.data = r;
        this.error = '';
      }
    } catch (e) {
      if (this.latest.current('load', token)) this.error = e instanceof Error ? e.message : String(e);
    }
  }

  /** Reload when the autotag job finishes a run, if the page is showing. */
  apply(ev: ServerEvent, shown: boolean) {
    const f = finishedRun(ev);
    if (f === undefined) return;
    const before = this.finished;
    this.finished = f;
    if (shown && before !== undefined && f !== null && f !== before) void this.load();
  }
}

export const autotag = new Autotag();
