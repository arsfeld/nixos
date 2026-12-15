// Keyboard shortcuts, as a pure mapping from a key event to an action.

export type Action =
  | 'next' | 'prev' | 'archive' | 'delete' | 'star' | 'toggleUnread' | 'search' | 'open' | 'back'
  | 'compose' | 'reply' | 'replyAll' | 'forward' | 'categorize' | 'done';

// The arrows step through the list like j/k (preventDefault in App stops them scrolling the pane).
const KEYS: Record<string, Action> = {
  j: 'next', k: 'prev', ArrowDown: 'next', ArrowUp: 'prev', e: 'archive', '#': 'delete', s: 'star', u: 'toggleUnread', '/': 'search', Enter: 'open', Escape: 'back',
  c: 'compose', r: 'reply', a: 'replyAll', f: 'forward', l: 'categorize', y: 'done',
};

function typing(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable || target.contentEditable === 'true';
}

export function keyToAction(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; target: EventTarget | null }): Action | null {
  // The composer handles its own keys, Escape included.
  if (e.target instanceof Element && e.target.closest('[data-composer]')) return null;
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const action = KEYS[e.key] ?? null;
  if (action && action !== 'back' && typing(e.target)) return null;
  return action;
}
