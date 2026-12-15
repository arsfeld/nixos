<script lang="ts">
  import { api } from '../lib/api';
  import { composers } from '../lib/composer.svelte';
  import { messages, threadOrder } from '../lib/messages.svelte';
  import { session } from '../lib/session.svelte';
  import { selection } from '../lib/selection.svelte';
  import { ui } from '../lib/ui.svelte';
  import { untrack } from 'svelte';
  import type { Message } from '../lib/types';
  import Composer from './Composer.svelte';
  import MessageView from './MessageView.svelte';
  import SummaryCard from './SummaryCard.svelte';
  import Toolbar from './Toolbar.svelte';

  const conv = $derived(messages.conversations.find((c) => c.key === selection.opened) ?? null);

  let thread = $state<Message[]>([]);
  let expanded = $state<Record<string, boolean>>({});

  // Fetch the whole conversation (all folders, Sent included) when a new one opens, and only
  // then: a star or a read flag changes the list, and must not refetch or re-collapse it.
  const threadKey = $derived(conv ? `${conv.key}\n${conv.latest.thread_id ?? ''}` : null);
  $effect(() => {
    if (!threadKey) return;
    untrack(() => load());
  });

  function load() {
    const c = conv;
    if (!c) return;
    const fromList = messages.rows.filter((m) => c.ids.includes(m.id));
    setThread(fromList);
    const threadId = c.latest.thread_id;
    if (!threadId) return;
    stale();
    let live = true;
    api.thread(threadId, { unified: !messages.mailbox.accountId }).then(
      (ms) => live && ms.length && setThread(ms),
      () => {},
    );
    stale = () => (live = false);
  }
  let stale = () => {};
  $effect(() => () => stale());

  function setThread(list: Message[]) {
    const ms = threadOrder(list);
    thread = ms;
    // The last two and any unread are open; older read ones collapse to a line.
    const open: Record<string, boolean> = {};
    ms.forEach((m, i) => (open[m.id] = i >= ms.length - 2 || !m.is_read || ui.unreadAtOpen.includes(m.id)));
    expanded = open;
  }

  // The reply being written here, if any; brought into view when it opens.
  const inline = $derived(conv ? composers.inlineFor(conv.key) : undefined);
  let replyEl: HTMLElement | null = $state(null);
  $effect(() => {
    if (inline && replyEl) replyEl.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  });

  const subject = $derived((conv?.latest.subject ?? '').replace(/^(re|fwd?):\s*/i, '') || '(no subject)');
</script>

<main data-pane="conversation" class="conversation">
  {#if conv}
    <Toolbar {conv} />
    <div class="scroll">
      <h2>{subject}</h2>
      {#if session.aiEnabled}<SummaryCard messages={thread} key={conv.key} />{/if}
      {#each thread as m (m.id)}
        <MessageView message={m} expanded={!!expanded[m.id]} ontoggle={() => (expanded[m.id] = !expanded[m.id])} />
      {/each}
      {#if inline}
        {#key inline.id}<div bind:this={replyEl}><Composer c={inline} /></div>{/key}
      {/if}
    </div>
  {:else}
    <div class="empty">
      {#if selection.selected.size > 1}{selection.selected.size} conversations selected{:else}No message selected{/if}
    </div>
  {/if}
</main>

<style>
  .conversation { display: flex; flex-direction: column; height: 100%; min-width: 0; background: var(--bg); }
  .scroll { flex: 1; overflow-y: auto; }
  h2 { margin: 0; padding: 20px 20px 12px; font-size: 22px; font-weight: 700; letter-spacing: -0.015em; line-height: 1.25; }
  .empty { display: grid; place-items: center; height: 100%; color: var(--fg-tertiary); font-size: 15px; }
</style>
