// Triage and navigation shared by the keyboard, the toolbar and the list.
import { openSavedDraft } from './composer.svelte';
import { senderChoices } from './categories';
import type { Category } from './types';
import { mailboxes } from './mailboxes.svelte';
import { today } from './today.svelte';
import { messages } from './messages.svelte';
import { selection } from './selection.svelte';
import { ui } from './ui.svelte';

export const narrow = () => typeof matchMedia === 'function' && matchMedia('(max-width: 899px)').matches;

const order = () => messages.conversations.map((c) => c.key);

// What an action applies to: the selected conversations, else the open one.
export function targetKeys(): string[] {
  if (selection.selected.size) return [...selection.selected];
  return selection.opened ? [selection.opened] : [];
}

// The latest message of a row that sits in a Drafts folder, else null.
function draftOf(key: string) {
  const latest = messages.conversations.find((c) => c.key === key)?.latest;
  const folder = latest && (mailboxes.foldersByAccount[latest.account_id] ?? []).find((f) => f.path === latest.folder);
  return latest && folder?.special_use === '\\Drafts' ? latest : null;
}

export function openConversation(key: string) {
  const draft = draftOf(key);
  if (draft) {
    // A saved draft opens in a composer, not the reader, and is not marked read.
    selection.highlight(key);
    void openSavedDraft(draft.id).catch(() => {});
    return;
  }
  selection.open(key);
  ui.view = 'conversation';
  const conv = messages.conversations.find((c) => c.key === key);
  ui.unreadAtOpen = messages.rows.filter((m) => conv?.ids.includes(m.id) && !m.is_read).map((m) => m.id);
  if (conv?.unread) void messages.markRead([key], true);
}

export function step(delta: 1 | -1) {
  const keys = order();
  if (!keys.length) return;
  const at = selection.cursor ? keys.indexOf(selection.cursor) : -1;
  const next = keys[Math.min(keys.length - 1, Math.max(0, at === -1 ? 0 : at + delta))];
  if (!next) return;
  // Stepping through drafts only moves the highlight; Enter or a click opens one.
  if (draftOf(next)) selection.highlight(next);
  else openConversation(next);
}

// After archive/delete/move of the open conversation, Mail opens the next one below it
// (above, at the end). On a narrow screen it goes back to the list instead.
function removeAndAdvance(keys: string[], act: (keys: string[]) => unknown) {
  if (!keys.length) return;
  const all = order();
  const gone = new Set(keys);
  const opened = selection.opened;
  let next: string | undefined;
  if (opened && gone.has(opened)) {
    const at = all.indexOf(opened);
    next = all.slice(at + 1).find((k) => !gone.has(k)) ?? all.slice(0, at).reverse().find((k) => !gone.has(k));
  }
  act(keys);
  if (opened && gone.has(opened)) {
    if (next && !narrow()) openConversation(next);
    else {
      selection.clear();
      ui.view = 'list';
    }
  } else {
    for (const k of keys) selection.selected.delete(k);
  }
}

export const archive = () => removeAndAdvance(targetKeys(), (k) => messages.archive(k));
// Today only: hides the conversations from Today; the mail stays where it is.
export const markDone = () => {
  if (messages.mailbox.today) removeAndAdvance(targetKeys(), (k) => today.done(k));
};
export const remove = () => removeAndAdvance(targetKeys(), (k) => messages.remove(k));
export const moveTo = (folder: string) => removeAndAdvance(targetKeys(), (k) => messages.move(k, folder));
// Into another category: these conversations alone, or always for their sender or its domain
// (a MailFlow rule; offered only when senderChoices finds one sender).
export function categorize(category: Category, scope: 'conversation' | 'sender' | 'domain') {
  const keys = targetKeys();
  if (scope === 'conversation') return removeAndAdvance(keys, (k) => messages.recategorize(k, category));
  const choice = senderChoices(convs(keys));
  if (!choice || (scope === 'domain' && !choice.domain)) return;
  // The rule moves every selected conversation (one sender); the refetch after it takes them out.
  removeAndAdvance(keys, (k) => messages.recategorizeSender(k[0], choice.messageId, scope, category));
}
export const snoozeUntil = (until: Date) => removeAndAdvance(targetKeys().slice(0, 1), (k) => messages.snooze(k[0], until));

function convs(keys: string[]) {
  const want = new Set(keys);
  return messages.conversations.filter((c) => want.has(c.key));
}

export function toggleStar() {
  const keys = targetKeys();
  if (keys.length) void messages.star(keys, !convs(keys).every((c) => c.starred));
}

export function toggleUnread() {
  const keys = targetKeys();
  if (keys.length) void messages.markRead(keys, convs(keys).some((c) => c.unread));
}

// Snooze presets, local time: later today 18:00 (or tomorrow if past), tomorrow 08:00,
// next Monday 08:00.
export function snoozePresets(now = new Date()): { label: string; until: Date }[] {
  const at = (days: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const evening = now.getHours() < 17 ? at(0, 18) : at(1, 18);
  const monday = at(((8 - now.getDay()) % 7) || 7, 8);
  return [
    { label: now.getHours() < 17 ? 'Later today' : 'Tomorrow evening', until: evening },
    { label: 'Tomorrow morning', until: at(1, 8) },
    { label: 'Next week', until: monday },
  ];
}
