// View state shared by the panes: which pane shows on a narrow screen, the websocket
// status, and a nudge for the search field.

export type View = 'mailboxes' | 'list' | 'conversation';

class Ui {
  view = $state<View>('list');
  online = $state(true);
  searchFocus = $state(0);
  // Bumped by the `l` key; the open conversation's toolbar opens its Categorize menu.
  categorizeMenu = $state(0);
  // Messages that were unread when the open conversation was opened: opening marks them
  // read at once, but they still start expanded.
  unreadAtOpen: string[] = [];
}

export const ui = new Ui();

export function formatDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  if (now.getTime() - d.getTime() < 6 * 86400_000) return d.toLocaleDateString([], { weekday: 'long' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

export function initials(name: string | null, email: string | null) {
  const s = (name || email || '?').trim();
  const parts = s.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts.at(-1)![0] : '')).toUpperCase();
}

// A stable soft colour per sender, for the avatar circle.
export function senderHue(email: string | null) {
  let h = 0;
  for (const c of (email || '').toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}
