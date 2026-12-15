<script lang="ts">
  // The Inbox's category tabs (MailFlow categorizes Inbox mail only) and the Unread-only toggle,
  // above the list. Neither shows during a search: search spans every category and has is:unread.
  import { categoryLabel, visibleTabs } from '../lib/categories';
  import { mailboxes } from '../lib/mailboxes.svelte';
  import { messages } from '../lib/messages.svelte';
  import { selection } from '../lib/selection.svelte';
  import { session } from '../lib/session.svelte';
  import { today } from '../lib/today.svelte';
  import type { Category } from '../lib/types';
  import { ui } from '../lib/ui.svelte';

  const tabs = $derived(visibleTabs(mailboxes.categoryCounts.totals));

  function show(c: Category) {
    selection.clear();
    ui.view = 'list';
    void messages.showCategory(c);
  }

  function showToday() {
    selection.clear();
    ui.view = 'list';
    void today.open();
  }
</script>

{#if !messages.query}
  <div class="bar">
    {#if messages.inbox}
      <div class="tabs" role="group" aria-label="Categories">
        {#if session.aiEnabled}
          <button data-category="today" aria-pressed={!!messages.mailbox.today} onclick={showToday}>
            Today{#if today.count}{' '}<span class="count">{today.count}</span>{/if}
          </button>
        {/if}
        {#each tabs as c (c)}
          {@const unread = mailboxes.categoryCounts.counts[c] ?? 0}
          <button data-category={c} aria-pressed={!messages.mailbox.today && messages.mailbox.category === c} onclick={() => show(c)}>
            {categoryLabel(c)}{#if unread}{' '}<span class="count">{unread}</span>{/if}
          </button>
        {/each}
      </div>
    {/if}
    <button class="unread" data-unread-only aria-pressed={messages.unreadOnly} onclick={() => void messages.setUnreadOnly(!messages.unreadOnly)}>
      Unread only
    </button>
  </div>
{/if}

<style>
  /* One row: the tabs scroll sideways when the list is narrower than they are. */
  .bar { display: flex; align-items: center; gap: 8px; padding: 0 12px 8px; }
  .tabs { display: flex; flex: 0 1 auto; min-width: 0; overflow-x: auto; scrollbar-width: none; gap: 2px; padding: 2px; border-radius: 8px; background: var(--bg-hover); }
  button { flex: none; display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border: 0; border-radius: 6px; background: none; color: var(--fg-secondary); font: inherit; font-size: 12px; cursor: default; white-space: nowrap; }
  .tabs button[aria-pressed='true'] { background: var(--bg); color: var(--fg); box-shadow: 0 1px 2px rgb(0 0 0 / 0.12); }
  .count { color: var(--fg-tertiary); font-variant-numeric: tabular-nums; font-size: 11px; }
  .unread { flex: none; margin-left: auto; border: 1px solid var(--separator); }
  .unread[aria-pressed='true'] { border-color: var(--accent); background: var(--accent); color: var(--on-accent); }
</style>
