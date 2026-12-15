<script lang="ts">
  import { archive, categorize, markDone, moveTo, remove, snoozePresets, snoozeUntil, targetKeys, toggleStar, toggleUnread } from '../lib/actions';
  import { categoryLabel, senderChoices, visibleTabs } from '../lib/categories';
  import { startReply } from '../lib/composer.svelte';
  import { folderLabel, mailboxes } from '../lib/mailboxes.svelte';
  import { messages, type Conversation } from '../lib/messages.svelte';
  import { ui } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { conv }: { conv: Conversation } = $props();
  let menu = $state<'move' | 'snooze' | 'categorize' | null>(null);

  // Categorize: every category but the open tab's, each with the moves that apply.
  const targets = $derived.by(() => {
    const keys = new Set(targetKeys());
    return messages.conversations.filter((c) => keys.has(c.key));
  });
  const sender = $derived(senderChoices(targets));
  // The tabs that exist (a category with no mail has none), minus the open one.
  const otherCategories = $derived(visibleTabs(mailboxes.categoryCounts.totals).filter((c) => c !== (messages.mailbox.category ?? 'primary')));

  // A menu belongs to the conversation it was opened on: j/k to another one closes it.
  let menuFor: string | undefined;
  $effect(() => {
    if (menuFor !== undefined && conv.key !== menuFor) menu = null;
    menuFor = conv.key;
  });

  // Keyboard use of a menu: focus its first item on open, arrows move, Escape closes. Keys
  // stay inside, so the list's own keys (Escape: back, Enter: open, j/k) do not fire.
  function menuKeys(node: HTMLElement) {
    const items = () => [...node.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    items()[0]?.focus();
    const onkey = (e: KeyboardEvent) => {
      e.stopPropagation();
      const all = items();
      const at = all.indexOf(document.activeElement as HTMLElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const step = e.key === 'ArrowDown' ? 1 : -1;
        all[(at + step + all.length) % all.length]?.focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        menu = null;
      }
    };
    node.addEventListener('keydown', onkey);
    return { destroy: () => node.removeEventListener('keydown', onkey) };
  }

  // The `l` key: open the menu when the counter moves (not for the value it had on mount).
  let seenCategorize = ui.categorizeMenu;
  $effect(() => {
    if (ui.categorizeMenu !== seenCategorize) {
      seenCategorize = ui.categorizeMenu;
      if (messages.inbox) menu = 'categorize';
    }
  });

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
    {#if messages.mailbox.today}<button class="tb" onclick={markDone} aria-label="Done" title="Done (y)"><Icon name="check" /></button>{/if}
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
    {#if messages.inbox}
      <div class="anchor">
        <button class="tb" onclick={(e) => { e.stopPropagation(); menu = menu === 'categorize' ? null : 'categorize'; }} aria-label="Categorize" title="Categorize (l)"><Icon name="tray" /></button>
        {#if menu === 'categorize'}
          <div class="menu categorize" role="menu" data-menu="categorize" use:menuKeys>
            {#each otherCategories as c (c)}
              <div class="heading">{categoryLabel(c)}</div>
              <button role="menuitem" data-move="{c}:conversation" onclick={() => pick(() => categorize(c, 'conversation'))}>
                {targets.length > 1 ? `${targets.length} conversations` : 'This conversation'}
              </button>
              {#if sender}
                <button role="menuitem" data-move="{c}:sender" onclick={() => pick(() => categorize(c, 'sender'))}>Always from {sender.address}</button>
                {#if sender.domain}
                  <button role="menuitem" data-move="{c}:domain" onclick={() => pick(() => categorize(c, 'domain'))}>Always from {sender.domain}</button>
                {/if}
              {/if}
            {/each}
          </div>
        {/if}
      </div>
    {/if}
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
  .categorize { max-height: 70vh; overflow-y: auto; min-width: 240px; }
  .heading { padding: 8px 10px 2px; font-size: 11px; font-weight: 600; color: var(--fg-tertiary); text-transform: uppercase; letter-spacing: 0.02em; }
  @media (max-width: 899px) { .back { display: inline-flex; } .toolbar { gap: 6px; } }
</style>
