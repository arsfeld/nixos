<script lang="ts">
  import { openConversation } from '../lib/actions';
  import { startNew } from '../lib/composer.svelte';
  import { folderLabel, mailboxes } from '../lib/mailboxes.svelte';
  import { messages } from '../lib/messages.svelte';
  import { selection } from '../lib/selection.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';
  import MessageRow from './MessageRow.svelte';
  import SearchField from './SearchField.svelte';
  import CategoryTabs from './CategoryTabs.svelte';
  import TodayHeader from './TodayHeader.svelte';
  import { today } from '../lib/today.svelte';
  import type { Needs } from '../lib/triage';

  const showToday = $derived(!!messages.mailbox.today && !messages.query);
  const GROUP: Record<Needs, string> = { reply: 'Reply', todo: 'To do', deadline: 'Deadline', none: '' };

  const title = $derived.by(() => {
    if (messages.query) return 'Search';
    const { accountId, folder } = messages.mailbox;
    if (!accountId) return 'All Inboxes';
    const f = mailboxes.foldersByAccount[accountId]?.find((x) => x.path === folder);
    const account = mailboxes.accounts.find((a) => a.id === accountId);
    return f ? (folder.toUpperCase() === 'INBOX' ? account?.name ?? 'Inbox' : folderLabel(f)) : folder;
  });

  const unreadCount = $derived(messages.conversations.filter((c) => c.unread).length);

  function click(key: string, e: MouseEvent) {
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      selection.click(key, { shift: e.shiftKey, meta: e.metaKey || e.ctrlKey }, messages.conversations.map((c) => c.key));
      return;
    }
    openConversation(key);
  }

  function scroll(e: Event) {
    const el = e.currentTarget as HTMLElement;
    if (el.scrollTop + el.clientHeight > el.scrollHeight - 400) void messages.loadMore();
  }
</script>

<section data-pane="list" class="list">
  <header>
    <button class="back" onclick={() => (ui.view = 'mailboxes')} aria-label="Mailboxes"><Icon name="back" /></button>
    <div class="heading">
      <h1>{title}</h1>
      <p>{messages.query ? `${messages.conversations.length} results for “${messages.query}”` : unreadCount ? `${unreadCount} unread` : ''}</p>
    </div>
    <button class="compose" aria-label="New message" title="New message (c)" onclick={() => startNew(messages.mailbox.accountId).catch(() => {})}>
      <Icon name="compose" />
    </button>
  </header>
  <SearchField />
  <CategoryTabs />
  <div class="rows" onscroll={scroll}>
    {#if showToday}<TodayHeader />{/if}
    {#each messages.conversations as conv, i (conv.key)}
      {#if showToday && (i === 0 || today.needs(messages.conversations[i - 1]) !== today.needs(conv))}
        <h2 class="group" data-today-group>{GROUP[today.needs(conv)]}</h2>
      {/if}
      <MessageRow
        reason={showToday ? today.reason(conv.key) : ''}
        {conv}
        selected={selection.selected.has(conv.key)}
        opened={selection.opened === conv.key}
        onclick={(e) => click(conv.key, e)}
      />
    {:else}
      {#if showToday}
        {#if !messages.loading && !today.progress}<p class="empty">Nothing needs you<br /><span class="sub">{today.judged} conversations read</span></p>{/if}
      {:else if !messages.loading}<p class="empty">{messages.query ? 'No results' : messages.unreadOnly ? 'No unread messages' : 'No messages'}</p>{/if}
    {/each}
    {#if messages.loading && messages.conversations.length}<p class="more">Loading…</p>{/if}
  </div>
</section>

<style>
  .list { display: flex; flex-direction: column; height: 100%; min-width: 0; background: var(--bg); }
  header { display: flex; align-items: center; gap: 4px; padding: 14px 16px 10px; }
  .back { display: none; border: 0; background: none; color: var(--accent); padding: 4px; margin-left: -8px; }
  h1 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.01em; }
  p { margin: 0; }
  .heading { flex: 1; min-width: 0; }
  .compose { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 28px; border: 0; border-radius: 6px; background: none; color: var(--accent); cursor: default; }
  .compose:hover { background: var(--bg-hover); }
  .heading p { color: var(--fg-secondary); font-size: 12px; min-height: 15px; }
  .rows { flex: 1; overflow-y: auto; border-top: 1px solid var(--separator); }
  .group { margin: 0; padding: 14px 16px 4px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em; color: var(--fg-secondary); border-bottom: 1px solid var(--separator); }
  .sub { font-size: 12px; }
  .empty, .more { padding: 40px 16px; text-align: center; color: var(--fg-tertiary); }
  .more { padding: 14px; }
  @media (max-width: 899px) { .back { display: inline-flex; } }
</style>
