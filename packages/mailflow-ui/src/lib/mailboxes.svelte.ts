// Accounts, their folders and unread counts, for the sidebar.
import { api } from './api';
import { toasts } from './toasts.svelte';
import type { Account, CategoryCounts, Folder, UnreadCounts } from './types';

// Folders shown first, in this order; the rest follow alphabetically.
const ROLE_ORDER = ['\\Inbox', '\\Flagged', '\\Drafts', '\\Sent', '\\Archive', '\\Junk', '\\Trash'];

function role(f: Folder) {
  return f.path.toUpperCase() === 'INBOX' ? '\\Inbox' : f.special_use;
}

export function sortFolders(folders: Folder[]): Folder[] {
  const rank = (f: Folder) => {
    const i = ROLE_ORDER.indexOf(role(f) ?? '');
    return i === -1 ? ROLE_ORDER.length : i;
  };
  return [...folders].sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path));
}

export function folderLabel(f: Folder) {
  return f.path.toUpperCase() === 'INBOX' ? 'Inbox' : f.name;
}

export function archiveFolder(folders: Folder[]) {
  return folders.find((f) => f.special_use === '\\Archive');
}

class Mailboxes {
  accounts = $state<Account[]>([]);
  foldersByAccount = $state<Record<string, Folder[]>>({});
  counts = $state<UnreadCounts>({ total: 0, byAccount: {} });
  // The category tabs' counts, for the open Inbox (one account, or All Inboxes).
  categoryCounts = $state<CategoryCounts>({ counts: {}, totals: {} });
  private categoryAsk = 0;

  async load() {
    try {
      this.accounts = (await api.accounts()).filter((a) => a.enabled).sort((a, b) => a.sort_order - b.sort_order);
      const lists = await Promise.all(this.accounts.map((a) => api.folders(a.id).catch(() => [] as Folder[])));
      const by: Record<string, Folder[]> = {};
      this.accounts.forEach((a, i) => (by[a.id] = sortFolders(lists[i])));
      this.foldersByAccount = by;
      await this.refreshCounts();
    } catch (e) {
      toasts.push(e instanceof Error ? e.message : 'Could not load accounts');
    }
  }

  // `accountId` scopes the category counts; the sidebar's unread counts are always all of them.
  // A category answer for a request since overtaken (another account opened) is dropped.
  async refreshCounts(accountId?: string) {
    const ask = ++this.categoryAsk;
    const [counts, categories] = await Promise.all([
      api.unreadCounts().catch(() => null),
      api.categoryCounts(accountId).catch(() => null),
    ]);
    if (counts) this.counts = counts;
    if (categories && ask === this.categoryAsk) this.categoryCounts = categories;
  }
}

export const mailboxes = new Mailboxes();
