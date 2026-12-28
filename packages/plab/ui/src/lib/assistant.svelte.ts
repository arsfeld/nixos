import { deleteConversation, fetchConversation, fetchConversations, postChat, postMessage, postRetry, type Message } from './api';
import { attach, openTarget, upsertSummary } from './assistant';
import { Latest } from './latest';
import { applyTopic } from './reducer';
import { router } from './router.svelte';
import { readStr, writeStr } from './storage';
import type { Attached, Conversation, ConversationSummary, ServerEvent } from './types';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** How often to look at a running turn: a backstop for a progress event that got lost. */
const LOOK_MS = 8_000;
const PANEL = 'plab.assistant.panel';

/** The one conversation on screen, shared by the Assistant page and the side panel, and the
 * message being written to it. */
class AssistantStore {
  list = $state<ConversationSummary[]>([]);
  current = $state<Conversation | null>(null);
  error = $state<string | null>(null);
  /** A message on its way: shown at once, until the server has stored it. */
  sending = $state<{ text: string; attached: Attached[] } | null>(null);
  loading = $state(false);

  panel = $state(readStr(PANEL) === '1');
  /** A reply came while neither the page nor the panel was showing. */
  unseen = $state(false);

  draft = $state('');
  attached = $state<Attached[]>([]);
  /** Tell the assistant which page the user is on. */
  sharePage = $state(true);
  /** The message box should take the cursor; it clears this when it has. */
  focus = $state(false);

  private latest = new Latest<'open' | 'list'>();
  private look: ReturnType<typeof setTimeout> | undefined;

  busy = $derived(this.sending !== null || this.current?.running === true);
  private retrying = false;

  private adopt(c: Conversation) {
    this.current = c;
    this.watch();
  }

  private watch() {
    clearTimeout(this.look);
    if (this.current?.running) this.look = setTimeout(() => void this.refresh(), LOOK_MS);
  }

  setPanel(open: boolean) {
    this.panel = open;
    if (open) {
      this.unseen = false;
      this.focus = true;
    }
    writeStr(PANEL, open ? '1' : '0');
  }

  /** Attach a card to the next message and bring the message box up. */
  ask(a: Attached) {
    this.attached = attach(this.attached, a);
    if (router.route.view === 'assistant') this.focus = true;
    else this.setPanel(true);
  }

  detach(ref: string) {
    this.attached = this.attached.filter((a) => a.ref !== ref);
  }

  async load() {
    const token = this.latest.next('list');
    try {
      const list = await fetchConversations();
      if (this.latest.current('list', token)) this.list = list;
    } catch (e) {
      if (this.latest.current('list', token)) this.error = message(e);
    }
  }

  /** Read the open conversation again, keeping what is on screen if that fails. */
  async refresh() {
    const id = this.current?.id;
    // A message on its way answers with the conversation itself.
    if (id == null || this.sending) return;
    const token = this.latest.next('open');
    try {
      const c = await fetchConversation(id);
      if (this.latest.current('open', token)) this.adopt(c);
    } catch {
      if (this.latest.current('open', token)) this.watch();
    }
  }

  /** Show a conversation; null starts a new one. */
  async open(id: number | null) {
    const target = openTarget(this.current?.id ?? null, id);
    if (target === 'keep') return;
    const token = this.latest.next('open');
    clearTimeout(this.look);
    this.error = null;
    this.sending = null;
    this.current = null;
    this.loading = target === 'fetch';
    if (id === null) return;
    try {
      const c = await fetchConversation(id);
      if (this.latest.current('open', token)) this.adopt(c);
    } catch (e) {
      if (this.latest.current('open', token)) this.error = message(e);
    } finally {
      if (this.latest.current('open', token)) this.loading = false;
    }
  }

  /** Send the draft; `page` is where the user is, or null not to say. */
  async send(page: string | null) {
    const text = this.draft.trim();
    if (!text || this.busy) return;
    const attached = $state.snapshot(this.attached);
    const m: Message = { text, refs: attached.map((a) => a.ref), page };
    const c = this.current;
    this.draft = '';
    this.attached = [];
    this.sending = { text, attached };
    if (await this.post(() => (c ? postMessage(c.id, m) : postChat(m)))) return;
    // A message that was not taken goes back in the box, unless a new one has been started.
    if (!this.draft) this.draft = text;
    if (!this.attached.length) this.attached = attached;
  }

  async retry() {
    const c = this.current;
    if (!c || this.busy || this.retrying) return;
    this.retrying = true;
    await this.post(() => postRetry(c.id));
    this.retrying = false;
  }

  /** Whether the server took it. */
  private async post(f: () => Promise<Conversation>): Promise<boolean> {
    this.error = null;
    // Opening another conversation meanwhile takes the token: this one then only joins the
    // history, and its reply waits there.
    const token = this.latest.next('open');
    const here = () => this.latest.current('open', token);
    try {
      const c = await f();
      this.latest.next('list');
      this.list = upsertSummary(this.list, c);
      if (here()) {
        this.sending = null;
        this.adopt(c);
        if (router.route.view === 'assistant' && router.route.id !== c.id) router.go(`/assistant/${c.id}`, true);
      }
      return true;
    } catch (e) {
      if (here()) {
        this.sending = null;
        this.error = message(e);
        this.watch();
      }
      return false;
    }
  }

  async remove(id: number) {
    try {
      await deleteConversation(id);
      this.error = null;
      this.list = this.list.filter((c) => c.id !== id);
      if (this.current?.id !== id) return;
      if (router.route.view === 'assistant') router.go('/assistant', true);
      void this.open(null);
    } catch (e) {
      this.error = message(e);
    }
  }

  apply(ev: ServerEvent) {
    if (ev.type === 'assistantTurn') {
      if (this.current?.id !== ev.id) return;
      if (ev.running) {
        this.current.running = true;
        this.current.steps = ev.steps;
        return;
      }
      if (!this.panel && router.route.view !== 'assistant') this.unseen = true;
      void this.refresh();
    } else if (this.current) applyTopic([this.current], ev);
  }
}

export const assistant = new AssistantStore();
