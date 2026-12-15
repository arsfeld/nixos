<script lang="ts">
  import type { Conversation } from '../lib/messages.svelte';
  import { formatDate } from '../lib/ui.svelte';
  import Icon from './Icon.svelte';

  let { conv, selected, opened, unified, onclick }: {
    conv: Conversation; selected: boolean; opened: boolean; unified: boolean; onclick: (e: MouseEvent) => void;
  } = $props();
  const m = $derived(conv.latest);
</script>

<button
  type="button"
  class="row"
  class:selected
  class:opened
  data-conversation={conv.key}
  aria-pressed={selected}
  {onclick}
>
  {#if unified}<span class="account" style:background={m.account_color ?? 'transparent'}></span>{/if}
  <span class="gutter">
    {#if conv.unread}<span class="unread" aria-label="Unread"></span>{/if}
  </span>
  <span class="main">
    <span class="line1">
      <span class="from" class:bold={conv.unread}>{m.from_name || m.from_email || 'Unknown'}</span>
      {#if conv.count > 1}<span class="n">{conv.count}</span>{/if}
      <span class="date">{formatDate(m.date)}</span>
    </span>
    <span class="line2">
      <span class="subject">{m.subject || '(no subject)'}</span>
      {#if m.has_attachments}<span class="icon"><Icon name="paperclip" size={13} /></span>{/if}
      {#if conv.starred}<span class="icon star"><Icon name="starFill" size={13} /></span>{/if}
    </span>
    <span class="snippet">{m.snippet ?? ''}</span>
  </span>
</button>

<style>
  .row { position: relative; display: flex; width: 100%; padding: 10px 14px 11px 0; border: 0; border-bottom: 1px solid var(--separator); background: var(--bg); color: var(--fg); font: inherit; text-align: left; cursor: default; }
  .row:hover { background: var(--bg-hover); }
  .row.selected { background: var(--bg-selected); }
  .row.selected.opened { background: var(--bg-selected-strong); color: var(--on-accent); --fg-secondary: rgb(255 255 255 / 0.8); --fg-tertiary: rgb(255 255 255 / 0.7); --accent: #fff; }
  /* Which account, in All Inboxes: a short faint tick beside the sender, not a full-height bar. */
  .account { position: absolute; left: 3px; top: 15px; height: 14px; width: 2px; border-radius: 1px; opacity: 0.55; }
  .gutter { flex: none; width: 26px; display: flex; justify-content: center; padding-top: 5px; }
  .unread { width: 9px; height: 9px; border-radius: 50%; background: var(--accent); }
  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .line1, .line2 { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
  .from { flex: 1; font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .from.bold { font-weight: 700; }
  .n { color: var(--fg-tertiary); font-size: 12px; font-variant-numeric: tabular-nums; }
  .date { flex: none; color: var(--fg-secondary); font-size: 12px; font-variant-numeric: tabular-nums; }
  .subject { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
  .icon { flex: none; color: var(--fg-tertiary); display: inline-flex; align-self: center; }
  .star { color: #ff9f0a; }
  .row.selected.opened .star { color: #fff; }
  .snippet { color: var(--fg-secondary); font-size: 12.5px; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
