<script lang="ts">
  import { sceneStats } from '../../lib/stashplay.svelte';
  import { clickStar, stars } from '../../lib/stashplay';
  import type { SceneCardData } from '../../lib/types';

  let { scene, small = false }: { scene: SceneCardData; small?: boolean } = $props();
  const st = $derived(sceneStats.of(scene));
  const lit = $derived(stars(st.rating100));
  let busy = $state(false);
  let error = $state('');

  async function run(f: () => Promise<void>) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await f();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  const star = $derived(small ? 'size-3.5' : 'size-4.5');
  const pill = $derived(small ? 'h-6 px-2 text-[0.7rem]' : 'h-8 px-3 text-sm');
</script>

<div class="flex items-center gap-2" title={error || undefined}>
  <!-- Stars light up to the one under the pointer while hovering, like any rating widget. -->
  <div class="stars flex items-center" role="group" aria-label="Rating">
    {#each [1, 2, 3, 4, 5] as n (n)}
      <button type="button" class={['star cursor-pointer p-0.5 transition-transform hover:scale-125 disabled:cursor-wait', n <= lit ? 'text-warning' : 'text-base-content/25']}
        disabled={busy} aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={n <= lit}
        title={error || (n === lit ? 'Clear rating' : `Rate ${n}`)}
        onclick={() => run(() => sceneStats.rate(scene, clickStar(st.rating100, n)))}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" class={star} aria-hidden="true"><path d="M12 2.8l2.85 5.78 6.38.93-4.62 4.5 1.09 6.35L12 17.36l-5.7 3 1.09-6.35-4.62-4.5 6.38-.93L12 2.8Z" /></svg>
      </button>
    {/each}
  </div>
  <div class={['flex items-center overflow-hidden rounded-full ring-1 transition', st.oCounter > 0 ? 'bg-primary/15 text-primary ring-primary/30' : 'bg-base-300/60 text-base-content/60 ring-white/5', error && 'text-error']}>
    <button type="button" class={['cursor-pointer font-semibold tabular-nums hover:bg-white/10 disabled:cursor-wait', pill]}
      disabled={busy} title={error || 'Add an O'} onclick={() => run(() => sceneStats.o(scene, true))}>O {st.oCounter}</button
    >
    {#if st.oCounter > 0}
      <button type="button" class={['cursor-pointer border-l border-current/20 opacity-70 hover:bg-white/10 hover:opacity-100 disabled:cursor-wait', pill, small ? 'px-1.5' : 'px-2']}
        disabled={busy} title="Take the last O away" aria-label="Take the last O away"
        onclick={() => run(() => sceneStats.o(scene, false))}>−</button
      >
    {/if}
  </div>
</div>

<style>
  /* Preview the rating under the pointer: light every star up to the hovered one. */
  .stars:hover .star:not(:disabled) {
    color: var(--color-warning);
  }
  .stars .star:hover ~ .star:not(:disabled) {
    color: color-mix(in oklab, var(--color-base-content) 25%, transparent);
  }
</style>
