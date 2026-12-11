<script lang="ts">
  import { voteAction, voteOf } from '../lib/votes';
  import { votes } from '../lib/votes.svelte';

  let { scenes, small = false, glass = false }: { scenes: string[]; small?: boolean; glass?: boolean } = $props();
  const current = $derived(voteOf(votes.map, scenes));
  let busy = $state(false);
  let error = $state('');

  async function press(pressed: 1 | -1) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await votes.set(scenes, voteAction(current, pressed));
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  const cls = (v: 1 | -1) => [
    'btn btn-ghost px-1',
    small ? 'btn-xs' : 'btn-sm',
    current === v && (v === 1 ? 'text-success' : 'text-error'),
    current !== 0 && current !== v && 'opacity-50',
    error && 'text-error',
  ];
  const title = (v: 1 | -1, name: string) =>
    error || (current === v ? `${name}: press to clear` : name);
</script>

{#if scenes.length && glass}
  {#each [[1, 'Liked', 'text-success'], [-1, 'Disliked', 'text-error']] as const as [v, name, tint] (v)}
    <button type="button" class={['glass-btn', current === v && ['on', tint], error && 'text-error']} disabled={busy}
      title={title(v, name)} aria-label={name} aria-pressed={current === v} onclick={() => press(v)}
    >
      <svg viewBox="0 0 24 24" fill={current === v ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2"
        stroke-linejoin="round" class={v === -1 ? 'rotate-180' : undefined} aria-hidden="true"
        ><path d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3Zm0 0 4-7.5a2.5 2.5 0 0 1 2.5 2.5v3.5H19a2 2 0 0 1 2 2.3l-1.3 8a2 2 0 0 1-2 1.7H7" /></svg
      >
    </button>
  {/each}
{:else if scenes.length}
  <button type="button" class={cls(1)} disabled={busy} title={title(1, 'Liked')} aria-pressed={current === 1}
    onclick={() => press(1)}>👍</button
  >
  <button type="button" class={cls(-1)} disabled={busy} title={title(-1, 'Disliked')} aria-pressed={current === -1}
    onclick={() => press(-1)}>👎</button
  >
{/if}
