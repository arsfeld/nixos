<script lang="ts">
  import { onMount } from 'svelte';
  import { archive, markDone, openConversation, remove, step, toggleStar, toggleUnread } from './lib/actions';
  import { composers, startNew, startReply } from './lib/composer.svelte';
  import { keyToAction } from './lib/keys';
  import { startLive } from './lib/live';
  import { mailboxes } from './lib/mailboxes.svelte';
  import { messages } from './lib/messages.svelte';
  import { selection } from './lib/selection.svelte';
  import { session } from './lib/session.svelte';
  import { ui } from './lib/ui.svelte';
  import ComposeDock from './components/ComposeDock.svelte';
  import Conversation from './components/Conversation.svelte';
  import LockedPanel from './components/LockedPanel.svelte';
  import MessageList from './components/MessageList.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import Toasts from './components/Toasts.svelte';

  const stored = (k: string, d: number) => Number(localStorage.getItem(k)) || d;
  let sidebarW = $state(stored('mfui.sidebar', 220));
  let listW = $state(stored('mfui.list', 360));

  onMount(() => {
    void (async () => {
      await session.load().catch(() => {});
      await Promise.all([mailboxes.load(), messages.open({ folder: 'INBOX' })]);
    })();
    messages.onCountsChanged = () => void mailboxes.refreshCounts(messages.mailbox.accountId);
    const refresh = () => {
      void messages.refresh();
      void mailboxes.refreshCounts(messages.mailbox.accountId);
    };
    const live = startLive(refresh, { onStatus: (c) => (ui.online = c) });
    const flush = () => messages.flush();
    window.addEventListener('focus', refresh);
    window.addEventListener('pagehide', flush);
    // A composer with changes not yet saved asks before the tab closes.
    const unload = (e: BeforeUnloadEvent) => {
      if (composers.hasUnsaved()) e.preventDefault();
    };
    window.addEventListener('beforeunload', unload);
    return () => {
      window.removeEventListener('beforeunload', unload);
      live.stop();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pagehide', flush);
    };
  });

  function keydown(e: KeyboardEvent) {
    const action = keyToAction(e);
    if (!action) return;
    e.preventDefault();
    switch (action) {
      case 'next': return step(1);
      case 'prev': return step(-1);
      case 'archive': return archive();
      case 'delete': return remove();
      case 'star': return toggleStar();
      case 'toggleUnread': return toggleUnread();
      case 'search': ui.searchFocus++; return;
      case 'categorize': ui.categorizeMenu++; return;
      case 'done': return markDone();
      case 'open': {
        const key = [...selection.selected][0] ?? messages.conversations[0]?.key;
        if (key) openConversation(key);
        return;
      }
      case 'compose':
        void startNew(messages.mailbox.accountId).catch(() => {});
        return;
      case 'reply':
      case 'replyAll':
      case 'forward': {
        const conv = messages.conversations.find((c) => c.key === selection.opened);
        if (conv) void startReply(action, conv.latest.id, conv.key).catch(() => {});
        return;
      }
      case 'back':
        if (ui.view === 'conversation') ui.view = 'list';
        else if (ui.view === 'list' && messages.query) void messages.clearSearch();
        else if (ui.view === 'list') ui.view = 'mailboxes';
        return;
    }
  }

  function drag(which: 'sidebar' | 'list', e: PointerEvent) {
    const startX = e.clientX;
    const start = which === 'sidebar' ? sidebarW : listW;
    const move = (ev: PointerEvent) => {
      const w = Math.round(Math.min(which === 'sidebar' ? 360 : 640, Math.max(which === 'sidebar' ? 160 : 260, start + ev.clientX - startX)));
      if (which === 'sidebar') sidebarW = w;
      else listW = w;
    };
    const up = () => {
      localStorage.setItem(`mfui.${which}`, String(which === 'sidebar' ? sidebarW : listW));
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  // A right swipe on the conversation goes back to the list (narrow screens).
  // Not from inside a composer: a swipe while writing must not hide the reply sheet.
  let touchX = Infinity;
  const touchstart = (e: TouchEvent) => {
    const inComposer = e.target instanceof Element && e.target.closest('[data-composer]');
    touchX = inComposer ? Infinity : e.touches[0].clientX;
  };
  const touchend = (e: TouchEvent) => {
    if (ui.view === 'conversation' && touchX < 40 && e.changedTouches[0].clientX - touchX > 80) ui.view = 'list';
  };
</script>

<svelte:document onkeydown={keydown} />

<div class="app view-{ui.view}" style:--sidebar-w="{sidebarW}px" style:--list-w="{listW}px">
  <div class="pane sidebar"><Sidebar /></div>
  <div class="divider" role="separator" aria-orientation="vertical" onpointerdown={(e) => drag('sidebar', e)}></div>
  <div class="pane list"><MessageList /></div>
  <div class="divider" role="separator" aria-orientation="vertical" onpointerdown={(e) => drag('list', e)}></div>
  <div class="pane conversation" role="region" aria-label="Conversation" ontouchstart={touchstart} ontouchend={touchend}><Conversation /></div>
</div>

{#if session.locked}<LockedPanel />{/if}
<ComposeDock />
<Toasts />

<style>
  .app { display: grid; grid-template-columns: var(--sidebar-w) 1px var(--list-w) 1px 1fr; height: 100%; }
  .pane { min-width: 0; min-height: 0; overflow: hidden; }
  .divider { background: var(--separator); cursor: col-resize; position: relative; }
  .divider::after { content: ''; position: absolute; inset: 0 -3px; }
  @media (max-width: 899px) {
    .app { display: block; }
    .divider { display: none; }
    .pane { height: 100%; }
    .view-mailboxes .list, .view-mailboxes .conversation,
    .view-list .sidebar, .view-list .conversation,
    .view-conversation .sidebar, .view-conversation .list { display: none; }
  }
</style>
