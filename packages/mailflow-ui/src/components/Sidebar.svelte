<script lang="ts">
  import { startNew } from '../lib/composer.svelte';
  import { folderLabel, mailboxes } from '../lib/mailboxes.svelte';
  import { messages } from '../lib/messages.svelte';
  import { selection } from '../lib/selection.svelte';
  import { ui } from '../lib/ui.svelte';
  import type { Folder } from '../lib/types';
  import Icon from './Icon.svelte';

  function open(accountId: string | undefined, folder: string) {
    selection.clear();
    ui.view = 'list';
    void messages.open({ accountId, folder });
  }

  const isCurrent = (accountId: string | undefined, folder: string) =>
    !messages.query && messages.mailbox.accountId === accountId && messages.mailbox.folder === folder;

  const icon = (f: Folder) =>
    f.path.toUpperCase() === 'INBOX' ? 'inbox' : f.special_use === '\\Archive' ? 'archive' : f.special_use === '\\Trash' ? 'trash' : f.special_use === '\\Sent' ? 'forward' : 'folder';
</script>

<nav data-pane="sidebar" class="sidebar">
  <div class="title">
    <span>Mailboxes</span>
    <span class="actions">
      {#if !ui.online}<span class="offline" title="Live updates paused; reconnecting">●</span>{/if}
      <button class="compose" aria-label="New message" title="New message (c)" onclick={() => startNew(messages.mailbox.accountId).catch(() => {})}><Icon name="compose" /></button>
    </span>
  </div>

  <button class="item" class:current={isCurrent(undefined, 'INBOX')} onclick={() => open(undefined, 'INBOX')}>
    <Icon name="tray" /><span class="label">All Inboxes</span>
    {#if mailboxes.counts.total}<span class="count">{mailboxes.counts.total}</span>{/if}
  </button>

  {#each mailboxes.accounts as account (account.id)}
    <div class="section">
      <span class="dot" style:background={account.color ?? 'var(--fg-tertiary)'}></span>{account.name}
    </div>
    {#each mailboxes.foldersByAccount[account.id] ?? [] as folder (folder.id)}
      <button class="item" class:current={isCurrent(account.id, folder.path)} onclick={() => open(account.id, folder.path)}>
        <Icon name={icon(folder)} /><span class="label">{folderLabel(folder)}</span>
        {#if folder.path.toUpperCase() === 'INBOX' && mailboxes.counts.byAccount[account.id]}
          <span class="count">{mailboxes.counts.byAccount[account.id]}</span>
        {:else if folder.path.toUpperCase() !== 'INBOX' && folder.unread_count && !folder.special_use}
          <span class="count">{folder.unread_count}</span>
        {/if}
      </button>
    {/each}
  {/each}
</nav>

<style>
  .sidebar { height: 100%; overflow-y: auto; background: var(--bg-sidebar); padding: 10px 8px 24px; box-sizing: border-box; }
  .title { display: flex; align-items: center; justify-content: space-between; padding: 6px 10px 10px; font-weight: 600; color: var(--fg-secondary); font-size: 11px; letter-spacing: 0.02em; text-transform: uppercase; }
  .offline { color: #ff9f0a; font-size: 10px; }
  .actions { display: flex; align-items: center; gap: 6px; }
  .compose { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 24px; margin: -4px -6px -4px 0; border: 0; border-radius: 6px; background: none; color: var(--fg-secondary); cursor: default; }
  .compose:hover { background: var(--bg-hover); color: var(--accent); }
  .section { display: flex; align-items: center; gap: 7px; padding: 16px 10px 4px; font-size: 11px; font-weight: 600; color: var(--fg-tertiary); text-transform: uppercase; letter-spacing: 0.02em; }
  .dot { width: 7px; height: 7px; border-radius: 50%; }
  .item { display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 10px; border: 0; border-radius: 6px; background: none; color: var(--fg); font: inherit; text-align: left; cursor: default; }
  .item :global(svg) { color: var(--accent); flex: none; }
  .item:hover { background: var(--bg-hover); }
  .item.current { background: var(--bg-selected); }
  .label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .count { color: var(--fg-secondary); font-variant-numeric: tabular-nums; font-size: 12px; }
</style>
