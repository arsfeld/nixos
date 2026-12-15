// Today: what in the last week of Primary mail needs you, judged in this browser by MailFlow's
// /ai/chat when the tab opens, plus a short briefing. Verdicts are kept per user in IndexedDB
// (triage-store.ts), so each conversation is judged once per latest message.
// Design: docs/superpowers/specs/2026-12-15-mailflow-ui-today-design.md

import { aiChat, api } from './api';
import { bodyText, loadBody } from './bodies';
import { mailboxes } from './mailboxes.svelte';
import { groupConversations, messages as messagesStore, threadOrder, type Conversation, type MessagesStore } from './messages.svelte';
import { session } from './session.svelte';
import { toasts } from './toasts.svelte';
import {
  arrange, batches, briefingPrompt, EARLIER, inWindow, itemSetKey, needsOf, parseVerdicts, pending, TIMEZONE, verdictPrompt,
  type Candidate, type Needs, type Verdict,
} from './triage';
import { openTriageStore, type TriageStore } from './triage-store';
import type { Message } from './types';

// Requests to the AI at once, and thread/body fetches at once while preparing them.
const AI_CONCURRENCY = 3;
const FETCH_CONCURRENCY = 6;
const SNIPPET_CHARS = 200;
const UNDO_MS = 5000;

interface Deps {
  chat: (prompt: string) => Promise<string>;
  store: TriageStore;
  messages: MessagesStore;
  userId: () => string;
  ownAddresses: () => Promise<Set<string>>;
  now?: () => number;
}

async function pool<T>(items: T[], n: number, f: (item: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await f(items[i++]);
  }));
}

export class TodayStore {
  verdicts = $state(new Map<string, Verdict>());
  briefing = $state('');
  // Conversations still being read in this run, and those that could not be read.
  progress = $state(0);
  failed = $state(0);

  private deps: Deps;
  private now: () => number;
  private loadedFor: string | null = null;
  // Bumped only by open(): a run for an older opening stops at its next step. A list refresh
  // while a run is in flight asks for one more pass instead (`again`), so nothing paid for is
  // thrown away or asked twice.
  private generation = 0;
  private running: Promise<void> = Promise.resolve();
  private inflight = false;
  private again = false;
  // Conversations the AI could not judge in this opening; asked again only by Retry or the next
  // opening, never by a live refresh.
  private failedKeys = new Set<string>();
  // The Primary rows of the last run, for the tab's count while another tab is open.
  private snapshot = $state<Message[]>([]);

