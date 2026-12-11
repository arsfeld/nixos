<script lang="ts">
  import { deleted } from '../lib/deleted.svelte';

  let { scenes, small = false, glass = false }: { scenes: string[]; small?: boolean; glass?: boolean } = $props();
  const gone = $derived(deleted.has(scenes));
  let armed = $state(false);
  let busy = $state(false);
  let error = $state('');
  let disarm: ReturnType<typeof setTimeout> | undefined;

  // The first press arms it; a second within a few seconds deletes.
  async function press() {
    if (busy || gone) return;
    if (!armed) {
      armed = true;
      error = '';
      clearTimeout(disarm);
      disarm = setTimeout(() => (armed = false), 4000);
      return;
    }
    clearTimeout(disarm);
    armed = false;
    busy = true;
    try {
      await deleted.delete(scenes);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  const what = $derived(scenes.length > 1 ? `these ${scenes.length} scenes` : 'this scene');
</script>

{#if scenes.length && !gone && glass}
  <button type="button" class={['glass-btn', armed && 'on armed', error && 'text-error']} disabled={busy}
    aria-label={armed ? `Confirm deleting ${what}` : `Delete ${what}`}
    title={error || (armed ? `Press again to delete ${what} and the files from Stash` : `Delete ${what} from Stash`)}
    onclick={press}
  >
    {#if armed}Delete?{:else}
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
    {/if}
  </button>
{:else if scenes.length && !gone}
  <button
    type="button"
    class={['btn px-1', small ? 'btn-xs' : 'btn-sm', armed ? 'btn-error' : 'btn-ghost', error && 'text-error']}
    disabled={busy}
    title={error || (armed ? `Press again to delete ${what} and the files from Stash` : `Delete ${what} from Stash`)}
    onclick={press}>{armed ? 'Delete?' : '🗑'}</button
  >
{/if}
