<script lang="ts">
  import { watching } from '../lib/watchlist';
  import { watchlist } from '../lib/watchlist.svelte';

  let { scenes, small = false, glass = false }: { scenes: string[]; small?: boolean; glass?: boolean } = $props();
  const on = $derived(watching(watchlist.ids, scenes));
  let busy = $state(false);
  let error = $state('');

  async function toggle() {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await watchlist.toggle(scenes);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }
</script>

{#if scenes.length && glass}
  <button type="button" class={['glass-btn', on && 'on text-warning', error && 'text-error']} disabled={busy}
    aria-pressed={on} aria-label={on ? 'Remove from the watchlist' : 'Add to the watchlist'}
    title={error || (on ? 'Remove from the watchlist' : 'Add to the watchlist')} onclick={toggle}
  >
    <svg viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4.5L5 21V4.5a1 1 0 0 1 1-1Z" /></svg>
  </button>
{:else if scenes.length}
  <button
    type="button"
    class={['btn btn-ghost', small ? 'btn-xs' : 'btn-sm', error && 'text-error']}
    disabled={busy}
    title={error || (on ? 'Remove from the watchlist' : 'Add to the watchlist')}
    onclick={toggle}>{on ? '★ Watching' : '☆ Watch'}</button
  >
{/if}
