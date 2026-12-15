// The message list: the open mailbox (or search results), grouped into conversations,
// with optimistic triage.
//
// Read, star, move and snooze apply at once and roll back if MailFlow refuses. Archive and
// delete are held for UNDO_MS before MailFlow hears of them, as MailFlow's own Undo does:
// a moved message is re-inserted under a new id, so it cannot be moved back by its old one.
// flush() sends anything still held (on pagehide, with keepalive).

import { api, type ListParams } from './api';
import { toasts } from './toasts.svelte';
import type { Category, Message } from './types';

export const UNDO_MS = 5000;

export interface Conversation {
  key: string;
  ids: string[];
  latest: Message;
  count: number;
  unread: boolean;
  starred: boolean;
}

export function groupConversations(messages: Message[]): Conversation[] {
  const groups = new Map<string, Message[]>();
  for (const m of messages) {
    const key = m.thread_id || m.id;
    const g = groups.get(key);
    if (g) g.push(m);
    else groups.set(key, [m]);
  }
  const convs: Conversation[] = [];
  for (const [key, ms] of groups) {
    const latest = ms.reduce((a, b) => (Date.parse(b.date) > Date.parse(a.date) ? b : a));
    convs.push({
      key,
      ids: ms.map((m) => m.id),
      latest,
      count: ms.length,
      unread: ms.some((m) => !m.is_read),
      starred: ms.some((m) => m.is_starred),
    });
  }
  return convs.sort((a, b) => Date.parse(b.latest.date) - Date.parse(a.latest.date));
}

