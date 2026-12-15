<script lang="ts">
  import type { Message } from '../lib/types';
  import { formatDate, initials, senderHue } from '../lib/ui.svelte';
  import MessageBody from './MessageBody.svelte';

  let { message, expanded, ontoggle }: { message: Message; expanded: boolean; ontoggle: () => void } = $props();

  const to = $derived((message.to_addresses ?? []).map((a) => a.name || a.address).join(', '));
  const full = $derived(new Date(message.date).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }));
</script>

<article class="message" class:collapsed={!expanded}>
  <button class="head" onclick={ontoggle} aria-expanded={expanded}>
    <span class="avatar" style:--h={senderHue(message.from_email)}>{initials(message.from_name, message.from_email)}</span>
    <span class="who">
      <span class="line">
        <span class="from">{message.from_name || message.from_email}</span>
        <span class="date" title={full}>{expanded ? full : formatDate(message.date)}</span>
      </span>
      {#if expanded}
        <span class="meta">{#if message.from_name}<span class="addr">{message.from_email}</span>{/if}{#if to}<span>To: {to}</span>{/if}</span>
      {:else}
        <span class="meta snippet">{message.snippet ?? ''}</span>
      {/if}
    </span>
  </button>
  {#if expanded}
    <div class="body"><MessageBody id={message.id} /></div>
  {/if}
</article>

<style>
  .message { border-bottom: 1px solid var(--separator); }
  .head { display: flex; gap: 12px; width: 100%; padding: 14px 20px 10px; border: 0; background: none; color: var(--fg); font: inherit; text-align: left; cursor: default; }
  .collapsed .head { padding-bottom: 14px; }
  .collapsed .head:hover { background: var(--bg-hover); }
  .avatar { flex: none; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; font-size: 13px; font-weight: 600; color: #fff;
    background: linear-gradient(160deg, hsl(var(--h) 45% 62%), hsl(var(--h) 45% 48%)); }
  .who { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .line { display: flex; align-items: baseline; gap: 8px; }
  .from { flex: 1; font-weight: 600; font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .date { flex: none; color: var(--fg-secondary); font-size: 12px; }
  .meta { display: flex; flex-wrap: wrap; gap: 0 10px; color: var(--fg-secondary); font-size: 12px; }
  .addr { color: var(--fg-tertiary); }
  .snippet { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .body { padding: 0 16px 16px 62px; }
  @media (max-width: 899px) { .body { padding: 0 8px 12px; } .head { padding-left: 14px; padding-right: 14px; } }
</style>
