// A small queue of bottom-centre toasts, each with at most one action (Undo).

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

let next = 1;

class Toasts {
  items = $state<Toast[]>([]);

  push(text: string, action?: Toast['action'], ms = 8000): number {
    const id = next++;
    this.items.push({ id, text, action });
    setTimeout(() => this.dismiss(id), ms);
    return id;
  }

  // Changes a toast's text in place (the send countdown); a dismissed toast is left alone.
  update(id: number, text: string) {
    const t = this.items.find((x) => x.id === id);
    if (t) t.text = text;
  }

  dismiss(id: number) {
    const i = this.items.findIndex((t) => t.id === id);
    if (i !== -1) this.items.splice(i, 1);
  }
}

export const toasts = new Toasts();
