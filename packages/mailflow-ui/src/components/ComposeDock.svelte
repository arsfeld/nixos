<script lang="ts">
  // Floating composers, bottom right, newest on the left; a minimised one is a tab.
  import { composers } from '../lib/composer.svelte';
  import Composer from './Composer.svelte';

  const floating = $derived(composers.list.filter((c) => c.place === 'floating'));
</script>

<div class="dock" data-compose-dock>
  {#each floating as c (c.id)}
    {#if c.minimized}
      <button type="button" class="tab" onclick={() => (c.minimized = false)}>{c.draft.subject.trim() || 'New message'}</button>
    {:else}
      <Composer {c} />
    {/if}
  {/each}
</div>

<style>
  .dock { position: fixed; right: 16px; bottom: 0; z-index: 20; display: flex; flex-direction: row-reverse; align-items: flex-end; gap: 12px; pointer-events: none; }
  .dock > :global(*) { pointer-events: auto; }
  .tab { width: 240px; height: 36px; padding: 0 14px; border: 1px solid var(--separator); border-bottom: 0; border-radius: 10px 10px 0 0; background: var(--bg-sidebar); color: var(--fg); font: inherit; font-weight: 600; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; box-shadow: var(--shadow); cursor: default; }
  .tab:hover { background: var(--bg-hover); }
</style>