  constructor(deps: Deps) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
  }

  private get active() {
    return !!this.deps.messages.mailbox.today && !this.deps.messages.query;
  }

  private window(rows: Message[]): Conversation[] {
    return inWindow(groupConversations(rows), this.now());
  }

  private rows() {
    return this.active ? this.deps.messages.rows : this.snapshot;
  }

  // Items that need you, in Today's order.
  get count() {
    return arrange(this.window(this.rows()), this.verdicts).length;
  }

  // Conversations in the window with a verdict at their latest message.
  get judged() {
    return this.window(this.rows()).filter((c) => this.verdicts.get(c.key)?.latestId === c.latest.id).length;
  }

  // The row's reason line; a deadline leads with its date ("Due Fri 18 Dec · …").
  reason(key: string): string {
    const c = this.deps.messages.conversations.find((x) => x.key === key);
    if (!c || needsOf(c, this.verdicts) === 'none') return '';
    const v = this.verdicts.get(key)!;
    if (!v.due) return v.reason;
    const day = new Date(`${v.due}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
    return `Due ${day} · ${v.reason}`;
  }

  needs(conv: Conversation): Needs {
    return needsOf(conv, this.verdicts);
  }

  async open() {
    // Installed before the switch, so Primary never shows unfiltered; each list load runs a pass.
    const m = this.deps.messages;
    this.generation++;
    this.failedKeys.clear();
    this.failed = 0;
    this.progress = 0;
    this.briefing = '';
    m.arrange = (convs) => arrange(inWindow(convs, this.now()), this.verdicts);
    m.onRefreshed = () => void this.run();
    await m.showToday();
  }

  // Resolves once no run or briefing is in flight, including ones started meanwhile.
  async idle() {
    let p: Promise<void>;
    do {
      p = this.running;
      await p;
    } while (p !== this.running);
  }

  run(): Promise<void> {
    if (this.inflight) {
      this.again = true;
      return this.running;
    }
    this.inflight = true;
    const gen = this.generation;
    this.running = this.running
      .then(() => this.work(gen))
      .catch((e) => console.error('Today:', e))
      .finally(() => {
        this.inflight = false;
        if (this.again) {
          this.again = false;
          void this.run();
        }
      });
    return this.running;
  }

  retry() {
    this.failedKeys.clear();
    this.failed = 0;
    return this.run();
  }

  // Marks Done at each conversation's latest message; the mail is untouched.
  done(keys: string[]) {
    const convs = this.deps.messages.conversations.filter((c) => keys.includes(c.key));
    const before = convs.map((c) => this.verdicts.get(c.key)).filter((v): v is Verdict => !!v);
    for (const v of before) this.record({ ...v, done: convs.find((c) => c.key === v.key)!.latest.id });
    this.rebrief();
    toasts.push('Marked done', {
      label: 'Undo',
      run: () => {
        for (const v of before) this.record({ ...v, done: undefined });
        this.rebrief();
      },
    }, UNDO_MS);
  }

  private rebrief() {
    const gen = this.generation;
    this.running = this.running.then(() => this.brief(gen)).catch(() => {});
  }

  private stale(gen: number) {
    return gen !== this.generation || !this.active;
  }

  // A verdict holds for its conversation and latest message whatever run produced it; it is only
  // dropped if the signed-in user changed meanwhile.
  private record(v: Verdict, user = this.deps.userId()) {
    if (user !== this.deps.userId()) return;
    this.verdicts = new Map(this.verdicts).set(v.key, v);
    void this.deps.store.put(user, v).catch(() => {});
  }

  private fail(keys: string[], gen: number) {
    for (const k of keys) this.failedKeys.add(k);
    if (!this.stale(gen)) this.failed = this.failedKeys.size;
  }

  private today() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(this.now());
  }

  private async work(gen: number) {
    try {
      await this.pass(gen);
    } finally {
      if (!this.stale(gen)) this.progress = 0;
    }
  }

  private async pass(gen: number) {
    const user = this.deps.userId();
    if (this.loadedFor !== user) {
      this.verdicts = await this.deps.store.load(user);
      this.loadedFor = user;
    }
    if (this.stale(gen)) return;
    this.snapshot = [...this.deps.messages.rows];
    const convs = this.window(this.snapshot);
    const todo = pending(convs.filter((c) => !this.failedKeys.has(c.key)), this.verdicts);
    this.progress = todo.length;
    const own = await this.deps.ownAddresses();
    const judgedAt = this.now();
    const replied = (conv: Conversation) => this.record({ key: conv.key, latestId: conv.latest.id, needs: 'none', reason: 'You replied', judgedAt }, user);

    // A reply you sent lands in Sent, not in this list, so Reply items are re-checked each pass.
    const answered = convs.filter((c) => needsOf(c, this.verdicts) === 'reply');
    await pool(answered, FETCH_CONCURRENCY, async (conv) => {
      if (this.stale(gen)) return;
      const last = (await this.thread(conv).catch(() => [])).at(-1);
      if (last && this.mine(last, own)) replied(conv);
    });

    const cands: Candidate[] = [];
    await pool(todo, FETCH_CONCURRENCY, async (conv) => {
      if (this.stale(gen)) return;
      try {
        const c = await this.prepare(conv, own);
        if (c) cands.push(c);
        else replied(conv);
      } catch {
        this.fail([conv.key], gen);
      }
      if (!this.stale(gen)) this.progress--;
    });

    const today = this.today();
    await pool(batches(cands, today), AI_CONCURRENCY, async (batch) => {
      if (this.stale(gen)) return;
      const found = new Set<string>();
      try {
        const text = await this.deps.chat(verdictPrompt(batch, today));
        const latest = new Map(batch.map((c) => [c.key, c.latestId]));
        for (const v of parseVerdicts(text, new Set(latest.keys()))) {
          if (found.has(v.key)) continue;
          found.add(v.key);
          this.record({ ...v, latestId: latest.get(v.key)!, judgedAt }, user);
        }
      } catch (e) {
        console.error('Today: verdict request failed', e);
      }
      this.fail(batch.filter((c) => !found.has(c.key)).map((c) => c.key), gen);
      if (!this.stale(gen)) this.progress -= batch.length;
    });

    await this.brief(gen);
  }

  // The whole conversation, oldest first, drafts left out: a saved draft is not a reply.
  private async thread(conv: Conversation): Promise<Message[]> {
    const m = this.deps.messages;
    const listed = m.rows.filter((r) => conv.ids.includes(r.id));
    const threadId = conv.latest.thread_id;
    const fetched = threadId ? await api.thread(threadId, { unified: !m.mailbox.accountId }) : [];
    return threadOrder((fetched.length ? fetched : listed).filter((x) => !/draft/i.test(x.folder)));
  }

  private mine(msg: Message, own: Set<string>) {
    return !!msg.from_email && own.has(msg.from_email.toLowerCase());
  }

  private async prepare(conv: Conversation, own: Set<string>): Promise<Candidate | null> {
    const thread = await this.thread(conv);
    const last = thread[thread.length - 1] ?? conv.latest;
    if (this.mine(last, own)) return null;
    const body = bodyText(await loadBody(last.id));
    return {
      key: conv.key,
      latestId: conv.latest.id,
      subject: conv.latest.subject ?? '',
      from: last.from_name ? `${last.from_name} <${last.from_email}>` : last.from_email ?? '',
      date: last.date,
      body,
      earlier: thread.slice(0, -1).slice(-EARLIER).map((x) => `${x.from_name || x.from_email}: ${x.snippet ?? ''}`.slice(0, SNIPPET_CHARS)),
    };
  }

  private async brief(gen: number) {
    if (this.stale(gen)) return;
    const user = this.deps.userId();
    const convs = this.window(this.rows());
    const items = arrange(convs, this.verdicts).map((conv) => ({ conv, v: this.verdicts.get(conv.key)! }));
    if (!items.length) {
      this.briefing = '';
      return;
    }
    const key = itemSetKey(items.map((i) => ({ key: i.conv.key, latestId: i.conv.latest.id })));
    const stored = await this.deps.store.briefing(user).catch(() => null);
    if (stored?.itemKeys === key) {
      if (!this.stale(gen)) this.briefing = stored.text;
      return;
    }
    try {
      const text = (await this.deps.chat(briefingPrompt(items, this.today()))).trim();
      if (this.stale(gen)) return;
      this.briefing = text;
      await this.deps.store.setBriefing(user, { itemKeys: key, text, builtAt: this.now() }).catch(() => {});
    } catch {
      // The items still show; only the paragraph is missing.
    }
  }
}

let own: Promise<Set<string>> | null = null;
// Kept once read; a failure is not kept, so the next pass asks again.

// Your addresses: every account's own address and its aliases, fetched once.
function ownAddresses(): Promise<Set<string>> {
  own ??= Promise.all(mailboxes.accounts.map((a) => api.aliases(a.id).catch(() => []))).then((lists) => {
    const set = new Set(mailboxes.accounts.map((a) => a.email_address.toLowerCase()));
    for (const l of lists) for (const a of l) set.add(a.email.toLowerCase());
    return set;
  });
  own.catch(() => (own = null));
  return own;
}

export const today = new TodayStore({
  chat: (prompt) => aiChat(prompt),
  store: openTriageStore(),
  messages: messagesStore,
  userId: () => session.me?.id ?? '',
  ownAddresses,
});
