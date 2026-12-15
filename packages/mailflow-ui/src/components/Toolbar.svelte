<script lang="ts">
  import { archive, moveTo, remove, snoozePresets, snoozeUntil, toggleStar, toggleUnread } from '../lib/actions';
  import { startReply } from '../lib/composer.svelte';
  import { folderLabel, mailboxes } from '../lib/mailboxes.svelte';
  import type { Conversation } from '../lib/messages.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { conv }: { conv: Conversation } = $props();
  let menu = $state<'move' | 'snooze' | null>(null);

  const folders = $derived((mailboxes.foldersByAccount[conv.latest.account_id] ?? []).filter((f) => f.path !== conv.latest.folder));

  // The latest message is the one answered; the composer opens under the conversation.
  const reply = (kind: 'reply' | 'replyAll' | 'forward') => startReply(kind, conv.latest.id, conv.key).catch(() => {});

  function pick(fn: () => void) {
    menu = null;
    fn();
  }
</script>

<svelte:window onclick={() => (menu = null)} />

<div class="toolbar">
  <button class="tb back" onclick={() => (ui.view = 'list')} aria-label="Back"><Icon name="back" /></button>
  <div class="group">
    <button class="tb" onclick={archive} title="Archive (e)"><Icon name="archive" /></button>
    <button class="tb" onclick={remove} title="Delete (#)"><Icon name="trash" /></button>
    <div class="anchor">
      <button class="tb" onclick={(e) => { e.stopPropagation(); menu = menu === 'move' ? null : 'move'; }} title="Move to…"><Icon name="folder" /></button>
      {#if menu === 'move'}
        <div class="menu" role="menu">
          {#each folders as f (f.id)}
            <button role="menuitem" onclick={() => pick(() => moveTo(f.path))}>{folderLabel(f)}</button>
          {/each}
        </div>
      {/if}
    </div>
  </div>
  <div class="group">
    <button class="tb" onclick={toggleUnread} title="Mark as {conv.unread ? 'read' : 'unread'} (u)"><Icon name="unread" /></button>
    <button class="tb" class:on={conv.starred} onclick={toggleStar} title="Star (s)"><Icon name={conv.starred ? 'starFill' : 'star'} /></button>
    <div class="anchor">
      <button class="tb" onclick={(e) => { e.stopPropagation(); menu = menu === 'snooze' ? null : 'snooze'; }} title="Snooze"><Icon name="clock" /></button>
      {#if menu === 'snooze'}
        <div class="menu" role="menu">
          {#each snoozePresets() as p (p.label)}
            <button role="menuitem" onclick={() => pick(() => snoozeUntil(p.until))}>
              {p.label}<span>{p.until.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</span>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </div>
  <div class="spacer"></div>
  <div class="group">
    <button class="tb" onclick={() => reply('reply')} aria-label="Reply" title="Reply (r)"><Icon name="reply" /></button>
    <button class="tb" onclick={() => reply('replyAll')} aria-label="Reply all" title="Reply all (a)"><Icon name="replyAll" /></button>
    <button class="tb" onclick={() => reply('forward')} aria-label="Forward" title="Forward (f)"><Icon name="forward" /></button>
  </div>
</div>

<style>
  .toolbar { display: flex; align-items: center; gap: 14px; height: 48px; padding: 0 14px; border-bottom: 1px solid var(--separator); }
  .group { display: flex; gap: 2px; }
  .spacer { flex: 1; }
  .tb { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 28px; border: 0; border-radius: 6px; background: none; color: var(--fg-secondary); cursor: default; }
  .tb:hover { background: var(--bg-hover); color: var(--fg); }
  .tb.on { color: #ff9f0a; }
  .back { display: none; color: var(--accent); }
  .anchor { position: relative; }
  .menu { position: absolute; top: 32px; left: 0; z-index: 10; min-width: 200px; padding: 5px; border: 1px solid var(--separator); border-radius: 10px; background: var(--bg); box-shadow: var(--shadow); }
  .menu button { display: flex; justify-content: space-between; gap: 16px; width: 100%; padding: 6px 10px; border: 0; border-radius: 5px; background: none; color: var(--fg); font: inherit; text-align: left; }
  .menu button:hover { background: var(--accent); color: var(--on-accent); }
  .menu button span { color: inherit; opacity: 0.6; }
  @media (max-width: 899px) { .back { display: inline-flex; } .toolbar { gap: 6px; } }
</style>
