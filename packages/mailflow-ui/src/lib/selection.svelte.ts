// Which conversations are selected (for bulk triage) and which one is open.
import { SvelteSet } from 'svelte/reactivity';

export class Selection {
  selected = new SvelteSet<string>();
  opened = $state<string | null>(null);
  // Where j/k step from: the open conversation, or a row highlighted without opening it
  // (a saved draft, which opens in a composer rather than the reader).
  cursor: string | null = null;
  private anchor: string | null = null;

  click(key: string, mods: { shift: boolean; meta: boolean }, order: string[]) {
    if (mods.shift && this.anchor) {
      const a = order.indexOf(this.anchor);
      const b = order.indexOf(key);
      if (a !== -1 && b !== -1) {
        this.selected.clear();
        for (const k of order.slice(Math.min(a, b), Math.max(a, b) + 1)) this.selected.add(k);
        return;
      }
    }
    if (mods.meta) {
      if (this.selected.has(key)) this.selected.delete(key);
      else this.selected.add(key);
    } else {
      this.selected.clear();
      this.selected.add(key);
    }
    this.anchor = key;
  }

  open(key: string) {
    this.click(key, { shift: false, meta: false }, []);
    this.opened = key;
    this.cursor = key;
  }

  highlight(key: string) {
    this.click(key, { shift: false, meta: false }, []);
    this.opened = null;
    this.cursor = key;
  }

  clear() {
    this.selected.clear();
    this.opened = null;
    this.cursor = null;
    this.anchor = null;
  }
}

export const selection = new Selection();