// A conversation reads oldest first, newest last.
export function threadOrder(ms: Message[]): Message[] {
  return [...ms].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

type Held = { kind: 'archive' | 'delete'; rows: Message[]; timer: ReturnType<typeof setTimeout> };

const errText = (e: unknown) => (e instanceof Error ? e.message : 'Request failed');

export class MessagesStore {
  rows = $state<Message[]>([]);
  total = $state(0);
  loading = $state(false);
  query = $state('');
  // `category` is set only while an Inbox is open: MailFlow categorizes Inbox mail alone.
  mailbox = $state<{ accountId?: string; folder: string; category?: Category }>({ folder: 'INBOX' });
  // Kept across folders and tabs until turned off. Rows that become read stay until the next
  // refresh: the list is never filtered here, only by MailFlow.
  unreadOnly = $state(false);
  conversations = $derived(groupConversations(this.rows));
  inbox = $derived(!this.query && this.mailbox.folder.toUpperCase() === 'INBOX');

  // Bumped by every list request; a response for an older one (a tab clicked past) is dropped.
  private generation = 0;

  private held: Held[] = [];
  private heldIds = new Set<string>();

  private visible(rows: Message[]) {
    return rows.filter((m) => !this.heldIds.has(m.id));
  }

  async open(mailbox: { accountId?: string; folder: string }) {
    this.mailbox = mailbox.folder.toUpperCase() === 'INBOX' ? { ...mailbox, category: 'primary' } : { ...mailbox };
    this.query = '';
    this.rows = [];
    await this.refresh();
  }

  async showCategory(category: Category) {
    this.mailbox = { ...this.mailbox, category };
    this.rows = [];
    await this.refresh();
  }

  async setUnreadOnly(on: boolean) {
    this.unreadOnly = on;
    this.rows = [];
    await this.refresh();
  }

  private listParams(): ListParams {
    return { ...this.mailbox, unreadOnly: this.unreadOnly };
  }

  async refresh() {
    if (this.query) return this.search(this.query);
    this.loading = true;
    const gen = ++this.generation;
    try {
      const r = await api.messages({ ...this.listParams(), limit: Math.max(50, this.rows.length) });
      if (gen !== this.generation) return;
      this.rows = this.visible(r.messages);
      this.total = r.total;
    } catch (e) {
      if (gen === this.generation) toasts.push(errText(e));
    } finally {
      if (gen === this.generation) this.loading = false;
    }
  }

  async loadMore() {
    if (this.query || this.loading || this.rows.length >= this.total) return;
    this.loading = true;
    const gen = ++this.generation;
    try {
      const r = await api.messages({ ...this.listParams(), offset: this.rows.length });
      if (gen !== this.generation) return;
      const have = new Set(this.rows.map((m) => m.id));
      this.rows.push(...this.visible(r.messages).filter((m) => !have.has(m.id)));
      this.total = r.total;
    } catch (e) {
      if (gen === this.generation) toasts.push(errText(e));
    } finally {
      if (gen === this.generation) this.loading = false;
    }
  }

  async search(q: string) {
    this.query = q;
    this.loading = true;
    const gen = ++this.generation;
    try {
      const found = await api.search(q, this.mailbox.accountId);
      if (gen !== this.generation) return;
      this.rows = this.visible(found);
    } catch (e) {
      if (gen === this.generation) toasts.push(errText(e));
    } finally {
      if (gen === this.generation) this.loading = false;
    }
  }

  async clearSearch() {
    this.query = '';
    await this.refresh();
  }

  private idsOf(keys: string[]) {
    const want = new Set(keys);
    return this.conversations.filter((c) => want.has(c.key)).flatMap((c) => c.ids);
  }

  // Apply a field change to the given ids now; revert it if `send` rejects.
  private async patch(ids: string[], field: 'is_read' | 'is_starred', value: boolean, send: () => Promise<unknown>) {
    const idSet = new Set(ids);
    const before = new Map<string, boolean>();
    for (const m of this.rows) {
      if (idSet.has(m.id)) {
        before.set(m.id, m[field]);
        m[field] = value;
      }
    }
    try {
      await send();
    } catch (e) {
      for (const m of this.rows) if (before.has(m.id)) m[field] = before.get(m.id)!;
      toasts.push(errText(e));
    }
  }

  markRead(keys: string[], read: boolean) {
    const ids = this.idsOf(keys);
    return this.patch(ids, 'is_read', read, () => api.bulkRead(ids, read));
  }

  star(keys: string[], starred: boolean) {
    const ids = this.idsOf(keys);
    return this.patch(ids, 'is_starred', starred, () => api.bulkStar(ids, starred));
  }

  // Take rows out of the list; returns them in their original order for restoring.
  private take(ids: string[]) {
    const idSet = new Set(ids);
    const taken = this.rows.filter((m) => idSet.has(m.id));
    this.rows = this.rows.filter((m) => !idSet.has(m.id));
    return taken;
  }

  private restore(rows: Message[]) {
    const have = new Set(this.rows.map((m) => m.id));
    this.rows.push(...rows.filter((m) => !have.has(m.id)));
  }

  private hold(kind: Held['kind'], keys: string[]) {
    const rows = this.take(this.idsOf(keys));
    if (!rows.length) return;
    for (const m of rows) this.heldIds.add(m.id);
    const held: Held = { kind, rows, timer: setTimeout(() => this.commit(held), UNDO_MS) };
    this.held.push(held);
    const n = keys.length;
    const what = n === 1 ? 'Conversation' : `${n} conversations`;
    toasts.push(`${what} ${kind === 'archive' ? 'archived' : 'deleted'}`, { label: 'Undo', run: () => this.undo(held) }, UNDO_MS);
  }

  archive(keys: string[]) {
    this.hold('archive', keys);
  }

  remove(keys: string[]) {
    this.hold('delete', keys);
  }

  // Undo one held action (a toast's own), or the latest one. Does nothing once it was sent.
  undo(which?: Held) {
    const held = which ?? this.held.at(-1);
    if (!held || !this.held.includes(held)) return;
    this.held = this.held.filter((h) => h !== held);
    clearTimeout(held.timer);
    for (const m of held.rows) this.heldIds.delete(m.id);
    this.restore(held.rows);
  }

  flush() {
    for (const held of [...this.held]) {
      clearTimeout(held.timer);
      void this.commit(held);
    }
  }

  private async commit(held: Held) {
    this.held = this.held.filter((h) => h !== held);
    const ids = held.rows.map((m) => m.id);
    const verb = held.kind === 'archive' ? 'archived' : 'deleted';
    let done: string[] = [];
    // MailFlow's noArchiveFolder lists account ids whose account has no Archive folder.
    let noArchive: string[] = [];
    let failed = false;
    try {
      if (held.kind === 'archive') {
        const r = await api.bulkArchive(ids);
        done = r.archived;
        noArchive = r.noArchiveFolder;
      } else {
        done = (await api.bulkDelete(ids)).deleted;
      }
    } catch (e) {
      failed = true;
      toasts.push(`Could not ${held.kind}: ${errText(e)}`);
    }
    for (const m of held.rows) this.heldIds.delete(m.id);
    const doneSet = new Set(done);
    const left = held.rows.filter((m) => !doneSet.has(m.id));
    if (!left.length) return;
    this.restore(left);
    if (failed) return;
    const why = left.some((m) => noArchive.includes(m.account_id)) ? ': the account has no Archive folder' : '';
    toasts.push(`${left.length} message${left.length === 1 ? '' : 's'} not ${verb}${why}`);
  }

  async move(keys: string[], folder: string) {
    const rows = this.take(this.idsOf(keys));
    try {
      const { moved } = await api.bulkMove(rows.map((m) => m.id), folder);
      const movedSet = new Set(moved);
      const left = rows.filter((m) => !movedSet.has(m.id));
      if (left.length) {
        this.restore(left);
        toasts.push(`${left.length} message${left.length === 1 ? '' : 's'} not moved`);
      }
    } catch (e) {
      this.restore(rows);
      toasts.push(errText(e));
    }
  }

  async snooze(key: string, until: Date) {
    const rows = this.take(this.idsOf([key]));
    try {
      // MailFlow snoozes one message and brings its conversation back with it.
      await Promise.all(rows.map((m) => api.snooze(m.id, until)));
      toasts.push(`Snoozed until ${until.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`);
    } catch (e) {
      this.restore(rows);
      toasts.push(errText(e));
    }
  }
}

export const messages = new MessagesStore();
